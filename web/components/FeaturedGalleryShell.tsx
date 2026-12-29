"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { PinchZoomLightbox } from "@/components/PinchZoomLightbox";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";
import { SiteHeader } from "@/components/SiteHeader";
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

interface FeaturedGalleryShellProps {
  initialPhotos: Photo[];
  initialAlbums: string[];
  initialHealth: HealthStatus;
}

type ThemeMode = "light" | "dark";
type FeaturedViewMode = "exhibition" | "masonry";

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function formatAspectBadge(width: number, height: number, ratio: number): string {
  if (width > 0 && height > 0) {
    // Snap common DSLR ratios cleanly while preserving exact native ratios for uncommon crops
    const presets: Array<[number, string]> = [
      [3 / 2, "3:2"],
      [2 / 3, "2:3"],
      [16 / 9, "16:9"],
      [9 / 16, "9:16"],
      [4 / 5, "4:5"],
      [5 / 4, "5:4"],
      [4 / 3, "4:3"],
      [3 / 4, "3:4"],
      [1, "1:1"],
      [21 / 9, "21:9"],
    ];
    for (const [target, label] of presets) {
      if (Math.abs(ratio - target) < 0.025) {
        return label;
      }
    }
    const divisor = gcd(width, height);
    const rw = Math.round(width / divisor);
    const rh = Math.round(height / divisor);
    if (rw <= 32 && rh <= 32) {
      return `${rw}:${rh}`;
    }
  }
  return `${ratio.toFixed(2)}:1`;
}

function useFeaturedMasonryCols(): number {
  const [cols, setCols] = useState(3);

  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      if (w >= 1920) setCols(4);
      else if (w >= 1024) setCols(3);
      else if (w >= 480) setCols(2);
      else setCols(1);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return cols;
}

export function FeaturedGalleryShell({
  initialPhotos,
  initialAlbums,
  initialHealth,
}: FeaturedGalleryShellProps) {
  const forcedMock = isForcedMockMode();
  const reducedMotion = Boolean(useReducedMotion());

  const [photos, setPhotos] = useState<Photo[]>(initialPhotos);
  const [albums, setAlbums] = useState<string[]>(initialAlbums);
  const [health, setHealth] = useState<HealthStatus>(initialHealth);
  const [viewMode, setViewMode] = useState<FeaturedViewMode>("exhibition");
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const didHydrateRef = useRef(false);
  const masonryCols = useFeaturedMasonryCols();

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

  const refreshFeatured = useCallback(async () => {
    const [healthRes, featuredRes, photosRes] = await Promise.all([
      fetchHealth(),
      fetchFeaturedPhotos(),
      fetchPhotos({ limit: 1 }),
    ]);
    setHealth(healthRes);
    setPhotos(featuredRes);
    if (photosRes.albums.length > 0) {
      setAlbums(photosRes.albums);
    }
  }, []);

  useEffect(() => {
    if (forcedMock || didHydrateRef.current) return;
    didHydrateRef.current = true;
    void refreshFeatured();
  }, [forcedMock, refreshFeatured]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT")
      );
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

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
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedPhoto, uploadOpen, toggleTheme, toggleFullscreen]);

  // TV remote D-pad geometric arrow navigation across featured plates
  const handleGridKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (
      e.key !== "ArrowRight" &&
      e.key !== "ArrowLeft" &&
      e.key !== "ArrowDown" &&
      e.key !== "ArrowUp"
    ) {
      return;
    }

    const active = document.activeElement as HTMLElement | null;
    if (!active || active.dataset.featuredPlate !== "true") return;

    const container = gridRef.current;
    if (!container) return;

    const candidates = Array.from(
      container.querySelectorAll<HTMLElement>('[data-featured-plate="true"]')
    );
    if (candidates.length <= 1) return;

    const fromRect = active.getBoundingClientRect();
    const fromX = fromRect.left + fromRect.width / 2;
    const fromY = fromRect.top + fromRect.height / 2;

    let bestEl: HTMLElement | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const el of candidates) {
      if (el === active) continue;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = cx - fromX;
      const dy = cy - fromY;

      let primary = 0;
      let perp = 0;
      if (e.key === "ArrowRight") {
        if (dx <= 10) continue;
        primary = dx;
        perp = Math.abs(dy);
      } else if (e.key === "ArrowLeft") {
        if (dx >= -10) continue;
        primary = -dx;
        perp = Math.abs(dy);
      } else if (e.key === "ArrowDown") {
        if (dy <= 10) continue;
        primary = dy;
        perp = Math.abs(dx);
      } else if (e.key === "ArrowUp") {
        if (dy >= -10) continue;
        primary = -dy;
        perp = Math.abs(dx);
      }

      const score = primary + perp * 2.4;
      if (score < bestScore) {
        bestScore = score;
        bestEl = el;
      }
    }

    if (bestEl) {
      e.preventDefault();
      bestEl.focus();
      bestEl.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    }
  }, []);

  const handleToggleFeatured = useCallback(
    async (photo: Photo, pin: string) => {
      const updated = await updatePhoto(
        photo.id,
        { featured: !photo.featured },
        pin
      );
      if (!updated.featured) {
        setSelectedPhoto(null);
      } else {
        setSelectedPhoto(updated);
      }
      await refreshFeatured();
    },
    [refreshFeatured]
  );

  const handleTogglePrivate = useCallback(
    async (photo: Photo, pin: string) => {
      await updatePhoto(photo.id, { private: !photo.private }, pin);
      setSelectedPhoto(null);
      await refreshFeatured();
    },
    [refreshFeatured]
  );

  const handleDeletePhoto = useCallback(
    async (photo: Photo, pin: string) => {
      await deletePhoto(photo.id, pin);
      setSelectedPhoto(null);
      await refreshFeatured();
    },
    [refreshFeatured]
  );

  const masonryColumns = useMemo(() => {
    const columns: Array<{ items: Array<{ photo: Photo; order: number }>; weight: number }> =
      Array.from({ length: masonryCols }, () => ({ items: [], weight: 0 }));

    photos.forEach((photo, order) => {
      let shortestIdx = 0;
      for (let i = 1; i < columns.length; i++) {
        if (columns[i].weight < columns[shortestIdx].weight) {
          shortestIdx = i;
        }
      }
      columns[shortestIdx].items.push({ photo, order });
      const ratio = photo.aspectRatio > 0 ? photo.aspectRatio : 1.5;
      columns[shortestIdx].weight += 1 / ratio + 0.14;
    });

    return columns;
  }, [photos, masonryCols]);

  const isMockActive = forcedMock || health.status === "mock";

  const statusText = useMemo(() => {
    if (isMockActive) return "LOCAL PREVIEW";
    if (health.status === "offline") return "PI VAULT OFFLINE";
    const freeLabel =
      typeof health.disk_free_gb === "number"
        ? ` · ${health.disk_free_gb.toFixed(1)} GB FREE`
        : "";
    return `PI VAULT ONLINE${freeLabel}`;
  }, [isMockActive, health.status, health.disk_free_gb]);

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--ink-primary)]">
      <ScrollProgressBar />

      <SiteHeader
        activePage="featured"
        totalPlates={photos.length}
        statusText={statusText}
        theme={theme}
        onToggleTheme={toggleTheme}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onOpenUpload={() => setUploadOpen(true)}
      />

      <main className="archival-container py-8 sm:py-12 md:py-16">
        {/* Curated Featured Monograph Header */}
        <section className="border-b border-[var(--border-hairline)] pb-6 sm:pb-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)] tv:text-xs">
                Curated Monograph · Uncropped Full-Frame
              </p>
              <h1 className="mt-2 font-serif text-[clamp(2rem,4.5vw,3.4rem)] font-normal leading-[1.04] tracking-[-0.02em] text-[var(--ink-primary)] tv:text-6xl">
                Featured Plates
              </h1>
              <p className="mt-2.5 max-w-2xl text-xs leading-relaxed text-[var(--ink-muted)] sm:text-sm tv:text-base">
                Selected frames from the Nikon D3000 archive presented strictly
                in their native sensor aspect ratios without crop distortion.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] tv:text-xs">
              <span className="border border-[var(--border-hairline)] px-3 py-1.5 text-[var(--ink-muted)]">
                {photos.length} FEATURED
              </span>

              <div
                role="group"
                aria-label="Featured layout mode"
                className="flex border border-[var(--border-hairline)]"
              >
                <button
                  type="button"
                  onClick={() => setViewMode("exhibition")}
                  className={`min-h-[36px] cursor-pointer px-3 py-1.5 transition-colors sm:min-h-[34px] ${
                    viewMode === "exhibition"
                      ? "bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Exhibition
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("masonry")}
                  className={`min-h-[36px] cursor-pointer border-l border-[var(--border-hairline)] px-3 py-1.5 transition-colors sm:min-h-[34px] ${
                    viewMode === "masonry"
                      ? "bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Original Masonry
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Empty State */}
        {photos.length === 0 ? (
          <section className="my-12 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-6 py-16 text-center">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--ink-muted)]">
              No Featured Plates Selected
            </p>
            <p className="mx-auto mt-2.5 max-w-md text-sm text-[var(--ink-muted)]">
              Open any photo in the archive lightbox or batch dock and mark it
              as Featured to exhibit it here in its original aspect ratio.
            </p>
            <Link
              href="/"
              className="mt-6 inline-flex min-h-[40px] items-center border border-[var(--ink-primary)] px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-primary)] transition-colors hover:bg-[var(--ink-primary)] hover:text-[var(--bg-paper)]"
            >
              [Browse Archive]
            </Link>
          </section>
        ) : viewMode === "exhibition" ? (
          /* Mode 1: Museum Exhibition (Large Original-Ratio Spreads) */
          <section
            ref={gridRef}
            onKeyDown={handleGridKeyDown}
            className="divide-y divide-[var(--border-hairline)]"
          >
            {photos.map((photo, index) => {
              const isPortrait = photo.aspectRatio < 0.96;
              const isWide = photo.aspectRatio >= 1.68;
              const ratioBadge = formatAspectBadge(
                photo.width,
                photo.height,
                photo.aspectRatio
              );
              const plateNumber = String(index + 1).padStart(2, "0");

              return (
                <motion.article
                  key={photo.id}
                  initial={
                    reducedMotion ? false : { opacity: 0, y: 20 }
                  }
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{
                    duration: 0.45,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="py-10 sm:py-14 md:py-20"
                >
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end lg:gap-10">
                    {/* Metadata Rail */}
                    <div className="order-2 flex flex-col justify-between gap-4 lg:order-1 lg:col-span-3">
                      <div>
                        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-muted)] tv:text-xs">
                          <span>PLATE {plateNumber}</span>
                          <span>·</span>
                          <span className="border border-[var(--border-hairline)] px-1.5 py-0.5 text-[var(--ink-primary)]">
                            {ratioBadge}
                          </span>
                        </div>
                        <h2 className="mt-2.5 text-lg font-medium tracking-[-0.015em] text-[var(--ink-primary)] sm:text-xl tv:text-2xl">
                          {photo.title}
                        </h2>
                        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)] tv:text-xs">
                          {photo.album}
                        </p>
                      </div>

                      <dl className="space-y-1.5 border-t border-[var(--border-hairline)] pt-3 font-mono text-[11px] text-[var(--ink-muted)] tv:text-xs">
                        <div className="flex justify-between gap-2">
                          <dt>Camera</dt>
                          <dd className="text-right text-[var(--ink-primary)]">
                            {photo.exif.camera}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt>Lens</dt>
                          <dd className="truncate text-right text-[var(--ink-primary)]">
                            {photo.exif.lens}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt>Exposure</dt>
                          <dd className="text-right text-[var(--ink-primary)]">
                            {photo.exif.aperture} · {photo.exif.shutter} · ISO{" "}
                            {photo.exif.iso}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt>Sensor</dt>
                          <dd className="text-right">
                            {photo.width} × {photo.height}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Exact Native Aspect Ratio Plate */}
                    <div className="order-1 flex justify-center lg:order-2 lg:col-span-9 lg:justify-end">
                      <button
                        type="button"
                        data-featured-plate="true"
                        onClick={() => setSelectedPhoto(photo)}
                        onMouseEnter={() => setHoveredId(photo.id)}
                        onMouseLeave={() => setHoveredId(null)}
                        aria-label={`Inspect featured plate ${photo.title} (${ratioBadge})`}
                        style={{
                          aspectRatio: photo.aspectRatio,
                          backgroundColor: photo.dominantColor,
                        }}
                        className={`group relative block w-full cursor-zoom-in overflow-hidden transition-transform duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 ${
                          isPortrait
                            ? "max-w-[440px] md:max-w-[500px] tv:max-w-[640px]"
                            : isWide
                            ? "max-w-full"
                            : "max-w-[820px] tv:max-w-[1120px]"
                        }`}
                      >
                        <img
                          src={photo.previewUrl}
                          alt={photo.title}
                          loading={index < 2 ? "eager" : "lazy"}
                          decoding="async"
                          className="h-full w-full object-contain transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.018]"
                        />

                        {/* Corner crop marks on hover */}
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute left-3 top-3 h-3 w-3 border-l border-t border-white/80 transition-opacity duration-200 ${
                            hoveredId === photo.id ? "opacity-100" : "opacity-0"
                          }`}
                        />
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute right-3 top-3 h-3 w-3 border-r border-t border-white/80 transition-opacity duration-200 ${
                            hoveredId === photo.id ? "opacity-100" : "opacity-0"
                          }`}
                        />
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute bottom-3 left-3 h-3 w-3 border-b border-l border-white/80 transition-opacity duration-200 ${
                            hoveredId === photo.id ? "opacity-100" : "opacity-0"
                          }`}
                        />
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute bottom-3 right-3 h-3 w-3 border-b border-r border-white/80 transition-opacity duration-200 ${
                            hoveredId === photo.id ? "opacity-100" : "opacity-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </section>
        ) : (
          /* Mode 2: Original Aspect Ratio Masonry */
          <section
            ref={gridRef}
            onKeyDown={handleGridKeyDown}
            className="pt-8 sm:pt-10"
          >
            <div className="flex items-start gap-5 sm:gap-7 tv:gap-9">
              {masonryColumns.map((col, colIdx) => (
                <div key={colIdx} className="flex flex-1 flex-col gap-7 tv:gap-9">
                  {col.items.map(({ photo, order }) => {
                    const ratioBadge = formatAspectBadge(
                      photo.width,
                      photo.height,
                      photo.aspectRatio
                    );
                    const isDimmed =
                      hoveredId !== null && hoveredId !== photo.id;

                    return (
                      <motion.article
                        key={photo.id}
                        initial={
                          reducedMotion ? false : { opacity: 0, y: 16 }
                        }
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.08 }}
                        transition={{
                          duration: 0.4,
                          delay: reducedMotion ? 0 : (order % 4) * 0.045,
                        }}
                        animate={{ opacity: isDimmed ? 0.68 : 1 }}
                        className="group"
                      >
                        <button
                          type="button"
                          data-featured-plate="true"
                          onClick={() => setSelectedPhoto(photo)}
                          onMouseEnter={() => setHoveredId(photo.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          style={{
                            aspectRatio: photo.aspectRatio,
                            backgroundColor: photo.dominantColor,
                          }}
                          className="relative block w-full cursor-zoom-in overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-3"
                        >
                          <img
                            src={photo.previewUrl}
                            alt={photo.title}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-contain transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
                          />
                        </button>

                        <div className="mt-2.5 flex items-baseline justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
                              {photo.title}
                            </p>
                            <p className="truncate font-mono text-[10px] text-[var(--ink-muted)]">
                              {photo.exif.aperture} · {photo.exif.shutter} · ISO{" "}
                              {photo.exif.iso} · {photo.exif.focalLength}
                            </p>
                          </div>
                          <span className="shrink-0 border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[9px] uppercase text-[var(--ink-muted)]">
                            {ratioBadge}
                          </span>
                        </div>
                      </motion.article>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="archival-container flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] font-mono text-[10px] tracking-[0.04em] text-[var(--ink-muted)] sm:text-[11px] tv:text-xs">
        <span>LIGHT &amp; GRAIN · FEATURED EXHIBITION</span>
        <Link href="/" className="underline hover:text-[var(--ink-primary)]">
          ← RETURN TO FULL ARCHIVE
        </Link>
      </footer>

      <UploadDrawer
        open={uploadOpen}
        albums={albums}
        isMockMode={isMockActive}
        onClose={() => setUploadOpen(false)}
        onUploadComplete={() => refreshFeatured()}
      />

      <PinchZoomLightbox
        photo={selectedPhoto}
        photos={photos}
        vaultOnline={health.vault_online}
        isMockMode={isMockActive}
        onClose={() => setSelectedPhoto(null)}
        onNavigate={setSelectedPhoto}
        onToggleFeatured={handleToggleFeatured}
        onTogglePrivate={handleTogglePrivate}
        onDeletePhoto={handleDeletePhoto}
      />
    </div>
  );
}
