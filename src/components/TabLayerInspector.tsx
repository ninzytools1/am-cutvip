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
      <div className="bg-[#12141A] border border-[#252934] rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-4 min-h-[360px]">
        <p className="text-sm text-[#9CA3AF]">Belum ada daftar layer. Potong gambar terlebih dahulu.</p>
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

  const countMismatch = project.layers.length !== project.targetCount;

  return (
    <div className="flex flex-col gap-4">
      {/* Top Search & Rebalance Toolbar */}
      <div className="bg-[#12141A] border border-[#252934] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7C8499] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama atau ID layer (contoh: Ahoge, Iris, 01)..."
            aria-label="Cari layer"
            className="min-h-[44px] w-full bg-[#0D0F14] border border-[#252934] rounded-xl pl-10 pr-3 text-sm text-[#F1F5F9] placeholder:text-[#6B7280] focus:outline-none focus:border-[#E2E8F0]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
          <div className="text-xs text-[#9CA3AF] font-mono-tabular">
            Total:{' '}
            <span className={countMismatch ? 'text-rose-400 font-semibold' : 'text-white font-bold'}>
              {project.layers.length}/{project.targetCount}
            </span>
          </div>

          {onCleanOrphanPixels && (
            <button
              type="button"
              onClick={onCleanOrphanPixels}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-[#F1F5F9] text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#E2E8F0]" />
              <span>Bersihkan Debu</span>
            </button>
          )}

          {countMismatch && (
            <button
              type="button"
              onClick={onAutoRebalance}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] hover:from-[#FFFFFF] hover:to-[#E2E8F0] text-[#090A0D] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Rebalance ke {project.targetCount}</span>
            </button>
          )}
        </div>
      </div>

      {orphanNotice && (
        <div role="status" className="px-4 py-2.5 rounded-xl bg-[#181B23] border border-[#343A4A] text-xs font-medium text-[#F1F5F9]">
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
              className="bg-[#12141A] border border-[#252934] rounded-2xl overflow-hidden"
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
                className="w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#181B23] transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0"
                    style={{ backgroundColor: groupInfo.color }}
                  />
                  <span className="text-sm font-semibold text-[#F1F5F9] truncate">
                    {groupInfo.title}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs text-[#9CA3AF] font-mono-tabular">
                    {groupLayers.length} layer
                  </span>
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-[#9CA3AF]" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[#9CA3AF]" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-[#1E222D] divide-y divide-[#1E222D]">
                  {groupLayers.length === 0 ? (
                    <div className="px-4 py-4 text-xs text-[#7C8499]">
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
                          className={`px-3.5 sm:px-4 py-3 flex flex-col gap-2.5 transition-colors ${
                            isSelected ? 'bg-[#1B1F2A]' : 'hover:bg-[#161922]'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                              {/* Mini Thumbnail on dark contrast stage */}
                              <div className="w-10 h-10 rounded-lg checkerboard-bg border border-[#2F3545] shrink-0 overflow-hidden flex items-center justify-center">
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
                                      className="min-h-[38px] flex-1 bg-[#090A0D] border border-[#E2E8F0] rounded-lg px-2.5 text-xs text-white focus:outline-none font-mono-tabular"
                                    />
                                    <button
                                      type="submit"
                                      className="min-h-[38px] px-3 rounded-lg bg-[#F1F5F9] text-[#090A0D] text-xs font-bold cursor-pointer"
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
                                    className="text-left text-sm font-semibold text-[#F1F5F9] hover:text-white truncate block max-w-full cursor-pointer"
                                  >
                                    {layer.name}
                                  </button>
                                )}

                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9CA3AF] font-mono-tabular mt-0.5">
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
                                    className={`inline-flex items-center gap-1 font-sans font-semibold ${
                                      statusText === 'OK' ? 'text-emerald-400' : 'text-rose-400'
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
                            </div>

                            {/* Action Buttons */}
                            <div className="flex items-center justify-end gap-0.5 shrink-0 pl-13 sm:pl-0">
                              {onPreviewSlice && (
                                <button
                                  type="button"
                                  aria-label={`Lihat potongan ${layer.name}`}
                                  title="Lihat Potongan Terpisah"
                                  onClick={() => onPreviewSlice(layer.id)}
                                  className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#232836] text-[#9CA3AF] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                                >
                                  <Images className="w-4 h-4" />
                                </button>
                              )}

                              <button
                                type="button"
                                aria-label={`Highlight ${layer.name} di kanvas`}
                                title="Highlight di Kanvas"
                                onClick={() => onHighlightOnCanvas(layer.id)}
                                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#232836] text-[#9CA3AF] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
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
                                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#232836] text-[#9CA3AF] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                              >
                                {layer.visible ? (
                                  <Eye className="w-4 h-4" />
                                ) : (
                                  <EyeOff className="w-4 h-4 text-[#5B6275]" />
                                )}
                              </button>

                              <button
                                type="button"
                                aria-label={`Split ${layer.name}`}
                                title="Belah Layer (Split)"
                                disabled={project.layers.length >= MAX_LAYERS || layer.pixelCount < 2}
                                onClick={() => onSplitLayer(layer.id)}
                                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#232836] text-[#9CA3AF] hover:text-white flex items-center justify-center cursor-pointer disabled:opacity-30 transition-colors"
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
                                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-[#232836] text-[#9CA3AF] hover:text-rose-400 flex items-center justify-center cursor-pointer disabled:opacity-30 transition-colors"
                              >
                                <Merge className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Inline Merge Selector */}
                          {isMerging && (
                            <div className="pl-13 flex flex-wrap items-center gap-2 pt-1">
                              <span className="text-xs font-medium text-[#CBD5E1]">Gabungkan ke:</span>
                              <select
                                value={mergeTargetId ?? ''}
                                onChange={(e) => setMergeTargetId(Number(e.target.value))}
                                aria-label={`Pilih target merge untuk ${layer.name}`}
                                className="min-h-[38px] flex-1 min-w-[160px] bg-[#0D0F14] border border-[#252934] rounded-lg px-2.5 text-xs text-[#F1F5F9]"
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
                                className="min-h-[38px] px-3 rounded-lg bg-[#F1F5F9] text-[#090A0D] text-xs font-bold cursor-pointer"
                              >
                                Gabung
                              </button>
                              <button
                                type="button"
                                onClick={() => setMergingFromId(null)}
                                className="min-h-[38px] px-3 rounded-lg bg-[#181B23] border border-[#252934] text-[#CBD5E1] text-xs font-medium cursor-pointer"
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
