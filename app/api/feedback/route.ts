import { NextRequest, NextResponse } from "next/server";
import { parseFeedback } from "@/utils/feedback";
import { guestActor } from "@/utils/guest-actor";
import { createServiceRoleSupabaseClient } from "@/utils/supabase/admin";
import { createServerSupabaseClient } from "@/utils/supabase/server";

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return new Response(null, { status: 403 });
  }
  const length = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length <= 0 || length > 12288) {
    return new Response(null, { status: 413 });
  }
  const input = parseFeedback(await request.json().catch(() => null));
  if (!input) return new Response(null, { status: 400 });
  const admin = createServiceRoleSupabaseClient();
  if (!admin) return new Response(null, { status: 503 });
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims.is_anonymous ? null : data?.claims.sub ?? null;
  const response = new NextResponse(null, { status: 204 });
  const actor = user ?? guestActor(request, response, "/api/feedback");
  const { error } = await admin.rpc("submit_beta_feedback", {
    p_actor: actor, p_user: user, p_category: input.category, p_message: input.message, p_contact: input.contact,
  });
  if (error) {
    if (error.code === "P0429") return new Response(null, { status: 429 });
    console.error("beta_feedback submission failed", error.code);
    return new Response(null, { status: 503 });
  }
  return response;
}
