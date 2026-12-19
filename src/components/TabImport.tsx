import React, { useRef } from 'react';
import { Upload, Sparkles, Sliders, Scissors, Eraser, Grid3X3, UserSquare2, AlertTriangle } from 'lucide-react';
import { MAX_LAYERS, MIN_LAYERS } from '../core/slicer';
import type { CutMode, GridPattern } from '../core/types';

interface TabImportProps {
  imageName: string | null;
  imageWidth: number;
  imageHeight: number;
  wasDownscaled: boolean;
  previewDataUrl: string | null;
  foregroundPixels: number;
  removeBgEnabled: boolean;
  bgTolerance: number;
  bgSeedCount: number;
  mode: CutMode;
  gridPattern: GridPattern;
  targetCount: number;
  isProcessing: boolean;
  progressText: string;
  progressPct: number;
  errorMsg: string | null;
  onFileSelected: (file: File) => void;
  onLoadSample: () => void;
  onToggleRemoveBg: (enabled: boolean) => void;
  onChangeBgTolerance: (tol: number) => void;
  onAddBgSeed: (pt: { x: number; y: number }) => void;
  onResetBgSeeds: () => void;
  onChangeMode: (mode: CutMode) => void;
  onChangeGridPattern: (pattern: GridPattern) => void;
  onChangeTargetCount: (count: number) => void;
  onRunSlice: () => void;
}

const GRID_PRESETS = [
  { label: '8×10', count: 80 },
  { label: '10×12', count: 120 },
  { label: '12×12', count: 144 },
  { label: '10×16', count: 160 },
];

const QUICK_LAYER_TARGETS = [48, 80, 120, 144, 160];

export const TabImport: React.FC<TabImportProps> = ({
  imageName,
  imageWidth,
  imageHeight,
  wasDownscaled,
  previewDataUrl,
  foregroundPixels,
  removeBgEnabled,
  bgTolerance,
  bgSeedCount,
  mode,
  gridPattern,
  targetCount,
  isProcessing,
  progressText,
  progressPct,
  errorMsg,
  onFileSelected,
  onLoadSample,
  onToggleRemoveBg,
  onChangeBgTolerance,
  onAddBgSeed,
  onResetBgSeeds,
  onChangeMode,
  onChangeGridPattern,
  onChangeTargetCount,
  onRunSlice,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewImgRef = useRef<HTMLImageElement>(null);

  const handlePreviewClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!removeBgEnabled || isProcessing || !previewImgRef.current || imageWidth <= 0 || imageHeight <= 0) {
      return;
    }
    const rect = previewImgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const x = Math.max(0, Math.min(imageWidth - 1, Math.round(rx * imageWidth)));
    const y = Math.max(0, Math.min(imageHeight - 1, Math.round(ry * imageHeight)));
    onAddBgSeed({ x, y });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    e.target.value = '';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left column: Upload & Preview */}
      <section className="lg:col-span-5 bg-[#12121a] border border-[#222232] rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-100">Sumber Gambar</h2>
          <button
            type="button"
            onClick={onLoadSample}
            disabled={isProcessing}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#191924] hover:bg-[#222233] border border-[#2c2c40] text-xs font-medium text-[#00f2ff] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Muat Karakter Contoh</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Pilih gambar dari galeri"
        />

        {previewDataUrl ? (
          <div className="flex flex-col gap-3">
            <div className="checkerboard-bg rounded-xl border border-[#252538] overflow-hidden flex items-center justify-center h-64 sm:h-72 relative p-2">
              <img
                ref={previewImgRef}
                src={previewDataUrl}
                alt={imageName ?? 'Preview karakter'}
                onClick={handlePreviewClick}
                title={removeBgEnabled ? 'Ketuk area background tertutup untuk menghapusnya' : undefined}
                className={`max-h-full max-w-full object-contain ${
                  removeBgEnabled ? 'cursor-crosshair' : ''
                }`}
                referrerPolicy="no-referrer"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono-tabular">
              <span className="truncate max-w-[200px] text-slate-200 font-sans font-medium">
                {imageName ?? 'Karakter'}
              </span>
              <div className="flex items-center gap-2">
                <span>
                  {imageWidth}×{imageHeight} px
                </span>
                <span aria-hidden="true">·</span>
                <span>{foregroundPixels.toLocaleString('id-ID')} px aktif</span>
              </div>
            </div>

            {wasDownscaled && (
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#ff0055]/10 border border-[#ff0055]/30 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 text-[#ff0055] shrink-0 mt-0.5" />
                <span>
                  Gambar otomatis didownscale ke sisi maks 2048px untuk menjaga kestabilan RAM WebView Android.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="min-h-[44px] w-full py-2.5 px-4 rounded-xl bg-[#191924] hover:bg-[#222233] border border-[#2b2b3d] text-sm font-medium text-slate-200 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Ganti Gambar dari Galeri</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[220px] rounded-xl border border-dashed border-[#2f2f45] hover:border-[#00f2ff]/60 bg-[#0d0d14] transition-colors p-6 flex flex-col items-center justify-center text-center gap-3 cursor-pointer"
          >
            <div className="w-12 h-12 rounded-xl bg-[#161622] border border-[#26263a] flex items-center justify-center text-[#00f2ff]">
              <Upload className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-100">Pilih Ilustrasi PNG / JPG / WebP</p>
              <p className="text-xs text-slate-400 mt-1">
                100% diproses lokal di perangkat · Maks sisi otomatis 2048px
              </p>
            </div>
          </button>
        )}

        {/* Background removal section */}
        <div className="pt-3 border-t border-[#20202e] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Eraser className="w-4 h-4 text-[#00f2ff] shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-100">Hapus Background Otomatis</p>
                <p className="text-xs text-slate-400">Flood-fill tepi gambar berdasarkan toleransi warna</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={removeBgEnabled}
              aria-label="Toggle hapus background otomatis"
              onClick={() => onToggleRemoveBg(!removeBgEnabled)}
              disabled={!previewDataUrl || isProcessing}
              className={`min-h-[44px] min-w-[56px] px-2 flex items-center justify-center rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
                removeBgEnabled ? 'text-[#00f2ff]' : 'text-slate-400'
              }`}
            >
              <span
                className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                  removeBgEnabled ? 'bg-[#00f2ff]' : 'bg-[#262638]'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full bg-[#0a0a0f] transition-transform ${
                    removeBgEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>

          {removeBgEnabled && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="bg-tolerance-slider" className="text-slate-300">
                  Toleransi Warna (Aman Garis Karakter)
                </label>
                <span className="font-mono-tabular text-[#00f2ff]">{bgTolerance}</span>
              </div>
              <input
                id="bg-tolerance-slider"
                type="range"
                min={5}
                max={60}
                step={1}
                value={bgTolerance}
                onChange={(e) => onChangeBgTolerance(Number(e.target.value))}
                disabled={!previewDataUrl || isProcessing}
                className="am-slider w-full"
              />
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>Ketuk area background di preview bila ada celah tertutup</span>
                {bgSeedCount > 0 && (
                  <button
                    type="button"
                    onClick={onResetBgSeeds}
                    className="text-[#ff0055] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Reset Titik ({bgSeedCount})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Right column: Mode & Target Layer Slider */}
      <section className="lg:col-span-7 bg-[#12121a] border border-[#222232] rounded-2xl p-4 sm:p-5 flex flex-col gap-5">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Mode Pemotongan & Target Layer</h2>
          <p className="text-xs text-slate-400 mt-1">
            Setiap piksel foreground hanya dimiliki 1 layer (0% overlap, 100% utuh).
          </p>
        </div>

        {/* Mode buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Pilih mode potong">
          <button
            type="button"
            onClick={() => onChangeMode('rig80')}
            className={`min-h-[72px] text-left p-4 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
              mode === 'rig80'
                ? 'bg-[#00f2ff]/10 border-[#00f2ff] text-slate-100'
                : 'bg-[#171722] border-[#252536] text-slate-300 hover:border-[#363650]'
            }`}
          >
            <UserSquare2
              className={`w-5 h-5 shrink-0 mt-0.5 ${mode === 'rig80' ? 'text-[#00f2ff]' : 'text-slate-400'}`}
            />
            <div>
              <div className="text-sm font-semibold">Mode 1: Rig Karakter 80+ Layer</div>
              <p className="text-xs text-slate-400 mt-1">
                Pemetaan anatomi Grup A–G dengan Z-order &amp; Auto-Rebalance hingga {MAX_LAYERS} layer.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode('smartGrid')}
            className={`min-h-[72px] text-left p-4 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
              mode === 'smartGrid'
                ? 'bg-[#00f2ff]/10 border-[#00f2ff] text-slate-100'
                : 'bg-[#171722] border-[#252536] text-slate-300 hover:border-[#363650]'
            }`}
          >
            <Grid3X3
              className={`w-5 h-5 shrink-0 mt-0.5 ${mode === 'smartGrid' ? 'text-[#00f2ff]' : 'text-slate-400'}`}
            />
            <div>
              <div className="text-sm font-semibold">Mode 2: Smart Partition</div>
              <p className="text-xs text-slate-400 mt-1">
                Grid Rapi, Diagonal Dinamis, atau Voronoi Organik untuk objek/chibi/poster.
              </p>
            </div>
          </button>
        </div>

        {/* Smart Partition options */}
        {mode === 'smartGrid' && (
          <div className="p-4 rounded-xl bg-[#0e0e16] border border-[#222232] flex flex-col gap-4">
            <div>
              <span className="text-xs font-medium text-slate-300 block mb-2">Pola Potongan</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'grid', label: 'Grid Rapi' },
                    { id: 'diagonal', label: 'Diagonal' },
                    { id: 'voronoi', label: 'Voronoi' },
                  ] as const
                ).map((pat) => (
                  <button
                    key={pat.id}
                    type="button"
                    onClick={() => onChangeGridPattern(pat.id)}
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      gridPattern === pat.id
                        ? 'bg-[#00f2ff] text-[#0a0a0f] font-semibold'
                        : 'bg-[#191924] text-slate-300 hover:bg-[#222232]'
                    }`}
                  >
                    {pat.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-xs font-medium text-slate-300 block mb-2">Preset Cepat (Terkunci ≥ 41)</span>
              <div className="grid grid-cols-4 gap-2">
                {GRID_PRESETS.map((preset) => (
                  <button
                    key={preset.count}
                    type="button"
                    onClick={() => onChangeTargetCount(preset.count)}
                    className={`min-h-[44px] px-2 py-2 rounded-lg text-xs font-mono-tabular transition-colors cursor-pointer ${
                      targetCount === preset.count
                        ? 'bg-[#00f2ff]/20 border border-[#00f2ff] text-[#00f2ff] font-semibold'
                        : 'bg-[#191924] border border-[#252536] text-slate-300 hover:border-[#363650]'
                    }`}
                  >
                    {preset.label} · {preset.count}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Target layer slider 41 - 160 (default 80, supports 120+) */}
        <div className="p-4 rounded-xl bg-[#0e0e16] border border-[#222232] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#00f2ff]" />
              <label htmlFor="target-layer-slider" className="text-sm font-medium text-slate-100">
                Jumlah Target Layer
              </label>
            </div>
            <div className="flex items-baseline gap-2 font-mono-tabular">
              <span className="text-2xl font-bold text-[#00f2ff]">{targetCount}</span>
              <span className="text-xs text-slate-400">
                layer ({MIN_LAYERS}–{MAX_LAYERS})
              </span>
            </div>
          </div>

          <input
            id="target-layer-slider"
            type="range"
            min={MIN_LAYERS}
            max={MAX_LAYERS}
            step={1}
            value={targetCount}
            onChange={(e) => onChangeTargetCount(Number(e.target.value))}
            disabled={isProcessing}
            className="am-slider w-full"
          />

          <div className="flex items-center justify-between text-xs text-slate-400 font-mono-tabular">
            <span>Min: {MIN_LAYERS}</span>
            <button
              type="button"
              onClick={() => onChangeTargetCount(80)}
              className="text-[#00f2ff] hover:underline cursor-pointer py-1 px-2"
            >
              Default: 80
            </button>
            <span>Maks: {MAX_LAYERS}</span>
          </div>

          <div className="grid grid-cols-5 gap-1.5 pt-1">
            {QUICK_LAYER_TARGETS.map((presetCount) => (
              <button
                key={presetCount}
                type="button"
                disabled={isProcessing}
                onClick={() => onChangeTargetCount(presetCount)}
                className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-mono-tabular transition-colors cursor-pointer ${
                  targetCount === presetCount
                    ? 'bg-[#00f2ff] text-[#0a0a0f] font-semibold'
                    : 'bg-[#171722] border border-[#252536] text-slate-300 hover:border-[#3b3b54]'
                }`}
              >
                {presetCount}
              </button>
            ))}
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-[#ff0055]/15 border border-[#ff0055]/50 text-xs text-rose-200 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-[#ff0055] shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Processing progress bar */}
        {isProcessing && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-200">{progressText}</span>
              <span className="font-mono-tabular text-[#00f2ff]">{progressPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#1a1a28] overflow-hidden">
              <div
                className="h-full bg-[#00f2ff] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onRunSlice}
          disabled={!previewDataUrl || isProcessing}
          className="min-h-[48px] w-full py-3 px-5 rounded-xl bg-[#00f2ff] hover:bg-[#33f5ff] active:scale-[0.99] text-[#0a0a0f] font-semibold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:bg-[#191924] disabled:text-slate-500 disabled:border disabled:border-[#27273a] disabled:cursor-not-allowed mt-auto"
        >
          <Scissors className="w-4 h-4" />
          <span>{isProcessing ? 'Memproses Pemotongan...' : `Potong Gambar (${targetCount} Layer)`}</span>
        </button>
      </section>
    </div>
  );
};
