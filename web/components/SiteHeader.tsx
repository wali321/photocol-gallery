"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type HeaderActivePage = "archive" | "featured" | "private";

interface SiteHeaderProps {
  activePage: HeaderActivePage;
  totalPlates?: number;
  statusText?: string;
  quickAlbums?: string[];
  activeAlbum?: string;
  onQuickAlbumSelect?: (album: string) => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onOpenUpload?: () => void;
  privateUnlocked?: boolean;
  onLockPrivate?: () => void;
}

export function SiteHeader({
  activePage,
  totalPlates,
  statusText,
  quickAlbums,
  activeAlbum,
  onQuickAlbumSelect,
  theme,
  onToggleTheme,
  isFullscreen,
  onToggleFullscreen,
  onOpenUpload,
  privateUnlocked = false,
  onLockPrivate,
}: SiteHeaderProps) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const menuWrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!optionsOpen) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        menuWrapperRef.current &&
        !menuWrapperRef.current.contains(e.target as Node)
      ) {
        setOptionsOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOptionsOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [optionsOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-paper-translucent)] pt-[env(safe-area-inset-top)] backdrop-blur-xs">
      <div className="archival-container flex min-h-[var(--header-height)] items-center justify-between gap-2 py-2 sm:gap-4 sm:py-2.5">
        {/* Left: Brand + Primary Monograph Links + Desktop Quick Albums */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3 lg:gap-4">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2 transition-opacity hover:opacity-75"
          >
            <span className="truncate text-xs font-medium tracking-[0.14em] text-[var(--ink-primary)] sm:tracking-[0.16em] tv:text-sm">
              MONOGRAPH 01
            </span>
            <span className="hidden font-mono text-[11px] text-[var(--ink-muted)] xl:inline tv:text-xs">
              / NIKON D3000
            </span>
          </Link>

          <nav
            aria-label="Primary sections"
            className="flex items-center gap-1 border-l border-[var(--border-hairline)] pl-2.5 font-mono text-[10px] uppercase tracking-[0.1em] sm:gap-1.5 sm:pl-3 tv:text-xs"
          >
            <Link
              href="/"
              className={`inline-flex min-h-[34px] items-center px-2 py-1 transition-colors tv:px-2.5 ${
                activePage === "archive"
                  ? "bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Archive
            </Link>
            <Link
              href="/featured"
              className={`inline-flex min-h-[34px] items-center px-2 py-1 transition-colors tv:px-2.5 ${
                activePage === "featured"
                  ? "bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Featured
            </Link>
            {activePage === "private" && (
              <span className="inline-flex min-h-[34px] items-center bg-[var(--ink-primary)] px-2 py-1 text-[var(--bg-paper)] tv:px-2.5">
                Private
              </span>
            )}
          </nav>

          {activePage === "archive" &&
            quickAlbums &&
            quickAlbums.length > 0 &&
            onQuickAlbumSelect && (
              <nav
                aria-label="Quick album filters"
                className="hidden items-center gap-1.5 border-l border-[var(--border-hairline)] pl-4 lg:flex"
              >
                {quickAlbums.map((alb) => {
                  const selected =
                    activeAlbum?.toLowerCase() === alb.toLowerCase();
                  return (
                    <button
                      key={alb}
                      type="button"
                      onClick={() => onQuickAlbumSelect(alb)}
                      className={`cursor-pointer px-2 py-1 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors tv:px-2.5 tv:text-xs ${
                        selected
                          ? "bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                          : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {alb}
                    </button>
                  );
                })}
              </nav>
            )}
        </div>

        {/* Right: Telemetry, Upload Trigger, Lock (when Private unlocked), and Options Menu */}
        <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] sm:gap-2.5 tv:gap-3 tv:text-xs">
          {statusText && (
            <span aria-live="polite" className="hidden 2xl:inline">
              {statusText}
            </span>
          )}
          {typeof totalPlates === "number" && (
            <span className="hidden md:inline">{totalPlates} PLATES</span>
          )}

          {activePage === "private" && privateUnlocked && onLockPrivate && (
            <button
              type="button"
              onClick={onLockPrivate}
              className="min-h-[36px] cursor-pointer border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-2.5 py-1 text-[var(--bg-paper)] transition-opacity hover:opacity-85 sm:min-h-[34px]"
            >
              Lock Vault
            </button>
          )}

          {onOpenUpload && (
            <button
              type="button"
              onClick={onOpenUpload}
              className="hidden min-h-[36px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] sm:inline-flex sm:min-h-[34px] sm:items-center"
            >
              Upload
              <span className="hidden lg:inline"> [U]</span>
            </button>
          )}

          <div ref={menuWrapperRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={optionsOpen}
              onClick={() => setOptionsOpen((prev) => !prev)}
              className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 border px-2.5 py-1 transition-colors sm:min-h-[34px] ${
                optionsOpen
                  ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-paper)]"
                  : "border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-[var(--ink-primary)]"
              }`}
            >
              <span>Options</span>
              <span aria-hidden="true" className="text-[9px]">
                {optionsOpen ? "▴" : "▾"}
              </span>
            </button>

            {optionsOpen && (
              <div
                role="menu"
                aria-label="Monograph options"
                className="absolute right-0 top-[calc(100%+0.4rem)] z-50 w-60 border border-[var(--ink-primary)] bg-[var(--bg-paper)] p-1.5 text-[var(--ink-primary)] tv:w-72"
              >
                <div className="border-b border-[var(--border-hairline)] px-2.5 py-1.5 text-[9px] uppercase tracking-[0.18em] text-[var(--ink-muted)]">
                  Sections &amp; Vault
                </div>

                <Link
                  role="menuitem"
                  href="/featured"
                  onClick={() => setOptionsOpen(false)}
                  className={`mt-1 flex min-h-[40px] items-center justify-between px-2.5 py-2 text-[11px] uppercase tracking-[0.1em] transition-colors ${
                    activePage === "featured"
                      ? "bg-[var(--bg-elevated)] font-medium"
                      : "hover:bg-[var(--bg-elevated)]"
                  }`}
                >
                  <span>Featured Showcase</span>
                  <span className="text-[9px] text-[var(--ink-muted)]">
                    ORIG RATIO
                  </span>
                </Link>

                <Link
                  role="menuitem"
                  href="/private"
                  onClick={() => setOptionsOpen(false)}
                  className={`flex min-h-[40px] items-center justify-between px-2.5 py-2 text-[11px] uppercase tracking-[0.1em] transition-colors ${
                    activePage === "private"
                      ? "bg-[var(--bg-elevated)] font-medium"
                      : "hover:bg-[var(--bg-elevated)]"
                  }`}
                >
                  <span>Private Gallery</span>
                  <span className="text-[9px] text-[var(--ink-muted)]">
                    {privateUnlocked ? "UNLOCKED" : "PASSWORD"}
                  </span>
                </Link>

                {onOpenUpload && (
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setOptionsOpen(false);
                      onOpenUpload();
                    }}
                    className="flex min-h-[40px] w-full cursor-pointer items-center justify-between px-2.5 py-2 text-left text-[11px] uppercase tracking-[0.1em] transition-colors hover:bg-[var(--bg-elevated)]"
                  >
                    <span>Upload Plates</span>
                    <span className="text-[9px] text-[var(--ink-muted)]">[U]</span>
                  </button>
                )}

                <div className="my-1 border-t border-[var(--border-hairline)]" />

                <button
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    onToggleTheme();
                    setOptionsOpen(false);
                  }}
                  className="flex min-h-[40px] w-full cursor-pointer items-center justify-between px-2.5 py-2 text-left text-[11px] uppercase tracking-[0.1em] transition-colors hover:bg-[var(--bg-elevated)]"
                >
                  <span>
                    {theme === "dark" ? "Daylight Paper" : "Darkroom Mode"}
                  </span>
                  <span className="text-[9px] text-[var(--ink-muted)]">[T]</span>
                </button>

                <button
                  role="menuitem"
                  type="button"
                  onClick={() => {
                    onToggleFullscreen();
                    setOptionsOpen(false);
                  }}
                  className="flex min-h-[40px] w-full cursor-pointer items-center justify-between px-2.5 py-2 text-left text-[11px] uppercase tracking-[0.1em] transition-colors hover:bg-[var(--bg-elevated)]"
                >
                  <span>{isFullscreen ? "Exit Fullscreen" : "Fullscreen"}</span>
                  <span className="text-[9px] text-[var(--ink-muted)]">[F]</span>
                </button>

                {activePage === "private" && privateUnlocked && onLockPrivate && (
                  <>
                    <div className="my-1 border-t border-[var(--border-hairline)]" />
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setOptionsOpen(false);
                        onLockPrivate();
                      }}
                      className="flex min-h-[40px] w-full cursor-pointer items-center justify-between px-2.5 py-2 text-left text-[11px] uppercase tracking-[0.1em] transition-colors hover:bg-[var(--bg-elevated)]"
                      style={{ color: "var(--accent-safelight)" }}
                    >
                      <span>Lock Private Vault</span>
                      <span className="text-[9px]">EXIT</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
