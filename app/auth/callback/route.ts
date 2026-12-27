import { returnPath, withReturn } from "@/utils/navigation";
import { createServerSupabaseClient } from "@/utils/supabase/server";

// Default Supabase email templates return a single-use PKCE code.
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const kind = params.get("type");
  const next = returnPath(params.get("next"));
  const redirect = (location: string) => new Response(null, {
    status: 303, headers: { Location: location, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" },
  });
  if (code && !params.has("error") && (kind === "signup" || kind === "recovery")) {
    const client = await createServerSupabaseClient();
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (!error && data.session) {
      return redirect(kind === "recovery" ? withReturn("/reset-password", next) : next ?? "/");
    }
  }
  return redirect(withReturn("/login?authError=1", next));
}
