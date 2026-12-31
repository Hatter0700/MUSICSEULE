-- A page is explicitly published by its artist. No account fields are copied.
create table if not exists public.artist_pages (
  artist_id uuid primary key references public.profiles(user_id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 50 and name ~ '[^[:space:]]'),
  city text not null default '' check (char_length(city) <= 40),
  genres text not null default '' check (char_length(genres) <= 80),
  bio text not null default '' check (char_length(bio) <= 1200),
  website text not null default '' check (char_length(website) <= 400 and
    (website = '' or website ~ '^https://[^/[:space:]]+[^[:space:]]*$')),
  theme text not null default 'tide' check (theme in ('tide','amber','iris','moss')),
  avatar text,
  banner text,
  pinned_id bigint references public.tracks(id) on delete set null,
  note text not null default '' check (char_length(note) <= 160),
  check (avatar is null or avatar ~ ('^' || artist_id::text || '/avatar-[a-f0-9-]{36}[.]jpg$')),
  check (banner is null or banner ~ ('^' || artist_id::text || '/banner-[a-f0-9-]{36}[.]jpg$'))
);
create index if not exists artist_pages_pin on public.artist_pages(pinned_id) where pinned_id is not null;
create index if not exists tracks_artist_published on public.tracks(created_by,created_at desc,id desc)
  where status='published';
alter table public.artist_pages enable row level security;
revoke all on public.artist_pages from public, anon, authenticated;
grant select on public.artist_pages to anon, authenticated;
grant insert,update,delete on public.artist_pages to authenticated;
grant select,update,delete on public.artist_pages to service_role;

drop policy if exists read_artist_page on public.artist_pages;
create policy read_artist_page on public.artist_pages for select to anon, authenticated using (true);
drop policy if exists create_artist_page on public.artist_pages;
create policy create_artist_page on public.artist_pages for insert to authenticated
  with check (artist_id=(select auth.uid()) and (select public.get_current_user_role())='artist');
drop policy if exists update_artist_page on public.artist_pages;
create policy update_artist_page on public.artist_pages for update to authenticated
  using (artist_id=(select auth.uid()) and (select public.get_current_user_role())='artist')
  with check (artist_id=(select auth.uid()) and (select public.get_current_user_role())='artist');
drop policy if exists remove_artist_page on public.artist_pages;
create policy remove_artist_page on public.artist_pages for delete to authenticated
  using (artist_id=(select auth.uid()));

-- Only explicitly linked images are readable by visitors. Replacements have fresh paths.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('artist-images','artist-images',false,2097152,array['image/jpeg'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists artist_image_insert on storage.objects;
create policy artist_image_insert on storage.objects for insert to authenticated
  with check (bucket_id='artist-images' and (select public.get_current_user_role())='artist'
    and name ~ ('^' || (select auth.uid())::text || '/(avatar|banner)-[a-f0-9-]{36}[.]jpg$'));
drop policy if exists artist_image_read on storage.objects;
create policy artist_image_read on storage.objects for select to anon, authenticated
  using (bucket_id='artist-images' and (
    owner_id=(select auth.uid())::text or exists (
      select from public.artist_pages p where p.artist_id::text=split_part(objects.name,'/',1)
      and objects.name in (p.avatar,p.banner))));
drop policy if exists artist_image_remove on storage.objects;
create policy artist_image_remove on storage.objects for delete to authenticated
  using (bucket_id='artist-images' and owner_id=(select auth.uid())::text and not exists (
    select from public.artist_pages p where p.artist_id=(select auth.uid())
    and objects.name in (p.avatar,p.banner)));

create or replace function public.check_artist_page() returns trigger
language plpgsql set search_path='' as $$
declare image_path text;
begin
  if new.pinned_id is null then
    new.note := '';
  else
    perform 1 from public.tracks t where t.id=new.pinned_id
      and t.created_by=new.artist_id and t.status='published' for share;
    if not found then raise exception 'Invalid featured track'; end if;
  end if;
  if tg_op='UPDATE' and new.avatar is not distinct from old.avatar
    and new.banner is not distinct from old.banner then return new; end if;
  foreach image_path in array array[new.avatar,new.banner] loop
    if image_path is not null and not exists (
      select from storage.objects o where o.bucket_id='artist-images' and o.name=image_path
        and o.owner_id=new.artist_id::text and o.metadata->>'mimetype'='image/jpeg'
        and (o.metadata->>'size')::bigint between 1 and 2097152
    ) then raise exception 'Invalid artist image'; end if;
  end loop;
  return new;
end $$;
revoke all on function public.check_artist_page() from public,anon,authenticated;
drop trigger if exists check_artist_page on public.artist_pages;
create trigger check_artist_page before insert or update on public.artist_pages
  for each row execute function public.check_artist_page();

-- Do not leave a reference or its recommendation visible after a takedown.
create or replace function public.unpin_artist_track() returns trigger
language plpgsql set search_path='' as $$
begin
  update public.artist_pages set pinned_id=null where pinned_id=old.id;
  return new;
end $$;
revoke all on function public.unpin_artist_track() from public,anon,authenticated;
drop trigger if exists unpin_artist_track on public.tracks;
create trigger unpin_artist_track after update of status on public.tracks
  for each row when (old.status='published' and new.status<>'published')
  execute function public.unpin_artist_track();

create table if not exists public.artist_follows (
  listener_id uuid not null references auth.users(id) on delete cascade,
  artist_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(listener_id,artist_id),
  check(listener_id<>artist_id)
);
create index if not exists artist_follows_artist on public.artist_follows(artist_id);
alter table public.artist_follows enable row level security;
revoke all on public.artist_follows from public,anon,authenticated;
grant select, insert(listener_id,artist_id), delete on public.artist_follows to authenticated;
grant select on public.artist_follows to service_role;
drop policy if exists read_my_follows on public.artist_follows;
create policy read_my_follows on public.artist_follows for select to authenticated
  using (listener_id=(select auth.uid()));
drop policy if exists follow_artist on public.artist_follows;
create policy follow_artist on public.artist_follows for insert to authenticated
  with check (listener_id=(select auth.uid()) and (
    exists (select from public.artist_pages p where p.artist_id=artist_follows.artist_id)
    or exists (select from public.tracks t where t.created_by=artist_follows.artist_id and t.status='published')));
drop policy if exists unfollow_artist on public.artist_follows;
create policy unfollow_artist on public.artist_follows for delete to authenticated
  using (listener_id=(select auth.uid()));

create or replace view public.followed_artists with (security_invoker=true) as
  select f.artist_id, f.created_at as followed_at, coalesce(p.name,t.artist_name) as name,
    p.avatar, p.city, p.theme, t.title, t.id as track_id, t.created_at as released_at
  from public.artist_follows f left join public.artist_pages p on p.artist_id=f.artist_id
  left join lateral (
    select id, title, artist_name, created_at from public.tracks
    where created_by=f.artist_id and status='published'
    order by created_at desc, id desc limit 1
  ) t on true;
revoke all on public.followed_artists from public,anon,authenticated;
grant select on public.followed_artists to authenticated;
