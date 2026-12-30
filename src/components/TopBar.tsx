import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  Check,
  CircleDot,
  Compass,
  Download,
  Globe,
  Heart,
  Keyboard,
  Link2,
  Maximize2,
  MoreHorizontal,
  PanelLeft,
  PanelRight,
  Redo2,
  RotateCcw,
  Sparkles,
  Undo2,
  Waves,
  Waypoints,
} from 'lucide-react';
import { GradientMode, MODE_LIST } from '../types/gradient';

export interface TopBarProps {
  mode: GradientMode;
  onModeChange: (mode: GradientMode) => void;
  showLibrary: boolean;
  onToggleLibrary: () => void;
  showSettings: boolean;
  onToggleSettings: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  isFavorited: boolean;
  onSaveFavorite: () => void;
  onCopyShareLink: () => void;
  focusMode: boolean;
  onToggleFocusMode: () => void;
  onOpenShortcuts: () => void;
  onStartTour: () => void;
  onResetView: () => void;
  onOpenExport: () => void;
}

const MODE_ICONS: Record<GradientMode, React.ComponentType<{ size?: number; strokeWidth?: number }>> = {
  world: Globe,
  noise: Waves,
  mesh: Waypoints,
  linear: ArrowUpRight,
  radial: CircleDot,
  aurora: Sparkles,
};

const TOPBAR_CSS = `
.wog-mode-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  padding: 0 11px;
  border-radius: 9999px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--color-fg-muted);
  transition: background-color 130ms var(--ease-out-soft), color 130ms var(--ease-out-soft);
  white-space: nowrap;
}
.wog-mode-btn:hover:not(.active) {
  color: var(--color-fg);
  background-color: rgba(255, 255, 255, 0.045);
}
.wog-mode-btn.active {
  background-color: rgba(255, 255, 255, 0.11);
  color: var(--color-fg);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35), inset 0 1px rgba(255, 255, 255, 0.08);
}
@media (max-width: 1099px) {
  .wog-mode-label {
    display: none;
  }
  .wog-mode-btn {
    padding: 0 9px;
  }
}
`;

const StripedGlobeLogo: React.FC = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    style={{ flexShrink: 0, display: 'block' }}
  >
    <defs>
      <clipPath id="wog-globe-clip">
        <circle cx="12" cy="12" r="10" />
      </clipPath>
    </defs>
    <circle
      cx="12"
      cy="12"
      r="10"
      fill="rgba(255, 255, 255, 0.06)"
      stroke="rgba(243, 242, 238, 0.28)"
      strokeWidth="0.75"
    />
    <g clipPath="url(#wog-globe-clip)">
      <rect x="0" y="2.2" width="24" height="1.5" fill="#f3f2ee" fillOpacity="0.95" />
      <rect x="0" y="5.2" width="24" height="1.8" fill="#f3f2ee" fillOpacity="0.9" />
      <rect x="0" y="8.6" width="24" height="2.1" fill="#f3f2ee" fillOpacity="0.82" />
      <rect x="0" y="12.3" width="24" height="2.2" fill="#f3f2ee" fillOpacity="0.68" />
      <rect x="0" y="16.1" width="24" height="2.0" fill="#f3f2ee" fillOpacity="0.48" />
      <rect x="0" y="19.6" width="24" height="2.0" fill="#f3f2ee" fillOpacity="0.28" />
    </g>
  </svg>
);

export const TopBar: React.FC<TopBarProps> = ({
  mode,
  onModeChange,
  showLibrary,
  onToggleLibrary,
  showSettings,
  onToggleSettings,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  isFavorited,
  onSaveFavorite,
  onCopyShareLink,
  focusMode,
  onToggleFocusMode,
  onOpenShortcuts,
  onStartTour,
  onResetView,
  onOpenExport,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({
    top: 48,
    left: 0,
  });

  useLayoutEffect(() => {
    if (!moreOpen || !moreBtnRef.current) return;
    const btnRect = moreBtnRef.current.getBoundingClientRect();
    const menuWidth = menuRef.current?.offsetWidth || 224;
    const left = Math.min(
      window.innerWidth - menuWidth - 10,
      Math.max(10, btnRect.right - menuWidth),
    );
    setMenuPos({
      top: btnRect.bottom + 6,
      left,
    });
  }, [moreOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        moreBtnRef.current?.contains(target)
      ) {
        return;
      }
      setMoreOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMoreOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  return (
    <header
      style={{
        height: 52,
        minHeight: 52,
        flexShrink: 0,
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
        alignItems: 'center',
        gap: 12,
        padding: '0 12px',
        backgroundColor: 'var(--color-panel)',
        borderBottom: '1px solid var(--color-line)',
        position: 'relative',
        zIndex: 30,
      }}
    >
      <style>{TOPBAR_CSS}</style>

      {/* Left: Library toggle + Brand logo */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          minWidth: 0,
        }}
      >
        <button
          type="button"
          className={showLibrary ? 'icon-btn active' : 'icon-btn'}
          aria-label={showLibrary ? 'Hide library' : 'Show library'}
          aria-pressed={showLibrary}
          title={showLibrary ? 'Hide library ([)' : 'Show library ([)'}
          onClick={onToggleLibrary}
        >
          <PanelLeft size={16} strokeWidth={1.75} />
        </button>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            paddingLeft: 2,
            minWidth: 0,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
        >
          <StripedGlobeLogo />
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'baseline',
              color: 'var(--color-fg)',
              lineHeight: 1,
            }}
          >
            <span
              style={{
                fontSize: 14,
                fontWeight: 500,
                letterSpacing: '-0.012em',
              }}
            >
              World of&nbsp;
            </span>
            <span
              className="font-display"
              style={{
                fontStyle: 'italic',
                fontSize: 19,
                fontWeight: 400,
                letterSpacing: '0.005em',
                lineHeight: 1,
              }}
            >
              Gradients
            </span>
          </span>
        </div>
      </div>

      {/* Center: 6 Gradient Modes pill radiogroup */}
      <div
        role="radiogroup"
        aria-label="Gradient type"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 2,
          padding: 3,
          borderRadius: 9999,
          backgroundColor: 'var(--color-control)',
          boxShadow:
            '0 0 0 1px var(--color-line), inset 0 1px rgba(255, 255, 255, 0.03)',
        }}
      >
        {MODE_LIST.map((m) => {
          const Icon = MODE_ICONS[m.id];
          const isActive = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              aria-label={m.label}
              title={`${m.label} (${m.shortcut})`}
              className={isActive ? 'wog-mode-btn active' : 'wog-mode-btn'}
              onClick={() => onModeChange(m.id)}
            >
              <Icon size={14} strokeWidth={1.8} />
              <span className="wog-mode-label">{m.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Undo, Redo, Favorite, Copy link, More, Export, Settings toggle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 4,
          minWidth: 0,
        }}
      >
        <button
          type="button"
          className="icon-btn"
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (⌘Z)"
          onClick={onUndo}
        >
          <Undo2 size={15} strokeWidth={1.8} />
        </button>

        <button
          type="button"
          className="icon-btn"
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (⇧⌘Z)"
          onClick={onRedo}
        >
          <Redo2 size={15} strokeWidth={1.8} />
        </button>

        <div
          aria-hidden="true"
          style={{
            width: 1,
            height: 16,
            backgroundColor: 'var(--color-line)',
            margin: '0 3px',
            flexShrink: 0,
          }}
        />

        <button
          type="button"
          className={isFavorited ? 'icon-btn heart-active' : 'icon-btn'}
          aria-label="Save to favorites"
          aria-pressed={isFavorited}
          title="Save to favorites (S)"
          onClick={onSaveFavorite}
        >
          <Heart
            size={15}
            strokeWidth={1.8}
            fill={isFavorited ? 'currentColor' : 'none'}
          />
        </button>

        <button
          type="button"
          className="icon-btn"
          aria-label="Copy share link"
          title="Copy share link"
          onClick={onCopyShareLink}
        >
          <Link2 size={15} strokeWidth={1.8} />
        </button>

        <button
          ref={moreBtnRef}
          type="button"
          className={moreOpen ? 'icon-btn active' : 'icon-btn'}
          aria-label="More"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          title="More"
          onClick={() => setMoreOpen((v) => !v)}
        >
          <MoreHorizontal size={16} strokeWidth={1.8} />
        </button>

        <button
          type="button"
          className="primary-fill"
          title="Export (E)"
          onClick={onOpenExport}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            height: 30,
            padding: '0 13px',
            marginLeft: 4,
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 550,
            letterSpacing: '-0.01em',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <Download size={13.5} strokeWidth={2} />
          <span>Export</span>
        </button>

        <button
          type="button"
          className={showSettings ? 'icon-btn active' : 'icon-btn'}
          aria-label={showSettings ? 'Hide settings' : 'Show settings'}
          aria-pressed={showSettings}
          title={showSettings ? 'Hide settings (])' : 'Show settings (])'}
          onClick={onToggleSettings}
          style={{ marginLeft: 2 }}
        >
          <PanelRight size={16} strokeWidth={1.75} />
        </button>
      </div>

      {/* More dropdown menu */}
      {moreOpen &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="More actions"
            className="menu-panel"
            style={{
              top: menuPos.top,
              left: menuPos.left,
              minWidth: 224,
            }}
          >
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMoreOpen(false);
                onCopyShareLink();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Link2 size={14} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Copy share link</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMoreOpen(false);
                onToggleFocusMode();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                {focusMode ? (
                  <Check size={14} style={{ color: 'var(--color-fg)' }} />
                ) : (
                  <Maximize2 size={14} style={{ color: 'var(--color-fg-muted)' }} />
                )}
                <span>Focus mode</span>
              </span>
              <span className="kbd">H</span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMoreOpen(false);
                onOpenShortcuts();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Keyboard size={14} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Keyboard shortcuts</span>
              </span>
              <span className="kbd">?</span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMoreOpen(false);
                onStartTour();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Compass size={14} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Take the tour</span>
              </span>
            </button>

            <div className="menu-sep" />

            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMoreOpen(false);
                onResetView();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <RotateCcw size={14} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Reset view</span>
              </span>
              <span className="kbd">0</span>
            </button>
          </div>,
          document.body,
        )}
    </header>
  );
};
