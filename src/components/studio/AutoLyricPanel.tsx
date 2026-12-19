import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Music, Pause, Play, RotateCcw, Timer, Upload } from 'lucide-react';
import {
  buildLyricSegments,
  generateLyricAlightMotionXML,
  parseAutoLyrics,
  type LyricLine,
  type LyricMotionPreset,
  type LyricSplitMode,
} from '../../core/lyricXmlGenerator';
import { validateXML } from '../../core/validator';
import { CANVAS_ASPECT_PRESETS, type CanvasAspectPreset } from '../../core/xmlCanvasResizer';
import { saveBlobCrossPlatform } from '../../core/zipStreamingExporter';

const SAMPLE_LRC = `[00:00.50]Cahaya malam menyapa
[00:02.80]Langkah kecil di bawah bintang
[00:05.20]Jangan ragu terus melangkah
[00:07.90]Menuju mimpi yang nyata`;

function formatMsLabel(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const m = Math.floor(safe / 60000);
  const s = Math.floor((safe % 60000) / 1000);
  const cs = Math.floor((safe % 1000) / 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export const AutoLyricPanel: React.FC = () => {
  const lyricFileRef = useRef<HTMLInputElement>(null);
  const audioFileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const [rawText, setRawText] = useState<string>(SAMPLE_LRC);
  const [detectedFormat, setDetectedFormat] = useState<'lrc' | 'srt' | 'plain'>('lrc');
  const [lines, setLines] = useState<LyricLine[]>(() => parseAutoLyrics(SAMPLE_LRC).lines);

  // XML output styling options
  const [aspectId, setAspectId] = useState<Exclude<CanvasAspectPreset, 'custom'>>('9:16');
  const [splitMode, setSplitMode] = useState<LyricSplitMode>('line');
  const [motionPreset, setMotionPreset] = useState<LyricMotionPreset>('pop');
  const [fontName, setFontName] = useState<string>('Montserrat-Bold');
  const [fontSize, setFontSize] = useState<number>(48);
  const [textColorHex, setTextColorHex] = useState<string>('#FFFFFF');
  const [yPosPct, setYPosPct] = useState<number>(72);

  // Tap-Sync Stopwatch & Optional Audio state
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState<string | null>(null);
  const [isTapping, setIsTapping] = useState(false);
  const [tapCursor, setTapCursor] = useState(0);
  const [clockMs, setClockMs] = useState(0);
  const tapOriginPerfRef = useRef<number>(0);

  const [notice, setNotice] = useState<string | null>(null);

  const applyRawLyrics = useCallback((text: string) => {
    setRawText(text);
    const parsed = parseAutoLyrics(text, 2400);
    setDetectedFormat(parsed.format);
    setLines(parsed.lines);
    setTapCursor(0);
  }, []);

  // Clean up object URL on unmount or audio change
  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  // Stopwatch ticker while Tap-Sync is running
  useEffect(() => {
    if (!isTapping) return;
    let rafId = 0;
    const tick = () => {
      const audioEl = audioRef.current;
      if (audioEl && audioUrl && !audioEl.paused) {
        setClockMs(Math.round(audioEl.currentTime * 1000));
      } else {
        setClockMs(Math.round(performance.now() - tapOriginPerfRef.current));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isTapping, audioUrl]);

  const startTapSync = () => {
    setTapCursor(0);
    setClockMs(0);
    tapOriginPerfRef.current = performance.now();
    if (audioRef.current && audioUrl) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => {});
    }
    setIsTapping(true);
    setNotice('Mode Tap-Sync aktif: ketuk "Tap Baris" tepat saat lirik mulai dinyanyikan.');
  };

  const stopTapSync = () => {
    setIsTapping(false);
    if (audioRef.current && audioUrl) {
      audioRef.current.pause();
    }
    setNotice('Mode Tap-Sync dijeda. Anda tetap dapat menggeser timing (-0.1s / +0.1s) di daftar baris.');
  };

  const recordTapStep = useCallback(() => {
    if (!isTapping || lines.length === 0 || tapCursor >= lines.length) return;
    const audioEl = audioRef.current;
    const nowMs =
      audioEl && audioUrl && !audioEl.paused
        ? Math.round(audioEl.currentTime * 1000)
        : Math.round(performance.now() - tapOriginPerfRef.current);

    setLines((prev) => {
      const next = prev.map((l) => ({ ...l }));
      const idx = tapCursor;
      next[idx].startMs = nowMs;
      if (idx > 0) {
        next[idx - 1].endMs = Math.max(next[idx - 1].startMs + 180, nowMs);
      }
      if (idx === next.length - 1) {
        next[idx].endMs = nowMs + 2600;
      } else if (next[idx].endMs <= nowMs) {
        next[idx].endMs = nowMs + 2400;
      }
      return next;
    });

    const nextIdx = tapCursor + 1;
    setTapCursor(nextIdx);
    if (nextIdx >= lines.length) {
      setIsTapping(false);
      if (audioRef.current && audioUrl) audioRef.current.pause();
      setNotice(`Semua ${lines.length} baris berhasil di-tap sinkronisasi!`);
    }
  }, [isTapping, lines.length, tapCursor, audioUrl]);

  const handleNudgeLine = (idx: number, deltaMs: number) => {
    setLines((prev) =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        const newStart = Math.max(0, l.startMs + deltaMs);
        const newEnd = Math.max(newStart + 200, l.endMs + deltaMs);
        return { ...l, startMs: newStart, endMs: newEnd };
      })
    );
  };

  const handleUploadLyricFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        applyRawLyrics(reader.result);
        setNotice(`File lirik ${file.name} berhasil dimuat.`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleUploadAudioFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const nextUrl = URL.createObjectURL(file);
    setAudioUrl(nextUrl);
    setAudioName(file.name);
    setNotice(`Audio dimuat: ${file.name}. Tekan Mulai Tap untuk menyinkronkan lagu.`);
    e.target.value = '';
  };

  const targetDim = useMemo(
    () => CANVAS_ASPECT_PRESETS.find((p) => p.id === aspectId) ?? CANVAS_ASPECT_PRESETS[0],
    [aspectId]
  );

  const segments = useMemo(() => buildLyricSegments(lines, splitMode), [lines, splitMode]);

  const generatedXml = useMemo(() => {
    if (lines.length === 0) return null;
    return generateLyricAlightMotionXML(lines, {
      width: targetDim.width,
      height: targetDim.height,
      fps: 60,
      splitMode,
      motionPreset,
      fontName,
      fontSize,
      textColorHex,
      yPositionPercent: yPosPct,
    });
  }, [lines, targetDim, splitMode, motionPreset, fontName, fontSize, textColorHex, yPosPct]);

  const handleDownloadLyricXml = async () => {
    if (!generatedXml || lines.length === 0) return;
    const check = validateXML(generatedXml.xml);
    if (!check.valid) {
      setNotice(check.errorMessage ?? 'XML lirik gagal divalidasi.');
      return;
    }
    const blob = new Blob([generatedXml.xml], { type: 'application/xml;charset=utf-8' });
    const filename = `lirik_am_${splitMode === 'word' ? 'per_kata' : 'per_baris'}.xml`;
    const saved = await saveBlobCrossPlatform(blob, filename);
    setNotice(saved.message);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left: Lyrics Input + Audio + Tap-Sync Studio */}
      <section className="lg:col-span-6 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#F1F5F9]">Auto-Lyric to XML</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Impor .lrc / .srt atau tempel lirik + Tap-Sync irama lagu ke layer teks Alight Motion.
            </p>
          </div>
          <span className="text-xs font-mono-tabular font-semibold text-[#E2E8F0]">
            Format: {detectedFormat.toUpperCase()} · {lines.length} baris
          </span>
        </div>

        {/* File imports */}
        <div className="flex flex-wrap gap-2">
          <input
            ref={lyricFileRef}
            type="file"
            accept=".lrc,.srt,.txt,text/plain"
            onChange={handleUploadLyricFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => lyricFileRef.current?.click()}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Impor .LRC / .SRT</span>
          </button>

          <input
            ref={audioFileRef}
            type="file"
            accept="audio/*"
            onChange={handleUploadAudioFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => audioFileRef.current?.click()}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Music className="w-3.5 h-3.5" />
            <span>{audioName ? 'Ganti Audio' : 'Muat Audio Lagu'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              applyRawLyrics(SAMPLE_LRC);
              setNotice('Contoh lirik .lrc dimuat.');
            }}
            className="min-h-[42px] px-3 rounded-xl bg-[#0D0F14] hover:bg-[#181B23] border border-[#252934] text-xs font-medium text-[#CBD5E1] cursor-pointer transition-colors"
          >
            Contoh .LRC
          </button>
        </div>

        {audioUrl && (
          <div className="flex flex-col gap-1">
            <span className="text-xs text-[#9CA3AF] truncate">{audioName}</span>
            <audio ref={audioRef} src={audioUrl} controls className="w-full h-9" />
          </div>
        )}

        {/* Raw Lyric Textarea */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="lyric-raw-input" className="text-xs font-semibold text-[#CBD5E1]">
            Teks Lirik (.lrc, .srt, atau teks biasa per baris)
          </label>
          <textarea
            id="lyric-raw-input"
            value={rawText}
            onChange={(e) => applyRawLyrics(e.target.value)}
            rows={5}
            spellCheck={false}
            placeholder="Tempel lirik lagu di sini..."
            className="w-full rounded-xl bg-[#090A0D] border border-[#252934] p-3 text-xs font-mono-tabular text-[#E2E8F0] focus:outline-none focus:border-[#E2E8F0] resize-y"
          />
        </div>

        {/* Real-Time Tap-Sync Pad */}
        <div className="pt-3 border-t border-[#1E222D] flex flex-col gap-2.5 mt-auto">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#F1F5F9] flex items-center gap-1.5">
              <Timer className="w-4 h-4 text-[#E2E8F0]" />
              <span>Tap-Sync Irama Manual</span>
            </span>
            <span className="font-mono-tabular font-semibold text-white">
              {formatMsLabel(clockMs)} · Baris {Math.min(tapCursor + 1, Math.max(1, lines.length))}/{lines.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={isTapping ? stopTapSync : startTapSync}
              disabled={lines.length === 0}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer border transition-colors ${
                isTapping
                  ? 'bg-[#1E222D] border-[#E2E8F0] text-white'
                  : 'bg-[#181B23] border-[#2F3545] text-[#F1F5F9] hover:border-[#E2E8F0]'
              }`}
            >
              {isTapping ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isTapping ? 'Hentikan' : 'Mulai Tap'}</span>
            </button>

            <button
              type="button"
              onClick={recordTapStep}
              disabled={!isTapping || tapCursor >= lines.length}
              className={`min-h-[44px] flex-1 px-4 rounded-xl text-xs font-bold transition-colors ${
                isTapping && tapCursor < lines.length
                  ? 'bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] text-[#090A0D] cursor-pointer shadow-sm'
                  : 'bg-[#181B23] border border-[#252934] text-[#64748B] cursor-not-allowed'
              }`}
            >
              {isTapping && lines[tapCursor]
                ? `Tap: "${lines[tapCursor].text.slice(0, 26)}"`
                : 'Tap Baris Berikutnya'}
            </button>

            <button
              type="button"
              onClick={() => {
                setTapCursor(0);
                setClockMs(0);
                setIsTapping(false);
              }}
              aria-label="Reset posisi tap"
              className="min-h-[44px] px-3 rounded-xl bg-[#0D0F14] border border-[#252934] text-[#CBD5E1] hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Right: Split Mode, AM Style Options, Segment Timeline & XML Export */}
      <section className="lg:col-span-6 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-[#F1F5F9]">Pengaturan Layer Teks &amp; Timing</h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Terbentuk <strong className="text-white font-mono-tabular">{segments.length}</strong> layer teks siap ekspor.
            </p>
          </div>
        </div>

        {/* Split Mode & Aspect */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[#CBD5E1]">Mode Potong Lirik</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0D0F14] border border-[#252934]">
              <button
                type="button"
                onClick={() => setSplitMode('line')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  splitMode === 'line' ? 'bg-[#F1F5F9] text-[#090A0D]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                Per Baris
              </button>
              <button
                type="button"
                onClick={() => setSplitMode('word')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  splitMode === 'word' ? 'bg-[#F1F5F9] text-[#090A0D]' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                Per Kata
              </button>
            </div>
          </div>

          <label className="flex flex-col gap-1.5 text-xs">
            <span className="font-semibold text-[#CBD5E1]">Rasio Kanvas XML</span>
            <select
              value={aspectId}
              onChange={(e) => setAspectId(e.target.value as Exclude<CanvasAspectPreset, 'custom'>)}
              className="min-h-[44px] px-3 rounded-xl bg-[#0D0F14] border border-[#252934] text-xs font-medium text-white cursor-pointer"
            >
              {CANVAS_ASPECT_PRESETS.slice(0, 3).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.subLabel})
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Motion Preset */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[#CBD5E1]">Animasi Masuk Teks</span>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'none', label: 'Statis' },
                { id: 'pop', label: 'Pop' },
                { id: 'slideUp', label: 'Slide Naik' },
                { id: 'beat', label: 'Beat' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMotionPreset(m.id)}
                className={`min-h-[38px] px-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                  motionPreset === m.id
                    ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                    : 'bg-[#181B23] border-[#252934] text-[#CBD5E1] hover:border-[#474F66]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Font, Size, Color, Vertical Pos */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-[#CBD5E1] font-semibold">Font</span>
            <select
              value={fontName}
              onChange={(e) => setFontName(e.target.value)}
              className="min-h-[40px] px-2 rounded-lg bg-[#0D0F14] border border-[#252934] text-xs text-white"
            >
              <option value="Montserrat-Bold">Montserrat Bold</option>
              <option value="PlusJakartaSans-Bold">Jakarta Bold</option>
              <option value="Roboto-Bold">Roboto Bold</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[#CBD5E1] font-semibold">Ukuran</span>
            <input
              type="number"
              min={16}
              max={160}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="min-h-[40px] px-2.5 rounded-lg bg-[#0D0F14] border border-[#252934] text-xs font-mono-tabular text-white"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[#CBD5E1] font-semibold">Posisi Y (%)</span>
            <input
              type="number"
              min={10}
              max={90}
              value={yPosPct}
              onChange={(e) => setYPosPct(Number(e.target.value))}
              className="min-h-[40px] px-2.5 rounded-lg bg-[#0D0F14] border border-[#252934] text-xs font-mono-tabular text-white"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[#CBD5E1] font-semibold">Warna</span>
            <input
              type="color"
              value={textColorHex}
              onChange={(e) => setTextColorHex(e.target.value)}
              className="min-h-[40px] w-full rounded-lg bg-[#0D0F14] border border-[#252934] p-1 cursor-pointer"
            />
          </label>
        </div>

        {/* Parsed Lyric Timeline List with +/- 100ms nudge */}
        <div className="divide-y divide-[#1E222D] border-y border-[#1E222D] max-h-56 overflow-y-auto">
          {lines.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#9CA3AF]">
              Belum ada baris lirik. Tempel lirik atau muat file .lrc / .srt.
            </div>
          ) : (
            lines.map((line, idx) => {
              const isCurrentTap = isTapping && idx === tapCursor;
              return (
                <div
                  key={`${line.id}-${idx}`}
                  className={`py-2 flex items-center justify-between gap-2 text-xs ${
                    isCurrentTap ? 'bg-[#1B1F2A] px-2 rounded-lg' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[#F1F5F9] truncate">{line.text}</div>
                    <div className="text-[11px] font-mono-tabular text-[#9CA3AF]">
                      {formatMsLabel(line.startMs)} → {formatMsLabel(line.endMs)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleNudgeLine(idx, -100)}
                      aria-label={`Majukan timing baris ${idx + 1} 100ms`}
                      className="min-h-[32px] px-2 rounded-lg bg-[#181B23] border border-[#252934] font-mono-tabular text-[11px] text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      -0.1s
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNudgeLine(idx, 100)}
                      aria-label={`Mundurkan timing baris ${idx + 1} 100ms`}
                      className="min-h-[32px] px-2 rounded-lg bg-[#181B23] border border-[#252934] font-mono-tabular text-[11px] text-[#CBD5E1] hover:text-white cursor-pointer"
                    >
                      +0.1s
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {notice && (
          <div role="status" className="p-3 rounded-xl bg-[#181B23] border border-[#343A4A] text-xs text-[#F1F5F9]">
            {notice}
          </div>
        )}

        <button
          type="button"
          onClick={handleDownloadLyricXml}
          disabled={!generatedXml || lines.length === 0}
          className="min-h-[48px] mt-auto w-full px-4 py-3 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] hover:from-[#FFFFFF] hover:to-[#E2E8F0] text-[#090A0D] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-md"
        >
          <Download className="w-4 h-4" />
          <span>Unduh XML Lirik ({segments.length} Layer)</span>
        </button>
      </section>
    </div>
  );
};
