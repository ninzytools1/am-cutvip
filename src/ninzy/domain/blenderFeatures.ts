import type { NinzyEasing } from './types';

export type NinzyMaterialPresetId =
  | 'standard'
  | 'glass'
  | 'toon'
  | 'liquid_neon'
  | 'emissive_glow'
  | 'brushed_gold'
  | 'obsidian'
  | 'chrome';

export interface NinzyMaterialPresetDef {
  id: NinzyMaterialPresetId;
  label: string;
  color: string;
  metalness: number;
  roughness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
  transmission?: number;
  isToon?: boolean;
}

export const BLENDER_MATERIAL_PRESETS: NinzyMaterialPresetDef[] = [
  {
    id: 'standard',
    label: 'Standar',
    color: '#8B5CF6',
    metalness: 0.28,
    roughness: 0.35,
    emissive: '#000000',
    emissiveIntensity: 0,
    opacity: 1,
  },
  {
    id: 'glass',
    label: 'Kaca',
    color: '#BAE6FD',
    metalness: 0.08,
    roughness: 0.06,
    emissive: '#0C4A6E',
    emissiveIntensity: 0.14,
    opacity: 0.38,
    transmission: 0.92,
  },
  {
    id: 'toon',
    label: 'Toon/Anime',
    color: '#C084FC',
    metalness: 0.0,
    roughness: 0.9,
    emissive: '#3B0764',
    emissiveIntensity: 0.22,
    opacity: 1,
    isToon: true,
  },
  {
    id: 'liquid_neon',
    label: 'Neon Cair',
    color: '#06B6D4',
    metalness: 0.85,
    roughness: 0.12,
    emissive: '#0891B2',
    emissiveIntensity: 0.95,
    opacity: 1,
  },
  {
    id: 'emissive_glow',
    label: 'Emisif Glow',
    color: '#E879F9',
    metalness: 0.1,
    roughness: 0.25,
    emissive: '#C026D3',
    emissiveIntensity: 1.15,
    opacity: 1,
  },
  {
    id: 'brushed_gold',
    label: 'Brushed Gold',
    color: '#FBBF24',
    metalness: 0.96,
    roughness: 0.26,
    emissive: '#78350F',
    emissiveIntensity: 0.1,
    opacity: 1,
  },
  {
    id: 'obsidian',
    label: 'Obsidian',
    color: '#0F172A',
    metalness: 0.72,
    roughness: 0.1,
    emissive: '#1E1B4B',
    emissiveIntensity: 0.15,
    opacity: 1,
  },
  {
    id: 'chrome',
    label: 'Krom',
    color: '#E2E8F0',
    metalness: 1.0,
    roughness: 0.05,
    emissive: '#1E293B',
    emissiveIntensity: 0.08,
    opacity: 1,
  },
];

export type NinzyScatterShape = 'cube' | 'octa' | 'sphere' | 'star';

export const SCATTER_SHAPES: Array<{ id: NinzyScatterShape; label: string }> = [
  { id: 'octa', label: 'Prisma' },
  { id: 'star', label: 'Bintang' },
  { id: 'cube', label: 'Kubus' },
  { id: 'sphere', label: 'Bola' },
];

export const COLLECTION_OPTIONS: string[] = ['Utama', 'Efek', 'Rig', 'Latar'];

export const FOCAL_LENGTH_PRESETS: Array<{ mm: number; label: string }> = [
  { mm: 16, label: '16mm' },
  { mm: 24, label: '24mm' },
  { mm: 35, label: '35mm' },
  { mm: 50, label: '50mm' },
  { mm: 85, label: '85mm' },
  { mm: 135, label: '135mm' },
];

/**
 * Convert full-frame 35mm lens focal length (sensor height 24mm) to vertical FOV in degrees.
 */
export function focalLengthToFovDeg(focalMm: number): number {
  const safeMm = Math.max(10, Math.min(200, focalMm || 35));
  const sensorHeightMm = 24;
  const fovRad = 2 * Math.atan(sensorHeightMm / (2 * safeMm));
  return Number(((fovRad * 180) / Math.PI).toFixed(2));
}

export interface FCurvePresetInfo {
  id: NinzyEasing;
  label: string;
  blenderInterp: 'LINEAR' | 'BEZIER' | 'BACK' | 'BOUNCE' | 'EXPO';
}

export const FCURVE_PRESETS: FCurvePresetInfo[] = [
  { id: 'linear', label: 'Linear', blenderInterp: 'LINEAR' },
  { id: 'easeInOut', label: 'Ease', blenderInterp: 'BEZIER' },
  { id: 'easeIn', label: 'Ease In', blenderInterp: 'BEZIER' },
  { id: 'easeOut', label: 'Ease Out', blenderInterp: 'BEZIER' },
  { id: 'overshoot', label: 'Overshoot', blenderInterp: 'BACK' },
  { id: 'bounce', label: 'Bounce', blenderInterp: 'BOUNCE' },
  { id: 'snap', label: 'Snap', blenderInterp: 'EXPO' },
];

/**
 * Pure vertex deformation math matching Blender's Simple Deform modifier (Twist, Bend, Taper)
 * around the local Y axis (normalized height assumed roughly -0.6..+0.6).
 */
export function applySimpleDeformToCoords(
  bx: number,
  by: number,
  bz: number,
  twistDeg: number,
  bendDeg: number,
  taper: number
): [number, number, number] {
  let x = bx;
  let y = by;
  let z = bz;

  // 1. Taper: widen top or narrow top along Y
  if (Math.abs(taper) > 0.001) {
    const k = Math.max(0.15, 1 + y * taper * 1.15);
    x *= k;
    z *= k;
  }

  // 2. Twist around Y axis
  if (Math.abs(twistDeg) > 0.1) {
    const angle = (twistDeg * Math.PI) / 180 * y;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const nx = x * c - z * s;
    const nz = x * s + z * c;
    x = nx;
    z = nz;
  }

  // 3. Bend along X relative to Y height (preserves vertical height)
  if (Math.abs(bendDeg) > 0.1) {
    const theta = (bendDeg * Math.PI) / 180;
    const ang = y * theta;
    const curve = (1 - Math.cos(ang)) / theta;
    const nx = x + curve * 1.15;
    if (Number.isFinite(nx)) {
      x = nx;
    }
  }

  return [x, y, z];
}

/** Generate an SVG path string inside a 120×56 viewBox visualizing the given F-Curve easing. */
export function buildFCurveSvgPath(
  easing: NinzyEasing,
  evalFn: (t: number, e: NinzyEasing) => number,
  width = 120,
  height = 56,
  pad = 8
): string {
  const steps = 28;
  const pts: string[] = [];
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const val = evalFn(t, easing);
    // Clamp visual overshoot slightly so it stays inside the frame nicely
    const v = Math.max(-0.22, Math.min(1.22, val));
    const px = pad + t * innerW;
    const py = height - pad - v * innerH;
    pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
  }
  return pts.join(' ');
}
