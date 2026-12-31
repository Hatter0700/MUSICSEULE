import type { createClient } from "@/utils/supabase/client";
import type { TrackRecord, TrackRecommendationScoreRecord } from "@/utils/supabase/config";
import type { TrackStats } from "@/utils/track-stats";
import { loadStats } from "@/utils/load-stats";

export type Song = TrackRecord & { signals?: TrackRecommendationScoreRecord; stats?: TrackStats };

export async function readCatalog(client: ReturnType<typeof createClient>): Promise<Song[]> {
  const { data, error } = await client.from("tracks")
    .select("id,title,artist_name,description,cover_url,audio_url,audio_version,status,created_at,created_by,audio_mime_type,audio_file_size,duration_ms")
    .eq("status", "published").order("created_at", { ascending: false });
  if (error) throw error;
  const published = (data as TrackRecord[]).filter(t => t.status === "published");
  const result = await loadStats(client, published.map(t => t.id)).catch(() => null);
  return published.map(track => ({
    ...track, signals: result?.signals.get(track.id), stats: result?.stats.get(track.id),
  }));
}
