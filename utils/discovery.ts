import type { TrackRecommendationScoreRecord } from "@/utils/supabase/config";

export const factors = ["评分质量", "听众互动", "低曝光补偿", "新鲜度", "探索"] as const;
export type Weights = readonly number[];
const defaults = [45, 20, 15, 10, 10] as const;
export const tunings = {
  balanced: { label: "综合", hint: "兼顾口碑、新作和较少被听见的声音", weights: defaults, color: "#91d6c1" },
  quality: { label: "口碑", hint: "优先推荐有听众评分支持的作品", weights: [65, 15, 10, 5, 5], color: "#e5bd79" },
  explore: { label: "探索", hint: "为曝光较少的作品提高排序权重", weights: [20, 10, 30, 10, 30], color: "#adcedb" },
  fresh: { label: "新作", hint: "优先发现最近发布的作品", weights: [20, 10, 10, 55, 5], color: "#efb6a0" },
  custom: { label: "定制", hint: "拖动滑杆，其他权重按比例调整。", weights: defaults, color: "#c7b5f5" },
} as const;
export type Tuning = keyof typeof tunings;
type Ranking = Exclude<Tuning, "custom"> | Weights;
export const modes = Object.keys(tunings) as Tuning[];
export const explorationPositions = [4, 9, 14, 19];

export function readWeights(raw: string | null): Weights | null {
  if (!raw) return null;
  try {
    const values: unknown = JSON.parse(raw);
    return Array.isArray(values) && values.length === factors.length &&
      values.every(n => Number.isInteger(n) && n >= 0 && n <= 100) &&
      values.reduce((sum, n) => sum + n, 0) === 100 ? values : null;
  } catch {
    return null;
  }
}

// Allocate whole percentage points by largest remainder, keeping the edited value exact.
export function adjustWeights(base: Weights, index: number, value: number): Weights {
  const remaining = 100 - value;
  const other = 100 - base[index];
  const divisor = other || base.length - 1;
  const shares = base.map((weight, i) => ({
    i, numerator: remaining * (other ? weight : 1),
  })).filter(item => item.i !== index);
  const next = [...base];
  next[index] = value;
  for (const { i, numerator } of shares) next[i] = Math.floor(numerator / divisor);
  const spare = 100 - next.reduce((a, b) => a + b, 0);
  shares.sort((a, b) => (b.numerator % divisor) - (a.numerator % divisor));
  for (const { i } of shares.slice(0, spare)) next[i]++;
  return next;
}

type Candidate = {
  id: number;
  created_by: string;
  created_at: string;
  signals?: TrackRecommendationScoreRecord;
};

function contributions(row: TrackRecommendationScoreRecord, mode: Ranking) {
  const weights = typeof mode === "string" ? tunings[mode].weights : mode;
  const values = [row.bayesian_quality_score, row.engagement_score, row.discovery_boost_score,
    row.freshness_score, row.exploration_score];
  return values.map((value, i) => Number(value) * weights[i] / 100);
}

export function score(row: TrackRecommendationScoreRecord | undefined, mode: Ranking) {
  if (!row) return -1;
  if (mode === "balanced") return Number(row.recommendation_score);
  return contributions(row, mode).reduce((a, b) => a + b, 0);
}

function reason(row: TrackRecommendationScoreRecord | undefined, mode: Ranking, slot: boolean) {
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
  if (signals[strongest]) return signals[strongest];
  if (typeof mode !== "string") return "按你的定制权重推荐";
  return mode === "fresh" ? "按发布先后与互动综合推荐" : exposure;
}

export function rankTracks<T extends Candidate>(tracks: T[], mode: Ranking, day: number, searching = false) {
  // Restoring the default mix should match the database score, including tie ordering.
  const useDefault = typeof mode !== "string" && defaults.every((weight, i) => mode[i] === weight);
  const active = searching || useDefault ? "balanced" : mode;
  const ordered = tracks.map(track => ({ ...track, rankScore: score(track.signals, active) }))
    .sort((a, b) => b.rankScore - a.rankScore || Date.parse(b.created_at) - Date.parse(a.created_at) || a.id - b.id);
  const entry = (track: typeof ordered[number], slot: boolean) => ({
    ...track, slot, reason: searching ? "" : reason(track.signals, active, slot),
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
