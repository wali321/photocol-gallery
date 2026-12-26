"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import type { GalleryViewMode, Photo } from "@/types/photo";

interface InteractiveGalleryProps {
  photos: Photo[];
  albums: string[];
  lenses: string[];
  activeAlbum: string;
  activeLens: string;
  onAlbumChange: (album: string) => void;
  onLensChange: (lens: string) => void;
  onSelectPhoto: (photo: Photo) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

const MORPH_TRANSITION = {
  type: "spring" as const,
  stiffness: 320,
  damping: 32,
  mass: 0.8,
};

function getShortLensLabel(lens: string): string {
  if (lens === "All") return "All Lenses";
  const match = lens.match(/(\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?)\s*mm/i);
  if (!match) return lens;
  const normalized = match[1]
    .replace(/\s+/g, "")
    .replace(/\.0(?=-|$)/g, "");
  return `${normalized}mm`;
}

function useColumnCount(): number {
  const [cols, setCols] = useState(3);

  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      if (w >= 1200) setCols(4);
      else if (w >= 840) setCols(3);
      else setCols(2);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return cols;
}

interface GalleryPlateProps {
  photo: Photo;
  index: number;
  mode: GalleryViewMode;
  hoveredId: string | null;
  reducedMotion: boolean;
  onHoverChange: (id: string | null) => void;
  onSelect: (photo: Photo) => void;
}

function GalleryPlate({
  photo,
  index,
  mode,
  hoveredId,
  reducedMotion,
  onHoverChange,
  onSelect,
}: GalleryPlateProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const [revealed, setRevealed] = useState(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      setRevealed(true);
      return;
    }
    const el = cardRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRevealed(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.08, rootMargin: "40px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [reducedMotion]);

  const isActive = hoveredId === photo.id;
  const isDimmed = hoveredId !== null && hoveredId !== photo.id;
  const staggerDelay = reducedMotion ? 0 : (index % 6) * 0.045;
  const filmstripHeight = "min(56vh, 520px)";

  return (
    <motion.article
      ref={cardRef}
      layout
      layoutId={`plate-shell-${photo.id}`}
      transition={{
        layout: MORPH_TRANSITION,
        opacity: { duration: 0.42, delay: revealed ? staggerDelay : 0, ease: "easeOut" },
        y: { duration: 0.45, delay: revealed ? staggerDelay : 0, ease: [0.22, 1, 0.36, 1] },
        scale: { duration: 0.45, delay: revealed ? staggerDelay : 0, ease: [0.22, 1, 0.36, 1] },
      }}
      initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.985 }}
      animate={{
        opacity: !revealed ? 0 : isDimmed ? 0.68 : 1,
        y: revealed ? 0 : 18,
        scale: revealed ? 1 : 0.985,
      }}
      className={
        mode === "filmstrip"
          ? "flex shrink-0 snap-center flex-col justify-end"
          : "w-full"
      }
    >
      <button
        type="button"
        onClick={() => onSelect(photo)}
        onMouseEnter={() => onHoverChange(photo.id)}
        onMouseLeave={() => onHoverChange(null)}
        onFocus={() => onHoverChange(photo.id)}
        onBlur={() => onHoverChange(null)}
        className="group block w-full cursor-pointer text-left focus:outline-none"
      >
        <motion.div
          layout
          layoutId={`plate-media-${photo.id}`}
          transition={MORPH_TRANSITION}
          style={{
            aspectRatio: `${photo.aspectRatio}`,
            backgroundColor: photo.dominantColor,
            height: mode === "filmstrip" ? filmstripHeight : undefined,
            width: mode === "filmstrip" ? "auto" : "100%",
          }}
          className="relative overflow-hidden"
        >
          <img
            src={photo.thumbUrl}
            alt={photo.title}
            loading="lazy"
            decoding="async"
            style={{
              transform: isActive && !reducedMotion ? "scale(1.035)" : "scale(1)",
            }}
            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          />

          {/* Animated 1px Corner Crop-Marks (L-Brackets) */}
          <div
            aria-hidden="true"
            style={{ opacity: isActive ? 1 : 0 }}
            className="pointer-events-none absolute inset-2.5 transition-opacity duration-200"
          >
            <span
              style={{
                transform: isActive ? "translate3d(0,0,0)" : "translate3d(-4px,-4px,0)",
              }}
              className="absolute left-0 top-0 h-3 w-3 border-l border-t border-[#FAF7F0] transition-transform duration-300"
            />
            <span
              style={{
                transform: isActive ? "translate3d(0,0,0)" : "translate3d(4px,-4px,0)",
              }}
              className="absolute right-0 top-0 h-3 w-3 border-r border-t border-[#FAF7F0] transition-transform duration-300"
            />
            <span
              style={{
                transform: isActive ? "translate3d(0,0,0)" : "translate3d(-4px,4px,0)",
              }}
              className="absolute bottom-0 left-0 h-3 w-3 border-b border-l border-[#FAF7F0] transition-transform duration-300"
            />
            <span
              style={{
                transform: isActive ? "translate3d(0,0,0)" : "translate3d(4px,4px,0)",
              }}
              className="absolute bottom-0 right-0 h-3 w-3 border-b border-r border-[#FAF7F0] transition-transform duration-300"
            />
          </div>

          {/* Slide-Up EXIF Telemetry Bar */}
          <div
            aria-hidden="true"
            style={{
              opacity: isActive ? 1 : 0,
              transform: isActive ? "translate3d(0, 0, 0)" : "translate3d(0, 10px, 0)",
            }}
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#0D0E0D]/80 px-3 py-2 font-mono text-[10px] tracking-[0.06em] text-[#EDEAE2] backdrop-blur-xs transition-[opacity,transform] duration-250 ease-out"
          >
            <span className="block truncate">
              {photo.exif.aperture} · {photo.exif.shutter} · ISO {photo.exif.iso} ·{" "}
              {photo.exif.focalLength}
            </span>
          </div>
        </motion.div>

        <div className="mt-2.5 flex items-baseline justify-between gap-3">
          <h3 className="truncate text-[13px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
            {photo.title}
          </h3>
          <span className="shrink-0 font-mono text-[10px] tracking-[0.04em] text-[var(--ink-muted)]">
            {photo.exif.focalLength} · {photo.exif.aperture}
          </span>
        </div>

        <p className="mt-0.5 truncate font-mono text-[10px] tracking-[0.04em] text-[var(--ink-muted)]">
          {photo.album} · {photo.exif.shutter} · ISO {photo.exif.iso}
        </p>
      </button>
    </motion.article>
  );
}

export function InteractiveGallery({
  photos,
  albums,
  lenses,
  activeAlbum,
  activeLens,
  onAlbumChange,
  onLensChange,
  onSelectPhoto,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: InteractiveGalleryProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [viewMode, setViewMode] = useState<GalleryViewMode>("masonry");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const columnCount = useColumnCount();

  const albumTabs = useMemo(() => {
    return Array.from(
      new Set(["All", ...albums.filter((a) => a.toLowerCase() !== "all")])
    );
  }, [albums]);

  const lensTabs = useMemo(() => {
    const byLabel = new Map<string, { value: string; label: string }>();
    byLabel.set("All", { value: "All", label: "All" });
    for (const full of lenses) {
      const cleanFull = full.trim();
      if (!cleanFull || cleanFull.toLowerCase() === "all") continue;
      const label = getShortLensLabel(cleanFull);
      if (!byLabel.has(label)) {
        byLabel.set(label, { value: cleanFull, label });
      }
    }
    return Array.from(byLabel.values());
  }, [lenses]);

  const columns = useMemo(() => {
    const buckets: Photo[][] = Array.from({ length: columnCount }, () => []);
    const heights = new Array<number>(columnCount).fill(0);

    for (const photo of photos) {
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
  }, [photos, columnCount]);

  return (
    <section
      id="archive-gallery"
      aria-label="Photographic Archive Gallery"
      className="mx-auto max-w-[1440px] px-4 pb-24 md:px-10"
    >
      {/* Sticky Archival Filter Bar */}
      <div className="sticky top-0 z-30 -mx-4 mb-10 border-b border-[var(--border-hairline)] bg-[var(--bg-paper-translucent)] px-4 py-3.5 backdrop-blur-xs md:-mx-10 md:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Album Tabs with Gliding Indicator Pill */}
          <nav
            aria-label="Filter by album"
            className="flex flex-wrap items-center gap-1.5"
          >
            {albumTabs.map((album) => {
              const selected =
                activeAlbum.toLowerCase() === album.toLowerCase();
              return (
                <button
                  key={album}
                  type="button"
                  onClick={() => onAlbumChange(album)}
                  className={`relative cursor-pointer px-3 py-1 text-xs font-medium tracking-[0.04em] transition-colors ${
                    selected
                      ? "text-[var(--bg-paper)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="active-album-pill"
                      transition={MORPH_TRANSITION}
                      className="absolute inset-0 bg-[var(--ink-primary)]"
                    />
                  )}
                  <span className="relative z-10">{album}</span>
                </button>
              );
            })}
          </nav>

          {/* Lens Filters + Layout Switcher */}
          <div className="flex flex-wrap items-center gap-6">
            <div
              aria-label="Filter by lens"
              className="flex items-center gap-4 border-l border-[var(--border-hairline)] pl-4"
            >
              {lensTabs.map((lens) => {
                const selected =
                  activeLens.toLowerCase() === lens.value.toLowerCase();
                return (
                  <button
                    key={lens.value}
                    type="button"
                    onClick={() => onLensChange(lens.value)}
                    className={`relative cursor-pointer pb-1 font-mono text-[11px] tracking-[0.03em] transition-colors ${
                      selected
                        ? "text-[var(--ink-primary)]"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {lens.label}
                    {selected && (
                      <motion.span
                        layoutId="active-lens-underline"
                        transition={MORPH_TRANSITION}
                        className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--ink-primary)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div
              role="group"
              aria-label="Gallery view mode"
              className="flex items-center gap-4 border-l border-[var(--border-hairline)] pl-4"
            >
              {(["masonry", "filmstrip"] as const).map((mode) => {
                const selected = viewMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    className={`relative cursor-pointer pb-1 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors ${
                      selected
                        ? "text-[var(--ink-primary)]"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {mode === "masonry" ? "Grid" : "Filmstrip"}
                    {selected && (
                      <motion.span
                        layoutId="active-viewmode-underline"
                        transition={MORPH_TRANSITION}
                        className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--ink-primary)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Empty state */}
      {photos.length === 0 ? (
        <div className="border-y border-[var(--border-hairline)] py-20 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--ink-muted)]">
            No plates match the current filter.
          </p>
        </div>
      ) : (
        <LayoutGroup id="gallery-morph-group">
          {viewMode === "masonry" ? (
            <div className="flex items-start gap-5 md:gap-7">
              {columns.map((colPhotos, colIdx) => (
                <div
                  key={colIdx}
                  className="flex min-w-0 flex-1 flex-col gap-9 md:gap-11"
                >
                  {colPhotos.map((photo, rowIdx) => (
                    <GalleryPlate
                      key={photo.id}
                      photo={photo}
                      index={colIdx + rowIdx * columnCount}
                      mode="masonry"
                      hoveredId={hoveredId}
                      reducedMotion={reducedMotion}
                      onHoverChange={setHoveredId}
                      onSelect={onSelectPhoto}
                    />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="filmstrip-scroll flex snap-x snap-mandatory items-end gap-8 overflow-x-auto pb-8 pt-2">
              {photos.map((photo, idx) => (
                <GalleryPlate
                  key={photo.id}
                  photo={photo}
                  index={idx}
                  mode="filmstrip"
                  hoveredId={hoveredId}
                  reducedMotion={reducedMotion}
                  onHoverChange={setHoveredId}
                  onSelect={onSelectPhoto}
                />
              ))}
            </div>
          )}
        </LayoutGroup>
      )}

      {hasMore && onLoadMore && (
        <div className="mt-14 flex justify-center border-t border-[var(--border-hairline)] pt-8">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="cursor-pointer border border-[var(--border-hairline)] px-6 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] disabled:opacity-50"
          >
            {loadingMore ? "Loading Plates…" : "Load More Plates"}
          </button>
        </div>
      )}
    </section>
  );
}
