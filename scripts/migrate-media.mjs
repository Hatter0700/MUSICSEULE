// Run from the Hong Kong ECS before cutover. Never print paths, tokens or URLs.
import { createClient } from "@supabase/supabase-js";
import { ownedAssetPath } from "../utils/asset-path.ts";
import { identifyAsset } from "../utils/asset-file.ts";
import { hongKongBucket, privatePutHeaders } from "../utils/oss.ts";
import { pathToFileURL } from "node:url";

const types = {
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
};

export async function migrate(db, bucket, mode) {
  if (!["--plan", "--copy", "--verify"].includes(mode)) throw new Error("Invalid mode");
  const control = await db.from("track_storage_control").select("oss_only").single();
  if (control.data?.oss_only !== false) throw new Error("Require pre-cutover schema and service role");
  const keys = new Map();
  let last = 0;
  for (;;) {
    const { data, error } = await db.from("tracks").select("id,created_by,audio_url,cover_url")
      .gt("id",last).order("id").limit(100);
    if (error) throw error;
    if (!data.length) break;
    for (const row of data) {
      for (const [folder, value] of [["audio", row.audio_url], ["covers", row.cover_url]]) {
        if (folder === "covers" && value === null) continue;
        const path = ownedAssetPath(value, row.created_by, folder);
        const ext = path?.split(".").at(-1).toLowerCase();
        if (!path || typeof types[ext] !== "string") throw new Error("Invalid legacy path");
        keys.set(path, { folder, owner: row.created_by, ext });
      }
      last = row.id;
    }
  }
  if (mode === "--plan") return { objects: keys.size };
  let bytes = 0;
  for (const [path, { folder, owner, ext }] of keys) {
    const { data: file, error } = await db.storage.from("track-assets").download(path);
    if (error || !file?.size || file.size > (folder === "audio" ? 50 : 5) * 1024 ** 2) throw new Error("Source unavailable");
    const data = Buffer.from(await file.arrayBuffer());
    const mime = types[ext];
    if (identifyAsset(folder, mime, data) !== (ext === "jpeg" ? "jpg" : ext)) throw new Error("Invalid media");
    const row = await db.from("oss_track_assets").select("owner_id,bytes,mime,retired").eq("path",path).maybeSingle();
    if (row.error || (row.data && (row.data.retired || row.data.owner_id !== owner ||
        row.data.bytes !== data.length || row.data.mime !== mime))) throw new Error("Invalid metadata");
    if (mode === "--verify" && !row.data) throw new Error("Missing metadata");
    // A retry may find an object copied before a process interruption. Never overwrite it.
    let head;
    try {
      head = await bucket.head(path);
    } catch (e) {
      if (mode !== "--copy" || row.data || e.status !== 404) throw e;
      await bucket.put(path, data, { mime, headers: { ...privatePutHeaders } });
      head = await bucket.head(path);
    }
    if (Number(head.res.headers["content-length"]) !== data.length) throw new Error("Size mismatch");
    const copied = await bucket.get(path);
    if (!data.equals(copied.content)) throw new Error("Byte mismatch");
    if (!row.data) {
      const result = await db.from("oss_track_assets").insert({ path, owner_id: owner, bytes: data.length, mime });
      if (result.error) throw result.error;
    }
    bytes += data.length;
  }
  return { objects: keys.size, bytes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2] ?? "--plan";
  try {
    if (process.argv.length > 3 || !["--plan", "--copy", "--verify"].includes(mode)) throw new Error();
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } });
    console.log("PASS", mode, await migrate(db, mode === "--plan" ? null : await hongKongBucket(), mode));
  } catch (error) {
    console.error("Media preflight failed. Keep the original storage active.", error?.status ?? "");
    process.exitCode = 1;
  }
}
