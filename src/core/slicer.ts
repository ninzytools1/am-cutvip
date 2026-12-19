import { GROUP_ORDER, RIG_80_DEFINITIONS, getContrastLayerColor } from './rigDefinitions';
import type {
  BoundingBox,
  CutMode,
  GridPattern,
  GroupId,
  LayerMetadata,
  SliceProject,
} from './types';

export const ALPHA_THRESHOLD = 10;
export const MIN_LAYERS = 41;
export const MAX_LAYERS = 160;
export const DEFAULT_LAYERS = 80;

/**
 * Sanitizes any string into strictly ASCII-safe filename stem (no spaces, no control chars).
 */
export function sanitizeAsciiName(raw: string): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_-]/g, '_');
  return cleaned.length > 0 ? cleaned.slice(0, 64) : 'Layer_Part';
}

/**
 * Removes ONLY connected exterior/selected background pixels while preserving
 * character interior regions AND anti-aliased character contour lines (`garis kontur`).
 * Returns a fresh Uint8ClampedArray without mutating the input.
 */
export function removeBackgroundFloodFill(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance: number,
  extraSeeds: Array<{ x: number; y: number }> = []
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba);
  const total = width * height;
  if (total === 0) return out;

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  // True Euclidean RGB distance thresholds (much tighter than channel-summed thresholds)
  const maxSeedDist = 6 + tolerance * 1.35;
  const maxSeedDistSq = maxSeedDist * maxSeedDist;
  const maxStepDist = Math.max(4, 3 + tolerance * 0.55);
  const maxStepDistSq = maxStepDist * maxStepDist;

  // Contour preservation barrier: any pixel that already shifts noticeably from backdrop
  // AND sits adjacent to a sharp edge is part of an anti-aliased character outline -> keep it!
  const contourShiftMin = Math.max(5, tolerance * 0.45);
  const contourShiftMinSq = contourShiftMin * contourShiftMin;
  const contourNeighborJump = Math.max(18, maxStepDist * 1.75);
  const contourNeighborJumpSq = contourNeighborJump * contourNeighborJump;

  const hasSharpContourNeighbor = (idx: number, x: number, y: number, r: number, g: number, b: number): boolean => {
    const checkNb = (nbIdx: number) => {
      const np = nbIdx * 4;
      if (rgba[np + 3] <= ALPHA_THRESHOLD) return false;
      const dr = rgba[np] - r;
      const dg = rgba[np + 1] - g;
      const db = rgba[np + 2] - b;
      return dr * dr + dg * dg + db * db > contourNeighborJumpSq;
    };
    if (x > 0 && checkNb(idx - 1)) return true;
    if (x < width - 1 && checkNb(idx + 1)) return true;
    if (y > 0 && checkNb(idx - width)) return true;
    if (y < height - 1 && checkNb(idx + width)) return true;
    return false;
  };

  // Helper to run an edge-guarded flood-fill from a single opaque exterior seed pixel
  const floodFromSeed = (seedIdx: number) => {
    if (seedIdx < 0 || seedIdx >= total || visited[seedIdx]) return;
    const sp = seedIdx * 4;
    // Never seed from already-transparent pixels (prevents crossing alpha margins into character edges)
    if (out[sp + 3] <= ALPHA_THRESHOLD) return;

    const seedR = rgba[sp];
    const seedG = rgba[sp + 1];
    const seedB = rgba[sp + 2];
    const seedChroma = Math.max(seedR, seedG, seedB) - Math.min(seedR, seedG, seedB);
    const isNeutralBackdrop = seedChroma < 22;
    const maxChromaForNeutral = 18 + tolerance * 0.4;

    let head = 0;
    let tail = 0;
    visited[seedIdx] = 1;
    queue[tail++] = seedIdx;

    const tryEnqueue = (currIdx: number, nextIdx: number) => {
      if (visited[nextIdx]) return;
      const np = nextIdx * 4;
      if (out[np + 3] <= ALPHA_THRESHOLD) return;

      // Read from original `rgba` so prior step removals never distort edge/contour checks
      const nr = rgba[np];
      const ng = rgba[np + 1];
      const nb = rgba[np + 2];

      // Gate 1: Must remain within Euclidean RGB distance of starting backdrop seed
      const sr = nr - seedR;
      const sg = ng - seedG;
      const sb = nb - seedB;
      const seedDistSq = sr * sr + sg * sg + sb * sb;
      if (seedDistSq > maxSeedDistSq) return;

      // Gate 2: Local step continuity (stops at outlines & color seams)
      const cp = currIdx * 4;
      const dr = nr - rgba[cp];
      const dg = ng - rgba[cp + 1];
      const db = nb - rgba[cp + 2];
      if (dr * dr + dg * dg + db * db > maxStepDistSq) return;

      // Gate 3: Protect neutral backdrop from bleeding into pale skin/hair/clothes
      if (isNeutralBackdrop) {
        const nChroma = Math.max(nr, ng, nb) - Math.min(nr, ng, nb);
        if (nChroma > maxChromaForNeutral) return;
      }

      // Gate 4: Contour line protection (preserve anti-aliased outline edge pixels)
      if (seedDistSq > contourShiftMinSq) {
        const nx = nextIdx % width;
        const ny = (nextIdx - nx) / width;
        if (hasSharpContourNeighbor(nextIdx, nx, ny, nr, ng, nb)) {
          return;
        }
      }

      visited[nextIdx] = 1;
      queue[tail++] = nextIdx;
    };

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;

      if (x > 0) tryEnqueue(idx, idx - 1);
      if (x < width - 1) tryEnqueue(idx, idx + 1);
      if (y > 0) tryEnqueue(idx, idx - width);
      if (y < height - 1) tryEnqueue(idx, idx + width);

      out[idx * 4 + 3] = 0;
    }
  };

  // Perimeter scan (top, bottom, left, right)
  const topLeftRightIndices: number[] = [];
  const bottomIndices: number[] = [];
  for (let x = 0; x < width; x++) {
    topLeftRightIndices.push(x);
    bottomIndices.push((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y++) {
    topLeftRightIndices.push(y * width);
    topLeftRightIndices.push(y * width + (width - 1));
  }

  let opaqueBorders = 0;
  for (const idx of topLeftRightIndices) {
    if (out[idx * 4 + 3] > ALPHA_THRESHOLD) opaqueBorders++;
  }
  for (const idx of bottomIndices) {
    if (out[idx * 4 + 3] > ALPHA_THRESHOLD) opaqueBorders++;
  }
  const totalBorders = topLeftRightIndices.length + bottomIndices.length;

  // Auto-seed exterior perimeter only if >= 25% of image border is opaque (not an already-cut PNG)
  if (opaqueBorders >= totalBorders * 0.25) {
    const corners = [0, width - 1, (height - 1) * width, height * width - 1].filter(
      (cIdx) => rgba[cIdx * 4 + 3] > ALPHA_THRESHOLD
    );

    // Find consensus corner backdrop pixel (closest to median/pairwise consensus among corners)
    let consensusIdx = corners[0] ?? -1;
    if (corners.length >= 2) {
      let bestPairSum = Infinity;
      for (const a of corners) {
        const ap = a * 4;
        let sumDist = 0;
        for (const b of corners) {
          const bp = b * 4;
          const dr = rgba[ap] - rgba[bp];
          const dg = rgba[ap + 1] - rgba[bp + 1];
          const db = rgba[ap + 2] - rgba[bp + 2];
          sumDist += Math.sqrt(dr * dr + dg * dg + db * db);
        }
        if (sumDist < bestPairSum) {
          bestPairSum = sumDist;
          consensusIdx = a;
        }
      }
    }

    const consensusDistLimit = Math.max(6, tolerance * 0.8);
    const consensusDistLimitSq = consensusDistLimit * consensusDistLimit;

    const matchesConsensus = (idx: number, limitSq: number): boolean => {
      if (consensusIdx < 0) return true;
      const p = idx * 4;
      const cp = consensusIdx * 4;
      const dr = rgba[p] - rgba[cp];
      const dg = rgba[p + 1] - rgba[cp + 1];
      const db = rgba[p + 2] - rgba[cp + 2];
      return dr * dr + dg * dg + db * db <= limitSq;
    };

    // Always seed consensus corners first
    for (const cIdx of corners) {
      if (matchesConsensus(cIdx, maxSeedDistSq)) {
        floodFromSeed(cIdx);
      }
    }

    // Seed top/left/right perimeter pockets split by hair/limbs if they tightly match corner backdrop & have no contour edge
    for (let i = 0; i < topLeftRightIndices.length; i += 4) {
      const bIdx = topLeftRightIndices[i];
      if (!visited[bIdx] && out[bIdx * 4 + 3] > ALPHA_THRESHOLD) {
        const bx = bIdx % width;
        const by = (bIdx - bx) / width;
        const bp = bIdx * 4;
        if (
          matchesConsensus(bIdx, consensusDistLimitSq) &&
          !hasSharpContourNeighbor(bIdx, bx, by, rgba[bp], rgba[bp + 1], rgba[bp + 2])
        ) {
          floodFromSeed(bIdx);
        }
      }
    }

    // Never blindly auto-seed middle pixels along the bottom edge (y = height - 1),
    // because bust-up/half-body characters cropped at the bottom border often have
    // light clothing or skin touching the bottom edge; bottom corners already cover exterior sides,
    // and enclosed leg gaps can be tapped via extraSeeds.
  }

  // Apply explicit user-tapped enclosed background pockets (e.g. gap between arm and torso)
  for (const seed of extraSeeds) {
    const sx = Math.max(0, Math.min(width - 1, Math.round(seed.x)));
    const sy = Math.max(0, Math.min(height - 1, Math.round(seed.y)));
    floodFromSeed(sy * width + sx);
  }

  return out;
}

/**
 * Computes FNV-1a 64-bit hash over bbox + cropped RGBA buffer of pixels owned by layerId.
 */
export function computeLayerContentHash(
  sourceData: Uint8ClampedArray,
  labelMap: Int32Array,
  width: number,
  layerId: number,
  bbox: BoundingBox
): string {
  // Two 32-bit FNV-1a accumulators with different offsets for strong 64-bit fingerprint
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;

  const mix = (val: number) => {
    h1 ^= val & 0xff;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= (val + 0x55) & 0xff;
    h2 = Math.imul(h2, 0x01000193);
  };

  // Include bbox geometry so identical bitmaps at different positions remain distinct
  mix(bbox.x & 0xff);
  mix((bbox.x >> 8) & 0xff);
  mix(bbox.y & 0xff);
  mix((bbox.y >> 8) & 0xff);
  mix(bbox.w & 0xff);
  mix((bbox.w >> 8) & 0xff);
  mix(bbox.h & 0xff);
  mix((bbox.h >> 8) & 0xff);

  const maxY = bbox.y + bbox.h;
  const maxX = bbox.x + bbox.w;
  for (let y = bbox.y; y < maxY; y++) {
    const rowOff = y * width;
    for (let x = bbox.x; x < maxX; x++) {
      const idx = rowOff + x;
      if (labelMap[idx] === layerId) {
        const p = idx * 4;
        mix(sourceData[p]);
        mix(sourceData[p + 1]);
        mix(sourceData[p + 2]);
        mix(sourceData[p + 3]);
      } else {
        mix(0);
      }
    }
  }

  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Computes foreground bounding box for pixels with alpha > ALPHA_THRESHOLD.
 */
export function getForegroundBounds(
  sourceData: Uint8ClampedArray,
  width: number,
  height: number
): BoundingBox & { foregroundCount: number } {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let foregroundCount = 0;

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      if (sourceData[idx * 4 + 3] > ALPHA_THRESHOLD) {
        foregroundCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (foregroundCount === 0) {
    return { x: 0, y: 0, w: 0, h: 0, foregroundCount: 0 };
  }
  return {
    x: minX,
    y: minY,
    w: maxX - minX + 1,
    h: maxY - minY + 1,
    foregroundCount,
  };
}

interface InternalLayerDraft {
  id: number;
  name: string;
  group: GroupId;
  zOrder: number;
  pixelCount: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  sumX: number;
  sumY: number;
}

/**
 * Scans labelMap once to build bounding boxes & centroids for all active IDs.
 */
function summarizeLabelMap(
  labelMap: Int32Array,
  width: number,
  height: number,
  metaById: Map<number, { name: string; group: GroupId; zOrder: number }>
): Map<number, InternalLayerDraft> {
  const drafts = new Map<number, InternalLayerDraft>();

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const id = labelMap[row + x];
      if (id <= 0) continue;

      let d = drafts.get(id);
      if (!d) {
        const meta = metaById.get(id) ?? {
          name: `Part_${String(id).padStart(2, '0')}`,
          group: 'E' as GroupId,
          zOrder: id,
        };
        d = {
          id,
          name: meta.name,
          group: meta.group,
          zOrder: meta.zOrder,
          pixelCount: 0,
          minX: x,
          minY: y,
          maxX: x,
          maxY: y,
          sumX: 0,
          sumY: 0,
        };
        drafts.set(id, d);
      }
      d.pixelCount++;
      if (x < d.minX) d.minX = x;
      if (x > d.maxX) d.maxX = x;
      if (y < d.minY) d.minY = y;
      if (y > d.maxY) d.maxY = y;
      d.sumX += x;
      d.sumY += y;
    }
  }

  return drafts;
}

/**
 * Splits a single layer (targetId) into two non-empty layers (targetId and newId)
 * using orthogonal or diagonal bisection through its centroid.
 */
function splitDraftInLabelMap(
  labelMap: Int32Array,
  width: number,
  draft: InternalLayerDraft,
  newId: number,
  diagonalBias = false
): boolean {
  if (draft.pixelCount < 2) return false;

  const bw = draft.maxX - draft.minX + 1;
  const bh = draft.maxY - draft.minY + 1;
  const cx = draft.sumX / draft.pixelCount;
  const cy = draft.sumY / draft.pixelCount;

  // Decide split plane: orthogonal along longest dimension, or diagonal
  const splitHorizontal = bh > bw;
  let movedCount = 0;

  for (let y = draft.minY; y <= draft.maxY; y++) {
    const row = y * width;
    for (let x = draft.minX; x <= draft.maxX; x++) {
      const idx = row + x;
      if (labelMap[idx] !== draft.id) continue;

      let goToNew = false;
      if (diagonalBias) {
        goToNew = (x - cx) + (y - cy) * 0.75 > 0;
      } else if (splitHorizontal) {
        goToNew = y > cy || (y === Math.round(cy) && x > cx);
      } else {
        goToNew = x > cx || (x === Math.round(cx) && y > cy);
      }

      if (goToNew) {
        labelMap[idx] = newId;
        movedCount++;
      }
    }
  }

  // Fallback exact 50/50 scanline split if geometric bisection produced an empty side
  if (movedCount === 0 || movedCount === draft.pixelCount) {
    let seen = 0;
    const half = Math.floor(draft.pixelCount / 2);
    movedCount = 0;
    for (let y = draft.minY; y <= draft.maxY; y++) {
      const row = y * width;
      for (let x = draft.minX; x <= draft.maxX; x++) {
        const idx = row + x;
        if (labelMap[idx] === draft.id || labelMap[idx] === newId) {
          if (seen >= half) {
            labelMap[idx] = newId;
            movedCount++;
          } else {
            labelMap[idx] = draft.id;
          }
          seen++;
        }
      }
    }
  }

  return movedCount > 0 && movedCount < draft.pixelCount;
}

/**
 * Ensures active non-empty layer count equals targetCount (41..90) by merging smallest
 * or splitting largest layers mathematically inside labelMap.
 */
function rebalanceLabelMap(
  labelMap: Int32Array,
  width: number,
  height: number,
  metaById: Map<number, { name: string; group: GroupId; zOrder: number }>,
  targetCount: number,
  diagonalBias: boolean
): void {
  let drafts = summarizeLabelMap(labelMap, width, height, metaById);
  let nextNewId = 1000;

  // 1. If too many active layers, merge smallest into nearest spatial neighbor
  while (drafts.size > targetCount) {
    const list = Array.from(drafts.values()).sort((a, b) => a.pixelCount - b.pixelCount);
    const smallest = list[0];
    const smCx = smallest.sumX / smallest.pixelCount;
    const smCy = smallest.sumY / smallest.pixelCount;

    let bestNeighbor = list[1];
    let bestScore = Infinity;

    for (let i = 1; i < list.length; i++) {
      const cand = list[i];
      const cCx = cand.sumX / cand.pixelCount;
      const cCy = cand.sumY / cand.pixelCount;
      const distSq = (cCx - smCx) ** 2 + (cCy - smCy) ** 2;
      // Prefer same group slightly
      const groupPenalty = cand.group === smallest.group ? 1.0 : 1.35;
      const score = distSq * groupPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestNeighbor = cand;
      }
    }

    // Reassign smallest -> bestNeighbor inside its bounding box
    for (let y = smallest.minY; y <= smallest.maxY; y++) {
      const row = y * width;
      for (let x = smallest.minX; x <= smallest.maxX; x++) {
        const idx = row + x;
        if (labelMap[idx] === smallest.id) {
          labelMap[idx] = bestNeighbor.id;
        }
      }
    }

    // Update neighbor stats in place
    bestNeighbor.pixelCount += smallest.pixelCount;
    bestNeighbor.sumX += smallest.sumX;
    bestNeighbor.sumY += smallest.sumY;
    bestNeighbor.minX = Math.min(bestNeighbor.minX, smallest.minX);
    bestNeighbor.minY = Math.min(bestNeighbor.minY, smallest.minY);
    bestNeighbor.maxX = Math.max(bestNeighbor.maxX, smallest.maxX);
    bestNeighbor.maxY = Math.max(bestNeighbor.maxY, smallest.maxY);
    drafts.delete(smallest.id);
  }

  // 2. If fewer active layers than targetCount, split largest layer into sub-parts
  let guard = 0;
  while (drafts.size < targetCount && guard < 500) {
    guard++;
    const candidates = Array.from(drafts.values())
      .filter((d) => d.pixelCount >= 2)
      .sort((a, b) => b.pixelCount - a.pixelCount);

    if (candidates.length === 0) break;
    const largest = candidates[0];
    const newId = nextNewId++;

    const ok = splitDraftInLabelMap(labelMap, width, largest, newId, diagonalBias);
    if (!ok) break;

    const alreadySubSplit = /_(?:A|B|\d+)$/.test(largest.name);
    const nameA = alreadySubSplit ? `${largest.name}_1` : `${largest.name}_A`;
    const nameB = alreadySubSplit ? `${largest.name}_2` : `${largest.name}_B`;
    metaById.set(largest.id, {
      name: nameA,
      group: largest.group,
      zOrder: largest.zOrder,
    });
    metaById.set(newId, {
      name: nameB,
      group: largest.group,
      zOrder: largest.zOrder + 0.01,
    });

    // Recompute summaries for only the 2 modified IDs (fast scan in largest's old bbox)
    const oldMinX = largest.minX;
    const oldMinY = largest.minY;
    const oldMaxX = largest.maxX;
    const oldMaxY = largest.maxY;

    const dA: InternalLayerDraft = {
      id: largest.id,
      name: nameA,
      group: largest.group,
      zOrder: largest.zOrder,
      pixelCount: 0,
      minX: oldMaxX,
      minY: oldMaxY,
      maxX: oldMinX,
      maxY: oldMinY,
      sumX: 0,
      sumY: 0,
    };
    const dB: InternalLayerDraft = {
      id: newId,
      name: nameB,
      group: largest.group,
      zOrder: largest.zOrder + 0.01,
      pixelCount: 0,
      minX: oldMaxX,
      minY: oldMaxY,
      maxX: oldMinX,
      maxY: oldMinY,
      sumX: 0,
      sumY: 0,
    };

    for (let y = oldMinY; y <= oldMaxY; y++) {
      const row = y * width;
      for (let x = oldMinX; x <= oldMaxX; x++) {
        const id = labelMap[row + x];
        const target = id === largest.id ? dA : id === newId ? dB : null;
        if (!target) continue;
        target.pixelCount++;
        if (x < target.minX) target.minX = x;
        if (x > target.maxX) target.maxX = x;
        if (y < target.minY) target.minY = y;
        if (y > target.maxY) target.maxY = y;
        target.sumX += x;
        target.sumY += y;
      }
    }

    if (dA.pixelCount === 0 || dB.pixelCount === 0) break;
    drafts.set(dA.id, dA);
    drafts.set(dB.id, dB);
  }
}

/**
 * Compacts arbitrary positive IDs in labelMap to 1..N sequentially, enforces unique ASCII names
 * and sequential integer zOrders, and computes exact content hashes.
 */
export function finalizeLayersFromLabelMap(
  sourceData: Uint8ClampedArray,
  labelMap: Int32Array,
  width: number,
  height: number,
  metaById: Map<number, { name: string; group: GroupId; zOrder: number }>,
  existingVisibleMap?: Map<string, boolean>
): LayerMetadata[] {
  const drafts = summarizeLabelMap(labelMap, width, height, metaById);
  const sortedDrafts = Array.from(drafts.values()).sort((a, b) => a.id - b.id);

  // Build oldId -> compactId (1..N)
  const remap = new Map<number, number>();
  sortedDrafts.forEach((d, idx) => remap.set(d.id, idx + 1));

  // Single pass over labelMap to compact IDs
  for (let i = 0; i < labelMap.length; i++) {
    const cur = labelMap[i];
    if (cur > 0) {
      labelMap[i] = remap.get(cur) ?? 0;
    }
  }

  // Ensure unique ASCII names
  const usedNames = new Set<string>();
  const rawNames = sortedDrafts.map((d, idx) => {
    let candidate = sanitizeAsciiName(d.name);
    if (usedNames.has(candidate)) {
      let suffix = 2;
      while (usedNames.has(`${candidate}_${suffix}`)) suffix++;
      candidate = `${candidate}_${suffix}`;
    }
    usedNames.add(candidate);
    return { draft: d, compactId: idx + 1, name: candidate };
  });

  // Normalize zOrder to clean 1..N integers preserving relative order
  const zSorted = [...rawNames].sort((a, b) => a.draft.zOrder - b.draft.zOrder || a.compactId - b.compactId);
  const zByCompactId = new Map<number, number>();
  zSorted.forEach((item, idx) => zByCompactId.set(item.compactId, idx + 1));

  return rawNames.map(({ draft, compactId, name }, idx) => {
    const bbox: BoundingBox = {
      x: draft.minX,
      y: draft.minY,
      w: draft.maxX - draft.minX + 1,
      h: draft.maxY - draft.minY + 1,
    };
    const contentHash = computeLayerContentHash(sourceData, labelMap, width, compactId, bbox);
    return {
      id: compactId,
      name,
      group: draft.group,
      zOrder: zByCompactId.get(compactId) ?? idx + 1,
      bbox,
      pixelCount: draft.pixelCount,
      contentHash,
      visible: existingVisibleMap?.get(name) ?? true,
      color: getContrastLayerColor(idx, draft.group),
    };
  });
}

/**
 * Generates grid dimensions (cols, rows) whose product is >= targetCount
 * while keeping cells balanced relative to aspect ratio.
 */
export function chooseGridDimensions(targetCount: number, aspectRatio: number): { cols: number; rows: number } {
  const clamped = Math.max(MIN_LAYERS, Math.min(MAX_LAYERS, Math.round(targetCount)));
  // Exact popular presets when matching
  if (clamped === 48) return { cols: 6, rows: 8 };
  if (clamped === 80) return { cols: 8, rows: 10 };
  if (clamped === 81) return { cols: 9, rows: 9 };
  if (clamped === 84) return { cols: 7, rows: 12 };
  if (clamped === 120) return { cols: 10, rows: 12 };
  if (clamped === 128) return { cols: 8, rows: 16 };
  if (clamped === 144) return { cols: 12, rows: 12 };
  if (clamped === 160) return { cols: 10, rows: 16 };

  const idealCols = Math.max(4, Math.round(Math.sqrt(clamped * Math.max(0.5, Math.min(2, aspectRatio)))));
  const rows = Math.ceil(clamped / idealCols);
  return { cols: idealCols, rows };
}

/**
 * Slices sourceData into exact targetCount (41..160) non-overlapping layers with 100% foreground coverage.
 */
export async function sliceImageIntoLayers(
  sourceData: Uint8ClampedArray,
  width: number,
  height: number,
  options: {
    mode: CutMode;
    targetCount: number;
    gridPattern: GridPattern;
    onProgress?: (current: number, total: number, message: string) => void;
    yieldToUi?: boolean;
  }
): Promise<SliceProject> {
  const targetCount = Math.max(MIN_LAYERS, Math.min(MAX_LAYERS, Math.round(options.targetCount)));
  const totalPixels = width * height;
  const labelMap = new Int32Array(totalPixels);
  const bounds = getForegroundBounds(sourceData, width, height);

  if (bounds.foregroundCount < targetCount) {
    throw new Error(
      `Piksel foreground terlalu sedikit (${bounds.foregroundCount}) untuk dipotong menjadi ${targetCount} layer unik.`
    );
  }

  const metaById = new Map<number, { name: string; group: GroupId; zOrder: number }>();

  const yieldTick = async () => {
    if (options.yieldToUi) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  };

  if (options.mode === 'rig80') {
    for (const def of RIG_80_DEFINITIONS) {
      metaById.set(def.slot, {
        name: def.name,
        group: def.group,
        zOrder: def.zOrder,
      });
    }

    const invW = 1 / Math.max(1, bounds.w);
    const invH = 1 / Math.max(1, bounds.h);
    const defLen = RIG_80_DEFINITIONS.length;

    // Chunked assignment row by row to keep Android WebView responsive
    const chunkRows = Math.max(16, Math.ceil(height / 12));
    for (let yStart = bounds.y; yStart < bounds.y + bounds.h; yStart += chunkRows) {
      const yEnd = Math.min(bounds.y + bounds.h, yStart + chunkRows);
      for (let y = yStart; y < yEnd; y++) {
        const ny = (y - bounds.y) * invH;
        const rowOff = y * width;
        for (let x = bounds.x; x < bounds.x + bounds.w; x++) {
          const idx = rowOff + x;
          if (sourceData[idx * 4 + 3] <= ALPHA_THRESHOLD) continue;

          const nx = (x - bounds.x) * invW;
          let bestSlot = 1;
          let bestDist = Infinity;

          for (let i = 0; i < defLen; i++) {
            const d = RIG_80_DEFINITIONS[i];
            const dx = (nx - d.nx) * d.wx;
            const dy = (ny - d.ny) * d.wy;
            const dist = dx * dx + dy * dy;
            if (dist < bestDist) {
              bestDist = dist;
              bestSlot = d.slot;
            }
          }
          labelMap[idx] = bestSlot;
        }
      }
      options.onProgress?.(
        Math.min(targetCount - 5, Math.round(((yEnd - bounds.y) / Math.max(1, bounds.h)) * (targetCount - 10))),
        targetCount,
        'Memetakan zona anatomi karakter...'
      );
      await yieldTick();
    }
  } else {
    // Mode 2: Smart Partition Grid / Diagonal / Voronoi
    const aspect = bounds.w / Math.max(1, bounds.h);
    const { cols, rows } = chooseGridDimensions(targetCount, aspect);
    const totalCells = cols * rows;

    // Distribute cells across Groups A..G evenly by row index
    const padWidth = totalCells >= 100 ? 3 : 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cellId = r * cols + c + 1;
        const groupIdx = Math.min(GROUP_ORDER.length - 1, Math.floor((r / rows) * GROUP_ORDER.length));
        const group = GROUP_ORDER[groupIdx];
        const prefix = String(cellId).padStart(padWidth, '0');
        const patternTag =
          options.gridPattern === 'voronoi'
            ? 'Voronoi'
            : options.gridPattern === 'diagonal'
            ? 'Diag'
            : 'Grid';
        metaById.set(cellId, {
          name: `${prefix}_${patternTag}_R${r + 1}C${c + 1}`,
          group,
          zOrder: cellId,
        });
      }
    }

    if (options.gridPattern === 'voronoi') {
      // Deterministic jittered Voronoi seeds across foreground bbox
      const seeds: { id: number; x: number; y: number }[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const id = r * cols + c + 1;
          const hash1 = Math.sin(id * 12.9898 + 78.233) * 43758.5453;
          const hash2 = Math.sin(id * 93.9898 + 19.133) * 24634.6345;
          const jx = (hash1 - Math.floor(hash1) - 0.5) * 0.65;
          const jy = (hash2 - Math.floor(hash2) - 0.5) * 0.65;
          seeds.push({
            id,
            x: bounds.x + ((c + 0.5 + jx) / cols) * bounds.w,
            y: bounds.y + ((r + 0.5 + jy) / rows) * bounds.h,
          });
        }
      }

      const chunkRows = Math.max(16, Math.ceil(height / 12));
      for (let yStart = bounds.y; yStart < bounds.y + bounds.h; yStart += chunkRows) {
        const yEnd = Math.min(bounds.y + bounds.h, yStart + chunkRows);
        for (let y = yStart; y < yEnd; y++) {
          const rowOff = y * width;
          for (let x = bounds.x; x < bounds.x + bounds.w; x++) {
            const idx = rowOff + x;
            if (sourceData[idx * 4 + 3] <= ALPHA_THRESHOLD) continue;

            let bestId = 1;
            let bestDist = Infinity;
            for (let s = 0; s < seeds.length; s++) {
              const dx = x - seeds[s].x;
              const dy = y - seeds[s].y;
              const d = dx * dx + dy * dy;
              if (d < bestDist) {
                bestDist = d;
                bestId = seeds[s].id;
              }
            }
            labelMap[idx] = bestId;
          }
        }
        options.onProgress?.(
          Math.min(targetCount - 5, Math.round(((yEnd - bounds.y) / Math.max(1, bounds.h)) * (targetCount - 10))),
          targetCount,
          'Membentuk partisi Voronoi organik...'
        );
        await yieldTick();
      }
    } else {
      // Grid or Diagonal
      const isDiag = options.gridPattern === 'diagonal';
      const invW = 1 / Math.max(1, bounds.w);
      const invH = 1 / Math.max(1, bounds.h);

      for (let y = bounds.y; y < bounds.y + bounds.h; y++) {
        const ny = (y - bounds.y) * invH;
        const rowOff = y * width;
        for (let x = bounds.x; x < bounds.x + bounds.w; x++) {
          const idx = rowOff + x;
          if (sourceData[idx * 4 + 3] <= ALPHA_THRESHOLD) continue;

          const nx = (x - bounds.x) * invW;
          let u = nx;
          let v = ny;
          if (isDiag) {
            // Shear coordinates diagonally and wrap softly into [0, 1)
            u = (nx + (ny - 0.5) * 0.35 + 1) % 1;
            v = (ny + (nx - 0.5) * 0.25 + 1) % 1;
          }
          const c = Math.min(cols - 1, Math.max(0, Math.floor(u * cols)));
          const r = Math.min(rows - 1, Math.max(0, Math.floor(v * rows)));
          labelMap[idx] = Math.min(totalCells, r * cols + c + 1);
        }
      }
      options.onProgress?.(targetCount - 8, targetCount, 'Menghitung sel partisi...');
      await yieldTick();
    }
  }

  options.onProgress?.(targetCount - 3, targetCount, `Auto-Rebalance ke ${targetCount} layer...`);
  rebalanceLabelMap(
    labelMap,
    width,
    height,
    metaById,
    targetCount,
    options.gridPattern === 'diagonal'
  );
  await yieldTick();

  const layers = finalizeLayersFromLabelMap(sourceData, labelMap, width, height, metaById);
  options.onProgress?.(layers.length, targetCount, `Selesai (${layers.length}/${targetCount} layer)`);

  return {
    width,
    height,
    sourceData,
    labelMap,
    layers,
    targetCount,
    mode: options.mode,
    gridPattern: options.gridPattern,
  };
}

/**
 * Applies a circular brush stroke on foreground pixels, reassigning ownership to targetLayerId.
 * Returns a NEW SliceProject (leaving labelMap mutated in-place if cloneLabelMap=false, or cloned for undo).
 */
export function applyBrushStroke(
  project: SliceProject,
  cx: number,
  cy: number,
  radius: number,
  targetLayerId: number
): SliceProject {
  const { width, height, sourceData } = project;
  const labelMap = new Int32Array(project.labelMap);
  const r2 = radius * radius;
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius));

  let changed = false;
  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy;
    const rowOff = y * width;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      if (dx * dx + dy * dy <= r2) {
        const idx = rowOff + x;
        if (labelMap[idx] > 0 && labelMap[idx] !== targetLayerId) {
          labelMap[idx] = targetLayerId;
          changed = true;
        }
      }
    }
  }

  if (!changed) return project;
  return refreshProjectMetadata(project, labelMap);
}

/**
 * Reassigns all foreground pixels inside a closed polygon (Lasso) to targetLayerId.
 */
export function applyLassoPolygon(
  project: SliceProject,
  points: Array<{ x: number; y: number }>,
  targetLayerId: number
): SliceProject {
  if (points.length < 3) return project;
  const { width, height } = project;
  const labelMap = new Int32Array(project.labelMap);

  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  for (const pt of points) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const x0 = Math.max(0, Math.floor(minX));
  const x1 = Math.min(width - 1, Math.ceil(maxX));
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(height - 1, Math.ceil(maxY));

  let changed = false;
  const n = points.length;
  for (let y = y0; y <= y1; y++) {
    const rowOff = y * width;
    for (let x = x0; x <= x1; x++) {
      const idx = rowOff + x;
      if (labelMap[idx] <= 0 || labelMap[idx] === targetLayerId) continue;

      // Ray-casting point-in-polygon
      let inside = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = points[i].x;
        const yi = points[i].y;
        const xj = points[j].x;
        const yj = points[j].y;
        const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
        if (intersect) inside = !inside;
      }

      if (inside) {
        labelMap[idx] = targetLayerId;
        changed = true;
      }
    }
  }

  if (!changed) return project;
  return refreshProjectMetadata(project, labelMap);
}

/**
 * Splits a specific layer along a user-drawn line segment (p1 -> p2) into two layers,
 * OR reassigns pixels on one side of the cut line within the active layer to targetLayerId.
 */
export function applyCutLineSplit(
  project: SliceProject,
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  sourceLayerId: number,
  options?: { createNewLayer?: boolean; reassignToLayerId?: number }
): SliceProject {
  const { width, height } = project;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  if (dx * dx + dy * dy < 4) return project;

  const sourceLayer = project.layers.find((l) => l.id === sourceLayerId);
  if (!sourceLayer) return project;

  const labelMap = new Int32Array(project.labelMap);
  const metaById = new Map<number, { name: string; group: GroupId; zOrder: number }>();
  const visMap = new Map<string, boolean>();
  for (const l of project.layers) {
    metaById.set(l.id, { name: l.name, group: l.group, zOrder: l.zOrder });
    visMap.set(l.name, l.visible);
  }

  const createNew = options?.createNewLayer ?? (project.layers.length < MAX_LAYERS);
  const newId = createNew ? 9999 : (options?.reassignToLayerId ?? sourceLayerId);
  if (newId === sourceLayerId) return project;

  const { x: bx, y: by, w: bw, h: bh } = sourceLayer.bbox;
  let moved = 0;

  for (let y = by; y < by + bh; y++) {
    const rowOff = y * width;
    for (let x = bx; x < bx + bw; x++) {
      const idx = rowOff + x;
      if (labelMap[idx] !== sourceLayerId) continue;
      // Cross product sign determines side of directed line p1 -> p2
      const cross = (x - p1.x) * dy - (y - p1.y) * dx;
      if (cross > 0) {
        labelMap[idx] = newId;
        moved++;
      }
    }
  }

  if (moved === 0 || (createNew && moved === sourceLayer.pixelCount)) {
    return project;
  }

  if (createNew) {
    const baseName = sourceLayer.name.replace(/_[AB]$/, '');
    metaById.set(sourceLayerId, {
      name: `${baseName}_A`,
      group: sourceLayer.group,
      zOrder: sourceLayer.zOrder,
    });
    metaById.set(newId, {
      name: `${baseName}_B`,
      group: sourceLayer.group,
      zOrder: sourceLayer.zOrder + 0.01,
    });
  }

  const layers = finalizeLayersFromLabelMap(project.sourceData, labelMap, width, height, metaById, visMap);
  return {
    ...project,
    labelMap,
    layers,
    targetCount: createNew ? layers.length : project.targetCount,
  };
}

/**
 * Merges `fromLayerId` into `intoLayerId`, preserving 100% coverage & 0% overlap.
 * Optionally rebalances back to project.targetCount if keepTargetCount=true.
 */
export function mergeLayers(
  project: SliceProject,
  fromLayerId: number,
  intoLayerId: number,
  keepTargetCount = false
): SliceProject {
  if (fromLayerId === intoLayerId || project.layers.length <= MIN_LAYERS) {
    if (!keepTargetCount && project.layers.length <= MIN_LAYERS) return project;
  }
  const labelMap = new Int32Array(project.labelMap);
  for (let i = 0; i < labelMap.length; i++) {
    if (labelMap[i] === fromLayerId) {
      labelMap[i] = intoLayerId;
    }
  }

  const metaById = new Map<number, { name: string; group: GroupId; zOrder: number }>();
  const visMap = new Map<string, boolean>();
  for (const l of project.layers) {
    if (l.id === fromLayerId) continue;
    metaById.set(l.id, { name: l.name, group: l.group, zOrder: l.zOrder });
    visMap.set(l.name, l.visible);
  }

  if (keepTargetCount) {
    rebalanceLabelMap(labelMap, project.width, project.height, metaById, project.targetCount, false);
  }

  const layers = finalizeLayersFromLabelMap(project.sourceData, labelMap, project.width, project.height, metaById, visMap);
  return {
    ...project,
    labelMap,
    layers,
    targetCount: keepTargetCount ? project.targetCount : Math.max(MIN_LAYERS, layers.length),
  };
}

/**
 * Splits a specific layer into two parts (_A and _B).
 */
export function splitLayerById(project: SliceProject, layerId: number): SliceProject {
  if (project.layers.length >= MAX_LAYERS) return project;
  const target = project.layers.find((l) => l.id === layerId);
  if (!target || target.pixelCount < 2) return project;

  const labelMap = new Int32Array(project.labelMap);
  const metaById = new Map<number, { name: string; group: GroupId; zOrder: number }>();
  const visMap = new Map<string, boolean>();
  for (const l of project.layers) {
    metaById.set(l.id, { name: l.name, group: l.group, zOrder: l.zOrder });
    visMap.set(l.name, l.visible);
  }

  const draft: InternalLayerDraft = {
    id: target.id,
    name: target.name,
    group: target.group,
    zOrder: target.zOrder,
    pixelCount: target.pixelCount,
    minX: target.bbox.x,
    minY: target.bbox.y,
    maxX: target.bbox.x + target.bbox.w - 1,
    maxY: target.bbox.y + target.bbox.h - 1,
    sumX: (target.bbox.x + target.bbox.w / 2) * target.pixelCount,
    sumY: (target.bbox.y + target.bbox.h / 2) * target.pixelCount,
  };

  const newId = 9999;
  const ok = splitDraftInLabelMap(labelMap, project.width, draft, newId, false);
  if (!ok) return project;

  const baseName = target.name.replace(/_[AB]$/, '');
  metaById.set(target.id, { name: `${baseName}_A`, group: target.group, zOrder: target.zOrder });
  metaById.set(newId, { name: `${baseName}_B`, group: target.group, zOrder: target.zOrder + 0.01 });

  const layers = finalizeLayersFromLabelMap(project.sourceData, labelMap, project.width, project.height, metaById, visMap);
  return {
    ...project,
    labelMap,
    layers,
    targetCount: layers.length,
  };
}

/**
 * Rebalances current project layers cleanly to exact targetCount (41..90).
 */
export function rebalanceProjectToTarget(project: SliceProject, newTargetCount: number): SliceProject {
  const clamped = Math.max(MIN_LAYERS, Math.min(MAX_LAYERS, Math.round(newTargetCount)));
  const labelMap = new Int32Array(project.labelMap);
  const metaById = new Map<number, { name: string; group: GroupId; zOrder: number }>();
  const visMap = new Map<string, boolean>();
  for (const l of project.layers) {
    metaById.set(l.id, { name: l.name, group: l.group, zOrder: l.zOrder });
    visMap.set(l.name, l.visible);
  }

  rebalanceLabelMap(labelMap, project.width, project.height, metaById, clamped, false);
  const layers = finalizeLayersFromLabelMap(project.sourceData, labelMap, project.width, project.height, metaById, visMap);

  return {
    ...project,
    labelMap,
    layers,
    targetCount: clamped,
  };
}

/**
 * Refreshes bounding boxes, pixel counts, and hashes after manual labelMap edits.
 */
export function refreshProjectMetadata(project: SliceProject, newLabelMap?: Int32Array): SliceProject {
  const labelMap = newLabelMap ?? project.labelMap;
  const metaById = new Map<number, { name: string; group: GroupId; zOrder: number }>();
  const visMap = new Map<string, boolean>();
  for (const l of project.layers) {
    metaById.set(l.id, { name: l.name, group: l.group, zOrder: l.zOrder });
    visMap.set(l.name, l.visible);
  }

  const layers = finalizeLayersFromLabelMap(
    project.sourceData,
    labelMap,
    project.width,
    project.height,
    metaById,
    visMap
  );
  return {
    ...project,
    labelMap,
    layers,
  };
}

/**
 * Orphan Pixel Cleaner ("Pembersih Debu Piksel"):
 * Scans labelMap for small disconnected pixel islands (1..maxIslandSize px) belonging to a layer
 * that also has a main body, and merges each stray speck into its most frequent touching neighbor layer.
 * Preserves 100% foreground coverage, 0% overlap, and guarantees zero empty layers.
 */
export function cleanOrphanPixels(
  project: SliceProject,
  maxIslandSize = 5
): { project: SliceProject; cleanedPixels: number; cleanedIslands: number } {
  const { width, height } = project;
  const total = width * height;
  if (total === 0) return { project, cleanedPixels: 0, cleanedIslands: 0 };

  const labelMap = new Int32Array(project.labelMap);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  const counts = new Map<number, number>();
  for (const l of project.layers) {
    counts.set(l.id, l.pixelCount);
  }

  let cleanedPixels = 0;
  let cleanedIslands = 0;

  for (let startIdx = 0; startIdx < total; startIdx++) {
    const owner = labelMap[startIdx];
    if (owner <= 0 || visited[startIdx]) continue;

    // 4-connected BFS to collect contiguous island of `owner`
    let head = 0;
    let tail = 0;
    visited[startIdx] = 1;
    queue[tail++] = startIdx;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;

      if (x > 0) {
        const nb = idx - 1;
        if (!visited[nb] && labelMap[nb] === owner) {
          visited[nb] = 1;
          queue[tail++] = nb;
        }
      }
      if (x < width - 1) {
        const nb = idx + 1;
        if (!visited[nb] && labelMap[nb] === owner) {
          visited[nb] = 1;
          queue[tail++] = nb;
        }
      }
      if (y > 0) {
        const nb = idx - width;
        if (!visited[nb] && labelMap[nb] === owner) {
          visited[nb] = 1;
          queue[tail++] = nb;
        }
      }
      if (y < height - 1) {
        const nb = idx + width;
        if (!visited[nb] && labelMap[nb] === owner) {
          visited[nb] = 1;
          queue[tail++] = nb;
        }
      }
    }

    const islandSize = tail;
    const ownerTotal = counts.get(owner) ?? 0;
    // Only merge small stray specks that won't empty the layer
    if (islandSize <= maxIslandSize && ownerTotal > islandSize) {
      const neighborFreq = new Map<number, number>();
      for (let i = 0; i < islandSize; i++) {
        const idx = queue[i];
        const x = idx % width;
        const y = (idx - x) / width;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          const rowOff = ny * width;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const nbOwner = labelMap[rowOff + nx];
            if (nbOwner > 0 && nbOwner !== owner) {
              neighborFreq.set(nbOwner, (neighborFreq.get(nbOwner) ?? 0) + 1);
            }
          }
        }
      }

      if (neighborFreq.size > 0) {
        let bestNeighbor = -1;
        let bestHits = -1;
        for (const [nbId, hits] of neighborFreq.entries()) {
          if (hits > bestHits) {
            bestHits = hits;
            bestNeighbor = nbId;
          }
        }
        if (bestNeighbor > 0) {
          for (let i = 0; i < islandSize; i++) {
            labelMap[queue[i]] = bestNeighbor;
          }
          counts.set(owner, ownerTotal - islandSize);
          counts.set(bestNeighbor, (counts.get(bestNeighbor) ?? 0) + islandSize);
          cleanedPixels += islandSize;
          cleanedIslands++;
        }
      }
    }
  }

  if (cleanedPixels === 0) {
    return { project, cleanedPixels: 0, cleanedIslands: 0 };
  }

  return {
    project: refreshProjectMetadata(project, labelMap),
    cleanedPixels,
    cleanedIslands,
  };
}

