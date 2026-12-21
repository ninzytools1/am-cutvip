import * as THREE from 'three';
import {
  evaluateShardTransform,
  evaluateTextShatterAmount,
  getText3DMaterialStyle,
  ShardSeed,
} from '../domain/textShatter';
import type { NinzyText3DProps, Vec3 } from '../domain/types';

/**
 * Bold geometric vector glyph definitions (normalized width ~0.78, height 1.0).
 * Every polygon uses CCW outer winding; holes use CW winding.
 */
type Pt = [number, number];
interface GlyphDef {
  width: number;
  shapes: Array<{ outer: Pt[]; holes?: Pt[][] }>;
}

const T = 0.2; // stroke thickness

function rect(x: number, y: number, w: number, h: number): Pt[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

function quad(p1: Pt, p2: Pt, p3: Pt, p4: Pt): Pt[] {
  return [p1, p2, p3, p4];
}

function makeHollowRect(x: number, y: number, w: number, h: number, t = T): { outer: Pt[]; holes: Pt[][] } {
  return {
    outer: rect(x, y, w, h),
    holes: [
      [
        [x + t, y + t],
        [x + t, y + h - t],
        [x + w - t, y + h - t],
        [x + w - t, y + t],
      ],
    ],
  };
}

const GLYPHS: Record<string, GlyphDef> = {
  A: {
    width: 0.86,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.2, 0],
          [0.26, 0.2],
          [0.6, 0.2],
          [0.66, 0],
          [0.86, 0],
          [0.54, 1],
          [0.32, 1],
        ],
        holes: [
          [
            [0.32, 0.38],
            [0.43, 0.75],
            [0.54, 0.38],
          ],
        ],
      },
    ],
  },
  B: {
    width: 0.78,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.66, 0],
          [0.78, 0.14],
          [0.78, 0.42],
          [0.65, 0.51],
          [0.75, 0.6],
          [0.75, 0.86],
          [0.62, 1],
          [0, 1],
        ],
        holes: [
          rect(0.2, 0.16, 0.36, 0.26).reverse() as Pt[],
          rect(0.2, 0.59, 0.34, 0.25).reverse() as Pt[],
        ],
      },
    ],
  },
  C: {
    width: 0.76,
    shapes: [
      {
        outer: [
          [0.14, 0],
          [0.76, 0],
          [0.76, 0.2],
          [0.22, 0.2],
          [0.22, 0.8],
          [0.76, 0.8],
          [0.76, 1],
          [0.14, 1],
          [0, 0.86],
          [0, 0.14],
        ],
      },
    ],
  },
  D: {
    width: 0.78,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.6, 0],
          [0.78, 0.18],
          [0.78, 0.82],
          [0.6, 1],
          [0, 1],
        ],
        holes: [
          [
            [0.2, 0.2],
            [0.2, 0.8],
            [0.5, 0.8],
            [0.58, 0.72],
            [0.58, 0.28],
            [0.5, 0.2],
          ],
        ],
      },
    ],
  },
  E: {
    width: 0.72,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.72, 0],
          [0.72, 0.2],
          [0.2, 0.2],
          [0.2, 0.41],
          [0.64, 0.41],
          [0.64, 0.6],
          [0.2, 0.6],
          [0.2, 0.8],
          [0.72, 0.8],
          [0.72, 1],
          [0, 1],
        ],
      },
    ],
  },
  F: {
    width: 0.7,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.2, 0],
          [0.2, 0.41],
          [0.62, 0.41],
          [0.62, 0.6],
          [0.2, 0.6],
          [0.2, 0.8],
          [0.7, 0.8],
          [0.7, 1],
          [0, 1],
        ],
      },
    ],
  },
  G: {
    width: 0.8,
    shapes: [
      {
        outer: [
          [0.14, 0],
          [0.8, 0],
          [0.8, 0.52],
          [0.42, 0.52],
          [0.42, 0.34],
          [0.6, 0.34],
          [0.6, 0.2],
          [0.2, 0.2],
          [0.2, 0.8],
          [0.78, 0.8],
          [0.78, 1],
          [0.14, 1],
          [0, 0.86],
          [0, 0.14],
        ],
      },
    ],
  },
  H: {
    width: 0.78,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.2, 0],
          [0.2, 0.4],
          [0.58, 0.4],
          [0.58, 0],
          [0.78, 0],
          [0.78, 1],
          [0.58, 1],
          [0.58, 0.6],
          [0.2, 0.6],
          [0.2, 1],
          [0, 1],
        ],
      },
    ],
  },
  I: {
    width: 0.38,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.38, 0],
          [0.38, 0.18],
          [0.29, 0.18],
          [0.29, 0.82],
          [0.38, 0.82],
          [0.38, 1],
          [0, 1],
          [0, 0.82],
          [0.09, 0.82],
          [0.09, 0.18],
          [0, 0.18],
        ],
      },
    ],
  },
  J: {
    width: 0.68,
    shapes: [
      {
        outer: [
          [0.12, 0],
          [0.56, 0],
          [0.68, 0.14],
          [0.68, 1],
          [0.48, 1],
          [0.48, 0.2],
          [0.2, 0.2],
          [0.2, 0.36],
          [0, 0.36],
          [0, 0.14],
        ],
      },
    ],
  },
  K: {
    width: 0.78,
    shapes: [
      { outer: rect(0, 0, 0.2, 1) },
      { outer: quad([0.2, 0.42], [0.56, 1], [0.78, 1], [0.34, 0.48]) },
      { outer: quad([0.2, 0.56], [0.34, 0.5], [0.78, 0], [0.54, 0]) },
    ],
  },
  L: {
    width: 0.68,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.68, 0],
          [0.68, 0.2],
          [0.2, 0.2],
          [0.2, 1],
          [0, 1],
        ],
      },
    ],
  },
  M: {
    width: 0.94,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.19, 0],
          [0.19, 0.64],
          [0.41, 0.22],
          [0.53, 0.22],
          [0.75, 0.64],
          [0.75, 0],
          [0.94, 0],
          [0.94, 1],
          [0.72, 1],
          [0.47, 0.5],
          [0.22, 1],
          [0, 1],
        ],
      },
    ],
  },
  N: {
    width: 0.8,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.2, 0],
          [0.2, 0.64],
          [0.6, 0],
          [0.8, 0],
          [0.8, 1],
          [0.6, 1],
          [0.6, 0.36],
          [0.2, 1],
          [0, 1],
        ],
      },
    ],
  },
  O: {
    width: 0.8,
    shapes: [
      {
        outer: [
          [0.15, 0],
          [0.65, 0],
          [0.8, 0.16],
          [0.8, 0.84],
          [0.65, 1],
          [0.15, 1],
          [0, 0.84],
          [0, 0.16],
        ],
        holes: [
          [
            [0.2, 0.2],
            [0.2, 0.8],
            [0.6, 0.8],
            [0.6, 0.2],
          ],
        ],
      },
    ],
  },
  P: {
    width: 0.76,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.2, 0],
          [0.2, 0.42],
          [0.62, 0.42],
          [0.76, 0.56],
          [0.76, 0.86],
          [0.62, 1],
          [0, 1],
        ],
        holes: [rect(0.2, 0.6, 0.36, 0.22).reverse() as Pt[]],
      },
    ],
  },
  Q: {
    width: 0.84,
    shapes: [
      makeHollowRect(0, 0.08, 0.78, 0.92, 0.19),
      { outer: quad([0.48, 0.24], [0.64, 0.24], [0.84, 0], [0.66, 0]) },
    ],
  },
  R: {
    width: 0.78,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.2, 0],
          [0.2, 0.42],
          [0.34, 0.42],
          [0.56, 0],
          [0.78, 0],
          [0.54, 0.45],
          [0.74, 0.58],
          [0.74, 0.86],
          [0.6, 1],
          [0, 1],
        ],
        holes: [rect(0.2, 0.6, 0.34, 0.22).reverse() as Pt[]],
      },
    ],
  },
  S: {
    width: 0.76,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.64, 0],
          [0.76, 0.14],
          [0.76, 0.46],
          [0.64, 0.6],
          [0.2, 0.6],
          [0.2, 0.8],
          [0.72, 0.8],
          [0.72, 1],
          [0.12, 1],
          [0, 0.86],
          [0, 0.54],
          [0.12, 0.4],
          [0.56, 0.4],
          [0.56, 0.2],
          [0, 0.2],
        ],
      },
    ],
  },
  T: {
    width: 0.76,
    shapes: [
      {
        outer: [
          [0.28, 0],
          [0.48, 0],
          [0.48, 0.8],
          [0.76, 0.8],
          [0.76, 1],
          [0, 1],
          [0, 0.8],
          [0.28, 0.8],
        ],
      },
    ],
  },
  U: {
    width: 0.78,
    shapes: [
      {
        outer: [
          [0.14, 0],
          [0.64, 0],
          [0.78, 0.14],
          [0.78, 1],
          [0.58, 1],
          [0.58, 0.2],
          [0.2, 0.2],
          [0.2, 1],
          [0, 1],
          [0, 0.14],
        ],
      },
    ],
  },
  V: {
    width: 0.84,
    shapes: [
      {
        outer: [
          [0.32, 0],
          [0.52, 0],
          [0.84, 1],
          [0.63, 1],
          [0.42, 0.28],
          [0.21, 1],
          [0, 1],
        ],
      },
    ],
  },
  W: {
    width: 1.0,
    shapes: [
      {
        outer: [
          [0.18, 0],
          [0.36, 0],
          [0.5, 0.48],
          [0.64, 0],
          [0.82, 0],
          [1.0, 1],
          [0.8, 1],
          [0.71, 0.36],
          [0.58, 0.82],
          [0.42, 0.82],
          [0.29, 0.36],
          [0.2, 1],
          [0, 1],
        ],
      },
    ],
  },
  X: {
    width: 0.82,
    shapes: [
      { outer: quad([0, 0], [0.22, 0], [0.82, 1], [0.6, 1]) },
      { outer: quad([0.6, 0], [0.82, 0], [0.22, 1], [0, 1]) },
    ],
  },
  Y: {
    width: 0.8,
    shapes: [
      {
        outer: [
          [0.3, 0],
          [0.5, 0],
          [0.5, 0.42],
          [0.8, 1],
          [0.58, 1],
          [0.4, 0.62],
          [0.22, 1],
          [0, 1],
          [0.3, 0.42],
        ],
      },
    ],
  },
  Z: {
    width: 0.78,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.78, 0],
          [0.78, 0.2],
          [0.28, 0.2],
          [0.78, 0.8],
          [0.78, 1],
          [0, 1],
          [0, 0.8],
          [0.5, 0.8],
          [0, 0.2],
        ],
      },
    ],
  },
  '0': { width: 0.78, shapes: [makeHollowRect(0, 0, 0.78, 1, 0.2)] },
  '1': {
    width: 0.46,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.46, 0],
          [0.46, 0.18],
          [0.34, 0.18],
          [0.34, 1],
          [0.14, 1],
          [0.0, 0.82],
          [0.14, 0.82],
          [0.14, 0.18],
          [0, 0.18],
        ],
      },
    ],
  },
  '2': {
    width: 0.76,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.76, 0],
          [0.76, 0.2],
          [0.22, 0.2],
          [0.76, 0.6],
          [0.76, 1],
          [0, 1],
          [0, 0.8],
          [0.56, 0.8],
          [0.56, 0.65],
          [0, 0.26],
        ],
      },
    ],
  },
  '3': {
    width: 0.76,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.76, 0],
          [0.76, 1],
          [0, 1],
          [0, 0.8],
          [0.56, 0.8],
          [0.56, 0.6],
          [0.18, 0.6],
          [0.18, 0.4],
          [0.56, 0.4],
          [0.56, 0.2],
          [0, 0.2],
        ],
      },
    ],
  },
  '4': {
    width: 0.78,
    shapes: [
      {
        outer: [
          [0.48, 0],
          [0.68, 0],
          [0.68, 0.28],
          [0.78, 0.28],
          [0.78, 0.46],
          [0.68, 0.46],
          [0.68, 1],
          [0.46, 1],
          [0, 0.44],
          [0, 0.28],
          [0.48, 0.28],
        ],
        holes: [
          [
            [0.22, 0.46],
            [0.48, 0.78],
            [0.48, 0.46],
          ],
        ],
      },
    ],
  },
  '5': {
    width: 0.76,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.76, 0],
          [0.76, 0.6],
          [0.2, 0.6],
          [0.2, 0.8],
          [0.74, 0.8],
          [0.74, 1],
          [0, 1],
          [0, 0.42],
          [0.56, 0.42],
          [0.56, 0.2],
          [0, 0.2],
        ],
      },
    ],
  },
  '6': {
    width: 0.76,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.76, 0],
          [0.76, 0.58],
          [0.2, 0.58],
          [0.2, 0.8],
          [0.74, 0.8],
          [0.74, 1],
          [0, 1],
        ],
        holes: [rect(0.2, 0.18, 0.36, 0.22).reverse() as Pt[]],
      },
    ],
  },
  '7': {
    width: 0.74,
    shapes: [
      {
        outer: [
          [0.26, 0],
          [0.48, 0],
          [0.74, 0.84],
          [0.74, 1],
          [0, 1],
          [0, 0.8],
          [0.5, 0.8],
        ],
      },
    ],
  },
  '8': {
    width: 0.76,
    shapes: [
      {
        outer: rect(0, 0, 0.76, 1),
        holes: [
          rect(0.2, 0.18, 0.36, 0.24).reverse() as Pt[],
          rect(0.2, 0.58, 0.36, 0.24).reverse() as Pt[],
        ],
      },
    ],
  },
  '9': {
    width: 0.76,
    shapes: [
      {
        outer: [
          [0, 0],
          [0.76, 0],
          [0.76, 1],
          [0, 1],
          [0, 0.42],
          [0.56, 0.42],
          [0.56, 0.2],
          [0, 0.2],
        ],
        holes: [rect(0.2, 0.58, 0.36, 0.24).reverse() as Pt[]],
      },
    ],
  },
  '!': {
    width: 0.24,
    shapes: [{ outer: rect(0, 0, 0.24, 0.22) }, { outer: rect(0, 0.34, 0.24, 0.66) }],
  },
  '.': { width: 0.24, shapes: [{ outer: rect(0, 0, 0.24, 0.22) }] },
  '-': { width: 0.52, shapes: [{ outer: rect(0, 0.42, 0.52, 0.18) }] },
  '+': {
    width: 0.64,
    shapes: [
      {
        outer: [
          [0.23, 0.18],
          [0.41, 0.18],
          [0.41, 0.41],
          [0.64, 0.41],
          [0.64, 0.59],
          [0.41, 0.59],
          [0.41, 0.82],
          [0.23, 0.82],
          [0.23, 0.59],
          [0, 0.59],
          [0, 0.41],
          [0.23, 0.41],
        ],
      },
    ],
  },
  '?': {
    width: 0.68,
    shapes: [
      { outer: rect(0.24, 0, 0.2, 0.2) },
      {
        outer: [
          [0.24, 0.3],
          [0.44, 0.3],
          [0.44, 0.48],
          [0.68, 0.6],
          [0.68, 1],
          [0, 1],
          [0, 0.8],
          [0.48, 0.8],
          [0.48, 0.68],
          [0.24, 0.56],
        ],
      },
    ],
  },
};

function hash01(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function buildShapesForChar(char: string): { width: number; shapes: THREE.Shape[] } {
  if (char === ' ') return { width: 0.42, shapes: [] };
  const def = GLYPHS[char] ?? GLYPHS['#'] ?? GLYPHS['O'];
  const shapes: THREE.Shape[] = def.shapes.map((entry) => {
    const s = new THREE.Shape();
    entry.outer.forEach(([x, y], idx) => {
      if (idx === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    });
    s.closePath();
    if (entry.holes) {
      for (const hole of entry.holes) {
        const p = new THREE.Path();
        hole.forEach(([x, y], idx) => {
          if (idx === 0) p.moveTo(x, y);
          else p.lineTo(x, y);
        });
        p.closePath();
        s.holes.push(p);
      }
    }
    return s;
  });
  return { width: def.width, shapes };
}

/**
 * Convert an extruded BufferGeometry into individual thick 3D prism shards
 * so every exploded piece catches specular metallic/neon reflections cleanly.
 */
function buildShardsFromGeometry(
  geo: THREE.BufferGeometry,
  offsetX: number,
  totalWidth: number,
  material: THREE.Material,
  seedBase: number,
  depthHint: number
): Array<{ mesh: THREE.Mesh; seed: ShardSeed }> {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  const posAttr = nonIndexed.getAttribute('position') as THREE.BufferAttribute;
  const triCount = Math.floor(posAttr.count / 3);

  // Group triangles into spatial shard buckets (keeps draw count super fast while looking jagged & crystalline!)
  const buckets = new Map<string, number[]>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cell = 0.28;

  for (let i = 0; i < triCount; i++) {
    a.fromBufferAttribute(posAttr, i * 3);
    b.fromBufferAttribute(posAttr, i * 3 + 1);
    c.fromBufferAttribute(posAttr, i * 3 + 2);
    const cx = (a.x + b.x + c.x) / 3;
    const cy = (a.y + b.y + c.y) / 3;
    const key = `${Math.floor(cx / cell)}_${Math.floor(cy / cell)}`;
    const list = buckets.get(key) ?? [];
    list.push(i);
    buckets.set(key, list);
  }

  const results: Array<{ mesh: THREE.Mesh; seed: ShardSeed }> = [];
  let bucketIdx = 0;

  for (const triIndices of buckets.values()) {
    bucketIdx++;
    // Compute bucket centroid
    const centroid = new THREE.Vector3();
    for (const ti of triIndices) {
      for (let v = 0; v < 3; v++) {
        a.fromBufferAttribute(posAttr, ti * 3 + v);
        centroid.add(a);
      }
    }
    centroid.divideScalar(triIndices.length * 3);

    const shardPos: number[] = [];
    for (const ti of triIndices) {
      for (let v = 0; v < 3; v++) {
        a.fromBufferAttribute(posAttr, ti * 3 + v);
        shardPos.push(a.x - centroid.x, a.y - centroid.y, a.z - centroid.z);
      }
    }

    // Add a solid dark-catching center cap vertex thickness feel when bucket is very flat
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.Float32BufferAttribute(shardPos, 3));
    sGeo.computeVertexNormals();

    const mesh = new THREE.Mesh(sGeo, material);
    mesh.position.set(offsetX + centroid.x, centroid.y - 0.5, centroid.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const h1 = hash01(seedBase + bucketIdx * 1.17);
    const h2 = hash01(seedBase + bucketIdx * 3.71);
    const h3 = hash01(seedBase + bucketIdx * 7.13);

    const worldX = offsetX + centroid.x;
    const dir = new THREE.Vector3(
      worldX * 0.45 + (h1 - 0.5) * 1.9,
      (centroid.y - 0.5) * 0.9 + (h2 - 0.35) * 1.8,
      (h3 - 0.5) * 2.2 + (centroid.z >= 0 ? 0.35 : -0.35) * Math.max(0.4, depthHint)
    ).normalize();

    const rotAxis = new THREE.Vector3(h1 - 0.5, h2 - 0.5, h3 - 0.5).normalize();
    const normX = totalWidth > 0.01 ? Math.max(0, Math.min(1, (worldX + totalWidth * 0.5) / totalWidth)) : 0.5;

    results.push({
      mesh,
      seed: {
        restCenter: { x: worldX, y: centroid.y - 0.5, z: centroid.z },
        dir: { x: dir.x, y: dir.y, z: dir.z },
        rotAxis: { x: rotAxis.x, y: rotAxis.y, z: rotAxis.z },
        rand: h1,
        normX,
      },
    });
  }

  nonIndexed.dispose();
  return results;
}

export interface Text3DInstance {
  group: THREE.Group;
  signature: string;
  material: THREE.MeshStandardMaterial;
  shards: Array<{ mesh: THREE.Mesh; seed: ShardSeed; basePos: Vec3 }>;
  solidMeshes: THREE.Mesh[];
  updateShatter: (props: NinzyText3DProps, frame: number, durationFrames: number) => void;
  dispose: () => void;
}

export function getText3DGeometrySignature(props: NinzyText3DProps): string {
  return [
    (props.text || 'NINZY').toUpperCase().slice(0, 14),
    props.depth.toFixed(2),
    props.bevel.toFixed(3),
    props.letterSpacing.toFixed(2),
  ].join('|');
}

export function buildText3DInstance(props: NinzyText3DProps, nodeId: string): Text3DInstance {
  const cleanText = (props.text || 'NINZY').toUpperCase().replace(/[^A-Z0-9 !.?+-]/g, '').slice(0, 14) || 'NINZY';
  const style = getText3DMaterialStyle(props.materialPreset);

  const material = new THREE.MeshStandardMaterial({
    color: style.color,
    metalness: style.metalness,
    roughness: style.roughness,
    emissive: style.emissive,
    emissiveIntensity: style.emissiveIntensity,
    opacity: style.opacity,
    transparent: style.opacity < 0.99,
    side: THREE.DoubleSide,
  });

  const group = new THREE.Group();
  group.userData.ninzyId = nodeId;

  const charEntries = cleanText.split('').map((ch) => buildShapesForChar(ch));
  const spacing = Math.max(0.02, props.letterSpacing);
  const totalWidth =
    charEntries.reduce((acc, e) => acc + e.width, 0) + Math.max(0, charEntries.length - 1) * spacing;

  const depth = Math.max(0.08, Math.min(1.2, props.depth));
  const bevel = Math.max(0.005, Math.min(0.09, props.bevel));

  const solidMeshes: THREE.Mesh[] = [];
  const shards: Array<{ mesh: THREE.Mesh; seed: ShardSeed; basePos: Vec3 }> = [];

  let cursorX = -totalWidth / 2;

  charEntries.forEach((entry, ci) => {
    if (entry.shapes.length > 0) {
      const geo = new THREE.ExtrudeGeometry(entry.shapes, {
        depth,
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel * 0.85,
        bevelSegments: 2,
        curveSegments: 2,
      });
      // Center depth on Z=0
      geo.translate(0, 0, -depth / 2);

      const solidMesh = new THREE.Mesh(geo, material);
      solidMesh.position.set(cursorX, -0.5, 0);
      solidMesh.castShadow = true;
      solidMesh.receiveShadow = true;
      solidMesh.userData.ninzyId = nodeId;
      group.add(solidMesh);
      solidMeshes.push(solidMesh);

      const charShards = buildShardsFromGeometry(
        geo,
        cursorX,
        totalWidth,
        material,
        (ci + 1) * 97.3,
        depth
      );
      for (const s of charShards) {
        s.mesh.userData.ninzyId = nodeId;
        s.mesh.visible = false;
        group.add(s.mesh);
        shards.push({
          mesh: s.mesh,
          seed: s.seed,
          basePos: { x: s.mesh.position.x, y: s.mesh.position.y, z: s.mesh.position.z },
        });
      }
    }
    cursorX += entry.width + spacing;
  });

  // Scale word down slightly if long so it frames cleanly in viewport
  const fitScale = totalWidth > 5.2 ? 5.2 / totalWidth : 1;
  group.scale.setScalar(fitScale);

  const updateShatter = (curProps: NinzyText3DProps, frame: number, durationFrames: number) => {
    const matStyle = getText3DMaterialStyle(curProps.materialPreset);
    material.color.set(matStyle.color);
    material.metalness = matStyle.metalness;
    material.roughness = matStyle.roughness;
    material.emissive.set(matStyle.emissive);
    material.emissiveIntensity = matStyle.emissiveIntensity;
    material.opacity = matStyle.opacity;
    material.transparent = matStyle.opacity < 0.99;

    const amount = evaluateTextShatterAmount(curProps, frame, durationFrames);
    const isIntact = amount <= 0.005;

    for (const m of solidMeshes) m.visible = isIntact;
    for (const s of shards) {
      s.mesh.visible = !isIntact;
      if (!isIntact) {
        const tf = evaluateShardTransform(
          s.seed,
          amount,
          curProps.shatterStyle,
          curProps.force,
          curProps.spin
        );
        s.mesh.position.set(
          s.basePos.x + tf.offset.x,
          s.basePos.y + tf.offset.y,
          s.basePos.z + tf.offset.z
        );
        s.mesh.rotation.set(tf.rotationRad.x, tf.rotationRad.y, tf.rotationRad.z);
        s.mesh.scale.setScalar(tf.scale);
      }
    }
  };

  const dispose = () => {
    for (const m of solidMeshes) {
      m.geometry.dispose();
    }
    for (const s of shards) {
      s.mesh.geometry.dispose();
    }
    material.dispose();
  };

  return {
    group,
    signature: getText3DGeometrySignature(props),
    material,
    shards,
    solidMeshes,
    updateShatter,
    dispose,
  };
}
