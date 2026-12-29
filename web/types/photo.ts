export interface PhotoExif {
  camera: string;
  lens: string;
  focalLength: string;
  aperture: string;
  shutter: string;
  iso: number;
  takenAt: string;
}

export type PhotoVisibility = "public" | "private";

export interface Photo {
  id: string;
  title: string;
  album: string;
  featured?: boolean;
  private?: boolean;
  width: number;
  height: number;
  aspectRatio: number;
  dominantColor: string;
  thumbUrl: string;
  previewUrl: string;
  originalUrl: string;
  originalFilename?: string;
  exif: PhotoExif;
}

export interface HealthStatus {
  status: "ok" | "degraded" | "offline" | "mock";
  vault_online: boolean;
  total_photos: number;
  disk_free_gb?: number;
}

export interface PhotosResponse {
  photos: Photo[];
  nextCursor: string | null;
  total: number;
  albums: string[];
  lenses: string[];
}

export interface PhotosQuery {
  cursor?: string | null;
  limit?: number;
  album?: string;
  lens?: string;
  camera?: string;
  q?: string;
  visibility?: PhotoVisibility;
}

export type GalleryViewMode = "masonry" | "filmstrip";

export interface ShareLinkResponse {
  token: string;
  album: string;
  visibility: PhotoVisibility;
  path: string;
  shareUrl: string;
  expiresAt: string | null;
}

export interface SharedAlbumResponse {
  token: string;
  album: string;
  total: number;
  expiresAt: string | null;
  downloadUrl: string;
  photos: Photo[];
}
