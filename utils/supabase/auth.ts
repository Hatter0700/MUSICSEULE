import { isAuthSessionMissingError, type User } from "@supabase/supabase-js";
import type { createClient } from "@/utils/supabase/client";
import type { ProfileRecord, ProfileRole } from "@/utils/supabase/config";

type BrowserSupabaseClient = ReturnType<typeof createClient>;

type SafeUserResult = {
  user: User | null;
  error: Error | null;
};

type ViewerProfileResult = {
  profile: ProfileRecord | null;
  error: Error | null;
};

let pendingUserRequest: Promise<SafeUserResult> | null = null;

export function getSafeUser(supabase: BrowserSupabaseClient) {
  pendingUserRequest ??= supabase.auth
    .getUser()
    .then(({ data, error }) => ({
      user: data.user,
      error: error && !isAuthSessionMissingError(error) ? new Error(error.message) : null,
    }))
    .catch((error: unknown) => ({
      user: null,
      error: error instanceof Error ? error : new Error("Supabase auth request failed"),
    }))
    .finally(() => {
      pendingUserRequest = null;
    });

  return pendingUserRequest;
}

export function getMetadataRole(user: User | null): ProfileRole {
  return user?.user_metadata.role === "artist" ? "artist" : "listener";
}

function getDefaultDisplayName(user: User) {
  return user.email?.split("@")[0] || null;
}

function createFallbackProfile(user: User, role: ProfileRole): ProfileRecord {
  const now = new Date().toISOString();

  return {
    user_id: user.id,
    role,
    display_name: getDefaultDisplayName(user),
    avatar_url: null,
    bio: null,
    created_at: now,
    updated_at: now,
  };
}

export async function ensureUserProfile(
  supabase: BrowserSupabaseClient,
  user: User,
  preferredRole?: ProfileRole
): Promise<ViewerProfileResult> {
  const fallbackRole = preferredRole ?? getMetadataRole(user);

  const { data: existingProfile, error: readError } = await supabase
    .from("profiles")
    .select("user_id, role, display_name, avatar_url, bio, created_at, updated_at")
    .eq("user_id", user.id)
    .maybeSingle();

  if (existingProfile) {
    return {
      profile: existingProfile as ProfileRecord,
      error: null,
    };
  }

  if (readError) {
    return {
      profile: createFallbackProfile(user, fallbackRole),
      error: new Error(readError.message),
    };
  }

  const { data: createdProfile, error: createError } = await supabase
    .from("profiles")
    .insert({
      user_id: user.id,
      role: fallbackRole,
      display_name: getDefaultDisplayName(user),
    })
    .select("user_id, role, display_name, avatar_url, bio, created_at, updated_at")
    .single();

  if (createError) {
    return {
      profile: createFallbackProfile(user, fallbackRole),
      error: new Error(createError.message),
    };
  }

  return {
    profile: createdProfile as ProfileRecord,
    error: null,
  };
}

export async function getViewerRole(
  supabase: BrowserSupabaseClient,
  user: User,
  preferredRole?: ProfileRole
) {
  const { profile, error } = await ensureUserProfile(supabase, user, preferredRole);

  return {
    role: profile?.role ?? preferredRole ?? getMetadataRole(user),
    error,
  };
}
