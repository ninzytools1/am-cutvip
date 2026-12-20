import type { NinzyCameraRigSettings, Vec3 } from './types';

export interface CameraRigPresetInfo {
  id: NinzyCameraRigSettings['mode'];
  label: string;
  shortDesc: string;
}

export const CAMERA_RIG_PRESETS: CameraRigPresetInfo[] = [
  { id: 'free', label: 'Bebas (Orbit Manual)', shortDesc: 'Geser & zoom kamera secara manual.' },
  { id: 'orbit', label: 'Orbit 360°', shortDesc: 'Putar mengelilingi objek secara halus.' },
  { id: 'dolly_in', label: 'Dolly In (Zoom Masuk)', shortDesc: 'Maju perlahan mendekati fokus.' },
  { id: 'dolly_out', label: 'Dolly Out (Tarik Mundur)', shortDesc: 'Mundur untuk menampilkan seluruh scene.' },
  { id: 'pan_lr', label: 'Pan Kiri → Kanan', shortDesc: 'Geser sinematik melintasi depan scene.' },
  { id: 'crane_up', label: 'Crane Naik', shortDesc: 'Naik dari sudut rendah ke atas.' },
  { id: 'arc_cinematic', label: 'Arc Sinematik', shortDesc: 'Lintasan melengkung dengan tilt halus.' },
  { id: 'handheld', label: 'Handheld / Getar', shortDesc: 'Gerakan kamera tangan alami & dinamis.' },
  { id: 'follow_target', label: 'Ikuti Objek', shortDesc: 'Mengikuti posisi objek target.' },
];

export const DEFAULT_CAMERA_RIG: NinzyCameraRigSettings = {
  mode: 'free',
  speed: 1,
  radius: 7.5,
  height: 3.8,
  shake: 0,
  fov: 45,
  targetNodeId: null,
};

export interface EvaluatedCameraPose {
  position: Vec3;
  lookAt: Vec3;
  fov: number;
  rollDeg: number;
}

/** Deterministic camera motion evaluation for both real-time preview and offline video export. */
export function evaluateCameraRig(
  rig: NinzyCameraRigSettings,
  frame: number,
  durationFrames: number,
  targetPos: Vec3 = { x: 0, y: 1.0, z: 0 }
): EvaluatedCameraPose | null {
  if (rig.mode === 'free') return null;

  const dur = Math.max(1, durationFrames);
  const baseT = (frame % (dur + 1)) / dur;
  const phase = baseT * Math.PI * 2 * Math.max(0.1, rig.speed);
  const clampedProgress = Math.min(1, Math.max(0, baseT * Math.max(0.1, rig.speed)));
  const ease = clampedProgress < 0.5
    ? 4 * clampedProgress * clampedProgress * clampedProgress
    : 1 - Math.pow(-2 * clampedProgress + 2, 3) / 2;

  const radius = Math.max(2, Math.min(20, rig.radius));
  const height = Math.max(0.4, Math.min(14, rig.height));
  const fov = Math.max(20, Math.min(95, rig.fov));
  const lookAt: Vec3 = { x: targetPos.x, y: targetPos.y, z: targetPos.z };

  let pos: Vec3 = { x: targetPos.x, y: height, z: targetPos.z + radius };
  let rollDeg = 0;

  switch (rig.mode) {
    case 'orbit': {
      const angle = phase + 0.65;
      pos = {
        x: targetPos.x + Math.sin(angle) * radius,
        y: height + Math.sin(phase * 2) * 0.25,
        z: targetPos.z + Math.cos(angle) * radius,
      };
      break;
    }
    case 'dolly_in': {
      const dist = radius * 1.45 - ease * (radius * 0.95);
      pos = {
        x: targetPos.x + Math.sin(0.38) * dist,
        y: height * (1 - ease * 0.28),
        z: targetPos.z + Math.cos(0.38) * dist,
      };
      break;
    }
    case 'dolly_out': {
      const dist = Math.max(2.2, radius * 0.5) + ease * (radius * 0.95);
      pos = {
        x: targetPos.x + Math.sin(0.35) * dist,
        y: height * 0.72 + ease * (height * 0.45),
        z: targetPos.z + Math.cos(0.35) * dist,
      };
      break;
    }
    case 'pan_lr': {
      const sweep = (ease - 0.5) * radius * 1.6;
      pos = {
        x: targetPos.x + sweep,
        y: height,
        z: targetPos.z + radius * 0.92,
      };
      break;
    }
    case 'crane_up': {
      const elev = 0.8 + ease * (height * 1.35);
      const pull = radius * (0.85 + ease * 0.3);
      pos = {
        x: targetPos.x + Math.sin(ease * 0.6) * pull * 0.35,
        y: elev,
        z: targetPos.z + pull,
      };
      break;
    }
    case 'arc_cinematic': {
      const arcAngle = -0.95 + ease * 1.9;
      const dist = radius * (1.08 - Math.sin(ease * Math.PI) * 0.28);
      pos = {
        x: targetPos.x + Math.sin(arcAngle) * dist,
        y: height * 0.75 + Math.sin(ease * Math.PI) * (height * 0.45),
        z: targetPos.z + Math.cos(arcAngle) * dist,
      };
      rollDeg = Math.sin(ease * Math.PI * 2) * 5.5;
      break;
    }
    case 'handheld': {
      const t = frame * 0.14 * Math.max(0.2, rig.speed);
      pos = {
        x: targetPos.x + Math.sin(0.55) * radius + Math.sin(t * 1.3) * 0.28 + Math.cos(t * 2.7) * 0.08,
        y: height + Math.sin(t * 1.9) * 0.16 + Math.cos(t * 3.1) * 0.05,
        z: targetPos.z + Math.cos(0.55) * radius + Math.cos(t * 1.1) * 0.22,
      };
      rollDeg = Math.sin(t * 1.7) * 2.4;
      break;
    }
    case 'follow_target': {
      pos = {
        x: targetPos.x + radius * 0.55,
        y: targetPos.y + height * 0.65,
        z: targetPos.z + radius * 0.85,
      };
      break;
    }
  }

  // Optional additive handheld shake layered on top of any camera motion
  if (rig.shake > 0.001) {
    const s = Math.min(1, Math.max(0, rig.shake));
    const st = frame * 0.42;
    pos.x += (Math.sin(st * 1.7) * 0.18 + Math.cos(st * 3.9) * 0.07) * s;
    pos.y += (Math.cos(st * 2.3) * 0.14 + Math.sin(st * 4.5) * 0.05) * s;
    pos.z += (Math.sin(st * 1.3) * 0.1 + Math.cos(st * 3.1) * 0.04) * s;
    rollDeg += Math.sin(st * 2.1) * 3.2 * s;
  }

  return { position: pos, lookAt, fov, rollDeg };
}
