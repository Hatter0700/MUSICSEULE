"use server";

import { getAdminEmails } from "@/utils/supabase/admin";
import { createServerSupabaseClient } from "@/utils/supabase/server";

export async function getAdminViewerId() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user?.email && getAdminEmails().has(user.email.trim().toLowerCase()) ? user.id : null;
}
