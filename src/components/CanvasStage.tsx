import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import type { GradientDoc } from '../types/gradient';
import { GradientRenderer, type FrameViewport } from '../engine/renderer';
import { getFrameDisplayLabel } from '../data/frames';

export interface CanvasStageProps {
  doc: GradientDoc;
  showFrameMask: boolean;
  selectedMeshId: string | null;
  showMeshPoints: boolean;
  focusMode: boolean;
  viewResetToken: number;
  onSelectMeshId: (id: string | null) => void;
  onUpdateDoc: (updater: (prev: GradientDoc) => GradientDoc, commit?: boolean) => void;
  onCommit: () => void;
  phaseRef: React.MutableRefObject<number>;
  children?: React.ReactNode;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.0;
const MESH_MIN_COORD = -0.15;
const MESH_MAX_COORD = 1.15;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  doc,
  showFrameMask,
  selectedMeshId,
  showMeshPoints,
  focusMode,
  viewResetToken,
  onSelectMeshId,
  onUpdateDoc,
  onCommit,
  phaseRef,
  children,
}) => {
  const stageRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<GradientRenderer | null>(null);

  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({
    w: 960,
    h: 640,
  });
  // Screen-space frame offset (CSS px) used so wheel zoom scales smoothly around cursor
  const [framePan, setFramePan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingCanvas, setIsDraggingCanvas] = useState(false);
  const [draggingMeshId, setDraggingMeshId] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const docRef = useRef(doc);
  docRef.current = doc;
  const framePanRef = useRef(framePan);
  framePanRef.current = framePan;

  const wheelCommitTimerRef = useRef<number | null>(null);

  // Reset screen-space frame pan on explicit Reset view or frame size / style reset
  useEffect(() => {
    setFramePan({ x: 0, y: 0 });
  }, [viewResetToken, doc.frame.w, doc.frame.h]);

  // Recenter frame pan gently when zoom returns to <= 1 via toolbar/keyboard
  useEffect(() => {
    if (Math.abs(doc.view.zoom - 1) < 1e-4 && doc.view.offsetX === 0 && doc.view.offsetY === 0) {
      setFramePan({ x: 0, y: 0 });
    }
  }, [doc.view.zoom, doc.view.offsetX, doc.view.offsetY]);

  // Measure workspace stage via ResizeObserver
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize((prev) =>
          Math.abs(prev.w - rect.width) < 0.5 && Math.abs(prev.h - rect.height) < 0.5
            ? prev
            : { w: rect.width, h: rect.height }
        );
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute base 100%-fit frame dimensions and center inside the stage (CSS pixels)
  const baseLayout = useMemo(() => {
    const padTop = focusMode ? 44 : 52;
    const padBottom = focusMode ? 44 : 88;
    const padX = Math.max(32, Math.min(72, stageSize.w * 0.06));

    const availW = Math.max(80, stageSize.w - padX * 2);
    const availH = Math.max(80, stageSize.h - padTop - padBottom);
    const aspect = doc.frame.w / Math.max(1, doc.frame.h);

    let baseFrameW = availW;
    let baseFrameH = baseFrameW / aspect;
    if (baseFrameH > availH) {
      baseFrameH = availH;
      baseFrameW = baseFrameH * aspect;
    }

    const baseCenterX = stageSize.w / 2;
    const baseCenterY = padTop + availH / 2;

    return { baseFrameW, baseFrameH, baseCenterX, baseCenterY };
  }, [stageSize.w, stageSize.h, doc.frame.w, doc.frame.h, focusMode]);

  const baseLayoutRef = useRef(baseLayout);
  baseLayoutRef.current = baseLayout;

  // Compute zoomed export frame rectangle inside the stage (CSS pixels)
  const viewport = useMemo<FrameViewport>(() => {
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const frameW = baseLayout.baseFrameW * doc.view.zoom;
    const frameH = baseLayout.baseFrameH * doc.view.zoom;

    // Clamp screen pan so the export frame always stays reachable inside the viewport
    const maxPanX = Math.max(stageSize.w * 0.35, frameW * 0.5);
    const maxPanY = Math.max(stageSize.h * 0.35, frameH * 0.5);
    const clampedPanX = clamp(framePan.x, -maxPanX, maxPanX);
    const clampedPanY = clamp(framePan.y, -maxPanY, maxPanY);

    const frameX = baseLayout.baseCenterX + clampedPanX - frameW / 2;
    const frameY = baseLayout.baseCenterY + clampedPanY - frameH / 2;

    return {
      frameX,
      frameY,
      frameW,
      frameH,
      canvasW: stageSize.w,
      canvasH: stageSize.h,
      dpr,
    };
  }, [baseLayout, doc.view.zoom, framePan.x, framePan.y, stageSize.w, stageSize.h]);

  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  // Mount WebGL2 renderer with lightweight error guard
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: GradientRenderer | null = null;
    try {
      renderer = new GradientRenderer(canvas);
      rendererRef.current = renderer;
      setRenderError(null);
      renderer.render(docRef.current, viewportRef.current, phaseRef.current);
    } catch (err) {
      if (renderer) {
        try {
          renderer.dispose();
        } catch {
          // Ignore secondary cleanup errors
        }
      }
      rendererRef.current = null;
      const message =
        err instanceof Error ? err.message : 'Unable to initialize WebGL2 gradient renderer.';
      setRenderError(message);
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
  }, [phaseRef, retryToken]);

  // Immediate render whenever doc or viewport changes
  useLayoutEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    try {
      renderer.render(doc, viewport, phaseRef.current);
      setRenderError((prev) => (prev !== null ? null : prev));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'WebGL2 render failed.';
      setRenderError(message);
    }
  }, [doc, viewport, phaseRef]);

  // Seamless motion loop ONLY when doc.motion.enabled is true
  useEffect(() => {
    if (!doc.motion.enabled) return;

    let rafId = 0;
    let lastNow = performance.now();

    const tick = (now: number) => {
      const dtMs = Math.max(0, now - lastNow);
      lastNow = now;
      const currentDoc = docRef.current;
      const durMs = Math.max(1000, currentDoc.motion.duration * 1000);
      const nextPhase = (phaseRef.current + dtMs / durMs) % 1;
      phaseRef.current = nextPhase;

      const renderer = rendererRef.current;
      if (renderer) {
        try {
          renderer.render(currentDoc, viewportRef.current, nextPhase);
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'WebGL2 render failed.';
          setRenderError(message);
          return;
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [doc.motion.enabled, phaseRef, retryToken]);

  // Non-passive wheel listener for smooth cursor-anchored zoom (0.25..4.0)
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();

      const vp = viewportRef.current;
      const base = baseLayoutRef.current;
      if (vp.frameW <= 0 || vp.frameH <= 0) return;

      const rect = stageEl.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;

      // Normalize delta across mouse wheel and trackpad pinch
      const sensitivity = e.ctrlKey ? 0.0085 : 0.0016;
      const clampedDelta = clamp(e.deltaY, -240, 240);
      const factor = Math.exp(-clampedDelta * sensitivity);

      const oldZoom = docRef.current.view.zoom;
      const nextZoom = clamp(oldZoom * factor, MIN_ZOOM, MAX_ZOOM);
      if (Math.abs(nextZoom - oldZoom) < 1e-5) return;

      // Keep the exact frame UV under the cursor pinned at (cursorX, cursorY)
      const cursorU = (cursorX - vp.frameX) / vp.frameW;
      const cursorV = (cursorY - vp.frameY) / vp.frameH;

      const nextFrameW = base.baseFrameW * nextZoom;
      const nextFrameH = base.baseFrameH * nextZoom;
      const nextFrameX = cursorX - cursorU * nextFrameW;
      const nextFrameY = cursorY - cursorV * nextFrameH;

      let nextPanX = nextFrameX + nextFrameW / 2 - base.baseCenterX;
      let nextPanY = nextFrameY + nextFrameH / 2 - base.baseCenterY;

      // Gently pull back toward centered stage when zooming out at or below 100%
      if (nextZoom <= 1.0 && nextZoom < oldZoom) {
        const pull = Math.max(0, (nextZoom - MIN_ZOOM) / (1.0 - MIN_ZOOM));
        nextPanX *= 0.85 * pull;
        nextPanY *= 0.85 * pull;
      }

      setFramePan({ x: nextPanX, y: nextPanY });

      onUpdateDoc(
        (prev) => ({
          ...prev,
          view: {
            ...prev.view,
            zoom: nextZoom,
          },
        }),
        false
      );

      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
      wheelCommitTimerRef.current = window.setTimeout(() => {
        wheelCommitTimerRef.current = null;
        onCommit();
      }, 260);
    };

    stageEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      stageEl.removeEventListener('wheel', handleWheel);
      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = null;
      }
    };
  }, [onUpdateDoc, onCommit]);

  // Canvas drag-to-pan state
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
    startPanX: number;
    startPanY: number;
    panViewportOnly: boolean;
    moved: boolean;
  } | null>(null);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // In mesh mode while zoomed in, dragging empty canvas pans the frame viewport;
    // in all other modes, dragging explores the infinite gradient via doc.view.offsetX/Y.
    const panViewportOnly = doc.mode === 'mesh' && doc.view.zoom > 1.01;
    panDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startOffsetX: doc.view.offsetX,
      startOffsetY: doc.view.offsetY,
      startPanX: framePanRef.current.x,
      startPanY: framePanRef.current.y,
      panViewportOnly,
      moved: false,
    };
    setIsDraggingCanvas(true);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 1.5) return;
    drag.moved = true;

    if (drag.panViewportOnly) {
      setFramePan({
        x: drag.startPanX + dx,
        y: drag.startPanY + dy,
      });
      return;
    }

    const vp = viewportRef.current;
    const denomW = Math.max(1, vp.frameW);
    const denomH = Math.max(1, vp.frameH);

    // Matches #7 engine contract: dragging right/down increments offsetX/offsetY
    const nextOffsetX = drag.startOffsetX + dx / denomW;
    const nextOffsetY = drag.startOffsetY + dy / denomH;

    onUpdateDoc(
      (prev) => ({
        ...prev,
        view: {
          ...prev.view,
          offsetX: nextOffsetX,
          offsetY: nextOffsetY,
        },
      }),
      false
    );
  };

  const finishCanvasDrag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = panDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const shouldCommit = drag.moved && !drag.panViewportOnly;
    panDragRef.current = null;
    setIsDraggingCanvas(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (shouldCommit) {
      onCommit();
    }
  };

  // Mesh point drag state
  const meshDragRef = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    startPointX: number;
    startPointY: number;
    moved: boolean;
  } | null>(null);

  const handleMeshPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    pointId: string,
    pointX: number,
    pointY: number
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelectMeshId(pointId);
    meshDragRef.current = {
      id: pointId,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPointX: pointX,
      startPointY: pointY,
      moved: false,
    };
    setDraggingMeshId(pointId);
  };

  const handleMeshPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = meshDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 1) return;
    drag.moved = true;

    const vp = viewportRef.current;
    const denomW = Math.max(1, vp.frameW);
    const denomH = Math.max(1, vp.frameH);

    const nextX = clamp(drag.startPointX + dx / denomW, MESH_MIN_COORD, MESH_MAX_COORD);
    const nextY = clamp(drag.startPointY + dy / denomH, MESH_MIN_COORD, MESH_MAX_COORD);

    const targetId = drag.id;
    onUpdateDoc(
      (prev) => ({
        ...prev,
        mesh: prev.mesh.map((m) =>
          m.id === targetId ? { ...m, x: nextX, y: nextY } : m
        ),
      }),
      false
    );
  };

  const finishMeshDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = meshDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    const didMove = drag.moved;
    meshDragRef.current = null;
    setDraggingMeshId(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (didMove) {
      onCommit();
    }
  };

  const frameLabel = useMemo(() => getFrameDisplayLabel(doc.frame), [doc.frame]);
  const { frameX, frameY, frameW, frameH } = viewport;

  // Compute safe non-negative mask panel bounds even when zoomed past stage edges
  const topMaskH = clamp(frameY, 0, stageSize.h);
  const bottomMaskTop = clamp(frameY + frameH, 0, stageSize.h);
  const sideMaskTop = topMaskH;
  const sideMaskH = Math.max(0, bottomMaskTop - topMaskH);
  const leftMaskW = clamp(frameX, 0, stageSize.w);
  const rightMaskLeft = clamp(frameX + frameW, 0, stageSize.w);

  return (
    <main
      ref={stageRef}
      style={{
        position: 'relative',
        flex: 1,
        minWidth: 0,
        height: '100%',
        overflow: 'hidden',
        backgroundColor: 'var(--color-stage)',
      }}
    >
      {/* Full-bleed WebGL2 canvas */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full cursor-grab touch-none select-none"
        aria-label="Gradient canvas: drag to explore, scroll to zoom"
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={finishCanvasDrag}
        onPointerCancel={finishCanvasDrag}
        style={{
          display: 'block',
          width: '100%',
          height: '100%',
          touchAction: 'none',
          userSelect: 'none',
          cursor: isDraggingCanvas ? 'grabbing' : 'grab',
        }}
      />

      {/* Frame Mask ON: 4 translucent dark surround panels + crisp 1px hairline border */}
      {showFrameMask ? (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 10,
          }}
        >
          {/* Top mask */}
          {topMaskH > 0 && (
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: topMaskH,
                backgroundColor: 'rgba(7, 7, 8, 0.72)',
              }}
            />
          )}
          {/* Bottom mask */}
          {bottomMaskTop < stageSize.h && (
            <div
              style={{
                position: 'absolute',
                top: bottomMaskTop,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: 'rgba(7, 7, 8, 0.72)',
              }}
            />
          )}
          {/* Left mask */}
          {leftMaskW > 0 && sideMaskH > 0 && (
            <div
              style={{
                position: 'absolute',
                top: sideMaskTop,
                left: 0,
                width: leftMaskW,
                height: sideMaskH,
                backgroundColor: 'rgba(7, 7, 8, 0.72)',
              }}
            />
          )}
          {/* Right mask */}
          {rightMaskLeft < stageSize.w && sideMaskH > 0 && (
            <div
              style={{
                position: 'absolute',
                top: sideMaskTop,
                left: rightMaskLeft,
                right: 0,
                height: sideMaskH,
                backgroundColor: 'rgba(7, 7, 8, 0.72)',
              }}
            />
          )}
          {/* Crisp 1px hairline border on the export frame edge */}
          <div
            style={{
              position: 'absolute',
              left: frameX,
              top: frameY,
              width: frameW,
              height: frameH,
              boxShadow: '0 0 0 1px rgba(255, 255, 255, 0.14)',
            }}
          />
        </div>
      ) : (
        /* Frame Mask OFF: subtle translucent L-shaped corner crop marks */
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: frameX,
            top: frameY,
            width: frameW,
            height: frameH,
            pointerEvents: 'none',
            zIndex: 10,
          }}
        >
          <CropCorner top left />
          <CropCorner top right />
          <CropCorner bottom left />
          <CropCorner bottom right />
        </div>
      )}

      {/* Top-left frame label above export frame */}
      {!focusMode && (
        <div
          style={{
            position: 'absolute',
            left: clamp(frameX, 12, Math.max(12, stageSize.w - 220)),
            top: clamp(frameY - 24, 10, Math.max(10, stageSize.h - 100)),
            zIndex: 15,
            display: 'flex',
            alignItems: 'baseline',
            gap: 8,
            pointerEvents: 'none',
            textShadow: '0 1px 4px rgba(0, 0, 0, 0.65)',
          }}
        >
          <span
            style={{
              fontSize: 12,
              fontWeight: 500,
              color: 'rgba(243, 242, 238, 0.88)',
            }}
          >
            {frameLabel.name}
          </span>
          <span
            className="font-mono tabular"
            style={{
              fontSize: 11.5,
              color: 'var(--color-fg-muted)',
            }}
          >
            {doc.frame.w} × {doc.frame.h}
          </span>
        </div>
      )}

      {/* Interactive Mesh Mode Handles */}
      {doc.mode === 'mesh' && showMeshPoints && !focusMode && (
        <div
          aria-label="Mesh colour points"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 20,
            overflow: 'hidden',
          }}
        >
          {doc.mesh.map((point, index) => {
            const isSelected = point.id === selectedMeshId;
            const cx = frameX + point.x * frameW;
            const cy = frameY + point.y * frameH;
            const reachPx = point.radius * Math.min(frameW, frameH);

            return (
              <React.Fragment key={point.id}>
                {isSelected && (
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: cx - reachPx,
                      top: cy - reachPx,
                      width: reachPx * 2,
                      height: reachPx * 2,
                      borderRadius: '50%',
                      border: '1.5px dashed rgba(255, 255, 255, 0.55)',
                      boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.25)',
                      pointerEvents: 'none',
                    }}
                  />
                )}
                <button
                  type="button"
                  aria-label={`Mesh colour point ${index + 1} (${point.color})`}
                  aria-pressed={isSelected}
                  onPointerDown={(e) =>
                    handleMeshPointerDown(e, point.id, point.x, point.y)
                  }
                  onPointerMove={handleMeshPointerMove}
                  onPointerUp={finishMeshDrag}
                  onPointerCancel={finishMeshDrag}
                  style={{
                    position: 'absolute',
                    left: cx - 10,
                    top: cy - 10,
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    pointerEvents: 'auto',
                    touchAction: 'none',
                    cursor: draggingMeshId === point.id ? 'grabbing' : 'grab',
                    backgroundColor: isSelected
                      ? point.color
                      : point.color.length === 7
                        ? `${point.color}88`
                        : point.color,
                    border: isSelected
                      ? '2.5px solid #ffffff'
                      : '2px solid rgba(255, 255, 255, 0.86)',
                    boxShadow: isSelected
                      ? '0 0 0 1.5px rgba(0, 0, 0, 0.55), 0 4px 12px rgba(0, 0, 0, 0.55)'
                      : '0 0 0 1px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.45)',
                    transform: draggingMeshId === point.id ? 'scale(1.12)' : 'scale(1)',
                    transition:
                      draggingMeshId === point.id
                        ? 'none'
                        : 'transform 120ms var(--ease-out-soft), border-color 120ms var(--ease-out-soft)',
                  }}
                />
              </React.Fragment>
            );
          })}
        </div>
      )}

      {/* Lightweight WebGL2 studio fallback when GPU context or shader init fails */}
      {renderError && (
        <div
          role="alert"
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 25,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            pointerEvents: 'none',
          }}
        >
          <div
            className="surface-raised"
            style={{
              maxWidth: 380,
              width: '100%',
              borderRadius: 14,
              padding: '18px 20px',
              textAlign: 'center',
              pointerEvents: 'auto',
            }}
          >
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                margin: '0 auto 10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: 'rgba(233, 181, 106, 0.12)',
                color: 'var(--color-warn)',
              }}
            >
              <AlertTriangle size={17} />
            </div>
            <div
              style={{
                fontSize: 13.5,
                fontWeight: 600,
                color: 'var(--color-fg)',
                marginBottom: 5,
              }}
            >
              WebGL2 renderer unavailable
            </div>
            <p
              style={{
                margin: '0 0 14px',
                fontSize: 12,
                lineHeight: 1.5,
                color: 'var(--color-fg-muted)',
                wordBreak: 'break-word',
              }}
            >
              {renderError.split('\n')[0]}
            </p>
            <button
              type="button"
              onClick={() => {
                setRenderError(null);
                setRetryToken((n) => n + 1);
              }}
              className="primary-fill"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                height: 32,
                padding: '0 14px',
                borderRadius: 9,
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <RotateCcw size={13} />
              Retry WebGL
            </button>
          </div>
        </div>
      )}

      {children}
    </main>
  );
};

const CropCorner: React.FC<{
  top?: boolean;
  bottom?: boolean;
  left?: boolean;
  right?: boolean;
}> = ({ top, bottom, left, right }) => {
  const size = 14;
  const color = 'rgba(255, 255, 255, 0.36)';
  return (
    <div
      style={{
        position: 'absolute',
        width: size,
        height: size,
        top: top ? -1 : undefined,
        bottom: bottom ? -1 : undefined,
        left: left ? -1 : undefined,
        right: right ? -1 : undefined,
        borderTop: top ? `1.5px solid ${color}` : undefined,
        borderBottom: bottom ? `1.5px solid ${color}` : undefined,
        borderLeft: left ? `1.5px solid ${color}` : undefined,
        borderRight: right ? `1.5px solid ${color}` : undefined,
        filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.55))',
      }}
    />
  );
};
