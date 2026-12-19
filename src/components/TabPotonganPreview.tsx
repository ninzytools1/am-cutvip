import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import { computeExplodedLayout } from '../core/explodedLayout';
import { ANIMATION_PRESETS, computeRigAnimationFrame } from '../core/rigAnimator';
import { GROUP_ORDER, GROUPS } from '../core/rigDefinitions';
import type {
  AnimationPreset,
  GroupId,
  LayerMetadata,
  SliceProject,
  XmlAnimationPreset,
} from '../core/types';

interface TabPotonganPreviewProps {
  project: SliceProject | null;
  selectedLayerId: number | null;
  exportAnimationPreset?: XmlAnimationPreset;
  onSyncPresetToExport?: (preset: AnimationPreset) => void;
  onSelectLayer: (layerId: number) => void;
  onEditOnCanvas: (layerId: number) => void;
  onDownloadSinglePng: (layer: LayerMetadata) => void;
  downloadNotice: string | null;
  onGoImport: () => void;
}

type PreviewViewMode = 'exploded' | 'live' | 'single';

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
  exportAnimationPreset,
  onSyncPresetToExport,
  onSelectLayer,
  onEditOnCanvas,
  onDownloadSinglePng,
  downloadNotice,
  onGoImport,
}) => {
  const [viewMode, setViewMode] = useState<PreviewViewMode>('exploded');
  const [spreadPercent, setSpreadPercent] = useState(40);
  const [showCutSeams, setShowCutSeams] = useState(true);
  const [livePreset, setLivePreset] = useState<AnimationPreset>('idle');
  const [isPlaying, setIsPlaying] = useState(true);
  const [liveDurationMs, setLiveDurationMs] = useState(3600);
  const [liveIntensity, setLiveIntensity] = useState(1.0);
  const [showPivots, setShowPivots] = useState(false);

  const [groupFilter, setGroupFilter] = useState<GroupId | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showContextGhost, setShowContextGhost] = useState(false);
  const [thumbMap, setThumbMap] = useState<Record<number, string>>({});

  const spotlightCanvasRef = useRef<HTMLCanvasElement>(null);
  const explodedCanvasRef = useRef<HTMLCanvasElement>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement>(null);
  const rawSpriteCacheRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const seamSpriteCacheRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const hitRectsRef = useRef<Array<{ layerId: number; x: number; y: number; w: number; h: number }>>([]);
  const liveElapsedRef = useRef<number>(0);
  const [rawReadyTick, setRawReadyTick] = useState(0);
  const [seamReadyTick, setSeamReadyTick] = useState(0);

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

  // 1) Build clean seam-free tight-cropped raw sprites once per project (used by Live Rig Preview & Seam-OFF view)
  useEffect(() => {
    const cache = rawSpriteCacheRef.current;
    for (const c of cache.values()) {
      c.width = 1;
      c.height = 1;
    }
    cache.clear();

    if (!project) return;

    const { width, sourceData, labelMap, layers } = project;
    const seenIds = new Set<number>();
    for (const layer of layers) {
      if (seenIds.has(layer.id)) continue;
      seenIds.add(layer.id);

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
            dest[dp] = sourceData[sp];
            dest[dp + 1] = sourceData[sp + 1];
            dest[dp + 2] = sourceData[sp + 2];
            dest[dp + 3] = sourceData[sp + 3];
          }
        }
      }

      ctx.putImageData(imgData, 0, 0);
      cache.set(layer.id, c);
    }

    setRawReadyTick((t) => t + 1);

    return () => {
      for (const c of cache.values()) {
        c.width = 1;
        c.height = 1;
      }
      cache.clear();
    };
  }, [project]);

  // 2) Build cyan-edged seam sprites only when showCutSeams is active in Exploded view
  useEffect(() => {
    const cache = seamSpriteCacheRef.current;
    for (const c of cache.values()) {
      c.width = 1;
      c.height = 1;
    }
    cache.clear();

    if (!project || !showCutSeams) {
      setSeamReadyTick((t) => t + 1);
      return;
    }

    const { width, height, sourceData, labelMap, layers } = project;
    const seenIds = new Set<number>();
    for (const layer of layers) {
      if (seenIds.has(layer.id)) continue;
      seenIds.add(layer.id);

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

    setSeamReadyTick((t) => t + 1);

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
    const cache = showCutSeams ? seamSpriteCacheRef.current : rawSpriteCacheRef.current;
    const drawnIds = new Set<number>();

    for (const p of layout.placements) {
      if (!p.layer.visible || drawnIds.has(p.layer.id)) continue;
      drawnIds.add(p.layer.id);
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
  }, [viewMode, project, spreadPercent, showCutSeams, groupFilter, activeLayer, rawReadyTick, seamReadyTick]);

  // Draw one deterministic, zero-duplicate Live Rig frame onto canvas
  const drawLiveFrame = useCallback(
    (elapsedMs: number) => {
      if (!project) return;
      const canvas = liveCanvasRef.current;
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
      ctx.imageSmoothingEnabled = true;

      const pad = 22 * dpr;
      const fitScale = Math.min(
        (cw - pad * 2) / project.width,
        (ch - pad * 2) / project.height
      );
      const baseOffsetX = (cw - project.width * fitScale) / 2;
      const baseOffsetY = (ch - project.height * fitScale) / 2;

      const frameTransforms = computeRigAnimationFrame(
        project,
        livePreset,
        elapsedMs,
        liveDurationMs,
        liveIntensity
      );
      const rawCache = rawSpriteCacheRef.current;
      const drawnIds = new Set<number>();
      const rects: Array<{ layerId: number; x: number; y: number; w: number; h: number }> = [];

      for (const ft of frameTransforms) {
        if (drawnIds.has(ft.layer.id)) continue;
        drawnIds.add(ft.layer.id);

        const sprite = rawCache.get(ft.layer.id);
        if (!sprite) continue;

        const { x: bx, y: by, w: bw, h: bh } = ft.layer.bbox;
        const inFilter = groupFilter === 'ALL' || ft.layer.group === groupFilter;

        ctx.save();
        ctx.globalAlpha = inFilter ? 1 : 0.16;

        const worldPivotX = baseOffsetX + (ft.pivotX + ft.dx) * fitScale;
        const worldPivotY = baseOffsetY + (ft.pivotY + ft.dy) * fitScale;
        ctx.translate(worldPivotX, worldPivotY);
        if (ft.rotationDeg !== 0) {
          ctx.rotate((ft.rotationDeg * Math.PI) / 180);
        }
        if (ft.scaleX !== 1 || ft.scaleY !== 1) {
          ctx.scale(ft.scaleX, ft.scaleY);
        }

        const localX = (bx - ft.pivotX) * fitScale;
        const localY = (by - ft.pivotY) * fitScale;
        const drawW = bw * fitScale;
        const drawH = bh * fitScale;
        // Sub-pixel edge bleed eliminates 0.5px bilinear checkerboard cracks between adjacent tiles without doubling
        const bleed = bw >= 4 && bh >= 4 ? Math.min(0.65, 0.35 * dpr) : 0;
        ctx.drawImage(sprite, localX - bleed, localY - bleed, drawW + bleed * 2, drawH + bleed * 2);
        ctx.restore();

        const screenX = baseOffsetX + (bx + ft.dx) * fitScale;
        const screenY = baseOffsetY + (by + ft.dy) * fitScale;
        rects.push({
          layerId: ft.layer.id,
          x: screenX / dpr,
          y: screenY / dpr,
          w: drawW / dpr,
          h: drawH / dpr,
        });
      }

      hitRectsRef.current = rects;

      if (showPivots) {
        ctx.save();
        for (const ft of frameTransforms) {
          const isSelected = activeLayer && ft.layer.id === activeLayer.id;
          if (!isSelected && ft.layer.id % 6 !== 1) continue;
          const px = baseOffsetX + (ft.pivotX + ft.dx) * fitScale;
          const py = baseOffsetY + (ft.pivotY + ft.dy) * fitScale;
          ctx.strokeStyle = isSelected ? '#F8FAFC' : 'rgba(226, 232, 240, 0.55)';
          ctx.lineWidth = (isSelected ? 1.75 : 1) * dpr;
          const arm = (isSelected ? 6 : 3.5) * dpr;
          ctx.beginPath();
          ctx.moveTo(px - arm, py);
          ctx.lineTo(px + arm, py);
          ctx.moveTo(px, py - arm);
          ctx.lineTo(px, py + arm);
          ctx.stroke();
        }
        ctx.restore();
      }
    },
    [project, livePreset, liveDurationMs, liveIntensity, groupFilter, showPivots, activeLayer]
  );

  // Single requestAnimationFrame loop for "Preview Gerak" (strictly cleaned up, zero double RAF)
  useEffect(() => {
    if (viewMode !== 'live' || !project) return;

    drawLiveFrame(liveElapsedRef.current);
    if (!isPlaying) return;

    let rafId = 0;
    let lastPerf = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(80, Math.max(0, now - lastPerf));
      lastPerf = now;
      liveElapsedRef.current = (liveElapsedRef.current + dt) % Math.max(1000, liveDurationMs);
      drawLiveFrame(liveElapsedRef.current);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [viewMode, project, isPlaying, liveDurationMs, rawReadyTick, drawLiveFrame]);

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
      <div className="bg-[#12141A] border border-[#252934] rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-4 min-h-[360px]">
        <p className="text-sm text-[#9CA3AF]">Potong gambar terlebih dahulu untuk melihat galeri potongan layer terpisah.</p>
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

  const goRelative = (delta: number) => {
    if (filteredLayers.length === 0) return;
    const cur = activeIndexInFiltered >= 0 ? activeIndexInFiltered : 0;
    const nextIdx = (cur + delta + filteredLayers.length) % filteredLayers.length;
    onSelectLayer(filteredLayers[nextIdx].id);
  };

  const handleStageCanvasClick = (
    e: React.MouseEvent<HTMLCanvasElement>,
    canvasRef: React.RefObject<HTMLCanvasElement | null>
  ) => {
    const canvas = canvasRef.current;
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

  const activePresetMeta =
    ANIMATION_PRESETS.find((p) => p.id === livePreset) ?? ANIMATION_PRESETS[0];
  const isLiveSyncedToExport = exportAnimationPreset === livePreset;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Combined ("Jadi Satu / Menyebar"), Live Rig Preview ("Preview Gerak"), OR Single Piece Viewer */}
      <section className="lg:col-span-5 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#F1F5F9]">Pratinjau Hasil Potongan</h2>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Cek seluruh bagian menyatu, menyebar, simulasi gerak rig, atau per potongannya.
          </p>
        </div>

        {/* 3-Way Mode Switch: Jadi Satu / Nyebar | Preview Gerak | Satu Potongan */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#0D0F14] border border-[#252934]">
          <button
            type="button"
            onClick={() => setViewMode('exploded')}
            className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'exploded'
                ? 'bg-[#F1F5F9] text-[#090A0D]'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Sebar</span>
          </button>

          <button
            type="button"
            aria-label="Preview Gerak"
            onClick={() => setViewMode('live')}
            className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'live'
                ? 'bg-[#F1F5F9] text-[#090A0D]'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Gerak</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('single')}
            className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'single'
                ? 'bg-[#F1F5F9] text-[#090A0D]'
                : 'text-[#9CA3AF] hover:text-white'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Satuan</span>
          </button>
        </div>

        {viewMode === 'exploded' ? (
          <>
            {/* Quick Spread Presets & Cut Seam Toggle */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSpreadPercent(0)}
                className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer border transition-colors ${
                  spreadPercent === 0
                    ? 'bg-[#1E222D] border-[#E2E8F0] text-white font-semibold'
                    : 'bg-[#181B23] border-[#252934] text-[#9CA3AF] hover:border-[#474F66]'
                }`}
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Jadi Satu</span>
              </button>

              <button
                type="button"
                onClick={() => setSpreadPercent(45)}
                className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer border transition-colors ${
                  spreadPercent > 0 && spreadPercent <= 65
                    ? 'bg-[#1E222D] border-[#E2E8F0] text-white font-semibold'
                    : 'bg-[#181B23] border-[#252934] text-[#9CA3AF] hover:border-[#474F66]'
                }`}
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Nyebar</span>
              </button>

              <button
                type="button"
                onClick={() => setSpreadPercent(90)}
                className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium cursor-pointer border transition-colors ${
                  spreadPercent > 65
                    ? 'bg-[#1E222D] border-[#E2E8F0] text-white font-semibold'
                    : 'bg-[#181B23] border-[#252934] text-[#9CA3AF] hover:border-[#474F66]'
                }`}
              >
                Nyebar Lebar
              </button>

              <button
                type="button"
                onClick={() => setShowCutSeams((v) => !v)}
                className={`ml-auto min-h-[38px] px-2.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  showCutSeams
                    ? 'bg-[#F1F5F9] text-[#090A0D]'
                    : 'bg-[#181B23] text-[#9CA3AF] border border-[#252934]'
                }`}
              >
                {showCutSeams ? 'Garis: ON' : 'Garis: OFF'}
              </button>
            </div>

            {/* Canvas Stage */}
            <div className="checkerboard-bg rounded-xl border border-[#252934] h-72 sm:h-80 relative overflow-hidden">
              <canvas
                ref={explodedCanvasRef}
                data-testid="exploded-pieces-canvas"
                onClick={(e) => handleStageCanvasClick(e, explodedCanvasRef)}
                className="w-full h-full block cursor-pointer"
                aria-label="Preview seluruh potongan menyatu atau menyebar"
              />
              <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#12141A]/95 border border-[#2F3545] text-[11px] font-mono-tabular font-medium text-[#F1F5F9] pointer-events-none shadow-sm">
                {spreadPercent === 0 ? 'Jadi Satu (0%)' : `Menyebar ${spreadPercent}%`} · {project.layers.length} Potongan
              </span>
            </div>

            {/* Spread Slider */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="spread-slider" className="text-[#CBD5E1] font-semibold">
                  Jarak Sebar Potongan
                </label>
                <span className="font-mono-tabular font-semibold text-white">{spreadPercent}%</span>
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
              <div className="flex justify-between text-xs text-[#9CA3AF]">
                <span>Menyatu Utuh (0%)</span>
                <span>Menyebar Maksimal (100%)</span>
              </div>
            </div>
          </>
        ) : viewMode === 'live' ? (
          <>
            {/* Live Rig Controls: Presets + Playback */}
            <div className="grid grid-cols-4 gap-1.5">
              {ANIMATION_PRESETS.map((preset) => {
                const selected = livePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setLivePreset(preset.id)}
                    className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold cursor-pointer border transition-colors ${
                      selected
                        ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                        : 'bg-[#181B23] border-[#252934] text-[#CBD5E1] hover:border-[#474F66]'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Playback & Pivot Controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsPlaying((v) => !v)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                  isPlaying
                    ? 'bg-[#1E222D] border-[#E2E8F0] text-white'
                    : 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                }`}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Jeda' : 'Putar'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  liveElapsedRef.current = 0;
                  drawLiveFrame(0);
                }}
                aria-label="Ulang animasi dari awal"
                className="min-h-[38px] px-2.5 rounded-lg bg-[#181B23] border border-[#252934] text-xs font-medium text-[#CBD5E1] hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Ulang</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPivots((v) => !v)}
                className={`min-h-[38px] px-2.5 rounded-lg text-xs font-medium cursor-pointer border transition-colors ${
                  showPivots
                    ? 'bg-[#1E222D] border-[#E2E8F0] text-white font-semibold'
                    : 'bg-[#181B23] border-[#252934] text-[#9CA3AF] hover:text-white'
                }`}
              >
                {showPivots ? 'Pivot: ON' : 'Pivot: OFF'}
              </button>

              {onSyncPresetToExport && (
                <button
                  type="button"
                  onClick={() => onSyncPresetToExport(livePreset)}
                  className={`ml-auto min-h-[38px] px-2.5 rounded-lg text-xs font-semibold cursor-pointer border transition-colors ${
                    isLiveSyncedToExport
                      ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#181B23] border-[#2F3545] text-[#F1F5F9] hover:border-[#E2E8F0]'
                  }`}
                >
                  {isLiveSyncedToExport ? 'Aktif di Export' : 'Pakai di Export'}
                </button>
              )}
            </div>

            {/* Live Animation Canvas Stage */}
            <div className="checkerboard-bg rounded-xl border border-[#252934] h-72 sm:h-80 relative overflow-hidden">
              <canvas
                ref={liveCanvasRef}
                data-testid="live-rig-canvas"
                onClick={(e) => handleStageCanvasClick(e, liveCanvasRef)}
                className="w-full h-full block cursor-pointer"
                aria-label={`Simulasi animasi rig preset ${activePresetMeta.label}`}
              />
              <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#12141A]/95 border border-[#2F3545] text-[11px] font-mono-tabular font-medium text-[#F1F5F9] pointer-events-none shadow-sm">
                {activePresetMeta.shortLabel} · {isPlaying ? 'Live 60fps' : 'Dijeda'} · {project.layers.length} Layer
              </span>
            </div>

            {/* Loop Duration & Motion Intensity */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#CBD5E1]">Durasi Loop</span>
                <div className="flex items-center gap-1">
                  {[
                    { ms: 2400, label: '2.4s' },
                    { ms: 3600, label: '3.6s' },
                    { ms: 5000, label: '5.0s' },
                  ].map((opt) => (
                    <button
                      key={opt.ms}
                      type="button"
                      onClick={() => setLiveDurationMs(opt.ms)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-mono-tabular cursor-pointer border transition-colors ${
                        liveDurationMs === opt.ms
                          ? 'bg-[#1E222D] border-[#E2E8F0] text-white font-semibold'
                          : 'bg-[#181B23] border-[#252934] text-[#9CA3AF]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="live-intensity-slider" className="text-[#CBD5E1] font-semibold">
                    Intensitas Gerak
                  </label>
                  <span className="font-mono-tabular font-semibold text-white">
                    {liveIntensity.toFixed(1)}×
                  </span>
                </div>
                <input
                  id="live-intensity-slider"
                  type="range"
                  min={0.4}
                  max={1.8}
                  step={0.1}
                  value={liveIntensity}
                  onChange={(e) => setLiveIntensity(Number(e.target.value))}
                  className="am-slider w-full"
                />
              </div>
              <p className="text-xs text-[#9CA3AF]">{activePresetMeta.description}</p>
            </div>
          </>
        ) : (
          <>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowContextGhost((v) => !v)}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                  showContextGhost
                    ? 'bg-[#1E222D] border-[#E2E8F0] text-white'
                    : 'bg-[#181B23] border-[#252934] text-[#CBD5E1]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{showContextGhost ? 'Posisi Penuh' : 'Isolasi PNG'}</span>
              </button>
            </div>

            <div className="checkerboard-bg rounded-xl border border-[#252934] h-72 sm:h-80 flex items-center justify-center overflow-hidden p-4 relative">
              <canvas
                ref={spotlightCanvasRef}
                data-testid="isolated-layer-canvas"
                className="max-h-full max-w-full object-contain"
                aria-label={`Preview potongan ${activeLayer.name}`}
              />
              <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#12141A]/95 border border-[#2F3545] text-[11px] font-mono-tabular font-medium text-[#F1F5F9] flex items-center gap-1.5 shadow-sm">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: GROUPS[activeLayer.group].color }}
                />
                <span>
                  Grup {activeLayer.group} · Z:{activeLayer.zOrder}
                </span>
              </span>
            </div>
          </>
        )}

        {/* Selected Layer Metadata (hairline separated, zero nested card box) */}
        <div className="pt-3 border-t border-[#1E222D] flex flex-col gap-1">
          <div className="text-sm font-semibold text-[#F1F5F9] truncate">{activeLayer.name}</div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9CA3AF] font-mono-tabular">
            <span>ID #{String(activeLayer.id).padStart(2, '0')}</span>
            <span aria-hidden="true">·</span>
            <span>{activeLayer.bbox.w}×{activeLayer.bbox.h} px</span>
            <span aria-hidden="true">·</span>
            <span className="text-white font-semibold">
              {activeLayer.pixelCount.toLocaleString('id-ID')} px aktif
            </span>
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
            className="min-h-[44px] px-3 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#252934] text-[#F1F5F9] flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            aria-label="Potongan berikutnya"
            onClick={() => goRelative(1)}
            className="min-h-[44px] px-3 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#252934] text-[#F1F5F9] flex items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-colors"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onEditOnCanvas(activeLayer.id)}
            className="min-h-[44px] flex-1 px-3 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#252934] text-[#F1F5F9] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <Crosshair className="w-4 h-4 text-[#E2E8F0]" />
            <span>Edit di Kanvas</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onDownloadSinglePng(activeLayer)}
          className="min-h-[46px] w-full px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] hover:from-[#FFFFFF] hover:to-[#E2E8F0] text-[#090A0D] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-md"
        >
          <Download className="w-4 h-4" />
          <span>Unduh PNG Potongan Ini ({activeLayer.name}.png)</span>
        </button>

        {downloadNotice && (
          <div role="status" className="p-2.5 rounded-xl bg-[#181B23] border border-[#343A4A] text-xs font-medium text-[#F1F5F9]">
            {downloadNotice}
          </div>
        )}
      </section>

      {/* Right: Gallery Grid of All Sliced Pieces */}
      <section className="lg:col-span-7 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Grid className="w-4 h-4 text-[#E2E8F0]" />
            <h3 className="text-base font-semibold text-[#F1F5F9]">
              Galeri Semua Potongan ({filteredLayers.length})
            </h3>
          </div>
          <div className="relative sm:w-64">
            <Search className="w-4 h-4 text-[#7C8499] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama/ID..."
              aria-label="Cari potongan layer"
              className="min-h-[42px] w-full bg-[#0D0F14] border border-[#252934] rounded-xl pl-9 pr-3 text-xs text-[#F1F5F9] placeholder:text-[#6B7280] focus:outline-none focus:border-[#E2E8F0]"
            />
          </div>
        </div>

        {/* Group Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto lg:flex-wrap pb-1">
          <button
            type="button"
            onClick={() => setGroupFilter('ALL')}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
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
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                  groupFilter === g
                    ? 'bg-[#1E222D] border-[#E2E8F0] text-white font-semibold'
                    : 'bg-[#181B23] border-[#252934] text-[#9CA3AF] hover:border-[#474F66]'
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
                    ? 'bg-[#1B1F2A] border-[#E2E8F0]'
                    : 'bg-[#0D0F14] border-[#252934] hover:border-[#474F66]'
                }`}
              >
                <div className="checkerboard-bg rounded-lg h-24 w-full flex items-center justify-center overflow-hidden p-1.5 border border-[#252934]">
                  {thumbMap[layer.id] ? (
                    <img
                      src={thumbMap[layer.id]}
                      alt={layer.name}
                      className="max-h-full max-w-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="text-[11px] font-mono-tabular text-[#9CA3AF]">#{layer.id}</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F1F5F9] truncate">{layer.name}</div>
                  <div className="text-[11px] font-mono-tabular text-[#9CA3AF]">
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
