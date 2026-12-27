import type { createClient } from "@/utils/supabase/client";
import type { TrackPlayStatsRecord, TrackRecommendationScoreRecord } from "@/utils/supabase/config";
import { trackStats } from "@/utils/track-stats";

type Client = ReturnType<typeof createClient>;

// Batch by published track IDs so the two views describe the same catalog slice.
// The artist page supplies only the signed-in creator's own published IDs.
export async function loadStats(client: Client, ids: number[]) {
  const scores: TrackRecommendationScoreRecord[] = [];
  const plays: TrackPlayStatsRecord[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const [ranking, counts] = await Promise.all([
      client.from("track_recommendation_scores")
        .select("track_id, average_score, rating_count, play_count, unique_listener_count, comment_count, playlist_add_count, impression_count, bayesian_quality_score, engagement_score, freshness_score, discovery_boost_score, exploration_score, recommendation_score")
        .in("track_id", batch),
      client.from("track_play_stats").select("track_id,play_count,unique_listener_count").in("track_id", batch),
    ]);
    if (ranking.error || counts.error) throw new Error("暂时无法读取作品统计");
    scores.push(...ranking.data);
    plays.push(...counts.data);
  }
  return {
    signals: new Map(scores.map(row => [row.track_id, row])),
    stats: trackStats(scores, plays),
  };
}
