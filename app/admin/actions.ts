"use server";

import { revalidatePath } from "next/cache";
import { createServiceRoleSupabaseClient, getAdminEmails } from "@/utils/supabase/admin";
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

  const adminEmails = getAdminEmails();

  if (!adminEmails.has(user.email.toLowerCase())) {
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

function extractStoragePath(fileUrl: string | null) {
  if (!fileUrl) {
    return null;
  }

  const publicPrefix = `/storage/v1/object/public/${TRACK_ASSETS_BUCKET}/`;
  const normalized = fileUrl.trim();

  if (normalized.startsWith("audio/") || normalized.startsWith("covers/")) {
    return normalized;
  }

  const prefixIndex = normalized.indexOf(publicPrefix);

  if (prefixIndex === -1) {
    return null;
  }

  return normalized.slice(prefixIndex + publicPrefix.length);
}

export async function updateAdminTrackStatus(
  trackId: number,
  nextStatus: TrackStatus
): Promise<AdminActionResult> {
  try {
    const serviceRoleClient = await requireAdminAccess();

    const { error } = await serviceRoleClient
      .from("tracks")
      .update({ status: nextStatus })
      .eq("id", trackId);

    if (error) {
      throw new Error(error.message);
    }

    revalidateAdminViews(trackId);

    return {
      success: true,
      message: nextStatus === "draft" ? "作品已下架。" : "作品已重新发布。",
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
      .select("id, audio_url, cover_url")
      .eq("id", trackId)
      .maybeSingle();

    if (trackError) {
      throw new Error(trackError.message);
    }

    if (!track) {
      throw new Error("没有找到要删除的作品。");
    }

    const assetPaths = [extractStoragePath(track.audio_url), extractStoragePath(track.cover_url)].filter(
      (path): path is string => Boolean(path)
    );

    if (assetPaths.length > 0) {
      const { error: storageError } = await serviceRoleClient.storage
        .from(TRACK_ASSETS_BUCKET)
        .remove([...new Set(assetPaths)]);

      if (storageError) {
        throw new Error(`文件清理失败：${storageError.message}`);
      }
    }

    const { error } = await serviceRoleClient.from("tracks").delete().eq("id", trackId);

    if (error) {
      throw new Error(error.message);
    }

    revalidateAdminViews(trackId);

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
