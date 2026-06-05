import { HomePageClient } from "@/components/home-page-client";
import { getAdminEmails } from "@/utils/supabase/admin";
import { createServerSupabaseClient } from "@/utils/supabase/server";

type HomeSearchParams = Promise<{
  artistId?: string;
  keyword?: string;
}>;

export default async function Home({
  searchParams,
}: {
  searchParams: HomeSearchParams;
}) {
  const params = await searchParams;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const adminEmails = getAdminEmails();
  const initialIsAdmin = Boolean(
    user?.email && adminEmails.has(user.email.trim().toLowerCase())
  );

  return (
    <HomePageClient
      initialIsAdmin={initialIsAdmin}
      initialArtistId={params.artistId ?? ""}
      initialKeyword={params.keyword ?? ""}
    />
  );
}
