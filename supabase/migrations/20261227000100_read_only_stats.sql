-- Retain the aggregate views for public stats without exposing their input tables.
-- Hosted projects can grant DML to API roles by default, even on aggregate views.
revoke all on public.track_play_stats, public.track_recommendation_scores
  from public, anon, authenticated;
grant select on public.track_play_stats, public.track_recommendation_scores
  to anon, authenticated;
alter view public.track_play_stats set (security_barrier = true);
alter view public.track_recommendation_scores set (security_barrier = true);
