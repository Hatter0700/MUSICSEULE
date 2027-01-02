import { createServiceRoleSupabaseClient, isAdmin } from "@/utils/supabase/admin";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { TRACK_ASSETS_BUCKET } from "@/utils/supabase/config";
import { ownedAssetPath } from "@/utils/track-assets";
import { hongKongBucket } from "@/utils/oss";
import { backupSource, streamAsset } from "@/utils/media-stream";
import { seekIndex } from "@/utils/mp3-index";

export const runtime = "nodejs";
export { GET as HEAD };

export async function GET(request: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await params;
  const missing = () => new Response(null, { status: 404 });
  if (!/^[1-9]\d*$/.test(id) || (kind !== "audio" && kind !== "cover")) return missing();
  const admin = createServiceRoleSupabaseClient();
  if (!admin) return new Response(null, { status: 503 });

  const { data: track } = await admin.from("tracks")
    .select("created_by, status, audio_version, audio_url, cover_url").eq("id", id).maybeSingle();
  if (!track) return missing();
  if (track.status !== "published") {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    const owner = user?.id === track.created_by && track.status === "draft";
    const manager = isAdmin(user);
    if (!owner && !manager) return missing();
  }
  if (kind === "audio" && new URL(request.url).searchParams.get("v") !== String(track.audio_version)) {
    return missing();
  }
  const path = kind === "audio"
    ? ownedAssetPath(track.audio_url, track.created_by, "audio")
    : ownedAssetPath(track.cover_url, track.created_by, "covers");
  if (!path) return missing();
  if (process.env.NEXT_PUBLIC_TRACK_STORAGE === "oss") {
    try {
      if (process.env.MEDIA_READ_BACKUP === "1") {
        // This temporary read path never changes the database storage mode or upload destination.
        if (new URL(request.url).searchParams.has("index")) return missing();
        const { data: asset } = await admin.from("oss_track_assets").select("bytes")
          .eq("path", path).eq("owner_id", track.created_by).eq("retired", false).maybeSingle();
        if (!asset || !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0) return missing();
        const { data } = await admin.storage.from(TRACK_ASSETS_BUCKET).createSignedUrl(path, 60);
        if (!data || new URL(data.signedUrl).origin !== new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin) return missing();
        return await streamAsset(request, backupSource(data.signedUrl, asset.bytes, request.signal), path);
      }
      if (kind === "audio" && new URL(request.url).searchParams.has("index")) {
        if (track.status !== "published" || request.method !== "GET") return missing();
        const index = await seekIndex(await hongKongBucket(), path);
        return index ? Response.json(index, { headers: { "Cache-Control": "private, no-store" } }) : missing();
      }
      return await streamAsset(request, await hongKongBucket(), path);
    } catch (error) {
      if ((error as { status?: number })?.status === 404) return missing();
      return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
  }
  const { data } = await admin.storage.from(TRACK_ASSETS_BUCKET).createSignedUrl(path, 60);
  if (!data) return missing();
  return new Response(null, {
    status: 307,
    headers: { Location: data.signedUrl, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
