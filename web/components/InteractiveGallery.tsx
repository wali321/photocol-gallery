"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import type { Photo } from "@/types/photo";

interface InteractiveGalleryProps {
  photos: Photo[];
  albums: string[];
  lenses: string[];
  activeAlbum: string;
  activeLens: string;
  selectionMode: boolean;
  selectedIds: Set<string>;
  isMockMode?: boolean;
  onAlbumChange: (album: string) => void;
  onLensChange: (lens: string) => void;
  onToggleSelectionMode: () => void;
  onToggleSelect: (photoId: string, shiftKey: boolean) => void;
  onSelectPhoto: (photo: Photo) => void;
  onDownloadAlbum?: (album: string) => void;
  onShareAlbum?: (album: string) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

type ArchiveGroupMode = "all" | "album" | "date";
type SheetAspectMode = "3:2" | "original";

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

function formatShootMonth(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Undated Roll";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
  });
}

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

interface GalleryPlateProps {
  photo: Photo;
  index: number;
  aspectMode: SheetAspectMode;
  layoutKeyPrefix: string;
  hoveredId: string | null;
  selectionMode: boolean;
  isSelected: boolean;
  reducedMotion: boolean;
  onHoverChange: (id: string | null) => void;
  onToggleSelect: (photoId: string, shiftKey: boolean) => void;
  onSelect: (photo: Photo) => void;
}

function GalleryPlate({
  photo,
  index,
  aspectMode,
  layoutKeyPrefix,
  hoveredId,
  selectionMode,
  isSelected,
  reducedMotion,
  onHoverChange,
  onToggleSelect,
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
  const isDimmed = hoveredId !== null && hoveredId !== photo.id && !isSelected;
  const staggerDelay = reducedMotion ? 0 : (index % 6) * 0.045;
  const frameAspect = aspectMode === "3:2" ? "3 / 2" : `${photo.aspectRatio}`;
  const showCheckbox = selectionMode || isSelected || isActive;

  return (
    <motion.article
      ref={cardRef}
      layout
      layoutId={`${layoutKeyPrefix}-shell-${photo.id}`}
      transition={{
        layout: MORPH_TRANSITION,
        opacity: {
          duration: 0.42,
          delay: revealed ? staggerDelay : 0,
          ease: "easeOut",
        },
        y: {
          duration: 0.45,
          delay: revealed ? staggerDelay : 0,
          ease: [0.22, 1, 0.36, 1],
        },
        scale: {
          duration: 0.45,
          delay: revealed ? staggerDelay : 0,
          ease: [0.22, 1, 0.36, 1],
        },
      }}
      initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.985 }}
      animate={{
        opacity: !revealed ? 0 : isDimmed ? 0.68 : 1,
        y: revealed ? 0 : 18,
        scale: revealed ? 1 : 0.985,
      }}
      onMouseEnter={() => onHoverChange(photo.id)}
      onMouseLeave={() => onHoverChange(null)}
      className="group relative w-full"
    >
      {/* Top-Left 1px Architectural Selection Checkbox (touch-friendly target) */}
      <button
        type="button"
        aria-pressed={isSelected}
        aria-label={`${isSelected ? "Deselect" : "Select"} ${photo.title}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleSelect(photo.id, e.shiftKey);
        }}
        style={{ opacity: showCheckbox ? 1 : 0 }}
        className={`absolute left-2 top-2 z-20 flex h-7 w-7 cursor-pointer items-center justify-center border transition-opacity duration-150 focus:opacity-100 sm:left-2.5 sm:top-2.5 sm:h-6 sm:w-6 tv:h-7 tv:w-7 ${
          isSelected
            ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-paper)]"
            : "border-[#FAF7F0]/80 bg-[#0D0E0D]/55 text-[#FAF7F0] hover:bg-[#0D0E0D]/80"
        }`}
      >
        {isSelected && (
          <svg viewBox="0 0 12 12" className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true">
            <path
              d="M2.2 6.3 4.7 8.8 9.8 3.2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="square"
            />
          </svg>
        )}
      </button>

      {/* Top-Right Lightbox Expand Button (available in Selection Mode) */}
      {selectionMode && (
        <button
          type="button"
          aria-label={`Inspect ${photo.title} in lightbox`}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(photo);
          }}
          style={{ opacity: isActive ? 1 : 0.8 }}
          className="absolute right-2 top-2 z-20 flex h-7 w-7 cursor-pointer items-center justify-center border border-[#FAF7F0]/80 bg-[#0D0E0D]/60 font-mono text-[11px] text-[#FAF7F0] transition-opacity hover:bg-[#0D0E0D]/85 focus:opacity-100 sm:right-2.5 sm:top-2.5 sm:h-6 sm:w-6 tv:h-7 tv:w-7"
        >
          ⤢
        </button>
      )}

      <button
        type="button"
        data-gallery-plate="true"
        onClick={(e) => {
          if (selectionMode || e.shiftKey) {
            onToggleSelect(photo.id, e.shiftKey);
          } else {
            onSelect(photo);
          }
        }}
        onFocus={() => onHoverChange(photo.id)}
        onBlur={() => onHoverChange(null)}
        className="block w-full scroll-my-24 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ink-primary)]"
      >
        <motion.div
          layout
          layoutId={`${layoutKeyPrefix}-media-${photo.id}`}
          transition={MORPH_TRANSITION}
          style={{
            aspectRatio: frameAspect,
            backgroundColor: photo.dominantColor,
            outline: isSelected ? "2px solid var(--ink-primary)" : "none",
            outlineOffset: "-2px",
          }}
          className="relative w-full overflow-hidden"
        >
          <img
            src={photo.thumbUrl}
            alt={photo.title}
            loading="lazy"
            decoding="async"
            style={{
              transform:
                isActive && !reducedMotion
                  ? "scale(1.035)"
                  : isSelected
                  ? "scale(0.985)"
                  : "scale(1)",
            }}
            className="h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          />

          {/* Animated 1px Corner Crop-Marks (L-Brackets) */}
          <div
            aria-hidden="true"
            style={{ opacity: isActive && !isSelected ? 1 : 0 }}
            className="pointer-events-none absolute inset-2.5 transition-opacity duration-200"
          >
            <span
              style={{
                transform: isActive
                  ? "translate3d(0,0,0)"
                  : "translate3d(-4px,-4px,0)",
              }}
              className="absolute left-0 top-0 h-3 w-3 border-l border-t border-[#FAF7F0] transition-transform duration-300"
            />
            <span
              style={{
                transform: isActive
                  ? "translate3d(0,0,0)"
                  : "translate3d(4px,-4px,0)",
              }}
              className="absolute right-0 top-0 h-3 w-3 border-r border-t border-[#FAF7F0] transition-transform duration-300"
            />
            <span
              style={{
                transform: isActive
                  ? "translate3d(0,0,0)"
                  : "translate3d(-4px,4px,0)",
              }}
              className="absolute bottom-0 left-0 h-3 w-3 border-b border-l border-[#FAF7F0] transition-transform duration-300"
            />
            <span
              style={{
                transform: isActive
                  ? "translate3d(0,0,0)"
                  : "translate3d(4px,4px,0)",
              }}
              className="absolute bottom-0 right-0 h-3 w-3 border-b border-r border-[#FAF7F0] transition-transform duration-300"
            />
          </div>

          {/* Slide-Up EXIF Telemetry Bar */}
          <div
            aria-hidden="true"
            style={{
              opacity: isActive ? 1 : 0,
              transform: isActive
                ? "translate3d(0, 0, 0)"
                : "translate3d(0, 10px, 0)",
            }}
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#0D0E0D]/80 px-3 py-2 font-mono text-[10px] tracking-[0.06em] text-[#EDEAE2] backdrop-blur-xs transition-[opacity,transform] duration-250 ease-out"
          >
            <span className="block truncate">
              {photo.exif.aperture} · {photo.exif.shutter} · ISO{" "}
              {photo.exif.iso} · {photo.exif.focalLength}
            </span>
          </div>
        </motion.div>

        <div className="mt-2.5 flex items-baseline justify-between gap-2 sm:gap-3">
          <h3 className="truncate text-[13px] font-medium tracking-[-0.01em] text-[var(--ink-primary)] tv:text-sm">
            {photo.title}
          </h3>
          <span className="shrink-0 font-mono text-[10px] tracking-[0.04em] text-[var(--ink-muted)]">
            {String(index + 1).padStart(2, "0")} · {photo.exif.focalLength}
          </span>
        </div>

        <p className="mt-0.5 truncate font-mono text-[10px] tracking-[0.04em] text-[var(--ink-muted)]">
          {photo.album} · {photo.exif.aperture} · {photo.exif.shutter} · ISO{" "}
          {photo.exif.iso}
        </p>
      </button>
    </motion.article>
  );
}

interface PhotoGroupSectionProps {
  groupKey: string;
  label?: string;
  photos: Photo[];
  aspectMode: SheetAspectMode;
  columnCount: number;
  hoveredId: string | null;
  selectionMode: boolean;
  selectedIds: Set<string>;
  reducedMotion: boolean;
  onHoverChange: (id: string | null) => void;
  onToggleSelect: (photoId: string, shiftKey: boolean) => void;
  onSelectPhoto: (photo: Photo) => void;
  onDownloadAlbum?: (album: string) => void;
  onShareAlbum?: (album: string) => void;
}

function PhotoGroupSection({
  groupKey,
  label,
  photos,
  aspectMode,
  columnCount,
  hoveredId,
  selectionMode,
  selectedIds,
  reducedMotion,
  onHoverChange,
  onToggleSelect,
  onSelectPhoto,
  onDownloadAlbum,
  onShareAlbum,
}: PhotoGroupSectionProps) {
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
    <div className="space-y-5 sm:space-y-6">
      {label && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
          <h3 className="text-base font-medium tracking-[-0.02em] text-[var(--ink-primary)] sm:text-lg tv:text-xl">
            {label}
          </h3>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
              {photos.length} {photos.length === 1 ? "Plate" : "Plates"}
            </span>
            {onShareAlbum && (
              <button
                type="button"
                onClick={() => onShareAlbum(label)}
                className="min-h-[34px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] tv:text-xs"
              >
                Share Link
              </button>
            )}
            {onDownloadAlbum && (
              <button
                type="button"
                onClick={() => onDownloadAlbum(label)}
                className="min-h-[34px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] tv:text-xs"
              >
                Download ZIP
              </button>
            )}
          </div>
        </div>
      )}

      {aspectMode === "3:2" ? (
        <div className="grid grid-cols-1 gap-5 min-[380px]:grid-cols-2 min-[380px]:gap-3.5 sm:gap-5 md:grid-cols-3 md:gap-6 xl:grid-cols-4 xl:gap-7 tv:grid-cols-5 tv:gap-8 uhd:grid-cols-6 uhd:gap-10">
          {photos.map((photo, idx) => (
            <GalleryPlate
              key={photo.id}
              photo={photo}
              index={idx}
              aspectMode="3:2"
              layoutKeyPrefix={groupKey}
              hoveredId={hoveredId}
              selectionMode={selectionMode}
              isSelected={selectedIds.has(photo.id)}
              reducedMotion={reducedMotion}
              onHoverChange={onHoverChange}
              onToggleSelect={onToggleSelect}
              onSelect={onSelectPhoto}
            />
          ))}
        </div>
      ) : (
        <div className="flex items-start gap-3.5 sm:gap-5 md:gap-6 xl:gap-7 tv:gap-8 uhd:gap-10">
          {columns.map((colPhotos, colIdx) => (
            <div
              key={colIdx}
              className="flex min-w-0 flex-1 flex-col gap-7 sm:gap-9 md:gap-10 tv:gap-12"
            >
              {colPhotos.map((photo, rowIdx) => (
                <GalleryPlate
                  key={photo.id}
                  photo={photo}
                  index={colIdx + rowIdx * columnCount}
                  aspectMode="original"
                  layoutKeyPrefix={groupKey}
                  hoveredId={hoveredId}
                  selectionMode={selectionMode}
                  isSelected={selectedIds.has(photo.id)}
                  reducedMotion={reducedMotion}
                  onHoverChange={onHoverChange}
                  onToggleSelect={onToggleSelect}
                  onSelect={onSelectPhoto}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function InteractiveGallery({
  photos,
  albums,
  lenses,
  activeAlbum,
  activeLens,
  selectionMode,
  selectedIds,
  isMockMode = false,
  onAlbumChange,
  onLensChange,
  onToggleSelectionMode,
  onToggleSelect,
  onSelectPhoto,
  onDownloadAlbum,
  onShareAlbum,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: InteractiveGalleryProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [groupMode, setGroupMode] = useState<ArchiveGroupMode>("all");
  const [aspectMode, setAspectMode] = useState<SheetAspectMode>("3:2");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const columnCount = useColumnCount();
  const gridContainerRef = useRef<HTMLDivElement | null>(null);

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

  const groupedSections = useMemo(() => {
    if (groupMode === "all") {
      return [{ key: "all-plates", label: undefined, items: photos }];
    }

    const map = new Map<string, Photo[]>();
    for (const photo of photos) {
      const key =
        groupMode === "album"
          ? photo.album || "Archive"
          : formatShootMonth(photo.exif.takenAt);
      const list = map.get(key) ?? [];
      list.push(photo);
      map.set(key, list);
    }

    return Array.from(map.entries()).map(([label, items]) => ({
      key: `${groupMode}-${label}`,
      label,
      items,
    }));
  }, [photos, groupMode]);

  // TV remote D-pad / arrow-key geometric spatial navigation across gallery plates
  const handleGridKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (
        e.key !== "ArrowLeft" &&
        e.key !== "ArrowRight" &&
        e.key !== "ArrowUp" &&
        e.key !== "ArrowDown"
      ) {
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      if (!active || active.dataset.galleryPlate !== "true") return;

      const container = gridContainerRef.current;
      if (!container) return;

      const nodes = Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          'button[data-gallery-plate="true"]'
        )
      );
      if (nodes.length < 2) return;

      const origin = active.getBoundingClientRect();
      const ox = origin.left + origin.width / 2;
      const oy = origin.top + origin.height / 2;

      let bestEl: HTMLButtonElement | null = null;
      let bestScore = Number.POSITIVE_INFINITY;

      for (const candidate of nodes) {
        if (candidate === active) continue;
        const rect = candidate.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = cx - ox;
        const dy = cy - oy;

        let primary = 0;
        let perp = 0;

        if (e.key === "ArrowRight") {
          if (dx <= 12) continue;
          primary = dx;
          perp = Math.abs(dy);
        } else if (e.key === "ArrowLeft") {
          if (dx >= -12) continue;
          primary = -dx;
          perp = Math.abs(dy);
        } else if (e.key === "ArrowDown") {
          if (dy <= 12) continue;
          primary = dy;
          perp = Math.abs(dx);
        } else {
          if (dy >= -12) continue;
          primary = -dy;
          perp = Math.abs(dx);
        }

        // Strongly favor plates aligned along the requested axis
        const score = primary + perp * 2.4;
        if (score < bestScore) {
          bestScore = score;
          bestEl = candidate;
        }
      }

      if (bestEl) {
        e.preventDefault();
        bestEl.focus({ preventScroll: true });
        bestEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    },
    []
  );

  return (
    <section
      id="archive-gallery"
      aria-label="Photographic Contact-Sheet Archive"
      className="archival-container pb-28 tv:pb-32"
    >
      {/* Structured Archive Controls Sub-Bar */}
      <div className="mb-8 space-y-3 border-b border-[var(--border-hairline)] pb-4 sm:mb-10 sm:space-y-4">
        <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-4">
          {/* Album / Series Filter Pills (horizontal swipe on mobile) */}
          <nav
            aria-label="Filter by album"
            className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible md:pb-0"
          >
            {albumTabs.map((album) => {
              const selected =
                activeAlbum.toLowerCase() === album.toLowerCase();
              return (
                <button
                  key={album}
                  type="button"
                  onClick={() => onAlbumChange(album)}
                  className={`relative min-h-[38px] shrink-0 cursor-pointer px-3 py-1.5 text-xs font-medium tracking-[0.04em] transition-colors sm:min-h-[34px] sm:py-1 tv:px-4 tv:text-sm ${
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

          {/* Lens Filters + Select Toggle */}
          <div className="flex items-center justify-between gap-3 md:flex-wrap md:justify-end md:gap-4">
            <div
              aria-label="Filter by lens"
              className="no-scrollbar flex min-w-0 flex-nowrap items-center gap-4 overflow-x-auto md:flex-wrap md:overflow-visible md:border-l md:border-[var(--border-hairline)] md:pl-4"
            >
              {lensTabs.map((lens) => {
                const selected =
                  activeLens.toLowerCase() === lens.value.toLowerCase();
                return (
                  <button
                    key={lens.value}
                    type="button"
                    onClick={() => onLensChange(lens.value)}
                    className={`relative min-h-[38px] shrink-0 cursor-pointer pb-1 font-mono text-[11px] tracking-[0.03em] transition-colors sm:min-h-[34px] tv:text-xs ${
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

            {!isMockMode &&
              onShareAlbum &&
              activeAlbum !== "All" &&
              photos.length > 0 && (
                <button
                  type="button"
                  onClick={() => onShareAlbum(activeAlbum)}
                  className="min-h-[38px] shrink-0 cursor-pointer border border-[var(--border-hairline)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] sm:min-h-[34px] tv:px-3.5 tv:text-xs"
                >
                  Share Link
                </button>
              )}

            {!isMockMode &&
              onDownloadAlbum &&
              activeAlbum !== "All" &&
              photos.length > 0 && (
                <button
                  type="button"
                  onClick={() => onDownloadAlbum(activeAlbum)}
                  className="min-h-[38px] shrink-0 cursor-pointer border border-[var(--border-hairline)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] sm:min-h-[34px] tv:px-3.5 tv:text-xs"
                >
                  Download Album
                </button>
              )}

            <button
              type="button"
              aria-pressed={selectionMode}
              onClick={onToggleSelectionMode}
              className={`min-h-[38px] shrink-0 cursor-pointer border px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors sm:min-h-[34px] tv:px-3.5 tv:text-xs ${
                selectionMode
                  ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                  : "border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
              }`}
            >
              {selectionMode ? "Done" : "Select"}
              <span className="hidden md:inline">
                {selectionMode ? " Selecting [S]" : " [S]"}
              </span>
            </button>
          </div>
        </div>

        {/* Sequencing Mode & Contact-Sheet Aspect Controls */}
        <div className="flex flex-col gap-3 border-t border-[var(--border-hairline)] pt-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
          <div
            role="group"
            aria-label="Sequence grouping"
            className="no-scrollbar flex flex-nowrap items-center gap-4 overflow-x-auto font-mono text-[10px] uppercase tracking-[0.14em] sm:flex-wrap sm:overflow-visible tv:text-xs"
          >
            {(
              [
                { id: "all", label: "All Plates" },
                { id: "album", label: "By Album / Series" },
                { id: "date", label: "By Shoot Date" },
              ] as const
            ).map((opt) => {
              const selected = groupMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGroupMode(opt.id)}
                  className={`relative min-h-[36px] shrink-0 cursor-pointer pb-1 transition-colors sm:min-h-[30px] ${
                    selected
                      ? "text-[var(--ink-primary)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {opt.label}
                  {selected && (
                    <motion.span
                      layoutId="active-groupmode-underline"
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
            aria-label="Contact sheet aspect mode"
            className="no-scrollbar flex flex-nowrap items-center gap-4 overflow-x-auto font-mono text-[10px] uppercase tracking-[0.14em] sm:flex-wrap sm:overflow-visible tv:text-xs"
          >
            {(
              [
                { id: "3:2", label: "Aligned 3:2 Contact Sheet" },
                { id: "original", label: "Original Aspect Preserve" },
              ] as const
            ).map((opt) => {
              const selected = aspectMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAspectMode(opt.id)}
                  className={`relative min-h-[36px] shrink-0 cursor-pointer pb-1 transition-colors sm:min-h-[30px] ${
                    selected
                      ? "text-[var(--ink-primary)]"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {opt.label}
                  {selected && (
                    <motion.span
                      layoutId="active-aspectmode-underline"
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

      {/* Empty state */}
      {photos.length === 0 ? (
        <div className="border-y border-[var(--border-hairline)] py-20 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--ink-muted)]">
            No plates match the current filter.
          </p>
        </div>
      ) : (
        <div ref={gridContainerRef} onKeyDown={handleGridKeyDown}>
          <LayoutGroup id="gallery-morph-group">
            <div className="space-y-12 sm:space-y-14 tv:space-y-16">
              {groupedSections.map((section) => (
                <PhotoGroupSection
                  key={section.key}
                  groupKey={section.key}
                  label={section.label}
                  photos={section.items}
                  aspectMode={aspectMode}
                  columnCount={columnCount}
                  hoveredId={hoveredId}
                  selectionMode={selectionMode}
                  selectedIds={selectedIds}
                  reducedMotion={reducedMotion}
                  onHoverChange={setHoveredId}
                  onToggleSelect={onToggleSelect}
                  onSelectPhoto={onSelectPhoto}
                  onDownloadAlbum={
                    !isMockMode && groupMode === "album"
                      ? onDownloadAlbum
                      : undefined
                  }
                  onShareAlbum={
                    !isMockMode && groupMode === "album"
                      ? onShareAlbum
                      : undefined
                  }
                />
              ))}
            </div>
          </LayoutGroup>
        </div>
      )}

      {hasMore && onLoadMore && (
        <div className="mt-14 flex justify-center border-t border-[var(--border-hairline)] pt-8">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="min-h-[44px] cursor-pointer border border-[var(--border-hairline)] px-6 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] disabled:opacity-50"
          >
            {loadingMore ? "Loading Plates…" : "Load More Plates"}
          </button>
        </div>
      )}
    </section>
  );
}
