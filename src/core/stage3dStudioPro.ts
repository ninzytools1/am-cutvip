import type { GroupId } from './types';

// ---------------------------------------------------------------------------
// 1. Multi-Shot Keyframe Camera Timeline (Feature #1)
// ---------------------------------------------------------------------------

export type CameraEaseId = 'linear' | 'easeInOut' | 'whip' | 'bounce';

export interface CameraShotKeyframe {
  id: string;
  label: string;
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fovDeg: number;
  charOffsetX: number;
  charOffsetY: number;
  charOffsetZ: number;
  ease: CameraEaseId;
}

export interface InterpolatedShotState {
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fovDeg: number;
  charOffsetX: number;
  charOffsetY: number;
  charOffsetZ: number;
}

export function applyCameraEase(t: number, ease: CameraEaseId): number {
  const u = Math.max(0, Math.min(1, t));
  if (ease === 'linear') return u;
  if (ease === 'easeInOut') {
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  }
  if (ease === 'whip') {
    // Punchy AMV snap in the middle of the cut
    return u < 0.5 ? 16 * Math.pow(u, 5) : 1 - Math.pow(-2 * u + 2, 5) / 2;
  }
  // bounce
  const n1 = 7.5625;
  const d1 = 2.75;
  if (u < 1 / d1) return n1 * u * u;
  if (u < 2 / d1) {
    const x = u - 1.5 / d1;
    return n1 * x * x + 0.75;
  }
  if (u < 2.5 / d1) {
    const x = u - 2.25 / d1;
    return n1 * x * x + 0.9375;
  }
  const x = u - 2.625 / d1;
  return n1 * x * x + 0.984375;
}

export function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function evaluateMultiShotTimeline(
  shots: CameraShotKeyframe[],
  progress: number
): InterpolatedShotState | null {
  if (!shots || shots.length === 0) return null;
  if (shots.length === 1) {
    const s = shots[0];
    return {
      posX: s.posX,
      posY: s.posY,
      posZ: s.posZ,
      lookX: s.lookX,
      lookY: s.lookY,
      lookZ: s.lookZ,
      fovDeg: s.fovDeg,
      charOffsetX: s.charOffsetX,
      charOffsetY: s.charOffsetY,
      charOffsetZ: s.charOffsetZ,
    };
  }

  const u = Math.max(0, Math.min(1, progress));
  const segCount = shots.length - 1;
  const scaled = u * segCount;
  const idx = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - idx;
  const a = shots[idx];
  const b = shots[idx + 1];
  const e = applyCameraEase(localT, b.ease);

  return {
    posX: lerpNum(a.posX, b.posX, e),
    posY: lerpNum(a.posY, b.posY, e),
    posZ: lerpNum(a.posZ, b.posZ, e),
    lookX: lerpNum(a.lookX, b.lookX, e),
    lookY: lerpNum(a.lookY, b.lookY, e),
    lookZ: lerpNum(a.lookZ, b.lookZ, e),
    fovDeg: lerpNum(a.fovDeg, b.fovDeg, e),
    charOffsetX: lerpNum(a.charOffsetX, b.charOffsetX, e),
    charOffsetY: lerpNum(a.charOffsetY, b.charOffsetY, e),
    charOffsetZ: lerpNum(a.charOffsetZ, b.charOffsetZ, e),
  };
}

export interface MultiShotXmlOptions {
  durationMs: number;
  fps?: number;
  sceneWidth: number;
  sceneHeight: number;
  sampleFps?: number;
  titleLabel?: string;
}

export function generateMultiShotAlightMotionXML(
  shots: CameraShotKeyframe[],
  options: MultiShotXmlOptions
): { xml: string; keyframeCount: number } {
  const durationMs = Math.max(500, Math.round(options.durationMs));
  const fps = Math.max(24, Math.round(options.fps ?? 60));
  const sampleFps = Math.max(8, Math.min(60, Math.round(options.sampleFps ?? 24)));
  const w = Math.max(320, Math.round(options.sceneWidth));
  const h = Math.max(320, Math.round(options.sceneHeight));
  const cx = w * 0.5;
  const cy = h * 0.5;
  const label = (options.titleLabel ?? '3D_MultiShot_Cam').replace(/['"<>&]/g, '');

  const totalSamples = Math.max(2, Math.round((durationMs / 1000) * sampleFps));
  const locKfs: string[] = [];
  const scaleKfs: string[] = [];
  const rotKfs: string[] = [];

  for (let i = 0; i <= totalSamples; i++) {
    const t = i / totalSamples;
    const state = evaluateMultiShotTimeline(shots, t);
    if (!state) continue;

    // Project 3D camera offsets into AM 2D Null rig space
    const dx = (state.lookX - state.posX) * (w * 0.14);
    const dy = (state.posY - state.lookY) * (h * 0.16);
    const dist = Math.max(0.8, Math.hypot(state.posX - state.lookX, state.posY - state.lookY, state.posZ - state.lookZ));
    const zoom = Math.max(0.35, Math.min(3.5, 4.95 / dist));
    const rotDeg = Math.max(-35, Math.min(35, (state.posX - state.lookX) * -4.2));

    const tAttr = t.toFixed(4);
    locKfs.push(`        <kf t='${tAttr}' v='${(cx + dx).toFixed(2)},${(cy + dy).toFixed(2)},0.00' />`);
    scaleKfs.push(`        <kf t='${tAttr}' v='${zoom.toFixed(4)},${zoom.toFixed(4)}' />`);
    rotKfs.push(`        <kf t='${tAttr}' v='${rotDeg.toFixed(3)}' />`);
  }

  const xml = `<?xml version='1.0' encoding='UTF-8' ?>
<scene title='${label}' width='${w}' height='${h}' exportWidth='${w}' exportHeight='${h}' precompose='dynamicResolution' bgcolor='#ff000000' totalTime='${durationMs}' fps='${fps}' amver='594' ffver='105' am='com.alightcreative.motion/4.2.0' amplatform='android'>
  <nullobj id='9101' label='${label}' startTime='0' endTime='${durationMs}'>
    <transform>
      <location>
${locKfs.join('\n')}
      </location>
      <scale>
${scaleKfs.join('\n')}
      </scale>
      <rotation>
${rotKfs.join('\n')}
      </rotation>
    </transform>
  </nullobj>
</scene>`;

  return { xml, keyframeCount: totalSamples + 1 };
}

// ---------------------------------------------------------------------------
// 2. Audio Visualizer 3D Math (Feature #2)
// ---------------------------------------------------------------------------

export interface AudioEnergySample {
  bass: number; // 0..1
  mid: number; // 0..1
  treble: number; // 0..1
  overall: number; // 0..1
  beatHit: boolean;
  playing: boolean;
}

export interface AudioModulationResult {
  scaleKick: number;
  lightBoost: number;
  shakeBoost: number;
  ringPulse: number;
}

export function createSilentAudioEnergy(): AudioEnergySample {
  return { bass: 0, mid: 0, treble: 0, overall: 0, beatHit: false, playing: false };
}

export function computeAudioBandsFromSpectrum(
  bins: ArrayLike<number>,
  sampleRate = 44100,
  fftSize = 256
): Omit<AudioEnergySample, 'beatHit' | 'playing'> {
  const n = bins.length;
  if (n === 0) return { bass: 0, mid: 0, treble: 0, overall: 0 };

  const nyquist = sampleRate * 0.5;
  const binHz = nyquist / Math.max(1, n);
  let bassSum = 0;
  let bassCount = 0;
  let midSum = 0;
  let midCount = 0;
  let trebSum = 0;
  let trebCount = 0;

  for (let i = 0; i < n; i++) {
    const freq = i * binHz;
    const v = Math.max(0, Math.min(1, bins[i] / 255));
    if (freq < 220) {
      bassSum += v;
      bassCount++;
    } else if (freq < 2400) {
      midSum += v;
      midCount++;
    } else if (freq <= Math.max(2400, fftSize > 0 ? nyquist : 12000)) {
      trebSum += v;
      trebCount++;
    }
  }

  const bass = bassCount > 0 ? bassSum / bassCount : 0;
  const mid = midCount > 0 ? midSum / midCount : 0;
  const treble = trebCount > 0 ? trebSum / trebCount : 0;
  const overall = bass * 0.5 + mid * 0.35 + treble * 0.15;

  return {
    bass: Number(bass.toFixed(4)),
    mid: Number(mid.toFixed(4)),
    treble: Number(treble.toFixed(4)),
    overall: Number(overall.toFixed(4)),
  };
}

export function mapAudioToStageModulation(
  energy: AudioEnergySample,
  sensitivity: number
): AudioModulationResult {
  if (!energy.playing) {
    return { scaleKick: 0, lightBoost: 0, shakeBoost: 0, ringPulse: 0 };
  }
  const s = Math.max(0.2, Math.min(2.5, sensitivity));
  const b = Math.min(1, energy.bass * s);
  const m = Math.min(1, energy.mid * s);
  const t = Math.min(1, energy.treble * s);

  return {
    scaleKick: b * 0.09 + (energy.beatHit ? 0.035 : 0),
    lightBoost: (b * 0.65 + t * 0.35) * 1.15,
    shakeBoost: energy.beatHit ? b * 0.045 : b * 0.015,
    ringPulse: b * 0.22 + m * 0.08,
  };
}

// ---------------------------------------------------------------------------
// 3. Per-Group 3D Layer Pose & Rig Manipulation (Feature #4)
// ---------------------------------------------------------------------------

export interface GroupPoseValues {
  rx: number; // degrees (-45..45)
  ry: number; // degrees (-60..60)
  rz: number; // degrees (-45..45)
  zOffset: number; // world units (-0.8..0.8)
}

export type GroupPoseMap = Record<GroupId, GroupPoseValues>;

export const ANATOMICAL_GROUP_META: Array<{ id: GroupId; label: string; short: string }> = [
  { id: 'A', label: 'A · Poni / Mahkota', short: 'Poni' },
  { id: 'B', label: 'B · Mata / Ekspresi', short: 'Mata' },
  { id: 'C', label: 'C · Kepala / Wajah', short: 'Wajah' },
  { id: 'D', label: 'D · Rambut Belakang', short: 'R.Blkg' },
  { id: 'E', label: 'E · Torso / Baju', short: 'Torso' },
  { id: 'F', label: 'F · Lengan / Tangan', short: 'Tangan' },
  { id: 'G', label: 'G · Kaki / Sepatu', short: 'Kaki' },
];

export function createNeutralPoseMap(): GroupPoseMap {
  return {
    A: { rx: 0, ry: 0, rz: 0, zOffset: 0 },
    B: { rx: 0, ry: 0, rz: 0, zOffset: 0 },
    C: { rx: 0, ry: 0, rz: 0, zOffset: 0 },
    D: { rx: 0, ry: 0, rz: 0, zOffset: 0 },
    E: { rx: 0, ry: 0, rz: 0, zOffset: 0 },
    F: { rx: 0, ry: 0, rz: 0, zOffset: 0 },
    G: { rx: 0, ry: 0, rz: 0, zOffset: 0 },
  };
}

export type PosePresetId = 'neutral' | 'look_right' | 'dynamic_lean' | 'hero_float' | 'action_tilt';

export interface PosePresetInfo {
  id: PosePresetId;
  label: string;
  map: GroupPoseMap;
}

export const POSE_PRESETS: PosePresetInfo[] = [
  {
    id: 'neutral',
    label: 'Netral',
    map: createNeutralPoseMap(),
  },
  {
    id: 'look_right',
    label: 'Menoleh',
    map: {
      A: { rx: -4, ry: 22, rz: -5, zOffset: 0.04 },
      B: { rx: -4, ry: 22, rz: -5, zOffset: 0.02 },
      C: { rx: -4, ry: 20, rz: -4, zOffset: 0 },
      D: { rx: 4, ry: -12, rz: 4, zOffset: -0.06 },
      E: { rx: 0, ry: 6, rz: -2, zOffset: 0 },
      F: { rx: 6, ry: 10, rz: 5, zOffset: 0.04 },
      G: { rx: 0, ry: -4, rz: 2, zOffset: 0 },
    },
  },
  {
    id: 'dynamic_lean',
    label: 'Lean',
    map: {
      A: { rx: 10, ry: -12, rz: 9, zOffset: 0.06 },
      B: { rx: 10, ry: -12, rz: 9, zOffset: 0.04 },
      C: { rx: 8, ry: -10, rz: 8, zOffset: 0.02 },
      D: { rx: -8, ry: 16, rz: -10, zOffset: -0.1 },
      E: { rx: 6, ry: -6, rz: 7, zOffset: 0 },
      F: { rx: -10, ry: 14, rz: -12, zOffset: 0.1 },
      G: { rx: -6, ry: 6, rz: -4, zOffset: -0.04 },
    },
  },
  {
    id: 'hero_float',
    label: 'Hero',
    map: {
      A: { rx: -10, ry: 0, rz: -3, zOffset: 0.05 },
      B: { rx: -10, ry: 0, rz: -3, zOffset: 0.03 },
      C: { rx: -8, ry: 0, rz: -2, zOffset: 0.01 },
      D: { rx: 18, ry: 0, rz: 6, zOffset: -0.14 },
      E: { rx: -5, ry: 0, rz: -2, zOffset: 0 },
      F: { rx: -14, ry: 12, rz: -8, zOffset: 0.12 },
      G: { rx: 14, ry: 0, rz: 6, zOffset: -0.08 },
    },
  },
  {
    id: 'action_tilt',
    label: 'Action',
    map: {
      A: { rx: 6, ry: 16, rz: -12, zOffset: 0.08 },
      B: { rx: 6, ry: 16, rz: -12, zOffset: 0.05 },
      C: { rx: 5, ry: 14, rz: -10, zOffset: 0.03 },
      D: { rx: -12, ry: -18, rz: 14, zOffset: -0.12 },
      E: { rx: 4, ry: -10, rz: -8, zOffset: 0 },
      F: { rx: -16, ry: -18, rz: 16, zOffset: 0.14 },
      G: { rx: 8, ry: 12, rz: -6, zOffset: -0.05 },
    },
  },
];

// ---------------------------------------------------------------------------
// 4. WebM Export Backdrop Modes (Feature #6)
// ---------------------------------------------------------------------------

export type VideoBackdropMode = 'stage' | 'green' | 'blue' | 'alpha';

export interface BackdropClearParams {
  hex: string;
  alpha: number;
  hideStage: boolean;
}

export function getBackdropClearParams(mode: VideoBackdropMode): BackdropClearParams {
  if (mode === 'green') return { hex: '#00ff00', alpha: 1, hideStage: true };
  if (mode === 'blue') return { hex: '#0000ff', alpha: 1, hideStage: true };
  if (mode === 'alpha') return { hex: '#000000', alpha: 0, hideStage: true };
  return { hex: '#07080d', alpha: 1, hideStage: false };
}

// ---------------------------------------------------------------------------
// 5. Post-FX Anime (Bloom Glow, Vignette & RGB Glitch Scanline) (Feature #7)
// ---------------------------------------------------------------------------

export interface PostFxConfig {
  bloomEnabled: boolean;
  bloomStrength: number; // 0..1.5
  vignetteStrength: number; // 0..1
  glitchEnabled: boolean;
  glitchIntensity: number; // 0..1
  scanlinesEnabled: boolean;
}

export function createDefaultPostFxConfig(): PostFxConfig {
  return {
    bloomEnabled: false,
    bloomStrength: 0.65,
    vignetteStrength: 0.25,
    glitchEnabled: false,
    glitchIntensity: 0.5,
    scanlinesEnabled: false,
  };
}

export function buildPostFxCssFilter(
  gradeFilter: string,
  fx: PostFxConfig,
  glitchPulse = 0
): string {
  const parts: string[] = [];
  if (gradeFilter && gradeFilter !== 'none') {
    parts.push(gradeFilter);
  }
  if (fx.bloomEnabled && fx.bloomStrength > 0) {
    const b = 1 + fx.bloomStrength * 0.14;
    const c = 1 + fx.bloomStrength * 0.12;
    const s = 1 + fx.bloomStrength * 0.18;
    parts.push(`brightness(${b.toFixed(3)}) contrast(${c.toFixed(3)}) saturate(${s.toFixed(3)})`);
  }
  if (fx.glitchEnabled && glitchPulse > 0.2) {
    const hue = Math.round(fx.glitchIntensity * glitchPulse * 18);
    parts.push(`hue-rotate(${hue}deg)`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

// ---------------------------------------------------------------------------
// 6. Custom Curved Backdrop Skybox / Photo (Feature #8)
// ---------------------------------------------------------------------------

export interface CustomBackdropConfig {
  enabled: boolean;
  imageDataUrl: string | null;
  fileName: string | null;
  curveDeg: number; // 0..160
  distance: number; // 2.5..8
  scale: number; // 0.6..2.4
  opacity: number; // 0.1..1
  heightOffset: number; // -1.5..2
}

export function createDefaultCustomBackdropConfig(): CustomBackdropConfig {
  return {
    enabled: false,
    imageDataUrl: null,
    fileName: null,
    curveDeg: 75,
    distance: 4.8,
    scale: 1.15,
    opacity: 0.92,
    heightOffset: 0.2,
  };
}

export interface CurvedScreenParams {
  isFlat: boolean;
  width: number;
  height: number;
  radius: number;
  thetaLength: number;
  thetaStart: number;
  posZ: number;
}

export function computeCurvedScreenParams(
  curveDeg: number,
  distance: number,
  scale: number,
  imageAspect = 16 / 9
): CurvedScreenParams {
  const clampedCurve = Math.max(0, Math.min(160, curveDeg));
  const dist = Math.max(2.0, Math.min(10, distance));
  const sc = Math.max(0.5, Math.min(3, scale));
  const aspect = Math.max(0.4, Math.min(3.5, imageAspect));

  const height = 3.8 * sc;
  const width = height * aspect;

  if (clampedCurve < 5) {
    return {
      isFlat: true,
      width,
      height,
      radius: 0,
      thetaLength: 0,
      thetaStart: 0,
      posZ: -dist,
    };
  }

  const thetaLength = (clampedCurve * Math.PI) / 180;
  const radius = Math.max(2.2, width / thetaLength);
  return {
    isFlat: false,
    width,
    height,
    radius,
    thetaLength,
    // Orient inner arc facing camera at +Z
    thetaStart: Math.PI - thetaLength * 0.5,
    posZ: radius - dist,
  };
}
