import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Download,
  Eye,
  Grid,
  Layers,
  Maximize2,
  Minimize2,
  Search,
} from 'lucide-react';
import { computeExplodedLayout } from '../core/explodedLayout';
import { GROUP_ORDER, GROUPS } from '../core/rigDefinitions';
import type { GroupId, LayerMetadata, SliceProject } from '../core/types';

interface TabPotonganPreviewProps {
  project: SliceProject | null;
  selectedLayerId: number | null;
  onSelectLayer: (layerId: number) => void;
  onEditOnCanvas: (layerId: number) => void;
  onDownloadSinglePng: (layer: LayerMetadata) => void;
  downloadNotice: string | null;
  onGoImport: () => void;
}

type PreviewViewMode = 'exploded' | 'single';

function renderCardThumbnail(
  scratch: HTMLCanvasElement,
  project: SliceProject,
  layer: LayerMetadata
): string {
  const { width, sourceData, labelMap } = project;
  const { x: bx, y: by, w: bw, h: bh } = layer.bbox;
  if (bw <= 0 || bh <= 0) return '';

  const size = 96;
  scratch.width = size;
  scratch.height = size;
  const ctx = scratch.getContext('2d');
  if (!ctx) return '';

  const scale = Math.min((size - 8) / bw, (size - 8) / bh);
  const drawW = Math.max(1, Math.round(bw * scale));
  const drawH = Math.max(1, Math.round(bh * scale));
  const offX = Math.floor((size - drawW) / 2);
  const offY = Math.floor((size - drawH) / 2);

  const imgData = ctx.createImageData(size, size);
  const dest = imgData.data;

  for (let ty = 0; ty < drawH; ty++) {
    const sy = by + Math.min(bh - 1, Math.floor(ty / scale));
    const sRow = sy * width;
    const dRow = (offY + ty) * size;
    for (let tx = 0; tx < drawW; tx++) {
      const sx = bx + Math.min(bw - 1, Math.floor(tx / scale));
      const sIdx = sRow + sx;
      if (labelMap[sIdx] === layer.id) {
        const sp = sIdx * 4;
        const dp = (dRow + offX + tx) * 4;
        dest[dp] = sourceData[sp];
        dest[dp + 1] = sourceData[sp + 1];
        dest[dp + 2] = sourceData[sp + 2];
        dest[dp + 3] = sourceData[sp + 3];
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return scratch.toDataURL('image/png');
}

export const TabPotonganPreview: React.FC<TabPotonganPreviewProps> = ({
  project,
  selectedLayerId,
  onSelectLayer,
  onEditOnCanvas,
  onDownloadSinglePng,
  downloadNotice,
  onGoImport,
}) => {
  const [viewMode, setViewMode] = useState<PreviewViewMode>('exploded');
  const [spreadPercent, setSpreadPercent] = useState(40);
  const [showCutSeams, setShowCutSeams] = useState(true);
  const [groupFilter, setGroupFilter] = useState<GroupId | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showContextGhost, setShowContextGhost] = useState(false);
  const [thumbMap, setThumbMap] = useState<Record<number, string>>({});

  const spotlightCanvasRef = useRef<HTMLCanvasElement>(null);
  const explodedCanvasRef = useRef<HTMLCanvasElement>(null);
  const spriteCacheRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const hitRectsRef = useRef<Array<{ layerId: number; x: number; y: number; w: number; h: number }>>([]);
  const [spriteReadyTick, setSpriteReadyTick] = useState(0);

  const filteredLayers = useMemo(() => {
    if (!project) return [];
    const q = searchQuery.trim().toLowerCase();
    return project.layers.filter((l) => {
      if (groupFilter !== 'ALL' && l.group !== groupFilter) return false;
      if (q.length > 0 && !l.name.toLowerCase().includes(q) && !String(l.id).includes(q)) {
        return false;
      }
      return true;
    });
  }, [project, groupFilter, searchQuery]);

  const activeLayer = useMemo(() => {
    if (!project || project.layers.length === 0) return null;
    return (
      filteredLayers.find((l) => l.id === selectedLayerId) ??
      project.layers.find((l) => l.id === selectedLayerId) ??
      filteredLayers[0] ??
      project.layers[0]
    );
  }, [project, filteredLayers, selectedLayerId]);

  const activeIndexInFiltered = useMemo(() => {
    if (!activeLayer) return -1;
    return filteredLayers.findIndex((l) => l.id === activeLayer.id);
  }, [filteredLayers, activeLayer]);

  // Build tight-cropped offscreen piece sprites once per (project, showCutSeams) so spread slider renders at 60fps
  useEffect(() => {
    const cache = spriteCacheRef.current;
    for (const c of cache.values()) {
      c.width = 1;
      c.height = 1;
    }
    cache.clear();

    if (!project) return;

    const { width, height, sourceData, labelMap, layers } = project;
    for (const layer of layers) {
      const { x: bx, y: by, w: bw, h: bh } = layer.bbox;
      if (bw <= 0 || bh <= 0) continue;

      const c = document.createElement('canvas');
      c.width = bw;
      c.height = bh;
      const ctx = c.getContext('2d');
      if (!ctx) continue;

      const imgData = ctx.createImageData(bw, bh);
      const dest = imgData.data;

      for (let dy = 0; dy < bh; dy++) {
        const sy = by + dy;
        const srcRow = sy * width;
        const dstRow = dy * bw;
        for (let dx = 0; dx < bw; dx++) {
          const sx = bx + dx;
          const sIdx = srcRow + sx;
          if (labelMap[sIdx] === layer.id) {
            const sp = sIdx * 4;
            const dp = (dstRow + dx) * 4;
            let r = sourceData[sp];
            let g = sourceData[sp + 1];
            let b = sourceData[sp + 2];
            const a = sourceData[sp + 3];

            if (showCutSeams) {
              const isEdge =
                sx === 0 ||
                sx === width - 1 ||
                sy === 0 ||
                sy === height - 1 ||
                labelMap[sIdx - 1] !== layer.id ||
                labelMap[sIdx + 1] !== layer.id ||
                labelMap[sIdx - width] !== layer.id ||
                labelMap[sIdx + width] !== layer.id;
              if (isEdge) {
                r = Math.round(r * 0.4 + 0 * 0.6);
                g = Math.round(g * 0.4 + 242 * 0.6);
                b = Math.round(b * 0.4 + 255 * 0.6);
              }
            }

            dest[dp] = r;
            dest[dp + 1] = g;
            dest[dp + 2] = b;
            dest[dp + 3] = a;
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      cache.set(layer.id, c);
    }

    setSpriteReadyTick((t) => t + 1);

    return () => {
      for (const c of cache.values()) {
        c.width = 1;
        c.height = 1;
      }
      cache.clear();
    };
  }, [project, showCutSeams]);

  // Paint "Jadi Satu / Menyebar" exploded composite canvas
  useEffect(() => {
    if (viewMode !== 'exploded' || !project) return;
    const canvas = explodedCanvasRef.current;
    if (!canvas) return;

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

    const layout = computeExplodedLayout(project, spreadPercent);
    const pad = 20 * dpr;
    const scale = Math.min(
      (cw - pad * 2) / layout.bounds.width,
      (ch - pad * 2) / layout.bounds.height
    );
    const drawW = layout.bounds.width * scale;
    const drawH = layout.bounds.height * scale;
    const originX = (cw - drawW) / 2 - layout.bounds.minX * scale;
    const originY = (ch - drawH) / 2 - layout.bounds.minY * scale;

    const rects: Array<{ layerId: number; x: number; y: number; w: number; h: number }> = [];
    const cache = spriteCacheRef.current;

    for (const p of layout.placements) {
      if (!p.layer.visible) continue;
      const sprite = cache.get(p.layer.id);
      if (!sprite) continue;

      const inFilter = groupFilter === 'ALL' || p.layer.group === groupFilter;
      ctx.globalAlpha = inFilter ? 1 : 0.16;

      const dx = originX + p.x * scale;
      const dy = originY + p.y * scale;
      const dw = Math.max(1, p.w * scale);
      const dh = Math.max(1, p.h * scale);
      ctx.drawImage(sprite, dx, dy, dw, dh);

      rects.push({
        layerId: p.layer.id,
        x: dx / dpr,
        y: dy / dpr,
        w: dw / dpr,
        h: dh / dpr,
      });
    }
    ctx.globalAlpha = 1;
    hitRectsRef.current = rects;

    // Highlight selected piece cleanly
    if (activeLayer) {
      const sel = layout.placements.find((p) => p.layer.id === activeLayer.id);
      if (sel) {
        ctx.strokeStyle = '#00f2ff';
        ctx.lineWidth = 2 * dpr;
        ctx.setLineDash([5 * dpr, 3 * dpr]);
        ctx.strokeRect(
          originX + sel.x * scale,
          originY + sel.y * scale,
          Math.max(4 * dpr, sel.w * scale),
          Math.max(4 * dpr, sel.h * scale)
        );
        ctx.setLineDash([]);
      }
    }
  }, [viewMode, project, spreadPercent, groupFilter, activeLayer, spriteReadyTick]);

  // Render isolated high-res spotlight preview when in "Satu Potongan" mode
  useEffect(() => {
    if (viewMode !== 'single') return;
    const canvas = spotlightCanvasRef.current;
    if (!canvas || !project || !activeLayer) return;

    const { width, height, sourceData, labelMap } = project;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (showContextGhost) {
      canvas.width = width;
      canvas.height = height;
      const imgData = ctx.createImageData(width, height);
      const dest = imgData.data;
      const total = width * height;
      for (let i = 0; i < total; i++) {
        const owner = labelMap[i];
        if (owner <= 0) continue;
        const p = i * 4;
        dest[p] = sourceData[p];
        dest[p + 1] = sourceData[p + 1];
        dest[p + 2] = sourceData[p + 2];
        dest[p + 3] = owner === activeLayer.id ? sourceData[p + 3] : Math.round(sourceData[p + 3] * 0.16);
      }
      ctx.putImageData(imgData, 0, 0);
      ctx.strokeStyle = '#00f2ff';
      ctx.lineWidth = Math.max(2, Math.round(Math.max(width, height) / 360));
      ctx.setLineDash([8, 5]);
      ctx.strokeRect(activeLayer.bbox.x, activeLayer.bbox.y, activeLayer.bbox.w, activeLayer.bbox.h);
      ctx.setLineDash([]);
    } else {
      const { x: bx, y: by, w: bw, h: bh } = activeLayer.bbox;
      canvas.width = Math.max(1, bw);
      canvas.height = Math.max(1, bh);
      const imgData = ctx.createImageData(canvas.width, canvas.height);
      const dest = imgData.data;
      for (let dy = 0; dy < bh; dy++) {
        const srcRow = (by + dy) * width;
        const dstRow = dy * bw;
        for (let dx = 0; dx < bw; dx++) {
          const sIdx = srcRow + bx + dx;
          if (labelMap[sIdx] === activeLayer.id) {
            const sp = sIdx * 4;
            const dp = (dstRow + dx) * 4;
            dest[dp] = sourceData[sp];
            dest[dp + 1] = sourceData[sp + 1];
            dest[dp + 2] = sourceData[sp + 2];
            dest[dp + 3] = sourceData[sp + 3];
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }
  }, [viewMode, project, activeLayer, showContextGhost]);

  // Generate isolated PNG card thumbnails for current filtered list using ONE reusable scratch canvas
  useEffect(() => {
    if (!project) {
      setThumbMap({});
      return;
    }
    let cancelled = false;
    const scratch = document.createElement('canvas');
    const next: Record<number, string> = {};

    const run = async () => {
      for (let i = 0; i < filteredLayers.length; i++) {
        if (cancelled) return;
        const l = filteredLayers[i];
        next[l.id] = renderCardThumbnail(scratch, project, l);
        if ((i + 1) % 24 === 0) {
          setThumbMap({ ...next });
          await new Promise<void>((r) => setTimeout(r, 0));
        }
      }
      if (!cancelled) {
        scratch.width = 1;
        scratch.height = 1;
        setThumbMap(next);
      }
    };

    run();
    return () => {
      cancelled = true;
      scratch.width = 1;
      scratch.height = 1;
    };
  }, [project, filteredLayers]);

  if (!project || !activeLayer) {
    return (
      <div className="bg-[#12121a] border border-[#222232] rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-4 min-h-[360px]">
        <p className="text-sm text-slate-300">Potong gambar terlebih dahulu untuk melihat galeri potongan layer terpisah.</p>
        <button
          type="button"
          onClick={onGoImport}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00f2ff] text-[#0a0a0f] text-sm font-semibold cursor-pointer"
        >
          Buka Tab Import &amp; Mode
        </button>
      </div>
    );
  }

  const goRelative = (delta: number) => {
    if (filteredLayers.length === 0) return;
    const cur = activeIndexInFiltered >= 0 ? activeIndexInFiltered : 0;
    const nextIdx = (cur + delta + filteredLayers.length) % filteredLayers.length;
    onSelectLayer(filteredLayers[nextIdx].id);
  };

  const handleExplodedCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = explodedCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    // Search top-most drawn piece first
    const rects = hitRectsRef.current;
    for (let i = rects.length - 1; i >= 0; i--) {
      const r = rects[i];
      if (cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h) {
        onSelectLayer(r.layerId);
        return;
      }
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Combined ("Jadi Satu / Menyebar") OR Single Piece Viewer */}
      <section className="lg:col-span-5 bg-[#12121a] border border-[#222232] rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Pratinjau Hasil Potongan</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Lihat seluruh bagian menyatu, menyebar, atau per potongannya.
            </p>
          </div>
        </div>

        {/* Mode Switch: Semua (Jadi Satu / Nyebar) vs Satu Potongan */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setViewMode('exploded')}
            className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'exploded'
                ? 'bg-[#00f2ff] text-[#0a0a0f]'
                : 'bg-[#191924] border border-[#28283a] text-slate-300 hover:border-[#3c3c56]'
            }`}
          >
            <Layers className="w-4 h-4 shrink-0" />
            <span>Jadi Satu / Nyebar</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('single')}
            className={`min-h-[42px] px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'single'
                ? 'bg-[#00f2ff] text-[#0a0a0f]'
                : 'bg-[#191924] border border-[#28283a] text-slate-300 hover:border-[#3c3c56]'
            }`}
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>Satu Potongan</span>
          </button>
        </div>

        {viewMode === 'exploded' ? (
          <>
            {/* Quick Spread Presets & Cut Seam Toggle */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSpreadPercent(0)}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer ${
                  spreadPercent === 0
                    ? 'bg-[#00f2ff]/20 border border-[#00f2ff] text-[#00f2ff]'
                    : 'bg-[#191924] text-slate-300 hover:bg-[#232333]'
                }`}
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Jadi Satu</span>
              </button>

              <button
                type="button"
                onClick={() => setSpreadPercent(45)}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer ${
                  spreadPercent > 0 && spreadPercent <= 65
                    ? 'bg-[#00f2ff]/20 border border-[#00f2ff] text-[#00f2ff]'
                    : 'bg-[#191924] text-slate-300 hover:bg-[#232333]'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Nyebar</span>
              </button>

              <button
                type="button"
                onClick={() => setSpreadPercent(90)}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                  spreadPercent > 65
                    ? 'bg-[#00f2ff]/20 border border-[#00f2ff] text-[#00f2ff]'
                    : 'bg-[#191924] text-slate-300 hover:bg-[#232333]'
                }`}
              >
                Nyebar Lebar
              </button>

              <button
                type="button"
                onClick={() => setShowCutSeams((v) => !v)}
                className={`ml-auto min-h-[36px] px-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                  showCutSeams
                    ? 'bg-[#00f2ff]/15 border border-[#00f2ff]/60 text-[#00f2ff]'
                    : 'bg-[#191924] text-slate-400'
                }`}
              >
                {showCutSeams ? 'Garis Potong: ON' : 'Garis Potong: OFF'}
              </button>
            </div>

            {/* Canvas */}
            <div className="checkerboard-bg rounded-xl border border-[#252538] h-72 sm:h-80 relative overflow-hidden">
              <canvas
                ref={explodedCanvasRef}
                data-testid="exploded-pieces-canvas"
                onClick={handleExplodedCanvasClick}
                className="w-full h-full block cursor-pointer"
                aria-label="Preview seluruh potongan menyatu atau menyebar"
              />
              <span className="absolute top-2.5 left-2.5 px-2 py-1 rounded-md bg-[#0a0a0f]/85 border border-[#29293c] text-[11px] font-mono-tabular text-slate-200 pointer-events-none">
                {spreadPercent === 0 ? 'Jadi Satu (0%)' : `Menyebar ${spreadPercent}%`} · {project.layers.length} Potongan
              </span>
            </div>

            {/* Spread Slider */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="spread-slider" className="text-slate-300 font-medium">
                  Jarak Sebar Potongan
                </label>
                <span className="font-mono-tabular text-[#00f2ff]">{spreadPercent}%</span>
              </div>
              <input
                id="spread-slider"
                type="range"
                min={0}
                max={100}
                step={1}
                value={spreadPercent}
                onChange={(e) => setSpreadPercent(Number(e.target.value))}
                className="am-slider w-full"
              />
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Menyatu Utuh (0%)</span>
                <span>Menyebar Maksimal (100%)</span>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowContextGhost((v) => !v)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  showContextGhost
                    ? 'bg-[#00f2ff]/15 border border-[#00f2ff] text-[#00f2ff]'
                    : 'bg-[#191924] border border-[#28283a] text-slate-300'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showContextGhost ? 'Posisi Penuh' : 'Isolasi PNG'}</span>
              </button>
            </div>

            <div className="checkerboard-bg rounded-xl border border-[#252538] h-72 sm:h-80 flex items-center justify-center overflow-hidden p-4 relative">
              <canvas
                ref={spotlightCanvasRef}
                data-testid="isolated-layer-canvas"
                className="max-h-full max-w-full object-contain"
                aria-label={`Preview potongan ${activeLayer.name}`}
              />
              <span
                className="absolute top-2.5 left-2.5 px-2 py-1 rounded-md bg-[#0a0a0f]/85 border border-[#29293c] text-[11px] font-mono-tabular text-slate-200"
                style={{ borderLeftColor: GROUPS[activeLayer.group].color, borderLeftWidth: 3 }}
              >
                Grup {activeLayer.group} · Z:{activeLayer.zOrder}
              </span>
            </div>
          </>
        )}

        {/* Selected Layer Metadata */}
        <div className="p-3.5 rounded-xl bg-[#0e0e16] border border-[#222232] flex flex-col gap-1.5">
          <div className="text-sm font-semibold text-slate-100 truncate">{activeLayer.name}</div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 font-mono-tabular">
            <span>ID #{String(activeLayer.id).padStart(2, '0')}</span>
            <span aria-hidden="true">·</span>
            <span>{activeLayer.bbox.w}×{activeLayer.bbox.h} px</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#00f2ff]">{activeLayer.pixelCount.toLocaleString('id-ID')} px aktif</span>
            <span aria-hidden="true">·</span>
            <span>Offset ({activeLayer.bbox.x}, {activeLayer.bbox.y})</span>
          </div>
        </div>

        {/* Prev / Next + Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Potongan sebelumnya"
            onClick={() => goRelative(-1)}
            className="min-h-[44px] px-3 rounded-xl bg-[#191924] hover:bg-[#232333] border border-[#29293c] text-slate-200 flex items-center justify-center gap-1 text-xs font-medium cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            aria-label="Potongan berikutnya"
            onClick={() => goRelative(1)}
            className="min-h-[44px] px-3 rounded-xl bg-[#191924] hover:bg-[#232333] border border-[#29293c] text-slate-200 flex items-center justify-center gap-1 text-xs font-medium cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onEditOnCanvas(activeLayer.id)}
            className="min-h-[44px] flex-1 px-3 rounded-xl bg-[#191924] hover:bg-[#232333] border border-[#29293c] text-slate-100 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Crosshair className="w-4 h-4 text-[#00f2ff]" />
            <span>Edit di Kanvas</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onDownloadSinglePng(activeLayer)}
          className="min-h-[44px] w-full px-4 py-2.5 rounded-xl bg-[#00f2ff] hover:bg-[#33f5ff] text-[#0a0a0f] text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Unduh PNG Potongan Ini ({activeLayer.name}.png)</span>
        </button>

        {downloadNotice && (
          <div role="status" className="p-2.5 rounded-xl bg-[#00f2ff]/10 border border-[#00f2ff]/35 text-xs text-[#00f2ff]">
            {downloadNotice}
          </div>
        )}
      </section>

      {/* Right: Gallery Grid of All Sliced Pieces */}
      <section className="lg:col-span-7 bg-[#12121a] border border-[#222232] rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Grid className="w-4 h-4 text-[#00f2ff]" />
            <h3 className="text-sm font-semibold text-slate-100">
              Galeri Semua Potongan ({filteredLayers.length})
            </h3>
          </div>
          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama/ID..."
              aria-label="Cari potongan layer"
              className="min-h-[40px] w-full bg-[#0d0d14] border border-[#27273a] rounded-xl pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00f2ff]"
            />
          </div>
        </div>

        {/* Group Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto lg:flex-wrap pb-1">
          <button
            type="button"
            onClick={() => setGroupFilter('ALL')}
            className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              groupFilter === 'ALL'
                ? 'bg-[#00f2ff] text-[#0a0a0f] font-semibold'
                : 'bg-[#191924] text-slate-300 hover:bg-[#232333]'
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
                className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  groupFilter === g
                    ? 'bg-[#00f2ff]/20 border border-[#00f2ff] text-[#00f2ff]'
                    : 'bg-[#191924] text-slate-300 hover:bg-[#232333]'
                }`}
              >
                Grup {g} ({count})
              </button>
            );
          })}
        </div>

        {/* Responsive Thumbnail Card Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-[560px] overflow-y-auto pr-1">
          {filteredLayers.map((layer) => {
            const isSelected = layer.id === activeLayer.id;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => onSelectLayer(layer.id)}
                className={`text-left rounded-xl p-2 border transition-colors cursor-pointer flex flex-col gap-2 ${
                  isSelected
                    ? 'bg-[#00f2ff]/10 border-[#00f2ff]'
                    : 'bg-[#0e0e16] border-[#222232] hover:border-[#383852]'
                }`}
              >
                <div className="checkerboard-bg rounded-lg h-24 w-full flex items-center justify-center overflow-hidden p-1.5 border border-[#1d1d2a]">
                  {thumbMap[layer.id] ? (
                    <img
                      src={thumbMap[layer.id]}
                      alt={layer.name}
                      className="max-h-full max-w-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-[11px] font-mono-tabular text-slate-500">#{layer.id}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-100 truncate">{layer.name}</div>
                  <div className="text-[10px] font-mono-tabular text-slate-400">
                    {layer.bbox.w}×{layer.bbox.h} · {layer.pixelCount} px
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
};
