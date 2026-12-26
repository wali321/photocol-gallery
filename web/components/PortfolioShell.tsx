"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BatchActionBar } from "@/components/BatchActionBar";
import { EditorialHero } from "@/components/EditorialHero";
import { InteractiveGallery } from "@/components/InteractiveGallery";
import { PinchZoomLightbox } from "@/components/PinchZoomLightbox";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";
import { UploadDrawer } from "@/components/UploadDrawer";
import {
  batchDeletePhotos,
  batchDownloadPhotos,
  batchUpdatePhotos,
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
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const lastSelectedIdRef = useRef<string | null>(null);

  const didHydrateRef = useRef(false);
  const filterSeqRef = useRef(0);

  useEffect(() => {
    const current =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setTheme(current);
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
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

  const clearSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    lastSelectedIdRef.current = null;
  }, []);

  const selectAllVisible = useCallback(() => {
    setSelectionMode(true);
    setSelectedIds(new Set(photos.map((p) => p.id)));
  }, [photos]);

  const toggleSelectionMode = useCallback(() => {
    setSelectionMode((prev) => {
      if (prev) {
        setSelectedIds(new Set());
        lastSelectedIdRef.current = null;
        return false;
      }
      return true;
    });
  }, []);

  const handleToggleSelect = useCallback(
    (photoId: string, shiftKey: boolean) => {
      setSelectionMode(true);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastSelectedIdRef.current) {
          const orderedIds = photos.map((p) => p.id);
          const startIdx = orderedIds.indexOf(lastSelectedIdRef.current);
          const endIdx = orderedIds.indexOf(photoId);
          if (startIdx !== -1 && endIdx !== -1) {
            const [lo, hi] =
              startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
            for (let i = lo; i <= hi; i++) {
              next.add(orderedIds[i]);
            }
            lastSelectedIdRef.current = photoId;
            return next;
          }
        }

        if (next.has(photoId)) {
          next.delete(photoId);
        } else {
          next.add(photoId);
        }
        lastSelectedIdRef.current = photoId;
        return next;
      });
    },
    [photos]
  );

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

  // Global keyboard shortcuts: 'T' Darkroom, 'U' Upload, 'S' Select Mode, 'F' Fullscreen, Ctrl/Cmd+A & Escape in Selection Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT")
      );

      if (e.key === "Escape" && !selectedPhoto && !uploadOpen && (selectionMode || selectedIds.size > 0)) {
        if (isTyping) return;
        e.preventDefault();
        clearSelection();
        return;
      }

      if (isTyping) return;

      if (
        (e.metaKey || e.ctrlKey) &&
        (e.key === "a" || e.key === "A") &&
        selectionMode &&
        !selectedPhoto &&
        !uploadOpen
      ) {
        e.preventDefault();
        selectAllVisible();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if ((e.key === "t" || e.key === "T") && !selectedPhoto) {
        e.preventDefault();
        toggleTheme();
        return;
      }

      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (selectedPhoto || uploadOpen) return;

      if (e.key === "u" || e.key === "U") {
        e.preventDefault();
        setUploadOpen(true);
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        toggleSelectionMode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selectedPhoto,
    uploadOpen,
    selectionMode,
    selectedIds.size,
    toggleTheme,
    toggleFullscreen,
    toggleSelectionMode,
    clearSelection,
    selectAllVisible,
  ]);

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

  const handleQuickAlbumSelect = useCallback(
    (album: string) => {
      handleAlbumChange(album);
      const target = document.getElementById("archive-gallery");
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [handleAlbumChange]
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

  const handleBatchMoveToAlbum = useCallback(
    async (album: string, pin: string) => {
      const ids = Array.from(selectedIds);
      await batchUpdatePhotos(ids, { album }, pin);
      clearSelection();
      await refreshArchive();
    },
    [selectedIds, clearSelection, refreshArchive]
  );

  const handleBatchSetFeatured = useCallback(
    async (isFeatured: boolean, pin: string) => {
      const ids = Array.from(selectedIds);
      await batchUpdatePhotos(ids, { featured: isFeatured }, pin);
      clearSelection();
      await refreshArchive();
    },
    [selectedIds, clearSelection, refreshArchive]
  );

  const handleBatchDownloadZip = useCallback(async () => {
    const ids = Array.from(selectedIds);
    const blob = await batchDownloadPhotos(ids);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "photocol-selection.zip";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }, [selectedIds]);

  const handleBatchDelete = useCallback(
    async (pin: string) => {
      const ids = Array.from(selectedIds);
      await batchDeletePhotos(ids, pin);
      clearSelection();
      await refreshArchive();
    },
    [selectedIds, clearSelection, refreshArchive]
  );

  const lightboxList = useMemo(() => {
    const map = new Map<string, Photo>();
    for (const item of photos) map.set(item.id, item);
    for (const item of featured) {
      if (!map.has(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values());
  }, [photos, featured]);

  const quickAlbums = useMemo(() => {
    return Array.from(
      new Set(["All", ...albums.filter((a) => a.toLowerCase() !== "all")])
    ).slice(0, 5);
  }, [albums]);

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

      {/* Sticky Editorial Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-paper-translucent)] pt-[env(safe-area-inset-top)] backdrop-blur-xs">
        <div className="archival-container flex min-h-[var(--header-height)] items-center justify-between gap-2 py-2 sm:gap-4 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-3 lg:gap-4">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-xs font-medium tracking-[0.14em] text-[var(--ink-primary)] sm:tracking-[0.16em] tv:text-sm">
                MONOGRAPH 01
              </span>
              <span className="hidden font-mono text-[11px] text-[var(--ink-muted)] md:inline tv:text-xs">
                / NIKON D3000
              </span>
            </div>

            <nav
              aria-label="Quick album filters"
              className="hidden items-center gap-1.5 border-l border-[var(--border-hairline)] pl-4 lg:flex"
            >
              {quickAlbums.map((alb) => {
                const selected = activeAlbum.toLowerCase() === alb.toLowerCase();
                return (
                  <button
                    key={alb}
                    type="button"
                    onClick={() => handleQuickAlbumSelect(alb)}
                    className={`cursor-pointer px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors tv:px-2.5 tv:text-xs ${
                      selected
                        ? "bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {alb}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] sm:gap-2.5 tv:gap-3 tv:text-xs">
            <span aria-live="polite" className="hidden xl:inline">
              {statusText}
            </span>
            <span className="hidden md:inline">{health.total_photos} PLATES</span>
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              className="hidden min-h-[34px] cursor-pointer items-center border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] md:inline-flex"
            >
              {isFullscreen ? "Exit" : "Fullscreen"}
              <span className="hidden lg:inline"> [F]</span>
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Darkroom Mode"
              className="min-h-[36px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] sm:min-h-[34px]"
            >
              <span className="sm:hidden">
                {theme === "dark" ? "Light" : "Dark"}
              </span>
              <span className="hidden sm:inline">
                {theme === "dark" ? "Daylight [T]" : "Darkroom [T]"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="min-h-[36px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] sm:min-h-[34px]"
            >
              Upload
              <span className="hidden sm:inline"> [U]</span>
            </button>
          </div>
        </div>
      </header>

      <main>
        <EditorialHero
          totalPhotos={health.total_photos}
          vaultOnline={health.vault_online}
        />

        <div className="pt-8 sm:pt-10 md:pt-14">
          <InteractiveGallery
            photos={photos}
            albums={albums}
            lenses={lenses}
            activeAlbum={activeAlbum}
            activeLens={activeLens}
            selectionMode={selectionMode}
            selectedIds={selectedIds}
            onAlbumChange={handleAlbumChange}
            onLensChange={handleLensChange}
            onToggleSelectionMode={toggleSelectionMode}
            onToggleSelect={handleToggleSelect}
            onSelectPhoto={setSelectedPhoto}
            hasMore={Boolean(nextCursor)}
            loadingMore={loadingMore}
            onLoadMore={handleLoadMore}
          />
        </div>
      </main>

      <footer className="archival-container flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] font-mono text-[10px] tracking-[0.04em] text-[var(--ink-muted)] sm:text-[11px] tv:text-xs">
        <span>LIGHT &amp; GRAIN · PERSONAL DSLR ARCHIVE</span>
        <span>LOCAL VAULT · RASPBERRY PI 4 NODE</span>
      </footer>

      <BatchActionBar
        selectedCount={selectedIds.size}
        totalVisible={photos.length}
        albums={albums}
        isMockMode={isMockActive}
        onSelectAll={selectAllVisible}
        onClearSelection={clearSelection}
        onMoveToAlbum={handleBatchMoveToAlbum}
        onSetFeatured={handleBatchSetFeatured}
        onDownloadZip={handleBatchDownloadZip}
        onDeleteSelected={handleBatchDelete}
      />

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
