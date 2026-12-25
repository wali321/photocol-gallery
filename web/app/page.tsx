import { PortfolioShell } from "@/components/PortfolioShell";
import {
  fetchFeaturedPhotos,
  fetchHealth,
  fetchPhotos,
} from "@/lib/media-client";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [health, featured, initialFeed] = await Promise.all([
    fetchHealth(),
    fetchFeaturedPhotos(),
    fetchPhotos({ limit: 36 }),
  ]);

  return (
    <PortfolioShell
      initialFeatured={featured}
      initialPhotos={initialFeed.photos}
      initialAlbums={initialFeed.albums}
      initialLenses={initialFeed.lenses}
      initialHealth={health}
      initialNextCursor={initialFeed.nextCursor}
    />
  );
}
