import React, { useEffect, useRef, useState } from 'react';

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  formatValue?: (v: number) => string;
  parseValue?: (text: string) => number | null;
  onChange: (value: number) => void;
  onCommit?: () => void;
}

function snapValue(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, raw));
  if (step <= 0) return clamped;
  const snapped = min + Math.round((clamped - min) / step) * step;
  const stepStr = step.toString();
  const decIdx = stepStr.indexOf('.');
  const decimals = decIdx >= 0 ? stepStr.length - decIdx - 1 : 0;
  const result = decimals <= 6 ? Number(snapped.toFixed(decimals)) : snapped;
  return Math.min(max, Math.max(min, result));
}

function defaultFormat(v: number, step: number): string {
  if (step >= 1) return String(Math.round(v));
  const stepStr = step.toString();
  const decIdx = stepStr.indexOf('.');
  const decimals = decIdx >= 0 ? Math.min(stepStr.length - decIdx - 1, 2) : 2;
  return v.toFixed(decimals);
}

function defaultParse(text: string): number | null {
  const n = parseFloat(text.trim());
  return Number.isFinite(n) ? n : null;
}

export const Slider: React.FC<SliderProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  formatValue,
  parseValue,
  onChange,
  onCommit,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const draggingRef = useRef(false);
  const editDoneRef = useRef(false);

  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const safeRange = max - min;
  const ratio =
    safeRange > 0 ? Math.min(1, Math.max(0, (value - min) / safeRange)) : 0;
  const displayValue = formatValue
    ? formatValue(value)
    : defaultFormat(value, step);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el || safeRange <= 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const next = snapValue(min + t * safeRange, min, max, step);
    onChange(next);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isEditing) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-slider-value]')) return;
    e.preventDefault();
    draggingRef.current = true;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromClientX(e.clientX);
  };

  const scheduleCommit = () => {
    if (!onCommit) return;
    window.setTimeout(() => {
      onCommit();
    }, 0);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    scheduleCommit();
  };

  const startEditing = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    editDoneRef.current = false;
    setDraft(displayValue);
    setIsEditing(true);
  };

  const commitEdit = () => {
    if (editDoneRef.current) return;
    editDoneRef.current = true;
    const parsed = parseValue ? parseValue(draft) : defaultParse(draft);
    setIsEditing(false);
    if (parsed !== null && Number.isFinite(parsed)) {
      const clamped = Math.min(max, Math.max(min, parsed));
      const next = snapValue(clamped, min, max, step);
      onChange(next);
      scheduleCommit();
    }
  };

  const cancelEdit = () => {
    if (editDoneRef.current) return;
    editDoneRef.current = true;
    setIsEditing(false);
  };

  const handleTrackKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isEditing) return;
    const mult = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = snapValue(value + step * mult, min, max, step);
      onChange(next);
      scheduleCommit();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = snapValue(value - step * mult, min, max, step);
      onChange(next);
      scheduleCommit();
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(min);
      scheduleCommit();
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(max);
      scheduleCommit();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      startEditing(e);
    }
  };

  const fillAlpha = isDragging ? 0.16 : isHovered ? 0.13 : 0.1;

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={isEditing ? -1 : 0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={displayValue}
      className="surface"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
      onKeyDown={handleTrackKeyDown}
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        width: '100%',
        height: 32,
        padding: '0 10px',
        borderRadius: 8,
        overflow: 'hidden',
        cursor: isEditing ? 'default' : 'ew-resize',
        touchAction: 'none',
        outline: 'none',
        backgroundColor:
          isHovered || isDragging
            ? 'var(--color-control-hover)'
            : 'var(--color-control)',
        transition: 'background-color 120ms var(--ease-out-soft)',
      }}
    >
      {/* Inner fill bar */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: `${ratio * 100}%`,
          backgroundColor: `rgba(255, 255, 255, ${fillAlpha})`,
          pointerEvents: 'none',
          transition: isDragging
            ? 'background-color 120ms var(--ease-out-soft)'
            : 'background-color 120ms var(--ease-out-soft)',
        }}
      />

      {/* Label */}
      <span
        style={{
          position: 'relative',
          zIndex: 1,
          fontSize: 12,
          fontWeight: 450,
          color: 'rgba(243, 242, 238, 0.85)',
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {label}
      </span>

      {/* Numeric readout or inline input */}
      <div
        data-slider-value="true"
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          alignItems: 'center',
          flexShrink: 0,
        }}
      >
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            aria-label={`Type a value for ${label}`}
            className="font-mono tabular"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                commitEdit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelEdit();
              }
            }}
            style={{
              width: 56,
              height: 22,
              padding: '0 5px',
              borderRadius: 5,
              border: '1px solid rgba(255, 255, 255, 0.24)',
              backgroundColor: 'rgba(11, 11, 12, 0.9)',
              color: 'var(--color-fg)',
              fontSize: 11,
              textAlign: 'right',
              outline: 'none',
            }}
          />
        ) : (
          <button
            type="button"
            aria-label={`Type a value for ${label}`}
            title="Click to type a value"
            className="font-mono tabular"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={startEditing}
            style={{
              padding: '2px 4px',
              marginRight: -4,
              borderRadius: 4,
              fontSize: 11,
              color: 'var(--color-fg-muted)',
              cursor: 'text',
              transition: 'color 120ms var(--ease-out-soft), background-color 120ms var(--ease-out-soft)',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = 'var(--color-fg)';
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--color-fg-muted)';
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            {displayValue}
          </button>
        )}
      </div>
    </div>
  );
};
