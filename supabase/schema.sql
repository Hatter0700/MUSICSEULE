create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'listener' check (role in ('listener', 'artist')),
  display_name text,
  avatar_url text,
  bio text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles are public to read" on public.profiles;
drop policy if exists "users can create their own profile" on public.profiles;
drop policy if exists "users can update their own public profile" on public.profiles;

create policy "profiles are public to read"
on public.profiles
for select
using (true);

create policy "users can create their own profile"
on public.profiles
for insert
to authenticated
with check (auth.uid() = user_id);

create policy "users can update their own public profile"
on public.profiles
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

revoke update on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert on public.profiles to authenticated;
grant update (display_name, avatar_url, bio, updated_at) on public.profiles to authenticated;

create or replace function public.get_current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select profiles.role
      from public.profiles
      where profiles.user_id = auth.uid()
    ),
    'listener'
  );
$$;

grant execute on function public.get_current_user_role() to anon, authenticated;

create table if not exists public.tracks (
  id bigint generated always as identity primary key,
  title text not null,
  artist_name text not null,
  description text,
  cover_url text,
  audio_url text not null,
  status text not null default 'published' check (status in ('draft', 'published')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  rights_confirmed boolean not null default false,
  rights_confirmed_at timestamptz,
  audio_file_size bigint,
  cover_file_size bigint,
  audio_mime_type text,
  cover_mime_type text
);

alter table public.tracks
add column if not exists rights_confirmed boolean not null default false,
add column if not exists rights_confirmed_at timestamptz,
add column if not exists audio_file_size bigint,
add column if not exists cover_file_size bigint,
add column if not exists audio_mime_type text,
add column if not exists cover_mime_type text;

alter table public.tracks enable row level security;

create policy "published tracks are public to read"
on public.tracks
for select
using (status = 'published');

drop policy if exists "owners can read their own tracks" on public.tracks;

create policy "owners can read their own tracks"
on public.tracks
for select
to authenticated
using (auth.uid() = created_by);

drop policy if exists "artists can insert their own tracks" on public.tracks;
drop policy if exists "owners can update their own tracks" on public.tracks;
drop policy if exists "owners can delete their own tracks" on public.tracks;

create policy "artists can insert their own tracks"
on public.tracks
for insert
to authenticated
with check (
  auth.uid() = created_by
  and public.get_current_user_role() = 'artist'
);

create policy "owners can update their own tracks"
on public.tracks
for update
to authenticated
using (
  auth.uid() = created_by
  and public.get_current_user_role() = 'artist'
)
with check (
  auth.uid() = created_by
  and public.get_current_user_role() = 'artist'
);

create policy "owners can delete their own tracks"
on public.tracks
for delete
to authenticated
using (
  auth.uid() = created_by
  and public.get_current_user_role() = 'artist'
);

insert into storage.buckets (id, name, public)
values ('track-assets', 'track-assets', true)
on conflict (id) do nothing;

create policy "track assets are public to read"
on storage.objects
for select
using (bucket_id = 'track-assets');

create policy "authenticated users can upload track assets"
on storage.objects
for insert
to authenticated
with check (bucket_id = 'track-assets');

create policy "owners can update their own track assets"
on storage.objects
for update
to authenticated
using (bucket_id = 'track-assets' and owner = auth.uid())
with check (bucket_id = 'track-assets' and owner = auth.uid());

create policy "owners can delete their own track assets"
on storage.objects
for delete
to authenticated
using (bucket_id = 'track-assets' and owner = auth.uid());

create table if not exists public.track_ratings (
  id bigint generated always as identity primary key,
  track_id bigint not null references public.tracks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  score numeric(3,1) not null check (score > 0 and score <= 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (track_id, user_id)
);

alter table public.track_ratings enable row level security;

drop policy if exists "listeners can insert one rating per track" on public.track_ratings;
drop policy if exists "listeners can update their own ratings" on public.track_ratings;
drop policy if exists "listeners can delete their own ratings" on public.track_ratings;

create policy "track ratings are public to read"
on public.track_ratings
for select
using (true);

create policy "listeners can insert one rating per track"
on public.track_ratings
for insert
to authenticated
with check (
  auth.uid() = user_id
  and public.get_current_user_role() = 'listener'
);

create policy "listeners can update their own ratings"
on public.track_ratings
for update
to authenticated
using (
  auth.uid() = user_id
  and public.get_current_user_role() = 'listener'
)
with check (
  auth.uid() = user_id
  and public.get_current_user_role() = 'listener'
);

create policy "listeners can delete their own ratings"
on public.track_ratings
for delete
to authenticated
using (
  auth.uid() = user_id
  and public.get_current_user_role() = 'listener'
);

create table if not exists public.track_listens (
  id bigint generated always as identity primary key,
  track_id bigint not null references public.tracks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  completed_at timestamptz not null default now(),
  unique (track_id, user_id)
);

alter table public.track_listens enable row level security;

drop policy if exists "listeners can insert their own listens" on public.track_listens;

create policy "listeners can read their own listens"
on public.track_listens
for select
to authenticated
using (auth.uid() = user_id);

create policy "listeners can insert their own listens"
on public.track_listens
for insert
to authenticated
with check (
  auth.uid() = user_id
  and public.get_current_user_role() = 'listener'
);

create table if not exists public.track_play_events (
  id bigint generated always as identity primary key,
  track_id bigint not null references public.tracks(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  completed_at timestamptz not null default now()
);

alter table public.track_play_events enable row level security;

create index if not exists track_play_events_track_id_idx
on public.track_play_events (track_id);

create index if not exists track_play_events_completed_at_idx
on public.track_play_events (completed_at desc);

create policy "anyone can record completed plays"
on public.track_play_events
for insert
to anon, authenticated
with check (user_id is null or auth.uid() = user_id);

grant insert on public.track_play_events to anon, authenticated;
grant usage, select on sequence public.track_play_events_id_seq to anon, authenticated;

create or replace view public.track_play_stats as
select
  track_id,
  count(*)::bigint as play_count,
  count(distinct user_id)::bigint as unique_listener_count
from public.track_play_events
group by track_id;

grant select on public.track_play_stats to anon, authenticated;

create table if not exists public.track_comments (
  id bigint generated always as identity primary key,
  track_id bigint not null references public.tracks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(trim(content)) > 0 and char_length(content) <= 500),
  status text not null default 'visible' check (status in ('visible', 'pending', 'hidden')),
  moderation_status text not null default 'not_required' check (
    moderation_status in ('not_required', 'pending', 'approved', 'rejected')
  ),
  moderation_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.track_comments enable row level security;

create index if not exists track_comments_track_id_created_at_idx
on public.track_comments (track_id, created_at desc);

create index if not exists track_comments_user_id_idx
on public.track_comments (user_id);

create policy "visible comments are public to read"
on public.track_comments
for select
using (status = 'visible');

create policy "authenticated users can insert their own visible comments"
on public.track_comments
for insert
to authenticated
with check (
  auth.uid() = user_id
  and status = 'visible'
  and moderation_status = 'not_required'
);

create policy "users can update their own comments"
on public.track_comments
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "users can delete their own comments"
on public.track_comments
for delete
to authenticated
using (auth.uid() = user_id);

grant select on public.track_comments to anon, authenticated;
grant insert, update, delete on public.track_comments to authenticated;
grant usage, select on sequence public.track_comments_id_seq to authenticated;

create table if not exists public.playlists (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0 and char_length(name) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.playlists enable row level security;

create index if not exists playlists_user_id_created_at_idx
on public.playlists (user_id, created_at desc);

create policy "users can read their own playlists"
on public.playlists
for select
to authenticated
using (auth.uid() = user_id);

create policy "users can create their own playlists"
on public.playlists
for insert
to authenticated
with check (auth.uid() = user_id);

create policy "users can update their own playlists"
on public.playlists
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "users can delete their own playlists"
on public.playlists
for delete
to authenticated
using (auth.uid() = user_id);

grant select, insert, update, delete on public.playlists to authenticated;
grant usage, select on sequence public.playlists_id_seq to authenticated;

create table if not exists public.playlist_tracks (
  id bigint generated always as identity primary key,
  playlist_id bigint not null references public.playlists(id) on delete cascade,
  track_id bigint not null references public.tracks(id) on delete cascade,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  unique (playlist_id, track_id)
);

alter table public.playlist_tracks enable row level security;

create index if not exists playlist_tracks_playlist_position_idx
on public.playlist_tracks (playlist_id, position asc, added_at asc);

create index if not exists playlist_tracks_track_id_idx
on public.playlist_tracks (track_id);

create policy "users can read tracks in their own playlists"
on public.playlist_tracks
for select
to authenticated
using (
  exists (
    select 1
    from public.playlists
    where playlists.id = playlist_tracks.playlist_id
      and playlists.user_id = auth.uid()
  )
);

create policy "users can add tracks to their own playlists"
on public.playlist_tracks
for insert
to authenticated
with check (
  exists (
    select 1
    from public.playlists
    where playlists.id = playlist_tracks.playlist_id
      and playlists.user_id = auth.uid()
  )
);

create policy "users can reorder tracks in their own playlists"
on public.playlist_tracks
for update
to authenticated
using (
  exists (
    select 1
    from public.playlists
    where playlists.id = playlist_tracks.playlist_id
      and playlists.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.playlists
    where playlists.id = playlist_tracks.playlist_id
      and playlists.user_id = auth.uid()
  )
);

create policy "users can remove tracks from their own playlists"
on public.playlist_tracks
for delete
to authenticated
using (
  exists (
    select 1
    from public.playlists
    where playlists.id = playlist_tracks.playlist_id
      and playlists.user_id = auth.uid()
  )
);

grant select, insert, update, delete on public.playlist_tracks to authenticated;
grant usage, select on sequence public.playlist_tracks_id_seq to authenticated;

create table if not exists public.track_impressions (
  id bigint generated always as identity primary key,
  track_id bigint not null references public.tracks(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  source text not null default 'home' check (source in ('home', 'search', 'track_detail')),
  viewed_at timestamptz not null default now()
);

alter table public.track_impressions enable row level security;

create index if not exists track_impressions_track_id_idx
on public.track_impressions (track_id);

create index if not exists track_impressions_viewed_at_idx
on public.track_impressions (viewed_at desc);

create policy "anyone can record track impressions"
on public.track_impressions
for insert
to anon, authenticated
with check (user_id is null or auth.uid() = user_id);

grant insert on public.track_impressions to anon, authenticated;
grant usage, select on sequence public.track_impressions_id_seq to anon, authenticated;

create or replace view public.track_recommendation_scores as
with
rating_summary as (
  select
    track_id,
    avg(score)::numeric as average_score,
    count(*)::bigint as rating_count
  from public.track_ratings
  group by track_id
),
comment_summary as (
  select
    track_id,
    count(*)::bigint as comment_count
  from public.track_comments
  where status = 'visible'
  group by track_id
),
playlist_summary as (
  select
    track_id,
    count(*)::bigint as playlist_add_count
  from public.playlist_tracks
  group by track_id
),
impression_summary as (
  select
    track_id,
    count(*)::bigint as impression_count
  from public.track_impressions
  group by track_id
),
global_stats as (
  select
    coalesce(avg(score), 7.0)::numeric as global_average_score,
    greatest(count(*)::numeric, 1) as total_rating_count
  from public.track_ratings
),
total_impressions as (
  select greatest(count(*)::numeric, 1) as total_impression_count
  from public.track_impressions
),
base as (
  select
    tracks.id as track_id,
    coalesce(rating_summary.average_score, global_stats.global_average_score) as average_score,
    coalesce(rating_summary.rating_count, 0)::bigint as rating_count,
    coalesce(track_play_stats.play_count, 0)::bigint as play_count,
    coalesce(track_play_stats.unique_listener_count, 0)::bigint as unique_listener_count,
    coalesce(comment_summary.comment_count, 0)::bigint as comment_count,
    coalesce(playlist_summary.playlist_add_count, 0)::bigint as playlist_add_count,
    coalesce(impression_summary.impression_count, 0)::bigint as impression_count,
    tracks.created_at,
    global_stats.global_average_score,
    total_impressions.total_impression_count
  from public.tracks
  cross join global_stats
  cross join total_impressions
  left join rating_summary on rating_summary.track_id = tracks.id
  left join public.track_play_stats on track_play_stats.track_id = tracks.id
  left join comment_summary on comment_summary.track_id = tracks.id
  left join playlist_summary on playlist_summary.track_id = tracks.id
  left join impression_summary on impression_summary.track_id = tracks.id
  where tracks.status = 'published'
),
scored as (
  select
    base.*,
    (
      (base.rating_count::numeric / (base.rating_count::numeric + 5.0)) * base.average_score
      + (5.0 / (base.rating_count::numeric + 5.0)) * base.global_average_score
    ) as bayesian_quality_score,
    least(
      10.0,
      (
        0.35 * ln(1 + base.play_count::numeric)
        + 0.30 * ln(1 + base.comment_count::numeric)
        + 0.35 * ln(1 + base.playlist_add_count::numeric)
      ) * 10.0 / ln(11.0)
    ) as engagement_score,
    (
      10.0
      * exp(-greatest(extract(epoch from (now() - base.created_at)) / 86400.0, 0) / 30.0)
    ) as freshness_score,
    (
      (
        (base.rating_count::numeric / (base.rating_count::numeric + 5.0)) * base.average_score
        + (5.0 / (base.rating_count::numeric + 5.0)) * base.global_average_score
      )
      / sqrt(1 + greatest(base.impression_count, base.play_count)::numeric)
    ) as discovery_boost_score,
    least(
      10.0,
      10.0 * sqrt(ln(base.total_impression_count + 2.0) / (base.impression_count::numeric + 1.0))
    ) as exploration_score
  from base
)
select
  track_id,
  average_score,
  rating_count,
  play_count,
  unique_listener_count,
  comment_count,
  playlist_add_count,
  impression_count,
  bayesian_quality_score,
  engagement_score,
  freshness_score,
  discovery_boost_score,
  exploration_score,
  (
    0.45 * bayesian_quality_score
    + 0.20 * engagement_score
    + 0.15 * discovery_boost_score
    + 0.10 * freshness_score
    + 0.10 * exploration_score
  ) as recommendation_score
from scored;

grant select on public.track_recommendation_scores to anon, authenticated;
