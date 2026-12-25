"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  getStoredUploadPin,
  setStoredUploadPin,
  uploadPhotoFile,
} from "@/lib/media-client";

interface UploadDrawerProps {
  open: boolean;
  albums: string[];
  isMockMode: boolean;
  onClose: () => void;
  onUploadComplete: () => Promise<void> | void;
}

interface QueueItem {
  key: string;
  file: File;
  progress: number;
  status: "queued" | "uploading" | "done" | "error";
  error?: string;
}

const ACCEPTED_TYPES =
  ".jpg,.jpeg,.png,.tif,.tiff,.webp,.nef,.cr2,.cr3,.arw,.dng,.raf";

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UploadDrawer({
  open,
  albums,
  isMockMode,
  onClose,
  onUploadComplete,
}: UploadDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedAlbum, setSelectedAlbum] = useState<string>("Archive");
  const [customAlbum, setCustomAlbum] = useState<string>("");
  const [singleTitle, setSingleTitle] = useState<string>("");
  const [featured, setFeatured] = useState<boolean>(false);
  const [pin, setPin] = useState<string>("");
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPin(getStoredUploadPin());
      setBannerError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isUploading) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isUploading, onClose]);

  const albumOptions = useMemo(() => {
    const base = new Set(["Archive", "Featured", ...albums]);
    return Array.from(base).filter((a) => a.toLowerCase() !== "all");
  }, [albums]);

  const resolvedAlbum =
    selectedAlbum === "__custom__"
      ? customAlbum.trim() || "Archive"
      : selectedAlbum;

  const enqueueFiles = useCallback((fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setQueue((prev) => {
      const existingKeys = new Set(prev.map((q) => q.key));
      const added: QueueItem[] = [];
      for (const file of incoming) {
        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (!existingKeys.has(key)) {
          added.push({
            key,
            file,
            progress: 0,
            status: "queued",
          });
        }
      }
      return [...prev, ...added];
    });
    setBannerError(null);
  }, []);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      enqueueFiles(e.dataTransfer.files);
    }
  };

  const removeQueueItem = (key: string) => {
    if (isUploading) return;
    setQueue((prev) => prev.filter((item) => item.key !== key));
  };

  const clearCompleted = () => {
    if (isUploading) return;
    setQueue((prev) => prev.filter((item) => item.status !== "done"));
  };

  const handleStartUpload = async () => {
    if (isUploading) return;
    const pending = queue.filter(
      (item) => item.status === "queued" || item.status === "error"
    );
    if (pending.length === 0) {
      setBannerError("Select at least one DSLR JPEG or RAW file first.");
      return;
    }
    if (!pin.trim()) {
      setBannerError("Enter the upload PIN to authorize writing to the Pi vault.");
      return;
    }

    setStoredUploadPin(pin.trim());
    setBannerError(null);
    setIsUploading(true);

    let anySuccess = false;

    for (const item of pending) {
      setQueue((prev) =>
        prev.map((q) =>
          q.key === item.key
            ? { ...q, status: "uploading", progress: 0, error: undefined }
            : q
        )
      );

      try {
        await uploadPhotoFile({
          file: item.file,
          album: resolvedAlbum,
          title: queue.length === 1 ? singleTitle : undefined,
          featured,
          pin: pin.trim(),
          onProgress: (pct) => {
            setQueue((prev) =>
              prev.map((q) =>
                q.key === item.key ? { ...q, progress: pct } : q
              )
            );
          },
        });

        anySuccess = true;
        setQueue((prev) =>
          prev.map((q) =>
            q.key === item.key ? { ...q, status: "done", progress: 100 } : q
          )
        );
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Upload failed";
        setQueue((prev) =>
          prev.map((q) =>
            q.key === item.key
              ? { ...q, status: "error", error: message }
              : q
          )
        );
        if (message.toLowerCase().includes("pin")) {
          setBannerError(message);
          break;
        }
      }
    }

    setIsUploading(false);

    if (anySuccess) {
      setSingleTitle("");
      await onUploadComplete();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            onClick={() => {
              if (!isUploading) onClose();
            }}
            className="fixed inset-0 bg-[#111811]/30 backdrop-blur-[2px]"
          />

          {/* Matte Slide-Over Panel */}
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Upload DSLR plates to Raspberry Pi vault"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34, mass: 0.85 }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[rgba(17,24,17,0.14)] bg-[#FAF7F0] text-[#111811]"
          >
            <header className="flex items-center justify-between border-b border-[rgba(17,24,17,0.12)] px-6 py-4">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#6B6A64]">
                  Local Vault Ingestion
                </p>
                <h2 className="mt-1 text-base font-medium tracking-[-0.01em]">
                  Upload Plates
                </h2>
              </div>
              <button
                type="button"
                disabled={isUploading}
                onClick={onClose}
                className="cursor-pointer border border-[rgba(17,24,17,0.16)] px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.1em] hover:border-[#111811] disabled:opacity-40"
              >
                Close [Esc]
              </button>
            </header>

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
              {isMockMode && (
                <div className="border border-[rgba(17,24,17,0.16)] bg-[#F2EDE1] px-4 py-3 font-mono text-[11px] text-[#6B6A64]">
                  Running in local preview mock mode (`NEXT_PUBLIC_USE_MOCK=true`).
                  Start the Pi FastAPI server to ingest originals into `/var/lib/photo-vault`.
                </div>
              )}

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`cursor-pointer border border-dashed px-5 py-8 text-center transition-colors ${
                  isDragging
                    ? "border-[#111811] bg-[#EFEAE0]"
                    : "border-[rgba(17,24,17,0.24)] hover:border-[#111811]"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_TYPES}
                  onChange={(e) => {
                    if (e.target.files) {
                      enqueueFiles(e.target.files);
                      e.target.value = "";
                    }
                  }}
                  className="hidden"
                />
                <p className="text-sm font-medium tracking-[-0.01em]">
                  Drop DSLR frames or browse files
                </p>
                <p className="mt-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6A64]">
                  JPEG · PNG · TIFF · WEBP · NIKON .NEF RAW
                </p>
              </div>

              {/* Metadata Controls */}
              <div className="space-y-4 border-t border-[rgba(17,24,17,0.12)] pt-5">
                <div>
                  <label
                    htmlFor="upload-album-select"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[#6B6A64]"
                  >
                    Album
                  </label>
                  <select
                    id="upload-album-select"
                    value={selectedAlbum}
                    disabled={isUploading}
                    onChange={(e) => setSelectedAlbum(e.target.value)}
                    className="mt-1.5 w-full border border-[rgba(17,24,17,0.18)] bg-[#FAF7F0] px-3 py-2 font-mono text-xs text-[#111811] focus:border-[#111811] focus:outline-none"
                  >
                    {albumOptions.map((alb) => (
                      <option key={alb} value={alb}>
                        {alb}
                      </option>
                    ))}
                    <option value="__custom__">+ New Album…</option>
                  </select>
                </div>

                {selectedAlbum === "__custom__" && (
                  <div>
                    <label
                      htmlFor="upload-custom-album"
                      className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[#6B6A64]"
                    >
                      New Album Name
                    </label>
                    <input
                      id="upload-custom-album"
                      type="text"
                      value={customAlbum}
                      disabled={isUploading}
                      onChange={(e) => setCustomAlbum(e.target.value)}
                      placeholder="e.g. Monsoon Studies"
                      className="mt-1.5 w-full border border-[rgba(17,24,17,0.18)] bg-[#FAF7F0] px-3 py-2 text-sm text-[#111811] placeholder:text-[#6B6A64]/60 focus:border-[#111811] focus:outline-none"
                    />
                  </div>
                )}

                {queue.length === 1 && (
                  <div>
                    <label
                      htmlFor="upload-single-title"
                      className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[#6B6A64]"
                    >
                      Plate Title (Optional)
                    </label>
                    <input
                      id="upload-single-title"
                      type="text"
                      value={singleTitle}
                      disabled={isUploading}
                      onChange={(e) => setSingleTitle(e.target.value)}
                      placeholder="Defaults to filename"
                      className="mt-1.5 w-full border border-[rgba(17,24,17,0.18)] bg-[#FAF7F0] px-3 py-2 text-sm text-[#111811] placeholder:text-[#6B6A64]/60 focus:border-[#111811] focus:outline-none"
                    />
                  </div>
                )}

                <label className="flex cursor-pointer items-center justify-between border border-[rgba(17,24,17,0.12)] px-3.5 py-2.5">
                  <span className="font-mono text-[11px] uppercase tracking-[0.1em]">
                    Feature in Hero Orbit
                  </span>
                  <input
                    type="checkbox"
                    checked={featured}
                    disabled={isUploading}
                    onChange={(e) => setFeatured(e.target.checked)}
                    className="h-4 w-4 accent-[#111811]"
                  />
                </label>

                <div>
                  <label
                    htmlFor="upload-pin-input"
                    className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[#6B6A64]"
                  >
                    Vault Upload PIN (Session Saved)
                  </label>
                  <input
                    id="upload-pin-input"
                    type="password"
                    inputMode="numeric"
                    value={pin}
                    disabled={isUploading}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Enter PIN"
                    className="mt-1.5 w-full border border-[rgba(17,24,17,0.18)] bg-[#FAF7F0] px-3 py-2 font-mono text-xs tracking-[0.2em] text-[#111811] focus:border-[#111811] focus:outline-none"
                  />
                </div>
              </div>

              {/* Per-File Queue */}
              {queue.length > 0 && (
                <div className="space-y-3 border-t border-[rgba(17,24,17,0.12)] pt-5">
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[#6B6A64]">
                    <span>Queue ({queue.length})</span>
                    {queue.some((q) => q.status === "done") && !isUploading && (
                      <button
                        type="button"
                        onClick={clearCompleted}
                        className="cursor-pointer underline hover:text-[#111811]"
                      >
                        Clear Done
                      </button>
                    )}
                  </div>

                  <ul className="space-y-2.5">
                    {queue.map((item) => (
                      <li
                        key={item.key}
                        className="border border-[rgba(17,24,17,0.12)] px-3 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-medium">
                            {item.file.name}
                          </span>
                          <div className="flex shrink-0 items-center gap-2 font-mono text-[10px] text-[#6B6A64]">
                            <span>{formatBytes(item.file.size)}</span>
                            <span className="uppercase">
                              {item.status === "uploading"
                                ? `${item.progress}%`
                                : item.status}
                            </span>
                            {!isUploading && item.status !== "uploading" && (
                              <button
                                type="button"
                                onClick={() => removeQueueItem(item.key)}
                                aria-label={`Remove ${item.file.name}`}
                                className="cursor-pointer px-1 hover:text-[#111811]"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-2 h-[2px] w-full overflow-hidden bg-[rgba(17,24,17,0.1)]">
                          <motion.div
                            initial={false}
                            animate={{ scaleX: item.progress / 100 }}
                            transition={{ duration: 0.15, ease: "easeOut" }}
                            style={{ transformOrigin: "left center" }}
                            className={`h-full w-full ${
                              item.status === "error"
                                ? "bg-[#8B2E2E]"
                                : "bg-[#111811]"
                            }`}
                          />
                        </div>

                        {item.error && (
                          <p className="mt-1.5 font-mono text-[10px] text-[#8B2E2E]">
                            {item.error}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {bannerError && (
                <p className="border border-[#8B2E2E]/40 px-3 py-2 font-mono text-[11px] text-[#8B2E2E]">
                  {bannerError}
                </p>
              )}
            </div>

            <footer className="border-t border-[rgba(17,24,17,0.12)] px-6 py-4">
              <button
                type="button"
                disabled={isUploading || queue.length === 0}
                onClick={() => void handleStartUpload()}
                className="w-full cursor-pointer border border-[#111811] bg-[#111811] px-4 py-2.5 font-mono text-[11px] uppercase tracking-[0.16em] text-[#FAF7F0] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isUploading
                  ? "Streaming to Pi Vault…"
                  : `Ingest ${
                      queue.filter((q) => q.status !== "done").length
                    } Plate(s)`}
              </button>
            </footer>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
