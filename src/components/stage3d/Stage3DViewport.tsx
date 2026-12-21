import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  NinzySceneBridge,
  type NinzyGizmoMode,
  type NinzyOrthoView,
} from '../../ninzy/engine/NinzySceneBridge';
import type {
  NinzyProject,
  NinzyTransform,
  NinzyViewportShading,
} from '../../ninzy/domain/types';
import {
  COLOR_GRADE_PRESETS,
  Z_UNIT_TO_WORLD,
  computeLayerFanSpreadOffset,
  computeLayerIdleMotionOffset,
  computeLayerShatterTransform,
  computeLayerZDepth,
  evaluateBeatPulse,
  generateNormalMapFromRgba,
  type AuraModeId,
  type CameraPresetId,
  type ColorGradeId,
  type IdleMotionId,
  type ProceduralPropId,
  type ShaderPresetId,
  type ShatterMode,
  type StagePresetId,
} from '../../core/depthStageMath';
import { evaluateCameraRigAt } from '../../core/cameraRigSync';
import {
  applyInstantShaderMode,
  buildAuraParticles,
  buildChromeTitleRig,
  buildProceduralProp,
  buildShockwaveFx,
  buildSpeedLinesFx,
  buildStageEnvironment,
  type StageBuildResult,
} from '../../core/threeSceneBuilders';
import type { GroupId, SliceProject } from '../../core/types';
import {
  computeCurvedScreenParams,
  evaluateMultiShotTimeline,
  getBackdropClearParams,
  mapAudioToStageModulation,
  buildPostFxCssFilter,
  type AudioEnergySample,
  type CameraShotKeyframe,
  type CustomBackdropConfig,
  type GroupPoseMap,
  type PostFxConfig,
  type VideoBackdropMode,
} from '../../core/stage3dStudioPro';
import type { StageAudioAnalyzer } from '../../core/audioAnalyzer';
import {
  resolveCatalog3DOverrides,
  type Catalog3DResolvedState,
} from '../../core/catalog3d200';
import {
  buildCatalogArchitectureAssembly,
  buildCatalogParticlesAssembly,
  buildCatalogUtilitiesAssembly,
  type CatalogModuleBuild,
} from '../../core/catalog3d200Scene';
import {
  exportGroupsToGlb,
  exportGroupsToObj,
  type ModelExportFormat,
  type ModelExportStats,
} from '../../core/model3dExporter';

export type StageNavMode = 'orbit' | 'pan' | 'move_char';

export interface Stage3DConfig {
  stagePreset: StagePresetId;
  zSpread: number; // 0..2.5
  fanSpreadX: number; // 0..1.5
  charOffsetX: number; // -3..3
  charOffsetY: number; // -1.5..2
  charOffsetZ: number; // -3..3
  navMode: StageNavMode;
  floorReflectivity: number; // 0..1
  showFloorGrid: boolean;
  fogDensityScale: number; // 0..2
  shatterMode: ShatterMode;
  shatterProgress: number; // 0..1
  autoDropShatter: boolean;
  idleMotion: IdleMotionId;
  beatPulseEnabled: boolean;
  beatBpm: number; // 60..200
  auraMode: AuraModeId;
  fxSpeedLines: boolean;
  fxShockwave: boolean;
  cameraPreset: CameraPresetId;
  cameraPlaying: boolean;
  cameraProgress: number; // 0..1
  cameraDurationMs: number;
  cameraOrbitIntensity: number; // 0.5..1.8
  cameraShake: number; // 0..1
  turntableSpin: boolean;
  shaderMode: ShaderPresetId;
  enableAutoNormal: boolean;
  wireframeOverlay: boolean;
  keyLightHex: string;
  keyLightIntensity: number;
  keyLightAngleDeg: number;
  rimLightHex: string;
  rimLightIntensity: number;
  rimLightAngleDeg: number;
  autoSpinLights: boolean;
  colorGrade: ColorGradeId;
  cinemaBars: boolean;
  proceduralProp: ProceduralPropId;
  chromeTitleText: string;
  chromeTitleEnabled: boolean;
  chromeTitlePlacement: 'halo' | 'crest';
  highQualityRender: boolean; // false = Preview (0.7x/30fps), true = Final (1080p/60fps)
  // New Pro 3D Features (#1, #2, #4, #6, #7, #8)
  cameraShots: CameraShotKeyframe[];
  timelineActive: boolean;
  timelinePlaying: boolean;
  timelineProgress: number; // 0..1
  timelineDurationMs: number;
  audioReactiveEnabled: boolean;
  audioSensitivity: number; // 0.3..2.5
  groupPoses: GroupPoseMap;
  videoBackdropMode: VideoBackdropMode;
  previewBackdropMode: boolean;
  recordDurationSec: number; // 3 | 5 | 8
  postFx: PostFxConfig;
  customBackdrop: CustomBackdropConfig;
  // 200+ Unique 3D Feature Catalog
  catalogActiveIds: string[];
}

export interface Stage3DHandle {
  loadGlbBuffer: (buffer: ArrayBuffer, filename: string) => Promise<string>;
  clearGlbModel: () => void;
  resetCameraAndRig: () => void;
  getCurrentCameraShot: () => Omit<CameraShotKeyframe, 'id' | 'label' | 'ease'>;
  applyCameraShot: (shot: CameraShotKeyframe) => void;
  captureMultiPassPngs: (width: number, height: number) => {
    backgroundPng: string;
    characterPng: string;
    foregroundPng: string;
    depthMaskPng: string;
  };
  captureChromeTitlePng: (width: number, height: number) => string;
  captureTurntableSheetPng: (size: number) => string;
  captureNormalMapPng: () => string | null;
  recordCameraClipWebm: (
    width: number,
    height: number,
    fps: number,
    onProgress?: (pct: number) => void
  ) => Promise<Blob>;
  exportModel3D: (
    format: ModelExportFormat,
    includeProps: boolean,
    baseFilename?: string
  ) => Promise<{ blob: Blob; stats: ModelExportStats }>;
  setCameraView: (view: NinzyOrthoView) => void;
  importNinzyGlb: (nodeId: string, buffer: ArrayBuffer) => Promise<void>;
}

interface Stage3DViewportProps {
  project: SliceProject | null;
  config: Stage3DConfig;
  audioAnalyzer?: StageAudioAnalyzer | null;
  onCameraProgressSync?: (progress: number) => void;
  onTimelineProgressSync?: (progress: number) => void;
  onUserCameraTakeover?: () => void;
  onCharOffsetChange?: (x: number, y: number) => void;
  ninzyProject?: NinzyProject | null;
  ninzyFrame?: number;
  ninzySelectedIds?: string[];
  ninzyGizmoMode?: NinzyGizmoMode;
  ninzyShading?: NinzyViewportShading;
  onNinzySelect?: (nodeId: string | null, additive: boolean) => void;
  onNinzyTransformCommit?: (nodeId: string, transform: NinzyTransform) => void;
  onNinzyCameraTakeover?: () => void;
}

const GROUP_PIVOT_COORDS: Record<GroupId, [number, number, number]> = {
  A: [0, 0.42, 0.08],
  B: [0, 0.42, 0.08],
  C: [0, 0.42, 0.05],
  D: [0, 0.35, -0.35],
  E: [0, -0.05, 0],
  F: [0, 0.12, 0.02],
  G: [0, -0.45, 0],
};

interface LayerRigNode {
  wrapper: THREE.Group;
  midExtrude: THREE.Mesh;
  frontMat: THREE.MeshPhysicalMaterial;
  rimMat: THREE.MeshStandardMaterial;
  normalMapTex: THREE.DataTexture;
  baseX: number;
  baseY: number;
  baseZ: number;
  worldW: number;
  worldH: number;
  index: number;
  layer: SliceProject['layers'][number];
}

// Module-level reusable math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const Stage3DViewport = forwardRef<Stage3DHandle, Stage3DViewportProps>(
  function Stage3DViewport(
    {
      project,
      config,
      audioAnalyzer,
      onCameraProgressSync,
      onTimelineProgressSync,
      onUserCameraTakeover,
      onCharOffsetChange,
      ninzyProject = null,
      ninzyFrame = 0,
      ninzySelectedIds = [],
      ninzyGizmoMode = 'translate',
      ninzyShading = 'material',
      onNinzySelect,
      onNinzyTransformCommit,
      onNinzyCameraTakeover,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement>(null);
    const configRef = useRef<Stage3DConfig>(config);
    configRef.current = config;
    const catalogResolved = useMemo(
      () => resolveCatalog3DOverrides(config.catalogActiveIds),
      [config.catalogActiveIds]
    );
    const catalogRef = useRef<Catalog3DResolvedState>(catalogResolved);
    catalogRef.current = catalogResolved;
    const audioRef = useRef<StageAudioAnalyzer | null | undefined>(audioAnalyzer);
    audioRef.current = audioAnalyzer;
    const onCamSyncRef = useRef(onCameraProgressSync);
    onCamSyncRef.current = onCameraProgressSync;
    const onTimelineSyncRef = useRef(onTimelineProgressSync);
    onTimelineSyncRef.current = onTimelineProgressSync;
    const onTakeoverRef = useRef(onUserCameraTakeover);
    onTakeoverRef.current = onUserCameraTakeover;
    const onCharOffsetRef = useRef(onCharOffsetChange);
    onCharOffsetRef.current = onCharOffsetChange;
    const onNinzySelectRef = useRef(onNinzySelect);
    onNinzySelectRef.current = onNinzySelect;
    const onNinzyTransformRef = useRef(onNinzyTransformCommit);
    onNinzyTransformRef.current = onNinzyTransformCommit;
    const onNinzyCamTakeoverRef = useRef(onNinzyCameraTakeover);
    onNinzyCamTakeoverRef.current = onNinzyCameraTakeover;
    const glitchLayerRef = useRef<HTMLDivElement>(null);
    const dragStateRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
      active: false,
      lastX: 0,
      lastY: 0,
    });

    // Live scene references for imperative captures & reactive updates
    const engineRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      isSoftwareGl: boolean;
      characterRoot: THREE.Group;
      groupPivots: Record<GroupId, THREE.Group>;
      propsRoot: THREE.Group;
      glbRoot: THREE.Group;
      titleRoot: THREE.Group;
      fxRoot: THREE.Group;
      backdropRoot: THREE.Group;
      backdropTex: THREE.Texture | null;
      backdropAspect: number;
      backdropDisposables: Array<{ dispose: () => void }>;
      keyLight: THREE.PointLight;
      rimLight: THREE.PointLight;
      hemiLight: THREE.HemisphereLight;
      fillLight: THREE.DirectionalLight;
      catalogArchRoot: THREE.Group;
      catalogParticlesRoot: THREE.Group;
      catalogUtilsRoot: THREE.Group;
      lightGizmosRoot: THREE.Group;
      pivotMarkersRoot: THREE.Group;
      keyGizmoMesh: THREE.Mesh;
      rimGizmoMesh: THREE.Mesh;
      catalogArchBuild: CatalogModuleBuild | null;
      catalogParticlesBuild: CatalogModuleBuild | null;
      catalogUtilsBuild: CatalogModuleBuild | null;
      stageBuild: StageBuildResult | null;
      stageBackground: THREE.Color | THREE.Texture | null;
      propBuild: { group: THREE.Group; dispose: () => void } | null;
      auraBuild: {
        group: THREE.Group;
        update: (dt: number, elapsed: number) => void;
        dispose: () => void;
      } | null;
      speedLinesBuild: {
        group: THREE.Group;
        update: (dt: number) => void;
        dispose: () => void;
      } | null;
      shockwaveBuild: {
        group: THREE.Group;
        update: (elapsed: number, beatBoost: number) => void;
        dispose: () => void;
      } | null;
      titleBuild: {
        group: THREE.Group;
        update: (elapsed: number) => void;
        dispose: () => void;
      } | null;
      layerNodes: LayerRigNode[];
      layerDisposables: Array<{ dispose: () => void }>;
      normalTexture: THREE.DataTexture | null;
      normalCanvasDataUrl: string | null;
      canvasWidth: number;
      canvasHeight: number;
      elapsed: number;
      camProgress: number;
      timelineProgress: number;
      userInteracting: boolean;
      lastAudioEnergy: AudioEnergySample;
      requestRender: () => void;
      ninzyBridge: NinzySceneBridge;
    } | null>(null);

    // 1. Initialize Three.js Renderer, Camera, RoomEnvironment, Dual-Neon Lights, and Loop once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      const width = Math.max(160, container.clientWidth || 640);
      const height = Math.max(120, container.clientHeight || 360);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.setPixelRatio(
        isSoftwareGl
          ? 1
          : Math.min(window.devicePixelRatio || 1, configRef.current.highQualityRender ? 2 : 1.15)
      );
      renderer.setSize(width, height, false);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.position = 'absolute';
      renderer.domElement.style.inset = '0';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();

      // Baked Studio Environment Reflection via RoomEnvironment + PMREMGenerator (zero raytracing)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      roomEnv.dispose();
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 80);
      camera.position.set(0, 0.22, 4.95);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0.12, 0);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.enableRotate = true;
      controls.enablePan = true;
      controls.enableZoom = true;
      controls.screenSpacePanning = true;
      controls.panSpeed = 1.25;
      controls.rotateSpeed = 1.0;
      controls.zoomSpeed = 1.15;
      controls.minDistance = 0.6;
      controls.maxDistance = 16;
      controls.minPolarAngle = 0.04;
      controls.maxPolarAngle = Math.PI * 0.98;
      controls.update();

      // Moody Studio Fill + Dual-Neon Real-Time Lights
      const hemi = new THREE.HemisphereLight('#94a3b8', '#020617', 0.48);
      const frontFill = new THREE.DirectionalLight('#f8fafc', 0.68);
      frontFill.position.set(0.5, 2.0, 3.8);

      const keyLight = new THREE.PointLight(configRef.current.keyLightHex, 22, 16, 1.4);
      keyLight.position.set(2.4, 1.2, 2.2);

      const rimLight = new THREE.PointLight(configRef.current.rimLightHex, 24, 16, 1.4);
      rimLight.position.set(-2.4, 1.4, -1.8);

      scene.add(hemi, frontFill, keyLight, rimLight);

      const characterRoot = new THREE.Group();
      characterRoot.name = 'Pass_Character';
      const groupPivots = {} as Record<GroupId, THREE.Group>;
      (Object.keys(GROUP_PIVOT_COORDS) as GroupId[]).forEach((gid) => {
        const g = new THREE.Group();
        g.name = `RigGroup_${gid}`;
        const [px, py, pz] = GROUP_PIVOT_COORDS[gid];
        g.position.set(px, py, pz);
        groupPivots[gid] = g;
        characterRoot.add(g);
      });
      const propsRoot = new THREE.Group();
      propsRoot.name = 'Pass_Foreground_Props';
      const glbRoot = new THREE.Group();
      glbRoot.name = 'Pass_GLB_Imported';
      const titleRoot = new THREE.Group();
      titleRoot.name = 'Pass_Foreground_Title';
      const fxRoot = new THREE.Group();
      fxRoot.name = 'Pass_FX_Overlay';
      const backdropRoot = new THREE.Group();
      backdropRoot.name = 'Pass_Custom_Backdrop';
      const catalogArchRoot = new THREE.Group();
      catalogArchRoot.name = 'Catalog_Architecture_Root';
      const catalogParticlesRoot = new THREE.Group();
      catalogParticlesRoot.name = 'Catalog_Particles_Root';
      const catalogUtilsRoot = new THREE.Group();
      catalogUtilsRoot.name = 'Catalog_Utilities_Root';

      const lightGizmosRoot = new THREE.Group();
      lightGizmosRoot.name = 'Catalog_Light_Gizmos';
      const gizmoGeo = new THREE.SphereGeometry(0.11, 10, 10);
      const keyGizmoMat = new THREE.MeshBasicMaterial({ color: configRef.current.keyLightHex });
      const rimGizmoMat = new THREE.MeshBasicMaterial({ color: configRef.current.rimLightHex });
      const keyGizmoMesh = new THREE.Mesh(gizmoGeo, keyGizmoMat);
      const rimGizmoMesh = new THREE.Mesh(gizmoGeo, rimGizmoMat);
      lightGizmosRoot.add(keyGizmoMesh, rimGizmoMesh);
      lightGizmosRoot.visible = false;

      const pivotMarkersRoot = new THREE.Group();
      pivotMarkersRoot.name = 'Catalog_Pivot_Markers';
      const pvGeo = new THREE.OctahedronGeometry(0.055, 0);
      const pvColors: Record<GroupId, string> = {
        A: '#f43f5e', B: '#fb923c', C: '#facc15', D: '#22c55e', E: '#38bdf8', F: '#818cf8', G: '#e879f9',
      };
      const pvMats: THREE.MeshBasicMaterial[] = [];
      (Object.keys(GROUP_PIVOT_COORDS) as GroupId[]).forEach((gid) => {
        const pm = new THREE.MeshBasicMaterial({ color: pvColors[gid], depthTest: false });
        pvMats.push(pm);
        const mesh = new THREE.Mesh(pvGeo, pm);
        const [px, py, pz] = GROUP_PIVOT_COORDS[gid];
        mesh.position.set(px, py, pz);
        pivotMarkersRoot.add(mesh);
      });
      pivotMarkersRoot.visible = false;

      scene.add(
        backdropRoot,
        catalogArchRoot,
        catalogParticlesRoot,
        catalogUtilsRoot,
        characterRoot,
        propsRoot,
        glbRoot,
        titleRoot,
        fxRoot,
        lightGizmosRoot,
        pivotMarkersRoot
      );

      const stageBuild = buildStageEnvironment(configRef.current.stagePreset, scene);

      const eng = {
        renderer,
        scene,
        camera,
        controls,
        isSoftwareGl,
        characterRoot,
        groupPivots,
        propsRoot,
        glbRoot,
        titleRoot,
        fxRoot,
        backdropRoot,
        backdropTex: null as THREE.Texture | null,
        backdropAspect: 16 / 9,
        backdropDisposables: [] as Array<{ dispose: () => void }>,
        keyLight,
        rimLight,
        hemiLight: hemi,
        fillLight: frontFill,
        catalogArchRoot,
        catalogParticlesRoot,
        catalogUtilsRoot,
        lightGizmosRoot,
        pivotMarkersRoot,
        keyGizmoMesh,
        rimGizmoMesh,
        catalogArchBuild: null as CatalogModuleBuild | null,
        catalogParticlesBuild: null as CatalogModuleBuild | null,
        catalogUtilsBuild: null as CatalogModuleBuild | null,
        stageBuild,
        stageBackground: scene.background as THREE.Color | THREE.Texture | null,
        propBuild: null as { group: THREE.Group; dispose: () => void } | null,
        auraBuild: null as {
          group: THREE.Group;
          update: (dt: number, elapsed: number) => void;
          dispose: () => void;
        } | null,
        speedLinesBuild: null as {
          group: THREE.Group;
          update: (dt: number) => void;
          dispose: () => void;
        } | null,
        shockwaveBuild: null as {
          group: THREE.Group;
          update: (elapsed: number, beatBoost: number) => void;
          dispose: () => void;
        } | null,
        titleBuild: null as {
          group: THREE.Group;
          update: (elapsed: number) => void;
          dispose: () => void;
        } | null,
        layerNodes: [] as LayerRigNode[],
        layerDisposables: [] as Array<{ dispose: () => void }>,
        normalTexture: null as THREE.DataTexture | null,
        normalCanvasDataUrl: null as string | null,
        canvasWidth: 720,
        canvasHeight: 1080,
        elapsed: 0,
        camProgress: configRef.current.cameraProgress,
        timelineProgress: configRef.current.timelineProgress,
        userInteracting: false,
        lastAudioEnergy: { bass: 0, mid: 0, treble: 0, overall: 0, beatHit: false, playing: false },
        requestRender: () => {},
        ninzyBridge: new NinzySceneBridge(scene, camera, renderer, controls, {
          onSelect: (nodeId, additive) => onNinzySelectRef.current?.(nodeId, additive),
          onTransformCommit: (nodeId, transform) => onNinzyTransformRef.current?.(nodeId, transform),
          onCameraUserTakeover: () => onNinzyCamTakeoverRef.current?.(),
        }),
      };
      engineRef.current = eng;

      const onControlsStart = () => {
        eng.userInteracting = true;
        if (configRef.current.cameraPreset !== 'manual' || configRef.current.timelineActive) {
          onTakeoverRef.current?.();
        }
      };
      const onControlsEnd = () => {
        eng.userInteracting = false;
      };
      controls.addEventListener('start', onControlsStart);
      controls.addEventListener('end', onControlsEnd);

      // Keyboard WASD / Arrow free camera movement (ignores typing in inputs)
      const pressedKeys = new Set<string>();
      const onKeyDown = (e: KeyboardEvent) => {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        const k = e.key.toLowerCase();
        if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
          pressedKeys.add(k);
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        pressedKeys.delete(e.key.toLowerCase());
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);

      // Handle WebGL context loss gracefully
      const onContextLost = (e: Event) => {
        e.preventDefault();
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);

      // Resize observer for crisp mobile + desktop scaling (deferred to rAF to avoid ResizeObserver loop errors)
      let frameId = 0;
      let resizeRafId = 0;
      let disposed = false;
      let lastObservedW = width;
      let lastObservedH = height;
      let lastTime = performance.now();

      const ro = new ResizeObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (!entry || disposed) return;
        const rawW = entry.contentRect.width;
        const rawH = entry.contentRect.height;
        if (rawW < 1 || rawH < 1) return;
        const nw = Math.max(160, Math.floor(rawW));
        const nh = Math.max(120, Math.floor(rawH));
        if (nw === lastObservedW && nh === lastObservedH) return;
        lastObservedW = nw;
        lastObservedH = nh;
        if (resizeRafId) cancelAnimationFrame(resizeRafId);
        resizeRafId = requestAnimationFrame(() => {
          resizeRafId = 0;
          if (disposed) return;
          camera.aspect = nw / nh;
          camera.updateProjectionMatrix();
          renderer.setSize(nw, nh, false);
          renderer.render(scene, camera);
        });
      });
      ro.observe(container);

      // Paced animation loop honoring isSoftwareGl afterDraw(tick) rule from threejs/SKILL.md

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const updateDynamicScene = (dt: number) => {
        const cfg = configRef.current;
        const cat = catalogRef.current;
        const effDt = cat.utilFreezePose ? 0 : dt * cat.kinematics.timeScale;
        eng.elapsed += effDt;

        // 0. Evaluate BPM Beat Pulse Reactor + Live Audio Visualizer Reactivity
        const beat = evaluateBeatPulse(eng.elapsed, cfg.beatBpm, cfg.beatPulseEnabled);
        const audioEnergy =
          cfg.audioReactiveEnabled && audioRef.current
            ? audioRef.current.sampleEnergy()
            : { bass: 0, mid: 0, treble: 0, overall: 0, beatHit: false, playing: false };
        eng.lastAudioEnergy = audioEnergy;
        const audioMod = mapAudioToStageModulation(audioEnergy, cfg.audioSensitivity);

        const totalLightBoost = beat.lightBoost + audioMod.lightBoost;
        const totalScaleKick = beat.scaleKick + audioMod.scaleKick;
        const totalRingPulse = beat.pulse + audioMod.ringPulse;
        const bloomBoost = cfg.postFx.bloomEnabled ? 1 + cfg.postFx.bloomStrength * 0.45 : 1;

        // 1. Update dual-neon light positions (honoring 200+ catalog lighting rigs & FX)
        const lOv = cat.lightingOverride;
        const spinOffset = cfg.autoSpinLights || cat.laserCrossLight ? eng.elapsed * (cat.laserCrossLight ? 135 : 52) : 0;
        const strobeMul = cat.strobeLight ? (Math.sin(eng.elapsed * 16) > 0.35 ? 1.85 : 0.42) : 1;
        const candleMul = cat.candleFlicker
          ? 0.86 + Math.sin(eng.elapsed * 19.3) * 0.1 + Math.sin(eng.elapsed * 31.7) * 0.06
          : 1;
        const keyRad = ((cfg.keyLightAngleDeg + spinOffset) * Math.PI) / 180;
        const rimRad = ((cfg.rimLightAngleDeg - spinOffset * 0.85) * Math.PI) / 180;

        if (lOv) {
          eng.hemiLight.intensity = lOv.hemiInt;
          eng.fillLight.intensity = lOv.fillInt;
          keyLight.color.set(lOv.keyHex);
          keyLight.intensity = lOv.keyInt * (1 + totalLightBoost) * bloomBoost * strobeMul * candleMul;
          if (cfg.autoSpinLights || cat.laserCrossLight) {
            keyLight.position.set(Math.sin(keyRad) * 2.9, lOv.keyPos[1], Math.cos(keyRad) * 2.9);
          } else {
            keyLight.position.set(lOv.keyPos[0], lOv.keyPos[1], lOv.keyPos[2]);
          }
          rimLight.color.set(lOv.rimHex);
          rimLight.intensity = lOv.rimInt * (1 + totalLightBoost) * bloomBoost * strobeMul * candleMul;
          if (cfg.autoSpinLights || cat.laserCrossLight) {
            rimLight.position.set(Math.sin(rimRad) * 2.9, lOv.rimPos[1], Math.cos(rimRad) * 2.9);
          } else {
            rimLight.position.set(lOv.rimPos[0], lOv.rimPos[1], lOv.rimPos[2]);
          }
        } else {
          eng.hemiLight.intensity = 0.48;
          eng.fillLight.intensity = 0.68;
          keyLight.color.set(cfg.keyLightHex);
          keyLight.intensity = cfg.keyLightIntensity * (1 + totalLightBoost) * bloomBoost * strobeMul * candleMul;
          keyLight.position.set(Math.sin(keyRad) * 2.8, 1.1, Math.cos(keyRad) * 2.8);
          rimLight.color.set(cfg.rimLightHex);
          rimLight.intensity = cfg.rimLightIntensity * (1 + totalLightBoost) * bloomBoost * strobeMul * candleMul;
          rimLight.position.set(Math.sin(rimRad) * 2.9, 1.35, Math.cos(rimRad) * 2.9);
        }

        // Update technical light & pivot gizmos
        eng.lightGizmosRoot.visible = cat.utilLightGizmos;
        if (cat.utilLightGizmos) {
          eng.keyGizmoMesh.position.copy(keyLight.position);
          (eng.keyGizmoMesh.material as THREE.MeshBasicMaterial).color.copy(keyLight.color);
          eng.rimGizmoMesh.position.copy(rimLight.position);
          (eng.rimGizmoMesh.material as THREE.MeshBasicMaterial).color.copy(rimLight.color);
        }
        eng.pivotMarkersRoot.visible = cat.utilPivotMarkers;

        // Export backdrop mode live preview (exact tone-mapping-free Green/Blue/Alpha)
        const bpActive = cfg.previewBackdropMode && cfg.videoBackdropMode !== 'stage';
        const bpParams = getBackdropClearParams(bpActive ? cfg.videoBackdropMode : 'stage');
        if (bpParams.hideStage) {
          scene.background = null;
          renderer.setClearColor(bpParams.hex, bpParams.alpha);
          if (eng.stageBuild) eng.stageBuild.group.visible = false;
          eng.catalogArchRoot.visible = false;
          eng.catalogParticlesRoot.visible = false;
          eng.catalogUtilsRoot.visible = false;
          eng.backdropRoot.visible = false;
          if (scene.fog instanceof THREE.FogExp2) {
            scene.fog.density = 0;
          }
        } else {
          if (cat.bgColorOverride) {
            if (!(scene.background instanceof THREE.Color) || scene.background.getHexString() !== cat.bgColorOverride.replace('#', '').toLowerCase()) {
              scene.background = new THREE.Color(cat.bgColorOverride);
            }
          } else if (scene.background !== eng.stageBackground) {
            scene.background = eng.stageBackground;
          }
          renderer.setClearColor('#07080d', 1);
          if (eng.stageBuild) {
            eng.stageBuild.group.visible = true;
            eng.stageBuild.floorMat.metalness = 0.1 + cfg.floorReflectivity * 0.86;
            eng.stageBuild.floorMat.roughness = 0.88 - cfg.floorReflectivity * 0.78;
            eng.stageBuild.floorGrid.visible = cfg.showFloorGrid;
            if (scene.fog instanceof THREE.FogExp2) {
              if (cat.fogColorOverride) scene.fog.color.set(cat.fogColorOverride);
              else scene.fog.color.set(eng.stageBuild.fogHex ?? '#070b14');
              scene.fog.density =
                cat.fogDensityOverride !== null
                  ? cat.fogDensityOverride
                  : eng.stageBuild.baseFogDensity * cfg.fogDensityScale;
            }
          }
          eng.catalogArchRoot.visible = true;
          eng.catalogParticlesRoot.visible = true;
          eng.catalogUtilsRoot.visible = true;
          eng.backdropRoot.visible = cfg.customBackdrop.enabled && Boolean(eng.backdropTex);
        }

        if (eng.stageBuild && !bpParams.hideStage) {
          eng.stageBuild.updateParticles(effDt, eng.elapsed);
        }

        // 2. Update FX overlays + Catalog 200+ assemblies
        eng.auraBuild?.update(effDt, eng.elapsed);
        eng.speedLinesBuild?.update(effDt);
        eng.shockwaveBuild?.update(eng.elapsed, totalRingPulse);
        eng.catalogArchBuild?.update(effDt, eng.elapsed);
        eng.catalogParticlesBuild?.update(effDt, eng.elapsed);

        // 3. Update props & chrome title subtle rotation + audio/beat scale kick
        if (eng.propBuild) {
          if (cfg.proceduralProp === 'rune_ring') {
            eng.propBuild.group.rotation.y = eng.elapsed * (0.55 + audioMod.ringPulse * 1.4);
          } else if (cfg.proceduralProp === 'floating_swords') {
            eng.propBuild.group.position.y = Math.sin(eng.elapsed * 1.9) * 0.08;
          } else if (cfg.proceduralProp === 'holo_wings_arc') {
            eng.propBuild.group.rotation.z = Math.sin(eng.elapsed * 0.9) * 0.04;
          }
          eng.propBuild.group.scale.setScalar(1 + totalScaleKick);
        }
        eng.titleBuild?.update(eng.elapsed);
        if (eng.titleBuild) {
          eng.titleBuild.group.scale.setScalar(1 + totalScaleKick * 0.85);
        }

        // Live Anime Glitch Pulse DOM update (zero React 60Hz setState)
        if (glitchLayerRef.current) {
          if (cfg.postFx.glitchEnabled) {
            const wave = Math.sin(eng.elapsed * 29) * Math.sin(eng.elapsed * 7.3);
            const activePulse = Math.max(0, wave) * cfg.postFx.glitchIntensity + audioMod.shakeBoost * 6;
            glitchLayerRef.current.style.opacity = String(Math.min(0.42, activePulse * 0.45));
            glitchLayerRef.current.style.transform = `translateX(${((Math.sin(eng.elapsed * 61) * 10) * Math.min(1, activePulse)).toFixed(1)}px)`;
          } else {
            glitchLayerRef.current.style.opacity = '0';
          }
        }

        // Live free-move character + prop + GLB position offsets (or timeline driven)
        let ox = configRef.current.charOffsetX;
        let oy = configRef.current.charOffsetY;
        let oz = configRef.current.charOffsetZ;

        // Kinematics offsets (combinable from 200+ catalog!)
        const kin = cat.kinematics;
        if (kin.zeroGravity) oy += Math.sin(eng.elapsed * 1.25) * 0.19;
        if (kin.orbitFigure8) {
          ox += Math.sin(eng.elapsed * 1.05) * 0.34;
          oy += Math.sin(eng.elapsed * 2.1) * 0.1;
        }
        if (kin.bounceStep) oy += Math.abs(Math.sin(eng.elapsed * 4.2)) * 0.16;
        if (kin.floatSpiral) {
          ox += Math.cos(eng.elapsed * 1.4) * 0.18;
          oy += Math.sin(eng.elapsed * 1.4) * 0.14;
        }
        if (kin.microTremor) {
          ox += Math.sin(eng.elapsed * 67) * 0.018;
          oy += Math.cos(eng.elapsed * 59) * 0.018;
        }
        if (kin.combatReady) oy -= 0.08 + Math.sin(eng.elapsed * 3.1) * 0.03;
        if (kin.dollyBreathe) oz += Math.sin(eng.elapsed * 1.1) * 0.28;
        if (kin.impactRecoil) oz -= Math.pow(Math.max(0, Math.sin(eng.elapsed * 3.4)), 6) * 0.36;

        // Apply Per-Group 3D Pose Pivots with smooth exponential damping + Catalog kinematics
        (Object.keys(GROUP_PIVOT_COORDS) as GroupId[]).forEach((gid) => {
          const pv = eng.groupPivots[gid];
          const pose = cfg.groupPoses[gid];
          const [, py, pz] = GROUP_PIVOT_COORDS[gid];
          let targetRx = (pose.rx * Math.PI) / 180;
          let targetRy = (pose.ry * Math.PI) / 180;
          let targetRz = (pose.rz * Math.PI) / 180;
          let targetZ = pz + pose.zOffset;

          if (cat.crownHaloPop && gid === 'A') targetZ += 0.22;
          if (cat.eyeParallaxBoost && gid === 'D') targetZ += 0.16;
          if (cat.hairBackPush && gid === 'B') targetZ -= 0.28;
          if (kin.headNodBeat && (gid === 'A' || gid === 'B' || gid === 'C' || gid === 'D')) {
            targetRx += Math.sin(eng.elapsed * 4.2) * 0.14;
          }
          if (kin.headTiltCute && (gid === 'A' || gid === 'B' || gid === 'C' || gid === 'D')) {
            targetRz += Math.sin(eng.elapsed * 1.9) * 0.13;
          }
          if (kin.hairBreeze && (gid === 'A' || gid === 'B')) {
            targetRz += Math.sin(eng.elapsed * 2.8) * 0.08;
            targetRy += Math.cos(eng.elapsed * 1.9) * 0.09;
          }
          if (kin.shoulderBreath && (gid === 'E' || gid === 'F')) {
            targetRx += Math.sin(eng.elapsed * 1.8) * 0.06;
          }

          pv.rotation.x = THREE.MathUtils.damp(pv.rotation.x, targetRx, 10, dt);
          pv.rotation.y = THREE.MathUtils.damp(pv.rotation.y, targetRy, 10, dt);
          pv.rotation.z = THREE.MathUtils.damp(pv.rotation.z, targetRz, 10, dt);
          pv.position.y = THREE.MathUtils.damp(pv.position.y, py, 10, dt);
          pv.position.z = THREE.MathUtils.damp(pv.position.z, targetZ, 10, dt);
        });

        // WASD / Arrow free camera pan in camera space
        if (pressedKeys.size > 0) {
          const moveSpeed = dt * 2.6;
          _vec3A.set(0, 0, 0);
          _vec3B.set(0, 0, -1).applyQuaternion(camera.quaternion);
          const forward = _vec3B;
          const right = _vec3A.crossVectors(forward, camera.up).normalize();
          let dx = 0;
          let dy = 0;
          let dz = 0;
          if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) {
            dx -= right.x * moveSpeed;
            dy -= right.y * moveSpeed;
            dz -= right.z * moveSpeed;
          }
          if (pressedKeys.has('d') || pressedKeys.has('arrowright')) {
            dx += right.x * moveSpeed;
            dy += right.y * moveSpeed;
            dz += right.z * moveSpeed;
          }
          if (pressedKeys.has('w') || pressedKeys.has('arrowup')) {
            dx += forward.x * moveSpeed;
            dy += forward.y * moveSpeed;
            dz += forward.z * moveSpeed;
          }
          if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) {
            dx -= forward.x * moveSpeed;
            dy -= forward.y * moveSpeed;
            dz -= forward.z * moveSpeed;
          }
          if (pressedKeys.has('e')) dy += moveSpeed;
          if (pressedKeys.has('q')) dy -= moveSpeed;
          camera.position.x += dx;
          camera.position.y += dy;
          camera.position.z += dz;
          controls.target.x += dx;
          controls.target.y += dy;
          controls.target.z += dz;
          if (configRef.current.cameraPreset !== 'manual' || configRef.current.timelineActive) {
            onTakeoverRef.current?.();
          }
        }

        // Continuous Turntable showcase spin + Catalog spin kinematics
        if (cfg.turntableSpin || kin.spin360 || kin.spinReverse) {
          const dir = kin.spinReverse ? -1 : 1;
          eng.characterRoot.rotation.y += effDt * 0.65 * dir;
          eng.propsRoot.rotation.y = eng.characterRoot.rotation.y;
          eng.glbRoot.rotation.y = eng.characterRoot.rotation.y;
        } else {
          eng.characterRoot.rotation.y = THREE.MathUtils.damp(eng.characterRoot.rotation.y, 0, 8, dt);
          eng.propsRoot.rotation.y = eng.characterRoot.rotation.y;
          eng.glbRoot.rotation.y = eng.characterRoot.rotation.y;
        }

        // Character tilt kinematics + scale + horizontal mirror
        const targetCharRx =
          (cat.lowStanceTilt ? 0.14 : 0) +
          (kin.rockConcert ? Math.sin(eng.elapsed * 3.8) * 0.12 : 0) +
          (kin.hoverTilt ? Math.sin(eng.elapsed * 1.4) * 0.09 : 0);
        const targetCharRz =
          (kin.pendulumSway ? Math.sin(eng.elapsed * 1.35) * 0.14 : 0) +
          (kin.hoverTilt ? Math.cos(eng.elapsed * 1.2) * 0.07 : 0);
        eng.characterRoot.rotation.x = THREE.MathUtils.damp(eng.characterRoot.rotation.x, targetCharRx, 8, dt);
        eng.characterRoot.rotation.z = THREE.MathUtils.damp(eng.characterRoot.rotation.z, targetCharRz, 8, dt);

        const hbPulse = kin.heartbeatZoom
          ? 1 + Math.pow(Math.max(0, Math.sin(eng.elapsed * 4.5)), 8) * 0.11
          : 1;
        const sc = cat.charScale * hbPulse;
        eng.characterRoot.scale.set(cat.utilFlipXMirror ? -sc : sc, sc, sc);

        // 4. Advance Multi-Shot Timeline OR Camera Rig preset
        if (cfg.timelineActive && cfg.cameraShots.length >= 1 && !eng.userInteracting) {
          if (cfg.timelinePlaying && cfg.cameraShots.length >= 2) {
            const step = (dt * 1000) / Math.max(1000, cfg.timelineDurationMs);
            eng.timelineProgress = (eng.timelineProgress + step) % 1;
            onTimelineSyncRef.current?.(eng.timelineProgress);
          } else {
            eng.timelineProgress = cfg.timelineProgress;
          }
          const shotState = evaluateMultiShotTimeline(cfg.cameraShots, eng.timelineProgress);
          if (shotState) {
            _vec3A.set(shotState.posX, shotState.posY, shotState.posZ);
            camera.position.lerp(_vec3A, Math.min(1, 1 - Math.exp(-10 * dt)));
            _vec3B.set(shotState.lookX, shotState.lookY, shotState.lookZ);
            controls.target.lerp(_vec3B, Math.min(1, 1 - Math.exp(-10 * dt)));
            if (Math.abs(camera.fov - shotState.fovDeg) > 0.05) {
              camera.fov = THREE.MathUtils.damp(camera.fov, shotState.fovDeg, 8, dt);
              camera.updateProjectionMatrix();
            }
            ox = shotState.charOffsetX;
            oy = shotState.charOffsetY;
            oz = shotState.charOffsetZ;
          }
          controls.update();
        } else if (cfg.cameraPreset !== 'manual' && !eng.userInteracting) {
          if (cfg.cameraPlaying) {
            const step = (dt * 1000) / Math.max(800, cfg.cameraDurationMs);
            eng.camProgress = (eng.camProgress + step) % 1;
            onCamSyncRef.current?.(eng.camProgress);
          } else {
            eng.camProgress = cfg.cameraProgress;
          }
          const camState = evaluateCameraRigAt(eng.camProgress, {
            preset: cfg.cameraPreset,
            durationMs: cfg.cameraDurationMs,
            orbitIntensity: cfg.cameraOrbitIntensity,
            shakeAmount: cfg.cameraShake + totalRingPulse * 0.14 + audioMod.shakeBoost * 2.5,
          });
          _vec3A.set(camState.posX, camState.posY, camState.posZ);
          camera.position.lerp(_vec3A, Math.min(1, 1 - Math.exp(-10 * dt)));
          _vec3B.set(camState.lookX, camState.lookY, camState.lookZ);
          controls.target.lerp(_vec3B, Math.min(1, 1 - Math.exp(-10 * dt)));
          if (Math.abs(camera.fov - camState.fovDeg) > 0.05) {
            camera.fov = THREE.MathUtils.damp(camera.fov, camState.fovDeg, 8, dt);
            camera.updateProjectionMatrix();
          }
          controls.update();
          camera.rotateZ((camState.rollDeg * Math.PI) / 180);
        } else {
          controls.update();
          if (audioMod.shakeBoost > 0.004) {
            camera.position.x += Math.sin(eng.elapsed * 43) * audioMod.shakeBoost;
            camera.position.y += Math.cos(eng.elapsed * 37) * audioMod.shakeBoost;
          }
        }

        eng.characterRoot.position.set(ox, oy, oz);
        eng.propsRoot.position.set(ox, oy, oz);
        eng.glbRoot.position.set(ox, oy, oz);
        eng.titleRoot.position.set(ox, oy, oz);
        eng.pivotMarkersRoot.position.set(ox, oy, oz);

        if (cat.cameraRollDeg !== 0 && cfg.cameraPreset === 'manual' && !cfg.timelineActive) {
          camera.rotateZ((cat.cameraRollDeg * Math.PI) / 180);
        }
        if (cat.utilTurntableAutoReset && !eng.userInteracting) {
          _vec3B.set(ox, oy + 0.12, oz);
          controls.target.lerp(_vec3B, Math.min(1, dt * 6));
        }

        // 5. Update 80-Layer Z-Depth Stack, Idle Motion, Card-Fan Spread & Shatter / Origami
        let shatterP = cfg.shatterProgress;
        if (cfg.autoDropShatter && cfg.shatterMode !== 'off') {
          const cyc = (eng.elapsed * 0.35) % 1;
          shatterP = cyc < 0.2 ? 0 : cyc < 0.55 ? Math.sin(((cyc - 0.2) / 0.35) * Math.PI) : 0;
        }

        const total = eng.layerNodes.length;
        const refCamDist = cat.hyperPersp ? 2.65 : 4.35;
        const isShattering = shatterP > 0.015 && cfg.shatterMode !== 'off';
        const effZSpread = cfg.zSpread + beat.zKick + audioMod.scaleKick * 1.4;
        const gShape = cat.geoShapeId;

        for (let i = 0; i < total; i++) {
          const node = eng.layerNodes[i];
          const tNorm = total > 1 ? i / (total - 1) : 0.5;
          const [pvx, pvy, pvz] = GROUP_PIVOT_COORDS[node.layer.group];
          let targetZ = node.baseZ * effZSpread;
          let gDx = 0;
          let gDy = 0;
          let gRx = 0;
          let gRy = 0;
          let gRz = 0;

          if (gShape === 'geo_z_ribbon') {
            targetZ += Math.sin(tNorm * Math.PI * 3 + eng.elapsed * 2.2) * 0.28;
          } else if (gShape === 'geo_spiral_depth') {
            targetZ += (tNorm - 0.5) * 0.95;
            gRy = (tNorm - 0.5) * 0.72;
          } else if (gShape === 'geo_dome_bulge') {
            const dist = Math.hypot(node.baseX, node.baseY);
            targetZ += Math.max(0, 0.75 - dist * 0.45) * 0.55;
          } else if (gShape === 'geo_concave_bowl') {
            const dist = Math.hypot(node.baseX, node.baseY);
            targetZ += dist * dist * 0.36;
          } else if (gShape === 'geo_tilt_cascade') {
            gRx = (tNorm - 0.5) * 0.55;
          } else if (gShape === 'geo_accordion_fold') {
            gRy = (i % 2 === 0 ? 1 : -1) * 0.38;
          } else if (gShape === 'geo_twist_helix') {
            gRy = (node.baseY * 0.65) + Math.sin(eng.elapsed * 1.2) * 0.1;
          } else if (gShape === 'geo_fan_arc') {
            const a = (tNorm - 0.5) * 1.1;
            gDx += Math.sin(a) * 0.42;
            targetZ += (Math.cos(a) - 1) * 0.55;
            gRy = a * 0.5;
          } else if (gShape === 'geo_step_iso') {
            targetZ = Math.round(tNorm * 4) * 0.16 - 0.32;
          } else if (gShape === 'geo_vortex_pull') {
            const ang = tNorm * Math.PI * 2 + eng.elapsed * 0.8;
            gDx += Math.cos(ang) * 0.12;
            gDy += Math.sin(ang) * 0.12;
            targetZ += (tNorm - 0.5) * 0.55;
          }

          if (cat.shearSlash) {
            gDx += (node.baseY > 0 ? 1 : -1) * 0.18;
            gDy += (node.baseX > 0 ? 1 : -1) * 0.08;
          }
          if (cat.splitMirror) {
            gDx += (node.baseX >= 0 ? 1 : -1) * 0.22;
          }

          const perspComp = Math.max(0.45, (refCamDist - targetZ) / refCamDist);

          const sh = computeLayerShatterTransform(
            node.layer,
            eng.canvasWidth,
            eng.canvasHeight,
            node.index,
            shatterP,
            cfg.shatterMode
          );
          const idle = computeLayerIdleMotionOffset(
            node.layer.group,
            eng.elapsed,
            node.index,
            cfg.idleMotion
          );
          const fan = computeLayerFanSpreadOffset(i, total, cfg.fanSpreadX);

          node.wrapper.position.x = THREE.MathUtils.damp(
            node.wrapper.position.x,
            node.baseX * perspComp + sh.dx + idle.dx + fan.dx + gDx - pvx,
            12,
            dt
          );
          node.wrapper.position.y = THREE.MathUtils.damp(
            node.wrapper.position.y,
            (node.baseY - 0.14) * perspComp + 0.14 + sh.dy + idle.dy + gDy - pvy,
            12,
            dt
          );
          node.wrapper.position.z = THREE.MathUtils.damp(
            node.wrapper.position.z,
            targetZ + sh.dz + idle.dz + fan.dz - pvz,
            12,
            dt
          );

          node.wrapper.rotation.x = THREE.MathUtils.damp(node.wrapper.rotation.x, sh.rx + gRx, 10, dt);
          node.wrapper.rotation.y = THREE.MathUtils.damp(
            node.wrapper.rotation.y,
            sh.ry + fan.ry + gRy,
            10,
            dt
          );
          node.wrapper.rotation.z = THREE.MathUtils.damp(
            node.wrapper.rotation.z,
            sh.rz + idle.rz + gRz,
            10,
            dt
          );
          node.wrapper.scale.set(
            sh.scaleX * perspComp,
            sh.scaleY * perspComp,
            sh.scaleZ
          );

          // Show metallic cyan/magenta extruded rim during Shatter/Origami/Crystal or Slab Thick mode
          node.midExtrude.visible = isShattering || cat.slabThick;
          node.midExtrude.position.z = cat.slabThick ? -0.022 : -0.004;

          if (cfg.shaderMode === 'hologram') {
            node.frontMat.emissiveIntensity = 0.6 + Math.sin(eng.elapsed * 5 + i * 0.2) * 0.2;
          }
          if (isShattering || cat.slabThick || cat.rimGlowBoost) {
            node.rimMat.emissiveIntensity = cat.rimGlowBoost ? 2.8 : 1.6 + shatterP * 1.4;
          }
        }
      };

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.08, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        updateDynamicScene(dt);
        eng.ninzyBridge.update(eng.elapsed);
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      eng.requestRender = () => {
        renderer.render(scene, camera);
      };

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        cancelAnimationFrame(resizeRafId);
        clearTimeout(frameId);
        ro.disconnect();
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        controls.removeEventListener('start', onControlsStart);
        controls.removeEventListener('end', onControlsEnd);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        controls.dispose();
        eng.stageBuild?.dispose();
        eng.propBuild?.dispose();
        eng.auraBuild?.dispose();
        eng.speedLinesBuild?.dispose();
        eng.shockwaveBuild?.dispose();
        eng.titleBuild?.dispose();
        eng.catalogArchBuild?.dispose();
        eng.catalogParticlesBuild?.dispose();
        eng.catalogUtilsBuild?.dispose();
        gizmoGeo.dispose();
        keyGizmoMat.dispose();
        rimGizmoMat.dispose();
        pvGeo.dispose();
        pvMats.forEach((m) => m.dispose());
        eng.backdropDisposables.forEach((d) => d.dispose());
        eng.backdropTex?.dispose();
        eng.layerDisposables.forEach((d) => d.dispose());
        eng.normalTexture?.dispose();
        eng.ninzyBridge.dispose();
        envTarget.dispose();
        renderer.dispose();
        engineRef.current = null;
      };
    }, []);

    // Sync unified NINZY 3D objects, modifiers, shading & gizmos into the exact same scene
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.ninzyBridge.syncState(
        ninzyProject,
        ninzyFrame,
        ninzySelectedIds,
        ninzyGizmoMode,
        ninzyShading
      );
      eng.requestRender();
    }, [ninzyProject, ninzyFrame, ninzySelectedIds, ninzyGizmoMode, ninzyShading]);

    // 2. Rebuild 80-Layer 3D Extruded Z-Depth Stack when `project` changes
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      // Clear previous layer meshes inside each anatomical group pivot
      (Object.keys(GROUP_PIVOT_COORDS) as GroupId[]).forEach((gid) => {
        eng.groupPivots[gid].clear();
      });
      eng.layerDisposables.forEach((d) => d.dispose());
      eng.layerDisposables = [];
      eng.normalTexture?.dispose();
      eng.normalTexture = null;
      eng.layerNodes = [];

      if (!project || project.layers.length === 0) return;

      eng.canvasWidth = project.width;
      eng.canvasHeight = project.height;

      // Auto-cap texture resolution <= 1024 on mobile/normal so Android WebView never OOMs
      const MAX_TEX_SIDE = 1024;
      const texScale = Math.min(1, MAX_TEX_SIDE / Math.max(project.width, project.height));
      const atlasW = Math.max(128, Math.round(project.width * texScale));
      const atlasH = Math.max(128, Math.round(project.height * texScale));

      // Reconstruct composite RGBA at scaled atlas size for seamless local Sobel Normal-Map
      const visibleIds = new Set<number>();
      for (const layer of project.layers) {
        if (layer.visible) visibleIds.add(layer.id);
      }

      const compCanvas = document.createElement('canvas');
      compCanvas.width = project.width;
      compCanvas.height = project.height;
      const compCtx = compCanvas.getContext('2d')!;
      const compImg = compCtx.createImageData(project.width, project.height);
      const compBuf = compImg.data;
      const totalPixels = project.width * project.height;

      for (let pIdx = 0; pIdx < totalPixels; pIdx++) {
        const lid = project.labelMap[pIdx];
        if (lid > 0 && visibleIds.has(lid)) {
          const o = pIdx * 4;
          compBuf[o] = project.sourceData[o];
          compBuf[o + 1] = project.sourceData[o + 1];
          compBuf[o + 2] = project.sourceData[o + 2];
          compBuf[o + 3] = project.sourceData[o + 3];
        }
      }
      compCtx.putImageData(compImg, 0, 0);

      const scaledCanvas = document.createElement('canvas');
      scaledCanvas.width = atlasW;
      scaledCanvas.height = atlasH;
      const sCtx = scaledCanvas.getContext('2d')!;
      sCtx.drawImage(compCanvas, 0, 0, atlasW, atlasH);
      const scaledImgData = sCtx.getImageData(0, 0, atlasW, atlasH);

      const normalBytes = generateNormalMapFromRgba(
        new Uint8ClampedArray(scaledImgData.data),
        atlasW,
        atlasH,
        1.25
      );
      const normalTex = new THREE.DataTexture(normalBytes, atlasW, atlasH, THREE.RGBAFormat);
      normalTex.colorSpace = THREE.NoColorSpace;
      normalTex.flipY = true;
      normalTex.needsUpdate = true;
      eng.normalTexture = normalTex;

      // Save normal map PNG snapshot for direct export
      try {
        const nCanvas = document.createElement('canvas');
        nCanvas.width = atlasW;
        nCanvas.height = atlasH;
        const nCtx = nCanvas.getContext('2d');
        if (nCtx) {
          const nImg = nCtx.createImageData(atlasW, atlasH);
          nImg.data.set(normalBytes);
          nCtx.putImageData(nImg, 0, 0);
          eng.normalCanvasDataUrl = nCanvas.toDataURL('image/png');
        }
      } catch {
        eng.normalCanvasDataUrl = null;
      }

      // World size normalization: character total height = 2.35 world units centered cleanly
      const worldHeight = 2.35;
      const aspect = project.width / Math.max(1, project.height);
      const worldWidth = worldHeight * aspect;

      // Group counting for smooth Z fan within each anatomical group
      const groupTotals = new Map<string, number>();
      const groupCursor = new Map<string, number>();
      for (const l of project.layers) {
        groupTotals.set(l.group, (groupTotals.get(l.group) ?? 0) + 1);
      }

      // Reusable unit plane geometry shared across all 80 pieces!
      const sharedPlaneGeo = new THREE.PlaneGeometry(1, 1);
      eng.layerDisposables.push(sharedPlaneGeo);

      const cfg = configRef.current;

      project.layers.forEach((layer, idx) => {
        if (!layer.visible) return;
        const gIdx = groupCursor.get(layer.group) ?? 0;
        groupCursor.set(layer.group, gIdx + 1);
        const gTot = groupTotals.get(layer.group) ?? 1;

        const pad = 2;
        const bx = Math.max(0, layer.bbox.x - pad);
        const by = Math.max(0, layer.bbox.y - pad);
        const bw = Math.min(project.width - bx, layer.bbox.w + pad * 2);
        const bh = Math.min(project.height - by, layer.bbox.h + pad * 2);
        if (bw <= 0 || bh <= 0) return;

        // Crop texture strictly for this layer's pixels (preventing any overlap bleed)
        const c = document.createElement('canvas');
        c.width = bw;
        c.height = bh;
        const ctx = c.getContext('2d')!;
        const sliceImg = ctx.createImageData(bw, bh);
        const sBuf = sliceImg.data;
        for (let ly = 0; ly < bh; ly++) {
          const py = by + ly;
          const rowBase = py * project.width;
          for (let lx = 0; lx < bw; lx++) {
            const px = bx + lx;
            const pIdx = rowBase + px;
            if (project.labelMap[pIdx] === layer.id) {
              const srcO = pIdx * 4;
              const dstO = (ly * bw + lx) * 4;
              sBuf[dstO] = project.sourceData[srcO];
              sBuf[dstO + 1] = project.sourceData[srcO + 1];
              sBuf[dstO + 2] = project.sourceData[srcO + 2];
              sBuf[dstO + 3] = project.sourceData[srcO + 3];
            }
          }
        }
        ctx.putImageData(sliceImg, 0, 0);

        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;

        // Sub-region UV-offset clone of the shared normal texture so seams never crack
        const pieceNormal = normalTex.clone();
        pieceNormal.repeat.set(bw / project.width, bh / project.height);
        pieceNormal.offset.set(bx / project.width, 1 - (by + bh) / project.height);
        pieceNormal.needsUpdate = true;

        const frontMat = new THREE.MeshPhysicalMaterial({
          map: tex,
          normalMap: cfg.enableAutoNormal ? pieceNormal : null,
          normalScale: new THREE.Vector2(0.45, 0.45),
          alphaTest: 0.45,
          transparent: false,
          side: THREE.DoubleSide,
        });
        applyInstantShaderMode(frontMat, cfg.shaderMode, configRef.current.keyLightHex);

        // Extruded silhouette-following bevel rim slice (revealed during shatter/origami)
        const rimMat = new THREE.MeshStandardMaterial({
          map: tex,
          color: idx % 2 === 0 ? '#0ea5e9' : '#ec4899',
          emissive: idx % 2 === 0 ? '#00f2ff' : '#ff0055',
          emissiveIntensity: 1.2,
          metalness: 0.9,
          roughness: 0.18,
          alphaTest: 0.45,
          transparent: false,
          side: THREE.DoubleSide,
        });

        const pieceWorldW = (bw / project.width) * worldWidth;
        const pieceWorldH = (bh / project.height) * worldHeight;
        const centerX = ((bx + bw * 0.5) / project.width - 0.5) * worldWidth;
        const centerY = (0.5 - (by + bh * 0.5) / project.height) * worldHeight - 0.05;
        const zDepth = computeLayerZDepth(layer, gIdx, gTot) * Z_UNIT_TO_WORLD;
        const targetZ = zDepth * cfg.zSpread;
        const initComp = Math.max(0.45, (4.35 - targetZ) / 4.35);

        const [pvx, pvy, pvz] = GROUP_PIVOT_COORDS[layer.group];
        const wrapper = new THREE.Group();
        wrapper.position.set(
          centerX * initComp - pvx,
          (centerY - 0.14) * initComp + 0.14 - pvy,
          targetZ - pvz
        );
        wrapper.scale.set(initComp, initComp, 1);

        const frontMesh = new THREE.Mesh(sharedPlaneGeo, frontMat);
        frontMesh.scale.set(pieceWorldW, pieceWorldH, 1);
        frontMesh.position.z = 0;

        const midExtrude = new THREE.Mesh(sharedPlaneGeo, rimMat);
        midExtrude.scale.set(pieceWorldW * 1.02, pieceWorldH * 1.02, 1);
        midExtrude.position.z = -0.004;
        midExtrude.visible = false;

        wrapper.add(midExtrude, frontMesh);
        eng.groupPivots[layer.group].add(wrapper);

        eng.layerDisposables.push(tex, pieceNormal, frontMat, rimMat);
        eng.layerNodes.push({
          wrapper,
          midExtrude,
          frontMat,
          rimMat,
          normalMapTex: pieceNormal,
          baseX: centerX,
          baseY: centerY,
          baseZ: zDepth,
          worldW: pieceWorldW,
          worldH: pieceWorldH,
          index: idx,
          layer,
        });
      });

      compCanvas.width = 1;
      compCanvas.height = 1;
      scaledCanvas.width = 1;
      scaledCanvas.height = 1;
    }, [project]);

    // 3. Reactive updates for Stage Preset, Shader Mode, Normal Map, Props, Title & Quality
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.stageBuild?.dispose();
      eng.stageBuild = buildStageEnvironment(config.stagePreset, eng.scene);
      eng.stageBackground = eng.scene.background as THREE.Color | THREE.Texture | null;
    }, [config.stagePreset]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const mOv = catalogResolved.materialOverride;
      const ns = catalogResolved.normalScaleOverride ?? 0.45;
      for (const node of eng.layerNodes) {
        applyInstantShaderMode(node.frontMat, config.shaderMode, config.keyLightHex);
        if (mOv) {
          node.frontMat.metalness = mOv.metalness;
          node.frontMat.roughness = mOv.roughness;
          node.frontMat.clearcoat = mOv.clearcoat;
          node.frontMat.clearcoatRoughness = mOv.clearcoatRoughness;
          node.frontMat.sheen = mOv.sheen;
          if (mOv.sheenColor) node.frontMat.sheenColor.set(mOv.sheenColor);
          if (mOv.colorTint) node.frontMat.color.set(mOv.colorTint);
          if (mOv.emissiveHex) node.frontMat.emissive.set(mOv.emissiveHex);
          if (mOv.emissiveIntensity !== undefined) {
            node.frontMat.emissiveIntensity = mOv.emissiveIntensity;
          }
          if (mOv.envMapIntensity !== undefined) {
            node.frontMat.envMapIntensity = mOv.envMapIntensity;
          }
          node.frontMat.flatShading = Boolean(mOv.flatShading);
        } else {
          node.frontMat.flatShading = false;
        }
        node.frontMat.normalMap = config.enableAutoNormal ? node.normalMapTex : null;
        node.frontMat.normalScale.set(ns, ns);
        node.frontMat.wireframe = config.wireframeOverlay;
        node.frontMat.needsUpdate = true;
      }
    }, [
      config.shaderMode,
      config.enableAutoNormal,
      config.keyLightHex,
      config.wireframeOverlay,
      catalogResolved.materialOverride,
      catalogResolved.normalScaleOverride,
    ]);

    // Sync Catalog 200+ Architecture, Particles, Technical Gizmos, Tone Mapping & Optics
    const archKey = catalogResolved.archIds.join('|');
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.catalogArchRoot.clear();
      eng.catalogArchBuild?.dispose();
      eng.catalogArchBuild = null;
      if (catalogResolved.archIds.length > 0) {
        const built = buildCatalogArchitectureAssembly(
          catalogResolved.archIds,
          catalogResolved.lightingOverride?.keyHex ?? config.keyLightHex,
          catalogResolved.lightingOverride?.rimHex ?? config.rimLightHex
        );
        eng.catalogArchBuild = built;
        eng.catalogArchRoot.add(built.group);
      }
    }, [archKey, config.keyLightHex, config.rimLightHex, catalogResolved.lightingOverride]);

    const ptKey = catalogResolved.particleIds.join('|');
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.catalogParticlesRoot.clear();
      eng.catalogParticlesBuild?.dispose();
      eng.catalogParticlesBuild = null;
      if (catalogResolved.particleIds.length > 0) {
        const built = buildCatalogParticlesAssembly(catalogResolved.particleIds);
        eng.catalogParticlesBuild = built;
        eng.catalogParticlesRoot.add(built.group);
      }
    }, [ptKey]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.catalogUtilsRoot.clear();
      eng.catalogUtilsBuild?.dispose();
      eng.catalogUtilsBuild = null;
      const anyUtil =
        catalogResolved.utilAxesHelper ||
        catalogResolved.utilPolarGrid ||
        catalogResolved.utilBoundingBox ||
        catalogResolved.utilMirrorFloorGrid ||
        catalogResolved.utilDepthRings ||
        catalogResolved.utilShadowCatcher ||
        catalogResolved.utilPedestalTurntable;
      if (anyUtil) {
        const built = buildCatalogUtilitiesAssembly({
          axes: catalogResolved.utilAxesHelper,
          polarGrid: catalogResolved.utilPolarGrid,
          boundingBox: catalogResolved.utilBoundingBox,
          mirrorFloorGrid: catalogResolved.utilMirrorFloorGrid,
          depthRings: catalogResolved.utilDepthRings,
          shadowCatcher: catalogResolved.utilShadowCatcher,
          pedestalTurntable: catalogResolved.utilPedestalTurntable,
        });
        eng.catalogUtilsBuild = built;
        eng.catalogUtilsRoot.add(built.group);
      }
    }, [
      catalogResolved.utilAxesHelper,
      catalogResolved.utilPolarGrid,
      catalogResolved.utilBoundingBox,
      catalogResolved.utilMirrorFloorGrid,
      catalogResolved.utilDepthRings,
      catalogResolved.utilShadowCatcher,
      catalogResolved.utilPedestalTurntable,
    ]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const tm = catalogResolved.toneMappingId;
      eng.renderer.toneMapping =
        tm === 'col_agx_natural'
          ? THREE.AgXToneMapping
          : tm === 'col_reinhard_soft'
          ? THREE.ReinhardToneMapping
          : tm === 'col_cineon_retro'
          ? THREE.CineonToneMapping
          : tm === 'col_linear_raw'
          ? THREE.LinearToneMapping
          : THREE.ACESFilmicToneMapping;
      eng.renderer.toneMappingExposure = catalogResolved.exposureOverride ?? 1.15;
    }, [catalogResolved.toneMappingId, catalogResolved.exposureOverride]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      if (catalogResolved.fovOverride !== null) {
        eng.camera.fov = catalogResolved.fovOverride;
        eng.camera.updateProjectionMatrix();
      } else {
        eng.camera.fov = 42;
        eng.camera.updateProjectionMatrix();
      }
      if (catalogResolved.cameraPoseOverride) {
        const [px, py, pz] = catalogResolved.cameraPoseOverride.pos;
        const [tx, ty, tz] = catalogResolved.cameraPoseOverride.target;
        eng.camera.position.set(px, py, pz);
        eng.controls.target.set(tx, ty, tz);
        eng.controls.update();
      }
    }, [catalogResolved.fovOverride, catalogResolved.cameraPoseOverride]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.propsRoot.clear();
      eng.propBuild?.dispose();
      eng.propBuild = null;
      if (config.proceduralProp !== 'none') {
        const built = buildProceduralProp(config.proceduralProp);
        eng.propBuild = built;
        eng.propsRoot.add(built.group);
      }
    }, [config.proceduralProp]);

    // FX Overlays: Aura particles, Speed-Lines tunnel & Shockwave rings
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.fxRoot.clear();
      eng.auraBuild?.dispose();
      eng.speedLinesBuild?.dispose();
      eng.shockwaveBuild?.dispose();
      eng.auraBuild = null;
      eng.speedLinesBuild = null;
      eng.shockwaveBuild = null;

      if (config.auraMode !== 'none') {
        const aura = buildAuraParticles(config.auraMode);
        eng.auraBuild = aura;
        eng.fxRoot.add(aura.group);
      }
      if (config.fxSpeedLines) {
        const lines = buildSpeedLinesFx(config.keyLightHex);
        eng.speedLinesBuild = lines;
        eng.fxRoot.add(lines.group);
      }
      if (config.fxShockwave) {
        const wave = buildShockwaveFx(config.keyLightHex);
        eng.shockwaveBuild = wave;
        eng.fxRoot.add(wave.group);
      }
    }, [config.auraMode, config.fxSpeedLines, config.fxShockwave, config.keyLightHex]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.titleRoot.clear();
      eng.titleBuild?.dispose();
      eng.titleBuild = null;
      if (config.chromeTitleEnabled) {
        const built = buildChromeTitleRig(
          config.chromeTitleText,
          config.keyLightHex,
          config.chromeTitlePlacement
        );
        eng.titleBuild = built;
        eng.titleRoot.add(built.group);
      }
    }, [config.chromeTitleEnabled, config.chromeTitleText, config.chromeTitlePlacement, config.keyLightHex]);

    // Sync drag behavior with active navMode (Orbit / Pan Camera / Move Character)
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      const { controls } = eng;
      if (config.navMode === 'move_char') {
        controls.enabled = false;
      } else if (config.navMode === 'pan') {
        controls.enabled = true;
        controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
        controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
        controls.touches.ONE = THREE.TOUCH.PAN;
        controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
      } else {
        controls.enabled = true;
        controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
        controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
        controls.touches.ONE = THREE.TOUCH.ROTATE;
        controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
      }
    }, [config.navMode]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.renderer.setPixelRatio(
        eng.isSoftwareGl
          ? 1
          : Math.min(window.devicePixelRatio || 1, config.highQualityRender ? 2 : 1.15)
      );
    }, [config.highQualityRender]);

    // Custom Curved Backdrop Texture Loader (#8)
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      let cancelled = false;

      if (!config.customBackdrop.imageDataUrl) {
        eng.backdropRoot.clear();
        eng.backdropDisposables.forEach((d) => d.dispose());
        eng.backdropDisposables = [];
        eng.backdropTex?.dispose();
        eng.backdropTex = null;
        return;
      }

      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        eng.backdropTex?.dispose();
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = eng.renderer.capabilities.getMaxAnisotropy();
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        eng.backdropTex = tex;
        eng.backdropAspect = img.naturalWidth / Math.max(1, img.naturalHeight);

        const params = computeCurvedScreenParams(
          configRef.current.customBackdrop.curveDeg,
          configRef.current.customBackdrop.distance,
          configRef.current.customBackdrop.scale,
          eng.backdropAspect
        );
        eng.backdropRoot.clear();
        eng.backdropDisposables.forEach((d) => d.dispose());
        eng.backdropDisposables = [];

        const geo = params.isFlat
          ? new THREE.PlaneGeometry(params.width, params.height)
          : new THREE.CylinderGeometry(
              params.radius,
              params.radius,
              params.height,
              36,
              1,
              true,
              params.thetaStart,
              params.thetaLength
            );
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: configRef.current.customBackdrop.opacity,
          side: params.isFlat ? THREE.FrontSide : THREE.BackSide,
          fog: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, configRef.current.customBackdrop.heightOffset, params.posZ);
        eng.backdropRoot.add(mesh);
        eng.backdropDisposables.push(geo, mat);
      };
      img.src = config.customBackdrop.imageDataUrl;

      return () => {
        cancelled = true;
      };
    }, [config.customBackdrop.imageDataUrl]);

    // Custom Curved Backdrop Geometry Parameters Update (#8)
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng || !eng.backdropTex) return;
      const bd = config.customBackdrop;
      eng.backdropRoot.clear();
      eng.backdropDisposables.forEach((d) => d.dispose());
      eng.backdropDisposables = [];

      const params = computeCurvedScreenParams(bd.curveDeg, bd.distance, bd.scale, eng.backdropAspect);
      const geo = params.isFlat
        ? new THREE.PlaneGeometry(params.width, params.height)
        : new THREE.CylinderGeometry(
            params.radius,
            params.radius,
            params.height,
            36,
            1,
            true,
            params.thetaStart,
            params.thetaLength
          );
      const mat = new THREE.MeshBasicMaterial({
        map: eng.backdropTex,
        transparent: true,
        opacity: bd.opacity,
        side: params.isFlat ? THREE.FrontSide : THREE.BackSide,
        fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, bd.heightOffset, params.posZ);
      eng.backdropRoot.add(mesh);
      eng.backdropDisposables.push(geo, mat);
      eng.backdropRoot.visible = bd.enabled;
    }, [
      config.customBackdrop.enabled,
      config.customBackdrop.curveDeg,
      config.customBackdrop.distance,
      config.customBackdrop.scale,
      config.customBackdrop.opacity,
      config.customBackdrop.heightOffset,
    ]);

    // Imperative Export API (Multi-Pass PNGs, Chrome Title PNG, 3D Camera WebM clip)
    useImperativeHandle(ref, () => ({
      loadGlbBuffer: async (buffer: ArrayBuffer, filename: string) => {
        const eng = engineRef.current;
        if (!eng) throw new Error('Viewport 3D belum siap.');
        const loader = new GLTFLoader();
        return new Promise<string>((resolve, reject) => {
          loader.parse(
            buffer,
            '',
            (gltf) => {
              eng.glbRoot.clear();
              const model = gltf.scene;
              const box = new THREE.Box3().setFromObject(model);
              const center = box.getCenter(new THREE.Vector3());
              const size = box.getSize(new THREE.Vector3());
              const maxDim = Math.max(size.x, size.y, size.z, 0.001);
              model.position.sub(center);
              const normScale = 2.1 / maxDim;
              model.scale.setScalar(normScale);
              model.position.y -= 0.15;
              model.position.z -= 0.55;
              eng.glbRoot.add(model);
              resolve(filename);
            },
            (err) => {
              reject(err instanceof Error ? err : new Error('Gagal membaca file GLB/GLTF.'));
            }
          );
        });
      },

      clearGlbModel: () => {
        engineRef.current?.glbRoot.clear();
      },

      resetCameraAndRig: () => {
        const eng = engineRef.current;
        if (!eng) return;
        eng.camera.position.set(0, 0.22, 4.95);
        eng.camera.fov = 42;
        eng.camera.updateProjectionMatrix();
        eng.controls.target.set(0, 0.12, 0);
        eng.controls.update();
        eng.characterRoot.rotation.set(0, 0, 0);
        eng.propsRoot.rotation.set(0, 0, 0);
        eng.glbRoot.rotation.set(0, 0, 0);
        eng.renderer.render(eng.scene, eng.camera);
      },

      getCurrentCameraShot: () => {
        const eng = engineRef.current;
        if (!eng) {
          return {
            posX: 0,
            posY: 0.22,
            posZ: 4.95,
            lookX: 0,
            lookY: 0.12,
            lookZ: 0,
            fovDeg: 42,
            charOffsetX: 0,
            charOffsetY: 0,
            charOffsetZ: 0,
          };
        }
        return {
          posX: Number(eng.camera.position.x.toFixed(3)),
          posY: Number(eng.camera.position.y.toFixed(3)),
          posZ: Number(eng.camera.position.z.toFixed(3)),
          lookX: Number(eng.controls.target.x.toFixed(3)),
          lookY: Number(eng.controls.target.y.toFixed(3)),
          lookZ: Number(eng.controls.target.z.toFixed(3)),
          fovDeg: Number(eng.camera.fov.toFixed(1)),
          charOffsetX: configRef.current.charOffsetX,
          charOffsetY: configRef.current.charOffsetY,
          charOffsetZ: configRef.current.charOffsetZ,
        };
      },

      applyCameraShot: (shot) => {
        const eng = engineRef.current;
        if (!eng) return;
        eng.camera.position.set(shot.posX, shot.posY, shot.posZ);
        eng.controls.target.set(shot.lookX, shot.lookY, shot.lookZ);
        eng.camera.fov = shot.fovDeg;
        eng.camera.updateProjectionMatrix();
        eng.controls.update();
        eng.renderer.render(eng.scene, eng.camera);
      },

      captureMultiPassPngs: (outW: number, outH: number) => {
        const eng = engineRef.current;
        if (!eng) throw new Error('Viewport 3D belum siap.');

        const { renderer, scene, camera, stageBuild, characterRoot, propsRoot, glbRoot, titleRoot } =
          eng;
        const prevSize = new THREE.Vector2();
        renderer.getSize(prevSize);
        const prevAspect = camera.aspect;
        const prevBg = scene.background;
        const prevFog = scene.fog;
        const prevOverride = scene.overrideMaterial;

        renderer.setSize(outW, outH, false);
        camera.aspect = outW / outH;
        camera.updateProjectionMatrix();

        const bgGroup = stageBuild?.group ?? null;

        // 1. Pass_Background (Stage + Lights + Particles only)
        if (bgGroup) bgGroup.visible = true;
        characterRoot.visible = false;
        propsRoot.visible = false;
        glbRoot.visible = false;
        titleRoot.visible = false;
        renderer.setClearAlpha(1);
        renderer.render(scene, camera);
        const backgroundPng = renderer.domElement.toDataURL('image/png');

        // 2. Pass_Character (Transparent Alpha Character Only)
        if (bgGroup) bgGroup.visible = false;
        characterRoot.visible = true;
        scene.background = null;
        scene.fog = null;
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        renderer.render(scene, camera);
        const characterPng = renderer.domElement.toDataURL('image/png');

        // 3. Pass_Foreground_FX (Transparent Props / GLB / Title Halo)
        characterRoot.visible = false;
        propsRoot.visible = true;
        glbRoot.visible = true;
        titleRoot.visible = true;
        renderer.clear();
        renderer.render(scene, camera);
        const foregroundPng = renderer.domElement.toDataURL('image/png');

        // 4. Depth_Mask (Linear grayscale depth buffer pass across full rig)
        characterRoot.visible = true;
        scene.background = new THREE.Color('#000000');
        const depthMat = new THREE.MeshDepthMaterial({
          depthPacking: THREE.BasicDepthPacking,
        });
        scene.overrideMaterial = depthMat;
        renderer.setClearColor(0x000000, 1);
        renderer.clear();
        renderer.render(scene, camera);
        const depthMaskPng = renderer.domElement.toDataURL('image/png');
        depthMat.dispose();

        // Restore exact live state
        scene.overrideMaterial = prevOverride;
        scene.background = prevBg;
        scene.fog = prevFog;
        if (bgGroup) bgGroup.visible = true;
        characterRoot.visible = true;
        propsRoot.visible = true;
        glbRoot.visible = true;
        titleRoot.visible = true;
        renderer.setClearAlpha(1);
        camera.aspect = prevAspect;
        camera.updateProjectionMatrix();
        renderer.setSize(prevSize.x, prevSize.y, false);
        renderer.render(scene, camera);

        return { backgroundPng, characterPng, foregroundPng, depthMaskPng };
      },

      captureChromeTitlePng: (outW: number, outH: number) => {
        const eng = engineRef.current;
        if (!eng) throw new Error('Viewport 3D belum siap.');
        const { renderer, scene, camera, stageBuild, characterRoot, propsRoot, glbRoot, titleRoot } =
          eng;
        const prevSize = new THREE.Vector2();
        renderer.getSize(prevSize);
        const prevAspect = camera.aspect;
        const prevBg = scene.background;
        const prevFog = scene.fog;

        renderer.setSize(outW, outH, false);
        camera.aspect = outW / outH;
        camera.updateProjectionMatrix();

        if (stageBuild?.group) stageBuild.group.visible = false;
        characterRoot.visible = false;
        propsRoot.visible = false;
        glbRoot.visible = false;
        titleRoot.visible = true;
        scene.background = null;
        scene.fog = null;
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        renderer.render(scene, camera);
        const dataUrl = renderer.domElement.toDataURL('image/png');

        scene.background = prevBg;
        scene.fog = prevFog;
        if (stageBuild?.group) stageBuild.group.visible = true;
        characterRoot.visible = true;
        propsRoot.visible = true;
        glbRoot.visible = true;
        renderer.setClearAlpha(1);
        camera.aspect = prevAspect;
        camera.updateProjectionMatrix();
        renderer.setSize(prevSize.x, prevSize.y, false);
        renderer.render(scene, camera);
        return dataUrl;
      },

      captureTurntableSheetPng: (size: number) => {
        const eng = engineRef.current;
        if (!eng) throw new Error('Viewport 3D belum siap.');
        const { renderer, scene, camera, controls } = eng;
        const half = Math.max(256, Math.round(size / 2));
        const prevSize = new THREE.Vector2();
        renderer.getSize(prevSize);
        const prevAspect = camera.aspect;
        const prevPos = camera.position.clone();
        const prevTarget = controls.target.clone();

        const sheet = document.createElement('canvas');
        sheet.width = half * 2;
        sheet.height = half * 2;
        const sCtx = sheet.getContext('2d')!;
        sCtx.fillStyle = '#05070C';
        sCtx.fillRect(0, 0, sheet.width, sheet.height);

        renderer.setSize(half, half, false);
        camera.aspect = 1;
        camera.updateProjectionMatrix();

        const angles = [
          { label: 'FRONT 0°', x: 0, y: 0.14, z: 4.15 },
          { label: '3/4 LEFT -42°', x: -2.75, y: 0.3, z: 3.1 },
          { label: '3/4 RIGHT +42°', x: 2.75, y: 0.3, z: 3.1 },
          { label: 'PARALLAX +78°', x: 3.9, y: 0.25, z: 0.85 },
        ];

        angles.forEach((a, idx) => {
          camera.position.set(a.x, a.y, a.z);
          controls.target.set(0, 0.12, 0);
          controls.update();
          renderer.render(scene, camera);
          const ox = (idx % 2) * half;
          const oy = Math.floor(idx / 2) * half;
          sCtx.drawImage(renderer.domElement, ox, oy, half, half);
          sCtx.fillStyle = 'rgba(9, 10, 13, 0.72)';
          sCtx.fillRect(ox + 10, oy + 10, 148, 26);
          sCtx.fillStyle = '#F1F5F9';
          sCtx.font = 'bold 13px sans-serif';
          sCtx.fillText(a.label, ox + 18, oy + 28);
        });

        camera.position.copy(prevPos);
        controls.target.copy(prevTarget);
        camera.aspect = prevAspect;
        camera.updateProjectionMatrix();
        controls.update();
        renderer.setSize(prevSize.x, prevSize.y, false);
        renderer.render(scene, camera);
        return sheet.toDataURL('image/png');
      },

      captureNormalMapPng: () => engineRef.current?.normalCanvasDataUrl ?? null,

      recordCameraClipWebm: async (outW, outH, fps, onProgress) => {
        const eng = engineRef.current;
        if (!eng) throw new Error('Viewport 3D belum siap.');
        const { renderer, scene, camera, controls, stageBuild, backdropRoot } = eng;
        const canvas = renderer.domElement;
        if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
          throw new Error('Perangkat ini tidak mendukung perekaman video WebM di WebView.');
        }

        const cfg = configRef.current;
        const exportMode = cfg.videoBackdropMode;
        const bp = getBackdropClearParams(exportMode);

        // Offscreen 2D compositor canvas so Post-FX & exact alpha/chroma clear are baked into WebM
        const compCanvas = document.createElement('canvas');
        compCanvas.width = outW;
        compCanvas.height = outH;
        const compCtx = compCanvas.getContext('2d')!;

        const prevSize = new THREE.Vector2();
        renderer.getSize(prevSize);
        const prevAspect = camera.aspect;
        const prevPos = camera.position.clone();
        const prevTarget = controls.target.clone();
        const prevFov = camera.fov;
        const prevStageVis = stageBuild?.group.visible ?? true;
        const prevBdVis = backdropRoot.visible;
        const prevBg = scene.background;
        const prevFogDensity = scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0;

        renderer.setSize(outW, outH, false);
        camera.aspect = outW / outH;
        camera.updateProjectionMatrix();

        if (bp.hideStage) {
          if (stageBuild) stageBuild.group.visible = false;
          backdropRoot.visible = false;
          scene.background = null;
          if (scene.fog instanceof THREE.FogExp2) scene.fog.density = 0;
        }
        renderer.setClearColor(bp.hex, bp.alpha);

        const stream = compCanvas.captureStream(fps);
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
          ? 'video/webm;codecs=vp8'
          : 'video/webm';
        const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_800_000 });
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };

        const durSec = Math.max(2, Math.min(12, cfg.recordDurationSec || 4));
        const effFps = Math.min(30, fps);
        const totalFrames = Math.max(24, Math.round(durSec * effFps));
        const frameDelayMs = Math.round(1000 / effFps);
        const useTimeline = cfg.timelineActive && cfg.cameraShots.length >= 2;
        const gradeObj =
          COLOR_GRADE_PRESETS.find((g) => g.id === cfg.colorGrade) ?? COLOR_GRADE_PRESETS[0];

        const finished = new Promise<Blob>((resolve) => {
          recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
        });

        recorder.start();
        for (let f = 0; f <= totalFrames; f++) {
          const u = f / totalFrames;
          if (useTimeline) {
            const shot = evaluateMultiShotTimeline(cfg.cameraShots, u);
            if (shot) {
              camera.position.set(shot.posX, shot.posY, shot.posZ);
              controls.target.set(shot.lookX, shot.lookY, shot.lookZ);
              camera.fov = shot.fovDeg;
              camera.updateProjectionMatrix();
              eng.characterRoot.position.set(shot.charOffsetX, shot.charOffsetY, shot.charOffsetZ);
              eng.propsRoot.position.set(shot.charOffsetX, shot.charOffsetY, shot.charOffsetZ);
              eng.glbRoot.position.set(shot.charOffsetX, shot.charOffsetY, shot.charOffsetZ);
              eng.titleRoot.position.set(shot.charOffsetX, shot.charOffsetY, shot.charOffsetZ);
            }
            controls.update();
          } else {
            const camState = evaluateCameraRigAt(u, {
              preset: cfg.cameraPreset === 'manual' ? 'orbit360' : cfg.cameraPreset,
              durationMs: durSec * 1000,
              orbitIntensity: cfg.cameraOrbitIntensity,
              shakeAmount: cfg.cameraShake,
            });
            camera.position.set(camState.posX, camState.posY, camState.posZ);
            controls.target.set(camState.lookX, camState.lookY, camState.lookZ);
            camera.fov = camState.fovDeg;
            camera.updateProjectionMatrix();
            controls.update();
            camera.rotateZ((camState.rollDeg * Math.PI) / 180);
          }

          renderer.render(scene, camera);
          compCtx.clearRect(0, 0, outW, outH);
          if (!bp.hideStage) {
            compCtx.fillStyle = '#07080d';
            compCtx.fillRect(0, 0, outW, outH);
          } else if (bp.alpha > 0) {
            compCtx.fillStyle = bp.hex;
            compCtx.fillRect(0, 0, outW, outH);
          }
          const cssFilter = buildPostFxCssFilter(gradeObj.cssFilter, cfg.postFx, 0);
          compCtx.filter = cssFilter !== 'none' ? cssFilter : 'none';
          compCtx.drawImage(canvas, 0, 0, outW, outH);
          compCtx.filter = 'none';

          if (!bp.hideStage && cfg.postFx.vignetteStrength > 0) {
            const vGrad = compCtx.createRadialGradient(
              outW * 0.5,
              outH * 0.5,
              Math.min(outW, outH) * 0.28,
              outW * 0.5,
              outH * 0.5,
              Math.max(outW, outH) * 0.65
            );
            vGrad.addColorStop(0, 'rgba(0,0,0,0)');
            vGrad.addColorStop(1, `rgba(0,0,0,${(cfg.postFx.vignetteStrength * 0.85).toFixed(2)})`);
            compCtx.fillStyle = vGrad;
            compCtx.fillRect(0, 0, outW, outH);
          }
          if (!bp.hideStage && cfg.cinemaBars) {
            const bh = Math.round(outH * 0.075);
            compCtx.fillStyle = '#020305';
            compCtx.fillRect(0, 0, outW, bh);
            compCtx.fillRect(0, outH - bh, outW, bh);
          }

          onProgress?.(Math.round((f / totalFrames) * 100));
          await new Promise((r) => setTimeout(r, frameDelayMs));
        }
        recorder.stop();
        const blob = await finished;

        // Restore live viewport state cleanly
        if (stageBuild) stageBuild.group.visible = prevStageVis;
        backdropRoot.visible = prevBdVis;
        scene.background = prevBg;
        if (scene.fog instanceof THREE.FogExp2) scene.fog.density = prevFogDensity;
        renderer.setClearColor('#07080d', 1);
        camera.position.copy(prevPos);
        controls.target.copy(prevTarget);
        camera.fov = prevFov;
        camera.aspect = prevAspect;
        camera.updateProjectionMatrix();
        controls.update();
        renderer.setSize(prevSize.x, prevSize.y, false);
        renderer.render(scene, camera);
        return blob;
      },

      async exportModel3D(format, includeProps, baseFilename) {
        const eng = engineRef.current;
        if (!eng) throw new Error('Engine 3D belum siap.');
        const sources: Array<{ root: THREE.Object3D; label: string }> = [
          { root: eng.characterRoot, label: 'Pass_Character' },
        ];
        if (includeProps) {
          if (eng.propsRoot.children.length > 0) {
            sources.push({ root: eng.propsRoot, label: 'Pass_Props' });
          }
          if (eng.titleRoot.children.length > 0) {
            sources.push({ root: eng.titleRoot, label: 'Pass_Chrome_Title' });
          }
          if (eng.glbRoot.children.length > 0) {
            sources.push({ root: eng.glbRoot, label: 'Pass_GLB_Imported' });
          }
          if (eng.catalogArchRoot.children.length > 0) {
            sources.push({ root: eng.catalogArchRoot, label: 'Catalog_Architecture' });
          }
          if (eng.ninzyBridge.rootGroup.children.length > 0) {
            sources.push({ root: eng.ninzyBridge.rootGroup, label: 'Pass_NINZY_Objects' });
          }
        }
        const name = baseFilename || (includeProps ? 'amcut_scene_3d' : 'amcut_character_3d');
        if (format === 'glb') {
          return exportGroupsToGlb(sources, name);
        }
        return exportGroupsToObj(sources, name);
      },

      setCameraView(view: NinzyOrthoView) {
        engineRef.current?.ninzyBridge.setCameraView(view);
        engineRef.current?.requestRender();
      },

      async importNinzyGlb(nodeId: string, buffer: ArrayBuffer) {
        const eng = engineRef.current;
        if (!eng) throw new Error('Engine 3D belum siap.');
        await eng.ninzyBridge.importGlbBuffer(nodeId, buffer);
        eng.requestRender();
      },
    }));

    const grade = COLOR_GRADE_PRESETS.find((g) => g.id === config.colorGrade) ?? COLOR_GRADE_PRESETS[0];

    const handleCharPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (config.navMode !== 'move_char') return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStateRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    };
    const handleCharPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (config.navMode !== 'move_char' || !dragStateRef.current.active) return;
      const dx = e.clientX - dragStateRef.current.lastX;
      const dy = e.clientY - dragStateRef.current.lastY;
      dragStateRef.current.lastX = e.clientX;
      dragStateRef.current.lastY = e.clientY;
      const scale = 0.0085;
      const nextX = Math.max(-3, Math.min(3, configRef.current.charOffsetX + dx * scale));
      const nextY = Math.max(-1.5, Math.min(2, configRef.current.charOffsetY - dy * scale));
      onCharOffsetRef.current?.(Number(nextX.toFixed(2)), Number(nextY.toFixed(2)));
    };
    const handleCharPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragStateRef.current.active) return;
      dragStateRef.current.active = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer already released
      }
    };

    const baseCombinedFilter = buildPostFxCssFilter(grade.cssFilter, config.postFx, 0);
    const combinedFilter = [
      baseCombinedFilter !== 'none' ? baseCombinedFilter : '',
      catalogResolved.extraCssFilter,
    ]
      .filter(Boolean)
      .join(' ') || 'none';
    const showAlphaChecker = config.previewBackdropMode && config.videoBackdropMode === 'alpha';
    const hideOverlaysForKey = config.previewBackdropMode && config.videoBackdropMode !== 'stage';

    return (
      <div
        className={`w-full h-full rounded-xl overflow-hidden relative select-none touch-none ${
          config.navMode === 'move_char'
            ? 'cursor-move'
            : config.navMode === 'pan'
            ? 'cursor-grab active:cursor-grabbing'
            : 'cursor-default'
        }`}
        style={{
          backgroundColor: showAlphaChecker ? '#111827' : '#05070C',
          backgroundImage: showAlphaChecker
            ? 'linear-gradient(45deg, #1f2937 25%, transparent 25%), linear-gradient(-45deg, #1f2937 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f2937 75%), linear-gradient(-45deg, transparent 75%, #1f2937 75%)'
            : undefined,
          backgroundSize: showAlphaChecker ? '18px 18px' : undefined,
          backgroundPosition: showAlphaChecker ? '0 0, 0 9px, 9px -9px, -9px 0' : undefined,
        }}
        onPointerDown={handleCharPointerDown}
        onPointerMove={handleCharPointerMove}
        onPointerUp={handleCharPointerUp}
        onPointerCancel={handleCharPointerUp}
      >
        <div
          ref={mountRef}
          className="absolute inset-0"
          style={{ filter: combinedFilter !== 'none' ? combinedFilter : undefined }}
          aria-label="Viewport Panggung 3D"
        />
        {/* Anime Bloom Neon Aura Glow Layer (zero backdrop-filter!) */}
        {!(config.previewBackdropMode && config.videoBackdropMode !== 'stage') &&
          config.postFx.bloomEnabled &&
          config.postFx.bloomStrength > 0 && (
            <div
              data-testid="postfx-bloom-layer"
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(circle at 50% 44%, ${config.keyLightHex}38 0%, ${config.rimLightHex}1c 38%, transparent 72%)`,
                mixBlendMode: 'screen',
                opacity: Math.min(0.9, config.postFx.bloomStrength * 0.72),
              }}
            />
          )}
        {/* RGB Glitch Split Accent Layer */}
        <div
          ref={glitchLayerRef}
          className="pointer-events-none absolute inset-0"
          style={{
            opacity: 0,
            background:
              'repeating-linear-gradient(0deg, rgba(255,0,85,0.22) 0px, rgba(255,0,85,0.22) 2px, transparent 2px, transparent 9px, rgba(0,242,255,0.2) 9px, rgba(0,242,255,0.2) 11px, transparent 11px, transparent 22px)',
            mixBlendMode: 'screen',
          }}
        />
        {/* CRT / Anime Scanlines Overlay */}
        {!(config.previewBackdropMode && config.videoBackdropMode !== 'stage') &&
          config.postFx.scanlinesEnabled && (
            <div
              data-testid="postfx-scanline-layer"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(0deg, rgba(0,0,0,0.28) 0px, rgba(0,0,0,0.28) 1px, transparent 1px, transparent 3px)',
              }}
            />
          )}
        {/* Cinematic Vignette */}
        {!(config.previewBackdropMode && config.videoBackdropMode !== 'stage') &&
          config.postFx.vignetteStrength > 0 && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background: `radial-gradient(circle at 50% 50%, transparent 45%, rgba(2,3,6,${Math.min(
                  0.88,
                  config.postFx.vignetteStrength * 0.85
                ).toFixed(2)}) 100%)`,
              }}
            />
          )}
        {!(config.previewBackdropMode && config.videoBackdropMode !== 'stage') &&
          grade.tintOpacity > 0 && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{ backgroundColor: grade.tintHex, opacity: grade.tintOpacity }}
            />
          )}
        {!hideOverlaysForKey &&
          config.cinemaBars && (
            <>
              <div className="pointer-events-none absolute top-0 left-0 right-0 h-[7.5%] bg-[#020305]" />
              <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[7.5%] bg-[#020305]" />
            </>
          )}
        {/* Catalog Framing & Composition Technical Overlays */}
        {!hideOverlaysForKey && catalogResolved.utilLetterboxScope && (
          <>
            <div className="pointer-events-none absolute top-0 left-0 right-0 h-[12%] bg-[#020305]" />
            <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-[12%] bg-[#020305]" />
          </>
        )}
        {!hideOverlaysForKey && catalogResolved.utilPillarboxDoc && (
          <>
            <div className="pointer-events-none absolute top-0 bottom-0 left-0 w-[12%] bg-[#020305]/92" />
            <div className="pointer-events-none absolute top-0 bottom-0 right-0 w-[12%] bg-[#020305]/92" />
          </>
        )}
        {!hideOverlaysForKey && catalogResolved.utilRuleThirds && (
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/30" />
            <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/30" />
            <div className="absolute left-0 right-0 top-1/3 h-px bg-white/30" />
            <div className="absolute left-0 right-0 top-2/3 h-px bg-white/30" />
          </div>
        )}
        {!hideOverlaysForKey && catalogResolved.utilGoldenRatio && (
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute top-0 bottom-0 left-[38.2%] w-px bg-amber-300/40" />
            <div className="absolute top-0 bottom-0 left-[61.8%] w-px bg-amber-300/40" />
            <div className="absolute left-0 right-0 top-[38.2%] h-px bg-amber-300/40" />
            <div className="absolute left-0 right-0 top-[61.8%] h-px bg-amber-300/40" />
          </div>
        )}
        {!hideOverlaysForKey && catalogResolved.utilSafeTitleBox && (
          <div className="pointer-events-none absolute inset-[8%] border border-dashed border-sky-300/50 rounded-sm" />
        )}
        {!hideOverlaysForKey && catalogResolved.utilCenterCross && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-6 h-px bg-white/60 absolute" />
            <div className="h-6 w-px bg-white/60 absolute" />
          </div>
        )}
      </div>
    );
  }
);
