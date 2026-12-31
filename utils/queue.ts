import type { TrackRecord } from "@/utils/supabase/config";

export type QueueTrack = Pick<TrackRecord, "id" | "title" | "artist_name" | "cover_url" | "audio_version" | "status"
  | "audio_file_size" | "audio_mime_type" | "duration_ms">;
export const modeLabels = {
  sequence: "顺序播放",
  "repeat-all": "列表循环",
  "repeat-one": "单曲循环",
  shuffle: "随机播放",
};
export type PlayMode = keyof typeof modeLabels;
export const modes = Object.keys(modeLabels) as PlayMode[];

export function sameTrack(a?: QueueTrack | null, b?: QueueTrack | null) {
  return !!a && !!b && a.id === b.id && a.audio_version === b.audio_version;
}

export function nextIndex(index: number, length: number, mode: PlayMode, automatic = false) {
  if (!length) return -1;
  if (automatic && mode === "repeat-one") return index;
  if (mode === "shuffle" && length > 1) {
    return (index + 1 + Math.floor(Math.random() * (length - 1))) % length;
  }
  if (automatic && mode === "sequence" && index === length - 1) return -1;
  return (index + 1) % length;
}

type Saved = {
  tracks: [number, number][];
  id: number;
  time: number;
  mode: PlayMode;
  volume: number;
};

export function parseQueue(value: string | null): Saved | null {
  if (!value) return null;
  try {
    const saved = JSON.parse(value);
    const positive = (x: number) => Number.isSafeInteger(x) && x > 0;
    if (!Array.isArray(saved.tracks) || !saved.tracks.length || saved.tracks.length > 1000 ||
      !saved.tracks.every((item: unknown) => Array.isArray(item) && item.length === 2 && item.every(positive)) ||
      !positive(saved.id) || !modes.includes(saved.mode) ||
      !Number.isFinite(saved.volume) || saved.volume < 0 || saved.volume > 1 ||
      !Number.isFinite(saved.time) || saved.time < 0) return null;
    return saved;
  } catch {
    return null;
  }
}

export function restoredQueue(saved: Saved, rows: QueueTrack[]) {
  const available = new Map(rows.filter(t => t.status === "published").map(t => [t.id, t]));
  const tracks: QueueTrack[] = [];
  for (const [id, version] of saved.tracks) {
    const track = available.get(id);
    if (track && track.audio_version === version) {
      tracks.push(track);
      available.delete(id);
    }
  }
  const current = tracks.find(t => t.id === saved.id);
  return { tracks, current: current ?? tracks[0], time: current ? saved.time : 0 };
}
