import type { AnimationPreset, LayerMetadata, SliceProject, XmlAnimationPreset } from './types';

export interface AnimationPresetMeta {
  id: AnimationPreset;
  label: string;
  shortLabel: string;
  description: string;
}

export const ANIMATION_PRESETS: AnimationPresetMeta[] = [
  {
    id: 'idle',
    label: 'Idle Nafas & Sway',
    shortLabel: 'Idle',
    description: 'Nafas torso lembut dengan ayunan alami poni dan rambut belakang.',
  },
  {
    id: 'blink',
    label: 'Kedip Mata Otomatis',
    shortLabel: 'Kedip',
    description: 'Gerak nafas idle ditambah kedipan mata berkala yang natural.',
  },
  {
    id: 'wind',
    label: 'Hembusan Angin Rambut',
    shortLabel: 'Angin',
    description: 'Gelombang angin kontinu pada ahoge, poni, rambut samping, dan belakang.',
  },
  {
    id: 'bounce',
    label: 'Bounce Ringan',
    shortLabel: 'Bounce',
    description: 'Pantulan ceria pada torso, kepala, dan lengan dengan kaki tetap menapak.',
  },
];

export interface RigSkeletonAnchors {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  charCx: number;
  charCy: number;
  headPivotX: number;
  headPivotY: number;
  torsoAnchorY: number;
  floorY: number;
}

export interface LayerFrameTransform {
  layer: LayerMetadata;
  /** Translation offset applied to the layer's top-left pixel coordinates in image space */
  dx: number;
  dy: number;
  /** Pivot coordinate in source image space around which scale & rotation occur */
  pivotX: number;
  pivotY: number;
  /** Rotation in degrees around (pivotX + dx, pivotY + dy) */
  rotationDeg: number;
  /** Scale multipliers around the pivot */
  scaleX: number;
  scaleY: number;
}

const EYE_PARTS_PATTERN = /(Mata|Sklera|Iris|Highlight|Lipatan|Bulu_Mata)/i;
const EYE_EXCLUDE_PATTERN = /(Alis|Hidung|Bibir|Mulut|Blush|Pipi|Dagu)/i;

export function isEyeAnimatedLayer(layer: LayerMetadata): boolean {
  if (layer.group !== 'D') return false;
  return EYE_PARTS_PATTERN.test(layer.name) && !EYE_EXCLUDE_PATTERN.test(layer.name);
}

export function isGroundedFootLayer(layer: LayerMetadata): boolean {
  if (layer.group !== 'G') return false;
  return /(Sepatu|Pergelangan_Kaki|Betis)/i.test(layer.name);
}

/**
 * Resolves effective animation preset from ExportOptions (backwards compatible with includeIdleAnimation).
 */
export function resolveXmlAnimationPreset(options: {
  includeIdleAnimation: boolean;
  animationPreset?: XmlAnimationPreset;
}): XmlAnimationPreset {
  if (options.animationPreset) {
    return options.animationPreset;
  }
  return options.includeIdleAnimation ? 'idle' : 'none';
}

/**
 * Computes anatomical pivot bounds once from project layers.
 */
export function computeRigSkeletonAnchors(project: SliceProject): RigSkeletonAnchors {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let headMinX = Infinity;
  let headMinY = Infinity;
  let headMaxX = -Infinity;
  let headMaxY = -Infinity;

  for (const l of project.layers) {
    if (l.bbox.w <= 0 || l.bbox.h <= 0) continue;
    minX = Math.min(minX, l.bbox.x);
    minY = Math.min(minY, l.bbox.y);
    maxX = Math.max(maxX, l.bbox.x + l.bbox.w);
    maxY = Math.max(maxY, l.bbox.y + l.bbox.h);

    if (l.group === 'C' || l.group === 'D') {
      headMinX = Math.min(headMinX, l.bbox.x);
      headMinY = Math.min(headMinY, l.bbox.y);
      headMaxX = Math.max(headMaxX, l.bbox.x + l.bbox.w);
      headMaxY = Math.max(headMaxY, l.bbox.y + l.bbox.h);
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      minX: 0,
      minY: 0,
      maxX: project.width,
      maxY: project.height,
      charCx: project.width / 2,
      charCy: project.height / 2,
      headPivotX: project.width / 2,
      headPivotY: project.height * 0.28,
      torsoAnchorY: project.height * 0.58,
      floorY: project.height,
    };
  }

  const spanH = maxY - minY;
  const charCx = (minX + maxX) / 2;
  const hasHead = Number.isFinite(headMinX);
  return {
    minX,
    minY,
    maxX,
    maxY,
    charCx,
    charCy: (minY + maxY) / 2,
    headPivotX: hasHead ? (headMinX + headMaxX) / 2 : charCx,
    headPivotY: hasHead ? headMaxY - (headMaxY - headMinY) * 0.12 : minY + spanH * 0.26,
    torsoAnchorY: minY + spanH * 0.56,
    floorY: maxY,
  };
}

/**
 * Smooth blink envelope (1.0 open -> 0.08 closed -> 1.0 open) at cyclic t in [0, 1).
 */
export function evaluateBlinkScaleY(phase01: number): number {
  const t = ((phase01 % 1) + 1) % 1;
  // Double-natural timing around 0.44..0.56 of a loop
  const center = 0.5;
  const halfDur = 0.055;
  const dist = Math.abs(t - center);
  if (dist >= halfDur) return 1;
  const norm = dist / halfDur; // 0 at center, 1 at edge
  // Raised cosine curve for snappy blink closure
  const closeAmt = 0.5 * (1 + Math.cos(Math.PI * norm));
  return 1 - 0.92 * closeAmt;
}

/**
 * Computes deduplicated, Z-ordered per-layer frame transforms for real-time Canvas playback.
 * Guarantees each unique layer ID appears at most once (zero double rendering) and locks head/hair/arm joints.
 */
export function computeRigAnimationFrame(
  project: SliceProject,
  preset: AnimationPreset,
  timeMs: number,
  durationMs = 3600,
  intensity = 1.0
): LayerFrameTransform[] {
  const safeDur = Math.max(800, durationMs);
  const safeIntensity = Math.max(0.25, Math.min(2.0, intensity));
  const phase = ((timeMs % safeDur) + safeDur) % safeDur / safeDur; // [0, 1)
  const tau = phase * Math.PI * 2;

  const anchors = computeRigSkeletonAnchors(project);

  // Deduplicate by layer.id & sort strictly bottom-to-top by zOrder (zero double-draw)
  const uniqueMap = new Map<number, LayerMetadata>();
  for (const l of project.layers) {
    if (!uniqueMap.has(l.id)) {
      uniqueMap.set(l.id, l);
    }
  }
  const sorted = Array.from(uniqueMap.values()).sort(
    (a, b) => a.zOrder - b.zOrder || a.id - b.id
  );

  // Shared master motion signals so body parts move cohesively without splitting apart
  const breathWave = Math.sin(tau); // 1 cycle per loop
  const doubleBeat = Math.abs(Math.sin(tau * 2)); // 2 cheerful bounces per loop
  const breezePrimary = Math.sin(tau);
  const breezeGust = Math.sin(tau * 2 + 0.65) * 0.45;

  let torsoDy = 0;
  let torsoScaleX = 1;
  let torsoScaleY = 1;
  let headDx = 0;
  let headDy = 0;
  let headRot = 0;

  if (preset === 'idle' || preset === 'blink') {
    torsoDy = -2.4 * safeIntensity * (0.5 - 0.5 * Math.cos(tau));
    torsoScaleX = 1 + 0.011 * safeIntensity * (0.5 - 0.5 * Math.cos(tau));
    torsoScaleY = 1 + 0.015 * safeIntensity * (0.5 - 0.5 * Math.cos(tau));
    headDy = torsoDy * 1.12;
    headRot = 0.65 * safeIntensity * Math.sin(tau + 0.35);
  } else if (preset === 'wind') {
    torsoDy = -1.6 * safeIntensity * (0.5 - 0.5 * Math.cos(tau));
    torsoScaleX = 1 + 0.008 * safeIntensity * (0.5 - 0.5 * Math.cos(tau));
    torsoScaleY = 1 + 0.01 * safeIntensity * (0.5 - 0.5 * Math.cos(tau));
    headDx = 1.1 * safeIntensity * breezePrimary;
    headDy = torsoDy * 1.1;
    headRot = 1.15 * safeIntensity * Math.sin(tau + 0.4);
  } else if (preset === 'bounce') {
    const hop = doubleBeat;
    torsoDy = -7.5 * safeIntensity * hop;
    const squash = Math.cos(tau * 4);
    torsoScaleX = 1 - 0.022 * safeIntensity * squash;
    torsoScaleY = 1 + 0.026 * safeIntensity * squash;
    headDy = -9.2 * safeIntensity * doubleBeat;
    headRot = 1.8 * safeIntensity * Math.sin(tau * 2);
  }

  const headRad = (headRot * Math.PI) / 180;
  const headCos = Math.cos(headRad);
  const headSin = Math.sin(headRad);
  const rotateWithSkull = (px: number, py: number) => {
    const rx = px - anchors.headPivotX;
    const ry = py - anchors.headPivotY;
    return {
      ox: anchors.headPivotX + rx * headCos - ry * headSin - px,
      oy: anchors.headPivotY + rx * headSin + ry * headCos - py,
    };
  };

  const blinkScaleY = preset === 'blink' ? evaluateBlinkScaleY(phase) : 1;

  const frames: LayerFrameTransform[] = [];

  for (const layer of sorted) {
    if (!layer.visible) continue;
    const { x: bx, y: by, w: bw, h: bh } = layer.bbox;
    const cx = bx + bw / 2;
    const cy = by + bh / 2;

    let dx = 0;
    let dy = 0;
    let pivotX = cx;
    let pivotY = cy;
    let rotationDeg = 0;
    let scaleX = 1;
    let scaleY = 1;

    if (layer.group === 'G') {
      // Feet & lower legs stay firmly grounded; upper thighs gently cushion bounce
      if (isGroundedFootLayer(layer)) {
        dx = 0;
        dy = 0;
        pivotX = cx;
        pivotY = by + bh;
      } else if (preset === 'bounce') {
        dy = torsoDy * 0.25;
        pivotX = cx;
        pivotY = by + bh;
      }
    } else if (layer.group === 'E') {
      dy = torsoDy;
      pivotX = anchors.charCx;
      pivotY = anchors.torsoAnchorY;
      scaleX = torsoScaleX;
      scaleY = torsoScaleY;
    } else if (layer.group === 'C' || layer.group === 'D') {
      // Rigid skull transform around shared headPivot so zero tiles shear apart
      const skullOffset = rotateWithSkull(cx, cy);
      dx = headDx + skullOffset.ox;
      dy = headDy + skullOffset.oy;
      pivotX = cx;
      pivotY = cy;
      rotationDeg = headRot;

      if (preset === 'blink' && isEyeAnimatedLayer(layer)) {
        scaleY = blinkScaleY;
      }
    } else if (layer.group === 'A') {
      // Hair roots stay attached to skull pivot while tips sway naturally
      const isAhoge = /Ahoge/i.test(layer.name);
      pivotX = cx;
      pivotY = isAhoge ? by + bh : by;
      const skullOffset = rotateWithSkull(pivotX, pivotY);
      dx = headDx + skullOffset.ox;
      dy = headDy + skullOffset.oy;

      const phaseOffset = (layer.id % 5) * 0.42;
      if (preset === 'wind') {
        rotationDeg =
          headRot +
          (isAhoge ? 9.5 : 5.2) * safeIntensity * (breezePrimary + breezeGust * 0.8 + 0.2 * Math.sin(tau + phaseOffset));
        dx += 1.6 * safeIntensity * (breezePrimary + 0.3);
      } else if (preset === 'bounce') {
        dy += -1.8 * safeIntensity * Math.sin(tau * 2 - 0.55);
        rotationDeg =
          headRot +
          (isAhoge ? 6.5 : 2.6) * safeIntensity * Math.sin(tau * 2 - 0.4 + phaseOffset * 0.3);
      } else {
        rotationDeg =
          headRot +
          (isAhoge ? 4.2 : 2.0) * safeIntensity * Math.sin(tau + phaseOffset);
      }
    } else if (layer.group === 'B') {
      // Side & back hair follow rigid skull rotation, anchored at top root
      pivotX = cx;
      pivotY = by;
      const skullOffset = rotateWithSkull(pivotX, pivotY);
      dx = headDx + skullOffset.ox;
      dy = headDy + skullOffset.oy;

      const sideSign = cx < anchors.charCx ? -1 : 1;
      const phaseOffset = (layer.id % 4) * 0.5;
      if (preset === 'wind') {
        rotationDeg =
          headRot +
          6.8 * safeIntensity * (breezePrimary * 0.85 + breezeGust) +
          1.4 * safeIntensity * sideSign * Math.sin(tau + phaseOffset);
        dx += 2.2 * safeIntensity * (breezePrimary + 0.25);
      } else if (preset === 'bounce') {
        dy += -2.0 * safeIntensity * Math.sin(tau * 2 - 0.6);
        rotationDeg = headRot + 3.2 * safeIntensity * sideSign * Math.sin(tau * 2 - 0.45);
      } else {
        rotationDeg = headRot - 2.4 * safeIntensity * sideSign * Math.sin(tau + phaseOffset);
      }
    } else if (layer.group === 'F') {
      // Arms pivot smoothly from inner shoulder socket
      const isLeftSide = cx < anchors.charCx;
      dy = torsoDy;
      pivotX = isLeftSide ? bx + bw * 0.78 : bx + bw * 0.22;
      pivotY = by + Math.min(20, bh * 0.16);
      const armSign = isLeftSide ? 1 : -1;

      if (preset === 'wind') {
        rotationDeg = 2.6 * safeIntensity * armSign * breezePrimary;
      } else if (preset === 'bounce') {
        rotationDeg = 5.4 * safeIntensity * armSign * Math.sin(tau * 2);
      } else {
        rotationDeg = 1.8 * safeIntensity * armSign * breathWave;
      }
    }

    frames.push({
      layer,
      dx,
      dy,
      pivotX,
      pivotY,
      rotationDeg,
      scaleX,
      scaleY,
    });
  }

  return frames;
}
