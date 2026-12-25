import type { TrackRecord } from "@/utils/supabase/config";

export function coverSrc(track: Pick<TrackRecord, "id" | "cover_url">) {
  if (!track.cover_url) return null;
  const key = track.cover_url.split("/").pop()?.slice(0, 36) ?? "";
  return `/api/media/${track.id}/cover?v=${encodeURIComponent(key)}`;
}

export function audioSrc(track: Pick<TrackRecord, "id" | "audio_version">) {
  return `/api/media/${track.id}/audio?v=${track.audio_version}`;
}
