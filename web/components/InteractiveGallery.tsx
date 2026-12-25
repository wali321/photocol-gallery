"use client";

import { useEffect, useMemo, useState } from "react";
import { LayoutGroup, motion } from "motion/react";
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
  const match = lens.match(/(\d+(?:-\d+)?mm)/i);
  return match ? match[1] : lens;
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
  mode: GalleryViewMode;
  hoveredId: string | null;
  onHoverChange: (id: string | null) => void;
  onSelect: (photo: Photo) => void;
}

function GalleryPlate({
  photo,
  mode,
  hoveredId,
  onHoverChange,
  onSelect,
}: GalleryPlateProps) {
  const isActive = hoveredId === photo.id;
  const isDimmed = hoveredId !== null && hoveredId !== photo.id;

  const filmstripHeight = "min(56vh, 520px)";

  return (
    <motion.article
      layout
      layoutId={`plate-shell-${photo.id}`}
      transition={MORPH_TRANSITION}
      animate={{
        scale: isActive ? 1.018 : 1,
        opacity: isDimmed ? 0.7 : 1,
      }}
      className={
        mode === "filmstrip"
          ? "shrink-0 snap-center flex flex-col justify-end"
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
            className="h-full w-full object-cover"
          />
        </motion.div>

        <div className="mt-2.5 flex items-baseline justify-between gap-3">
          <h3 className="truncate text-[13px] font-medium tracking-[-0.01em] text-[#111811]">
            {photo.title}
          </h3>
          <span className="shrink-0 font-mono text-[10px] tracking-[0.04em] text-[#6B6A64]">
            {photo.exif.focalLength} · {photo.exif.aperture}
          </span>
        </div>

        <p className="mt-0.5 truncate font-mono text-[10px] tracking-[0.04em] text-[#6B6A64]">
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
  const [viewMode, setViewMode] = useState<GalleryViewMode>("masonry");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const columnCount = useColumnCount();

  const albumTabs = useMemo(() => {
    const merged = Array.from(
      new Set(["All", ...albums.filter((a) => a.toLowerCase() !== "all")])
    );
    return merged;
  }, [albums]);

  const lensTabs = useMemo(() => {
    const shortKeys = new Map<string, string>();
    shortKeys.set("All", "All");
    for (const full of lenses) {
      const label = getShortLensLabel(full);
      const queryValue = label.replace(/\s+Lenses$/i, "");
      if (!shortKeys.has(queryValue)) {
        shortKeys.set(queryValue, label);
      }
    }
    return Array.from(shortKeys.entries()).map(([value, label]) => ({
      value,
      label: value === "All" ? "All" : label,
    }));
  }, [lenses]);

  // Distribute photos across columns by balancing accumulated inverse aspect ratios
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
      aria-label="Photographic Archive Gallery"
      className="mx-auto max-w-[1440px] px-4 pb-24 md:px-10"
    >
      {/* Sticky Archival Filter Bar */}
      <div className="sticky top-0 z-30 -mx-4 mb-10 border-b border-[rgba(17,24,17,0.12)] bg-[#FAF7F0]/95 px-4 py-3.5 backdrop-blur-xs md:-mx-10 md:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Album Tabs */}
          <nav
            aria-label="Filter by album"
            className="flex flex-wrap items-center gap-x-5 gap-y-2"
          >
            {albumTabs.map((album) => {
              const selected =
                activeAlbum.toLowerCase() === album.toLowerCase();
              return (
                <button
                  key={album}
                  type="button"
                  onClick={() => onAlbumChange(album)}
                  className={`relative cursor-pointer pb-1 text-xs font-medium tracking-[0.04em] transition-colors ${
                    selected
                      ? "text-[#111811]"
                      : "text-[#6B6A64] hover:text-[#111811]"
                  }`}
                >
                  {album}
                  {selected && (
                    <motion.span
                      layoutId="active-album-underline"
                      transition={MORPH_TRANSITION}
                      className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#111811]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Lens Filters + Layout Switcher */}
          <div className="flex flex-wrap items-center gap-6">
            <div
              aria-label="Filter by lens"
              className="flex items-center gap-4 border-l border-[rgba(17,24,17,0.12)] pl-4"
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
                        ? "text-[#111811]"
                        : "text-[#6B6A64] hover:text-[#111811]"
                    }`}
                  >
                    {lens.label}
                    {selected && (
                      <motion.span
                        layoutId="active-lens-underline"
                        transition={MORPH_TRANSITION}
                        className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#111811]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div
              role="group"
              aria-label="Gallery view mode"
              className="flex items-center gap-4 border-l border-[rgba(17,24,17,0.12)] pl-4"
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
                        ? "text-[#111811]"
                        : "text-[#6B6A64] hover:text-[#111811]"
                    }`}
                  >
                    {mode === "masonry" ? "Grid" : "Filmstrip"}
                    {selected && (
                      <motion.span
                        layoutId="active-viewmode-underline"
                        transition={MORPH_TRANSITION}
                        className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[#111811]"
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
        <div className="border-y border-[rgba(17,24,17,0.12)] py-20 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#6B6A64]">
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
                  {colPhotos.map((photo) => (
                    <GalleryPlate
                      key={photo.id}
                      photo={photo}
                      mode="masonry"
                      hoveredId={hoveredId}
                      onHoverChange={setHoveredId}
                      onSelect={onSelectPhoto}
                    />
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div className="filmstrip-scroll flex snap-x snap-mandatory items-end gap-8 overflow-x-auto pb-8 pt-2">
              {photos.map((photo) => (
                <GalleryPlate
                  key={photo.id}
                  photo={photo}
                  mode="filmstrip"
                  hoveredId={hoveredId}
                  onHoverChange={setHoveredId}
                  onSelect={onSelectPhoto}
                />
              ))}
            </div>
          )}
        </LayoutGroup>
      )}

      {hasMore && onLoadMore && (
        <div className="mt-14 flex justify-center border-t border-[rgba(17,24,17,0.12)] pt-8">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="cursor-pointer border border-[rgba(17,24,17,0.2)] px-6 py-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[#111811] transition-colors hover:border-[#111811] disabled:opacity-50"
          >
            {loadingMore ? "Loading Plates…" : "Load More Plates"}
          </button>
        </div>
      )}
    </section>
  );
}
