import React, { useMemo, useRef, useState } from 'react';
import {
  Box,
  Camera,
  Circle,
  Copy,
  Crosshair,
  Cylinder,
  Diamond,
  Eye,
  EyeOff,
  FolderOpen,
  Layers,
  Lock,
  Pause,
  Play,
  Redo2,
  Save,
  Square,
  Sun,
  Trash2,
  Triangle,
  Type,
  Undo2,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  BLENDER_MATERIAL_PRESETS,
  COLLECTION_OPTIONS,
  FCURVE_PRESETS,
  FOCAL_LENGTH_PRESETS,
  SCATTER_SHAPES,
  buildFCurveSvgPath,
  focalLengthToFovDeg,
  type NinzyScatterShape,
} from '../../ninzy/domain/blenderFeatures';
import { CAMERA_RIG_PRESETS, DEFAULT_CAMERA_RIG } from '../../ninzy/domain/cameraRig';
import type { NinzyCommand } from '../../ninzy/domain/commands';
import { evaluateEasing, evaluateSceneAtFrame } from '../../ninzy/domain/animationEngine';
import {
  DEFAULT_TEXT3D_PROPS,
  TEXT3D_ANIM_MODES,
  TEXT3D_MATERIAL_PRESETS,
  TEXT3D_SHATTER_STYLES,
} from '../../ninzy/domain/textShatter';
import {
  createNode,
  type NinzyCameraRigMode,
  type NinzyCameraRigSettings,
  type NinzyEasing,
  type NinzyModifiers,
  type NinzyNodeType,
  type NinzyProject,
  type NinzySceneNode,
  type NinzyText3DProps,
  type NinzyTrackProperty,
} from '../../ninzy/domain/types';

export interface NinzyObjectsPanelProps {
  project: NinzyProject;
  currentFrame: number;
  isPlaying: boolean;
  selectedIds: string[];
  canUndo: boolean;
  canRedo: boolean;
  onDispatch: (cmd: NinzyCommand) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSelect: (nodeId: string | null, additive?: boolean) => void;
  onFrameChange: (frame: number) => void;
  onTogglePlay: () => void;
  onSaveProject: () => void;
  onNewStarter: () => void;
  onNewEmpty: () => void;
  onImportJsonFile: (file: File) => void;
  onImportGlbFile: (file: File) => void;
  onUpdateCameraRig: (partial: Partial<NinzyCameraRigSettings>) => void;
  onUpdateDuration: (durationFrames: number) => void;
  onUpdateFps: (fps: 24 | 30 | 60) => void;
  onResetCamera: () => void;
}

const DEFAULT_MODIFIERS: NinzyModifiers = {
  mirrorX: false,
  mirrorY: false,
  mirrorZ: false,
  arrayCount: 1,
  arrayOffsetX: 1.45,
  arrayOffsetY: 0,
  arrayOffsetZ: 0,
  wireframeOverlay: false,
  smoothShading: true,
  waveDisplace: 0,
  twist: 0,
  bend: 0,
  taper: 0,
  bevel: 0,
  scatterCount: 0,
  scatterShape: 'octa',
  scatterRadius: 1.6,
  scatterScale: 1.0,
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

const PROP_LABELS: Record<NinzyTrackProperty, string> = {
  position: 'POS',
  rotation: 'ROT',
  scale: 'SCL',
  color: 'COL',
  opacity: 'OP',
  emissiveIntensity: 'EMI',
  fov: 'FOV',
};

function orderNodes(nodes: NinzySceneNode[]): Array<{ node: NinzySceneNode; depth: number }> {
  const byParent = new Map<string | null, NinzySceneNode[]>();
  for (const n of nodes) {
    const key = n.parentId && nodes.some((x) => x.id === n.parentId) ? n.parentId : null;
    const list = byParent.get(key) ?? [];
    list.push(n);
    byParent.set(key, list);
  }
  const out: Array<{ node: NinzySceneNode; depth: number }> = [];
  const walk = (pid: string | null, depth: number) => {
    for (const k of byParent.get(pid) ?? []) {
      out.push({ node: k, depth });
      walk(k.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export const NinzyObjectsPanel: React.FC<NinzyObjectsPanelProps> = ({
  project,
  currentFrame,
  isPlaying,
  selectedIds,
  canUndo,
  canRedo,
  onDispatch,
  onUndo,
  onRedo,
  onSelect,
  onFrameChange,
  onTogglePlay,
  onSaveProject,
  onNewStarter,
  onNewEmpty,
  onImportJsonFile,
  onImportGlbFile,
  onUpdateCameraRig,
  onUpdateDuration,
  onUpdateFps,
  onResetCamera,
}) => {
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const glbInputRef = useRef<HTMLInputElement>(null);
  const [collectionFilter, setCollectionFilter] = useState<string>('Semua');
  const [selectedKf, setSelectedKf] = useState<{ trackId: string; keyframeId: string } | null>(null);
  const [activeEasing, setActiveEasing] = useState<NinzyEasing>('easeInOut');

  const tree = useMemo(() => orderNodes(project.nodes), [project.nodes]);
  const filteredTree = useMemo(() => {
    if (collectionFilter === 'Semua') return tree;
    return tree.filter(({ node }) => (node.collection || 'Utama') === collectionFilter);
  }, [tree, collectionFilter]);

  const selectedNode = useMemo(
    () => project.nodes.find((n) => n.id === selectedIds[0]) ?? null,
    [project.nodes, selectedIds]
  );
  const evaluated = useMemo(
    () => evaluateSceneAtFrame(project, currentFrame),
    [project, currentFrame]
  );
  const evalSel = selectedNode ? evaluated.nodes[selectedNode.id] : null;
  const activeTransform = evalSel?.transform ?? selectedNode?.transform ?? null;
  const cameraRig = project.cameraRig ?? DEFAULT_CAMERA_RIG;
  const activeFocalMm = cameraRig.focalLengthMm ?? 35;
  const mods: NinzyModifiers = { ...DEFAULT_MODIFIERS, ...(selectedNode?.modifiers ?? {}) };
  const isMeshPrimitive =
    selectedNode &&
    selectedNode.type !== 'light_dir' &&
    selectedNode.type !== 'light_point' &&
    selectedNode.type !== 'camera' &&
    selectedNode.type !== 'group' &&
    selectedNode.type !== 'text3d' &&
    selectedNode.type !== 'glb';

  const fcurvePath = useMemo(
    () => buildFCurveSvgPath(activeEasing, evaluateEasing),
    [activeEasing]
  );

  const handleApplyEasing = (easing: NinzyEasing) => {
    setActiveEasing(easing);
    if (selectedKf) {
      onDispatch({
        type: 'SET_KEYFRAME_EASING',
        trackId: selectedKf.trackId,
        keyframeId: selectedKf.keyframeId,
        easing,
      });
      return;
    }
    if (selectedNode) {
      for (const tr of project.tracks) {
        if (tr.nodeId !== selectedNode.id) continue;
        for (const kf of tr.keyframes) {
          onDispatch({
            type: 'SET_KEYFRAME_EASING',
            trackId: tr.id,
            keyframeId: kf.id,
            easing,
          });
        }
      }
    }
  };

  const handleAdd = (type: NinzyNodeType) => {
    const offsetX = ((project.nodes.length % 5) - 2) * 0.9;
    const node = createNode(type, {
      collection: type === 'group' || type === 'camera' || type === 'light_point' ? 'Rig' : 'Utama',
    });
    node.transform.position.x = Number(offsetX.toFixed(2));
    if (type === 'text3d') {
      node.transform.position.x = 0;
      node.transform.position.y = 1.55;
      node.transform.position.z = -0.9;
      node.transform.scale = { x: 0.42, y: 0.42, z: 0.42 };
    }
    if (type === 'group') {
      node.name = `Empty Rig ${project.nodes.filter((n) => n.type === 'group').length + 1}`;
      node.transform.position = { x: 0, y: 0.6, z: 0 };
    }
    onDispatch({ type: 'ADD_NODE', node });
    onSelect(node.id, false);
  };

  const addKeyframe = (prop: 'position' | 'rotation' | 'scale') => {
    if (!selectedNode || !activeTransform) return;
    onDispatch({
      type: 'UPSERT_KEYFRAME',
      nodeId: selectedNode.id,
      property: prop,
      frame: Math.round(currentFrame),
      value: { ...activeTransform[prop] },
      easing: activeEasing,
    });
  };

  const updateMod = (partial: Partial<NinzyModifiers>) => {
    if (!selectedNode) return;
    onDispatch({
      type: 'SET_MODIFIERS',
      nodeId: selectedNode.id,
      modifiers: { ...mods, ...partial },
    });
  };

  const updateText3D = (partial: Partial<NinzyText3DProps>) => {
    if (!selectedNode) return;
    onDispatch({
      type: 'SET_TEXT3D',
      nodeId: selectedNode.id,
      text3d: { ...(selectedNode.text3d ?? DEFAULT_TEXT3D_PROPS), ...partial },
    });
  };

  const updateVec = (
    prop: 'position' | 'rotation' | 'scale',
    axis: 'x' | 'y' | 'z',
    val: number
  ) => {
    if (!selectedNode || !activeTransform || Number.isNaN(val)) return;
    const nextVec = { ...activeTransform[prop], [axis]: val };
    onDispatch({
      type: 'SET_TRANSFORM',
      nodeId: selectedNode.id,
      transform: { [prop]: nextVec },
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,.ninzy3d.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportJsonFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={glbInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportGlbFile(f);
          e.target.value = '';
        }}
      />

      {/* Quick Create Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0D0F14] border border-[#1E222D] rounded-xl p-2">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] px-1">
            Tambah:
          </span>
          <button
            type="button"
            onClick={() => handleAdd('text3d')}
            className="px-2 py-1 rounded-lg bg-[#2E1065] hover:bg-[#4C1D95] border border-[#A855F7]/70 text-[11px] font-semibold text-[#F3E8FF] flex items-center gap-1 cursor-pointer"
          >
            <Type className="w-3 h-3" /> + Teks 3D
          </button>
          <button
            type="button"
            onClick={() => handleAdd('group')}
            className="px-2 py-1 rounded-lg bg-[#2C220D] hover:bg-[#3F3112] border border-[#F59E0B]/60 text-[11px] font-semibold text-[#FDE68A] flex items-center gap-1 cursor-pointer"
          >
            <Crosshair className="w-3 h-3" /> + Empty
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
              onClick={() => handleAdd(type)}
              className="px-2 py-1 rounded-lg bg-[#141722] hover:bg-[#22273A] border border-[#252934] text-[11px] text-[#CBD5E1] cursor-pointer"
            >
              + {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => glbInputRef.current?.click()}
            className="px-2 py-1 rounded-lg bg-[#0C2538] hover:bg-[#10334D] border border-[#38BDF8]/50 text-[11px] font-semibold text-[#7DD3FC] flex items-center gap-1 cursor-pointer"
          >
            <Upload className="w-3 h-3" /> Impor .GLB
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo"
            className="p-1.5 rounded-lg bg-[#141722] border border-[#252934] text-[#CBD5E1] disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo"
            className="p-1.5 rounded-lg bg-[#141722] border border-[#252934] text-[#CBD5E1] disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onSaveProject}
            className="px-2 py-1 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/50 text-[11px] font-semibold text-[#6EE7B7] flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3 h-3" /> Simpan
          </button>
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="px-2 py-1 rounded-lg bg-[#141722] hover:bg-[#22273A] border border-[#252934] text-[11px] text-[#CBD5E1] flex items-center gap-1 cursor-pointer"
          >
            <FolderOpen className="w-3 h-3" /> Impor
          </button>
          <button
            type="button"
            onClick={onNewStarter}
            className="px-2 py-1 rounded-lg bg-[#141722] hover:bg-[#22273A] border border-[#252934] text-[11px] text-[#CBD5E1] cursor-pointer"
          >
            Demo
          </button>
          <button
            type="button"
            onClick={onNewEmpty}
            className="px-2 py-1 rounded-lg bg-[#141722] hover:bg-[#22273A] border border-[#252934] text-[11px] text-[#94A3B8] cursor-pointer"
          >
            Kosong
          </button>
        </div>
      </div>

      {/* 3 Balanced Columns: Hierarchy | Inspector | Blender Modifiers & Camera Rig */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Column 1: Hierarki Scene */}
        <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#F1F5F9]">
              Hierarki Scene ({project.nodes.length})
            </span>
            {selectedNode && (
              <button
                type="button"
                onClick={() => onSelect(null)}
                className="text-[10px] text-[#94A3B8] hover:text-white cursor-pointer"
              >
                Lepas Pilih
              </button>
            )}
          </div>

          {/* Outliner Collection Filter */}
          <div className="flex flex-wrap gap-1">
            {['Semua', ...COLLECTION_OPTIONS].map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setCollectionFilter(col)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer border ${
                  collectionFilter === col
                    ? 'bg-[#38BDF8] border-[#38BDF8] text-[#061018]'
                    : 'bg-[#141722] border-[#252934] text-[#94A3B8] hover:text-white'
                }`}
              >
                {col}
              </button>
            ))}
          </div>

          <div className="max-h-[280px] lg:max-h-[380px] overflow-y-auto flex flex-col gap-1 pr-1">
            {filteredTree.length === 0 ? (
              <div className="text-[11px] text-[#64748B] py-6 text-center">
                Tidak ada objek di koleksi <b>{collectionFilter}</b>.
              </div>
            ) : (
              filteredTree.map(({ node, depth }) => {
                const Icon = NODE_ICONS[node.type] ?? Box;
                const active = selectedIds.includes(node.id);
                const colLabel = node.collection || 'Utama';
                return (
                  <div
                    key={node.id}
                    style={{ paddingLeft: `${8 + depth * 14}px` }}
                    onClick={() => onSelect(node.id, false)}
                    className={`flex items-center justify-between gap-1.5 pr-1.5 py-1.5 rounded-lg text-[11px] cursor-pointer border transition-colors ${
                      active
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/70 text-white'
                        : 'bg-[#12151E] border-transparent text-[#CBD5E1] hover:border-[#2A2F42]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          node.type === 'group' ? 'text-[#F59E0B]' : 'text-[#A855F7]'
                        }`}
                      />
                      <span className="truncate">{node.name}</span>
                      {colLabel !== 'Utama' && (
                        <span className="text-[9px] px-1 rounded bg-[#1E222D] text-[#94A3B8] shrink-0">
                          {colLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDispatch({ type: 'SET_VISIBILITY', nodeId: node.id, visible: !node.visible });
                        }}
                        className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
                        title="Tampilkan / Sembunyikan"
                      >
                        {node.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 opacity-50" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDispatch({ type: 'SET_LOCKED', nodeId: node.id, locked: !node.locked });
                        }}
                        className="p-1 text-[#94A3B8] hover:text-white cursor-pointer"
                        title="Kunci Objek"
                      >
                        {node.locked ? <Lock className="w-3 h-3 text-[#F59E0B]" /> : <Unlock className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {selectedNode && (
            <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-[#1E222D]">
              <button
                type="button"
                onClick={() => onDispatch({ type: 'DUPLICATE_NODE', nodeId: selectedNode.id })}
                className="py-1.5 rounded-lg bg-[#141722] hover:bg-[#22273A] border border-[#252934] text-[11px] font-semibold text-[#E2E8F0] flex items-center justify-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" /> Duplikat
              </button>
              <button
                type="button"
                onClick={() => {
                  onDispatch({ type: 'DELETE_NODES', nodeIds: [selectedNode.id] });
                  onSelect(null);
                }}
                className="py-1.5 rounded-lg bg-[#3B1219] hover:bg-[#521A24] border border-[#F43F5E]/40 text-[11px] font-semibold text-[#FDA4AF] flex items-center justify-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Hapus
              </button>
            </div>
          )}
        </div>

        {/* Column 2: Inspektor Properti */}
        <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#F1F5F9]">Inspektor Properti</span>
            {selectedNode && (
              <span className="text-[10px] font-mono uppercase text-[#38BDF8]">
                {selectedNode.type}
              </span>
            )}
          </div>

          {!selectedNode || !activeTransform ? (
            <div className="text-[11px] text-[#64748B] py-8 text-center">
              Pilih objek di Hierarki atau klik langsung di viewport 3D untuk mengedit transform, material, atau teks 3D.
            </div>
          ) : (
            <div className="flex flex-col gap-2 text-[11px] max-h-[360px] lg:max-h-none overflow-y-auto lg:overflow-visible pr-1">
              <label className="flex flex-col gap-1">
                <span className="text-[#94A3B8]">Nama Objek</span>
                <input
                  type="text"
                  value={selectedNode.name}
                  onChange={(e) =>
                    onDispatch({ type: 'RENAME_NODE', nodeId: selectedNode.id, name: e.target.value })
                  }
                  className="px-2 py-1 rounded-lg bg-[#141722] border border-[#252934] text-white text-xs"
                />
              </label>

              {/* Collection & Parent Rig Controls */}
              <div className="grid grid-cols-2 gap-1.5">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] text-[#94A3B8]">Koleksi</span>
                  <select
                    aria-label="Koleksi objek"
                    value={selectedNode.collection || 'Utama'}
                    onChange={(e) =>
                      onDispatch({
                        type: 'SET_COLLECTION',
                        nodeId: selectedNode.id,
                        collection: e.target.value,
                      })
                    }
                    className="px-1.5 py-1 rounded bg-[#141722] border border-[#252934] text-white text-[10px]"
                  >
                    {COLLECTION_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[10px] text-[#94A3B8]">Induk (Rig)</span>
                  <select
                    aria-label="Induk rig objek"
                    value={selectedNode.parentId || ''}
                    onChange={(e) =>
                      onDispatch({
                        type: 'REPARENT_NODE',
                        nodeId: selectedNode.id,
                        parentId: e.target.value || null,
                      })
                    }
                    className="px-1.5 py-1 rounded bg-[#141722] border border-[#252934] text-white text-[10px]"
                  >
                    <option value="">(Root)</option>
                    {project.nodes
                      .filter((n) => n.id !== selectedNode.id)
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.type === 'group' ? '⊕ ' : ''}
                          {n.name}
                        </option>
                      ))}
                  </select>
                </label>
              </div>

              {/* Transform X/Y/Z */}
              {(['position', 'rotation', 'scale'] as const).map((prop) => (
                <div key={prop} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[#CBD5E1] capitalize">
                      {prop === 'position' ? 'Posisi' : prop === 'rotation' ? 'Rotasi (°)' : 'Skala'}
                    </span>
                    <button
                      type="button"
                      onClick={() => addKeyframe(prop)}
                      className="text-[10px] font-semibold text-[#A855F7] hover:text-[#D8B4FE] flex items-center gap-0.5 cursor-pointer"
                    >
                      <Diamond className="w-2.5 h-2.5" /> Key
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <label key={axis} className="flex items-center gap-1 bg-[#141722] border border-[#252934] rounded px-1.5 py-0.5">
                        <span className="text-[9px] font-bold uppercase text-[#64748B]">{axis}</span>
                        <input
                          type="number"
                          step={prop === 'rotation' ? 5 : 0.1}
                          value={Number(activeTransform[prop][axis].toFixed(2))}
                          onChange={(e) => updateVec(prop, axis, Number(e.target.value))}
                          className="w-full bg-transparent text-white text-[11px] font-mono focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}

              {/* Text 3D Extrude + Shatter Controls */}
              {selectedNode.type === 'text3d' && selectedNode.text3d && (
                <div className="pt-2 border-t border-[#1E222D] flex flex-col gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#C084FC]">
                    Teks 3D Extrude &amp; Pecah
                  </span>
                  <input
                    type="text"
                    maxLength={14}
                    value={selectedNode.text3d.text}
                    onChange={(e) => updateText3D({ text: e.target.value.toUpperCase() })}
                    placeholder="TEKS 3D"
                    className="px-2 py-1 rounded-lg bg-[#141722] border border-[#A855F7]/50 text-white font-bold text-xs tracking-wider"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Material Teks 3D"
                      value={selectedNode.text3d.materialPreset}
                      onChange={(e) =>
                        updateText3D({
                          materialPreset: e.target.value as NinzyText3DProps['materialPreset'],
                        })
                      }
                      className="px-1.5 py-1 rounded bg-[#141722] border border-[#252934] text-white text-[10px]"
                    >
                      {TEXT3D_MATERIAL_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Gaya Pecah Teks 3D"
                      value={selectedNode.text3d.shatterStyle}
                      onChange={(e) =>
                        updateText3D({
                          shatterStyle: e.target.value as NinzyText3DProps['shatterStyle'],
                        })
                      }
                      className="px-1.5 py-1 rounded bg-[#141722] border border-[#252934] text-white text-[10px]"
                    >
                      {TEXT3D_SHATTER_STYLES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <select
                    aria-label="Mode Animasi Teks 3D"
                    value={selectedNode.text3d.animMode}
                    onChange={(e) =>
                      updateText3D({
                        animMode: e.target.value as NinzyText3DProps['animMode'],
                      })
                    }
                    className="px-1.5 py-1 rounded bg-[#141722] border border-[#252934] text-white text-[10px]"
                  >
                    {TEXT3D_ANIM_MODES.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  {selectedNode.text3d.animMode === 'manual' && (
                    <label className="flex flex-col gap-0.5">
                      <div className="flex justify-between">
                        <span className="text-[#94A3B8]">Pecah Manual</span>
                        <span className="font-mono">{Math.round(selectedNode.text3d.shatterAmount * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.02}
                        value={selectedNode.text3d.shatterAmount}
                        onChange={(e) => updateText3D({ shatterAmount: Number(e.target.value) })}
                        className="w-full accent-[#A855F7]"
                      />
                    </label>
                  )}
                </div>
              )}

              {/* Standard PBR Material Controls + Blender Material Presets */}
              {isMeshPrimitive && (
                <div className="pt-2 border-t border-[#1E222D] flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[#CBD5E1] font-semibold">Preset Material</span>
                    <input
                      type="color"
                      value={selectedNode.material.color}
                      onChange={(e) =>
                        onDispatch({
                          type: 'SET_MATERIAL',
                          nodeId: selectedNode.id,
                          material: { color: e.target.value },
                        })
                      }
                      className="w-7 h-5 rounded cursor-pointer bg-transparent"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {BLENDER_MATERIAL_PRESETS.map((preset) => {
                      const active = selectedNode.material.preset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() =>
                            onDispatch({
                              type: 'SET_MATERIAL',
                              nodeId: selectedNode.id,
                              material: {
                                preset: preset.id,
                                color: preset.color,
                                metalness: preset.metalness,
                                roughness: preset.roughness,
                                emissive: preset.emissive,
                                emissiveIntensity: preset.emissiveIntensity,
                                opacity: preset.opacity,
                                isToon: Boolean(preset.isToon),
                                toonOutline: Boolean(preset.isToon),
                              },
                            })
                          }
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer border ${
                            active
                              ? 'bg-[#8B5CF6] border-[#A855F7] text-white'
                              : 'bg-[#141722] border-[#252934] text-[#CBD5E1] hover:text-white'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[#94A3B8] text-[10px]">
                        Metalik {selectedNode.material.metalness.toFixed(2)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={selectedNode.material.metalness}
                        onChange={(e) =>
                          onDispatch({
                            type: 'SET_MATERIAL',
                            nodeId: selectedNode.id,
                            material: { metalness: Number(e.target.value) },
                          })
                        }
                        className="w-full accent-[#8B5CF6]"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[#94A3B8] text-[10px]">
                        Kasar {selectedNode.material.roughness.toFixed(2)}
                      </span>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={selectedNode.material.roughness}
                        onChange={(e) =>
                          onDispatch({
                            type: 'SET_MATERIAL',
                            nodeId: selectedNode.id,
                            material: { roughness: Number(e.target.value) },
                          })
                        }
                        className="w-full accent-[#8B5CF6]"
                      />
                    </label>
                  </div>
                  <label className="flex items-center gap-1.5 text-[10px] text-[#CBD5E1] cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedNode.material.toonOutline || selectedNode.material.isToon)}
                      onChange={(e) =>
                        onDispatch({
                          type: 'SET_MATERIAL',
                          nodeId: selectedNode.id,
                          material: { toonOutline: e.target.checked, isToon: e.target.checked },
                        })
                      }
                      className="accent-[#A855F7]"
                    />
                    Outline Anime (Cel)
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Column 3: Blender Modifiers & 9 Camera Rig Presets */}
        <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-3 flex flex-col gap-3">
          {/* Blender Modifier Stack */}
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#F59E0B]">
              Modifier (Blender)
            </span>
            {!isMeshPrimitive ? (
              <p className="text-[11px] text-[#64748B]">
                Pilih objek primitif (Kubus, Bola, Torus, dsb.) untuk mengaktifkan Mirror, Array, Wave, Edge Cage, dan Smooth.
              </p>
            ) : (
              <div className="flex flex-col gap-2 text-[11px] max-h-[360px] lg:max-h-none overflow-y-auto lg:overflow-visible pr-1">
                <div className="flex items-center justify-between">
                  <span className="text-[#CBD5E1]">Mirror</span>
                  <div className="flex items-center gap-1">
                    {(['mirrorX', 'mirrorY', 'mirrorZ'] as const).map((k, idx) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => updateMod({ [k]: !mods[k] })}
                        className={`w-7 py-0.5 rounded font-bold cursor-pointer border ${
                          mods[k]
                            ? 'bg-[#F59E0B] border-[#F59E0B] text-[#090A0D]'
                            : 'bg-[#141722] border-[#252934] text-[#94A3B8]'
                        }`}
                      >
                        {['X', 'Y', 'Z'][idx]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Simple Deform: Twist / Bend / Taper + Bevel */}
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#CBD5E1]">Twist</span>
                      <span className="font-mono text-[#F59E0B]">{Math.round(mods.twist ?? 0)}°</span>
                    </div>
                    <input
                      type="range"
                      min={-360}
                      max={360}
                      step={5}
                      value={mods.twist ?? 0}
                      onChange={(e) => updateMod({ twist: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#CBD5E1]">Bend</span>
                      <span className="font-mono text-[#F59E0B]">{Math.round(mods.bend ?? 0)}°</span>
                    </div>
                    <input
                      type="range"
                      min={-120}
                      max={120}
                      step={5}
                      value={mods.bend ?? 0}
                      onChange={(e) => updateMod({ bend: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#CBD5E1]">Taper</span>
                      <span className="font-mono text-[#F59E0B]">{(mods.taper ?? 0).toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={-0.8}
                      max={0.8}
                      step={0.05}
                      value={mods.taper ?? 0}
                      onChange={(e) => updateMod({ taper: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#CBD5E1]">Bevel</span>
                      <span className="font-mono text-[#38BDF8]">{(mods.bevel ?? 0).toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.32}
                      step={0.02}
                      disabled={selectedNode.type !== 'cube'}
                      value={mods.bevel ?? 0}
                      onChange={(e) => updateMod({ bevel: Number(e.target.value) })}
                      className="w-full accent-[#38BDF8] disabled:opacity-35"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#CBD5E1]">Array</span>
                      <span className="font-mono text-[#38BDF8]">{mods.arrayCount}x</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={6}
                      step={1}
                      value={mods.arrayCount}
                      onChange={(e) => updateMod({ arrayCount: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B]"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#CBD5E1]">Wave</span>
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
                      onChange={(e) => updateMod({ waveDisplace: Number(e.target.value) })}
                      className="w-full accent-[#F59E0B]"
                    />
                  </label>
                </div>

                {/* Geometry Scatter / InstancedMesh */}
                <div className="pt-1.5 border-t border-[#1E222D] flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold uppercase tracking-wider text-[#A855F7]">
                      Geometry Scatter
                    </span>
                    <span className="font-mono text-[#E9D5FF]">{mods.scatterCount ?? 0} pcs</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={120}
                    step={4}
                    value={mods.scatterCount ?? 0}
                    onChange={(e) => updateMod({ scatterCount: Number(e.target.value) })}
                    className="w-full accent-[#A855F7]"
                  />
                  {(mods.scatterCount ?? 0) > 0 && (
                    <>
                      <div className="flex flex-wrap gap-1">
                        {SCATTER_SHAPES.map((sh) => (
                          <button
                            key={sh.id}
                            type="button"
                            onClick={() => updateMod({ scatterShape: sh.id as NinzyScatterShape })}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer border ${
                              (mods.scatterShape || 'octa') === sh.id
                                ? 'bg-[#A855F7] border-[#A855F7] text-white'
                                : 'bg-[#141722] border-[#252934] text-[#94A3B8]'
                            }`}
                          >
                            {sh.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[10px]">
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[#94A3B8]">Radius {(mods.scatterRadius ?? 1.6).toFixed(1)}</span>
                          <input
                            type="range"
                            min={0.8}
                            max={4.5}
                            step={0.2}
                            value={mods.scatterRadius ?? 1.6}
                            onChange={(e) => updateMod({ scatterRadius: Number(e.target.value) })}
                            className="w-full accent-[#A855F7]"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-[#94A3B8]">Skala {(mods.scatterScale ?? 1.0).toFixed(1)}</span>
                          <input
                            type="range"
                            min={0.3}
                            max={2.0}
                            step={0.1}
                            value={mods.scatterScale ?? 1.0}
                            onChange={(e) => updateMod({ scatterScale: Number(e.target.value) })}
                            className="w-full accent-[#A855F7]"
                          />
                        </label>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-4 pt-1">
                  <label className="flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mods.wireframeOverlay}
                      onChange={(e) => updateMod({ wireframeOverlay: e.target.checked })}
                      className="accent-[#F59E0B]"
                    />
                    Edge Cage
                  </label>
                  <label className="flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mods.smoothShading}
                      onChange={(e) => updateMod({ smoothShading: e.target.checked })}
                      className="accent-[#F59E0B]"
                    />
                    Smooth
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* 9 Opsi Kamera Rig Presets + Lens Focal Length & DoF */}
          <div className="pt-2.5 border-t border-[#1E222D] flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#38BDF8]">
                Kamera &amp; Lensa ({activeFocalMm}mm)
              </span>
              <button
                type="button"
                onClick={() => {
                  onUpdateCameraRig({ ...DEFAULT_CAMERA_RIG, focalLengthMm: 35, dofEnabled: false });
                  onResetCamera();
                }}
                className="text-[10px] text-[#94A3B8] hover:text-white cursor-pointer"
              >
                Reset
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {FOCAL_LENGTH_PRESETS.map((lens) => (
                <button
                  key={lens.mm}
                  type="button"
                  onClick={() =>
                    onUpdateCameraRig({
                      focalLengthMm: lens.mm,
                      fov: focalLengthToFovDeg(lens.mm),
                    })
                  }
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono cursor-pointer border ${
                    activeFocalMm === lens.mm
                      ? 'bg-[#38BDF8] border-[#38BDF8] text-[#061018] font-bold'
                      : 'bg-[#141722] border-[#252934] text-[#CBD5E1] hover:text-white'
                  }`}
                >
                  {lens.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <label className="flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={Boolean(cameraRig.dofEnabled)}
                  onChange={(e) =>
                    onUpdateCameraRig({
                      dofEnabled: e.target.checked,
                      dofBlur: cameraRig.dofBlur ?? 0.45,
                    })
                  }
                  className="accent-[#38BDF8]"
                />
                DoF Bokeh
              </label>
              {cameraRig.dofEnabled && (
                <input
                  type="range"
                  aria-label="Intensitas Bokeh DoF"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={cameraRig.dofBlur ?? 0.45}
                  onChange={(e) => onUpdateCameraRig({ dofBlur: Number(e.target.value) })}
                  className="w-full accent-[#38BDF8]"
                />
              )}
            </div>
            <select
              aria-label="Gerakan kamera NINZY"
              value={cameraRig.mode}
              onChange={(e) => onUpdateCameraRig({ mode: e.target.value as NinzyCameraRigMode })}
              className="px-2 py-1.5 rounded-lg bg-[#141722] border border-[#252934] text-white text-[11px]"
            >
              {CAMERA_RIG_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            {cameraRig.mode !== 'free' && (
              <div className="grid grid-cols-2 gap-2 text-[10px]">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[#94A3B8]">Kecepatan {cameraRig.speed.toFixed(1)}×</span>
                  <input
                    type="range"
                    min={0.2}
                    max={3}
                    step={0.1}
                    value={cameraRig.speed}
                    onChange={(e) => onUpdateCameraRig({ speed: Number(e.target.value) })}
                    className="w-full accent-[#38BDF8]"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[#94A3B8]">Radius {cameraRig.radius.toFixed(1)}</span>
                  <input
                    type="range"
                    min={2.5}
                    max={14}
                    step={0.5}
                    value={cameraRig.radius}
                    onChange={(e) => onUpdateCameraRig({ radius: Number(e.target.value) })}
                    className="w-full accent-[#38BDF8]"
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Object Keyframe Timeline */}
      <div className="bg-[#0D0F14] border border-[#1E222D] rounded-xl p-2.5 flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePlay}
              className="px-2.5 py-1 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              {isPlaying ? 'Jeda' : 'Putar'}
            </button>
            <span className="px-2 py-1 rounded bg-[#141722] border border-[#252934] font-mono text-[11px] text-[#E2E8F0]">
              F {Math.round(currentFrame)}/{project.timeline.durationFrames}
            </span>
            <button
              type="button"
              disabled={!selectedNode}
              onClick={() => addKeyframe('position')}
              className="px-2 py-1 rounded bg-[#141722] border border-[#A855F7]/50 text-[#D8B4FE] text-[10px] font-semibold disabled:opacity-40 cursor-pointer"
            >
              + Pos Key
            </button>
            <button
              type="button"
              disabled={!selectedNode}
              onClick={() => addKeyframe('rotation')}
              className="px-2 py-1 rounded bg-[#141722] border border-[#38BDF8]/50 text-[#7DD3FC] text-[10px] font-semibold disabled:opacity-40 cursor-pointer"
            >
              + Rot Key
            </button>
          </div>
          <div className="flex items-center gap-2 text-[10px]">
            <select
              aria-label="FPS Timeline"
              value={project.timeline.fps}
              onChange={(e) => onUpdateFps(Number(e.target.value) as 24 | 30 | 60)}
              className="px-1.5 py-1 rounded bg-[#141722] border border-[#252934] text-white"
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
              onChange={(e) => onUpdateDuration(Math.max(30, Math.min(600, Number(e.target.value) || 120)))}
              aria-label="Total frame"
              className="w-14 px-1.5 py-1 rounded bg-[#141722] border border-[#252934] text-white font-mono"
            />
          </div>
        </div>

        <input
          type="range"
          min={0}
          max={project.timeline.durationFrames}
          step={1}
          value={Math.round(currentFrame)}
          onChange={(e) => onFrameChange(Number(e.target.value))}
          className="w-full accent-[#8B5CF6]"
        />

        {project.tracks.length > 0 && (
          <div className="flex flex-wrap gap-1.5 max-h-[60px] overflow-y-auto">
            {project.tracks.map((tr) => {
              const owner = project.nodes.find((n) => n.id === tr.nodeId);
              return (
                <div
                  key={tr.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#141722] border border-[#252934] text-[10px] text-[#CBD5E1]"
                >
                  <span className="truncate max-w-[90px]">{owner?.name ?? 'Objek'}</span>
                  <span className="text-[#38BDF8] font-mono">{PROP_LABELS[tr.property]}</span>
                  {tr.keyframes.map((kf) => {
                    const isSelKf = selectedKf?.trackId === tr.id && selectedKf?.keyframeId === kf.id;
                    return (
                      <button
                        key={kf.id}
                        type="button"
                        title={`Frame ${kf.frame} · ${kf.easing} (Shift+Klik hapus)`}
                        onClick={(e) => {
                          if (e.shiftKey) {
                            onDispatch({ type: 'DELETE_KEYFRAME', trackId: tr.id, keyframeId: kf.id });
                            if (isSelKf) setSelectedKf(null);
                          } else {
                            setSelectedKf({ trackId: tr.id, keyframeId: kf.id });
                            setActiveEasing(kf.easing);
                            onFrameChange(kf.frame);
                          }
                        }}
                        className={`px-1 rounded cursor-pointer font-mono border ${
                          isSelKf
                            ? 'bg-[#F59E0B] border-[#F59E0B] text-[#090A0D] font-bold'
                            : 'bg-[#8B5CF6]/25 border-transparent text-[#E9D5FF] hover:bg-[#8B5CF6]'
                        }`}
                      >
                        {kf.frame}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}

        {/* Graph Editor / F-Curve Visualizer */}
        <div className="pt-2 border-t border-[#1E222D] flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <svg
              width={120}
              height={56}
              viewBox="0 0 120 56"
              aria-label="Graph Editor F-Curve"
              className="rounded-lg bg-[#090A0D] border border-[#252934] shrink-0"
            >
              <line x1={8} y1={48} x2={112} y2={48} stroke="#1E222D" strokeWidth={1} />
              <line x1={8} y1={8} x2={112} y2={8} stroke="#1E222D" strokeWidth={1} strokeDasharray="3 3" />
              <line x1={8} y1={28} x2={112} y2={28} stroke="#1E222D" strokeWidth={1} />
              <path d={fcurvePath} fill="none" stroke="#A855F7" strokeWidth={2.2} strokeLinecap="round" />
              <circle cx={8} cy={48} r={2.5} fill="#38BDF8" />
              <circle cx={112} cy={8} r={2.5} fill="#F59E0B" />
            </svg>
            <div className="flex flex-col text-[10px]">
              <span className="font-bold uppercase tracking-wider text-[#C084FC]">Graph Editor</span>
              <span className="text-[#94A3B8]">
                {selectedKf ? 'KF Terpilih' : selectedNode ? 'Semua KF Objek' : 'Kurva Default'}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-1 flex-1 min-w-[180px]">
            {FCURVE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyEasing(preset.id)}
                className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer border ${
                  activeEasing === preset.id
                    ? 'bg-[#A855F7] border-[#C084FC] text-white'
                    : 'bg-[#141722] border-[#252934] text-[#CBD5E1] hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
