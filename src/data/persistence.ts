import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import {
  cloneDoc,
  createDefaultDoc,
  makeId,
  type BlendSpace,
  type ColorStop,
  type CompositeMode,
  type FavoriteItem,
  type FavoritesExportFile,
  type FlowStyle,
  type GradientDoc,
  type GradientMode,
  type MeshPoint,
} from '../types/gradient';
import { autoNameGradient, normalizeHex } from './palettes';

const FAVORITES_STORAGE_KEY = 'chromafield_favorites_v2';
const LEGACY_FAVORITES_STORAGE_KEY = 'wog_favorites_v2';
const QUERY_VERSION_PREFIX = '2.';

const VALID_MODES = new Set<GradientMode>([
  'world',
  'noise',
  'mesh',
  'linear',
  'radial',
  'aurora',
]);
const VALID_FLOW_STYLES = new Set<FlowStyle>(['smooth', 'silk', 'ridged', 'billow']);
const VALID_SPACES = new Set<BlendSpace>(['oklab', 'oklch']);
const VALID_COMPOSITES = new Set<CompositeMode>(['palette', 'light']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown, fallback: number, min?: number, max?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  let v = value;
  if (min !== undefined && v < min) v = min;
  if (max !== undefined && v > max) v = max;
  return v;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function hex(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const normalized = normalizeHex(value);
    if (normalized) return normalized;
  }
  return fallback;
}

function sanitizePalette(raw: unknown, fallback: ColorStop[]): ColorStop[] {
  if (!Array.isArray(raw)) return fallback;
  const stops: ColorStop[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < raw.length && stops.length < 12; i++) {
    const item = raw[i];
    if (!isRecord(item)) continue;
    const color = hex(item.color, '');
    if (!color) continue;

    let id = typeof item.id === 'string' && item.id.trim().length > 0 ? item.id.trim() : makeId();
    while (usedIds.has(id)) {
      id = makeId();
    }
    usedIds.add(id);

    stops.push({
      id,
      color,
      position: num(item.position, raw.length <= 1 ? 0 : i / (raw.length - 1), 0, 1),
      locked: bool(item.locked, false),
    });
  }

  return stops.length >= 2 ? stops : fallback;
}

function sanitizeMesh(raw: unknown, fallback: MeshPoint[]): MeshPoint[] {
  if (!Array.isArray(raw)) return fallback;
  const points: MeshPoint[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < raw.length && points.length < 8; i++) {
    const item = raw[i];
    if (!isRecord(item)) continue;
    const color = hex(item.color, '');
    if (!color) continue;

    let id = typeof item.id === 'string' && item.id.trim().length > 0 ? item.id.trim() : makeId();
    while (usedIds.has(id)) {
      id = makeId();
    }
    usedIds.add(id);

    points.push({
      id,
      color,
      x: num(item.x, 0.5, -0.5, 1.5),
      y: num(item.y, 0.5, -0.5, 1.5),
      radius: num(item.radius, 0.5, 0.08, 1.6),
    });
  }

  return points.length >= 2 ? points : fallback;
}

function sanitizeDoc(raw: unknown): GradientDoc {
  const def = createDefaultDoc();
  if (!isRecord(raw)) {
    return def;
  }

  // Safely map unknown modes (including legacy 'thermal') to 'noise'
  const rawMode = raw.mode;
  const mode: GradientMode =
    typeof rawMode === 'string' && VALID_MODES.has(rawMode as GradientMode)
      ? (rawMode as GradientMode)
      : 'noise';

  const rawSpace = raw.space;
  const space: BlendSpace =
    typeof rawSpace === 'string' && VALID_SPACES.has(rawSpace as BlendSpace)
      ? (rawSpace as BlendSpace)
      : def.space;

  const rawComposite = raw.composite;
  const composite: CompositeMode =
    typeof rawComposite === 'string' && VALID_COMPOSITES.has(rawComposite as CompositeMode)
      ? (rawComposite as CompositeMode)
      : def.composite;

  const viewRaw = isRecord(raw.view) ? raw.view : {};
  const frameRaw = isRecord(raw.frame) ? raw.frame : {};
  const shapeRaw = isRecord(raw.shape) ? raw.shape : {};
  const adjustRaw = isRecord(raw.adjust) ? raw.adjust : {};
  const grainRaw = isRecord(raw.grain) ? raw.grain : {};
  const glassRaw = isRecord(raw.glass) ? raw.glass : {};
  const sheenRaw = isRecord(raw.sheen) ? raw.sheen : {};
  const pixelRaw = isRecord(raw.pixel) ? raw.pixel : {};
  const splitRaw = isRecord(raw.split) ? raw.split : {};
  const halftoneRaw = isRecord(raw.halftone) ? raw.halftone : {};
  const vignetteRaw = isRecord(raw.vignette) ? raw.vignette : {};
  const ditherRaw = isRecord(raw.dither) ? raw.dither : {};
  const motionRaw = isRecord(raw.motion) ? raw.motion : {};

  const rawStyle = shapeRaw.style;
  const flowStyle: FlowStyle =
    typeof rawStyle === 'string' && VALID_FLOW_STYLES.has(rawStyle as FlowStyle)
      ? (rawStyle as FlowStyle)
      : def.shape.style;

  return {
    seed: Math.round(num(raw.seed, def.seed, 0, 4_294_967_295)),
    view: {
      offsetX: num(viewRaw.offsetX, def.view.offsetX, -1000, 1000),
      offsetY: num(viewRaw.offsetY, def.view.offsetY, -1000, 1000),
      zoom: num(viewRaw.zoom, def.view.zoom, 0.25, 4),
    },
    frame: {
      id:
        typeof frameRaw.id === 'string' && frameRaw.id.trim().length > 0
          ? frameRaw.id.trim()
          : def.frame.id,
      w: Math.round(num(frameRaw.w, def.frame.w, 64, 16384)),
      h: Math.round(num(frameRaw.h, def.frame.h, 64, 16384)),
    },
    mode,
    palette: sanitizePalette(raw.palette, def.palette),
    space,
    smooth: bool(raw.smooth, def.smooth),
    mesh: sanitizeMesh(raw.mesh, def.mesh),
    shape: {
      scale: num(shapeRaw.scale, def.shape.scale, 0.1, 4),
      warp: num(shapeRaw.warp, def.shape.warp, 0, 3),
      detail: Math.round(num(shapeRaw.detail, def.shape.detail, 1, 6)),
      contrast: num(shapeRaw.contrast, def.shape.contrast, 0.2, 3),
      angle: num(shapeRaw.angle, def.shape.angle, 0, Math.PI * 2),
      style: flowStyle,
      repeat: Math.round(num(shapeRaw.repeat, def.shape.repeat, 1, 12)),
      spread: num(shapeRaw.spread, def.shape.spread, 0.1, 4),
      beamWidth: num(shapeRaw.beamWidth, def.shape.beamWidth, 0.03, 1.5),
      softness: num(shapeRaw.softness, def.shape.softness, 0.3, 2.5),
      stretch: num(shapeRaw.stretch, def.shape.stretch, 0, 1),
      glow: num(shapeRaw.glow, def.shape.glow, 0, 1),
      blend: num(shapeRaw.blend, def.shape.blend, 0, 1),
    },
    composite,
    bgColor: hex(raw.bgColor, def.bgColor),
    glowGamma: num(raw.glowGamma, def.glowGamma, 0.3, 4),
    adjust: {
      hue: num(adjustRaw.hue, def.adjust.hue, -180, 180),
      saturation: num(adjustRaw.saturation, def.adjust.saturation, 0, 2),
      brightness: num(adjustRaw.brightness, def.adjust.brightness, -0.4, 0.4),
    },
    grain: {
      enabled: bool(grainRaw.enabled, def.grain.enabled),
      amount: num(grainRaw.amount, def.grain.amount, 0, 1),
      size: num(grainRaw.size, def.grain.size, 0.5, 5),
      color: bool(grainRaw.color, def.grain.color),
    },
    glass: {
      enabled: bool(glassRaw.enabled, def.glass.enabled),
      count: Math.round(num(glassRaw.count, def.glass.count, 3, 120)),
      refraction: num(glassRaw.refraction, def.glass.refraction, 0, 1.5),
      depth: num(glassRaw.depth, def.glass.depth, 0, 1),
      angle: num(glassRaw.angle, def.glass.angle, 0, Math.PI),
    },
    sheen: {
      enabled: bool(sheenRaw.enabled, def.sheen.enabled),
      amount: num(sheenRaw.amount, def.sheen.amount, 0, 1),
      relief: num(sheenRaw.relief, def.sheen.relief, 0, 1),
      shine: num(sheenRaw.shine, def.sheen.shine, 0, 1),
    },
    pixel: {
      enabled: bool(pixelRaw.enabled, def.pixel.enabled),
      size: Math.round(num(pixelRaw.size, def.pixel.size, 4, 120)),
    },
    split: {
      enabled: bool(splitRaw.enabled, def.split.enabled),
      bands: Math.round(num(splitRaw.bands, def.split.bands, 2, 12)),
      amount: num(splitRaw.amount, def.split.amount, 0, 1.5),
    },
    halftone: {
      enabled: bool(halftoneRaw.enabled, def.halftone.enabled),
      size: Math.round(num(halftoneRaw.size, def.halftone.size, 6, 80)),
    },
    vignette: {
      enabled: bool(vignetteRaw.enabled, def.vignette.enabled),
      amount: num(vignetteRaw.amount, def.vignette.amount, 0, 1),
      radius: num(vignetteRaw.radius, def.vignette.radius, 0.4, 2),
    },
    dither: {
      enabled: bool(ditherRaw.enabled, def.dither.enabled),
      size: num(ditherRaw.size, def.dither.size, 2, 48),
      levels: Math.round(num(ditherRaw.levels, def.dither.levels, 2, 8)),
      gap: num(ditherRaw.gap, def.dither.gap, 0, 0.6),
    },
    motion: {
      enabled: bool(motionRaw.enabled, def.motion.enabled),
      duration: Math.round(num(motionRaw.duration, def.motion.duration, 3, 40)),
      amount: num(motionRaw.amount, def.motion.amount, 0.05, 1),
    },
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  let b64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4;
  if (pad === 2) b64 += '==';
  else if (pad === 3) b64 += '=';
  else if (pad === 1) throw new Error('Invalid base64url length');

  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function diffObject<T extends Record<string, unknown>>(
  value: T,
  defaults: T,
): Partial<T> | undefined {
  const out: Partial<T> = {};
  let changed = false;
  for (const key of Object.keys(value) as Array<keyof T>) {
    if (value[key] !== defaults[key]) {
      out[key] = value[key];
      changed = true;
    }
  }
  return changed ? out : undefined;
}

function compactDocForQuery(doc: GradientDoc): Record<string, unknown> {
  const def = createDefaultDoc();
  const compact: Record<string, unknown> = {
    seed: doc.seed,
    mode: doc.mode,
    palette: doc.palette,
  };

  if (doc.space !== def.space) compact.space = doc.space;
  if (doc.smooth !== def.smooth) compact.smooth = doc.smooth;
  if (doc.composite !== def.composite) compact.composite = doc.composite;
  if (doc.bgColor !== def.bgColor) compact.bgColor = doc.bgColor;
  if (doc.glowGamma !== def.glowGamma) compact.glowGamma = doc.glowGamma;

  const viewDiff = diffObject(
    doc.view as unknown as Record<string, unknown>,
    def.view as unknown as Record<string, unknown>,
  );
  if (viewDiff) compact.view = viewDiff;

  const frameDiff = diffObject(
    doc.frame as unknown as Record<string, unknown>,
    def.frame as unknown as Record<string, unknown>,
  );
  if (frameDiff) compact.frame = frameDiff;

  if (JSON.stringify(doc.mesh) !== JSON.stringify(def.mesh)) {
    compact.mesh = doc.mesh;
  }

  const shapeDiff = diffObject(
    doc.shape as unknown as Record<string, unknown>,
    def.shape as unknown as Record<string, unknown>,
  );
  if (shapeDiff) compact.shape = shapeDiff;

  const nestedKeys = [
    'adjust',
    'grain',
    'glass',
    'sheen',
    'pixel',
    'split',
    'halftone',
    'vignette',
    'dither',
    'motion',
  ] as const;

  for (const key of nestedKeys) {
    const diff = diffObject(
      doc[key] as unknown as Record<string, unknown>,
      def[key] as unknown as Record<string, unknown>,
    );
    if (diff) compact[key] = diff;
  }

  return compact;
}

export function encodeDocToQuery(doc: GradientDoc): string {
  const json = JSON.stringify(compactDocForQuery(doc));
  const compressed = deflateSync(strToU8(json), { level: 9 });
  return `${QUERY_VERSION_PREFIX}${bytesToBase64Url(compressed)}`;
}

export function decodeDocFromQuery(param: string): GradientDoc | null {
  try {
    let raw = param.trim();
    if (!raw) return null;

    // Gracefully accept '?g=2....' or 'g=2....' in addition to raw '2....'
    if (raw.startsWith('?')) {
      const parsedParams = new URLSearchParams(raw);
      raw = parsedParams.get('g') ?? '';
    } else if (raw.startsWith('g=')) {
      raw = decodeURIComponent(raw.slice(2));
    }

    if (!raw.startsWith(QUERY_VERSION_PREFIX)) {
      return null;
    }

    const payload = raw.slice(QUERY_VERSION_PREFIX.length);
    if (!payload) return null;

    const bytes = base64UrlToBytes(payload);
    const json = strFromU8(inflateSync(bytes));
    const parsed: unknown = JSON.parse(json);
    if (!isRecord(parsed)) {
      return null;
    }

    return sanitizeDoc(parsed);
  } catch {
    return null;
  }
}

function sanitizeFavoriteEntry(raw: unknown, usedIds: Set<string>): FavoriteItem | null {
  if (!isRecord(raw) || !isRecord(raw.doc)) {
    return null;
  }

  const doc = sanitizeDoc(raw.doc);
  const now = Date.now();
  const createdAt = num(raw.createdAt, now, 0);
  const updatedAt = num(raw.updatedAt, createdAt, 0);
  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const name = rawName.length > 0 ? rawName : autoNameGradient(doc);

  let id = typeof raw.id === 'string' && raw.id.trim().length > 0 ? raw.id.trim() : makeId();
  while (usedIds.has(id)) {
    id = makeId();
  }
  usedIds.add(id);

  return {
    id,
    name,
    createdAt,
    updatedAt,
    doc,
  };
}

export function loadFavorites(): FavoriteItem[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }
    const raw =
      window.localStorage.getItem(FAVORITES_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_FAVORITES_STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const usedIds = new Set<string>();
    const items: FavoriteItem[] = [];
    for (const entry of parsed) {
      const sanitized = sanitizeFavoriteEntry(entry, usedIds);
      if (sanitized) {
        items.push(sanitized);
      }
    }
    return items;
  } catch {
    return [];
  }
}

export function saveFavorites(items: FavoriteItem[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota or private-mode access errors
  }
}

export function exportFavoritesJson(items: FavoriteItem[]): string {
  const payload: FavoritesExportFile = {
    app: 'chromafield',
    version: 2,
    exportedAt: new Date().toISOString(),
    favorites: items.map((item) => ({
      name: item.name,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      doc: cloneDoc(item.doc),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseFavoritesImport(jsonText: string): FavoriteItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Could not parse JSON file.');
  }

  let entries: unknown[];
  if (Array.isArray(parsed)) {
    entries = parsed;
  } else if (isRecord(parsed) && Array.isArray(parsed.favorites)) {
    entries = parsed.favorites;
  } else {
    throw new Error('Unrecognized favorites file format.');
  }

  const usedIds = new Set<string>();
  const items: FavoriteItem[] = [];

  for (const entry of entries) {
    const sanitized = sanitizeFavoriteEntry(entry, usedIds);
    if (sanitized) {
      items.push(sanitized);
    }
  }

  return items;
}

export function formatRelativeTime(timestamp: number, now?: number): string {
  const current = now ?? Date.now();
  const diffSec = Math.floor((current - timestamp) / 1000);

  if (!Number.isFinite(diffSec) || diffSec < 60) {
    return 'just now';
  }

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin === 1) {
    return '1 minute ago';
  }
  if (diffMin < 60) {
    return `${diffMin} minutes ago`;
  }

  const diffHour = Math.floor(diffMin / 60);
  if (diffHour === 1) {
    return '1 hour ago';
  }
  if (diffHour < 24) {
    return `${diffHour} hours ago`;
  }

  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) {
    return '1 day ago';
  }
  if (diffDay < 30) {
    return `${diffDay} days ago`;
  }

  const diffMonth = Math.floor(diffDay / 30);
  if (diffMonth === 1) {
    return '1 month ago';
  }
  if (diffMonth < 12) {
    return `${diffMonth} months ago`;
  }

  const diffYear = Math.floor(diffDay / 365);
  return diffYear === 1 ? '1 year ago' : `${diffYear} years ago`;
}
