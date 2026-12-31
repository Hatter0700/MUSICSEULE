export const themes = {
  tide: { name: "潮汐", accent: "#93deca" },
  amber: { name: "落日", accent: "#ffba8d" },
  iris: { name: "暮紫", accent: "#cbb4fd" },
  moss: { name: "山野", accent: "#c4df92" },
};
export type Theme = keyof typeof themes;
export type ImageKind = "avatar" | "banner";
export type ArtistPage = {
  artist_id: string;
  name: string;
  city: string;
  genres: string;
  bio: string;
  website: string;
  theme: Theme;
  avatar: string | null;
  banner: string | null;
  pinned_id: number | null;
  note: string;
};

export function blankPage(id: string, name: string): ArtistPage {
  return {
    artist_id: id, name, city: "", genres: "", bio: "", website: "", theme: "tide",
    avatar: null, banner: null, pinned_id: null, note: "",
  };
}

export function websiteLink(raw: string) {
  const value = raw.trim();
  if (!/^https:\/\/[^/\\]/i.test(value) || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url;
  } catch { /* Never render an invalid external link. */ }
  return null;
}

export function genreList(raw: string) {
  return [...new Set(raw.split(/[,，、\n]/).map(s => s.trim()).filter(Boolean))];
}

export function publicWorks<T extends { id: number; created_by: string; status: string }>(
  tracks: T[], id: string, pin?: number | null,
) {
  const works = tracks.filter(t => t.created_by === id && t.status === "published");
  const pick = works.find(t => t.id === pin);
  return pick ? [pick, ...works.filter(t => t !== pick)] : works;
}
