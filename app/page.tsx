import { HomePageClient } from "@/components/home-page-client";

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

  return (
    <HomePageClient
      initialArtistId={params.artistId ?? ""}
      initialKeyword={params.keyword ?? ""}
    />
  );
}
