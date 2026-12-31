// Only return to app screens. Discard auth tokens and unknown parameters.
export function returnPath(value: string | null) {
  if (!value || value.length > 2048 || !/^\/(?!\/)/.test(value) || /[\\\x00-\x1f\x7f]/.test(value)) return null;
  const [path] = value.split(/[?#]/);
  if (!/^\/(?:beta|upload|my-tracks|playlists|following|admin|tracks\/[1-9]\d*|artists\/[a-z0-9_-]+)?$/i.test(path)) return null;
  const url = new URL(value, "https://local.invalid");
  const params = new URLSearchParams();
  if (path === "/") {
    for (const name of ["keyword", "artistId"]) {
      const part = url.searchParams.get(name);
      if (part) params.set(name, part);
    }
  }
  const hash = /^#[\w-]+$/.test(url.hash) ? url.hash : "";
  return path + (params.size ? "?" + params.toString() : "") + hash;
}

export function withReturn(destination: string, value: string | null) {
  const next = returnPath(value);
  return next ? destination + (destination.includes("?") ? "&" : "?") + "next=" + encodeURIComponent(next) : destination;
}

export function loginHref(path: string) {
  return withReturn("/login", path);
}
