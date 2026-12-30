import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MODE_LIST,
  cloneDoc,
  makeId,
  type CopyFormat,
  type FavoriteItem,
  type FrameState,
  type GradientDoc,
  type GradientMode,
  type HarmonyMode,
  type StylePreset,
  type ToastMessage,
} from './types/gradient';
import { STYLE_PRESETS } from './data/styles';
import { autoNameGradient } from './data/palettes';
import {
  COPY_FORMAT_LABELS,
  formatCopyPalette,
  generateColours,
  generateEverything,
  generateShape,
} from './data/generators';
import {
  decodeDocFromQuery,
  encodeDocToQuery,
  exportFavoritesJson,
  loadFavorites,
  parseFavoritesImport,
  saveFavorites,
} from './data/persistence';
import { downloadBlob } from './engine/exporter';
import { TopBar } from './components/TopBar';
import { LibrarySidebar } from './components/LibrarySidebar';
import { SettingsSidebar } from './components/SettingsSidebar';
import { CanvasStage } from './components/CanvasStage';
import { BottomToolbar } from './components/BottomToolbar';
import { ExportModal } from './components/ExportModal';
import { ShortcutsModal, ToastStack, TourOverlay } from './components/Overlays';

const MAX_HISTORY = 60;
const ZOOM_STEP = 1.25;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.0;
const TOAST_DURATION_MS = 2400;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fallback below
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  if (!ok) {
    throw new Error('Clipboard copy failed');
  }
}

function docSignature(doc: GradientDoc): string {
  return JSON.stringify(doc);
}

function getInitialState(): { doc: GradientDoc; styleId: string | null } {
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get('g');
    if (param) {
      const decoded = decodeDocFromQuery(param);
      if (decoded) {
        return { doc: decoded, styleId: null };
      }
    }
  } catch {
    // Ignore malformed query string
  }
  const firstStyle = STYLE_PRESETS[0];
  return {
    doc: cloneDoc(firstStyle.doc),
    styleId: firstStyle.id,
  };
}

export default function App() {
  const initial = useMemo(() => getInitialState(), []);

  // Document & Undo/Redo history
  const [doc, setDoc] = useState<GradientDoc>(initial.doc);
  const [past, setPast] = useState<GradientDoc[]>([]);
  const [future, setFuture] = useState<GradientDoc[]>([]);
  const [hasPendingDrag, setHasPendingDrag] = useState(false);

  const docRef = useRef(doc);
  docRef.current = doc;
  const pastRef = useRef(past);
  pastRef.current = past;
  const futureRef = useRef(future);
  futureRef.current = future;
  const dragBaseRef = useRef<GradientDoc | null>(null);
  const autoLightFromAuroraRef = useRef(false);
  const phaseRef = useRef(0);

  // Panels, modes & selections
  const [showLibrary, setShowLibrary] = useState(true);
  const [showSettings, setShowSettings] = useState(true);
  const [libraryTab, setLibraryTab] = useState<'styles' | 'favorites'>('styles');
  const [activeStyleId, setActiveStyleId] = useState<string | null>(initial.styleId);
  const [harmony, setHarmony] = useState<HarmonyMode>('smart');
  const [selectedMeshId, setSelectedMeshId] = useState<string | null>(
    initial.doc.mesh[0]?.id ?? null
  );
  const [showMeshPoints, setShowMeshPoints] = useState(true);
  const [showFrameMask, setShowFrameMask] = useState(true);
  const [viewResetToken, setViewResetToken] = useState(0);
  const [focusMode, setFocusMode] = useState(false);
  const [focusPillVisible, setFocusPillVisible] = useState(false);
  const focusPillHoveredRef = useRef(false);
  const focusHideTimerRef = useRef<number | null>(null);

  // Overlays & modals
  const [exportOpen, setExportOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Favorites
  const [favorites, setFavorites] = useState<FavoriteItem[]>(() => loadFavorites());
  const [activeFavoriteId, setActiveFavoriteId] = useState<string | null>(null);

  // Toast helper
  const showToast = useCallback((text: string) => {
    const id = makeId();
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, TOAST_DURATION_MS);
  }, []);

  // Push snapshot into past stack (capped at MAX_HISTORY)
  const pushPast = useCallback((snapshot: GradientDoc) => {
    const nextPast = [...pastRef.current, cloneDoc(snapshot)];
    const trimmed =
      nextPast.length > MAX_HISTORY
        ? nextPast.slice(nextPast.length - MAX_HISTORY)
        : nextPast;
    pastRef.current = trimmed;
    futureRef.current = [];
    setPast(trimmed);
    setFuture([]);
  }, []);

  // Commit any pending continuous-drag base snapshot to undo history
  const commitHistory = useCallback(() => {
    const base = dragBaseRef.current;
    if (!base) return;
    dragBaseRef.current = null;
    setHasPendingDrag(false);
    if (docSignature(base) !== docSignature(docRef.current)) {
      pushPast(base);
    }
  }, [pushPast]);

  // Unified document update handler (pure outside React state updaters for StrictMode safety)
  const updateDoc = useCallback(
    (updater: (prev: GradientDoc) => GradientDoc, commit = false) => {
      const prev = docRef.current;
      const next = updater(prev);
      if (next === prev) return;

      docRef.current = next;
      setDoc(next);

      // Track if user manually changed composite outside Aurora
      if (next.mode !== 'aurora' && next.composite !== prev.composite) {
        autoLightFromAuroraRef.current = false;
      }

      // Clear style highlight when substantive content changes
      if (
        next.mode !== prev.mode ||
        next.seed !== prev.seed ||
        next.palette !== prev.palette ||
        next.mesh !== prev.mesh ||
        next.shape !== prev.shape ||
        next.composite !== prev.composite ||
        next.adjust !== prev.adjust ||
        next.grain !== prev.grain ||
        next.glass !== prev.glass ||
        next.sheen !== prev.sheen ||
        next.pixel !== prev.pixel ||
        next.split !== prev.split ||
        next.halftone !== prev.halftone ||
        next.vignette !== prev.vignette ||
        next.dither !== prev.dither
      ) {
        setActiveStyleId(null);
      }

      if (commit) {
        const base = dragBaseRef.current ?? prev;
        dragBaseRef.current = null;
        setHasPendingDrag(false);
        pushPast(base);
      } else if (!dragBaseRef.current) {
        dragBaseRef.current = cloneDoc(prev);
        setHasPendingDrag(true);
      }
    },
    [pushPast]
  );

  // Undo & Redo
  const canUndo = past.length > 0 || hasPendingDrag;
  const canRedo = future.length > 0;

  const handleUndo = useCallback(() => {
    if (dragBaseRef.current) {
      const base = cloneDoc(dragBaseRef.current);
      const current = cloneDoc(docRef.current);
      dragBaseRef.current = null;
      setHasPendingDrag(false);
      const nextFuture = [current, ...futureRef.current].slice(0, MAX_HISTORY);
      futureRef.current = nextFuture;
      docRef.current = base;
      setFuture(nextFuture);
      setDoc(base);
      setActiveStyleId(null);
      return;
    }

    const prevPast = pastRef.current;
    if (prevPast.length === 0) return;
    const previous = cloneDoc(prevPast[prevPast.length - 1]);
    const current = cloneDoc(docRef.current);
    const nextPast = prevPast.slice(0, -1);
    const nextFuture = [current, ...futureRef.current].slice(0, MAX_HISTORY);

    pastRef.current = nextPast;
    futureRef.current = nextFuture;
    docRef.current = previous;
    setPast(nextPast);
    setFuture(nextFuture);
    setDoc(previous);
    setActiveStyleId(null);
  }, []);

  const handleRedo = useCallback(() => {
    if (dragBaseRef.current) {
      dragBaseRef.current = null;
      setHasPendingDrag(false);
    }
    const prevFuture = futureRef.current;
    if (prevFuture.length === 0) return;
    const next = cloneDoc(prevFuture[0]);
    const restFuture = prevFuture.slice(1);
    const current = cloneDoc(docRef.current);
    const appendedPast = [...pastRef.current, current];
    const nextPast =
      appendedPast.length > MAX_HISTORY
        ? appendedPast.slice(appendedPast.length - MAX_HISTORY)
        : appendedPast;

    pastRef.current = nextPast;
    futureRef.current = restFuture;
    docRef.current = next;
    setPast(nextPast);
    setFuture(restFuture);
    setDoc(next);
    setActiveStyleId(null);
  }, []);

  // Effective selected mesh point id
  const effectiveSelectedMeshId = useMemo(() => {
    if (doc.mesh.length === 0) return null;
    if (selectedMeshId && doc.mesh.some((m) => m.id === selectedMeshId)) {
      return selectedMeshId;
    }
    return doc.mesh[0].id;
  }, [doc.mesh, selectedMeshId]);

  // Mode switching (Aurora -> Light on dark smoothly; leaving Aurora restores palette if auto-switched)
  const handleModeChange = useCallback(
    (nextMode: GradientMode) => {
      updateDoc((prev) => {
        if (prev.mode === nextMode) return prev;
        let nextComposite = prev.composite;
        if (nextMode === 'aurora') {
          if (prev.composite !== 'light') {
            autoLightFromAuroraRef.current = true;
          }
          nextComposite = 'light';
        } else if (prev.mode === 'aurora' && autoLightFromAuroraRef.current) {
          autoLightFromAuroraRef.current = false;
          nextComposite = 'palette';
        }

        if (nextMode === 'mesh' && prev.mesh.length > 0) {
          setSelectedMeshId((curr) =>
            curr && prev.mesh.some((m) => m.id === curr) ? curr : prev.mesh[0].id
          );
        }

        return {
          ...prev,
          mode: nextMode,
          composite: nextComposite,
        };
      }, true);
    },
    [updateDoc]
  );

  // Generators
  const handleGenerateEverything = useCallback(() => {
    updateDoc((prev) => generateEverything(prev, harmony), true);
  }, [updateDoc, harmony]);

  const handleGenerateShape = useCallback(() => {
    updateDoc((prev) => generateShape(prev), true);
  }, [updateDoc]);

  const handleGenerateColours = useCallback(() => {
    updateDoc((prev) => generateColours(prev, harmony), true);
  }, [updateDoc, harmony]);

  // Copy palette
  const handleCopyPalette = useCallback(
    async (format: CopyFormat) => {
      try {
        const text = formatCopyPalette(docRef.current, format);
        await copyTextToClipboard(text);
        showToast(COPY_FORMAT_LABELS[format].toast);
      } catch {
        showToast('Could not copy to clipboard');
      }
    },
    [showToast]
  );

  // View controls
  const handleZoomBy = useCallback(
    (multiplier: number) => {
      updateDoc((prev) => {
        const nextZoom = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, prev.view.zoom * multiplier)
        );
        if (Math.abs(nextZoom - prev.view.zoom) < 1e-4) return prev;
        return {
          ...prev,
          view: {
            ...prev.view,
            zoom: nextZoom,
          },
        };
      }, true);
    },
    [updateDoc]
  );

  const handleZoomIn = useCallback(() => handleZoomBy(ZOOM_STEP), [handleZoomBy]);
  const handleZoomOut = useCallback(() => handleZoomBy(1 / ZOOM_STEP), [handleZoomBy]);

  const handleResetView = useCallback(() => {
    setViewResetToken((n) => n + 1);
    updateDoc((prev) => {
      if (
        prev.view.offsetX === 0 &&
        prev.view.offsetY === 0 &&
        prev.view.zoom === 1
      ) {
        return prev;
      }
      return {
        ...prev,
        view: { offsetX: 0, offsetY: 0, zoom: 1 },
      };
    }, true);
  }, [updateDoc]);

  const handleChangeFrame = useCallback(
    (frame: FrameState) => {
      updateDoc((prev) => ({ ...prev, frame: { ...frame } }), true);
    },
    [updateDoc]
  );

  const handleToggleMotion = useCallback(() => {
    updateDoc(
      (prev) => ({
        ...prev,
        motion: { ...prev.motion, enabled: !prev.motion.enabled },
      }),
      true
    );
  }, [updateDoc]);

  // Style preset selection
  const handleSelectStyle = useCallback(
    (preset: StylePreset) => {
      autoLightFromAuroraRef.current = false;
      updateDoc((prev) => {
        const next = cloneDoc(preset.doc);
        next.frame = { ...prev.frame };
        next.view = { offsetX: 0, offsetY: 0, zoom: 1 };
        if (next.mode === 'mesh' && next.mesh.length > 0) {
          setSelectedMeshId(next.mesh[0].id);
        }
        return next;
      }, true);
      // Set after updateDoc so the highlight stays active for the chosen style
      setActiveStyleId(preset.id);
      setActiveFavoriteId(null);
      setViewResetToken((n) => n + 1);
    },
    [updateDoc]
  );

  // Favorites tracking & actions
  const currentDocSig = useMemo(() => docSignature(doc), [doc]);

  const matchingFavorite = useMemo(() => {
    if (activeFavoriteId) {
      const active = favorites.find((f) => f.id === activeFavoriteId);
      if (active && docSignature(active.doc) === currentDocSig) {
        return active;
      }
    }
    return favorites.find((f) => docSignature(f.doc) === currentDocSig) ?? null;
  }, [favorites, activeFavoriteId, currentDocSig]);

  const isFavorited = matchingFavorite !== null;

  const persistFavorites = useCallback((next: FavoriteItem[]) => {
    setFavorites(next);
    saveFavorites(next);
  }, []);

  const handleSaveFavorite = useCallback(() => {
    if (matchingFavorite) {
      // Already saved: toggle off cleanly
      const next = favorites.filter((f) => f.id !== matchingFavorite.id);
      persistFavorites(next);
      if (activeFavoriteId === matchingFavorite.id) {
        setActiveFavoriteId(null);
      }
      showToast('Removed from favorites');
      return;
    }

    const now = Date.now();
    const current = cloneDoc(docRef.current);
    const item: FavoriteItem = {
      id: makeId(),
      name: autoNameGradient(current),
      createdAt: now,
      updatedAt: now,
      doc: current,
    };
    persistFavorites([item, ...favorites]);
    setActiveFavoriteId(item.id);
    showToast('Saved to favorites');
  }, [matchingFavorite, favorites, activeFavoriteId, persistFavorites, showToast]);

  const handleOpenFavorite = useCallback(
    (fav: FavoriteItem) => {
      autoLightFromAuroraRef.current = false;
      updateDoc(() => {
        const next = cloneDoc(fav.doc);
        if (next.mode === 'mesh' && next.mesh.length > 0) {
          setSelectedMeshId(next.mesh[0].id);
        }
        return next;
      }, true);
      setActiveStyleId(null);
      setActiveFavoriteId(fav.id);
    },
    [updateDoc]
  );

  const handleRenameFavorite = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const now = Date.now();
      const next = favorites.map((f) =>
        f.id === id ? { ...f, name: trimmed, updatedAt: now } : f
      );
      persistFavorites(next);
    },
    [favorites, persistFavorites]
  );

  const handleDuplicateFavorite = useCallback(
    (id: string) => {
      const src = favorites.find((f) => f.id === id);
      if (!src) return;
      const now = Date.now();
      const copy: FavoriteItem = {
        id: makeId(),
        name: `${src.name} copy`,
        createdAt: now,
        updatedAt: now,
        doc: cloneDoc(src.doc),
      };
      const idx = favorites.findIndex((f) => f.id === id);
      const next = [...favorites];
      next.splice(idx + 1, 0, copy);
      persistFavorites(next);
      showToast('Favorite duplicated');
    },
    [favorites, persistFavorites, showToast]
  );

  const handleDeleteFavorite = useCallback(
    (id: string) => {
      const next = favorites.filter((f) => f.id !== id);
      persistFavorites(next);
      if (activeFavoriteId === id) {
        setActiveFavoriteId(null);
      }
      showToast('Favorite deleted');
    },
    [favorites, activeFavoriteId, persistFavorites, showToast]
  );

  const buildShareUrl = useCallback((targetDoc: GradientDoc): string => {
    const encoded = encodeDocToQuery(targetDoc);
    const query = encoded.startsWith('?')
      ? encoded
      : encoded.startsWith('g=')
        ? `?${encoded}`
        : `?g=${encoded}`;
    return `${window.location.origin}${window.location.pathname}${query}`;
  }, []);

  const handleCopyShareLink = useCallback(async () => {
    try {
      const url = buildShareUrl(docRef.current);
      await copyTextToClipboard(url);
      try {
        const parsed = new URL(url);
        window.history.replaceState(null, '', `${parsed.pathname}${parsed.search}`);
      } catch {
        // Ignore history update errors
      }
      showToast('Share link copied');
    } catch {
      showToast('Could not copy share link');
    }
  }, [buildShareUrl, showToast]);

  const handleCopyFavoriteLink = useCallback(
    async (fav: FavoriteItem) => {
      try {
        const url = buildShareUrl(fav.doc);
        await copyTextToClipboard(url);
        showToast('Share link copied');
      } catch {
        showToast('Could not copy share link');
      }
    },
    [buildShareUrl, showToast]
  );

  const handleImportFavorites = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const imported = parseFavoritesImport(text);
        if (imported.length === 0) {
          showToast('No valid favorites found in file');
          return;
        }
        const existingIds = new Set(favorites.map((f) => f.id));
        const normalized = imported.map((item) => ({
          ...item,
          id: existingIds.has(item.id) ? makeId() : item.id,
        }));
        persistFavorites([...normalized, ...favorites]);
        setLibraryTab('favorites');
        showToast(
          `Imported ${normalized.length} favorite${normalized.length === 1 ? '' : 's'}`
        );
      } catch {
        showToast('Could not import favorites JSON');
      }
    },
    [favorites, persistFavorites, showToast]
  );

  const handleExportAllFavorites = useCallback(() => {
    if (favorites.length === 0) return;
    const json = exportFavoritesJson(favorites);
    const blob = new Blob([json], { type: 'application/json' });
    downloadBlob(blob, 'world-of-gradients-favorites.json');
    showToast('Favorites exported');
  }, [favorites, showToast]);

  // Focus mode floating pill auto-show on mouse move
  useEffect(() => {
    if (!focusMode) {
      setFocusPillVisible(false);
      if (focusHideTimerRef.current !== null) {
        window.clearTimeout(focusHideTimerRef.current);
        focusHideTimerRef.current = null;
      }
      return;
    }

    const reveal = () => {
      setFocusPillVisible(true);
      if (focusHideTimerRef.current !== null) {
        window.clearTimeout(focusHideTimerRef.current);
      }
      focusHideTimerRef.current = window.setTimeout(() => {
        if (!focusPillHoveredRef.current) {
          setFocusPillVisible(false);
        }
      }, 2200);
    };

    reveal();
    window.addEventListener('pointermove', reveal);
    return () => {
      window.removeEventListener('pointermove', reveal);
      if (focusHideTimerRef.current !== null) {
        window.clearTimeout(focusHideTimerRef.current);
        focusHideTimerRef.current = null;
      }
    };
  }, [focusMode]);

  // All 16 keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;

      const metaOrCtrl = e.metaKey || e.ctrlKey;
      const key = e.key;
      const lower = key.toLowerCase();

      // Escape: close top-most overlay or exit focus mode
      if (key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false);
          return;
        }
        if (tourOpen) {
          setTourOpen(false);
          return;
        }
        if (exportOpen) {
          setExportOpen(false);
          return;
        }
        if (focusMode) {
          setFocusMode(false);
        }
        return;
      }

      // Undo / Redo (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Ctrl+Y)
      if (metaOrCtrl && !e.altKey) {
        if (lower === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if ((lower === 'z' && e.shiftKey) || (lower === 'y' && e.ctrlKey && !e.metaKey)) {
          e.preventDefault();
          handleRedo();
          return;
        }
        return;
      }

      // Ignore plain shortcuts while Export modal is open
      if (exportOpen) return;
      if (e.altKey) return;

      if (key === '?' || (e.shiftKey && (key === '/' || e.code === 'Slash'))) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (shortcutsOpen) return;

      if (lower === 'g') {
        e.preventDefault();
        handleGenerateEverything();
        return;
      }

      if (key === ' ') {
        e.preventDefault();
        handleGenerateShape();
        return;
      }

      if (lower === 'c') {
        e.preventDefault();
        handleGenerateColours();
        return;
      }

      if (key >= '1' && key <= '6') {
        const idx = Number(key) - 1;
        const target = MODE_LIST[idx];
        if (target) {
          e.preventDefault();
          handleModeChange(target.id);
        }
        return;
      }

      if (lower === 'p') {
        e.preventDefault();
        handleToggleMotion();
        return;
      }

      if (lower === 's') {
        e.preventDefault();
        handleSaveFavorite();
        return;
      }

      if (lower === 'e') {
        e.preventDefault();
        setExportOpen(true);
        return;
      }

      if (key === '+' || key === '=') {
        e.preventDefault();
        handleZoomIn();
        return;
      }

      if (key === '-' || key === '_') {
        e.preventDefault();
        handleZoomOut();
        return;
      }

      if (key === '0') {
        e.preventDefault();
        handleResetView();
        return;
      }

      if (lower === 'f') {
        e.preventDefault();
        setShowFrameMask((v) => !v);
        return;
      }

      if (lower === 'h') {
        e.preventDefault();
        setFocusMode((v) => !v);
        return;
      }

      if (key === '[') {
        e.preventDefault();
        setShowLibrary((v) => !v);
        return;
      }

      if (key === ']') {
        e.preventDefault();
        setShowSettings((v) => !v);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    exportOpen,
    shortcutsOpen,
    tourOpen,
    focusMode,
    handleUndo,
    handleRedo,
    handleGenerateEverything,
    handleGenerateShape,
    handleGenerateColours,
    handleModeChange,
    handleToggleMotion,
    handleSaveFavorite,
    handleZoomIn,
    handleZoomOut,
    handleResetView,
  ]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        backgroundColor: 'var(--color-app)',
        color: 'var(--color-fg)',
      }}
    >
      {!focusMode && (
        <TopBar
          mode={doc.mode}
          onModeChange={handleModeChange}
          showLibrary={showLibrary}
          onToggleLibrary={() => setShowLibrary((v) => !v)}
          showSettings={showSettings}
          onToggleSettings={() => setShowSettings((v) => !v)}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={handleUndo}
          onRedo={handleRedo}
          isFavorited={isFavorited}
          onSaveFavorite={handleSaveFavorite}
          onCopyShareLink={handleCopyShareLink}
          focusMode={focusMode}
          onToggleFocusMode={() => setFocusMode((v) => !v)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onStartTour={() => setTourOpen(true)}
          onResetView={handleResetView}
          onOpenExport={() => setExportOpen(true)}
        />
      )}

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          overflow: 'hidden',
        }}
      >
        {!focusMode && showLibrary && (
          <LibrarySidebar
            activeTab={libraryTab}
            onTabChange={setLibraryTab}
            activeStyleId={activeStyleId}
            onSelectStyle={handleSelectStyle}
            favorites={favorites}
            activeFavoriteId={activeFavoriteId}
            onOpenFavorite={handleOpenFavorite}
            onSaveFavorite={handleSaveFavorite}
            onRenameFavorite={handleRenameFavorite}
            onDuplicateFavorite={handleDuplicateFavorite}
            onDeleteFavorite={handleDeleteFavorite}
            onCopyFavoriteLink={handleCopyFavoriteLink}
            onImportFavorites={handleImportFavorites}
            onExportAllFavorites={handleExportAllFavorites}
          />
        )}

        <CanvasStage
          doc={doc}
          showFrameMask={showFrameMask}
          selectedMeshId={effectiveSelectedMeshId}
          showMeshPoints={showMeshPoints}
          focusMode={focusMode}
          viewResetToken={viewResetToken}
          onSelectMeshId={setSelectedMeshId}
          onUpdateDoc={updateDoc}
          onCommit={commitHistory}
          phaseRef={phaseRef}
        >
          {!focusMode && (
            <BottomToolbar
              frame={doc.frame}
              zoom={doc.view.zoom}
              motionEnabled={doc.motion.enabled}
              onGenerateEverything={handleGenerateEverything}
              onGenerateShape={handleGenerateShape}
              onGenerateColours={handleGenerateColours}
              onToggleMotion={handleToggleMotion}
              onZoomIn={handleZoomIn}
              onZoomOut={handleZoomOut}
              onResetView={handleResetView}
              onChangeFrame={handleChangeFrame}
            />
          )}
        </CanvasStage>

        {!focusMode && showSettings && (
          <SettingsSidebar
            doc={doc}
            harmony={harmony}
            onHarmonyChange={setHarmony}
            onUpdateDoc={updateDoc}
            onCommit={commitHistory}
            onGenerateColours={handleGenerateColours}
            onCopyPalette={handleCopyPalette}
            selectedMeshId={effectiveSelectedMeshId}
            onSelectMeshId={setSelectedMeshId}
            showMeshPoints={showMeshPoints}
            onToggleMeshPoints={() => setShowMeshPoints((v) => !v)}
          />
        )}
      </div>

      {/* Subtle floating Focus mode exit pill at top-right on mouse hover/move */}
      {focusMode && (
        <button
          type="button"
          onClick={() => setFocusMode(false)}
          onMouseEnter={() => {
            focusPillHoveredRef.current = true;
            setFocusPillVisible(true);
          }}
          onMouseLeave={() => {
            focusPillHoveredRef.current = false;
          }}
          className="surface-raised"
          style={{
            position: 'fixed',
            top: 16,
            right: 16,
            zIndex: 55,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            height: 32,
            padding: '0 12px',
            borderRadius: 9999,
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--color-fg)',
            opacity: focusPillVisible ? 1 : 0,
            transform: focusPillVisible ? 'translateY(0)' : 'translateY(-4px)',
            pointerEvents: focusPillVisible ? 'auto' : 'none',
            transition:
              'opacity 200ms var(--ease-out-soft), transform 200ms var(--ease-out-soft)',
          }}
        >
          <span>Exit focus mode</span>
          <kbd className="kbd" style={{ height: 18, minWidth: 18, fontSize: 10 }}>
            H
          </kbd>
        </button>
      )}

      {/* Export Modal */}
      <ExportModal
        open={exportOpen}
        doc={doc}
        currentPhase={phaseRef.current}
        onClose={() => setExportOpen(false)}
        onChangeFrame={handleChangeFrame}
        onChangeLoopDuration={(duration) =>
          updateDoc(
            (prev) => ({
              ...prev,
              motion: { ...prev.motion, duration },
            }),
            false
          )
        }
        onCommit={commitHistory}
        onToast={showToast}
      />

      {/* Keyboard Shortcuts Modal */}
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {/* 5-Step Guided Tour */}
      <TourOverlay open={tourOpen} onClose={() => setTourOpen(false)} />

      {/* Toast Stack */}
      <ToastStack toasts={toasts} />
    </div>
  );
}
