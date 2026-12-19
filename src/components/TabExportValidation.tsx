import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Download,
  FileCode2,
  AlertTriangle,
  Layers,
  Terminal,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { MAX_LAYERS, MIN_LAYERS } from '../core/slicer';
import type { ExportOptions, ExportProgress, SliceProject, ValidationReport } from '../core/types';

interface TabExportValidationProps {
  project: SliceProject | null;
  validation: ValidationReport | null;
  exportOptions: ExportOptions;
  isExporting: boolean;
  exportProgress: ExportProgress | null;
  exportNotice: string | null;
  onChangeOptions: (opts: ExportOptions) => void;
  onExportZip: () => void;
  onExportXmlOnly: () => void;
  onGoImport: () => void;
}

export const TabExportValidation: React.FC<TabExportValidationProps> = ({
  project,
  validation,
  exportOptions,
  isExporting,
  exportProgress,
  exportNotice,
  onChangeOptions,
  onExportZip,
  onExportXmlOnly,
  onGoImport,
}) => {
  const [reconBlend, setReconBlend] = useState(100); // 0 = original, 100 = reconstructed from N layers
  const [showApkGuide, setShowApkGuide] = useState(false);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  // Render live reconstruction comparison on single canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !project) return;
    canvas.width = project.width;
    canvas.height = project.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const imgData = ctx.createImageData(project.width, project.height);
    const dest = imgData.data;
    const { sourceData, labelMap, width, height } = project;
    const total = width * height;
    const t = reconBlend / 100;

    for (let i = 0; i < total; i++) {
      const p = i * 4;
      const origA = sourceData[p + 3];
      const reconActive = labelMap[i] > 0;

      if (t >= 0.99) {
        if (reconActive) {
          dest[p] = sourceData[p];
          dest[p + 1] = sourceData[p + 1];
          dest[p + 2] = sourceData[p + 2];
          dest[p + 3] = origA;
        }
      } else if (t <= 0.01) {
        dest[p] = sourceData[p];
        dest[p + 1] = sourceData[p + 1];
        dest[p + 2] = sourceData[p + 2];
        dest[p + 3] = origA;
      } else {
        const reconA = reconActive ? origA : 0;
        dest[p] = sourceData[p];
        dest[p + 1] = sourceData[p + 1];
        dest[p + 2] = sourceData[p + 2];
        dest[p + 3] = Math.round(origA * (1 - t) + reconA * t);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }, [project, reconBlend]);

  if (!project || !validation) {
    return (
      <div className="bg-[#12121a] border border-[#222232] rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-4 min-h-[360px]">
        <p className="text-sm text-slate-300">Potong gambar terlebih dahulu untuk menjalankan audit & export.</p>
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

  const maxSide = Math.max(project.width, project.height);
  const fullCanvasWarning = exportOptions.fullCanvasPng && maxSide > 1500;

  const auditRows = [
    {
      label: `Total Layer Target (${MIN_LAYERS}–${MAX_LAYERS})`,
      value: `${validation.actualCount}/${validation.targetCount}`,
      ok: validation.targetCountOk,
    },
    {
      label: 'ID & Nama Unik (ASCII Aman)',
      value:
        validation.uniqueIdsOk && validation.uniqueNamesOk && validation.asciiNamesOk
          ? `${validation.actualCount}/${validation.actualCount}`
          : 'Terdapat Konflik',
      ok: validation.uniqueIdsOk && validation.uniqueNamesOk && validation.asciiNamesOk,
    },
    {
      label: 'Layer Kosong (0 piksel)',
      value: String(validation.emptyCount),
      ok: validation.zeroEmptyOk,
    },
    {
      label: 'Duplikat Konten (FNV-1a)',
      value: String(validation.duplicateContentCount),
      ok: validation.zeroDuplicateContentOk,
    },
    {
      label: 'Piksel Hilang (Coverage)',
      value: `${validation.missingPixels} (${
        validation.foregroundPixels > 0
          ? ((validation.assignedPixels / validation.foregroundPixels) * 100).toFixed(2)
          : '0'
      }%)`,
      ok: validation.missingPixels === 0 && validation.foregroundPixels > 0,
    },
    {
      label: 'Overlap Piksel (Double)',
      value: String(validation.overlapPixels),
      ok: validation.overlapPixels === 0,
    },
    {
      label: 'Validasi Struktur XML (DOMParser)',
      value: validation.xmlValidOk ? 'YA' : 'GAGAL',
      ok: validation.xmlValidOk,
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Audit Gate & Reconstruction Slider */}
      <section className="lg:col-span-6 bg-[#12121a] border border-[#222232] rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Audit Validasi Real-Time</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Semua syarat wajib lolos sebelum tombol Export aktif.
            </p>
          </div>
          <div
            data-testid="audit-gate-status"
            className={`text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              validation.allPassed ? 'text-emerald-400' : 'text-[#ff0055]'
            }`}
          >
            {validation.allPassed ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>SIAP EXPORT</span>
              </>
            ) : (
              <>
                <XCircle className="w-4 h-4" />
                <span>DIBLOKIR</span>
              </>
            )}
          </div>
        </div>

        <div className="divide-y divide-[#1e1e2c] border-y border-[#1e1e2c]">
          {auditRows.map((row) => (
            <div key={row.label} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-200">
                {row.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-[#ff0055] shrink-0" />
                )}
                <span>{row.label}</span>
              </div>
              <span
                className={`font-mono-tabular font-semibold ${
                  row.ok ? 'text-emerald-400' : 'text-[#ff0055]'
                }`}
              >
                {row.value}
              </span>
            </div>
          ))}
        </div>

        {validation.xmlErrorMessage && (
          <div className="p-3 rounded-xl bg-[#ff0055]/10 border border-[#ff0055]/40 text-xs text-rose-200">
            {validation.xmlErrorMessage}
          </div>
        )}

        {/* Reconstruction Opacity Check */}
        <div className="flex flex-col gap-3 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">Uji Rekonstruksi Gabungan {project.layers.length} Layer</span>
            <span className="font-mono-tabular text-[#00f2ff]">
              {reconBlend === 0 ? 'Asli' : reconBlend === 100 ? 'Rekonstruksi 100%' : `${reconBlend}% Gabungan`}
            </span>
          </div>

          <div className="checkerboard-bg rounded-xl border border-[#252538] h-56 flex items-center justify-center overflow-hidden p-2">
            <canvas
              ref={previewCanvasRef}
              className="max-h-full max-w-full object-contain"
              aria-label="Preview rekonstruksi gabungan layer"
            />
          </div>

          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={reconBlend}
            onChange={(e) => setReconBlend(Number(e.target.value))}
            aria-label="Slider cek transparansi rekonstruksi"
            className="am-slider w-full"
          />
          <div className="flex justify-between text-xs text-slate-400">
            <span>Gambar Asli (0%)</span>
            <span>Gabungan {project.layers.length} Layer (100%)</span>
          </div>
        </div>
      </section>

      {/* Right: XML Options, Streaming Export & Capacitor Guide */}
      <section className="lg:col-span-6 bg-[#12121a] border border-[#222232] rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Konfigurasi XML & Paket ZIP</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Single-Buffer Streaming Export (aman untuk RAM HP Android).
          </p>
        </div>

        <div className="flex flex-col gap-3">
          {/* Option 1: Group Null */}
          <label className="min-h-[52px] p-3.5 rounded-xl bg-[#0e0e16] border border-[#222232] flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-100">Kelompokkan per Grup (A–G)</div>
              <div className="text-xs text-slate-400">
                Gunakan null parent grouping di XML agar timeline Alight Motion rapi
              </div>
            </div>
            <input
              type="checkbox"
              checked={exportOptions.groupByNull}
              onChange={(e) => onChangeOptions({ ...exportOptions, groupByNull: e.target.checked })}
              className="w-5 h-5 accent-[#00f2ff] shrink-0"
            />
          </label>

          {/* Option 2: Tight-Cropped vs Full-Canvas PNG */}
          <label className="min-h-[52px] p-3.5 rounded-xl bg-[#0e0e16] border border-[#222232] flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-100">Mode Full-Canvas PNG (Anti-Geser 0,0)</div>
              <div className="text-xs text-slate-400">
                Nonaktif = Tight-Cropped PNG (hemat RAM & ZIP kecil, posisi center offset)
              </div>
            </div>
            <input
              type="checkbox"
              checked={exportOptions.fullCanvasPng}
              onChange={(e) => onChangeOptions({ ...exportOptions, fullCanvasPng: e.target.checked })}
              className="w-5 h-5 accent-[#00f2ff] shrink-0"
            />
          </label>

          {fullCanvasWarning && (
            <div className="p-3 rounded-xl bg-[#ff0055]/15 border border-[#ff0055]/45 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#ff0055] shrink-0 mt-0.5" />
              <span>
                Peringatan: Sisi gambar {maxSide}px (&gt; 1500px). Full-Canvas PNG untuk {project.layers.length}{' '}
                layer menghasilkan ZIP sangat besar; disarankan mode Tight-Cropped PNG.
              </span>
            </div>
          )}

          {/* Option 3: Guide Vector Placeholder */}
          <label className="min-h-[52px] p-3.5 rounded-xl bg-[#0e0e16] border border-[#222232] flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-100">Guide Vector Placeholder</div>
              <div className="text-xs text-slate-400">
                Sertakan kotak outline warna grup di XML untuk cek presisi sebelum relink PNG
              </div>
            </div>
            <input
              type="checkbox"
              checked={exportOptions.guideVectorPlaceholder}
              onChange={(e) =>
                onChangeOptions({ ...exportOptions, guideVectorPlaceholder: e.target.checked })
              }
              className="w-5 h-5 accent-[#00f2ff] shrink-0"
            />
          </label>

          {/* Option 4: Split Export per Group (7 Light XMLs) */}
          <label className="min-h-[52px] p-3.5 rounded-xl bg-[#0e0e16] border border-[#222232] flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-100">Split Export per Grup (7 XML Kecil)</div>
              <div className="text-xs text-slate-400">
                Pecah hasil ekspor jadi Grup A–G di folder <code className="text-slate-200">xml_grup/</code> agar ringan di HP
              </div>
            </div>
            <input
              type="checkbox"
              checked={exportOptions.splitExportByGroup}
              onChange={(e) =>
                onChangeOptions({ ...exportOptions, splitExportByGroup: e.target.checked })
              }
              className="w-5 h-5 accent-[#00f2ff] shrink-0"
            />
          </label>

          {/* Option 5: Ready-to-Use Idle Animation Keyframes */}
          <label className="min-h-[52px] p-3.5 rounded-xl bg-[#0e0e16] border border-[#222232] flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-100">Sertakan Animasi Idle</div>
              <div className="text-xs text-slate-400">
                Suntikkan keyframe halus di XML (nafas torso/dada + sway lembut poni &amp; rambut belakang)
              </div>
            </div>
            <input
              type="checkbox"
              checked={exportOptions.includeIdleAnimation}
              onChange={(e) =>
                onChangeOptions({ ...exportOptions, includeIdleAnimation: e.target.checked })
              }
              className="w-5 h-5 accent-[#00f2ff] shrink-0"
            />
          </label>
        </div>

        {/* Included Bundle Contents & AM Relink Info */}
        <div className="p-3.5 rounded-xl bg-[#0e0e16] border border-[#222232] text-xs text-slate-300 flex flex-col gap-2">
          <div className="font-semibold text-slate-100 flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#00f2ff]" />
            <span>Isi Paket ZIP & Cara Munculkan Gambar di AM:</span>
          </div>
          <p className="font-mono-tabular text-slate-400">
            preset_am_cut.xml{exportOptions.splitExportByGroup ? ' · xml_grup/ (Grup A–G)' : ''} · slices/
            {project.layers.length} PNG · manifest_validasi.json · rekonstruksi_preview.png · README_IMPORT_AM.txt
          </p>
          <p className="text-slate-400 leading-relaxed">
            Di Android, file XML Alight Motion hanya membawa posisi &amp; ukuran kotak{' '}
            <code className="text-slate-200">&lt;shape fillType=&quot;media&quot;&gt;</code>. Ekstrak folder{' '}
            <code className="text-[#00f2ff]">slices/</code> ke Galeri/Pictures HP Anda, impor XML di AM, lalu ketuk
            layer → <strong className="text-slate-200">Color &amp; Fill → Media</strong> untuk memilih PNG sesuai nama
            layer.
          </p>
        </div>

        {/* Streaming Progress */}
        {exportProgress && isExporting && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-100">{exportProgress.message}</span>
              <span className="font-mono-tabular text-[#00f2ff]">
                {exportProgress.current}/{exportProgress.total}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#1a1a28] overflow-hidden">
              <div
                className="h-full bg-[#00f2ff] transition-all duration-150"
                style={{
                  width: `${Math.round((exportProgress.current / Math.max(1, exportProgress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {exportNotice && (
          <div
            role="status"
            className="p-3 rounded-xl bg-[#00f2ff]/10 border border-[#00f2ff]/40 text-xs text-[#00f2ff]"
          >
            {exportNotice}
          </div>
        )}

        {/* Export CTAs */}
        <div className="flex flex-col sm:flex-row gap-3 mt-1">
          <button
            type="button"
            onClick={onExportZip}
            disabled={!validation.allPassed || isExporting}
            className="min-h-[48px] flex-1 py-3 px-4 rounded-xl bg-[#00f2ff] hover:bg-[#33f5ff] text-[#0a0a0f] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Mengekspor ZIP...' : `Download Paket .ZIP (${project.layers.length})`}</span>
          </button>

          <button
            type="button"
            onClick={onExportXmlOnly}
            disabled={!validation.allPassed || isExporting}
            className="min-h-[48px] py-3 px-4 rounded-xl bg-[#191924] hover:bg-[#232333] border border-[#2d2d42] text-slate-100 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <FileCode2 className="w-4 h-4 text-[#00f2ff]" />
            <span>Unduh XML</span>
          </button>
        </div>

        {/* Capacitor APK Build Instructions */}
        <div className="border-t border-[#20202e] pt-3">
          <button
            type="button"
            aria-expanded={showApkGuide}
            onClick={() => setShowApkGuide((v) => !v)}
            className="w-full min-h-[44px] flex items-center justify-between text-xs font-medium text-slate-300 hover:text-slate-100 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#00f2ff]" />
              <span>Panduan Build APK Android (Capacitor)</span>
            </span>
            {showApkGuide ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          {showApkGuide && (
            <div className="mt-2 flex flex-col gap-2">
              <p className="text-[11px] text-slate-400">
                Sudah tersedia workflow otomatis di <code className="text-[#00f2ff]">.github/workflows/build-apk.yml</code>.
                Setelah push ke GitHub, buka tab <strong className="text-slate-200">Actions → Build AM Cut Android APK</strong>{' '}
                untuk mengunduh <code className="text-slate-200">AM-Cut-Android-APK</code> (atau jalankan manual di PC):
              </p>
              <pre className="p-3 rounded-xl bg-[#0a0a0f] border border-[#222232] text-[11px] text-slate-300 font-mono-tabular overflow-x-auto leading-relaxed">
{`npm install
npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/filesystem
npm run build
npx cap add android
npx cap sync android
npx cap open android`}
              </pre>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
