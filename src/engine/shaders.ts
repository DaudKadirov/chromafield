import type { GradientMode } from '../types/gradient';

export const MAX_STOPS = 12;
export const MAX_MESH_POINTS = 8;

export const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

const vec2 VERTS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);

void main() {
  gl_Position = vec4(VERTS[gl_VertexID], 0.0, 1.0);
}
`;

// ============================================================================
// Shared Minimal GLSL Chunks (composed per mode to keep ANGLE/FXC ASTs tiny)
// ============================================================================

const PASS1_PREAMBLE = `#version 300 es
precision highp float;
precision highp int;

out vec4 fragColor;

const float PI = 3.14159265358979323846;
const float TAU = 6.28318530717958647692;

uniform vec2 uCanvasSize;
uniform vec4 uFrameRect;
uniform vec2 uTargetFrameRes;
uniform vec2 uViewOffset;

uniform vec4 uSeedA;
uniform vec4 uSeedB;
uniform float uPhase;
uniform float uMotionAmount;

uniform int uPixelEnabled;
uniform float uPixelSize;
uniform int uDitherEnabled;
uniform float uDitherSize;
uniform int uSplitEnabled;
uniform float uSplitBands;
uniform float uSplitAmount;
uniform int uGlassEnabled;
uniform float uGlassCount;
uniform float uGlassRefraction;
uniform float uGlassAngle;

float powSafe(float x, float y) {
  return x <= 0.0 ? 0.0 : pow(x, y);
}

vec2 rot2(vec2 v, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
}

vec2 computeWorkUv(out vec2 aspectScale) {
  vec2 fragTopLeft = vec2(gl_FragCoord.x, uCanvasSize.y - gl_FragCoord.y);
  vec2 frameUv = (fragTopLeft - uFrameRect.xy) / max(uFrameRect.zw, vec2(1.0));
  vec2 framePx = frameUv * uTargetFrameRes;

  float minRes = max(min(uTargetFrameRes.x, uTargetFrameRes.y), 1.0);
  aspectScale = uTargetFrameRes / minRes;

  vec2 uv = frameUv;
  if (uPixelEnabled == 1) {
    float pSize = max(uPixelSize, 1.0);
    uv = ((floor(framePx / pSize) + 0.5) * pSize) / uTargetFrameRes;
  } else if (uDitherEnabled == 1) {
    float dSize = max(uDitherSize, 0.5);
    uv = ((floor(framePx / dSize) + 0.5) * dSize) / uTargetFrameRes;
  }

  if (uSplitEnabled == 1 && uSplitAmount > 0.001) {
    float bands = max(floor(uSplitBands + 0.5), 2.0);
    float bandIdx = floor(uv.x * bands);
    float normIdx = (bandIdx + 0.5) / bands - 0.5;
    float alt = mod(bandIdx, 2.0) < 0.5 ? -1.0 : 1.0;
    float shift = (normIdx * 0.58 + alt * 0.24) * uSplitAmount * 0.52;
    uv += vec2(shift * 0.22, shift);
  }

  if (uGlassEnabled == 1) {
    float ribs = max(uGlassCount, 3.0);
    vec2 centered = (uv - 0.5) * aspectScale;
    vec2 rotC = rot2(centered, -uGlassAngle);
    float ribCoord = (rotC.x / max(aspectScale.x, 1e-4) + 0.5) * ribs;
    float x = fract(ribCoord) * 2.0 - 1.0;
    float nz = sqrt(max(1.0 - x * x, 0.04));
    float refr = (x / max(nz, 0.30)) * (1.0 / ribs) * (uGlassRefraction * 1.15);
    vec2 axisNormal = vec2(cos(uGlassAngle), sin(uGlassAngle));
    uv += (axisNormal * refr * aspectScale.x) / aspectScale;
  }

  return uv;
}
`;

// Exact Ottosson OKLab + loop-free ray-box gamut clip (zero loops -> fast FXC compile)
const OKLAB_CORE_CHUNK = `
float srgbToLinear1(float c) {
  c = clamp(c, 0.0, 1.0);
  return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4);
}

vec3 srgbToLinear(vec3 c) {
  return vec3(srgbToLinear1(c.r), srgbToLinear1(c.g), srgbToLinear1(c.b));
}

vec3 linearRgbToOklab(vec3 c) {
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;

  float l_ = powSafe(l, 1.0 / 3.0);
  float m_ = powSafe(m, 1.0 / 3.0);
  float s_ = powSafe(s, 1.0 / 3.0);

  return vec3(
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
  );
}

vec3 srgbToOklab(vec3 c) {
  return linearRgbToOklab(srgbToLinear(c));
}

vec3 oklabToLinearRgbSafe(vec3 lab) {
  float L = clamp(lab.x, 0.0, 1.0);
  float l_ = L + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m_ = L - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s_ = L - 0.0894841775 * lab.y - 1.2914855480 * lab.z;

  float l = l_ * l_ * l_;
  float m = m_ * m_ * m_;
  float s = s_ * s_ * s_;

  vec3 rgb = vec3(
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );

  // Analytical lightness-preserving ray-box gamut clip toward neutral L^3 gray
  float gray = L * L * L;
  vec3 d = rgb - vec3(gray);
  vec3 tLo = vec3(
    d.r < -1e-6 ? -gray / d.r : 1.0,
    d.g < -1e-6 ? -gray / d.g : 1.0,
    d.b < -1e-6 ? -gray / d.b : 1.0
  );
  vec3 tHi = vec3(
    d.r > 1e-6 ? (1.0 - gray) / d.r : 1.0,
    d.g > 1e-6 ? (1.0 - gray) / d.g : 1.0,
    d.b > 1e-6 ? (1.0 - gray) / d.b : 1.0
  );
  float t = min(1.0, min(min(tLo.r, min(tLo.g, tLo.b)), min(tHi.r, min(tHi.g, tHi.b))));
  return clamp(vec3(gray) + d * max(t, 0.0), 0.0, 1.0);
}
`;

// Palette ramp + OKLCH + Light-on-dark composite (only for noise, linear, radial, aurora)
const PALETTE_LIGHT_CHUNK = `
const int MAX_STOPS = ${MAX_STOPS};

uniform int uSpace;
uniform int uSmooth;
uniform int uComposite;
uniform vec3 uBgColor;
uniform float uGlowGamma;
uniform int uStopCount;
uniform vec3 uStopColors[MAX_STOPS];
uniform float uStopPositions[MAX_STOPS];

vec3 mixOklch(vec3 labA, vec3 labB, float t) {
  float cA = length(labA.yz);
  float cB = length(labB.yz);
  float hA = atan(labA.z, labA.y);
  float hB = atan(labB.z, labB.y);

  float L = mix(labA.x, labB.x, t);
  float C = mix(cA, cB, t);
  float h;
  if (cA < 1e-4 && cB < 1e-4) {
    h = 0.0;
  } else if (cA < 1e-4) {
    h = hB;
  } else if (cB < 1e-4) {
    h = hA;
  } else {
    float dh = hB - hA;
    if (dh > PI) dh -= TAU;
    if (dh < -PI) dh += TAU;
    h = hA + dh * t;
  }
  return vec3(L, C * cos(h), C * sin(h));
}

vec3 samplePaletteOklab(float t) {
  t = clamp(t, 0.0, 1.0);
  int count = clamp(uStopCount, 1, MAX_STOPS);
  if (count <= 1 || t <= uStopPositions[0]) {
    return srgbToOklab(uStopColors[0]);
  }
  int lastIdx = count - 1;
  if (t >= uStopPositions[lastIdx]) {
    return srgbToOklab(uStopColors[lastIdx]);
  }

  int idx = 0;
  for (int i = 0; i < MAX_STOPS - 1; i++) {
    if (i >= lastIdx) break;
    if (t >= uStopPositions[i]) {
      idx = i;
    }
  }

  float p0 = uStopPositions[idx];
  float p1 = uStopPositions[idx + 1];
  float f = clamp((t - p0) / max(p1 - p0, 1e-5), 0.0, 1.0);

  if (uSmooth == 1) {
    float h = f * f * (3.0 - 2.0 * f);
    f = mix(f, h, 0.35);
  } else {
    f = smoothstep(0.494, 0.506, f);
  }

  vec3 labA = srgbToOklab(uStopColors[idx]);
  vec3 labB = srgbToOklab(uStopColors[idx + 1]);
  return uSpace == 1 ? mixOklch(labA, labB, f) : mix(labA, labB, f);
}

vec3 applyCompositeLinear(vec3 paletteLab, float energy) {
  vec3 colLin = oklabToLinearRgbSafe(paletteLab);
  if (uComposite == 0) {
    return colLin;
  }
  vec3 bgLin = srgbToLinear(uBgColor);
  float g = powSafe(clamp(energy, 0.0, 1.0), max(uGlowGamma, 0.1));
  vec3 lit = bgLin + colLin * g * (1.0 - bgLin * 0.45);
  lit += colLin * powSafe(g, 2.2) * 0.10;
  vec3 over = max(lit - vec3(0.92), vec3(0.0));
  lit = lit - over + over / (1.0 + over * 2.2);
  return clamp(lit, 0.0, 1.0);
}
`;

// Compact 3D Simplex Noise + seamless TAU-periodic circular orbit
const NOISE_CHUNK = `
vec4 permute(vec4 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}

vec4 taylorInvSqrt(vec4 r) {
  return 1.79284291400159 - 0.85373472095314 * r;
}

float snoise3(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod(i, 289.0);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 1.0 / 7.0;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

vec3 loopOrbit(float phaseShift, float dir, float radius) {
  float a = dir * (uPhase * TAU) + phaseShift;
  float r = uMotionAmount * radius;
  return vec3(cos(a) * r, sin(a) * r, sin(a + 1.0471975) * (r * 0.72));
}

float noise2Oct(vec2 p, float zBase, float phaseShift, float dir) {
  const mat2 octRot = mat2(0.80, -0.60, 0.60, 0.80);
  float n0 = snoise3(vec3(p, zBase) + loopOrbit(phaseShift, dir, 0.42));
  vec2 p1 = (octRot * p) * 2.02;
  float n1 = snoise3(vec3(p1, zBase + 3.17) + loopOrbit(phaseShift + 1.37, -dir, 0.34));
  return (n0 + 0.5 * n1) * 0.6666667;
}
`;

// ============================================================================
// Pass 1: Per-Mode Fragment Shaders (each tiny, compiles in < 30ms on D3D11)
// Output: vec4(linearRGB, normalizedHeight01)
// ============================================================================

const MODE_SHADERS: Record<GradientMode, string> = {
  // ---------------- WORLD ----------------
  world: `${PASS1_PREAMBLE}
${OKLAB_CORE_CHUNK}
${NOISE_CHUNK}

const int MAX_STOPS = ${MAX_STOPS};
uniform int uStopCount;
uniform vec3 uStopColors[MAX_STOPS];
uniform float uScale;
uniform float uWarp;
uniform float uContrast;
uniform float uAngle;
uniform float uStretch;
uniform float uGlow;
uniform float uBlend;

void main() {
  vec2 aspectScale;
  vec2 uv = computeWorkUv(aspectScale);
  vec2 p = (uv - 0.5 - uViewOffset) * aspectScale;

  // Directional orientation & painterly stretch
  vec2 r = rot2(p, -uAngle);
  float stretchAlong = exp(-uStretch * 1.45);
  float stretchAcross = mix(1.0, 1.55, uStretch);
  vec2 q = vec2(r.x * stretchAlong, r.y * stretchAcross) * (uScale * 1.35);

  // 2-stage seamless organic domain warp
  vec2 w1 = vec2(
    noise2Oct(q + uSeedA.xy * 0.35, uSeedA.z, 0.0, 1.0),
    noise2Oct(q + uSeedB.xy * 0.35 + vec2(4.7, -3.1), uSeedB.z, 1.8, -1.0)
  );
  vec2 q1 = q + w1 * (uWarp * 0.65);
  vec2 w2 = vec2(
    snoise3(vec3(q1 * 1.35 + uSeedA.zw * 0.25 + vec2(-2.3, 5.1), uSeedA.w) + loopOrbit(3.1, 1.0, 0.36)),
    snoise3(vec3(q1 * 1.35 + uSeedB.zw * 0.25 + vec2(6.2, 1.9), uSeedB.w) + loopOrbit(4.7, -1.0, 0.36))
  );
  vec2 qFinal = q1 + w2 * (uWarp * 0.30);

  // Per-colour noise layers (no nested loop!)
  float act[MAX_STOPS];
  float maxAct = -1e9;
  int count = clamp(uStopCount, 1, MAX_STOPS);

  for (int i = 0; i < MAX_STOPS; i++) {
    if (i >= count) break;
    float fi = float(i);
    vec2 layerOffset = vec2(
      sin(fi * 2.39996 + uSeedA.x) * 7.5,
      cos(fi * 2.39996 + uSeedB.y) * 7.5
    );
    float layerScale = 0.86 + 0.28 * fract(sin(fi * 17.31 + uSeedA.y) * 437.54);
    float zOff = uSeedA.z * 0.5 + fi * 4.37;
    float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;

    vec2 lp = qFinal * layerScale + layerOffset;
    float n0 = snoise3(vec3(lp, zOff) + loopOrbit(fi * 1.13, dir, 0.40));
    float n1 = snoise3(vec3(lp * 2.05 + vec2(3.1, -2.7), zOff + 2.9) + loopOrbit(fi * 1.13 + 1.4, -dir, 0.30));
    float n = (n0 + 0.45 * n1) * 0.689655;

    float bias = 0.0;
    if (count >= 3) {
      if (i == 0) bias = 0.11;
      else if (i == count - 1) bias = -0.10;
    }
    float a = n + bias;
    act[i] = a;
    maxAct = max(maxAct, a);
  }

  // Softness-controlled OKLab softmax mixing
  float temp = mix(0.075, 0.72, powSafe(clamp(uBlend, 0.0, 1.0), 1.12));
  vec3 sumLab = vec3(0.0);
  float sumW = 0.0;
  for (int i = 0; i < MAX_STOPS; i++) {
    if (i >= count) break;
    float w = exp(max((act[i] - maxAct) / temp, -30.0));
    sumLab += srgbToOklab(uStopColors[i]) * w;
    sumW += w;
  }
  vec3 lab = sumLab / max(sumW, 1e-5);

  if (uGlow > 0.001) {
    float chroma = length(lab.yz);
    float glowMask = smoothstep(0.28, 0.92, lab.x + chroma * 0.65);
    lab.x = clamp(lab.x + uGlow * 0.15 * glowMask, 0.0, 1.0);
    lab.yz *= (1.0 + uGlow * 0.28 * glowMask);
  }

  float midL = 0.46;
  lab.x = clamp((lab.x - midL) * uContrast + midL, 0.0, 1.0);
  if (uContrast > 1.0) {
    lab.yz *= mix(1.0, 1.0 + (uContrast - 1.0) * 0.16, smoothstep(0.05, 0.4, lab.x));
  }

  vec3 lin = oklabToLinearRgbSafe(lab);
  if (uGlow > 0.001) {
    float lum = dot(lin, vec3(0.2126, 0.7152, 0.0722));
    lin = clamp(lin + lin * smoothstep(0.2, 0.95, lum) * (uGlow * 0.22), 0.0, 1.0);
  }

  float height = clamp(lab.x * 0.85 + length(lab.yz) * 0.30, 0.0, 1.0);
  fragColor = vec4(lin, height);
}
`,

  // ---------------- FLOW (NOISE) ----------------
  noise: `${PASS1_PREAMBLE}
${OKLAB_CORE_CHUNK}
${PALETTE_LIGHT_CHUNK}
${NOISE_CHUNK}

uniform int uFlowStyle;
uniform float uScale;
uniform float uWarp;
uniform int uDetail;
uniform float uContrast;

void main() {
  vec2 aspectScale;
  vec2 uv = computeWorkUv(aspectScale);
  vec2 p = (uv - 0.5 - uViewOffset) * aspectScale;
  vec2 q = p * (uScale * 1.48);
  int oct = clamp(uDetail, 1, 6);

  // 2-stage fluid domain warp (compact 2-octave stage 1 + 1-octave stage 2)
  vec2 w1 = vec2(
    noise2Oct(q + uSeedA.xy * 0.4, uSeedA.z, 0.0, 1.0),
    noise2Oct(q + uSeedB.xy * 0.4 + vec2(5.2, 1.3), uSeedB.z, 2.09, -1.0)
  );
  vec2 q1 = q + w1 * (uWarp * 0.72);
  vec2 w2 = vec2(
    snoise3(vec3(q1 * 1.15 + uSeedA.zw * 0.3 + vec2(1.7, 9.2), uSeedA.w) + loopOrbit(4.19, 1.0, 0.38)),
    snoise3(vec3(q1 * 1.15 + uSeedB.zw * 0.3 + vec2(8.3, 2.8), uSeedB.w) + loopOrbit(1.05, -1.0, 0.38))
  );
  vec2 q2 = q + (w1 * 0.55 + w2 * 0.75) * (uWarp * 0.78);

  // Single unified detail loop for all 4 styles (1 snoise3 call site inside loop!)
  vec2 sampleP = q2 + uSeedA.xy * 0.18;
  if (uFlowStyle == 1) {
    vec2 curl = vec2(w2.y - w1.y, w1.x - w2.x);
    sampleP = q2 * vec2(1.0, 1.25) + curl * (0.45 + uWarp * 0.35) + uSeedA.xy * 0.2;
  }

  float sum = 0.0;
  float amp = 0.55;
  float norm = 0.0;
  float freq = 1.0;
  float weight = 1.0;
  const mat2 octRot = mat2(0.80, -0.60, 0.60, 0.80);

  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    float fi = float(i);
    float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    vec3 orb = loopOrbit(2.1 + fi * 1.37, dir, 0.40 / (1.0 + fi * 0.24));
    float n = snoise3(vec3(sampleP * freq, uSeedB.w * 0.65 + fi * 3.17) + orb);

    if (uFlowStyle == 2) {
      // Ridged multifractal
      float ridge = 1.0 - abs(n);
      ridge = ridge * ridge * weight;
      weight = clamp(ridge * 1.85, 0.15, 1.0);
      sum += ridge * amp;
    } else if (uFlowStyle == 3) {
      // Soft rounded billow
      float b = sqrt(n * n + 0.012) - 0.11;
      sum += b * amp;
    } else {
      // Smooth / Silk base
      sum += n * amp;
    }

    norm += amp;
    sampleP = octRot * sampleP;
    freq *= 2.03;
    amp *= 0.5;
  }

  float field = sum / max(norm, 1e-4);
  float raw;
  if (uFlowStyle == 0) {
    float depth = (length(w2) - 0.42) * 0.18 * clamp(uWarp, 0.0, 1.5);
    raw = field * 0.68 + 0.5 + depth;
  } else if (uFlowStyle == 1) {
    float fold = 0.5 + 0.5 * sin((field * 2.8 + (w1.x - w2.y) * 1.45) * PI);
    float base = clamp(field * 0.62 + 0.5, 0.0, 1.0);
    raw = mix(base, fold, 0.68);
  } else if (uFlowStyle == 2) {
    raw = clamp((field - 0.12) * 1.28, 0.0, 1.0);
  } else {
    raw = clamp(field * 1.45, 0.0, 1.0);
  }

  float t = clamp((raw - 0.5) * uContrast + 0.5, 0.0, 1.0);
  vec3 lab = samplePaletteOklab(t);
  vec3 lin = applyCompositeLinear(lab, t);
  float height = clamp(mix(t, lab.x, 0.32), 0.0, 1.0);
  fragColor = vec4(lin, height);
}
`,

  // ---------------- MESH ----------------
  mesh: `${PASS1_PREAMBLE}
${OKLAB_CORE_CHUNK}
${NOISE_CHUNK}

const int MAX_MESH = ${MAX_MESH_POINTS};
uniform int uMeshCount;
uniform vec3 uMeshColors[MAX_MESH];
uniform vec2 uMeshPositions[MAX_MESH];
uniform float uMeshRadii[MAX_MESH];
uniform float uScale;
uniform float uWarp;
uniform float uSoftness;

void main() {
  vec2 aspectScale;
  vec2 uv = computeWorkUv(aspectScale);
  vec2 p = (uv - 0.5) * aspectScale;

  vec2 warpFreq = p * (uScale * 1.45);
  vec2 disp = vec2(
    noise2Oct(warpFreq + uSeedA.xy * 0.35, uSeedA.z, 0.0, 1.0),
    noise2Oct(warpFreq + uSeedB.xy * 0.35 + vec2(3.7, -4.2), uSeedB.z, 2.3, -1.0)
  );
  vec2 warpedUv = uv + disp * (uWarp * 0.13);

  int count = clamp(uMeshCount, 1, MAX_MESH);
  float logW[MAX_MESH];
  float maxLogW = -1e9;

  for (int i = 0; i < MAX_MESH; i++) {
    if (i >= count) break;
    float fi = float(i);
    vec2 pt = uMeshPositions[i];
    if (uMotionAmount > 0.0001) {
      float ang = (mod(fi, 2.0) < 0.5 ? 1.0 : -1.0) * (uPhase * TAU) + fi * 1.97;
      pt += vec2(cos(ang), sin(ang)) * (uMotionAmount * 0.065);
    }
    float d = length((warpedUv - pt) * aspectScale);
    float reach = max(uMeshRadii[i], 0.04) * max(uSoftness, 0.12);
    float lw = -1.65 * (d * d) / (reach * reach);
    logW[i] = lw;
    maxLogW = max(maxLogW, lw);
  }

  vec3 sumLab = vec3(0.0);
  float sumW = 0.0;
  for (int i = 0; i < MAX_MESH; i++) {
    if (i >= count) break;
    float w = exp(max(logW[i] - maxLogW, -32.0));
    sumLab += srgbToOklab(uMeshColors[i]) * w;
    sumW += w;
  }

  vec3 lab = sumLab / max(sumW, 1e-5);
  vec3 lin = oklabToLinearRgbSafe(lab);
  float height = clamp(lab.x * 0.85 + length(lab.yz) * 0.25, 0.0, 1.0);
  fragColor = vec4(lin, height);
}
`,

  // ---------------- LINEAR ----------------
  linear: `${PASS1_PREAMBLE}
${OKLAB_CORE_CHUNK}
${PALETTE_LIGHT_CHUNK}
${NOISE_CHUNK}

uniform float uAngle;
uniform float uScale;
uniform float uWarp;
uniform float uRepeat;
uniform float uContrast;

void main() {
  vec2 aspectScale;
  vec2 uv = computeWorkUv(aspectScale);

  vec2 dir = vec2(cos(uAngle), sin(uAngle));
  vec2 centered = uv - 0.5 - uViewOffset;
  float normDenom = max(abs(dir.x) + abs(dir.y), 0.7071);
  float proj = dot(centered, dir) / normDenom + 0.5;

  vec2 q = (centered * aspectScale) * (uScale * 1.42);
  float n1 = noise2Oct(q + uSeedA.xy * 0.35, uSeedA.z, 0.0, 1.0);
  float n2 = noise2Oct(q * 1.45 + vec2(n1 * 0.85, -n1 * 0.65) + uSeedB.xy * 0.3, uSeedB.z, 2.4, -1.0);
  float raw = proj + (n1 * 0.65 + n2 * 0.35) * (uWarp * 0.32);

  float t;
  if (uRepeat <= 1.001) {
    t = clamp(raw, 0.0, 1.0);
  } else {
    float r = raw * uRepeat;
    t = 1.0 - abs(mod(r, 2.0) - 1.0);
  }

  t = clamp((t - 0.5) * uContrast + 0.5, 0.0, 1.0);
  vec3 lab = samplePaletteOklab(t);
  vec3 lin = applyCompositeLinear(lab, t);
  float height = clamp(mix(t, lab.x, 0.30), 0.0, 1.0);
  fragColor = vec4(lin, height);
}
`,

  // ---------------- RADIAL ----------------
  radial: `${PASS1_PREAMBLE}
${OKLAB_CORE_CHUNK}
${PALETTE_LIGHT_CHUNK}
${NOISE_CHUNK}

uniform float uSpread;
uniform float uScale;
uniform float uWarp;
uniform float uRepeat;
uniform float uContrast;

void main() {
  vec2 aspectScale;
  vec2 uv = computeWorkUv(aspectScale);

  vec2 center = vec2(0.5) + uViewOffset;
  vec2 delta = (uv - center) * aspectScale;

  vec2 q = delta * (uScale * 1.45);
  vec2 w = vec2(
    noise2Oct(q + uSeedA.xy * 0.35, uSeedA.z, 0.0, 1.0),
    noise2Oct(q + uSeedB.xy * 0.35 + vec2(4.1, -2.7), uSeedB.z, 2.2, -1.0)
  ) * (uWarp * 0.26);

  float dist = length(delta + w);
  float radius = max(0.06, uSpread * 0.66);
  float normD = dist / radius;

  float raw;
  if (uRepeat <= 1.001) {
    raw = 1.0 - clamp(normD, 0.0, 1.0);
  } else {
    float r = normD * uRepeat;
    raw = abs(mod(r, 2.0) - 1.0);
  }

  float t;
  if (uComposite == 1) {
    t = uContrast >= 1.0
      ? clamp((raw - 0.5) * uContrast + 0.5, 0.0, 1.0) * smoothstep(0.0, 0.04, raw)
      : powSafe(clamp(raw, 0.0, 1.0), max(uContrast, 0.15));
  } else {
    t = clamp((raw - 0.5) * uContrast + 0.5, 0.0, 1.0);
  }

  vec3 lab = samplePaletteOklab(t);
  vec3 lin = applyCompositeLinear(lab, t);
  float height = clamp(mix(t, lab.x, 0.28), 0.0, 1.0);
  fragColor = vec4(lin, height);
}
`,

  // ---------------- AURORA ----------------
  aurora: `${PASS1_PREAMBLE}
${OKLAB_CORE_CHUNK}
${PALETTE_LIGHT_CHUNK}
${NOISE_CHUNK}

uniform float uAngle;
uniform float uBeamWidth;
uniform float uScale;
uniform float uWarp;
uniform float uContrast;

void main() {
  vec2 aspectScale;
  vec2 uv = computeWorkUv(aspectScale);

  vec2 p = (uv - 0.5 - uViewOffset) * aspectScale;
  vec2 r = rot2(p, -uAngle);
  float along = r.x;
  float across = r.y;

  vec2 qMain = vec2(along * (uScale * 1.05), across * (uScale * 0.45));
  float bend = noise2Oct(qMain + uSeedA.xy * 0.35, uSeedA.z, 0.0, 1.0) * (uWarp * 0.36);

  vec2 qRipple = vec2(along * (uScale * 2.15) + bend * 1.4, across * (uScale * 0.85));
  float ripple = noise2Oct(qRipple + uSeedB.xy * 0.35 + vec2(3.1, -5.4), uSeedB.z, 2.1, -1.0) * (uWarp * 0.13);

  float d = across + bend + ripple;
  float bw = max(uBeamWidth, 0.03);

  float core = exp(-(d * d) / max(0.0012, bw * bw * 0.58));
  float halo = exp(-(d * d) / max(0.0035, bw * bw * 2.35)) * 0.48;

  float veilMod = 0.78 + 0.28 * noise2Oct(vec2(along * (uScale * 0.95) + uSeedA.w * 0.2, 0.4), uSeedB.w, 4.1, 1.0);
  float beam = clamp((max(core, halo) + core * 0.32) * veilMod, 0.0, 1.0);

  float energy;
  if (uComposite == 1) {
    energy = uContrast >= 1.0
      ? clamp((beam - 0.5) * uContrast + 0.5, 0.0, 1.0) * smoothstep(0.0, 0.035, beam)
      : powSafe(clamp(beam, 0.0, 1.0), max(uContrast, 0.15));
  } else {
    energy = clamp((beam - 0.5) * uContrast + 0.5, 0.0, 1.0);
  }

  float alongColor = clamp(along * 0.55 + 0.5 + bend * 0.55, 0.0, 1.0);
  float colorT = uComposite == 1
    ? clamp(mix(alongColor, energy, 0.52), 0.0, 1.0)
    : energy;

  vec3 lab = samplePaletteOklab(colorT);
  vec3 lin = applyCompositeLinear(lab, energy);
  float height = clamp(mix(energy, lab.x, 0.25), 0.0, 1.0);
  fragColor = vec4(lin, height);
}
`,
};

export function buildModeFragmentShader(mode: GradientMode): string {
  return MODE_SHADERS[mode] ?? MODE_SHADERS.noise;
}

// ============================================================================
// Pass 2: Lightweight Post-Process Fragment Shader
// Reads Pass-1 FBO texture (linearRGB + relief height) -> Sheen (4 tex taps!),
// Glass shadow/spec, OKLab Colour Correction, Vignette, Halftone, Bayer Dither, Grain
// ============================================================================

export const POST_FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;
precision highp int;

out vec4 fragColor;

uniform sampler2D uBaseTex;
uniform vec2 uCanvasSize;
uniform vec4 uFrameRect;
uniform vec2 uTargetFrameRes;

// Pixel / Dither UV snap (used so glass shading matches snapped cells when active)
uniform int uPixelEnabled;
uniform float uPixelSize;

// Ribbed Glass shading
uniform int uGlassEnabled;
uniform float uGlassCount;
uniform float uGlassDepth;
uniform float uGlassAngle;

// Sheen & Relief (computed via 4 texture taps on uBaseTex.a!)
uniform int uSheenEnabled;
uniform float uSheenAmount;
uniform float uSheenRelief;
uniform float uSheenShine;

// Colour Correction (always active)
uniform float uAdjustHue;
uniform float uAdjustSaturation;
uniform float uAdjustBrightness;

// Vignette
uniform int uVignetteEnabled;
uniform float uVignetteAmount;
uniform float uVignetteRadius;

// Halftone
uniform int uHalftoneEnabled;
uniform float uHalftoneSize;

// Pixel Dither
uniform int uDitherEnabled;
uniform float uDitherSize;
uniform float uDitherLevels;
uniform float uDitherGap;

// Film Grain
uniform int uGrainEnabled;
uniform float uGrainAmount;
uniform float uGrainSize;
uniform int uGrainColor;

const float BAYER8[64] = float[64](
   0.0, 32.0,  8.0, 40.0,  2.0, 34.0, 10.0, 42.0,
  48.0, 16.0, 56.0, 24.0, 50.0, 18.0, 58.0, 26.0,
  12.0, 44.0,  4.0, 36.0, 14.0, 46.0,  6.0, 38.0,
  60.0, 28.0, 52.0, 20.0, 62.0, 30.0, 54.0, 22.0,
   3.0, 35.0, 11.0, 43.0,  1.0, 33.0,  9.0, 41.0,
  51.0, 19.0, 59.0, 27.0, 49.0, 17.0, 57.0, 25.0,
  15.0, 47.0,  7.0, 39.0, 13.0, 45.0,  5.0, 37.0,
  63.0, 31.0, 55.0, 23.0, 61.0, 29.0, 53.0, 21.0
);

float powSafe(float x, float y) {
  return x <= 0.0 ? 0.0 : pow(x, y);
}

vec2 rot2(vec2 v, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
}

float linearToSrgb1(float c) {
  c = clamp(c, 0.0, 1.0);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055;
}

vec3 linearToSrgb(vec3 c) {
  return vec3(linearToSrgb1(c.r), linearToSrgb1(c.g), linearToSrgb1(c.b));
}

${OKLAB_CORE_CHUNK}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float filmGrainSample(vec2 p, vec2 seedOff) {
  vec2 q = p + seedOff;
  vec2 i = floor(q);
  vec2 f = fract(q);
  vec2 u = f * f * (3.0 - 2.0 * f);

  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  float smoothN = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);

  float crispN = hash12(floor(q * 1.37) + vec2(17.1, 31.7));
  return smoothN - crispN;
}

void main() {
  vec2 safeCanvas = max(uCanvasSize, vec2(1.0));
  vec2 texUv = gl_FragCoord.xy / safeCanvas;

  vec2 fragTopLeft = vec2(gl_FragCoord.x, uCanvasSize.y - gl_FragCoord.y);
  vec2 frameUv = (fragTopLeft - uFrameRect.xy) / max(uFrameRect.zw, vec2(1.0));
  vec2 framePx = frameUv * uTargetFrameRes;

  float minRes = max(min(uTargetFrameRes.x, uTargetFrameRes.y), 1.0);
  vec2 aspectScale = uTargetFrameRes / minRes;

  vec4 base = texture(uBaseTex, texUv);
  vec3 linCol = base.rgb;

  // 1. Sheen & Relief via 4 ultra-cheap texture taps on Pass-1 height (.a)
  if (uSheenEnabled == 1 && uSheenAmount > 0.001) {
    vec2 frameToTex = max(uFrameRect.zw, vec2(1.0)) / safeCanvas;
    vec2 desiredStep = (vec2(0.0038) / aspectScale) * frameToTex;
    vec2 minTexStep = vec2(1.0) / safeCanvas;
    vec2 stepUv = max(desiredStep, minTexStep);

    // Note: WebGL texture V increases upward, whereas frameUv.y increases downward
    float hL = texture(uBaseTex, texUv - vec2(stepUv.x, 0.0)).a;
    float hR = texture(uBaseTex, texUv + vec2(stepUv.x, 0.0)).a;
    float hU = texture(uBaseTex, texUv + vec2(0.0, stepUv.y)).a;
    float hD = texture(uBaseTex, texUv - vec2(0.0, stepUv.y)).a;

    vec2 worldStep = (stepUv / max(frameToTex, vec2(1e-5))) * aspectScale;
    float dx = (hR - hL) / max(2.0 * worldStep.x, 1e-4);
    float dy = (hD - hU) / max(2.0 * worldStep.y, 1e-4);

    float bump = mix(0.28, 2.15, clamp(uSheenRelief, 0.0, 1.0));
    vec3 N = normalize(vec3(-dx * bump, -dy * bump, 1.0));
    vec3 V = vec3(0.0, 0.0, 1.0);

    vec3 L1 = normalize(vec3(-0.52, -0.64, 0.72));
    vec3 L2 = normalize(vec3( 0.62,  0.48, 0.62));
    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);

    float reliefDelta = (dot(N, L1) - L1.z) * 1.25 + (dot(N, L2) - L2.z) * 0.48;
    float reliefFactor = 1.0 + reliefDelta * uSheenRelief * uSheenAmount * 1.05;
    linCol = clamp(linCol * max(reliefFactor, 0.12), 0.0, 1.0);

    float slope = 1.0 - N.z;
    linCol *= (1.0 - slope * uSheenShine * uSheenAmount * 0.42);

    float nh1 = max(dot(N, H1), 0.0);
    float nh2 = max(dot(N, H2), 0.0);
    float specSatin = powSafe(nh1, 14.0) * 0.34 + powSafe(nh2, 12.0) * 0.22;
    float specLiquid = powSafe(nh1, 58.0) * 0.92 + powSafe(nh2, 44.0) * 0.48;
    vec3 specTint = mix(linCol + vec3(0.18), vec3(1.0), 0.66);
    float specEnergy = (specSatin + specLiquid) * uSheenShine * uSheenAmount;
    linCol = linCol + specTint * specEnergy;

    vec3 over = max(linCol - vec3(0.88), vec3(0.0));
    linCol = clamp(linCol - over + over / (1.0 + over * 1.8), 0.0, 1.0);
  }

  // 2. Ribbed Glass flute shadow & specular ridge
  if (uGlassEnabled == 1) {
    vec2 gUv = frameUv;
    if (uPixelEnabled == 1) {
      float pSize = max(uPixelSize, 1.0);
      gUv = ((floor(framePx / pSize) + 0.5) * pSize) / uTargetFrameRes;
    } else if (uDitherEnabled == 1) {
      float dSize = max(uDitherSize, 0.5);
      gUv = ((floor(framePx / dSize) + 0.5) * dSize) / uTargetFrameRes;
    }
    float ribs = max(uGlassCount, 3.0);
    vec2 centered = (gUv - 0.5) * aspectScale;
    vec2 rotC = rot2(centered, -uGlassAngle);
    float ribCoord = (rotC.x / max(aspectScale.x, 1e-4) + 0.5) * ribs;
    float x = fract(ribCoord) * 2.0 - 1.0;

    float groove = powSafe(abs(x), 2.35);
    float directional = mix(0.62, 1.12, smoothstep(-0.95, 0.65, x));
    float fluteLight = directional * (1.0 - groove * 0.62);
    fluteLight *= (1.0 - smoothstep(0.90, 1.0, abs(x)) * 0.35);
    float glassShade = mix(1.0, fluteLight, clamp(uGlassDepth, 0.0, 1.0));
    float specX = (x - 0.34) / 0.16;
    float glassSpec = exp(-(specX * specX)) * 0.16 * clamp(uGlassDepth, 0.0, 1.0);

    linCol = clamp(linCol * glassShade + vec3(glassSpec), 0.0, 1.0);
  }

  // 3. Colour Correction (always active — OKLab/OKLCH perceptual grading)
  if (abs(uAdjustHue) > 1e-4 || abs(uAdjustSaturation - 1.0) > 1e-4 || abs(uAdjustBrightness) > 1e-4) {
    vec3 lab = linearRgbToOklab(linCol);
    if (abs(uAdjustHue) > 1e-4) {
      float ch = cos(uAdjustHue);
      float sh = sin(uAdjustHue);
      lab.yz = vec2(lab.y * ch - lab.z * sh, lab.y * sh + lab.z * ch);
    }
    lab.yz *= max(uAdjustSaturation, 0.0);
    lab.x = clamp(lab.x + uAdjustBrightness * 0.85, 0.0, 1.0);
    linCol = oklabToLinearRgbSafe(lab);
  }

  // 4. Vignette
  if (uVignetteEnabled == 1 && uVignetteAmount > 0.001) {
    vec2 v = (frameUv - 0.5) * 2.0;
    float r = length(v) / max(uVignetteRadius, 0.05);
    float vig = smoothstep(0.35, 1.58, r);
    vig = vig * vig;
    linCol *= (1.0 - vig * clamp(uVignetteAmount, 0.0, 1.0) * 0.92);
  }

  vec3 srgbCol = linearToSrgb(linCol);

  // 5. Halftone (22.5 deg print screen; dark dots grow where gradient is dark)
  if (uHalftoneEnabled == 1) {
    float dotSize = max(uHalftoneSize, 2.0);
    const float HA = 0.3926990817;
    vec2 rotPx = rot2(framePx, HA);
    vec2 cellUv = rotPx / dotSize;
    vec2 local = fract(cellUv) - 0.5;
    float dist = length(local);
    float aa = max(length(fwidth(cellUv)) * 0.72, 0.012);

    vec3 lab = linearRgbToOklab(linCol);
    float darkness = clamp(1.0 - lab.x, 0.0, 1.0);
    float radius = sqrt(darkness) * 0.56;
    float dotMask = 1.0 - smoothstep(radius - aa, radius + aa, dist);

    vec3 inkCol = srgbCol * 0.14;
    vec3 paperCol = mix(srgbCol, min(srgbCol * 1.16 + 0.05, vec3(1.0)), 0.55);
    srgbCol = mix(paperCol, inkCol, dotMask);
  }

  // 6. Pixel Dither (8x8 Bayer ordered grid + optional dark gap)
  if (uDitherEnabled == 1) {
    float dSize = max(uDitherSize, 0.5);
    vec2 dUv = framePx / dSize;
    vec2 cellCoord = floor(dUv);
    vec2 cellLocal = fract(dUv);

    int bx = int(cellCoord.x) & 7;
    int by = int(cellCoord.y) & 7;
    float bayer = (BAYER8[by * 8 + bx] + 0.5) / 64.0 - 0.5;

    float steps = max(floor(uDitherLevels + 0.5) - 1.0, 1.0);
    vec3 quant = floor(clamp(srgbCol + bayer / steps, 0.0, 1.0) * steps + 0.5) / steps;

    if (uDitherGap > 0.001) {
      float halfGap = clamp(uDitherGap, 0.0, 0.6) * 0.5;
      vec2 edgeDist = min(cellLocal, 1.0 - cellLocal);
      float minEdge = min(edgeDist.x, edgeDist.y);
      float aa = max(length(fwidth(dUv)) * 0.65, 0.006);
      float inside = smoothstep(halfGap - aa, halfGap + aa, minEdge);
      srgbCol = mix(vec3(0.03, 0.03, 0.04), quant, inside);
    } else {
      srgbCol = quant;
    }
  }

  // 7. Analogue Film Grain (plus sub-LSB anti-banding dither when grain & dither are off)
  if (uGrainEnabled == 1 && uGrainAmount > 0.001) {
    float maxTarget = max(max(uTargetFrameRes.x, uTargetFrameRes.y), 1.0);
    vec2 grainRes = uTargetFrameRes * (1800.0 / maxTarget);
    vec2 gCoord = frameUv * grainRes / max(uGrainSize, 0.25);

    vec3 grainVec;
    if (uGrainColor == 1) {
      float gR = filmGrainSample(gCoord, vec2(11.3, 27.9));
      float gG = filmGrainSample(gCoord + vec2(0.37, -0.29), vec2(53.7, 91.1));
      float gB = filmGrainSample(gCoord + vec2(-0.31, 0.43), vec2(107.3, 19.7));
      float gMono = (gR + gG + gB) * 0.3333;
      grainVec = mix(vec3(gMono), vec3(gR, gG, gB), 0.78);
    } else {
      float g = filmGrainSample(gCoord, vec2(19.7, 43.3));
      grainVec = vec3(g);
    }

    float strength = clamp(uGrainAmount, 0.0, 1.0) * 0.16;
    vec3 tonalWeight = 0.36 + 0.64 * (1.0 - abs(srgbCol * 2.0 - 1.0));
    srgbCol = clamp(srgbCol + grainVec * strength * tonalWeight, 0.0, 1.0);
  } else if (uDitherEnabled == 0) {
    float d1 = hash12(gl_FragCoord.xy);
    float d2 = hash12(gl_FragCoord.xy + vec2(13.37, 29.71));
    srgbCol = clamp(srgbCol + (d1 - d2) / 255.0, 0.0, 1.0);
  }

  fragColor = vec4(srgbCol, 1.0);
}
`;
