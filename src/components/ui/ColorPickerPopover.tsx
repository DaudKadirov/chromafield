import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Pipette } from 'lucide-react';
import { hexToHsv, hsvToHex, normalizeHex } from '../../data/palettes';

export interface ColorPickerPopoverProps {
  color: string;
  anchorRect: DOMRect;
  quickSwatches?: string[];
  onChange: (hex: string) => void;
  onClose: () => void;
}

interface EyeDropperCtor {
  new (): {
    open: () => Promise<{ sRGBHex: string }>;
  };
}

function getEyeDropperCtor(): EyeDropperCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { EyeDropper?: EyeDropperCtor };
  return typeof w.EyeDropper === 'function' ? w.EyeDropper : null;
}

export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  color,
  anchorRect,
  quickSwatches,
  onChange,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const svDragRef = useRef(false);
  const hueDragRef = useRef(false);

  const normalizedColor = normalizeHex(color) ?? '#ffffff';
  const [hsv, setHsv] = useState(() => hexToHsv(normalizedColor));
  const [hexInput, setHexInput] = useState(normalizedColor);
  const [pos, setPos] = useState<{ top: number; left: number }>({
    top: anchorRect.top,
    left: Math.max(12, anchorRect.left - 246),
  });

  // Sync HSV & hex input only when external color prop diverges from internal HSV
  useEffect(() => {
    const currentFromHsv = hsvToHex(hsv.h, hsv.s, hsv.v);
    if (normalizedColor !== currentFromHsv) {
      setHsv(hexToHsv(normalizedColor));
    }
    setHexInput(normalizedColor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedColor]);

  // Smart viewport positioning
  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = rect.width || 236;
    const popH = rect.height || 260;
    const margin = 12;

    let left = anchorRect.left - popW - 10;
    if (left < margin) {
      left = anchorRect.right + 10;
    }
    if (left + popW > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popW - margin);
    }

    let top = anchorRect.top - 12;
    if (top + popH > window.innerHeight - margin) {
      top = window.innerHeight - popH - margin;
    }
    if (top < margin) {
      top = margin;
    }

    setPos({ top, left });
  }, [anchorRect, quickSwatches?.length]);

  // Close on outside click or Escape
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const applyHsv = (next: { h: number; s: number; v: number }) => {
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v);
    setHexInput(hex);
    onChange(hex);
  };

  const updateSvFromClient = (clientX: number, clientY: number) => {
    const el = svRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const s = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const v = Math.min(1, Math.max(0, 1 - (clientY - rect.top) / rect.height));
    applyHsv({ h: hsv.h, s, v });
  };

  const updateHueFromClient = (clientX: number) => {
    const el = hueRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    applyHsv({ h: t * 360, s: hsv.s, v: hsv.v });
  };

  const handleHexChange = (val: string) => {
    setHexInput(val);
    const parsed = normalizeHex(val);
    if (parsed) {
      setHsv(hexToHsv(parsed));
      onChange(parsed);
    }
  };

  const handleHexBlur = () => {
    const parsed = normalizeHex(hexInput);
    if (parsed) {
      setHexInput(parsed);
      setHsv(hexToHsv(parsed));
      onChange(parsed);
    } else {
      setHexInput(normalizedColor);
    }
  };

  const eyeDropperCtor = getEyeDropperCtor();

  const handleEyeDropper = async () => {
    if (!eyeDropperCtor) return;
    try {
      const picker = new eyeDropperCtor();
      const result = await picker.open();
      const parsed = normalizeHex(result.sRGBHex);
      if (parsed) {
        setHsv(hexToHsv(parsed));
        setHexInput(parsed);
        onChange(parsed);
      }
    } catch {
      // User cancelled eyedropper
    }
  };

  const dedupedSwatches = useMemo(() => {
    if (!quickSwatches || quickSwatches.length === 0) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of quickSwatches) {
      const norm = normalizeHex(raw);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        out.push(norm);
      }
    }
    return out;
  }, [quickSwatches]);

  const pureHueHex = hsvToHex(hsv.h, 1, 1);
  const currentHex = hsvToHex(hsv.h, hsv.s, hsv.v);

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Colour picker"
      className="surface-raised"
      style={{
        position: 'fixed',
        top: pos.top,
        left: pos.left,
        width: 236,
        padding: 12,
        borderRadius: 12,
        zIndex: 80,
        animation: 'popIn 130ms var(--ease-out-soft)',
      }}
    >
      {/* 2D Saturation / Value square */}
      <div
        ref={svRef}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          svDragRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateSvFromClient(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!svDragRef.current) return;
          updateSvFromClient(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          svDragRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={() => {
          svDragRef.current = false;
        }}
        style={{
          position: 'relative',
          width: '100%',
          height: 148,
          borderRadius: 8,
          backgroundColor: pureHueHex,
          backgroundImage:
            'linear-gradient(to top, #000000, rgba(0,0,0,0)), linear-gradient(to right, #ffffff, rgba(255,255,255,0))',
          boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.12)',
          cursor: 'crosshair',
          touchAction: 'none',
          overflow: 'hidden',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
            width: 14,
            height: 14,
            borderRadius: 9999,
            transform: 'translate(-50%, -50%)',
            backgroundColor: currentHex,
            border: '2px solid #ffffff',
            boxShadow:
              '0 0 0 1px rgba(0, 0, 0, 0.55), 0 2px 5px rgba(0, 0, 0, 0.65)',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Horizontal Hue rainbow slider */}
      <div
        ref={hueRef}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          hueDragRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateHueFromClient(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!hueDragRef.current) return;
          updateHueFromClient(e.clientX);
        }}
        onPointerUp={(e) => {
          hueDragRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onPointerCancel={() => {
          hueDragRef.current = false;
        }}
        style={{
          position: 'relative',
          width: '100%',
          height: 14,
          marginTop: 10,
          borderRadius: 9999,
          background:
            'linear-gradient(to right, #ff0000 0%, #ffff00 16.67%, #00ff00 33.33%, #00ffff 50%, #0000ff 66.67%, #ff00ff 83.33%, #ff0000 100%)',
          boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.14)',
          cursor: 'ew-resize',
          touchAction: 'none',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: `${(hsv.h / 360) * 100}%`,
            top: '50%',
            width: 14,
            height: 14,
            borderRadius: 9999,
            transform: 'translate(-50%, -50%)',
            backgroundColor: pureHueHex,
            border: '2px solid #ffffff',
            boxShadow:
              '0 0 0 1px rgba(0, 0, 0, 0.55), 0 1px 4px rgba(0, 0, 0, 0.6)',
            pointerEvents: 'none',
          }}
        />
      </div>

      {/* Bottom row: swatch + Hex input + Eyedropper */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginTop: 10,
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 28,
            height: 28,
            borderRadius: 7,
            flexShrink: 0,
            backgroundColor: currentHex,
            boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.18)',
          }}
        />
        <input
          type="text"
          aria-label="Hex colour"
          className="font-mono surface"
          value={hexInput}
          onChange={(e) => handleHexChange(e.target.value)}
          onBlur={handleHexBlur}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              handleHexBlur();
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            }
          }}
          style={{
            flex: 1,
            minWidth: 0,
            height: 28,
            padding: '0 8px',
            borderRadius: 7,
            border: 'none',
            fontSize: 12,
            color: 'var(--color-fg)',
            outline: 'none',
          }}
        />
        <button
          type="button"
          className="icon-btn surface"
          disabled={!eyeDropperCtor}
          aria-label="Eyedropper: pick a colour from your screen"
          title={
            eyeDropperCtor
              ? 'Eyedropper: pick a colour from your screen'
              : 'Eyedropper is not supported in this browser'
          }
          onClick={handleEyeDropper}
          style={{
            width: 28,
            height: 28,
            borderRadius: 7,
            flexShrink: 0,
          }}
        >
          <Pipette size={14} />
        </button>
      </div>

      {/* Quick-pick swatches */}
      {dedupedSwatches.length > 0 && (
        <div
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTop: '1px solid var(--color-line)',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
          }}
        >
          {dedupedSwatches.map((hex) => {
            const isCurrent = hex === currentHex;
            return (
              <button
                key={hex}
                type="button"
                aria-label={`Use ${hex}`}
                title={`Use ${hex}`}
                onClick={() => {
                  setHsv(hexToHsv(hex));
                  setHexInput(hex);
                  onChange(hex);
                }}
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 6,
                  backgroundColor: hex,
                  boxShadow: isCurrent
                    ? '0 0 0 1.5px var(--color-elevated), 0 0 0 3px var(--color-fg)'
                    : 'inset 0 0 0 1px rgba(255, 255, 255, 0.2)',
                  transition: 'transform 110ms var(--ease-out-soft)',
                }}
              />
            );
          })}
        </div>
      )}
    </div>,
    document.body,
  );
};
