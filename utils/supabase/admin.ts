import "server-only";
import { createClient, type User } from "@supabase/supabase-js";

// Only pass users returned by auth.getUser(). Re-registering an address must not restore access.
export function isAdmin(user: User | null) {
  if (!user?.id || !user.email_confirmed_at || user.is_anonymous) return false;
  return (process.env.ADMIN_USER_IDS ?? "").split(",").some(id => id.trim().toLowerCase() === user.id);
}

export function createServiceRoleSupabaseClient() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) {
    return null;
  }

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
