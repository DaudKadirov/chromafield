import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Copy,
  Download,
  ExternalLink,
  Link2,
  MoreHorizontal,
  Pencil,
  Trash2,
  Upload,
} from 'lucide-react';
import { FavoriteItem, GradientDoc, StylePreset } from '../types/gradient';
import { STYLE_CATEGORIES, STYLE_PRESETS } from '../data/styles';
import { renderDocThumbnail } from '../engine/renderer';
import { formatRelativeTime } from '../data/persistence';

export interface LibrarySidebarProps {
  activeTab: 'styles' | 'favorites';
  onTabChange: (tab: 'styles' | 'favorites') => void;
  activeStyleId: string | null;
  onSelectStyle: (preset: StylePreset) => void;
  favorites: FavoriteItem[];
  activeFavoriteId: string | null;
  onOpenFavorite: (fav: FavoriteItem) => void;
  onSaveFavorite: () => void;
  onRenameFavorite: (id: string, name: string) => void;
  onDuplicateFavorite: (id: string) => void;
  onDeleteFavorite: (id: string) => void;
  onCopyFavoriteLink: (fav: FavoriteItem) => void;
  onImportFavorites: (file: File) => void;
  onExportAllFavorites: () => void;
}

// Persistent in-memory thumbnail cache + gentle batched render queue
const thumbCache = new Map<string, string>();
interface ThumbJob {
  key: string;
  doc: GradientDoc;
  cb: (url: string) => void;
  cancelled: boolean;
}
const thumbQueue: ThumbJob[] = [];
let queueScheduled = false;

function flushThumbQueue() {
  queueScheduled = false;
  const batchSize = 6;
  let processed = 0;
  while (thumbQueue.length > 0 && processed < batchSize) {
    const job = thumbQueue.shift()!;
    if (job.cancelled) continue;
    let url = thumbCache.get(job.key);
    if (!url) {
      try {
        url = renderDocThumbnail(job.doc, 220, 148);
        if (url) {
          thumbCache.set(job.key, url);
        }
      } catch {
        url = '';
      }
    }
    if (url && !job.cancelled) {
      job.cb(url);
    }
    processed += 1;
  }
  if (thumbQueue.length > 0) {
    queueScheduled = true;
    window.setTimeout(flushThumbQueue, 16);
  }
}

function enqueueThumb(
  key: string,
  doc: GradientDoc,
  cb: (url: string) => void,
): () => void {
  const existing = thumbCache.get(key);
  if (existing) {
    cb(existing);
    return () => {};
  }
  const job: ThumbJob = { key, doc, cb, cancelled: false };
  thumbQueue.push(job);
  if (!queueScheduled) {
    queueScheduled = true;
    window.setTimeout(flushThumbQueue, 0);
  }
  return () => {
    job.cancelled = true;
  };
}

function buildFallbackCss(doc: GradientDoc): string {
  const colors =
    doc.mode === 'mesh'
      ? doc.mesh.map((m) => m.color)
      : [...doc.palette]
          .sort((a, b) => a.position - b.position)
          .map((s) => s.color);
  if (colors.length === 0) return '#151516';
  if (colors.length === 1) return colors[0];
  if (doc.composite === 'light' && doc.mode !== 'mesh' && doc.mode !== 'world') {
    return `radial-gradient(circle at 50% 50%, ${colors.join(', ')}, ${doc.bgColor})`;
  }
  return `linear-gradient(135deg, ${colors.join(', ')})`;
}

const DocThumb: React.FC<{
  cacheKey: string;
  doc: GradientDoc;
  alt: string;
}> = React.memo(({ cacheKey, doc, alt }) => {
  const [src, setSrc] = useState<string | null>(() => thumbCache.get(cacheKey) ?? null);
  const fallback = useMemo(() => buildFallbackCss(doc), [doc]);

  useEffect(() => {
    const cached = thumbCache.get(cacheKey);
    if (cached) {
      setSrc(cached);
      return;
    }
    return enqueueThumb(cacheKey, doc, (url) => setSrc(url));
  }, [cacheKey, doc]);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '220 / 148',
        background: fallback,
        overflow: 'hidden',
      }}
    >
      {src && (
        <img
          src={src}
          alt={alt}
          draggable={false}
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      )}
    </div>
  );
});

const LIBRARY_CSS = `
.wog-style-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  text-align: left;
  padding: 0;
  border-radius: 9px;
  transition: transform 130ms var(--ease-out-soft);
}
.wog-style-card:hover .wog-card-thumb {
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22), 0 4px 12px rgba(0, 0, 0, 0.45);
}
.wog-style-card.active .wog-card-thumb {
  box-shadow: 0 0 0 1.5px var(--color-fg), 0 4px 14px rgba(0, 0, 0, 0.5);
}
.wog-card-thumb {
  position: relative;
  width: 100%;
  border-radius: 8px;
  overflow: hidden;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  transition: box-shadow 140ms var(--ease-out-soft);
}
.wog-fav-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.wog-fav-more {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--color-fg);
  background-color: rgba(11, 11, 12, 0.72);
  backdrop-filter: blur(6px);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.14);
  opacity: 0;
  transition: opacity 130ms var(--ease-out-soft), background-color 120ms var(--ease-out-soft);
  z-index: 3;
}
.wog-fav-card:hover .wog-fav-more,
.wog-fav-card:focus-within .wog-fav-more,
.wog-fav-more.open {
  opacity: 1;
}
.wog-fav-more:hover {
  background-color: rgba(20, 20, 22, 0.92);
}
`;

export const LibrarySidebar: React.FC<LibrarySidebarProps> = ({
  activeTab,
  onTabChange,
  activeStyleId,
  onSelectStyle,
  favorites,
  activeFavoriteId,
  onOpenFavorite,
  onSaveFavorite,
  onRenameFavorite,
  onDuplicateFavorite,
  onDeleteFavorite,
  onCopyFavoriteLink,
  onImportFavorites,
  onExportAllFavorites,
}) => {
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuBtnRef = useRef<HTMLButtonElement>(null);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const [headerMenuPos, setHeaderMenuPos] = useState({ top: 0, left: 0 });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [cardMenu, setCardMenu] = useState<{
    fav: FavoriteItem;
    rect: DOMRect;
  } | null>(null);
  const cardMenuRef = useRef<HTMLDivElement>(null);
  const [cardMenuPos, setCardMenuPos] = useState({ top: 0, left: 0 });

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);
  const renameDoneRef = useRef(false);

  const [nowTick, setNowTick] = useState(() => Date.now());

  // Gently refresh relative timestamps every minute while Favorites tab is open
  useEffect(() => {
    if (activeTab !== 'favorites' || favorites.length === 0) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [activeTab, favorites.length]);

  useEffect(() => {
    if (renamingId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingId]);

  useLayoutEffect(() => {
    if (!headerMenuOpen || !headerMenuBtnRef.current) return;
    const rect = headerMenuBtnRef.current.getBoundingClientRect();
    const width = headerMenuRef.current?.offsetWidth || 180;
    setHeaderMenuPos({
      top: rect.bottom + 6,
      left: Math.max(10, Math.min(window.innerWidth - width - 10, rect.right - width)),
    });
  }, [headerMenuOpen]);

  useLayoutEffect(() => {
    if (!cardMenu) return;
    const menuW = cardMenuRef.current?.offsetWidth || 184;
    const menuH = cardMenuRef.current?.offsetHeight || 190;
    let left = cardMenu.rect.right - menuW;
    if (left < 10) left = cardMenu.rect.left;
    if (left + menuW > window.innerWidth - 10) {
      left = window.innerWidth - menuW - 10;
    }
    let top = cardMenu.rect.bottom + 4;
    if (top + menuH > window.innerHeight - 10) {
      top = Math.max(10, cardMenu.rect.top - menuH - 4);
    }
    setCardMenuPos({ top, left });
  }, [cardMenu]);

  useEffect(() => {
    if (!headerMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        headerMenuRef.current?.contains(target) ||
        headerMenuBtnRef.current?.contains(target)
      ) {
        return;
      }
      setHeaderMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [headerMenuOpen]);

  useEffect(() => {
    if (!cardMenu) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (cardMenuRef.current?.contains(target)) return;
      setCardMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setCardMenu(null);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [cardMenu]);

  const groupedPresets = useMemo(() => {
    return STYLE_CATEGORIES.map((category) => ({
      category,
      presets: STYLE_PRESETS.filter((p) => p.category === category),
    }));
  }, []);

  const startRename = (fav: FavoriteItem) => {
    renameDoneRef.current = false;
    setRenamingId(fav.id);
    setRenameDraft(fav.name);
  };

  const commitRename = (favId: string) => {
    if (renameDoneRef.current) return;
    renameDoneRef.current = true;
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (trimmed) {
      onRenameFavorite(favId, trimmed);
    }
  };

  const cancelRename = () => {
    if (renameDoneRef.current) return;
    renameDoneRef.current = true;
    setRenamingId(null);
  };

  return (
    <aside
      aria-label="Library"
      style={{
        width: 268,
        minWidth: 268,
        flexShrink: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'var(--color-panel)',
        borderRight: '1px solid var(--color-line)',
        overflow: 'hidden',
      }}
    >
      <style>{LIBRARY_CSS}</style>

      {/* Hidden file input for Favorites import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onImportFavorites(file);
          }
          e.target.value = '';
        }}
      />

      {/* Tabs Header */}
      <div
        style={{
          height: 44,
          minHeight: 44,
          padding: '0 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--color-line)',
          flexShrink: 0,
        }}
      >
        <div
          role="tablist"
          aria-label="Library sections"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            height: '100%',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'styles'}
            onClick={() => onTabChange('styles')}
            style={{
              position: 'relative',
              height: '100%',
              display: 'inline-flex',
              alignItems: 'center',
              fontSize: 12.5,
              fontWeight: activeTab === 'styles' ? 500 : 400,
              color:
                activeTab === 'styles'
                  ? 'var(--color-fg)'
                  : 'var(--color-fg-muted)',
              transition: 'color 130ms var(--ease-out-soft)',
            }}
          >
            Styles
            {activeTab === 'styles' && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 1.5,
                  backgroundColor: 'var(--color-fg)',
                  borderRadius: 9999,
                }}
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'favorites'}
            onClick={() => onTabChange('favorites')}
            style={{
              position: 'relative',
              height: '100%',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              fontWeight: activeTab === 'favorites' ? 500 : 400,
              color:
                activeTab === 'favorites'
                  ? 'var(--color-fg)'
                  : 'var(--color-fg-muted)',
              transition: 'color 130ms var(--ease-out-soft)',
            }}
          >
            <span>Favorites</span>
            {favorites.length > 0 && (
              <span
                className="font-mono tabular"
                style={{
                  fontSize: 10.5,
                  lineHeight: 1,
                  padding: '2px 5px',
                  borderRadius: 9999,
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  color: 'var(--color-fg-muted)',
                }}
              >
                {favorites.length}
              </span>
            )}
            {activeTab === 'favorites' && (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 1.5,
                  backgroundColor: 'var(--color-fg)',
                  borderRadius: 9999,
                }}
              />
            )}
          </button>
        </div>

        {activeTab === 'favorites' && (
          <button
            ref={headerMenuBtnRef}
            type="button"
            className={headerMenuOpen ? 'icon-btn active' : 'icon-btn'}
            aria-label="Favorites options"
            aria-haspopup="menu"
            aria-expanded={headerMenuOpen}
            title="Import or export favorites"
            onClick={() => setHeaderMenuOpen((v) => !v)}
            style={{ width: 26, height: 26 }}
          >
            <MoreHorizontal size={15} />
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        {activeTab === 'styles' ? (
          <div style={{ padding: '12px 12px 24px' }}>
            {groupedPresets.map(({ category, presets }, catIdx) => (
              <section
                key={category}
                style={{ marginTop: catIdx === 0 ? 0 : 18 }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 500,
                    color: 'var(--color-fg-subtle)',
                    letterSpacing: '0.02em',
                    marginBottom: 8,
                    paddingLeft: 1,
                  }}
                >
                  {category}
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: '10px 8px',
                  }}
                >
                  {presets.map((preset) => {
                    const isActive = preset.id === activeStyleId;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={
                          isActive ? 'wog-style-card active' : 'wog-style-card'
                        }
                        aria-pressed={isActive}
                        onClick={() => onSelectStyle(preset)}
                      >
                        <div className="wog-card-thumb">
                          <DocThumb
                            cacheKey={`style:${preset.id}`}
                            doc={preset.doc}
                            alt={preset.name}
                          />
                        </div>
                        <span
                          style={{
                            marginTop: 5,
                            fontSize: 11.5,
                            fontWeight: isActive ? 500 : 400,
                            color: isActive
                              ? 'var(--color-fg)'
                              : 'var(--color-fg-muted)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            width: '100%',
                            paddingLeft: 1,
                          }}
                        >
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : favorites.length === 0 ? (
          /* Favorites Empty State */
          <div
            style={{
              height: '100%',
              minHeight: 280,
              padding: '36px 22px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
            }}
          >
            <div
              className="font-display"
              style={{
                fontStyle: 'italic',
                fontSize: 25,
                lineHeight: 1.15,
                color: 'var(--color-fg)',
                marginBottom: 8,
              }}
            >
              No favorites yet
            </div>
            <p
              style={{
                margin: '0 0 18px',
                fontSize: 12,
                lineHeight: 1.55,
                color: 'var(--color-fg-muted)',
                maxWidth: 214,
              }}
            >
              Save gradients you love with the heart or the S key. They are saved
              locally so you can open, tweak and export them anytime.
            </p>
            <button
              type="button"
              className="primary-fill"
              onClick={onSaveFavorite}
              style={{
                height: 32,
                padding: '0 14px',
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 550,
              }}
            >
              Save this gradient
            </button>
          </div>
        ) : (
          /* Favorites Grid */
          <div
            style={{
              padding: '12px 12px 24px',
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '12px 8px',
            }}
          >
            {favorites.map((fav) => {
              const isActive = fav.id === activeFavoriteId;
              const isMenuOpen = cardMenu?.fav.id === fav.id;
              const isRenaming = renamingId === fav.id;

              return (
                <div key={fav.id} className="wog-fav-card">
                  <div
                    className="wog-card-thumb"
                    style={{
                      boxShadow: isActive
                        ? '0 0 0 1.5px var(--color-fg), 0 4px 14px rgba(0, 0, 0, 0.5)'
                        : undefined,
                    }}
                  >
                    <button
                      type="button"
                      aria-label={`Open ${fav.name}`}
                      onClick={() => onOpenFavorite(fav)}
                      style={{
                        display: 'block',
                        width: '100%',
                        padding: 0,
                      }}
                    >
                      <DocThumb
                        cacheKey={`fav:${fav.id}:${fav.updatedAt}`}
                        doc={fav.doc}
                        alt={fav.name}
                      />
                    </button>

                    <button
                      type="button"
                      className={
                        isMenuOpen ? 'wog-fav-more open' : 'wog-fav-more'
                      }
                      aria-label={`Options for ${fav.name}`}
                      aria-haspopup="menu"
                      aria-expanded={isMenuOpen}
                      title="Options"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        setCardMenu((prev) =>
                          prev?.fav.id === fav.id ? null : { fav, rect },
                        );
                      }}
                    >
                      <MoreHorizontal size={13} />
                    </button>
                  </div>

                  {/* Title (double-click to rename) */}
                  <div style={{ marginTop: 5, paddingLeft: 1, minWidth: 0 }}>
                    {isRenaming ? (
                      <input
                        ref={renameInputRef}
                        type="text"
                        aria-label="Rename favorite"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => commitRename(fav.id)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitRename(fav.id);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelRename();
                          }
                        }}
                        style={{
                          width: '100%',
                          height: 20,
                          padding: '0 4px',
                          borderRadius: 4,
                          border: '1px solid rgba(255, 255, 255, 0.24)',
                          backgroundColor: 'var(--color-control)',
                          color: 'var(--color-fg)',
                          fontSize: 11.5,
                          outline: 'none',
                        }}
                      />
                    ) : (
                      <div
                        title="Double-click to rename"
                        onDoubleClick={() => startRename(fav)}
                        onClick={() => onOpenFavorite(fav)}
                        style={{
                          fontSize: 11.5,
                          fontWeight: isActive ? 500 : 450,
                          color: isActive
                            ? 'var(--color-fg)'
                            : 'rgba(243, 242, 238, 0.88)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          cursor: 'pointer',
                        }}
                      >
                        {fav.name}
                      </div>
                    )}

                    <div
                      style={{
                        fontSize: 10.5,
                        color: 'var(--color-fg-subtle)',
                        marginTop: 1,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {formatRelativeTime(fav.updatedAt || fav.createdAt, nowTick)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Favorites header "..." menu */}
      {headerMenuOpen &&
        createPortal(
          <div
            ref={headerMenuRef}
            role="menu"
            aria-label="Favorites options"
            className="menu-panel"
            style={{
              top: headerMenuPos.top,
              left: headerMenuPos.left,
              minWidth: 168,
            }}
          >
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setHeaderMenuOpen(false);
                fileInputRef.current?.click();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Upload size={13.5} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Import…</span>
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              disabled={favorites.length === 0}
              onClick={() => {
                setHeaderMenuOpen(false);
                onExportAllFavorites();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Download size={13.5} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Export all</span>
              </span>
            </button>
          </div>,
          document.body,
        )}

      {/* Favorite card Options menu */}
      {cardMenu &&
        createPortal(
          <div
            ref={cardMenuRef}
            role="menu"
            aria-label={`Options for ${cardMenu.fav.name}`}
            className="menu-panel"
            style={{
              top: cardMenuPos.top,
              left: cardMenuPos.left,
              minWidth: 184,
            }}
          >
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                const fav = cardMenu.fav;
                setCardMenu(null);
                onOpenFavorite(fav);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <ExternalLink size={13.5} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Open</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                const fav = cardMenu.fav;
                setCardMenu(null);
                startRename(fav);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Pencil size={13.5} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Rename</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                const id = cardMenu.fav.id;
                setCardMenu(null);
                onDuplicateFavorite(id);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Copy size={13.5} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Duplicate</span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                const fav = cardMenu.fav;
                setCardMenu(null);
                onCopyFavoriteLink(fav);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Link2 size={13.5} style={{ color: 'var(--color-fg-muted)' }} />
                <span>Copy share link</span>
              </span>
            </button>

            <div className="menu-sep" />

            <button
              type="button"
              role="menuitem"
              className="menu-item danger"
              onClick={() => {
                const id = cardMenu.fav.id;
                setCardMenu(null);
                onDeleteFavorite(id);
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Trash2 size={13.5} />
                <span>Delete</span>
              </span>
            </button>
          </div>,
          document.body,
        )}
    </aside>
  );
};
