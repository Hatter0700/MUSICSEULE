-- Only after the final copy and verification under a write freeze.
begin;
lock table public.tracks in share row exclusive mode;
do $$
begin
  if not exists (select from public.track_storage_control where not oss_only) then
    raise exception 'Expected Supabase storage mode';
  end if;
  if exists (
    select from public.tracks t
    cross join lateral (values ('audio',t.audio_url),('covers',t.cover_url)) as f(folder,src)
    where (f.folder = 'audio' or f.src is not null) and not exists (
      select from public.oss_track_assets a
      where a.owner_id = t.created_by and not a.retired
        and split_part(a.path,'/',1) = f.folder
        and a.path = regexp_replace(f.src, '^.*/storage/v1/object/public/track-assets/', '')
    )
  ) then raise exception 'Incomplete OSS inventory'; end if;
  update public.track_storage_control set oss_only = true where singleton;
end $$;
commit;
