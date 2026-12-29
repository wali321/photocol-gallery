import { FeaturedGalleryShell } from "@/components/FeaturedGalleryShell";
import {
  fetchFeaturedPhotos,
  fetchHealth,
  fetchPhotos,
} from "@/lib/media-client";

export const dynamic = "force-dynamic";

export default async function FeaturedPage() {
  const [health, featured, feed] = await Promise.all([
    fetchHealth(),
    fetchFeaturedPhotos(),
    fetchPhotos({ limit: 1 }),
  ]);

  return (
    <FeaturedGalleryShell
      initialPhotos={featured}
      initialAlbums={feed.albums}
      initialHealth={health}
    />
  );
}
