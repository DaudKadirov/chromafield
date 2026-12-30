import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, Check } from 'lucide-react';
import type { FrameState } from '../types/gradient';
import { FRAME_CATEGORIES, FRAME_PRESETS, validateDimension } from '../data/frames';

export interface SizePopoverProps {
  frame: FrameState;
  anchorRect: DOMRect;
  placement?: 'top' | 'bottom' | 'auto';
  triggerRef?: React.RefObject<HTMLElement | null>;
  onChange: (frame: FrameState) => void;
  onClose: () => void;
}

const POPOVER_WIDTH = 310;
const MAX_POPOVER_HEIGHT = 480;
const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 8;

export const SizePopover: React.FC<SizePopoverProps> = ({
  frame,
  anchorRect,
  placement = 'auto',
  triggerRef,
  onChange,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [wText, setWText] = useState(String(frame.w));
  const [hText, setHText] = useState(String(frame.h));
  const [pos, setPos] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  }>(() => computePosition(anchorRect, placement));

  useEffect(() => {
    setWText(String(frame.w));
    setHText(String(frame.h));
  }, [frame.w, frame.h]);

  useLayoutEffect(() => {
    setPos(computePosition(anchorRect, placement));
  }, [anchorRect, placement]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef?.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose, triggerRef]);

  const commitDimension = (axis: 'w' | 'h') => {
    const raw = axis === 'w' ? wText : hText;
    const valid = validateDimension(raw);
    if (valid === null) {
      setWText(String(frame.w));
      setHText(String(frame.h));
      return;
    }
    const nextW = axis === 'w' ? valid : frame.w;
    const nextH = axis === 'h' ? valid : frame.h;
    if (nextW === frame.w && nextH === frame.h) {
      setWText(String(nextW));
      setHText(String(nextH));
      return;
    }
    setWText(String(nextW));
    setHText(String(nextH));
    onChange({ id: 'custom', w: nextW, h: nextH });
  };

  const handleSwap = () => {
    const curW = validateDimension(wText) ?? frame.w;
    const curH = validateDimension(hText) ?? frame.h;
    const nextW = curH;
    const nextH = curW;
    const exactPreset = FRAME_PRESETS.find((p) => p.w === nextW && p.h === nextH);
    setWText(String(nextW));
    setHText(String(nextH));
    onChange({
      id: exactPreset ? exactPreset.id : 'custom',
      w: nextW,
      h: nextH,
    });
  };

  const content = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Choose frame size"
      className="surface-raised"
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        bottom: pos.bottom,
        width: POPOVER_WIDTH,
        maxHeight: pos.maxHeight,
        zIndex: 100,
        borderRadius: 12,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        animation: 'popIn 130ms var(--ease-out-soft)',
      }}
    >
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: '8px 6px 6px',
        }}
      >
        {FRAME_CATEGORIES.map((category, catIdx) => {
          const items = FRAME_PRESETS.filter((p) => p.category === category);
          return (
            <div key={category} style={{ marginTop: catIdx === 0 ? 0 : 8 }}>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 500,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: 'var(--color-fg-subtle)',
                  padding: '4px 9px 5px',
                }}
              >
                {category}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {items.map((preset) => {
                  const isActive =
                    frame.id === preset.id &&
                    frame.w === preset.w &&
                    frame.h === preset.h;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        onChange({ id: preset.id, w: preset.w, h: preset.h });
                        onClose();
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 9px',
                        borderRadius: 7,
                        textAlign: 'left',
                        backgroundColor: isActive
                          ? 'rgba(255, 255, 255, 0.09)'
                          : 'transparent',
                        color: isActive ? 'var(--color-fg)' : 'rgba(243, 242, 238, 0.88)',
                        transition: 'background-color 110ms var(--ease-out-soft)',
                      }}
                      onMouseEnter={(e) => {
                        if (!isActive) {
                          e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.055)';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!isActive) {
                          e.currentTarget.style.backgroundColor = 'transparent';
                        }
                      }}
                    >
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 12.5,
                          fontWeight: isActive ? 500 : 400,
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isActive && (
                          <Check
                            size={12}
                            strokeWidth={2.2}
                            style={{ flexShrink: 0, color: 'var(--color-fg)' }}
                          />
                        )}
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {preset.name}
                        </span>
                      </span>

                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          flexShrink: 0,
                        }}
                      >
                        <span
                          className="font-mono tabular"
                          style={{
                            fontSize: 11,
                            color: 'var(--color-fg-muted)',
                          }}
                        >
                          {preset.w} × {preset.h}
                        </span>
                        <span
                          className="font-mono tabular"
                          style={{
                            fontSize: 10.5,
                            color: 'var(--color-fg-subtle)',
                            minWidth: 38,
                            textAlign: 'right',
                          }}
                        >
                          {preset.ratioLabel}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Sticky custom size footer */}
      <div
        style={{
          flexShrink: 0,
          borderTop: '1px solid var(--color-line)',
          backgroundColor: 'var(--color-elevated)',
          padding: '9px 10px 10px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 6,
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 500,
              color: 'var(--color-fg-muted)',
            }}
          >
            Custom
          </span>
          <span
            className="font-mono tabular"
            style={{
              fontSize: 10.5,
              color: 'var(--color-fg-subtle)',
            }}
          >
            64–16384 px
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div
            className="surface"
            style={{
              flex: 1,
              height: 30,
              borderRadius: 7,
              display: 'flex',
              alignItems: 'center',
              padding: '0 8px',
              gap: 4,
            }}
          >
            <input
              type="text"
              inputMode="numeric"
              aria-label="Custom width in pixels"
              value={wText}
              onChange={(e) => setWText(e.target.value)}
              onBlur={() => commitDimension('w')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setWText(String(frame.w));
                  e.currentTarget.blur();
                }
              }}
              className="font-mono tabular"
              style={{
                width: '100%',
                minWidth: 0,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                fontSize: 12,
                color: 'var(--color-fg)',
              }}
            />
            <span style={{ fontSize: 10.5, color: 'var(--color-fg-subtle)', flexShrink: 0 }}>
              px
            </span>
          </div>

          <span style={{ fontSize: 12, color: 'var(--color-fg-subtle)' }}>×</span>

          <div
            className="surface"
            style={{
              flex: 1,
              height: 30,
              borderRadius: 7,
              display: 'flex',
              alignItems: 'center',
              padding: '0 8px',
              gap: 4,
            }}
          >
            <input
              type="text"
              inputMode="numeric"
              aria-label="Custom height in pixels"
              value={hText}
              onChange={(e) => setHText(e.target.value)}
              onBlur={() => commitDimension('h')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setHText(String(frame.h));
                  e.currentTarget.blur();
                }
              }}
              className="font-mono tabular"
              style={{
                width: '100%',
                minWidth: 0,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                fontSize: 12,
                color: 'var(--color-fg)',
              }}
            />
            <span style={{ fontSize: 10.5, color: 'var(--color-fg-subtle)', flexShrink: 0 }}>
              px
            </span>
          </div>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Rotate orientation"
            title="Rotate orientation"
            className="icon-btn surface"
            style={{
              width: 30,
              height: 30,
              flexShrink: 0,
              borderRadius: 7,
            }}
          >
            <ArrowLeftRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
};

function computePosition(
  anchorRect: DOMRect,
  placement: 'top' | 'bottom' | 'auto'
): { left: number; top?: number; bottom?: number; maxHeight: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let left = anchorRect.left + anchorRect.width / 2 - POPOVER_WIDTH / 2;
  left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - POPOVER_WIDTH - VIEWPORT_MARGIN));

  const spaceAbove = anchorRect.top - VIEWPORT_MARGIN - ANCHOR_GAP;
  const spaceBelow = vh - anchorRect.bottom - VIEWPORT_MARGIN - ANCHOR_GAP;

  const placeTop =
    placement === 'top' || (placement === 'auto' && spaceAbove >= spaceBelow);

  if (placeTop) {
    return {
      left,
      bottom: vh - anchorRect.top + ANCHOR_GAP,
      maxHeight: Math.max(200, Math.min(MAX_POPOVER_HEIGHT, spaceAbove)),
    };
  }

  return {
    left,
    top: anchorRect.bottom + ANCHOR_GAP,
    maxHeight: Math.max(200, Math.min(MAX_POPOVER_HEIGHT, spaceBelow)),
  };
}
