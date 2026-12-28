"use server";

import { removeOssAsset } from "@/utils/remove-oss";
import { ownedAssetPath } from "@/utils/track-assets";
import { revalidatePath } from "next/cache";
import { createServiceRoleSupabaseClient, isAdmin } from "@/utils/supabase/admin";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import { TRACK_ASSETS_BUCKET, type TrackStatus } from "@/utils/supabase/config";

type AdminActionResult = {
  success: boolean;
  message: string;
};

async function requireAdminAccess() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) {
    throw new Error("请先登录管理员账号。");
  }

  if (!isAdmin(user)) {
    throw new Error("当前账号没有后台管理权限。");
  }

  const serviceRoleClient = createServiceRoleSupabaseClient();

  if (!serviceRoleClient) {
    throw new Error("后台还没有配置 SUPABASE_SERVICE_ROLE_KEY，暂时不能执行管理操作。");
  }

  return serviceRoleClient;
}

function revalidateAdminViews(trackId: number) {
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/my-tracks");
  revalidatePath(`/tracks/${trackId}`);
}

export async function resolveFeedback(form: FormData) {
  const admin = await requireAdminAccess();
  const id = form.get("id");
  if (typeof id !== "string") throw new Error("反馈编号无效");
  const { error } = await admin.from("beta_feedback").update({ resolved_at: new Date().toISOString() })
    .eq("id", id).is("resolved_at", null);
  if (error) throw new Error("更新反馈失败，请稍后重试");
  revalidatePath("/admin");
}

export async function updateAdminTrackStatus(
  trackId: number,
  nextStatus: Exclude<TrackStatus, "published">
): Promise<AdminActionResult> {
  try {
    const serviceRoleClient = await requireAdminAccess();

    if (nextStatus !== "blocked" && nextStatus !== "draft") throw new Error("无效的审核操作。");
    const { error } = await serviceRoleClient
      .from("tracks")
      .update({ status: nextStatus })
      .eq("id", trackId)
      .in("status", nextStatus === "blocked" ? ["draft", "published"] : ["blocked"])
      .select("id").single();

    if (error) {
      throw new Error(error.message);
    }

    revalidateAdminViews(trackId);

    return {
      success: true,
      message: nextStatus === "blocked" ? "作品已封禁。" : "已解除封禁，作品已转为草稿。",
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "更新作品状态失败。",
    };
  }
}

export async function deleteAdminTrack(trackId: number): Promise<AdminActionResult> {
  try {
    const serviceRoleClient = await requireAdminAccess();

    const { data: track, error: trackError } = await serviceRoleClient
      .from("tracks")
      .delete()
      .eq("id", trackId)
      .select("id, created_by, audio_url, cover_url")
      .maybeSingle();

    if (trackError) {
      throw new Error(trackError.message);
    }

    if (!track) {
      throw new Error("没有找到要删除的作品。");
    }

    const assetPaths = [
      ownedAssetPath(track.audio_url, track.created_by, "audio"),
      ownedAssetPath(track.cover_url, track.created_by, "covers"),
    ].filter(
      (path): path is string => Boolean(path)
    );

    revalidateAdminViews(trackId);
    try {
      if (process.env.NEXT_PUBLIC_TRACK_STORAGE === "oss") {
        await Promise.all(assetPaths.map(path => removeOssAsset(serviceRoleClient, track.created_by, path)));
      } else if (assetPaths.length > 0) {
        const { error } = await serviceRoleClient.storage.from(TRACK_ASSETS_BUCKET).remove(assetPaths);
        if (error) throw error;
      }
    } catch {
      return { success: true, message: "作品已删除。私有文件清理失败，请检查存储服务。" };
    }

    return {
      success: true,
      message: "作品已删除。",
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "删除作品失败。",
    };
  }
}
