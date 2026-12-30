import {
  createDefaultDoc,
  type BlendSpace,
  type ColorStop,
  type CompositeMode,
  type DitherState,
  type GlassState,
  type GradientDoc,
  type GradientMode,
  type GrainState,
  type HalftoneState,
  type MeshPoint,
  type PixelState,
  type ShapeState,
  type SheenState,
  type StyleCategory,
  type StylePreset,
  type VignetteState,
} from '../types/gradient';

export const STYLE_CATEGORIES: StyleCategory[] = [
  'Soft',
  'Light on dark',
  'Liquid',
  'Texture',
  'World',
];

const DEG = Math.PI / 180;

function makeStops(colors: string[], prefix: string): ColorStop[] {
  const n = colors.length;
  return colors.map((color, i) => ({
    id: `${prefix}-s${i + 1}`,
    color: color.toLowerCase(),
    position: n <= 1 ? 0 : Number((i / (n - 1)).toFixed(4)),
    locked: false,
  }));
}

function makeMesh(
  points: Array<[string, number, number, number]>,
  prefix: string,
): MeshPoint[] {
  return points.map(([color, x, y, radius], i) => ({
    id: `${prefix}-m${i + 1}`,
    color: color.toLowerCase(),
    x,
    y,
    radius,
  }));
}

interface PresetBuilderInput {
  id: string;
  name: string;
  category: StyleCategory;
  seed: number;
  mode: GradientMode;
  colors?: string[];
  space?: BlendSpace;
  mesh?: Array<[string, number, number, number]>;
  shape?: Partial<ShapeState>;
  composite?: CompositeMode;
  bgColor?: string;
  glowGamma?: number;
  grain?: Partial<GrainState>;
  glass?: Partial<GlassState>;
  sheen?: Partial<SheenState>;
  pixel?: Partial<PixelState>;
  halftone?: Partial<HalftoneState>;
  vignette?: Partial<VignetteState>;
  dither?: Partial<DitherState>;
}

function buildPreset(spec: PresetBuilderInput): StylePreset {
  const base = createDefaultDoc();

  const meshPoints = spec.mesh ? makeMesh(spec.mesh, spec.id) : base.mesh;
  const paletteColors = spec.colors ?? (spec.mesh ? spec.mesh.map(([c]) => c) : undefined);
  const palette = paletteColors ? makeStops(paletteColors, spec.id) : base.palette;

  const doc: GradientDoc = {
    ...base,
    seed: spec.seed,
    mode: spec.mode,
    palette,
    space: spec.space ?? 'oklab',
    smooth: true,
    mesh: meshPoints,
    shape: { ...base.shape, ...(spec.shape ?? {}) },
    composite: spec.composite ?? 'palette',
    bgColor: spec.bgColor ?? base.bgColor,
    glowGamma: spec.glowGamma ?? base.glowGamma,
    grain: { ...base.grain, ...(spec.grain ?? {}) },
    glass: { ...base.glass, ...(spec.glass ?? {}) },
    sheen: { ...base.sheen, ...(spec.sheen ?? {}) },
    pixel: { ...base.pixel, ...(spec.pixel ?? {}) },
    halftone: { ...base.halftone, ...(spec.halftone ?? {}) },
    vignette: { ...base.vignette, ...(spec.vignette ?? {}) },
    dither: { ...base.dither, ...(spec.dither ?? {}) },
  };

  return {
    id: spec.id,
    name: spec.name,
    category: spec.category,
    doc,
  };
}

export const STYLE_PRESETS: StylePreset[] = [
  // =========================================================================
  // Soft (6)
  // =========================================================================
  buildPreset({
    id: 'haze',
    name: 'Haze',
    category: 'Soft',
    seed: 1717171717,
    mode: 'noise',
    colors: ['#0d0a24', '#3b1f86', '#e0479e', '#ffd6a5'],
    space: 'oklab',
    shape: { style: 'smooth', scale: 0.5, warp: 0.8, detail: 3, contrast: 1 },
    grain: { enabled: true, amount: 0.35, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'peach',
    name: 'Peach',
    category: 'Soft',
    seed: 204819201,
    mode: 'mesh',
    mesh: [
      ['#ff6a3d', 0.2, 0.85, 0.6],
      ['#ffb38a', 0.78, 0.7, 0.5],
      ['#c6b6ff', 0.25, 0.12, 0.6],
      ['#7a5cff', 0.9, 0.14, 0.42],
    ],
    shape: { softness: 1.0, warp: 0.9, scale: 0.6 },
    grain: { enabled: true, amount: 0.3, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'holographic',
    name: 'Holographic',
    category: 'Soft',
    seed: 319428517,
    mode: 'noise',
    colors: ['#ffd1e8', '#c5b3ff', '#a8e6ff', '#d4ffe4', '#fff1c1'],
    space: 'oklch',
    shape: { style: 'smooth', scale: 0.36, warp: 0.65, detail: 2, contrast: 1 },
    grain: { enabled: true, amount: 0.45, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'spring',
    name: 'Spring',
    category: 'Soft',
    seed: 441928374,
    mode: 'mesh',
    mesh: [
      ['#d9f99d', 0.15, 0.18, 0.55],
      ['#34d399', 0.82, 0.22, 0.5],
      ['#67e8f9', 0.7, 0.85, 0.6],
      ['#fef9c3', 0.22, 0.8, 0.55],
      ['#a7f3d0', 0.5, 0.5, 0.35],
    ],
    shape: { softness: 1.0, warp: 1.1, scale: 0.55 },
    grain: { enabled: true, amount: 0.3, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'sunset',
    name: 'Sunset',
    category: 'Soft',
    seed: 552819341,
    mode: 'linear',
    colors: ['#1e1b4b', '#7e22ce', '#f43f5e', '#fb923c', '#fde68a'],
    space: 'oklch',
    shape: { angle: 100 * DEG, repeat: 1, warp: 1.1, scale: 0.55, contrast: 1 },
    grain: { enabled: true, amount: 0.35, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'blossom',
    name: 'Blossom',
    category: 'Soft',
    seed: 668392104,
    mode: 'mesh',
    mesh: [
      ['#ffe4ec', 0.2, 0.22, 0.55],
      ['#ff8fab', 0.78, 0.28, 0.45],
      ['#fb6f92', 0.86, 0.82, 0.42],
      ['#ffc2d1', 0.28, 0.8, 0.5],
      ['#cdb4db', 0.52, 0.54, 0.38],
    ],
    shape: { softness: 1.0, warp: 0.8, scale: 0.7 },
    grain: { enabled: true, amount: 0.28, size: 1.2, color: false },
  }),

  // =========================================================================
  // Light on dark (4)
  // =========================================================================
  buildPreset({
    id: 'aurora',
    name: 'Aurora',
    category: 'Light on dark',
    seed: 719283465,
    mode: 'aurora',
    colors: ['#ff2d6e', '#7b3ff2', '#3b6bf0', '#f3ecff'],
    space: 'oklab',
    shape: { angle: 29 * DEG, beamWidth: 0.26, warp: 0.9, scale: 0.9, contrast: 1 },
    composite: 'light',
    bgColor: '#050407',
    glowGamma: 1.3,
    grain: { enabled: true, amount: 0.45, size: 1.2, color: false },
    vignette: { enabled: true, amount: 0.35, radius: 1.0 },
  }),
  buildPreset({
    id: 'northern-lights',
    name: 'Northern Lights',
    category: 'Light on dark',
    seed: 829104721,
    mode: 'aurora',
    colors: ['#00ffa3', '#00c2ff', '#7a5cff'],
    space: 'oklab',
    shape: { angle: 149 * DEG, beamWidth: 0.2, warp: 1.4, scale: 0.8, contrast: 1 },
    composite: 'light',
    bgColor: '#020806',
    glowGamma: 1.2,
    grain: { enabled: true, amount: 0.4, size: 1.2, color: false },
    vignette: { enabled: true, amount: 0.3, radius: 1.0 },
  }),
  buildPreset({
    id: 'neon',
    name: 'Neon',
    category: 'Light on dark',
    seed: 938471625,
    mode: 'radial',
    colors: ['#2d5bff', '#9b3cff', '#ff2e88', '#ffd1e6'],
    space: 'oklab',
    shape: { spread: 1.15, repeat: 1, warp: 0.7, scale: 0.8, contrast: 1 },
    composite: 'light',
    bgColor: '#07040f',
    glowGamma: 1.5,
    grain: { enabled: true, amount: 0.4, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'midnight-sun',
    name: 'Midnight Sun',
    category: 'Light on dark',
    seed: 104729581,
    mode: 'radial',
    colors: ['#2a0f5c', '#c2185b', '#ff7a3d', '#ffd27a', '#fff6e0'],
    space: 'oklab',
    shape: { spread: 1.05, repeat: 1, warp: 0.45, scale: 0.6, contrast: 1 },
    composite: 'light',
    bgColor: '#050816',
    glowGamma: 2.1,
    grain: { enabled: true, amount: 0.4, size: 1.2, color: false },
    vignette: { enabled: true, amount: 0.3, radius: 1.0 },
  }),

  // =========================================================================
  // Liquid (4)
  // =========================================================================
  buildPreset({
    id: 'liquid-chrome',
    name: 'Liquid Chrome',
    category: 'Liquid',
    seed: 118273645,
    mode: 'noise',
    colors: ['#18181b', '#8a8d96', '#f4f4f6'],
    space: 'oklab',
    shape: { style: 'smooth', scale: 0.45, warp: 0.8, detail: 3, contrast: 1 },
    grain: { enabled: true, amount: 0.25, size: 1.2, color: false },
    sheen: { enabled: true, amount: 0.7, relief: 0.6, shine: 0.7 },
  }),
  buildPreset({
    id: 'molten-gold',
    name: 'Molten Gold',
    category: 'Liquid',
    seed: 129384756,
    mode: 'noise',
    colors: ['#0b0b0b', '#3d0c02', '#c2410c', '#fbbf24', '#fff7d6'],
    space: 'oklab',
    shape: { style: 'smooth', scale: 0.55, warp: 1.15, detail: 4, contrast: 1.35 },
    grain: { enabled: true, amount: 0.25, size: 1.2, color: false },
    sheen: { enabled: true, amount: 0.5, relief: 0.4, shine: 0.35 },
  }),
  buildPreset({
    id: 'silk',
    name: 'Silk',
    category: 'Liquid',
    seed: 138475629,
    mode: 'noise',
    colors: ['#0a2a5e', '#3f7fd0', '#eaf4ff'],
    space: 'oklab',
    shape: { style: 'smooth', scale: 0.42, warp: 0.85, detail: 3, contrast: 1.1 },
    composite: 'light',
    bgColor: '#04060e',
    glowGamma: 1.0,
    grain: { enabled: true, amount: 0.35, size: 1.2, color: false },
    sheen: { enabled: true, amount: 0.35, relief: 0.35, shine: 0.6 },
    vignette: { enabled: true, amount: 0.25, radius: 1.0 },
  }),
  buildPreset({
    id: 'ocean',
    name: 'Ocean',
    category: 'Liquid',
    seed: 147562938,
    mode: 'noise',
    colors: ['#020617', '#0c4a6e', '#0891b2', '#5eead4', '#ecfeff'],
    space: 'oklab',
    shape: { style: 'smooth', scale: 0.6, warp: 1.0, detail: 4, contrast: 1 },
    grain: { enabled: true, amount: 0.3, size: 1.2, color: false },
  }),

  // =========================================================================
  // Texture (4)
  // =========================================================================
  buildPreset({
    id: 'ribbed-glass',
    name: 'Ribbed Glass',
    category: 'Texture',
    seed: 158293047,
    mode: 'mesh',
    mesh: [
      ['#ff5a3c', 0.5, 0.88, 0.55],
      ['#ff9e6b', 0.72, 0.6, 0.4],
      ['#b9c2ff', 0.2, 0.15, 0.6],
      ['#7c5cff', 0.85, 0.18, 0.5],
    ],
    shape: { softness: 1.0, warp: 0.8, scale: 0.6 },
    grain: { enabled: true, amount: 0.25, size: 1.2, color: false },
    glass: { enabled: true, count: 14, refraction: 0.55, depth: 0.5, angle: 0 },
  }),
  buildPreset({
    id: 'louvres',
    name: 'Louvres',
    category: 'Texture',
    seed: 162938475,
    mode: 'radial',
    colors: ['#143f9e', '#1aa6d8', '#4cf0a8'],
    space: 'oklab',
    shape: { spread: 1.3, repeat: 1, warp: 0.5, scale: 0.7, contrast: 1 },
    composite: 'light',
    bgColor: '#03102a',
    glowGamma: 1.1,
    grain: { enabled: true, amount: 0.25, size: 1.2, color: false },
    glass: { enabled: true, count: 46, refraction: 0.3, depth: 0.7, angle: 0 },
    vignette: { enabled: true, amount: 0.35, radius: 1.0 },
  }),
  buildPreset({
    id: 'pixel-sky',
    name: 'Pixel Sky',
    category: 'Texture',
    seed: 173849201,
    mode: 'mesh',
    mesh: [
      ['#ffffff', 0.1, 0.04, 0.6],
      ['#dcecff', 0.55, 0.18, 0.42],
      ['#5c9be6', 0.92, 0.18, 0.45],
      ['#8fc2f3', 0.1, 0.88, 0.6],
      ['#2f6fd3', 0.95, 0.88, 0.6],
    ],
    shape: { softness: 1.0, warp: 0.5, scale: 0.6 },
    grain: { enabled: false, amount: 0.35, size: 1.2, color: false },
    dither: { enabled: true, size: 5, levels: 8, gap: 0 },
  }),
  buildPreset({
    id: 'risograph',
    name: 'Risograph',
    category: 'Texture',
    seed: 184920371,
    mode: 'noise',
    colors: ['#f5efe0', '#ff6c5c', '#2b59c3', '#1d1d3b'],
    space: 'oklab',
    shape: { style: 'smooth', scale: 0.5, warp: 0.9, detail: 3, contrast: 1.6 },
    grain: { enabled: true, amount: 1.0, size: 2.2, color: true },
  }),

  // =========================================================================
  // World (8)
  // =========================================================================
  buildPreset({
    id: 'neon-reef',
    name: 'Neon Reef',
    category: 'World',
    seed: 192837461,
    mode: 'world',
    colors: ['#0b2312', '#3dff70', '#0ef0cf', '#e6efe6'],
    space: 'oklab',
    shape: {
      scale: 0.65,
      warp: 0.9,
      blend: 0.8,
      angle: 40 * DEG,
      stretch: 0.35,
      glow: 0.2,
      contrast: 1.15,
    },
    grain: { enabled: true, amount: 0.49, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'lagoon',
    name: 'Lagoon',
    category: 'World',
    seed: 283746519,
    mode: 'world',
    colors: ['#031418', '#0e7fc9', '#2ee8c8', '#eafcf6'],
    space: 'oklab',
    shape: {
      scale: 0.65,
      warp: 0.9,
      blend: 0.95,
      angle: 138 * DEG,
      stretch: 0.45,
      glow: 0.2,
      contrast: 1.15,
    },
    grain: { enabled: true, amount: 0.49, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'kingfisher',
    name: 'Kingfisher',
    category: 'World',
    seed: 374651928,
    mode: 'world',
    colors: ['#110907', '#f6410b', '#e0c44a', '#0c76f9', '#f2ebe6'],
    space: 'oklab',
    shape: {
      scale: 0.61,
      warp: 0.5,
      blend: 0.18,
      angle: 43 * DEG,
      stretch: 1.0,
      glow: 0,
      contrast: 1.7,
    },
    grain: { enabled: true, amount: 0.49, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'electric-orchid',
    name: 'Electric Orchid',
    category: 'World',
    seed: 465192837,
    mode: 'world',
    colors: ['#150b20', '#c114fe', '#f6426a', '#f3e9f7'],
    space: 'oklab',
    shape: {
      scale: 0.81,
      warp: 0.77,
      blend: 0.9,
      angle: 100 * DEG,
      stretch: 0.31,
      glow: 0,
      contrast: 1.7,
    },
    grain: { enabled: true, amount: 0.49, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'desert-dusk',
    name: 'Desert Dusk',
    category: 'World',
    seed: 561928374,
    mode: 'world',
    colors: ['#1a0b04', '#e8542a', '#ffb35c', '#ffe9d6'],
    space: 'oklab',
    shape: {
      scale: 0.65,
      warp: 0.9,
      blend: 0.8,
      angle: 109 * DEG,
      stretch: 0.3,
      glow: 0.35,
      contrast: 1.15,
    },
    grain: { enabled: true, amount: 0.49, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'deep-current',
    name: 'Deep Current',
    category: 'World',
    seed: 619283745,
    mode: 'world',
    colors: ['#030a16', '#04102a', '#38ade4', '#4d6fe0', '#f14564', '#e0e8f0'],
    space: 'oklab',
    shape: {
      scale: 0.65,
      warp: 0.77,
      blend: 0.85,
      angle: 96 * DEG,
      stretch: 0.51,
      glow: 0.17,
      contrast: 1.7,
    },
    grain: { enabled: true, amount: 0.49, size: 1.2, color: false },
  }),
  buildPreset({
    id: 'gilded-violet',
    name: 'Gilded Violet',
    category: 'World',
    seed: 728394615,
    mode: 'world',
    colors: ['#080622', '#5021f6', '#9b44ed', '#eecc17', '#e5dbed'],
    space: 'oklab',
    shape: {
      scale: 0.88,
      warp: 0.62,
      blend: 0.88,
      angle: 133 * DEG,
      stretch: 0.13,
      glow: 0,
      contrast: 2.2,
    },
    grain: { enabled: true, amount: 0.49, size: 1.2, color: false },
    pixel: { enabled: true, size: 33 },
  }),
  buildPreset({
    id: 'rosewater',
    name: 'Rosewater',
    category: 'World',
    seed: 839461725,
    mode: 'world',
    colors: ['#1c060e', '#e0356e', '#ff8fb0', '#fff0f4'],
    space: 'oklab',
    shape: {
      scale: 0.65,
      warp: 0.9,
      blend: 0.8,
      angle: 34 * DEG,
      stretch: 0.3,
      glow: 0.2,
      contrast: 1.15,
    },
    grain: { enabled: true, amount: 0.49, size: 1.2, color: false },
    halftone: { enabled: true, size: 18 },
  }),
];
