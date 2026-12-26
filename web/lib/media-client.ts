import { MOCK_CATALOG } from "@/lib/mock-catalog";
import type {
  HealthStatus,
  Photo,
  PhotosQuery,
  PhotosResponse,
} from "@/types/photo";

const PUBLIC_API_BASE = (process.env.NEXT_PUBLIC_MEDIA_API_URL ?? "")
  .trim()
  .replace(/\/+$/, "");

const INTERNAL_API_BASE = (
  process.env.INTERNAL_MEDIA_API_URL ??
  (PUBLIC_API_BASE || "http://127.0.0.1:8000")
)
  .trim()
  .replace(/\/+$/, "");

const FORCE_MOCK =
  (process.env.NEXT_PUBLIC_USE_MOCK ?? "").trim().toLowerCase() === "true";

const UPLOAD_PIN_STORAGE_KEY = "photocol_upload_pin";

export function isForcedMockMode(): boolean {
  return FORCE_MOCK;
}

function getRequestBase(): string {
  if (typeof window === "undefined") {
    return INTERNAL_API_BASE;
  }
  return PUBLIC_API_BASE;
}

function resolveMediaUrl(url: string): string {
  if (
    !url ||
    url.startsWith("data:") ||
    url.startsWith("http://") ||
    url.startsWith("https://")
  ) {
    return url;
  }
  if (!PUBLIC_API_BASE) {
    return url.startsWith("/") ? url : `/${url}`;
  }
  return `${PUBLIC_API_BASE}${url.startsWith("/") ? url : `/${url}`}`;
}

function normalizePhoto(photo: Photo): Photo {
  return {
    ...photo,
    thumbUrl: resolveMediaUrl(photo.thumbUrl),
    previewUrl: resolveMediaUrl(photo.previewUrl),
    originalUrl: resolveMediaUrl(photo.originalUrl),
  };
}

export function queryMockCatalog(query: PhotosQuery = {}): PhotosResponse {
  const albumFilter = query.album?.trim().toLowerCase();
  const lensFilter = query.lens?.trim().toLowerCase();
  const cameraFilter = query.camera?.trim().toLowerCase();
  const search = query.q?.trim().toLowerCase();
  const limit = query.limit ?? 24;

  const filtered = MOCK_CATALOG.filter((photo) => {
    if (
      albumFilter &&
      albumFilter !== "all" &&
      photo.album.toLowerCase() !== albumFilter
    ) {
      return false;
    }
    if (
      lensFilter &&
      lensFilter !== "all" &&
      !photo.exif.lens.toLowerCase().includes(lensFilter)
    ) {
      return false;
    }
    if (
      cameraFilter &&
      cameraFilter !== "all" &&
      !photo.exif.camera.toLowerCase().includes(cameraFilter)
    ) {
      return false;
    }
    if (search) {
      const hay =
        `${photo.title} ${photo.album} ${photo.exif.lens} ${photo.exif.camera}`.toLowerCase();
      if (!hay.includes(search)) {
        return false;
      }
    }
    return true;
  });

  const startIndex = query.cursor ? Number.parseInt(query.cursor, 10) || 0 : 0;
  const slice = filtered.slice(startIndex, startIndex + limit);
  const nextCursor =
    startIndex + limit < filtered.length ? String(startIndex + limit) : null;

  const albums = Array.from(new Set(MOCK_CATALOG.map((p) => p.album))).sort();
  const lenses = Array.from(
    new Set(MOCK_CATALOG.map((p) => p.exif.lens))
  ).sort();

  return {
    photos: slice,
    nextCursor,
    total: filtered.length,
    albums,
    lenses,
  };
}

export function getMockFeatured(): Photo[] {
  const featured = MOCK_CATALOG.filter(
    (p) => p.featured || p.album === "Featured"
  );
  if (featured.length >= 9) {
    return featured.slice(0, 9);
  }
  const rest = MOCK_CATALOG.filter((p) => !p.featured && p.album !== "Featured");
  return [...featured, ...rest].slice(0, 9);
}

export async function fetchHealth(): Promise<HealthStatus> {
  if (FORCE_MOCK) {
    return {
      status: "mock",
      vault_online: true,
      total_photos: MOCK_CATALOG.length,
    };
  }

  try {
    const res = await fetch(`${getRequestBase()}/api/health`, {
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Health check failed with ${res.status}`);
    }
    return (await res.json()) as HealthStatus;
  } catch {
    return {
      status: "mock",
      vault_online: true,
      total_photos: MOCK_CATALOG.length,
    };
  }
}

export async function fetchFeaturedPhotos(): Promise<Photo[]> {
  if (FORCE_MOCK) {
    return getMockFeatured();
  }

  try {
    const res = await fetch(`${getRequestBase()}/api/featured`, {
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Featured request failed with ${res.status}`);
    }
    const data = (await res.json()) as { photos: Photo[] };
    return (data.photos ?? []).map(normalizePhoto);
  } catch {
    return getMockFeatured();
  }
}

export async function fetchPhotos(
  query: PhotosQuery = {}
): Promise<PhotosResponse> {
  if (FORCE_MOCK) {
    return queryMockCatalog(query);
  }

  const params = new URLSearchParams();
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.limit) params.set("limit", String(query.limit));
  if (query.album && query.album !== "All") params.set("album", query.album);
  if (query.lens && query.lens !== "All") params.set("lens", query.lens);
  if (query.camera && query.camera !== "All") params.set("camera", query.camera);
  if (query.q) params.set("q", query.q);

  const qs = params.toString();
  try {
    const res = await fetch(`${getRequestBase()}/api/photos${qs ? `?${qs}` : ""}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Photos request failed with ${res.status}`);
    }
    const data = (await res.json()) as PhotosResponse;
    return {
      ...data,
      photos: (data.photos ?? []).map(normalizePhoto),
    };
  } catch {
    return queryMockCatalog(query);
  }
}

export function getStoredUploadPin(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(UPLOAD_PIN_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setStoredUploadPin(pin: string): void {
  if (typeof window === "undefined") return;
  try {
    if (pin.trim()) {
      window.sessionStorage.setItem(UPLOAD_PIN_STORAGE_KEY, pin.trim());
    } else {
      window.sessionStorage.removeItem(UPLOAD_PIN_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export interface UploadSingleParams {
  file: File;
  album: string;
  title?: string;
  featured: boolean;
  pin: string;
  onProgress?: (percent: number) => void;
}

export function uploadPhotoFile({
  file,
  album,
  title,
  featured,
  pin,
  onProgress,
}: UploadSingleParams): Promise<Photo> {
  if (FORCE_MOCK) {
    return Promise.reject(
      new Error("Uploads require the Raspberry Pi backend (mock mode is enabled).")
    );
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = `${PUBLIC_API_BASE}/api/upload`;
    xhr.open("POST", url, true);
    xhr.setRequestHeader("X-Upload-Pin", pin.trim());

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { uploaded?: Photo[] };
          const item = parsed.uploaded?.[0];
          if (!item) {
            reject(new Error("Empty response from server"));
            return;
          }
          resolve(normalizePhoto(item));
        } catch {
          reject(new Error("Invalid JSON response from upload endpoint"));
        }
      } else {
        let message = `Upload failed (${xhr.status})`;
        try {
          const errJson = JSON.parse(xhr.responseText) as { detail?: string };
          if (errJson.detail) message = errJson.detail;
        } catch {
          // ignore
        }
        reject(new Error(message));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Network error reaching Pi upload API"));
    };

    const formData = new FormData();
    formData.append("files", file);
    formData.append("album", album.trim() || "Archive");
    if (title && title.trim()) {
      formData.append("title", title.trim());
    }
    formData.append("featured", featured ? "true" : "false");

    xhr.send(formData);
  });
}

export async function updatePhoto(
  id: string,
  patch: { title?: string; album?: string; featured?: boolean },
  pin: string
): Promise<Photo> {
  if (FORCE_MOCK) {
    throw new Error("Editing requires the Raspberry Pi backend.");
  }

  const res = await fetch(`${PUBLIC_API_BASE}/api/photos/${id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-Upload-Pin": pin.trim(),
    },
    body: JSON.stringify(patch),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(err.detail || `Update failed (${res.status})`);
  }

  const data = (await res.json()) as { photo: Photo };
  return normalizePhoto(data.photo);
}

export async function deletePhoto(id: string, pin: string): Promise<void> {
  if (FORCE_MOCK) {
    throw new Error("Deleting requires the Raspberry Pi backend.");
  }

  const res = await fetch(`${PUBLIC_API_BASE}/api/photos/${id}`, {
    method: "DELETE",
    headers: {
      "X-Upload-Pin": pin.trim(),
    },
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(err.detail || `Delete failed (${res.status})`);
  }
}

export async function batchUpdatePhotos(
  ids: string[],
  patch: { album?: string; featured?: boolean },
  pin: string
): Promise<{ updated: number }> {
  if (FORCE_MOCK) {
    throw new Error("Batch updates require the Raspberry Pi backend.");
  }

  const res = await fetch(`${PUBLIC_API_BASE}/api/photos/batch/update`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Upload-Pin": pin.trim(),
    },
    body: JSON.stringify({ ids, ...patch }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(err.detail || `Batch update failed (${res.status})`);
  }

  return (await res.json()) as { updated: number };
}

export async function batchDeletePhotos(
  ids: string[],
  pin: string
): Promise<{ deleted: number }> {
  if (FORCE_MOCK) {
    throw new Error("Batch deletes require the Raspberry Pi backend.");
  }

  const res = await fetch(`${PUBLIC_API_BASE}/api/photos/batch/delete`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Upload-Pin": pin.trim(),
    },
    body: JSON.stringify({ ids }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(err.detail || `Batch delete failed (${res.status})`);
  }

  return (await res.json()) as { deleted: number };
}

export async function batchDownloadPhotos(ids: string[]): Promise<Blob> {
  if (FORCE_MOCK) {
    throw new Error("ZIP download requires the Raspberry Pi backend.");
  }

  const res = await fetch(`${PUBLIC_API_BASE}/api/photos/batch/download`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ids }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(err.detail || `Batch download failed (${res.status})`);
  }

  return await res.blob();
}
