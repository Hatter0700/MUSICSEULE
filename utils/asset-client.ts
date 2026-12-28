import type { SupabaseClient } from "@supabase/supabase-js";
import { TRACK_ASSETS_BUCKET } from "@/utils/supabase/config";
import { sanitizeFileName } from "@/utils/track-assets";

export async function uploadAsset(client: SupabaseClient, folder: "audio" | "covers", owner: string, file: File) {
  if (process.env.NEXT_PUBLIC_TRACK_STORAGE === "oss") {
    const res = await fetch("/api/assets?folder=" + folder, {
      method: "POST", body: file, headers: { "X-Musicseule-Asset": "1" },
    });
    if (!res.ok) throw new Error(res.status === 415 ? "文件内容与格式不符。" :
      res.status === 413 ? "文件过大。" : "上传失败，请检查登录状态或稍后重试。");
    const { path } = await res.json();
    return path as string;
  }
  const path = folder + "/" + owner + "/" + crypto.randomUUID() + "-" + sanitizeFileName(file.name);
  const { error } = await client.storage.from(TRACK_ASSETS_BUCKET).upload(path, file, {
    cacheControl: "3600", contentType: file.type, upsert: false,
  });
  if (error) throw new Error(error.message);
  return path;
}

export async function removeAssets(client: SupabaseClient, paths: string[]) {
  const keys = [...new Set(paths)];
  if (!keys.length) return null;
  try {
    if (process.env.NEXT_PUBLIC_TRACK_STORAGE === "oss") {
      const res = await fetch("/api/assets", {
        method: "DELETE", body: JSON.stringify(keys),
        headers: { "Content-Type": "application/json", "X-Musicseule-Asset": "1" },
      });
      return res.ok ? null : new Error("私有文件清理失败，请联系管理员。");
    }
    return (await client.storage.from(TRACK_ASSETS_BUCKET).remove(keys)).error;
  } catch {
    return new Error("文件清理失败，请稍后重试。");
  }
}
