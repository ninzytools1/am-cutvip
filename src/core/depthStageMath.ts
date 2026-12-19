import type { GroupId, LayerMetadata } from './types';

export type StagePresetId = 'neon_rain' | 'obsidian_glass' | 'crystal_void' | 'cyber_grid';
export type ShatterMode = 'off' | 'explode' | 'origami' | 'crystal';
export type ShaderPresetId = 'original' | 'chrome' | 'hologram' | 'fresnel';
export type CameraPresetId = 'manual' | 'orbit360' | 'crash_zoom' | 'whip_pan' | 'dutch_drift';
export type ProceduralPropId = 'none' | 'katana' | 'wings' | 'rune_ring';

export interface StagePresetInfo {
  id: StagePresetId;
  label: string;
  desc: string;
  bgHex: string;
  fogHex: string;
  fogDensity: number;
  floorHex: string;
  accentHex: string;
}

export const STAGE_PRESETS: StagePresetInfo[] = [
  {
    id: 'neon_rain',
    label: 'Kota Neon Hujan',
    desc: 'Lantai basah reflektif + pilar neon & partikel hujan 1 draw-call.',
    bgHex: '#05070C',
    fogHex: '#070B14',
    fogDensity: 0.085,
    floorHex: '#0B101B',
    accentHex: '#00F2FF',
  },
  {
    id: 'obsidian_glass',
    label: 'Kaca Obsidian',
    desc: 'Panggung gelap mengilap dengan pantulan studio tajam & debu halus.',
    bgHex: '#07080C',
    fogHex: '#08090E',
    fogDensity: 0.06,
    floorHex: '#0D1017',
    accentHex: '#CBD5E1',
  },
  {
    id: 'crystal_void',
    label: 'Pecahan Kristal',
    desc: 'Ruang hampa dengan fragmen kristal melayang mengelilingi karakter.',
    bgHex: '#080611',
    fogHex: '#0C0818',
    fogDensity: 0.075,
    floorHex: '#120D22',
    accentHex: '#FF0055',
  },
  {
    id: 'cyber_grid',
    label: 'Cyber Grid',
    desc: 'Lantai vektor grid perspektif dengan kabut kedalaman sinematik.',
    bgHex: '#04080F',
    fogHex: '#060D18',
    fogDensity: 0.09,
    floorHex: '#091524',
    accentHex: '#38BDF8',
  },
];

/** Scale converting AM-style Z depth units (-60..+34) into Three.js meters/units */
export const Z_UNIT_TO_WORLD = 0.015;

/**
 * Deterministic base Z depth (in -60..+34 range) per anatomical group & sub-part:
 * Rambut belakang: -60
 * Kaki & Badan: -4..+6
 * Leher & Wajah: +10..+13
 * Iris Mata & Highlight: +16..+20
 * Poni Samping & Depan / Ahoge: +26..+34
 */
export function computeLayerZDepth(
  layer: Pick<LayerMetadata, 'id' | 'group' | 'name' | 'bbox'>,
  indexInGroup = 0,
  totalInGroup = 1
): number {
  const frac = totalInGroup > 1 ? indexInGroup / (totalInGroup - 1) - 0.5 : 0;
  const name = layer.name.toLowerCase();
  const group: GroupId = layer.group;

  if (group === 'D' || name.includes('back_hair') || name.includes('blkg')) {
    return -60 + frac * 6;
  }
  if (group === 'G') {
    return -4 + frac * 4;
  }
  if (group === 'E') {
    return 0 + frac * 5;
  }
  if (group === 'F') {
    // Hands/forearms slightly forward relative to torso
    return 5 + frac * 3.5;
  }
  if (group === 'C') {
    if (name.includes('neck') || name.includes('leher')) return 9;
    return 11.5 + frac * 2.5;
  }
  if (group === 'B') {
    if (name.includes('highlight') || name.includes('pupil')) return 19 + frac * 1.5;
    if (name.includes('brow') || name.includes('alis')) return 20 + frac * 1;
    return 16.5 + frac * 2;
  }
  // Group A: Poni, side hair, ahoge
  if (name.includes('ahoge') || name.includes('crown')) {
    return 32 + frac * 2;
  }
  if (name.includes('side') || name.includes('samping')) {
    return 27 + frac * 2.5;
  }
  return 29 + frac * 4;
}

export interface ShatterTransform {
  dx: number;
  dy: number;
  dz: number;
  rx: number;
  ry: number;
  rz: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

function hash01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Pure deterministic 3D Shatter & Origami Flip transform per sliced piece.
 * At progress <= 0.0001 or mode === 'off', returns exact identity transform.
 */
export function computeLayerShatterTransform(
  layer: Pick<LayerMetadata, 'id' | 'bbox'>,
  canvasWidth: number,
  canvasHeight: number,
  index: number,
  progress: number,
  mode: ShatterMode
): ShatterTransform {
  const p = Math.max(0, Math.min(1, progress));
  if (mode === 'off' || p <= 0.0001) {
    return {
      dx: 0,
      dy: 0,
      dz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
    };
  }

  // Normalize piece centroid relative to character center (-1..1)
  const cx = (layer.bbox.x + layer.bbox.w * 0.5) / Math.max(1, canvasWidth) - 0.5;
  const cy = 0.5 - (layer.bbox.y + layer.bbox.h * 0.5) / Math.max(1, canvasHeight);
  const r1 = hash01(layer.id * 3 + index + 1);
  const r2 = hash01(layer.id * 7 + index + 11);
  const r3 = hash01(layer.id * 13 + index + 29);

  // Smooth burst envelope: smoothstep ease out
  const ease = p * p * (3 - 2 * p);

  if (mode === 'origami') {
    // Origami hinged flaps alternating fold angles along grid columns/rows
    const foldSign = (index % 2 === 0 ? 1 : -1) * (r1 > 0.5 ? 1 : 0.8);
    const waveDelay = Math.max(0, Math.min(1, (p - (0.5 - cy) * 0.25) / 0.75));
    const wEase = waveDelay * waveDelay * (3 - 2 * waveDelay);
    return {
      dx: cx * 0.85 * wEase,
      dy: cy * 0.65 * wEase + Math.sin(wEase * Math.PI) * 0.14,
      dz: (0.45 + r2 * 0.9) * wEase,
      rx: foldSign * wEase * Math.PI * 0.72,
      ry: (cx >= 0 ? 1 : -1) * wEase * Math.PI * 0.85,
      rz: (r3 - 0.5) * 0.9 * wEase,
      scaleX: 1 - 0.12 * Math.sin(wEase * Math.PI),
      scaleY: 1 - 0.12 * Math.sin(wEase * Math.PI),
      scaleZ: 1 + 0.6 * wEase,
    };
  }

  if (mode === 'crystal') {
    // Crystalline swirl vortex lifting forward & spinning cleanly
    const angle = Math.atan2(cy, cx) + ease * Math.PI * (0.85 + r1 * 0.6);
    const radius = Math.hypot(cx, cy) * (1 + ease * 2.1) + ease * 0.25 * r2;
    return {
      dx: Math.cos(angle) * radius - cx,
      dy: Math.sin(angle) * radius - cy + ease * 0.12 * (r3 - 0.3),
      dz: ease * (0.55 + r1 * 1.65) * (index % 3 === 0 ? 1 : -0.65),
      rx: ease * (r1 - 0.5) * Math.PI * 2.4,
      ry: ease * (r2 - 0.5) * Math.PI * 3.0,
      rz: ease * (r3 - 0.5) * Math.PI * 1.6,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1 + 0.8 * ease,
    };
  }

  // Default 'explode': radial physics blast with cyan/magenta edge tumble
  const dirLen = Math.max(0.08, Math.hypot(cx, cy));
  const radialBoost = 1.65 + r1 * 1.45;
  return {
    dx: (cx / dirLen) * ease * radialBoost * 0.95 + (r2 - 0.5) * 0.35 * ease,
    dy: (cy / dirLen) * ease * radialBoost * 0.85 + (r3 - 0.5) * 0.3 * ease,
    dz: ease * ((r1 - 0.35) * 2.4 + (index % 2 === 0 ? 0.5 : -0.5)),
    rx: ease * (r1 - 0.5) * Math.PI * 3.2,
    ry: ease * (r2 - 0.5) * Math.PI * 3.4,
    rz: ease * (r3 - 0.5) * Math.PI * 2.2,
    scaleX: 1 - 0.08 * ease,
    scaleY: 1 - 0.08 * ease,
    scaleZ: 1 + 0.5 * ease,
  };
}

/**
 * Computes a local tangent-space normal map RGBA buffer (linear space)
 * using Sobel gradients of character luminance + alpha edge beveling
 * so flat anime artwork catches crisp dual-neon 3D highlights like a figurine.
 */
export function generateNormalMapFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  strength = 2.6
): Uint8Array {
  const n = width * height;
  const lum = new Float32Array(n);
  const alpha = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const a = rgba[o + 3] / 255;
    alpha[i] = a;
    // Combine perceptual luma + silhouette bevel pillow height so edges slope smoothly in 3D
    const l = (0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]) / 255;
    lum[i] = (l * 0.72 + 0.28) * a;
  }

  const out = new Uint8Array(n * 4);
  for (let y = 0; y < height; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < height - 1 ? y + 1 : height - 1;
    for (let x = 0; x < width; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < width - 1 ? x + 1 : width - 1;

      const tl = lum[ym * width + xm];
      const t = lum[ym * width + x];
      const tr = lum[ym * width + xp];
      const l = lum[y * width + xm];
      const r = lum[y * width + xp];
      const bl = lum[yp * width + xm];
      const b = lum[yp * width + x];
      const br = lum[yp * width + xp];

      // Sobel X and Y gradients
      const gx = tr + 2 * r + br - (tl + 2 * l + bl);
      const gy = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -gx * strength;
      let ny = gy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const o = (y * width + x) * 4;
      out[o] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      out[o + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      out[o + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      out[o + 3] = 255;
    }
  }

  return out;
}
