import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { evaluateSceneAtFrame } from '../domain/animationEngine';
import { evaluateCameraRig } from '../domain/cameraRig';
import { applySimpleDeformToCoords, focalLengthToFovDeg, type NinzyScatterShape } from '../domain/blenderFeatures';
import type {
  NinzyModifiers,
  NinzyProject,
  NinzySceneNode,
  NinzyTransform,
  NinzyViewportShading,
} from '../domain/types';
import {
  buildText3DInstance,
  getText3DGeometrySignature,
  type Text3DInstance,
} from './text3dBuilder';

export type NinzyGizmoMode = 'translate' | 'rotate' | 'scale';
export type NinzyOrthoView = 'front' | 'right' | 'top' | 'persp';

interface NodeRecord {
  nodeId: string;
  object: THREE.Object3D;
  mesh?: THREE.Mesh;
  material?: THREE.MeshStandardMaterial;
  text3d?: Text3DInstance;
  text3dSig?: string;
  basePositions?: Float32Array;
  bevelSig?: string;
  modifierGroup?: THREE.Group;
  edgeLines?: THREE.LineSegments;
  toonOutlineMesh?: THREE.Mesh;
  scatterMesh?: THREE.InstancedMesh;
  scatterSig?: string;
  modifierSig?: string;
  lastShading?: NinzyViewportShading;
  lastOrigColor?: string;
  lastOrigMetalness?: number;
  lastOrigRoughness?: number;
  lastOrigOpacity?: number;
  lastOrigWireframe?: boolean;
}

export interface NinzySceneBridgeCallbacks {
  onSelect?: (nodeId: string | null, additive: boolean) => void;
  onTransformCommit?: (nodeId: string, transform: NinzyTransform) => void;
  onCameraUserTakeover?: () => void;
}

function makePrimitiveGeometry(type: NinzySceneNode['type'], bevel = 0): THREE.BufferGeometry {
  switch (type) {
    case 'sphere':
      return new THREE.SphereGeometry(0.55, 28, 20);
    case 'cylinder':
      return new THREE.CylinderGeometry(0.45, 0.45, 1.1, 28, 8);
    case 'cone':
      return new THREE.ConeGeometry(0.55, 1.15, 28, 8);
    case 'torus':
      return new THREE.TorusGeometry(0.65, 0.2, 18, 36);
    case 'plane':
      return new THREE.PlaneGeometry(1, 1, 12, 12);
    case 'cube':
    default:
      if (bevel > 0.005) {
        return new RoundedBoxGeometry(1, 1, 1, 3, Math.min(0.35, bevel));
      }
      return new THREE.BoxGeometry(1, 1, 1, 6, 6, 6);
  }
}

function makeScatterGeometry(shape: NinzyScatterShape): THREE.BufferGeometry {
  switch (shape) {
    case 'cube':
      return new THREE.BoxGeometry(0.13, 0.13, 0.13);
    case 'sphere':
      return new THREE.SphereGeometry(0.085, 10, 8);
    case 'star': {
      const s = new THREE.Shape();
      const spikes = 5;
      const outer = 0.12;
      const inner = 0.052;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
        if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.036, bevelEnabled: false });
      geo.center();
      return geo;
    }
    case 'octa':
    default:
      return new THREE.OctahedronGeometry(0.105, 0);
  }
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function getModifiersSignature(m: NinzyModifiers | undefined): string {
  if (!m) return 'none';
  return [
    m.mirrorX ? 1 : 0,
    m.mirrorY ? 1 : 0,
    m.mirrorZ ? 1 : 0,
    Math.max(1, Math.min(6, Math.round(m.arrayCount || 1))),
    (m.arrayOffsetX || 0).toFixed(2),
    (m.arrayOffsetY || 0).toFixed(2),
    (m.arrayOffsetZ || 0).toFixed(2),
    m.wireframeOverlay ? 1 : 0,
    m.smoothShading ? 1 : 0,
    (m.waveDisplace || 0).toFixed(2),
    (m.twist || 0).toFixed(1),
    (m.bend || 0).toFixed(1),
    (m.taper || 0).toFixed(2),
    (m.bevel || 0).toFixed(3),
  ].join('|');
}

function getScatterSignature(m: NinzyModifiers | undefined, color: string): string {
  const count = Math.max(0, Math.min(120, Math.round(m?.scatterCount || 0)));
  if (count === 0) return '0';
  return [
    count,
    m?.scatterShape || 'octa',
    (m?.scatterRadius ?? 1.6).toFixed(2),
    (m?.scatterScale ?? 1.0).toFixed(2),
    color,
  ].join('|');
}

function getText3DSignature(node: NinzySceneNode): string {
  return node.text3d ? getText3DGeometrySignature(node.text3d) : 'none';
}

export class NinzySceneBridge {
  public readonly rootGroup = new THREE.Group();
  public readonly helperGroup = new THREE.Group();

  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly orbitControls: OrbitControls;
  private readonly callbacks: NinzySceneBridgeCallbacks;

  private readonly transformControls: TransformControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly records = new Map<string, NodeRecord>();
  private readonly glbLoader = new GLTFLoader();
  private readonly glbCache = new Map<string, THREE.Object3D>();
  private selectionBox: THREE.BoxHelper | null = null;

  private project: NinzyProject | null = null;
  private currentFrame = 0;
  private selectedIds: string[] = [];
  private shading: NinzyViewportShading = 'material';
  private gizmoMode: NinzyGizmoMode = 'translate';
  private cameraRigActive = false;
  private isDraggingGizmo = false;
  private pointerDownPos = { x: 0, y: 0 };
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    renderer: THREE.WebGLRenderer,
    orbitControls: OrbitControls,
    callbacks: NinzySceneBridgeCallbacks = {}
  ) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.orbitControls = orbitControls;
    this.callbacks = callbacks;

    this.rootGroup.name = 'NINZY_Unified_Objects';
    this.helperGroup.name = 'NINZY_Unified_Helpers';
    this.scene.add(this.rootGroup);
    this.scene.add(this.helperGroup);

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setSize(0.75);
    this.transformControls.setMode(this.gizmoMode);
    const tcHelper = (this.transformControls as unknown as { getHelper?: () => THREE.Object3D }).getHelper
      ? (this.transformControls as unknown as { getHelper: () => THREE.Object3D }).getHelper()
      : (this.transformControls as unknown as THREE.Object3D);
    this.helperGroup.add(tcHelper);

    this.transformControls.addEventListener('dragging-changed', this.handleDraggingChanged);
    this.transformControls.addEventListener('objectChange', this.handleObjectChange);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
  }

  private handleDraggingChanged = (event: unknown) => {
    const dragging = Boolean((event as { value?: boolean })?.value);
    this.isDraggingGizmo = dragging;
    this.orbitControls.enabled = !dragging;
    if (!dragging && this.transformControls.object) {
      const nodeId = this.transformControls.object.userData.ninzyNodeId as string | undefined;
      if (nodeId) {
        const obj = this.transformControls.object;
        const r2d = 180 / Math.PI;
        this.callbacks.onTransformCommit?.(nodeId, {
          position: {
            x: Number(obj.position.x.toFixed(3)),
            y: Number(obj.position.y.toFixed(3)),
            z: Number(obj.position.z.toFixed(3)),
          },
          rotation: {
            x: Number((obj.rotation.x * r2d).toFixed(2)),
            y: Number((obj.rotation.y * r2d).toFixed(2)),
            z: Number((obj.rotation.z * r2d).toFixed(2)),
          },
          scale: {
            x: Number(Math.max(0.05, obj.scale.x).toFixed(3)),
            y: Number(Math.max(0.05, obj.scale.y).toFixed(3)),
            z: Number(Math.max(0.05, obj.scale.z).toFixed(3)),
          },
        });
      }
    }
  };

  private handleObjectChange = () => {
    if (this.selectionBox) {
      this.selectionBox.update();
    }
  };

  private handlePointerDown = (ev: PointerEvent) => {
    this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
  };

  private handlePointerUp = (ev: PointerEvent) => {
    if (this.isDraggingGizmo || !this.project) return;
    const dx = Math.abs(ev.clientX - this.pointerDownPos.x);
    const dy = Math.abs(ev.clientY - this.pointerDownPos.y);
    if (dx > 5 || dy > 5) return; // Was an orbit drag, not a click

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.rootGroup.children, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        const nid = (cur.userData?.ninzyNodeId || cur.userData?.ninzyId) as string | undefined;
        if (nid) {
          this.callbacks.onSelect?.(nid, ev.shiftKey);
          return;
        }
        cur = cur.parent;
      }
    }
  };

  public syncState(
    project: NinzyProject | null,
    currentFrame: number,
    selectedIds: string[],
    gizmoMode: NinzyGizmoMode,
    shading: NinzyViewportShading
  ) {
    this.project = project;
    this.currentFrame = currentFrame;
    this.selectedIds = selectedIds;
    this.gizmoMode = gizmoMode;
    this.shading = shading;
    this.cameraRigActive = Boolean(project?.cameraRig && project.cameraRig.mode !== 'free');

    this.transformControls.setMode(gizmoMode);

    if (!project) {
      this.clearAllNodes();
      this.detachSelection();
      return;
    }

    const activeIds = new Set(project.nodes.map((n) => n.id));
    for (const [id, rec] of this.records.entries()) {
      if (!activeIds.has(id)) {
        this.disposeRecord(rec);
        this.records.delete(id);
      }
    }

    for (const node of project.nodes) {
      let rec = this.records.get(node.id);
      if (!rec) {
        rec = this.createRecord(node);
        this.records.set(node.id, rec);
        this.rootGroup.add(rec.object);
      } else if (node.type === 'text3d') {
        const sig = getText3DSignature(node);
        if (rec.text3dSig !== sig) {
          const parent = rec.object.parent ?? this.rootGroup;
          this.disposeRecord(rec);
          rec = this.createRecord(node);
          this.records.set(node.id, rec);
          parent.add(rec.object);
        }
      }
    }

    // Apply parent-child hierarchy cleanly
    for (const node of project.nodes) {
      const rec = this.records.get(node.id);
      if (!rec) continue;
      const desiredParent =
        node.parentId && this.records.has(node.parentId)
          ? this.records.get(node.parentId)!.object
          : this.rootGroup;
      if (rec.object.parent !== desiredParent) {
        desiredParent.add(rec.object);
      }
    }

    // Update transforms, materials, text shatter, modifiers, shading
    this.applyFrameAndVisuals();

    // Sync selection box & TransformControls
    const selId = selectedIds[0];
    const selRec = selId ? this.records.get(selId) : undefined;
    const selNode = selId ? project.nodes.find((n) => n.id === selId) : undefined;
    if (selRec && selNode && !selNode.locked && selNode.visible) {
      this.transformControls.attach(selRec.object);
      if (!this.selectionBox || this.selectionBox.object !== selRec.object) {
        if (this.selectionBox) {
          this.helperGroup.remove(this.selectionBox);
          this.selectionBox.dispose();
        }
        this.selectionBox = new THREE.BoxHelper(selRec.object, 0xa855f7);
        this.helperGroup.add(this.selectionBox);
      } else {
        this.selectionBox.update();
      }
    } else {
      this.detachSelection();
    }
  }

  private detachSelection() {
    this.transformControls.detach();
    if (this.selectionBox) {
      this.helperGroup.remove(this.selectionBox);
      this.selectionBox.dispose();
      this.selectionBox = null;
    }
  }

  private createRecord(node: NinzySceneNode): NodeRecord {
    const wrapper = new THREE.Group();
    wrapper.name = node.name;
    wrapper.userData.ninzyNodeId = node.id;

    if (node.type === 'group') {
      const axes = new THREE.AxesHelper(0.65);
      axes.userData.ninzyNodeId = node.id;
      axes.userData.isNinzyHelper = true;
      wrapper.add(axes);
      // Small translucent diamond core so Empty/Null rig is easy to click in viewport
      const coreGeo = new THREE.OctahedronGeometry(0.11, 0);
      const coreMat = new THREE.MeshBasicMaterial({ color: '#F59E0B', wireframe: true });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.userData.ninzyNodeId = node.id;
      core.userData.isNinzyHelper = true;
      wrapper.add(core);
      return { nodeId: node.id, object: wrapper };
    }

    if (node.type === 'text3d' && node.text3d) {
      const t3d = buildText3DInstance(node.text3d, node.id);
      t3d.group.userData.ninzyNodeId = node.id;
      wrapper.add(t3d.group);
      return {
        nodeId: node.id,
        object: wrapper,
        text3d: t3d,
        text3dSig: getText3DSignature(node),
      };
    }

    if (node.type === 'glb') {
      const cached = this.glbCache.get(node.id);
      if (cached) {
        const clone = cached.clone(true);
        clone.userData.ninzyNodeId = node.id;
        wrapper.add(clone);
      } else {
        const phGeo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
        const phMat = new THREE.MeshStandardMaterial({
          color: '#38BDF8',
          wireframe: true,
        });
        const ph = new THREE.Mesh(phGeo, phMat);
        ph.userData.ninzyNodeId = node.id;
        wrapper.add(ph);
      }
      return { nodeId: node.id, object: wrapper };
    }

    if (node.type === 'light_point' || node.type === 'light_dir') {
      const isDir = node.type === 'light_dir';
      const light = isDir
        ? new THREE.DirectionalLight(node.light?.color || '#FFFFFF', node.light?.intensity ?? 2)
        : new THREE.PointLight(node.light?.color || '#38BDF8', node.light?.intensity ?? 18, 18, 1.4);
      wrapper.add(light);
      const markerGeo = new THREE.SphereGeometry(0.16, 12, 10);
      const markerMat = new THREE.MeshBasicMaterial({ color: node.light?.color || '#38BDF8' });
      const marker = new THREE.Mesh(markerGeo, markerMat);
      marker.userData.ninzyNodeId = node.id;
      marker.userData.isNinzyHelper = true;
      wrapper.add(marker);
      return { nodeId: node.id, object: wrapper };
    }

    if (node.type === 'camera') {
      const camGeo = new THREE.ConeGeometry(0.22, 0.44, 4);
      camGeo.rotateX(Math.PI / 2);
      const camMat = new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#0284C7',
        emissiveIntensity: 0.4,
      });
      const camMesh = new THREE.Mesh(camGeo, camMat);
      camMesh.userData.ninzyNodeId = node.id;
      camMesh.userData.isNinzyHelper = true;
      wrapper.add(camMesh);
      return { nodeId: node.id, object: wrapper };
    }

    // Standard primitive mesh
    const initBevel = node.type === 'cube' ? (node.modifiers?.bevel ?? 0) : 0;
    const geo = makePrimitiveGeometry(node.type, initBevel);
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const basePositions = new Float32Array(posAttr.array as Float32Array);
    const mat = new THREE.MeshStandardMaterial({
      color: node.material.color,
      metalness: node.material.metalness,
      roughness: node.material.roughness,
      emissive: node.material.emissive || '#000000',
      emissiveIntensity: node.material.emissiveIntensity ?? 0,
      opacity: node.material.opacity ?? 1,
      transparent: (node.material.opacity ?? 1) < 1,
      wireframe: Boolean(node.material.wireframe),
      side: node.type === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.ninzyNodeId = node.id;
    wrapper.add(mesh);

    return {
      nodeId: node.id,
      object: wrapper,
      mesh,
      material: mat,
      basePositions,
      bevelSig: initBevel.toFixed(3),
    };
  }

  private applyModifiers(rec: NodeRecord, node: NinzySceneNode) {
    if (!rec.mesh || !rec.material || !rec.basePositions) return;
    const m = node.modifiers;
    const sig = getModifiersSignature(m);

    // Toggle smooth vs flat shading
    const desiredFlat = m ? !m.smoothShading : false;
    if (rec.material.flatShading !== desiredFlat) {
      rec.material.flatShading = desiredFlat;
      rec.material.needsUpdate = true;
    }

    // Geometry Scatter (InstancedMesh) — independent from base mesh signature
    const scatterSig = getScatterSignature(m, node.material.color);
    if (rec.scatterSig !== scatterSig) {
      if (rec.scatterMesh) {
        rec.object.remove(rec.scatterMesh);
        rec.scatterMesh.geometry.dispose();
        (rec.scatterMesh.material as THREE.Material).dispose();
        rec.scatterMesh = undefined;
      }
      const count = Math.max(0, Math.min(120, Math.round(m?.scatterCount || 0)));
      if (count > 0) {
        const sGeo = makeScatterGeometry(m?.scatterShape || 'octa');
        const sMat = new THREE.MeshStandardMaterial({
          color: node.material.color,
          emissive: node.material.emissive && node.material.emissive !== '#000000'
            ? node.material.emissive
            : node.material.color,
          emissiveIntensity: 0.45,
          metalness: 0.55,
          roughness: 0.22,
        });
        const im = new THREE.InstancedMesh(sGeo, sMat, count);
        im.castShadow = false;
        im.receiveShadow = false;
        im.userData.ninzyNodeId = node.id;
        const radius = Math.max(0.6, Math.min(5, m?.scatterRadius ?? 1.6));
        const baseScale = Math.max(0.25, Math.min(2.5, m?.scatterScale ?? 1.0));
        const dummy = new THREE.Object3D();
        for (let i = 0; i < count; i++) {
          const r1 = seededRand(i * 3.1 + 1);
          const r2 = seededRand(i * 7.3 + 2);
          const r3 = seededRand(i * 11.7 + 3);
          const theta = (i / count) * Math.PI * 2 + (r1 - 0.5) * 0.65;
          const phi = (r2 - 0.5) * 1.4;
          const dist = radius * (0.72 + r3 * 0.55);
          dummy.position.set(
            Math.cos(theta) * Math.cos(phi) * dist,
            Math.sin(phi) * dist * 0.72,
            Math.sin(theta) * Math.cos(phi) * dist
          );
          dummy.rotation.set(r1 * Math.PI * 2, r2 * Math.PI * 2, r3 * Math.PI * 2);
          const sc = baseScale * (0.55 + r1 * 0.9);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);
        }
        im.instanceMatrix.needsUpdate = true;
        rec.scatterMesh = im;
        rec.object.add(im);
      }
      rec.scatterSig = scatterSig;
    }

    // Toon / Anime inverted-hull outline
    const wantOutline = Boolean(node.material.toonOutline || node.material.isToon);
    if (wantOutline && !rec.toonOutlineMesh) {
      const outMat = new THREE.MeshBasicMaterial({
        color: '#090A0D',
        side: THREE.BackSide,
      });
      const outMesh = new THREE.Mesh(rec.mesh.geometry, outMat);
      outMesh.scale.setScalar(1.055);
      outMesh.userData.ninzyNodeId = node.id;
      outMesh.userData.isNinzyHelper = true;
      rec.toonOutlineMesh = outMesh;
      rec.mesh.add(outMesh);
    } else if (!wantOutline && rec.toonOutlineMesh) {
      rec.mesh.remove(rec.toonOutlineMesh);
      (rec.toonOutlineMesh.material as THREE.Material).dispose();
      rec.toonOutlineMesh = undefined;
    }

    if (rec.modifierSig === sig) return;

    // 0. Bevel / RoundedBoxGeometry swap for cubes
    if (node.type === 'cube') {
      const bevelVal = Math.max(0, Math.min(0.35, m?.bevel ?? 0));
      const newBevelSig = bevelVal.toFixed(3);
      if (rec.bevelSig !== newBevelSig) {
        const oldGeo = rec.mesh.geometry;
        const newGeo = makePrimitiveGeometry('cube', bevelVal);
        rec.mesh.geometry = newGeo;
        if (rec.toonOutlineMesh) rec.toonOutlineMesh.geometry = newGeo;
        const newPos = newGeo.attributes.position as THREE.BufferAttribute;
        rec.basePositions = new Float32Array(newPos.array as Float32Array);
        rec.bevelSig = newBevelSig;
        oldGeo.dispose();
      }
    }

    // 1. Simple Deform (Twist, Bend, Taper) + Wave Displace vertices
    const geo = rec.mesh.geometry;
    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const wave = m?.waveDisplace ?? 0;
    const twist = m?.twist ?? 0;
    const bend = m?.bend ?? 0;
    const taper = m?.taper ?? 0;
    const hasDeform =
      wave > 0.001 || Math.abs(twist) > 0.1 || Math.abs(bend) > 0.1 || Math.abs(taper) > 0.001;

    if (hasDeform) {
      const base = rec.basePositions;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const bz = base[i * 3 + 2];
        let [dx, dy, dz] = applySimpleDeformToCoords(bx, by, bz, twist, bend, taper);
        if (wave > 0.001) {
          dy += Math.sin(bx * 3.5 + bz * 2.5) * wave * 0.28;
        }
        posAttr.setXYZ(i, dx, dy, dz);
      }
      posAttr.needsUpdate = true;
      geo.computeVertexNormals();
    } else if (rec.modifierSig) {
      (posAttr.array as Float32Array).set(rec.basePositions);
      posAttr.needsUpdate = true;
      geo.computeVertexNormals();
    }

    // 2. Edge Cage wireframe overlay
    if (rec.edgeLines) {
      rec.mesh.remove(rec.edgeLines);
      rec.edgeLines.geometry.dispose();
      (rec.edgeLines.material as THREE.Material).dispose();
      rec.edgeLines = undefined;
    }
    if (m?.wireframeOverlay) {
      const edges = new THREE.EdgesGeometry(geo, 18);
      const lineMat = new THREE.LineBasicMaterial({
        color: '#E2E8F0',
        transparent: true,
        opacity: 0.72,
      });
      rec.edgeLines = new THREE.LineSegments(edges, lineMat);
      rec.edgeLines.userData.ninzyNodeId = node.id;
      rec.mesh.add(rec.edgeLines);
    }

    // 3. Mirror X/Y/Z & Array modifier clones (shared geometry & material)
    if (rec.modifierGroup) {
      rec.object.remove(rec.modifierGroup);
      rec.modifierGroup = undefined;
    }
    const mirrorFlags = [m?.mirrorX ?? false, m?.mirrorY ?? false, m?.mirrorZ ?? false];
    const arrayCount = Math.max(1, Math.min(6, Math.round(m?.arrayCount ?? 1)));
    const hasMirror = mirrorFlags[0] || mirrorFlags[1] || mirrorFlags[2];

    if (hasMirror || arrayCount > 1) {
      const mg = new THREE.Group();
      mg.userData.ninzyNodeId = node.id;
      const ox = m?.arrayOffsetX ?? 1.45;
      const oy = m?.arrayOffsetY ?? 0;
      const oz = m?.arrayOffsetZ ?? 0;

      const mirrorCombos: Array<[number, number, number]> = [];
      const xs = mirrorFlags[0] ? [1, -1] : [1];
      const ys = mirrorFlags[1] ? [1, -1] : [1];
      const zs = mirrorFlags[2] ? [1, -1] : [1];
      for (const sx of xs) {
        for (const sy of ys) {
          for (const sz of zs) {
            mirrorCombos.push([sx, sy, sz]);
          }
        }
      }

      for (let i = 0; i < arrayCount; i++) {
        for (const [sx, sy, sz] of mirrorCombos) {
          if (i === 0 && sx === 1 && sy === 1 && sz === 1) continue;
          const clone = new THREE.Mesh(rec.mesh.geometry, rec.material);
          clone.position.set(
            (i * ox) + (sx === -1 ? -Math.max(1.2, Math.abs(ox) * 1.15) : 0),
            (i * oy) + (sy === -1 ? -Math.max(1.2, Math.abs(oy) * 1.15) : 0),
            (i * oz) + (sz === -1 ? -Math.max(1.2, Math.abs(oz) * 1.15) : 0)
          );
          clone.scale.set(sx, sy, sz);
          clone.castShadow = true;
          clone.receiveShadow = true;
          clone.userData.ninzyNodeId = node.id;
          mg.add(clone);
        }
      }
      rec.modifierGroup = mg;
      rec.object.add(mg);
    }

    rec.modifierSig = sig;
  }

  private applyShading(rec: NodeRecord, node: NinzySceneNode) {
    if (!rec.material) return;
    if (this.shading === 'solid') {
      rec.material.color.set('#CBD5E1');
      rec.material.metalness = 0.08;
      rec.material.roughness = 0.72;
      rec.material.wireframe = false;
      rec.material.opacity = 1;
      rec.material.transparent = false;
      rec.material.emissiveIntensity = 0;
    } else if (this.shading === 'wireframe') {
      rec.material.color.set('#C084FC');
      rec.material.wireframe = true;
      rec.material.opacity = 1;
      rec.material.transparent = false;
      rec.material.emissiveIntensity = 0.25;
    } else if (this.shading === 'xray') {
      rec.material.color.set('#93C5FD');
      rec.material.wireframe = false;
      rec.material.opacity = 0.36;
      rec.material.transparent = true;
      rec.material.emissiveIntensity = 0.12;
    } else {
      rec.material.color.set(node.material.color);
      rec.material.metalness = node.material.metalness;
      rec.material.roughness = node.material.roughness;
      rec.material.emissive.set(node.material.emissive || '#000000');
      rec.material.emissiveIntensity = node.material.emissiveIntensity ?? 0;
      rec.material.opacity = node.material.opacity ?? 1;
      rec.material.transparent = (node.material.opacity ?? 1) < 1;
      rec.material.wireframe = Boolean(node.material.wireframe);
    }
    rec.material.needsUpdate = true;
    rec.lastShading = this.shading;
  }

  private applyFrameAndVisuals() {
    if (!this.project) return;
    const evalScene = evaluateSceneAtFrame(this.project, this.currentFrame);
    const d2r = Math.PI / 180;

    for (const node of this.project.nodes) {
      const rec = this.records.get(node.id);
      if (!rec) continue;
      rec.object.visible = node.visible;

      if (!(this.isDraggingGizmo && this.selectedIds[0] === node.id)) {
        const state = evalScene.nodes[node.id];
        const t = state ? state.transform : node.transform;
        rec.object.position.set(t.position.x, t.position.y, t.position.z);
        rec.object.rotation.set(t.rotation.x * d2r, t.rotation.y * d2r, t.rotation.z * d2r);
        rec.object.scale.set(
          Math.max(0.05, t.scale.x),
          Math.max(0.05, t.scale.y),
          Math.max(0.05, t.scale.z)
        );
      }

      if (rec.material) {
        this.applyShading(rec, node);
      }
      if (rec.mesh) {
        this.applyModifiers(rec, node);
      }
      if (rec.text3d && node.text3d) {
        rec.text3d.updateShatter(node.text3d, this.currentFrame, this.project.timeline.durationFrames);
      }
    }

    if (this.selectionBox) {
      this.selectionBox.update();
    }
  }

  public update(elapsedSec: number) {
    if (this.disposed || !this.project) return;

    // Slowly orbit active Geometry Scatter particle clouds
    for (const rec of this.records.values()) {
      if (rec.scatterMesh) {
        rec.scatterMesh.rotation.y = elapsedSec * 0.42;
        rec.scatterMesh.rotation.x = Math.sin(elapsedSec * 0.25) * 0.14;
      }
    }

    // Apply Blender Camera Lens focal length -> vertical FOV even in Free orbit mode
    const focalMm = this.project.cameraRig?.focalLengthMm;
    if (focalMm && focalMm > 0 && !this.cameraRigActive) {
      const targetFov = focalLengthToFovDeg(focalMm);
      if (Math.abs(this.camera.fov - targetFov) > 0.08) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
    }

    // Apply NINZY 9-preset camera rig when active (not 'free')
    if (this.cameraRigActive && this.project.cameraRig && !this.isDraggingGizmo) {
      const dur = Math.max(1, this.project.timeline.durationFrames);
      const evalScene = evaluateSceneAtFrame(this.project, this.currentFrame);
      let targetPos = { x: 0, y: 0.35, z: 0 };
      if (this.project.cameraRig.targetNodeId) {
        const tNode = evalScene.nodes[this.project.cameraRig.targetNodeId];
        if (tNode) targetPos = { ...tNode.transform.position };
      }
      const rigOut = evaluateCameraRig(this.project.cameraRig, this.currentFrame, dur, targetPos);
      if (rigOut) {
        this.camera.position.set(rigOut.position.x, rigOut.position.y, rigOut.position.z);
        this.orbitControls.target.set(rigOut.lookAt.x, rigOut.lookAt.y, rigOut.lookAt.z);
        this.camera.fov = focalMm && focalMm > 0 ? focalLengthToFovDeg(focalMm) : rigOut.fov;
        this.camera.updateProjectionMatrix();
        this.orbitControls.update();
      }
    }
  }

  public setCameraView(view: NinzyOrthoView) {
    this.callbacks.onCameraUserTakeover?.();
    const target = new THREE.Vector3(0, 0.25, 0);
    if (view === 'front') {
      this.camera.position.set(0, 0.35, 6.2);
    } else if (view === 'right') {
      this.camera.position.set(6.2, 0.35, 0);
    } else if (view === 'top') {
      this.camera.position.set(0, 7.2, 0.01);
    } else {
      this.camera.position.set(0, 0.22, 4.95);
    }
    this.orbitControls.target.copy(target);
    this.orbitControls.update();
  }

  public async importGlbBuffer(nodeId: string, buffer: ArrayBuffer): Promise<void> {
    const gltf = await this.glbLoader.parseAsync(buffer, '');
    this.glbCache.set(nodeId, gltf.scene);
    const existing = this.records.get(nodeId);
    if (existing) {
      while (existing.object.children.length > 0) {
        existing.object.remove(existing.object.children[0]);
      }
      const clone = gltf.scene.clone(true);
      clone.traverse((child) => {
        child.userData.ninzyNodeId = nodeId;
      });
      existing.object.add(clone);
    }
  }

  private disposeRecord(rec: NodeRecord) {
    if (rec.object.parent) {
      rec.object.parent.remove(rec.object);
    }
    if (rec.edgeLines) {
      rec.edgeLines.geometry.dispose();
      (rec.edgeLines.material as THREE.Material).dispose();
    }
    if (rec.toonOutlineMesh) {
      (rec.toonOutlineMesh.material as THREE.Material).dispose();
    }
    if (rec.scatterMesh) {
      rec.scatterMesh.geometry.dispose();
      (rec.scatterMesh.material as THREE.Material).dispose();
    }
    if (rec.modifierGroup) {
      rec.object.remove(rec.modifierGroup);
    }
    if (rec.mesh) {
      rec.mesh.geometry.dispose();
    }
    if (rec.material) {
      rec.material.dispose();
    }
    if (rec.text3d) {
      rec.text3d.dispose();
    }
  }

  private clearAllNodes() {
    for (const rec of this.records.values()) {
      this.disposeRecord(rec);
    }
    this.records.clear();
  }

  public dispose() {
    this.disposed = true;
    this.transformControls.removeEventListener('dragging-changed', this.handleDraggingChanged);
    this.transformControls.removeEventListener('objectChange', this.handleObjectChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.detachSelection();
    this.transformControls.dispose();
    this.clearAllNodes();
    this.scene.remove(this.rootGroup);
    this.scene.remove(this.helperGroup);
  }
}
