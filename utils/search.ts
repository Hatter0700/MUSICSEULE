export const normalizeSearch = (value: string) => value.normalize("NFKC").trim().toLowerCase();

export function matchesTrack(track: { title: string; artist_name: string; created_by: string },
  keyword: string, artist: string) {
  const name = normalizeSearch(track.artist_name);
  return (!keyword || normalizeSearch(track.title).includes(keyword) || name.includes(keyword))
    && (!artist || name.includes(artist) || track.created_by.toLowerCase() === artist);
}
