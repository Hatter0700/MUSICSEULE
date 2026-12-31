import { createClient } from "@/utils/supabase/client";
import type { ArtistPage, ImageKind } from "@/utils/artist-page";

export const imageBucket = "artist-images";
export type ImageChanges = Partial<Record<ImageKind, Blob | null>>;

// Re-encode locally before upload. Never send the original photo or its EXIF data.
export async function prepareImage(file: File, kind: ImageKind) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 ** 2) {
    throw new Error("请选用不超过 10 MB 的 JPG、PNG 或 WebP 图片。");
  }
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("无法读取这张图片，请换一张。");
  const canvas = document.createElement("canvas");
  const aspect = kind === "avatar" ? 1 : 4;
  const w = Math.min(bitmap.width, bitmap.height * aspect);
  const h = w / aspect;
  canvas.width = Math.min(kind === "avatar" ? 512 : 2000, w);
  canvas.height = Math.max(1, Math.round(canvas.width / aspect));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#152423";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, (bitmap.width-w)/2, (bitmap.height-h)/2, w, h, 0, 0, canvas.width, canvas.height);
  }
  bitmap.close();
  if (!ctx) throw new Error("浏览器暂时无法处理图片。");
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob || blob.size > 2 * 1024 ** 2) throw new Error("图片处理失败，请尝试较小的图片。");
  return blob;
}

export async function savePage(original: ArtistPage | null, draft: ArtistPage | null, changes: ImageChanges) {
  const client = createClient();
  const bucket = client.storage.from(imageBucket);
  const added: string[] = [];
  const retired: string[] = [];
  const page = draft && { ...draft };
  try {
    for (const kind of ["avatar", "banner"] as const) {
      const file = changes[kind];
      if (page && file === undefined) continue;
      const oldPath = original?.[kind];
      if (oldPath) retired.push(oldPath);
      if (!page) continue;
      page[kind] = null;
      if (file) {
        const path = page.artist_id + "/" + kind + "-" + crypto.randomUUID() + ".jpg";
        const { error } = await bucket.upload(path, file, { contentType: "image/jpeg", cacheControl: "0" });
        if (error) throw new Error("图片上传失败，请检查网络后重试。");
        added.push(path);
        page[kind] = path;
      }
    }
    if (page) {
      const { error } = await client.from("artist_pages").upsert(page).select("artist_id").single();
      if (error) throw new Error(error.message.includes("Invalid featured track")
        ? "推荐的作品已不可用，请改选其他作品。" : "保存失败，请确认音乐人身份和网络后重试。");
    } else if (original) {
      const { error } = await client.from("artist_pages").delete()
        .eq("artist_id", original.artist_id).select("artist_id").single();
      if (error) throw new Error("未能撤下资料，请稍后重试。");
    }
  } catch (error) {
    // Storage policies also protect linked images if the write succeeded but its reply was lost.
    if (added.length) await bucket.remove(added).catch(() => {});
    throw error;
  }
  if (retired.length) await bucket.remove(retired).catch(() => {});
  return page;
}
