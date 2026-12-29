"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getStoredUploadPin, setStoredUploadPin } from "@/lib/media-client";

interface BatchActionBarProps {
  selectedCount: number;
  totalVisible: number;
  albums: string[];
  isMockMode: boolean;
  isPrivateView?: boolean;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onMoveToAlbum: (album: string, pin: string) => Promise<void>;
  onSetFeatured: (featured: boolean, pin: string) => Promise<void>;
  onSetPrivate?: (isPrivate: boolean, pin: string) => Promise<void>;
  onDownloadZip: () => Promise<void>;
  onDeleteSelected: (pin: string) => Promise<void>;
}

type PendingPinAction =
  | { type: "move"; album: string }
  | { type: "feature"; featured: boolean }
  | { type: "private"; isPrivate: boolean }
  | { type: "delete" };

const DOCK_EASE = [0.16, 1, 0.3, 1] as const;

export function BatchActionBar({
  selectedCount,
  totalVisible,
  albums,
  isMockMode,
  isPrivateView = false,
  onSelectAll,
  onClearSelection,
  onMoveToAlbum,
  onSetFeatured,
  onSetPrivate,
  onDownloadZip,
  onDeleteSelected,
}: BatchActionBarProps) {
  const [targetAlbum, setTargetAlbum] = useState("Archive");
  const [customAlbum, setCustomAlbum] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [pinInput, setPinInput] = useState("");
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingPinAction | null>(
    null
  );

  const albumOptions = useMemo(() => {
    const base = new Set(["Archive", "Featured", ...albums]);
    return Array.from(base).filter((a) => a.toLowerCase() !== "all");
  }, [albums]);

  useEffect(() => {
    if (selectedCount === 0) {
      setConfirmDelete(false);
      setShowPinPrompt(false);
      setPendingAction(null);
      setErrorMsg(null);
    } else {
      setPinInput(getStoredUploadPin());
    }
  }, [selectedCount]);

  useEffect(() => {
    setConfirmDelete(false);
  }, [selectedCount]);

  const resolvedAlbum =
    targetAlbum === "__custom__"
      ? customAlbum.trim() || "Archive"
      : targetAlbum;

  const runPinAction = async (action: PendingPinAction, pinToUse: string) => {
    setErrorMsg(null);
    setBusyAction(action.type);
    try {
      if (action.type === "move") {
        await onMoveToAlbum(action.album, pinToUse);
        if (targetAlbum === "__custom__") {
          setCustomAlbum("");
        }
      } else if (action.type === "feature") {
        await onSetFeatured(action.featured, pinToUse);
      } else if (action.type === "private") {
        if (onSetPrivate) {
          await onSetPrivate(action.isPrivate, pinToUse);
        }
      } else if (action.type === "delete") {
        await onDeleteSelected(pinToUse);
        setConfirmDelete(false);
      }
      setStoredUploadPin(pinToUse);
      setShowPinPrompt(false);
      setPendingAction(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Batch action failed";
      setErrorMsg(msg);
      if (msg.toLowerCase().includes("pin")) {
        setStoredUploadPin("");
        setPinInput("");
        setPendingAction(action);
        setShowPinPrompt(true);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const triggerWithPin = (action: PendingPinAction) => {
    if (busyAction) return;
    const stored = pinInput.trim() || getStoredUploadPin();
    if (!stored) {
      setPendingAction(action);
      setShowPinPrompt(true);
      setErrorMsg(null);
      return;
    }
    void runPinAction(action, stored);
  };

  const handleDeleteClick = () => {
    if (busyAction) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    triggerWithPin({ type: "delete" });
  };

  const handleDownloadClick = async () => {
    if (busyAction) return;
    setErrorMsg(null);
    setBusyAction("download");
    try {
      await onDownloadZip();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "ZIP download failed");
    } finally {
      setBusyAction(null);
    }
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned || !pendingAction) return;
    void runPinAction(pendingAction, cleaned);
  };

  return (
    <AnimatePresence>
      {selectedCount > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 flex justify-center px-3 md:bottom-6 md:px-6">
          <motion.aside
            role="region"
            aria-label="Batch selection actions"
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 28 }}
            transition={{ duration: 0.32, ease: DOCK_EASE }}
            className="pointer-events-auto max-h-[44dvh] w-full max-w-[1160px] overflow-y-auto border border-[var(--ink-primary)] bg-[var(--bg-paper-translucent)] px-3.5 py-3 text-[var(--ink-primary)] backdrop-blur-sm sm:px-4 tv:max-w-[1440px]"
          >
            <div className="flex flex-col gap-2.5 font-mono text-[10px] uppercase tracking-[0.12em] sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 tv:text-xs">
              {/* Left: Selection Counter & Quick Controls */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                <span className="inline-flex min-h-[36px] items-center bg-[var(--ink-primary)] px-2.5 py-1 text-[var(--bg-paper)] sm:min-h-[32px]">
                  {selectedCount} SELECTED
                </span>
                <button
                  type="button"
                  disabled={Boolean(busyAction) || selectedCount >= totalVisible}
                  onClick={onSelectAll}
                  className="min-h-[36px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 hover:border-[var(--ink-primary)] disabled:opacity-40 sm:min-h-[32px]"
                >
                  Select All ({totalVisible})
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={onClearSelection}
                  className="min-h-[36px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--ink-muted)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)] disabled:opacity-40 sm:min-h-[32px]"
                >
                  Clear<span className="hidden sm:inline"> [ESC]</span>
                </button>
              </div>

              {/* Center/Right: Batch Actions */}
              <div className="flex flex-wrap items-center gap-2">
                {!isMockMode && (
                  <>
                    {/* Move to Album */}
                    <div className="flex min-h-[36px] items-center gap-1 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5 sm:min-h-[32px]">
                      <select
                        aria-label="Target album"
                        value={targetAlbum}
                        disabled={Boolean(busyAction)}
                        onChange={(e) => setTargetAlbum(e.target.value)}
                        className="bg-transparent px-2 py-1 text-[10px] uppercase text-[var(--ink-primary)] focus:outline-none tv:text-xs"
                      >
                        {albumOptions.map((alb) => (
                          <option
                            key={alb}
                            value={alb}
                            className="bg-[var(--bg-paper)] text-[var(--ink-primary)]"
                          >
                            {alb}
                          </option>
                        ))}
                        <option
                          value="__custom__"
                          className="bg-[var(--bg-paper)] text-[var(--ink-primary)]"
                        >
                          + New Album
                        </option>
                      </select>

                      {targetAlbum === "__custom__" && (
                        <input
                          type="text"
                          value={customAlbum}
                          disabled={Boolean(busyAction)}
                          onChange={(e) => setCustomAlbum(e.target.value)}
                          placeholder="Album name"
                          className="w-28 border-l border-[var(--border-hairline)] bg-transparent px-2 py-1 text-[10px] normal-case text-[var(--ink-primary)] focus:outline-none tv:text-xs"
                        />
                      )}

                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          triggerWithPin({ type: "move", album: resolvedAlbum })
                        }
                        className="min-h-[30px] cursor-pointer border-l border-[var(--border-hairline)] px-2.5 py-1 hover:bg-[var(--ink-primary)] hover:text-[var(--bg-paper)] disabled:opacity-40"
                      >
                        {busyAction === "move" ? "Moving…" : "Move"}
                      </button>
                    </div>

                    {/* Feature / Unfeature (public only) & Private Vault Move */}
                    {!isPrivateView && (
                      <>
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            triggerWithPin({ type: "feature", featured: true })
                          }
                          className="min-h-[36px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 hover:border-[var(--ink-primary)] disabled:opacity-40 sm:min-h-[32px]"
                        >
                          Feature
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            triggerWithPin({ type: "feature", featured: false })
                          }
                          className="min-h-[36px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 hover:border-[var(--ink-primary)] disabled:opacity-40 sm:min-h-[32px]"
                        >
                          Unfeature
                        </button>
                      </>
                    )}

                    {onSetPrivate && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() =>
                          triggerWithPin({
                            type: "private",
                            isPrivate: !isPrivateView,
                          })
                        }
                        className="min-h-[36px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 hover:border-[var(--ink-primary)] disabled:opacity-40 sm:min-h-[32px]"
                      >
                        {busyAction === "private"
                          ? "Moving…"
                          : isPrivateView
                          ? "Make Public"
                          : "Make Private"}
                      </button>
                    )}
                  </>
                )}

                {/* Download ZIP */}
                {!isMockMode && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleDownloadClick()}
                    className="min-h-[36px] cursor-pointer border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-3 py-1 text-[var(--bg-paper)] transition-opacity hover:opacity-90 disabled:opacity-45 sm:min-h-[32px]"
                  >
                    {busyAction === "download"
                      ? "Streaming ZIP…"
                      : "Download ZIP"}
                  </button>
                )}

                {/* Delete Selected (Safelight Red + 2-Step Confirm) */}
                {!isMockMode && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={handleDeleteClick}
                    style={{
                      borderColor: "var(--accent-safelight)",
                      color: confirmDelete
                        ? "var(--bg-paper)"
                        : "var(--accent-safelight)",
                      backgroundColor: confirmDelete
                        ? "var(--accent-safelight)"
                        : "transparent",
                    }}
                    className="min-h-[36px] cursor-pointer border px-2.5 py-1 transition-colors disabled:opacity-45 sm:min-h-[32px]"
                  >
                    {busyAction === "delete"
                      ? "Deleting…"
                      : confirmDelete
                      ? `Confirm Delete (${selectedCount})`
                      : "Delete"}
                  </button>
                )}
              </div>
            </div>

            {/* Inline PIN Prompt / Error Strip */}
            {(showPinPrompt || errorMsg || isMockMode) && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-2.5 font-mono text-[10px]">
                {showPinPrompt ? (
                  <form
                    onSubmit={handlePinSubmit}
                    className="flex items-center gap-2"
                  >
                    <span className="uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      Enter Vault PIN to authorize:
                    </span>
                    <input
                      type="password"
                      inputMode="numeric"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="PIN"
                      autoFocus
                      className="w-24 border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-2 py-1 text-[11px] tracking-[0.2em] text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={Boolean(busyAction)}
                      className="cursor-pointer border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-2.5 py-1 uppercase tracking-[0.1em] text-[var(--bg-paper)]"
                    >
                      Authorize
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPinPrompt(false);
                        setPendingAction(null);
                      }}
                      className="cursor-pointer border border-[var(--border-hairline)] px-2 py-1 uppercase text-[var(--ink-muted)]"
                    >
                      Cancel
                    </button>
                  </form>
                ) : isMockMode ? (
                  <span className="text-[var(--ink-muted)]">
                    Preview selection mode active (connect Pi backend for ZIP export, album move, and delete).
                  </span>
                ) : (
                  <span />
                )}

                {errorMsg && (
                  <span style={{ color: "var(--accent-safelight)" }}>
                    {errorMsg}
                  </span>
                )}
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
