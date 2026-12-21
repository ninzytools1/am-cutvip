import {
  EvaluatedNodeState,
  EvaluatedScene,
  NinzyBezierHandles,
  NinzyEasing,
  NinzyKeyframe,
  NinzyProject,
  Quat,
  Vec3,
} from './types';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function clamp01(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t;
}

/** Solve 1D cubic Bezier easing curve y(t) for x(t) = u via Newton-Raphson with bisection fallback. */
export function cubicBezierEase(u: number, x1 = 0.42, y1 = 0, x2 = 0.58, y2 = 1): number {
  const target = clamp01(u);
  if (target === 0 || target === 1) return target;

  const sampleX = (t: number) =>
    3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
  const sampleY = (t: number) =>
    3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
  const sampleDX = (t: number) =>
    3 * (1 - t) * (1 - t) * x1 + 6 * (1 - t) * t * (x2 - x1) + 3 * t * t * (1 - x2);

  let t = target;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(t) - target;
    if (Math.abs(err) < 1e-5) return sampleY(t);
    const dx = sampleDX(t);
    if (Math.abs(dx) < 1e-6) break;
    t -= err / dx;
  }

  let lo = 0;
  let hi = 1;
  t = target;
  for (let i = 0; i < 12; i++) {
    const x = sampleX(t);
    if (Math.abs(x - target) < 1e-5) break;
    if (x < target) lo = t;
    else hi = t;
    t = 0.5 * (lo + hi);
  }
  return sampleY(t);
}

export function evaluateEasing(t: number, easing: NinzyEasing, bezier?: NinzyBezierHandles): number {
  const u = clamp01(t);
  switch (easing) {
    case 'linear':
      return u;
    case 'easeIn':
      return u * u * u;
    case 'easeOut':
      return 1 - Math.pow(1 - u, 3);
    case 'easeInOut':
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case 'overshoot': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
    }
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (u < 1 / d1) return n1 * u * u;
      if (u < 2 / d1) return n1 * (u - 1.5 / d1) * (u - 1.5 / d1) + 0.75;
      if (u < 2.5 / d1) return n1 * (u - 2.25 / d1) * (u - 2.25 / d1) + 0.9375;
      return n1 * (u - 2.625 / d1) * (u - 2.625 / d1) + 0.984375;
    }
    case 'snap':
      return u === 0 ? 0 : u === 1 ? 1 : u < 0.5 ? Math.pow(2, 20 * u - 10) / 2 : (2 - Math.pow(2, -20 * u + 10)) / 2;
    case 'bezier':
      return cubicBezierEase(u, bezier?.x1 ?? 0.42, bezier?.y1 ?? 0, bezier?.x2 ?? 0.58, bezier?.y2 ?? 1);
    default:
      return u;
  }
}

export function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: lerpNumber(a.x, b.x, t),
    y: lerpNumber(a.y, b.y, t),
    z: lerpNumber(a.z, b.z, t),
  };
}

/** Euler degrees (XYZ intrinsic) to unit quaternion — pure math, zero DOM/Three dependency. */
export function eulerDegToQuat(e: Vec3): Quat {
  const rx = e.x * DEG2RAD * 0.5;
  const ry = e.y * DEG2RAD * 0.5;
  const rz = e.z * DEG2RAD * 0.5;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);

  return {
    x: sx * cy * cz + cx * sy * sz,
    y: cx * sy * cz - sx * cy * sz,
    z: cx * cy * sz + sx * sy * cz,
    w: cx * cy * cz - sx * sy * sz,
  };
}

export function quatToEulerDeg(q: Quat): Vec3 {
  const sinrCosp = 2 * (q.w * q.x + q.y * q.z);
  const cosrCosp = 1 - 2 * (q.x * q.x + q.y * q.y);
  const x = Math.atan2(sinrCosp, cosrCosp);

  const sinp = 2 * (q.w * q.y - q.z * q.x);
  const y = Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp);

  const sinyCosp = 2 * (q.w * q.z + q.x * q.y);
  const cosyCosp = 1 - 2 * (q.y * q.y + q.z * q.z);
  const z = Math.atan2(sinyCosp, cosyCosp);

  return { x: x * RAD2DEG, y: y * RAD2DEG, z: z * RAD2DEG };
}

/** Spherical linear interpolation (SLERP) taking the shortest arc on S^3. */
export function slerpQuat(a: Quat, b: Quat, t: number): Quat {
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;
  let dot = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (dot > 0.9995) {
    const rx = a.x + t * (bx - a.x);
    const ry = a.y + t * (by - a.y);
    const rz = a.z + t * (bz - a.z);
    const rw = a.w + t * (bw - a.w);
    const len = Math.hypot(rx, ry, rz, rw) || 1;
    return { x: rx / len, y: ry / len, z: rz / len, w: rw / len };
  }
  const theta0 = Math.acos(Math.min(1, Math.max(-1, dot)));
  const theta = theta0 * t;
  const sinTheta = Math.sin(theta);
  const sinTheta0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - (dot * sinTheta) / sinTheta0;
  const s1 = sinTheta / sinTheta0;
  return {
    x: s0 * a.x + s1 * bx,
    y: s0 * a.y + s1 * by,
    z: s0 * a.z + s1 * bz,
    w: s0 * a.w + s1 * bw,
  };
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [139, 92, 246];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function lerpHexColor(a: string, b: string, t: number): string {
  const [r1, g1, b1] = parseHex(a);
  const [r2, g2, b2] = parseHex(b);
  const r = Math.round(lerpNumber(r1, r2, t));
  const g = Math.round(lerpNumber(g1, g2, t));
  const bl = Math.round(lerpNumber(b1, b2, t));
  const toHex = (v: number) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

function isVec3(v: unknown): v is Vec3 {
  return typeof v === 'object' && v !== null && 'x' in v && 'y' in v && 'z' in v;
}

export function evaluateTrackValue(
  keyframes: NinzyKeyframe[],
  frame: number,
  isRotation = false
): Vec3 | number | string | null {
  if (keyframes.length === 0) return null;
  const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
  if (frame <= sorted[0].frame) return sorted[0].value;
  if (frame >= sorted[sorted.length - 1].frame) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (frame >= k0.frame && frame <= k1.frame) {
      const span = k1.frame - k0.frame;
      const rawT = span <= 0 ? 0 : (frame - k0.frame) / span;
      const t = evaluateEasing(rawT, k0.easing, k0.bezier);

      if (typeof k0.value === 'number' && typeof k1.value === 'number') {
        return lerpNumber(k0.value, k1.value, t);
      }
      if (typeof k0.value === 'string' && typeof k1.value === 'string') {
        return lerpHexColor(k0.value, k1.value, t);
      }
      if (isVec3(k0.value) && isVec3(k1.value)) {
        if (isRotation) {
          // Use quaternion SLERP for smooth rotation without gimbal lock
          // Preserve full multi-turn intent when delta >= 180 on single axis
          const dx = Math.abs(k1.value.x - k0.value.x);
          const dy = Math.abs(k1.value.y - k0.value.y);
          const dz = Math.abs(k1.value.z - k0.value.z);
          if (dx >= 179 || dy >= 179 || dz >= 179) {
            return lerpVec3(k0.value, k1.value, t);
          }
          const q = slerpQuat(eulerDegToQuat(k0.value), eulerDegToQuat(k1.value), t);
          return quatToEulerDeg(q);
        }
        return lerpVec3(k0.value, k1.value, t);
      }
      return k0.value;
    }
  }
  return sorted[sorted.length - 1].value;
}

/** Deterministic evaluation of the entire scene graph at any frame (supports offline video rendering). */
export function evaluateSceneAtFrame(project: NinzyProject, frame: number): EvaluatedScene {
  const clampedFrame = Math.max(0, Math.min(project.timeline.durationFrames, frame));
  const nodes: Record<string, EvaluatedNodeState> = {};

  for (const node of project.nodes) {
    nodes[node.id] = {
      transform: {
        position: { ...node.transform.position },
        rotation: { ...node.transform.rotation },
        scale: { ...node.transform.scale },
      },
      material: { ...node.material },
      fov: node.camera?.fov,
    };
  }

  for (const track of project.tracks) {
    const state = nodes[track.nodeId];
    if (!state || track.keyframes.length === 0) continue;
    const val = evaluateTrackValue(track.keyframes, clampedFrame, track.property === 'rotation');
    if (val === null) continue;

    if (track.property === 'position' && isVec3(val)) state.transform.position = val;
    else if (track.property === 'rotation' && isVec3(val)) state.transform.rotation = val;
    else if (track.property === 'scale' && isVec3(val)) state.transform.scale = val;
    else if (track.property === 'color' && typeof val === 'string') state.material.color = val;
    else if (track.property === 'opacity' && typeof val === 'number') state.material.opacity = clamp01(val);
    else if (track.property === 'emissiveIntensity' && typeof val === 'number')
      state.material.emissiveIntensity = Math.max(0, val);
    else if (track.property === 'fov' && typeof val === 'number') state.fov = Math.max(10, Math.min(120, val));
  }

  return { frame: clampedFrame, nodes };
}
