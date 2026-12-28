-- Only the application running with the ECS role may attest an object's metadata.
-- Do not forge storage.objects rows for a second storage provider.
create table if not exists public.oss_track_assets (
  path text primary key,
  owner_id uuid not null,
  bytes bigint not null check (bytes between 1 and 52428800),
  mime text not null,
  retired boolean not null default false,
  created_at timestamptz not null default now(),
  check (split_part(path,'/',2) = owner_id::text and
    path ~ '^(audio|covers)/[a-f0-9-]+/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$')
);
alter table public.oss_track_assets enable row level security;
revoke all on public.oss_track_assets from public, anon, authenticated, service_role;
grant select, insert, update (retired) on public.oss_track_assets to service_role;

-- A separate, explicit switch keeps a schema upgrade compatible with v0.2.3.
create table if not exists public.track_storage_control (
  singleton boolean primary key default true check (singleton),
  oss_only boolean not null default false
);
insert into public.track_storage_control default values on conflict do nothing;
alter table public.track_storage_control enable row level security;
revoke all on public.track_storage_control from public, anon, authenticated, service_role;
grant select on public.track_storage_control to authenticated, service_role;
drop policy if exists "read storage mode" on public.track_storage_control;
create policy "read storage mode" on public.track_storage_control for select to authenticated using (true);
drop policy if exists "stop legacy uploads" on storage.objects;
create policy "stop legacy uploads" on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'track-assets' or
  exists (select from public.track_storage_control where not oss_only));

-- Serialize deletion with attachment. Retired names stay reserved, even when
-- an old copy is still present in Supabase during the rollback window.
create or replace function public.guard_oss_retirement()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if old.retired and not new.retired then raise exception 'Invalid asset restore'; end if;
  if new.retired and exists (
    select from public.tracks t where t.created_by = old.owner_id
    and (right(t.audio_url,length(old.path)) = old.path or right(t.cover_url,length(old.path)) = old.path)
  ) then raise exception 'Invalid deletion of referenced asset'; end if;
  return new;
end $$;
revoke all on function public.guard_oss_retirement() from public, anon, authenticated;
drop trigger if exists guard_oss_retirement on public.oss_track_assets;
create trigger guard_oss_retirement before update of retired on public.oss_track_assets
for each row execute function public.guard_oss_retirement();

-- Preserve v0.2.0 versioning and authorization. New OSS uploads use a reserved
-- basename. A client cannot substitute a Storage row for an OSS receipt.
create or replace function public.validate_track_assets()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  folder text;
  asset text;
  meta jsonb;
  use_oss boolean;
begin
  select oss_only into strict use_oss from public.track_storage_control for share;
  foreach folder in array array['audio','covers'] loop
    if folder = 'audio' then
      asset := new.audio_url;
      if tg_op = 'UPDATE' and asset is not distinct from old.audio_url then continue; end if;
    else
      asset := new.cover_url;
      if asset is null or (tg_op = 'UPDATE' and asset is not distinct from old.cover_url) then continue; end if;
    end if;
    if split_part(asset,'/',1) <> folder or split_part(asset,'/',2) <> new.created_by::text then
      raise exception 'Invalid asset owner';
    end if;
    if use_oss then
      select case when not a.retired then jsonb_build_object('size',a.bytes,'mimetype',a.mime) end
        into meta from public.oss_track_assets a
        where a.path = asset and a.owner_id = new.created_by for update;
    else
      select metadata into meta from storage.objects where bucket_id = 'track-assets'
        and name = asset and owner_id = new.created_by::text;
    end if;
    if meta is null or exists (
      select from public.tracks t where t.created_by = new.created_by and t.id <> new.id
        and (right(t.audio_url,length(asset)) = asset or right(t.cover_url,length(asset)) = asset)
    ) then raise exception 'Invalid or reused asset'; end if;
    if folder = 'audio' then
      if not coalesce((meta->>'size')::bigint between 1 and 52428800 and
          meta->>'mimetype' in ('audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/flac','audio/x-flac'),false)
        then raise exception 'Invalid audio asset'; end if;
      new.audio_file_size := (meta->>'size')::bigint;
      new.audio_mime_type := meta->>'mimetype';
      new.duration_ms := null;
      if tg_op = 'UPDATE' then new.audio_version := old.audio_version + 1; end if;
    else
      if not coalesce((meta->>'size')::bigint between 1 and 5242880 and
          meta->>'mimetype' in ('image/jpeg','image/png','image/webp'),false)
        then raise exception 'Invalid cover asset'; end if;
      new.cover_file_size := (meta->>'size')::bigint;
      new.cover_mime_type := meta->>'mimetype';
    end if;
  end loop;
  return new;
end $$;
revoke all on function public.validate_track_assets() from public, anon, authenticated;
