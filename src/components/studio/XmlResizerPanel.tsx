import React, { useMemo, useRef, useState } from 'react';
import { Copy, Download, FileCode2, Maximize, Upload, CheckCircle2, AlertTriangle } from 'lucide-react';
import { validateXML } from '../../core/validator';
import {
  CANVAS_ASPECT_PRESETS,
  parseXmlSceneSummary,
  resizeAlightMotionXml,
  type CanvasAspectPreset,
  type ResizeFitMode,
} from '../../core/xmlCanvasResizer';
import { saveBlobCrossPlatform } from '../../core/zipStreamingExporter';

interface XmlResizerPanelProps {
  currentProjectXml: string;
}

const SAMPLE_RESIZE_XML = `<?xml version="1.0" encoding="utf-8"?>
<scene title="Sample_TikTok_9_16" width="1080" height="1920" exportWidth="1080" exportHeight="1920" precompose="dynamicResolution" bgcolor="#00000000" totalTime="5000" fps="60" modifiedTime="1700000000000" amver="594" ffver="105" am="com.alightcreative.motion/4.2.0" amplatform="android">
  <nullobj id="1001" label="Grup_Karakter" startTime="0" endTime="5000" mediaFillMode="fill" type="perspective">
    <transform>
      <location value="540.000000,960.000000,0.000000" />
      <scale value="1.000000,1.000000" />
      <rotation value="0.000000" />
    </transform>
  </nullobj>
  <shape id="1002" parent="1001" label="01_Kepala" startTime="0" endTime="5000" fillType="color" s=".rect">
    <transform>
      <location value="0.000000,-240.000000,0.000000" />
      <scale value="1.000000,1.000000" />
      <rotation value="0.000000" />
    </transform>
    <fillColor value="#ffe2e8f0" />
    <property name="size" type="vec2" value="140.000000,140.000000" />
  </shape>
  <shape id="1003" parent="1001" label="02_Torso" startTime="0" endTime="5000" fillType="color" s=".rect">
    <transform>
      <location value="0.000000,80.000000,0.000000" />
      <scale value="1.000000,1.000000" />
      <rotation value="0.000000" />
    </transform>
    <fillColor value="#ff94a3b8" />
    <property name="size" type="vec2" value="160.000000,200.000000" />
  </shape>
  <text id="1004" label="Judul_Scene" startTime="0" endTime="5000" fillType="color">
    <transform>
      <location value="540.000000,1620.000000,0.000000" />
      <scale value="1.000000,1.000000" />
      <rotation value="0.000000" />
    </transform>
    <content>AM CUT RESIZER</content>
  </text>
</scene>`;

export const XmlResizerPanel: React.FC<XmlResizerPanelProps> = ({ currentProjectXml }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [sourceXml, setSourceXml] = useState<string>(() => currentProjectXml || SAMPLE_RESIZE_XML);
  const [sourceLabel, setSourceLabel] = useState<string>(() =>
    currentProjectXml ? 'XML Proyek AM Cut Saat Ini' : 'Contoh_TikTok_9_16.xml'
  );
  const [aspectPreset, setAspectPreset] = useState<CanvasAspectPreset>('16:9');
  const [customWidth, setCustomWidth] = useState<number>(1920);
  const [customHeight, setCustomHeight] = useState<number>(1080);
  const [fitMode, setFitMode] = useState<ResizeFitMode>('contain');
  const [alignX, setAlignX] = useState<number>(0);
  const [alignY, setAlignY] = useState<number>(0);
  const [notice, setNotice] = useState<string | null>(null);

  const summary = useMemo(() => parseXmlSceneSummary(sourceXml), [sourceXml]);

  const targetDims = useMemo(() => {
    if (aspectPreset === 'custom') {
      return {
        width: Math.max(64, Math.min(8192, Math.round(customWidth || 1080))),
        height: Math.max(64, Math.min(8192, Math.round(customHeight || 1080))),
      };
    }
    const found = CANVAS_ASPECT_PRESETS.find((p) => p.id === aspectPreset) ?? CANVAS_ASPECT_PRESETS[1];
    return { width: found.width, height: found.height };
  }, [aspectPreset, customWidth, customHeight]);

  const resized = useMemo(() => {
    if (!summary) return { result: null, error: 'Tempel atau impor XML Alight Motion yang memiliki tag <scene>.' };
    try {
      const res = resizeAlightMotionXml(sourceXml, {
        targetWidth: targetDims.width,
        targetHeight: targetDims.height,
        fitMode,
        alignX,
        alignY,
      });
      const valid = validateXML(res.xml);
      if (!valid.valid) {
        return { result: null, error: valid.errorMessage ?? 'Hasil XML gagal divalidasi.' };
      }
      return { result: res, error: null };
    } catch (err) {
      return {
        result: null,
        error: err instanceof Error ? err.message : 'Gagal mengubah ukuran XML.',
      };
    }
  }, [sourceXml, summary, targetDims, fitMode, alignX, alignY]);

  const handleUploadXml = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSourceXml(reader.result);
        setSourceLabel(file.name);
        setNotice(`Dimuat: ${file.name}`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadResized = async () => {
    if (!resized.result) return;
    setNotice(null);
    const blob = new Blob([resized.result.xml], { type: 'application/xml;charset=utf-8' });
    const filename = `am_cut_${resized.result.targetWidth}x${resized.result.targetHeight}.xml`;
    const saved = await saveBlobCrossPlatform(blob, filename);
    setNotice(saved.message);
  };

  const handleCopyXml = async () => {
    if (!resized.result) return;
    try {
      await navigator.clipboard.writeText(resized.result.xml);
      setNotice('XML hasil konversi disalin ke clipboard.');
    } catch {
      setNotice('Gunakan tombol Unduh XML jika akses clipboard dibatasi.');
    }
  };

  // Visual frame math for preview diagram
  const previewGeom = useMemo(() => {
    const srcW = summary?.width ?? 1080;
    const srcH = summary?.height ?? 1920;
    const dstW = targetDims.width;
    const dstH = targetDims.height;

    const stageW = 240;
    const stageH = 180;
    const stageScale = Math.min((stageW - 24) / dstW, (stageH - 24) / dstH);
    const boxW = dstW * stageScale;
    const boxH = dstH * stageScale;
    const boxX = (stageW - boxW) / 2;
    const boxY = (stageH - boxH) / 2;

    const sx = resized.result?.scaleX ?? 1;
    const sy = resized.result?.scaleY ?? 1;
    const mappedW = srcW * sx * stageScale;
    const mappedH = srcH * sy * stageScale;
    const mappedX = boxX + ((boxW - mappedW) / 2) * (1 + alignX);
    const mappedY = boxY + ((boxH - mappedH) / 2) * (1 + alignY);

    return { stageW, stageH, boxX, boxY, boxW, boxH, mappedX, mappedY, mappedW, mappedH };
  }, [summary, targetDims, resized.result, alignX, alignY]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left: Source XML + Live Ratio Mapping Diagram */}
      <section className="lg:col-span-6 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#F1F5F9]">XML Canvas Resizer</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Ubah rasio proyek XML (9:16 ↔ 16:9 ↔ 1:1) tanpa menggeser susunan layer.
            </p>
          </div>
          {summary && (
            <span className="text-xs font-mono-tabular font-semibold text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>{summary.width}×{summary.height}</span>
            </span>
          )}
        </div>

        {/* Source Input Actions */}
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xml,text/xml,application/xml"
            onChange={handleUploadXml}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Impor File .XML</span>
          </button>

          {currentProjectXml && (
            <button
              type="button"
              onClick={() => {
                setSourceXml(currentProjectXml);
                setSourceLabel('XML Proyek AM Cut Saat Ini');
                setNotice('Menggunakan XML proyek AM Cut yang aktif.');
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-xs font-semibold text-[#E2E8F0] cursor-pointer transition-colors"
            >
              Ambil XML Proyek Ini
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSourceXml(SAMPLE_RESIZE_XML);
              setSourceLabel('Contoh_TikTok_9_16.xml');
              setNotice('Contoh XML 9:16 (1080×1920) dimuat.');
            }}
            className="min-h-[42px] px-3 rounded-xl bg-[#0D0F14] hover:bg-[#181B23] border border-[#252934] text-xs font-medium text-[#CBD5E1] cursor-pointer transition-colors"
          >
            Muat Contoh 9:16
          </button>
        </div>

        {/* Source summary metadata (unboxed hairline text) */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA3AF] font-mono-tabular">
          <span className="text-[#E2E8F0] font-semibold">{sourceLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{summary ? `${summary.width}×${summary.height} px` : 'XML belum terbaca'}</span>
          {summary && (
            <>
              <span aria-hidden="true">·</span>
              <span>{summary.layerCount} layer</span>
              <span aria-hidden="true">·</span>
              <span>{summary.nullCount} grup null</span>
            </>
          )}
        </div>

        {/* Raw XML Editor */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="resizer-xml-input" className="text-xs font-semibold text-[#CBD5E1]">
            Isi XML Sumber
          </label>
          <textarea
            id="resizer-xml-input"
            value={sourceXml}
            onChange={(e) => {
              setSourceXml(e.target.value);
              setSourceLabel('XML Tempelan Manual');
            }}
            rows={7}
            spellCheck={false}
            placeholder="Tempel kode XML Alight Motion di sini..."
            className="w-full rounded-xl bg-[#090A0D] border border-[#252934] p-3 text-xs font-mono-tabular text-[#E2E8F0] focus:outline-none focus:border-[#E2E8F0] resize-y"
          />
        </div>

        {/* Live Geometric Aspect Comparison Diagram */}
        <div className="flex flex-col gap-2 mt-auto pt-2 border-t border-[#1E222D]">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#F1F5F9]">Simulasi Skala &amp; Posisi Frame</span>
            {resized.result && (
              <span className="font-mono-tabular text-[#CBD5E1]">
                Skala {resized.result.scaleX.toFixed(2)}× · {resized.result.adjustedElements} elemen
              </span>
            )}
          </div>
          <div className="checkerboard-bg rounded-xl border border-[#252934] h-48 flex items-center justify-center overflow-hidden">
            <svg
              viewBox={`0 0 ${previewGeom.stageW} ${previewGeom.stageH}`}
              className="w-full h-full max-w-[300px]"
              aria-label="Diagram konversi rasio kanvas XML"
            >
              {/* Target canvas bounds */}
              <rect
                x={previewGeom.boxX}
                y={previewGeom.boxY}
                width={previewGeom.boxW}
                height={previewGeom.boxH}
                fill="#0D0F14"
                stroke="#F1F5F9"
                strokeWidth="1.5"
                rx="3"
              />
              {/* Scaled content frame */}
              <rect
                x={previewGeom.mappedX}
                y={previewGeom.mappedY}
                width={previewGeom.mappedW}
                height={previewGeom.mappedH}
                fill="rgba(226, 232, 240, 0.14)"
                stroke="#94A3B8"
                strokeDasharray="4 3"
                strokeWidth="1.25"
              />
              {/* Center crosshair inside mapped frame */}
              <circle
                cx={previewGeom.mappedX + previewGeom.mappedW / 2}
                cy={previewGeom.mappedY + previewGeom.mappedH / 2}
                r="3"
                fill="#F8FAFC"
              />
            </svg>
          </div>
        </div>
      </section>

      {/* Right: Aspect Target, Fit Mode & Export */}
      <section className="lg:col-span-6 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div>
          <h3 className="text-lg font-semibold text-[#F1F5F9]">Target Rasio &amp; Penyesuaian</h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Koordinat <code className="text-white font-mono-tabular">&lt;location&gt;</code>, keyframe{' '}
            <code className="text-white font-mono-tabular">&lt;kf&gt;</code>, ukuran shape, dan skala ikut disesuaikan otomatis.
          </p>
        </div>

        {/* Aspect Preset Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {CANVAS_ASPECT_PRESETS.map((preset) => {
            const active = aspectPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setAspectPreset(preset.id);
                  setCustomWidth(preset.width);
                  setCustomHeight(preset.height);
                }}
                className={`min-h-[52px] p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                    : 'bg-[#181B23] border-[#252934] text-[#F1F5F9] hover:border-[#474F66]'
                }`}
              >
                <div className="text-xs font-bold">{preset.label}</div>
                <div
                  className={`text-[11px] font-mono-tabular mt-0.5 ${
                    active ? 'text-[#334155]' : 'text-[#9CA3AF]'
                  }`}
                >
                  {preset.subLabel}
                </div>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setAspectPreset('custom')}
            className={`min-h-[52px] p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
              aspectPreset === 'custom'
                ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                : 'bg-[#181B23] border-[#252934] text-[#F1F5F9] hover:border-[#474F66]'
            }`}
          >
            <div className="text-xs font-bold flex items-center gap-1.5">
              <Maximize className="w-3.5 h-3.5" />
              <span>Kustom px</span>
            </div>
            <div
              className={`text-[11px] font-mono-tabular mt-0.5 ${
                aspectPreset === 'custom' ? 'text-[#334155]' : 'text-[#9CA3AF]'
              }`}
            >
              Bebas atur
            </div>
          </button>
        </div>

        {aspectPreset === 'custom' && (
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#CBD5E1] font-semibold">Lebar Target (px)</span>
              <input
                type="number"
                min={64}
                max={8192}
                value={customWidth}
                onChange={(e) => setCustomWidth(Number(e.target.value))}
                className="min-h-[42px] px-3 rounded-xl bg-[#0D0F14] border border-[#252934] text-sm font-mono-tabular text-white"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-[#CBD5E1] font-semibold">Tinggi Target (px)</span>
              <input
                type="number"
                min={64}
                max={8192}
                value={customHeight}
                onChange={(e) => setCustomHeight(Number(e.target.value))}
                className="min-h-[42px] px-3 rounded-xl bg-[#0D0F14] border border-[#252934] text-sm font-mono-tabular text-white"
              />
            </label>
          </div>
        )}

        {/* Fit Mode */}
        <div className="flex flex-col gap-2 pt-2 border-t border-[#1E222D]">
          <span className="text-xs font-semibold text-[#F1F5F9]">Mode Penyesuaian Skala</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'contain', label: 'Contain (Utuh)', desc: 'Muat penuh tanpa terpotong' },
                { id: 'cover', label: 'Cover (Penuh)', desc: 'Isi penuh kanvas target' },
                { id: 'stretch', label: 'Stretch (Pas)', desc: 'Sesuaikan lebar & tinggi' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFitMode(opt.id)}
                className={`min-h-[44px] p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                  fitMode === opt.id
                    ? 'bg-[#1E222D] border-[#E2E8F0] text-white'
                    : 'bg-[#181B23] border-[#252934] text-[#9CA3AF] hover:border-[#474F66]'
                }`}
              >
                <div className="text-xs font-semibold">{opt.label}</div>
                <div className="text-[11px] opacity-80 leading-tight mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Anchor Position */}
        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#1E222D]">
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#CBD5E1] font-semibold">Jangkar Horizontal</span>
            <select
              value={alignX}
              onChange={(e) => setAlignX(Number(e.target.value))}
              className="min-h-[42px] px-3 rounded-xl bg-[#0D0F14] border border-[#252934] text-xs font-medium text-white cursor-pointer"
            >
              <option value={0}>Tengah (Center)</option>
              <option value={-1}>Kiri (Left)</option>
              <option value={1}>Kanan (Right)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#CBD5E1] font-semibold">Jangkar Vertikal</span>
            <select
              value={alignY}
              onChange={(e) => setAlignY(Number(e.target.value))}
              className="min-h-[42px] px-3 rounded-xl bg-[#0D0F14] border border-[#252934] text-xs font-medium text-white cursor-pointer"
            >
              <option value={0}>Tengah (Middle)</option>
              <option value={-1}>Atas (Top)</option>
              <option value={1}>Bawah (Bottom)</option>
            </select>
          </label>
        </div>

        {resized.error && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/35 text-xs text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{resized.error}</span>
          </div>
        )}

        {resized.result && (
          <div className="divide-y divide-[#1E222D] border-y border-[#1E222D] text-xs">
            <div className="py-2 flex justify-between">
              <span className="text-[#9CA3AF]">Resolusi Asal → Baru</span>
              <span className="font-mono-tabular font-semibold text-white">
                {resized.result.sourceWidth}×{resized.result.sourceHeight} → {resized.result.targetWidth}×{resized.result.targetHeight}
              </span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-[#9CA3AF]">Faktor Skala (X / Y)</span>
              <span className="font-mono-tabular font-semibold text-emerald-400">
                {resized.result.scaleX.toFixed(4)}× / {resized.result.scaleY.toFixed(4)}×
              </span>
            </div>
            <div className="py-2 flex justify-between">
              <span className="text-[#9CA3AF]">Elemen &amp; Keyframe Disesuaikan</span>
              <span className="font-mono-tabular font-semibold text-white">
                {resized.result.adjustedElements} elemen · {resized.result.adjustedKeyframes} keyframe
              </span>
            </div>
          </div>
        )}

        {notice && (
          <div role="status" className="p-3 rounded-xl bg-[#181B23] border border-[#343A4A] text-xs text-[#F1F5F9]">
            {notice}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 mt-auto pt-1">
          <button
            type="button"
            onClick={handleDownloadResized}
            disabled={!resized.result}
            className="min-h-[48px] flex-1 px-4 py-3 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] hover:from-[#FFFFFF] hover:to-[#E2E8F0] text-[#090A0D] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-md"
          >
            <Download className="w-4 h-4" />
            <span>Unduh XML ({targetDims.width}×{targetDims.height})</span>
          </button>

          <button
            type="button"
            onClick={handleCopyXml}
            disabled={!resized.result}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-[#F1F5F9] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-40"
          >
            <Copy className="w-4 h-4" />
            <span>Salin XML</span>
          </button>

          <button
            type="button"
            onClick={() => resized.result && setSourceXml(resized.result.xml)}
            disabled={!resized.result}
            className="min-h-[48px] px-3.5 py-3 rounded-xl bg-[#0D0F14] hover:bg-[#181B23] border border-[#252934] text-[#CBD5E1] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40"
            title="Terapkan hasil ke XML sumber"
          >
            <FileCode2 className="w-4 h-4" />
            <span>Pakai Hasil</span>
          </button>
        </div>
      </section>
    </div>
  );
};
