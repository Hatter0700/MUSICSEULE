import type { TrackRecommendationScoreRecord } from "@/utils/supabase/config";

export const factors = ["评分质量", "听众互动", "低曝光补偿", "新鲜度", "探索"] as const;
export const tunings = {
  balanced: { label: "综合", hint: "兼顾口碑、新作和较少被听见的声音", weights: [45, 20, 15, 10, 10], color: "#91d6c1" },
  quality: { label: "口碑", hint: "优先推荐有听众评分支持的作品", weights: [65, 15, 10, 5, 5], color: "#e5bd79" },
  explore: { label: "探索", hint: "为曝光较少的作品提高排序权重", weights: [20, 10, 30, 10, 30], color: "#adcedb" },
  fresh: { label: "新作", hint: "优先发现最近发布的作品", weights: [20, 10, 10, 55, 5], color: "#efb6a0" },
} as const;
export type Tuning = keyof typeof tunings;
export const modes = Object.keys(tunings) as Tuning[];
export const explorationPositions = [4, 9, 14, 19];

type Candidate = {
  id: number;
  created_by: string;
  created_at: string;
  signals?: TrackRecommendationScoreRecord;
};

function contributions(row: TrackRecommendationScoreRecord, mode: Tuning) {
  const values = [row.bayesian_quality_score, row.engagement_score, row.discovery_boost_score,
    row.freshness_score, row.exploration_score];
  return values.map((value, i) => Number(value) * tunings[mode].weights[i] / 100);
}

export function score(row: TrackRecommendationScoreRecord | undefined, mode: Tuning) {
  if (!row) return -1;
  if (mode === "balanced") return Number(row.recommendation_score);
  return contributions(row, mode).reduce((a, b) => a + b, 0);
}

function reason(row: TrackRecommendationScoreRecord | undefined, mode: Tuning, slot: boolean) {
  if (!row) return "";
  const impressions = Number(row.impression_count);
  const exposure = impressions === 0 ? "登录曝光 0 次 · 等你发现" : `登录曝光 ${impressions} 次`;
  if (slot) return `探索位 · 登录曝光 ${impressions} 次`;
  const engagement = Number(row.unique_listener_count) ? `${row.unique_listener_count} 人完整听过`
    : Number(row.playlist_add_count) ? `${row.playlist_add_count} 人收藏`
    : Number(row.comment_count) ? `${row.comment_count} 人参与评论` : "";
  const signals = [
    Number(row.rating_count) ? `${row.rating_count} 人评出 ${Number(row.average_score).toFixed(1)} 分` : "",
    engagement,
    impressions < 5 ? exposure : "",
    Number(row.freshness_score) >= 10 * Math.exp(-7 / 30) ? "近 7 天发布" : "",
    impressions < 5 ? exposure : "",
  ];
  // Ignore the rating prior when explaining a track with no real votes.
  const weights = contributions(row, mode);
  const strongest = weights.reduce((best, value, i) =>
    signals[i] && value > 0 && (best < 0 || value > weights[best]) ? i : best, -1);
  return signals[strongest] || (mode === "fresh" ? "按发布先后与互动综合推荐" : exposure);
}

export function rankTracks<T extends Candidate>(tracks: T[], mode: Tuning, day: number, searching = false) {
  const active = searching ? "balanced" : mode;
  const ordered = tracks.map(track => ({ ...track, rankScore: score(track.signals, active) }))
    .sort((a, b) => b.rankScore - a.rankScore || Date.parse(b.created_at) - Date.parse(a.created_at) || a.id - b.id);
  const entry = (track: typeof ordered[number], slot: boolean) => ({
    ...track, slot, reason: searching ? "" : reason(track.signals, mode, slot),
  });
  if (searching) return ordered.map(t => entry(t, false));

  const measured = ordered.flatMap(track =>
    track.signals ? [{ track, count: Number(track.signals.impression_count) }] : []
  ).sort((a, b) => a.count - b.count);
  const cutoff = measured[Math.floor((measured.length - 1) / 4)]?.count;
  const maximum = measured.at(-1)?.count;
  const pools = new Map<number, typeof ordered>();
  for (const { track, count } of measured) {
    if (count > cutoff || (count === maximum && count > 0)) break;
    const group = pools.get(count) ?? [];
    group.push(track);
    pools.set(count, group);
  }
  // Rotate each tie independently. A large group cannot starve smaller groups.
  const candidates = [...pools.values()].flatMap(group => {
    const offset = day % group.length;
    return [...group.slice(offset), ...group.slice(0, offset)];
  });

  const picked = new Set<number>();
  const countsByArtist = new Map<string, number>();
  const eligible = (track: T) => !picked.has(track.id) && (countsByArtist.get(track.created_by) ?? 0) < 2;
  const head: ReturnType<typeof entry>[] = [];
  for (let position = 1; position <= Math.min(20, ordered.length); position++) {
    const discovery = explorationPositions.includes(position);
    const reserved = discovery ? candidates.find(eligible) : undefined;
    const diverse = reserved ?? ordered.find(eligible);
    // A small catalog may have too few artists. Keep every track reachable.
    const fallback = !diverse && discovery ? candidates.find(t => !picked.has(t.id)) : undefined;
    const track = diverse ?? fallback ?? ordered.find(t => !picked.has(t.id));
    if (!track) break;
    head.push(entry(track, Boolean(reserved || fallback)));
    picked.add(track.id);
    countsByArtist.set(track.created_by, (countsByArtist.get(track.created_by) ?? 0) + 1);
  }
  return [...head, ...ordered.filter(t => !picked.has(t.id)).map(t => entry(t, false))];
}
