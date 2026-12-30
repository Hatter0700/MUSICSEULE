import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll().map(({ name, value }) => ({ name, value }));
        },
        setAll(updates) {
          try {
            for (const { name, value, options } of updates) cookieStore.set(name, value, options);
          } catch {
            // Server Components cannot write cookies. Proxy refreshes before render.
          }
        },
      },
    }
  );
}
