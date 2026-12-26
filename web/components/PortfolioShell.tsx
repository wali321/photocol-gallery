"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorialHero } from "@/components/EditorialHero";
import { HeroCylinderCarousel } from "@/components/HeroCylinderCarousel";
import { InteractiveGallery } from "@/components/InteractiveGallery";
import { PinchZoomLightbox } from "@/components/PinchZoomLightbox";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";
import { UploadDrawer } from "@/components/UploadDrawer";
import {
  deletePhoto,
  fetchFeaturedPhotos,
  fetchHealth,
  fetchPhotos,
  isForcedMockMode,
  updatePhoto,
} from "@/lib/media-client";
import type { HealthStatus, Photo } from "@/types/photo";

interface PortfolioShellProps {
  initialFeatured: Photo[];
  initialPhotos: Photo[];
  initialAlbums: string[];
  initialLenses: string[];
  initialHealth: HealthStatus;
  initialNextCursor: string | null;
}

type ThemeMode = "light" | "dark";

export function PortfolioShell({
  initialFeatured,
  initialPhotos,
  initialAlbums,
  initialLenses,
  initialHealth,
  initialNextCursor,
}: PortfolioShellProps) {
  const forcedMock = isForcedMockMode();

  const [featured, setFeatured] = useState<Photo[]>(initialFeatured);
  const [photos, setPhotos] = useState<Photo[]>(initialPhotos);
  const [albums, setAlbums] = useState<string[]>(initialAlbums);
  const [lenses, setLenses] = useState<string[]>(initialLenses);
  const [health, setHealth] = useState<HealthStatus>(initialHealth);
  const [nextCursor, setNextCursor] = useState<string | null>(
    initialNextCursor
  );

  const [activeAlbum, setActiveAlbum] = useState<string>("All");
  const [activeLens, setActiveLens] = useState<string>("All");
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>("light");

  const didHydrateRef = useRef(false);
  const filterSeqRef = useRef(0);

  // Sync theme state from DOM dataset bootstrapped in layout.tsx
  useEffect(() => {
    const current =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setTheme(current);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("photocol-theme", next);
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, []);

  const refreshArchive = useCallback(
    async (albumOverride?: string, lensOverride?: string) => {
      const targetAlbum = albumOverride ?? activeAlbum;
      const targetLens = lensOverride ?? activeLens;
      const [healthRes, featuredRes, photosRes] = await Promise.all([
        fetchHealth(),
        fetchFeaturedPhotos(),
        fetchPhotos({
          album: targetAlbum === "All" ? undefined : targetAlbum,
          lens: targetLens === "All" ? undefined : targetLens,
          limit: 36,
        }),
      ]);
      setHealth(healthRes);
      setFeatured(featuredRes);
      setPhotos(photosRes.photos);
      setAlbums(photosRes.albums);
      setLenses(photosRes.lenses);
      setNextCursor(photosRes.nextCursor);
    },
    [activeAlbum, activeLens]
  );

  // Hydrate once on mount so browser reflects live Pi state without resetting user filters
  useEffect(() => {
    if (forcedMock || didHydrateRef.current) return;
    didHydrateRef.current = true;
    let cancelled = false;

    async function hydrateOnce() {
      const [healthRes, featuredRes, photosRes] = await Promise.all([
        fetchHealth(),
        fetchFeaturedPhotos(),
        fetchPhotos({ limit: 36 }),
      ]);
      if (cancelled || filterSeqRef.current > 0) return;
      setHealth(healthRes);
      setFeatured(featuredRes);
      setPhotos(photosRes.photos);
      setAlbums(photosRes.albums);
      setLenses(photosRes.lenses);
      setNextCursor(photosRes.nextCursor);
    }

    void hydrateOnce();
    return () => {
      cancelled = true;
    };
  }, [forcedMock]);

  // Global keyboard shortcuts: 'U' for Upload Drawer, 'T' for Darkroom Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      if ((e.key === "t" || e.key === "T") && !selectedPhoto) {
        e.preventDefault();
        toggleTheme();
        return;
      }

      if (selectedPhoto || uploadOpen) return;
      if (e.key === "u" || e.key === "U") {
        e.preventDefault();
        setUploadOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedPhoto, uploadOpen, toggleTheme]);

  const applyFilter = useCallback(async (album: string, lens: string) => {
    const seq = ++filterSeqRef.current;
    const res = await fetchPhotos({
      album: album === "All" ? undefined : album,
      lens: lens === "All" ? undefined : lens,
      limit: 36,
    });
    if (seq !== filterSeqRef.current) return;
    setPhotos(res.photos);
    setNextCursor(res.nextCursor);
    if (res.albums.length > 0) setAlbums(res.albums);
    if (res.lenses.length > 0) setLenses(res.lenses);
  }, []);

  const handleAlbumChange = useCallback(
    (album: string) => {
      setActiveAlbum(album);
      void applyFilter(album, activeLens);
    },
    [activeLens, applyFilter]
  );

  const handleLensChange = useCallback(
    (lens: string) => {
      setActiveLens(lens);
      void applyFilter(activeAlbum, lens);
    },
    [activeAlbum, applyFilter]
  );

  const handleLoadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchPhotos({
        cursor: nextCursor,
        album: activeAlbum === "All" ? undefined : activeAlbum,
        lens: activeLens === "All" ? undefined : activeLens,
        limit: 36,
      });
      setPhotos((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const added = res.photos.filter((p) => !seen.has(p.id));
        return [...prev, ...added];
      });
      setNextCursor(res.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, activeAlbum, activeLens]);

  const handleToggleFeatured = useCallback(
    async (photo: Photo, pin: string) => {
      const updated = await updatePhoto(
        photo.id,
        { featured: !photo.featured },
        pin
      );
      setSelectedPhoto(updated);
      await refreshArchive();
    },
    [refreshArchive]
  );

  const handleDeletePhoto = useCallback(
    async (photo: Photo, pin: string) => {
      await deletePhoto(photo.id, pin);
      setSelectedPhoto(null);
      await refreshArchive();
    },
    [refreshArchive]
  );

  const lightboxList = useMemo(() => {
    const map = new Map<string, Photo>();
    for (const item of photos) map.set(item.id, item);
    for (const item of featured) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values());
  }, [photos, featured]);

  const isMockActive = forcedMock || health.status === "mock";

  const statusText = useMemo(() => {
    if (isMockActive) {
      return "LOCAL PREVIEW";
    }
    if (health.status === "offline") {
      return "PI VAULT OFFLINE";
    }
    const freeLabel =
      typeof health.disk_free_gb === "number"
        ? ` · ${health.disk_free_gb.toFixed(1)} GB FREE`
        : "";
    return `PI VAULT ONLINE${freeLabel}`;
  }, [isMockActive, health.status, health.disk_free_gb]);

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--ink-primary)]">
      <ScrollProgressBar />

      {/* Editorial Top Bar */}
      <header className="mx-auto flex max-w-[1440px] items-center justify-between border-b border-[var(--border-hairline)] px-4 py-4 md:px-10">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium tracking-[0.16em] text-[var(--ink-primary)]">
            MONOGRAPH 01
          </span>
          <span className="hidden font-mono text-[11px] text-[var(--ink-muted)] sm:inline">
            / NIKON D3000 ARCHIVE
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
          <span aria-live="polite" className="hidden lg:inline">
            {statusText}
          </span>
          <span className="hidden sm:inline">{health.total_photos} PLATES</span>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle Darkroom Mode"
            className="cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]"
          >
            {theme === "dark" ? "Daylight [T]" : "Darkroom [T]"}
          </button>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)]"
          >
            Upload [U]
          </button>
        </div>
      </header>

      <main>
        <EditorialHero
          totalPhotos={health.total_photos}
          vaultOnline={health.vault_online}
        />

        <HeroCylinderCarousel
          photos={featured}
          fallbackPhotos={photos}
          onSelectPhoto={setSelectedPhoto}
        />

        <div className="pt-12 md:pt-16">
          <InteractiveGallery
            photos={photos}
            albums={albums}
            lenses={lenses}
            activeAlbum={activeAlbum}
            activeLens={activeLens}
            onAlbumChange={handleAlbumChange}
            onLensChange={handleLensChange}
            onSelectPhoto={setSelectedPhoto}
            hasMore={Boolean(nextCursor)}
            loadingMore={loadingMore}
            onLoadMore={handleLoadMore}
          />
        </div>
      </main>

      <footer className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 border-t border-[var(--border-hairline)] px-4 py-6 font-mono text-[11px] tracking-[0.04em] text-[var(--ink-muted)] md:px-10">
        <span>LIGHT &amp; GRAIN · PERSONAL DSLR ARCHIVE</span>
        <span>LOCAL VAULT · RASPBERRY PI 4 NODE</span>
      </footer>

      <UploadDrawer
        open={uploadOpen}
        albums={albums}
        isMockMode={isMockActive}
        onClose={() => setUploadOpen(false)}
        onUploadComplete={() => refreshArchive()}
      />

      <PinchZoomLightbox
        photo={selectedPhoto}
        photos={lightboxList}
        vaultOnline={health.vault_online}
        isMockMode={isMockActive}
        onClose={() => setSelectedPhoto(null)}
        onNavigate={setSelectedPhoto}
        onToggleFeatured={handleToggleFeatured}
        onDeletePhoto={handleDeletePhoto}
      />
    </div>
  );
}
