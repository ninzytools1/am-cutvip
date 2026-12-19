import React, { useEffect, useRef, useState } from 'react';
import {
  Move,
  Paintbrush,
  Lasso,
  Scissors,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Undo2,
  Eye,
  EyeOff,
  Sparkles,
} from 'lucide-react';
import { GROUP_ORDER, GROUPS } from '../core/rigDefinitions';
import type { EditorTool, GroupId, SliceProject } from '../core/types';

interface TabCanvasEditorProps {
  project: SliceProject | null;
  selectedLayerId: number | null;
  canUndo: boolean;
  onSelectLayer: (layerId: number) => void;
  onToggleLayerVisibility: (layerId: number) => void;
  onBrushStroke: (cx: number, cy: number, radius: number, targetLayerId: number) => void;
  onLassoPolygon: (points: Array<{ x: number; y: number }>, targetLayerId: number) => void;
  onCutLineSplit: (p1: { x: number; y: number }, p2: { x: number; y: number }, targetLayerId: number) => void;
  onUndo: () => void;
  onCleanOrphanPixels?: () => void;
  orphanNotice?: string | null;
  onGoImport: () => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const TabCanvasEditor: React.FC<TabCanvasEditorProps> = ({
  project,
  selectedLayerId,
  canUndo,
  onSelectLayer,
  onToggleLayerVisibility,
  onBrushStroke,
  onLassoPolygon,
  onCutLineSplit,
  onUndo,
  onCleanOrphanPixels,
  orphanNotice,
  onGoImport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);

  const [tool, setTool] = useState<EditorTool>('pan');
  const [groupFilter, setGroupFilter] = useState<GroupId | 'ALL'>('ALL');
  const [showOverlay, setShowOverlay] = useState(true);
  const [showCutLines, setShowCutLines] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [maskAlpha, setMaskAlpha] = useState(0.45);
  const [brushRadius, setBrushRadius] = useState(18);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  // Active gesture state
  const pointerStateRef = useRef<{
    active: boolean;
    lastClientX: number;
    lastClientY: number;
    lassoPoints: Array<{ x: number; y: number }>;
    cutStart: { x: number; y: number } | null;
    cutEnd: { x: number; y: number } | null;
  }>({
    active: false,
    lastClientX: 0,
    lastClientY: 0,
    lassoPoints: [],
    cutStart: null,
    cutEnd: null,
  });

  const [gestureTick, setGestureTick] = useState(0);

  const activeLayer =
    project?.layers.find((l) => l.id === selectedLayerId) ?? project?.layers[0] ?? null;

  // Reset view when project dimensions change
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [project?.width, project?.height]);

  // Build offscreen composite buffer whenever project / filter / overlay settings change
  useEffect(() => {
    if (!project) return;
    if (!offscreenRef.current) {
      offscreenRef.current = document.createElement('canvas');
    }
    const off = offscreenRef.current;
    off.width = project.width;
    off.height = project.height;
    const ctx = off.getContext('2d');
    if (!ctx) return;

    const imgData = ctx.createImageData(project.width, project.height);
    const out = imgData.data;
    const { width, height, sourceData, labelMap, layers } = project;

    const layerLookup = new Map<
      number,
      { visible: boolean; inGroup: boolean; rgb: [number, number, number]; isSelected: boolean }
    >();
    for (const l of layers) {
      layerLookup.set(l.id, {
        visible: l.visible,
        inGroup: groupFilter === 'ALL' || l.group === groupFilter,
        rgb: hexToRgb(l.color),
        isSelected: activeLayer?.id === l.id,
      });
    }

    const total = width * height;
    for (let i = 0; i < total; i++) {
      const owner = labelMap[i];
      if (owner <= 0) continue;
      const meta = layerLookup.get(owner);
      if (!meta || !meta.visible) continue;

      const p = i * 4;
      let r = sourceData[p];
      let g = sourceData[p + 1];
      let b = sourceData[p + 2];
      const a = sourceData[p + 3];

      if (showOverlay && meta.inGroup) {
        const blend = meta.isSelected ? Math.min(0.85, maskAlpha + 0.28) : maskAlpha;
        r = Math.round(r * (1 - blend) + meta.rgb[0] * blend);
        g = Math.round(g * (1 - blend) + meta.rgb[1] * blend);
        b = Math.round(b * (1 - blend) + meta.rgb[2] * blend);
      } else if (groupFilter !== 'ALL' && !meta.inGroup) {
        // Dim non-selected groups slightly for clarity
        r = Math.round(r * 0.38);
        g = Math.round(g * 0.38);
        b = Math.round(b * 0.38);
      }

      // Crisp cut boundary lines where neighbor belongs to a different layer
      if (showCutLines && meta.inGroup) {
        const x = i % width;
        const rightDiff = x < width - 1 && labelMap[i + 1] !== owner;
        const bottomDiff = i + width < total && labelMap[i + width] !== owner;
        if (rightDiff || bottomDiff) {
          if (meta.isSelected) {
            r = 0;
            g = 242;
            b = 255;
          } else {
            r = 255;
            g = 255;
            b = 255;
          }
        }
      }

      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
      out[p + 3] = a;
    }

    ctx.putImageData(imgData, 0, 0);
  }, [project, groupFilter, showOverlay, showCutLines, maskAlpha, activeLayer?.id]);

  // Paint main display canvas with pan/zoom, labels (for active group only), and tool overlay
  useEffect(() => {
    const canvas = canvasRef.current;
    const off = offscreenRef.current;
    if (!canvas || !off || !project) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cw = Math.max(300, Math.round(rect.width * dpr));
    const ch = Math.max(300, Math.round(rect.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    const fitScale = Math.min((cw * 0.9) / project.width, (ch * 0.9) / project.height);
    const scale = fitScale * zoom;
    const drawW = project.width * scale;
    const drawH = project.height * scale;
    const originX = (cw - drawW) / 2 + pan.x * dpr;
    const originY = (ch - drawH) / 2 + pan.y * dpr;

    ctx.imageSmoothingEnabled = scale < 2;
    ctx.drawImage(off, originX, originY, drawW, drawH);

    // Selected layer bounding box highlight
    if (activeLayer) {
      ctx.strokeStyle = '#00f2ff';
      ctx.lineWidth = 2 * dpr;
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.strokeRect(
        originX + activeLayer.bbox.x * scale,
        originY + activeLayer.bbox.y * scale,
        activeLayer.bbox.w * scale,
        activeLayer.bbox.h * scale
      );
      ctx.setLineDash([]);
    }

    // Group-filtered labels (only rendered when a specific group is selected, or max 12 visible to prevent clutter)
    if (showLabels && groupFilter !== 'ALL') {
      ctx.font = `600 ${Math.round(11 * dpr)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const filtered = project.layers.filter((l) => l.group === groupFilter && l.visible);
      for (const l of filtered) {
        const cx = originX + (l.bbox.x + l.bbox.w / 2) * scale;
        const cy = originY + (l.bbox.y + l.bbox.h / 2) * scale;
        const shortNum = l.name.split('_')[0];
        ctx.fillStyle = 'rgba(10, 10, 15, 0.85)';
        ctx.fillRect(cx - 14 * dpr, cy - 9 * dpr, 28 * dpr, 18 * dpr);
        ctx.strokeStyle = l.id === activeLayer?.id ? '#00f2ff' : '#3a3a52';
        ctx.lineWidth = 1 * dpr;
        ctx.strokeRect(cx - 14 * dpr, cy - 9 * dpr, 28 * dpr, 18 * dpr);
        ctx.fillStyle = l.id === activeLayer?.id ? '#00f2ff' : '#f1f5f9';
        ctx.fillText(shortNum, cx, cy);
      }
    }

    // Active Lasso or Cutline preview
    const ps = pointerStateRef.current;
    if (tool === 'lasso' && ps.lassoPoints.length > 1) {
      ctx.strokeStyle = '#ff0055';
      ctx.lineWidth = 2.5 * dpr;
      ctx.beginPath();
      ps.lassoPoints.forEach((pt, idx) => {
        const sx = originX + pt.x * scale;
        const sy = originY + pt.y * scale;
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    } else if (tool === 'cutline' && ps.cutStart && ps.cutEnd) {
      ctx.strokeStyle = '#ff0055';
      ctx.lineWidth = 3 * dpr;
      ctx.setLineDash([8 * dpr, 4 * dpr]);
      ctx.beginPath();
      ctx.moveTo(originX + ps.cutStart.x * scale, originY + ps.cutStart.y * scale);
      ctx.lineTo(originX + ps.cutEnd.x * scale, originY + ps.cutEnd.y * scale);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [project, zoom, pan, groupFilter, showOverlay, showCutLines, showLabels, maskAlpha, activeLayer, tool, gestureTick]);

  const screenToImageCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas || !project) return null;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(300, Math.round(rect.width * dpr));
    const ch = Math.max(300, Math.round(rect.height * dpr));
    const fitScale = Math.min((cw * 0.9) / project.width, (ch * 0.9) / project.height);
    const scale = fitScale * zoom;
    const drawW = project.width * scale;
    const drawH = project.height * scale;
    const originX = (cw - drawW) / 2 + pan.x * dpr;
    const originY = (ch - drawH) / 2 + pan.y * dpr;

    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    return {
      x: (px - originX) / scale,
      y: (py - originY) / scale,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!project) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ps = pointerStateRef.current;
    ps.active = true;
    ps.lastClientX = e.clientX;
    ps.lastClientY = e.clientY;

    const imgPt = screenToImageCoords(e.clientX, e.clientY);
    if (!imgPt) return;

    if (tool === 'pan') {
      // Tap on a pixel selects that layer if no drag occurs
      const ix = Math.round(imgPt.x);
      const iy = Math.round(imgPt.y);
      if (ix >= 0 && ix < project.width && iy >= 0 && iy < project.height) {
        const hitId = project.labelMap[iy * project.width + ix];
        if (hitId > 0) onSelectLayer(hitId);
      }
    } else if (tool === 'brush' && activeLayer) {
      onBrushStroke(imgPt.x, imgPt.y, brushRadius, activeLayer.id);
    } else if (tool === 'lasso') {
      ps.lassoPoints = [imgPt];
      setGestureTick((t) => t + 1);
    } else if (tool === 'cutline') {
      ps.cutStart = imgPt;
      ps.cutEnd = imgPt;
      setGestureTick((t) => t + 1);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ps = pointerStateRef.current;
    if (!ps.active || !project) return;

    if (tool === 'pan') {
      const dx = e.clientX - ps.lastClientX;
      const dy = e.clientY - ps.lastClientY;
      ps.lastClientX = e.clientX;
      ps.lastClientY = e.clientY;
      setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
    } else {
      const imgPt = screenToImageCoords(e.clientX, e.clientY);
      if (!imgPt) return;
      if (tool === 'brush' && activeLayer) {
        onBrushStroke(imgPt.x, imgPt.y, brushRadius, activeLayer.id);
      } else if (tool === 'lasso') {
        ps.lassoPoints.push(imgPt);
        setGestureTick((t) => t + 1);
      } else if (tool === 'cutline') {
        ps.cutEnd = imgPt;
        setGestureTick((t) => t + 1);
      }
    }
  };

  const handlePointerUp = () => {
    const ps = pointerStateRef.current;
    if (!ps.active) return;
    ps.active = false;

    if (tool === 'lasso' && ps.lassoPoints.length >= 3 && activeLayer) {
      onLassoPolygon(ps.lassoPoints, activeLayer.id);
      ps.lassoPoints = [];
      setGestureTick((t) => t + 1);
    } else if (tool === 'cutline' && ps.cutStart && ps.cutEnd && activeLayer) {
      onCutLineSplit(ps.cutStart, ps.cutEnd, activeLayer.id);
      ps.cutStart = null;
      ps.cutEnd = null;
      setGestureTick((t) => t + 1);
    }
  };

  if (!project) {
    return (
      <div className="bg-[#12141A] border border-[#252934] rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-4 min-h-[360px]">
        <p className="text-sm text-[#9CA3AF]">Belum ada hasil pemotongan layer untuk ditampilkan.</p>
        <button
          type="button"
          onClick={onGoImport}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] hover:from-[#FFFFFF] hover:to-[#E2E8F0] text-[#090A0D] text-sm font-bold cursor-pointer transition-colors"
        >
          Buka Tab Import &amp; Mode
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Main Canvas Viewport */}
      <div className="lg:col-span-8 bg-[#12141A] border border-[#252934] rounded-2xl overflow-hidden flex flex-col">
        {/* Group Filter Bar */}
        <div className="p-3 border-b border-[#1E222D] flex items-center gap-1.5 overflow-x-auto lg:flex-wrap bg-[#0D0F14]">
          <button
            type="button"
            onClick={() => setGroupFilter('ALL')}
            className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              groupFilter === 'ALL'
                ? 'bg-[#F1F5F9] text-[#090A0D]'
                : 'bg-[#181B23] border border-[#252934] text-[#CBD5E1] hover:border-[#474F66]'
            }`}
          >
            Semua ({project.layers.length})
          </button>
          {GROUP_ORDER.map((g) => {
            const count = project.layers.filter((l) => l.group === g).length;
            if (count === 0) return null;
            return (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors border ${
                  groupFilter === g
                    ? 'bg-[#1E222D] border-[#E2E8F0] text-white font-semibold'
                    : 'bg-[#181B23] border-[#252934] text-[#9CA3AF] hover:border-[#474F66]'
                }`}
              >
                {GROUPS[g].shortTitle} ({count})
              </button>
            );
          })}
        </div>

        {/* High-contrast studio stage for transparent character slicing */}
        <div className="relative checkerboard-bg h-[420px] sm:h-[500px] lg:h-[560px] touch-none select-none">
          <canvas
            ref={canvasRef}
            data-testid="editor-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={(e) => {
              e.preventDefault();
              setZoom((z) => Math.max(0.4, Math.min(6, z * (e.deltaY < 0 ? 1.12 : 0.9))));
            }}
            className="w-full h-full block cursor-crosshair"
          />

          {/* Floating Zoom & Undo Controls */}
          <div className="absolute top-3 right-3 flex flex-col gap-1.5">
            <button
              type="button"
              aria-label="Perbesar kanvas"
              onClick={() => setZoom((z) => Math.min(6, z * 1.25))}
              className="w-11 h-11 rounded-xl bg-[#12141A]/95 border border-[#2F3545] shadow-md text-[#F1F5F9] flex items-center justify-center hover:border-[#E2E8F0] hover:text-white cursor-pointer transition-colors"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Perkecil kanvas"
              onClick={() => setZoom((z) => Math.max(0.4, z / 1.25))}
              className="w-11 h-11 rounded-xl bg-[#12141A]/95 border border-[#2F3545] shadow-md text-[#F1F5F9] flex items-center justify-center hover:border-[#E2E8F0] hover:text-white cursor-pointer transition-colors"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Reset posisi kanvas"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="w-11 h-11 rounded-xl bg-[#12141A]/95 border border-[#2F3545] shadow-md text-[#F1F5F9] flex items-center justify-center hover:border-[#E2E8F0] hover:text-white cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Undo edit terakhir"
              onClick={onUndo}
              disabled={!canUndo}
              className="w-11 h-11 rounded-xl bg-[#12141A]/95 border border-[#2F3545] shadow-md text-[#F1F5F9] flex items-center justify-center hover:border-[#E2E8F0] hover:text-white cursor-pointer disabled:bg-[#12141A]/70 disabled:text-[#5B6275] disabled:hover:border-[#2F3545] disabled:hover:text-[#5B6275] disabled:cursor-not-allowed transition-colors"
            >
              <Undo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Bottom-left active layer readout */}
          {activeLayer && (
            <div className="absolute bottom-3 left-3 right-16 pointer-events-none flex items-center">
              <div className="bg-[#12141A]/95 border border-[#2F3545] shadow-md rounded-xl px-3 py-2 text-xs flex items-center gap-2 pointer-events-auto max-w-full overflow-hidden">
                <span
                  className="w-3 h-3 rounded-sm shrink-0"
                  style={{ backgroundColor: activeLayer.color }}
                />
                <span className="font-semibold text-[#F1F5F9] truncate">{activeLayer.name}</span>
                <span aria-hidden="true" className="text-[#5B6275]">·</span>
                <span className="font-mono-tabular text-[#CBD5E1] shrink-0">
                  {activeLayer.pixelCount.toLocaleString('id-ID')} px
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Tools & Overlay Controls */}
      <aside className="lg:col-span-4 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-5">
        <div>
          <h3 className="text-base font-semibold text-[#F1F5F9]">Alat Rapikan Batas</h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Pilih layer aktif lalu gunakan Kuas, Lasso, atau Garis Potong.
          </p>
        </div>

        {/* 4 Tools */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
          {(
            [
              { id: 'pan', label: 'Geser', icon: Move },
              { id: 'brush', label: 'Kuas', icon: Paintbrush },
              { id: 'lasso', label: 'Lasso', icon: Lasso },
              { id: 'cutline', label: 'Potong', icon: Scissors },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTool(id)}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer border ${
                tool === id
                  ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                  : 'bg-[#181B23] border-[#252934] text-[#CBD5E1] hover:border-[#474F66]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Active Layer Picker */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="active-layer-select" className="text-xs font-semibold text-[#CBD5E1]">
            Layer Target Edit
          </label>
          <div className="flex items-center gap-2">
            <select
              id="active-layer-select"
              value={activeLayer?.id ?? ''}
              onChange={(e) => onSelectLayer(Number(e.target.value))}
              className="min-h-[44px] flex-1 bg-[#181B23] border border-[#252934] rounded-xl px-3 text-xs font-medium text-[#F1F5F9] focus:outline-none focus:border-[#E2E8F0]"
            >
              {project.layers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.pixelCount} px)
                </option>
              ))}
            </select>
            {activeLayer && (
              <button
                type="button"
                aria-label={activeLayer.visible ? 'Sembunyikan layer aktif' : 'Tampilkan layer aktif'}
                onClick={() => onToggleLayerVisibility(activeLayer.id)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#181B23] border border-[#252934] flex items-center justify-center text-[#F1F5F9] hover:border-[#E2E8F0] cursor-pointer"
              >
                {activeLayer.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-[#7C8499]" />}
              </button>
            )}
          </div>
        </div>

        {tool === 'brush' && (
          <div className="flex flex-col gap-1.5 pt-3 border-t border-[#1E222D]">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="brush-size-slider" className="text-[#CBD5E1] font-medium">
                Ukuran Kuas
              </label>
              <span className="font-mono-tabular font-semibold text-white">{brushRadius} px</span>
            </div>
            <input
              id="brush-size-slider"
              type="range"
              min={4}
              max={64}
              step={2}
              value={brushRadius}
              onChange={(e) => setBrushRadius(Number(e.target.value))}
              className="am-slider w-full"
            />
          </div>
        )}

        {tool === 'cutline' && (
          <p className="text-xs text-[#9CA3AF] pt-3 border-t border-[#1E222D]">
            Tarik garis melintasi area layer target untuk membelahnya menjadi bagian _A dan _B.
          </p>
        )}

        {/* One-Tap Orphan Pixel Cleaner */}
        {onCleanOrphanPixels && (
          <div className="pt-4 border-t border-[#1E222D] flex flex-col gap-2">
            <button
              type="button"
              onClick={onCleanOrphanPixels}
              className="min-h-[44px] w-full px-3.5 py-2.5 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#E2E8F0]" />
              <span>Bersihkan Debu Piksel (1–5px)</span>
            </button>
            {orphanNotice && (
              <p role="status" className="text-xs text-[#F1F5F9] bg-[#181B23] border border-[#343A4A] rounded-lg px-3 py-2">
                {orphanNotice}
              </p>
            )}
          </div>
        )}

        {/* Overlay controls */}
        <div className="pt-4 border-t border-[#1E222D] flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#CBD5E1]">Overlay Warna Mask</span>
            <button
              type="button"
              onClick={() => setShowOverlay((v) => !v)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                showOverlay ? 'bg-[#F1F5F9] text-[#090A0D]' : 'bg-[#181B23] text-[#9CA3AF] border border-[#252934]'
              }`}
            >
              {showOverlay ? 'Aktif' : 'Nonaktif'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#CBD5E1]">Garis Batas Potong</span>
            <button
              type="button"
              onClick={() => setShowCutLines((v) => !v)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                showCutLines ? 'bg-[#F1F5F9] text-[#090A0D]' : 'bg-[#181B23] text-[#9CA3AF] border border-[#252934]'
              }`}
            >
              {showCutLines ? 'Aktif' : 'Nonaktif'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#CBD5E1]">Label Nomor (Per Grup)</span>
            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                showLabels ? 'bg-[#F1F5F9] text-[#090A0D]' : 'bg-[#181B23] text-[#9CA3AF] border border-[#252934]'
              }`}
            >
              {showLabels ? 'Aktif' : 'Nonaktif'}
            </button>
          </div>

          <div className="flex flex-col gap-1.5 pt-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="mask-opacity-slider" className="text-[#CBD5E1] font-medium">
                Opasitas Mask
              </label>
              <span className="font-mono-tabular font-semibold text-white">{Math.round(maskAlpha * 100)}%</span>
            </div>
            <input
              id="mask-opacity-slider"
              type="range"
              min={0.1}
              max={0.85}
              step={0.05}
              value={maskAlpha}
              onChange={(e) => setMaskAlpha(Number(e.target.value))}
              className="am-slider w-full"
            />
          </div>
        </div>
      </aside>
    </div>
  );
};
