create or replace view public.track_recommendation_scores as
with
trusted_ratings as (
  select r.* from public.track_ratings r
  join public.tracks t on t.id = r.track_id and t.audio_version = r.audio_version
  where t.status = 'published' and r.user_id <> t.created_by
),
rating_summary as (
  select
    track_id,
    avg(score)::numeric as average_score,
    count(*)::bigint as rating_count
  from trusted_ratings
  group by track_id
),
comment_summary as (
  select
    track_id,
    count(distinct c.user_id)::bigint as comment_count
  from public.track_comments c join public.tracks t on t.id = c.track_id
  where c.status = 'visible' and c.user_id <> t.created_by
  group by track_id
),
playlist_summary as (
  select
    track_id,
    count(distinct p.user_id)::bigint as playlist_add_count
  from public.playlist_tracks pt join public.playlists p on p.id = pt.playlist_id
  join public.tracks t on t.id = pt.track_id
  where p.user_id <> t.created_by
  group by track_id
),
impression_summary as (
  select
    track_id,
    count(*)::bigint as impression_count
  from public.track_impressions i join public.tracks t on t.id = i.track_id
  where i.verified and i.user_id <> t.created_by and t.status = 'published'
  group by track_id
),
global_stats as (
  select
    coalesce(avg(score), 7.0)::numeric as global_average_score,
    greatest(count(*)::numeric, 1) as total_rating_count
  from trusted_ratings
),
total_impressions as (
  select greatest(count(*)::numeric, 1) as total_impression_count
  from public.track_impressions i join public.tracks t on t.id = i.track_id
  where i.verified and i.user_id <> t.created_by and t.status = 'published'
),
base as (
  select
    tracks.id as track_id,
    coalesce(rating_summary.average_score, global_stats.global_average_score) as average_score,
    coalesce(rating_summary.rating_count, 0)::bigint as rating_count,
    coalesce(completions.listeners, 0)::bigint as play_count,
    coalesce(completions.listeners, 0)::bigint as unique_listener_count,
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
  left join (
    select l.track_id, count(distinct l.user_id) as listeners
    from public.track_listens l join public.tracks t on t.id = l.track_id
    where l.audio_version = t.audio_version and l.user_id <> t.created_by
    group by l.track_id
  ) completions on completions.track_id = tracks.id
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
