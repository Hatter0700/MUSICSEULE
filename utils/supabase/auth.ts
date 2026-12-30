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
  user: User
): Promise<ViewerProfileResult> {
  const fallbackRole = "listener";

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
      display_name: getDefaultDisplayName(user),
    })
    .select("user_id, role, display_name, avatar_url, bio, created_at, updated_at")
    .single();

  if (createError?.code === "23505") {
    const { data, error } = await supabase.from("profiles").select("*").eq("user_id", user.id).single();
    return { profile: data, error: error ? new Error(error.message) : null };
  }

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
  user: User
) {
  const { profile, error } = await ensureUserProfile(supabase, user);

  return {
    role: profile?.role ?? "listener",
    error,
  };
}
