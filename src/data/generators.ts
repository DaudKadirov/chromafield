import {
  cloneDoc,
  type CopyFormat,
  type FlowStyle,
  type GradientDoc,
  type HarmonyMode,
} from '../types/gradient';
import { CURATED_PALETTES, hexToHsv, hslToHex } from './palettes';

export const COPY_FORMAT_LABELS: Record<CopyFormat, { label: string; toast: string }> = {
  hex: { label: 'Hex codes', toast: 'Hex codes copied' },
  'css-gradient': { label: 'CSS gradient', toast: 'CSS gradient copied' },
  'css-vars': { label: 'CSS variables', toast: 'CSS variables copied' },
  tailwind: { label: 'Tailwind colours', toast: 'Tailwind colours copied' },
};

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function randInt(min: number, max: number): number {
  return Math.floor(rand(min, max + 1));
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function wrapHue(h: number): number {
  return ((h % 360) + 360) % 360;
}

/**
 * Generates an editorial, perceptually balanced ramp of `count` hex colors
 * according to the requested harmony mode, optionally anchored around `anchorHue`.
 */
function generateHarmonyColors(
  count: number,
  harmony: HarmonyMode,
  anchorHue?: number,
  forMesh = false,
): string[] {
  const n = Math.max(2, count);
  const baseHue = anchorHue !== undefined ? wrapHue(anchorHue) : rand(0, 360);
  const dir = Math.random() < 0.5 ? 1 : -1;

  // Smart picks from high-craft curated variations & balanced studio harmonies
  if (harmony === 'smart') {
    const roll = Math.random();
    if (anchorHue === undefined && roll < 0.32) {
      // Derive from a curated palette with a harmonious global hue rotation & subtle variation
      const source = CURATED_PALETTES[randInt(0, CURATED_PALETTES.length - 1)];
      const hueOffset = rand(-180, 180);
      const colors: string[] = [];
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1);
        const idx = Math.min(source.colors.length - 1, Math.round(t * (source.colors.length - 1)));
        const hsv = hexToHsv(source.colors[idx]);
        const l = hsv.v * (1 - hsv.s / 2);
        const sHsl = l === 0 || l === 1 ? 0 : (hsv.v - l) / Math.min(l, 1 - l);
        const nextL = forMesh ? clamp(l * 0.7 + 0.25, 0.26, 0.92) : clamp(l + rand(-0.04, 0.04), 0.04, 0.96);
        const nextS = clamp(sHsl + rand(-0.06, 0.06), 0.1, 0.98);
        colors.push(hslToHex(wrapHue(hsv.h + hueOffset + rand(-6, 6)), nextS, nextL));
      }
      return colors;
    }

    const strategies: HarmonyMode[] = ['analogous', 'sweep', 'complementary', 'vivid', 'pastel', 'dark'];
    const weights = forMesh
      ? [0.28, 0.24, 0.16, 0.14, 0.14, 0.04]
      : [0.24, 0.24, 0.18, 0.14, 0.1, 0.1];
    let acc = 0;
    const pickRoll = Math.random();
    let picked: HarmonyMode = 'analogous';
    for (let i = 0; i < strategies.length; i++) {
      acc += weights[i];
      if (pickRoll <= acc) {
        picked = strategies[i];
        break;
      }
    }
    return generateHarmonyColors(n, picked, anchorHue, forMesh);
  }

  const colors: string[] = [];

  // Pre-compute lightness curve so ramps feel luminous and never muddy
  const minLBase = forMesh ? 0.34 : 0.07;
  const maxLBase = forMesh ? 0.9 : 0.92;

  switch (harmony) {
    case 'analogous': {
      const span = rand(42, 78);
      const startL = forMesh ? rand(0.42, 0.58) : rand(0.06, 0.16);
      const endL = forMesh ? rand(0.78, 0.92) : rand(0.78, 0.94);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const eased = Math.pow(t, 0.88);
        const h = wrapHue(baseHue + dir * span * t + rand(-4, 4));
        const bell = Math.sin(t * Math.PI);
        const s = clamp(rand(0.66, 0.84) + bell * 0.12, 0.45, 0.96);
        const l = clamp(startL + (endL - startL) * eased, minLBase, maxLBase);
        colors.push(hslToHex(h, s, l));
      }
      break;
    }

    case 'sweep': {
      const span = rand(125, 225);
      const startL = forMesh ? rand(0.44, 0.6) : rand(0.08, 0.18);
      const endL = forMesh ? rand(0.76, 0.9) : rand(0.76, 0.92);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const h = wrapHue(baseHue + dir * span * t + rand(-5, 5));
        const bell = Math.sin(t * Math.PI);
        const s = clamp(rand(0.72, 0.9) + bell * 0.08, 0.55, 0.98);
        const l = clamp(startL + (endL - startL) * Math.pow(t, 0.9), minLBase, maxLBase);
        colors.push(hslToHex(h, s, l));
      }
      break;
    }

    case 'complementary': {
      // Split-complement / smooth bridge avoids muddy desaturated centers
      const splitOffset = rand(155, 195);
      const startL = forMesh ? rand(0.42, 0.56) : rand(0.07, 0.16);
      const endL = forMesh ? rand(0.74, 0.9) : rand(0.74, 0.9);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const h = wrapHue(
          t < 0.5
            ? baseHue + dir * (t * 44)
            : baseHue + dir * (splitOffset - (1 - t) * 32),
        );
        const s = clamp(rand(0.68, 0.92), 0.55, 0.98);
        const l = clamp(startL + (endL - startL) * Math.pow(t, 0.92), minLBase, maxLBase);
        colors.push(hslToHex(h, s, l));
      }
      break;
    }

    case 'triadic': {
      const triadHues = [baseHue, wrapHue(baseHue + 120 * dir), wrapHue(baseHue + 240 * dir)];
      const startL = forMesh ? rand(0.44, 0.58) : rand(0.08, 0.17);
      const endL = forMesh ? rand(0.78, 0.9) : rand(0.76, 0.92);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const triadIdx = Math.min(2, Math.floor(t * 3));
        const h = wrapHue(triadHues[triadIdx] + rand(-10, 10));
        const s = clamp(rand(0.68, 0.92), 0.52, 0.96);
        const l = clamp(startL + (endL - startL) * t, minLBase, maxLBase);
        colors.push(hslToHex(h, s, l));
      }
      break;
    }

    case 'monochrome': {
      const startL = forMesh ? rand(0.28, 0.42) : rand(0.05, 0.12);
      const endL = rand(0.84, 0.96);
      const baseSat = rand(0.58, 0.88);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        // Subtle perceptual warm/cool hue drift across shadow -> highlight
        const h = wrapHue(baseHue + (t - 0.5) * 16 * dir);
        const bell = Math.sin(t * Math.PI);
        const s = clamp(baseSat * (0.72 + 0.35 * bell), 0.25, 0.96);
        const l = clamp(startL + (endL - startL) * Math.pow(t, 0.95), 0.04, 0.97);
        colors.push(hslToHex(h, s, l));
      }
      break;
    }

    case 'pastel': {
      const span = rand(65, 165);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const h = wrapHue(baseHue + dir * span * t + rand(-8, 8));
        const s = rand(0.52, 0.88);
        const l = rand(0.74, 0.92);
        colors.push(hslToHex(h, s, l));
      }
      break;
    }

    case 'vivid': {
      const span = rand(75, 190);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const h = wrapHue(baseHue + dir * span * t + rand(-6, 6));
        const s = rand(0.86, 1.0);
        const l = rand(0.46, 0.64);
        colors.push(hslToHex(h, s, l));
      }
      break;
    }

    case 'dark': {
      const span = rand(38, 120);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const h = wrapHue(baseHue + dir * span * t + rand(-6, 6));
        const s = rand(0.55, 0.9);
        const l = clamp(0.04 + Math.pow(t, 1.15) * rand(0.38, 0.54), 0.04, 0.62);
        colors.push(hslToHex(h, s, l));
      }
      break;
    }
  }

  return colors;
}

export function generateColours(doc: GradientDoc, harmony: HarmonyMode): GradientDoc {
  const next = cloneDoc(doc);

  // Anchor harmony around the first locked stop's hue if any stops are locked
  const lockedStop = next.palette.find((s) => s.locked);
  const anchorHue = lockedStop ? hexToHsv(lockedStop.color).h : undefined;

  // Sort palette indices by stop position so lightness/hue ramp follows visual order
  const indexedStops = next.palette
    .map((stop, idx) => ({ stop, idx }))
    .sort((a, b) => a.stop.position - b.stop.position);

  const paletteColors = generateHarmonyColors(next.palette.length, harmony, anchorHue, false);
  for (let orderIdx = 0; orderIdx < indexedStops.length; orderIdx++) {
    const target = next.palette[indexedStops[orderIdx].idx];
    if (!target.locked) {
      target.color = paletteColors[orderIdx];
    }
  }

  if (next.mode === 'mesh') {
    const meshColors = generateHarmonyColors(next.mesh.length, harmony, anchorHue, true);
    next.mesh = next.mesh.map((point, idx) => ({
      ...point,
      color: meshColors[idx],
    }));
  }

  // Keep Light-on-dark background subtly tinted to the new palette's base hue
  if (next.composite === 'light') {
    const refColor = next.palette[0]?.color ?? '#07060d';
    const refHue = hexToHsv(refColor).h;
    next.bgColor = hslToHex(refHue, 0.45, 0.032);
  }

  return next;
}

export function generateShape(doc: GradientDoc): GradientDoc {
  const next = cloneDoc(doc);
  next.seed = randInt(1, 2_000_000_000);

  switch (next.mode) {
    case 'world': {
      next.shape.scale = round2(rand(0.45, 1.35));
      next.shape.warp = round2(rand(0.35, 1.45));
      next.shape.blend = round2(rand(0.25, 0.95));
      next.shape.angle = round2(rand(0, Math.PI * 2));
      next.shape.stretch = round2(rand(0.05, 0.85));
      next.shape.glow = round2(rand(0, 0.45));
      next.shape.contrast = round2(rand(0.95, 1.85));
      break;
    }

    case 'noise': {
      const styleRoll = Math.random();
      let style: FlowStyle = 'smooth';
      if (styleRoll < 0.42) style = 'smooth';
      else if (styleRoll < 0.67) style = 'silk';
      else if (styleRoll < 0.85) style = 'ridged';
      else style = 'billow';

      next.shape.style = style;
      next.shape.scale = round2(rand(0.3, 1.2));
      next.shape.warp = round2(rand(0.45, 1.6));
      next.shape.detail = randInt(2, 5);
      next.shape.contrast = round2(rand(0.85, 1.55));
      break;
    }

    case 'mesh': {
      next.shape.softness = round2(rand(0.7, 1.45));
      next.shape.warp = round2(rand(0.35, 1.35));
      next.shape.scale = round2(rand(0.35, 1.05));

      const count = next.mesh.length;
      const baseAngle = rand(0, Math.PI * 2);
      next.mesh = next.mesh.map((point, idx) => {
        // Place outer points around an organic ring and optional center anchor for balanced framing
        if (count >= 5 && idx === count - 1) {
          return {
            ...point,
            x: round2(rand(0.38, 0.62)),
            y: round2(rand(0.38, 0.62)),
            radius: round2(rand(0.32, 0.55)),
          };
        }
        const ringCount = count >= 5 ? count - 1 : count;
        const sectorAngle = baseAngle + (idx / ringCount) * Math.PI * 2 + rand(-0.32, 0.32);
        const dist = rand(0.28, 0.44);
        const x = clamp(0.5 + Math.cos(sectorAngle) * dist, 0.08, 0.92);
        const y = clamp(0.5 + Math.sin(sectorAngle) * dist, 0.08, 0.92);
        return {
          ...point,
          x: round2(x),
          y: round2(y),
          radius: round2(rand(0.38, 0.68)),
        };
      });
      break;
    }

    case 'linear': {
      next.shape.angle = round2(rand(0, Math.PI * 2));
      next.shape.repeat = Math.random() < 0.72 ? 1 : randInt(2, 3);
      next.shape.warp = round2(rand(0.25, 1.45));
      next.shape.scale = round2(rand(0.35, 1.15));
      next.shape.contrast = round2(rand(0.85, 1.45));
      break;
    }

    case 'radial': {
      next.shape.spread = round2(rand(0.75, 1.65));
      next.shape.repeat = Math.random() < 0.75 ? 1 : randInt(2, 3);
      next.shape.warp = round2(rand(0.25, 1.25));
      next.shape.scale = round2(rand(0.4, 1.15));
      next.shape.contrast = round2(rand(0.85, 1.45));
      break;
    }

    case 'aurora': {
      next.shape.angle = round2(rand(0, Math.PI * 2));
      next.shape.beamWidth = round2(rand(0.14, 0.48));
      next.shape.warp = round2(rand(0.65, 1.65));
      next.shape.scale = round2(rand(0.5, 1.25));
      next.shape.contrast = round2(rand(0.85, 1.4));
      break;
    }
  }

  return next;
}

export function generateEverything(doc: GradientDoc, harmony: HarmonyMode): GradientDoc {
  return generateShape(generateColours(doc, harmony));
}

export function formatCopyPalette(doc: GradientDoc, format: CopyFormat): string {
  const isMesh = doc.mode === 'mesh';
  const sortedStops = [...doc.palette].sort((a, b) => a.position - b.position);
  const colors = isMesh ? doc.mesh.map((m) => m.color) : sortedStops.map((s) => s.color);

  switch (format) {
    case 'hex': {
      return colors.join(', ');
    }

    case 'css-gradient': {
      if (isMesh) {
        const layers = doc.mesh.map((p) => {
          const xPct = Math.round(p.x * 100);
          const yPct = Math.round(p.y * 100);
          const reachPct = Math.round(clamp(p.radius * 100, 15, 120));
          return `radial-gradient(circle at ${xPct}% ${yPct}%, ${p.color} 0%, transparent ${reachPct}%)`;
        });
        const base = doc.mesh[0]?.color ?? '#0b0b0c';
        return `${layers.join(', ')}, ${base}`;
      }

      const stopList = sortedStops
        .map((s) => `${s.color} ${Math.round(s.position * 100)}%`)
        .join(', ');

      if (doc.mode === 'radial') {
        return `radial-gradient(circle, ${stopList})`;
      }

      const deg =
        doc.mode === 'linear' || doc.mode === 'aurora' || doc.mode === 'world'
          ? Math.round(((doc.shape.angle * 180) / Math.PI) % 360)
          : 135;
      const normalizedDeg = ((deg % 360) + 360) % 360;
      return `linear-gradient(${normalizedDeg}deg, ${stopList})`;
    }

    case 'css-vars': {
      const lines = colors.map((color, i) => `  --gradient-${i + 1}: ${color};`);
      return `:root {\n${lines.join('\n')}\n}`;
    }

    case 'tailwind': {
      const entries = colors.map((color, i) => `  'gradient-${i + 1}': '${color}',`);
      return `{\n${entries.join('\n')}\n}`;
    }
  }
}
