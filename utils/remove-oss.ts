import "server-only";
import { hongKongBucket } from "@/utils/oss";
import { ownedAssetPath } from "@/utils/track-assets";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function removeOssAsset(db: SupabaseClient, owner: string, path: string) {
  const folder = path.startsWith("audio/") ? "audio" : "covers";
  if (ownedAssetPath(path, owner, folder) !== path) throw new Error("Invalid asset");
  // The trigger rejects retirement while any track (even a blocked one) references this key.
  const { error } = await db.from("oss_track_assets").update({ retired: true })
    .eq("path", path).eq("owner_id", owner).select("path").single();
  if (error) throw new Error("Cannot retire asset");
  await (await hongKongBucket()).delete(path);
}
