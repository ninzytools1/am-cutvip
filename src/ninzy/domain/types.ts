export type NinzyNodeType =
  | 'cube'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'torus'
  | 'plane'
  | 'light_dir'
  | 'light_point'
  | 'camera'
  | 'group'
  | 'glb'
  | 'text3d';

export type NinzyTransformMode = 'translate' | 'rotate' | 'scale';

export type NinzyEasing =
  | 'linear'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | 'bezier'
  | 'overshoot'
  | 'bounce'
  | 'snap';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface NinzyTransform {
  position: Vec3;
  rotation: Vec3; // Euler degrees (XYZ) for inspector UX
  scale: Vec3;
}

export interface NinzyMaterial {
  color: string;
  metalness: number;
  roughness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
  wireframe: boolean;
  preset?: string;
  isToon?: boolean;
  toonOutline?: boolean;
}

export interface NinzyLightProps {
  color: string;
  intensity: number;
  castShadow: boolean;
}

export interface NinzyCameraProps {
  fov: number;
  near: number;
  far: number;
}

export type NinzyText3DMaterialPreset =
  | 'chrome'
  | 'gold'
  | 'neon_purple'
  | 'neon_cyan'
  | 'crimson_fire'
  | 'ice_crystal'
  | 'obsidian';

export type NinzyText3DShatterStyle = 'explode' | 'vortex' | 'drop' | 'wave';

export type NinzyText3DAnimMode =
  | 'explode_reassemble'
  | 'reassemble_intro'
  | 'explode_hold'
  | 'manual';

export interface NinzyText3DProps {
  text: string;
  depth: number;
  bevel: number;
  letterSpacing: number;
  materialPreset: NinzyText3DMaterialPreset;
  shatterStyle: NinzyText3DShatterStyle;
  animMode: NinzyText3DAnimMode;
  shatterAmount: number;
  force: number;
  spin: number;
}

export type NinzyViewportShading = 'material' | 'solid' | 'wireframe' | 'xray';

export interface NinzyModifiers {
  mirrorX: boolean;
  mirrorY: boolean;
  mirrorZ: boolean;
  arrayCount: number; // 1 = off, 2..6 copies
  arrayOffsetX: number;
  arrayOffsetY: number;
  arrayOffsetZ: number;
  wireframeOverlay: boolean;
  smoothShading: boolean;
  waveDisplace: number; // 0 = off, 0..1.0 procedural sine displacement
  // Simple Deform & Bevel
  twist?: number; // degrees (-360..360)
  bend?: number; // degrees (-180..180)
  taper?: number; // -0.9..1.2
  bevel?: number; // 0..0.35 rounded corner radius for cube/box
  // Geometry Scatter (InstancedMesh particles around object)
  scatterCount?: number; // 0..120
  scatterShape?: 'cube' | 'octa' | 'sphere' | 'star';
  scatterRadius?: number; // 1.0..5.0
  scatterScale?: number; // 0.05..0.5
}

export interface NinzySceneNode {
  id: string;
  name: string;
  type: NinzyNodeType;
  parentId: string | null;
  visible: boolean;
  locked: boolean;
  transform: NinzyTransform;
  material: NinzyMaterial;
  light?: NinzyLightProps;
  camera?: NinzyCameraProps;
  text3d?: NinzyText3DProps;
  modifiers?: NinzyModifiers;
  /** Optional Outliner collection name ('Utama', 'Efek', 'Rig', 'Latar'). */
  collection?: string;
  /** Optional asset reference (e.g., embedded data URL or filename for GLB). */
  assetName?: string;
}

export type NinzyTrackProperty =
  | 'position'
  | 'rotation'
  | 'scale'
  | 'color'
  | 'opacity'
  | 'emissiveIntensity'
  | 'fov';

export interface NinzyBezierHandles {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface NinzyKeyframe {
  id: string;
  frame: number;
  value: Vec3 | number | string;
  easing: NinzyEasing;
  bezier?: NinzyBezierHandles;
}

export interface NinzyTrack {
  id: string;
  nodeId: string;
  property: NinzyTrackProperty;
  keyframes: NinzyKeyframe[];
}

export interface NinzyTimelineConfig {
  fps: 24 | 30 | 60;
  durationFrames: number;
  currentFrame: number;
  snapToFrame: boolean;
  zoom: number; // px per frame
  loop: boolean;
}

export type NinzyCameraRigMode =
  | 'free'
  | 'orbit'
  | 'dolly_in'
  | 'dolly_out'
  | 'pan_lr'
  | 'crane_up'
  | 'arc_cinematic'
  | 'handheld'
  | 'follow_target';

export interface NinzyCameraRigSettings {
  mode: NinzyCameraRigMode;
  speed: number;
  radius: number;
  height: number;
  shake: number;
  fov: number;
  targetNodeId: string | null;
  focalLengthMm?: number; // 16 | 24 | 35 | 50 | 85 | 135
  dofEnabled?: boolean;
  dofBlur?: number; // 0..1
  dofFocusDist?: number; // 1..20
}

export interface NinzyRenderSettings {
  resolution: '720p' | '1080p' | '1440p';
  fps: 24 | 30 | 60;
  showGrid: boolean;
  showShadows: boolean;
  backgroundColor: string;
  ambientIntensity: number;
}

export interface NinzyProject {
  schemaVersion: 1;
  format: 'NINZY3D';
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  nodes: NinzySceneNode[];
  tracks: NinzyTrack[];
  timeline: NinzyTimelineConfig;
  renderSettings: NinzyRenderSettings;
  cameraRig?: NinzyCameraRigSettings;
}

export interface NinzyProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  nodeCount: number;
  trackCount: number;
  fps: 24 | 30 | 60;
  durationFrames: number;
}

export interface EvaluatedNodeState {
  transform: NinzyTransform;
  material: NinzyMaterial;
  fov?: number;
}

export interface EvaluatedScene {
  frame: number;
  nodes: Record<string, EvaluatedNodeState>;
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const s4 = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
  return `${s4()}${s4()}-${s4()}-4${s4().slice(1)}-${s4()}-${s4()}${s4()}${s4()}`;
}

export function defaultMaterial(color = '#8B5CF6'): NinzyMaterial {
  return {
    color,
    metalness: 0.28,
    roughness: 0.35,
    emissive: '#000000',
    emissiveIntensity: 0,
    opacity: 1,
    wireframe: false,
  };
}

export function defaultTransform(
  position: Partial<Vec3> = {},
  rotation: Partial<Vec3> = {},
  scale: Partial<Vec3> = {}
): NinzyTransform {
  return {
    position: { x: position.x ?? 0, y: position.y ?? 0, z: position.z ?? 0 },
    rotation: { x: rotation.x ?? 0, y: rotation.y ?? 0, z: rotation.z ?? 0 },
    scale: { x: scale.x ?? 1, y: scale.y ?? 1, z: scale.z ?? 1 },
  };
}

const DEFAULT_NAMES: Record<NinzyNodeType, string> = {
  cube: 'Kubus',
  sphere: 'Bola',
  cylinder: 'Silinder',
  cone: 'Kerucut',
  torus: 'Torus',
  plane: 'Bidang',
  light_dir: 'Lampu Utama',
  light_point: 'Lampu Titik',
  camera: 'Kamera',
  group: 'Grup',
  glb: 'Model GLB',
  text3d: 'Teks 3D',
};

const DEFAULT_COLORS: Partial<Record<NinzyNodeType, string>> = {
  cube: '#8B5CF6',
  sphere: '#38BDF8',
  cylinder: '#A855F7',
  cone: '#6366F1',
  torus: '#C084FC',
  plane: '#1F2430',
  glb: '#E2E8F0',
  text3d: '#F1F5F9',
};

export function createNode(
  type: NinzyNodeType,
  overrides: Partial<NinzySceneNode> = {}
): NinzySceneNode {
  const basePosY =
    type === 'plane'
      ? 0
      : type === 'light_dir'
        ? 6
        : type === 'light_point'
          ? 3.5
          : type === 'camera'
            ? 2.4
            : type === 'text3d'
              ? 1.5
              : 0.8;
  const baseScale = type === 'plane' ? { x: 10, y: 1, z: 10 } : { x: 1, y: 1, z: 1 };
  const node: NinzySceneNode = {
    id: overrides.id ?? createUuid(),
    name: overrides.name ?? DEFAULT_NAMES[type],
    type,
    parentId: overrides.parentId ?? null,
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    transform: overrides.transform ?? defaultTransform({ y: basePosY }, type === 'plane' ? { x: -90 } : {}, baseScale),
    material: overrides.material ?? defaultMaterial(DEFAULT_COLORS[type] ?? '#94A3B8'),
  };
  if (type === 'plane' && !overrides.material) {
    node.material.roughness = 0.85;
    node.material.metalness = 0.1;
  }
  if (type === 'light_dir' || type === 'light_point') {
    node.light = overrides.light ?? {
      color: type === 'light_dir' ? '#FFFFFF' : '#38BDF8',
      intensity: type === 'light_dir' ? 2.4 : 18,
      castShadow: type === 'light_dir',
    };
  }
  if (type === 'camera') {
    node.camera = overrides.camera ?? { fov: 48, near: 0.1, far: 150 };
  }
  if (type === 'text3d') {
    node.text3d = overrides.text3d ?? {
      text: 'NINZY',
      depth: 0.38,
      bevel: 0.04,
      letterSpacing: 0.14,
      materialPreset: 'chrome',
      shatterStyle: 'explode',
      animMode: 'explode_reassemble',
      shatterAmount: 0,
      force: 2.8,
      spin: 2.2,
    };
  }
  if (overrides.assetName) {
    node.assetName = overrides.assetName;
  }
  if (overrides.modifiers) {
    node.modifiers = { ...overrides.modifiers };
  }
  if (overrides.collection) {
    node.collection = overrides.collection;
  }
  return node;
}

export function createStarterProject(name = 'Proyek NINZY Baru'): NinzyProject {
  const now = new Date().toISOString();
  const floor = createNode('plane', {
    id: 'floor-main',
    name: 'Lantai Studio',
    transform: defaultTransform({ x: 0, y: 0, z: 0 }, { x: -90, y: 0, z: 0 }, { x: 14, y: 14, z: 1 }),
    material: {
      color: '#12151C',
      metalness: 0.2,
      roughness: 0.78,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
      wireframe: false,
    },
  });
  const cube = createNode('cube', {
    id: 'hero-cube',
    name: 'Kubus Hero',
    transform: defaultTransform({ x: -1.4, y: 0.9, z: 0 }, { x: 0, y: 25, z: 0 }, { x: 1.15, y: 1.15, z: 1.15 }),
    material: {
      color: '#8B5CF6',
      metalness: 0.35,
      roughness: 0.26,
      emissive: '#4C1D95',
      emissiveIntensity: 0.22,
      opacity: 1,
      wireframe: false,
    },
  });
  const torus = createNode('torus', {
    id: 'hero-torus',
    name: 'Cincin Energi',
    transform: defaultTransform({ x: 1.35, y: 1.15, z: -0.2 }, { x: 20, y: -30, z: 0 }, { x: 0.85, y: 0.85, z: 0.85 }),
    material: {
      color: '#38BDF8',
      metalness: 0.68,
      roughness: 0.2,
      emissive: '#0284C7',
      emissiveIntensity: 0.35,
      opacity: 1,
      wireframe: false,
    },
  });
  const sphere = createNode('sphere', {
    id: 'orbit-sphere',
    name: 'Bola Orbit',
    parentId: 'hero-torus',
    transform: defaultTransform({ x: 0, y: 1.35, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0.48, y: 0.48, z: 0.48 }),
    material: {
      color: '#C084FC',
      metalness: 0.55,
      roughness: 0.18,
      emissive: '#7E22CE',
      emissiveIntensity: 0.28,
      opacity: 1,
      wireframe: false,
    },
  });
  const keyLight = createNode('light_dir', {
    id: 'key-light',
    name: 'Key Light',
    transform: defaultTransform({ x: 5, y: 8, z: 6 }),
    light: { color: '#FFFFFF', intensity: 2.5, castShadow: true },
  });
  const rimLight = createNode('light_point', {
    id: 'rim-light',
    name: 'Rim Biru',
    transform: defaultTransform({ x: -4.5, y: 3.5, z: -3.5 }),
    light: { color: '#38BDF8', intensity: 22, castShadow: false },
  });

  const tracks: NinzyTrack[] = [
    {
      id: 'trk-cube-rot',
      nodeId: 'hero-cube',
      property: 'rotation',
      keyframes: [
        { id: 'kf-c1', frame: 0, value: { x: 0, y: 0, z: 0 }, easing: 'easeInOut' },
        { id: 'kf-c2', frame: 60, value: { x: 0, y: 180, z: 0 }, easing: 'easeInOut' },
        { id: 'kf-c3', frame: 120, value: { x: 0, y: 360, z: 0 }, easing: 'easeInOut' },
      ],
    },
    {
      id: 'trk-cube-pos',
      nodeId: 'hero-cube',
      property: 'position',
      keyframes: [
        { id: 'kf-cp1', frame: 0, value: { x: -1.4, y: 0.9, z: 0 }, easing: 'easeInOut' },
        { id: 'kf-cp2', frame: 60, value: { x: -1.4, y: 1.55, z: 0 }, easing: 'easeInOut' },
        { id: 'kf-cp3', frame: 120, value: { x: -1.4, y: 0.9, z: 0 }, easing: 'easeInOut' },
      ],
    },
    {
      id: 'trk-torus-rot',
      nodeId: 'hero-torus',
      property: 'rotation',
      keyframes: [
        { id: 'kf-t1', frame: 0, value: { x: 15, y: 0, z: 0 }, easing: 'linear' },
        { id: 'kf-t2', frame: 120, value: { x: 15, y: 360, z: 180 }, easing: 'linear' },
      ],
    },
  ];

  return {
    schemaVersion: 1,
    format: 'NINZY3D',
    id: createUuid(),
    name,
    createdAt: now,
    updatedAt: now,
    nodes: [floor, cube, torus, sphere, keyLight, rimLight],
    tracks,
    timeline: {
      fps: 30,
      durationFrames: 120,
      currentFrame: 0,
      snapToFrame: true,
      zoom: 6,
      loop: true,
    },
    renderSettings: {
      resolution: '1080p',
      fps: 30,
      showGrid: true,
      showShadows: true,
      backgroundColor: '#0A0B10',
      ambientIntensity: 0.45,
    },
  };
}

export function createEmptyProject(name = 'Scene Kosong'): NinzyProject {
  const now = new Date().toISOString();
  const floor = createNode('plane', {
    id: 'floor-main',
    name: 'Lantai Studio',
    transform: defaultTransform({ x: 0, y: 0, z: 0 }, { x: -90, y: 0, z: 0 }, { x: 14, y: 14, z: 1 }),
    material: {
      color: '#12151C',
      metalness: 0.2,
      roughness: 0.78,
      emissive: '#000000',
      emissiveIntensity: 0,
      opacity: 1,
      wireframe: false,
    },
  });
  const keyLight = createNode('light_dir', {
    id: 'key-light',
    name: 'Key Light',
    transform: defaultTransform({ x: 5, y: 8, z: 6 }),
    light: { color: '#FFFFFF', intensity: 2.5, castShadow: true },
  });
  const rimLight = createNode('light_point', {
    id: 'rim-light',
    name: 'Rim Biru',
    transform: defaultTransform({ x: -4.5, y: 3.5, z: -3.5 }),
    light: { color: '#38BDF8', intensity: 22, castShadow: false },
  });

  return {
    schemaVersion: 1,
    format: 'NINZY3D',
    id: createUuid(),
    name,
    createdAt: now,
    updatedAt: now,
    nodes: [floor, keyLight, rimLight],
    tracks: [],
    timeline: {
      fps: 30,
      durationFrames: 120,
      currentFrame: 0,
      snapToFrame: true,
      zoom: 6,
      loop: true,
    },
    renderSettings: {
      resolution: '1080p',
      fps: 30,
      showGrid: true,
      showShadows: true,
      backgroundColor: '#0A0B10',
      ambientIntensity: 0.45,
    },
  };
}
