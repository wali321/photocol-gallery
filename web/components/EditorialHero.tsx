"use client";

import { useEffect, useRef, useState } from "react";

interface EditorialHeroProps {
  totalPhotos: number;
  vaultOnline: boolean;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function DarkroomSealBadge() {
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      className="h-20 w-20 text-[var(--ink-primary)] sm:h-24 sm:w-24 lg:h-28 lg:w-28"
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
  const topRowRef = useRef<HTMLDivElement | null>(null);
  const tiltedCardRef = useRef<HTMLDivElement | null>(null);
  const wordmarkRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<HTMLDivElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncReduced = () => setReducedMotion(mq.matches);
    syncReduced();
    mq.addEventListener("change", syncReduced);
    return () => mq.removeEventListener("change", syncReduced);
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      if (topRowRef.current) {
        topRowRef.current.style.transform = "translate3d(0, 0, 0)";
        topRowRef.current.style.opacity = "1";
        topRowRef.current.style.pointerEvents = "auto";
      }
      if (tiltedCardRef.current) {
        tiltedCardRef.current.style.transform = "rotate(-3deg)";
      }
      if (wordmarkRef.current) {
        wordmarkRef.current.style.transform = "translate3d(0, 0, 0) scale(1)";
        wordmarkRef.current.style.opacity = "1";
      }
      if (cameraRef.current) {
        cameraRef.current.style.transform = "translate3d(0, 0, 0) scale(1)";
      }
      return;
    }

    let rafId = 0;
    let currentP = 0;
    let targetP = 0;

    const computeTarget = () => {
      const section = sectionRef.current;
      if (!section) return 0;
      const rect = section.getBoundingClientRect();
      const heroTop = rect.top + window.scrollY;
      const scrollable = Math.max(1, section.offsetHeight - window.innerHeight);
      return clamp((window.scrollY - heroTop) / scrollable, 0, 1);
    };

    const applyChoreography = (p: number) => {
      // Phase 1 (0 -> 0.55): Top editorial row glides up and fades out
      const topOpacity = clamp(1 - p * 2.1, 0, 1);
      if (topRowRef.current) {
        topRowRef.current.style.transform = `translate3d(0, ${p * -140}px, 0)`;
        topRowRef.current.style.opacity = String(topOpacity);
        topRowRef.current.style.pointerEvents =
          topOpacity < 0.05 ? "none" : "auto";
      }
      if (tiltedCardRef.current) {
        const cardT = clamp(p / 0.55, 0, 1);
        const rot = -3 + cardT * 5; // -3deg -> 2deg
        tiltedCardRef.current.style.transform = `rotate(${rot}deg)`;
      }

      // Phase 2 & 3 (0 -> 0.85): Wordmark & Nikon D3000 rise into center stage, then hold (0.85 -> 1.0)
      const revealT = clamp(p / 0.85, 0, 1);

      if (wordmarkRef.current) {
        const xPct = 4 - revealT * 10; // 4% -> -6%
        const yPct = 22 - revealT * 26; // 22% -> -4%
        const sc = 0.94 + revealT * 0.1; // 0.94 -> 1.04
        const wordOpacity = 0.35 + revealT * 0.65; // 0.35 -> 1.0
        wordmarkRef.current.style.transform = `translate3d(${xPct}%, ${yPct}%, 0) scale(${sc})`;
        wordmarkRef.current.style.opacity = String(wordOpacity);
      }

      if (cameraRef.current) {
        const yPct = 34 - revealT * 34; // 34% -> 0%
        const sc = 0.9 + revealT * 0.12; // 0.9 -> 1.02
        cameraRef.current.style.transform = `translate3d(0, ${yPct}%, 0) scale(${sc})`;
      }
    };

    const tick = () => {
      targetP = computeTarget();
      const diff = targetP - currentP;
      if (Math.abs(diff) < 0.0005) {
        currentP = targetP;
        applyChoreography(currentP);
        rafId = 0;
        return;
      }
      currentP += diff * 0.12;
      applyChoreography(currentP);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      targetP = computeTarget();
      if (rafId === 0) {
        rafId = requestAnimationFrame(tick);
      }
    };

    // Snap immediately on initial mount so reloads mid-page match scroll position
    currentP = computeTarget();
    targetP = currentP;
    applyChoreography(currentP);

    window.addEventListener("scroll", startLoop, { passive: true });
    window.addEventListener("resize", startLoop, { passive: true });
    return () => {
      window.removeEventListener("scroll", startLoop);
      window.removeEventListener("resize", startLoop);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [reducedMotion]);

  const handleJumpToGallery = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById("archive-gallery");
    if (target) {
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  if (reducedMotion) {
    return (
      <section
        ref={sectionRef}
        aria-label="Nikon D3000 Editorial Camera Showcase"
        className="relative w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-paper)]"
      >
        <div className="mx-auto grid max-w-[1440px] grid-cols-1 border-b border-[var(--border-hairline)] md:grid-cols-12">
          <div className="flex flex-col justify-between border-b border-[var(--border-hairline)] px-4 py-10 md:col-span-4 md:border-b-0 md:border-r md:px-10 md:py-12">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)]">
                Monograph No. 01 · DX Format
              </p>
              <h1 className="mt-4 font-serif text-4xl font-normal leading-[1.04] tracking-[-0.02em] text-[var(--ink-primary)] sm:text-5xl">
                Light, Grain &amp;
                <br />
                Optical Glass
              </h1>
            </div>
            <div className="mt-8">
              <a
                href="#archive-gallery"
                onClick={handleJumpToGallery}
                className="inline-block font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-primary)] underline decoration-[var(--border-hairline)] underline-offset-4 hover:opacity-70"
              >
                [Our Gallery]
              </a>
            </div>
          </div>

          <div className="relative flex items-center justify-center border-b border-[var(--border-hairline)] px-6 py-10 md:col-span-4 md:border-b-0 md:border-r">
            <div className="relative w-full max-w-[230px]">
              <div
                aria-hidden="true"
                className="absolute inset-0 -rotate-3 border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
              />
              <div className="relative border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5">
                <div className="aspect-square w-full overflow-hidden border border-[var(--border-hairline)] bg-[#F2EFE6]">
                  <img
                    src="/images/nikon-d3000-card.png"
                    alt="Nikon D3000 DSLR top mode dial and kit lens"
                    loading="eager"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
              <div className="pointer-events-none absolute -bottom-5 -right-5 z-10">
                <DarkroomSealBadge />
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between px-4 py-10 md:col-span-4 md:px-10 md:py-12">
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
            <p className="mt-6 max-w-sm text-sm leading-relaxed text-[var(--ink-muted)]">
              Captured on a 10.2 MP Nikon D3000 CCD sensor and stored in the local
              Raspberry Pi 4 vault ({vaultOnline ? "online" : "standby"}).
            </p>
          </div>
        </div>

        <div className="relative mx-auto max-w-[1440px] px-4 py-10 md:px-10">
          <div className="relative flex min-h-[280px] items-center justify-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex select-none items-center justify-center"
            >
              <p className="whitespace-nowrap text-[14vw] font-bold uppercase leading-[0.86] tracking-[-0.055em] text-[var(--ink-primary)] xl:text-[184px]">
                NIKON D3000
              </p>
            </div>
            <img
              src="/images/nikon-d3000-hero.png"
              alt="Nikon D3000 DSLR camera body with 18-55mm DX VR lens"
              loading="eager"
              decoding="async"
              style={{
                filter: "drop-shadow(0 28px 40px rgba(0, 0, 0, 0.30))",
              }}
              className="relative z-10 h-auto w-[280px] max-w-[78vw] object-contain sm:w-[400px] lg:w-[480px]"
            />
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-muted)] sm:text-[11px]">
            <span>10.2 MP CCD SENSOR · F-MOUNT</span>
            <span>LOCAL PI 4 ARCHIVE · RAW + JPEG</span>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      ref={sectionRef}
      aria-label="Nikon D3000 Scroll-Scrubbed Camera Showcase"
      className="relative h-[175vh] w-full border-b border-[var(--border-hairline)] bg-[var(--bg-paper)] md:h-[210vh]"
    >
      <div className="sticky top-14 flex h-[calc(100vh-3.5rem)] w-full flex-col justify-between overflow-hidden">
        {/* Continuous 3-Column Architectural Hairline Grid */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 mx-auto hidden max-w-[1440px] grid-cols-12 px-4 md:grid md:px-10"
        >
          <div className="col-span-4 border-r border-[var(--border-hairline)]" />
          <div className="col-span-4 border-r border-[var(--border-hairline)]" />
          <div className="col-span-4" />
        </div>

        {/* Layer A: Top Editorial Row */}
        <div
          ref={topRowRef}
          className="relative z-20 mx-auto grid w-full max-w-[1440px] grid-cols-1 border-b border-[var(--border-hairline)] will-change-transform md:grid-cols-12"
        >
          {/* Left Column: Serif Headline + Jump Link */}
          <div className="flex flex-col justify-between border-b border-[var(--border-hairline)] px-4 py-6 sm:py-8 md:col-span-4 md:border-b-0 md:px-10 md:py-10">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)]">
                Monograph No. 01 · DX Format
              </p>
              <h1 className="mt-3 font-serif text-3xl font-normal leading-[1.04] tracking-[-0.02em] text-[var(--ink-primary)] sm:text-4xl lg:text-[50px]">
                Light, Grain &amp;
                <br />
                Optical Glass
              </h1>
            </div>

            <div className="mt-5 md:mt-8">
              <a
                href="#archive-gallery"
                onClick={handleJumpToGallery}
                className="inline-block font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-primary)] underline decoration-[var(--border-hairline)] underline-offset-4 transition-opacity hover:opacity-70"
              >
                [Our Gallery]
              </a>
            </div>
          </div>

          {/* Center Column: Tilted Layered Square Paper Card + Seal Badge */}
          <div className="relative flex items-center justify-center border-b border-[var(--border-hairline)] px-6 py-6 sm:py-8 md:col-span-4 md:border-b-0 md:px-8 md:py-10">
            <div className="relative w-full max-w-[170px] sm:max-w-[205px] lg:max-w-[225px]">
              <div
                ref={tiltedCardRef}
                aria-hidden="true"
                style={{ transform: "rotate(-3deg)" }}
                className="absolute inset-0 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] will-change-transform"
              />
              <div className="relative rotate-0 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2">
                <div className="aspect-square w-full overflow-hidden border border-[var(--border-hairline)] bg-[#F2EFE6]">
                  <img
                    src="/images/nikon-d3000-card.png"
                    alt="Nikon D3000 DSLR top mode dial and kit lens"
                    loading="eager"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  <span>DX 18-55MM VR</span>
                  <span>PLATE 00</span>
                </div>
              </div>

              <div className="pointer-events-none absolute -bottom-5 -right-5 z-10">
                <DarkroomSealBadge />
              </div>
            </div>
          </div>

          {/* Right Column: Dynamic Vault Counter & Telemetry Copy */}
          <div className="hidden flex-col justify-between px-4 py-6 sm:flex md:col-span-4 md:px-10 md:py-10">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)]">
                Vault Telemetry
              </p>
              <div className="mt-2.5 flex items-baseline gap-3">
                <span className="text-3xl font-semibold tracking-[-0.03em] text-[var(--ink-primary)] sm:text-4xl lg:text-5xl">
                  {totalPhotos}+
                </span>
                <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Archived Plates
                </span>
              </div>
            </div>

            <p className="mt-4 max-w-sm text-xs leading-relaxed text-[var(--ink-muted)] lg:text-sm">
              Every frame in this monograph is captured on a 10.2 MP Nikon D3000
              CCD sensor, ingested as raw negatives and full-resolution JPEGs
              into the local Raspberry Pi 4 vault (
              {vaultOnline ? "online" : "standby"}).
            </p>
          </div>
        </div>

        {/* Layers B & C: Full-Stage Layered Camera Reveal */}
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-4 md:px-10">
          {/* Layer B: Giant Background Display Wordmark */}
          <div
            ref={wordmarkRef}
            aria-hidden="true"
            style={{
              transform: "translate3d(4%, 22%, 0) scale(0.94)",
              opacity: 0.35,
            }}
            className="pointer-events-none absolute inset-0 flex select-none items-center justify-center overflow-hidden will-change-transform"
          >
            <p className="whitespace-nowrap text-[14.2vw] font-bold uppercase leading-[0.86] tracking-[-0.055em] text-[var(--ink-primary)] xl:text-[188px]">
              NIKON D3000
            </p>
          </div>

          {/* Layer C: Foreground Front-Facing Nikon D3000 Cutout */}
          <div
            ref={cameraRef}
            style={{
              transform: "translate3d(0, 34%, 0) scale(0.9)",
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
              className="h-auto w-[270px] max-w-[78vw] object-contain sm:w-[390px] lg:w-[500px]"
            />
          </div>
        </div>

        {/* Bottom Edge Spec Bar */}
        <div className="relative z-20 mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-4 font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--ink-muted)] sm:text-[11px] md:px-10">
          <span>10.2 MP CCD SENSOR · F-MOUNT</span>
          <span className="hidden sm:inline">SCROLL TO REVEAL · ARCHIVE</span>
          <span>LOCAL PI 4 ARCHIVE · RAW + JPEG</span>
        </div>
      </div>
    </section>
  );
}
