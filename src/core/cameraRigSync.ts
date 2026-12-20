import type { CameraPresetId } from './depthStageMath';

export interface CameraKeyframeState {
  tMs: number;
  posX: number;
  posY: number;
  posZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  rollDeg: number;
  fovDeg: number;
}

export interface CameraRigOptions {
  preset: CameraPresetId;
  durationMs: number;
  orbitIntensity?: number; // 0.5..2.0
  baseDistance?: number; // default 3.8
  shakeAmount?: number; // 0..1
}

export interface ProjectedNullSample {
  tMs: number;
  amX: number;
  amY: number;
  scalePct: number;
  rotationDeg: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates a deterministic 3D camera pose at normalized time u in [0, 1].
 * Matches both the Three.js preview viewport and the exported Alight Motion Null Track.
 */
export function evaluateCameraRigAt(
  uRaw: number,
  options: CameraRigOptions
): CameraKeyframeState {
  const u = Math.max(0, Math.min(1, uRaw));
  const intensity = options.orbitIntensity ?? 1.0;
  const dist = options.baseDistance ?? 3.85;
  const shake = Math.max(0, Math.min(1, options.shakeAmount ?? 0));
  const tMs = Math.round(u * options.durationMs);

  let state: CameraKeyframeState;

  switch (options.preset) {
    case 'orbit360': {
      const ease = smoothstep(0, 1, u);
      const theta = ease * Math.PI * 2;
      state = {
        tMs,
        posX: Math.sin(theta) * dist,
        posY: 0.28 + Math.sin(theta * 2) * 0.22 * intensity,
        posZ: Math.cos(theta) * dist,
        lookX: 0,
        lookY: 0.08,
        lookZ: 0,
        rollDeg: Math.sin(theta) * 5.5 * intensity,
        fovDeg: 42,
      };
      break;
    }

    case 'crash_zoom': {
      const zCurve =
        u < 0.25
          ? dist + 0.65 * smoothstep(0, 0.25, u)
          : dist + 0.65 - (1.85 * intensity * 0.65 + 0.7) * Math.pow(smoothstep(0.25, 0.78, u), 0.75);
      const azimuth = Math.sin(u * Math.PI * 1.4) * 0.34 * intensity;
      state = {
        tMs,
        posX: Math.sin(azimuth) * Math.max(1.5, zCurve),
        posY: 0.18 + 0.22 * smoothstep(0.25, 0.8, u),
        posZ: Math.cos(azimuth) * Math.max(1.5, zCurve),
        lookX: 0,
        lookY: 0.15 + 0.18 * smoothstep(0.25, 0.8, u),
        lookZ: 0,
        rollDeg: -8.5 * intensity * Math.sin(smoothstep(0.2, 0.85, u) * Math.PI),
        fovDeg: 46 - 10 * smoothstep(0.25, 0.85, u),
      };
      break;
    }

    case 'whip_pan': {
      const swing = Math.sin((u - 0.5) * Math.PI) * 1.15 * intensity;
      state = {
        tMs,
        posX: Math.sin(swing) * dist,
        posY: 0.15 + Math.cos(u * Math.PI * 2) * 0.18,
        posZ: Math.cos(swing) * dist,
        lookX: Math.sin(swing) * -0.1,
        lookY: 0.08,
        lookZ: 0,
        rollDeg: Math.cos(u * Math.PI) * 11 * intensity,
        fovDeg: 45 + Math.sin(u * Math.PI) * 6,
      };
      break;
    }

    case 'dutch_drift': {
      const angle = (u - 0.5) * 0.75 * intensity;
      state = {
        tMs,
        posX: Math.sin(angle) * (dist * 0.92),
        posY: 0.05 + u * 0.35 * intensity,
        posZ: Math.cos(angle) * (dist * 0.92) - u * 0.45,
        lookX: 0,
        lookY: 0.12,
        lookZ: 0,
        rollDeg: (-12 + u * 24) * intensity,
        fovDeg: 40 + u * 4,
      };
      break;
    }

    case 'helix_rise': {
      // Rising corkscrew hero reveal from shoes up to eyes
      const ease = smoothstep(0, 1, u);
      const theta = ease * Math.PI * 2;
      const radius = dist * (0.98 - 0.24 * ease);
      state = {
        tMs,
        posX: Math.sin(theta) * radius * Math.min(1.3, intensity),
        posY: -0.95 + ease * 1.65,
        posZ: Math.cos(theta) * radius,
        lookX: 0,
        lookY: -0.35 + ease * 0.65,
        lookZ: 0,
        rollDeg: Math.sin(theta) * 6 * intensity,
        fovDeg: 46 - ease * 8,
      };
      break;
    }

    case 'figure_eight': {
      // Smooth infinity parallax loop keeping hero locked center
      const t = u * Math.PI * 2;
      state = {
        tMs,
        posX: Math.sin(t) * 1.85 * intensity,
        posY: 0.18 + Math.sin(t * 2) * 0.48 * intensity,
        posZ: dist - Math.cos(t * 2) * 0.35,
        lookX: 0,
        lookY: 0.1,
        lookZ: 0,
        rollDeg: Math.sin(t) * 4.5 * intensity,
        fovDeg: 42 + Math.cos(t * 2) * 2.5,
      };
      break;
    }

    case 'vertigo_dolly': {
      // Classic Hitchcock dolly-zoom: move closer while widening FOV (or vice versa)
      const wave = Math.sin(u * Math.PI);
      const z = dist + 0.9 - wave * 2.0 * Math.min(1.3, intensity);
      state = {
        tMs,
        posX: Math.sin(u * Math.PI * 2) * 0.22 * intensity,
        posY: 0.16 + wave * 0.12,
        posZ: Math.max(1.45, z),
        lookX: 0,
        lookY: 0.12,
        lookZ: 0,
        rollDeg: Math.sin(u * Math.PI * 2) * 3.5 * intensity,
        fovDeg: 32 + wave * 28,
      };
      break;
    }

    case 'manual':
    default:
      state = {
        tMs,
        posX: 0,
        posY: 0.22,
        posZ: dist,
        lookX: 0,
        lookY: 0.08,
        lookZ: 0,
        rollDeg: 0,
        fovDeg: 42,
      };
      break;
  }

  if (shake > 0.001) {
    const trauma = shake * shake;
    const f = u * 48;
    state.posX += Math.sin(f * 1.7 + 0.3) * 0.12 * trauma;
    state.posY += Math.cos(f * 2.3 + 1.1) * 0.1 * trauma;
    state.rollDeg += Math.sin(f * 3.1 + 0.7) * 4.2 * trauma;
  }

  return state;
}

/**
 * Projects a world origin anchor + reference offset into 2D Alight Motion Null coordinates
 * using standard right-handed LookAt + Perspective projection math (no Three.js runtime required).
 */
export function projectCameraStateToAlightMotionNull(
  cam: CameraKeyframeState,
  sceneWidth: number,
  sceneHeight: number,
  baseDistance = 3.85
): ProjectedNullSample {
  // Forward vector = normalize(look - pos)
  let fx = cam.lookX - cam.posX;
  let fy = cam.lookY - cam.posY;
  let fz = cam.lookZ - cam.posZ;
  const fLen = Math.hypot(fx, fy, fz) || 1;
  fx /= fLen;
  fy /= fLen;
  fz /= fLen;

  // World Up (0, 1, 0) rotated slightly if degenerate
  const upX = 0;
  const upY = 1;
  const upZ = 0;

  // Right = normalize(forward x worldUp)
  let rx = fy * upZ - fz * upY;
  let ry = fz * upX - fx * upZ;
  let rz = fx * upY - fy * upX;
  let rLen = Math.hypot(rx, ry, rz);
  if (rLen < 1e-5) {
    rx = 1;
    ry = 0;
    rz = 0;
    rLen = 1;
  } else {
    rx /= rLen;
    ry /= rLen;
    rz /= rLen;
  }

  // Camera True Up = right x forward
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  // Anchor at (0, 0.08, 0) — character torso/head center
  const ax = 0 - cam.posX;
  const ay = 0.08 - cam.posY;
  const az = 0 - cam.posZ;

  // Camera-space coordinates of anchor
  const cx = ax * rx + ay * ry + az * rz;
  const cy = ax * ux + ay * uy + az * uz;
  const cz = Math.max(0.25, ax * fx + ay * fy + az * fz); // depth in front of camera

  const fovRad = (cam.fovDeg * Math.PI) / 180;
  const focal = 0.5 / Math.tan(fovRad * 0.5);
  const aspect = sceneWidth / Math.max(1, sceneHeight);

  // NDC coordinates (-1..1) -> pixel coordinates
  const ndcX = (cx / (cz * aspect)) * focal * 2;
  const ndcY = (cy / cz) * focal * 2;

  // Also include horizon rotation + subtle perspective yaw parallax
  const amX = sceneWidth * 0.5 + ndcX * (sceneWidth * 0.5);
  const amY = sceneHeight * 0.5 - ndcY * (sceneHeight * 0.5);

  const baseScaleFactor =
    (baseDistance * (0.5 / Math.tan((42 * Math.PI) / 360))) / (cz * (0.5 / focal) || 1);
  const scalePct = Math.max(0.2, Math.min(4.0, Math.abs(baseScaleFactor)));

  return {
    tMs: cam.tMs,
    amX,
    amY,
    scalePct,
    rotationDeg: -cam.rollDeg,
  };
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface CameraXmlExportOptions {
  preset: CameraPresetId;
  durationMs?: number;
  fps?: number;
  sceneWidth?: number;
  sceneHeight?: number;
  sampleFps?: number;
  orbitIntensity?: number;
  shakeAmount?: number;
  titleLabel?: string;
}

export interface CameraXmlExportResult {
  xml: string;
  keyframeCount: number;
  sceneWidth: number;
  sceneHeight: number;
}

/**
 * Generates an Alight Motion XML (amver="594") with a frame-synced <nullobj>
 * tracking the 3D camera rig + an attached sample <text> layer inside the Null hierarchy.
 */
export function generateCameraTrackAlightMotionXML(
  opts: CameraXmlExportOptions
): CameraXmlExportResult {
  const durationMs = Math.max(500, Math.round(opts.durationMs ?? 4000));
  const fps = Math.max(24, Math.min(60, Math.round(opts.fps ?? 60)));
  const sampleFps = Math.max(12, Math.min(30, Math.round(opts.sampleFps ?? 24)));
  const width = Math.max(360, Math.round(opts.sceneWidth ?? 1080));
  const height = Math.max(360, Math.round(opts.sceneHeight ?? 1920));
  const label = escapeXmlAttr(opts.titleLabel || `3D_Cam_${opts.preset}`);

  const totalSteps = Math.max(4, Math.round((durationMs / 1000) * sampleFps));
  const samples: ProjectedNullSample[] = [];
  for (let i = 0; i <= totalSteps; i++) {
    const u = i / totalSteps;
    const camState = evaluateCameraRigAt(u, {
      preset: opts.preset,
      durationMs,
      orbitIntensity: opts.orbitIntensity ?? 1.0,
      shakeAmount: opts.shakeAmount ?? 0,
    });
    samples.push(projectCameraStateToAlightMotionNull(camState, width, height));
  }

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="utf-8"?>');
  lines.push('<!-- Created by AM Cut 3D Camera Sync -->');
  lines.push(
    `<scene title="${label}" width="${width}" height="${height}" exportWidth="${width}" exportHeight="${height}" precompose="dynamicResolution" bgcolor="#00000000" totalTime="${durationMs}" fps="${fps}" modifiedTime="${Date.now()}" amver="594" ffver="105" am="com.alightcreative.motion/4.2.0" amplatform="android" retime="freeze" retimeAdaptFPS="false">`
  );

  // Synced Null Transform Track
  lines.push(
    `  <nullobj id="9001" label="Null_3D_Camera_Sync" startTime="0" endTime="${durationMs}" objType="empty">`
  );
  lines.push(`    <transform>`);

  // Location keyframes
  const first = samples[0];
  lines.push(`      <location value="${first.amX.toFixed(2)},${first.amY.toFixed(2)},0.00">`);
  for (const s of samples) {
    const tNorm = (s.tMs / durationMs).toFixed(6);
    lines.push(`        <kf t="${tNorm}" v="${s.amX.toFixed(2)},${s.amY.toFixed(2)},0.00" />`);
  }
  lines.push(`      </location>`);

  // Rotation keyframes
  lines.push(`      <rotation value="${first.rotationDeg.toFixed(3)}">`);
  for (const s of samples) {
    const tNorm = (s.tMs / durationMs).toFixed(6);
    lines.push(`        <kf t="${tNorm}" v="${s.rotationDeg.toFixed(3)}" />`);
  }
  lines.push(`      </rotation>`);

  // Scale keyframes
  lines.push(
    `      <scale value="${first.scalePct.toFixed(4)},${first.scalePct.toFixed(4)}">`
  );
  for (const s of samples) {
    const tNorm = (s.tMs / durationMs).toFixed(6);
    lines.push(
      `        <kf t="${tNorm}" v="${s.scalePct.toFixed(4)},${s.scalePct.toFixed(4)}" />`
    );
  }
  lines.push(`      </scale>`);

  lines.push(`    </transform>`);
  lines.push(`  </nullobj>`);

  // Sample child text attached to Null_3D_Camera_Sync so user sees instant parallax follow
  lines.push(
    `  <text id="9002" label="Tempel_Teks_Ke_Null" parent="9001" startTime="0" endTime="${durationMs}" fillType="color" content="3D SYNC READY" font="Montserrat-Bold" size="46" align="center">`
  );
  lines.push(`    <transform>`);
  lines.push(`      <location value="0.00,${Math.round(-height * 0.24)}.00,0.00" />`);
  lines.push(`    </transform>`);
  lines.push(`    <fillColor value="#ffffffff" />`);
  lines.push(`  </text>`);

  lines.push('</scene>');

  return {
    xml: lines.join('\n'),
    keyframeCount: samples.length * 3,
    sceneWidth: width,
    sceneHeight: height,
  };
}
