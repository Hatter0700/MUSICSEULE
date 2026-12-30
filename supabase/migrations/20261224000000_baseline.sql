-- New installations only. The upgrade migration handles existing 0.1 databases.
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
create policy "profiles are public to read"
on public.profiles
for select
using (true);

drop policy if exists "users can create their own profile" on public.profiles;
create policy "users can create their own profile"
on public.profiles
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "users can update their own public profile" on public.profiles;
create policy "users can update their own public profile"
on public.profiles
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

revoke insert, update on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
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

create table if not exists public.track_listens (
  id bigint generated always as identity primary key,
  track_id bigint not null references public.tracks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  completed_at timestamptz not null default now(),
  unique (track_id, user_id)
);

alter table public.track_listens enable row level security;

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

drop policy if exists "users can read their own playlists" on public.playlists;
create policy "users can read their own playlists"
on public.playlists
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "users can create their own playlists" on public.playlists;
create policy "users can create their own playlists"
on public.playlists
for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "users can update their own playlists" on public.playlists;
create policy "users can update their own playlists"
on public.playlists
for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "users can delete their own playlists" on public.playlists;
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

drop policy if exists "users can read tracks in their own playlists" on public.playlist_tracks;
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

drop policy if exists "users can add tracks to their own playlists" on public.playlist_tracks;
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

drop policy if exists "users can reorder tracks in their own playlists" on public.playlist_tracks;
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

drop policy if exists "users can remove tracks from their own playlists" on public.playlist_tracks;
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
