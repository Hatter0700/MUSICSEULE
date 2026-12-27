import { HomePageClient } from "@/components/home-page-client";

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
      initialArtistId={first(params.artistId)}
      initialKeyword={first(params.keyword)}
    />
  );
}
