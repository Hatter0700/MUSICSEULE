import type OSS from "ali-oss";

// MPEG-1 Layer III has 1152 samples per frame. Walk actual frame lengths,
// including padding and bitrate changes. Unsupported layouts use native seek.
const rates = [44100, 48000, 32000];
const kbps = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
type Index = { bytes: number; duration: number; points: [number, number][] };
export function mp3Index(data: Buffer): Index | null {
  let offset = 0;
  if (data.toString("ascii", 0, 3) === "ID3") {
    const size = data.subarray(6, 10);
    if (size.length !== 4 || size.some(b => b > 127)) return null;
    offset = 10 + size.reduce((a, b) => 128 * a + b, 0);
  }
  let rate = 0;
  let frames = 0;
  const points: [number, number][] = [];
  const end = data.length - (data.toString("ascii", data.length - 128, data.length - 125) === "TAG" ? 128 : 0);
  while (offset + 4 <= end) {
    if (data[offset] !== 255 || (data[offset + 1] & 254) !== 250) return null;
    const header = data[offset + 2];
    const bitrate = kbps[header >> 4];
    const hz = rates[(header >> 2) & 3];
    if (!bitrate || !hz || (rate && rate !== hz)) return null;
    rate = hz;
    const time = frames * 1152 / hz;
    if (time >= points.length) points.push([time, offset]);
    frames++;
    offset += Math.floor(144000 * bitrate / hz) + ((header >> 1) & 1);
  }
  if (offset !== end || !frames) return null;
  return { bytes: data.length, duration: frames * 1152 / rate, points };
}

// Only offsets are retained, never the media. The route rechecks publication
// and audio version before each lookup. Limit concurrent reads on small hosts.
const indexes = new Map<string, Index | null>();
const pending = new Map<string, Promise<Index | null>>();
export async function seekIndex(bucket: Pick<OSS, "get" | "head">, path: string) {
  if (!path.toLowerCase().endsWith(".mp3")) return null;
  if (indexes.has(path)) return indexes.get(path);
  const active = pending.get(path);
  if (active) return active;
  if (pending.size >= 2) return null;
  const work = (async () => {
    const meta = new Headers((await bucket.head(path)).res.headers as HeadersInit);
    const size = Number(meta.get("content-length"));
    const etag = meta.get("etag");
    if (!Number.isSafeInteger(size) || size <= 0 || size > 16 * 1024 ** 2 || !etag) return null;
    const { content } = await bucket.get(path, { headers: { "If-Match": etag } });
    const value = Buffer.isBuffer(content) && content.length === size ? mp3Index(content) : null;
    if (indexes.size >= 128) indexes.delete(indexes.keys().next().value!);
    indexes.set(path, value);
    return value;
  })();
  pending.set(path, work);
  try { return await work; } finally { pending.delete(path); }
}
