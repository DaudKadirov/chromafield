import type { FlowStyle, GradientDoc, GradientMode } from '../types/gradient';
import {
  buildModeFragmentShader,
  MAX_MESH_POINTS,
  MAX_STOPS,
  POST_FRAGMENT_SHADER_SOURCE,
  VERTEX_SHADER_SOURCE,
} from './shaders';

export interface FrameViewport {
  frameX: number;
  frameY: number;
  frameW: number;
  frameH: number;
  canvasW: number;
  canvasH: number;
  dpr: number;
}

const FLOW_STYLE_INDEX: Record<FlowStyle, number> = {
  smooth: 0,
  silk: 1,
  ridged: 2,
  billow: 3,
};

interface ModeUniforms {
  uCanvasSize: WebGLUniformLocation | null;
  uFrameRect: WebGLUniformLocation | null;
  uTargetFrameRes: WebGLUniformLocation | null;
  uViewOffset: WebGLUniformLocation | null;
  uSeedA: WebGLUniformLocation | null;
  uSeedB: WebGLUniformLocation | null;
  uPhase: WebGLUniformLocation | null;
  uMotionAmount: WebGLUniformLocation | null;
  uPixelEnabled: WebGLUniformLocation | null;
  uPixelSize: WebGLUniformLocation | null;
  uDitherEnabled: WebGLUniformLocation | null;
  uDitherSize: WebGLUniformLocation | null;
  uSplitEnabled: WebGLUniformLocation | null;
  uSplitBands: WebGLUniformLocation | null;
  uSplitAmount: WebGLUniformLocation | null;
  uGlassEnabled: WebGLUniformLocation | null;
  uGlassCount: WebGLUniformLocation | null;
  uGlassRefraction: WebGLUniformLocation | null;
  uGlassAngle: WebGLUniformLocation | null;
  // Mode-specific (null when unused by a given mode)
  uFlowStyle: WebGLUniformLocation | null;
  uSpace: WebGLUniformLocation | null;
  uSmooth: WebGLUniformLocation | null;
  uComposite: WebGLUniformLocation | null;
  uBgColor: WebGLUniformLocation | null;
  uGlowGamma: WebGLUniformLocation | null;
  uStopCount: WebGLUniformLocation | null;
  uStopColors: WebGLUniformLocation | null;
  uStopPositions: WebGLUniformLocation | null;
  uMeshCount: WebGLUniformLocation | null;
  uMeshColors: WebGLUniformLocation | null;
  uMeshPositions: WebGLUniformLocation | null;
  uMeshRadii: WebGLUniformLocation | null;
  uScale: WebGLUniformLocation | null;
  uWarp: WebGLUniformLocation | null;
  uDetail: WebGLUniformLocation | null;
  uContrast: WebGLUniformLocation | null;
  uAngle: WebGLUniformLocation | null;
  uRepeat: WebGLUniformLocation | null;
  uSpread: WebGLUniformLocation | null;
  uBeamWidth: WebGLUniformLocation | null;
  uSoftness: WebGLUniformLocation | null;
  uStretch: WebGLUniformLocation | null;
  uGlow: WebGLUniformLocation | null;
  uBlend: WebGLUniformLocation | null;
}

interface PostUniforms {
  uBaseTex: WebGLUniformLocation | null;
  uCanvasSize: WebGLUniformLocation | null;
  uFrameRect: WebGLUniformLocation | null;
  uTargetFrameRes: WebGLUniformLocation | null;
  uPixelEnabled: WebGLUniformLocation | null;
  uPixelSize: WebGLUniformLocation | null;
  uGlassEnabled: WebGLUniformLocation | null;
  uGlassCount: WebGLUniformLocation | null;
  uGlassDepth: WebGLUniformLocation | null;
  uGlassAngle: WebGLUniformLocation | null;
  uSheenEnabled: WebGLUniformLocation | null;
  uSheenAmount: WebGLUniformLocation | null;
  uSheenRelief: WebGLUniformLocation | null;
  uSheenShine: WebGLUniformLocation | null;
  uAdjustHue: WebGLUniformLocation | null;
  uAdjustSaturation: WebGLUniformLocation | null;
  uAdjustBrightness: WebGLUniformLocation | null;
  uVignetteEnabled: WebGLUniformLocation | null;
  uVignetteAmount: WebGLUniformLocation | null;
  uVignetteRadius: WebGLUniformLocation | null;
  uHalftoneEnabled: WebGLUniformLocation | null;
  uHalftoneSize: WebGLUniformLocation | null;
  uDitherEnabled: WebGLUniformLocation | null;
  uDitherSize: WebGLUniformLocation | null;
  uDitherLevels: WebGLUniformLocation | null;
  uDitherGap: WebGLUniformLocation | null;
  uGrainEnabled: WebGLUniformLocation | null;
  uGrainAmount: WebGLUniformLocation | null;
  uGrainSize: WebGLUniformLocation | null;
  uGrainColor: WebGLUniformLocation | null;
}

interface CompiledModeProgram {
  program: WebGLProgram;
  uniforms: ModeUniforms;
}

interface CompiledPostProgram {
  program: WebGLProgram;
  uniforms: PostUniforms;
}

function parseHexColor(hex: string, out: Float32Array, offset: number): void {
  const clean = hex.trim().replace(/^#/, '');
  let r = 0;
  let g = 0;
  let b = 0;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else if (clean.length >= 6) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  }
  out[offset] = Number.isFinite(r) ? r / 255 : 0;
  out[offset + 1] = Number.isFinite(g) ? g / 255 : 0;
  out[offset + 2] = Number.isFinite(b) ? b / 255 : 0;
}

/** Deterministic SplitMix32 hash -> 8 well-conditioned floats in [-32, 32] */
function seedToVecs(seed: number, outA: Float32Array, outB: Float32Array): void {
  let state = (seed | 0) >>> 0;
  const nextFloat = (): number => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    z = (z ^ (z >>> 16)) >>> 0;
    return (z / 4294967296 - 0.5) * 64.0;
  };
  for (let i = 0; i < 4; i++) outA[i] = nextFloat();
  for (let i = 0; i < 4; i++) outB[i] = nextFloat();
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
  label: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error(`Failed to allocate WebGL2 shader (${label})`);
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`WebGL2 shader compilation failed (${label}):\n${log}`);
  }
  return shader;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vertexShader: WebGLShader,
  fragmentSource: string,
  label: string
): WebGLProgram {
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource, label);
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(fs);
    throw new Error(`Failed to create WebGL2 program (${label})`);
  }
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) || 'Unknown program link error';
    gl.deleteProgram(program);
    throw new Error(`WebGL2 program link failed (${label}):\n${log}`);
  }
  return program;
}

let sharedOffscreenRenderer: GradientRenderer | null = null;

function getSharedOffscreenRenderer(): GradientRenderer {
  if (!sharedOffscreenRenderer || sharedOffscreenRenderer.isDisposed()) {
    const offscreen = document.createElement('canvas');
    offscreen.width = 256;
    offscreen.height = 144;
    sharedOffscreenRenderer = new GradientRenderer(offscreen);
  }
  return sharedOffscreenRenderer;
}

export class GradientRenderer {
  private readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private vertexShader: WebGLShader | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private readonly modePrograms = new Map<GradientMode, CompiledModeProgram>();
  private postProgram: CompiledPostProgram | null = null;

  // Offscreen FBO for Pass 1 (linearRGB + height -> Pass 2 post-process)
  private fbo: WebGLFramebuffer | null = null;
  private fboTex: WebGLTexture | null = null;
  private fboWidth = 0;
  private fboHeight = 0;
  private useHalfFloatFbo = false;

  private maxRenderSize = 4096;
  private disposed = false;

  // Reusable typed buffers (zero per-frame allocations)
  private readonly stopColors = new Float32Array(MAX_STOPS * 3);
  private readonly stopPositions = new Float32Array(MAX_STOPS);
  private readonly meshColors = new Float32Array(MAX_MESH_POINTS * 3);
  private readonly meshPositions = new Float32Array(MAX_MESH_POINTS * 2);
  private readonly meshRadii = new Float32Array(MAX_MESH_POINTS);
  private readonly bgColor = new Float32Array(3);
  private readonly seedA = new Float32Array(4);
  private readonly seedB = new Float32Array(4);
  private lastSeed = Number.NaN;

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private readonly handleContextRestored = (): void => {
    if (!this.disposed) {
      this.resetGlHandles();
      this.initGL();
    }
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.initGL();
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public getMaxRenderSize(): number {
    return this.maxRenderSize;
  }

  private resetGlHandles(): void {
    this.modePrograms.clear();
    this.postProgram = null;
    this.vertexShader = null;
    this.vao = null;
    this.fbo = null;
    this.fboTex = null;
    this.fboWidth = 0;
    this.fboHeight = 0;
  }

  private initGL(): void {
    const gl =
      this.canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      }) ||
      this.canvas.getContext('webgl2', {
        preserveDrawingBuffer: true,
      }) ||
      this.canvas.getContext('webgl2');

    if (!gl) {
      throw new Error('WebGL2 is not supported in this browser.');
    }

    this.gl = gl;
    const maxRb = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 4096;
    const maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
    const maxVp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | null;
    const maxVpDim = maxVp ? Math.min(maxVp[0], maxVp[1]) : 4096;
    this.maxRenderSize = Math.max(1024, Math.min(maxRb, maxTex, maxVpDim, 16384));

    // Request half-float / float FBO rendering extensions cleanly (RGBA16F has core LINEAR filter in WebGL2)
    const extFloat = gl.getExtension('EXT_color_buffer_float');
    const extHalfFloat = gl.getExtension('EXT_color_buffer_half_float');
    this.useHalfFloatFbo = Boolean(extFloat || extHalfFloat);

    this.vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE, 'fullscreen-vs');
    this.vao = gl.createVertexArray();
    this.fbo = gl.createFramebuffer();
    this.fboTex = gl.createTexture();

    // Compile Pass 2 post-process program upfront (tiny shader, < 15ms)
    const postProg = linkProgram(gl, this.vertexShader, POST_FRAGMENT_SHADER_SOURCE, 'post');
    this.postProgram = {
      program: postProg,
      uniforms: this.lookupPostUniforms(gl, postProg),
    };
  }

  private getModeProgram(gl: WebGL2RenderingContext, mode: GradientMode): CompiledModeProgram {
    const cached = this.modePrograms.get(mode);
    if (cached) return cached;

    if (!this.vertexShader) {
      this.vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE, 'fullscreen-vs');
    }
    const fragSrc = buildModeFragmentShader(mode);
    const program = linkProgram(gl, this.vertexShader, fragSrc, `mode:${mode}`);
    const entry: CompiledModeProgram = {
      program,
      uniforms: this.lookupModeUniforms(gl, program),
    };
    this.modePrograms.set(mode, entry);
    return entry;
  }

  private ensureFbo(gl: WebGL2RenderingContext, width: number, height: number): boolean {
    if (!this.fbo || !this.fboTex) {
      this.fbo = gl.createFramebuffer();
      this.fboTex = gl.createTexture();
    }
    if (!this.fbo || !this.fboTex) return false;

    if (this.fboWidth === width && this.fboHeight === height) {
      return true;
    }

    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const allocate = (halfFloat: boolean): boolean => {
      if (halfFloat) {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA16F,
          width,
          height,
          0,
          gl.RGBA,
          gl.HALF_FLOAT,
          null
        );
      } else {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA8,
          width,
          height,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          null
        );
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.fboTex,
        0
      );
      return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    };

    let complete = allocate(this.useHalfFloatFbo);
    if (!complete && this.useHalfFloatFbo) {
      // Fallback cleanly to RGBA8 if driver rejects RGBA16F attachment
      this.useHalfFloatFbo = false;
      complete = allocate(false);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (complete) {
      this.fboWidth = width;
      this.fboHeight = height;
    }
    return complete;
  }

  private lookupModeUniforms(gl: WebGL2RenderingContext, program: WebGLProgram): ModeUniforms {
    const loc = (name: string) => gl.getUniformLocation(program, name);
    return {
      uCanvasSize: loc('uCanvasSize'),
      uFrameRect: loc('uFrameRect'),
      uTargetFrameRes: loc('uTargetFrameRes'),
      uViewOffset: loc('uViewOffset'),
      uSeedA: loc('uSeedA'),
      uSeedB: loc('uSeedB'),
      uPhase: loc('uPhase'),
      uMotionAmount: loc('uMotionAmount'),
      uPixelEnabled: loc('uPixelEnabled'),
      uPixelSize: loc('uPixelSize'),
      uDitherEnabled: loc('uDitherEnabled'),
      uDitherSize: loc('uDitherSize'),
      uSplitEnabled: loc('uSplitEnabled'),
      uSplitBands: loc('uSplitBands'),
      uSplitAmount: loc('uSplitAmount'),
      uGlassEnabled: loc('uGlassEnabled'),
      uGlassCount: loc('uGlassCount'),
      uGlassRefraction: loc('uGlassRefraction'),
      uGlassAngle: loc('uGlassAngle'),
      uFlowStyle: loc('uFlowStyle'),
      uSpace: loc('uSpace'),
      uSmooth: loc('uSmooth'),
      uComposite: loc('uComposite'),
      uBgColor: loc('uBgColor'),
      uGlowGamma: loc('uGlowGamma'),
      uStopCount: loc('uStopCount'),
      uStopColors: loc('uStopColors[0]'),
      uStopPositions: loc('uStopPositions[0]'),
      uMeshCount: loc('uMeshCount'),
      uMeshColors: loc('uMeshColors[0]'),
      uMeshPositions: loc('uMeshPositions[0]'),
      uMeshRadii: loc('uMeshRadii[0]'),
      uScale: loc('uScale'),
      uWarp: loc('uWarp'),
      uDetail: loc('uDetail'),
      uContrast: loc('uContrast'),
      uAngle: loc('uAngle'),
      uRepeat: loc('uRepeat'),
      uSpread: loc('uSpread'),
      uBeamWidth: loc('uBeamWidth'),
      uSoftness: loc('uSoftness'),
      uStretch: loc('uStretch'),
      uGlow: loc('uGlow'),
      uBlend: loc('uBlend'),
    };
  }

  private lookupPostUniforms(gl: WebGL2RenderingContext, program: WebGLProgram): PostUniforms {
    const loc = (name: string) => gl.getUniformLocation(program, name);
    return {
      uBaseTex: loc('uBaseTex'),
      uCanvasSize: loc('uCanvasSize'),
      uFrameRect: loc('uFrameRect'),
      uTargetFrameRes: loc('uTargetFrameRes'),
      uPixelEnabled: loc('uPixelEnabled'),
      uPixelSize: loc('uPixelSize'),
      uGlassEnabled: loc('uGlassEnabled'),
      uGlassCount: loc('uGlassCount'),
      uGlassDepth: loc('uGlassDepth'),
      uGlassAngle: loc('uGlassAngle'),
      uSheenEnabled: loc('uSheenEnabled'),
      uSheenAmount: loc('uSheenAmount'),
      uSheenRelief: loc('uSheenRelief'),
      uSheenShine: loc('uSheenShine'),
      uAdjustHue: loc('uAdjustHue'),
      uAdjustSaturation: loc('uAdjustSaturation'),
      uAdjustBrightness: loc('uAdjustBrightness'),
      uVignetteEnabled: loc('uVignetteEnabled'),
      uVignetteAmount: loc('uVignetteAmount'),
      uVignetteRadius: loc('uVignetteRadius'),
      uHalftoneEnabled: loc('uHalftoneEnabled'),
      uHalftoneSize: loc('uHalftoneSize'),
      uDitherEnabled: loc('uDitherEnabled'),
      uDitherSize: loc('uDitherSize'),
      uDitherLevels: loc('uDitherLevels'),
      uDitherGap: loc('uDitherGap'),
      uGrainEnabled: loc('uGrainEnabled'),
      uGrainAmount: loc('uGrainAmount'),
      uGrainSize: loc('uGrainSize'),
      uGrainColor: loc('uGrainColor'),
    };
  }

  public render(doc: GradientDoc, viewport: FrameViewport, phase = 0): void {
    if (this.disposed) return;
    if (!this.gl || !this.postProgram) {
      this.initGL();
    }
    const gl = this.gl;
    const post = this.postProgram;
    if (!gl || !post || gl.isContextLost()) return;

    const dpr = Math.max(0.5, viewport.dpr || 1);
    const vpW = Math.max(1, viewport.canvasW);
    const vpH = Math.max(1, viewport.canvasH);

    // Support both CSS-pixel viewports (standard) and pre-scaled physical viewports safely
    let desiredW = Math.max(1, Math.round(vpW * dpr));
    let desiredH = Math.max(1, Math.round(vpH * dpr));
    if (
      this.canvas.clientWidth > 0 &&
      dpr > 1.01 &&
      Math.abs(vpW - this.canvas.clientWidth * dpr) <= 4 &&
      Math.abs(vpW - this.canvas.clientWidth) > 4
    ) {
      desiredW = Math.max(1, Math.round(vpW));
      desiredH = Math.max(1, Math.round(vpH));
    }

    if (desiredW > this.maxRenderSize || desiredH > this.maxRenderSize) {
      const clampScale = this.maxRenderSize / Math.max(desiredW, desiredH);
      desiredW = Math.max(1, Math.round(desiredW * clampScale));
      desiredH = Math.max(1, Math.round(desiredH * clampScale));
    }

    if (this.canvas.width !== desiredW || this.canvas.height !== desiredH) {
      this.canvas.width = desiredW;
      this.canvas.height = desiredH;
    }

    const bufW = Math.max(1, gl.drawingBufferWidth);
    const bufH = Math.max(1, gl.drawingBufferHeight);
    if (!this.ensureFbo(gl, bufW, bufH)) return;

    const scaleX = bufW / vpW;
    const scaleY = bufH / vpH;
    const frameRectX = viewport.frameX * scaleX;
    const frameRectY = viewport.frameY * scaleY;
    const frameRectW = Math.max(1, viewport.frameW * scaleX);
    const frameRectH = Math.max(1, viewport.frameH * scaleY);
    const targetResW = Math.max(1, doc.frame.w);
    const targetResH = Math.max(1, doc.frame.h);

    const modeProg = this.getModeProgram(gl, doc.mode);
    const mu = modeProg.uniforms;

    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, bufW, bufH);

    // ==================== PASS 1: Base Mode -> FBO ====================
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.useProgram(modeProg.program);

    gl.uniform2f(mu.uCanvasSize, bufW, bufH);
    gl.uniform4f(mu.uFrameRect, frameRectX, frameRectY, frameRectW, frameRectH);
    gl.uniform2f(mu.uTargetFrameRes, targetResW, targetResH);
    gl.uniform2f(mu.uViewOffset, doc.view.offsetX, doc.view.offsetY);

    if (this.lastSeed !== doc.seed) {
      seedToVecs(doc.seed, this.seedA, this.seedB);
      this.lastSeed = doc.seed;
    }
    gl.uniform4fv(mu.uSeedA, this.seedA);
    gl.uniform4fv(mu.uSeedB, this.seedB);

    const wrappedPhase = ((phase % 1) + 1) % 1;
    gl.uniform1f(mu.uPhase, wrappedPhase);
    gl.uniform1f(mu.uMotionAmount, doc.motion.enabled ? doc.motion.amount : 0.0);

    // Pre-sampling UV effects
    gl.uniform1i(mu.uPixelEnabled, doc.pixel.enabled ? 1 : 0);
    gl.uniform1f(mu.uPixelSize, doc.pixel.size);
    gl.uniform1i(mu.uDitherEnabled, doc.dither.enabled ? 1 : 0);
    gl.uniform1f(mu.uDitherSize, doc.dither.size);
    gl.uniform1i(mu.uSplitEnabled, doc.split.enabled ? 1 : 0);
    gl.uniform1f(mu.uSplitBands, doc.split.bands);
    gl.uniform1f(mu.uSplitAmount, doc.split.amount);
    gl.uniform1i(mu.uGlassEnabled, doc.glass.enabled ? 1 : 0);
    gl.uniform1f(mu.uGlassCount, doc.glass.count);
    gl.uniform1f(mu.uGlassRefraction, doc.glass.refraction);
    gl.uniform1f(mu.uGlassAngle, doc.glass.angle);

    // Mode-specific palette / mesh / shape uniforms (WebGL2 safely ignores null locations)
    const s = doc.shape;
    if (mu.uFlowStyle) gl.uniform1i(mu.uFlowStyle, FLOW_STYLE_INDEX[s.style] ?? 0);
    if (mu.uSpace) gl.uniform1i(mu.uSpace, doc.space === 'oklch' ? 1 : 0);
    if (mu.uSmooth) gl.uniform1i(mu.uSmooth, doc.smooth ? 1 : 0);

    if (mu.uComposite) {
      const supportsLight =
        doc.mode === 'noise' ||
        doc.mode === 'linear' ||
        doc.mode === 'radial' ||
        doc.mode === 'aurora';
      gl.uniform1i(mu.uComposite, supportsLight && doc.composite === 'light' ? 1 : 0);
    }
    if (mu.uBgColor) {
      parseHexColor(doc.bgColor, this.bgColor, 0);
      gl.uniform3fv(mu.uBgColor, this.bgColor);
    }
    if (mu.uGlowGamma) gl.uniform1f(mu.uGlowGamma, doc.glowGamma);

    if (mu.uStopCount || mu.uStopColors || mu.uStopPositions) {
      const rawStops =
        doc.palette.length > 0
          ? doc.palette
          : [{ id: 'f', color: '#000000', position: 0, locked: false }];
      const stops =
        doc.mode === 'world'
          ? rawStops.slice(0, MAX_STOPS)
          : [...rawStops].sort((a, b) => a.position - b.position).slice(0, MAX_STOPS);

      const stopCount = stops.length;
      for (let i = 0; i < stopCount; i++) {
        parseHexColor(stops[i].color, this.stopColors, i * 3);
        this.stopPositions[i] = Math.min(1, Math.max(0, stops[i].position));
      }
      if (mu.uStopCount) gl.uniform1i(mu.uStopCount, stopCount);
      if (mu.uStopColors) gl.uniform3fv(mu.uStopColors, this.stopColors);
      if (mu.uStopPositions) gl.uniform1fv(mu.uStopPositions, this.stopPositions);
    }

    if (mu.uMeshCount || mu.uMeshColors || mu.uMeshPositions || mu.uMeshRadii) {
      const meshPoints = doc.mesh.slice(0, MAX_MESH_POINTS);
      const meshCount = Math.max(1, meshPoints.length);
      if (meshPoints.length === 0) {
        this.meshColors[0] = 0.5;
        this.meshColors[1] = 0.5;
        this.meshColors[2] = 0.5;
        this.meshPositions[0] = 0.5;
        this.meshPositions[1] = 0.5;
        this.meshRadii[0] = 0.6;
      } else {
        for (let i = 0; i < meshPoints.length; i++) {
          const mp = meshPoints[i];
          parseHexColor(mp.color, this.meshColors, i * 3);
          this.meshPositions[i * 2] = mp.x;
          this.meshPositions[i * 2 + 1] = mp.y;
          this.meshRadii[i] = mp.radius;
        }
      }
      if (mu.uMeshCount) gl.uniform1i(mu.uMeshCount, meshCount);
      if (mu.uMeshColors) gl.uniform3fv(mu.uMeshColors, this.meshColors);
      if (mu.uMeshPositions) gl.uniform2fv(mu.uMeshPositions, this.meshPositions);
      if (mu.uMeshRadii) gl.uniform1fv(mu.uMeshRadii, this.meshRadii);
    }

    if (mu.uScale) gl.uniform1f(mu.uScale, s.scale);
    if (mu.uWarp) gl.uniform1f(mu.uWarp, s.warp);
    if (mu.uDetail) gl.uniform1i(mu.uDetail, Math.max(1, Math.min(6, Math.round(s.detail))));
    if (mu.uContrast) gl.uniform1f(mu.uContrast, s.contrast);
    if (mu.uAngle) gl.uniform1f(mu.uAngle, s.angle);
    if (mu.uRepeat) gl.uniform1f(mu.uRepeat, Math.max(1, Math.round(s.repeat)));
    if (mu.uSpread) gl.uniform1f(mu.uSpread, s.spread);
    if (mu.uBeamWidth) gl.uniform1f(mu.uBeamWidth, s.beamWidth);
    if (mu.uSoftness) gl.uniform1f(mu.uSoftness, s.softness);
    if (mu.uStretch) gl.uniform1f(mu.uStretch, s.stretch);
    if (mu.uGlow) gl.uniform1f(mu.uGlow, s.glow);
    if (mu.uBlend) gl.uniform1f(mu.uBlend, s.blend);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ==================== PASS 2: Post-Process -> Screen ====================
    const pu = post.uniforms;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(post.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.uniform1i(pu.uBaseTex, 0);

    gl.uniform2f(pu.uCanvasSize, bufW, bufH);
    gl.uniform4f(pu.uFrameRect, frameRectX, frameRectY, frameRectW, frameRectH);
    gl.uniform2f(pu.uTargetFrameRes, targetResW, targetResH);

    gl.uniform1i(pu.uPixelEnabled, doc.pixel.enabled ? 1 : 0);
    gl.uniform1f(pu.uPixelSize, doc.pixel.size);

    gl.uniform1i(pu.uGlassEnabled, doc.glass.enabled ? 1 : 0);
    gl.uniform1f(pu.uGlassCount, doc.glass.count);
    gl.uniform1f(pu.uGlassDepth, doc.glass.depth);
    gl.uniform1f(pu.uGlassAngle, doc.glass.angle);

    gl.uniform1i(pu.uSheenEnabled, doc.sheen.enabled ? 1 : 0);
    gl.uniform1f(pu.uSheenAmount, doc.sheen.amount);
    gl.uniform1f(pu.uSheenRelief, doc.sheen.relief);
    gl.uniform1f(pu.uSheenShine, doc.sheen.shine);

    gl.uniform1f(pu.uAdjustHue, (doc.adjust.hue * Math.PI) / 180);
    gl.uniform1f(pu.uAdjustSaturation, doc.adjust.saturation);
    gl.uniform1f(pu.uAdjustBrightness, doc.adjust.brightness);

    gl.uniform1i(pu.uVignetteEnabled, doc.vignette.enabled ? 1 : 0);
    gl.uniform1f(pu.uVignetteAmount, doc.vignette.amount);
    gl.uniform1f(pu.uVignetteRadius, doc.vignette.radius);

    gl.uniform1i(pu.uHalftoneEnabled, doc.halftone.enabled ? 1 : 0);
    gl.uniform1f(pu.uHalftoneSize, doc.halftone.size);

    gl.uniform1i(pu.uDitherEnabled, doc.dither.enabled ? 1 : 0);
    gl.uniform1f(pu.uDitherSize, doc.dither.size);
    gl.uniform1f(pu.uDitherLevels, doc.dither.levels);
    gl.uniform1f(pu.uDitherGap, doc.dither.gap);

    gl.uniform1i(pu.uGrainEnabled, doc.grain.enabled ? 1 : 0);
    gl.uniform1f(pu.uGrainAmount, doc.grain.amount);
    gl.uniform1f(pu.uGrainSize, doc.grain.size);
    gl.uniform1i(pu.uGrainColor, doc.grain.color ? 1 : 0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /**
   * Renders the exact export frame [0..1]x[0..1] at targetW x targetH onto a fresh
   * standalone 2D HTMLCanvasElement without disturbing this renderer's own canvas.
   * Automatically uses overlap-padded tiles for large exports (> 2048/4096px) so
   * Pass-2 Sheen finite-difference normals remain 100% seamless across tile borders.
   */
  public renderFrameToCanvas(
    doc: GradientDoc,
    targetW: number,
    targetH: number,
    phase = 0
  ): HTMLCanvasElement {
    const offscreen = getSharedOffscreenRenderer();
    const maxGpu = offscreen.getMaxRenderSize();

    let outW = Math.max(1, Math.round(targetW));
    let outH = Math.max(1, Math.round(targetH));
    if (outW > maxGpu || outH > maxGpu) {
      const s = maxGpu / Math.max(outW, outH);
      outW = Math.max(1, Math.round(outW * s));
      outH = Math.max(1, Math.round(outH * s));
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D export canvas context');
    }

    // Tile with 32px border gutter for large exports so VRAM stays low and Sheen has zero tile seam
    const pad = doc.sheen.enabled ? 32 : 0;
    const maxTileBuf = Math.min(maxGpu, 4096);
    const tileStride = Math.max(256, maxTileBuf - pad * 2);

    if (outW <= maxTileBuf && outH <= maxTileBuf) {
      offscreen.render(
        doc,
        {
          frameX: 0,
          frameY: 0,
          frameW: outW,
          frameH: outH,
          canvasW: outW,
          canvasH: outH,
          dpr: 1,
        },
        phase
      );
      offscreen.gl?.finish();
      ctx.drawImage(offscreen.canvas, 0, 0, outW, outH);
    } else {
      for (let ty = 0; ty < outH; ty += tileStride) {
        const th = Math.min(tileStride, outH - ty);
        for (let tx = 0; tx < outW; tx += tileStride) {
          const tw = Math.min(tileStride, outW - tx);
          const bufW = tw + pad * 2;
          const bufH = th + pad * 2;
          offscreen.render(
            doc,
            {
              frameX: -(tx - pad),
              frameY: -(ty - pad),
              frameW: outW,
              frameH: outH,
              canvasW: bufW,
              canvasH: bufH,
              dpr: 1,
            },
            phase
          );
          offscreen.gl?.finish();
          ctx.drawImage(offscreen.canvas, pad, pad, tw, th, tx, ty, tw, th);
        }
      }
    }

    // Release large offscreen VRAM & FBO right after copying into output canvas
    if (offscreen.canvas.width > 512 || offscreen.canvas.height > 512) {
      offscreen.canvas.width = 256;
      offscreen.canvas.height = 144;
      if (offscreen.gl && !offscreen.gl.isContextLost()) {
        offscreen.ensureFbo(offscreen.gl, 256, 144);
      }
    }

    return outCanvas;
  }

  public renderThumbnailDataUrl(doc: GradientDoc, width = 220, height = 132): string {
    const w = Math.max(16, Math.round(width));
    const h = Math.max(16, Math.round(height));
    this.render(
      doc,
      {
        frameX: 0,
        frameY: 0,
        frameW: w,
        frameH: h,
        canvasW: w,
        canvasH: h,
        dpr: 1,
      },
      0
    );
    this.gl?.finish();
    return this.canvas.toDataURL('image/png');
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);

    if (this.gl) {
      const gl = this.gl;
      if (this.fbo) gl.deleteFramebuffer(this.fbo);
      if (this.fboTex) gl.deleteTexture(this.fboTex);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.postProgram) gl.deleteProgram(this.postProgram.program);
      for (const entry of this.modePrograms.values()) {
        gl.deleteProgram(entry.program);
      }
      if (this.vertexShader) gl.deleteShader(this.vertexShader);
    }
    this.resetGlHandles();
    this.gl = null;
  }
}

/**
 * Renders a crisp thumbnail data URL using ONE lazy shared offscreen WebGL2 context
 * so rendering dozens of sidebar presets/favorites never exhausts browser WebGL contexts.
 */
export function renderDocThumbnail(doc: GradientDoc, width = 220, height = 132): string {
  try {
    const renderer = getSharedOffscreenRenderer();
    return renderer.renderThumbnailDataUrl(doc, width, height);
  } catch {
    return '';
  }
}
