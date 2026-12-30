import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';
import type { ToastMessage } from '../types/gradient';

/* ============================================================================
 * ShortcutsModal
 * ========================================================================== */

export interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  label: string;
  keys: string[];
}

const SHORTCUT_GROUPS: Array<{ title: string; items: ShortcutRow[] }> = [
  {
    title: 'Discover',
    items: [
      { label: 'Generate everything (shape + colours)', keys: ['G'] },
      { label: 'New shape', keys: ['Space'] },
      { label: 'New colours', keys: ['C'] },
      { label: 'Type: World, Flow, Mesh, Linear, Radial, Aurora', keys: ['1–6'] },
      { label: 'Motion on/off', keys: ['P'] },
    ],
  },
  {
    title: 'Save & share',
    items: [
      { label: 'Save to favorites', keys: ['S'] },
      { label: 'Export', keys: ['E'] },
      { label: 'Undo', keys: ['⌘Z'] },
      { label: 'Redo', keys: ['⇧⌘Z'] },
    ],
  },
  {
    title: 'View',
    items: [
      { label: 'Explore (pan)', keys: ['Drag'] },
      { label: 'Zoom towards the cursor', keys: ['Scroll'] },
      { label: 'Zoom in and out', keys: ['+−'] },
      { label: 'Reset view', keys: ['0'] },
      { label: 'Frame mask on/off', keys: ['F'] },
      { label: 'Focus mode', keys: ['H'] },
      { label: 'Show library / settings', keys: ['[]'] },
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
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
          maxWidth: 480,
          maxHeight: 'calc(100vh - 32px)',
          overflowY: 'auto',
          borderRadius: 16,
          padding: '18px 20px 20px',
          animation: 'popIn 150ms var(--ease-out-soft)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 15,
              fontWeight: 600,
              color: 'var(--color-fg)',
              letterSpacing: '-0.01em',
            }}
          >
            Keyboard shortcuts
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="icon-btn"
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title}>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 500,
                  letterSpacing: '0.03em',
                  textTransform: 'uppercase',
                  color: 'var(--color-fg-subtle)',
                  marginBottom: 8,
                }}
              >
                {group.title}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                  borderTop: '1px solid var(--color-line)',
                  paddingTop: 6,
                }}
              >
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '5px 2px',
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12.5,
                        color: 'rgba(243, 242, 238, 0.88)',
                      }}
                    >
                      {item.label}
                    </span>
                    <span style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                      {item.keys.map((k) => (
                        <kbd key={k} className="kbd">
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ============================================================================
 * TourOverlay (5-step interactive guided tour)
 * ========================================================================== */

export interface TourOverlayProps {
  open: boolean;
  onClose: () => void;
}

interface TourStep {
  badge: string;
  title: string;
  description: string;
  hint: string;
  positionStyle: React.CSSProperties;
}

const TOUR_STEPS: TourStep[] = [
  {
    badge: 'Top bar · Modes',
    title: '6 Gradient Types',
    description:
      'Switch between World, Flow, Mesh, Linear, Radial, and Aurora engines at any time. Drag directly on the canvas to wander through infinite worlds or move colour points.',
    hint: 'Press 1–6 to jump between gradient types.',
    positionStyle: { top: 68, left: '50%', transform: 'translateX(-50%)' },
  },
  {
    badge: 'Left sidebar · Library',
    title: 'Styles & Favorites Library',
    description:
      'Start from 26 hand-crafted studio styles across Soft, Light on dark, Liquid, Texture, and World — or save your own creations locally with full JSON import and export.',
    hint: 'Press S to save a favorite or [ to toggle the library.',
    positionStyle: { top: 76, left: 284 },
  },
  {
    badge: 'Right sidebar · Colours',
    title: 'Colours & Harmonies',
    description:
      'Interpolate in soft perceptual OKLab or vivid OKLCH, explore 24 curated palettes, lock stops you want to keep, and generate fresh palettes across 9 colour harmonies.',
    hint: 'Press C for new colours, Space for a new shape, or G for everything.',
    positionStyle: { top: 76, right: 316 },
  },
  {
    badge: 'Right sidebar · Effects',
    title: 'Film & Optical Effects',
    description:
      'Layer resolution-independent analogue grain, ribbed glass refraction, metallic sheen & relief, pixel mosaic, halftone screens, Bayer dithering, and seamless loop motion.',
    hint: 'Press P anytime to preview seamless loop motion.',
    positionStyle: { bottom: 86, right: 316 },
  },
  {
    badge: 'Bottom bar & Export',
    title: '8K & Seamless Loop Export',
    description:
      'Choose social, wallpaper, or print frames up to 8K, then export pin-sharp PNG, JPG, or WebP images at up to 4× scale — or record a seamless real-time looping video.',
    hint: 'Press E to open Export, or F to toggle the frame mask.',
    positionStyle: { bottom: 78, left: '50%', transform: 'translateX(-50%)' },
  },
];

export const TourOverlay: React.FC<TourOverlayProps> = ({ open, onClose }) => {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setStepIndex((i) => (i < TOUR_STEPS.length - 1 ? i + 1 : i));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIndex((i) => (i > 0 ? i - 1 : i));
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const step = TOUR_STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  // On narrow viewports, keep popover neatly centered so it never clips off-screen
  const isNarrow = typeof window !== 'undefined' && window.innerWidth < 960;
  const cardPosition: React.CSSProperties = isNarrow
    ? { bottom: 84, left: '50%', transform: 'translateX(-50%)' }
    : step.positionStyle;

  return createPortal(
    <div
      role="dialog"
      aria-modal="false"
      aria-label={`Guided tour step ${stepIndex + 1} of ${TOUR_STEPS.length}: ${step.title}`}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 85,
        backgroundColor: 'rgba(0, 0, 0, 0.36)',
        pointerEvents: 'auto',
      }}
      onClick={onClose}
    >
      <div
        className="surface-raised"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          ...cardPosition,
          width: 344,
          maxWidth: 'calc(100vw - 24px)',
          borderRadius: 15,
          padding: '16px 18px 16px',
          animation: 'popIn 150ms var(--ease-out-soft)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              fontWeight: 500,
              color: 'var(--color-fg-muted)',
              padding: '2px 8px',
              borderRadius: 9999,
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid var(--color-line)',
            }}
          >
            <Sparkles size={11} />
            {step.badge}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tour"
            className="icon-btn"
            style={{ width: 26, height: 26 }}
          >
            <X size={14} />
          </button>
        </div>

        <h3
          className="font-display"
          style={{
            margin: '0 0 6px',
            fontSize: 23,
            fontWeight: 400,
            fontStyle: 'italic',
            lineHeight: 1.15,
            color: 'var(--color-fg)',
          }}
        >
          {step.title}
        </h3>

        <p
          style={{
            margin: '0 0 10px',
            fontSize: 12.5,
            lineHeight: 1.5,
            color: 'var(--color-fg-muted)',
          }}
        >
          {step.description}
        </p>

        <div
          style={{
            fontSize: 11.5,
            color: 'var(--color-fg-subtle)',
            padding: '7px 9px',
            borderRadius: 8,
            backgroundColor: 'rgba(255, 255, 255, 0.035)',
            border: '1px solid var(--color-line)',
            marginBottom: 14,
          }}
        >
          {step.hint}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          {/* Step dots */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {TOUR_STEPS.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => setStepIndex(idx)}
                style={{
                  width: idx === stepIndex ? 18 : 6,
                  height: 6,
                  borderRadius: 9999,
                  backgroundColor:
                    idx === stepIndex
                      ? 'var(--color-fg)'
                      : 'rgba(255, 255, 255, 0.2)',
                  transition: 'width 160ms var(--ease-out-soft), background-color 160ms var(--ease-out-soft)',
                }}
              />
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="surface"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  height: 30,
                  padding: '0 10px',
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 500,
                  color: 'var(--color-fg-muted)',
                }}
              >
                <ArrowLeft size={12.5} />
                Back
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  onClose();
                } else {
                  setStepIndex((i) => i + 1);
                }
              }}
              className="primary-fill"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                height: 30,
                padding: '0 12px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {isLast ? (
                'Done'
              ) : (
                <>
                  Next
                  <ArrowRight size={12.5} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ============================================================================
 * ToastStack
 * ========================================================================== */

export interface ToastStackProps {
  toasts: ToastMessage[];
}

export const ToastStack: React.FC<ToastStackProps> = ({ toasts }) => {
  if (toasts.length === 0) return null;

  return createPortal(
    <div
      aria-live="polite"
      aria-atomic="false"
      style={{
        position: 'fixed',
        bottom: 76,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 120,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6,
        pointerEvents: 'none',
      }}
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="surface-raised"
          style={{
            padding: '7px 14px',
            borderRadius: 9999,
            fontSize: 12.5,
            fontWeight: 500,
            color: 'var(--color-fg)',
            whiteSpace: 'nowrap',
            animation: 'popIn 150ms var(--ease-out-soft)',
          }}
        >
          {toast.text}
        </div>
      ))}
    </div>,
    document.body
  );
};
