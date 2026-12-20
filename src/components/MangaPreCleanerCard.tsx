import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  MessageSquareOff,
  ScanSearch,
} from 'lucide-react';
import type { MangaBubbleRegion } from '../core/mangaCleaner';

interface MangaPreCleanerCardProps {
  hasImage: boolean;
  imageWidth: number;
  imageHeight: number;
  previewDataUrl: string | null;
  mangaCleanEnabled: boolean;
  mangaBrightThresh: number;
  mangaFeatherRadius: number;
  mangaBubbles: MangaBubbleRegion[];
  mangaBubblesCleaned: number;
  mangaTextPixelsRemoved: number;
  ignoredBubbleIds: number[];
  showBubbleBoxes: boolean;
  compareOriginalManga: boolean;
  isProcessing: boolean;
  onLoadMangaSample: () => void;
  onToggleMangaClean: (enabled: boolean) => void;
  onChangeMangaBrightThresh: (val: number) => void;
  onChangeMangaFeatherRadius: (val: number) => void;
  onToggleBubbleIgnore: (bubbleId: number) => void;
  onResetIgnoredBubbles: () => void;
  onToggleShowBubbleBoxes: () => void;
  onToggleCompareOriginalManga: () => void;
}

export const MangaPreCleanerCard: React.FC<MangaPreCleanerCardProps> = ({
  hasImage,
  imageWidth,
  imageHeight,
  previewDataUrl,
  mangaCleanEnabled,
  mangaBrightThresh,
  mangaFeatherRadius,
  mangaBubbles,
  mangaBubblesCleaned,
  mangaTextPixelsRemoved,
  ignoredBubbleIds,
  showBubbleBoxes,
  compareOriginalManga,
  isProcessing,
  onLoadMangaSample,
  onToggleMangaClean,
  onChangeMangaBrightThresh,
  onChangeMangaFeatherRadius,
  onToggleBubbleIgnore,
  onResetIgnoredBubbles,
  onToggleShowBubbleBoxes,
  onToggleCompareOriginalManga,
}) => {
  const [expanded, setExpanded] = useState(false);

  const handleLoadSampleAndOpen = () => {
    setExpanded(true);
    onLoadMangaSample();
  };

  return (
    <section
      aria-label="Pembersih Balon Teks Manga"
      className="bg-[#12141A] border border-[#252934] rounded-2xl p-4 sm:px-5 flex flex-col gap-4"
    >
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <MessageSquareOff className="w-5 h-5 text-[#E2E8F0] shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h2 className="text-sm sm:text-base font-semibold text-[#F1F5F9]">
                Pembersih Balon Teks Manga
              </h2>
              {mangaCleanEnabled && hasImage && (
                <span
                  data-testid="manga-cleaner-summary"
                  className="text-xs font-mono-tabular font-semibold text-emerald-400"
                >
                  {mangaBubblesCleaned > 0
                    ? `${mangaBubblesCleaned} balon · ${mangaTextPixelsRemoved.toLocaleString('id-ID')} px bersih`
                    : '0 balon teks terdeteksi'}
                </span>
              )}
            </div>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Panel terdedikasi opsional untuk menghapus teks dialog sebelum pemotongan layer karakter.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadSampleAndOpen}
            disabled={isProcessing}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-xs font-semibold text-[#E2E8F0] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            Muat Contoh Panel Manga
          </button>
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#0D0F14] hover:bg-[#181B23] border border-[#252934] text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{expanded ? 'Tutup Panel' : 'Buka Alat'}</span>
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Expanded Dedicated Panel Workspace */}
      {expanded && (
        <div className="pt-4 border-t border-[#1E222D] grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Left: Interactive Bubble Preview (when image is loaded) */}
          <div className="lg:col-span-5 flex flex-col gap-2">
            {previewDataUrl ? (
              <div className="checkerboard-bg rounded-xl border border-[#252934] overflow-hidden flex items-center justify-center h-56 sm:h-64 relative p-2">
                <div className="relative inline-flex items-center justify-center max-h-full max-w-full">
                  <img
                    src={previewDataUrl}
                    alt="Pratinjau pembersih balon teks manga"
                    className="block max-h-[208px] sm:max-h-[240px] max-w-full w-auto h-auto object-contain"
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
                          onClick={() => onToggleBubbleIgnore(b.id)}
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
            ) : (
              <div className="rounded-xl border border-dashed border-[#343A4A] bg-[#0D0F14] h-40 p-4 flex flex-col items-center justify-center text-center gap-2">
                <p className="text-xs text-[#CBD5E1] font-medium">
                  Belum ada panel manga dimuat.
                </p>
                <p className="text-xs text-[#9CA3AF]">
                  Unggah halaman komik/manga di bawah atau klik{' '}
                  <strong className="text-white">Muat Contoh Panel Manga</strong>.
                </p>
              </div>
            )}
          </div>

          {/* Right: Cleaner Controls */}
          <div className="lg:col-span-7 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#F1F5F9]">
                  Aktifkan Pembersihan Otomatis Sebelum Potong Layer
                </p>
                <p className="text-xs text-[#9CA3AF]">
                  Garis karakter dan screentone di luar balon tetap utuh 100%.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={mangaCleanEnabled}
                aria-label="Toggle pembersih balon teks manga"
                onClick={() => onToggleMangaClean(!mangaCleanEnabled)}
                disabled={!hasImage || isProcessing}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#1E222D]">
              <div className="flex flex-col gap-2">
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
                  disabled={!hasImage || !mangaCleanEnabled || isProcessing}
                  className="am-slider w-full disabled:opacity-40"
                />
              </div>

              <div className="flex flex-col gap-2">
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
                  disabled={!hasImage || !mangaCleanEnabled || isProcessing}
                  className="am-slider w-full disabled:opacity-40"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onToggleShowBubbleBoxes}
                disabled={!hasImage || !mangaCleanEnabled || isProcessing}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                  showBubbleBoxes && mangaCleanEnabled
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
                disabled={!hasImage || !mangaCleanEnabled || isProcessing}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                  compareOriginalManga && mangaCleanEnabled
                    ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                    : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{compareOriginalManga && mangaCleanEnabled ? 'Menampilkan Asli' : 'Bandingkan Asli'}</span>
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

            {mangaCleanEnabled && mangaBubbles.length > 0 && (
              <p className="text-xs text-[#9CA3AF]">
                Ketuk kotak bernomor pada pratinjau di samping untuk melewati balon tertentu agar teksnya tetap dipertahankan.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
