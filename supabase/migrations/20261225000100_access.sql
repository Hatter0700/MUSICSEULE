-- 0.2.0. Existing 0.1 installations start here. Retain historical rows.
revoke insert, update, delete on public.profiles from public, anon, authenticated;
grant insert (user_id, display_name, avatar_url, bio) on public.profiles to authenticated;
grant update (display_name, avatar_url, bio, updated_at) on public.profiles to authenticated;
-- Self-service activation is explicit. Auth metadata never confers privileges.
create or replace function public.enable_artist()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  insert into public.profiles (user_id, role) values (auth.uid(), 'artist')
  on conflict (user_id) do update set role = 'artist', updated_at = now();
end $$;
revoke all on function public.enable_artist() from public, anon;
grant execute on function public.enable_artist() to authenticated;

alter table public.tracks drop constraint if exists tracks_status_check;
alter table public.tracks add constraint tracks_status_check check (status in ('draft','published','blocked'));
alter table public.tracks
  add column if not exists audio_version integer not null default 1,
  add column if not exists duration_ms integer check (duration_ms > 0);

drop policy if exists "published tracks are public to read" on public.tracks;
drop policy if exists "owners can read their own tracks" on public.tracks;
drop policy if exists "artists can insert their own tracks" on public.tracks;
drop policy if exists "owners can update their own tracks" on public.tracks;
drop policy if exists "owners can delete their own tracks" on public.tracks;

create policy "published tracks are public to read" on public.tracks for select
using (status = 'published');
create policy "owners can read their own tracks" on public.tracks for select to authenticated
using (auth.uid() = created_by);
create policy "artists can insert their own tracks" on public.tracks for insert to authenticated
with check (created_by = auth.uid() and public.get_current_user_role() = 'artist'
  and status <> 'blocked' and rights_confirmed);
create policy "owners can update their own tracks" on public.tracks for update to authenticated
using (created_by = auth.uid() and public.get_current_user_role() = 'artist' and status <> 'blocked')
with check (created_by = auth.uid() and status <> 'blocked' and (status = 'draft' or rights_confirmed));
create policy "owners can delete their own tracks" on public.tracks for delete to authenticated
using (created_by = auth.uid() and public.get_current_user_role() = 'artist');

revoke all on public.tracks from public, anon, authenticated;
grant select on public.tracks to anon, authenticated;
grant insert (title, artist_name, description, audio_url, cover_url, created_by, status,
  rights_confirmed, rights_confirmed_at, audio_file_size, cover_file_size, audio_mime_type, cover_mime_type),
  update (title, artist_name, description, audio_url, cover_url, status,
  rights_confirmed, rights_confirmed_at, audio_file_size, cover_file_size, audio_mime_type, cover_mime_type),
  delete on public.tracks to authenticated;
grant usage on sequence public.tracks_id_seq to authenticated;
grant select, update, delete on public.tracks to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('track-assets', 'track-assets', false, 52428800,
  array['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/flac','audio/x-flac',
        'image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "track assets are public to read" on storage.objects;
drop policy if exists "authenticated users can upload track assets" on storage.objects;
drop policy if exists "owners can update their own track assets" on storage.objects;
drop policy if exists "owners can delete their own track assets" on storage.objects;
drop policy if exists "owners can read their own track assets" on storage.objects;

-- No overwrite policy. A replacement gets a new path and audio version.
create policy "authenticated users can upload track assets" on storage.objects for insert to authenticated
with check (
  bucket_id = 'track-assets' and public.get_current_user_role() = 'artist'
  and split_part(name, '/', 2) = auth.uid()::text
  and (name ~* '^audio/[^/]+/[a-z0-9_-][a-z0-9_.-]*[.](mp3|wav|ogg|flac)$'
    or name ~* '^covers/[^/]+/[a-z0-9_-][a-z0-9_.-]*[.](jpg|jpeg|png|webp)$')
);
create policy "owners can read their own track assets" on storage.objects for select to authenticated
using (bucket_id = 'track-assets' and owner_id = auth.uid()::text
  and not exists (select from public.tracks t where t.created_by = auth.uid()
    and (right(t.audio_url, length(name)) = name or right(t.cover_url, length(name)) = name)));
create policy "owners can delete their own track assets" on storage.objects for delete to authenticated
using (bucket_id = 'track-assets' and owner_id = auth.uid()::text
  and not exists (select from public.tracks t where t.created_by = auth.uid()
    and (right(t.audio_url, length(name)) = name or right(t.cover_url, length(name)) = name)));

-- Check the storage service's object metadata at attachment time. Upload preflight
-- can run before metadata exists. Never trust client-supplied file sizes.
create or replace function public.validate_track_assets()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb;
begin
  if tg_op = 'INSERT' or new.audio_url is distinct from old.audio_url then
    if exists (select from public.tracks t where t.created_by = new.created_by
      and right(t.audio_url, length(new.audio_url)) = new.audio_url and t.id <> new.id)
      then raise exception 'Invalid reused audio asset'; end if;
    select metadata into meta from storage.objects where bucket_id = 'track-assets'
      and name = new.audio_url and owner_id = new.created_by::text
      and split_part(name, '/', 1) = 'audio' and split_part(name, '/', 2) = new.created_by::text;
    if not coalesce((meta->>'size')::bigint between 1 and 52428800 and
        meta->>'mimetype' in ('audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/flac','audio/x-flac'), false)
      then raise exception 'Invalid audio asset'; end if;
    new.audio_file_size := (meta->>'size')::bigint;
    new.audio_mime_type := meta->>'mimetype';
    new.duration_ms := null;
    if tg_op = 'UPDATE' then new.audio_version := old.audio_version + 1; end if;
  end if;
  if new.cover_url is not null and (tg_op = 'INSERT' or new.cover_url is distinct from old.cover_url) then
    if exists (select from public.tracks t where t.created_by = new.created_by
      and right(t.cover_url, length(new.cover_url)) = new.cover_url and t.id <> new.id)
      then raise exception 'Invalid reused cover asset'; end if;
    select metadata into meta from storage.objects where bucket_id = 'track-assets'
      and name = new.cover_url and owner_id = new.created_by::text
      and split_part(name, '/', 1) = 'covers' and split_part(name, '/', 2) = new.created_by::text;
    if not coalesce((meta->>'size')::bigint between 1 and 5242880 and
        meta->>'mimetype' in ('image/jpeg','image/png','image/webp'), false)
      then raise exception 'Invalid cover asset'; end if;
    new.cover_file_size := (meta->>'size')::bigint;
    new.cover_mime_type := meta->>'mimetype';
  end if;
  return new;
end $$;
revoke all on function public.validate_track_assets() from public, anon, authenticated;
drop trigger if exists validate_track_assets on public.tracks;
create trigger validate_track_assets before insert or update of audio_url, cover_url on public.tracks
for each row execute function public.validate_track_assets();

drop policy if exists "visible comments are public to read" on public.track_comments;
drop policy if exists "authenticated users can insert their own visible comments" on public.track_comments;
drop policy if exists "users can update their own comments" on public.track_comments;
drop policy if exists "users can delete their own comments" on public.track_comments;
create policy "visible comments are public to read" on public.track_comments for select
using (status = 'visible' and exists (select from public.tracks t where t.id = track_id and t.status = 'published'));
create policy "authenticated users can insert their own visible comments" on public.track_comments for insert to authenticated
with check (user_id = auth.uid() and status = 'visible' and moderation_status = 'not_required'
  and exists (select from public.tracks t where t.id = track_id and t.status = 'published'));
create policy "users can update their own comments" on public.track_comments for update to authenticated
using (user_id = auth.uid() and status = 'visible' and moderation_status = 'not_required')
with check (user_id = auth.uid() and status = 'visible' and moderation_status = 'not_required');
create policy "users can delete their own comments" on public.track_comments for delete to authenticated
using (user_id = auth.uid());
revoke all on public.track_comments from public, anon, authenticated;
grant select on public.track_comments to anon, authenticated;
grant insert (track_id, user_id, content), update (content), delete on public.track_comments to authenticated;
grant usage on sequence public.track_comments_id_seq to authenticated;
