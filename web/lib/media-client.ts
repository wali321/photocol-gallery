import { MOCK_CATALOG } from "@/lib/mock-catalog";
import type {
  HealthStatus,
  Photo,
  PhotoVisibility,
  PhotosQuery,
  PhotosResponse,
  ShareLinkResponse,
  SharedAlbumResponse,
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
const MOCK_PRIVATE_STORAGE_KEY = "photocol_mock_private_unlocked";
const MOCK_PRIVATE_PASSWORD = "1234";

export function isForcedMockMode(): boolean {
  return FORCE_MOCK;
}

function getMockPrivateUnlocked(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(MOCK_PRIVATE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function setMockPrivateUnlocked(unlocked: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (unlocked) {
      window.sessionStorage.setItem(MOCK_PRIVATE_STORAGE_KEY, "1");
    } else {
      window.sessionStorage.removeItem(MOCK_PRIVATE_STORAGE_KEY);
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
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
  const wantPrivate = query.visibility === "private";
  const limit = query.limit ?? 24;

  const visibilityPool = MOCK_CATALOG.filter((photo) =>
    wantPrivate ? Boolean(photo.private) : !photo.private
  );

  const filtered = visibilityPool.filter((photo) => {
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

  const albums = Array.from(new Set(visibilityPool.map((p) => p.album))).sort();
  const lenses = Array.from(
    new Set(visibilityPool.map((p) => p.exif.lens))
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
  return MOCK_CATALOG.filter(
    (p) => !p.private && (p.featured || p.album === "Featured")
  );
}

export async function fetchHealth(): Promise<HealthStatus> {
  const publicCount = MOCK_CATALOG.filter((p) => !p.private).length;
  if (FORCE_MOCK) {
    return {
      status: "mock",
      vault_online: true,
      total_photos: publicCount,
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
      total_photos: publicCount,
    };
  }
}

export async function fetchFeaturedPhotos(): Promise<Photo[]> {
  if (FORCE_MOCK) {
    return getMockFeatured();
  }

  try {
    const res = await fetch(
      `${getRequestBase()}/api/featured?strict=true&limit=200`,
      {
        cache: "no-store",
      }
    );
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
    if (query.visibility === "private" && !getMockPrivateUnlocked()) {
      throw new Error("Private gallery is locked");
    }
    return queryMockCatalog(query);
  }

  const params = new URLSearchParams();
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.limit) params.set("limit", String(query.limit));
  if (query.album && query.album !== "All") params.set("album", query.album);
  if (query.lens && query.lens !== "All") params.set("lens", query.lens);
  if (query.camera && query.camera !== "All") params.set("camera", query.camera);
  if (query.q) params.set("q", query.q);
  if (query.visibility === "private") params.set("visibility", "private");

  const qs = params.toString();
  let authLockedError = false;
  try {
    const res = await fetch(`${getRequestBase()}/api/photos${qs ? `?${qs}` : ""}`, {
      cache: "no-store",
      credentials: "include",
    });
    if (res.status === 401 && query.visibility === "private") {
      authLockedError = true;
      throw new Error("Private gallery is locked");
    }
    if (!res.ok) {
      throw new Error(`Photos request failed with ${res.status}`);
    }
    const data = (await res.json()) as PhotosResponse;
    return {
      ...data,
      photos: (data.photos ?? []).map(normalizePhoto),
    };
  } catch (err) {
    if (authLockedError) {
      throw err instanceof Error ? err : new Error("Private gallery is locked");
    }
    if (query.visibility === "private" && !getMockPrivateUnlocked()) {
      throw new Error("Private gallery is locked");
    }
    return queryMockCatalog(query);
  }
}

export async function fetchPrivateStatus(): Promise<{
  unlocked: boolean;
  isMock: boolean;
}> {
  if (FORCE_MOCK) {
    return { unlocked: getMockPrivateUnlocked(), isMock: true };
  }

  try {
    const res = await fetch(`${getRequestBase()}/api/private/status`, {
      cache: "no-store",
      credentials: "include",
    });
    if (!res.ok) {
      throw new Error(`Status check failed (${res.status})`);
    }
    const data = (await res.json()) as { unlocked?: boolean };
    return { unlocked: Boolean(data.unlocked), isMock: false };
  } catch {
    return { unlocked: getMockPrivateUnlocked(), isMock: true };
  }
}

export async function unlockPrivateGallery(
  password: string
): Promise<{ unlocked: boolean }> {
  const cleaned = password.trim();
  if (!cleaned) {
    throw new Error("Enter private gallery password");
  }

  if (FORCE_MOCK) {
    if (cleaned !== MOCK_PRIVATE_PASSWORD) {
      throw new Error("Invalid private gallery password");
    }
    setMockPrivateUnlocked(true);
    return { unlocked: true };
  }

  try {
    const res = await fetch(`${getRequestBase()}/api/private/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ password: cleaned }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { detail?: string };
      throw new Error(err.detail || "Invalid private gallery password");
    }
    return (await res.json()) as { unlocked: boolean };
  } catch (err) {
    if (err instanceof TypeError) {
      if (cleaned !== MOCK_PRIVATE_PASSWORD) {
        throw new Error("Invalid private gallery password");
      }
      setMockPrivateUnlocked(true);
      return { unlocked: true };
    }
    throw err;
  }
}

export async function lockPrivateGallery(): Promise<void> {
  setMockPrivateUnlocked(false);
  if (FORCE_MOCK) return;
  try {
    await fetch(`${getRequestBase()}/api/private/lock`, {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // ignore offline lock errors after clearing local mock session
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
  isPrivate?: boolean;
  pin: string;
  onProgress?: (percent: number) => void;
}

export function uploadPhotoFile({
  file,
  album,
  title,
  featured,
  isPrivate = false,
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
    xhr.withCredentials = true;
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
    formData.append("featured", isPrivate ? "false" : featured ? "true" : "false");
    formData.append("private", isPrivate ? "true" : "false");

    xhr.send(formData);
  });
}

export async function updatePhoto(
  id: string,
  patch: { title?: string; album?: string; featured?: boolean; private?: boolean },
  pin: string
): Promise<Photo> {
  if (FORCE_MOCK) {
    throw new Error("Editing requires the Raspberry Pi backend.");
  }

  const res = await fetch(`${PUBLIC_API_BASE}/api/photos/${id}`, {
    method: "PATCH",
    credentials: "include",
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
    credentials: "include",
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
  patch: { album?: string; featured?: boolean; private?: boolean },
  pin: string
): Promise<{ updated: number }> {
  if (FORCE_MOCK) {
    throw new Error("Batch updates require the Raspberry Pi backend.");
  }

  const res = await fetch(`${PUBLIC_API_BASE}/api/photos/batch/update`, {
    method: "POST",
    credentials: "include",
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
    credentials: "include",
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
    credentials: "include",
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

export function getAlbumDownloadUrl(
  album: string,
  visibility: PhotoVisibility = "public"
): string {
  const params = new URLSearchParams({
    album: album.trim(),
    visibility,
  });
  return `${PUBLIC_API_BASE}/api/albums/download?${params.toString()}`;
}

export function downloadAlbumZip(
  album: string,
  visibility: PhotoVisibility = "public"
): void {
  if (FORCE_MOCK) {
    throw new Error("Album ZIP download requires the Raspberry Pi backend.");
  }
  const cleanAlbum = album.trim();
  if (!cleanAlbum || cleanAlbum.toLowerCase() === "all") return;

  const anchor = document.createElement("a");
  anchor.href = getAlbumDownloadUrl(cleanAlbum, visibility);
  anchor.download = "";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export async function createAlbumShare(
  album: string,
  visibility: PhotoVisibility,
  pin: string,
  expiresInDays = 30
): Promise<ShareLinkResponse> {
  if (FORCE_MOCK) {
    throw new Error("Share links require the Raspberry Pi backend.");
  }

  const res = await fetch(`${PUBLIC_API_BASE}/api/shares`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "X-Upload-Pin": pin.trim(),
    },
    body: JSON.stringify({
      album: album.trim(),
      visibility,
      expires_in_days: expiresInDays,
    }),
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(err.detail || `Failed creating share link (${res.status})`);
  }

  return (await res.json()) as ShareLinkResponse;
}

export async function revokeAlbumShare(
  token: string,
  pin: string
): Promise<void> {
  if (FORCE_MOCK) {
    throw new Error("Share links require the Raspberry Pi backend.");
  }

  const res = await fetch(
    `${PUBLIC_API_BASE}/api/shares/${encodeURIComponent(token)}`,
    {
      method: "DELETE",
      credentials: "include",
      headers: {
        "X-Upload-Pin": pin.trim(),
      },
    }
  );

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { detail?: string };
    throw new Error(err.detail || `Failed revoking share link (${res.status})`);
  }
}

export async function fetchSharedAlbum(
  token: string
): Promise<SharedAlbumResponse | null> {
  if (FORCE_MOCK) {
    return null;
  }

  try {
    const res = await fetch(
      `${getRequestBase()}/api/shares/${encodeURIComponent(token)}`,
      { cache: "no-store" }
    );
    if (res.status === 404 || res.status === 410) {
      return null;
    }
    if (!res.ok) {
      throw new Error(`Shared album fetch failed (${res.status})`);
    }
    const data = (await res.json()) as SharedAlbumResponse;
    return {
      ...data,
      downloadUrl: resolveMediaUrl(data.downloadUrl),
      photos: (data.photos ?? []).map(normalizePhoto),
    };
  } catch {
    return null;
  }
}

export function getSharedAlbumDownloadUrl(token: string): string {
  return resolveMediaUrl(`/api/shares/${encodeURIComponent(token)}/download`);
}
