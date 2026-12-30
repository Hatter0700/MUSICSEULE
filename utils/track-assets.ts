import { TRACK_ASSETS_BUCKET } from "@/utils/supabase/config";

export const MAX_AUDIO_SIZE = 50 * 1024 * 1024;
export const MAX_COVER_SIZE = 5 * 1024 * 1024;
export const AUDIO_ACCEPT = "audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/ogg,audio/flac,audio/x-flac";
export const COVER_ACCEPT = "image/jpeg,image/png,image/webp";

const ALLOWED_AUDIO_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/flac",
  "audio/x-flac",
]);
const ALLOWED_COVER_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function sanitizeFileName(fileName: string) {
  const normalized = fileName.normalize("NFKD");
  const cleaned = normalized.replace(/[^\w.-]+/g, "-").replace(/-+/g, "-");
  return cleaned.replace(/^-|-$/g, "") || "file";
}

export function formatFileSize(bytes: number) {
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`;
}

export function validateAudioFile(file: File) {
  if (!file.size || !ALLOWED_AUDIO_TYPES.has(file.type) || !/\.(mp3|wav|ogg|flac)$/i.test(file.name)) {
    return "音频格式暂时只支持 MP3、WAV、OGG 或 FLAC。";
  }

  if (file.size > MAX_AUDIO_SIZE) {
    return `音频文件不能超过 ${formatFileSize(MAX_AUDIO_SIZE)}。`;
  }

  return "";
}

export function validateCoverFile(file: File) {
  if (!file.size || !ALLOWED_COVER_TYPES.has(file.type) || !/\.(jpe?g|png|webp)$/i.test(file.name)) {
    return "封面格式暂时只支持 JPG、PNG 或 WebP。";
  }

  if (file.size > MAX_COVER_SIZE) {
    return `封面文件不能超过 ${formatFileSize(MAX_COVER_SIZE)}。`;
  }

  return "";
}

export function extractTrackAssetPath(fileUrl: string | null) {
  if (!fileUrl) {
    return null;
  }

  const normalized = fileUrl.trim();
  if (normalized.startsWith("audio/") || normalized.startsWith("covers/")) {
    return normalized;
  }

  const publicPrefix = `/storage/v1/object/public/${TRACK_ASSETS_BUCKET}/`;
  const prefixIndex = normalized.indexOf(publicPrefix);

  if (prefixIndex === -1) {
    return null;
  }

  return normalized.slice(prefixIndex + publicPrefix.length);
}

// Only sign or remove paths under the track owner's namespace, including v0.1 URLs.
export function ownedAssetPath(url: string | null, owner: string, folder: "audio" | "covers") {
  const path = extractTrackAssetPath(url);
  const prefix = folder + "/" + owner + "/";
  if (!path?.startsWith(prefix)) return null;
  const name = path.slice(prefix.length);
  return /^[a-z0-9_-][a-z0-9_.-]*$/i.test(name) ? path : null;
}
