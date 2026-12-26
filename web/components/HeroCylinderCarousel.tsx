"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Photo } from "@/types/photo";

interface HeroCylinderCarouselProps {
  photos: Photo[];
  fallbackPhotos?: Photo[];
  onSelectPhoto: (photo: Photo) => void;
}

const AUTO_SPIN_DEG_PER_SEC = 8;
const MAX_PLATES = 12;
const MIN_PLATES = 3;
const CLICK_DRAG_THRESHOLD_PX = 6;

function normalizeIndex(idx: number, total: number): number {
  if (total <= 0) return 0;
  return ((idx % total) + total) % total;
}

export function HeroCylinderCarousel({
  photos,
  fallbackPhotos = [],
  onSelectPhoto,
}: HeroCylinderCarouselProps) {
  const plates = useMemo(() => {
    const seen = new Set<string>();
    const featuredList: Photo[] = [];
    const restList: Photo[] = [];

    for (const p of photos) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      if (p.featured) {
        featuredList.push(p);
      } else {
        restList.push(p);
      }
    }

    for (const p of fallbackPhotos) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      if (p.featured) {
        featuredList.push(p);
      } else {
        restList.push(p);
      }
    }

    const combined =
      featuredList.length >= MIN_PLATES
        ? featuredList
        : [...featuredList, ...restList];

    return combined.slice(0, MAX_PLATES);
  }, [photos, fallbackPhotos]);

  const count = plates.length;
  const stepDeg = count > 0 ? 360 / count : 360;

  const stageRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);

  const [dimensions, setDimensions] = useState({
    cardWidth: 260,
    cardHeight: 330,
    gap: 28,
  });
  const [frontIndex, setFrontIndex] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const angleRef = useRef(0);
  const velocityRef = useRef(0);
  const targetAngleRef = useRef<number | null>(null);
  const hoveredRef = useRef(false);
  const draggingRef = useRef(false);
  const dragDistanceRef = useRef(0);
  const pointerStartXRef = useRef(0);
  const pointerLastXRef = useRef(0);
  const pointerLastTimeRef = useRef(0);
  const activePointerIdRef = useRef<number | null>(null);
  const frontIndexRef = useRef(0);

  const radiusPx = useMemo(() => {
    const n = Math.max(count, MIN_PLATES);
    return (
      Math.round(dimensions.cardWidth / 2 / Math.tan(Math.PI / n)) +
      dimensions.gap
    );
  }, [count, dimensions.cardWidth, dimensions.gap]);

  // Respect prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Responsive plate sizing via ResizeObserver
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      if (w >= 1100) {
        setDimensions({ cardWidth: 270, cardHeight: 340, gap: 34 });
      } else if (w >= 720) {
        setDimensions({ cardWidth: 225, cardHeight: 285, gap: 26 });
      } else {
        setDimensions({ cardWidth: 180, cardHeight: 230, gap: 18 });
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const syncRingTransform = useCallback(
    (deg: number) => {
      const ring = ringRef.current;
      if (ring) {
        ring.style.transform = `translate3d(0, 0, ${-radiusPx}px) rotateY(${deg}deg)`;
      }
      if (count > 0) {
        const idx = normalizeIndex(Math.round(-deg / stepDeg), count);
        if (idx !== frontIndexRef.current) {
          frontIndexRef.current = idx;
          setFrontIndex(idx);
        }
      }
    },
    [radiusPx, count, stepDeg]
  );

  // Sync transform immediately when radius or plate count changes
  useEffect(() => {
    syncRingTransform(angleRef.current);
  }, [syncRingTransform]);

  // 60fps requestAnimationFrame loop (zero React state updates per frame)
  useEffect(() => {
    if (count === 0) return;

    let rafId = 0;
    let lastTime = performance.now();
    let spinFactor = prefersReducedMotion ? 0 : 1;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (!draggingRef.current) {
        if (targetAngleRef.current !== null) {
          const diff = targetAngleRef.current - angleRef.current;
          if (Math.abs(diff) < 0.05) {
            angleRef.current = targetAngleRef.current;
            targetAngleRef.current = null;
          } else {
            angleRef.current += diff * Math.min(1, dt * 10);
          }
        } else if (Math.abs(velocityRef.current) > 0.4) {
          angleRef.current += velocityRef.current * dt;
          velocityRef.current *= Math.pow(0.06, dt);
          if (Math.abs(velocityRef.current) <= 0.4) {
            velocityRef.current = 0;
          }
        } else {
          const targetSpin =
            prefersReducedMotion || hoveredRef.current ? 0 : 1;
          spinFactor += (targetSpin - spinFactor) * Math.min(1, dt * 5);
          angleRef.current -= AUTO_SPIN_DEG_PER_SEC * spinFactor * dt;
        }
        syncRingTransform(angleRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [count, prefersReducedMotion, syncRingTransform]);

  const stepCarousel = useCallback(
    (direction: -1 | 1) => {
      if (count === 0) return;
      velocityRef.current = 0;
      const base = targetAngleRef.current ?? angleRef.current;
      const snapped = Math.round(base / stepDeg) * stepDeg;
      targetAngleRef.current = snapped - direction * stepDeg;
    },
    [count, stepDeg]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    activePointerIdRef.current = e.pointerId;
    draggingRef.current = true;
    targetAngleRef.current = null;
    velocityRef.current = 0;
    dragDistanceRef.current = 0;
    pointerStartXRef.current = e.clientX;
    pointerLastXRef.current = e.clientX;
    pointerLastTimeRef.current = performance.now();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || activePointerIdRef.current !== e.pointerId) {
      return;
    }
    const now = performance.now();
    const dx = e.clientX - pointerLastXRef.current;
    const dt = Math.max(0.001, (now - pointerLastTimeRef.current) / 1000);
    dragDistanceRef.current = Math.max(
      dragDistanceRef.current,
      Math.abs(e.clientX - pointerStartXRef.current)
    );

    const degDelta = dx * 0.28;
    angleRef.current += degDelta;
    velocityRef.current = (degDelta / dt) * 0.75;

    pointerLastXRef.current = e.clientX;
    pointerLastTimeRef.current = now;
    syncRingTransform(angleRef.current);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    draggingRef.current = false;
    activePointerIdRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepCarousel(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepCarousel(1);
    } else if (e.key === "Enter" || e.key === " ") {
      const current = plates[frontIndex];
      if (current) {
        e.preventDefault();
        onSelectPhoto(current);
      }
    }
  };

  const activePhoto = plates[frontIndex] ?? plates[0];

  if (count === 0) {
    return null;
  }

  return (
    <section
      aria-label="Featured photographs in 3D cylindrical archive carousel"
      className="mx-auto max-w-[1440px] px-4 pt-8 md:px-10 md:pt-10"
    >
      {/* Monograph Title Header */}
      <div className="mb-6 flex flex-col items-center text-center">
        <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#6B6A64] sm:text-[11px]">
          Nikon D3000 · Selected Plates
        </p>
        <h1 className="mt-2 text-4xl font-medium tracking-[-0.035em] text-[#111811] sm:text-5xl lg:text-[60px] lg:leading-[1.04]">
          LIGHT &amp; GRAIN
        </h1>
        <p className="mt-1.5 font-mono text-[11px] uppercase tracking-[0.26em] text-[#6B6A64]">
          Photographic Archive
        </p>
      </div>

      {/* 3D Perspective Stage */}
      <div
        ref={stageRef}
        role="region"
        aria-roledescription="carousel"
        aria-label="Featured photographic plates"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => {
          hoveredRef.current = true;
        }}
        onMouseLeave={() => {
          hoveredRef.current = false;
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        style={{
          perspective: "1400px",
          height: `${dimensions.cardHeight + 64}px`,
        }}
        className="relative flex w-full cursor-grab touch-pan-y select-none items-center justify-center overflow-hidden bg-[#FAF7F0] active:cursor-grabbing focus:outline-none"
      >
        <div
          ref={ringRef}
          style={{
            width: `${dimensions.cardWidth}px`,
            height: `${dimensions.cardHeight}px`,
            transformStyle: "preserve-3d",
            transform: `translate3d(0, 0, ${-radiusPx}px) rotateY(0deg)`,
          }}
          className="relative will-change-transform"
        >
          {plates.map((photo, index) => {
            const rotateY = index * stepDeg;
            return (
              <button
                key={photo.id}
                type="button"
                tabIndex={-1}
                onClick={() => {
                  if (dragDistanceRef.current < CLICK_DRAG_THRESHOLD_PX) {
                    onSelectPhoto(photo);
                  }
                }}
                aria-label={`Inspect ${photo.title}`}
                style={{
                  width: `${dimensions.cardWidth}px`,
                  height: `${dimensions.cardHeight}px`,
                  transform: `rotateY(${rotateY}deg) translate3d(0, 0, ${radiusPx}px)`,
                  boxShadow: "0 10px 28px rgba(17, 24, 17, 0.08)",
                }}
                className="absolute left-0 top-0 flex cursor-pointer flex-col border border-[#111811] bg-[#FAF7F0] p-2.5 text-left transition-opacity duration-200 focus:outline-none"
              >
                <div
                  style={{ backgroundColor: photo.dominantColor }}
                  className="relative min-h-0 w-full flex-1 overflow-hidden border border-[rgba(17,24,17,0.12)]"
                >
                  <img
                    src={photo.thumbUrl}
                    alt={photo.title}
                    loading={index < 6 ? "eager" : "lazy"}
                    decoding="async"
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2 pt-0.5">
                  <span className="truncate font-mono text-[10px] tracking-[0.04em] text-[#111811]">
                    {photo.title}
                  </span>
                  <span className="shrink-0 font-mono text-[9px] text-[#6B6A64]">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Archival Plate Telemetry & Stepper Strip */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-y border-[rgba(17,24,17,0.12)] py-3 font-mono text-[11px] tracking-[0.04em] text-[#6B6A64]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="shrink-0 text-[#111811]">
            {String(frontIndex + 1).padStart(2, "0")} /{" "}
            {String(count).padStart(2, "0")}
          </span>
          {activePhoto && (
            <span className="truncate">
              {activePhoto.title} · {activePhoto.exif.focalLength} ·{" "}
              {activePhoto.exif.aperture} · {activePhoto.exif.shutter} · ISO{" "}
              {activePhoto.exif.iso}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => stepCarousel(-1)}
            aria-label="Previous featured plate"
            className="cursor-pointer border border-[rgba(17,24,17,0.18)] px-2.5 py-0.5 text-[#111811] transition-colors hover:border-[#111811]"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => stepCarousel(1)}
            aria-label="Next featured plate"
            className="cursor-pointer border border-[rgba(17,24,17,0.18)] px-2.5 py-0.5 text-[#111811] transition-colors hover:border-[#111811]"
          >
            →
          </button>
        </div>
      </div>
    </section>
  );
}
