-- Only the server can submit events. Historical v0.1 rows remain unverified.
drop policy if exists "anyone can record completed plays" on public.track_play_events;
drop policy if exists "anyone can record track impressions" on public.track_impressions;
drop policy if exists "listeners can insert their own listens" on public.track_listens;
drop policy if exists "listeners can read their own listens" on public.track_listens;
drop policy if exists "listeners can insert one rating per track" on public.track_ratings;
drop policy if exists "listeners can update their own ratings" on public.track_ratings;
drop policy if exists "listeners can delete their own ratings" on public.track_ratings;
drop policy if exists "track ratings are public to read" on public.track_ratings;
revoke all on public.track_listens, public.track_play_events, public.track_impressions,
  public.track_ratings from public, anon, authenticated;
revoke all on sequence public.track_play_events_id_seq, public.track_impressions_id_seq from public, anon, authenticated;
alter table public.track_listens add column if not exists audio_version integer not null default 0;
alter table public.track_ratings add column if not exists audio_version integer not null default 0;
-- Keep ratings and listens from previous versions when a listener votes again.
alter table public.track_listens drop constraint if exists track_listens_track_id_user_id_key;
alter table public.track_ratings drop constraint if exists track_ratings_track_id_user_id_key;
create unique index if not exists listens_per_version on public.track_listens(track_id,user_id,audio_version);
create unique index if not exists ratings_per_version on public.track_ratings(track_id,user_id,audio_version);
alter table public.track_play_events
  add column if not exists audio_version integer not null default 0,
  add column if not exists actor text;
alter table public.track_impressions
  add column if not exists verified boolean not null default false,
  add column if not exists actor text;

create index if not exists recent_plays on public.track_play_events(actor, track_id, audio_version, completed_at);
create index if not exists recent_impressions on public.track_impressions(actor, track_id, viewed_at);

create policy "listeners can read their own listens" on public.track_listens for select to authenticated
using (user_id = auth.uid() and exists (
  select from public.tracks t where t.id = track_id and t.status = 'published'
    and t.audio_version = track_listens.audio_version));
grant select on public.track_listens to authenticated;

create policy "track ratings are public to read" on public.track_ratings for select
using (exists (select from public.tracks t where t.id = track_id and t.status = 'published'
  and t.audio_version = track_ratings.audio_version and t.created_by <> user_id));
grant select on public.track_ratings to anon, authenticated, service_role;
create policy "listeners can delete their own ratings" on public.track_ratings for delete to authenticated
using (user_id = auth.uid());
grant delete on public.track_ratings to authenticated;

create or replace function public.rate_track(p_track bigint, p_version integer, p_score numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
begin
  if p_score is null or p_score not between 0.1 and 10 or round(p_score, 1) <> p_score
    then raise exception 'Invalid score'; end if;
  perform from public.tracks t join public.track_listens l on l.track_id = t.id
    where t.id = p_track and t.status = 'published' and t.created_by <> viewer
      and t.audio_version = p_version and l.audio_version = p_version and l.user_id = viewer
    for share of t;
  if not found then raise exception 'Listen to this version before rating'; end if;
  insert into public.track_ratings (track_id, user_id, score, audio_version)
  values (p_track, viewer, p_score, p_version)
  on conflict (track_id, user_id, audio_version) do update set
    score = excluded.score, updated_at = now();
end $$;
revoke all on function public.rate_track(bigint,integer,numeric) from public, anon;
grant execute on function public.rate_track(bigint,integer,numeric) to authenticated;

create table if not exists public.signal_limits (
  actor text not null,
  kind text not null,
  minute timestamptz not null,
  used integer not null,
  primary key (actor,kind)
);
create index if not exists signal_limit_expiry on public.signal_limits(minute);
create table if not exists public.playback_sessions (
  id uuid primary key default gen_random_uuid(),
  actor text not null unique,
  user_id uuid references auth.users(id) on delete cascade,
  track_id bigint not null references public.tracks(id) on delete cascade,
  audio_version integer not null,
  started_at timestamptz not null default clock_timestamp(),
  last_report_at timestamptz,
  covered_ms integer not null default 0,
  counted boolean not null default false,
  finished boolean not null default false
);
create index if not exists session_expiry on public.playback_sessions(started_at);
alter table public.signal_limits enable row level security;
alter table public.playback_sessions enable row level security;
revoke all on public.signal_limits, public.playback_sessions from public, anon, authenticated;

create or replace function public.take_signal_quota(who text, action text, cost integer, maximum integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  bucket timestamptz := date_trunc('minute', clock_timestamp());
  total integer;
begin
  insert into public.signal_limits as q (actor, kind, minute, used)
    values (who, action, bucket, cost)
  on conflict (actor, kind) do update set minute = bucket,
    used = cost + case when q.minute = bucket then q.used else 0 end
  returning used into total;
  if total > maximum then raise exception 'Rate limited' using errcode = 'P0429'; end if;
  if random() < 0.01 then
    delete from public.signal_limits where minute < bucket - interval '1 day';
    delete from public.playback_sessions where started_at < bucket - interval '6 hours';
  end if;
end $$;
revoke all on function public.take_signal_quota(text,text,integer,integer) from public, anon, authenticated;

create or replace function public.record_impressions(p_actor text, p_user uuid, p_tracks bigint[], p_source text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if cardinality(p_tracks) not between 1 and 40 or p_source not in ('home','search')
    then raise exception 'Invalid impression batch'; end if;
  perform public.take_signal_quota(p_actor,'impression',cardinality(p_tracks),120);
  if p_user is null then perform public.take_signal_quota('guests','impression',cardinality(p_tracks),3000); end if;
  insert into public.track_impressions (track_id, user_id, actor, source, verified)
  select t.id, p_user, p_actor, p_source, true from public.tracks t
  where t.id = any(p_tracks) and t.status = 'published' and t.created_by is distinct from p_user
    and not exists (select from public.track_impressions i where i.actor = p_actor
      and i.track_id = t.id and i.viewed_at > now() - interval '30 minutes');
end $$;

create or replace function public.start_playback(p_actor text, p_user uuid, p_track bigint, p_version integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  session_id uuid;
begin
  perform public.take_signal_quota(p_actor,'start',1,20);
  if p_user is null then perform public.take_signal_quota('guests','start',1,300); end if;
  perform from public.tracks where id = p_track and status = 'published'
    and audio_version = p_version for share;
  if not found then raise exception 'Track unavailable'; end if;
  -- A single active session per actor prevents concurrent completion farming.
  insert into public.playback_sessions (actor, user_id, track_id, audio_version)
    values (p_actor,p_user,p_track,p_version)
  on conflict (actor) do update set id = excluded.id, user_id = excluded.user_id,
    track_id = excluded.track_id, audio_version = excluded.audio_version,
    started_at = excluded.started_at, last_report_at = null, covered_ms = 0, counted = false, finished = false
  returning id into session_id;
  return session_id;
end $$;

create or replace function public.report_playback(p_actor text, p_session uuid, p_ranges jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.playback_sessions;
  t public.tracks;
  covered integer;
  elapsed integer;
  delta integer;
  tolerance integer;
  reported_at timestamptz;
  effective boolean;
  complete boolean;
begin
  perform public.take_signal_quota(p_actor,'report',1,120);
  select * into s from public.playback_sessions where id = p_session and actor = p_actor
    and started_at > clock_timestamp() - interval '6 hours' for update;
  if not found then raise exception 'Playback session expired'; end if;
  select * into t from public.tracks where id = s.track_id and audio_version = s.audio_version
    and status = 'published' and duration_ms > 0 for share;
  if not found then raise exception 'Audio version unavailable'; end if;
  if jsonb_array_length(p_ranges) not between 1 and 128 then raise exception 'Bad ranges'; end if;

  -- Recompute the union of played intervals, clipping to the measured duration.
  -- A seek contributes no skipped time. Repeats never inflate coverage.
  select coalesce(sum(upper(span) - lower(span)),0) into covered
  from unnest((select range_agg(int4range(greatest(0, (r->>0)::int),
    least(t.duration_ms, (r->>1)::int), '[)'))
    from jsonb_array_elements(p_ranges) r
    where (r->>0)::int >= 0 and (r->>0)::int < least(t.duration_ms, (r->>1)::int))) span;
  reported_at := clock_timestamp();
  elapsed := floor(extract(epoch from (reported_at - s.started_at)) * 1000);
  delta := floor(extract(epoch from (reported_at - coalesce(s.last_report_at, s.started_at))) * 1000);
  -- Ten-second heartbeats. Waiting and then submitting a single full range
  -- cannot earn more than 15 s. Also cap by the lifetime of the session.
  tolerance := least(t.duration_ms * 3 / 100, 1500);
  covered := greatest(s.covered_ms, least(covered, elapsed + tolerance,
    s.covered_ms + least(15000, delta + case when s.last_report_at is null then tolerance else 0 end)));
  effective := covered >= least(30000, ceil(t.duration_ms * 0.9));
  complete := covered >= ceil(t.duration_ms * 0.9);
  if effective and not s.counted and t.created_by is distinct from s.user_id then
    insert into public.track_play_events (track_id, user_id, actor, audio_version)
    select t.id, s.user_id, p_actor, t.audio_version
    where not exists (select from public.track_play_events e where e.actor = p_actor
      and e.track_id = t.id and e.audio_version = t.audio_version
      and e.completed_at > now() - interval '30 minutes');
  end if;
  if complete and not s.finished and s.user_id is not null and t.created_by <> s.user_id then
    insert into public.track_listens (track_id, user_id, audio_version)
      values (t.id, s.user_id, t.audio_version)
    on conflict (track_id, user_id, audio_version) do update
      set completed_at = now();
  end if;
  update public.playback_sessions set counted = effective, finished = complete,
    last_report_at = reported_at, covered_ms = covered
    where id = s.id;
  return jsonb_build_object('effective',effective,'complete',complete,
    'eligible',coalesce(complete and t.created_by <> s.user_id,false));
end $$;

revoke all on function public.record_impressions(text,uuid,bigint[],text),
  public.start_playback(text,uuid,bigint,integer), public.report_playback(text,uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.record_impressions(text,uuid,bigint[],text),
  public.start_playback(text,uuid,bigint,integer), public.report_playback(text,uuid,jsonb)
  to service_role;

create or replace view public.track_play_stats as
select e.track_id, count(*)::bigint as play_count, count(distinct e.user_id)::bigint as unique_listener_count
from public.track_play_events e join public.tracks t on t.id = e.track_id
where t.status = 'published' and t.audio_version = e.audio_version and e.actor is not null
group by e.track_id;
grant select on public.track_play_stats to anon, authenticated;
