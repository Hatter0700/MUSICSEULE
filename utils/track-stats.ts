import type { TrackPlayStatsRecord, TrackRecommendationScoreRecord } from "@/utils/supabase/config";

export type TrackStats = {
  plays: number;
  completions: number;
  ratings: number;
  average: number | null;
  commenters: number;
  collectors: number;
  impressions: number;
};

// The views use the same column name for two different measurements.
export function trackStats(scores: TrackRecommendationScoreRecord[], plays: TrackPlayStatsRecord[]) {
  const effective = new Map(plays.map(row => [row.track_id, Number(row.play_count)]));
  const stats = new Map<number, TrackStats>();
  for (const row of scores) {
    stats.set(row.track_id, {
      plays: effective.get(row.track_id) ?? 0,
      completions: Number(row.unique_listener_count),
      ratings: Number(row.rating_count),
      // A track without votes receives the site prior for ranking only.
      average: Number(row.rating_count) ? Number(row.average_score) : null,
      commenters: Number(row.comment_count),
      collectors: Number(row.playlist_add_count),
      impressions: Number(row.impression_count),
    });
  }
  return stats;
}

export function summarize(rows: TrackStats[]): TrackStats {
  const total: TrackStats = {
    plays: 0, completions: 0, ratings: 0, average: null, commenters: 0, collectors: 0, impressions: 0,
  };
  let points = 0;
  for (const row of rows) {
    total.plays += row.plays;
    total.completions += row.completions;
    total.ratings += row.ratings;
    total.commenters += row.commenters;
    total.collectors += row.collectors;
    total.impressions += row.impressions;
    points += (row.average ?? 0) * row.ratings;
  }
  total.average = total.ratings ? points / total.ratings : null;
  return total;
}
