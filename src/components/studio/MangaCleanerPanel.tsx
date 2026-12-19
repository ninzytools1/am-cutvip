import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Download, Eraser, RotateCcw, Sparkles, Undo2, Upload } from 'lucide-react';
import {
  cleanMangaSpeechBubblesAuto,
  generateSampleMangaPanel,
  inpaintMangaMask,
} from '../../core/mangaCleaner';
import { saveBlobCrossPlatform } from '../../core/zipStreamingExporter';

interface MangaImageState {
  name: string;
  width: number;
  height: number;
  originalRgba: Uint8ClampedArray;
  workingRgba: Uint8ClampedArray;
}

const MAX_MANGA_SIDE = 1800;

export const MangaCleanerPanel: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [manga, setManga] = useState<MangaImageState>(() => {
    const w = 640;
    const h = 900;
    const sample = generateSampleMangaPanel(w, h);
    return {
      name: 'Contoh_Panel_Manga.png',
      width: w,
      height: h,
      originalRgba: new Uint8ClampedArray(sample),
      workingRgba: new Uint8ClampedArray(sample),
    };
  });
  const [undoHistory, setUndoHistory] = useState<Uint8ClampedArray[]>([]);
  const [toolMode, setToolMode] = useState<'compare' | 'brush'>('compare');
  const [compareBlend, setCompareBlend] = useState<number>(100);
  const [brightThreshold, setBrightThreshold] = useState<number>(232);
  const [featherRadius, setFeatherRadius] = useState<number>(2);
  const [brushSize, setBrushSize] = useState<number>(18);
  const [statusNotice, setStatusNotice] = useState<string | null>(
    'Klik "Bersihkan Teks Balon Otomatis" atau pakai Kuas Hapus Manual untuk membersihkan teks/SFX.'
  );

  const isDrawingRef = useRef(false);
  const manualMaskRef = useRef<Uint8Array | null>(null);

  // Render preview canvas with Before/After blend slider
  const paintCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { width, height, originalRgba, workingRgba } = manga;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const imgData = ctx.createImageData(width, height);
    const dest = imgData.data;
    const t = toolMode === 'brush' ? 1 : compareBlend / 100;
    const total = width * height;

    if (t >= 0.99) {
      dest.set(workingRgba);
    } else if (t <= 0.01) {
      dest.set(originalRgba);
    } else {
      for (let i = 0; i < total; i++) {
        const p = i * 4;
        dest[p] = Math.round(originalRgba[p] * (1 - t) + workingRgba[p] * t);
        dest[p + 1] = Math.round(originalRgba[p + 1] * (1 - t) + workingRgba[p + 1] * t);
        dest[p + 2] = Math.round(originalRgba[p + 2] * (1 - t) + workingRgba[p + 2] * t);
        dest[p + 3] = Math.round(originalRgba[p + 3] * (1 - t) + workingRgba[p + 3] * t);
      }
    }

    ctx.putImageData(imgData, 0, 0);

    // Overlay active manual brush stroke preview while dragging
    const mask = manualMaskRef.current;
    if (mask && isDrawingRef.current) {
      ctx.save();
      ctx.fillStyle = 'rgba(241, 245, 249, 0.55)';
      for (let y = 0; y < height; y += 2) {
        const row = y * width;
        for (let x = 0; x < width; x += 2) {
          if (mask[row + x] === 1) {
            ctx.fillRect(x, y, 2, 2);
          }
        }
      }
      ctx.restore();
    }
  }, [manga, toolMode, compareBlend]);

  useEffect(() => {
    paintCanvas();
  }, [paintCanvas]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      if (Math.max(w, h) > MAX_MANGA_SIDE) {
        const s = MAX_MANGA_SIDE / Math.max(w, h);
        w = Math.round(w * s);
        h = Math.round(h * s);
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const id = ctx.getImageData(0, 0, w, h);
      c.width = 1;
      c.height = 1;

      const copy = new Uint8ClampedArray(id.data);
      setManga({
        name: file.name,
        width: w,
        height: h,
        originalRgba: copy,
        workingRgba: new Uint8ClampedArray(copy),
      });
      setUndoHistory([]);
      setCompareBlend(100);
      setStatusNotice(`Panel dimuat (${w}×${h} px). Siap dibersihkan otomatis.`);
    };
    img.src = url;
    e.target.value = '';
  };

  const handleLoadSample = () => {
    const w = 640;
    const h = 900;
    const sample = generateSampleMangaPanel(w, h);
    setManga({
      name: 'Contoh_Panel_Manga.png',
      width: w,
      height: h,
      originalRgba: new Uint8ClampedArray(sample),
      workingRgba: new Uint8ClampedArray(sample),
    });
    setUndoHistory([]);
    setCompareBlend(100);
    setStatusNotice('Contoh panel manga 2-panel dimuat.');
  };

  const handleAutoClean = () => {
    const res = cleanMangaSpeechBubblesAuto(manga.workingRgba, manga.width, manga.height, {
      bubbleBrightThreshold: brightThreshold,
      featherRadius,
    });
    if (res.textPixelsRemoved === 0) {
      setStatusNotice(
        'Tidak ditemukan teks di dalam balon putih tertutup. Coba turunkan ambang terang atau gunakan Kuas Hapus Manual.'
      );
      return;
    }

    setUndoHistory((prev) => [...prev.slice(-5), manga.workingRgba]);
    setManga((prev) => ({
      ...prev,
      workingRgba: res.cleanedRgba,
    }));
    setCompareBlend(100);
    setStatusNotice(
      `Berhasil membersihkan ${res.bubblesDetected} balon kata (${res.textPixelsRemoved.toLocaleString('id-ID')} piksel teks).`
    );
  };

  const handleUndo = () => {
    setUndoHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setManga((cur) => ({ ...cur, workingRgba: last }));
      setStatusNotice('Langkah pembersihan terakhir dibatalkan.');
      return prev.slice(0, -1);
    });
  };

  const handleReset = () => {
    setUndoHistory((prev) => [...prev.slice(-5), manga.workingRgba]);
    setManga((prev) => ({
      ...prev,
      workingRgba: new Uint8ClampedArray(prev.originalRgba),
    }));
    setCompareBlend(100);
    setStatusNotice('Gambar dikembalikan ke panel asli.');
  };

  const stampBrushAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !manualMaskRef.current) return;
    const rect = canvas.getBoundingClientRect();
    const px = Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * manga.width);
    const py = Math.round(((clientY - rect.top) / Math.max(1, rect.height)) * manga.height);
    const r = Math.max(3, brushSize);
    const r2 = r * r;
    const mask = manualMaskRef.current;
    const { width, height } = manga;

    const y0 = Math.max(0, py - r);
    const y1 = Math.min(height - 1, py + r);
    const x0 = Math.max(0, px - r);
    const x1 = Math.min(width - 1, px + r);
    for (let y = y0; y <= y1; y++) {
      const dy = y - py;
      for (let x = x0; x <= x1; x++) {
        const dx = x - px;
        if (dx * dx + dy * dy <= r2) {
          mask[y * width + x] = 1;
        }
      }
    }
    paintCanvas();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (toolMode !== 'brush') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    manualMaskRef.current = new Uint8Array(manga.width * manga.height);
    stampBrushAt(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || toolMode !== 'brush') return;
    stampBrushAt(e.clientX, e.clientY);
  };

  const finishManualStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const mask = manualMaskRef.current;
    manualMaskRef.current = null;
    if (!mask) return;

    let count = 0;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] === 1) count++;
    }
    if (count === 0) return;

    const inpainted = inpaintMangaMask(manga.workingRgba, mask, manga.width, manga.height);
    setUndoHistory((prev) => [...prev.slice(-5), manga.workingRgba]);
    setManga((prev) => ({ ...prev, workingRgba: inpainted }));
    setStatusNotice(`Kuas manual membersihkan ${count.toLocaleString('id-ID')} piksel area SFX/teks.`);
  };

  const handleDownloadPng = async () => {
    const c = document.createElement('canvas');
    c.width = manga.width;
    c.height = manga.height;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(manga.workingRgba), manga.width, manga.height), 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      c.toBlob((b) => (b ? resolve(b) : reject(new Error('Gagal membuat PNG'))), 'image/png');
    });
    c.width = 1;
    c.height = 1;
    const cleanName = manga.name.replace(/\.[^.]+$/, '') + '_clean.png';
    const saved = await saveBlobCrossPlatform(blob, cleanName);
    setStatusNotice(saved.message);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left: Interactive Manga Panel Canvas */}
      <section className="lg:col-span-7 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#F1F5F9]">Manga Panel &amp; Text Cleaner</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Hapus teks balon dialog otomatis atau sapukan kuas manual di area SFX/screentone.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0D0F14] border border-[#252934]">
            <button
              type="button"
              onClick={() => setToolMode('compare')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                toolMode === 'compare' ? 'bg-[#F1F5F9] text-[#090A0D]' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Bandingkan
            </button>
            <button
              type="button"
              onClick={() => setToolMode('brush')}
              className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                toolMode === 'brush' ? 'bg-[#F1F5F9] text-[#090A0D]' : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Kuas Manual</span>
            </button>
          </div>
        </div>

        <div className="checkerboard-bg rounded-xl border border-[#252934] h-[380px] sm:h-[440px] flex items-center justify-center overflow-hidden p-3 relative">
          <canvas
            ref={canvasRef}
            data-testid="manga-cleaner-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishManualStroke}
            onPointerCancel={finishManualStroke}
            className={`max-h-full max-w-full object-contain touch-none ${
              toolMode === 'brush' ? 'cursor-crosshair' : 'cursor-default'
            }`}
            aria-label="Kanvas pembersih teks panel manga"
          />
          <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#12141A]/95 border border-[#2F3545] text-[11px] font-mono-tabular font-medium text-[#F1F5F9] pointer-events-none">
            {manga.width}×{manga.height} px · {toolMode === 'brush' ? `Kuas ${brushSize}px` : `${compareBlend}% Bersih`}
          </span>
        </div>

        {toolMode === 'compare' ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs">
              <label htmlFor="manga-compare-slider" className="font-semibold text-[#CBD5E1]">
                Geser Bandingkan Asli vs Bersih
              </label>
              <span className="font-mono-tabular font-semibold text-white">{compareBlend}%</span>
            </div>
            <input
              id="manga-compare-slider"
              type="range"
              min={0}
              max={100}
              value={compareBlend}
              onChange={(e) => setCompareBlend(Number(e.target.value))}
              className="am-slider w-full"
            />
            <div className="flex justify-between text-xs text-[#9CA3AF]">
              <span>Panel Asli (0%)</span>
              <span>Hasil Bersih (100%)</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs">
              <label htmlFor="manga-brush-slider" className="font-semibold text-[#CBD5E1]">
                Ukuran Kuas Hapus Manual (SFX / Watermark)
              </label>
              <span className="font-mono-tabular font-semibold text-white">{brushSize} px</span>
            </div>
            <input
              id="manga-brush-slider"
              type="range"
              min={4}
              max={48}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="am-slider w-full"
            />
          </div>
        )}
      </section>

      {/* Right: Auto-Clean Controls & PNG Export */}
      <section className="lg:col-span-5 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div>
          <h3 className="text-lg font-semibold text-[#F1F5F9]">Kontrol Pembersih Panel</h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Deteksi balon kata putih tertutup lalu isi ulang mulus mengikuti warna balon lokal.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Pilih Panel Manga</span>
          </button>

          <button
            type="button"
            onClick={handleLoadSample}
            className="min-h-[42px] px-3 rounded-xl bg-[#0D0F14] hover:bg-[#181B23] border border-[#252934] text-xs font-medium text-[#CBD5E1] cursor-pointer transition-colors"
          >
            Muat Contoh Panel
          </button>
        </div>

        <div className="divide-y divide-[#1E222D] border-y border-[#1E222D]">
          <div className="py-3 flex flex-col gap-2">
            <div className="flex justify-between text-xs">
              <label htmlFor="manga-bright-thresh" className="font-semibold text-[#F1F5F9]">
                Ambang Putih Balon Kata
              </label>
              <span className="font-mono-tabular font-semibold text-white">{brightThreshold}</span>
            </div>
            <input
              id="manga-bright-thresh"
              type="range"
              min={185}
              max={248}
              value={brightThreshold}
              onChange={(e) => setBrightThreshold(Number(e.target.value))}
              className="am-slider w-full"
            />
            <p className="text-xs text-[#9CA3AF]">
              Turunkan jika balon manhwa berwarna agak krem/abu; naikkan agar screentone latar tidak ikut terdeteksi.
            </p>
          </div>

          <div className="py-3 flex flex-col gap-2">
            <div className="flex justify-between text-xs">
              <label htmlFor="manga-feather-radius" className="font-semibold text-[#F1F5F9]">
                Pelebaran Anti-Halo Teks
              </label>
              <span className="font-mono-tabular font-semibold text-white">{featherRadius} px</span>
            </div>
            <input
              id="manga-feather-radius"
              type="range"
              min={0}
              max={4}
              value={featherRadius}
              onChange={(e) => setFeatherRadius(Number(e.target.value))}
              className="am-slider w-full"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleAutoClean}
          className="min-h-[48px] w-full px-4 py-3 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] hover:from-[#FFFFFF] hover:to-[#E2E8F0] text-[#090A0D] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-md"
        >
          <Sparkles className="w-4 h-4" />
          <span>Bersihkan Teks Balon Otomatis</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoHistory.length === 0}
            className="min-h-[44px] flex-1 px-3 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#252934] text-xs font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Undo2 className="w-4 h-4" />
            <span>Undo</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="min-h-[44px] flex-1 px-3 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#252934] text-xs font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Asli</span>
          </button>
        </div>

        {statusNotice && (
          <div role="status" className="p-3 rounded-xl bg-[#181B23] border border-[#343A4A] text-xs text-[#F1F5F9]">
            {statusNotice}
          </div>
        )}

        <button
          type="button"
          onClick={handleDownloadPng}
          className="min-h-[48px] mt-auto w-full px-4 py-3 rounded-xl bg-[#181B23] hover:bg-[#F1F5F9] hover:text-[#090A0D] border border-[#2F3545] text-[#F1F5F9] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <Download className="w-4 h-4" />
          <span>Unduh PNG Bersih</span>
        </button>
      </section>
    </div>
  );
};
