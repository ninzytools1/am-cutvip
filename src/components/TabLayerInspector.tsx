import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Search,
  Eye,
  EyeOff,
  Crosshair,
  Split,
  Merge,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Images,
  Sparkles,
} from 'lucide-react';
import { GROUP_ORDER, GROUPS } from '../core/rigDefinitions';
import { MAX_LAYERS, MIN_LAYERS, sanitizeAsciiName } from '../core/slicer';
import type { GroupId, LayerMetadata, SliceProject, ValidationReport } from '../core/types';

interface TabLayerInspectorProps {
  project: SliceProject | null;
  validation: ValidationReport | null;
  selectedLayerId: number | null;
  onHighlightOnCanvas: (layerId: number) => void;
  onToggleVisibility: (layerId: number) => void;
  onRenameLayer: (layerId: number, newName: string) => void;
  onSplitLayer: (layerId: number) => void;
  onMergeLayer: (fromLayerId: number, intoLayerId: number) => void;
  onAutoRebalance: () => void;
  onPreviewSlice?: (layerId: number) => void;
  onCleanOrphanPixels?: () => void;
  orphanNotice?: string | null;
  onGoImport: () => void;
}

/**
 * Generates compact 40x40 cropped data URLs using ONE shared scratch canvas
 * solely for visible layers inside opened accordion groups (Android RAM safe).
 */
function renderMiniThumbnail(
  scratchCanvas: HTMLCanvasElement,
  project: SliceProject,
  layer: LayerMetadata
): string {
  const { width, sourceData, labelMap } = project;
  const { x: bx, y: by, w: bw, h: bh } = layer.bbox;
  if (bw <= 0 || bh <= 0) return '';

  const thumbSize = 40;
  scratchCanvas.width = thumbSize;
  scratchCanvas.height = thumbSize;
  const ctx = scratchCanvas.getContext('2d');
  if (!ctx) return '';

  // Create cropped temp bitmap on a second tiny step? No, draw directly into ImageData scaled nearest/bilinear
  const scale = Math.min((thumbSize - 4) / bw, (thumbSize - 4) / bh);
  const drawW = Math.max(1, Math.round(bw * scale));
  const drawH = Math.max(1, Math.round(bh * scale));
  const offX = Math.floor((thumbSize - drawW) / 2);
  const offY = Math.floor((thumbSize - drawH) / 2);

  const imgData = ctx.createImageData(thumbSize, thumbSize);
  const dest = imgData.data;

  for (let ty = 0; ty < drawH; ty++) {
    const sy = by + Math.min(bh - 1, Math.floor(ty / scale));
    const sRow = sy * width;
    const dRow = (offY + ty) * thumbSize;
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
  return scratchCanvas.toDataURL('image/png');
}

export const TabLayerInspector: React.FC<TabLayerInspectorProps> = ({
  project,
  validation,
  selectedLayerId,
  onHighlightOnCanvas,
  onToggleVisibility,
  onRenameLayer,
  onSplitLayer,
  onMergeLayer,
  onAutoRebalance,
  onPreviewSlice,
  onCleanOrphanPixels,
  orphanNotice,
  onGoImport,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedGroups, setExpandedGroups] = useState<Record<GroupId, boolean>>({
    A: true,
    B: false,
    C: false,
    D: false,
    E: false,
    F: false,
    G: false,
  });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  const [mergingFromId, setMergingFromId] = useState<number | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<number | null>(null);
  const [thumbs, setThumbs] = useState<Record<number, string>>({});

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const groupedLayers = useMemo(() => {
    const map: Record<GroupId, LayerMetadata[]> = {
      A: [],
      B: [],
      C: [],
      D: [],
      E: [],
      F: [],
      G: [],
    };
    if (!project) return map;
    for (const l of project.layers) {
      if (
        normalizedQuery.length > 0 &&
        !l.name.toLowerCase().includes(normalizedQuery) &&
        !String(l.id).includes(normalizedQuery)
      ) {
        continue;
      }
      map[l.group].push(l);
    }
    return map;
  }, [project, normalizedQuery]);

  // Lazily render thumbnails only for expanded groups (or filtered search results) using ONE scratch canvas
  useEffect(() => {
    if (!project) {
      setThumbs({});
      return;
    }
    const scratch = document.createElement('canvas');
    const nextThumbs: Record<number, string> = {};
    for (const g of GROUP_ORDER) {
      const isOpen = expandedGroups[g] || normalizedQuery.length > 0;
      if (!isOpen) continue;
      for (const l of groupedLayers[g]) {
        nextThumbs[l.id] = renderMiniThumbnail(scratch, project, l);
      }
    }
    scratch.width = 1;
    scratch.height = 1;
    setThumbs(nextThumbs);
  }, [project, expandedGroups, groupedLayers, normalizedQuery]);

  if (!project) {
    return (
      <div className="bg-[#12121a] border border-[#222232] rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-4 min-h-[360px]">
        <p className="text-sm text-slate-300">Belum ada daftar layer. Potong gambar terlebih dahulu.</p>
        <button
          type="button"
          onClick={onGoImport}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00f2ff] text-[#0a0a0f] text-sm font-semibold cursor-pointer"
        >
          Buka Tab Import & Mode
        </button>
      </div>
    );
  }

  const countMismatch = project.layers.length !== project.targetCount;

  return (
    <div className="flex flex-col gap-4">
      {/* Top Search & Rebalance Toolbar */}
      <div className="bg-[#12121a] border border-[#222232] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama atau ID layer (contoh: Ahoge, Iris, 01)..."
            aria-label="Cari layer"
            className="min-h-[44px] w-full bg-[#0d0d14] border border-[#27273a] rounded-xl pl-10 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00f2ff]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
          <div className="text-xs text-slate-300 font-mono-tabular">
            Total:{' '}
            <span className={countMismatch ? 'text-[#ff0055] font-semibold' : 'text-[#00f2ff] font-semibold'}>
              {project.layers.length}/{project.targetCount}
            </span>
          </div>

          {onCleanOrphanPixels && (
            <button
              type="button"
              onClick={onCleanOrphanPixels}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#191924] hover:bg-[#232334] border border-[#2d2d44] hover:border-[#00f2ff] text-slate-100 text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#00f2ff]" />
              <span>Bersihkan Debu</span>
            </button>
          )}

          {countMismatch && (
            <button
              type="button"
              onClick={onAutoRebalance}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#ff0055] hover:bg-[#ff226e] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Rebalance ke {project.targetCount}</span>
            </button>
          )}
        </div>
      </div>

      {orphanNotice && (
        <div role="status" className="px-4 py-2.5 rounded-xl bg-[#00f2ff]/10 border border-[#00f2ff]/35 text-xs text-[#00f2ff]">
          {orphanNotice}
        </div>
      )}

      {/* Grouped Accordion (Grup A-G) */}
      <div className="flex flex-col gap-3">
        {GROUP_ORDER.map((groupId) => {
          const groupLayers = groupedLayers[groupId];
          const groupInfo = GROUPS[groupId];
          const isOpen = expandedGroups[groupId] || normalizedQuery.length > 0;

          if (normalizedQuery.length > 0 && groupLayers.length === 0) return null;

          return (
            <section
              key={groupId}
              className="bg-[#12121a] border border-[#222232] rounded-2xl overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() =>
                  setExpandedGroups((prev) => ({
                    ...prev,
                    [groupId]: !prev[groupId],
                  }))
                }
                className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#171722] transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0"
                    style={{ backgroundColor: groupInfo.color }}
                  />
                  <span className="text-sm font-semibold text-slate-100 truncate">
                    {groupInfo.title}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs text-slate-400 font-mono-tabular">
                    {groupLayers.length} layer
                  </span>
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-[#1e1e2c] divide-y divide-[#1b1b28]">
                  {groupLayers.length === 0 ? (
                    <div className="px-4 py-4 text-xs text-slate-500">
                      Tidak ada layer aktif di grup ini (telah di-rebalance ke grup terdekat).
                    </div>
                  ) : (
                    groupLayers.map((layer) => {
                      const issues = validation?.perLayerIssues[layer.id] ?? [];
                      const isSelected = selectedLayerId === layer.id;
                      const isEditing = editingId === layer.id;
                      const isMerging = mergingFromId === layer.id;

                      const statusText =
                        issues.includes('empty')
                          ? 'Kosong'
                          : issues.includes('duplicate')
                          ? 'Dobel'
                          : 'OK';

                      return (
                        <div
                          key={layer.id}
                          className={`px-3 sm:px-4 py-3 flex flex-col gap-2.5 transition-colors ${
                            isSelected ? 'bg-[#00f2ff]/5' : 'hover:bg-[#151520]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            {/* Mini Thumbnail */}
                            <div className="w-10 h-10 rounded-lg checkerboard-bg border border-[#2a2a3c] shrink-0 overflow-hidden flex items-center justify-center">
                              {thumbs[layer.id] ? (
                                <img
                                  src={thumbs[layer.id]}
                                  alt={layer.name}
                                  className="w-full h-full object-contain"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <span
                                  className="w-4 h-4 rounded-sm"
                                  style={{ backgroundColor: layer.color }}
                                />
                              )}
                            </div>

                            {/* Name & Clean Unboxed Metadata */}
                            <div className="flex-1 min-w-0">
                              {isEditing ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    onRenameLayer(layer.id, sanitizeAsciiName(draftName));
                                    setEditingId(null);
                                  }}
                                  className="flex items-center gap-2"
                                >
                                  <input
                                    type="text"
                                    value={draftName}
                                    onChange={(e) => setDraftName(e.target.value)}
                                    aria-label={`Rename ${layer.name}`}
                                    autoFocus
                                    className="min-h-[38px] flex-1 bg-[#0a0a0f] border border-[#00f2ff] rounded-lg px-2.5 text-xs text-slate-100 focus:outline-none font-mono-tabular"
                                  />
                                  <button
                                    type="submit"
                                    className="min-h-[38px] px-3 rounded-lg bg-[#00f2ff] text-[#0a0a0f] text-xs font-semibold cursor-pointer"
                                  >
                                    Simpan
                                  </button>
                                </form>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingId(layer.id);
                                    setDraftName(layer.name);
                                  }}
                                  title="Ketuk untuk rename aman (ASCII)"
                                  className="text-left text-sm font-medium text-slate-100 hover:text-[#00f2ff] truncate block max-w-full cursor-pointer"
                                >
                                  {layer.name}
                                </button>
                              )}

                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 font-mono-tabular mt-0.5">
                                <span>ID #{String(layer.id).padStart(2, '0')}</span>
                                <span aria-hidden="true">·</span>
                                <span>Z:{layer.zOrder}</span>
                                <span aria-hidden="true">·</span>
                                <span>{layer.pixelCount.toLocaleString('id-ID')} px</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {layer.bbox.w}×{layer.bbox.h}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`inline-flex items-center gap-1 font-sans font-medium ${
                                    statusText === 'OK' ? 'text-emerald-400' : 'text-[#ff0055]'
                                  }`}
                                >
                                  {statusText === 'OK' ? (
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                  ) : (
                                    <AlertCircle className="w-3.5 h-3.5" />
                                  )}
                                  {statusText}
                                </span>
                              </div>
                            </div>

                            {/* Action Buttons */}
                            <div className="flex items-center gap-1 shrink-0">
                              {onPreviewSlice && (
                                <button
                                  type="button"
                                  aria-label={`Lihat potongan ${layer.name}`}
                                  title="Lihat Potongan Terpisah"
                                  onClick={() => onPreviewSlice(layer.id)}
                                  className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#222233] text-slate-300 hover:text-[#00f2ff] flex items-center justify-center cursor-pointer"
                                >
                                  <Images className="w-4 h-4" />
                                </button>
                              )}

                              <button
                                type="button"
                                aria-label={`Highlight ${layer.name} di kanvas`}
                                title="Highlight di Kanvas"
                                onClick={() => onHighlightOnCanvas(layer.id)}
                                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#222233] text-slate-300 hover:text-[#00f2ff] flex items-center justify-center cursor-pointer"
                              >
                                <Crosshair className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                aria-label={
                                  layer.visible ? `Sembunyikan ${layer.name}` : `Tampilkan ${layer.name}`
                                }
                                title={layer.visible ? 'Sembunyikan' : 'Tampilkan'}
                                onClick={() => onToggleVisibility(layer.id)}
                                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#222233] text-slate-300 flex items-center justify-center cursor-pointer"
                              >
                                {layer.visible ? (
                                  <Eye className="w-4 h-4" />
                                ) : (
                                  <EyeOff className="w-4 h-4 text-slate-500" />
                                )}
                              </button>

                              <button
                                type="button"
                                aria-label={`Split ${layer.name}`}
                                title="Belah Layer (Split)"
                                disabled={project.layers.length >= MAX_LAYERS || layer.pixelCount < 2}
                                onClick={() => onSplitLayer(layer.id)}
                                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#222233] text-slate-300 hover:text-[#00f2ff] flex items-center justify-center cursor-pointer disabled:opacity-30"
                              >
                                <Split className="w-4 h-4" />
                              </button>

                              <button
                                type="button"
                                aria-label={`Merge ${layer.name}`}
                                title="Gabung Layer (Merge)"
                                disabled={project.layers.length <= MIN_LAYERS}
                                onClick={() => {
                                  if (isMerging) {
                                    setMergingFromId(null);
                                  } else {
                                    const fallbackTarget =
                                      project.layers.find((other) => other.id !== layer.id)?.id ?? null;
                                    setMergingFromId(layer.id);
                                    setMergeTargetId(fallbackTarget);
                                  }
                                }}
                                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#222233] text-slate-300 hover:text-[#ff0055] flex items-center justify-center cursor-pointer disabled:opacity-30"
                              >
                                <Merge className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Inline Merge Selector */}
                          {isMerging && (
                            <div className="pl-13 flex flex-wrap items-center gap-2 pt-1">
                              <span className="text-xs text-slate-300">Gabungkan ke:</span>
                              <select
                                value={mergeTargetId ?? ''}
                                onChange={(e) => setMergeTargetId(Number(e.target.value))}
                                aria-label={`Pilih target merge untuk ${layer.name}`}
                                className="min-h-[38px] flex-1 min-w-[160px] bg-[#0a0a0f] border border-[#2c2c40] rounded-lg px-2.5 text-xs text-slate-100"
                              >
                                {project.layers
                                  .filter((other) => other.id !== layer.id)
                                  .map((other) => (
                                    <option key={other.id} value={other.id}>
                                      {other.name}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  if (mergeTargetId !== null) {
                                    onMergeLayer(layer.id, mergeTargetId);
                                    setMergingFromId(null);
                                  }
                                }}
                                className="min-h-[38px] px-3 rounded-lg bg-[#ff0055] text-white text-xs font-semibold cursor-pointer"
                              >
                                Gabung
                              </button>
                              <button
                                type="button"
                                onClick={() => setMergingFromId(null)}
                                className="min-h-[38px] px-3 rounded-lg bg-[#1d1d2b] text-slate-300 text-xs cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
};
