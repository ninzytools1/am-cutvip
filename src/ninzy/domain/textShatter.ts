import type {
  NinzyText3DAnimMode,
  NinzyText3DMaterialPreset,
  NinzyText3DProps,
  NinzyText3DShatterStyle,
  Vec3,
} from './types';

export interface Text3DMaterialStyle {
  id: NinzyText3DMaterialPreset;
  label: string;
  color: string;
  metalness: number;
  roughness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
}

export const TEXT3D_MATERIAL_PRESETS: Text3DMaterialStyle[] = [
  {
    id: 'chrome',
    label: 'Krom',
    color: '#F1F5F9',
    metalness: 1.0,
    roughness: 0.08,
    emissive: '#1E293B',
    emissiveIntensity: 0.12,
    opacity: 1,
  },
  {
    id: 'gold',
    label: 'Emas',
    color: '#FBBF24',
    metalness: 0.96,
    roughness: 0.16,
    emissive: '#B45309',
    emissiveIntensity: 0.25,
    opacity: 1,
  },
  {
    id: 'neon_purple',
    label: 'Neon Ungu',
    color: '#A855F7',
    metalness: 0.35,
    roughness: 0.2,
    emissive: '#7E22CE',
    emissiveIntensity: 0.95,
    opacity: 1,
  },
  {
    id: 'neon_cyan',
    label: 'Neon Biru',
    color: '#06B6D4',
    metalness: 0.35,
    roughness: 0.2,
    emissive: '#0891B2',
    emissiveIntensity: 0.95,
    opacity: 1,
  },
  {
    id: 'crimson_fire',
    label: 'Api Bara',
    color: '#F97316',
    metalness: 0.45,
    roughness: 0.24,
    emissive: '#C2410C',
    emissiveIntensity: 0.92,
    opacity: 1,
  },
  {
    id: 'ice_crystal',
    label: 'Es Kristal',
    color: '#E0F2FE',
    metalness: 0.2,
    roughness: 0.06,
    emissive: '#38BDF8',
    emissiveIntensity: 0.35,
    opacity: 0.78,
  },
  {
    id: 'obsidian',
    label: 'Obsidian',
    color: '#18181B',
    metalness: 0.88,
    roughness: 0.2,
    emissive: '#6D28D9',
    emissiveIntensity: 0.42,
    opacity: 1,
  },
];

export const TEXT3D_SHATTER_STYLES: Array<{ id: NinzyText3DShatterStyle; label: string }> = [
  { id: 'explode', label: 'Ledakan Radial' },
  { id: 'vortex', label: 'Pusaran Vortex' },
  { id: 'drop', label: 'Runtuh Gravitasi' },
  { id: 'wave', label: 'Gelombang L→R' },
];

export const TEXT3D_ANIM_MODES: Array<{ id: NinzyText3DAnimMode; label: string }> = [
  { id: 'explode_reassemble', label: 'Meledak → Menyatu' },
  { id: 'reassemble_intro', label: 'Intro Pecah → Utuh' },
  { id: 'explode_hold', label: 'Utuh → Ledakan' },
  { id: 'manual', label: 'Manual (Slider)' },
];

export const DEFAULT_TEXT3D_PROPS: NinzyText3DProps = {
  text: 'NINZY',
  depth: 0.38,
  bevel: 0.04,
  letterSpacing: 0.14,
  materialPreset: 'chrome',
  shatterStyle: 'explode',
  animMode: 'explode_reassemble',
  shatterAmount: 0,
  force: 2.8,
  spin: 2.2,
};

export function getText3DMaterialStyle(preset: NinzyText3DMaterialPreset): Text3DMaterialStyle {
  return TEXT3D_MATERIAL_PRESETS.find((p) => p.id === preset) ?? TEXT3D_MATERIAL_PRESETS[0];
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/** Deterministic shatter factor (0 = solid intact text, 1 = fully exploded shards). */
export function evaluateTextShatterAmount(
  props: NinzyText3DProps,
  frame: number,
  durationFrames: number
): number {
  if (props.animMode === 'manual') {
    return Math.max(0, Math.min(1, props.shatterAmount));
  }
  const dur = Math.max(1, durationFrames);
  const t = Math.max(0, Math.min(1, (frame % (dur + 1)) / dur));

  switch (props.animMode) {
    case 'explode_reassemble': {
      // 0..0.15 hold intact, 0.15..0.46 explode, 0.46..0.58 float, 0.58..0.88 reassemble, 0.88..1 hold intact
      if (t < 0.15) return 0;
      if (t < 0.46) return easeOutCubic((t - 0.15) / 0.31);
      if (t < 0.58) return 1;
      if (t < 0.88) return 1 - easeInOutCubic((t - 0.58) / 0.3);
      return 0;
    }
    case 'reassemble_intro': {
      // Starts shattered, slams back into solid title by 70%
      if (t < 0.08) return 1;
      if (t < 0.68) return 1 - easeInOutCubic((t - 0.08) / 0.6);
      return 0;
    }
    case 'explode_hold': {
      // Intact until 20%, explodes out sharply by 75%
      if (t < 0.2) return 0;
      if (t < 0.75) return easeOutCubic((t - 0.2) / 0.55);
      return 1;
    }
    default:
      return Math.max(0, Math.min(1, props.shatterAmount));
  }
}

export interface ShardSeed {
  restCenter: Vec3;
  dir: Vec3;
  rotAxis: Vec3;
  rand: number; // 0..1 deterministic hash
  normX: number; // 0..1 left-to-right across full word
}

export interface ShardTransform {
  offset: Vec3;
  rotationRad: Vec3;
  scale: number;
}

/** Deterministic per-shard offset/rotation/scale math for shatter & reassemble. */
export function evaluateShardTransform(
  seed: ShardSeed,
  rawShatter: number,
  style: NinzyText3DShatterStyle,
  force: number,
  spin: number
): ShardTransform {
  const clamped = Math.max(0, Math.min(1, rawShatter));
  if (clamped <= 0.0005) {
    return {
      offset: { x: 0, y: 0, z: 0 },
      rotationRad: { x: 0, y: 0, z: 0 },
      scale: 1,
    };
  }

  let localT = clamped;
  if (style === 'wave') {
    const start = seed.normX * 0.42;
    localT = Math.max(0, Math.min(1, (clamped - start) / 0.58));
    localT = easeOutCubic(localT);
  }

  const speedMult = 0.65 + seed.rand * 0.95;
  const dist = force * speedMult * localT;

  let ox = seed.dir.x * dist;
  let oy = seed.dir.y * dist;
  let oz = seed.dir.z * dist;

  if (style === 'vortex') {
    const angle = localT * (2.6 + seed.rand * 2.2) * Math.PI;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const rx = seed.restCenter.x + seed.dir.x * dist * 0.7;
    const rz = seed.restCenter.z + seed.dir.z * dist * 0.9;
    ox = rx * ca - rz * sa - seed.restCenter.x;
    oz = rx * sa + rz * ca - seed.restCenter.z;
    oy = seed.dir.y * dist * 0.65 + Math.sin(localT * Math.PI) * (0.8 + seed.rand * 1.1);
  } else if (style === 'drop') {
    const delay = seed.rand * 0.25;
    const dt = Math.max(0, Math.min(1, (localT - delay) / Math.max(0.2, 1 - delay)));
    const gravity = dt * dt * force * 1.45;
    ox = seed.dir.x * dt * force * 0.42;
    oz = seed.dir.z * dt * force * 0.55;
    oy = seed.dir.y * dt * 0.5 - gravity;
  } else {
    // Radial explode with slight upward pop arc
    oy += Math.sin(localT * Math.PI) * (0.45 + seed.rand * 0.5);
  }

  const spinAmt = localT * spin * (1.2 + seed.rand * 1.8) * Math.PI * 0.5;
  const scale = 1 - localT * (0.12 + seed.rand * 0.16);

  return {
    offset: { x: ox, y: oy, z: oz },
    rotationRad: {
      x: seed.rotAxis.x * spinAmt,
      y: seed.rotAxis.y * spinAmt,
      z: seed.rotAxis.z * spinAmt,
    },
    scale: Math.max(0.45, scale),
  };
}
