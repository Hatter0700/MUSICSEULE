-- Feedback and optional contact details never go through the public Data API.
create table if not exists public.beta_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  category text not null check (category in ('bug','idea','rights','account')),
  message text not null check (char_length(btrim(message)) between 5 and 1500),
  contact text check (char_length(contact) between 3 and 254),
  resolved_at timestamptz
);
create index if not exists beta_feedback_pending on public.beta_feedback (created_at)
  where resolved_at is null;
alter table public.beta_feedback enable row level security;
revoke all on public.beta_feedback from public, anon, authenticated;
grant select, update (resolved_at), delete, insert on public.beta_feedback to service_role;

create or replace function public.submit_beta_feedback(
  p_actor text, p_user uuid, p_category text, p_message text, p_contact text
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform public.take_signal_quota(p_actor, 'feedback', 1, 2);
  if p_user is null then
    perform public.take_signal_quota('guests', 'feedback', 1, 12);
  end if;
  insert into public.beta_feedback(user_id, category, message, contact)
    values (p_user, p_category, p_message, p_contact);
end $$;
revoke all on function public.submit_beta_feedback(text,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_beta_feedback(text,uuid,text,text,text) to service_role;
grant execute on function public.take_signal_quota(text,text,integer,integer) to service_role;
