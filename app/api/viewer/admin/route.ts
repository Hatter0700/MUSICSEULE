import { getAdminEmails } from "@/utils/supabase/admin";
import { createServerSupabaseClient } from "@/utils/supabase/server";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  const adminId = user?.email && getAdminEmails().has(user.email.trim().toLowerCase()) ? user.id : null;
  return Response.json({ adminId }, { headers: { "Cache-Control": "private, no-store" } });
}
