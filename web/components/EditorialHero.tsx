"use client";

import { useRef } from "react";
import {
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";

interface EditorialHeroProps {
  totalPhotos: number;
  vaultOnline: boolean;
}

function DarkroomSealBadge() {
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      className="h-16 w-16 text-[var(--ink-primary)] sm:h-20 sm:w-20 md:h-24 md:w-24 lg:h-28 lg:w-28 tv:h-32 tv:w-32"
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
  const prefersReducedMotion = Boolean(useReducedMotion());

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start start", "end end"],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 26,
    mass: 0.35,
  });

  // Keep direct scroll-scrubbing active even when OS reduced-motion is enabled
  const p = prefersReducedMotion ? scrollYProgress : smoothProgress;

  // Layer A: Top Editorial Row exits cleanly before camera enters (0 -> 0.34)
  const topY = useTransform(p, [0, 0.34], ["0vh", "-34vh"]);
  const topScale = useTransform(p, [0, 0.34], [1, 0.94]);
  const topOpacity = useTransform(p, [0, 0.28], [1, 0]);
  const topPointerEvents = useTransform(p, (v) => (v > 0.25 ? "none" : "auto"));
  const cardRotate = useTransform(p, [0, 0.34], [-4, 3]);

  // Layer B: Giant Background NIKON D3000 Wordmark stays low until Layer A clears, then rises (0.22 -> 0.80)
  const wordX = useTransform(p, [0, 0.8, 1], ["8vw", "-3vw", "-3vw"]);
  const wordY = useTransform(p, [0, 0.22, 0.8, 1], ["44vh", "36vh", "0vh", "0vh"]);
  const wordScale = useTransform(p, [0, 0.8, 1], [0.86, 1.04, 1.04]);
  const wordOpacity = useTransform(p, [0, 0.22, 0.78, 1], [0.1, 0.18, 1, 1]);

  // Layer C: Foreground Nikon D3000 Cutout stays docked low during Layer A exit, then rises (0.22 -> 0.80)
  const camY = useTransform(p, [0, 0.22, 0.8, 1], ["56vh", "44vh", "0vh", "0vh"]);
  const camScale = useTransform(p, [0, 0.8, 1], [0.8, 1.04, 1.04]);
  const camOpacity = useTransform(p, [0, 0.28, 1], [0.85, 1, 1]);

  // Bottom cue & scrub progress bar
  const cueOpacity = useTransform(p, [0, 0.2], [1, 0]);

  const handleJumpToGallery = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById("archive-gallery");
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Nikon D3000 Scroll-Scrubbed Camera Showcase"
      className="relative h-[165dvh] w-full border-b border-[var(--border-hairline)] bg-[var(--bg-paper)] sm:h-[185dvh] md:h-[220dvh]"
    >
      <div className="sticky top-[var(--header-height)] flex h-[calc(100dvh-var(--header-height))] w-full flex-col justify-between overflow-hidden">
        {/* Continuous 3-Column Architectural Hairline Grid */}
        <div
          aria-hidden="true"
          className="archival-container pointer-events-none absolute inset-0 hidden grid-cols-12 md:grid"
        >
          <div className="col-span-4 border-r border-[var(--border-hairline)]" />
          <div className="col-span-4 border-r border-[var(--border-hairline)]" />
          <div className="col-span-4" />
        </div>

        {/* Layer A: Top Editorial Row */}
        <motion.div
          style={{
            y: topY,
            scale: topScale,
            opacity: topOpacity,
            pointerEvents: topPointerEvents,
          }}
          className="archival-container relative z-20 grid grid-cols-1 border-b border-[var(--border-hairline)] will-change-transform sm:grid-cols-2 md:grid-cols-12"
        >
          {/* Left Column: Serif Headline + Mobile Stat + Jump Link */}
          <div className="flex flex-col justify-between border-b border-[var(--border-hairline)] py-5 pr-0 sm:col-span-1 sm:border-b-0 sm:border-r sm:py-7 sm:pr-6 md:col-span-4 md:py-10 md:pr-8 tv:py-12">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)] tv:text-xs">
                Monograph No. 01 · DX Format
              </p>
              <h1 className="mt-2.5 font-serif text-[clamp(1.85rem,5.5vw,3.4rem)] font-normal leading-[1.04] tracking-[-0.02em] text-[var(--ink-primary)] tv:text-6xl uhd:text-7xl">
                Light, Grain &amp;
                <br />
                Optical Glass
              </h1>

              {/* Compact Vault Stat shown on mobile and small tablets */}
              <div className="mt-3 flex items-baseline gap-2 md:hidden">
                <span className="text-xl font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                  {totalPhotos}+
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Archived Plates · {vaultOnline ? "Online" : "Standby"}
                </span>
              </div>
            </div>

            <div className="mt-4 sm:mt-6 md:mt-8">
              <a
                href="#archive-gallery"
                onClick={handleJumpToGallery}
                className="inline-flex min-h-[38px] items-center font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-primary)] underline decoration-[var(--border-hairline)] underline-offset-4 transition-opacity hover:opacity-70 tv:text-sm"
              >
                [Our Gallery]
              </a>
            </div>
          </div>

          {/* Center Column: Tilted Layered Square Paper Card + Seal Badge */}
          <div className="relative flex items-center justify-center py-5 sm:col-span-1 sm:py-7 md:col-span-4 md:px-6 md:py-10 tv:py-12 [@media(max-height:500px)]:hidden">
            <div className="relative w-full max-w-[132px] sm:max-w-[175px] md:max-w-[205px] lg:max-w-[230px] tv:max-w-[290px] uhd:max-w-[330px]">
              <motion.div
                aria-hidden="true"
                style={{ rotate: cardRotate }}
                className="absolute inset-0 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] will-change-transform"
              />
              <div className="relative rotate-0 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 sm:p-2 tv:p-3">
                <div className="aspect-square w-full overflow-hidden border border-[var(--border-hairline)] bg-[#F2EFE6]">
                  <img
                    src="/images/nikon-d3000-card.png"
                    alt="Nikon D3000 DSLR top mode dial and kit lens"
                    loading="eager"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[8px] uppercase tracking-[0.12em] text-[var(--ink-muted)] sm:text-[9px] tv:text-[10px]">
                  <span>DX 18-55MM VR</span>
                  <span>PLATE 00</span>
                </div>
              </div>

              <div className="pointer-events-none absolute -bottom-4 -right-4 z-10 sm:-bottom-5 sm:-right-5">
                <DarkroomSealBadge />
              </div>
            </div>
          </div>

          {/* Right Column: Dynamic Vault Counter & Telemetry Copy */}
          <div className="hidden flex-col justify-between py-10 pl-8 md:col-span-4 md:flex tv:py-12 tv:pl-12">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)] tv:text-xs">
                Vault Telemetry
              </p>
              <div className="mt-2.5 flex items-baseline gap-3">
                <span className="text-4xl font-semibold tracking-[-0.03em] text-[var(--ink-primary)] lg:text-5xl tv:text-6xl">
                  {totalPhotos}+
                </span>
                <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)] tv:text-sm">
                  Archived Plates
                </span>
              </div>
            </div>

            <p className="mt-4 max-w-sm text-xs leading-relaxed text-[var(--ink-muted)] lg:text-sm tv:max-w-md tv:text-base">
              Every frame in this monograph is captured on a 10.2 MP Nikon D3000
              CCD sensor, ingested as raw negatives and full-resolution JPEGs
              into the local Raspberry Pi 4 vault (
              {vaultOnline ? "online" : "standby"}).
            </p>
          </div>
        </motion.div>

        {/* Layers B & C: Full-Stage Layered Camera Reveal */}
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-4 md:px-10">
          {/* Layer B: Giant Background Display Wordmark */}
          <motion.div
            aria-hidden="true"
            style={{
              x: wordX,
              y: wordY,
              scale: wordScale,
              opacity: wordOpacity,
            }}
            className="pointer-events-none absolute inset-0 flex select-none items-center justify-center overflow-hidden will-change-transform"
          >
            <p className="whitespace-nowrap text-[14vw] font-bold uppercase leading-[0.86] tracking-[-0.055em] text-[var(--ink-primary)] xl:text-[188px] tv:text-[250px] uhd:text-[310px]">
              NIKON D3000
            </p>
          </motion.div>

          {/* Layer C: Foreground Front-Facing Nikon D3000 Cutout */}
          <motion.div
            style={{
              y: camY,
              scale: camScale,
              opacity: camOpacity,
            }}
            className="pointer-events-none relative z-10 flex justify-center will-change-transform"
          >
            <img
              src="/images/nikon-d3000-hero.png"
              alt="Nikon D3000 DSLR camera body with 18-55mm DX VR lens"
              loading="eager"
              decoding="async"
              style={{
                filter: "drop-shadow(0 30px 44px rgba(0, 0, 0, 0.32))",
              }}
              className="h-auto max-h-[48dvh] w-[230px] max-w-[82vw] object-contain sm:w-[320px] md:max-h-[54dvh] md:w-[390px] lg:w-[480px] tv:max-h-[58dvh] tv:w-[620px] uhd:w-[740px]"
            />
          </motion.div>
        </div>

        {/* Bottom Edge Spec Bar & Scrub Progress Indicator */}
        <div className="archival-container relative z-20 pb-[env(safe-area-inset-bottom)]">
          <div className="flex flex-wrap items-center justify-between gap-2 py-3 font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--ink-muted)] sm:gap-3 sm:py-4 sm:text-[10px] md:text-[11px] tv:text-xs">
            <span>10.2 MP CCD · F-MOUNT</span>
            <motion.span
              style={{ opacity: cueOpacity }}
              className="hidden sm:inline"
            >
              SCROLL TO REVEAL ↓
            </motion.span>
            <span>PI 4 ARCHIVE · RAW + JPEG</span>
          </div>
          <div className="h-[1px] w-full overflow-hidden bg-[var(--border-hairline)]">
            <motion.div
              style={{ scaleX: p, transformOrigin: "left center" }}
              className="h-full w-full bg-[var(--ink-primary)]"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
