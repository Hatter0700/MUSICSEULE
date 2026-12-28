import { randomUUID } from "node:crypto";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { createServiceRoleSupabaseClient } from "@/utils/supabase/admin";
import { MAX_AUDIO_SIZE, MAX_COVER_SIZE } from "@/utils/track-assets";
import { identifyAsset } from "@/utils/asset-file";
import { hongKongBucket, privatePutHeaders } from "@/utils/oss";
import { removeOssAsset } from "@/utils/remove-oss";

export const runtime = "nodejs";
const failure = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

async function handle(request: Request) {
  if (process.env.NEXT_PUBLIC_TRACK_STORAGE !== "oss") return failure(404);
  // Custom header prevents simple cross-origin forms, including browsers without Fetch Metadata.
  if (request.headers.get("x-musicseule-asset") !== "1" ||
      !["same-origin","none",null].includes(request.headers.get("sec-fetch-site"))) return failure(403);
  const folder = new URL(request.url).searchParams.get("folder");
  const remove = request.method === "DELETE";
  if (!remove && folder !== "audio" && folder !== "covers") return failure(400);
  const limit = remove ? 2048 : folder === "audio" ? MAX_AUDIO_SIZE : MAX_COVER_SIZE;
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || !request.body) return failure(400);
  if (length > limit) return failure(413);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || user.is_anonymous) return failure(401);
  const { data: profile } = await supabase.from("profiles").select("role").eq("user_id", user.id).maybeSingle();
  if (profile?.role !== "artist") return failure(403);
  const db = createServiceRoleSupabaseClient();
  if (!db) return failure(503);
  const mode = await db.from("track_storage_control").select("oss_only").single();
  if (!mode.data?.oss_only) return failure(503);
  if (remove) {
    const paths = await request.json().catch(() => null);
    if (!Array.isArray(paths) || !paths.length || paths.length > 2 || paths.some(p=>typeof p !== "string")) return failure(400);
    await Promise.all(paths.map(path => removeOssAsset(db, user.id, path)));
    return new Response(null, { status: 204 });
  }
  const mime = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  const reader = request.body.getReader();
  const bytes = Buffer.alloc(length);
  let count = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (count + value.length > length) {
      await reader.cancel();
      return failure(413);
    }
    bytes.set(value, count);
    count += value.length;
  }
  if (count !== length || !folder) return failure(400);
  const suffix = identifyAsset(folder, mime, bytes);
  if (!suffix) return failure(415);
  const path = folder + "/" + user.id + "/oss-" + randomUUID() + "." + suffix;
  const bucket = await hongKongBucket();
  await bucket.put(path, bytes, { mime, headers: { ...privatePutHeaders } });
  const { error } = await db.from("oss_track_assets")
    .insert({ path, owner_id: user.id, bytes: bytes.length, mime });
  if (error) {
    await bucket.delete(path);
    return failure(503);
  }
  return Response.json({ path }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  return handle(request).catch(() => failure(503));
}
export { POST as DELETE };
