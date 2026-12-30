import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Copy,
  Download,
  Film,
  Frame,
  Loader2,
  X,
} from 'lucide-react';
import type {
  FrameState,
  GradientDoc,
  ImageExportFormat,
  VideoResolutionKey,
} from '../types/gradient';
import { GradientRenderer, type FrameViewport } from '../engine/renderer';
import {
  computeVideoDimensions,
  copyImageToClipboard,
  downloadBlob,
  estimateImageBytes,
  exportImageBlob,
  formatFileSize,
  recordVideoLoop,
} from '../engine/exporter';
import { getFrameDisplayLabel } from '../data/frames';
import { autoNameGradient } from '../data/palettes';
import { Slider } from './ui/Slider';
import { SizePopover } from './SizePopover';

export interface ExportModalProps {
  open: boolean;
  doc: GradientDoc;
  currentPhase: number;
  onClose: () => void;
  onChangeFrame: (frame: FrameState) => void;
  onChangeLoopDuration: (duration: number) => void;
  onCommit: () => void;
  onToast: (message: string) => void;
}

type ExportTab = 'image' | 'video';

const IMAGE_SCALES = [0.5, 1, 2, 3, 4] as const;
const IMAGE_FORMATS: Array<{ id: ImageExportFormat; label: string }> = [
  { id: 'png', label: 'PNG' },
  { id: 'jpg', label: 'JPG' },
  { id: 'webp', label: 'WebP' },
];
const VIDEO_RESOLUTIONS: Array<{ id: VideoResolutionKey; label: string }> = [
  { id: '720p', label: '720p' },
  { id: '1080p', label: '1080p' },
  { id: '1440p', label: '1440p' },
  { id: '4k', label: '4K' },
];
const VIDEO_LOOPS: Array<1 | 2 | 3> = [1, 2, 3];
const VIDEO_FPS: Array<30 | 60> = [30, 60];

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gradient'
  );
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  doc,
  currentPhase,
  onClose,
  onChangeFrame,
  onChangeLoopDuration,
  onCommit,
  onToast,
}) => {
  const [tab, setTab] = useState<ExportTab>('image');
  const [scale, setScale] = useState<number>(1);
  const [format, setFormat] = useState<ImageExportFormat>('png');
  const [videoRes, setVideoRes] = useState<VideoResolutionKey>('1080p');
  const [loops, setLoops] = useState<1 | 2 | 3>(1);
  const [fps, setFps] = useState<30 | 60>(60);

  const [isDownloading, setIsDownloading] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const sizeBtnRef = useRef<HTMLButtonElement>(null);
  const [sizeAnchor, setSizeAnchor] = useState<DOMRect | null>(null);

  // Preview stage & WebGL renderer
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<GradientRenderer | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewBox, setPreviewBox] = useState<{ w: number; h: number }>({
    w: 360,
    h: 220,
  });

  // Keep latest doc & tab in refs for animation loop
  const docRef = useRef(doc);
  docRef.current = doc;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const phaseRef = useRef(currentPhase);
  if (!open) {
    phaseRef.current = currentPhase;
  }

  // Cancel any active recording if modal unmounts or closes
  useEffect(() => {
    if (!open && abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setIsRecording(false);
      setRecordProgress(0);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  // Escape to close (unless SizePopover is open — it handles Escape first)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sizeAnchor && !isRecording) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose, sizeAnchor, isRecording]);

  // Measure preview container to compute exact aspect-accurate box
  useEffect(() => {
    if (!open) return;
    const el = previewContainerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const pad = 28;
      const availW = Math.max(80, rect.width - pad * 2);
      const availH = Math.max(80, rect.height - pad * 2);
      const aspect = doc.frame.w / Math.max(1, doc.frame.h);

      let w = availW;
      let h = w / aspect;
      if (h > availH) {
        h = availH;
        w = h * aspect;
      }
      setPreviewBox({
        w: Math.max(24, Math.round(w)),
        h: Math.max(24, Math.round(h)),
      });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, doc.frame.w, doc.frame.h]);

  // Mount dedicated preview GradientRenderer when modal is open (with error guard)
  useEffect(() => {
    if (!open) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    let renderer: GradientRenderer | null = null;
    try {
      renderer = new GradientRenderer(canvas);
      rendererRef.current = renderer;
      setPreviewError(null);
    } catch (err) {
      rendererRef.current = null;
      setPreviewError(
        err instanceof Error ? err.message : 'Unable to initialize WebGL2 preview.'
      );
      return;
    }

    return () => {
      try {
        renderer?.dispose();
      } catch {
        // Ignore cleanup errors
      }
      rendererRef.current = null;
    };
  }, [open]);

  // Render preview (static or live animated when on Video loop tab or motion enabled)
  useEffect(() => {
    if (!open) return;
    const renderer = rendererRef.current;
    if (!renderer) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const viewport: FrameViewport = {
      frameX: 0,
      frameY: 0,
      frameW: previewBox.w,
      frameH: previewBox.h,
      canvasW: previewBox.w,
      canvasH: previewBox.h,
      dpr,
    };

    const shouldAnimate = tab === 'video' || doc.motion.enabled;
    const buildPreviewDoc = (base: GradientDoc): GradientDoc =>
      tabRef.current === 'video'
        ? {
            ...base,
            motion: {
              ...base.motion,
              enabled: true,
              amount: Math.max(0.05, base.motion.amount || 0.5),
            },
          }
        : base;

    if (!shouldAnimate) {
      try {
        renderer.render(buildPreviewDoc(doc), viewport, phaseRef.current);
      } catch (err) {
        setPreviewError(
          err instanceof Error ? err.message : 'Preview render failed.'
        );
      }
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    const startPhase = phaseRef.current;

    const tick = (now: number) => {
      const current = docRef.current;
      const durMs = Math.max(1000, current.motion.duration * 1000);
      const elapsed = now - startTime;
      const phase = (startPhase + elapsed / durMs) % 1;
      phaseRef.current = phase;
      try {
        renderer.render(buildPreviewDoc(current), viewport, phase);
      } catch (err) {
        setPreviewError(
          err instanceof Error ? err.message : 'Preview render failed.'
        );
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, doc, tab, previewBox.w, previewBox.h]);

  const frameLabel = useMemo(() => getFrameDisplayLabel(doc.frame), [doc.frame]);
  const outW = Math.max(1, Math.round(doc.frame.w * scale));
  const outH = Math.max(1, Math.round(doc.frame.h * scale));
  const estSize = useMemo(
    () => formatFileSize(estimateImageBytes(outW, outH, format)),
    [outW, outH, format]
  );
  const videoDims = useMemo(
    () => computeVideoDimensions(doc.frame.w, doc.frame.h, videoRes),
    [doc.frame.w, doc.frame.h, videoRes]
  );

  if (!open) return null;

  const handleCopyImage = async () => {
    if (isCopying || isDownloading) return;
    setIsCopying(true);
    try {
      await copyImageToClipboard(doc, scale, phaseRef.current);
      onToast('Image copied');
    } catch {
      onToast('Could not copy image to clipboard');
    } finally {
      setIsCopying(false);
    }
  };

  const handleDownloadImage = async () => {
    if (isDownloading || isCopying) return;
    setIsDownloading(true);
    try {
      const blob = await exportImageBlob(doc, scale, format, phaseRef.current);
      const nameSlug = slugify(autoNameGradient(doc));
      downloadBlob(blob, `world-of-gradients-${nameSlug}-${outW}x${outH}.${format}`);
      onToast(`${format.toUpperCase()} downloaded`);
    } catch {
      onToast('Export failed');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleRecordVideo = async () => {
    if (isRecording) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsRecording(true);
    setRecordProgress(0);

    try {
      const { blob, ext } = await recordVideoLoop({
        doc: { ...doc, motion: { ...doc.motion, enabled: true } },
        resolution: videoRes,
        durationSec: doc.motion.duration,
        loops,
        fps,
        onProgress: (p: number) => setRecordProgress(Math.max(0, Math.min(1, p))),
        signal: controller.signal,
      });

      if (!controller.signal.aborted) {
        const nameSlug = slugify(autoNameGradient(doc));
        downloadBlob(
          blob,
          `world-of-gradients-${nameSlug}-${videoDims.w}x${videoDims.h}-${doc.motion.duration * loops}s.${ext}`
        );
        onToast(`Video loop downloaded (.${ext})`);
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        onToast('Recording cancelled');
      } else {
        onToast('Video recording failed in this browser');
      }
    } finally {
      abortRef.current = null;
      setIsRecording(false);
      setRecordProgress(0);
    }
  };

  const handleCancelRecording = () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
  };

  const openSizePopover = () => {
    if (isRecording) return;
    if (sizeAnchor) {
      setSizeAnchor(null);
      return;
    }
    if (sizeBtnRef.current) {
      setSizeAnchor(sizeBtnRef.current.getBoundingClientRect());
    }
  };

  const totalVideoSeconds = doc.motion.duration * loops;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export gradient"
      onClick={() => {
        if (!isRecording) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 70,
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="surface-raised"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 820,
          maxHeight: 'calc(100vh - 32px)',
          overflowY: 'auto',
          borderRadius: 16,
          padding: '18px 20px 20px',
          animation: 'popIn 150ms var(--ease-out-soft)',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 16,
            marginBottom: 16,
          }}
        >
          <div>
            <h2
              style={{
                margin: 0,
                fontSize: 16,
                fontWeight: 600,
                color: 'var(--color-fg)',
                letterSpacing: '-0.01em',
              }}
            >
              Export
            </h2>
            <p
              style={{
                margin: '3px 0 0',
                fontSize: 12.5,
                color: 'var(--color-fg-muted)',
              }}
            >
              Pin-sharp at any size: rendered at the exact resolution, never upscaled.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!isRecording) onClose();
            }}
            disabled={isRecording}
            aria-label="Close export modal"
            className="icon-btn"
          >
            <X size={16} />
          </button>
        </div>

        {/* Two-column body */}
        <div className="wog-export-grid">
          {/* Left column: live aspect-accurate WebGL preview */}
          <div
            ref={previewContainerRef}
            style={{
              position: 'relative',
              minHeight: 340,
              borderRadius: 12,
              backgroundColor: 'var(--color-stage)',
              border: '1px solid var(--color-line)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: previewBox.w,
                height: previewBox.h,
                borderRadius: 4,
                overflow: 'hidden',
                boxShadow:
                  '0 0 0 1px rgba(255, 255, 255, 0.12), 0 14px 36px -8px rgba(0, 0, 0, 0.75)',
                flexShrink: 0,
              }}
            >
              <canvas
                ref={previewCanvasRef}
                aria-label="Export preview"
                style={{
                  display: previewError ? 'none' : 'block',
                  width: previewBox.w,
                  height: previewBox.h,
                }}
              />
              {previewError && (
                <div
                  style={{
                    width: previewBox.w,
                    height: previewBox.h,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 16,
                    textAlign: 'center',
                    fontSize: 12,
                    color: 'var(--color-fg-muted)',
                    backgroundColor: 'var(--color-control)',
                  }}
                >
                  Preview unavailable: {previewError.split('\n')[0]}
                </div>
              )}
            </div>

            <div
              className="font-mono tabular"
              style={{
                position: 'absolute',
                bottom: 10,
                left: 12,
                right: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 11,
                color: 'var(--color-fg-subtle)',
                pointerEvents: 'none',
              }}
            >
              <span>
                {frameLabel.name} · {frameLabel.ratio}
              </span>
              <span>
                {tab === 'image'
                  ? `${outW} × ${outH} px`
                  : `${videoDims.w} × ${videoDims.h} px · ${fps} fps`}
              </span>
            </div>
          </div>

          {/* Right column: controls */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Image | Video loop switcher */}
              <div
                role="tablist"
                aria-label="Export type"
                className="segmented"
                style={{ gridTemplateColumns: '1fr 1fr' }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'image'}
                  disabled={isRecording}
                  onClick={() => setTab('image')}
                  className={`segmented-item${tab === 'image' ? ' active' : ''}`}
                >
                  Image
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'video'}
                  disabled={isRecording}
                  onClick={() => setTab('video')}
                  className={`segmented-item${tab === 'video' ? ' active' : ''}`}
                >
                  Video loop
                </button>
              </div>

              {/* Size selector (shared by both tabs) */}
              <div>
                <FieldHeader label="Size" />
                <button
                  ref={sizeBtnRef}
                  type="button"
                  disabled={isRecording}
                  onClick={openSizePopover}
                  className="surface"
                  style={{
                    width: '100%',
                    height: 34,
                    padding: '0 10px',
                    borderRadius: 8,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12.5,
                    color: 'var(--color-fg)',
                    transition: 'background-color 120ms var(--ease-out-soft)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                    <Frame size={13.5} style={{ color: 'var(--color-fg-muted)' }} />
                    <span style={{ fontWeight: 500 }}>{frameLabel.name}</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span
                      className="font-mono tabular"
                      style={{ fontSize: 11.5, color: 'var(--color-fg-muted)' }}
                    >
                      {doc.frame.w} × {doc.frame.h}
                    </span>
                    <ChevronDown size={13} style={{ color: 'var(--color-fg-subtle)' }} />
                  </span>
                </button>
              </div>

              {tab === 'image' ? (
                <>
                  {/* Resolution scale */}
                  <div>
                    <FieldHeader label="Resolution" value={`${outW} × ${outH} px`} />
                    <div
                      role="radiogroup"
                      aria-label="Resolution scale"
                      className="segmented"
                      style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}
                    >
                      {IMAGE_SCALES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          role="radio"
                          aria-checked={scale === s}
                          onClick={() => setScale(s)}
                          className={`segmented-item font-mono tabular${
                            scale === s ? ' active' : ''
                          }`}
                        >
                          {s}×
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* File type */}
                  <div>
                    <FieldHeader label="File type" value={estSize} />
                    <div
                      role="radiogroup"
                      aria-label="File type"
                      className="segmented"
                      style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}
                    >
                      {IMAGE_FORMATS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          role="radio"
                          aria-checked={format === f.id}
                          onClick={() => setFormat(f.id)}
                          className={`segmented-item${format === f.id ? ' active' : ''}`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Video resolution */}
                  <div>
                    <FieldHeader
                      label="Resolution"
                      value={`${videoDims.w} × ${videoDims.h} px`}
                    />
                    <div
                      role="radiogroup"
                      aria-label="Video resolution"
                      className="segmented"
                      style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
                    >
                      {VIDEO_RESOLUTIONS.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          role="radio"
                          aria-checked={videoRes === r.id}
                          disabled={isRecording}
                          onClick={() => setVideoRes(r.id)}
                          className={`segmented-item${videoRes === r.id ? ' active' : ''}`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Loop length slider */}
                  <div style={{ pointerEvents: isRecording ? 'none' : 'auto', opacity: isRecording ? 0.5 : 1 }}>
                    <Slider
                      label="Loop length"
                      value={doc.motion.duration}
                      min={3}
                      max={40}
                      step={1}
                      formatValue={(v) => `${Math.round(v)} s`}
                      onChange={(v) => onChangeLoopDuration(Math.round(v))}
                      onCommit={onCommit}
                    />
                  </div>

                  {/* Loops & FPS row */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 10,
                    }}
                  >
                    <div>
                      <FieldHeader label="Loops" />
                      <div
                        role="radiogroup"
                        aria-label="Number of loops"
                        className="segmented"
                        style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}
                      >
                        {VIDEO_LOOPS.map((l) => (
                          <button
                            key={l}
                            type="button"
                            role="radio"
                            aria-checked={loops === l}
                            disabled={isRecording}
                            onClick={() => setLoops(l)}
                            className={`segmented-item font-mono tabular${
                              loops === l ? ' active' : ''
                            }`}
                          >
                            {l}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <FieldHeader label="Frames/s" />
                      <div
                        role="radiogroup"
                        aria-label="Frames per second"
                        className="segmented"
                        style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}
                      >
                        {VIDEO_FPS.map((f) => (
                          <button
                            key={f}
                            type="button"
                            role="radio"
                            aria-checked={fps === f}
                            disabled={isRecording}
                            onClick={() => setFps(f)}
                            className={`segmented-item font-mono tabular${
                              fps === f ? ' active' : ''
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <p
                    style={{
                      margin: 0,
                      fontSize: 11.5,
                      lineHeight: 1.45,
                      color: 'var(--color-fg-subtle)',
                    }}
                  >
                    A seamlessly looping video file of {totalVideoSeconds} s. Recorded in
                    real time, so keep this tab open. Tip: less grain gives a sharper video.
                  </p>
                </>
              )}
            </div>

            {/* Footer actions */}
            <div style={{ paddingTop: 4 }}>
              {tab === 'image' ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    onClick={handleCopyImage}
                    disabled={isCopying || isDownloading}
                    className="surface"
                    style={{
                      height: 36,
                      padding: '0 14px',
                      borderRadius: 9,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      fontSize: 12.5,
                      fontWeight: 500,
                      color: 'var(--color-fg)',
                    }}
                  >
                    {isCopying ? (
                      <Loader2 size={14} style={{ animation: 'spin 0.9s linear infinite' }} />
                    ) : (
                      <Copy size={13.5} />
                    )}
                    Copy
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadImage}
                    disabled={isDownloading || isCopying}
                    className="primary-fill"
                    style={{
                      flex: 1,
                      height: 36,
                      padding: '0 16px',
                      borderRadius: 9,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 7,
                      fontSize: 12.5,
                      fontWeight: 600,
                    }}
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 size={14} style={{ animation: 'spin 0.9s linear infinite' }} />
                        Rendering…
                      </>
                    ) : (
                      <>
                        <Download size={14} />
                        Download {format.toUpperCase()}
                      </>
                    )}
                  </button>
                </div>
              ) : isRecording ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      color: 'var(--color-fg-muted)',
                    }}
                  >
                    <span>Recording seamless loop…</span>
                    <span className="font-mono tabular">
                      {Math.round(recordProgress * 100)}%
                    </span>
                  </div>
                  <div
                    style={{
                      width: '100%',
                      height: 6,
                      borderRadius: 9999,
                      backgroundColor: 'rgba(255, 255, 255, 0.08)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.round(recordProgress * 100)}%`,
                        height: '100%',
                        backgroundColor: 'var(--color-fg)',
                        borderRadius: 9999,
                        transition: 'width 120ms linear',
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelRecording}
                    className="surface"
                    style={{
                      width: '100%',
                      height: 34,
                      borderRadius: 9,
                      fontSize: 12.5,
                      fontWeight: 500,
                      color: 'var(--color-fg)',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleRecordVideo}
                  className="primary-fill"
                  style={{
                    width: '100%',
                    height: 36,
                    padding: '0 16px',
                    borderRadius: 9,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 7,
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  <Film size={14} />
                  Record loop
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {sizeAnchor && (
        <SizePopover
          frame={doc.frame}
          anchorRect={sizeAnchor}
          placement="bottom"
          triggerRef={sizeBtnRef}
          onChange={onChangeFrame}
          onClose={() => setSizeAnchor(null)}
        />
      )}

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .wog-export-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
          gap: 18px;
          align-items: stretch;
        }
        @media (max-width: 720px) {
          .wog-export-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>,
    document.body
  );
};

const FieldHeader: React.FC<{ label: string; value?: string }> = ({ label, value }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 6,
    }}
  >
    <span style={{ fontSize: 12, fontWeight: 500, color: 'rgba(243, 242, 238, 0.85)' }}>
      {label}
    </span>
    {value && (
      <span className="font-mono tabular" style={{ fontSize: 11.5, color: 'var(--color-fg-muted)' }}>
        {value}
      </span>
    )}
  </div>
);
