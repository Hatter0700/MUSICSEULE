export function extractTrackAssetPath(fileUrl: string | null) {
  if (!fileUrl) {
    return null;
  }

  const normalized = fileUrl.trim();
  if (normalized.startsWith("audio/") || normalized.startsWith("covers/")) {
    return normalized;
  }

  const publicPrefix = `/storage/v1/object/public/track-assets/`;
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
