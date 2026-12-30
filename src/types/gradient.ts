export type GradientMode = 'world' | 'noise' | 'mesh' | 'linear' | 'radial' | 'aurora';

export type FlowStyle = 'smooth' | 'silk' | 'ridged' | 'billow';

export type BlendSpace = 'oklab' | 'oklch';

export type CompositeMode = 'palette' | 'light';

export type HarmonyMode =
  | 'smart'
  | 'analogous'
  | 'sweep'
  | 'complementary'
  | 'triadic'
  | 'monochrome'
  | 'pastel'
  | 'vivid'
  | 'dark';

export type CopyFormat = 'hex' | 'css-gradient' | 'css-vars' | 'tailwind';

export type ImageExportFormat = 'png' | 'jpg' | 'webp';

export type VideoResolutionKey = '720p' | '1080p' | '1440p' | '4k';

export interface ColorStop {
  id: string;
  color: string; // lowercase "#rrggbb"
  position: number; // 0..1
  locked: boolean;
}

export interface MeshPoint {
  id: string;
  color: string; // lowercase "#rrggbb"
  x: number; // 0..1 within frame
  y: number; // 0..1 within frame
  radius: number; // 0.08..1.6 ("Reach")
}

export interface ViewState {
  offsetX: number; // world-space pan offset X
  offsetY: number; // world-space pan offset Y
  zoom: number; // view zoom multiplier (1 = 100% fit)
}

export interface FrameState {
  id: string; // preset id or "custom"
  w: number;
  h: number;
}

export interface ShapeState {
  scale: number; // World: Scale (0.3..4), Flow: Scale (0.1..4), Mesh/Linear/Radial/Aurora: Wavelength (0.1..3)
  warp: number; // World: Warp (0..3), others: Flow (0..3)
  detail: number; // Flow: Detail (1..6, step 1)
  contrast: number; // World: 0.5..2.2, Flow/Linear/Radial/Aurora: 0.2..3
  angle: number; // World: Direction, Linear/Aurora: Angle (0..2π rad)
  style: FlowStyle; // Flow sub-mode
  repeat: number; // Linear/Radial: Repeat (1..12, step 1; 1 = "off")
  spread: number; // Radial: Size (0.1..4)
  beamWidth: number; // Aurora: Beam width (0.03..1.5)
  softness: number; // Mesh: Softness (0.3..2.5)
  stretch: number; // World: Stretch (0..1)
  glow: number; // World: Glow (0..1)
  blend: number; // World: Softness (0..1)
}

export interface AdjustState {
  hue: number; // -180..180 deg
  saturation: number; // 0..2
  brightness: number; // -0.4..0.4
}

export interface GrainState {
  enabled: boolean;
  amount: number; // 0..1
  size: number; // 0.5..5
  color: boolean;
}

export interface GlassState {
  enabled: boolean;
  count: number; // 3..120 (Ribs)
  refraction: number; // 0..1.5
  depth: number; // 0..1 (Shadow)
  angle: number; // 0..π rad
}

export interface SheenState {
  enabled: boolean;
  amount: number; // 0..1 (Strength)
  relief: number; // 0..1
  shine: number; // 0..1
}

export interface PixelState {
  enabled: boolean;
  size: number; // 4..120 px
}

export interface SplitState {
  enabled: boolean;
  bands: number; // 2..12
  amount: number; // 0..1.5 (Shift)
}

export interface HalftoneState {
  enabled: boolean;
  size: number; // 6..80 px
}

export interface VignetteState {
  enabled: boolean;
  amount: number; // 0..1 (Strength)
  radius: number; // 0.4..2 (Reach)
}

export interface DitherState {
  enabled: boolean;
  size: number; // 2..48 px step 0.5
  levels: number; // 2..8 step 1 (Tones)
  gap: number; // 0..0.6
}

export interface MotionState {
  enabled: boolean;
  duration: number; // 3..40 s step 1
  amount: number; // 0.05..1 (Intensity)
}

export interface GradientDoc {
  seed: number;
  view: ViewState;
  frame: FrameState;
  mode: GradientMode;
  palette: ColorStop[];
  space: BlendSpace;
  smooth: boolean;
  mesh: MeshPoint[];
  shape: ShapeState;
  composite: CompositeMode;
  bgColor: string;
  glowGamma: number;
  adjust: AdjustState;
  grain: GrainState;
  glass: GlassState;
  sheen: SheenState;
  pixel: PixelState;
  split: SplitState;
  halftone: HalftoneState;
  vignette: VignetteState;
  dither: DitherState;
  motion: MotionState;
}

export interface FavoriteItem {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  doc: GradientDoc;
}

export interface FavoritesExportFile {
  app: 'chromafield' | 'world-of-gradients';
  version: 2;
  exportedAt: string;
  favorites: Array<{
    name: string;
    createdAt: number;
    updatedAt: number;
    doc: GradientDoc;
  }>;
}

export interface CuratedPalette {
  name: string;
  colors: string[];
}

export type StyleCategory = 'Soft' | 'Light on dark' | 'Liquid' | 'Texture' | 'World';

export interface StylePreset {
  id: string;
  name: string;
  category: StyleCategory;
  doc: GradientDoc;
}

export type FrameCategory = 'Social' | 'Wallpaper' | 'Web & print';

export interface FramePreset {
  id: string;
  name: string;
  category: FrameCategory;
  w: number;
  h: number;
  ratioLabel: string;
}

export interface ToastMessage {
  id: string;
  text: string;
}

export const MODE_LIST: Array<{
  id: GradientMode;
  label: string;
  shortcut: string;
}> = [
  { id: 'world', label: 'World', shortcut: '1' },
  { id: 'noise', label: 'Flow', shortcut: '2' },
  { id: 'mesh', label: 'Mesh', shortcut: '3' },
  { id: 'linear', label: 'Linear', shortcut: '4' },
  { id: 'radial', label: 'Radial', shortcut: '5' },
  { id: 'aurora', label: 'Aurora', shortcut: '6' },
];

export const HARMONY_OPTIONS: Array<{
  id: HarmonyMode;
  label: string;
}> = [
  { id: 'smart', label: 'Smart (recommended)' },
  { id: 'analogous', label: 'Analogous' },
  { id: 'sweep', label: 'Hue sweep' },
  { id: 'complementary', label: 'Complementary' },
  { id: 'triadic', label: 'Triadic' },
  { id: 'monochrome', label: 'Monochrome' },
  { id: 'pastel', label: 'Pastel' },
  { id: 'vivid', label: 'Vivid' },
  { id: 'dark', label: 'Dark & deep' },
];

export function makeId(): string {
  return Math.random().toString(36).slice(2, 9);
}

export function createDefaultDoc(): GradientDoc {
  return {
    seed: 1717171717,
    view: { offsetX: 0, offsetY: 0, zoom: 1 },
    frame: { id: 'hero', w: 2560, h: 1440 },
    mode: 'noise',
    palette: [
      { id: 's1', color: '#0d0a24', position: 0, locked: false },
      { id: 's2', color: '#3b1f86', position: 0.3333, locked: false },
      { id: 's3', color: '#e0479e', position: 0.6667, locked: false },
      { id: 's4', color: '#ffd6a5', position: 1, locked: false },
    ],
    space: 'oklab',
    smooth: true,
    mesh: [
      { id: 'm1', color: '#ff6a3d', x: 0.2, y: 0.85, radius: 0.6 },
      { id: 'm2', color: '#ffb38a', x: 0.78, y: 0.7, radius: 0.5 },
      { id: 'm3', color: '#c6b6ff', x: 0.25, y: 0.12, radius: 0.6 },
      { id: 'm4', color: '#7a5cff', x: 0.9, y: 0.14, radius: 0.42 },
    ],
    shape: {
      scale: 0.5,
      warp: 0.8,
      detail: 3,
      contrast: 1,
      angle: 0.6,
      style: 'smooth',
      repeat: 1,
      spread: 1,
      beamWidth: 0.3,
      softness: 1,
      stretch: 0.25,
      glow: 0.3,
      blend: 0.75,
    },
    composite: 'palette',
    bgColor: '#07060d',
    glowGamma: 1.2,
    adjust: { hue: 0, saturation: 1, brightness: 0 },
    grain: { enabled: true, amount: 0.35, size: 1.2, color: false },
    glass: { enabled: false, count: 18, refraction: 0.5, depth: 0.5, angle: 0 },
    sheen: { enabled: false, amount: 0.6, relief: 0.5, shine: 0.5 },
    pixel: { enabled: false, size: 24 },
    split: { enabled: false, bands: 4, amount: 0.65 },
    halftone: { enabled: false, size: 20 },
    vignette: { enabled: false, amount: 0.35, radius: 1 },
    dither: { enabled: false, size: 5, levels: 8, gap: 0 },
    motion: { enabled: false, duration: 12, amount: 0.5 },
  };
}

export function cloneDoc(doc: GradientDoc): GradientDoc {
  return {
    ...doc,
    view: { ...doc.view },
    frame: { ...doc.frame },
    palette: doc.palette.map((s) => ({ ...s })),
    mesh: doc.mesh.map((m) => ({ ...m })),
    shape: { ...doc.shape },
    adjust: { ...doc.adjust },
    grain: { ...doc.grain },
    glass: { ...doc.glass },
    sheen: { ...doc.sheen },
    pixel: { ...doc.pixel },
    split: { ...doc.split },
    halftone: { ...doc.halftone },
    vignette: { ...doc.vignette },
    dither: { ...doc.dither },
    motion: { ...doc.motion },
  };
}
