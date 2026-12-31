import { HomePageClient } from "@/components/home-page-client";
import { createClient } from "@supabase/supabase-js";
import { readCatalog } from "@/utils/catalog";

// Start public reads while the browser downloads the shell. Never use a user's
// cookies or an elevated key for discovery. Slow networks can retry client-side.
async function publicCatalog() {
  const signal = AbortSignal.timeout(4500);
  return readCatalog(createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (url, init) => fetch(url, { ...init, signal, cache: "no-store" }) },
    }
  ));
}

type HomeSearchParams = Promise<{
  artistId?: string | string[];
  keyword?: string | string[];
}>;

function first(value?: string | string[]) {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function Home({
  searchParams,
}: {
  searchParams: HomeSearchParams;
}) {
  const params = await searchParams;

  return (
    <HomePageClient
      initialCatalog={process.env.NEXT_PUBLIC_TRACK_STORAGE === "oss" ? publicCatalog().catch(() => null) : undefined}
      initialArtistId={first(params.artistId)}
      initialKeyword={first(params.keyword)}
    />
  );
}
