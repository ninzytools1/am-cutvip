import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { evaluateSceneAtFrame } from '../domain/animationEngine';
import { DEFAULT_CAMERA_RIG, evaluateCameraRig } from '../domain/cameraRig';
import { DEFAULT_TEXT3D_PROPS } from '../domain/textShatter';
import {
  buildText3DInstance,
  getText3DGeometrySignature,
  Text3DInstance,
} from './text3dBuilder';
import type {
  NinzyModifiers,
  NinzyNodeType,
  NinzyProject,
  NinzySceneNode,
  NinzyTransform,
  NinzyTransformMode,
  NinzyViewportShading,
} from '../domain/types';

export type NinzyCameraView = 'front' | 'right' | 'top' | 'persp';

export interface NinzyViewportHandle {
  loadGlbFile: (file: File, nodeId: string) => Promise<void>;
  exportSceneGlb: (filename: string) => Promise<void>;
  exportVideo: (opts: {
    resolution: '720p' | '1080p' | '1440p';
    fps: 24 | 30 | 60;
    onProgress: (ratio: number, currentFrame: number, totalFrames: number) => void;
    signal?: AbortSignal;
  }) => Promise<{ blob: Blob; extension: string; mimeType: string }>;
  resetCamera: () => void;
  setCameraView: (view: NinzyCameraView) => void;
}

interface NinzyViewportProps {
  project: NinzyProject;
  currentFrame: number;
  selectedIds: string[];
  transformMode: NinzyTransformMode;
  shading?: NinzyViewportShading;
  onSelect: (id: string | null, additive: boolean) => void;
  onTransformCommit: (nodeId: string, transform: NinzyTransform) => void;
}

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(renderer)) return true;
    }
    const base = String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(base);
  } catch {
    return false;
  }
}

function createGeometryForType(type: NinzyNodeType): THREE.BufferGeometry | null {
  switch (type) {
    case 'cube':
      return new THREE.BoxGeometry(1, 1, 1);
    case 'sphere':
      return new THREE.SphereGeometry(0.6, 28, 20);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.5, 0.5, 1.2, 28);
    case 'cone':
      return new THREE.ConeGeometry(0.6, 1.25, 28);
    case 'torus':
      return new THREE.TorusGeometry(0.75, 0.24, 18, 42);
    case 'plane':
      return new THREE.PlaneGeometry(1, 1);
    default:
      return null;
  }
}

function pickSupportedVideoMime(): { mimeType: string; extension: string } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser tidak mendukung MediaRecorder untuk ekspor video.');
  }
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: '', extension: 'webm' };
}

function getResolutionDims(res: '720p' | '1080p' | '1440p'): [number, number] {
  if (res === '720p') return [1280, 720];
  if (res === '1440p') return [2560, 1440];
  return [1920, 1080];
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

interface NodeRecord {
  root: THREE.Object3D;
  type: NinzyNodeType;
  mesh?: THREE.Mesh;
  material?: THREE.MeshStandardMaterial;
  basePositions?: Float32Array;
  modifierGroup?: THREE.Group;
  wireOverlay?: THREE.LineSegments;
  modifierSig?: string;
  light?: THREE.DirectionalLight | THREE.PointLight;
  helper?: THREE.Object3D;
  text3d?: Text3DInstance;
}

export const NinzyViewport = React.forwardRef<NinzyViewportHandle, NinzyViewportProps>(
  (
    {
      project,
      currentFrame,
      selectedIds,
      transformMode,
      shading = 'material',
      onSelect,
      onTransformCommit,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [contextError, setContextError] = useState<string | null>(null);

    const projectRef = useRef(project);
    const frameRef = useRef(currentFrame);
    const selectedIdsRef = useRef(selectedIds);
    const shadingRef = useRef<NinzyViewportShading>(shading);
    const onSelectRef = useRef(onSelect);
    const onCommitRef = useRef(onTransformCommit);

    projectRef.current = project;
    frameRef.current = currentFrame;
    selectedIdsRef.current = selectedIds;
    shadingRef.current = shading;
    onSelectRef.current = onSelect;
    onCommitRef.current = onTransformCommit;

    const sceneApiRef = useRef<{
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      renderer: THREE.WebGLRenderer;
      orbit: OrbitControls;
      gizmo: TransformControls;
      grid: THREE.GridHelper;
      ambient: THREE.AmbientLight;
      nodeMap: Map<string, NodeRecord>;
      glbCache: Map<string, THREE.Object3D>;
      selectionBox: THREE.BoxHelper | null;
      syncScene: (proj: NinzyProject, frame: number) => void;
      isExporting: boolean;
    } | null>(null);

    const applyEvaluatedState = (
      nodeMap: Map<string, NodeRecord>,
      proj: NinzyProject,
      frame: number,
      isDraggingGizmo: boolean
    ) => {
      const evaluated = evaluateSceneAtFrame(proj, frame);
      for (const node of proj.nodes) {
        const rec = nodeMap.get(node.id);
        if (!rec) continue;
        rec.root.visible = node.visible;
        const evalState = evaluated.nodes[node.id];
        if (!evalState) continue;

        if (!isDraggingGizmo || !selectedIdsRef.current.includes(node.id)) {
          rec.root.position.set(
            evalState.transform.position.x,
            evalState.transform.position.y,
            evalState.transform.position.z
          );
          rec.root.rotation.order = 'XYZ';
          rec.root.rotation.set(
            evalState.transform.rotation.x * DEG2RAD,
            evalState.transform.rotation.y * DEG2RAD,
            evalState.transform.rotation.z * DEG2RAD
          );
          rec.root.scale.set(
            Math.max(0.01, evalState.transform.scale.x),
            Math.max(0.01, evalState.transform.scale.y),
            Math.max(0.01, evalState.transform.scale.z)
          );
        }

        if (rec.material) {
          const curShading = shadingRef.current;
          if (curShading === 'solid') {
            rec.material.color.set('#94A3B8');
            rec.material.metalness = 0.08;
            rec.material.roughness = 0.65;
            rec.material.emissive.set('#000000');
            rec.material.emissiveIntensity = 0;
            rec.material.opacity = 1;
            rec.material.transparent = false;
            rec.material.wireframe = false;
          } else if (curShading === 'wireframe') {
            rec.material.color.set('#C084FC');
            rec.material.metalness = 0;
            rec.material.roughness = 0.5;
            rec.material.emissive.set('#7E22CE');
            rec.material.emissiveIntensity = 0.35;
            rec.material.opacity = 1;
            rec.material.transparent = false;
            rec.material.wireframe = true;
          } else if (curShading === 'xray') {
            rec.material.color.set(evalState.material.color);
            rec.material.metalness = 0.1;
            rec.material.roughness = 0.4;
            rec.material.emissive.set('#38BDF8');
            rec.material.emissiveIntensity = 0.15;
            rec.material.opacity = 0.32;
            rec.material.transparent = true;
            rec.material.wireframe = false;
          } else {
            rec.material.color.set(evalState.material.color);
            rec.material.metalness = evalState.material.metalness;
            rec.material.roughness = evalState.material.roughness;
            rec.material.emissive.set(evalState.material.emissive);
            rec.material.emissiveIntensity = evalState.material.emissiveIntensity;
            rec.material.opacity = evalState.material.opacity;
            rec.material.transparent = evalState.material.opacity < 0.99;
            rec.material.wireframe = evalState.material.wireframe;
          }
          const flat = node.modifiers ? !node.modifiers.smoothShading : false;
          if (rec.material.flatShading !== flat) {
            rec.material.flatShading = flat;
            rec.material.needsUpdate = true;
          }
        }

        // Apply live Blender-style modifiers on primitive meshes
        if (rec.mesh && rec.material) {
          const mods: NinzyModifiers | undefined = node.modifiers;
          // Procedural Wave Displace modifier
          const waveAmt = mods?.waveDisplace ?? 0;
          const posAttr = rec.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
          if (posAttr) {
            if (!rec.basePositions) {
              rec.basePositions = new Float32Array(posAttr.array as Float32Array);
            }
            if (waveAmt > 0.001) {
              const base = rec.basePositions;
              const arr = posAttr.array as Float32Array;
              const t = frame * 0.12;
              for (let i = 0; i < arr.length; i += 3) {
                const bx = base[i];
                const by = base[i + 1];
                const bz = base[i + 2];
                const disp = Math.sin(bx * 2.4 + t) * Math.cos(bz * 2.4 + t * 0.8) * waveAmt * 0.35;
                arr[i + 1] = by + disp;
              }
              posAttr.needsUpdate = true;
              rec.mesh.geometry.computeVertexNormals();
            } else if (rec.modifierSig && rec.modifierSig.includes('W:1')) {
              (posAttr.array as Float32Array).set(rec.basePositions);
              posAttr.needsUpdate = true;
              rec.mesh.geometry.computeVertexNormals();
            }
          }

          const sig = mods
            ? `${mods.mirrorX ? 1 : 0}${mods.mirrorY ? 1 : 0}${mods.mirrorZ ? 1 : 0}|A:${mods.arrayCount}:${mods.arrayOffsetX}:${mods.arrayOffsetY}:${mods.arrayOffsetZ}|WF:${mods.wireframeOverlay ? 1 : 0}|W:${waveAmt > 0.001 ? 1 : 0}`
            : 'none';

          if (rec.modifierSig !== sig) {
            rec.modifierSig = sig;
            if (rec.modifierGroup) {
              rec.root.remove(rec.modifierGroup);
              rec.modifierGroup = undefined;
            }
            if (rec.wireOverlay) {
              rec.mesh.remove(rec.wireOverlay);
              rec.wireOverlay.geometry.dispose();
              (rec.wireOverlay.material as THREE.Material).dispose();
              rec.wireOverlay = undefined;
            }

            if (mods && mods.wireframeOverlay) {
              const edges = new THREE.EdgesGeometry(rec.mesh.geometry);
              const line = new THREE.LineSegments(
                edges,
                new THREE.LineBasicMaterial({ color: '#E2E8F0' })
              );
              rec.mesh.add(line);
              rec.wireOverlay = line;
            }

            if (mods && (mods.mirrorX || mods.mirrorY || mods.mirrorZ || mods.arrayCount > 1)) {
              const mg = new THREE.Group();
              const axes: Array<[number, number, number]> = [[1, 1, 1]];
              if (mods.mirrorX) {
                const len = axes.length;
                for (let i = 0; i < len; i++) axes.push([-axes[i][0], axes[i][1], axes[i][2]]);
              }
              if (mods.mirrorY) {
                const len = axes.length;
                for (let i = 0; i < len; i++) axes.push([axes[i][0], -axes[i][1], axes[i][2]]);
              }
              if (mods.mirrorZ) {
                const len = axes.length;
                for (let i = 0; i < len; i++) axes.push([axes[i][0], axes[i][1], -axes[i][2]]);
              }
              const arrCount = Math.min(6, Math.max(1, Math.round(mods.arrayCount)));
              for (let ai = 0; ai < arrCount; ai++) {
                for (let mi = 0; mi < axes.length; mi++) {
                  if (ai === 0 && mi === 0) continue; // original mesh already rendered
                  const [sx, sy, sz] = axes[mi];
                  const clone = new THREE.Mesh(rec.mesh.geometry, rec.material);
                  clone.castShadow = rec.mesh.castShadow;
                  clone.receiveShadow = true;
                  clone.position.set(
                    ai * mods.arrayOffsetX + (sx < 0 ? -1.4 : 0),
                    ai * mods.arrayOffsetY + (sy < 0 ? -1.4 : 0),
                    ai * mods.arrayOffsetZ + (sz < 0 ? -1.4 : 0)
                  );
                  clone.scale.set(sx, sy, sz);
                  clone.userData.ninzyId = node.id;
                  mg.add(clone);
                }
              }
              rec.root.add(mg);
              rec.modifierGroup = mg;
            }
          }
        }
        if (rec.light && node.light) {
          rec.light.color.set(node.light.color);
          rec.light.intensity = node.light.intensity;
          rec.light.castShadow = proj.renderSettings.showShadows && node.light.castShadow;
        }
        if (node.type === 'text3d') {
          const tProps = node.text3d ?? DEFAULT_TEXT3D_PROPS;
          const desiredSig = getText3DGeometrySignature(tProps);
          if (!rec.text3d || rec.text3d.signature !== desiredSig) {
            if (rec.text3d) {
              rec.root.remove(rec.text3d.group);
              rec.text3d.dispose();
            }
            rec.text3d = buildText3DInstance(tProps, node.id);
            rec.root.add(rec.text3d.group);
          }
          rec.text3d.updateShatter(tProps, frame, proj.timeline.durationFrames);
        }
      }
    };

    const applyCameraRigPose = (
      cam: THREE.PerspectiveCamera,
      orb: OrbitControls,
      proj: NinzyProject,
      frame: number,
      nodeMap: Map<string, NodeRecord>
    ) => {
      const rig = proj.cameraRig ?? DEFAULT_CAMERA_RIG;
      if (Math.abs(cam.fov - rig.fov) > 0.05) {
        cam.fov = Math.max(20, Math.min(95, rig.fov));
        cam.updateProjectionMatrix();
      }
      if (rig.mode === 'free') {
        cam.up.set(0, 1, 0);
        return false;
      }

      let targetPos = { x: 0, y: 1.0, z: 0 };
      if (rig.targetNodeId) {
        const rec = nodeMap.get(rig.targetNodeId);
        if (rec) {
          const wp = new THREE.Vector3();
          rec.root.getWorldPosition(wp);
          targetPos = { x: wp.x, y: wp.y, z: wp.z };
        }
      }

      const pose = evaluateCameraRig(rig, frame, proj.timeline.durationFrames, targetPos);
      if (!pose) return false;

      cam.position.set(pose.position.x, pose.position.y, pose.position.z);
      orb.target.set(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
      cam.lookAt(pose.lookAt.x, pose.lookAt.y, pose.lookAt.z);
      if (Math.abs(pose.rollDeg) > 0.01) {
        cam.rotateZ(pose.rollDeg * DEG2RAD);
      }
      return true;
    };

    const buildRecord = (node: NinzySceneNode, glbCache: Map<string, THREE.Object3D>): NodeRecord => {
      const root = new THREE.Group();
      root.name = node.name;
      root.userData.ninzyId = node.id;

      const rec: NodeRecord = { root, type: node.type };

      const geom = createGeometryForType(node.type);
      if (geom) {
        const mat = new THREE.MeshStandardMaterial({
          color: node.material.color,
          metalness: node.material.metalness,
          roughness: node.material.roughness,
          emissive: node.material.emissive,
          emissiveIntensity: node.material.emissiveIntensity,
          opacity: node.material.opacity,
          transparent: node.material.opacity < 0.99,
          wireframe: node.material.wireframe,
          side: node.type === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
        });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.castShadow = node.type !== 'plane';
        mesh.receiveShadow = true;
        mesh.userData.ninzyId = node.id;
        root.add(mesh);
        rec.mesh = mesh;
        rec.material = mat;
      } else if (node.type === 'light_dir') {
        const light = new THREE.DirectionalLight(node.light?.color ?? '#FFFFFF', node.light?.intensity ?? 2.4);
        light.castShadow = node.light?.castShadow ?? true;
        light.shadow.mapSize.set(1024, 1024);
        light.shadow.camera.near = 0.5;
        light.shadow.camera.far = 35;
        light.shadow.camera.left = -8;
        light.shadow.camera.right = 8;
        light.shadow.camera.top = 8;
        light.shadow.camera.bottom = -8;
        light.shadow.bias = -0.0005;
        root.add(light);
        const marker = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.22),
          new THREE.MeshBasicMaterial({ color: '#FDE68A', wireframe: true })
        );
        marker.userData.ninzyId = node.id;
        marker.userData.isEditorHelper = true;
        root.add(marker);
        rec.light = light;
        rec.helper = marker;
      } else if (node.type === 'light_point') {
        const light = new THREE.PointLight(node.light?.color ?? '#38BDF8', node.light?.intensity ?? 18, 22, 1.5);
        root.add(light);
        const marker = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 12, 10),
          new THREE.MeshBasicMaterial({ color: '#38BDF8', wireframe: true })
        );
        marker.userData.ninzyId = node.id;
        marker.userData.isEditorHelper = true;
        root.add(marker);
        rec.light = light;
        rec.helper = marker;
      } else if (node.type === 'camera') {
        const marker = new THREE.Mesh(
          new THREE.ConeGeometry(0.25, 0.5, 4),
          new THREE.MeshBasicMaterial({ color: '#A855F7', wireframe: true })
        );
        marker.rotation.x = Math.PI / 2;
        marker.userData.ninzyId = node.id;
        marker.userData.isEditorHelper = true;
        root.add(marker);
        rec.helper = marker;
      } else if (node.type === 'glb') {
        const cached = glbCache.get(node.id);
        if (cached) {
          root.add(cached);
        }
      } else if (node.type === 'text3d') {
        const tProps = node.text3d ?? DEFAULT_TEXT3D_PROPS;
        const inst = buildText3DInstance(tProps, node.id);
        root.add(inst.group);
        rec.text3d = inst;
      }
      return rec;
    };

    const disposeRecord = (rec: NodeRecord) => {
      if (rec.wireOverlay) {
        rec.wireOverlay.geometry.dispose();
        (rec.wireOverlay.material as THREE.Material).dispose();
      }
      if (rec.modifierGroup) {
        rec.root.remove(rec.modifierGroup);
      }
      if (rec.mesh) {
        rec.mesh.geometry.dispose();
        rec.material?.dispose();
      }
      if (rec.text3d) {
        rec.text3d.dispose();
      }
      if (rec.helper && rec.helper instanceof THREE.Mesh) {
        rec.helper.geometry.dispose();
        if (rec.helper.material instanceof THREE.Material) rec.helper.material.dispose();
      }
      rec.root.removeFromParent();
    };

    useImperativeHandle(ref, () => ({
      async loadGlbFile(file: File, nodeId: string) {
        const api = sceneApiRef.current;
        if (!api) return;
        const url = URL.createObjectURL(file);
        try {
          const loader = new GLTFLoader();
          const gltf = await loader.loadAsync(url);
          const model = gltf.scene;
          const box = new THREE.Box3().setFromObject(model);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z, 0.001);
          const scaleFactor = 2.2 / maxDim;
          model.scale.setScalar(scaleFactor);
          const center = new THREE.Vector3();
          box.getCenter(center);
          model.position.sub(center.multiplyScalar(scaleFactor));
          model.position.y += (size.y * scaleFactor) / 2;
          model.traverse((obj) => {
            obj.userData.ninzyId = nodeId;
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          api.glbCache.set(nodeId, model);
          const rec = api.nodeMap.get(nodeId);
          if (rec) {
            rec.root.clear();
            rec.root.add(model);
          } else {
            api.syncScene(projectRef.current, frameRef.current);
          }
        } finally {
          URL.revokeObjectURL(url);
        }
      },

      async exportSceneGlb(filename: string) {
        const api = sceneApiRef.current;
        if (!api) return;
        const exporter = new GLTFExporter();
        const exportGroup = new THREE.Group();
        exportGroup.name = 'NINZY3D_Export';
        // Export clones of visible geometry nodes without editor helpers
        for (const [id, rec] of api.nodeMap.entries()) {
          if (!rec.root.visible) continue;
          const node = projectRef.current.nodes.find((n) => n.id === id);
          if (!node || node.type === 'light_dir' || node.type === 'light_point' || node.type === 'camera') {
            continue;
          }
          const clone = rec.root.clone(true);
          api.scene.updateMatrixWorld(true);
          rec.root.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);
          exportGroup.add(clone);
        }
        const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
          exporter.parse(
            exportGroup,
            (res) => {
              if (res instanceof ArrayBuffer) resolve(res);
              else reject(new Error('Ekspor GLB tidak menghasilkan biner.'));
            },
            (err) => reject(err),
            { binary: true }
          );
        });
        triggerDownload(new Blob([buffer], { type: 'model/gltf-binary' }), filename);
      },

      async exportVideo({ resolution, fps, onProgress, signal }) {
        const api = sceneApiRef.current;
        if (!api) throw new Error('Viewport 3D belum siap.');
        const { mimeType, extension } = pickSupportedVideoMime();
        const [width, height] = getResolutionDims(resolution);
        const totalFrames = Math.max(1, projectRef.current.timeline.durationFrames);

        const prevWidth = api.renderer.domElement.width;
        const prevHeight = api.renderer.domElement.height;
        const prevPixelRatio = api.renderer.getPixelRatio();
        const prevAspect = api.camera.aspect;
        const prevGridVis = api.grid.visible;
        const gizmoObj = api.gizmo.getHelper();
        const prevGizmoVis = gizmoObj.visible;
        const prevBoxVis = api.selectionBox?.visible ?? false;

        api.isExporting = true;
        api.grid.visible = false;
        gizmoObj.visible = false;
        if (api.selectionBox) api.selectionBox.visible = false;

        const helperVis = new Map<THREE.Object3D, boolean>();
        for (const rec of api.nodeMap.values()) {
          if (rec.helper) {
            helperVis.set(rec.helper, rec.helper.visible);
            rec.helper.visible = false;
          }
        }

        // Clamp offscreen dimensions if software GL is active so export stays responsive
        const isSw = detectSoftwareGl(api.renderer.getContext());
        const targetW = isSw ? Math.min(width, 960) : width;
        const targetH = isSw ? Math.min(height, 540) : height;

        api.renderer.setPixelRatio(1);
        api.renderer.setSize(targetW, targetH, false);
        api.camera.aspect = targetW / targetH;
        api.camera.updateProjectionMatrix();

        const stream = api.renderer.domElement.captureStream(0);
        const videoTrack = stream.getVideoTracks()[0] as MediaStreamTrack & {
          requestFrame?: () => void;
        };
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 })
          : new MediaRecorder(stream);

        const chunks: Blob[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        const stopped = new Promise<void>((resolve) => {
          recorder.onstop = () => resolve();
        });

        try {
          recorder.start(250);
          const stepMs = Math.max(12, Math.round(1000 / fps));
          for (let f = 0; f <= totalFrames; f++) {
            if (signal?.aborted) {
              throw new Error('Ekspor dibatalkan.');
            }
            applyEvaluatedState(api.nodeMap, projectRef.current, f, false);
            applyCameraRigPose(api.camera, api.orbit, projectRef.current, f, api.nodeMap);
            api.renderer.render(api.scene, api.camera);
            if (typeof videoTrack?.requestFrame === 'function') {
              videoTrack.requestFrame();
            }
            onProgress(f / totalFrames, f, totalFrames);
            await new Promise((r) => setTimeout(r, isSw ? 16 : Math.min(stepMs, 28)));
          }
          recorder.stop();
          await stopped;
          const finalMime = mimeType || 'video/webm';
          const blob = new Blob(chunks, { type: finalMime });
          triggerDownload(
            blob,
            `${projectRef.current.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${resolution}_${fps}fps.${extension}`
          );
          return { blob, extension, mimeType: finalMime };
        } finally {
          api.isExporting = false;
          api.grid.visible = prevGridVis;
          gizmoObj.visible = prevGizmoVis;
          if (api.selectionBox) api.selectionBox.visible = prevBoxVis;
          for (const [obj, vis] of helperVis.entries()) obj.visible = vis;
          api.renderer.setPixelRatio(prevPixelRatio);
          api.renderer.setSize(prevWidth / prevPixelRatio, prevHeight / prevPixelRatio, false);
          api.camera.aspect = prevAspect;
          api.camera.updateProjectionMatrix();
          applyEvaluatedState(api.nodeMap, projectRef.current, frameRef.current, false);
          api.renderer.render(api.scene, api.camera);
          stream.getTracks().forEach((t) => t.stop());
        }
      },

      resetCamera() {
        const api = sceneApiRef.current;
        if (!api) return;
        api.camera.position.set(5.5, 4.2, 6.8);
        api.orbit.target.set(0, 1.0, 0);
        api.orbit.update();
      },

      setCameraView(view: NinzyCameraView) {
        const api = sceneApiRef.current;
        if (!api) return;
        api.orbit.target.set(0, 1.0, 0);
        if (view === 'front') api.camera.position.set(0, 1.5, 8.5);
        else if (view === 'right') api.camera.position.set(8.5, 1.5, 0);
        else if (view === 'top') api.camera.position.set(0, 10.5, 0.25);
        else api.camera.position.set(5.5, 4.2, 6.8);
        api.orbit.update();
      },
    }));

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        });
      } catch {
        setContextError('WebGL tidak tersedia di perangkat ini.');
        return;
      }

      const isSw = detectSoftwareGl(renderer.getContext());
      renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !isSw;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(projectRef.current.renderSettings.backgroundColor);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.72;
      roomEnv.dispose();
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
      camera.position.set(5.5, 4.2, 6.8);

      const ambient = new THREE.AmbientLight('#CBD5E1', projectRef.current.renderSettings.ambientIntensity);
      scene.add(ambient);

      const grid = new THREE.GridHelper(24, 24, '#6D28D9', '#1E2230');
      grid.position.y = 0.005;
      scene.add(grid);

      const orbit = new OrbitControls(camera, renderer.domElement);
      orbit.enableDamping = !isSw;
      orbit.dampingFactor = 0.08;
      orbit.target.set(0, 1.0, 0);
      orbit.maxPolarAngle = Math.PI * 0.495;
      orbit.minDistance = 1.2;
      orbit.maxDistance = 40;
      orbit.update();

      const gizmo = new TransformControls(camera, renderer.domElement);
      gizmo.setSize(1.05);
      const gizmoHelper = gizmo.getHelper();
      scene.add(gizmoHelper);

      let draggingGizmo = false;
      gizmo.addEventListener('dragging-changed', (ev) => {
        draggingGizmo = Boolean(ev.value);
        orbit.enabled = !draggingGizmo;
        if (!draggingGizmo && gizmo.object) {
          const nid = gizmo.object.userData.ninzyId as string | undefined;
          if (nid) {
            const obj = gizmo.object;
            onCommitRef.current(nid, {
              position: {
                x: Number(obj.position.x.toFixed(3)),
                y: Number(obj.position.y.toFixed(3)),
                z: Number(obj.position.z.toFixed(3)),
              },
              rotation: {
                x: Number((obj.rotation.x * RAD2DEG).toFixed(2)),
                y: Number((obj.rotation.y * RAD2DEG).toFixed(2)),
                z: Number((obj.rotation.z * RAD2DEG).toFixed(2)),
              },
              scale: {
                x: Number(obj.scale.x.toFixed(3)),
                y: Number(obj.scale.y.toFixed(3)),
                z: Number(obj.scale.z.toFixed(3)),
              },
            });
          }
        }
      });

      const nodeMap = new Map<string, NodeRecord>();
      const glbCache = new Map<string, THREE.Object3D>();
      let selectionBox: THREE.BoxHelper | null = null;

      const syncScene = (proj: NinzyProject, frame: number) => {
        scene.background = new THREE.Color(proj.renderSettings.backgroundColor);
        ambient.intensity = proj.renderSettings.ambientIntensity;
        grid.visible = proj.renderSettings.showGrid;
        if (!isSw) {
          renderer.shadowMap.enabled = proj.renderSettings.showShadows;
        }

        const liveIds = new Set(proj.nodes.map((n) => n.id));
        for (const [id, rec] of Array.from(nodeMap.entries())) {
          if (!liveIds.has(id)) {
            if (gizmo.object === rec.root) gizmo.detach();
            disposeRecord(rec);
            nodeMap.delete(id);
          }
        }

        for (const node of proj.nodes) {
          let rec = nodeMap.get(node.id);
          if (!rec || rec.type !== node.type) {
            if (rec) disposeRecord(rec);
            rec = buildRecord(node, glbCache);
            nodeMap.set(node.id, rec);
            scene.add(rec.root);
          }
          rec.root.name = node.name;
        }

        // Sync parent-child hierarchy cleanly
        for (const node of proj.nodes) {
          const rec = nodeMap.get(node.id);
          if (!rec) continue;
          const desiredParent = node.parentId ? nodeMap.get(node.parentId)?.root ?? scene : scene;
          if (rec.root.parent !== desiredParent) {
            desiredParent.add(rec.root);
          }
        }

        applyEvaluatedState(nodeMap, proj, frame, draggingGizmo);

        // Update selection gizmo & BoxHelper
        const primaryId = selectedIdsRef.current[0];
        const primaryRec = primaryId ? nodeMap.get(primaryId) : undefined;
        const primaryNode = primaryId ? proj.nodes.find((n) => n.id === primaryId) : undefined;

        if (primaryRec && primaryNode && !primaryNode.locked) {
          if (gizmo.object !== primaryRec.root) gizmo.attach(primaryRec.root);
          if (selectionBox) {
            selectionBox.setFromObject(primaryRec.root);
            selectionBox.visible = true;
          } else {
            selectionBox = new THREE.BoxHelper(primaryRec.root, 0xa855f7);
            scene.add(selectionBox);
          }
          if (sceneApiRef.current) sceneApiRef.current.selectionBox = selectionBox;
        } else {
          gizmo.detach();
          if (selectionBox) selectionBox.visible = false;
        }
      };

      const api: {
        scene: THREE.Scene;
        camera: THREE.PerspectiveCamera;
        renderer: THREE.WebGLRenderer;
        orbit: OrbitControls;
        gizmo: TransformControls;
        grid: THREE.GridHelper;
        ambient: THREE.AmbientLight;
        nodeMap: Map<string, NodeRecord>;
        glbCache: Map<string, THREE.Object3D>;
        selectionBox: THREE.BoxHelper | null;
        syncScene: (proj: NinzyProject, frame: number) => void;
        isExporting: boolean;
      } = {
        scene,
        camera,
        renderer,
        orbit,
        gizmo,
        grid,
        ambient,
        nodeMap,
        glbCache,
        selectionBox,
        syncScene,
        isExporting: false,
      };
      sceneApiRef.current = api;

      syncScene(projectRef.current, frameRef.current);

      // Raycast click selection (distinguish click from orbit drag)
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let downX = 0;
      let downY = 0;

      const onPointerDown = (ev: PointerEvent) => {
        downX = ev.clientX;
        downY = ev.clientY;
      };

      const onPointerUp = (ev: PointerEvent) => {
        if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6 || draggingGizmo) return;
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);

        const pickables: THREE.Object3D[] = [];
        for (const rec of nodeMap.values()) {
          if (!rec.root.visible) continue;
          rec.root.traverse((obj) => {
            if (obj instanceof THREE.Mesh && obj.userData.ninzyId) pickables.push(obj);
          });
        }
        const hits = raycaster.intersectObjects(pickables, false);
        if (hits.length > 0) {
          const hitId = hits[0].object.userData.ninzyId as string | undefined;
          onSelectRef.current(hitId ?? null, ev.shiftKey);
        } else {
          onSelectRef.current(null, false);
        }
      };

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      const resize = () => {
        const w = Math.max(container.clientWidth, 1);
        const h = Math.max(container.clientHeight, 1);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      resize();

      let resizeRaf = 0;
      const ro = new ResizeObserver(() => {
        cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(resize);
      });
      ro.observe(container);

      let disposed = false;
      let rafId = 0;
      let timerId = 0;

      const scheduleNext = (cb: () => void) => {
        if (disposed) return;
        if (isSw) {
          timerId = window.setTimeout(() => {
            rafId = requestAnimationFrame(cb);
          }, 50);
        } else {
          rafId = requestAnimationFrame(cb);
        }
      };

      const renderLoop = () => {
        if (disposed) return;
        if (!api.isExporting) {
          const rigActive = applyCameraRigPose(
            camera,
            orbit,
            projectRef.current,
            frameRef.current,
            nodeMap
          );
          orbit.enabled = !rigActive && !draggingGizmo;
          if (!rigActive) {
            orbit.update();
          }
          if (api.selectionBox && api.selectionBox.visible) {
            api.selectionBox.update();
          }
          renderer.render(scene, camera);
        }
        scheduleNext(renderLoop);
      };
      renderLoop();

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        cancelAnimationFrame(resizeRaf);
        clearTimeout(timerId);
        ro.disconnect();
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
        gizmo.dispose();
        orbit.dispose();
        for (const rec of nodeMap.values()) disposeRecord(rec);
        nodeMap.clear();
        envTex.dispose();
        renderer.dispose();
        sceneApiRef.current = null;
      };
    }, []);

    // Sync scene graph, frame evaluation, shading, and selection
    useEffect(() => {
      const api = sceneApiRef.current;
      if (!api || api.isExporting) return;
      api.syncScene(project, currentFrame);
    }, [project, currentFrame, selectedIds, shading]);

    // Sync transform gizmo mode (translate / rotate / scale)
    useEffect(() => {
      const api = sceneApiRef.current;
      if (!api) return;
      api.gizmo.setMode(transformMode);
    }, [transformMode]);

    if (contextError) {
      return (
        <div className="w-full h-full flex items-center justify-center bg-[#090A0F] text-[#CBD5E1] text-sm p-6 text-center">
          {contextError}
        </div>
      );
    }

    return (
      <div
        ref={containerRef}
        className="w-full h-full relative select-none touch-none overflow-hidden bg-[#0A0B10]"
        data-testid="ninzy-viewport-canvas"
      />
    );
  }
);

NinzyViewport.displayName = 'NinzyViewport';
