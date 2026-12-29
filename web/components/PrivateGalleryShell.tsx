"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BatchActionBar } from "@/components/BatchActionBar";
import { InteractiveGallery } from "@/components/InteractiveGallery";
import { PinchZoomLightbox } from "@/components/PinchZoomLightbox";
import { ScrollProgressBar } from "@/components/ScrollProgressBar";
import { ShareLinkToast } from "@/components/ShareLinkToast";
import { SiteHeader } from "@/components/SiteHeader";
import { UploadDrawer } from "@/components/UploadDrawer";
import {
  batchDeletePhotos,
  batchDownloadPhotos,
  batchUpdatePhotos,
  deletePhoto,
  downloadAlbumZip,
  fetchHealth,
  fetchPhotos,
  fetchPrivateStatus,
  isForcedMockMode,
  lockPrivateGallery,
  unlockPrivateGallery,
  updatePhoto,
} from "@/lib/media-client";
import type { HealthStatus, Photo } from "@/types/photo";

type ThemeMode = "light" | "dark";

export function PrivateGalleryShell() {
  const forcedMock = isForcedMockMode();

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [isMockBackend, setIsMockBackend] = useState(forcedMock);
  const [passwordInput, setPasswordInput] = useState("");
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [albums, setAlbums] = useState<string[]>([]);
  const [lenses, setLenses] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatus>({
    status: forcedMock ? "mock" : "ok",
    vault_online: true,
    total_photos: 0,
  });

  const [activeAlbum, setActiveAlbum] = useState<string>("All");
  const [activeLens, setActiveLens] = useState<string>("All");
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<Photo | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [shareAlbumTarget, setShareAlbumTarget] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const lastSelectedIdRef = useRef<string | null>(null);
  const filterSeqRef = useRef(0);

  useEffect(() => {
    const current =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setTheme(current);
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("photocol-theme", next);
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    lastSelectedIdRef.current = null;
  }, []);

  const selectAllVisible = useCallback(() => {
    setSelectionMode(true);
    setSelectedIds(new Set(photos.map((p) => p.id)));
  }, [photos]);

  const toggleSelectionMode = useCallback(() => {
    setSelectionMode((prev) => {
      if (prev) {
        setSelectedIds(new Set());
        lastSelectedIdRef.current = null;
        return false;
      }
      return true;
    });
  }, []);

  const handleToggleSelect = useCallback(
    (photoId: string, shiftKey: boolean) => {
      setSelectionMode(true);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (shiftKey && lastSelectedIdRef.current) {
          const orderedIds = photos.map((p) => p.id);
          const startIdx = orderedIds.indexOf(lastSelectedIdRef.current);
          const endIdx = orderedIds.indexOf(photoId);
          if (startIdx !== -1 && endIdx !== -1) {
            const [lo, hi] =
              startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
            for (let i = lo; i <= hi; i++) {
              next.add(orderedIds[i]);
            }
            lastSelectedIdRef.current = photoId;
            return next;
          }
        }

        if (next.has(photoId)) {
          next.delete(photoId);
        } else {
          next.add(photoId);
        }
        lastSelectedIdRef.current = photoId;
        return next;
      });
    },
    [photos]
  );

  const resetVaultStateLocked = useCallback(() => {
    setUnlocked(false);
    setPhotos([]);
    setAlbums([]);
    setLenses([]);
    setNextCursor(null);
    setSelectedPhoto(null);
    setUploadOpen(false);
    clearSelection();
  }, [clearSelection]);

  const loadPrivateArchive = useCallback(
    async (albumOverride?: string, lensOverride?: string) => {
      const targetAlbum = albumOverride ?? activeAlbum;
      const targetLens = lensOverride ?? activeLens;
      try {
        const [healthRes, photosRes] = await Promise.all([
          fetchHealth(),
          fetchPhotos({
            visibility: "private",
            album: targetAlbum === "All" ? undefined : targetAlbum,
            lens: targetLens === "All" ? undefined : targetLens,
            limit: 36,
          }),
        ]);
        setHealth(healthRes);
        setPhotos(photosRes.photos);
        setAlbums(photosRes.albums);
        setLenses(photosRes.lenses);
        setNextCursor(photosRes.nextCursor);
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : "";
        if (msg.includes("locked")) {
          resetVaultStateLocked();
        }
      }
    },
    [activeAlbum, activeLens, resetVaultStateLocked]
  );

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const [statusRes, healthRes] = await Promise.all([
        fetchPrivateStatus(),
        fetchHealth(),
      ]);
      if (cancelled) return;
      setHealth(healthRes);
      setIsMockBackend(forcedMock || statusRes.isMock || healthRes.status === "mock");
      if (statusRes.unlocked) {
        setUnlocked(true);
        await loadPrivateArchive("All", "All");
      }
      if (!cancelled) {
        setCheckingAuth(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (unlockBusy) return;
    setUnlockError(null);
    setUnlockBusy(true);
    try {
      await unlockPrivateGallery(passwordInput);
      setPasswordInput("");
      setUnlocked(true);
      setActiveAlbum("All");
      setActiveLens("All");
      await loadPrivateArchive("All", "All");
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : "Invalid private gallery password"
      );
    } finally {
      setUnlockBusy(false);
    }
  };

  const handleLock = useCallback(async () => {
    await lockPrivateGallery();
    resetVaultStateLocked();
  }, [resetVaultStateLocked]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT")
      );

      if (
        e.key === "Escape" &&
        unlocked &&
        !selectedPhoto &&
        !uploadOpen &&
        (selectionMode || selectedIds.size > 0)
      ) {
        if (isTyping) return;
        e.preventDefault();
        clearSelection();
        return;
      }

      if (isTyping) return;

      if (
        (e.metaKey || e.ctrlKey) &&
        (e.key === "a" || e.key === "A") &&
        unlocked &&
        selectionMode &&
        !selectedPhoto &&
        !uploadOpen
      ) {
        e.preventDefault();
        selectAllVisible();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if ((e.key === "t" || e.key === "T") && !selectedPhoto) {
        e.preventDefault();
        toggleTheme();
        return;
      }

      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (!unlocked || selectedPhoto || uploadOpen) return;

      if (e.key === "u" || e.key === "U") {
        e.preventDefault();
        setUploadOpen(true);
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        toggleSelectionMode();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    unlocked,
    selectedPhoto,
    uploadOpen,
    selectionMode,
    selectedIds.size,
    toggleTheme,
    toggleFullscreen,
    toggleSelectionMode,
    clearSelection,
    selectAllVisible,
  ]);

  const applyFilter = useCallback(
    async (album: string, lens: string) => {
      const seq = ++filterSeqRef.current;
      try {
        const res = await fetchPhotos({
          visibility: "private",
          album: album === "All" ? undefined : album,
          lens: lens === "All" ? undefined : lens,
          limit: 36,
        });
        if (seq !== filterSeqRef.current) return;
        setPhotos(res.photos);
        setNextCursor(res.nextCursor);
        if (res.albums.length > 0) setAlbums(res.albums);
        if (res.lenses.length > 0) setLenses(res.lenses);
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : "";
        if (msg.includes("locked")) {
          resetVaultStateLocked();
        }
      }
    },
    [resetVaultStateLocked]
  );

  const handleAlbumChange = useCallback(
    (album: string) => {
      setActiveAlbum(album);
      void applyFilter(album, activeLens);
    },
    [activeLens, applyFilter]
  );

  const handleLensChange = useCallback(
    (lens: string) => {
      setActiveLens(lens);
      void applyFilter(activeAlbum, lens);
    },
    [activeAlbum, applyFilter]
  );

  const handleLoadMore = useCallback(async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchPhotos({
        visibility: "private",
        cursor: nextCursor,
        album: activeAlbum === "All" ? undefined : activeAlbum,
        lens: activeLens === "All" ? undefined : activeLens,
        limit: 36,
      });
      setPhotos((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const added = res.photos.filter((p) => !seen.has(p.id));
        return [...prev, ...added];
      });
      setNextCursor(res.nextCursor);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      if (msg.includes("locked")) {
        resetVaultStateLocked();
      }
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, activeAlbum, activeLens, resetVaultStateLocked]);

  const handleTogglePrivate = useCallback(
    async (photo: Photo, pin: string) => {
      await updatePhoto(photo.id, { private: !photo.private }, pin);
      setSelectedPhoto(null);
      await loadPrivateArchive();
    },
    [loadPrivateArchive]
  );

  const handleDeletePhoto = useCallback(
    async (photo: Photo, pin: string) => {
      await deletePhoto(photo.id, pin);
      setSelectedPhoto(null);
      await loadPrivateArchive();
    },
    [loadPrivateArchive]
  );

  const handleBatchMoveToAlbum = useCallback(
    async (album: string, pin: string) => {
      const ids = Array.from(selectedIds);
      await batchUpdatePhotos(ids, { album }, pin);
      clearSelection();
      await loadPrivateArchive();
    },
    [selectedIds, clearSelection, loadPrivateArchive]
  );

  const handleBatchSetPrivate = useCallback(
    async (isPrivate: boolean, pin: string) => {
      const ids = Array.from(selectedIds);
      await batchUpdatePhotos(ids, { private: isPrivate }, pin);
      clearSelection();
      await loadPrivateArchive();
    },
    [selectedIds, clearSelection, loadPrivateArchive]
  );

  const handleBatchDownloadZip = useCallback(async () => {
    const ids = Array.from(selectedIds);
    const blob = await batchDownloadPhotos(ids);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "photocol-private-selection.zip";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }, [selectedIds]);

  const handleBatchDelete = useCallback(
    async (pin: string) => {
      const ids = Array.from(selectedIds);
      await batchDeletePhotos(ids, pin);
      clearSelection();
      await loadPrivateArchive();
    },
    [selectedIds, clearSelection, loadPrivateArchive]
  );

  const statusText = useMemo(() => {
    if (isMockBackend) return "LOCAL PREVIEW";
    return unlocked ? "PRIVATE VAULT UNLOCKED" : "PRIVATE VAULT LOCKED";
  }, [isMockBackend, unlocked]);

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--ink-primary)]">
      <ScrollProgressBar />

      <SiteHeader
        activePage="private"
        totalPlates={unlocked ? photos.length : undefined}
        statusText={statusText}
        theme={theme}
        onToggleTheme={toggleTheme}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onOpenUpload={unlocked ? () => setUploadOpen(true) : undefined}
        privateUnlocked={unlocked}
        onLockPrivate={() => void handleLock()}
      />

      <main>
        {checkingAuth ? (
          <section className="archival-container flex min-h-[calc(100dvh-var(--header-height)-5rem)] items-center justify-center py-12">
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-[var(--ink-muted)]">
              Verifying Private Vault Session…
            </p>
          </section>
        ) : !unlocked ? (
          <section className="archival-container flex min-h-[calc(100dvh-var(--header-height)-5rem)] items-center justify-center py-12">
            <div className="w-full max-w-md border border-[var(--ink-primary)] bg-[var(--bg-elevated)] p-6 sm:p-8 tv:max-w-lg tv:p-10">
              <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)] tv:text-xs">
                Private Vault · Password Required
              </p>
              <h1 className="mt-2 font-serif text-3xl font-normal tracking-[-0.02em] text-[var(--ink-primary)] tv:text-4xl">
                Private Gallery
              </h1>
              <p className="mt-2 text-xs leading-relaxed text-[var(--ink-muted)] sm:text-sm">
                Plates stored in the private vault are excluded from the public
                archive, featured exhibition, and HTTP edge caches.
              </p>

              <form onSubmit={handleUnlockSubmit} className="mt-6 space-y-4">
                <div>
                  <label
                    htmlFor="private-vault-password"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]"
                  >
                    Vault Password
                  </label>
                  <input
                    id="private-vault-password"
                    type="password"
                    autoFocus
                    value={passwordInput}
                    disabled={unlockBusy}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter password"
                    className="mt-1.5 min-h-[44px] w-full border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-3 py-2 font-mono text-base tracking-[0.14em] text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none sm:text-sm"
                  />
                </div>

                {unlockError && (
                  <p
                    role="alert"
                    className="border px-3 py-2 font-mono text-[11px]"
                    style={{
                      borderColor: "var(--accent-safelight)",
                      color: "var(--accent-safelight)",
                    }}
                  >
                    {unlockError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={unlockBusy || !passwordInput.trim()}
                  className="min-h-[44px] w-full cursor-pointer border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--bg-paper)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {unlockBusy ? "Verifying…" : "Unlock Vault"}
                </button>
              </form>

              {isMockBackend && (
                <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  Mock preview password: 1234
                </p>
              )}

              <div className="mt-6 border-t border-[var(--border-hairline)] pt-4">
                <Link
                  href="/"
                  className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)] underline hover:text-[var(--ink-primary)]"
                >
                  ← Return to Public Archive
                </Link>
              </div>
            </div>
          </section>
        ) : (
          <div className="py-8 sm:py-10">
            <div className="archival-container mb-8 flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--ink-muted)] tv:text-xs">
                  Authenticated Session · Non-Cached Private Storage
                </p>
                <h1 className="mt-2 font-serif text-[clamp(1.85rem,4vw,3rem)] font-normal leading-[1.06] tracking-[-0.02em] text-[var(--ink-primary)]">
                  Private Archive
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] tv:text-xs">
                <span className="border border-[var(--border-hairline)] px-3 py-1.5 text-[var(--ink-muted)]">
                  {photos.length} PRIVATE PLATES
                </span>
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="min-h-[36px] cursor-pointer border border-[var(--border-hairline)] px-3 py-1.5 text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] sm:min-h-[34px]"
                >
                  Upload Private [U]
                </button>
                <button
                  type="button"
                  onClick={() => void handleLock()}
                  className="min-h-[36px] cursor-pointer border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-3 py-1.5 text-[var(--bg-paper)] transition-opacity hover:opacity-85 sm:min-h-[34px]"
                >
                  Lock Vault
                </button>
              </div>
            </div>

            {photos.length === 0 && activeAlbum === "All" && activeLens === "All" ? (
              <div className="archival-container">
                <div className="border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-6 py-14 text-center">
                  <p className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                    Private Vault is Empty
                  </p>
                  <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ink-muted)]">
                    Upload new frames directly as private, or select any plate
                    in the public archive and choose Make Private.
                  </p>
                </div>
              </div>
            ) : (
              <InteractiveGallery
                photos={photos}
                albums={albums}
                lenses={lenses}
                activeAlbum={activeAlbum}
                activeLens={activeLens}
                selectionMode={selectionMode}
                selectedIds={selectedIds}
                isMockMode={isMockBackend}
                onAlbumChange={handleAlbumChange}
                onLensChange={handleLensChange}
                onToggleSelectionMode={toggleSelectionMode}
                onToggleSelect={handleToggleSelect}
                onSelectPhoto={setSelectedPhoto}
                onDownloadAlbum={(album) => downloadAlbumZip(album, "private")}
                onShareAlbum={(album) => setShareAlbumTarget(album)}
                hasMore={Boolean(nextCursor)}
                loadingMore={loadingMore}
                onLoadMore={handleLoadMore}
              />
            )}
          </div>
        )}
      </main>

      <footer className="archival-container flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] font-mono text-[10px] tracking-[0.04em] text-[var(--ink-muted)] sm:text-[11px] tv:text-xs">
        <span>LIGHT &amp; GRAIN · PRIVATE VAULT</span>
        <Link href="/" className="underline hover:text-[var(--ink-primary)]">
          ← RETURN TO PUBLIC ARCHIVE
        </Link>
      </footer>

      {unlocked && (
        <>
          <BatchActionBar
            selectedCount={selectedIds.size}
            totalVisible={photos.length}
            albums={albums}
            isMockMode={isMockBackend}
            isPrivateView={true}
            onSelectAll={selectAllVisible}
            onClearSelection={clearSelection}
            onMoveToAlbum={handleBatchMoveToAlbum}
            onSetFeatured={async () => {}}
            onSetPrivate={handleBatchSetPrivate}
            onDownloadZip={handleBatchDownloadZip}
            onDeleteSelected={handleBatchDelete}
          />

          <ShareLinkToast
            album={shareAlbumTarget}
            visibility="private"
            onClose={() => setShareAlbumTarget(null)}
          />

          <UploadDrawer
            open={uploadOpen}
            albums={albums}
            isMockMode={isMockBackend}
            defaultPrivate={true}
            onClose={() => setUploadOpen(false)}
            onUploadComplete={() => loadPrivateArchive()}
          />

          <PinchZoomLightbox
            photo={selectedPhoto}
            photos={photos}
            vaultOnline={health.vault_online}
            isMockMode={isMockBackend}
            onClose={() => setSelectedPhoto(null)}
            onNavigate={setSelectedPhoto}
            onTogglePrivate={handleTogglePrivate}
            onDeletePhoto={handleDeletePhoto}
          />
        </>
      )}
    </div>
  );
}
