import type { LayerMetadata, SliceProject } from './types';

export interface ExplodedPlacement {
  layer: LayerMetadata;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ExplodedLayout {
  placements: ExplodedPlacement[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
}

/**
 * Computes positions for all sliced pieces either assembled ("Jadi Satu", spreadPercent = 0)
 * or radially exploded ("Menyebar", spreadPercent > 0) around the character foreground center.
 */
export function computeExplodedLayout(
  project: SliceProject,
  spreadPercent: number
): ExplodedLayout {
  const t = Math.max(0, Math.min(100, spreadPercent)) / 100;
  const sortedByZ = [...project.layers].sort((a, b) => a.zOrder - b.zOrder || a.id - b.id);

  if (sortedByZ.length === 0) {
    return {
      placements: [],
      bounds: {
        minX: 0,
        minY: 0,
        maxX: project.width,
        maxY: project.height,
        width: project.width,
        height: project.height,
      },
    };
  }

  let fgMinX = Infinity;
  let fgMinY = Infinity;
  let fgMaxX = -Infinity;
  let fgMaxY = -Infinity;
  for (const l of sortedByZ) {
    fgMinX = Math.min(fgMinX, l.bbox.x);
    fgMinY = Math.min(fgMinY, l.bbox.y);
    fgMaxX = Math.max(fgMaxX, l.bbox.x + l.bbox.w);
    fgMaxY = Math.max(fgMaxY, l.bbox.y + l.bbox.h);
  }

  const charCx = (fgMinX + fgMaxX) / 2;
  const charCy = (fgMinY + fgMaxY) / 2;

  const placements: ExplodedPlacement[] = [];
  let minX = t === 0 ? 0 : Infinity;
  let minY = t === 0 ? 0 : Infinity;
  let maxX = t === 0 ? project.width : -Infinity;
  let maxY = t === 0 ? project.height : -Infinity;

  for (const layer of sortedByZ) {
    let x = layer.bbox.x;
    let y = layer.bbox.y;

    if (t > 0) {
      const pcx = layer.bbox.x + layer.bbox.w / 2;
      const pcy = layer.bbox.y + layer.bbox.h / 2;
      const vx = pcx - charCx;
      const vy = pcy - charCy;
      const goldenAngle = layer.id * 2.39996323;
      const microRadial = 22 * t;
      const dx = vx * (t * 1.35) + Math.cos(goldenAngle) * microRadial;
      const dy = vy * (t * 1.35) + Math.sin(goldenAngle) * microRadial;
      x = layer.bbox.x + dx;
      y = layer.bbox.y + dy;
    }

    placements.push({
      layer,
      x,
      y,
      w: layer.bbox.w,
      h: layer.bbox.h,
    });

    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + layer.bbox.w);
    maxY = Math.max(maxY, y + layer.bbox.h);
  }

  return {
    placements,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    },
  };
}
