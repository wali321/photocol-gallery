"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
} from "motion/react";
import { getStoredUploadPin, setStoredUploadPin } from "@/lib/media-client";
import type { Photo } from "@/types/photo";

interface PinchZoomLightboxProps {
  photo: Photo | null;
  photos: Photo[];
  vaultOnline: boolean;
  isMockMode?: boolean;
  onClose: () => void;
  onNavigate: (photo: Photo) => void;
  onToggleFeatured?: (photo: Photo, pin: string) => Promise<void>;
  onTogglePrivate?: (photo: Photo, pin: string) => Promise<void>;
  onDeletePhoto?: (photo: Photo, pin: string) => Promise<void>;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const SPRING_OPTIONS = {
  type: "spring" as const,
  stiffness: 340,
  damping: 32,
  mass: 0.75,
};

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function clampPan(
  nextX: number,
  nextY: number,
  nextScale: number,
  renderedW: number,
  renderedH: number,
  viewportW: number,
  viewportH: number
) {
  const maxX = Math.max(0, (renderedW * nextScale - viewportW) / 2);
  const maxY = Math.max(0, (renderedH * nextScale - viewportH) / 2);
  return {
    x: Math.min(maxX, Math.max(-maxX, nextX)),
    y: Math.min(maxY, Math.max(-maxY, nextY)),
  };
}

function formatTakenDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

const FULL_RES_ZOOM_THRESHOLD = 1.15;
const BROWSER_RENDERABLE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".avif",
]);

function getFileExtension(pathOrUrl: string): string | null {
  const clean = pathOrUrl.split(/[?#]/, 1)[0] ?? "";
  const lastSlash = clean.lastIndexOf("/");
  const base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || dot === base.length - 1) return null;
  return base.slice(dot).toLowerCase();
}

function getResolvedOriginalUrl(photo: Photo): string {
  if (photo.originalUrl && photo.originalUrl.trim().length > 0) {
    return photo.originalUrl;
  }
  return `/media/original/${photo.id}`;
}

function canBrowserRenderOriginal(photo: Photo): boolean {
  const originalUrl = getResolvedOriginalUrl(photo);
  if (!originalUrl || originalUrl === photo.previewUrl) {
    return false;
  }
  if (originalUrl.startsWith("data:")) {
    return false;
  }
  const filenameExt = photo.originalFilename
    ? getFileExtension(photo.originalFilename)
    : null;
  if (filenameExt) {
    return BROWSER_RENDERABLE_EXTENSIONS.has(filenameExt);
  }
  const urlExt = getFileExtension(originalUrl);
  if (urlExt) {
    return BROWSER_RENDERABLE_EXTENSIONS.has(urlExt);
  }
  return true;
}

export function PinchZoomLightbox({
  photo,
  photos,
  vaultOnline,
  isMockMode = false,
  onClose,
  onNavigate,
  onToggleFeatured,
  onTogglePrivate,
  onDeletePhoto,
}: PinchZoomLightboxProps) {
  const [darkroom, setDarkroom] = useState(false);
  const [showExifDrawer, setShowExifDrawer] = useState(false);
  const [zoomLabel, setZoomLabel] = useState("1.0x");
  const [isZoomed, setIsZoomed] = useState(false);
  const [resolutionState, setResolutionState] = useState<
    "preview" | "loading" | "full"
  >("preview");
  const [decodedDims, setDecodedDims] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    "feature" | "private" | "delete" | null
  >(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const activePhotoIdRef = useRef<string | null>(null);
  const requestedFullResIdRef = useRef<string | null>(null);
  const preloaderRef = useRef<HTMLImageElement | null>(null);

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);

  const activePointers = useRef<Map<number, { x: number; y: number }>>(
    new Map()
  );
  const gestureRef = useRef<{
    mode: "none" | "pinch" | "pan" | "swipe";
    startScale: number;
    startX: number;
    startY: number;
    startDist: number;
    startMidX: number;
    startMidY: number;
    lastX: number;
    lastY: number;
    lastTime: number;
    vx: number;
    vy: number;
  }>({
    mode: "none",
    startScale: 1,
    startX: 0,
    startY: 0,
    startDist: 0,
    startMidX: 0,
    startMidY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    vx: 0,
    vy: 0,
  });
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({
    time: 0,
    x: 0,
    y: 0,
  });

  const currentIndex = photo
    ? photos.findIndex((item) => item.id === photo.id)
    : -1;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < photos.length - 1;

  const goPrev = useCallback(() => {
    if (hasPrev) {
      onNavigate(photos[currentIndex - 1]);
    }
  }, [hasPrev, photos, currentIndex, onNavigate]);

  const goNext = useCallback(() => {
    if (hasNext) {
      onNavigate(photos[currentIndex + 1]);
    }
  }, [hasNext, photos, currentIndex, onNavigate]);

  const getGeometry = useCallback(() => {
    const stage = stageRef.current;
    const img = imgRef.current;
    const viewportW = stage?.clientWidth ?? window.innerWidth;
    const viewportH = stage?.clientHeight ?? window.innerHeight;
    const renderedW = img?.offsetWidth ?? viewportW * 0.8;
    const renderedH = img?.offsetHeight ?? viewportH * 0.8;
    const rect = stage?.getBoundingClientRect();
    const centerX = rect ? rect.left + rect.width / 2 : viewportW / 2;
    const centerY = rect ? rect.top + rect.height / 2 : viewportH / 2;
    return { viewportW, viewportH, renderedW, renderedH, centerX, centerY };
  }, []);

  const resetZoom = useCallback(
    (immediate = false) => {
      if (immediate) {
        x.set(0);
        y.set(0);
        scale.set(1);
        return;
      }
      animate(x, 0, SPRING_OPTIONS);
      animate(y, 0, SPRING_OPTIONS);
      animate(scale, 1, SPRING_OPTIONS);
    },
    [x, y, scale]
  );

  const triggerFullResPreload = useCallback(
    (targetPhoto: Photo) => {
      if (
        !vaultOnline ||
        isMockMode ||
        !canBrowserRenderOriginal(targetPhoto) ||
        requestedFullResIdRef.current === targetPhoto.id
      ) {
        return;
      }

      const originalSrc = getResolvedOriginalUrl(targetPhoto);
      requestedFullResIdRef.current = targetPhoto.id;
      setResolutionState("loading");

      const loader = new window.Image();
      loader.decoding = "async";
      preloaderRef.current = loader;

      loader.onload = () => {
        const commitFullRes = () => {
          if (activePhotoIdRef.current !== targetPhoto.id) return;
          if (loader.naturalWidth > 0 && loader.naturalHeight > 0) {
            setDecodedDims({
              width: loader.naturalWidth,
              height: loader.naturalHeight,
            });
          }
          setResolutionState("full");
        };

        if (typeof loader.decode === "function") {
          void loader.decode().then(commitFullRes, commitFullRes);
        } else {
          commitFullRes();
        }
      };

      loader.onerror = () => {
        if (activePhotoIdRef.current !== targetPhoto.id) return;
        setResolutionState("preview");
      };

      loader.src = originalSrc;
    },
    [vaultOnline, isMockMode]
  );

  // Sync live zoom readout without touching React state on pan translations
  useEffect(() => {
    const unsub = scale.on("change", (latest) => {
      setZoomLabel(`${latest.toFixed(1)}x`);
      setIsZoomed(latest > 1.02);
      if (latest > FULL_RES_ZOOM_THRESHOLD && photo) {
        triggerFullResPreload(photo);
      }
    });
    return () => unsub();
  }, [scale, photo, triggerFullResPreload]);

  // Reset transforms and transient management state when photo changes
  useEffect(() => {
    if (preloaderRef.current) {
      preloaderRef.current.onload = null;
      preloaderRef.current.onerror = null;
      preloaderRef.current = null;
    }
    requestedFullResIdRef.current = null;
    setResolutionState("preview");
    setDecodedDims(null);

    if (!photo) {
      activePhotoIdRef.current = null;
      return;
    }

    activePhotoIdRef.current = photo.id;
    setDarkroom(document.documentElement.dataset.theme === "dark");
    resetZoom(true);
    activePointers.current.clear();
    gestureRef.current.mode = "none";
    setConfirmDelete(false);
    setActionError(null);
    setShowPinPrompt(false);
    setPendingAction(null);
    setPinInput(getStoredUploadPin());
  }, [photo?.id, resetZoom, photo]);

  // Body scroll lock while open
  useEffect(() => {
    if (!photo) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [photo]);

  const executeToggleFeatured = async (pinToUse: string) => {
    if (!photo || !onToggleFeatured || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await onToggleFeatured(photo, pinToUse);
      setStoredUploadPin(pinToUse);
      setShowPinPrompt(false);
      setPendingAction(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Update failed";
      setActionError(msg);
      if (msg.toLowerCase().includes("pin")) {
        setStoredUploadPin("");
        setPinInput("");
        setShowPinPrompt(true);
        setPendingAction("feature");
      }
    } finally {
      setActionBusy(false);
    }
  };

  const executeDeletePhoto = async (pinToUse: string) => {
    if (!photo || !onDeletePhoto || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await onDeletePhoto(photo, pinToUse);
      setStoredUploadPin(pinToUse);
      setShowPinPrompt(false);
      setPendingAction(null);
      setConfirmDelete(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Delete failed";
      setActionError(msg);
      if (msg.toLowerCase().includes("pin")) {
        setStoredUploadPin("");
        setPinInput("");
        setShowPinPrompt(true);
        setPendingAction("delete");
      }
    } finally {
      setActionBusy(false);
    }
  };

  const executeTogglePrivate = async (pinToUse: string) => {
    if (!photo || !onTogglePrivate || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await onTogglePrivate(photo, pinToUse);
      setStoredUploadPin(pinToUse);
      setShowPinPrompt(false);
      setPendingAction(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Update failed";
      setActionError(msg);
      if (msg.toLowerCase().includes("pin")) {
        setStoredUploadPin("");
        setPinInput("");
        setShowPinPrompt(true);
        setPendingAction("private");
      }
    } finally {
      setActionBusy(false);
    }
  };

  const handleFeatureClick = () => {
    if (!photo || !onToggleFeatured || actionBusy) return;
    const stored = pinInput.trim() || getStoredUploadPin();
    if (!stored) {
      setPendingAction("feature");
      setShowPinPrompt(true);
      setActionError(null);
      return;
    }
    void executeToggleFeatured(stored);
  };

  const handlePrivateClick = () => {
    if (!photo || !onTogglePrivate || actionBusy) return;
    const stored = pinInput.trim() || getStoredUploadPin();
    if (!stored) {
      setPendingAction("private");
      setShowPinPrompt(true);
      setActionError(null);
      return;
    }
    void executeTogglePrivate(stored);
  };

  const handleDeleteClick = () => {
    if (!photo || !onDeletePhoto || actionBusy) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const stored = pinInput.trim() || getStoredUploadPin();
    if (!stored) {
      setPendingAction("delete");
      setShowPinPrompt(true);
      setActionError(null);
      return;
    }
    void executeDeletePhoto(stored);
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned) return;
    if (pendingAction === "delete") {
      void executeDeletePhoto(cleaned);
    } else if (pendingAction === "private") {
      void executeTogglePrivate(cleaned);
    } else {
      void executeToggleFeatured(cleaned);
    }
  };

  const zoomAtPoint = useCallback(
    (
      targetScaleRaw: number,
      clientX: number,
      clientY: number,
      withSpring: boolean
    ) => {
      const targetScale = clamp(targetScaleRaw, MIN_SCALE, MAX_SCALE);
      const currentScale = scale.get();
      const { viewportW, viewportH, renderedW, renderedH, centerX, centerY } =
        getGeometry();

      if (targetScale <= 1.01) {
        if (withSpring) {
          animate(scale, 1, SPRING_OPTIONS);
          animate(x, 0, SPRING_OPTIONS);
          animate(y, 0, SPRING_OPTIONS);
        } else {
          scale.set(1);
          x.set(0);
          y.set(0);
        }
        return;
      }

      const relX = clientX - centerX;
      const relY = clientY - centerY;
      const ratio = targetScale / currentScale;

      const rawX = relX - (relX - x.get()) * ratio;
      const rawY = relY - (relY - y.get()) * ratio;

      const clamped = clampPan(
        rawX,
        rawY,
        targetScale,
        renderedW,
        renderedH,
        viewportW,
        viewportH
      );

      if (withSpring) {
        animate(scale, targetScale, SPRING_OPTIONS);
        animate(x, clamped.x, SPRING_OPTIONS);
        animate(y, clamped.y, SPRING_OPTIONS);
      } else {
        scale.set(targetScale);
        x.set(clamped.x);
        y.set(clamped.y);
      }
    },
    [getGeometry, scale, x, y]
  );

  // Non-passive wheel / trackpad zoom toward cursor
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !photo) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0045);
      const nextScale = clamp(scale.get() * factor, MIN_SCALE, MAX_SCALE);
      zoomAtPoint(nextScale, e.clientX, e.clientY, false);
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [photo, scale, zoomAtPoint]);

  // Keyboard & TV remote controls: Esc/Backspace close, arrows nav/pan, +/- zoom, 0 reset, I EXIF, D darkroom
  useEffect(() => {
    if (!photo) return;
    const PAN_STEP_PX = 140;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        if (e.key === "Escape") {
          setShowPinPrompt(false);
          setPendingAction(null);
        }
        return;
      }

      if (e.key === "Escape" || e.key === "Backspace") {
        e.preventDefault();
        onClose();
        return;
      }

      const curScale = scale.get();
      if (curScale > 1.02) {
        if (
          e.key === "ArrowLeft" ||
          e.key === "ArrowRight" ||
          e.key === "ArrowUp" ||
          e.key === "ArrowDown"
        ) {
          e.preventDefault();
          const { viewportW, viewportH, renderedW, renderedH } = getGeometry();
          const dx =
            e.key === "ArrowLeft"
              ? PAN_STEP_PX
              : e.key === "ArrowRight"
              ? -PAN_STEP_PX
              : 0;
          const dy =
            e.key === "ArrowUp"
              ? PAN_STEP_PX
              : e.key === "ArrowDown"
              ? -PAN_STEP_PX
              : 0;
          const clamped = clampPan(
            x.get() + dx,
            y.get() + dy,
            curScale,
            renderedW,
            renderedH,
            viewportW,
            viewportH
          );
          animate(x, clamped.x, SPRING_OPTIONS);
          animate(y, clamped.y, SPRING_OPTIONS);
          return;
        }
      } else {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          goPrev();
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          goNext();
          return;
        }
      }

      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        const { centerX, centerY } = getGeometry();
        zoomAtPoint(clamp(curScale + 0.5, MIN_SCALE, MAX_SCALE), centerX, centerY, true);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        const { centerX, centerY } = getGeometry();
        zoomAtPoint(clamp(curScale - 0.5, MIN_SCALE, MAX_SCALE), centerX, centerY, true);
      } else if (e.key === "0") {
        e.preventDefault();
        resetZoom(false);
      } else if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        setShowExifDrawer((v) => !v);
      } else if (e.key === "d" || e.key === "D") {
        e.preventDefault();
        setDarkroom((v) => !v);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [photo, onClose, goPrev, goNext, resetZoom, getGeometry, scale, x, y, zoomAtPoint]);

  const handleDoubleTap = (clientX: number, clientY: number) => {
    if (scale.get() > 1.15) {
      resetZoom(false);
    } else {
      zoomAtPoint(DOUBLE_TAP_SCALE, clientX, clientY, true);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const pointers = Array.from(activePointers.current.values());
    if (pointers.length === 2) {
      const dx = pointers[1].x - pointers[0].x;
      const dy = pointers[1].y - pointers[0].y;
      gestureRef.current = {
        mode: "pinch",
        startScale: scale.get(),
        startX: x.get(),
        startY: y.get(),
        startDist: Math.hypot(dx, dy) || 1,
        startMidX: (pointers[0].x + pointers[1].x) / 2,
        startMidY: (pointers[0].y + pointers[1].y) / 2,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: performance.now(),
        vx: 0,
        vy: 0,
      };
      return;
    }

    if (pointers.length === 1) {
      const now = performance.now();
      const dt = now - lastTapRef.current.time;
      const dist = Math.hypot(
        e.clientX - lastTapRef.current.x,
        e.clientY - lastTapRef.current.y
      );
      if (e.pointerType !== "mouse" && dt < 280 && dist < 28) {
        lastTapRef.current.time = 0;
        handleDoubleTap(e.clientX, e.clientY);
        return;
      }
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };

      const currentScale = scale.get();
      gestureRef.current = {
        mode: currentScale > 1.02 ? "pan" : "swipe",
        startScale: currentScale,
        startX: x.get(),
        startY: y.get(),
        startDist: 0,
        startMidX: e.clientX,
        startMidY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: now,
        vx: 0,
        vy: 0,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointers.current.has(e.pointerId)) return;
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gestureRef.current;

    const pointers = Array.from(activePointers.current.values());
    if (pointers.length === 2 && g.mode === "pinch") {
      const dx = pointers[1].x - pointers[0].x;
      const dy = pointers[1].y - pointers[0].y;
      const dist = Math.hypot(dx, dy) || 1;
      const midX = (pointers[0].x + pointers[1].x) / 2;
      const midY = (pointers[0].y + pointers[1].y) / 2;

      const nextScale = clamp(
        g.startScale * (dist / g.startDist),
        MIN_SCALE,
        MAX_SCALE
      );
      const { viewportW, viewportH, renderedW, renderedH, centerX, centerY } =
        getGeometry();

      const relStartX = g.startMidX - centerX;
      const relStartY = g.startMidY - centerY;
      const ratio = nextScale / g.startScale;

      const rawX =
        relStartX - (relStartX - g.startX) * ratio + (midX - g.startMidX);
      const rawY =
        relStartY - (relStartY - g.startY) * ratio + (midY - g.startMidY);

      const clamped = clampPan(
        rawX,
        rawY,
        nextScale,
        renderedW,
        renderedH,
        viewportW,
        viewportH
      );
      scale.set(nextScale);
      x.set(clamped.x);
      y.set(clamped.y);
      return;
    }

    if (pointers.length === 1 && (g.mode === "pan" || g.mode === "swipe")) {
      const now = performance.now();
      const dt = Math.max(1, now - g.lastTime);
      const stepVx = (e.clientX - g.lastX) / dt;
      const stepVy = (e.clientY - g.lastY) / dt;
      g.vx = stepVx * 0.7 + g.vx * 0.3;
      g.vy = stepVy * 0.7 + g.vy * 0.3;
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      g.lastTime = now;

      const deltaX = e.clientX - g.startMidX;
      const deltaY = e.clientY - g.startMidY;

      if (g.mode === "pan") {
        const { viewportW, viewportH, renderedW, renderedH } = getGeometry();
        const clamped = clampPan(
          g.startX + deltaX,
          g.startY + deltaY,
          scale.get(),
          renderedW,
          renderedH,
          viewportW,
          viewportH
        );
        x.set(clamped.x);
        y.set(clamped.y);
      } else {
        // Unzoomed swipe preview (prefer dominant axis)
        if (Math.abs(deltaX) > Math.abs(deltaY)) {
          x.set(deltaX * 0.55);
          y.set(0);
        } else {
          y.set(deltaY * 0.75);
          x.set(0);
        }
      }
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointers.current.delete(e.pointerId);
    const g = gestureRef.current;

    if (activePointers.current.size === 0) {
      if (g.mode === "pan") {
        const { viewportW, viewportH, renderedW, renderedH } = getGeometry();
        const momentumX = x.get() + g.vx * 180;
        const momentumY = y.get() + g.vy * 180;
        const clamped = clampPan(
          momentumX,
          momentumY,
          scale.get(),
          renderedW,
          renderedH,
          viewportW,
          viewportH
        );
        animate(x, clamped.x, {
          type: "spring",
          stiffness: 220,
          damping: 30,
          mass: 0.9,
        });
        animate(y, clamped.y, {
          type: "spring",
          stiffness: 220,
          damping: 30,
          mass: 0.9,
        });
      } else if (g.mode === "swipe") {
        const dx = e.clientX - g.startMidX;
        const dy = e.clientY - g.startMidY;

        if (Math.abs(dy) > 95 && Math.abs(dy) > Math.abs(dx)) {
          onClose();
        } else if (dx > 85 && hasPrev) {
          goPrev();
        } else if (dx < -85 && hasNext) {
          goNext();
        } else {
          animate(x, 0, SPRING_OPTIONS);
          animate(y, 0, SPRING_OPTIONS);
        }
      } else if (g.mode === "pinch" && scale.get() <= 1.03) {
        resetZoom(false);
      }
      g.mode = "none";
    }
  };

  const surfaceBg = darkroom ? "bg-[#0E110E]" : "bg-[#FAF7F0]";
  const inkPrimary = darkroom ? "text-[#FAF7F0]" : "text-[#111811]";
  const inkMuted = darkroom ? "text-[#9CA098]" : "text-[#6B6A64]";
  const divider = darkroom
    ? "border-[rgba(250,247,240,0.14)]"
    : "border-[rgba(17,24,17,0.12)]";

  return (
    <AnimatePresence>
      {photo && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={`Inspecting ${photo.title}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className={`fixed inset-0 z-50 flex flex-col transition-colors duration-200 ${surfaceBg} ${inkPrimary}`}
        >
          {/* Top Minimal Bar */}
          <header
            className={`relative z-20 flex items-center justify-between gap-2 border-b px-3 pb-2.5 pt-[max(0.65rem,env(safe-area-inset-top))] sm:px-5 md:px-8 tv:px-12 ${divider}`}
          >
            <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.12em] sm:text-[11px] tv:text-xs">
              <span>
                {currentIndex >= 0
                  ? `${String(currentIndex + 1).padStart(2, "0")} / ${String(
                      photos.length
                    ).padStart(2, "0")}`
                  : "PLATE"}
              </span>
              <span className={`hidden sm:inline ${inkMuted}`}>
                {photo.album}
              </span>
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] sm:gap-2.5 sm:text-[11px] tv:gap-3 tv:text-xs">
              <button
                type="button"
                onClick={() => setDarkroom((v) => !v)}
                className={`min-h-[38px] cursor-pointer border px-2.5 py-1 transition-colors sm:min-h-[34px] ${divider} hover:opacity-80`}
              >
                {darkroom ? "Paper" : "Dark"}
                <span className="hidden sm:inline"> [D]</span>
              </button>
              <button
                type="button"
                onClick={() => setShowExifDrawer((v) => !v)}
                className={`min-h-[38px] cursor-pointer border px-2.5 py-1 transition-colors sm:min-h-[34px] ${divider} hover:opacity-80`}
              >
                EXIF<span className="hidden sm:inline"> [I]</span>
              </button>
              <button
                type="button"
                onClick={() => resetZoom(false)}
                className={`hidden min-h-[34px] cursor-pointer border px-2.5 py-1 sm:inline-block ${divider} hover:opacity-80`}
              >
                1:1 [0]
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close viewer"
                className={`min-h-[38px] cursor-pointer border px-2.5 py-1 transition-colors sm:min-h-[34px] ${divider} hover:opacity-80`}
              >
                Close<span className="hidden sm:inline"> [Esc]</span>
              </button>
            </div>
          </header>

          {/* Interactive Pinch-Zoom Stage */}
          <div
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUpOrCancel}
            onPointerCancel={handlePointerUpOrCancel}
            onDoubleClick={(e) => handleDoubleTap(e.clientX, e.clientY)}
            className={`relative flex flex-1 touch-none select-none items-center justify-center overflow-hidden ${
              isZoomed ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
            }`}
          >
            {/* Previous / Next Controls (touch & TV friendly) */}
            {hasPrev && !isZoomed && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goPrev();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label="Previous plate"
                className={`absolute left-2 z-20 flex min-h-[42px] min-w-[42px] cursor-pointer items-center justify-center border font-mono text-sm backdrop-blur-xs sm:left-4 md:min-h-[44px] md:min-w-[44px] tv:left-8 tv:px-5 tv:py-4 tv:text-lg ${divider} ${
                  darkroom ? "bg-[#0E110E]/75" : "bg-[#FAF7F0]/80"
                }`}
              >
                ←
              </button>
            )}
            {hasNext && !isZoomed && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goNext();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label="Next plate"
                className={`absolute right-2 z-20 flex min-h-[42px] min-w-[42px] cursor-pointer items-center justify-center border font-mono text-sm backdrop-blur-xs sm:right-4 md:min-h-[44px] md:min-w-[44px] tv:right-8 tv:px-5 tv:py-4 tv:text-lg ${divider} ${
                  darkroom ? "bg-[#0E110E]/75" : "bg-[#FAF7F0]/80"
                }`}
              >
                →
              </button>
            )}

            <motion.div
              style={{
                x,
                y,
                scale,
                backfaceVisibility: "visible",
              }}
              className={
                isZoomed || resolutionState === "full"
                  ? "flex items-center justify-center"
                  : "flex items-center justify-center will-change-transform"
              }
            >
              <img
                key={`${photo.id}-${resolutionState === "full" ? "full" : "preview"}`}
                ref={imgRef}
                src={
                  resolutionState === "full"
                    ? getResolvedOriginalUrl(photo)
                    : photo.previewUrl
                }
                alt={photo.title}
                loading="eager"
                decoding="async"
                draggable={false}
                onLoad={(e) => {
                  const imgEl = e.currentTarget;
                  if (imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
                    setDecodedDims({
                      width: imgEl.naturalWidth,
                      height: imgEl.naturalHeight,
                    });
                  }
                }}
                style={{
                  aspectRatio: `${photo.aspectRatio}`,
                  backgroundColor: photo.dominantColor,
                  imageRendering: "auto",
                  backfaceVisibility: "visible",
                }}
                className="max-h-[calc(100dvh-200px)] max-w-[94vw] object-contain sm:max-h-[calc(100dvh-160px)] tv:max-h-[calc(100dvh-180px)]"
              />
            </motion.div>

            {/* Slide-in EXIF Telemetry Drawer */}
            <AnimatePresence>
              {showExifDrawer && (
                <motion.aside
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 24 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`absolute left-3 right-3 top-3 z-30 max-h-[calc(100%-1.5rem)] overflow-y-auto border p-4 backdrop-blur-sm sm:left-auto sm:right-4 sm:top-4 sm:w-80 sm:p-5 tv:w-96 ${divider} ${
                    darkroom ? "bg-[#0E110E]/92" : "bg-[#FAF7F0]/95"
                  }`}
                >
                  <p className={`font-mono text-[10px] uppercase tracking-[0.18em] ${inkMuted}`}>
                    Plate Telemetry
                  </p>
                  <h2 className="mt-1.5 text-base font-medium tracking-[-0.01em] tv:text-lg">
                    {photo.title}
                  </h2>

                  <dl className="mt-4 space-y-2.5 font-mono text-[11px] tv:text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className={inkMuted}>Camera</dt>
                      <dd className="text-right">{photo.exif.camera}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className={inkMuted}>Lens</dt>
                      <dd className="text-right">{photo.exif.lens}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className={inkMuted}>Focal</dt>
                      <dd>{photo.exif.focalLength}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className={inkMuted}>Aperture</dt>
                      <dd>{photo.exif.aperture}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className={inkMuted}>Shutter</dt>
                      <dd>{photo.exif.shutter}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className={inkMuted}>ISO</dt>
                      <dd>{photo.exif.iso}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className={inkMuted}>Native</dt>
                      <dd>
                        {photo.width} × {photo.height}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className={inkMuted}>Captured</dt>
                      <dd>{formatTakenDate(photo.exif.takenAt)}</dd>
                    </div>
                  </dl>
                </motion.aside>
              )}
            </AnimatePresence>
          </div>

          {/* Whisper-Quiet Bottom Telemetry Bar */}
          <footer
            className={`relative z-20 flex flex-col gap-2.5 border-t px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 sm:px-5 md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-3 md:px-8 md:py-3 tv:px-12 ${divider}`}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium tracking-[-0.01em] tv:text-base">
                {photo.title}
              </p>
              <p className={`truncate font-mono text-[10px] sm:text-[11px] tv:text-xs ${inkMuted}`}>
                {photo.exif.camera} · {photo.exif.lens}
              </p>
            </div>

            <div className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto font-mono text-[10px] sm:flex-wrap sm:gap-2.5 sm:overflow-visible sm:text-[11px] tv:gap-3 tv:text-xs">
              <span className={`shrink-0 ${inkMuted}`}>
                {photo.exif.aperture} · {photo.exif.shutter} · ISO{" "}
                {photo.exif.iso} · {photo.exif.focalLength}
              </span>

              <span
                className={`shrink-0 border px-2 py-1 uppercase tracking-[0.08em] ${divider} ${
                  resolutionState === "full" ? inkPrimary : inkMuted
                }`}
              >
                {resolutionState === "full"
                  ? "FULL RES"
                  : resolutionState === "loading"
                  ? "LOADING FULL RES…"
                  : "1800PX PREVIEW"}
                {decodedDims
                  ? ` · ${decodedDims.width} × ${decodedDims.height}`
                  : ""}
              </span>

              <span className={`shrink-0 border px-2 py-1 ${divider}`}>
                {zoomLabel}
              </span>

              {!isMockMode && onToggleFeatured && !photo.private && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleFeatureClick}
                  className={`min-h-[36px] shrink-0 cursor-pointer border px-2.5 py-1 uppercase tracking-[0.08em] transition-colors sm:min-h-[32px] ${divider} hover:opacity-80 disabled:opacity-45`}
                >
                  {photo.featured ? "Featured ✓" : "Feature"}
                </button>
              )}

              {!isMockMode && onTogglePrivate && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handlePrivateClick}
                  className={`min-h-[36px] shrink-0 cursor-pointer border px-2.5 py-1 uppercase tracking-[0.08em] transition-colors sm:min-h-[32px] ${divider} hover:opacity-80 disabled:opacity-45`}
                >
                  {photo.private ? "Private ✓ (Make Public)" : "Make Private"}
                </button>
              )}

              {!isMockMode && onDeletePhoto && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleDeleteClick}
                  className={`min-h-[36px] shrink-0 cursor-pointer border px-2.5 py-1 uppercase tracking-[0.08em] transition-colors sm:min-h-[32px] ${
                    confirmDelete
                      ? "border-[#8B2E2E] text-[#8B2E2E]"
                      : divider
                  } hover:opacity-80 disabled:opacity-45`}
                >
                  {confirmDelete ? "Confirm Delete" : "Delete"}
                </button>
              )}

              {showPinPrompt && (
                <form
                  onSubmit={handlePinSubmit}
                  className="flex shrink-0 items-center gap-1.5"
                >
                  <input
                    type="password"
                    inputMode="numeric"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="PIN"
                    autoFocus
                    className={`w-20 border bg-transparent px-2 py-1 text-[11px] focus:outline-none ${divider}`}
                  />
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className={`min-h-[34px] cursor-pointer border px-2 py-1 uppercase tracking-[0.08em] ${divider}`}
                  >
                    OK
                  </button>
                </form>
              )}

              {actionError && (
                <span className="shrink-0 text-[10px] text-[#8B2E2E]">
                  {actionError}
                </span>
              )}

              {vaultOnline ? (
                <a
                  href={getResolvedOriginalUrl(photo)}
                  download={photo.originalFilename || true}
                  className={`inline-flex min-h-[36px] shrink-0 items-center border px-3 py-1 uppercase tracking-[0.1em] transition-colors sm:min-h-[32px] ${divider} hover:opacity-80`}
                >
                  Download Master
                </a>
              ) : (
                <span
                  aria-disabled="true"
                  className={`shrink-0 border px-3 py-1 uppercase tracking-[0.08em] opacity-65 ${divider} ${inkMuted}`}
                >
                  Vault Offline (Preview Only)
                </span>
              )}
            </div>
          </footer>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
