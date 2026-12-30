import type {
  GradientDoc,
  ImageExportFormat,
  VideoResolutionKey,
} from '../types/gradient';
import { GradientRenderer } from './renderer';

export interface VideoRecordOptions {
  doc: GradientDoc;
  resolution: VideoResolutionKey;
  durationSec: number;
  loops: 1 | 2 | 3;
  fps: 30 | 60;
  onProgress?: (progress: number) => void;
  signal?: AbortSignal;
}

const VIDEO_RES_BOUNDS: Record<VideoResolutionKey, { long: number; short: number; bitrate: number }> = {
  '720p': { long: 1280, short: 720, bitrate: 8_000_000 },
  '1080p': { long: 1920, short: 1080, bitrate: 16_000_000 },
  '1440p': { long: 2560, short: 1440, bitrate: 24_000_000 },
  '4k': { long: 3840, short: 2160, bitrate: 40_000_000 },
};

const FORMAT_MIME: Record<ImageExportFormat, { mime: string; quality?: number }> = {
  png: { mime: 'image/png' },
  jpg: { mime: 'image/jpeg', quality: 0.94 },
  webp: { mime: 'image/webp', quality: 0.94 },
};

export function estimateImageBytes(
  w: number,
  h: number,
  format: ImageExportFormat
): number {
  const pixels = Math.max(1, Math.round(w) * Math.round(h));
  let bytesPerPixel: number;
  switch (format) {
    case 'png':
      // Smooth film-grained 24-bit gradients compress to ~1.65 B/px (~6 MB at 2560x1440)
      bytesPerPixel = 1.65;
      break;
    case 'jpg':
      bytesPerPixel = 0.28;
      break;
    case 'webp':
      bytesPerPixel = 0.20;
      break;
  }
  return Math.max(4096, Math.round(pixels * bytesPerPixel));
}

export function formatFileSize(bytes: number): string {
  const safe = Math.max(0, bytes);
  if (safe < 1024) {
    return `≈ ${Math.max(1, Math.round(safe))} B`;
  }
  if (safe < 1024 * 1024) {
    return `≈ ${Math.round(safe / 1024)} KB`;
  }
  const mb = safe / (1024 * 1024);
  if (mb >= 5) {
    return `≈ ${Math.round(mb)} MB`;
  }
  const formatted = mb.toFixed(1).replace(/\.0$/, '');
  return `≈ ${formatted} MB`;
}

export function computeVideoDimensions(
  frameW: number,
  frameH: number,
  res: VideoResolutionKey
): { w: number; h: number } {
  const safeW = Math.max(16, frameW);
  const safeH = Math.max(16, frameH);
  const bounds = VIDEO_RES_BOUNDS[res] ?? VIDEO_RES_BOUNDS['1080p'];

  const srcLong = Math.max(safeW, safeH);
  const srcShort = Math.min(safeW, safeH);
  const scale = Math.min(bounds.long / srcLong, bounds.short / srcShort);

  const toEven = (n: number): number => Math.max(2, Math.round(n / 2) * 2);
  return {
    w: toEven(safeW * scale),
    h: toEven(safeH * scale),
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality?: number
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Failed to encode image as ${mime}`));
        }
      },
      mime,
      quality
    );
  });
}

let exportHelperRenderer: GradientRenderer | null = null;

function getExportRenderer(): GradientRenderer {
  if (!exportHelperRenderer || exportHelperRenderer.isDisposed()) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    exportHelperRenderer = new GradientRenderer(c);
  }
  return exportHelperRenderer;
}

export async function exportImageBlob(
  doc: GradientDoc,
  scale: number,
  format: ImageExportFormat,
  phase = 0
): Promise<Blob> {
  const targetW = Math.max(1, Math.round(doc.frame.w * scale));
  const targetH = Math.max(1, Math.round(doc.frame.h * scale));

  // Yield a frame so UI spinners can paint before high-res GPU rendering
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const renderer = getExportRenderer();
  const canvas = renderer.renderFrameToCanvas(doc, targetW, targetH, phase);
  const { mime, quality } = FORMAT_MIME[format] ?? FORMAT_MIME.png;
  return canvasToBlob(canvas, mime, quality);
}

export async function copyImageToClipboard(
  doc: GradientDoc,
  scale: number,
  phase = 0
): Promise<void> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    throw new Error('Image clipboard copy is not supported in this browser.');
  }

  const blob = await exportImageBlob(doc, scale, 'png', phase);
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}

function selectVideoMimeType(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording (MediaRecorder) is not supported in this browser.');
  }

  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.4D4028', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=h264', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];

  for (const candidate of candidates) {
    if (
      typeof MediaRecorder.isTypeSupported === 'function' &&
      MediaRecorder.isTypeSupported(candidate.mimeType)
    ) {
      return candidate;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export async function recordVideoLoop(
  options: VideoRecordOptions
): Promise<{ blob: Blob; ext: 'mp4' | 'webm' }> {
  const { doc, resolution, durationSec, loops, fps, onProgress, signal } = options;

  if (signal?.aborted) {
    throw new DOMException('Recording cancelled', 'AbortError');
  }

  const { w, h } = computeVideoDimensions(doc.frame.w, doc.frame.h, resolution);
  const { mimeType, ext } = selectVideoMimeType();
  const bitrate = (VIDEO_RES_BOUNDS[resolution] ?? VIDEO_RES_BOUNDS['1080p']).bitrate;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  if (typeof canvas.captureStream !== 'function') {
    throw new Error('Canvas stream capture is not supported in this browser.');
  }

  const renderer = new GradientRenderer(canvas);
  const viewport = {
    frameX: 0,
    frameY: 0,
    frameW: w,
    frameH: h,
    canvasW: w,
    canvasH: h,
    dpr: 1,
  };

  // Ensure motion is enabled during loop recording so the seamless circular loop animates
  const animatedDoc: GradientDoc = {
    ...doc,
    motion: {
      ...doc.motion,
      enabled: true,
      duration: Math.max(1, durationSec),
      amount: Math.max(0.05, doc.motion.amount || 0.5),
    },
  };

  // Render exact initial frame (phase 0) before opening stream
  renderer.render(animatedDoc, viewport, 0);

  const stream = canvas.captureStream(fps);
  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: bitrate,
  };
  if (mimeType) {
    recorderOptions.mimeType = mimeType;
  }

  const recorder = new MediaRecorder(stream, recorderOptions);
  const chunks: Blob[] = [];
  let rafId = 0;
  let cleanedUp = false;

  const cleanup = (): void => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
    renderer.dispose();
  };

  return new Promise<{ blob: Blob; ext: 'mp4' | 'webm' }>((resolve, reject) => {
    let aborted = false;

    const handleAbort = (): void => {
      aborted = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore stop race during abort
        }
      }
      cleanup();
      reject(new DOMException('Recording cancelled', 'AbortError'));
    };

    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onerror = (ev: Event) => {
      if (signal) signal.removeEventListener('abort', handleAbort);
      cleanup();
      const err = (ev as unknown as { error?: Error }).error;
      reject(err ?? new Error('MediaRecorder encountered an error while recording video loop.'));
    };

    recorder.onstop = () => {
      if (signal) signal.removeEventListener('abort', handleAbort);
      cleanup();
      if (aborted) return;
      onProgress?.(1);
      const outputMime = recorder.mimeType || mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm');
      const blob = new Blob(chunks, { type: outputMime });
      const resolvedExt: 'mp4' | 'webm' = outputMime.includes('mp4') ? 'mp4' : ext;
      resolve({ blob, ext: resolvedExt });
    };

    const loopMs = Math.max(1000, durationSec * 1000);
    const totalMs = loopMs * loops;
    const frameIntervalMs = 1000 / fps;
    let startTime = 0;
    let lastDrawTime = -Infinity;

    onProgress?.(0);
    recorder.start(250);

    const step = (now: number): void => {
      if (aborted) return;
      if (startTime === 0) {
        startTime = now;
      }

      const elapsed = now - startTime;
      if (elapsed >= totalMs) {
        onProgress?.(1);
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }

      if (now - lastDrawTime >= frameIntervalMs * 0.85) {
        lastDrawTime = now;
        const phase = (elapsed % loopMs) / loopMs;
        renderer.render(animatedDoc, viewport, phase);
        onProgress?.(Math.min(0.999, elapsed / totalMs));
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
  });
}
