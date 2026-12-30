import React, { useRef, useState } from 'react';
import {
  ChevronUp,
  Frame,
  Minus,
  Palette,
  Pause,
  Play,
  Plus,
  Shapes,
  Sparkles,
} from 'lucide-react';
import type { FrameState } from '../types/gradient';
import { getFrameDisplayLabel } from '../data/frames';
import { SizePopover } from './SizePopover';

export interface BottomToolbarProps {
  frame: FrameState;
  zoom: number;
  motionEnabled: boolean;
  onGenerateEverything: () => void;
  onGenerateShape: () => void;
  onGenerateColours: () => void;
  onToggleMotion: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onChangeFrame: (frame: FrameState) => void;
}

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  frame,
  zoom,
  motionEnabled,
  onGenerateEverything,
  onGenerateShape,
  onGenerateColours,
  onToggleMotion,
  onZoomIn,
  onZoomOut,
  onResetView,
  onChangeFrame,
}) => {
  const sizeBtnRef = useRef<HTMLButtonElement>(null);
  const [sizeAnchor, setSizeAnchor] = useState<DOMRect | null>(null);
  const frameLabel = getFrameDisplayLabel(frame);

  const toggleSizePopover = () => {
    if (sizeAnchor) {
      setSizeAnchor(null);
      return;
    }
    if (sizeBtnRef.current) {
      setSizeAnchor(sizeBtnRef.current.getBoundingClientRect());
    }
  };

  return (
    <>
      <div
        role="toolbar"
        aria-label="Canvas actions"
        className="surface-raised"
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          bottom: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 30,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: 5,
          borderRadius: 16,
          maxWidth: 'calc(100% - 24px)',
          whiteSpace: 'nowrap',
        }}
      >
        {/* Primary Generate button */}
        <button
          type="button"
          onClick={onGenerateEverything}
          aria-label="Generate everything"
          title="Generate everything (G)"
          className="primary-fill"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 32,
            padding: '0 12px',
            borderRadius: 11,
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          <Sparkles size={13.5} strokeWidth={2} />
          <span>Generate</span>
        </button>

        {/* Shape */}
        <ToolbarPillButton
          onClick={onGenerateShape}
          ariaLabel="New shape"
          title="New shape (Space)"
        >
          <Shapes size={13.5} strokeWidth={1.8} />
          <span>Shape</span>
        </ToolbarPillButton>

        {/* Colours */}
        <ToolbarPillButton
          onClick={onGenerateColours}
          ariaLabel="New colours"
          title="New colours (C)"
        >
          <Palette size={13.5} strokeWidth={1.8} />
          <span>Colours</span>
        </ToolbarPillButton>

        <Divider />

        {/* Play / Pause motion */}
        <button
          type="button"
          onClick={onToggleMotion}
          aria-label={motionEnabled ? 'Pause motion' : 'Play motion'}
          aria-pressed={motionEnabled}
          title={motionEnabled ? 'Pause motion (P)' : 'Play motion (P)'}
          className={`icon-btn${motionEnabled ? ' active' : ''}`}
          style={{
            width: 32,
            height: 32,
            borderRadius: 10,
            color: motionEnabled ? 'var(--color-fg)' : 'var(--color-fg-muted)',
          }}
        >
          {motionEnabled ? (
            <Pause size={14} strokeWidth={2} fill="currentColor" />
          ) : (
            <Play size={14} strokeWidth={2} style={{ marginLeft: 1 }} />
          )}
        </button>

        {/* Zoom controls */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 1,
          }}
        >
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out"
            title="Zoom out (−)"
            disabled={zoom <= 0.251}
            className="icon-btn"
            style={{ width: 28, height: 32, borderRadius: 9 }}
          >
            <Minus size={13.5} />
          </button>

          <button
            type="button"
            onClick={onResetView}
            aria-label="Reset zoom and view"
            title="Reset view (0)"
            className="font-mono tabular"
            style={{
              height: 32,
              minWidth: 46,
              padding: '0 6px',
              borderRadius: 8,
              fontSize: 11.5,
              color: 'var(--color-fg-muted)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background-color 120ms var(--ease-out-soft), color 120ms var(--ease-out-soft)',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.06)';
              e.currentTarget.style.color = 'var(--color-fg)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = 'var(--color-fg-muted)';
            }}
          >
            {Math.round(zoom * 100)}%
          </button>

          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in"
            title="Zoom in (+)"
            disabled={zoom >= 3.999}
            className="icon-btn"
            style={{ width: 28, height: 32, borderRadius: 9 }}
          >
            <Plus size={13.5} />
          </button>
        </div>

        <Divider />

        {/* Choose size */}
        <button
          ref={sizeBtnRef}
          type="button"
          onClick={toggleSizePopover}
          aria-label="Choose size"
          aria-expanded={sizeAnchor !== null}
          title="Choose export frame size"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 32,
            padding: '0 10px',
            borderRadius: 10,
            fontSize: 12.5,
            color: 'var(--color-fg)',
            backgroundColor: sizeAnchor ? 'rgba(255, 255, 255, 0.09)' : 'transparent',
            transition: 'background-color 120ms var(--ease-out-soft)',
          }}
          onMouseEnter={(e) => {
            if (!sizeAnchor) {
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.06)';
            }
          }}
          onMouseLeave={(e) => {
            if (!sizeAnchor) {
              e.currentTarget.style.backgroundColor = 'transparent';
            }
          }}
        >
          <Frame size={13.5} strokeWidth={1.8} style={{ color: 'var(--color-fg-muted)' }} />
          <span style={{ fontWeight: 500 }}>{frameLabel.name}</span>
          <span
            className="font-mono tabular"
            style={{
              fontSize: 11,
              color: 'var(--color-fg-subtle)',
            }}
          >
            {frameLabel.ratio}
          </span>
          <ChevronUp
            size={12}
            style={{
              color: 'var(--color-fg-subtle)',
              transform: sizeAnchor ? 'rotate(180deg)' : 'none',
              transition: 'transform 140ms var(--ease-out-soft)',
            }}
          />
        </button>
      </div>

      {sizeAnchor && (
        <SizePopover
          frame={frame}
          anchorRect={sizeAnchor}
          placement="top"
          triggerRef={sizeBtnRef}
          onChange={onChangeFrame}
          onClose={() => setSizeAnchor(null)}
        />
      )}
    </>
  );
};

const Divider: React.FC = () => (
  <div
    aria-hidden="true"
    style={{
      width: 1,
      height: 18,
      margin: '0 2px',
      backgroundColor: 'var(--color-line-strong)',
      flexShrink: 0,
    }}
  />
);

const ToolbarPillButton: React.FC<{
  onClick: () => void;
  ariaLabel: string;
  title: string;
  children: React.ReactNode;
}> = ({ onClick, ariaLabel, title, children }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={ariaLabel}
    title={title}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 6,
      height: 32,
      padding: '0 10px',
      borderRadius: 10,
      fontSize: 12.5,
      fontWeight: 500,
      color: 'rgba(243, 242, 238, 0.88)',
      transition: 'background-color 120ms var(--ease-out-soft), color 120ms var(--ease-out-soft)',
    }}
    onMouseEnter={(e) => {
      e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.07)';
      e.currentTarget.style.color = 'var(--color-fg)';
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.backgroundColor = 'transparent';
      e.currentTarget.style.color = 'rgba(243, 242, 238, 0.88)';
    }}
  >
    {children}
  </button>
);
