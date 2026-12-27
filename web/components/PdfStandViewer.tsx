"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Pause,
  Play,
  Share2,
  Sun,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ArrangementManifest } from "@/lib/types";
import { usePreferredInstrument } from "@/lib/usePreferredInstrument";

interface PdfStandViewerProps {
  arrangement: ArrangementManifest;
  initialPartId?: string;
}

interface ViewerOption {
  id: string;
  label: string;
  transposition?: string;
  pdf: string;
  mxl?: string;
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function PdfStandViewer({
  arrangement,
  initialPartId,
}: PdfStandViewerProps) {
  const router = useRouter();
  const [preferredInstrument, setPreferredInstrument] =
    usePreferredInstrument();

  const options: ViewerOption[] = useMemo(() => {
    const list: ViewerOption[] = [
      {
        id: "full",
        label: "Full Score",
        pdf: arrangement.fullScore.pdf,
        mxl: arrangement.fullScore.mxl,
      },
    ];
    for (const part of arrangement.parts) {
      list.push({
        id: part.id,
        label: part.name,
        transposition: part.transposition,
        pdf: part.pdf,
        mxl: part.mxl,
      });
    }
    return list;
  }, [arrangement]);

  const [manualPartId, setManualPartId] = useState<string | null>(() =>
    initialPartId && options.some((o) => o.id === initialPartId)
      ? initialPartId
      : null
  );

  const selectedPartId = useMemo(() => {
    if (manualPartId && options.some((o) => o.id === manualPartId)) {
      return manualPartId;
    }
    if (preferredInstrument) {
      const match = arrangement.parts.find(
        (p) =>
          p.name.trim().toLowerCase() ===
          preferredInstrument.trim().toLowerCase()
      );
      if (match) return match.id;
    }
    return "full";
  }, [arrangement.parts, manualPartId, options, preferredInstrument]);

  const [hudVisible, setHudVisible] = useState(true);
  const [twoUpMode, setTwoUpMode] = useState<"auto" | "single" | "double">(
    "auto"
  );
  const [zoom, setZoom] = useState<number>(1);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [loadingPdf, setLoadingPdf] = useState<boolean>(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(
    { width: 0, height: 0 }
  );
  const [turnFlash, setTurnFlash] = useState<"left" | "right" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(
    arrangement.durationSec || 0
  );

  // PDF refs
  const stageRef = useRef<HTMLDivElement | null>(null);
  const leftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const pdfCacheRef = useRef<Map<string, PDFDocumentProxy>>(new Map());
  const renderTasksRef = useRef<Array<{ cancel: () => void }>>([]);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(
    null
  );

  const activeOption = useMemo(
    () => options.find((o) => o.id === selectedPartId) || options[0],
    [options, selectedPartId]
  );

  const isLandscapeTwoUp = useMemo(() => {
    if (numPages <= 1) return false;
    if (twoUpMode === "single") return false;
    if (twoUpMode === "double") return true;
    return stageSize.width > stageSize.height && stageSize.width >= 820;
  }, [numPages, stageSize.height, stageSize.width, twoUpMode]);

  const stepSize = isLandscapeTwoUp ? 2 : 1;

  const visiblePages = useMemo(() => {
    if (numPages <= 0) return [];
    const pages = [currentPage];
    if (isLandscapeTwoUp && currentPage + 1 <= numPages) {
      pages.push(currentPage + 1);
    }
    return pages;
  }, [currentPage, isLandscapeTwoUp, numPages]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2200);
  }, []);

  const flashDirection = useCallback((dir: "left" | "right") => {
    setTurnFlash(dir);
    window.setTimeout(() => {
      setTurnFlash((prev) => (prev === dir ? null : prev));
    }, 340);
  }, []);

  const goNext = useCallback(() => {
    if (numPages <= 0) return;
    setCurrentPage((prev) => {
      const next = prev + stepSize;
      if (next > numPages) return prev;
      flashDirection("right");
      return next;
    });
  }, [flashDirection, numPages, stepSize]);

  const goPrev = useCallback(() => {
    if (numPages <= 0) return;
    setCurrentPage((prev) => {
      if (prev <= 1) return prev;
      flashDirection("left");
      return Math.max(1, prev - stepSize);
    });
  }, [flashDirection, numPages, stepSize]);

  // Measure available stage dimensions via ResizeObserver
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let rafId = 0;

    const update = () => {
      const style = window.getComputedStyle(el);
      const padX =
        parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const padY =
        parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      const width = Math.max(0, Math.floor(el.clientWidth - padX));
      const height = Math.max(0, Math.floor(el.clientHeight - padY));
      setStageSize((prev) =>
        prev.width === width && prev.height === height
          ? prev
          : { width, height }
      );
    };

    update();
    const observer = new ResizeObserver(() => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(update);
    });
    observer.observe(el);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [hudVisible]);

  // Screen Wake Lock API to keep iPad awake on the music stand
  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: {
          request: (
            type: "screen"
          ) => Promise<{
            release: () => Promise<void>;
            addEventListener: (ev: string, fn: () => void) => void;
          }>;
        };
      };
      if (!nav.wakeLock) return;
      const sentinel = await nav.wakeLock.request("screen");
      wakeLockSentinelRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener("release", () => {
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function acquire() {
      if (cancelled) return;
      await requestWakeLock();
    }
    void acquire();
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void requestWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      wakeLockSentinelRef.current?.release().catch(() => {});
    };
  }, [requestWakeLock]);

  const toggleWakeLock = async () => {
    if (wakeLockActive && wakeLockSentinelRef.current) {
      await wakeLockSentinelRef.current.release().catch(() => {});
      wakeLockSentinelRef.current = null;
      setWakeLockActive(false);
      showToast("Screen wake lock off");
    } else {
      await requestWakeLock();
      showToast("Keeping screen awake");
    }
  };

  // Load PDF document whenever active part changes
  useEffect(() => {
    let cancelled = false;

    async function loadPdf() {
      setLoadingPdf(true);
      setPdfError(null);

      try {
        const cached = pdfCacheRef.current.get(activeOption.pdf);
        if (cached) {
          if (cancelled) return;
          pdfDocRef.current = cached;
          setNumPages(cached.numPages);
          setCurrentPage(1);
          setLoadingPdf(false);
          return;
        }

        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const loadingTask = pdfjs.getDocument({
          url: activeOption.pdf,
          withCredentials: false,
        });
        const doc = await loadingTask.promise;
        if (cancelled) {
          return;
        }
        pdfCacheRef.current.set(activeOption.pdf, doc);
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setCurrentPage(1);
        setLoadingPdf(false);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error ? err.message : "Could not load sheet music PDF";
        setPdfError(msg);
        setLoadingPdf(false);
      }
    }

    loadPdf();
    return () => {
      cancelled = true;
    };
  }, [activeOption.pdf]);

  // Render visible page(s) to high-DPI Retina canvas
  useEffect(() => {
    const doc = pdfDocRef.current;
    if (!doc || loadingPdf || stageSize.width < 40 || stageSize.height < 40) {
      return;
    }

    let cancelled = false;
    // Cancel any in-flight render tasks
    for (const task of renderTasksRef.current) {
      try {
        task.cancel();
      } catch {
        // ignore
      }
    }
    renderTasksRef.current = [];

    async function renderPages() {
      if (!doc) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const count = visiblePages.length;
      const gap = count === 2 ? 6 : 0;
      const maxWidthPerPage = Math.max(120, (stageSize.width - gap) / count);
      const maxHeightPerPage = Math.max(160, stageSize.height);

      const targets: Array<{
        pageNum: number;
        canvas: HTMLCanvasElement | null;
      }> = [
        { pageNum: visiblePages[0], canvas: leftCanvasRef.current },
        ...(visiblePages[1]
          ? [{ pageNum: visiblePages[1], canvas: rightCanvasRef.current }]
          : []),
      ];

      for (const { pageNum, canvas } of targets) {
        if (cancelled || !canvas || !pageNum) continue;
        try {
          const page = await doc.getPage(pageNum);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const fitScale = Math.min(
            maxWidthPerPage / baseViewport.width,
            maxHeightPerPage / baseViewport.height
          );
          const cssScale = Math.max(0.25, fitScale * zoom);
          const cssViewport = page.getViewport({ scale: cssScale });
          const renderViewport = page.getViewport({ scale: cssScale * dpr });

          canvas.width = Math.floor(renderViewport.width);
          canvas.height = Math.floor(renderViewport.height);
          canvas.style.width = `${Math.floor(cssViewport.width)}px`;
          canvas.style.height = `${Math.floor(cssViewport.height)}px`;

          const ctx = canvas.getContext("2d", { alpha: false });
          if (!ctx) continue;

          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          const renderTask = page.render({
            canvasContext: ctx,
            canvas,
            viewport: renderViewport,
          });
          renderTasksRef.current.push(renderTask);
          await renderTask.promise;
        } catch (err) {
          if (
            err &&
            typeof err === "object" &&
            "name" in err &&
            (err as { name: string }).name === "RenderingCancelledException"
          ) {
            return;
          }
        }
      }
    }

    renderPages();
    return () => {
      cancelled = true;
      for (const task of renderTasksRef.current) {
        try {
          task.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [
    loadingPdf,
    stageSize.height,
    stageSize.width,
    visiblePages,
    zoom,
    activeOption.pdf,
  ]);

  // Keyboard & Bluetooth Page-Turn Pedal navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (
        e.key === "ArrowRight" ||
        e.key === "ArrowDown" ||
        e.key === "PageDown" ||
        e.key === " "
      ) {
        e.preventDefault();
        goNext();
      } else if (
        e.key === "ArrowLeft" ||
        e.key === "ArrowUp" ||
        e.key === "PageUp"
      ) {
        e.preventDefault();
        goPrev();
      } else if (e.key === "Home") {
        e.preventDefault();
        setCurrentPage(1);
      } else if (e.key === "End" && numPages > 0) {
        e.preventDefault();
        setCurrentPage(isLandscapeTwoUp ? Math.max(1, numPages - 1) : numPages);
      } else if (e.key === "Escape" || e.key.toLowerCase() === "f") {
        setHudVisible((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNext, goPrev, isLandscapeTwoUp, numPages]);

  // Select a part and persist preferred instrument
  const selectPart = (option: ViewerOption) => {
    setManualPartId(option.id);
    setZoom(1);
    router.replace(
      `/a/${arrangement.id}?part=${encodeURIComponent(option.id)}`,
      { scroll: false }
    );
    if (option.id !== "full") {
      setPreferredInstrument(option.label);
    }
  };

  // Touch swipe handler for iPad page turns
  const onTouchStart = (e: React.TouchEvent) => {
    if (zoom > 1 || e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (zoom > 1 || !touchStartRef.current || e.changedTouches.length !== 1) {
      return;
    }
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  // Audio playback controls
  const toggleAudio = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  };

  const seekAudio = (value: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = value;
    setAudioTime(value);
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${arrangement.title} — ${activeOption.label}`,
          url: shareUrl,
        });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      showToast("Link copied to clipboard");
    } catch {
      showToast("Ready to share from address bar");
    }
  };

  const pageLabel = useMemo(() => {
    if (numPages === 0) return "—";
    if (visiblePages.length === 2) {
      return `${visiblePages[0]}–${visiblePages[1]} / ${numPages}`;
    }
    return `${currentPage} / ${numPages}`;
  }, [currentPage, numPages, visiblePages]);

  const cycleLayout = () => {
    setTwoUpMode((prev) => {
      if (prev === "auto") return isLandscapeTwoUp ? "single" : "double";
      return prev === "double" ? "single" : "double";
    });
  };

  return (
    <div
      className="stand-shell"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Top Music Stand HUD */}
      <header className={`stand-topbar ${hudVisible ? "" : "hidden"}`}>
        <div className="stand-topbar-row">
          <div className="stand-title-block">
            <Link
              id="stand-back-btn"
              href="/"
              className="stand-back-btn"
              aria-label="Back to library"
            >
              <ArrowLeft size={16} />
              <span className="stand-btn-label">Library</span>
            </Link>
            <div className="stand-meta-text">
              <h1 className="stand-song-title">{arrangement.title}</h1>
              <p className="stand-song-sub">
                {[
                  arrangement.composer,
                  arrangement.keySignature,
                  arrangement.timeSignature,
                  arrangement.tempoBpm ? `♩=${arrangement.tempoBpm}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>

          <div className="stand-actions">
            {numPages > 1 && (
              <button
                id="toggle-spread-btn"
                type="button"
                className={`stand-icon-btn ${isLandscapeTwoUp ? "active" : ""}`}
                onClick={cycleLayout}
                title={
                  isLandscapeTwoUp
                    ? "Switch to single page"
                    : "Switch to 2-page spread"
                }
              >
                {isLandscapeTwoUp ? (
                  <BookOpen size={16} />
                ) : (
                  <FileText size={16} />
                )}
                <span className="stand-btn-label">
                  {isLandscapeTwoUp ? "2-Page" : "1-Page"}
                </span>
              </button>
            )}

            <button
              id="wake-lock-btn"
              type="button"
              className={`stand-icon-btn ${wakeLockActive ? "active" : ""}`}
              onClick={toggleWakeLock}
              title="Keep iPad screen awake"
            >
              <Sun size={16} />
            </button>

            <a
              id="open-pdf-btn"
              href={activeOption.pdf}
              target="_blank"
              rel="noopener noreferrer"
              className="stand-icon-btn"
              title="Open raw PDF (Print / forScore / AirPrint)"
            >
              <ExternalLink size={15} />
              <span className="stand-btn-label">PDF</span>
            </a>

            {activeOption.mxl && (
              <a
                href={activeOption.mxl}
                download
                className="stand-icon-btn"
                title="Download MuseScore / MusicXML (.mxl)"
              >
                <Download size={15} />
                <span className="stand-btn-label">.mxl</span>
              </a>
            )}

            <button
              id="share-score-btn"
              type="button"
              className="stand-icon-btn"
              onClick={handleShare}
              title="Share link to this part"
            >
              <Share2 size={15} />
            </button>
          </div>
        </div>

        {/* Part Switcher Strip */}
        <nav className="part-switcher" aria-label="Select instrument part">
          {options.map((opt) => (
            <button
              key={opt.id}
              id={`part-tab-${opt.id}`}
              type="button"
              className={`part-tab ${
                activeOption.id === opt.id ? "active" : ""
              }`}
              onClick={() => selectPart(opt)}
            >
              <span>{opt.label}</span>
              {opt.transposition &&
                !opt.transposition.startsWith("in C") &&
                opt.transposition !== "C" && (
                  <span className="part-tab-badge">{opt.transposition}</span>
                )}
            </button>
          ))}
        </nav>
      </header>

      {/* Sheet Music Canvas Stage */}
      <main
        ref={stageRef}
        className={`stand-stage ${hudVisible ? "with-hud" : ""}`}
      >
        {loadingPdf && (
          <div className="stand-status">
            <div className="stand-spinner" />
            <span>Opening {activeOption.label}…</span>
          </div>
        )}

        {pdfError && !loadingPdf && (
          <div className="stand-status">
            <p style={{ margin: 0, color: "#f5f1e8" }}>
              Could not render sheet music PDF.
            </p>
            <p style={{ margin: 0, fontSize: "0.85rem" }}>{pdfError}</p>
            <a
              href={activeOption.pdf}
              target="_blank"
              rel="noopener noreferrer"
              className="stand-icon-btn"
            >
              <ExternalLink size={15} />
              Open PDF directly
            </a>
          </div>
        )}

        {!loadingPdf && !pdfError && visiblePages.length > 0 && (
          <div
            className={`pages-spread ${
              visiblePages.length === 2 ? "two-up" : ""
            }`}
          >
            <div className="sheet-frame">
              <canvas
                ref={leftCanvasRef}
                aria-label={`${activeOption.label} page ${visiblePages[0]}`}
              />
            </div>
            {visiblePages[1] && (
              <div className="sheet-frame">
                <canvas
                  ref={rightCanvasRef}
                  aria-label={`${activeOption.label} page ${visiblePages[1]}`}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {/* Tap Zones (Left = Prev, Center = Toggle HUD, Right = Next) */}
      {zoom === 1 && !loadingPdf && !pdfError && (
        <div className="tap-zones" aria-hidden="true">
          <button
            type="button"
            className="tap-zone edge"
            onClick={goPrev}
            tabIndex={-1}
            aria-label="Previous page"
          />
          <button
            type="button"
            className="tap-zone center"
            onClick={() => setHudVisible((v) => !v)}
            tabIndex={-1}
            aria-label="Toggle controls"
          />
          <button
            type="button"
            className="tap-zone edge"
            onClick={goNext}
            tabIndex={-1}
            aria-label="Next page"
          />
        </div>
      )}

      {/* Subtle Edge Page-Turn Flash */}
      {turnFlash && (
        <div className={`turn-flash ${turnFlash}`} aria-hidden="true">
          {turnFlash === "left" ? (
            <ChevronLeft size={28} />
          ) : (
            <ChevronRight size={28} />
          )}
        </div>
      )}

      {/* Minimal corner indicator in distraction-free mode */}
      {!hudVisible && numPages > 0 && (
        <div className="quiet-page-pill">
          {activeOption.label} · {pageLabel}
        </div>
      )}

      {toast && <div className="toast-banner">{toast}</div>}

      {/* Hidden Audio Element */}
      {arrangement.audio && (
        <audio
          ref={audioRef}
          src={arrangement.audio}
          preload="metadata"
          onPlay={() => setAudioPlaying(true)}
          onPause={() => setAudioPlaying(false)}
          onEnded={() => setAudioPlaying(false)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d)) setAudioDuration(d);
          }}
          onTimeUpdate={(e) => setAudioTime(e.currentTarget.currentTime)}
        />
      )}

      {/* Bottom Dock: Page Turns, Zoom, & Audio Preview */}
      <footer className={`stand-dock ${hudVisible ? "" : "hidden"}`}>
        <div className="dock-group">
          <button
            id="prev-page-btn"
            type="button"
            className="stand-icon-btn"
            onClick={goPrev}
            disabled={currentPage <= 1}
            aria-label="Previous page"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="page-readout">Page {pageLabel}</span>
          <button
            id="next-page-btn"
            type="button"
            className="stand-icon-btn"
            onClick={goNext}
            disabled={currentPage + stepSize > numPages}
            aria-label="Next page"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {arrangement.audio && (
          <div className="dock-audio">
            <button
              id="dock-audio-toggle"
              type="button"
              className="dock-play-btn"
              onClick={toggleAudio}
              aria-label={audioPlaying ? "Pause audio" : "Play audio preview"}
            >
              {audioPlaying ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <input
              type="range"
              className="dock-audio-slider"
              min={0}
              max={audioDuration || 1}
              step={0.1}
              value={audioTime}
              onChange={(e) => seekAudio(Number(e.target.value))}
              aria-label="Audio playback position"
            />
            <span className="dock-audio-time">
              {formatClock(audioTime)} / {formatClock(audioDuration)}
            </span>
          </div>
        )}

        <div className="dock-group">
          <button
            id="zoom-out-btn"
            type="button"
            className="stand-icon-btn"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))}
            disabled={zoom <= 1}
            title="Zoom out"
          >
            <ZoomOut size={16} />
          </button>
          <button
            type="button"
            className="stand-icon-btn"
            onClick={() => setZoom(1)}
            title="Reset zoom to fit screen"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            id="zoom-in-btn"
            type="button"
            className="stand-icon-btn"
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.25).toFixed(2))))}
            disabled={zoom >= 2}
            title="Zoom in"
          >
            <ZoomIn size={16} />
          </button>
        </div>
      </footer>
    </div>
  );
}
