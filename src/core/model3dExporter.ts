import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';

export type ModelExportFormat = 'glb' | 'obj';

export interface ModelExportStats {
  meshCount: number;
  vertexCount: number;
  byteLength: number;
  filename: string;
}

/**
 * Produces a clean safe filename for downloaded 3D model files.
 */
export function sanitizeModelFilename(baseName: string, ext: ModelExportFormat): string {
  const cleaned = (baseName || 'amcut_character_3d')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const safeBase = cleaned || 'amcut_character_3d';
  return `${safeBase}.${ext}`;
}

/**
 * Counts exported meshes and vertices in a Three.js Object3D tree.
 */
export function countExportableGeometry(root: THREE.Object3D): {
  meshCount: number;
  vertexCount: number;
} {
  let meshCount = 0;
  let vertexCount = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.visible) {
      const pos = obj.geometry?.getAttribute?.('position');
      if (pos) {
        meshCount += 1;
        vertexCount += pos.count;
      }
    }
  });
  return { meshCount, vertexCount };
}

/**
 * Clones a Three.js group hierarchy safely for glTF 2.0 / OBJ export.
 * Converts materials to clean glTF-compatible MeshStandardMaterial (preserving CanvasTexture map
 * and alpha cutout without raw DataTexture clones that can break strict importers like Blender/Unity).
 */
export function prepareExportSceneGraph(
  sources: Array<{ root: THREE.Object3D; label: string }>
): { group: THREE.Group; dispose: () => void } {
  const exportRoot = new THREE.Group();
  exportRoot.name = 'AM_Cut_3D_Export';
  const tempMaterials: THREE.Material[] = [];

  for (const { root, label } of sources) {
    root.updateMatrixWorld(true);
    const cloned = root.clone(true);
    cloned.name = label;

    cloned.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const srcMat = obj.material;
      if (srcMat instanceof THREE.MeshStandardMaterial || srcMat instanceof THREE.MeshPhysicalMaterial) {
        const cleanMat = new THREE.MeshStandardMaterial({
          name: srcMat.name || obj.name || 'LayerMat',
          color: srcMat.color.clone(),
          map: srcMat.map ?? null,
          metalness: srcMat.metalness,
          roughness: srcMat.roughness,
          emissive: srcMat.emissive ? srcMat.emissive.clone() : new THREE.Color('#000000'),
          emissiveIntensity: srcMat.emissiveIntensity ?? 0,
          alphaTest: srcMat.alphaTest > 0 ? srcMat.alphaTest : 0,
          transparent: srcMat.transparent,
          opacity: srcMat.opacity,
          side: srcMat.side,
        });
        tempMaterials.push(cleanMat);
        obj.material = cleanMat;
      } else if (srcMat instanceof THREE.MeshBasicMaterial) {
        const cleanMat = new THREE.MeshStandardMaterial({
          name: srcMat.name || obj.name || 'AccentMat',
          color: srcMat.color.clone(),
          map: srcMat.map ?? null,
          metalness: 0.1,
          roughness: 0.5,
          emissive: srcMat.color.clone(),
          emissiveIntensity: 0.45,
          transparent: srcMat.transparent,
          opacity: srcMat.opacity,
          side: srcMat.side,
        });
        tempMaterials.push(cleanMat);
        obj.material = cleanMat;
      }
    });

    exportRoot.add(cloned);
  }

  return {
    group: exportRoot,
    dispose: () => {
      for (const m of tempMaterials) m.dispose();
      tempMaterials.length = 0;
    },
  };
}

/**
 * Exports the provided Three.js groups to a binary glTF 2.0 (.glb) ArrayBuffer.
 */
export async function exportGroupsToGlb(
  sources: Array<{ root: THREE.Object3D; label: string }>,
  baseFilename: string
): Promise<{ blob: Blob; stats: ModelExportStats }> {
  const { group, dispose } = prepareExportSceneGraph(sources);
  const { meshCount, vertexCount } = countExportableGeometry(group);
  const filename = sanitizeModelFilename(baseFilename, 'glb');

  try {
    const exporter = new GLTFExporter();
    const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
      exporter.parse(
        group,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(result);
          } else {
            const text = JSON.stringify(result);
            resolve(new TextEncoder().encode(text).buffer as ArrayBuffer);
          }
        },
        (error) => reject(error),
        { binary: true, onlyVisible: true }
      );
    });

    const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });
    return {
      blob,
      stats: {
        meshCount,
        vertexCount,
        byteLength: arrayBuffer.byteLength,
        filename,
      },
    };
  } finally {
    dispose();
  }
}

/**
 * Exports the provided Three.js groups to a Wavefront .OBJ text file.
 */
export function exportGroupsToObj(
  sources: Array<{ root: THREE.Object3D; label: string }>,
  baseFilename: string
): { blob: Blob; stats: ModelExportStats } {
  const { group, dispose } = prepareExportSceneGraph(sources);
  const { meshCount, vertexCount } = countExportableGeometry(group);
  const filename = sanitizeModelFilename(baseFilename, 'obj');

  try {
    const exporter = new OBJExporter();
    const rawObj = exporter.parse(group);
    const header = `# AM Cut 3D Export\n# Meshes: ${meshCount}\n# Vertices: ${vertexCount}\n`;
    const fullText = header + rawObj;
    const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
    return {
      blob,
      stats: {
        meshCount,
        vertexCount,
        byteLength: fullText.length,
        filename,
      },
    };
  } finally {
    dispose();
  }
}
