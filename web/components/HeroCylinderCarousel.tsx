"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Photo } from "@/types/photo";

interface HeroCylinderCarouselProps {
  photos: Photo[];
  fallbackPhotos?: Photo[];
  onSelectPhoto: (photo: Photo) => void;
}

const SLOT_COUNT = 14;
const STEP_DEG = 360 / SLOT_COUNT;
const AUTO_SPIN_DEG_PER_SEC = 6;
const CLICK_DRAG_THRESHOLD_PX = 6;

function normalizeIndex(idx: number, total: number): number {
  if (total <= 0) return 0;
  return ((idx % total) + total) % total;
}

function getWrappedAngleDeg(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return mod > 180 ? mod - 360 : mod;
}

export function HeroCylinderCarousel({
  photos,
  fallbackPhotos = [],
  onSelectPhoto,
}: HeroCylinderCarouselProps) {
  const uniquePool = useMemo(() => {
    const seen = new Set<string>();
    const featuredList: Photo[] = [];
    const restList: Photo[] = [];

    for (const p of photos) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      if (p.featured) featuredList.push(p);
      else restList.push(p);
    }

    for (const p of fallbackPhotos) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      if (p.featured) featuredList.push(p);
      else restList.push(p);
    }

    const ordered =
      featuredList.length >= 3
        ? [...featuredList, ...restList]
        : [...featuredList, ...restList];

    return ordered.slice(0, SLOT_COUNT);
  }, [photos, fallbackPhotos]);

  const slots = useMemo(() => {
    if (uniquePool.length === 0) return [];
    return Array.from({ length: SLOT_COUNT }, (_, idx) => {
      return uniquePool[idx % uniquePool.length];
    });
  }, [uniquePool]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [dimensions, setDimensions] = useState({
    cardWidth: 232,
    cardHeight: 310,
    gap: 18,
    perspective: 900,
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
    return Math.round(
      (dimensions.cardWidth + dimensions.gap) / 2 / Math.tan(Math.PI / SLOT_COUNT)
    );
  }, [dimensions.cardWidth, dimensions.gap]);

  const zOffsetPx = useMemo(() => Math.round(radiusPx * 0.44), [radiusPx]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      if (w >= 1100) {
        setDimensions({
          cardWidth: 232,
          cardHeight: 310,
          gap: 18,
          perspective: 900,
        });
      } else if (w >= 720) {
        setDimensions({
          cardWidth: 192,
          cardHeight: 260,
          gap: 14,
          perspective: 780,
        });
      } else {
        setDimensions({
          cardWidth: 148,
          cardHeight: 204,
          gap: 10,
          perspective: 640,
        });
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
        ring.style.transform = `translate3d(0, 0, ${zOffsetPx}px) rotateY(${deg}deg)`;
      }

      for (let i = 0; i < SLOT_COUNT; i++) {
        const cardEl = slotRefs.current[i];
        if (!cardEl) continue;
        const relDeg = getWrappedAngleDeg(i * STEP_DEG + deg);
        const visible = Math.abs(relDeg) <= 86;
        cardEl.style.visibility = visible ? "visible" : "hidden";
        cardEl.style.pointerEvents = visible ? "auto" : "none";
      }

      if (slots.length > 0) {
        const idx = normalizeIndex(Math.round(-deg / STEP_DEG), SLOT_COUNT);
        if (idx !== frontIndexRef.current) {
          frontIndexRef.current = idx;
          setFrontIndex(idx);
        }
      }
    },
    [zOffsetPx, slots.length]
  );

  useEffect(() => {
    syncRingTransform(angleRef.current);
  }, [syncRingTransform, radiusPx]);

  useEffect(() => {
    if (slots.length === 0) return;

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
  }, [slots.length, prefersReducedMotion, syncRingTransform]);

  const stepCarousel = useCallback(
    (direction: -1 | 1) => {
      if (slots.length === 0) return;
      velocityRef.current = 0;
      const base = targetAngleRef.current ?? angleRef.current;
      const snapped = Math.round(base / STEP_DEG) * STEP_DEG;
      targetAngleRef.current = snapped - direction * STEP_DEG;
    },
    [slots.length]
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

    // Concave inner back wall: dragging right decreases rotateY so visible plates follow cursor right
    const degDelta = -dx * 0.22;
    angleRef.current += degDelta;
    velocityRef.current = (degDelta / dt) * 0.72;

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
      const current = slots[frontIndex];
      if (current) {
        e.preventDefault();
        onSelectPhoto(current);
      }
    }
  };

  if (slots.length === 0) {
    return null;
  }

  const activePhoto = slots[frontIndex] ?? slots[0];
  const uniqueIdx = uniquePool.findIndex((p) => p.id === activePhoto.id);
  const displayIndex = uniqueIdx >= 0 ? uniqueIdx : 0;

  return (
    <section
      aria-label="Featured photographs in concave 3D wrap-around archive slider"
      className="w-full pt-8 md:pt-10"
    >
      {/* Monograph Title Header */}
      <div className="mx-auto mb-4 flex max-w-[1440px] flex-col items-center px-4 text-center md:px-10">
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

      {/* Full-Bleed Concave Inside-Cylinder Perspective Stage */}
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
          perspective: `${dimensions.perspective}px`,
          perspectiveOrigin: "50% 50%",
          height: `${dimensions.cardHeight + 84}px`,
        }}
        className="relative flex w-full cursor-grab touch-pan-y select-none items-center justify-center overflow-hidden bg-[#FAF7F0] active:cursor-grabbing focus:outline-none"
      >
        <div
          ref={ringRef}
          style={{
            width: `${dimensions.cardWidth}px`,
            height: `${dimensions.cardHeight}px`,
            transformStyle: "preserve-3d",
            transform: `translate3d(0, 0, ${zOffsetPx}px) rotateY(0deg)`,
          }}
          className="relative will-change-transform"
        >
          {slots.map((photo, index) => {
            const slotAngle = index * STEP_DEG;
            return (
              <button
                key={`${photo.id}-${index}`}
                ref={(el) => {
                  slotRefs.current[index] = el;
                }}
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
                  transform: `rotateY(${slotAngle}deg) translate3d(0, 0, ${-radiusPx}px)`,
                  backfaceVisibility: "hidden",
                  backgroundColor: photo.dominantColor,
                  boxShadow: "0 14px 32px rgba(17, 24, 17, 0.10)",
                }}
                className="absolute left-0 top-0 cursor-pointer overflow-hidden rounded-2xl focus:outline-none"
              >
                <img
                  src={photo.thumbUrl}
                  alt={photo.title}
                  loading={index < 7 ? "eager" : "lazy"}
                  decoding="async"
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Archival Plate Telemetry & Stepper Strip */}
      <div className="mx-auto mt-1 max-w-[1440px] px-4 md:px-10">
        <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[rgba(17,24,17,0.12)] py-3 font-mono text-[11px] tracking-[0.04em] text-[#6B6A64]">
          <div className="flex min-w-0 items-center gap-3">
            <span className="shrink-0 text-[#111811]">
              {String(displayIndex + 1).padStart(2, "0")} /{" "}
              {String(uniquePool.length).padStart(2, "0")}
            </span>
            <span className="truncate">
              {activePhoto.title} · {activePhoto.exif.focalLength} ·{" "}
              {activePhoto.exif.aperture} · {activePhoto.exif.shutter} · ISO{" "}
              {activePhoto.exif.iso}
            </span>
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
      </div>
    </section>
  );
}
