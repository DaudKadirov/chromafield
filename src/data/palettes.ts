import type { CuratedPalette, GradientDoc } from '../types/gradient';

export const CURATED_PALETTES: CuratedPalette[] = [
  { name: 'Neon Reef', colors: ['#0b2312', '#3dff70', '#0ef0cf', '#e6efe6'] },
  { name: 'Lagoon', colors: ['#031418', '#0e7fc9', '#2ee8c8', '#eafcf6'] },
  { name: 'Golden Hour', colors: ['#1a0d02', '#c2571a', '#f2a541', '#fbe3a8', '#fff8e7'] },
  { name: 'Midnight Bloom', colors: ['#0a0618', '#5b2bd6', '#c44fff', '#f4e9ff'] },
  { name: 'Dusk', colors: ['#0d0a24', '#3b1f86', '#e0479e', '#ffd6a5'] },
  { name: 'Ultraviolet', colors: ['#09051f', '#3a0ca3', '#7209b7', '#f72585', '#ffd6ff'] },
  { name: 'Glacier', colors: ['#020617', '#0c4a6e', '#0891b2', '#5eead4', '#ecfeff'] },
  { name: 'Amber', colors: ['#1c0a00', '#7c2d12', '#ea580c', '#fbbf24', '#fef3c7'] },
  { name: 'Forest', colors: ['#03140f', '#064e3b', '#059669', '#a3e635', '#f7fee7'] },
  { name: 'Coral Reef', colors: ['#0f172a', '#0e7490', '#f97316', '#fda4af', '#fff7ed'] },
  { name: 'Lavender', colors: ['#1e1b4b', '#6d28d9', '#c4b5fd', '#f5f3ff'] },
  { name: 'Peach', colors: ['#ff6a3d', '#ffb38a', '#c6b6ff', '#7a5cff'] },
  { name: 'Mint', colors: ['#022c22', '#0f766e', '#5eead4', '#f0fdfa'] },
  { name: 'Desert', colors: ['#291507', '#9a3412', '#d6a46b', '#f5e6c8'] },
  { name: 'Neon', colors: ['#ff2e88', '#9b3cff', '#2d5bff', '#00e1ff'] },
  { name: 'Holo', colors: ['#ffd1e8', '#c5b3ff', '#a8e6ff', '#d4ffe4', '#fff1c1'] },
  { name: 'Graphite', colors: ['#09090b', '#3f3f46', '#a1a1aa', '#fafafa'] },
  { name: 'Bordeaux', colors: ['#12030a', '#4c0519', '#be123c', '#fda4af'] },
  { name: 'Sapphire', colors: ['#030712', '#1e3a8a', '#3b82f6', '#bfdbfe'] },
  { name: 'Citrus', colors: ['#14532d', '#65a30d', '#facc15', '#fff7ae'] },
  { name: 'Sunset', colors: ['#1e1b4b', '#7e22ce', '#f43f5e', '#fb923c', '#fde68a'] },
  { name: 'Risograph', colors: ['#f5efe0', '#ff6c5c', '#2b59c3', '#1d1d3b'] },
  { name: 'Aurora', colors: ['#00ffa3', '#00c2ff', '#7a5cff', '#ff2d6e'] },
  { name: 'Vintage', colors: ['#264653', '#2a9d8f', '#e9c46a', '#f4a261', '#e76f51'] },
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeHex(input: string): string | null {
  const trimmed = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[0];
    const g = trimmed[1];
    const b = trimmed[2];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `#${trimmed.toLowerCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHex(hex);
  if (!normalized) {
    return [0, 0, 0];
  }
  const intVal = parseInt(normalized.slice(1), 16);
  return [(intVal >> 16) & 255, (intVal >> 8) & 255, intVal & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number): string =>
    clamp(Math.round(Number.isFinite(v) ? v : 0), 0, 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const [r255, g255, b255] = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > 1e-6) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max <= 1e-6 ? 0 : delta / max;
  const v = max;

  return { h, s, v };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((Number.isFinite(h) ? h : 0) % 360 + 360) % 360;
  const sat = clamp(Number.isFinite(s) ? s : 0, 0, 1);
  const val = clamp(Number.isFinite(v) ? v : 0, 0, 1);

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((Number.isFinite(h) ? h : 0) % 360 + 360) % 360;
  const sat = clamp(Number.isFinite(s) ? s : 0, 0, 1);
  const lig = clamp(Number.isFinite(l) ? l : 0, 0, 1);

  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

function classifyHue(hue: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360;
  if (h >= 348 || h < 10) return lightness > 0.62 ? 'rose' : 'crimson';
  if (h < 25) return 'coral';
  if (h < 44) return 'amber';
  if (h < 64) return 'gold';
  if (h < 88) return 'lime';
  if (h < 134) return 'green';
  if (h < 164) return 'emerald';
  if (h < 185) return 'teal';
  if (h < 204) return 'cyan';
  if (h < 224) return 'azure';
  if (h < 252) return 'blue';
  if (h < 276) return 'indigo';
  if (h < 302) return 'violet';
  if (h < 328) return 'magenta';
  return 'rose';
}

function capitalize(word: string): string {
  return word.length > 0 ? word[0].toUpperCase() + word.slice(1) : word;
}

export function autoNameGradient(doc: GradientDoc): string {
  const samples: Array<{ hex: string; weight: number }> = [];

  if (doc.mode === 'mesh') {
    for (const point of doc.mesh) {
      samples.push({ hex: point.color, weight: Math.max(0.25, point.radius) });
    }
  } else if (doc.mode === 'world') {
    for (const stop of doc.palette) {
      samples.push({ hex: stop.color, weight: 1 });
    }
  } else {
    const sorted = [...doc.palette].sort((a, b) => a.position - b.position);
    for (let i = 0; i < sorted.length; i++) {
      const prevPos = i === 0 ? 0 : (sorted[i - 1].position + sorted[i].position) / 2;
      const nextPos = i === sorted.length - 1 ? 1 : (sorted[i].position + sorted[i + 1].position) / 2;
      const span = Math.max(0.08, nextPos - prevPos);
      samples.push({ hex: sorted[i].color, weight: span });
    }
  }

  if (samples.length === 0) {
    return 'Gradient';
  }

  const hueShift = doc.adjust?.hue ?? 0;
  const satScale = doc.adjust?.saturation ?? 1;
  const brightnessShift = doc.adjust?.brightness ?? 0;

  const buckets = new Map<string, number>();
  let totalLuma = 0;
  let totalWeight = 0;

  for (const sample of samples) {
    const { h, s, v } = hexToHsv(sample.hex);
    const effectiveSat = clamp(s * satScale, 0, 1);
    const effectiveVal = clamp(v + brightnessShift, 0, 1);
    const lightness = clamp(effectiveVal * (1 - effectiveSat / 2), 0, 1);

    totalLuma += lightness * sample.weight;
    totalWeight += sample.weight;

    // Skip near-achromatic anchors when naming chromatic palettes
    const chroma = effectiveVal * effectiveSat;
    if (effectiveSat < 0.14 || chroma < 0.08 || (effectiveSat < 0.22 && lightness > 0.92)) {
      continue;
    }

    const lightnessWeight = 1 - Math.abs(2 * lightness - 1) * 0.55;
    const score = sample.weight * Math.pow(chroma, 0.75) * Math.max(0.25, lightnessWeight);
    const name = classifyHue(h + hueShift, lightness);
    buckets.set(name, (buckets.get(name) ?? 0) + score);
  }

  if (buckets.size === 0) {
    const avgLuma = totalWeight > 0 ? totalLuma / totalWeight : 0.5;
    if (avgLuma < 0.22) return 'Obsidian';
    if (avgLuma > 0.78) return 'Pearl';
    return 'Graphite';
  }

  const ranked = [...buckets.entries()].sort((a, b) => b[1] - a[1]);
  const [firstName, firstScore] = ranked[0];

  if (ranked.length >= 2) {
    const [secondName, secondScore] = ranked[1];
    if (secondScore >= firstScore * 0.42) {
      return `${capitalize(firstName)} & ${secondName}`;
    }
  }

  return capitalize(firstName);
}
