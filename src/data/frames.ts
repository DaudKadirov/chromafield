import type { FrameCategory, FramePreset, FrameState } from '../types/gradient';

export const FRAME_CATEGORIES: FrameCategory[] = [
  'Social',
  'Wallpaper',
  'Web & print',
];

export const FRAME_PRESETS: FramePreset[] = [
  // Social (6)
  { id: 'ig-post', name: 'Instagram post', category: 'Social', w: 1080, h: 1350, ratioLabel: '4:5' },
  { id: 'square', name: 'Square', category: 'Social', w: 1080, h: 1080, ratioLabel: '1:1' },
  { id: 'story', name: 'Story / Reel', category: 'Social', w: 1080, h: 1920, ratioLabel: '9:16' },
  { id: 'yt-thumb', name: 'YouTube thumbnail', category: 'Social', w: 1280, h: 720, ratioLabel: '16:9' },
  { id: 'x-header', name: 'X header', category: 'Social', w: 1500, h: 500, ratioLabel: '3:1' },
  { id: 'linkedin', name: 'LinkedIn banner', category: 'Social', w: 1584, h: 396, ratioLabel: '4:1' },

  // Wallpaper (6)
  { id: 'desktop-4k', name: 'Desktop 4K', category: 'Wallpaper', w: 3840, h: 2160, ratioLabel: '16:9' },
  { id: 'desktop-5k', name: 'Desktop 5K', category: 'Wallpaper', w: 5120, h: 2880, ratioLabel: '16:9' },
  { id: 'desktop-8k', name: 'Desktop 8K', category: 'Wallpaper', w: 7680, h: 4320, ratioLabel: '16:9' },
  { id: 'ultrawide', name: 'Ultrawide', category: 'Wallpaper', w: 5120, h: 2160, ratioLabel: '21:9' },
  { id: 'iphone', name: 'iPhone', category: 'Wallpaper', w: 1290, h: 2796, ratioLabel: '9:19.5' },
  { id: 'ipad', name: 'iPad', category: 'Wallpaper', w: 2048, h: 2732, ratioLabel: '3:4' },

  // Web & print (4)
  { id: 'hero', name: 'Hero 16:9', category: 'Web & print', w: 2560, h: 1440, ratioLabel: '16:9' },
  { id: 'og', name: 'Open Graph', category: 'Web & print', w: 1200, h: 630, ratioLabel: '1.91:1' },
  { id: 'a4', name: 'A4 · 300 dpi', category: 'Web & print', w: 2480, h: 3508, ratioLabel: '1:1.41' },
  { id: 'poster', name: 'Poster 2:3', category: 'Web & print', w: 4000, h: 6000, ratioLabel: '2:3' },
];

export function getFramePresetById(id: string): FramePreset | undefined {
  return FRAME_PRESETS.find((preset) => preset.id === id);
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function computeRatioLabel(w: number, h: number): string {
  const safeW = Math.max(1, Math.round(w));
  const safeH = Math.max(1, Math.round(h));
  const divisor = gcd(safeW, safeH);
  const rw = safeW / divisor;
  const rh = safeH / divisor;

  if (rw <= 21 && rh <= 21) {
    return `${rw}:${rh}`;
  }

  const ratio = safeW / safeH;
  const formatted = Number.isInteger(ratio) ? String(ratio) : ratio.toFixed(2).replace(/\.?0+$/, '');
  return `${formatted}:1`;
}

export function getFrameDisplayLabel(frame: FrameState): {
  name: string;
  dims: string;
  ratio: string;
} {
  const dims = `${frame.w} × ${frame.h}`;
  const preset = frame.id !== 'custom' ? getFramePresetById(frame.id) : undefined;

  if (preset && preset.w === frame.w && preset.h === frame.h) {
    return {
      name: preset.name,
      dims,
      ratio: preset.ratioLabel,
    };
  }

  return {
    name: 'Custom',
    dims,
    ratio: computeRatioLabel(frame.w, frame.h),
  };
}

export function validateDimension(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 64 || value > 16384) {
    return null;
  }
  return value;
}
