import { createServiceRoleSupabaseClient, getAdminEmails } from "@/utils/supabase/admin";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { TRACK_ASSETS_BUCKET } from "@/utils/supabase/config";
import { ownedAssetPath } from "@/utils/track-assets";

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
    const manager = user?.email && getAdminEmails().has(user.email.toLowerCase());
    if (!owner && !manager) return missing();
  }
  if (kind === "audio" && new URL(request.url).searchParams.get("v") !== String(track.audio_version)) {
    return missing();
  }
  const path = kind === "audio"
    ? ownedAssetPath(track.audio_url, track.created_by, "audio")
    : ownedAssetPath(track.cover_url, track.created_by, "covers");
  if (!path) return missing();
  const { data } = await admin.storage.from(TRACK_ASSETS_BUCKET).createSignedUrl(path, 60);
  if (!data) return missing();
  return new Response(null, {
    status: 307,
    headers: { Location: data.signedUrl, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
}
