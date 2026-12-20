import type { GroupId, LayerMetadata } from './types';

export type StagePresetId =
  | 'neon_rain'
  | 'obsidian_glass'
  | 'crystal_void'
  | 'cyber_grid'
  | 'torii_eclipse'
  | 'sakura_shrine'
  | 'studio_cyc';
export type ShatterMode = 'off' | 'explode' | 'origami' | 'crystal';
export type ShaderPresetId =
  | 'original'
  | 'chrome'
  | 'hologram'
  | 'fresnel'
  | 'gold_chrome'
  | 'cel_toon'
  | 'thermal'
  | 'xray_ghost';
export type CameraPresetId =
  | 'manual'
  | 'orbit360'
  | 'crash_zoom'
  | 'whip_pan'
  | 'dutch_drift'
  | 'helix_rise'
  | 'figure_eight'
  | 'vertigo_dolly';
export type ProceduralPropId =
  | 'none'
  | 'katana'
  | 'wings'
  | 'rune_ring'
  | 'cyber_throne'
  | 'floating_swords'
  | 'holo_wings_arc';
export type AuraModeId = 'none' | 'ember' | 'sakura' | 'matrix' | 'lightning';
export type IdleMotionId = 'none' | 'breathe' | 'float' | 'sway';
export type ColorGradeId = 'none' | 'warm' | 'cool' | 'cyber' | 'noir';
export type LightingPresetId =
  | 'dual_neon'
  | 'sunset_rim'
  | 'ice_studio'
  | 'toxic_cyber'
  | 'blood_moon'
  | 'monochrome';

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

export interface LightingPresetInfo {
  id: LightingPresetId;
  label: string;
  keyHex: string;
  keyIntensity: number;
  keyAngleDeg: number;
  rimHex: string;
  rimIntensity: number;
  rimAngleDeg: number;
}

export interface ColorGradeInfo {
  id: ColorGradeId;
  label: string;
  cssFilter: string;
  tintHex: string;
  tintOpacity: number;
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
  {
    id: 'torii_eclipse',
    label: 'Torii Gerhana',
    desc: 'Gerbang Torii merah & cincin gerhana bulan darah dramatis.',
    bgHex: '#0B0407',
    fogHex: '#13060B',
    fogDensity: 0.078,
    floorHex: '#1A0B10',
    accentHex: '#EF4444',
  },
  {
    id: 'sakura_shrine',
    label: 'Kuil Sakura',
    desc: 'Langit senja ungu gelap dengan kelopak sakura & lentera.',
    bgHex: '#0C0714',
    fogHex: '#180E24',
    fogDensity: 0.068,
    floorHex: '#1C1427',
    accentHex: '#F472B6',
  },
  {
    id: 'studio_cyc',
    label: 'Studio Cyc',
    desc: 'Latar studio abu-putih bersih untuk showcase figurin komersial.',
    bgHex: '#1E2430',
    fogHex: '#242B3A',
    fogDensity: 0.045,
    floorHex: '#2E3647',
    accentHex: '#F8FAFC',
  },
];

export const LIGHTING_PRESETS: LightingPresetInfo[] = [
  {
    id: 'dual_neon',
    label: 'Dual Neon',
    keyHex: '#00f2ff',
    keyIntensity: 24,
    keyAngleDeg: 45,
    rimHex: '#ff0055',
    rimIntensity: 26,
    rimAngleDeg: -135,
  },
  {
    id: 'sunset_rim',
    label: 'Sunset Rim',
    keyHex: '#fb923c',
    keyIntensity: 28,
    keyAngleDeg: 60,
    rimHex: '#7c3aed',
    rimIntensity: 24,
    rimAngleDeg: -145,
  },
  {
    id: 'ice_studio',
    label: 'Ice Studio',
    keyHex: '#e0f2fe',
    keyIntensity: 26,
    keyAngleDeg: 35,
    rimHex: '#38bdf8',
    rimIntensity: 22,
    rimAngleDeg: -155,
  },
  {
    id: 'toxic_cyber',
    label: 'Toxic Cyber',
    keyHex: '#a3e635',
    keyIntensity: 25,
    keyAngleDeg: 50,
    rimHex: '#06b6d4',
    rimIntensity: 26,
    rimAngleDeg: -125,
  },
  {
    id: 'blood_moon',
    label: 'Blood Moon',
    keyHex: '#ef4444',
    keyIntensity: 30,
    keyAngleDeg: 25,
    rimHex: '#9f1239',
    rimIntensity: 28,
    rimAngleDeg: -160,
  },
  {
    id: 'monochrome',
    label: 'Monochrome',
    keyHex: '#f8fafc',
    keyIntensity: 26,
    keyAngleDeg: 40,
    rimHex: '#64748b',
    rimIntensity: 18,
    rimAngleDeg: -140,
  },
];

export const COLOR_GRADE_PRESETS: ColorGradeInfo[] = [
  { id: 'none', label: 'Netral', cssFilter: 'none', tintHex: '#000000', tintOpacity: 0 },
  {
    id: 'warm',
    label: 'Warm Film',
    cssFilter: 'contrast(1.06) saturate(1.12) sepia(0.14)',
    tintHex: '#f59e0b',
    tintOpacity: 0.08,
  },
  {
    id: 'cool',
    label: 'Cold Steel',
    cssFilter: 'contrast(1.08) saturate(0.92) hue-rotate(-6deg)',
    tintHex: '#38bdf8',
    tintOpacity: 0.09,
  },
  {
    id: 'cyber',
    label: 'Cyber Pop',
    cssFilter: 'contrast(1.14) saturate(1.28)',
    tintHex: '#ec4899',
    tintOpacity: 0.07,
  },
  {
    id: 'noir',
    label: 'Noir B&W',
    cssFilter: 'grayscale(1) contrast(1.22)',
    tintHex: '#0f172a',
    tintOpacity: 0.06,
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

export interface BeatPulseState {
  pulse: number; // 0..1 sharp kick envelope
  zKick: number; // multiplier addition for zSpread
  lightBoost: number; // multiplier addition for point lights
  scaleKick: number; // subtle ring/halo bump
}

/**
 * Deterministic BPM beat pulse envelope (sharp attack, smooth exponential decay)
 * for AMV drop syncing without requiring microphone/audio permissions.
 */
export function evaluateBeatPulse(elapsedSec: number, bpm: number, enabled: boolean): BeatPulseState {
  if (!enabled || bpm <= 0) {
    return { pulse: 0, zKick: 0, lightBoost: 0, scaleKick: 0 };
  }
  const safeBpm = Math.max(60, Math.min(200, bpm));
  const beatsPerSec = safeBpm / 60;
  const phase = ((elapsedSec * beatsPerSec) % 1 + 1) % 1;
  const pulse = Math.pow(Math.max(0, 1 - phase), 3.4);
  return {
    pulse,
    zKick: pulse * 0.42,
    lightBoost: pulse * 0.65,
    scaleKick: pulse * 0.08,
  };
}

export interface IdleMotionOffset {
  dx: number;
  dy: number;
  dz: number;
  rz: number;
}

/**
 * Computes subtle anatomical idle breathing/floating/sway offsets per 80-layer slice.
 */
export function computeLayerIdleMotionOffset(
  group: GroupId,
  elapsedSec: number,
  index: number,
  mode: IdleMotionId
): IdleMotionOffset {
  if (mode === 'none') {
    return { dx: 0, dy: 0, dz: 0, rz: 0 };
  }
  const phase = elapsedSec * (mode === 'breathe' ? 2.1 : mode === 'float' ? 1.45 : 1.7);

  if (mode === 'breathe') {
    // Upper torso/head/bangs rise gently; feet stay planted
    const weight =
      group === 'G' ? 0.0 : group === 'E' ? 0.45 : group === 'F' ? 0.65 : group === 'C' ? 0.85 : group === 'B' ? 0.9 : 1.0;
    const wave = Math.sin(phase - (index % 5) * 0.12);
    return {
      dx: 0,
      dy: wave * 0.028 * weight,
      dz: wave * 0.024 * weight,
      rz: 0,
    };
  }

  if (mode === 'float') {
    const wave = Math.sin(phase + (group === 'A' || group === 'D' ? 0.55 : 0));
    return {
      dx: Math.sin(phase * 0.7) * 0.03,
      dy: wave * 0.085 + (group === 'A' || group === 'D' ? Math.sin(phase * 1.4 + index * 0.15) * 0.015 : 0),
      dz: Math.cos(phase * 0.8) * 0.03,
      rz: Math.sin(phase * 0.6) * 0.025,
    };
  }

  // 'sway': gentle breeze across hair & arms
  const swayWeight =
    group === 'D' ? 1.0 : group === 'A' ? 0.95 : group === 'F' ? 0.55 : group === 'G' ? 0.0 : 0.3;
  return {
    dx: Math.sin(phase + index * 0.08) * 0.042 * swayWeight,
    dy: Math.abs(Math.sin(phase * 0.5)) * 0.012 * swayWeight,
    dz: Math.cos(phase + index * 0.1) * 0.028 * swayWeight,
    rz: Math.sin(phase * 0.9) * 0.04 * swayWeight,
  };
}

/**
 * Computes horizontal deck-of-cards fan offset (X and Z arch) for inspecting 80 sliced layers.
 */
export function computeLayerFanSpreadOffset(
  index: number,
  total: number,
  fanAmount: number
): { dx: number; dz: number; ry: number } {
  const f = Math.max(0, Math.min(2, fanAmount));
  if (f <= 0.001 || total <= 1) {
    return { dx: 0, dz: 0, ry: 0 };
  }
  const t = index / (total - 1) - 0.5; // -0.5..0.5
  return {
    dx: t * 3.1 * f,
    dz: (0.25 - t * t) * 0.8 * f,
    ry: -t * 0.42 * f,
  };
}
