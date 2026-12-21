import React, { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Box,
  Camera,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  Grid2x2,
  Hand,
  Layers,
  Move,
  Orbit,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { NinzyObjectsPanel } from './stage3d/NinzyObjectsPanel';
import { generateBlenderPythonScript } from '../ninzy/data/blenderExporter';
import {
  deserializeProject,
  loadOrCreateActiveProject,
  saveProject,
  serializeProject,
} from '../ninzy/data/projectStorage';
import {
  createHistory,
  executeCommand,
  redoCommand,
  undoCommand,
  type CommandHistory,
  type NinzyCommand,
} from '../ninzy/domain/commands';
import {
  createEmptyProject,
  createNode,
  createStarterProject,
  defaultTransform,
  type NinzyCameraRigSettings,
  type NinzyProject,
  type NinzyTransform,
  type NinzyViewportShading,
} from '../ninzy/domain/types';
import type { NinzyGizmoMode } from '../ninzy/engine/NinzySceneBridge';
import { StageAudioAnalyzer } from '../core/audioAnalyzer';
import { generateCameraTrackAlightMotionXML } from '../core/cameraRigSync';
import {
  COLOR_GRADE_PRESETS,
  LIGHTING_PRESETS,
  STAGE_PRESETS,
  type AuraModeId,
  type CameraPresetId,
  type ColorGradeId,
  type IdleMotionId,
  type LightingPresetId,
  type ProceduralPropId,
  type ShaderPresetId,
  type ShatterMode,
  type StagePresetId,
} from '../core/depthStageMath';
import {
  createDefaultCustomBackdropConfig,
  createDefaultPostFxConfig,
  createNeutralPoseMap,
  generateMultiShotAlightMotionXML,
  type CameraEaseId,
  type CameraShotKeyframe,
} from '../core/stage3dStudioPro';
import type { SliceProject } from '../core/types';
import { validateXML } from '../core/validator';
import { saveBlobCrossPlatform } from '../core/zipStreamingExporter';
import {
  Stage3DViewport,
  type Stage3DConfig,
  type Stage3DHandle,
  type StageNavMode,
} from './stage3d/Stage3DViewport';
import {
  AudioReactivePanel,
  CustomBackdropPanel,
  MultiShotTimelinePanel,
  PoseRigPanel,
  PostFxAnimePanel,
  WebmExportCard,
} from './stage3d/StudioProPanels';

import { Catalog200Panel } from './stage3d/Catalog200Panel';
import {
  TOTAL_3D_FEATURE_COUNT,
  VIEWPORT_ASPECT_OPTIONS,
  getExportSizeForAspect,
  pickRandomCatalogCombo,
  toggleCatalogFeatureId,
  type ViewportAspectMode,
} from '../core/catalog3d200';

interface Tab3DStageProps {
  project: SliceProject | null;
  onLoadSampleAndSlice: () => void;
  onGoImport: () => void;
}

type StageControlTab = 'objects' | 'catalog' | 'stage' | 'fx' | 'look' | 'camera' | 'export';

function createUnifiedDefaultNinzyProject(): NinzyProject {
  const base = createStarterProject('NINZY 3D Terpadu');
  // Remove redundant floor plane and center overlap so the 80-layer character stands proudly in center
  base.nodes = base.nodes.filter((n) => n.id !== 'floor-main' && n.id !== 'key-light' && n.id !== 'rim-light');
  for (const n of base.nodes) {
    if (n.id === 'hero-cube') {
      n.transform = defaultTransform({ x: -2.2, y: 0.25, z: -0.5 }, { x: 0, y: 25, z: 0 }, { x: 0.72, y: 0.72, z: 0.72 });
    } else if (n.id === 'hero-torus') {
      n.transform = defaultTransform({ x: 2.2, y: 0.45, z: -0.5 }, { x: 20, y: -30, z: 0 }, { x: 0.65, y: 0.65, z: 0.65 });
    } else if (n.id === 'orbit-sphere') {
      n.transform = defaultTransform({ x: 0, y: 1.2, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0.42, y: 0.42, z: 0.42 });
    }
  }
  base.tracks = base.tracks.map((tr) =>
    tr.id === 'trk-cube-pos'
      ? {
          ...tr,
          keyframes: [
            { id: 'kf-cp1', frame: 0, value: { x: -2.2, y: 0.25, z: -0.5 }, easing: 'easeInOut' },
            { id: 'kf-cp2', frame: 60, value: { x: -2.2, y: 0.8, z: -0.5 }, easing: 'easeInOut' },
            { id: 'kf-cp3', frame: 120, value: { x: -2.2, y: 0.25, z: -0.5 }, easing: 'easeInOut' },
          ],
        }
      : tr
  );
  return base;
}

function getExportDimensions(aspect: ViewportAspectMode, highQuality: boolean): { w: number; h: number } {
  return getExportSizeForAspect(aspect, highQuality);
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const Tab3DStage: React.FC<Tab3DStageProps> = ({
  project,
  onLoadSampleAndSlice,
  onGoImport,
}) => {
  const viewportRef = useRef<Stage3DHandle>(null);
  const glbInputRef = useRef<HTMLInputElement>(null);
  const audioAnalyzerRef = useRef<StageAudioAnalyzer | null>(null);
  if (!audioAnalyzerRef.current) {
    audioAnalyzerRef.current = new StageAudioAnalyzer();
  }
  useEffect(() => {
    return () => {
      audioAnalyzerRef.current?.dispose();
      audioAnalyzerRef.current = null;
    };
  }, []);

  const [controlTab, setControlTab] = useState<StageControlTab>('objects');
  const [zenMode, setZenMode] = useState(false);
  const [exportAspect, setExportAspect] = useState<ViewportAspectMode>('16:9');
  const [glbName, setGlbName] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [activeLightPreset, setActiveLightPreset] = useState<LightingPresetId>('dual_neon');
  const [includePropsInModelExport, setIncludePropsInModelExport] = useState(true);

  // Unified NINZY 3D Scene state (runs in the exact same WebGL viewport as Stage3D)
  const [ninzyHistory, setNinzyHistory] = useState<CommandHistory>(() => {
    try {
      const existing = loadOrCreateActiveProject();
      // If user hasn't customized away from the raw starter project, frame props cleanly around center
      if (existing.name === 'Proyek Studio 1' && existing.nodes.some((n) => n.id === 'floor-main')) {
        return createHistory(createUnifiedDefaultNinzyProject());
      }
      return createHistory(existing);
    } catch {
      return createHistory(createUnifiedDefaultNinzyProject());
    }
  });
  const ninzyProject = ninzyHistory.present;
  const [ninzyFrame, setNinzyFrame] = useState(0);
  const [ninzyPlaying, setNinzyPlaying] = useState(false);
  const [ninzySelectedIds, setNinzySelectedIds] = useState<string[]>([]);
  const [ninzyGizmoMode, setNinzyGizmoMode] = useState<NinzyGizmoMode>('translate');
  const [ninzyShading, setNinzyShading] = useState<NinzyViewportShading>('material');

  const ninzyDispatch = useCallback((cmd: NinzyCommand) => {
    setNinzyHistory((h) => executeCommand(h, cmd));
  }, []);
  const ninzyUndo = useCallback(() => setNinzyHistory((h) => undoCommand(h)), []);
  const ninzyRedo = useCallback(() => setNinzyHistory((h) => redoCommand(h)), []);
  const handleNinzySelect = useCallback((nodeId: string | null, additive = false) => {
    if (!nodeId) {
      setNinzySelectedIds([]);
      return;
    }
    setNinzySelectedIds((prev) =>
      additive ? (prev.includes(nodeId) ? prev.filter((x) => x !== nodeId) : [...prev, nodeId]) : [nodeId]
    );
  }, []);
  const handleNinzyTransformCommit = useCallback(
    (nodeId: string, transform: NinzyTransform) => {
      ninzyDispatch({ type: 'SET_TRANSFORM', nodeId, transform });
    },
    [ninzyDispatch]
  );
  const handleNinzyUpdateCameraRig = useCallback((partial: Partial<NinzyCameraRigSettings>) => {
    setNinzyHistory((h) => ({
      ...h,
      present: {
        ...h.present,
        cameraRig: {
          ...(h.present.cameraRig ?? {
            mode: 'free',
            speed: 1,
            radius: 6.5,
            height: 2.2,
            shake: 0,
            fov: 45,
            targetNodeId: null,
          }),
          ...partial,
        },
        updatedAt: new Date().toISOString(),
      },
    }));
  }, []);

  // Auto-save NINZY unified scene project
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        saveProject(ninzyProject);
      } catch {
        // Ignore storage quota errors
      }
    }, 300);
    return () => clearTimeout(t);
  }, [ninzyProject]);

  // NINZY object keyframe animation clock
  useEffect(() => {
    if (!ninzyPlaying) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setNinzyFrame((prev) => {
        const next = prev + dt * ninzyProject.timeline.fps;
        if (next > ninzyProject.timeline.durationFrames) return 0;
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ninzyPlaying, ninzyProject.timeline.fps, ninzyProject.timeline.durationFrames]);

  // Blender-inspired shortcuts inside the unified 3D Studio
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = ev.key.toLowerCase();
      if (key === 'g' || key === 'w') {
        setNinzyGizmoMode('translate');
      } else if (key === 'r' && !ev.shiftKey) {
        setNinzyGizmoMode('rotate');
      } else if (key === 'e') {
        setNinzyGizmoMode('rotate');
      } else if (key === 's' && !ev.ctrlKey && !ev.metaKey) {
        setNinzyGizmoMode('scale');
      } else if (key === 'd' && ev.shiftKey && ninzySelectedIds[0]) {
        ev.preventDefault();
        ninzyDispatch({ type: 'DUPLICATE_NODE', nodeId: ninzySelectedIds[0] });
        setStatusNotice('Objek diduplikat (Shift+D).');
      } else if ((key === 'x' || ev.key === 'Delete') && ninzySelectedIds[0]) {
        ninzyDispatch({ type: 'DELETE_NODES', nodeIds: ninzySelectedIds });
        setNinzySelectedIds([]);
        setStatusNotice('Objek dihapus.');
      } else if (key === 'h' && ninzySelectedIds[0]) {
        const target = ninzyProject.nodes.find((n) => n.id === ninzySelectedIds[0]);
        if (target) {
          ninzyDispatch({ type: 'SET_VISIBILITY', nodeId: target.id, visible: !target.visible });
        }
      } else if (ev.key === '1') {
        viewportRef.current?.setCameraView('front');
        setStatusNotice('Kamera: Depan (1)');
      } else if (ev.key === '3') {
        viewportRef.current?.setCameraView('right');
        setStatusNotice('Kamera: Kanan (3)');
      } else if (ev.key === '7') {
        viewportRef.current?.setCameraView('top');
        setStatusNotice('Kamera: Atas (7)');
      } else if (ev.key === '5' || ev.key === '0') {
        viewportRef.current?.setCameraView('persp');
        setStatusNotice('Kamera: Perspektif');
      } else if (key === 'z' && !ev.ctrlKey && !ev.metaKey) {
        const order: NinzyViewportShading[] = ['material', 'solid', 'wireframe', 'xray'];
        setNinzyShading((cur) => order[(order.indexOf(cur) + 1) % order.length]);
      } else if ((ev.ctrlKey || ev.metaKey) && key === 'z' && !ev.shiftKey) {
        ev.preventDefault();
        ninzyUndo();
      } else if ((ev.ctrlKey || ev.metaKey) && (key === 'y' || (ev.shiftKey && key === 'z'))) {
        ev.preventDefault();
        ninzyRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ninzySelectedIds, ninzyProject.nodes, ninzyDispatch, ninzyUndo, ninzyRedo]);

  const handleExportBlenderPy = () => {
    const py = generateBlenderPythonScript(ninzyProject);
    const blob = new Blob([py], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ninzyProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_blender.py`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNotice('Skrip Blender (.py) berhasil diunduh.');
  };

  const handleCopyBlenderPy = async () => {
    const py = generateBlenderPythonScript(ninzyProject);
    try {
      await navigator.clipboard.writeText(py);
      setStatusNotice('Skrip Blender (.py) disalin ke clipboard.');
    } catch {
      setStatusNotice('Gagal menyalin otomatis. Gunakan tombol Unduh Skrip .PY.');
    }
  };

  const handleExportNinzyJson = () => {
    const json = serializeProject(ninzyProject);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ninzyProject.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.ninzy3d.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNotice('Proyek .ninzy3d.json diunduh.');
  };

  const handleImportNinzyJson = async (file: File) => {
    try {
      const txt = await file.text();
      const parsed = deserializeProject(txt);
      if (parsed) {
        setNinzyHistory(createHistory(parsed));
        setNinzySelectedIds([]);
        setNinzyFrame(0);
        setStatusNotice(`Proyek "${parsed.name}" dimuat.`);
      } else {
        setStatusNotice('Format file .ninzy3d.json tidak valid.');
      }
    } catch {
      setStatusNotice('Gagal membaca file proyek.');
    }
  };

  const handleImportNinzyGlb = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const node = createNode('glb', { name: file.name.replace(/\.(glb|gltf)$/i, '') });
      node.assetName = file.name;
      ninzyDispatch({ type: 'ADD_NODE', node });
      setNinzySelectedIds([node.id]);
      setTimeout(() => {
        viewportRef.current?.importNinzyGlb(node.id, buf).catch(() => {});
      }, 80);
      setStatusNotice(`Model "${file.name}" ditambahkan ke scene.`);
    } catch {
      setStatusNotice('Gagal memuat file .GLB.');
    }
  };

  const [config, setConfig] = useState<Stage3DConfig>({
    stagePreset: 'neon_rain',
    zSpread: 1.0,
    fanSpreadX: 0,
    charOffsetX: 0,
    charOffsetY: 0,
    charOffsetZ: 0,
    navMode: 'orbit',
    floorReflectivity: 0.85,
    showFloorGrid: false,
    fogDensityScale: 1.0,
    shatterMode: 'off',
    shatterProgress: 0,
    autoDropShatter: false,
    idleMotion: 'breathe',
    beatPulseEnabled: false,
    beatBpm: 128,
    auraMode: 'none',
    fxSpeedLines: false,
    fxShockwave: false,
    cameraPreset: 'manual',
    cameraPlaying: false,
    cameraProgress: 0,
    cameraDurationMs: 4000,
    cameraOrbitIntensity: 1.0,
    cameraShake: 0,
    turntableSpin: false,
    shaderMode: 'original',
    enableAutoNormal: true,
    wireframeOverlay: false,
    keyLightHex: '#00f2ff',
    keyLightIntensity: 24,
    keyLightAngleDeg: 45,
    rimLightHex: '#ff0055',
    rimLightIntensity: 26,
    rimLightAngleDeg: -135,
    autoSpinLights: false,
    colorGrade: 'none',
    cinemaBars: false,
    proceduralProp: 'rune_ring',
    chromeTitleText: 'AM CUT 3D',
    chromeTitleEnabled: true,
    chromeTitlePlacement: 'halo',
    highQualityRender: false,
    cameraShots: [],
    timelineActive: false,
    timelinePlaying: false,
    timelineProgress: 0,
    timelineDurationMs: 5000,
    audioReactiveEnabled: true,
    audioSensitivity: 1.2,
    groupPoses: createNeutralPoseMap(),
    videoBackdropMode: 'stage',
    previewBackdropMode: false,
    recordDurationSec: 5,
    postFx: createDefaultPostFxConfig(),
    customBackdrop: createDefaultCustomBackdropConfig(),
    catalogActiveIds: [],
  });

  const patchConfig = (partial: Partial<Stage3DConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));
  };

  const handleResetView = () => {
    patchConfig({
      charOffsetX: 0,
      charOffsetY: 0,
      charOffsetZ: 0,
      cameraPreset: 'manual',
      cameraPlaying: false,
      cameraProgress: 0,
      timelineActive: false,
      timelinePlaying: false,
    });
    viewportRef.current?.resetCameraAndRig();
    setStatusNotice('Kamera & posisi karakter dikembalikan ke tengah.');
  };

  const handleAddShot = (ease: CameraEaseId) => {
    if (!viewportRef.current) return;
    const raw = viewportRef.current.getCurrentCameraShot();
    const letter = String.fromCharCode(65 + (config.cameraShots.length % 26));
    const shot: CameraShotKeyframe = {
      id: `shot_${Date.now()}_${config.cameraShots.length}`,
      label: `Shot ${letter}`,
      ...raw,
      ease,
    };
    const nextShots = [...config.cameraShots, shot];
    patchConfig({ cameraShots: nextShots, timelineActive: nextShots.length >= 2 });
    setStatusNotice(`${shot.label} disimpan (${nextShots.length} shot di timeline).`);
  };

  const handleOverwriteShot = (id: string) => {
    if (!viewportRef.current) return;
    const raw = viewportRef.current.getCurrentCameraShot();
    patchConfig({
      cameraShots: config.cameraShots.map((s) => (s.id === id ? { ...s, ...raw } : s)),
    });
    setStatusNotice('Sudut kamera shot berhasil diperbarui.');
  };

  const handleExportMultiShotXml = async () => {
    if (config.cameraShots.length < 2) return;
    const { w: outW, h: outH } = getExportDimensions(exportAspect, config.highQualityRender);
    const res = generateMultiShotAlightMotionXML(config.cameraShots, {
      durationMs: config.timelineDurationMs,
      fps: 60,
      sceneWidth: outW,
      sceneHeight: outH,
      sampleFps: 24,
      titleLabel: 'AM_Cut_MultiShot_3D',
    });
    const check = validateXML(res.xml);
    if (!check.valid) {
      setStatusNotice(check.errorMessage ?? 'XML Multi-Shot tidak valid.');
      return;
    }
    const blob = new Blob([res.xml], { type: 'application/xml;charset=utf-8' });
    const saved = await saveBlobCrossPlatform(blob, `multishot_cam_${config.cameraShots.length}shots.xml`);
    setStatusNotice(`XML Multi-Shot (${res.keyframeCount} KF) disimpan: ${saved.message}`);
  };

  const handleRecordWebmOnly = async () => {
    if (!viewportRef.current) return;
    setIsExporting(true);
    const { w: outW, h: outH } = getExportDimensions(exportAspect, config.highQualityRender);
    const modeLabel =
      config.videoBackdropMode === 'alpha'
        ? 'Transparan Alpha'
        : config.videoBackdropMode === 'green'
        ? 'Green Screen'
        : config.videoBackdropMode === 'blue'
        ? 'Blue Screen'
        : 'Stage Asli';
    setStatusNotice(`Merekam WebM (${modeLabel} · ${outW}×${outH} · ${config.recordDurationSec} dtk)...`);
    try {
      const blob = await viewportRef.current.recordCameraClipWebm(outW, outH, 24, (pct) => {
        setStatusNotice(`Merekam WebM (${modeLabel}): ${pct}%`);
      });
      const res = await saveBlobCrossPlatform(
        blob,
        `am_cut_3d_${config.videoBackdropMode}_${exportAspect.replace(':', 'x')}.webm`
      );
      setStatusNotice(`Video WebM (${modeLabel}) selesai disimpan: ${res.message}`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Gagal merekam video WebM.');
    } finally {
      setIsExporting(false);
    }
  };

  const applyLightPreset = (id: LightingPresetId) => {
    const p = LIGHTING_PRESETS.find((lp) => lp.id === id);
    if (!p) return;
    setActiveLightPreset(id);
    patchConfig({
      keyLightHex: p.keyHex,
      keyLightIntensity: p.keyIntensity,
      keyLightAngleDeg: p.keyAngleDeg,
      rimLightHex: p.rimHex,
      rimLightIntensity: p.rimIntensity,
      rimLightAngleDeg: p.rimAngleDeg,
    });
  };

  const handleUploadGlb = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !viewportRef.current) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (reader.result instanceof ArrayBuffer) {
        try {
          const loaded = await viewportRef.current!.loadGlbBuffer(reader.result, file.name);
          setGlbName(loaded);
          setStatusNotice(`Model 3D ${loaded} berhasil dimuat ke panggung.`);
        } catch (err) {
          setStatusNotice(err instanceof Error ? err.message : 'Gagal memuat file .glb/.gltf.');
        }
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleExportMultiPassZip = async () => {
    if (!viewportRef.current) return;
    setIsExporting(true);
    const { w: outW, h: outH } = getExportDimensions(exportAspect, config.highQualityRender);
    setStatusNotice(`Merender 4 pass terpisah (${outW}×${outH}px)...`);
    try {
      const passes = viewportRef.current.captureMultiPassPngs(outW, outH);
      const zip = new JSZip();
      zip.file('Pass_Background.png', dataUrlToUint8Array(passes.backgroundPng));
      zip.file('Pass_Character.png', dataUrlToUint8Array(passes.characterPng));
      zip.file('Pass_Foreground_FX.png', dataUrlToUint8Array(passes.foregroundPng));
      zip.file('Depth_Mask.png', dataUrlToUint8Array(passes.depthMaskPng));

      const docXml = `<?xml version='1.0' encoding='UTF-8' ?>
<scene title='AM_Cut_3D_MultiPass' width='${outW}' height='${outH}' exportWidth='${outW}' exportHeight='${outH}' precompose='dynamicResolution' bgcolor='#ff000000' totalTime='5000' fps='60' amver='594' ffver='105' am='com.alightcreative.motion/4.2.0' amplatform='android'>
  <shape id='8001' label='Pass_Background' startTime='0' endTime='5000' fillType='color' s='.rect'><transform><location value='${outW / 2},${outH / 2},0' /></transform><fillColor value='#ff0a0e17' /></shape>
  <shape id='8002' label='Pass_Character' startTime='0' endTime='5000' fillType='color' s='.rect'><transform><location value='${outW / 2},${outH / 2},0' /></transform><fillColor value='#ff38bdf8' /></shape>
  <shape id='8003' label='Pass_Foreground_FX' startTime='0' endTime='5000' fillType='color' s='.rect'><transform><location value='${outW / 2},${outH / 2},0' /></transform><fillColor value='#ffff0055' /></shape>
</scene>`;
      zip.file('am_multipass_guide.xml', docXml);

      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const res = await saveBlobCrossPlatform(blob, `am_cut_3d_multipass_${exportAspect.replace(':', 'x')}.zip`);
      setStatusNotice(`Multi-Pass ZIP selesai (${outW}×${outH}px): ${res.message}`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Gagal mengekspor Multi-Pass ZIP.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCameraXmlOnly = async () => {
    const { w: outW, h: outH } = getExportDimensions(exportAspect, config.highQualityRender);
    const presetToSync = config.cameraPreset === 'manual' ? 'orbit360' : config.cameraPreset;
    const result = generateCameraTrackAlightMotionXML({
      preset: presetToSync,
      durationMs: config.cameraDurationMs,
      fps: 60,
      sceneWidth: outW,
      sceneHeight: outH,
      sampleFps: 24,
      orbitIntensity: config.cameraOrbitIntensity,
      shakeAmount: config.cameraShake,
      titleLabel: `3D_Cam_${presetToSync}`,
    });
    const check = validateXML(result.xml);
    if (!check.valid) {
      setStatusNotice(check.errorMessage ?? 'XML Camera Sync tidak valid.');
      return;
    }
    const blob = new Blob([result.xml], { type: 'application/xml;charset=utf-8' });
    const res = await saveBlobCrossPlatform(blob, `camera_sync_${presetToSync}.xml`);
    setStatusNotice(
      `XML Camera Track (${result.keyframeCount} KF · ${outW}×${outH}) disimpan: ${res.message}`
    );
  };

  const handleExportCameraBundleZip = async () => {
    if (!viewportRef.current) return;
    setIsExporting(true);
    const presetToSync = config.cameraPreset === 'manual' ? 'orbit360' : config.cameraPreset;
    const { w: outW, h: outH } = getExportDimensions(exportAspect, config.highQualityRender);
    setStatusNotice(`Merekam adegan 3D (${outW}×${outH}) + XML Alight Motion...`);

    try {
      const xmlData = generateCameraTrackAlightMotionXML({
        preset: presetToSync,
        durationMs: config.cameraDurationMs,
        fps: 60,
        sceneWidth: outW,
        sceneHeight: outH,
        sampleFps: 24,
        orbitIntensity: config.cameraOrbitIntensity,
        shakeAmount: config.cameraShake,
        titleLabel: `3D_Cam_${presetToSync}`,
      });

      const zip = new JSZip();
      zip.file(`camera_sync_${presetToSync}.xml`, xmlData.xml);

      try {
        const videoBlob = await viewportRef.current.recordCameraClipWebm(
          outW,
          outH,
          config.highQualityRender ? 60 : 30
        );
        zip.file(`render_3d_${presetToSync}.webm`, videoBlob);
      } catch {
        const passes = viewportRef.current.captureMultiPassPngs(outW, outH);
        zip.file('Pass_Character_SyncFrame.png', dataUrlToUint8Array(passes.characterPng));
      }

      const bundleBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const res = await saveBlobCrossPlatform(bundleBlob, `am_3d_sync_${presetToSync}.zip`);
      setStatusNotice(`Paket 3D Render + XML Sync siap (${outW}×${outH}): ${res.message}`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Gagal mengekspor paket sinkronisasi 3D.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportChromeTitlePng = async () => {
    if (!viewportRef.current) return;
    const size = config.highQualityRender ? 1080 : 720;
    const dataUrl = viewportRef.current.captureChromeTitlePng(size, size);
    const bytes = dataUrlToUint8Array(dataUrl);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' });
    const res = await saveBlobCrossPlatform(blob, 'chrome_title_halo_3d.png');
    setStatusNotice(`Judul Chrome 3D transparan (${size}×${size}px) disimpan: ${res.message}`);
  };

  const handleExportTurntableSheetPng = async () => {
    if (!viewportRef.current) return;
    setIsExporting(true);
    try {
      const size = config.highQualityRender ? 1440 : 1024;
      const dataUrl = viewportRef.current.captureTurntableSheetPng(size);
      const bytes = dataUrlToUint8Array(dataUrl);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' });
      const res = await saveBlobCrossPlatform(blob, 'showcase_4_sudut_3d.png');
      setStatusNotice(`Showcase 4-Sudut Grid PNG (${size}×${size}px) disimpan: ${res.message}`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Gagal membuat snapshot 4 sudut.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportNormalMapPng = async () => {
    if (!viewportRef.current) return;
    const dataUrl = viewportRef.current.captureNormalMapPng();
    if (!dataUrl) {
      setStatusNotice('Muat karakter 80 layer terlebih dahulu untuk mengekspor Normal-Map Atlas.');
      return;
    }
    const bytes = dataUrlToUint8Array(dataUrl);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' });
    const res = await saveBlobCrossPlatform(blob, 'character_normal_map_atlas.png');
    setStatusNotice(`Normal-Map Atlas karakter disimpan: ${res.message}`);
  };

  const handleExportModel3D = async (format: 'glb' | 'obj') => {
    if (!viewportRef.current) return;
    if (!project || project.layers.length === 0) {
      setStatusNotice('Muat karakter 80 layer terlebih dahulu sebelum ekspor model 3D.');
      return;
    }
    setIsExporting(true);
    try {
      const baseName = includePropsInModelExport ? 'amcut_scene_3d' : 'amcut_character_3d';
      const { blob, stats } = await viewportRef.current.exportModel3D(
        format,
        includePropsInModelExport,
        baseName
      );
      const saved = await saveBlobCrossPlatform(blob, stats.filename);
      const kb = (stats.byteLength / 1024).toFixed(1);
      setStatusNotice(
        `Model ${format.toUpperCase()} (${stats.meshCount} mesh, ${stats.vertexCount} vertex, ${kb} KB) disimpan: ${saved.message}`
      );
    } catch (err) {
      setStatusNotice(`Gagal ekspor ${format.toUpperCase()}: ${String(err)}`);
    } finally {
      setIsExporting(false);
    }
  };

  const exportDims = getExportDimensions(exportAspect, config.highQualityRender);

  return (
    <div className="flex flex-col gap-3.5">
      {/* Compact Header Strip */}
      <div className="bg-[#12141A] border border-[#252934] rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm sm:text-base font-semibold text-[#F1F5F9]">
            NINZY 3D Studio
          </h2>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#2E1065] border border-[#A855F7]/60 text-[#E9D5FF]">
            {TOTAL_3D_FEATURE_COUNT} Fitur + Blender
            {config.catalogActiveIds.length > 0 ? ` · ${config.catalogActiveIds.length} aktif` : ''}
          </span>
          <span className="hidden md:inline text-xs text-[#9CA3AF]">
            · {project ? `${project.layers.length} layer aktif` : 'Belum ada karakter'} · Drag bebas / WASD
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!project && (
            <>
              <button
                type="button"
                onClick={onLoadSampleAndSlice}
                className="min-h-[36px] px-3 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] text-[#090A0D] text-xs font-bold cursor-pointer"
              >
                Muat Karakter 80 Layer
              </button>
              <button
                type="button"
                onClick={onGoImport}
                className="min-h-[36px] px-2.5 rounded-xl bg-[#181B23] border border-[#2F3545] text-xs font-semibold text-[#E2E8F0] cursor-pointer"
              >
                Impor
              </button>
            </>
          )}

          {/* Preview vs Final Quality Switcher */}
          <div
            role="group"
            aria-label="Kualitas Render Viewport"
            className="flex items-center p-0.5 rounded-xl bg-[#0D0F14] border border-[#252934]"
          >
            <button
              type="button"
              onClick={() => patchConfig({ highQualityRender: false })}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                !config.highQualityRender
                  ? 'bg-[#F1F5F9] text-[#090A0D]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Preview 0.7×
            </button>
            <button
              type="button"
              onClick={() => patchConfig({ highQualityRender: true })}
              className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                config.highQualityRender
                  ? 'bg-[#F1F5F9] text-[#090A0D]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Final 1080p
            </button>
          </div>

          <button
            type="button"
            onClick={() => setZenMode((v) => !v)}
            className="min-h-[34px] px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-xs font-semibold text-[#E2E8F0] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {zenMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{zenMode ? 'Tampilkan Fitur' : 'Layar Penuh'}</span>
          </button>
        </div>
      </div>

      {/* Adaptive Responsive 3D Viewport Card (Full / 16:9 / 9:16 / 4:5 / 1:1 / 21:9) */}
      <section className="bg-[#12141A] border border-[#252934] rounded-2xl overflow-hidden flex flex-col">
        <div className="bg-[#07080C] p-1.5 sm:p-2 flex items-center justify-center">
          <div
            data-testid="stage3d-frame-viewport"
            className={`relative mx-auto rounded-xl overflow-hidden border border-[#1E222D] transition-all duration-200 ${
              exportAspect === 'full'
                ? zenMode
                  ? 'w-full h-[70vh] min-h-[360px] max-h-[820px]'
                  : 'w-full h-[46vh] sm:h-[52vh] min-h-[290px] max-h-[580px]'
                : exportAspect === '9:16'
                ? zenMode
                  ? 'h-[70vh] max-h-[760px] aspect-[9/16] max-w-full'
                  : 'h-[50vh] sm:h-[54vh] min-h-[320px] max-h-[560px] aspect-[9/16] max-w-full'
                : exportAspect === '4:5'
                ? zenMode
                  ? 'h-[70vh] max-h-[740px] aspect-[4/5] max-w-full'
                  : 'h-[48vh] sm:h-[52vh] min-h-[310px] max-h-[540px] aspect-[4/5] max-w-full'
                : exportAspect === '1:1'
                ? zenMode
                  ? 'h-[68vh] max-h-[700px] aspect-square max-w-full'
                  : 'h-[46vh] sm:h-[50vh] min-h-[290px] max-h-[520px] aspect-square max-w-full'
                : exportAspect === '21:9'
                ? 'w-full aspect-[21/9] min-h-[220px] max-h-[540px]'
                : zenMode
                ? 'w-full aspect-video max-w-[min(100%,calc(78vh*16/9))]'
                : 'w-full aspect-video max-w-[min(100%,calc(62vh*16/9))]'
            }`}
          >
            <Stage3DViewport
              ref={viewportRef}
              project={project}
              config={config}
              audioAnalyzer={audioAnalyzerRef.current}
              onCameraProgressSync={(p) =>
                setConfig((prev) => (prev.cameraPlaying ? { ...prev, cameraProgress: p } : prev))
              }
              onTimelineProgressSync={(p) =>
                setConfig((prev) =>
                  prev.timelinePlaying ? { ...prev, timelineProgress: p } : prev
                )
              }
              onUserCameraTakeover={() =>
                setConfig((prev) =>
                  prev.cameraPreset !== 'manual' || prev.timelineActive
                    ? {
                        ...prev,
                        cameraPreset: 'manual',
                        cameraPlaying: false,
                        timelineActive: false,
                        timelinePlaying: false,
                      }
                    : prev
                )
              }
              onCharOffsetChange={(x, y) => patchConfig({ charOffsetX: x, charOffsetY: y })}
              ninzyProject={ninzyProject}
              ninzyFrame={ninzyFrame}
              ninzySelectedIds={ninzySelectedIds}
              ninzyGizmoMode={ninzyGizmoMode}
              ninzyShading={ninzyShading}
              onNinzySelect={handleNinzySelect}
              onNinzyTransformCommit={handleNinzyTransformCommit}
              onNinzyCameraTakeover={() => {
                if (ninzyProject.cameraRig?.mode && ninzyProject.cameraRig.mode !== 'free') {
                  handleNinzyUpdateCameraRig({ mode: 'free' });
                }
              }}
            />

            {/* Subtle DoF Bokeh Edge Vignette (pure radial gradient, zero backdrop-filter over WebGL) */}
            {ninzyProject.cameraRig?.dofEnabled && (ninzyProject.cameraRig?.dofBlur ?? 0) > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 46%, rgba(8,10,18,${Math.min(0.72, (ninzyProject.cameraRig.dofBlur ?? 0.45) * 0.68).toFixed(2)}) 100%)`,
                  boxShadow: `inset 0 0 ${Math.round((ninzyProject.cameraRig.dofBlur ?? 0.45) * 85)}px rgba(15,23,42,${Math.min(0.65, (ninzyProject.cameraRig.dofBlur ?? 0.45) * 0.58).toFixed(2)})`,
                }}
              />
            )}

            {/* Top corner minimal telemetry badges (solid rgba, zero backdrop-blur) */}
            <div className="pointer-events-none absolute top-2 left-2 right-2 flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-mono-tabular">
              <span className="px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md sm:rounded-lg bg-[#090A0D]/88 border border-[#252934] text-[#E2E8F0] whitespace-nowrap truncate">
                {exportAspect === 'full' ? 'Penuh' : exportAspect} · Z {config.zSpread.toFixed(1)}× ·{' '}
                {ninzyProject.cameraRig?.focalLengthMm ?? 35}mm
                {ninzyProject.cameraRig?.dofEnabled ? ' · DoF' : ''}
              </span>
              <span className="hidden sm:inline-block px-2 py-1 rounded-lg bg-[#090A0D]/88 border border-[#252934] text-[#CBD5E1] whitespace-nowrap shrink-0">
                {config.beatPulseEnabled
                  ? `BPM ${config.beatBpm}`
                  : `${project?.layers.length ?? 0} Mesh`}
              </span>
            </div>
          </div>
        </div>

        {/* Unobstructed Free-Move + Live Aspect Ratio Dock directly beneath Viewport */}
        <div className="bg-[#0D0F14] border-t border-[#1E222D] px-2.5 sm:px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Mode Gerak 3D"
            className="flex items-center gap-1 flex-1 sm:flex-initial justify-between sm:justify-start"
          >
            {(
              [
                { id: 'orbit', label: 'Orbit', icon: Orbit },
                { id: 'pan', label: 'Geser', icon: Hand },
                { id: 'move_char', label: 'Karakter', icon: Move },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = config.navMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => patchConfig({ navMode: m.id as StageNavMode })}
                  className={`min-h-[32px] px-2.5 sm:px-3 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors flex-1 sm:flex-initial ${
                    active
                      ? 'bg-[#F1F5F9] text-[#090A0D]'
                      : 'bg-[#141821] text-[#CBD5E1] hover:text-white hover:bg-[#1E2430]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{m.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleResetView}
              aria-label="Reset Kamera dan Posisi"
              title="Reset Kamera & Posisi"
              className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold bg-[#141821] text-[#9CA3AF] hover:text-white hover:bg-[#1E2430] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>

          {/* Blender Shading + Numpad Camera View + Gizmo Switcher */}
          <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto">
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#141821] border border-[#252934]">
              {(
                [
                  ['material', 'Mat'],
                  ['solid', 'Solid'],
                  ['wireframe', 'Wire'],
                  ['xray', 'X-Ray'],
                ] as Array<[NinzyViewportShading, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setNinzyShading(id)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    ninzyShading === id ? 'bg-[#8B5CF6] text-white' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#141821] border border-[#252934]">
              {(
                [
                  ['translate', 'Pindah'],
                  ['rotate', 'Putar'],
                  ['scale', 'Skala'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setNinzyGizmoMode(mode)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                    ninzyGizmoMode === mode ? 'bg-[#F59E0B] text-[#090A0D]' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#141821] border border-[#252934]">
              {(
                [
                  ['front', 'Depan'],
                  ['right', 'Kanan'],
                  ['top', 'Atas'],
                  ['persp', 'Persp'],
                ] as const
              ).map(([view, label]) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => {
                    handleNinzyUpdateCameraRig({ mode: 'free' });
                    viewportRef.current?.setCameraView(view);
                  }}
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono text-[#CBD5E1] hover:bg-[#1E2430] hover:text-white cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Aspect Ratio Switcher (Penuh / 16:9 / 9:16 / 4:5 / 1:1 / 21:9) */}
          <div
            role="group"
            aria-label="Rasio Ukuran Viewport 3D"
            className="flex items-center gap-1 overflow-x-auto max-w-full"
          >
            {VIEWPORT_ASPECT_OPTIONS.map((opt) => {
              const active = exportAspect === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExportAspect(opt.id)}
                  className={`shrink-0 min-h-[28px] px-2 rounded-lg text-[10px] font-semibold cursor-pointer transition-colors border ${
                    active
                      ? 'bg-[#38BDF8] border-[#38BDF8] text-[#061018]'
                      : 'bg-[#141821] border-[#252934] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Neatly Organized Full-Width 5-Tab Studio Control Deck (3 balanced columns on desktop) */}
      {!zenMode && (
        <section className="bg-[#12141A] border border-[#252934] rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div
              role="tablist"
              aria-label="Panel Pengaturan 3D"
              className="grid grid-cols-4 sm:grid-cols-7 gap-1 p-1 rounded-xl bg-[#0D0F14] border border-[#252934] w-full lg:w-auto lg:min-w-[740px]"
            >
              {(
                [
                  { id: 'objects', label: 'Objek 3D', icon: Box },
                  { id: 'catalog', label: '200+ Fitur', icon: Sparkles },
                  { id: 'stage', label: 'Stage', icon: Layers },
                  { id: 'fx', label: 'FX', icon: Sparkles },
                  { id: 'look', label: 'Look', icon: Palette },
                  { id: 'camera', label: 'Kamera', icon: Camera },
                  { id: 'export', label: 'Ekspor', icon: Download },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = controlTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setControlTab(tab.id)}
                    className={`min-h-[38px] px-1.5 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-semibold flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      active
                        ? tab.id === 'objects'
                          ? 'bg-[#8B5CF6] text-white'
                          : 'bg-[#F1F5F9] text-[#090A0D]'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {statusNotice && (
              <div
                role="status"
                className="px-3 py-1.5 rounded-xl bg-[#0D0F14] border border-[#252934] text-xs text-[#E2E8F0]"
              >
                {statusNotice}
              </div>
            )}
          </div>

          {/* TAB: Unified NINZY Objects, 3D Extrude Text Shatter, Blender Modifiers & Object Keyframes */}
          {controlTab === 'objects' && (
            <NinzyObjectsPanel
              project={ninzyProject}
              currentFrame={ninzyFrame}
              isPlaying={ninzyPlaying}
              selectedIds={ninzySelectedIds}
              canUndo={ninzyHistory.past.length > 0}
              canRedo={ninzyHistory.future.length > 0}
              onDispatch={ninzyDispatch}
              onUndo={ninzyUndo}
              onRedo={ninzyRedo}
              onSelect={handleNinzySelect}
              onFrameChange={(f) => setNinzyFrame(f)}
              onTogglePlay={() => setNinzyPlaying((p) => !p)}
              onSaveProject={() => {
                saveProject(ninzyProject);
                setStatusNotice(`Proyek "${ninzyProject.name}" disimpan.`);
              }}
              onNewStarter={() => {
                setNinzyHistory(createHistory(createUnifiedDefaultNinzyProject()));
                setNinzySelectedIds([]);
                setNinzyFrame(0);
                setStatusNotice('Scene demo 3D terpadu dimuat.');
              }}
              onNewEmpty={() => {
                const empty = createEmptyProject('Scene Kosong');
                empty.nodes = [];
                setNinzyHistory(createHistory(empty));
                setNinzySelectedIds([]);
                setNinzyFrame(0);
                setStatusNotice('Scene objek dikosongkan.');
              }}
              onImportJsonFile={handleImportNinzyJson}
              onImportGlbFile={handleImportNinzyGlb}
              onUpdateCameraRig={handleNinzyUpdateCameraRig}
              onUpdateDuration={(durationFrames) =>
                setNinzyHistory((h) => ({
                  ...h,
                  present: { ...h.present, timeline: { ...h.present.timeline, durationFrames } },
                }))
              }
              onUpdateFps={(fps) =>
                setNinzyHistory((h) => ({
                  ...h,
                  present: { ...h.present, timeline: { ...h.present.timeline, fps } },
                }))
              }
              onResetCamera={handleResetView}
            />
          )}

          {/* TAB 0: 224 Unique 3D Feature Catalog */}
          {controlTab === 'catalog' && (
            <Catalog200Panel
              activeIds={config.catalogActiveIds}
              onToggleFeature={(id) =>
                setConfig((prev) => ({
                  ...prev,
                  catalogActiveIds: toggleCatalogFeatureId(prev.catalogActiveIds, id),
                }))
              }
              onResetAll={() => {
                patchConfig({ catalogActiveIds: [] });
                setStatusNotice('Semua fitur katalog tambahan direset.');
              }}
              onRandomCombo={() => {
                const combo = pickRandomCatalogCombo();
                patchConfig({ catalogActiveIds: combo });
                setStatusNotice(`Kombo acak 3D aktif (${combo.length} fitur).`);
              }}
            />
          )}

          {/* TAB 1: Stage (3 Balanced Columns) */}
          {controlTab === 'stage' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Col 1: Kedalaman & Posisi Bebas Karakter */}
              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F1F5F9]">
                    Kedalaman &amp; Posisi Bebas 3D
                  </span>
                  <button
                    type="button"
                    onClick={handleResetView}
                    className="text-[10px] font-semibold text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Reset
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between">
                      <span className="text-[#CBD5E1]">Z-Spread</span>
                      <span className="font-mono-tabular text-[#9CA3AF]">
                        {config.zSpread.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.5}
                      step={0.05}
                      value={config.zSpread}
                      onChange={(e) => patchConfig({ zSpread: Number(e.target.value) })}
                      className="w-full accent-[#F1F5F9]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between">
                      <span className="text-[#CBD5E1]">Card Fan X</span>
                      <span className="font-mono-tabular text-[#9CA3AF]">
                        {config.fanSpreadX.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={config.fanSpreadX}
                      onChange={(e) => patchConfig({ fanSpreadX: Number(e.target.value) })}
                      className="w-full accent-[#F1F5F9]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#1E222D] text-[11px]">
                  <label className="flex flex-col gap-1">
                    <span className="text-[#9CA3AF]">Geser X ({config.charOffsetX.toFixed(1)})</span>
                    <input
                      type="range"
                      min={-3}
                      max={3}
                      step={0.1}
                      value={config.charOffsetX}
                      onChange={(e) => patchConfig({ charOffsetX: Number(e.target.value) })}
                      className="w-full accent-[#F1F5F9]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[#9CA3AF]">Geser Y ({config.charOffsetY.toFixed(1)})</span>
                    <input
                      type="range"
                      min={-1.5}
                      max={2}
                      step={0.1}
                      value={config.charOffsetY}
                      onChange={(e) => patchConfig({ charOffsetY: Number(e.target.value) })}
                      className="w-full accent-[#F1F5F9]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[#9CA3AF]">Geser Z ({config.charOffsetZ.toFixed(1)})</span>
                    <input
                      type="range"
                      min={-3}
                      max={3}
                      step={0.1}
                      value={config.charOffsetZ}
                      onChange={(e) => patchConfig({ charOffsetZ: Number(e.target.value) })}
                      className="w-full accent-[#F1F5F9]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#1E222D] text-[11px]">
                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between">
                      <span className="text-[#CBD5E1]">Kilap Lantai</span>
                      <span className="font-mono-tabular text-[#9CA3AF]">
                        {Math.round(config.floorReflectivity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={config.floorReflectivity}
                      onChange={(e) => patchConfig({ floorReflectivity: Number(e.target.value) })}
                      className="w-full accent-[#F1F5F9]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <div className="flex justify-between">
                      <span className="text-[#CBD5E1]">Kabut Depth</span>
                      <span className="font-mono-tabular text-[#9CA3AF]">
                        {config.fogDensityScale.toFixed(1)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={0.1}
                      value={config.fogDensityScale}
                      onChange={(e) => patchConfig({ fogDensityScale: Number(e.target.value) })}
                      className="w-full accent-[#F1F5F9]"
                    />
                  </label>
                </div>

                <label className="flex items-center justify-between min-h-[32px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0] cursor-pointer">
                  <span>Grid Perspektif Lantai</span>
                  <input
                    type="checkbox"
                    checked={config.showFloorGrid}
                    onChange={(e) => patchConfig({ showFloorGrid: e.target.checked })}
                    className="accent-[#F1F5F9]"
                  />
                </label>
              </div>

              {/* Col 2: 7 Stage Templates */}
              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2">
                <span className="text-xs font-semibold text-[#F1F5F9]">
                  Template Panggung 3D ({STAGE_PRESETS.length})
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {STAGE_PRESETS.map((st) => {
                    const active = config.stagePreset === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          patchConfig({
                            stagePreset: st.id as StagePresetId,
                            showFloorGrid: st.id === 'cyber_grid',
                          })
                        }
                        className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-left cursor-pointer transition-colors ${
                          st.id === 'studio_cyc' ? 'col-span-2' : ''
                        } ${
                          active
                            ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                            : 'bg-[#12141A] border-[#252934] text-[#CBD5E1] hover:border-[#475569]'
                        }`}
                      >
                        <div className="text-[11px] font-bold leading-tight">{st.label}</div>
                        <div
                          className={`text-[10px] mt-0.5 line-clamp-1 ${
                            active ? 'text-[#334155]' : 'text-[#7C8499]'
                          }`}
                        >
                          {st.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Col 3: 6 Props + GLB Import */}
              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5 justify-between">
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
                    <Box className="w-3.5 h-3.5" />
                    <span>Properti 3D (6) &amp; Import .GLB</span>
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'none', label: 'Kosong' },
                        { id: 'rune_ring', label: 'Cincin Rune' },
                        { id: 'katana', label: 'Katana' },
                        { id: 'wings', label: 'Sayap' },
                        { id: 'cyber_throne', label: 'Tahta Cyber' },
                        { id: 'floating_swords', label: '6 Pedang' },
                        { id: 'holo_wings_arc', label: 'Busur Halo' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => patchConfig({ proceduralProp: p.id as ProceduralPropId })}
                        className={`min-h-[36px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          p.id === 'none' ? 'col-span-2 sm:col-span-2 md:col-span-2' : ''
                        } ${
                          config.proceduralProp === p.id
                            ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                            : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-[#1E222D]">
                  <input
                    ref={glbInputRef}
                    type="file"
                    accept=".glb,.gltf"
                    onChange={handleUploadGlb}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => glbInputRef.current?.click()}
                    className="min-h-[38px] flex-1 px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span className="truncate">{glbName ? `GLB: ${glbName}` : 'Impor .GLB / .GLTF'}</span>
                  </button>
                  {glbName && (
                    <button
                      type="button"
                      onClick={() => {
                        viewportRef.current?.clearGlbModel();
                        setGlbName(null);
                        setStatusNotice('Model .GLB dihapus dari panggung.');
                      }}
                      aria-label="Hapus model GLB"
                      className="min-h-[38px] px-2.5 rounded-xl bg-[#12141A] border border-[#252934] text-[#9CA3AF] hover:text-white cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Row 2: Pose Per-Grup 3D (#4) & Custom Curved Backdrop (#8) */}
              <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4">
                <PoseRigPanel
                  groupPoses={config.groupPoses}
                  onChange={(groupPoses) => patchConfig({ groupPoses })}
                />
                <CustomBackdropPanel
                  backdrop={config.customBackdrop}
                  onChange={(partial) =>
                    setConfig((prev) => ({
                      ...prev,
                      customBackdrop: { ...prev.customBackdrop, ...partial },
                    }))
                  }
                  onStatus={setStatusNotice}
                />
              </div>
            </div>
          )}

          {/* TAB 2: FX (3 Balanced Columns) */}
          {controlTab === 'fx' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
                <span className="text-xs font-semibold text-[#F1F5F9]">
                  3D Extruded Shatter &amp; Origami
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'off', label: 'Utuh' },
                      { id: 'explode', label: 'Shatter' },
                      { id: 'origami', label: 'Origami' },
                      { id: 'crystal', label: 'Kristal' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        patchConfig({
                          shatterMode: m.id as ShatterMode,
                          shatterProgress:
                            m.id !== 'off' && config.shatterProgress === 0
                              ? 0.45
                              : m.id === 'off'
                              ? 0
                              : config.shatterProgress,
                        })
                      }
                      className={`min-h-[36px] px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                        config.shatterMode === m.id
                          ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                          : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <label className="flex flex-col gap-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-[#9CA3AF]">Progres Ledakan</span>
                    <span className="font-mono-tabular text-white">
                      {Math.round(config.shatterProgress * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    disabled={config.shatterMode === 'off'}
                    value={config.shatterProgress}
                    onChange={(e) =>
                      patchConfig({ shatterProgress: Number(e.target.value), autoDropShatter: false })
                    }
                    className="w-full accent-[#F1F5F9] disabled:opacity-40"
                  />
                </label>
                <label className="flex items-center justify-between min-h-[34px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0] cursor-pointer">
                  <span>Siklus Drop Otomatis</span>
                  <input
                    type="checkbox"
                    checked={config.autoDropShatter}
                    disabled={config.shatterMode === 'off'}
                    onChange={(e) => patchConfig({ autoDropShatter: e.target.checked })}
                    className="accent-[#F1F5F9]"
                  />
                </label>
              </div>

              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
                <span className="text-xs font-semibold text-[#F1F5F9]">
                  Gerak Hidup &amp; Beat Pulse BPM
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'none', label: 'Diam' },
                      { id: 'breathe', label: 'Napas' },
                      { id: 'float', label: 'Melayang' },
                      { id: 'sway', label: 'Angin' },
                    ] as const
                  ).map((im) => (
                    <button
                      key={im.id}
                      type="button"
                      onClick={() => patchConfig({ idleMotion: im.id as IdleMotionId })}
                      className={`min-h-[36px] px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                        config.idleMotion === im.id
                          ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                          : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                      }`}
                    >
                      {im.label}
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between min-h-[34px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0] cursor-pointer">
                  <span>Beat Pulse Reactor</span>
                  <input
                    type="checkbox"
                    checked={config.beatPulseEnabled}
                    onChange={(e) => patchConfig({ beatPulseEnabled: e.target.checked })}
                    className="accent-[#F1F5F9]"
                  />
                </label>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-[#9CA3AF]">BPM</span>
                  <input
                    type="range"
                    min={80}
                    max={180}
                    step={2}
                    value={config.beatBpm}
                    onChange={(e) => patchConfig({ beatBpm: Number(e.target.value) })}
                    className="flex-1 accent-[#F1F5F9]"
                  />
                  <span className="font-mono-tabular font-semibold text-white w-9 text-right">
                    {config.beatBpm}
                  </span>
                </div>
              </div>

              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
                <span className="text-xs font-semibold text-[#F1F5F9]">
                  Aura Partikel &amp; Action FX
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {(
                    [
                      { id: 'none', label: 'Off' },
                      { id: 'ember', label: 'Api' },
                      { id: 'sakura', label: 'Sakura' },
                      { id: 'matrix', label: 'Matrix' },
                      { id: 'lightning', label: 'Petir' },
                    ] as const
                  ).map((au) => (
                    <button
                      key={au.id}
                      type="button"
                      onClick={() => patchConfig({ auraMode: au.id as AuraModeId })}
                      className={`min-h-[36px] px-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                        config.auraMode === au.id
                          ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                          : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                      }`}
                    >
                      {au.label}
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between min-h-[36px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0] cursor-pointer">
                  <span>Speed-Lines Tunnel</span>
                  <input
                    type="checkbox"
                    checked={config.fxSpeedLines}
                    onChange={(e) => patchConfig({ fxSpeedLines: e.target.checked })}
                    className="accent-[#F1F5F9]"
                  />
                </label>
                <label className="flex items-center justify-between min-h-[36px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-[11px] text-[#E2E8F0] cursor-pointer">
                  <span>Gelombang Shockwave</span>
                  <input
                    type="checkbox"
                    checked={config.fxShockwave}
                    onChange={(e) => patchConfig({ fxShockwave: e.target.checked })}
                    className="accent-[#F1F5F9]"
                  />
                </label>
              </div>

              {/* Row 2: Audio Visualizer 3D (#2) & Anime Post-FX (#7) */}
              <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4">
                <AudioReactivePanel
                  analyzer={audioAnalyzerRef.current!}
                  enabled={config.audioReactiveEnabled}
                  sensitivity={config.audioSensitivity}
                  onChange={(partial) => patchConfig(partial)}
                  onStatus={setStatusNotice}
                />
                <PostFxAnimePanel
                  fx={config.postFx}
                  onChange={(partial) =>
                    setConfig((prev) => ({
                      ...prev,
                      postFx: { ...prev.postFx, ...partial },
                    }))
                  }
                />
              </div>
            </div>
          )}

          {/* TAB 3: Look (3 Balanced Columns) */}
          {controlTab === 'look' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F1F5F9]">Mode Shader (8)</span>
                  <div className="flex items-center gap-2 text-[10px] text-[#E2E8F0]">
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.enableAutoNormal}
                        onChange={(e) => patchConfig({ enableAutoNormal: e.target.checked })}
                        className="accent-[#F1F5F9]"
                      />
                      <span>Normal</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.wireframeOverlay}
                        onChange={(e) => patchConfig({ wireframeOverlay: e.target.checked })}
                        className="accent-[#F1F5F9]"
                      />
                      <span>Wire</span>
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'original', label: 'Figurin' },
                      { id: 'chrome', label: 'Chrome' },
                      { id: 'gold_chrome', label: 'Gold 24K' },
                      { id: 'hologram', label: 'Hologram' },
                      { id: 'fresnel', label: 'Glass Rim' },
                      { id: 'cel_toon', label: 'Cel Toon' },
                      { id: 'thermal', label: 'Thermal' },
                      { id: 'xray_ghost', label: 'X-Ray' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => patchConfig({ shaderMode: s.id as ShaderPresetId })}
                      className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        config.shaderMode === s.id
                          ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                          : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5" />
                    <span>Lampu Studio (6)</span>
                  </span>
                  <label className="flex items-center gap-1 text-[10px] text-[#E2E8F0] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.autoSpinLights}
                      onChange={(e) => patchConfig({ autoSpinLights: e.target.checked })}
                      className="accent-[#F1F5F9]"
                    />
                    <span>Auto-Orbit</span>
                  </label>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {LIGHTING_PRESETS.map((lp) => (
                    <button
                      key={lp.id}
                      type="button"
                      onClick={() => applyLightPreset(lp.id)}
                      className={`min-h-[32px] px-1.5 rounded-lg border text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${
                        activeLightPreset === lp.id
                          ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                          : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/30"
                        style={{
                          background: `linear-gradient(135deg, ${lp.keyHex} 50%, ${lp.rimHex} 50%)`,
                        }}
                      />
                      <span className="truncate">{lp.label}</span>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-[10px] pt-1">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[#CBD5E1]">Key</span>
                      <input
                        type="color"
                        aria-label="Warna Key Light"
                        value={config.keyLightHex}
                        onChange={(e) => patchConfig({ keyLightHex: e.target.value })}
                        className="w-6 h-4 rounded border border-[#252934] bg-transparent cursor-pointer"
                      />
                    </div>
                    <input
                      type="range"
                      aria-label="Sudut Key Light"
                      min={-180}
                      max={180}
                      value={config.keyLightAngleDeg}
                      onChange={(e) => patchConfig({ keyLightAngleDeg: Number(e.target.value) })}
                      className="w-full accent-[#00f2ff]"
                    />
                    <input
                      type="range"
                      aria-label="Intensitas Key Light"
                      min={4}
                      max={48}
                      value={config.keyLightIntensity}
                      onChange={(e) => patchConfig({ keyLightIntensity: Number(e.target.value) })}
                      className="w-full accent-[#00f2ff]"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[#CBD5E1]">Rim</span>
                      <input
                        type="color"
                        aria-label="Warna Rim Light"
                        value={config.rimLightHex}
                        onChange={(e) => patchConfig({ rimLightHex: e.target.value })}
                        className="w-6 h-4 rounded border border-[#252934] bg-transparent cursor-pointer"
                      />
                    </div>
                    <input
                      type="range"
                      aria-label="Sudut Rim Light"
                      min={-180}
                      max={180}
                      value={config.rimLightAngleDeg}
                      onChange={(e) => patchConfig({ rimLightAngleDeg: Number(e.target.value) })}
                      className="w-full accent-[#ff0055]"
                    />
                    <input
                      type="range"
                      aria-label="Intensitas Rim Light"
                      min={4}
                      max={48}
                      value={config.rimLightIntensity}
                      onChange={(e) => patchConfig({ rimLightIntensity: Number(e.target.value) })}
                      className="w-full accent-[#ff0055]"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5 justify-between">
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold text-[#F1F5F9]">Color Grading (5)</span>
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-3 gap-1.5">
                    {COLOR_GRADE_PRESETS.map((cg) => (
                      <button
                        key={cg.id}
                        type="button"
                        onClick={() => patchConfig({ colorGrade: cg.id as ColorGradeId })}
                        className={`min-h-[34px] px-1.5 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                          cg.id === 'none' ? 'col-span-3 sm:col-span-1 md:col-span-3' : ''
                        } ${
                          config.colorGrade === cg.id
                            ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                            : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                        }`}
                      >
                        {cg.label}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between min-h-[38px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-xs text-[#E2E8F0] cursor-pointer">
                  <span>Letterbox Sinema</span>
                  <input
                    type="checkbox"
                    checked={config.cinemaBars}
                    onChange={(e) => patchConfig({ cinemaBars: e.target.checked })}
                    className="accent-[#F1F5F9]"
                  />
                </label>
              </div>
            </div>
          )}

          {/* TAB 4: Kamera (3 Balanced Columns) */}
          {controlTab === 'camera' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2">
                <span className="text-xs font-semibold text-[#F1F5F9]">
                  Preset Kamera 3D (8)
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'manual', label: 'Orbit Bebas' },
                      { id: 'orbit360', label: 'Orbit 360°' },
                      { id: 'crash_zoom', label: 'Crash-Zoom' },
                      { id: 'whip_pan', label: 'Whip-Pan' },
                      { id: 'dutch_drift', label: 'Dutch Drift' },
                      { id: 'helix_rise', label: 'Helix Rise' },
                      { id: 'figure_eight', label: 'Figure-8' },
                      { id: 'vertigo_dolly', label: 'Vertigo Dolly' },
                    ] as const
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() =>
                        patchConfig({
                          cameraPreset: cam.id as CameraPresetId,
                          cameraPlaying: cam.id !== 'manual',
                          cameraProgress: 0,
                        })
                      }
                      className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        config.cameraPreset === cam.id
                          ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                          : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5 justify-between">
                <div className="flex flex-col gap-2.5">
                  <span className="text-xs font-semibold text-[#F1F5F9]">
                    Kontrol Timeline &amp; Shake
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={config.cameraPreset === 'manual'}
                      onClick={() => patchConfig({ cameraPlaying: !config.cameraPlaying })}
                      className="min-h-[34px] px-3 rounded-lg bg-[#181B23] border border-[#2F3545] text-xs font-semibold text-white flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      {config.cameraPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      <span>{config.cameraPlaying ? 'Jeda' : 'Putar'}</span>
                    </button>
                    <input
                      type="range"
                      aria-label="Timeline Kamera 3D"
                      min={0}
                      max={1}
                      step={0.01}
                      disabled={config.cameraPreset === 'manual'}
                      value={config.cameraProgress}
                      onChange={(e) =>
                        patchConfig({ cameraPlaying: false, cameraProgress: Number(e.target.value) })
                      }
                      className="flex-1 accent-[#F1F5F9] disabled:opacity-40"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                    <label className="flex flex-col gap-1">
                      <span className="text-[#CBD5E1]">
                        Intensitas ({config.cameraOrbitIntensity.toFixed(1)}×)
                      </span>
                      <input
                        type="range"
                        min={0.5}
                        max={1.8}
                        step={0.1}
                        value={config.cameraOrbitIntensity}
                        onChange={(e) =>
                          patchConfig({ cameraOrbitIntensity: Number(e.target.value) })
                        }
                        className="w-full accent-[#F1F5F9]"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[#CBD5E1]">
                        Shake ({Math.round(config.cameraShake * 100)}%)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={config.cameraShake}
                        onChange={(e) => patchConfig({ cameraShake: Number(e.target.value) })}
                        className="w-full accent-[#F1F5F9]"
                      />
                    </label>
                  </div>
                </div>

                <label className="flex items-center justify-between min-h-[36px] px-2.5 rounded-lg bg-[#12141A] border border-[#252934] text-xs text-[#E2E8F0] cursor-pointer">
                  <span>Putar Karakter Turntable 360°</span>
                  <input
                    type="checkbox"
                    checked={config.turntableSpin}
                    onChange={(e) => patchConfig({ turntableSpin: e.target.checked })}
                    className="accent-[#F1F5F9]"
                  />
                </label>
              </div>

              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5">
                    <Type className="w-3.5 h-3.5" />
                    <span>3D Chrome Title &amp; Halo</span>
                  </span>
                  <input
                    type="checkbox"
                    aria-label="Aktifkan Judul Chrome 3D"
                    checked={config.chromeTitleEnabled}
                    onChange={(e) => patchConfig({ chromeTitleEnabled: e.target.checked })}
                    className="accent-[#F1F5F9]"
                  />
                </div>
                <input
                  type="text"
                  value={config.chromeTitleText}
                  onChange={(e) => patchConfig({ chromeTitleText: e.target.value })}
                  placeholder="Nama Kreator / Judul..."
                  maxLength={22}
                  className="w-full min-h-[36px] rounded-xl bg-[#090A0D] border border-[#252934] px-3 text-xs font-bold text-white focus:outline-none focus:border-[#E2E8F0]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => patchConfig({ chromeTitlePlacement: 'halo' })}
                    className={`min-h-[34px] rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      config.chromeTitlePlacement === 'halo'
                        ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                        : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                    }`}
                  >
                    Halo Kepala
                  </button>
                  <button
                    type="button"
                    onClick={() => patchConfig({ chromeTitlePlacement: 'crest' })}
                    className={`min-h-[34px] rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      config.chromeTitlePlacement === 'crest'
                        ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                        : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                    }`}
                  >
                    Crest Belakang
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleExportChromeTitlePng}
                  className="min-h-[36px] px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Ekspor PNG Judul Transparan</span>
                </button>
              </div>

              {/* Row 2: Multi-Shot Keyframe Timeline (#1) */}
              <div className="md:col-span-3">
                <MultiShotTimelinePanel
                  shots={config.cameraShots}
                  timelineActive={config.timelineActive}
                  timelinePlaying={config.timelinePlaying}
                  timelineProgress={config.timelineProgress}
                  timelineDurationMs={config.timelineDurationMs}
                  onAddShot={handleAddShot}
                  onOverwriteShot={handleOverwriteShot}
                  onDeleteShot={(id) =>
                    patchConfig({
                      cameraShots: config.cameraShots.filter((s) => s.id !== id),
                    })
                  }
                  onApplyShot={(shot) => {
                    patchConfig({
                      cameraPreset: 'manual',
                      cameraPlaying: false,
                      timelineActive: false,
                      timelinePlaying: false,
                      charOffsetX: shot.charOffsetX,
                      charOffsetY: shot.charOffsetY,
                      charOffsetZ: shot.charOffsetZ,
                    });
                    viewportRef.current?.applyCameraShot(shot);
                  }}
                  onChangeShotEase={(id, ease) =>
                    patchConfig({
                      cameraShots: config.cameraShots.map((s) =>
                        s.id === id ? { ...s, ease } : s
                      ),
                    })
                  }
                  onClearShots={() =>
                    patchConfig({
                      cameraShots: [],
                      timelineActive: false,
                      timelinePlaying: false,
                      timelineProgress: 0,
                    })
                  }
                  onTogglePlay={() =>
                    patchConfig({
                      cameraPreset: 'manual',
                      cameraPlaying: false,
                      timelineActive: true,
                      timelinePlaying: !config.timelinePlaying,
                    })
                  }
                  onScrub={(u) =>
                    patchConfig({
                      cameraPreset: 'manual',
                      cameraPlaying: false,
                      timelineActive: true,
                      timelinePlaying: false,
                      timelineProgress: u,
                    })
                  }
                  onChangeDuration={(ms) => patchConfig({ timelineDurationMs: ms })}
                  onExportXml={handleExportMultiShotXml}
                />
              </div>
            </div>
          )}

          {/* TAB 5: Ekspor (3 Balanced Columns) */}
          {controlTab === 'export' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
                <span className="text-xs font-semibold text-[#F1F5F9]">Rasio &amp; Kamera XML</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {VIEWPORT_ASPECT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExportAspect(opt.id)}
                      className={`min-h-[32px] rounded-lg border text-[11px] font-semibold cursor-pointer ${
                        exportAspect === opt.id
                          ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                          : 'bg-[#12141A] border-[#252934] text-[#CBD5E1]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-[#9CA3AF] font-mono-tabular">
                  Output: <strong className="text-white">{exportDims.w}×{exportDims.h}px</strong>
                </div>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportCameraBundleZip}
                  className="min-h-[40px] px-3 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] text-[#090A0D] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <FileArchive className="w-4 h-4" />
                  <span>Paket 3D + XML Sync (ZIP)</span>
                </button>
              </div>

              {/* Col 2: Video WebM Export (Chroma Green/Blue/Alpha) (#6) */}
              <WebmExportCard
                mode={config.videoBackdropMode}
                previewMode={config.previewBackdropMode}
                durationSec={config.recordDurationSec}
                isExporting={isExporting}
                onChangeMode={(m) => patchConfig({ videoBackdropMode: m })}
                onTogglePreview={(v) => patchConfig({ previewBackdropMode: v })}
                onChangeDuration={(sec) => patchConfig({ recordDurationSec: sec })}
                onRecordWebm={handleRecordWebmOnly}
              />

              {/* Col 3: Pass, Showcase & Normal-Map */}
              <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2">
                <span className="text-xs font-semibold text-[#F1F5F9]">
                  Pass, Showcase &amp; Shader
                </span>
                <button
                  type="button"
                  onClick={handleExportCameraXmlOnly}
                  className="min-h-[34px] px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>XML Null Camera Track</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportMultiPassZip}
                  className="min-h-[34px] px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Multi-Pass 4 Lapisan (ZIP)</span>
                </button>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportTurntableSheetPng}
                  className="min-h-[34px] px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Grid2x2 className="w-3.5 h-3.5" />
                  <span>Showcase 4-Sudut Grid (PNG)</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportNormalMapPng}
                  className="min-h-[34px] px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Normal-Map Atlas (PNG)</span>
                </button>
                {/* Dedicated 3D Model Export (.GLB / .OBJ) for Blender / Unity / C4D */}
                <div className="pt-2 mt-1 border-t border-[#1E222D] flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#E2E8F0]">
                      Model 3D (Blender / Unity)
                    </span>
                    <label className="flex items-center gap-1.5 text-[10px] text-[#CBD5E1] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includePropsInModelExport}
                        onChange={(e) => setIncludePropsInModelExport(e.target.checked)}
                        className="accent-[#38BDF8]"
                      />
                      <span>+ Properti</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => handleExportModel3D('glb')}
                      className="min-h-[36px] px-2.5 rounded-xl bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#061018] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>Ekspor .GLB</span>
                    </button>
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => handleExportModel3D('obj')}
                      className="min-h-[36px] px-2.5 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Ekspor .OBJ</span>
                    </button>
                  </div>
                  {/* Blender Python (.py) & NINZY Project (.ninzy3d.json) */}
                  <div className="pt-2 mt-1 border-t border-[#1E222D] flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="font-semibold text-[#F59E0B]">Buka di Blender (Python .py)</span>
                      <span className="text-[#94A3B8]">Blender 3.6 / 4.x</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportBlenderPy}
                        className="min-h-[34px] px-2 rounded-xl bg-[#7C2D12]/60 hover:bg-[#9A3412] border border-[#F97316]/60 text-[11px] font-semibold text-[#FFEDD5] cursor-pointer"
                      >
                        Unduh Skrip .PY
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyBlenderPy}
                        className="min-h-[34px] px-2 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-[11px] font-semibold text-[#F1F5F9] cursor-pointer"
                      >
                        Salin Skrip .PY
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleExportNinzyJson}
                      className="min-h-[32px] px-2 rounded-xl bg-[#141722] hover:bg-[#22273A] border border-[#38BDF8]/40 text-[11px] font-semibold text-[#7DD3FC] cursor-pointer"
                    >
                      Unduh Proyek .NINZY3D.JSON
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
