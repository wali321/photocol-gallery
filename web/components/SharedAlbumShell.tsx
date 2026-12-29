"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { PinchZoomLightbox } from "@/components/PinchZoomLightbox";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";
import type { Photo, SharedAlbumResponse } from "@/types/photo";

interface SharedAlbumShellProps {
  shared: SharedAlbumResponse;
}

type ThemeMode = "light" | "dark";
type SharedAspectMode = "original" | "3:2";

function useColumnCount(): number {
  const [cols, setCols] = useState(3);

  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      if (w >= 2560) setCols(6);
      else if (w >= 1920) setCols(5);
      else if (w >= 1280) setCols(4);
      else if (w >= 768) setCols(3);
      else if (w >= 380) setCols(2);
      else setCols(1);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return cols;
}

function formatExpiry(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

export function SharedAlbumShell({ shared }: SharedAlbumShellProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const columnCount = useColumnCount();

  const [aspectMode, setAspectMode] = useState<SharedAspectMode>("original");
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const gridRef = useRef<HTMLDivElement | null>(null);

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
        // ignore
      }
      return next;
    });
  }, []);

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
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedPhoto, toggleTheme, toggleFullscreen]);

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
    if (!active || active.dataset.sharedPlate !== "true") return;

    const container = gridRef.current;
    if (!container) return;

    const candidates = Array.from(
      container.querySelectorAll<HTMLElement>('[data-shared-plate="true"]')
    );
    if (candidates.length <= 1) return;

    const origin = active.getBoundingClientRect();
    const ox = origin.left + origin.width / 2;
    const oy = origin.top + origin.height / 2;

    let bestEl: HTMLElement | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const el of candidates) {
      if (el === active) continue;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = cx - ox;
      const dy = cy - oy;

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
      } else {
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
      bestEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, []);

  const masonryColumns = useMemo(() => {
    const buckets: Photo[][] = Array.from({ length: columnCount }, () => []);
    const heights = new Array<number>(columnCount).fill(0);

    for (const photo of shared.photos) {
      let shortest = 0;
      for (let i = 1; i < columnCount; i++) {
        if (heights[i] < heights[shortest]) {
          shortest = i;
        }
      }
      buckets[shortest].push(photo);
      heights[shortest] += 1 / Math.max(0.25, photo.aspectRatio);
    }

    return buckets;
  }, [shared.photos, columnCount]);

  const expiryLabel = formatExpiry(shared.expiresAt);

  const renderPlate = (photo: Photo, index: number) => {
    const isDimmed = hoveredId !== null && hoveredId !== photo.id;
    const isActive = hoveredId === photo.id;
    const ratioStyle =
      aspectMode === "3:2" ? "3 / 2" : `${photo.aspectRatio}`;

    return (
      <motion.article
        key={photo.id}
        initial={reducedMotion ? false : { opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.08 }}
        transition={{
          duration: 0.38,
          delay: reducedMotion ? 0 : (index % 6) * 0.035,
        }}
        animate={{ opacity: isDimmed ? 0.68 : 1 }}
        className="group"
      >
        <button
          type="button"
          data-shared-plate="true"
          onClick={() => setSelectedPhoto(photo)}
          onMouseEnter={() => setHoveredId(photo.id)}
          onMouseLeave={() => setHoveredId(null)}
          style={{
            aspectRatio: ratioStyle,
            backgroundColor: photo.dominantColor,
          }}
          className="relative block w-full cursor-zoom-in overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-3"
        >
          <img
            src={photo.thumbUrl}
            alt={photo.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.03]"
          />

          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-2.5 top-2.5 h-2.5 w-2.5 border-l border-t border-white/80 transition-opacity duration-200 ${
              isActive ? "opacity-100" : "opacity-0"
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute right-2.5 top-2.5 h-2.5 w-2.5 border-r border-t border-white/80 transition-opacity duration-200 ${
              isActive ? "opacity-100" : "opacity-0"
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-2.5 left-2.5 h-2.5 w-2.5 border-b border-l border-white/80 transition-opacity duration-200 ${
              isActive ? "opacity-100" : "opacity-0"
            }`}
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-2.5 right-2.5 h-2.5 w-2.5 border-b border-r border-white/80 transition-opacity duration-200 ${
              isActive ? "opacity-100" : "opacity-0"
            }`}
          />
        </button>

        <div className="mt-2 flex items-baseline justify-between gap-2">
          <p className="truncate text-xs font-medium tracking-[-0.01em] text-[var(--ink-primary)] sm:text-sm">
            {photo.title}
          </p>
          <span className="shrink-0 font-mono text-[10px] text-[var(--ink-muted)]">
            {photo.exif.aperture} · {photo.exif.shutter}
          </span>
        </div>
      </motion.article>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--ink-primary)]">
      <ScrollProgressBar />

      {/* Minimal Guest Header (No Private Vault or Admin Controls) */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-paper-translucent)] pt-[env(safe-area-inset-top)] backdrop-blur-xs">
        <div className="archival-container flex min-h-[var(--header-height)] items-center justify-between gap-3 py-2 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] tv:text-xs">
            <span className="truncate font-sans text-xs font-medium tracking-[0.16em] text-[var(--ink-primary)] tv:text-sm">
              MONOGRAPH 01
            </span>
            <span className="text-[var(--ink-muted)]">/ SHARED ALBUM</span>
          </div>

          <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] tv:text-xs">
            <span className="hidden sm:inline">{shared.total} PLATES</span>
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
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              className="hidden min-h-[34px] cursor-pointer items-center border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] md:inline-flex"
            >
              {isFullscreen ? "Exit [F]" : "Fullscreen [F]"}
            </button>
          </div>
        </div>
      </header>

      <main className="archival-container py-8 sm:py-12 md:py-14">
        <section className="border-b border-[var(--border-hairline)] pb-6 sm:pb-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)] tv:text-xs">
                Guest Edition · Lossless Originals Available
                {expiryLabel ? ` · Expires ${expiryLabel}` : ""}
              </p>
              <h1 className="mt-2 font-serif text-[clamp(2rem,4.5vw,3.4rem)] font-normal leading-[1.04] tracking-[-0.02em] text-[var(--ink-primary)] tv:text-6xl">
                {shared.album}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.12em] tv:text-xs">
              <div
                role="group"
                aria-label="Aspect display mode"
                className="flex border border-[var(--border-hairline)]"
              >
                <button
                  type="button"
                  onClick={() => setAspectMode("original")}
                  className={`min-h-[38px] cursor-pointer px-3 py-1.5 transition-colors sm:min-h-[34px] ${
                    aspectMode === "original"
                      ? "bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Original Aspect
                </button>
                <button
                  type="button"
                  onClick={() => setAspectMode("3:2")}
                  className={`min-h-[38px] cursor-pointer border-l border-[var(--border-hairline)] px-3 py-1.5 transition-colors sm:min-h-[34px] ${
                    aspectMode === "3:2"
                      ? "bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Aligned 3:2
                </button>
              </div>

              <a
                href={shared.downloadUrl}
                download
                className="inline-flex min-h-[38px] items-center border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-4 py-1.5 text-[var(--bg-paper)] transition-opacity hover:opacity-85 sm:min-h-[34px]"
              >
                Download Album (ZIP)
              </a>
            </div>
          </div>
        </section>

        <section
          ref={gridRef}
          onKeyDown={handleGridKeyDown}
          className="pt-8 sm:pt-10"
        >
          {aspectMode === "3:2" ? (
            <div className="grid grid-cols-1 gap-5 min-[380px]:grid-cols-2 min-[380px]:gap-3.5 sm:gap-5 md:grid-cols-3 md:gap-6 xl:grid-cols-4 xl:gap-7 tv:grid-cols-5 tv:gap-8 uhd:grid-cols-6 uhd:gap-10">
              {shared.photos.map((photo, idx) => renderPlate(photo, idx))}
            </div>
          ) : (
            <div className="flex items-start gap-3.5 sm:gap-5 md:gap-6 xl:gap-7 tv:gap-8 uhd:gap-10">
              {masonryColumns.map((colPhotos, colIdx) => (
                <div
                  key={colIdx}
                  className="flex min-w-0 flex-1 flex-col gap-7 sm:gap-9 md:gap-10 tv:gap-12"
                >
                  {colPhotos.map((photo, rowIdx) =>
                    renderPlate(photo, colIdx + rowIdx * columnCount)
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="archival-container flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] font-mono text-[10px] tracking-[0.04em] text-[var(--ink-muted)] sm:text-[11px] tv:text-xs">
        <span>LIGHT &amp; GRAIN · SHARED ARCHIVAL ALBUM</span>
        <span>UNCOMPRESSED LOSSLESS ZIP READY</span>
      </footer>

      <PinchZoomLightbox
        photo={selectedPhoto}
        photos={shared.photos}
        vaultOnline={true}
        isMockMode={false}
        onClose={() => setSelectedPhoto(null)}
        onNavigate={setSelectedPhoto}
      />
    </div>
  );
}
