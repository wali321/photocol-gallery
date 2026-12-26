"use client";

import { useEffect, useRef } from "react";

interface EditorialHeroProps {
  totalPhotos: number;
  vaultOnline: boolean;
}

function DarkroomSealBadge() {
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      className="h-24 w-24 text-[var(--ink-primary)] sm:h-28 sm:w-28"
    >
      <defs>
        <path
          id="seal-ring-text"
          d="M 60, 60 m -42, 0 a 42,42 0 1,1 84,0 a 42,42 0 1,1 -84,0"
        />
      </defs>
      <circle
        cx="60"
        cy="60"
        r="56"
        fill="var(--bg-elevated)"
        stroke="currentColor"
        strokeWidth="1.25"
      />
      <circle
        cx="60"
        cy="60"
        r="51"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.32"
        strokeWidth="0.75"
        strokeDasharray="2 3"
      />
      <text
        fill="currentColor"
        fontSize="7.4"
        fontFamily="JetBrains Mono, monospace"
        letterSpacing="2.2"
      >
        <textPath href="#seal-ring-text" startOffset="4%">
          NIKON D3000 · CCD 10.2MP · ARCHIVE ·
        </textPath>
      </text>
      {/* Aperture Blades Emblem */}
      <g
        transform="translate(60 60)"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      >
        <circle r="20" strokeOpacity="0.8" />
        <circle r="7.5" />
        <line x1="0" y1="-20" x2="6.5" y2="-4" />
        <line x1="17.3" y1="-10" x2="3.2" y2="6.8" />
        <line x1="17.3" y1="10" x2="-3.5" y2="6.5" />
        <line x1="0" y1="20" x2="-6.5" y2="4" />
        <line x1="-17.3" y1="10" x2="-3.2" y2="-6.8" />
        <line x1="-17.3" y1="-10" x2="3.5" y2="-6.5" />
      </g>
    </svg>
  );
}

export function EditorialHero({
  totalPhotos,
  vaultOnline,
}: EditorialHeroProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const wordmarkRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;

    let rafId = 0;

    const updateParallax = () => {
      rafId = 0;
      const section = sectionRef.current;
      if (!section) return;
      const rect = section.getBoundingClientRect();
      const progress = Math.min(
        1,
        Math.max(-0.5, -rect.top / Math.max(1, rect.height))
      );

      if (wordmarkRef.current) {
        wordmarkRef.current.style.transform = `translate3d(0, ${
          progress * 32
        }px, 0)`;
      }
      if (cameraRef.current) {
        cameraRef.current.style.transform = `translate3d(0, ${
          progress * -20
        }px, 0)`;
      }
    };

    const onScroll = () => {
      if (rafId !== 0) return;
      rafId = requestAnimationFrame(updateParallax);
    };

    updateParallax();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const handleJumpToRoller = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById("featured-roller");
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Nikon D3000 Editorial Camera Showcase"
      className="relative w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-paper)]"
    >
      {/* 3-Column Architectural Top Grid */}
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 md:grid-cols-12">
        {/* Left Column: Serif Headline + Jump Link */}
        <div className="flex flex-col justify-between border-b border-[var(--border-hairline)] px-4 py-10 md:col-span-4 md:border-b-0 md:border-r md:px-10 md:py-14">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)]">
              Monograph No. 01 · DX Format
            </p>
            <h1 className="mt-4 font-serif text-4xl font-normal leading-[1.04] tracking-[-0.02em] text-[var(--ink-primary)] sm:text-5xl lg:text-[54px]">
              Light, Grain &amp;
              <br />
              Optical Glass
            </h1>
          </div>

          <div className="mt-8 md:mt-12">
            <a
              href="#featured-roller"
              onClick={handleJumpToRoller}
              className="inline-block font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-primary)] underline decoration-[var(--border-hairline)] underline-offset-4 transition-opacity hover:opacity-70"
            >
              [Our Gallery]
            </a>
          </div>
        </div>

        {/* Center Column: Tilted Layered Square Paper Card + Seal Badge */}
        <div className="relative flex items-center justify-center border-b border-[var(--border-hairline)] px-6 py-12 md:col-span-4 md:border-b-0 md:border-r md:px-8 md:py-14">
          <div className="relative w-full max-w-[260px]">
            {/* Tilted backing sheet */}
            <div
              aria-hidden="true"
              className="absolute inset-0 -rotate-3 border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
            />
            {/* Foreground square paper plate */}
            <div className="relative rotate-0 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5">
              <div className="aspect-square w-full overflow-hidden border border-[var(--border-hairline)] bg-[#F2EFE6]">
                <img
                  src="/images/nikon-d3000-card.png"
                  alt="Nikon D3000 DSLR top mode dial and kit lens"
                  loading="eager"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="mt-2 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                <span>DX 18-55MM VR</span>
                <span>PLATE 00</span>
              </div>
            </div>

            {/* Overlapping Circular Darkroom Seal Badge */}
            <div className="pointer-events-none absolute -bottom-6 -right-6 z-10">
              <DarkroomSealBadge />
            </div>
          </div>
        </div>

        {/* Right Column: Dynamic Vault Counter & Telemetry Copy */}
        <div className="flex flex-col justify-between px-4 py-10 md:col-span-4 md:px-10 md:py-14">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)]">
              Vault Telemetry
            </p>
            <div className="mt-3 flex items-baseline gap-3">
              <span className="text-4xl font-semibold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-5xl">
                {totalPhotos}+
              </span>
              <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                Archived Plates
              </span>
            </div>
          </div>

          <p className="mt-6 max-w-sm text-sm leading-relaxed text-[var(--ink-muted)] md:mt-10">
            Every frame in this monograph is captured on a 10.2 MP Nikon D3000
            CCD sensor, ingested as raw negatives and full-resolution JPEGs
            into the local Raspberry Pi 4 vault (
            {vaultOnline ? "online" : "standby"}).
          </p>
        </div>
      </div>

      {/* Bottom Focal Composition: Giant Edge-to-Edge Wordmark + Foreground Camera Cutout */}
      <div className="relative mx-auto max-w-[1440px] border-t border-[var(--border-hairline)] px-4 pb-8 pt-10 md:px-10 md:pb-12 md:pt-14">
        {/* Continuous vertical grid dividers running behind focal layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-4 right-4 hidden grid-cols-12 md:left-10 md:right-10 md:grid"
        >
          <div className="col-span-4 border-r border-[var(--border-hairline)]" />
          <div className="col-span-4 border-r border-[var(--border-hairline)]" />
          <div className="col-span-4" />
        </div>

        <div className="relative flex min-h-[290px] items-center justify-center sm:min-h-[380px] lg:min-h-[470px]">
          {/* Giant Edge-to-Edge Condensed Display Wordmark */}
          <div
            ref={wordmarkRef}
            aria-hidden="true"
            className="pointer-events-none select-none text-center will-change-transform"
          >
            <p className="whitespace-nowrap text-[14vw] font-bold uppercase leading-[0.86] tracking-[-0.055em] text-[var(--ink-primary)] xl:text-[184px]">
              NIKON D3000
            </p>
          </div>

          {/* Foreground Cutout Overlapping Giant Letters */}
          <div
            ref={cameraRef}
            className="pointer-events-none relative z-10 -mt-2 flex justify-center will-change-transform sm:-mt-4"
          >
            <img
              src="/images/nikon-d3000-hero.png"
              alt="Nikon D3000 DSLR camera body with 18-55mm DX VR lens"
              loading="eager"
              decoding="async"
              style={{
                filter: "drop-shadow(0 28px 40px rgba(0, 0, 0, 0.28))",
              }}
              className="h-auto w-[280px] max-w-[78vw] object-contain sm:w-[400px] lg:w-[500px]"
            />
          </div>
        </div>

        {/* Bottom Edge Captions */}
        <div className="relative z-10 mt-4 flex flex-wrap items-center justify-between gap-3 pt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-muted)] sm:text-[11px]">
          <span>10.2 MP CCD SENSOR · F-MOUNT</span>
          <span>LOCAL PI 4 ARCHIVE · RAW + JPEG</span>
        </div>
      </div>
    </section>
  );
}
