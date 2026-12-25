"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import type { Photo } from "@/types/photo";

interface OrbitHeroProps {
  photos: Photo[];
  onSelectPhoto: (photo: Photo) => void;
}

interface OrbitCardProps {
  photo: Photo;
  index: number;
  total: number;
  baseAngle: MotionValue<number>;
  radii: { rx: number; ry: number; tiltRad: number };
  onCardHoverChange: (hovered: boolean) => void;
  onSelect: (photo: Photo) => void;
}

function OrbitCard({
  photo,
  index,
  total,
  baseAngle,
  radii,
  onCardHoverChange,
  onSelect,
}: OrbitCardProps) {
  const [isHovered, setIsHovered] = useState(false);
  const hoverBoost = useSpring(1, { stiffness: 320, damping: 28, mass: 0.7 });

  useEffect(() => {
    hoverBoost.set(isHovered ? 1.06 : 1);
  }, [isHovered, hoverBoost]);

  const phaseOffset = (index / total) * Math.PI * 2;

  const x = useTransform(baseAngle, (theta) => {
    const a = theta + phaseOffset;
    const rawX = radii.rx * Math.cos(a);
    const rawY = radii.ry * Math.sin(a);
    return rawX * Math.cos(radii.tiltRad) - rawY * Math.sin(radii.tiltRad);
  });

  const y = useTransform(baseAngle, (theta) => {
    const a = theta + phaseOffset;
    const rawX = radii.rx * Math.cos(a);
    const rawY = radii.ry * Math.sin(a);
    return rawX * Math.sin(radii.tiltRad) + rawY * Math.cos(radii.tiltRad);
  });

  const depth = useTransform(baseAngle, (theta) => {
    const a = theta + phaseOffset;
    return (Math.sin(a) + 1) / 2;
  });

  const scale = useTransform([depth, hoverBoost], ([d, boost]) => {
    const depthNum = d as number;
    const boostNum = boost as number;
    return (0.72 + 0.36 * depthNum) * boostNum;
  });

  const opacity = useTransform(depth, (d) => 0.4 + 0.6 * d);
  const zIndex = useTransform(depth, (d) => Math.round(d * 100));

  const frameWidth = photo.aspectRatio >= 1 ? 196 : 146;

  return (
    <motion.div
      style={{ x, y, scale, opacity, zIndex }}
      className="pointer-events-auto absolute left-1/2 top-1/2 will-change-transform"
    >
      <button
        type="button"
        onClick={() => onSelect(photo)}
        onMouseEnter={() => {
          setIsHovered(true);
          onCardHoverChange(true);
        }}
        onMouseLeave={() => {
          setIsHovered(false);
          onCardHoverChange(false);
        }}
        onFocus={() => {
          setIsHovered(true);
          onCardHoverChange(true);
        }}
        onBlur={() => {
          setIsHovered(false);
          onCardHoverChange(false);
        }}
        aria-label={`Open ${photo.title} in lightbox`}
        className="group relative block -translate-x-1/2 -translate-y-1/2 cursor-pointer text-left focus:outline-none"
      >
        <div
          style={{
            width: `${frameWidth}px`,
            aspectRatio: `${photo.aspectRatio}`,
            backgroundColor: photo.dominantColor,
          }}
          className="overflow-hidden"
        >
          <img
            src={photo.thumbUrl}
            alt={photo.title}
            loading={index < 5 ? "eager" : "lazy"}
            decoding="async"
            className="h-full w-full object-cover transition-opacity duration-300"
          />
        </div>

        <motion.div
          initial={false}
          animate={{
            opacity: isHovered ? 1 : 0,
            y: isHovered ? 0 : 4,
          }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="pointer-events-none absolute left-0 right-0 top-full pt-2"
        >
          <p className="truncate font-mono text-[10px] tracking-[0.04em] text-[#111811]">
            {photo.title}
          </p>
          <p className="truncate font-mono text-[10px] tracking-[0.04em] text-[#6B6A64]">
            {photo.exif.focalLength} · {photo.exif.aperture} · {photo.exif.shutter}
          </p>
        </motion.div>
      </button>
    </motion.div>
  );
}

export function OrbitHero({ photos, onSelectPhoto }: OrbitHeroProps) {
  const prefersReducedMotion = useReducedMotion();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [radii, setRadii] = useState({ rx: 380, ry: 138, tiltRad: -0.09 });
  const [stageHovered, setStageHovered] = useState(false);
  const [cardHovered, setCardHovered] = useState(false);

  const featured = useMemo(() => photos.slice(0, 9), [photos]);

  const baseAngle = useMotionValue(0.35);
  const speedMultiplier = useSpring(1, {
    stiffness: 120,
    damping: 26,
    mass: 0.9,
  });

  useEffect(() => {
    if (cardHovered) {
      speedMultiplier.set(0.14);
    } else if (stageHovered) {
      speedMultiplier.set(0.38);
    } else {
      speedMultiplier.set(1);
    }
  }, [stageHovered, cardHovered, speedMultiplier]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      const rx = Math.max(145, Math.min(470, w * 0.36));
      const ry = Math.max(92, Math.min(168, h * 0.25));
      setRadii({ rx, ry, tiltRad: -0.09 });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useAnimationFrame((_, delta) => {
    if (prefersReducedMotion) return;
    const clampedDelta = Math.min(delta, 50);
    const angularVelocity = 0.00022;
    baseAngle.set(
      baseAngle.get() + clampedDelta * angularVelocity * speedMultiplier.get()
    );
  });

  if (prefersReducedMotion) {
    return (
      <section className="mx-auto max-w-[1440px] px-6 pb-16 pt-10 md:px-10 md:pt-14">
        <div className="mb-10 border-b border-[rgba(17,24,17,0.12)] pb-8 text-center">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#6B6A64]">
            Nikon D3000 · Personal Monograph
          </p>
          <h1 className="mt-3 text-4xl font-medium tracking-[-0.03em] text-[#111811] md:text-6xl">
            LIGHT &amp; GRAIN
          </h1>
          <p className="mt-2 font-mono text-xs uppercase tracking-[0.26em] text-[#6B6A64]">
            Photographic Archive
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
          {featured.slice(0, 5).map((photo) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => onSelectPhoto(photo)}
              className="group block cursor-pointer text-left"
            >
              <div
                style={{
                  aspectRatio: `${photo.aspectRatio}`,
                  backgroundColor: photo.dominantColor,
                }}
                className="overflow-hidden"
              >
                <img
                  src={photo.thumbUrl}
                  alt={photo.title}
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </div>
              <p className="mt-2 truncate font-mono text-[11px] text-[#6B6A64]">
                {photo.title}
              </p>
            </button>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Featured photographs in elliptical orbit"
      className="relative mx-auto max-w-[1440px] overflow-hidden px-4 pt-6 md:px-10"
    >
      <div
        ref={stageRef}
        onMouseEnter={() => setStageHovered(true)}
        onMouseLeave={() => {
          setStageHovered(false);
          setCardHovered(false);
        }}
        className="relative flex h-[540px] w-full items-center justify-center sm:h-[600px] lg:h-[640px]"
      >
        {/* Subtle archival ellipse guide */}
        <div
          aria-hidden="true"
          style={{
            width: `${radii.rx * 2}px`,
            height: `${radii.ry * 2}px`,
            transform: `rotate(${radii.tiltRad}rad)`,
          }}
          className="pointer-events-none absolute rounded-[100%] border border-[rgba(17,24,17,0.08)]"
        />

        {/* Central Monograph Title — z-index 50 so foreground frames sweep over it and background frames pass behind */}
        <div className="pointer-events-none relative z-50 px-6 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#6B6A64] sm:text-[11px]">
            Nikon D3000 · Selected Plates
          </p>
          <h1 className="mt-2.5 text-4xl font-medium tracking-[-0.035em] text-[#111811] sm:text-6xl lg:text-[68px] lg:leading-[1.02]">
            LIGHT &amp; GRAIN
          </h1>
          <p className="mt-2.5 font-mono text-[11px] uppercase tracking-[0.26em] text-[#6B6A64]">
            Photographic Archive
          </p>
        </div>

        {/* Orbiting Plates */}
        <div className="pointer-events-none absolute inset-0">
          {featured.map((photo, index) => (
            <OrbitCard
              key={photo.id}
              photo={photo}
              index={index}
              total={featured.length}
              baseAngle={baseAngle}
              radii={radii}
              onCardHoverChange={setCardHovered}
              onSelect={onSelectPhoto}
            />
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-[rgba(17,24,17,0.12)] py-3 font-mono text-[11px] tracking-[0.04em] text-[#6B6A64]">
        <span>{featured.length} FEATURED PLATES IN ORBIT</span>
        <span className="hidden sm:inline">
          HOVER TO DECELERATE · CLICK ANY PLATE TO INSPECT
        </span>
      </div>
    </section>
  );
}
