"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  onAlbumChange: (album: string) => void;
  onLensChange: (lens: string) => void;
  onToggleSelectionMode: () => void;
  onToggleSelect: (photoId: string, shiftKey: boolean) => void;
  onSelectPhoto: (photo: Photo) => void;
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
      {/* Top-Left 1px Architectural Selection Checkbox */}
      <button
        type="button"
        aria-pressed={isSelected}
        aria-label={`${isSelected ? "Deselect" : "Select"} ${photo.title}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleSelect(photo.id, e.shiftKey);
        }}
        style={{ opacity: showCheckbox ? 1 : 0 }}
        className={`absolute left-2.5 top-2.5 z-20 flex h-5 w-5 cursor-pointer items-center justify-center border transition-opacity duration-150 focus:opacity-100 focus:outline-none ${
          isSelected
            ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-paper)]"
            : "border-[#FAF7F0]/80 bg-[#0D0E0D]/55 text-[#FAF7F0] hover:bg-[#0D0E0D]/80"
        }`}
      >
        {isSelected && (
          <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true">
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
          style={{ opacity: isActive ? 1 : 0.72 }}
          className="absolute right-2.5 top-2.5 z-20 flex h-5 w-5 cursor-pointer items-center justify-center border border-[#FAF7F0]/80 bg-[#0D0E0D]/60 font-mono text-[10px] text-[#FAF7F0] transition-opacity hover:bg-[#0D0E0D]/85 focus:opacity-100 focus:outline-none"
        >
          ⤢
        </button>
      )}

      <button
        type="button"
        onClick={(e) => {
          if (selectionMode || e.shiftKey) {
            onToggleSelect(photo.id, e.shiftKey);
          } else {
            onSelect(photo);
          }
        }}
        onFocus={() => onHoverChange(photo.id)}
        onBlur={() => onHoverChange(null)}
        className="block w-full cursor-pointer text-left focus:outline-none"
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

        <div className="mt-2.5 flex items-baseline justify-between gap-3">
          <h3 className="truncate text-[13px] font-medium tracking-[-0.01em] text-[var(--ink-primary)]">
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
    <div className="space-y-6">
      {label && (
        <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-2.5">
          <h3 className="text-lg font-medium tracking-[-0.02em] text-[var(--ink-primary)]">
            {label}
          </h3>
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
            {photos.length} {photos.length === 1 ? "Plate" : "Plates"}
          </span>
        </div>
      )}

      {aspectMode === "3:2" ? (
        <div className="grid grid-cols-2 gap-5 md:grid-cols-3 md:gap-7 xl:grid-cols-4">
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
  onAlbumChange,
  onLensChange,
  onToggleSelectionMode,
  onToggleSelect,
  onSelectPhoto,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}: InteractiveGalleryProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [groupMode, setGroupMode] = useState<ArchiveGroupMode>("all");
  const [aspectMode, setAspectMode] = useState<SheetAspectMode>("3:2");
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

  return (
    <section
      id="archive-gallery"
      aria-label="Photographic Contact-Sheet Archive"
      className="mx-auto max-w-[1440px] px-4 pb-28 md:px-10"
    >
      {/* Structured Archive Controls Sub-Bar */}
      <div className="mb-10 space-y-4 border-b border-[var(--border-hairline)] pb-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Album / Series Filter Pills */}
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

          {/* Lens Filters + Select Toggle */}
          <div className="flex flex-wrap items-center gap-4">
            <div
              aria-label="Filter by lens"
              className="flex flex-wrap items-center gap-4 border-l border-[var(--border-hairline)] pl-4"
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

            <button
              type="button"
              aria-pressed={selectionMode}
              onClick={onToggleSelectionMode}
              className={`cursor-pointer border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
                selectionMode
                  ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                  : "border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
              }`}
            >
              {selectionMode ? "Done Selecting [S]" : "Select [S]"}
            </button>
          </div>
        </div>

        {/* Sequencing Mode & Contact-Sheet Aspect Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-hairline)] pt-3">
          <div
            role="group"
            aria-label="Sequence grouping"
            className="flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase tracking-[0.14em]"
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
                  className={`relative cursor-pointer pb-1 transition-colors ${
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
            className="flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase tracking-[0.14em]"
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
                  className={`relative cursor-pointer pb-1 transition-colors ${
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
        <LayoutGroup id="gallery-morph-group">
          <div className="space-y-14">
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
              />
            ))}
          </div>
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
