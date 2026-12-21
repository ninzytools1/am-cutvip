import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Camera,
  Circle,
  Copy,
  Cylinder,
  Diamond,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Grid,
  Layers,
  Lock,
  Move,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Maximize2,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  CommandHistory,
  createHistory,
  executeCommand,
  NinzyCommand,
  redoCommand,
  undoCommand,
} from '../domain/commands';
import {
  createEmptyProject,
  createNode,
  createStarterProject,
  NinzyCameraRigMode,
  NinzyCameraRigSettings,
  NinzyEasing,
  NinzyNodeType,
  NinzyProject,
  NinzyProjectSummary,
  NinzySceneNode,
  NinzyText3DAnimMode,
  NinzyText3DShatterStyle,
  NinzyTrackProperty,
  NinzyTransform,
  NinzyTransformMode,
  NinzyViewportShading,
  Vec3,
} from '../domain/types';
import { evaluateSceneAtFrame } from '../domain/animationEngine';
import { CAMERA_RIG_PRESETS, DEFAULT_CAMERA_RIG } from '../domain/cameraRig';
import { generateBlenderPythonScript } from '../data/blenderExporter';
import {
  DEFAULT_TEXT3D_PROPS,
  TEXT3D_ANIM_MODES,
  TEXT3D_MATERIAL_PRESETS,
  TEXT3D_SHATTER_STYLES,
} from '../domain/textShatter';
import {
  deleteProject,
  deserializeProject,
  listProjects,
  loadOrCreateActiveProject,
  loadProject,
  saveProject,
  serializeProject,
} from '../data/projectStorage';
import { NinzyViewport, NinzyViewportHandle } from '../engine/NinzyViewport';
import type { SliceProject } from '../../core/types';
import { Tab3DStage } from '../../components/Tab3DStage';

type MobileDockTab = 'hierarchy' | 'inspector' | 'timeline';
type NinzyWorkspaceMode = 'editor' | 'stage';

export interface NinzyStudioAppProps {
  sliceProject?: SliceProject | null;
  onLoadSampleAndSlice?: () => void;
  onGoImport?: () => void;
}

function formatNodeTree(nodes: NinzySceneNode[]): Array<{ node: NinzySceneNode; depth: number }> {
  const byParent = new Map<string | null, NinzySceneNode[]>();
  for (const n of nodes) {
    const key = n.parentId && nodes.some((x) => x.id === n.parentId) ? n.parentId : null;
    const list = byParent.get(key) ?? [];
    list.push(n);
    byParent.set(key, list);
  }
  const ordered: Array<{ node: NinzySceneNode; depth: number }> = [];
  const walk = (parentId: string | null, depth: number) => {
    const kids = byParent.get(parentId) ?? [];
    for (const k of kids) {
      ordered.push({ node: k, depth });
      walk(k.id, depth + 1);
    }
  };
  walk(null, 0);
  return ordered;
}

const PROPERTY_LABELS: Record<NinzyTrackProperty, string> = {
  position: 'Posisi',
  rotation: 'Rotasi',
  scale: 'Skala',
  color: 'Warna',
  opacity: 'Opasitas',
  emissiveIntensity: 'Emisi',
  fov: 'FOV',
};

const NODE_ICONS: Record<NinzyNodeType, typeof Box> = {
  cube: Box,
  sphere: Circle,
  cylinder: Cylinder,
  cone: Triangle,
  torus: Circle,
  plane: Square,
  light_dir: Sun,
  light_point: Sun,
  camera: Camera,
  group: Layers,
  glb: Box,
  text3d: Type,
};

export const NinzyStudioApp: React.FC<NinzyStudioAppProps> = ({
  sliceProject = null,
  onLoadSampleAndSlice = () => {},
  onGoImport = () => {},
}) => {
  const [workspaceMode, setWorkspaceMode] = useState<NinzyWorkspaceMode>('editor');
  const [history, setHistory] = useState<CommandHistory>(() =>
    createHistory(loadOrCreateActiveProject())
  );
  const project = history.present;

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const firstHero = project.nodes.find((n) => n.id === 'hero-cube') ?? project.nodes[0];
    return firstHero ? [firstHero.id] : [];
  });
  const [transformMode, setTransformMode] = useState<NinzyTransformMode>('translate');
  const [shading, setShading] = useState<NinzyViewportShading>('material');
  const [currentFrame, setCurrentFrame] = useState<number>(project.timeline.currentFrame ?? 0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedKf, setSelectedKf] = useState<{ trackId: string; keyframeId: string } | null>(null);
  const [mobileDock, setMobileDock] = useState<MobileDockTab>('inspector');

  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [projectSummaries, setProjectSummaries] = useState<NinzyProjectSummary[]>(() => listProjects());
  const [newProjectName, setNewProjectName] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const [exportRes, setExportRes] = useState<'720p' | '1080p' | '1440p'>(
    project.renderSettings.resolution
  );
  const [exportFps, setExportFps] = useState<24 | 30 | 60>(project.renderSettings.fps);
  const [exportProgress, setExportProgress] = useState<number | null>(null);
  const [exportStatus, setExportStatus] = useState<string>('');
  const exportAbortRef = useRef<AbortController | null>(null);

  const viewportRef = useRef<NinzyViewportHandle>(null);
  const glbInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Autosave active project to localStorage (debounced)
  useEffect(() => {
    const t = window.setTimeout(() => {
      saveProject(project);
    }, 900);
    return () => clearTimeout(t);
  }, [project]);

  const dispatch = useCallback((cmd: NinzyCommand) => {
    setHistory((h) => executeCommand(h, cmd));
  }, []);

  const updateProjectMeta = useCallback((updater: (p: NinzyProject) => NinzyProject) => {
    setHistory((h) => ({
      ...h,
      present: { ...updater(h.present), updatedAt: new Date().toISOString() },
    }));
  }, []);

  const cameraRig: NinzyCameraRigSettings = project.cameraRig ?? DEFAULT_CAMERA_RIG;

  const updateCameraRig = useCallback(
    (patch: Partial<NinzyCameraRigSettings>) => {
      updateProjectMeta((p) => ({
        ...p,
        cameraRig: { ...(p.cameraRig ?? DEFAULT_CAMERA_RIG), ...patch },
      }));
    },
    [updateProjectMeta]
  );

  const handleUndo = useCallback(() => setHistory((h) => undoCommand(h)), []);
  const handleRedo = useCallback(() => setHistory((h) => redoCommand(h)), []);

  // Playback loop driven by project FPS
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTime = performance.now();
    let acc = 0;
    const frameDur = 1000 / project.timeline.fps;
    const tick = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      acc += dt;
      if (acc >= frameDur) {
        const steps = Math.floor(acc / frameDur);
        acc -= steps * frameDur;
        setCurrentFrame((prev) => {
          const next = prev + steps;
          if (next > project.timeline.durationFrames) {
            if (project.timeline.loop) return 0;
            setIsPlaying(false);
            return project.timeline.durationFrames;
          }
          return next;
        });
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, project.timeline.fps, project.timeline.durationFrames, project.timeline.loop]);

  // Blender-inspired + standard keyboard shortcuts (ignored when typing in inputs)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (workspaceMode !== 'editor') return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const key = ev.key.toLowerCase();
      if (ev.code === 'Space') {
        ev.preventDefault();
        setIsPlaying((p) => !p);
      } else if (key === 'g' || key === 'w') {
        setTransformMode('translate');
      } else if (key === 'r' && !ev.shiftKey) {
        setTransformMode('rotate');
      } else if (key === 'e') {
        setTransformMode('rotate');
      } else if (key === 's' && !ev.ctrlKey && !ev.metaKey) {
        setTransformMode('scale');
      } else if (key === 'd' && ev.shiftKey && selectedIds[0]) {
        ev.preventDefault();
        dispatch({ type: 'DUPLICATE_NODE', nodeId: selectedIds[0] });
        notify('Objek diduplikat (Shift+D).');
      } else if ((key === 'x' || ev.key === 'Delete') && selectedIds.length > 0) {
        ev.preventDefault();
        dispatch({ type: 'DELETE_NODES', nodeIds: selectedIds });
        setSelectedIds([]);
        notify('Objek dihapus.');
      } else if (key === 'h' && selectedIds[0]) {
        const target = project.nodes.find((n) => n.id === selectedIds[0]);
        if (target) {
          dispatch({ type: 'SET_VISIBILITY', nodeId: target.id, visible: !target.visible });
        }
      } else if (ev.key === '1') {
        viewportRef.current?.setCameraView('front');
        notify('Kamera: Depan (1)');
      } else if (ev.key === '3') {
        viewportRef.current?.setCameraView('right');
        notify('Kamera: Kanan (3)');
      } else if (ev.key === '7') {
        viewportRef.current?.setCameraView('top');
        notify('Kamera: Atas (7)');
      } else if (ev.key === '5' || ev.key === '0') {
        viewportRef.current?.setCameraView('persp');
        notify('Kamera: Perspektif');
      } else if (key === 'z' && !ev.ctrlKey && !ev.metaKey) {
        const order: NinzyViewportShading[] = ['material', 'solid', 'wireframe', 'xray'];
        setShading((cur) => order[(order.indexOf(cur) + 1) % order.length]);
      } else if ((ev.ctrlKey || ev.metaKey) && key === 'z' && !ev.shiftKey) {
        ev.preventDefault();
        handleUndo();
      } else if ((ev.ctrlKey || ev.metaKey) && (key === 'y' || (ev.shiftKey && key === 'z'))) {
        ev.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workspaceMode, handleUndo, handleRedo, dispatch, notify, selectedIds, project.nodes]);

  const evaluated = useMemo(
    () => evaluateSceneAtFrame(project, currentFrame),
    [project, currentFrame]
  );

  const selectedNode = useMemo(
    () => project.nodes.find((n) => n.id === selectedIds[0]) ?? null,
    [project.nodes, selectedIds]
  );

  const evaluatedSelected = selectedNode ? evaluated.nodes[selectedNode.id] : null;
  const nodeTree = useMemo(() => formatNodeTree(project.nodes), [project.nodes]);

  const handleSelect = useCallback((id: string | null, additive: boolean) => {
    if (!id) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds((prev) => {
      if (!additive) return [id];
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
  }, []);

  const handleAddNode = useCallback(
    (type: NinzyNodeType) => {
      const node = createNode(type);
      const offset = (project.nodes.length % 5) * 0.45 - 0.9;
      if (type !== 'plane' && type !== 'light_dir' && type !== 'light_point' && type !== 'camera') {
        node.transform.position.x = Number(offset.toFixed(2));
        node.transform.position.z = Number(((project.nodes.length % 3) * 0.45 - 0.45).toFixed(2));
      }
      dispatch({ type: 'ADD_NODE', node });
      setSelectedIds([node.id]);
      notify(`${node.name} ditambahkan.`);
    },
    [dispatch, notify, project.nodes.length]
  );

  const handleTransformCommit = useCallback(
    (nodeId: string, transform: NinzyTransform) => {
      dispatch({ type: 'SET_TRANSFORM', nodeId, transform });
    },
    [dispatch]
  );

  const handleNumericTransform = (
    prop: 'position' | 'rotation' | 'scale',
    axis: 'x' | 'y' | 'z',
    raw: string
  ) => {
    if (!selectedNode) return;
    const val = parseFloat(raw);
    if (Number.isNaN(val)) return;
    const cur = evaluatedSelected?.transform[prop] ?? selectedNode.transform[prop];
    const nextVec: Vec3 = { ...cur, [axis]: val };
    dispatch({
      type: 'SET_TRANSFORM',
      nodeId: selectedNode.id,
      transform: { [prop]: nextVec },
    });
    // If this property already has a track, auto-upsert keyframe at currentFrame for immediate UX
    if (project.tracks.some((t) => t.nodeId === selectedNode.id && t.property === prop)) {
      dispatch({
        type: 'UPSERT_KEYFRAME',
        nodeId: selectedNode.id,
        property: prop,
        frame: currentFrame,
        value: nextVec,
      });
    }
  };

  const handleAddKeyframe = (property: NinzyTrackProperty) => {
    if (!selectedNode) {
      notify('Pilih objek terlebih dahulu.');
      return;
    }
    let value: Vec3 | number | string = { x: 0, y: 0, z: 0 };
    const st = evaluatedSelected ?? {
      transform: selectedNode.transform,
      material: selectedNode.material,
    };
    if (property === 'position') value = { ...st.transform.position };
    else if (property === 'rotation') value = { ...st.transform.rotation };
    else if (property === 'scale') value = { ...st.transform.scale };
    else if (property === 'color') value = st.material.color;
    else if (property === 'opacity') value = st.material.opacity;
    else if (property === 'emissiveIntensity') value = st.material.emissiveIntensity;
    else if (property === 'fov') value = selectedNode.camera?.fov ?? 45;

    dispatch({
      type: 'UPSERT_KEYFRAME',
      nodeId: selectedNode.id,
      property,
      frame: currentFrame,
      value,
      easing: 'easeInOut',
    });
    notify(`Keyframe ${PROPERTY_LABELS[property]} dibuat di frame ${currentFrame}.`);
  };

  const handleSaveManual = () => {
    saveProject(project);
    setProjectSummaries(listProjects());
    notify('Proyek disimpan ke penyimpanan lokal.');
  };

  const handleCreateProject = (blank = false) => {
    const cleanName = newProjectName.trim() || `Proyek Studio ${listProjects().length + 1}`;
    const fresh = blank ? createEmptyProject(cleanName) : createStarterProject(cleanName);
    saveProject(fresh);
    setHistory(createHistory(fresh));
    setSelectedIds(blank ? [] : ['hero-cube']);
    setCurrentFrame(0);
    setIsPlaying(false);
    setProjectSummaries(listProjects());
    setNewProjectName('');
    setShowProjectsModal(false);
    notify(blank ? `Scene kosong "${cleanName}" dibuat.` : `Proyek "${cleanName}" dibuat.`);
  };

  const handleOpenProject = (id: string) => {
    const loaded = loadProject(id);
    if (!loaded) return;
    setHistory(createHistory(loaded));
    setSelectedIds(loaded.nodes[0] ? [loaded.nodes[0].id] : []);
    setCurrentFrame(0);
    setIsPlaying(false);
    setShowProjectsModal(false);
    notify(`Membuka "${loaded.name}".`);
  };

  const handleDeleteProject = (id: string) => {
    deleteProject(id);
    const updated = listProjects();
    setProjectSummaries(updated);
    if (project.id === id) {
      const next = updated[0] ? loadProject(updated[0].id) ?? createStarterProject() : createStarterProject();
      saveProject(next);
      setHistory(createHistory(next));
      setCurrentFrame(0);
    }
    notify('Proyek dihapus.');
  };

  const handleGlbImport = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    const node = createNode('glb', {
      name: file.name.replace(/\.(glb|gltf)$/i, ''),
      assetName: file.name,
    });
    dispatch({ type: 'ADD_NODE', node });
    setSelectedIds([node.id]);
    try {
      await new Promise((r) => setTimeout(r, 30));
      await viewportRef.current?.loadGlbFile(file, node.id);
      notify(`Model ${file.name} berhasil diimpor.`);
    } catch {
      notify('Gagal memuat file GLB/glTF.');
    }
  };

  const handleJsonImport = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = deserializeProject(text);
      saveProject(loaded);
      setHistory(createHistory(loaded));
      setSelectedIds(loaded.nodes[0] ? [loaded.nodes[0].id] : []);
      setCurrentFrame(0);
      setProjectSummaries(listProjects());
      setShowProjectsModal(false);
      notify(`Proyek "${loaded.name}" diimpor.`);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'File proyek tidak valid.');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([serializeProject(project)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.ninzy3d.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    notify('File .ninzy3d.json diunduh.');
  };

  const handleExportGlb = async () => {
    try {
      const fname = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.glb`;
      await viewportRef.current?.exportSceneGlb(fname);
      notify(`Scene diekspor ke ${fname}.`);
    } catch {
      notify('Gagal mengekspor GLB.');
    }
  };

  const handleExportVideo = async () => {
    if (!viewportRef.current) return;
    const abort = new AbortController();
    exportAbortRef.current = abort;
    setExportProgress(0);
    setExportStatus('Menyiapkan frame renderer...');
    try {
      const res = await viewportRef.current.exportVideo({
        resolution: exportRes,
        fps: exportFps,
        signal: abort.signal,
        onProgress: (ratio, f, total) => {
          setExportProgress(ratio);
          setExportStatus(`Merender frame ${f}/${total}...`);
        },
      });
      setExportStatus(`Selesai (${res.extension.toUpperCase()})`);
      notify(`Video ${exportRes} ${exportFps}fps selesai diekspor.`);
    } catch (e) {
      setExportStatus(e instanceof Error ? e.message : 'Ekspor gagal.');
    } finally {
      exportAbortRef.current = null;
      setTimeout(() => setExportProgress(null), 1500);
    }
  };

  const selectedKeyframeObj = useMemo(() => {
    if (!selectedKf) return null;
    const track = project.tracks.find((t) => t.id === selectedKf.trackId);
    const kf = track?.keyframes.find((k) => k.id === selectedKf.keyframeId);
    return track && kf ? { track, kf } : null;
  }, [project.tracks, selectedKf]);

  const timelinePad = 10;
  const timelinePxPerFrame = project.timeline.zoom;
  const timelineTotalW = Math.max(
    520,
    timelinePad * 2 + (project.timeline.durationFrames + 10) * timelinePxPerFrame
  );

  const renderHierarchyPanel = () => (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-3 py-2 border-b border-[#232635] flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
          Hierarki Scene ({project.nodes.length})
        </span>
        <button
          type="button"
          onClick={() => handleAddNode('group')}
          title="Tambah grup"
          className="p-1 rounded text-[#A855F7] hover:bg-[#1E2232] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
        {nodeTree.map(({ node, depth }) => {
          const Icon = NODE_ICONS[node.type] ?? Box;
          const isSel = selectedIds.includes(node.id);
          return (
            <div
              key={node.id}
              onClick={(ev) => handleSelect(node.id, ev.shiftKey)}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              className={`group flex items-center gap-1.5 pr-1.5 py-1.5 rounded-md text-xs cursor-pointer transition-colors ${
                isSel
                  ? 'bg-[#8B5CF6]/20 text-white border border-[#8B5CF6]/60'
                  : 'text-[#CBD5E1] hover:bg-[#1A1D29] border border-transparent'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isSel ? 'text-[#C084FC]' : 'text-[#38BDF8]'}`} />
              <span className="truncate flex-1">{node.name}</span>
              <button
                type="button"
                aria-label={node.visible ? 'Sembunyikan objek' : 'Tampilkan objek'}
                onClick={(ev) => {
                  ev.stopPropagation();
                  dispatch({ type: 'SET_VISIBILITY', nodeId: node.id, visible: !node.visible });
                }}
                className="p-0.5 text-[#64748B] hover:text-white cursor-pointer"
              >
                {node.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-[#F87171]" />}
              </button>
              <button
                type="button"
                aria-label={node.locked ? 'Buka kunci' : 'Kunci objek'}
                onClick={(ev) => {
                  ev.stopPropagation();
                  dispatch({ type: 'SET_LOCKED', nodeId: node.id, locked: !node.locked });
                }}
                className="p-0.5 text-[#64748B] hover:text-white cursor-pointer"
              >
                {node.locked ? <Lock className="w-3 h-3 text-[#FBBF24]" /> : <Unlock className="w-3 h-3 opacity-50" />}
              </button>
            </div>
          );
        })}
      </div>
      {selectedNode && (
        <div className="p-2 border-t border-[#232635] flex gap-1.5">
          <button
            type="button"
            onClick={() => dispatch({ type: 'DUPLICATE_NODE', nodeId: selectedNode.id })}
            className="flex-1 py-1.5 px-2 rounded-md bg-[#1A1D29] hover:bg-[#25293A] text-[#CBD5E1] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
          >
            <Copy className="w-3 h-3" /> Duplikat
          </button>
          <button
            type="button"
            onClick={() => {
              dispatch({ type: 'DELETE_NODES', nodeIds: selectedIds });
              setSelectedIds([]);
            }}
            className="flex-1 py-1.5 px-2 rounded-md bg-[#2A141A] hover:bg-[#3B1922] text-[#FCA5A5] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" /> Hapus
          </button>
        </div>
      )}
    </div>
  );

  const renderInspectorPanel = () => (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-3 py-2 border-b border-[#232635] flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
          Inspektor Properti
        </span>
        {selectedNode && (
          <span className="text-[10px] font-mono text-[#38BDF8] truncate max-w-[110px]">
            {selectedNode.type.toUpperCase()}
          </span>
        )}
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-3.5 text-xs">
        {!selectedNode ? (
          <p className="text-[#64748B] text-center py-8">Pilih objek di viewport atau hierarki.</p>
        ) : (
          <>
            {/* Name & Parent */}
            <div className="space-y-2">
              <label className="block">
                <span className="text-[10px] uppercase text-[#94A3B8]">Nama Objek</span>
                <input
                  type="text"
                  value={selectedNode.name}
                  onChange={(e) =>
                    dispatch({ type: 'RENAME_NODE', nodeId: selectedNode.id, name: e.target.value })
                  }
                  className="mt-1 w-full bg-[#0A0B10] border border-[#2A2F42] rounded-md px-2 py-1.5 text-white text-xs focus:outline-none focus:border-[#8B5CF6]"
                />
              </label>
              <label className="block">
                <span className="text-[10px] uppercase text-[#94A3B8]">Induk (Parent)</span>
                <select
                  value={selectedNode.parentId ?? ''}
                  onChange={(e) =>
                    dispatch({
                      type: 'REPARENT_NODE',
                      nodeId: selectedNode.id,
                      parentId: e.target.value || null,
                    })
                  }
                  className="mt-1 w-full bg-[#0A0B10] border border-[#2A2F42] rounded-md px-2 py-1.5 text-white text-xs focus:outline-none focus:border-[#8B5CF6]"
                >
                  <option value="">(Root Scene)</option>
                  {project.nodes
                    .filter((n) => n.id !== selectedNode.id)
                    .map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            {/* Transform */}
            <div className="pt-2 border-t border-[#232635] space-y-2.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                Transform
              </div>
              {(['position', 'rotation', 'scale'] as const).map((prop) => {
                const vec = evaluatedSelected?.transform[prop] ?? selectedNode.transform[prop];
                return (
                  <div key={prop} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#CBD5E1]">{PROPERTY_LABELS[prop]}</span>
                      <button
                        type="button"
                        onClick={() => handleAddKeyframe(prop)}
                        title={`Set keyframe ${PROPERTY_LABELS[prop]}`}
                        className="text-[10px] text-[#A855F7] hover:text-[#D8B4FE] flex items-center gap-0.5 cursor-pointer"
                      >
                        <Diamond className="w-3 h-3" /> Key
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['x', 'y', 'z'] as const).map((axis) => (
                        <label
                          key={axis}
                          className="flex items-center bg-[#0A0B10] border border-[#2A2F42] rounded px-1.5 py-1 gap-1 focus-within:border-[#8B5CF6]"
                        >
                          <span
                            className={`text-[10px] font-bold uppercase ${
                              axis === 'x'
                                ? 'text-[#F87171]'
                                : axis === 'y'
                                  ? 'text-[#4ADE80]'
                                  : 'text-[#38BDF8]'
                            }`}
                          >
                            {axis}
                          </span>
                          <input
                            type="number"
                            step={prop === 'rotation' ? 1 : 0.1}
                            value={Number(vec[axis].toFixed(2))}
                            onChange={(e) => handleNumericTransform(prop, axis, e.target.value)}
                            className="w-full bg-transparent text-white text-[11px] font-mono focus:outline-none min-w-0"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Teks 3D Extrude & Shatter Controls */}
            {selectedNode.type === 'text3d' && (() => {
              const t3d = selectedNode.text3d ?? DEFAULT_TEXT3D_PROPS;
              const patchT3d = (patch: Partial<typeof t3d>) =>
                dispatch({
                  type: 'SET_TEXT3D',
                  nodeId: selectedNode.id,
                  text3d: patch,
                });
              return (
                <div className="pt-2 border-t border-[#232635] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#C084FC]">
                      Teks 3D & Shatter
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (t3d.animMode === 'manual') {
                          patchT3d({ animMode: 'explode_reassemble' });
                        }
                        setCurrentFrame(0);
                        setIsPlaying(true);
                      }}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#8B5CF6] hover:bg-[#7C3AED] text-white cursor-pointer"
                    >
                      Putar Ledakan
                    </button>
                  </div>
                  <label className="block">
                    <span className="text-[10px] uppercase text-[#94A3B8]">Teks Judul (A–Z, 0–9)</span>
                    <input
                      type="text"
                      maxLength={14}
                      value={t3d.text}
                      onChange={(e) => patchT3d({ text: e.target.value.toUpperCase() })}
                      placeholder="NINZY"
                      className="mt-1 w-full bg-[#0A0B10] border border-[#2A2F42] rounded-md px-2 py-1.5 text-white font-bold tracking-wider text-xs focus:outline-none focus:border-[#8B5CF6]"
                    />
                  </label>

                  <div>
                    <span className="text-[10px] uppercase text-[#94A3B8]">Bahan 3D</span>
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      {TEXT3D_MATERIAL_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => patchT3d({ materialPreset: preset.id })}
                          className={`px-1.5 py-1 rounded text-[10px] font-semibold border flex items-center gap-1.5 cursor-pointer ${
                            t3d.materialPreset === preset.id
                              ? 'bg-[#8B5CF6]/25 border-[#8B5CF6] text-white'
                              : 'bg-[#0A0B10] border-[#232635] text-[#CBD5E1] hover:border-[#3A405A]'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/30"
                            style={{ backgroundColor: preset.emissiveIntensity > 0.8 ? preset.emissive : preset.color }}
                          />
                          <span className="truncate">{preset.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block">
                    <span className="text-[10px] uppercase text-[#94A3B8]">Gaya Pecah</span>
                    <select
                      value={t3d.shatterStyle}
                      onChange={(e) =>
                        patchT3d({ shatterStyle: e.target.value as NinzyText3DShatterStyle })
                      }
                      className="mt-1 w-full bg-[#0A0B10] border border-[#2A2F42] rounded-md px-2 py-1.5 text-white text-[11px]"
                    >
                      {TEXT3D_SHATTER_STYLES.map((s) => (
                        <option key={s.id} value={s.id} className="bg-[#0D0F16]">
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10px] uppercase text-[#94A3B8]">Mode Animasi</span>
                    <select
                      value={t3d.animMode}
                      onChange={(e) =>
                        patchT3d({ animMode: e.target.value as NinzyText3DAnimMode })
                      }
                      className="mt-1 w-full bg-[#0A0B10] border border-[#2A2F42] rounded-md px-2 py-1.5 text-white text-[11px]"
                    >
                      {TEXT3D_ANIM_MODES.map((m) => (
                        <option key={m.id} value={m.id} className="bg-[#0D0F16]">
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {t3d.animMode === 'manual' && (
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-[#CBD5E1]">
                        <span>Pecah (Shatter)</span>
                        <span className="font-mono text-[#C084FC]">
                          {Math.round(t3d.shatterAmount * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.01}
                        value={t3d.shatterAmount}
                        onChange={(e) => patchT3d({ shatterAmount: parseFloat(e.target.value) })}
                        className="w-full accent-[#A855F7]"
                      />
                    </label>
                  )}

                  {(
                    [
                      ['force', 'Kekuatan Ledak', 0.8, 6.0, 0.1, (v: number) => `${v.toFixed(1)}`],
                      ['spin', 'Putaran Pecahan', 0, 5.0, 0.1, (v: number) => `${v.toFixed(1)}`],
                      ['depth', 'Tebal Extrude', 0.12, 0.95, 0.02, (v: number) => `${v.toFixed(2)}`],
                      ['bevel', 'Bevel Sudut', 0.01, 0.08, 0.005, (v: number) => `${v.toFixed(3)}`],
                      ['letterSpacing', 'Spasi Huruf', 0.04, 0.35, 0.01, (v: number) => `${v.toFixed(2)}`],
                    ] as const
                  ).map(([key, label, min, max, step, fmt]) => (
                    <label key={key} className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-[#CBD5E1]">
                        <span>{label}</span>
                        <span className="font-mono text-[#38BDF8]">{fmt(t3d[key])}</span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={t3d[key]}
                        onChange={(e) => patchT3d({ [key]: parseFloat(e.target.value) })}
                        className="w-full accent-[#8B5CF6]"
                      />
                    </label>
                  ))}
                </div>
              );
            })()}

            {/* Material PBR */}
            {selectedNode.type !== 'light_dir' &&
              selectedNode.type !== 'light_point' &&
              selectedNode.type !== 'camera' &&
              selectedNode.type !== 'group' &&
              selectedNode.type !== 'text3d' && (
                <div className="pt-2 border-t border-[#232635] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                      Material PBR
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAddKeyframe('color')}
                      className="text-[10px] text-[#38BDF8] hover:text-[#7DD3FC] flex items-center gap-0.5 cursor-pointer"
                    >
                      <Diamond className="w-3 h-3" /> Warna
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#CBD5E1]">Warna Dasar</span>
                    <input
                      type="color"
                      value={evaluatedSelected?.material.color ?? selectedNode.material.color}
                      onChange={(e) =>
                        dispatch({
                          type: 'SET_MATERIAL',
                          nodeId: selectedNode.id,
                          material: { color: e.target.value },
                        })
                      }
                      className="w-8 h-6 rounded border border-[#2A2F42] bg-transparent cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#CBD5E1]">Emisi</span>
                    <input
                      type="color"
                      value={selectedNode.material.emissive}
                      onChange={(e) =>
                        dispatch({
                          type: 'SET_MATERIAL',
                          nodeId: selectedNode.id,
                          material: { emissive: e.target.value },
                        })
                      }
                      className="w-8 h-6 rounded border border-[#2A2F42] bg-transparent cursor-pointer"
                    />
                  </div>
                  {(
                    [
                      ['metalness', 'Metalik', 0, 1, 0.01],
                      ['roughness', 'Kekasaran', 0, 1, 0.01],
                      ['emissiveIntensity', 'Kuat Emisi', 0, 3, 0.05],
                      ['opacity', 'Opasitas', 0.05, 1, 0.02],
                    ] as const
                  ).map(([key, label, min, max, step]) => (
                    <label key={key} className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-[#CBD5E1]">
                        <span>{label}</span>
                        <span className="font-mono text-[#94A3B8]">
                          {(evaluatedSelected?.material[key] ?? selectedNode.material[key]).toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={evaluatedSelected?.material[key] ?? selectedNode.material[key]}
                        onChange={(e) =>
                          dispatch({
                            type: 'SET_MATERIAL',
                            nodeId: selectedNode.id,
                            material: { [key]: parseFloat(e.target.value) },
                          })
                        }
                        className="w-full accent-[#8B5CF6]"
                      />
                    </label>
                  ))}
                  <label className="flex items-center gap-2 text-[11px] text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedNode.material.wireframe}
                      onChange={(e) =>
                        dispatch({
                          type: 'SET_MATERIAL',
                          nodeId: selectedNode.id,
                          material: { wireframe: e.target.checked },
                        })
                      }
                      className="accent-[#8B5CF6]"
                    />
                    Tampilkan Wireframe
                  </label>
                </div>
              )}

            {/* Blender-style Modifier Stack */}
            {(selectedNode.type === 'cube' ||
              selectedNode.type === 'sphere' ||
              selectedNode.type === 'cylinder' ||
              selectedNode.type === 'cone' ||
              selectedNode.type === 'torus' ||
              selectedNode.type === 'plane') && (() => {
              const mods = selectedNode.modifiers ?? {
                mirrorX: false,
                mirrorY: false,
                mirrorZ: false,
                arrayCount: 1,
                arrayOffsetX: 1.5,
                arrayOffsetY: 0,
                arrayOffsetZ: 0,
                wireframeOverlay: false,
                smoothShading: true,
                waveDisplace: 0,
              };
              const patchMod = (patch: Partial<typeof mods>) =>
                dispatch({ type: 'SET_MODIFIERS', nodeId: selectedNode.id, modifiers: patch });
              return (
                <div className="pt-2 border-t border-[#232635] space-y-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#F97316]">
                    Modifier (Blender)
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] text-[#CBD5E1]">Mirror</span>
                    <div className="flex gap-1">
                      {(['mirrorX', 'mirrorY', 'mirrorZ'] as const).map((k, idx) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => patchMod({ [k]: !mods[k] })}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                            mods[k]
                              ? 'bg-[#F97316]/25 border-[#F97316] text-[#FDBA74]'
                              : 'bg-[#0A0B10] border-[#232635] text-[#94A3B8]'
                          }`}
                        >
                          {['X', 'Y', 'Z'][idx]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#CBD5E1]">
                      <span>Array (Duplikat)</span>
                      <span className="font-mono text-[#38BDF8]">{mods.arrayCount}x</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={6}
                      step={1}
                      value={mods.arrayCount}
                      onChange={(e) => patchMod({ arrayCount: parseInt(e.target.value, 10) })}
                      className="w-full accent-[#F97316]"
                    />
                  </label>
                  {mods.arrayCount > 1 && (
                    <div className="grid grid-cols-3 gap-1">
                      {(['arrayOffsetX', 'arrayOffsetY', 'arrayOffsetZ'] as const).map((k, idx) => (
                        <label
                          key={k}
                          className="flex items-center bg-[#0A0B10] border border-[#2A2F42] rounded px-1 py-0.5 gap-1"
                        >
                          <span className="text-[9px] font-bold text-[#94A3B8]">
                            {['X', 'Y', 'Z'][idx]}
                          </span>
                          <input
                            type="number"
                            step={0.2}
                            value={mods[k]}
                            onChange={(e) => patchMod({ [k]: parseFloat(e.target.value) || 0 })}
                            className="w-full bg-transparent text-white text-[10px] font-mono focus:outline-none min-w-0"
                          />
                        </label>
                      ))}
                    </div>
                  )}
                  <label className="block space-y-1">
                    <div className="flex justify-between text-[11px] text-[#CBD5E1]">
                      <span>Wave Displace</span>
                      <span className="font-mono text-[#38BDF8]">
                        {Math.round(mods.waveDisplace * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={mods.waveDisplace}
                      onChange={(e) => patchMod({ waveDisplace: parseFloat(e.target.value) })}
                      className="w-full accent-[#F97316]"
                    />
                  </label>
                  <div className="flex flex-wrap gap-3 text-[11px] text-[#CBD5E1]">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mods.wireframeOverlay}
                        onChange={(e) => patchMod({ wireframeOverlay: e.target.checked })}
                        className="accent-[#F97316]"
                      />
                      Edge Cage
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mods.smoothShading}
                        onChange={(e) => patchMod({ smoothShading: e.target.checked })}
                        className="accent-[#F97316]"
                      />
                      Smooth
                    </label>
                  </div>
                </div>
              );
            })()}

            {/* Light Settings */}
            {selectedNode.light && (
              <div className="pt-2 border-t border-[#232635] space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                  Pencahayaan
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#CBD5E1]">Warna Cahaya</span>
                  <input
                    type="color"
                    value={selectedNode.light.color}
                    onChange={(e) =>
                      dispatch({
                        type: 'SET_LIGHT',
                        nodeId: selectedNode.id,
                        light: { color: e.target.value },
                      })
                    }
                    className="w-8 h-6 rounded border border-[#2A2F42] bg-transparent cursor-pointer"
                  />
                </div>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[#CBD5E1]">
                    <span>Intensitas</span>
                    <span className="font-mono text-[#94A3B8]">
                      {selectedNode.light.intensity.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={selectedNode.type === 'light_point' ? 60 : 8}
                    step={0.1}
                    value={selectedNode.light.intensity}
                    onChange={(e) =>
                      dispatch({
                        type: 'SET_LIGHT',
                        nodeId: selectedNode.id,
                        light: { intensity: parseFloat(e.target.value) },
                      })
                    }
                    className="w-full accent-[#38BDF8]"
                  />
                </label>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );

  const renderTimelinePanel = () => (
    <div className="flex flex-col h-full min-h-0 bg-[#0D0F16]">
      {/* Timeline Toolbar */}
      <div className="px-2.5 py-1.5 border-b border-[#232635] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setCurrentFrame(0);
            }}
            title="Ke frame 0"
            className="p-1.5 rounded bg-[#181B27] hover:bg-[#252A3C] text-[#CBD5E1] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label={isPlaying ? 'Jeda animasi' : 'Putar animasi'}
            onClick={() => setIsPlaying((p) => !p)}
            className="px-2.5 py-1.5 rounded bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Jeda' : 'Putar'}</span>
          </button>
          <span className="ml-1 font-mono text-xs text-white bg-[#0A0B10] border border-[#232635] px-2 py-1 rounded">
            F {currentFrame}/{project.timeline.durationFrames}
          </span>
          <button
            type="button"
            onClick={() => handleAddKeyframe('position')}
            className="px-2 py-1 rounded bg-[#1A1D29] hover:bg-[#282D42] text-[#C084FC] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <Diamond className="w-3 h-3" /> + Pos Key
          </button>
          <button
            type="button"
            onClick={() => handleAddKeyframe('rotation')}
            className="px-2 py-1 rounded bg-[#1A1D29] hover:bg-[#282D42] text-[#38BDF8] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
          >
            <Diamond className="w-3 h-3" /> + Rot Key
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#94A3B8]">
          {selectedKeyframeObj && (
            <div className="flex items-center gap-1 bg-[#161925] border border-[#2A2F42] px-1.5 py-0.5 rounded">
              <select
                value={selectedKeyframeObj.kf.easing}
                onChange={(e) => {
                  const easing = e.target.value as NinzyEasing;
                  setHistory((h) => ({
                    ...h,
                    present: {
                      ...h.present,
                      tracks: h.present.tracks.map((t) =>
                        t.id === selectedKeyframeObj.track.id
                          ? {
                              ...t,
                              keyframes: t.keyframes.map((k) =>
                                k.id === selectedKeyframeObj.kf.id ? { ...k, easing } : k
                              ),
                            }
                          : t
                      ),
                    },
                  }));
                }}
                className="bg-transparent text-white text-[11px] focus:outline-none"
              >
                <option value="linear" className="bg-[#0D0F16]">Linear</option>
                <option value="easeIn" className="bg-[#0D0F16]">Ease In</option>
                <option value="easeOut" className="bg-[#0D0F16]">Ease Out</option>
                <option value="easeInOut" className="bg-[#0D0F16]">Ease InOut</option>
                <option value="bezier" className="bg-[#0D0F16]">Bezier</option>
              </select>
              <button
                type="button"
                title="Duplikat keyframe"
                onClick={() =>
                  dispatch({
                    type: 'DUPLICATE_KEYFRAME',
                    trackId: selectedKeyframeObj.track.id,
                    keyframeId: selectedKeyframeObj.kf.id,
                    offsetFrames: 12,
                  })
                }
                className="p-0.5 text-[#38BDF8] hover:text-white cursor-pointer"
              >
                <Copy className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Hapus keyframe"
                onClick={() => {
                  dispatch({
                    type: 'DELETE_KEYFRAME',
                    trackId: selectedKeyframeObj.track.id,
                    keyframeId: selectedKeyframeObj.kf.id,
                  });
                  setSelectedKf(null);
                }}
                className="p-0.5 text-[#F87171] hover:text-white cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
          <select
            value={project.timeline.fps}
            aria-label="FPS Timeline"
            onChange={(e) =>
              updateProjectMeta((p) => ({
                ...p,
                timeline: { ...p.timeline, fps: Number(e.target.value) as 24 | 30 | 60 },
              }))
            }
            className="bg-[#0A0B10] border border-[#232635] text-white rounded px-1.5 py-1 text-[11px]"
          >
            <option value={24}>24 FPS</option>
            <option value={30}>30 FPS</option>
            <option value={60}>60 FPS</option>
          </select>
          <input
            type="number"
            min={30}
            max={600}
            value={project.timeline.durationFrames}
            aria-label="Durasi frame"
            onChange={(e) => {
              const dur = Math.max(30, Math.min(600, Number(e.target.value) || 120));
              updateProjectMeta((p) => ({
                ...p,
                timeline: { ...p.timeline, durationFrames: dur },
              }));
            }}
            className="w-14 bg-[#0A0B10] border border-[#232635] text-white rounded px-1.5 py-1 font-mono text-[11px]"
          />
          <input
            type="range"
            min={3}
            max={12}
            value={project.timeline.zoom}
            aria-label="Zoom timeline"
            onChange={(e) =>
              updateProjectMeta((p) => ({
                ...p,
                timeline: { ...p.timeline, zoom: Number(e.target.value) },
              }))
            }
            className="w-16 accent-[#8B5CF6] hidden sm:block"
          />
        </div>
      </div>

      {/* Tracks + Playhead Ruler */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Track Labels */}
        <div className="w-36 sm:w-44 shrink-0 border-r border-[#232635] overflow-y-auto bg-[#0A0B10]">
          <div className="h-6 border-b border-[#232635] px-2 flex items-center text-[10px] uppercase text-[#64748B]">
            Track ({project.tracks.length})
          </div>
          {project.tracks.map((track) => {
            const node = project.nodes.find((n) => n.id === track.nodeId);
            return (
              <div
                key={track.id}
                onClick={() => node && setSelectedIds([node.id])}
                className="h-8 border-b border-[#1A1D29] px-2 flex items-center justify-between text-[11px] text-[#CBD5E1] hover:bg-[#141722] cursor-pointer"
              >
                <span className="truncate">{node?.name ?? 'Objek'}</span>
                <span className="text-[9px] uppercase text-[#38BDF8] ml-1 shrink-0">
                  {PROPERTY_LABELS[track.property]}
                </span>
              </div>
            );
          })}
        </div>

        {/* Scrollable Keyframe Lanes */}
        <div className="flex-1 overflow-auto relative">
          <div style={{ width: `${timelineTotalW}px` }} className="relative min-h-full">
            {/* Ruler */}
            <div
              className="h-6 border-b border-[#232635] bg-[#10121A] relative cursor-ew-resize select-none"
              onClick={(ev) => {
                const rect = ev.currentTarget.getBoundingClientRect();
                const x = ev.clientX - rect.left - timelinePad;
                const f = Math.max(
                  0,
                  Math.min(project.timeline.durationFrames, Math.round(x / timelinePxPerFrame))
                );
                setCurrentFrame(f);
              }}
            >
              {Array.from(
                { length: Math.floor(project.timeline.durationFrames / 10) + 1 },
                (_, i) => i * 10
              ).map((tick) => (
                <div
                  key={tick}
                  style={{ left: `${timelinePad + tick * timelinePxPerFrame}px` }}
                  className="absolute top-0 bottom-0 border-l border-[#2D3247] pl-1 text-[9px] font-mono text-[#64748B]"
                >
                  {tick}
                </div>
              ))}
            </div>

            {/* Playhead Line */}
            <div
              style={{ left: `${timelinePad + currentFrame * timelinePxPerFrame}px` }}
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#A855F7] z-20"
            />

            {/* Track Rows */}
            {project.tracks.map((track) => (
              <div
                key={track.id}
                className="h-8 border-b border-[#1A1D29] relative"
                onClick={(ev) => {
                  const rect = ev.currentTarget.getBoundingClientRect();
                  const f = Math.max(
                    0,
                    Math.min(
                      project.timeline.durationFrames,
                      Math.round((ev.clientX - rect.left - timelinePad) / timelinePxPerFrame)
                    )
                  );
                  setCurrentFrame(f);
                }}
              >
                {track.keyframes.map((kf) => {
                  const isKfSel =
                    selectedKf?.trackId === track.id && selectedKf?.keyframeId === kf.id;
                  return (
                    <button
                      key={kf.id}
                      type="button"
                      title={`Frame ${kf.frame} (${kf.easing})`}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setSelectedKf({ trackId: track.id, keyframeId: kf.id });
                        setCurrentFrame(kf.frame);
                      }}
                      style={{ left: `${timelinePad + kf.frame * timelinePxPerFrame}px` }}
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rotate-45 rounded-[2px] border cursor-pointer transition-transform ${
                        isKfSel
                          ? 'bg-[#A855F7] border-white scale-110 z-10'
                          : 'bg-[#38BDF8] border-[#0A0B10] hover:scale-110'
                      }`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="flex flex-col rounded-2xl border border-[#232635] bg-[#07080C] text-[#E2E8F0] overflow-hidden shadow-2xl"
      data-testid="ninzy-studio-root"
    >
      {/* Hidden File Inputs */}
      <input
        ref={glbInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={handleGlbImport}
      />
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,.ninzy3d.json"
        className="hidden"
        onChange={handleJsonImport}
      />

      {/* Unified Mode Switcher Bar: Editor 3D <-> Panggung Rig 2D */}
      <div className="px-3 py-2 bg-[#0B0D14] border-b border-[#232635] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-[#8B5CF6] flex items-center justify-center shrink-0">
            <Box className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E2E8F0] whitespace-nowrap">
            NINZY 3D
          </span>
          <span className="hidden sm:inline text-[10px] text-[#64748B] truncate">
            · Editor 3D &amp; Panggung Rig Terpadu
          </span>
        </div>
        <div
          role="tablist"
          aria-label="Mode NINZY 3D"
          className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-[#07080C] border border-[#232635]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'editor'}
            onClick={() => setWorkspaceMode('editor')}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              workspaceMode === 'editor'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>Editor 3D</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'stage'}
            onClick={() => {
              setIsPlaying(false);
              setWorkspaceMode('stage');
            }}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
              workspaceMode === 'stage'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Panggung Rig</span>
            {sliceProject && (
              <span
                className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                  workspaceMode === 'stage'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#1E2235] text-[#CBD5E1]'
                }`}
              >
                {sliceProject.layers.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {workspaceMode === 'stage' ? (
        <div className="p-3 bg-[#090A0D]" data-testid="ninzy-stage-pane">
          <Tab3DStage
            project={sliceProject}
            onLoadSampleAndSlice={onLoadSampleAndSlice}
            onGoImport={onGoImport}
          />
        </div>
      ) : (
        <>
      {/* Top Studio Header */}
      <header className="px-3 py-2 bg-[#0E1017] border-b border-[#232635] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#8B5CF6] flex items-center justify-center shrink-0">
            <Box className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#A855F7] leading-none">
              NINZY 3D Studio
            </div>
            <input
              type="text"
              value={project.name}
              aria-label="Nama Proyek NINZY"
              onChange={(e) => updateProjectMeta((p) => ({ ...p, name: e.target.value }))}
              className="bg-transparent text-xs font-semibold text-white focus:outline-none truncate max-w-[160px] sm:max-w-[220px]"
            />
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setProjectSummaries(listProjects());
              setShowProjectsModal(true);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-[#171A26] hover:bg-[#23283A] border border-[#282D42] text-xs font-medium text-[#E2E8F0] flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Proyek</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            disabled={history.past.length === 0}
            title="Undo (Ctrl+Z)"
            className="p-1.5 rounded-lg bg-[#171A26] hover:bg-[#23283A] disabled:opacity-35 border border-[#282D42] text-[#CBD5E1] cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={history.future.length === 0}
            title="Redo (Ctrl+Y)"
            className="p-1.5 rounded-lg bg-[#171A26] hover:bg-[#23283A] disabled:opacity-35 border border-[#282D42] text-[#CBD5E1] cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => glbInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg bg-[#171A26] hover:bg-[#23283A] border border-[#282D42] text-xs font-medium text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#C084FC]" />
            <span className="hidden sm:inline">Import GLB</span>
          </button>
          <button
            type="button"
            onClick={handleSaveManual}
            className="px-2.5 py-1.5 rounded-lg bg-[#171A26] hover:bg-[#23283A] border border-[#282D42] text-xs font-medium text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-[#4ADE80]" />
            <span className="hidden sm:inline">Simpan</span>
          </button>
          <button
            type="button"
            onClick={() => setShowExportModal(true)}
            className="px-3 py-1.5 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor</span>
          </button>
        </div>
      </header>

      {/* Tool & Primitive Creation Bar */}
      <div className="px-3 py-1.5 bg-[#0A0C12] border-b border-[#232635] flex items-center justify-between gap-2 gap-y-1.5 overflow-x-auto lg:flex-wrap">
        <div className="flex items-center gap-1 shrink-0">
          {(
            [
              ['translate', 'Pindah', Move],
              ['rotate', 'Putar', RotateCw],
              ['scale', 'Skala', Maximize2],
            ] as const
          ).map(([mode, label, Icon]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTransformMode(mode)}
              className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                transformMode === mode
                  ? 'bg-[#8B5CF6] text-white'
                  : 'bg-[#141722] text-[#94A3B8] hover:text-white'
              }`}
            >
              <Icon className="w-3 h-3" /> {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              updateCameraRig({ mode: 'free' });
              viewportRef.current?.resetCamera();
            }}
            title="Reset Kamera ke Orbit Manual"
            className="ml-1 px-2 py-1 rounded bg-[#141722] text-[#94A3B8] hover:text-white text-[11px] flex items-center gap-1 cursor-pointer"
          >
            <Camera className="w-3 h-3" /> Reset
          </button>
          <select
            aria-label="Pilih gerakan kamera"
            value={cameraRig.mode}
            onChange={(e) => {
              const mode = e.target.value as NinzyCameraRigMode;
              updateCameraRig({ mode });
              const found = CAMERA_RIG_PRESETS.find((p) => p.id === mode);
              if (found) notify(`Kamera: ${found.label}`);
              if (mode !== 'free') setIsPlaying(true);
            }}
            className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer focus:outline-none ${
              cameraRig.mode !== 'free'
                ? 'bg-[#0C2538] border-[#38BDF8]/70 text-[#7DD3FC]'
                : 'bg-[#141722] border-[#232635] text-[#CBD5E1]'
            }`}
          >
            {CAMERA_RIG_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id} className="bg-[#0D0F16] text-white">
                {preset.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowCameraModal(true)}
            className={`px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer border ${
              cameraRig.mode !== 'free'
                ? 'bg-[#38BDF8]/20 border-[#38BDF8]/70 text-[#7DD3FC]'
                : 'bg-[#141722] border-[#232635] text-[#CBD5E1] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" /> Opsi Kamera
          </button>
          <button
            type="button"
            onClick={() =>
              updateProjectMeta((p) => ({
                ...p,
                renderSettings: { ...p.renderSettings, showGrid: !p.renderSettings.showGrid },
              }))
            }
            className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 cursor-pointer ${
              project.renderSettings.showGrid
                ? 'bg-[#1E2235] text-[#38BDF8]'
                : 'bg-[#141722] text-[#64748B]'
            }`}
          >
            <Grid className="w-3 h-3" /> Grid
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[10px] uppercase text-[#64748B] mr-1 hidden md:inline">Tambah:</span>
          <button
            type="button"
            onClick={() => handleAddNode('text3d')}
            className="px-2 py-1 rounded bg-[#2E1065] hover:bg-[#4C1D95] border border-[#A855F7]/70 text-[11px] font-semibold text-[#F3E8FF] cursor-pointer whitespace-nowrap flex items-center gap-1"
          >
            <Type className="w-3 h-3" /> + Teks 3D
          </button>
          {(
            [
              ['cube', 'Kubus'],
              ['sphere', 'Bola'],
              ['cylinder', 'Silinder'],
              ['cone', 'Kerucut'],
              ['torus', 'Torus'],
              ['plane', 'Bidang'],
              ['light_point', 'Lampu'],
              ['camera', 'Kamera'],
            ] as Array<[NinzyNodeType, string]>
          ).map(([type, label]) => (
            <button
              key={type}
              type="button"
              onClick={() => handleAddNode(type)}
              className="px-2 py-1 rounded bg-[#141722] hover:bg-[#22273A] border border-[#232635] text-[11px] text-[#CBD5E1] cursor-pointer whitespace-nowrap"
            >
              + {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Editor Grid: Desktop 3-col + bottom timeline; Mobile stacked with docked tabs */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr_260px] lg:h-[460px] border-b border-[#232635] min-w-0">
        {/* Left: Hierarchy (desktop) */}
        <aside className="hidden lg:flex flex-col bg-[#0D0F16] border-r border-[#232635] min-h-0">
          {renderHierarchyPanel()}
        </aside>

        {/* Center: Real 3D Viewport */}
        <main className="relative bg-[#090A0F] w-full min-w-0 overflow-hidden h-[240px] sm:aspect-video sm:h-auto lg:aspect-auto lg:h-full">
          <NinzyViewport
            ref={viewportRef}
            project={project}
            currentFrame={currentFrame}
            selectedIds={selectedIds}
            transformMode={transformMode}
            shading={shading}
            onSelect={handleSelect}
            onTransformCommit={handleTransformCommit}
          />
          {/* Blender-style Viewport Header Bars (Shading + Numpad View) */}
          <div className="pointer-events-none absolute top-2 inset-x-2 flex flex-wrap items-center justify-between gap-1 z-10">
            <div className="pointer-events-auto flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0D14]/90 border border-[#282D42]">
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
                  onClick={() => setShading(id)}
                  className={`px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-semibold cursor-pointer ${
                    shading === id ? 'bg-[#8B5CF6] text-white' : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="pointer-events-auto flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0D14]/90 border border-[#282D42]">
              {(
                [
                  ['front', '1'],
                  ['right', '3'],
                  ['top', '7'],
                  ['persp', '5'],
                ] as const
              ).map(([view, keyLabel]) => (
                <button
                  key={view}
                  type="button"
                  title={`Tampilan ${view} (Tombol ${keyLabel})`}
                  onClick={() => {
                    updateCameraRig({ mode: 'free' });
                    viewportRef.current?.setCameraView(view);
                  }}
                  className="px-1.5 py-0.5 rounded text-[9px] sm:text-[10px] font-mono text-[#CBD5E1] hover:bg-[#1E2235] hover:text-white cursor-pointer"
                >
                  {keyLabel === '1' ? 'Depan' : keyLabel === '3' ? 'Kanan' : keyLabel === '7' ? 'Atas' : 'Persp'}
                </button>
              ))}
            </div>
          </div>
          {toast && (
            <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#151826] border border-[#8B5CF6]/70 text-xs text-white shadow-lg z-10">
              {toast}
            </div>
          )}
        </main>

        {/* Right: Inspector (desktop) */}
        <aside className="hidden lg:flex flex-col bg-[#0D0F16] border-l border-[#232635] min-h-0">
          {renderInspectorPanel()}
        </aside>
      </div>

      {/* Bottom Timeline (Desktop) */}
      <div className="hidden lg:flex flex-col h-[190px]">{renderTimelinePanel()}</div>

      {/* Mobile Tabbed Dock */}
      <div className="lg:hidden flex flex-col">
        <div className="grid grid-cols-3 border-b border-[#232635] bg-[#0D0F16]">
          {(
            [
              ['hierarchy', 'Hierarki', Layers],
              ['inspector', 'Inspektor', SlidersHorizontal],
              ['timeline', 'Timeline', Film],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMobileDock(id)}
              className={`py-2 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileDock === id
                  ? 'text-white border-b-2 border-[#8B5CF6] bg-[#141724]'
                  : 'text-[#64748B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
        <div className="h-[260px] flex flex-col bg-[#0D0F16]">
          {mobileDock === 'hierarchy' && renderHierarchyPanel()}
          {mobileDock === 'inspector' && renderInspectorPanel()}
          {mobileDock === 'timeline' && renderTimelinePanel()}
        </div>
      </div>

      {/* Project Manager Modal */}
      {showProjectsModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#10121A] border border-[#2A2F42] overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#232635] flex items-center justify-between">
              <span className="text-sm font-bold text-white">Manajer Proyek NINZY3D</span>
              <button
                type="button"
                onClick={() => setShowProjectsModal(false)}
                className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Nama proyek baru..."
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  className="flex-1 bg-[#08090D] border border-[#2A2F42] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
                />
                <button
                  type="button"
                  onClick={() => handleCreateProject(true)}
                  className="px-3 py-2 rounded-lg bg-[#181B27] hover:bg-[#23283A] border border-[#2A2F42] text-xs font-semibold text-[#CBD5E1] cursor-pointer whitespace-nowrap"
                >
                  Kosong
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateProject(false)}
                  className="px-3 py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  Template
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => jsonInputRef.current?.click()}
                  className="flex-1 py-1.5 rounded-lg bg-[#181B27] hover:bg-[#23283A] border border-[#2A2F42] text-xs text-[#CBD5E1] cursor-pointer"
                >
                  Impor .ninzy3d.json
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex-1 py-1.5 rounded-lg bg-[#181B27] hover:bg-[#23283A] border border-[#2A2F42] text-xs text-[#38BDF8] cursor-pointer"
                >
                  Ekspor .ninzy3d.json
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto space-y-1.5">
                {projectSummaries.length === 0 ? (
                  <p className="text-xs text-[#64748B] text-center py-6">Belum ada proyek tersimpan.</p>
                ) : (
                  projectSummaries.map((s) => (
                    <div
                      key={s.id}
                      className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                        s.id === project.id
                          ? 'bg-[#8B5CF6]/15 border-[#8B5CF6]/60'
                          : 'bg-[#0A0B10] border-[#232635]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenProject(s.id)}
                        className="flex-1 text-left cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-white">{s.name}</div>
                        <div className="text-[10px] text-[#94A3B8]">
                          {s.nodeCount} objek · {s.trackCount} track · {s.fps} FPS · {s.durationFrames}f
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProject(s.id)}
                        className="p-1.5 text-[#F87171] hover:bg-[#2A141A] rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#10121A] border border-[#2A2F42] overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-[#232635] flex items-center justify-between">
              <span className="text-sm font-bold text-white">Ekspor Scene & Video</span>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportGlb}
                  className="py-2 rounded-lg bg-[#181B27] hover:bg-[#23283A] border border-[#2A2F42] text-white font-semibold cursor-pointer"
                >
                  Unduh Model .GLB
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="py-2 rounded-lg bg-[#181B27] hover:bg-[#23283A] border border-[#2A2F42] text-[#38BDF8] font-semibold cursor-pointer"
                >
                  Unduh .NINZY3D.JSON
                </button>
              </div>
              {/* Blender Python Export */}
              <div className="pt-3 border-t border-[#232635] space-y-2">
                <div className="font-bold text-[#FDBA74] flex items-center justify-between">
                  <span>Buka di Blender (Python .py)</span>
                  <span className="text-[10px] font-normal text-[#94A3B8]">Blender 3.6 / 4.x</span>
                </div>
                <p className="text-[11px] text-[#94A3B8] leading-snug">
                  Ekspor seluruh objek, teks 3D, material PBR, modifier, lampu, kamera, dan keyframe ke skrip <code className="text-[#CBD5E1]">bpy</code> siap jalan.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const code = generateBlenderPythonScript(project);
                      const blob = new Blob([code], { type: 'text/x-python' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_blender.py`;
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 3000);
                      notify('Skrip Blender (.py) diunduh.');
                    }}
                    className="py-2 rounded-lg bg-[#431407] hover:bg-[#7C2D12] border border-[#F97316]/60 text-[#FFEDD5] font-semibold cursor-pointer"
                  >
                    Unduh Skrip .PY
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(generateBlenderPythonScript(project));
                        notify('Skrip Blender disalin ke clipboard.');
                      } catch {
                        notify('Gagal menyalin, gunakan Unduh Skrip .PY.');
                      }
                    }}
                    className="py-2 rounded-lg bg-[#181B27] hover:bg-[#23283A] border border-[#2A2F42] text-[#CBD5E1] font-semibold cursor-pointer"
                  >
                    Salin Skrip .PY
                  </button>
                </div>
              </div>
              <div className="pt-3 border-t border-[#232635] space-y-3">
                <div className="font-bold text-white">Render Video Animasi</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] uppercase text-[#94A3B8]">Resolusi</span>
                    <select
                      value={exportRes}
                      onChange={(e) => setExportRes(e.target.value as '720p' | '1080p' | '1440p')}
                      className="w-full bg-[#08090D] border border-[#2A2F42] rounded-lg px-2 py-1.5 text-white"
                    >
                      <option value="720p">720p HD</option>
                      <option value="1080p">1080p FHD</option>
                      <option value="1440p">1440p QHD</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] uppercase text-[#94A3B8]">Frame Rate</span>
                    <select
                      value={exportFps}
                      onChange={(e) => setExportFps(Number(e.target.value) as 24 | 30 | 60)}
                      className="w-full bg-[#08090D] border border-[#2A2F42] rounded-lg px-2 py-1.5 text-white"
                    >
                      <option value={24}>24 FPS</option>
                      <option value={30}>30 FPS</option>
                      <option value={60}>60 FPS</option>
                    </select>
                  </label>
                </div>
                {exportProgress !== null && (
                  <div className="space-y-1">
                    <div className="w-full h-2 rounded-full bg-[#1C2030] overflow-hidden">
                      <div
                        className="h-full bg-[#8B5CF6] transition-all"
                        style={{ width: `${Math.round(exportProgress * 100)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-[#94A3B8]">
                      <span>{exportStatus}</span>
                      <span>{Math.round(exportProgress * 100)}%</span>
                    </div>
                  </div>
                )}
                {exportProgress === null ? (
                  <button
                    type="button"
                    onClick={handleExportVideo}
                    className="w-full py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-semibold cursor-pointer"
                  >
                    Mulai Render Video ({project.timeline.durationFrames} Frame)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => exportAbortRef.current?.abort()}
                    className="w-full py-2 rounded-lg bg-[#7F1D1D] hover:bg-[#991B1B] text-white font-semibold cursor-pointer"
                  >
                    Batalkan Render
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Camera Motion Modal */}
      {showCameraModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#10121A] border border-[#2A2F42] overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="px-4 py-3 border-b border-[#232635] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#38BDF8]" />
                <span className="text-sm font-bold text-white">Pengaturan Gerakan Kamera</span>
              </div>
              <button
                type="button"
                aria-label="Tutup opsi kamera"
                onClick={() => setShowCameraModal(false)}
                className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4 text-xs overflow-y-auto">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8] mb-2">
                  Mode Gerakan Kamera
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {CAMERA_RIG_PRESETS.map((preset) => {
                    const active = cameraRig.mode === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          updateCameraRig({ mode: preset.id });
                          notify(`Gerakan kamera: ${preset.label}`);
                        }}
                        className={`p-2 rounded-lg border text-left cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-white'
                            : 'bg-[#0A0B10] border-[#232635] text-[#CBD5E1] hover:border-[#3A405A]'
                        }`}
                      >
                        <div className="font-semibold text-[11px]">{preset.label}</div>
                        <div className="text-[10px] text-[#94A3B8] mt-0.5">{preset.shortDesc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-[#232635] space-y-3">
                <label className="block space-y-1">
                  <span className="text-[10px] uppercase text-[#94A3B8]">Fokus / Target Objek</span>
                  <select
                    value={cameraRig.targetNodeId ?? ''}
                    onChange={(e) => updateCameraRig({ targetNodeId: e.target.value || null })}
                    className="w-full bg-[#08090D] border border-[#2A2F42] rounded-lg px-2.5 py-1.5 text-white text-xs"
                  >
                    <option value="">Tengah Scene (0, 1, 0)</option>
                    {project.nodes
                      .filter((n) => n.type !== 'light_dir' && n.type !== 'light_point' && n.type !== 'camera')
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name}
                        </option>
                      ))}
                  </select>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      ['speed', 'Kecepatan', 0.2, 3.0, 0.1, (v: number) => `${v.toFixed(1)}x`],
                      ['radius', 'Jarak / Radius', 2.0, 16.0, 0.2, (v: number) => `${v.toFixed(1)}m`],
                      ['height', 'Tinggi Kamera', 0.5, 10.0, 0.2, (v: number) => `${v.toFixed(1)}m`],
                      ['shake', 'Getaran Handheld', 0, 1, 0.05, (v: number) => `${Math.round(v * 100)}%`],
                      ['fov', 'FOV Lensa', 25, 85, 1, (v: number) => `${Math.round(v)}°`],
                    ] as const
                  ).map(([key, label, min, max, step, fmt]) => (
                    <label key={key} className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-[#CBD5E1]">
                        <span>{label}</span>
                        <span className="font-mono text-[#38BDF8]">{fmt(cameraRig[key])}</span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={cameraRig[key]}
                        onChange={(e) => updateCameraRig({ [key]: parseFloat(e.target.value) })}
                        className="w-full accent-[#8B5CF6]"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    updateCameraRig(DEFAULT_CAMERA_RIG);
                    viewportRef.current?.resetCamera();
                    notify('Kamera dikembalikan ke default.');
                  }}
                  className="px-3 py-2 rounded-lg bg-[#181B27] hover:bg-[#23283A] border border-[#2A2F42] text-[#CBD5E1] font-semibold cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCameraModal(false);
                    if (cameraRig.mode === 'free') {
                      updateCameraRig({ mode: 'orbit' });
                    }
                    setIsPlaying(true);
                  }}
                  className="flex-1 py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Putar Preview Gerakan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
