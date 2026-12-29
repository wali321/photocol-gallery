"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  createAlbumShare,
  getStoredUploadPin,
  revokeAlbumShare,
  setStoredUploadPin,
} from "@/lib/media-client";
import type { PhotoVisibility, ShareLinkResponse } from "@/types/photo";

interface ShareLinkToastProps {
  album: string | null;
  visibility: PhotoVisibility;
  onClose: () => void;
}

const DOCK_EASE = [0.16, 1, 0.3, 1] as const;

export function ShareLinkToast({
  album,
  visibility,
  onClose,
}: ShareLinkToastProps) {
  const [pinInput, setPinInput] = useState("");
  const [needsPin, setNeedsPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shareData, setShareData] = useState<ShareLinkResponse | null>(null);
  const [resolvedUrl, setResolvedUrl] = useState("");
  const [copied, setCopied] = useState(false);

  const copyToClipboard = useCallback(async (url: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      const textarea = document.createElement("textarea");
      textarea.value = url;
      textarea.setAttribute("readonly", "true");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      textarea.remove();
      setCopied(ok);
      return ok;
    } catch {
      setCopied(false);
      return false;
    }
  }, []);

  const generateShare = useCallback(
    async (targetAlbum: string, pinToUse: string) => {
      setBusy(true);
      setErrorMsg(null);
      setCopied(false);
      try {
        const res = await createAlbumShare(targetAlbum, visibility, pinToUse);
        setStoredUploadPin(pinToUse);
        const fullUrl =
          res.shareUrl.startsWith("http://") ||
          res.shareUrl.startsWith("https://")
            ? res.shareUrl
            : `${window.location.origin}${res.shareUrl}`;
        setShareData(res);
        setResolvedUrl(fullUrl);
        setNeedsPin(false);
        await copyToClipboard(fullUrl);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed creating share link";
        setErrorMsg(msg);
        if (msg.toLowerCase().includes("pin")) {
          setStoredUploadPin("");
          setPinInput("");
          setNeedsPin(true);
        }
      } finally {
        setBusy(false);
      }
    },
    [visibility, copyToClipboard]
  );

  useEffect(() => {
    if (!album) {
      setShareData(null);
      setResolvedUrl("");
      setErrorMsg(null);
      setNeedsPin(false);
      setCopied(false);
      setBusy(false);
      return;
    }

    const stored = getStoredUploadPin();
    if (stored) {
      setPinInput(stored);
      void generateShare(album, stored);
    } else {
      setShareData(null);
      setResolvedUrl("");
      setErrorMsg(null);
      setNeedsPin(true);
    }
  }, [album, visibility, generateShare]);

  useEffect(() => {
    if (!album) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [album, onClose]);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned || !album || busy) return;
    void generateShare(album, cleaned);
  };

  const handleRevoke = async () => {
    if (!shareData || revoking) return;
    const pinToUse = pinInput.trim() || getStoredUploadPin();
    if (!pinToUse) {
      setNeedsPin(true);
      return;
    }
    setRevoking(true);
    setErrorMsg(null);
    try {
      await revokeAlbumShare(shareData.token, pinToUse);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed revoking share link"
      );
    } finally {
      setRevoking(false);
    }
  };

  return (
    <AnimatePresence>
      {album && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 flex justify-center px-3 md:bottom-6 md:px-6">
          <motion.aside
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.28, ease: DOCK_EASE }}
            className="pointer-events-auto w-full max-w-2xl border border-[var(--ink-primary)] bg-[var(--bg-paper-translucent)] px-4 py-3.5 text-[var(--ink-primary)] backdrop-blur-sm tv:max-w-[960px]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5 font-mono text-[10px] uppercase tracking-[0.14em] tv:text-xs">
              <div className="flex items-center gap-2">
                <span className="bg-[var(--ink-primary)] px-2 py-0.5 text-[var(--bg-paper)]">
                  {busy
                    ? "GENERATING…"
                    : shareData
                    ? copied
                      ? "SHARE LINK COPIED ✓"
                      : "SHARE LINK READY"
                    : "CREATE SHARE LINK"}
                </span>
                <span className="truncate font-medium text-[var(--ink-primary)]">
                  {album}
                </span>
                {visibility === "private" && (
                  <span className="border border-[var(--border-hairline)] px-1.5 py-0.5 text-[9px] text-[var(--ink-muted)]">
                    PRIVATE TOKEN
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="min-h-[32px] cursor-pointer border border-[var(--border-hairline)] px-2.5 py-1 text-[var(--ink-muted)] hover:border-[var(--ink-primary)] hover:text-[var(--ink-primary)]"
              >
                Close
              </button>
            </div>

            {needsPin && !shareData && (
              <form
                onSubmit={handlePinSubmit}
                className="mt-3 flex flex-wrap items-center gap-2 font-mono text-[10px]"
              >
                <span className="uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  Vault PIN to sign link:
                </span>
                <input
                  type="password"
                  inputMode="numeric"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="PIN"
                  autoFocus
                  className="min-h-[38px] w-24 border border-[var(--border-hairline)] bg-[var(--bg-paper)] px-2.5 py-1 text-base tracking-[0.2em] text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none sm:min-h-[34px] sm:text-xs"
                />
                <button
                  type="submit"
                  disabled={busy || !pinInput.trim()}
                  className="min-h-[38px] cursor-pointer border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-3 py-1 uppercase tracking-[0.12em] text-[var(--bg-paper)] disabled:opacity-45 sm:min-h-[34px]"
                >
                  {busy ? "Creating…" : "Create & Copy"}
                </button>
              </form>
            )}

            {shareData && resolvedUrl && (
              <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <input
                  type="text"
                  readOnly
                  value={resolvedUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Shareable album link"
                  className="min-h-[38px] flex-1 border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-mono text-xs text-[var(--ink-primary)] focus:border-[var(--ink-primary)] focus:outline-none sm:min-h-[34px]"
                />
                <div className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] tv:text-xs">
                  <button
                    type="button"
                    onClick={() => void copyToClipboard(resolvedUrl)}
                    className="min-h-[38px] cursor-pointer border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-3 py-1 text-[var(--bg-paper)] transition-opacity hover:opacity-85 sm:min-h-[34px]"
                  >
                    {copied ? "Copied ✓" : "Copy"}
                  </button>
                  <a
                    href={resolvedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center border border-[var(--border-hairline)] px-3 py-1 text-[var(--ink-primary)] transition-colors hover:border-[var(--ink-primary)] sm:min-h-[34px]"
                  >
                    Open
                  </a>
                  <button
                    type="button"
                    disabled={revoking}
                    onClick={() => void handleRevoke()}
                    style={{
                      borderColor: "var(--accent-safelight)",
                      color: "var(--accent-safelight)",
                    }}
                    className="min-h-[38px] cursor-pointer border px-2.5 py-1 transition-opacity hover:opacity-80 disabled:opacity-45 sm:min-h-[34px]"
                  >
                    {revoking ? "Revoking…" : "Revoke"}
                  </button>
                </div>
              </div>
            )}

            {shareData &&
              !resolvedUrl.includes(".ts.net") &&
              resolvedUrl.includes(".local") && (
                <p className="mt-2 font-mono text-[10px] text-[var(--ink-muted)]">
                  Tip: Set PUBLIC_SHARE_BASE_URL to your Tailscale Funnel URL in pi-server/.env so copied links work outside your home Wi-Fi.
                </p>
              )}

            {errorMsg && (
              <p
                className="mt-2 font-mono text-[11px]"
                style={{ color: "var(--accent-safelight)" }}
              >
                {errorMsg}
              </p>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
