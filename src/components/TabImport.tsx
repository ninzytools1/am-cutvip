import React, { useRef } from 'react';
import {
  Upload,
  Sparkles,
  Sliders,
  Scissors,
  Eraser,
  Grid3X3,
  UserSquare2,
  AlertTriangle,
  MessageSquareOff,
  Eye,
  ScanSearch,
} from 'lucide-react';
import type { MangaBubbleRegion } from '../core/mangaCleaner';
import { MAX_LAYERS, MIN_LAYERS } from '../core/slicer';
import type { CutMode, GridPattern } from '../core/types';

interface TabImportProps {
  imageName: string | null;
  imageWidth: number;
  imageHeight: number;
  wasDownscaled: boolean;
  previewDataUrl: string | null;
  foregroundPixels: number;
  mangaCleanEnabled: boolean;
  mangaBrightThresh: number;
  mangaFeatherRadius: number;
  mangaBubbles: MangaBubbleRegion[];
  mangaBubblesCleaned: number;
  mangaTextPixelsRemoved: number;
  ignoredBubbleIds: number[];
  showBubbleBoxes: boolean;
  compareOriginalManga: boolean;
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
  onLoadMangaSample: () => void;
  onToggleMangaClean: (enabled: boolean) => void;
  onChangeMangaBrightThresh: (val: number) => void;
  onChangeMangaFeatherRadius: (val: number) => void;
  onToggleBubbleIgnore: (bubbleId: number) => void;
  onResetIgnoredBubbles: () => void;
  onToggleShowBubbleBoxes: () => void;
  onToggleCompareOriginalManga: () => void;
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
  mangaCleanEnabled,
  mangaBrightThresh,
  mangaFeatherRadius,
  mangaBubbles,
  mangaBubblesCleaned,
  mangaTextPixelsRemoved,
  ignoredBubbleIds,
  showBubbleBoxes,
  compareOriginalManga,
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
  onLoadMangaSample,
  onToggleMangaClean,
  onChangeMangaBrightThresh,
  onChangeMangaFeatherRadius,
  onToggleBubbleIgnore,
  onResetIgnoredBubbles,
  onToggleShowBubbleBoxes,
  onToggleCompareOriginalManga,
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left column: Upload & Preview */}
      <section className="lg:col-span-5 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[#F1F5F9]">Sumber Gambar</h2>
          <button
            type="button"
            onClick={onLoadSample}
            disabled={isProcessing}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4 text-[#E2E8F0] shrink-0" />
            <span>Muat Contoh</span>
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
            <div className="checkerboard-bg rounded-xl border border-[#252934] overflow-hidden flex items-center justify-center h-64 sm:h-72 relative p-2">
              <div className="relative inline-flex items-center justify-center max-h-full max-w-full">
                <img
                  ref={previewImgRef}
                  src={previewDataUrl}
                  alt={imageName ?? 'Preview karakter'}
                  onClick={handlePreviewClick}
                  title={removeBgEnabled ? 'Ketuk area background tertutup untuk menghapusnya' : undefined}
                  className={`block max-h-[240px] sm:max-h-[272px] max-w-full w-auto h-auto object-contain ${
                    removeBgEnabled ? 'cursor-crosshair' : ''
                  }`}
                  referrerPolicy="no-referrer"
                />

                {mangaCleanEnabled &&
                  showBubbleBoxes &&
                  imageWidth > 0 &&
                  imageHeight > 0 &&
                  mangaBubbles.map((b, idx) => {
                    const isIgnored = Boolean(b.ignored) || ignoredBubbleIds.includes(b.id);
                    const left = `${(b.bbox.x / imageWidth) * 100}%`;
                    const top = `${(b.bbox.y / imageHeight) * 100}%`;
                    const width = `${(b.bbox.w / imageWidth) * 100}%`;
                    const height = `${(b.bbox.h / imageHeight) * 100}%`;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        data-testid={`manga-bubble-box-${b.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleBubbleIgnore(b.id);
                        }}
                        style={{ left, top, width, height }}
                        title={
                          isIgnored
                            ? `Balon ${idx + 1} dilewati — ketuk untuk bersihkan`
                            : `Balon ${idx + 1} dibersihkan — ketuk untuk lewati`
                        }
                        aria-label={
                          isIgnored
                            ? `Balon kata ${idx + 1} dilewati, ketuk untuk aktifkan`
                            : `Balon kata ${idx + 1} dibersihkan, ketuk untuk lewati`
                        }
                        className={`absolute rounded-lg border-2 transition-colors cursor-pointer ${
                          isIgnored
                            ? 'border-dashed border-slate-400/80 bg-slate-900/20'
                            : 'border-emerald-400/90 bg-emerald-400/10 hover:bg-emerald-400/20'
                        }`}
                      >
                        <span
                          className={`absolute -top-2 -left-1 px-1 rounded text-[10px] font-mono-tabular font-bold leading-tight ${
                            isIgnored ? 'bg-slate-700 text-slate-200' : 'bg-emerald-500 text-[#090A0D]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </button>
                    );
                  })}
              </div>

              {mangaCleanEnabled && compareOriginalManga && (
                <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-[#090A0D]/90 border border-[#323846] text-[11px] font-semibold text-amber-300 pointer-events-none">
                  Panel Asli
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA3AF] font-mono-tabular">
              <span className="truncate max-w-[200px] text-[#F1F5F9] font-sans font-semibold">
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
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 text-xs text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>
                  Gambar otomatis didownscale ke sisi maks 2048px untuk menjaga kestabilan RAM WebView Android.
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessing}
              className="min-h-[44px] w-full py-2.5 px-4 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-sm font-semibold text-[#F1F5F9] transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4 text-[#CBD5E1]" />
              <span>Ganti Gambar dari Galeri</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[248px] rounded-xl border border-dashed border-[#343A4A] hover:border-[#E2E8F0] bg-[#0D0F14] transition-colors p-6 flex flex-col items-center justify-center text-center gap-3.5 cursor-pointer"
          >
            <img
              src="/assets/aistudio/file_00000000fd488211b7840461f118c831_ea15bcf5.png"
              alt="AM Cut Studio"
              className="w-16 h-16 rounded-2xl border border-[#323846] object-cover shadow-lg"
            />
            <div>
              <p className="text-sm font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5">
                <Upload className="w-4 h-4 text-[#CBD5E1]" />
                <span>Pilih Ilustrasi PNG / JPG / WebP</span>
              </p>
              <p className="text-xs text-[#9CA3AF] mt-1">
                100% diproses lokal di perangkat · Maks sisi otomatis 2048px
              </p>
            </div>
          </button>
        )}

        {/* Pre-slice Manga Speech Bubble Text Cleaner */}
        <div className="pt-4 border-t border-[#1E222D] flex flex-col gap-3 mt-auto">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <MessageSquareOff className="w-4 h-4 text-[#E2E8F0] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F1F5F9]">Pembersih Balon Teks Manga</p>
                <p className="text-xs text-[#9CA3AF]">
                  Deteksi &amp; hapus teks dialog otomatis sebelum pemotongan layer
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={mangaCleanEnabled}
              aria-label="Toggle pembersih balon teks manga"
              onClick={() => onToggleMangaClean(!mangaCleanEnabled)}
              disabled={!previewDataUrl || isProcessing}
              className="min-h-[44px] min-w-[56px] px-2 flex items-center justify-center rounded-xl transition-colors cursor-pointer disabled:opacity-40 shrink-0"
            >
              <span
                className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center border ${
                  mangaCleanEnabled
                    ? 'bg-[#E2E8F0] border-[#FFFFFF]'
                    : 'bg-[#181B23] border-[#2F3545]'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full shadow-xs transition-transform ${
                    mangaCleanEnabled ? 'translate-x-5 bg-[#090A0D]' : 'translate-x-0 bg-[#9CA3AF]'
                  }`}
                />
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onLoadMangaSample}
              disabled={isProcessing}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0D0F14] hover:bg-[#181B23] border border-[#252934] text-xs font-semibold text-[#E2E8F0] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              Muat Contoh Panel Manga
            </button>
            {mangaCleanEnabled && previewDataUrl && (
              <span
                data-testid="manga-cleaner-summary"
                className="text-xs font-mono-tabular text-emerald-400 font-semibold"
              >
                {mangaBubblesCleaned > 0
                  ? `${mangaBubblesCleaned} balon · ${mangaTextPixelsRemoved.toLocaleString('id-ID')} px bersih`
                  : '0 balon teks terdeteksi'}
              </span>
            )}
          </div>

          {mangaCleanEnabled && (
            <div className="flex flex-col gap-2.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="import-manga-bright" className="text-[#CBD5E1] font-medium">
                  Ambang Putih Balon Kata
                </label>
                <span className="font-mono-tabular font-semibold text-white">{mangaBrightThresh}</span>
              </div>
              <input
                id="import-manga-bright"
                type="range"
                min={175}
                max={248}
                step={1}
                value={mangaBrightThresh}
                onChange={(e) => onChangeMangaBrightThresh(Number(e.target.value))}
                disabled={!previewDataUrl || isProcessing}
                className="am-slider w-full"
              />

              <div className="flex items-center justify-between text-xs">
                <label htmlFor="import-manga-feather" className="text-[#CBD5E1] font-medium">
                  Pelebaran Anti-Halo Teks
                </label>
                <span className="font-mono-tabular font-semibold text-white">{mangaFeatherRadius} px</span>
              </div>
              <input
                id="import-manga-feather"
                type="range"
                min={0}
                max={4}
                step={1}
                value={mangaFeatherRadius}
                onChange={(e) => onChangeMangaFeatherRadius(Number(e.target.value))}
                disabled={!previewDataUrl || isProcessing}
                className="am-slider w-full"
              />

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onToggleShowBubbleBoxes}
                  disabled={!previewDataUrl || isProcessing}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    showBubbleBoxes
                      ? 'bg-[#1E222D] border-[#E2E8F0] text-white'
                      : 'bg-[#0D0F14] border-[#252934] text-[#9CA3AF]'
                  }`}
                >
                  <ScanSearch className="w-3.5 h-3.5" />
                  <span>Kotak Balon ({mangaBubbles.length})</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleCompareOriginalManga}
                  disabled={!previewDataUrl || isProcessing}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    compareOriginalManga
                      ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                      : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{compareOriginalManga ? 'Menampilkan Asli' : 'Bandingkan Asli'}</span>
                </button>

                {ignoredBubbleIds.length > 0 && (
                  <button
                    type="button"
                    onClick={onResetIgnoredBubbles}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0D0F14] border border-[#252934] text-xs font-semibold text-amber-300 hover:border-amber-400/50 cursor-pointer whitespace-nowrap"
                  >
                    Aktifkan Semua ({ignoredBubbleIds.length} dilewati)
                  </button>
                )}
              </div>

              {mangaBubbles.length > 0 && (
                <p className="text-xs text-[#9CA3AF]">
                  Ketuk kotak bernomor pada preview bila ingin melewati balon tertentu agar tidak ikut dihapus.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Background removal section */}
        <div className="pt-4 border-t border-[#1E222D] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Eraser className="w-4 h-4 text-[#E2E8F0] shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#F1F5F9]">Hapus Background Otomatis</p>
                <p className="text-xs text-[#9CA3AF]">Flood-fill tepi gambar berdasarkan toleransi warna</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={removeBgEnabled}
              aria-label="Toggle hapus background otomatis"
              onClick={() => onToggleRemoveBg(!removeBgEnabled)}
              disabled={!previewDataUrl || isProcessing}
              className="min-h-[44px] min-w-[56px] px-2 flex items-center justify-center rounded-xl transition-colors cursor-pointer disabled:opacity-40"
            >
              <span
                className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center border ${
                  removeBgEnabled
                    ? 'bg-[#E2E8F0] border-[#FFFFFF]'
                    : 'bg-[#181B23] border-[#2F3545]'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full shadow-xs transition-transform ${
                    removeBgEnabled ? 'translate-x-5 bg-[#090A0D]' : 'translate-x-0 bg-[#9CA3AF]'
                  }`}
                />
              </span>
            </button>
          </div>

          {removeBgEnabled && (
            <div className="flex flex-col gap-2.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="bg-tolerance-slider" className="text-[#CBD5E1] font-medium">
                  Toleransi Warna (Aman Garis Karakter)
                </label>
                <span className="font-mono-tabular font-semibold text-white">{bgTolerance}</span>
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
              <div className="flex items-center justify-between gap-2 text-xs text-[#9CA3AF]">
                <span>Ketuk area background di preview bila ada celah tertutup</span>
                {bgSeedCount > 0 && (
                  <button
                    type="button"
                    onClick={onResetBgSeeds}
                    className="text-rose-400 font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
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
      <section className="lg:col-span-7 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-5">
        <div>
          <h2 className="text-lg font-semibold text-[#F1F5F9]">Mode Pemotongan &amp; Target Layer</h2>
          <p className="text-xs text-[#9CA3AF] mt-1">
            Setiap piksel foreground hanya dimiliki 1 layer (0% overlap, 100% utuh).
          </p>
        </div>

        {/* Mode buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Pilih mode potong">
          <button
            type="button"
            onClick={() => onChangeMode('rig80')}
            className={`min-h-[76px] text-left p-4 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
              mode === 'rig80'
                ? 'bg-[#1A1D26] border-[#E2E8F0] text-white'
                : 'bg-[#0D0F14] border-[#252934] text-[#9CA3AF] hover:border-[#474F66]'
            }`}
          >
            <UserSquare2
              className={`w-5 h-5 shrink-0 mt-0.5 ${mode === 'rig80' ? 'text-[#F8FAFC]' : 'text-[#7C8499]'}`}
            />
            <div>
              <div className="text-sm font-semibold text-[#F1F5F9]">Mode 1: Rig Karakter 80+ Layer</div>
              <p className="text-xs text-[#9CA3AF] mt-1">
                Pemetaan anatomi Grup A–G dengan Z-order &amp; Auto-Rebalance hingga {MAX_LAYERS} layer.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode('smartGrid')}
            className={`min-h-[76px] text-left p-4 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
              mode === 'smartGrid'
                ? 'bg-[#1A1D26] border-[#E2E8F0] text-white'
                : 'bg-[#0D0F14] border-[#252934] text-[#9CA3AF] hover:border-[#474F66]'
            }`}
          >
            <Grid3X3
              className={`w-5 h-5 shrink-0 mt-0.5 ${mode === 'smartGrid' ? 'text-[#F8FAFC]' : 'text-[#7C8499]'}`}
            />
            <div>
              <div className="text-sm font-semibold text-[#F1F5F9]">Mode 2: Smart Partition</div>
              <p className="text-xs text-[#9CA3AF] mt-1">
                Grid Rapi, Diagonal Dinamis, atau Voronoi Organik untuk objek/chibi/poster.
              </p>
            </div>
          </button>
        </div>

        {/* Smart Partition options */}
        {mode === 'smartGrid' && (
          <div className="pt-4 border-t border-[#1E222D] flex flex-col gap-4">
            <div>
              <span className="text-xs font-semibold text-[#CBD5E1] block mb-2">Pola Potongan</span>
              <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-[#0D0F14] border border-[#252934]">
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
                    className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      gridPattern === pat.id
                        ? 'bg-[#F1F5F9] text-[#090A0D]'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    {pat.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-xs font-semibold text-[#CBD5E1] block mb-2">Preset Cepat (Terkunci ≥ 41)</span>
              <div className="grid grid-cols-4 gap-2">
                {GRID_PRESETS.map((preset) => (
                  <button
                    key={preset.count}
                    type="button"
                    onClick={() => onChangeTargetCount(preset.count)}
                    className={`min-h-[42px] px-2 py-2 rounded-lg text-xs font-mono-tabular transition-colors cursor-pointer border ${
                      targetCount === preset.count
                        ? 'bg-[#1E222D] border-[#E2E8F0] text-white font-semibold'
                        : 'bg-[#0D0F14] border-[#252934] text-[#9CA3AF] hover:border-[#474F66]'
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
        <div className="pt-4 border-t border-[#1E222D] flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#E2E8F0]" />
              <label htmlFor="target-layer-slider" className="text-sm font-semibold text-[#F1F5F9]">
                Jumlah Target Layer
              </label>
            </div>
            <div className="flex items-baseline gap-2 font-mono-tabular">
              <span className="font-display text-2xl font-bold text-white">{targetCount}</span>
              <span className="text-xs text-[#9CA3AF]">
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

          <div className="flex items-center justify-between text-xs text-[#9CA3AF] font-mono-tabular">
            <span>Min: {MIN_LAYERS}</span>
            <button
              type="button"
              onClick={() => onChangeTargetCount(80)}
              className="text-[#E2E8F0] font-semibold hover:underline cursor-pointer py-1 px-2"
            >
              Default: 80
            </button>
            <span>Maks: {MAX_LAYERS}</span>
          </div>

          <div className="grid grid-cols-5 gap-2 pt-1">
            {QUICK_LAYER_TARGETS.map((presetCount) => (
              <button
                key={presetCount}
                type="button"
                disabled={isProcessing}
                onClick={() => onChangeTargetCount(presetCount)}
                className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-mono-tabular transition-colors cursor-pointer border ${
                  targetCount === presetCount
                    ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D] font-bold'
                    : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1] hover:border-[#474F66]'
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
            className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/35 text-xs text-rose-200 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Processing progress bar */}
        {isProcessing && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#F1F5F9] font-medium">{progressText}</span>
              <span className="font-mono-tabular font-semibold text-white">{progressPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#1E222D] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#CBD5E1] to-[#FFFFFF] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onRunSlice}
          disabled={!previewDataUrl || isProcessing}
          className="min-h-[48px] w-full py-3 px-5 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] hover:from-[#FFFFFF] hover:to-[#E2E8F0] active:scale-[0.99] text-[#090A0D] font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:from-[#181B23] disabled:to-[#181B23] disabled:text-[#5B6275] disabled:border disabled:border-[#252934] disabled:cursor-not-allowed mt-auto shadow-md"
        >
          <Scissors className="w-4 h-4" />
          <span>{isProcessing ? 'Memproses Pemotongan...' : `Potong Gambar (${targetCount} Layer)`}</span>
        </button>
      </section>
    </div>
  );
};
