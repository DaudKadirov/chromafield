import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlignHorizontalSpaceAround,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Palette,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  ColorStop,
  CopyFormat,
  FlowStyle,
  GradientDoc,
  HARMONY_OPTIONS,
  HarmonyMode,
  makeId,
} from '../types/gradient';
import {
  CURATED_PALETTES,
  hexToHsv,
  hsvToHex,
  normalizeHex,
} from '../data/palettes';
import { COPY_FORMAT_LABELS } from '../data/generators';
import { Slider } from './ui/Slider';
import { Switch } from './ui/Switch';
import { ColorPickerPopover } from './ui/ColorPickerPopover';

export interface SettingsSidebarProps {
  doc: GradientDoc;
  harmony: HarmonyMode;
  onHarmonyChange: (h: HarmonyMode) => void;
  onUpdateDoc: (
    updater: (prev: GradientDoc) => GradientDoc,
    commit?: boolean,
  ) => void;
  onCommit: () => void;
  onGenerateColours: () => void;
  onCopyPalette: (format: CopyFormat) => void;
  selectedMeshId: string | null;
  onSelectMeshId: (id: string | null) => void;
  showMeshPoints: boolean;
  onToggleMeshPoints: () => void;
}

const TWO_PI = Math.PI * 2;
const DEG_STEP = Math.PI / 180;

const fmtPct = (v: number) => `${Math.round(v * 100)}%`;
const parsePct = (text: string): number | null => {
  const n = parseFloat(text.replace('%', '').trim());
  return Number.isFinite(n) ? n / 100 : null;
};

const fmtDeg = (rad: number) => `${Math.round((rad * 180) / Math.PI)}°`;
const parseDeg = (text: string): number | null => {
  const n = parseFloat(text.replace('°', '').trim());
  return Number.isFinite(n) ? (n * Math.PI) / 180 : null;
};

const fmtSignedDeg = (deg: number) => `${Math.round(deg)}°`;
const fmtDec2 = (v: number) => v.toFixed(2);
const fmtDec1 = (v: number) => v.toFixed(1);
const fmtInt = (v: number) => String(Math.round(v));
const fmtPx = (v: number) => `${Math.round(v)} px`;
const fmtPx1 = (v: number) => `${v.toFixed(1)} px`;
const fmtSec = (v: number) => `${Math.round(v)} s`;
const fmtRepeat = (v: number) => (Math.round(v) <= 1 ? 'off' : String(Math.round(v)));
const parseRepeat = (text: string): number | null => {
  const t = text.trim().toLowerCase();
  if (t === 'off' || t === 'none') return 1;
  const n = parseFloat(t);
  return Number.isFinite(n) ? Math.round(n) : null;
};

const COPY_FORMATS: CopyFormat[] = ['hex', 'css-gradient', 'css-vars', 'tailwind'];

const FLOW_STYLES: Array<{ id: FlowStyle; label: string }> = [
  { id: 'smooth', label: 'Smooth' },
  { id: 'silk', label: 'Silk' },
  { id: 'ridged', label: 'Ridged' },
  { id: 'billow', label: 'Billow' },
];

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = (normalizeHex(hex) ?? '#888888').slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbTupleToHex(r: number, g: number, b: number): string {
  const toHex = (c: number) =>
    Math.min(255, Math.max(0, Math.round(c)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function samplePaletteAt(sorted: ColorStop[], pos: number): string {
  if (sorted.length === 0) return '#888888';
  if (pos <= sorted[0].position) return sorted[0].color;
  if (pos >= sorted[sorted.length - 1].position) {
    return sorted[sorted.length - 1].color;
  }
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (pos >= a.position && pos <= b.position) {
      const span = b.position - a.position;
      const t = span > 1e-6 ? (pos - a.position) / span : 0.5;
      const [r1, g1, b1] = hexToRgbTuple(a.color);
      const [r2, g2, b2] = hexToRgbTuple(b.color);
      return rgbTupleToHex(
        r1 + (r2 - r1) * t,
        g1 + (g2 - g1) * t,
        b1 + (b2 - b1) * t,
      );
    }
  }
  return sorted[sorted.length - 1].color;
}

function buildStopBarGradient(sorted: ColorStop[], smooth: boolean): string {
  if (sorted.length === 0) return '#171718';
  if (sorted.length === 1) return sorted[0].color;
  if (smooth) {
    const parts = sorted.map(
      (s) => `${s.color} ${(s.position * 100).toFixed(2)}%`,
    );
    return `linear-gradient(to right, ${parts.join(', ')})`;
  }
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const curr = sorted[i];
    const startPct =
      i === 0 ? 0 : ((sorted[i - 1].position + curr.position) / 2) * 100;
    const endPct =
      i === sorted.length - 1
        ? 100
        : ((curr.position + sorted[i + 1].position) / 2) * 100;
    parts.push(`${curr.color} ${startPct.toFixed(2)}%`);
    parts.push(`${curr.color} ${endPct.toFixed(2)}%`);
  }
  return `linear-gradient(to right, ${parts.join(', ')})`;
}

function nextHarmoniousColor(baseHex: string): string {
  const hsv = hexToHsv(baseHex);
  return hsvToHex(
    (hsv.h + 42) % 360,
    Math.min(0.88, Math.max(0.45, hsv.s)),
    Math.min(0.95, Math.max(0.6, hsv.v)),
  );
}

const SETTINGS_CSS = `
.wog-sec-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--color-fg);
  padding: 2px 0;
  text-align: left;
  transition: color 120ms var(--ease-out-soft);
}
.wog-sec-btn:hover {
  color: #ffffff;
}
.wog-action-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 8px;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 450;
  color: var(--color-fg-muted);
  background-color: var(--color-control);
  box-shadow: 0 0 0 1px var(--color-line), inset 0 1px rgba(255, 255, 255, 0.03);
  transition: background-color 120ms var(--ease-out-soft), color 120ms var(--ease-out-soft);
}
.wog-action-pill:hover:not(:disabled) {
  background-color: var(--color-control-hover);
  color: var(--color-fg);
}
.wog-action-pill.active {
  background-color: rgba(255, 255, 255, 0.1);
  color: var(--color-fg);
}
.wog-palette-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px;
  border-radius: 8px;
  text-align: left;
  background-color: rgba(255, 255, 255, 0.02);
  box-shadow: inset 0 0 0 1px var(--color-line);
  transition: background-color 120ms var(--ease-out-soft), box-shadow 120ms var(--ease-out-soft);
}
.wog-palette-card:hover {
  background-color: rgba(255, 255, 255, 0.06);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16);
}
.wog-row-input {
  height: 24px;
  padding: 0 6px;
  border-radius: 5px;
  border: 1px solid transparent;
  background-color: transparent;
  color: var(--color-fg);
  font-size: 11.5px;
  outline: none;
  transition: background-color 110ms var(--ease-out-soft), border-color 110ms var(--ease-out-soft);
}
.wog-row-input:hover {
  background-color: rgba(255, 255, 255, 0.045);
}
.wog-row-input:focus {
  background-color: var(--color-control);
  border-color: rgba(255, 255, 255, 0.2);
}
`;

/* Compact inline Hex input for stop / mesh / background rows */
const HexInput: React.FC<{
  value: string;
  ariaLabel: string;
  onChange: (hex: string) => void;
  onCommit: () => void;
  style?: React.CSSProperties;
}> = ({ value, ariaLabel, onChange, onCommit, style }) => {
  const [text, setText] = useState(value);
  const dirtyRef = useRef(false);

  useEffect(() => {
    setText(value);
  }, [value]);

  const finalize = () => {
    const parsed = normalizeHex(text);
    if (parsed) {
      setText(parsed);
      if (parsed !== value) {
        onChange(parsed);
      }
      if (dirtyRef.current) {
        dirtyRef.current = false;
        window.setTimeout(() => onCommit(), 0);
      }
    } else {
      setText(value);
      dirtyRef.current = false;
    }
  };

  return (
    <input
      type="text"
      aria-label={ariaLabel}
      className="font-mono wog-row-input"
      value={text}
      onChange={(e) => {
        const next = e.target.value;
        setText(next);
        const parsed = normalizeHex(next);
        if (parsed) {
          dirtyRef.current = true;
          onChange(parsed);
        }
      }}
      onBlur={finalize}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          e.preventDefault();
          finalize();
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setText(value);
          dirtyRef.current = false;
          e.currentTarget.blur();
        }
      }}
      style={style}
    />
  );
};

/* Inline editable % position readout for gradient stops */
const StopPercentControl: React.FC<{
  position: number;
  onChange: (pos: number) => void;
}> = ({ position, onChange }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commit = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setEditing(false);
    const n = parseFloat(draft.replace('%', '').trim());
    if (Number.isFinite(n)) {
      const clamped = Math.min(1, Math.max(0, n / 100));
      onChange(clamped);
    }
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        aria-label="Stop position percentage"
        className="font-mono tabular"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            doneRef.current = true;
            setEditing(false);
          }
        }}
        style={{
          width: 42,
          height: 22,
          padding: '0 4px',
          borderRadius: 4,
          border: '1px solid rgba(255, 255, 255, 0.22)',
          backgroundColor: 'var(--color-control)',
          color: 'var(--color-fg)',
          fontSize: 11,
          textAlign: 'right',
          outline: 'none',
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className="font-mono tabular"
      aria-label="Edit stop position"
      title="Click to edit position"
      onClick={() => {
        doneRef.current = false;
        setDraft(String(Math.round(position * 100)));
        setEditing(true);
      }}
      style={{
        width: 42,
        height: 22,
        padding: '0 4px',
        borderRadius: 4,
        fontSize: 11,
        color: 'var(--color-fg-muted)',
        textAlign: 'right',
        flexShrink: 0,
        cursor: 'text',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.color = 'var(--color-fg)';
        e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.06)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.color = 'var(--color-fg-muted)';
        e.currentTarget.style.backgroundColor = 'transparent';
      }}
    >
      {Math.round(position * 100)}%
    </button>
  );
};

/* Interactive Gradient Stop Bar */
const GradientStopBar: React.FC<{
  stops: ColorStop[];
  smooth: boolean;
  onAddStop: (position: number, color: string) => void;
  onMoveStop: (id: string, position: number) => void;
  onRemoveStop: (id: string) => void;
  onCommit: () => void;
  onOpenStopPicker: (id: string, rect: DOMRect) => void;
}> = ({
  stops,
  smooth,
  onAddStop,
  onMoveStop,
  onRemoveStop,
  onCommit,
  onOpenStopPicker,
}) => {
  const barRef = useRef<HTMLDivElement>(null);
  const [draggingState, setDraggingState] = useState<{
    id: string;
    removing: boolean;
  } | null>(null);
  const dragMetaRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    moved: boolean;
    removing: boolean;
    barRect: DOMRect;
  } | null>(null);

  const sorted = useMemo(
    () => [...stops].sort((a, b) => a.position - b.position),
    [stops],
  );
  const barBg = useMemo(
    () => buildStopBarGradient(sorted, smooth),
    [sorted, smooth],
  );

  const handleBarClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-stop-thumb]')) return;
    if (stops.length >= 12) return;
    const rect = barRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pos = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const color = samplePaletteAt(sorted, pos);
    onAddStop(pos, color);
  };

  return (
    <div>
      <div
        ref={barRef}
        onClick={handleBarClick}
        title={
          stops.length >= 12
            ? 'Maximum of 12 colour stops'
            : 'Click to add a stop'
        }
        style={{
          position: 'relative',
          width: '100%',
          height: 24,
          borderRadius: 9999,
          background: barBg,
          boxShadow:
            'inset 0 0 0 1px rgba(255, 255, 255, 0.16), 0 2px 6px rgba(0, 0, 0, 0.35)',
          cursor: stops.length >= 12 ? 'default' : 'crosshair',
          touchAction: 'none',
        }}
      >
        {sorted.map((stop) => {
          const isDrag = draggingState?.id === stop.id;
          const isRemoving = isDrag && draggingState.removing;
          return (
            <button
              key={stop.id}
              type="button"
              data-stop-thumb="true"
              aria-label={`Colour stop ${stop.color} at ${Math.round(stop.position * 100)}%`}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                e.preventDefault();
                const barRect = barRef.current?.getBoundingClientRect();
                if (!barRect) return;
                dragMetaRef.current = {
                  id: stop.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  moved: false,
                  removing: false,
                  barRect,
                };
                setDraggingState({ id: stop.id, removing: false });
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                const meta = dragMetaRef.current;
                if (!meta || meta.id !== stop.id) return;
                const dx = e.clientX - meta.startX;
                const dy = e.clientY - meta.startY;
                if (!meta.moved && Math.hypot(dx, dy) > 3) {
                  meta.moved = true;
                }
                if (!meta.moved) return;

                const barCenterY = meta.barRect.top + meta.barRect.height / 2;
                const distY = Math.abs(e.clientY - barCenterY);
                const removing = stops.length > 2 && distY > 36;
                if (removing !== meta.removing) {
                  meta.removing = removing;
                  setDraggingState({ id: stop.id, removing });
                }
                if (!removing && meta.barRect.width > 0) {
                  const pos = Math.min(
                    1,
                    Math.max(
                      0,
                      (e.clientX - meta.barRect.left) / meta.barRect.width,
                    ),
                  );
                  onMoveStop(stop.id, pos);
                }
              }}
              onPointerUp={(e) => {
                const meta = dragMetaRef.current;
                if (!meta || meta.id !== stop.id) return;
                dragMetaRef.current = null;
                setDraggingState(null);
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                if (!meta.moved) {
                  onOpenStopPicker(
                    stop.id,
                    e.currentTarget.getBoundingClientRect(),
                  );
                } else if (meta.removing && stops.length > 2) {
                  onRemoveStop(stop.id);
                } else {
                  onCommit();
                }
              }}
              onPointerCancel={() => {
                dragMetaRef.current = null;
                setDraggingState(null);
              }}
              style={{
                position: 'absolute',
                left: `${stop.position * 100}%`,
                top: '50%',
                width: 16,
                height: 16,
                borderRadius: 9999,
                transform: isRemoving
                  ? 'translate(-50%, -50%) scale(0.72)'
                  : isDrag
                    ? 'translate(-50%, -50%) scale(1.12)'
                    : 'translate(-50%, -50%)',
                backgroundColor: stop.color,
                border: isRemoving
                  ? '2px solid var(--color-danger)'
                  : '2px solid #ffffff',
                opacity: isRemoving ? 0.4 : 1,
                boxShadow:
                  '0 0 0 1px rgba(0, 0, 0, 0.55), 0 2px 5px rgba(0, 0, 0, 0.6)',
                cursor: isDrag ? 'grabbing' : 'grab',
                zIndex: isDrag ? 4 : 2,
                transition: isDrag
                  ? 'opacity 100ms, border-color 100ms'
                  : 'transform 110ms var(--ease-out-soft)',
              }}
            />
          );
        })}
      </div>
      <div
        style={{
          marginTop: 6,
          fontSize: 11,
          color: 'var(--color-fg-subtle)',
        }}
      >
        Click to add a stop · drag away to remove
      </div>
    </div>
  );
};

/* Reusable Collapsible Section Wrapper */
const Section: React.FC<{
  title: string;
  open: boolean;
  onToggleOpen: () => void;
  right?: React.ReactNode;
  children: React.ReactNode;
  noBorderTop?: boolean;
}> = ({ title, open, onToggleOpen, right, children, noBorderTop }) => (
  <section
    style={{
      borderTop: noBorderTop ? 'none' : '1px solid var(--color-line)',
      padding: '10px 14px',
    }}
  >
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        minHeight: 24,
      }}
    >
      <button
        type="button"
        className="wog-sec-btn"
        aria-expanded={open}
        onClick={onToggleOpen}
        style={{ flex: 1, minWidth: 0 }}
      >
        {open ? (
          <ChevronDown
            size={13}
            style={{ color: 'var(--color-fg-subtle)', flexShrink: 0 }}
          />
        ) : (
          <ChevronRight
            size={13}
            style={{ color: 'var(--color-fg-subtle)', flexShrink: 0 }}
          />
        )}
        <span
          style={{
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {title}
        </span>
      </button>
      {right && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            flexShrink: 0,
          }}
        >
          {right}
        </div>
      )}
    </div>
    {open && (
      <div
        style={{
          marginTop: 10,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {children}
      </div>
    )}
  </section>
);

const HelperText: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    style={{
      margin: '2px 0 0',
      fontSize: 11,
      lineHeight: 1.45,
      color: 'var(--color-fg-subtle)',
    }}
  >
    {children}
  </p>
);

type ColorPickerTarget =
  | { kind: 'stop'; id: string; rect: DOMRect }
  | { kind: 'mesh'; id: string; rect: DOMRect }
  | { kind: 'bg'; rect: DOMRect };

export const SettingsSidebar: React.FC<SettingsSidebarProps> = ({
  doc,
  harmony,
  onHarmonyChange,
  onUpdateDoc,
  onCommit,
  onGenerateColours,
  onCopyPalette,
  selectedMeshId,
  onSelectMeshId,
  showMeshPoints,
  onToggleMeshPoints,
}) => {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    colours: true,
    shape: true,
    light: true,
    grain: false,
    glass: false,
    sheen: false,
    pixel: false,
    split: false,
    halftone: false,
    vignette: false,
    dither: false,
    adjust: false,
    motion: false,
  });

  const [colorPicker, setColorPicker] = useState<ColorPickerTarget | null>(null);
  const pickerDirtyRef = useRef(false);

  const [harmonyMenuOpen, setHarmonyMenuOpen] = useState(false);
  const harmonyBtnRef = useRef<HTMLButtonElement>(null);
  const harmonyMenuRef = useRef<HTMLDivElement>(null);
  const [harmonyMenuPos, setHarmonyMenuPos] = useState({ top: 0, left: 0 });

  const [paletteLibOpen, setPaletteLibOpen] = useState(false);
  const paletteBtnRef = useRef<HTMLButtonElement>(null);
  const palettePopRef = useRef<HTMLDivElement>(null);
  const [palettePopPos, setPalettePopPos] = useState({ top: 0, left: 0 });

  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const copyBtnRef = useRef<HTMLButtonElement>(null);
  const copyMenuRef = useRef<HTMLDivElement>(null);
  const [copyMenuPos, setCopyMenuPos] = useState({ top: 0, left: 0 });

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleEffectEnabled = (
    key:
      | 'grain'
      | 'glass'
      | 'sheen'
      | 'pixel'
      | 'split'
      | 'halftone'
      | 'vignette'
      | 'dither'
      | 'motion',
    enabled: boolean,
  ) => {
    onUpdateDoc(
      (prev) => ({
        ...prev,
        [key]: { ...prev[key], enabled },
      }),
      true,
    );
    if (enabled) {
      setOpenSections((prev) => ({ ...prev, [key]: true }));
    }
  };

  // Position popovers cleanly within viewport
  useLayoutEffect(() => {
    if (!harmonyMenuOpen || !harmonyBtnRef.current) return;
    const rect = harmonyBtnRef.current.getBoundingClientRect();
    const w = harmonyMenuRef.current?.offsetWidth || 200;
    const h = harmonyMenuRef.current?.offsetHeight || 280;
    const left = Math.max(10, Math.min(window.innerWidth - w - 10, rect.right - w));
    let top = rect.bottom + 6;
    if (top + h > window.innerHeight - 10) {
      top = Math.max(10, rect.top - h - 6);
    }
    setHarmonyMenuPos({ top, left });
  }, [harmonyMenuOpen]);

  useLayoutEffect(() => {
    if (!paletteLibOpen || !paletteBtnRef.current) return;
    const rect = paletteBtnRef.current.getBoundingClientRect();
    const w = 280;
    const h = palettePopRef.current?.offsetHeight || 360;
    let left = rect.left - w - 12;
    if (left < 12) {
      left = Math.max(12, Math.min(window.innerWidth - w - 12, rect.right - w));
    }
    let top = rect.top - 40;
    if (top + h > window.innerHeight - 12) {
      top = window.innerHeight - h - 12;
    }
    if (top < 12) top = 12;
    setPalettePopPos({ top, left });
  }, [paletteLibOpen]);

  useLayoutEffect(() => {
    if (!copyMenuOpen || !copyBtnRef.current) return;
    const rect = copyBtnRef.current.getBoundingClientRect();
    const w = copyMenuRef.current?.offsetWidth || 176;
    const h = copyMenuRef.current?.offsetHeight || 150;
    const left = Math.max(10, Math.min(window.innerWidth - w - 10, rect.right - w));
    let top = rect.bottom + 6;
    if (top + h > window.innerHeight - 10) {
      top = Math.max(10, rect.top - h - 6);
    }
    setCopyMenuPos({ top, left });
  }, [copyMenuOpen]);

  // Dismiss menus on outside pointerdown or Escape
  useEffect(() => {
    if (!harmonyMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (harmonyMenuRef.current?.contains(t) || harmonyBtnRef.current?.contains(t)) {
        return;
      }
      setHarmonyMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setHarmonyMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [harmonyMenuOpen]);

  useEffect(() => {
    if (!paletteLibOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (palettePopRef.current?.contains(t) || paletteBtnRef.current?.contains(t)) {
        return;
      }
      setPaletteLibOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPaletteLibOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [paletteLibOpen]);

  useEffect(() => {
    if (!copyMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (copyMenuRef.current?.contains(t) || copyBtnRef.current?.contains(t)) {
        return;
      }
      setCopyMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setCopyMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [copyMenuOpen]);

  const sortedStops = useMemo(
    () => [...doc.palette].sort((a, b) => a.position - b.position),
    [doc.palette],
  );

  const activeMeshPoint = useMemo(() => {
    if (doc.mesh.length === 0) return null;
    return doc.mesh.find((m) => m.id === selectedMeshId) ?? doc.mesh[0];
  }, [doc.mesh, selectedMeshId]);

  const showLightSection =
    doc.mode === 'noise' ||
    doc.mode === 'linear' ||
    doc.mode === 'radial' ||
    doc.mode === 'aurora';

  // Handlers for palette stops
  const handleAddStop = () => {
    if (doc.palette.length >= 12) return;
    if (doc.mode === 'world') {
      const lastColor = doc.palette[doc.palette.length - 1]?.color ?? '#7a5cff';
      const nextColor = nextHarmoniousColor(lastColor);
      onUpdateDoc((prev) => {
        const nextPalette = [
          ...prev.palette,
          { id: makeId(), color: nextColor, position: 1, locked: false },
        ];
        const count = nextPalette.length;
        return {
          ...prev,
          palette: nextPalette.map((s, idx) => ({
            ...s,
            position: count > 1 ? idx / (count - 1) : 0,
          })),
        };
      }, true);
      return;
    }

    // Find widest gap between sorted stops
    let bestPos = 0.5;
    let bestGap = -1;
    for (let i = 0; i < sortedStops.length - 1; i += 1) {
      const gap = sortedStops[i + 1].position - sortedStops[i].position;
      if (gap > bestGap) {
        bestGap = gap;
        bestPos = (sortedStops[i].position + sortedStops[i + 1].position) / 2;
      }
    }
    const color = samplePaletteAt(sortedStops, bestPos);
    onUpdateDoc(
      (prev) => ({
        ...prev,
        palette: [
          ...prev.palette,
          { id: makeId(), color, position: bestPos, locked: false },
        ].sort((a, b) => a.position - b.position),
      }),
      true,
    );
  };

  const handleReversePalette = () => {
    onUpdateDoc((prev) => {
      if (prev.mode === 'world') {
        const reversed = [...prev.palette].reverse();
        const count = reversed.length;
        return {
          ...prev,
          palette: reversed.map((s, idx) => ({
            ...s,
            position: count > 1 ? idx / (count - 1) : 0,
          })),
        };
      }
      return {
        ...prev,
        palette: prev.palette
          .map((s) => ({ ...s, position: 1 - s.position }))
          .sort((a, b) => a.position - b.position),
      };
    }, true);
  };

  const handleDistributeEvenly = () => {
    onUpdateDoc((prev) => {
      const sorted = [...prev.palette].sort((a, b) => a.position - b.position);
      const count = sorted.length;
      return {
        ...prev,
        palette: sorted.map((s, idx) => ({
          ...s,
          position: count > 1 ? idx / (count - 1) : 0,
        })),
      };
    }, true);
  };

  const handleApplyCuratedPalette = (colors: string[]) => {
    onUpdateDoc((prev) => {
      const count = colors.length;
      return {
        ...prev,
        palette: colors.map((hex, idx) => ({
          id: makeId(),
          color: normalizeHex(hex) ?? '#888888',
          position: count > 1 ? idx / (count - 1) : 0,
          locked: false,
        })),
      };
    }, true);
    setPaletteLibOpen(false);
  };

  // Handlers for Mesh points
  const handleAddMeshPoint = () => {
    if (doc.mesh.length >= 8) return;
    const lastColor = doc.mesh[doc.mesh.length - 1]?.color ?? '#7a5cff';
    const newPoint = {
      id: makeId(),
      color: nextHarmoniousColor(lastColor),
      x: Number((0.18 + Math.random() * 0.64).toFixed(2)),
      y: Number((0.18 + Math.random() * 0.64).toFixed(2)),
      radius: 0.5,
    };
    onUpdateDoc(
      (prev) => ({
        ...prev,
        mesh: [...prev.mesh, newPoint],
      }),
      true,
    );
    onSelectMeshId(newPoint.id);
  };

  const handleDeleteMeshPoint = (id: string) => {
    if (doc.mesh.length <= 1) return;
    const remaining = doc.mesh.filter((m) => m.id !== id);
    onUpdateDoc(
      (prev) => ({
        ...prev,
        mesh: prev.mesh.filter((m) => m.id !== id),
      }),
      true,
    );
    onSelectMeshId(remaining[0]?.id ?? null);
  };

  // Resolve current color & quick swatches for active ColorPickerPopover
  const resolvedPicker = useMemo(() => {
    if (!colorPicker) return null;
    if (colorPicker.kind === 'stop') {
      const stop = doc.palette.find((s) => s.id === colorPicker.id);
      if (!stop) return null;
      return {
        color: stop.color,
        rect: colorPicker.rect,
        quickSwatches: doc.palette
          .filter((s) => s.id !== colorPicker.id)
          .map((s) => s.color),
        onChange: (hex: string) => {
          pickerDirtyRef.current = true;
          onUpdateDoc((prev) => ({
            ...prev,
            palette: prev.palette.map((s) =>
              s.id === colorPicker.id ? { ...s, color: hex } : s,
            ),
          }));
        },
      };
    }
    if (colorPicker.kind === 'mesh') {
      const pt = doc.mesh.find((m) => m.id === colorPicker.id);
      if (!pt) return null;
      return {
        color: pt.color,
        rect: colorPicker.rect,
        quickSwatches: doc.mesh
          .filter((m) => m.id !== colorPicker.id)
          .map((m) => m.color),
        onChange: (hex: string) => {
          pickerDirtyRef.current = true;
          onUpdateDoc((prev) => ({
            ...prev,
            mesh: prev.mesh.map((m) =>
              m.id === colorPicker.id ? { ...m, color: hex } : m,
            ),
          }));
        },
      };
    }
    return {
      color: doc.bgColor,
      rect: colorPicker.rect,
      quickSwatches: doc.palette.map((s) => s.color),
      onChange: (hex: string) => {
        pickerDirtyRef.current = true;
        onUpdateDoc((prev) => ({ ...prev, bgColor: hex }));
      },
    };
  }, [colorPicker, doc.bgColor, doc.mesh, doc.palette, onUpdateDoc]);

  const hasColorCorrection =
    doc.adjust.hue !== 0 ||
    Math.abs(doc.adjust.saturation - 1) > 0.001 ||
    Math.abs(doc.adjust.brightness) > 0.001;

  return (
    <aside
      aria-label="Settings"
      style={{
        width: 300,
        minWidth: 300,
        flexShrink: 0,
        height: '100%',
        backgroundColor: 'var(--color-panel)',
        borderLeft: '1px solid var(--color-line)',
        overflowY: 'auto',
        overflowX: 'hidden',
        paddingBottom: 24,
      }}
    >
      <style>{SETTINGS_CSS}</style>

      {/* SECTION 1: Colours / Colour points */}
      <Section
        noBorderTop
        title={doc.mode === 'mesh' ? 'Colour points' : 'Colours'}
        open={openSections.colours}
        onToggleOpen={() => toggleSection('colours')}
        right={
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              borderRadius: 7,
              overflow: 'hidden',
              backgroundColor: 'var(--color-control)',
              boxShadow:
                '0 0 0 1px var(--color-line), inset 0 1px rgba(255, 255, 255, 0.03)',
            }}
          >
            <button
              type="button"
              onClick={onGenerateColours}
              title="Generate new colours (C)"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                height: 24,
                padding: '0 8px',
                fontSize: 11.5,
                fontWeight: 450,
                color: 'var(--color-fg-muted)',
                transition:
                  'background-color 120ms var(--ease-out-soft), color 120ms var(--ease-out-soft)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor =
                  'rgba(255, 255, 255, 0.06)';
                e.currentTarget.style.color = 'var(--color-fg)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = 'var(--color-fg-muted)';
              }}
            >
              <Sparkles size={11.5} />
              <span>Generate</span>
            </button>

            {doc.mode !== 'mesh' && (
              <button
                ref={harmonyBtnRef}
                type="button"
                aria-label="Choose harmony"
                aria-haspopup="menu"
                aria-expanded={harmonyMenuOpen}
                title="Choose harmony"
                onClick={() => setHarmonyMenuOpen((v) => !v)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 22,
                  height: 24,
                  borderLeft: '1px solid var(--color-line)',
                  color: harmonyMenuOpen
                    ? 'var(--color-fg)'
                    : 'var(--color-fg-muted)',
                  backgroundColor: harmonyMenuOpen
                    ? 'rgba(255, 255, 255, 0.08)'
                    : 'transparent',
                  transition:
                    'background-color 120ms var(--ease-out-soft), color 120ms var(--ease-out-soft)',
                }}
                onMouseEnter={(e) => {
                  if (!harmonyMenuOpen) {
                    e.currentTarget.style.backgroundColor =
                      'rgba(255, 255, 255, 0.06)';
                    e.currentTarget.style.color = 'var(--color-fg)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (!harmonyMenuOpen) {
                    e.currentTarget.style.backgroundColor = 'transparent';
                    e.currentTarget.style.color = 'var(--color-fg-muted)';
                  }
                }}
              >
                <ChevronDown size={12} />
              </button>
            )}
          </div>
        }
      >
        {doc.mode === 'mesh' ? (
          /* MESH COLOUR POINTS */
          <>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 7,
              }}
            >
              {doc.mesh.map((pt, idx) => {
                const isSelected = activeMeshPoint?.id === pt.id;
                return (
                  <button
                    key={pt.id}
                    type="button"
                    aria-label={`Select colour point ${idx + 1} (${pt.color})`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectMeshId(pt.id)}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 9999,
                      backgroundColor: pt.color,
                      boxShadow: isSelected
                        ? '0 0 0 2px var(--color-panel), 0 0 0 3.5px var(--color-fg)'
                        : 'inset 0 0 0 1px rgba(255, 255, 255, 0.22)',
                      transition: 'transform 110ms var(--ease-out-soft)',
                    }}
                  />
                );
              })}

              {doc.mesh.length < 8 && (
                <button
                  type="button"
                  className="surface"
                  aria-label="Add colour point"
                  title="Add colour point"
                  onClick={handleAddMeshPoint}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 9999,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'var(--color-fg-muted)',
                  }}
                >
                  <Plus size={13} />
                </button>
              )}
            </div>

            {activeMeshPoint && (
              <div
                className="surface"
                style={{
                  borderRadius: 10,
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Pick colour for point (${activeMeshPoint.color})`}
                    onClick={(e) => {
                      pickerDirtyRef.current = false;
                      setColorPicker({
                        kind: 'mesh',
                        id: activeMeshPoint.id,
                        rect: e.currentTarget.getBoundingClientRect(),
                      });
                    }}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 7,
                      flexShrink: 0,
                      backgroundColor: activeMeshPoint.color,
                      boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.2)',
                    }}
                  />
                  <span
                    style={{
                      fontSize: 12,
                      color: 'var(--color-fg-muted)',
                      flexShrink: 0,
                    }}
                  >
                    Colour
                  </span>
                  <HexInput
                    value={activeMeshPoint.color}
                    ariaLabel="Mesh point hex colour"
                    onChange={(hex) =>
                      onUpdateDoc((prev) => ({
                        ...prev,
                        mesh: prev.mesh.map((m) =>
                          m.id === activeMeshPoint.id
                            ? { ...m, color: hex }
                            : m,
                        ),
                      }))
                    }
                    onCommit={onCommit}
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={doc.mesh.length <= 1}
                    aria-label="Remove colour point"
                    title="Remove colour point"
                    onClick={() => handleDeleteMeshPoint(activeMeshPoint.id)}
                    style={{ width: 26, height: 26, flexShrink: 0 }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                <Slider
                  label="Reach"
                  value={activeMeshPoint.radius}
                  min={0.08}
                  max={1.6}
                  step={0.01}
                  formatValue={fmtDec2}
                  onChange={(radius) =>
                    onUpdateDoc((prev) => ({
                      ...prev,
                      mesh: prev.mesh.map((m) =>
                        m.id === activeMeshPoint.id ? { ...m, radius } : m,
                      ),
                    }))
                  }
                  onCommit={onCommit}
                />
              </div>
            )}

            <button
              type="button"
              className="wog-action-pill"
              onClick={onToggleMeshPoints}
              style={{
                width: '100%',
                height: 30,
                justifyContent: 'center',
                gap: 7,
              }}
            >
              {showMeshPoints ? <Eye size={13} /> : <EyeOff size={13} />}
              <span>
                {showMeshPoints
                  ? 'Points shown on the canvas'
                  : 'Points hidden on the canvas'}
              </span>
            </button>
          </>
        ) : doc.mode === 'world' ? (
          /* WORLD DISCRETE LAYER COLOURS */
          <>
            <HelperText>
              Each colour is its own layer in the world, mixed in OKLab.
            </HelperText>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {doc.palette.map((stop, idx) => (
                <div
                  key={stop.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 30,
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Pick layer ${idx + 1} colour (${stop.color})`}
                    onClick={(e) => {
                      pickerDirtyRef.current = false;
                      setColorPicker({
                        kind: 'stop',
                        id: stop.id,
                        rect: e.currentTarget.getBoundingClientRect(),
                      });
                    }}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      flexShrink: 0,
                      backgroundColor: stop.color,
                      boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.2)',
                    }}
                  />

                  <HexInput
                    value={stop.color}
                    ariaLabel={`Layer ${idx + 1} hex colour`}
                    onChange={(hex) =>
                      onUpdateDoc((prev) => ({
                        ...prev,
                        palette: prev.palette.map((s) =>
                          s.id === stop.id ? { ...s, color: hex } : s,
                        ),
                      }))
                    }
                    onCommit={onCommit}
                    style={{ flex: 1, minWidth: 0 }}
                  />

                  <button
                    type="button"
                    className={stop.locked ? 'icon-btn active' : 'icon-btn'}
                    aria-label={stop.locked ? 'Unlock colour' : 'Lock colour'}
                    aria-pressed={stop.locked}
                    title={stop.locked ? 'Unlock colour' : 'Lock colour'}
                    onClick={() =>
                      onUpdateDoc(
                        (prev) => ({
                          ...prev,
                          palette: prev.palette.map((s) =>
                            s.id === stop.id ? { ...s, locked: !s.locked } : s,
                          ),
                        }),
                        true,
                      )
                    }
                    style={{ width: 24, height: 24 }}
                  >
                    {stop.locked ? <Lock size={12.5} /> : <Unlock size={12.5} />}
                  </button>

                  <button
                    type="button"
                    className="icon-btn"
                    disabled={doc.palette.length <= 2}
                    aria-label="Remove colour"
                    title="Remove colour"
                    onClick={() =>
                      onUpdateDoc((prev) => {
                        if (prev.palette.length <= 2) return prev;
                        const next = prev.palette.filter((s) => s.id !== stop.id);
                        return {
                          ...prev,
                          palette: next.map((s, i) => ({
                            ...s,
                            position: next.length > 1 ? i / (next.length - 1) : 0,
                          })),
                        };
                      }, true)
                    }
                    style={{ width: 24, height: 24 }}
                  >
                    <Trash2 size={12.5} />
                  </button>
                </div>
              ))}
            </div>

            {/* World action row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
              <button
                type="button"
                className="wog-action-pill"
                disabled={doc.palette.length >= 12}
                aria-label="Add colour"
                title="Add colour"
                onClick={handleAddStop}
                style={{ width: 28, padding: 0 }}
              >
                <Plus size={13} />
              </button>

              <button
                type="button"
                className="wog-action-pill"
                aria-label="Reverse colours"
                title="Reverse"
                onClick={handleReversePalette}
                style={{ width: 28, padding: 0 }}
              >
                <ArrowLeftRight size={13} />
              </button>

              <button
                ref={paletteBtnRef}
                type="button"
                className={
                  paletteLibOpen ? 'wog-action-pill active' : 'wog-action-pill'
                }
                aria-label="Palette library"
                aria-expanded={paletteLibOpen}
                title="Palette library"
                onClick={() => setPaletteLibOpen((v) => !v)}
                style={{ flex: 1 }}
              >
                <Palette size={13} />
                <span>Palettes</span>
              </button>

              <button
                ref={copyBtnRef}
                type="button"
                className={
                  copyMenuOpen ? 'wog-action-pill active' : 'wog-action-pill'
                }
                aria-label="Copy palette"
                aria-haspopup="menu"
                aria-expanded={copyMenuOpen}
                title="Copy palette"
                onClick={() => setCopyMenuOpen((v) => !v)}
              >
                <Copy size={12.5} />
                <span>Copy</span>
              </button>
            </div>
          </>
        ) : (
          /* FLOW, LINEAR, RADIAL, AURORA GRADIENT STOPS */
          <>
            <GradientStopBar
              stops={doc.palette}
              smooth={doc.smooth}
              onAddStop={(pos, color) =>
                onUpdateDoc(
                  (prev) => ({
                    ...prev,
                    palette: [
                      ...prev.palette,
                      { id: makeId(), color, position: pos, locked: false },
                    ].sort((a, b) => a.position - b.position),
                  }),
                  true,
                )
              }
              onMoveStop={(id, pos) =>
                onUpdateDoc((prev) => ({
                  ...prev,
                  palette: prev.palette.map((s) =>
                    s.id === id ? { ...s, position: pos } : s,
                  ),
                }))
              }
              onRemoveStop={(id) =>
                onUpdateDoc((prev) => {
                  if (prev.palette.length <= 2) return prev;
                  return {
                    ...prev,
                    palette: prev.palette.filter((s) => s.id !== id),
                  };
                }, true)
              }
              onCommit={onCommit}
              onOpenStopPicker={(id, rect) => {
                pickerDirtyRef.current = false;
                setColorPicker({ kind: 'stop', id, rect });
              }}
            />

            {/* Stop Rows (sorted by position) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {sortedStops.map((stop, idx) => (
                <div
                  key={stop.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    height: 28,
                  }}
                >
                  <button
                    type="button"
                    aria-label={`Pick stop ${idx + 1} colour (${stop.color})`}
                    onClick={(e) => {
                      pickerDirtyRef.current = false;
                      setColorPicker({
                        kind: 'stop',
                        id: stop.id,
                        rect: e.currentTarget.getBoundingClientRect(),
                      });
                    }}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 6,
                      flexShrink: 0,
                      backgroundColor: stop.color,
                      boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.2)',
                    }}
                  />

                  <HexInput
                    value={stop.color}
                    ariaLabel={`Stop ${idx + 1} hex colour`}
                    onChange={(hex) =>
                      onUpdateDoc((prev) => ({
                        ...prev,
                        palette: prev.palette.map((s) =>
                          s.id === stop.id ? { ...s, color: hex } : s,
                        ),
                      }))
                    }
                    onCommit={onCommit}
                    style={{ flex: 1, minWidth: 0 }}
                  />

                  <StopPercentControl
                    position={stop.position}
                    onChange={(pos) =>
                      onUpdateDoc(
                        (prev) => ({
                          ...prev,
                          palette: prev.palette
                            .map((s) =>
                              s.id === stop.id ? { ...s, position: pos } : s,
                            )
                            .sort((a, b) => a.position - b.position),
                        }),
                        true,
                      )
                    }
                  />

                  <button
                    type="button"
                    className={stop.locked ? 'icon-btn active' : 'icon-btn'}
                    aria-label={stop.locked ? 'Unlock colour' : 'Lock colour'}
                    aria-pressed={stop.locked}
                    title={stop.locked ? 'Unlock colour' : 'Lock colour'}
                    onClick={() =>
                      onUpdateDoc(
                        (prev) => ({
                          ...prev,
                          palette: prev.palette.map((s) =>
                            s.id === stop.id ? { ...s, locked: !s.locked } : s,
                          ),
                        }),
                        true,
                      )
                    }
                    style={{ width: 24, height: 24 }}
                  >
                    {stop.locked ? <Lock size={12.5} /> : <Unlock size={12.5} />}
                  </button>

                  <button
                    type="button"
                    className="icon-btn"
                    disabled={doc.palette.length <= 2}
                    aria-label="Remove colour"
                    title="Remove colour"
                    onClick={() =>
                      onUpdateDoc((prev) => {
                        if (prev.palette.length <= 2) return prev;
                        return {
                          ...prev,
                          palette: prev.palette.filter((s) => s.id !== stop.id),
                        };
                      }, true)
                    }
                    style={{ width: 24, height: 24 }}
                  >
                    <Trash2 size={12.5} />
                  </button>
                </div>
              ))}
            </div>

            {/* Action row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
              <button
                type="button"
                className="wog-action-pill"
                disabled={doc.palette.length >= 12}
                aria-label="Add colour"
                title="Add colour"
                onClick={handleAddStop}
                style={{ width: 28, padding: 0 }}
              >
                <Plus size={13} />
              </button>

              <button
                type="button"
                className="wog-action-pill"
                aria-label="Reverse"
                title="Reverse"
                onClick={handleReversePalette}
                style={{ width: 28, padding: 0 }}
              >
                <ArrowLeftRight size={13} />
              </button>

              <button
                type="button"
                className="wog-action-pill"
                aria-label="Distribute evenly"
                title="Distribute evenly"
                onClick={handleDistributeEvenly}
                style={{ width: 28, padding: 0 }}
              >
                <AlignHorizontalSpaceAround size={13} />
              </button>

              <button
                ref={paletteBtnRef}
                type="button"
                className={
                  paletteLibOpen ? 'wog-action-pill active' : 'wog-action-pill'
                }
                aria-label="Palette library"
                aria-expanded={paletteLibOpen}
                title="Palette library"
                onClick={() => setPaletteLibOpen((v) => !v)}
                style={{ flex: 1 }}
              >
                <Palette size={13} />
                <span>Palettes</span>
              </button>

              <button
                ref={copyBtnRef}
                type="button"
                className={
                  copyMenuOpen ? 'wog-action-pill active' : 'wog-action-pill'
                }
                aria-label="Copy"
                aria-haspopup="menu"
                aria-expanded={copyMenuOpen}
                title="Copy palette"
                onClick={() => setCopyMenuOpen((v) => !v)}
              >
                <Copy size={12.5} />
                <span>Copy</span>
              </button>
            </div>

            {/* Natural / Vivid blend space */}
            <div
              className="segmented"
              role="radiogroup"
              aria-label="Colour blend space"
              style={{ gridTemplateColumns: '1fr 1fr', marginTop: 2 }}
            >
              <button
                type="button"
                role="radio"
                aria-checked={doc.space === 'oklab'}
                className={
                  doc.space === 'oklab'
                    ? 'segmented-item active'
                    : 'segmented-item'
                }
                title="Blend in OKLab: soft and realistic"
                onClick={() =>
                  onUpdateDoc((prev) => ({ ...prev, space: 'oklab' }), true)
                }
              >
                Natural
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={doc.space === 'oklch'}
                className={
                  doc.space === 'oklch'
                    ? 'segmented-item active'
                    : 'segmented-item'
                }
                title="Blend around the colour wheel (OKLCH): no grey in between"
                onClick={() =>
                  onUpdateDoc((prev) => ({ ...prev, space: 'oklch' }), true)
                }
              >
                Vivid
              </button>
            </div>

            {/* Smooth transitions toggle */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: 2,
              }}
            >
              <span
                style={{
                  fontSize: 12,
                  color: 'rgba(243, 242, 238, 0.85)',
                }}
              >
                Smooth transitions
              </span>
              <Switch
                checked={doc.smooth}
                ariaLabel="Smooth transitions"
                onChange={(smooth) =>
                  onUpdateDoc((prev) => ({ ...prev, smooth }), true)
                }
              />
            </div>
          </>
        )}
      </Section>

      {/* SECTION 2: Shape (mode-specific) */}
      <Section
        title="Shape"
        open={openSections.shape}
        onToggleOpen={() => toggleSection('shape')}
      >
        {doc.mode === 'world' && (
          <>
            <Slider
              label="Scale"
              value={doc.shape.scale}
              min={0.3}
              max={4}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(scale) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, scale } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Warp"
              value={doc.shape.warp}
              min={0}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(warp) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, warp } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Softness"
              value={doc.shape.blend}
              min={0}
              max={1}
              step={0.01}
              formatValue={fmtPct}
              parseValue={parsePct}
              onChange={(blend) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, blend } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Direction"
              value={doc.shape.angle}
              min={0}
              max={TWO_PI}
              step={DEG_STEP}
              formatValue={fmtDeg}
              parseValue={parseDeg}
              onChange={(angle) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, angle } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Stretch"
              value={doc.shape.stretch}
              min={0}
              max={1}
              step={0.01}
              formatValue={fmtPct}
              parseValue={parsePct}
              onChange={(stretch) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, stretch } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Glow"
              value={doc.shape.glow}
              min={0}
              max={1}
              step={0.01}
              formatValue={fmtPct}
              parseValue={parsePct}
              onChange={(glow) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, glow } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Contrast"
              value={doc.shape.contrast}
              min={0.5}
              max={2.2}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(contrast) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, contrast } }))
              }
              onCommit={onCommit}
            />
            <HelperText>
              Drag the canvas to wander through the world. Every spot is a
              different gradient.
            </HelperText>
          </>
        )}

        {doc.mode === 'noise' && (
          <>
            <div
              className="segmented"
              role="radiogroup"
              aria-label="Flow style"
              style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
            >
              {FLOW_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  role="radio"
                  aria-checked={doc.shape.style === st.id}
                  className={
                    doc.shape.style === st.id
                      ? 'segmented-item active'
                      : 'segmented-item'
                  }
                  onClick={() =>
                    onUpdateDoc(
                      (p) => ({ ...p, shape: { ...p.shape, style: st.id } }),
                      true,
                    )
                  }
                >
                  {st.label}
                </button>
              ))}
            </div>
            <Slider
              label="Scale"
              value={doc.shape.scale}
              min={0.1}
              max={4}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(scale) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, scale } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Flow"
              value={doc.shape.warp}
              min={0}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(warp) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, warp } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Detail"
              value={doc.shape.detail}
              min={1}
              max={6}
              step={1}
              formatValue={fmtInt}
              onChange={(detail) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, detail } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Contrast"
              value={doc.shape.contrast}
              min={0.2}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(contrast) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, contrast } }))
              }
              onCommit={onCommit}
            />
          </>
        )}

        {doc.mode === 'mesh' && (
          <>
            <Slider
              label="Softness"
              value={doc.shape.softness}
              min={0.3}
              max={2.5}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(softness) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, softness } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Flow"
              value={doc.shape.warp}
              min={0}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(warp) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, warp } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Wavelength"
              value={doc.shape.scale}
              min={0.1}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(scale) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, scale } }))
              }
              onCommit={onCommit}
            />
          </>
        )}

        {doc.mode === 'linear' && (
          <>
            <Slider
              label="Angle"
              value={doc.shape.angle}
              min={0}
              max={TWO_PI}
              step={DEG_STEP}
              formatValue={fmtDeg}
              parseValue={parseDeg}
              onChange={(angle) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, angle } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Repeat"
              value={doc.shape.repeat}
              min={1}
              max={12}
              step={1}
              formatValue={fmtRepeat}
              parseValue={parseRepeat}
              onChange={(repeat) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, repeat } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Flow"
              value={doc.shape.warp}
              min={0}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(warp) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, warp } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Wavelength"
              value={doc.shape.scale}
              min={0.1}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(scale) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, scale } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Contrast"
              value={doc.shape.contrast}
              min={0.2}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(contrast) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, contrast } }))
              }
              onCommit={onCommit}
            />
          </>
        )}

        {doc.mode === 'radial' && (
          <>
            <Slider
              label="Size"
              value={doc.shape.spread}
              min={0.1}
              max={4}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(spread) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, spread } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Repeat"
              value={doc.shape.repeat}
              min={1}
              max={12}
              step={1}
              formatValue={fmtRepeat}
              parseValue={parseRepeat}
              onChange={(repeat) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, repeat } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Flow"
              value={doc.shape.warp}
              min={0}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(warp) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, warp } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Wavelength"
              value={doc.shape.scale}
              min={0.1}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(scale) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, scale } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Contrast"
              value={doc.shape.contrast}
              min={0.2}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(contrast) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, contrast } }))
              }
              onCommit={onCommit}
            />
            <HelperText>Drag the canvas to move the centre.</HelperText>
          </>
        )}

        {doc.mode === 'aurora' && (
          <>
            <Slider
              label="Angle"
              value={doc.shape.angle}
              min={0}
              max={TWO_PI}
              step={DEG_STEP}
              formatValue={fmtDeg}
              parseValue={parseDeg}
              onChange={(angle) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, angle } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Beam width"
              value={doc.shape.beamWidth}
              min={0.03}
              max={1.5}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(beamWidth) =>
                onUpdateDoc((p) => ({
                  ...p,
                  shape: { ...p.shape, beamWidth },
                }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Flow"
              value={doc.shape.warp}
              min={0}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(warp) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, warp } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Wavelength"
              value={doc.shape.scale}
              min={0.1}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(scale) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, scale } }))
              }
              onCommit={onCommit}
            />
            <Slider
              label="Contrast"
              value={doc.shape.contrast}
              min={0.2}
              max={3}
              step={0.01}
              formatValue={fmtDec2}
              onChange={(contrast) =>
                onUpdateDoc((p) => ({ ...p, shape: { ...p.shape, contrast } }))
              }
              onCommit={onCommit}
            />
          </>
        )}
      </Section>

      {/* SECTION 3: Light (shown only for Flow, Linear, Radial, Aurora) */}
      {showLightSection && (
        <Section
          title="Light"
          open={openSections.light}
          onToggleOpen={() => toggleSection('light')}
        >
          <div
            className="segmented"
            role="radiogroup"
            aria-label="Light composite mode"
            style={{ gridTemplateColumns: '1fr 1fr' }}
          >
            <button
              type="button"
              role="radio"
              aria-checked={doc.composite === 'palette'}
              className={
                doc.composite === 'palette'
                  ? 'segmented-item active'
                  : 'segmented-item'
              }
              onClick={() =>
                onUpdateDoc((p) => ({ ...p, composite: 'palette' }), true)
              }
            >
              Palette
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={doc.composite === 'light'}
              className={
                doc.composite === 'light'
                  ? 'segmented-item active'
                  : 'segmented-item'
              }
              onClick={() =>
                onUpdateDoc((p) => ({ ...p, composite: 'light' }), true)
              }
            >
              Light on dark
            </button>
          </div>

          {doc.composite === 'light' && (
            <>
              <div
                className="surface"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  height: 32,
                  padding: '0 8px',
                  borderRadius: 8,
                }}
              >
                <button
                  type="button"
                  aria-label={`Pick background colour (${doc.bgColor})`}
                  onClick={(e) => {
                    pickerDirtyRef.current = false;
                    setColorPicker({
                      kind: 'bg',
                      rect: e.currentTarget.getBoundingClientRect(),
                    });
                  }}
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 5,
                    flexShrink: 0,
                    backgroundColor: doc.bgColor,
                    boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.22)',
                  }}
                />
                <span
                  style={{
                    fontSize: 12,
                    color: 'rgba(243, 242, 238, 0.85)',
                    flex: 1,
                  }}
                >
                  Background
                </span>
                <HexInput
                  value={doc.bgColor}
                  ariaLabel="Background hex colour"
                  onChange={(bgColor) => onUpdateDoc((p) => ({ ...p, bgColor }))}
                  onCommit={onCommit}
                  style={{ width: 74, textAlign: 'right' }}
                />
              </div>

              <Slider
                label="Glow"
                value={doc.glowGamma}
                min={0.3}
                max={4}
                step={0.01}
                formatValue={fmtDec2}
                onChange={(glowGamma) =>
                  onUpdateDoc((p) => ({ ...p, glowGamma }))
                }
                onCommit={onCommit}
              />
            </>
          )}
        </Section>
      )}

      {/* EFFECT 1: Grain */}
      <Section
        title="Grain"
        open={openSections.grain}
        onToggleOpen={() => toggleSection('grain')}
        right={
          <Switch
            checked={doc.grain.enabled}
            ariaLabel="Toggle Grain"
            onChange={(enabled) => toggleEffectEnabled('grain', enabled)}
          />
        }
      >
        <Slider
          label="Amount"
          value={doc.grain.amount}
          min={0}
          max={1}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(amount) =>
            onUpdateDoc((p) => ({ ...p, grain: { ...p.grain, amount } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Grain size"
          value={doc.grain.size}
          min={0.5}
          max={5}
          step={0.1}
          formatValue={fmtDec1}
          onChange={(size) =>
            onUpdateDoc((p) => ({ ...p, grain: { ...p.grain, size } }))
          }
          onCommit={onCommit}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingTop: 2,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span style={{ fontSize: 12, color: 'rgba(243, 242, 238, 0.85)' }}>
              Colour grain
            </span>
            <span style={{ fontSize: 11, color: 'var(--color-fg-subtle)' }}>
              Analogue film look
            </span>
          </div>
          <Switch
            checked={doc.grain.color}
            ariaLabel="Colour grain"
            onChange={(color) =>
              onUpdateDoc(
                (p) => ({ ...p, grain: { ...p.grain, color } }),
                true,
              )
            }
          />
        </div>
      </Section>

      {/* EFFECT 2: Ribbed glass */}
      <Section
        title="Ribbed glass"
        open={openSections.glass}
        onToggleOpen={() => toggleSection('glass')}
        right={
          <Switch
            checked={doc.glass.enabled}
            ariaLabel="Toggle Ribbed glass"
            onChange={(enabled) => toggleEffectEnabled('glass', enabled)}
          />
        }
      >
        <Slider
          label="Ribs"
          value={doc.glass.count}
          min={3}
          max={120}
          step={1}
          formatValue={fmtInt}
          onChange={(count) =>
            onUpdateDoc((p) => ({ ...p, glass: { ...p.glass, count } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Refraction"
          value={doc.glass.refraction}
          min={0}
          max={1.5}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(refraction) =>
            onUpdateDoc((p) => ({ ...p, glass: { ...p.glass, refraction } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Shadow"
          value={doc.glass.depth}
          min={0}
          max={1}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(depth) =>
            onUpdateDoc((p) => ({ ...p, glass: { ...p.glass, depth } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Angle"
          value={doc.glass.angle}
          min={0}
          max={Math.PI}
          step={DEG_STEP}
          formatValue={fmtDeg}
          parseValue={parseDeg}
          onChange={(angle) =>
            onUpdateDoc((p) => ({ ...p, glass: { ...p.glass, angle } }))
          }
          onCommit={onCommit}
        />
      </Section>

      {/* EFFECT 3: Sheen & relief */}
      <Section
        title="Sheen & relief"
        open={openSections.sheen}
        onToggleOpen={() => toggleSection('sheen')}
        right={
          <Switch
            checked={doc.sheen.enabled}
            ariaLabel="Toggle Sheen & relief"
            onChange={(enabled) => toggleEffectEnabled('sheen', enabled)}
          />
        }
      >
        <Slider
          label="Strength"
          value={doc.sheen.amount}
          min={0}
          max={1}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(amount) =>
            onUpdateDoc((p) => ({ ...p, sheen: { ...p.sheen, amount } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Relief"
          value={doc.sheen.relief}
          min={0}
          max={1}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(relief) =>
            onUpdateDoc((p) => ({ ...p, sheen: { ...p.sheen, relief } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Shine"
          value={doc.sheen.shine}
          min={0}
          max={1}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(shine) =>
            onUpdateDoc((p) => ({ ...p, sheen: { ...p.sheen, shine } }))
          }
          onCommit={onCommit}
        />
      </Section>

      {/* EFFECT 4: Pixel */}
      <Section
        title="Pixel"
        open={openSections.pixel}
        onToggleOpen={() => toggleSection('pixel')}
        right={
          <Switch
            checked={doc.pixel.enabled}
            ariaLabel="Toggle Pixel"
            onChange={(enabled) => toggleEffectEnabled('pixel', enabled)}
          />
        }
      >
        <Slider
          label="Pixel size"
          value={doc.pixel.size}
          min={4}
          max={120}
          step={1}
          formatValue={fmtPx}
          onChange={(size) =>
            onUpdateDoc((p) => ({ ...p, pixel: { ...p.pixel, size } }))
          }
          onCommit={onCommit}
        />
        <HelperText>
          A mosaic of the gradient, sharp at every export size.
        </HelperText>
      </Section>

      {/* EFFECT 5: Split */}
      <Section
        title="Split"
        open={openSections.split}
        onToggleOpen={() => toggleSection('split')}
        right={
          <Switch
            checked={doc.split.enabled}
            ariaLabel="Toggle Split"
            onChange={(enabled) => toggleEffectEnabled('split', enabled)}
          />
        }
      >
        <Slider
          label="Bands"
          value={doc.split.bands}
          min={2}
          max={12}
          step={1}
          formatValue={fmtInt}
          onChange={(bands) =>
            onUpdateDoc((p) => ({ ...p, split: { ...p.split, bands } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Shift"
          value={doc.split.amount}
          min={0}
          max={1.5}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(amount) =>
            onUpdateDoc((p) => ({ ...p, split: { ...p.split, amount } }))
          }
          onCommit={onCommit}
        />
      </Section>

      {/* EFFECT 6: Halftone */}
      <Section
        title="Halftone"
        open={openSections.halftone}
        onToggleOpen={() => toggleSection('halftone')}
        right={
          <Switch
            checked={doc.halftone.enabled}
            ariaLabel="Toggle Halftone"
            onChange={(enabled) => toggleEffectEnabled('halftone', enabled)}
          />
        }
      >
        <Slider
          label="Dot size"
          value={doc.halftone.size}
          min={6}
          max={80}
          step={1}
          formatValue={fmtPx}
          onChange={(size) =>
            onUpdateDoc((p) => ({ ...p, halftone: { ...p.halftone, size } }))
          }
          onCommit={onCommit}
        />
        <HelperText>
          A rotated print screen; dots grow where the gradient is dark.
        </HelperText>
      </Section>

      {/* EFFECT 7: Vignette */}
      <Section
        title="Vignette"
        open={openSections.vignette}
        onToggleOpen={() => toggleSection('vignette')}
        right={
          <Switch
            checked={doc.vignette.enabled}
            ariaLabel="Toggle Vignette"
            onChange={(enabled) => toggleEffectEnabled('vignette', enabled)}
          />
        }
      >
        <Slider
          label="Strength"
          value={doc.vignette.amount}
          min={0}
          max={1}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(amount) =>
            onUpdateDoc((p) => ({ ...p, vignette: { ...p.vignette, amount } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Reach"
          value={doc.vignette.radius}
          min={0.4}
          max={2}
          step={0.01}
          formatValue={fmtDec2}
          onChange={(radius) =>
            onUpdateDoc((p) => ({ ...p, vignette: { ...p.vignette, radius } }))
          }
          onCommit={onCommit}
        />
      </Section>

      {/* EFFECT 8: Pixel dither */}
      <Section
        title="Pixel dither"
        open={openSections.dither}
        onToggleOpen={() => toggleSection('dither')}
        right={
          <Switch
            checked={doc.dither.enabled}
            ariaLabel="Toggle Pixel dither"
            onChange={(enabled) => toggleEffectEnabled('dither', enabled)}
          />
        }
      >
        <Slider
          label="Cell size"
          value={doc.dither.size}
          min={2}
          max={48}
          step={0.5}
          formatValue={fmtPx1}
          onChange={(size) =>
            onUpdateDoc((p) => ({ ...p, dither: { ...p.dither, size } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Tones"
          value={doc.dither.levels}
          min={2}
          max={8}
          step={1}
          formatValue={fmtInt}
          onChange={(levels) =>
            onUpdateDoc((p) => ({ ...p, dither: { ...p.dither, levels } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Gap"
          value={doc.dither.gap}
          min={0}
          max={0.6}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(gap) =>
            onUpdateDoc((p) => ({ ...p, dither: { ...p.dither, gap } }))
          }
          onCommit={onCommit}
        />
        <HelperText>
          A grid of small squares; in-between colours turn into a fine pattern.
        </HelperText>
      </Section>

      {/* EFFECT 9: Colour correction (NO switch) */}
      <Section
        title="Colour correction"
        open={openSections.adjust}
        onToggleOpen={() => toggleSection('adjust')}
        right={
          hasColorCorrection ? (
            <button
              type="button"
              onClick={() =>
                onUpdateDoc(
                  (p) => ({
                    ...p,
                    adjust: { hue: 0, saturation: 1, brightness: 0 },
                  }),
                  true,
                )
              }
              style={{
                fontSize: 11,
                color: 'var(--color-fg-muted)',
                padding: '2px 6px',
                borderRadius: 5,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = 'var(--color-fg)';
                e.currentTarget.style.backgroundColor =
                  'rgba(255, 255, 255, 0.06)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'var(--color-fg-muted)';
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              Reset
            </button>
          ) : undefined
        }
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <div className="hue-spectrum-bar" aria-hidden="true" />
          <Slider
            label="Hue"
            value={doc.adjust.hue}
            min={-180}
            max={180}
            step={1}
            formatValue={fmtSignedDeg}
            onChange={(hue) =>
              onUpdateDoc((p) => ({ ...p, adjust: { ...p.adjust, hue } }))
            }
            onCommit={onCommit}
          />
        </div>
        <Slider
          label="Saturation"
          value={doc.adjust.saturation}
          min={0}
          max={2}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(saturation) =>
            onUpdateDoc((p) => ({
              ...p,
              adjust: { ...p.adjust, saturation },
            }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Brightness"
          value={doc.adjust.brightness}
          min={-0.4}
          max={0.4}
          step={0.01}
          formatValue={fmtDec2}
          onChange={(brightness) =>
            onUpdateDoc((p) => ({
              ...p,
              adjust: { ...p.adjust, brightness },
            }))
          }
          onCommit={onCommit}
        />
      </Section>

      {/* EFFECT 10: Motion */}
      <Section
        title="Motion"
        open={openSections.motion}
        onToggleOpen={() => toggleSection('motion')}
        right={
          <Switch
            checked={doc.motion.enabled}
            ariaLabel="Toggle Motion"
            onChange={(enabled) => toggleEffectEnabled('motion', enabled)}
          />
        }
      >
        <Slider
          label="Loop length"
          value={doc.motion.duration}
          min={3}
          max={40}
          step={1}
          formatValue={fmtSec}
          onChange={(duration) =>
            onUpdateDoc((p) => ({ ...p, motion: { ...p.motion, duration } }))
          }
          onCommit={onCommit}
        />
        <Slider
          label="Intensity"
          value={doc.motion.amount}
          min={0.05}
          max={1}
          step={0.01}
          formatValue={fmtPct}
          parseValue={parsePct}
          onChange={(amount) =>
            onUpdateDoc((p) => ({ ...p, motion: { ...p.motion, amount } }))
          }
          onCommit={onCommit}
        />
        <HelperText>
          Seamless loop · export it as a video from Export
        </HelperText>
      </Section>

      {/* Harmony Dropdown Menu */}
      {harmonyMenuOpen &&
        createPortal(
          <div
            ref={harmonyMenuRef}
            role="menu"
            aria-label="Choose harmony"
            className="menu-panel"
            style={{
              top: harmonyMenuPos.top,
              left: harmonyMenuPos.left,
              minWidth: 204,
            }}
          >
            {HARMONY_OPTIONS.map((opt) => {
              const active = opt.id === harmony;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  className="menu-item"
                  onClick={() => {
                    onHarmonyChange(opt.id);
                    setHarmonyMenuOpen(false);
                  }}
                >
                  <span>{opt.label}</span>
                  {active && (
                    <Check size={13.5} style={{ color: 'var(--color-fg)' }} />
                  )}
                </button>
              );
            })}
          </div>,
          document.body,
        )}

      {/* Curated Palette Library Popover */}
      {paletteLibOpen &&
        createPortal(
          <div
            ref={palettePopRef}
            role="dialog"
            aria-label="Palette library"
            className="surface-raised"
            style={{
              position: 'fixed',
              top: palettePopPos.top,
              left: palettePopPos.left,
              width: 280,
              maxHeight: 380,
              overflowY: 'auto',
              padding: 10,
              borderRadius: 12,
              zIndex: 75,
              animation: 'popIn 130ms var(--ease-out-soft)',
            }}
          >
            <div
              style={{
                fontSize: 11.5,
                fontWeight: 500,
                color: 'var(--color-fg-muted)',
                marginBottom: 8,
                paddingLeft: 2,
              }}
            >
              Palette library
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: 7,
              }}
            >
              {CURATED_PALETTES.map((pal) => (
                <button
                  key={pal.name}
                  type="button"
                  className="wog-palette-card"
                  onClick={() => handleApplyCuratedPalette(pal.colors)}
                >
                  <div
                    style={{
                      width: '100%',
                      height: 26,
                      borderRadius: 5,
                      background: `linear-gradient(to right, ${pal.colors.join(', ')})`,
                      boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.14)',
                    }}
                  />
                  <span
                    style={{
                      fontSize: 11,
                      color: 'rgba(243, 242, 238, 0.85)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      width: '100%',
                    }}
                  >
                    {pal.name}
                  </span>
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}

      {/* Copy Palette Dropdown Menu */}
      {copyMenuOpen &&
        createPortal(
          <div
            ref={copyMenuRef}
            role="menu"
            aria-label="Copy palette format"
            className="menu-panel"
            style={{
              top: copyMenuPos.top,
              left: copyMenuPos.left,
              minWidth: 176,
            }}
          >
            {COPY_FORMATS.map((fmt) => (
              <button
                key={fmt}
                type="button"
                role="menuitem"
                className="menu-item"
                onClick={() => {
                  setCopyMenuOpen(false);
                  onCopyPalette(fmt);
                }}
              >
                <span>{COPY_FORMAT_LABELS[fmt].label}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}

      {/* Active ColorPickerPopover */}
      {resolvedPicker && (
        <ColorPickerPopover
          color={resolvedPicker.color}
          anchorRect={resolvedPicker.rect}
          quickSwatches={resolvedPicker.quickSwatches}
          onChange={resolvedPicker.onChange}
          onClose={() => {
            setColorPicker(null);
            if (pickerDirtyRef.current) {
              pickerDirtyRef.current = false;
              window.setTimeout(() => onCommit(), 0);
            }
          }}
        />
      )}
    </aside>
  );
};
