import { createHmac, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { parseBuffer } from "music-metadata";
import { createServiceRoleSupabaseClient } from "@/utils/supabase/admin";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { TRACK_ASSETS_BUCKET } from "@/utils/supabase/config";
import { MAX_AUDIO_SIZE, ownedAssetPath } from "@/utils/track-assets";

type Admin = NonNullable<ReturnType<typeof createServiceRoleSupabaseClient>>;
const positiveId = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function failure(status: number) {
  return NextResponse.json({ error: status === 429 ? "操作过于频繁" : "暂时无法记录，请稍后重试" }, { status });
}

function guestActor(request: NextRequest, response: NextResponse) {
  const hash = (value: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY!)
    .update("musicseule:guest:" + value).digest("hex");
  const header = process.env.TRUSTED_CLIENT_IP_HEADER;
  const ip = header && request.headers.get(header)?.trim();
  if (ip && isIP(ip)) return hash(ip);
  const [id, signature] = request.cookies.get("ms-guest")?.value.split(".") ?? [];
  if (id && uuid.test(id) && hash(id) === signature) return signature;
  const next = randomUUID();
  const actor = hash(next);
  response.cookies.set("ms-guest", next + "." + actor, {
    httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:",
    path: "/api/signals", maxAge: 86400,
  });
  return actor;
}

// Read only the configured bucket, never a client-provided URL or duration.
async function ensureDuration(admin: Admin, id: number, version: number) {
  const { data } = await admin.from("tracks").select("audio_url, created_by, duration_ms")
    .eq("id", id).eq("status", "published").eq("audio_version", version).maybeSingle();
  if (!data) return false;
  if (data.duration_ms > 0) return true;
  const path = ownedAssetPath(data.audio_url, data.created_by, "audio");
  if (!path) return false;
  const { data: file } = await admin.storage.from(TRACK_ASSETS_BUCKET).download(path);
  if (!file?.size || file.size > MAX_AUDIO_SIZE) return false;
  const { format } = await parseBuffer(new Uint8Array(await file.arrayBuffer()),
    { path, size: file.size }, { duration: true, skipCovers: true });
  const ms = Math.round((format.duration ?? 0) * 1000);
  if (!positiveId(ms) || ms > 6 * 3600000) return false;
  const { error } = await admin.from("tracks").update({ duration_ms: ms })
    .eq("id", id).eq("audio_version", version).eq("status", "published").select("id").single();
  return !error;
}

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      !request.headers.get("content-type")?.startsWith("application/json")) return failure(403);
  if (Number(request.headers.get("content-length")) > 8192) return failure(413);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return failure(400);
  const admin = createServiceRoleSupabaseClient();
  if (!admin) return failure(503);
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims.is_anonymous ? null : data?.claims.sub ?? null;
  const response = new NextResponse(null, { status: 204 });
  const actor = user ?? guestActor(request, response);
  const identity = { p_actor: actor, p_user: user };
  const rejected = (error: { code: string }) => failure(error.code === "P0429" ? 429 : 409);

  if (body.type === "impressions") {
    if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 40 ||
        !body.ids.every(positiveId) || !["home", "search"].includes(body.source)) return failure(400);
    const { error } = await admin.rpc("record_impressions", {
      ...identity, p_tracks: [...new Set(body.ids)], p_source: body.source,
    });
    return error ? rejected(error) : response;
  }
  if (body.type === "start" && positiveId(body.id) && positiveId(body.version)) {
    const { data: session, error } = await admin.rpc("start_playback", {
      ...identity, p_track: body.id, p_version: body.version,
    });
    if (error) return rejected(error);
    if (!await ensureDuration(admin, body.id, body.version).catch(() => false)) return failure(422);
    return NextResponse.json({ session }, { headers: response.headers });
  }
  if (body.type === "progress" && typeof body.session === "string" && uuid.test(body.session)) {
    const ranges = body.ranges;
    if (!Array.isArray(ranges) || !ranges.length || ranges.length > 128 ||
        !ranges.every(r => Array.isArray(r) && r.length === 2 && r.every(n =>
          Number.isInteger(n) && n >= 0 && n <= 21600000) && r[0] < r[1])) return failure(400);
    const { data: result, error } = await admin.rpc("report_playback", {
      p_actor: actor, p_session: body.session, p_ranges: ranges,
    });
    return error ? rejected(error) : NextResponse.json(result);
  }
  return failure(400);
}
