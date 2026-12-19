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
import { ANIMATION_PRESETS, resolveXmlAnimationPreset } from '../core/rigAnimator';
import { MAX_LAYERS, MIN_LAYERS } from '../core/slicer';
import type {
  ExportOptions,
  ExportProgress,
  SliceProject,
  ValidationReport,
  XmlAnimationPreset,
} from '../core/types';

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
      <div className="bg-[#12141A] border border-[#252934] rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-4 min-h-[360px]">
        <p className="text-sm text-[#9CA3AF]">Potong gambar terlebih dahulu untuk menjalankan audit &amp; export.</p>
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left: Audit Gate & Reconstruction Slider */}
      <section className="lg:col-span-6 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#F1F5F9]">Audit Validasi Real-Time</h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Semua syarat wajib lolos sebelum tombol Export aktif.
            </p>
          </div>
          <div
            data-testid="audit-gate-status"
            className={`text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              validation.allPassed ? 'text-emerald-400' : 'text-rose-400'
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

        <div className="divide-y divide-[#1E222D] border-y border-[#1E222D]">
          {auditRows.map((row) => (
            <div key={row.label} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#E2E8F0] font-medium">
                {row.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                <span>{row.label}</span>
              </div>
              <span
                className={`font-mono-tabular font-semibold ${
                  row.ok ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {row.value}
              </span>
            </div>
          ))}
        </div>

        {validation.xmlErrorMessage && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/35 text-xs text-rose-200">
            {validation.xmlErrorMessage}
          </div>
        )}

        {/* Reconstruction Opacity Check */}
        <div className="flex flex-col gap-3 pt-1 mt-auto">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#F1F5F9]">
              Uji Rekonstruksi Gabungan {project.layers.length} Layer
            </span>
            <span className="font-mono-tabular font-semibold text-white">
              {reconBlend === 0 ? 'Asli' : reconBlend === 100 ? 'Rekonstruksi 100%' : `${reconBlend}% Gabungan`}
            </span>
          </div>

          <div className="checkerboard-bg rounded-xl border border-[#252934] h-56 flex items-center justify-center overflow-hidden p-2">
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
          <div className="flex justify-between text-xs text-[#9CA3AF]">
            <span>Gambar Asli (0%)</span>
            <span>Gabungan {project.layers.length} Layer (100%)</span>
          </div>
        </div>
      </section>

      {/* Right: XML Options, Streaming Export & Capacitor Guide */}
      <section className="lg:col-span-6 bg-[#12141A] border border-[#252934] rounded-2xl p-5 flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#F1F5F9]">Konfigurasi XML &amp; Paket ZIP</h2>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Single-Buffer Streaming Export (aman untuk RAM HP Android).
          </p>
        </div>

        <div className="divide-y divide-[#1E222D] border-y border-[#1E222D]">
          {/* Option 1: Group Null */}
          <label className="min-h-[56px] py-3 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-[#F1F5F9]">Kelompokkan per Grup (A–G)</div>
              <div className="text-xs text-[#9CA3AF]">
                Gunakan null parent grouping di XML agar timeline Alight Motion rapi
              </div>
            </div>
            <input
              type="checkbox"
              checked={exportOptions.groupByNull}
              onChange={(e) => onChangeOptions({ ...exportOptions, groupByNull: e.target.checked })}
              className="w-5 h-5 accent-[#E2E8F0] shrink-0 cursor-pointer"
            />
          </label>

          {/* Option 2: Tight-Cropped vs Full-Canvas PNG */}
          <label className="min-h-[56px] py-3 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-[#F1F5F9]">Mode Full-Canvas PNG (Anti-Geser 0,0)</div>
              <div className="text-xs text-[#9CA3AF]">
                Nonaktif = Tight-Cropped PNG (hemat RAM &amp; ZIP kecil, posisi center offset)
              </div>
            </div>
            <input
              type="checkbox"
              checked={exportOptions.fullCanvasPng}
              onChange={(e) => onChangeOptions({ ...exportOptions, fullCanvasPng: e.target.checked })}
              className="w-5 h-5 accent-[#E2E8F0] shrink-0 cursor-pointer"
            />
          </label>

          {/* Option 3: Guide Vector Placeholder */}
          <label className="min-h-[56px] py-3 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-[#F1F5F9]">Guide Vector Placeholder</div>
              <div className="text-xs text-[#9CA3AF]">
                Sertakan kotak warna transparan grup di XML untuk cek presisi sebelum relink PNG
              </div>
            </div>
            <input
              type="checkbox"
              checked={exportOptions.guideVectorPlaceholder}
              onChange={(e) =>
                onChangeOptions({ ...exportOptions, guideVectorPlaceholder: e.target.checked })
              }
              className="w-5 h-5 accent-[#E2E8F0] shrink-0 cursor-pointer"
            />
          </label>

          {/* Option 4: Split Export per Group (7 Light XMLs) */}
          <label className="min-h-[56px] py-3 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-[#F1F5F9]">Split Export per Grup (7 XML Kecil)</div>
              <div className="text-xs text-[#9CA3AF]">
                Pecah hasil ekspor jadi Grup A–G di folder <code className="text-white font-mono-tabular">xml_grup/</code> agar ringan di HP
              </div>
            </div>
            <input
              type="checkbox"
              checked={exportOptions.splitExportByGroup}
              onChange={(e) =>
                onChangeOptions({ ...exportOptions, splitExportByGroup: e.target.checked })
              }
              className="w-5 h-5 accent-[#E2E8F0] shrink-0 cursor-pointer"
            />
          </label>

          {/* Option 5: Complete Keyframe Animation Presets */}
          <div className="py-3 flex flex-col gap-2.5">
            {(() => {
              const activeAnimPreset = resolveXmlAnimationPreset(exportOptions);
              const presetChoices: Array<{ id: XmlAnimationPreset; label: string; description: string }> = [
                {
                  id: 'none',
                  label: 'Tanpa',
                  description: 'Pose statis netral tanpa keyframe gerak di XML.',
                },
                ...ANIMATION_PRESETS.map((p) => ({
                  id: p.id as XmlAnimationPreset,
                  label: p.shortLabel,
                  description: `${p.label}: ${p.description}`,
                })),
              ];
              const activeDesc =
                presetChoices.find((c) => c.id === activeAnimPreset)?.description ?? '';

              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-[#F1F5F9]">
                        Preset Keyframe Animasi XML
                      </div>
                      <div className="text-xs text-[#9CA3AF]">
                        Suntikkan keyframe gerak siap pakai langsung ke file XML
                      </div>
                    </div>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label="Preset keyframe animasi XML"
                    className="grid grid-cols-5 gap-1.5"
                  >
                    {presetChoices.map((choice) => {
                      const selected = activeAnimPreset === choice.id;
                      return (
                        <button
                          key={choice.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() =>
                            onChangeOptions({
                              ...exportOptions,
                              animationPreset: choice.id,
                              includeIdleAnimation: choice.id !== 'none',
                            })
                          }
                          className={`min-h-[40px] px-1.5 rounded-lg text-xs font-semibold cursor-pointer border transition-colors ${
                            selected
                              ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                              : 'bg-[#181B23] border-[#252934] text-[#CBD5E1] hover:border-[#474F66]'
                          }`}
                        >
                          {choice.label}
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-xs text-[#9CA3AF] leading-relaxed">{activeDesc}</p>
                </>
              );
            })()}
          </div>
        </div>

        {fullCanvasWarning && (
          <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>
              Peringatan: Sisi gambar {maxSide}px (&gt; 1500px). Full-Canvas PNG untuk {project.layers.length}{' '}
              layer menghasilkan ZIP sangat besar; disarankan mode Tight-Cropped PNG.
            </span>
          </div>
        )}

        {/* Included Bundle Contents & AM Relink Info */}
        <div className="text-xs text-[#9CA3AF] flex flex-col gap-1.5">
          <div className="font-semibold text-[#F1F5F9] flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#E2E8F0]" />
            <span>Isi Paket ZIP &amp; Cara Munculkan Gambar di AM:</span>
          </div>
          <p className="font-mono-tabular text-[#CBD5E1]">
            preset_am_cut.xml{exportOptions.splitExportByGroup ? ' · xml_grup/ (Grup A–G)' : ''} · slices/
            {project.layers.length} PNG · manifest_validasi.json · rekonstruksi_preview.png · README_IMPORT_AM.txt
          </p>
          <p className="leading-relaxed">
            File XML menggunakan struktur standar <code className="text-white font-mono-tabular">&lt;shape fillType=&quot;color&quot; s=&quot;.rect&quot;&gt;</code> tanpa ID MediaStore palsu sehingga aman diimpor di semua versi Alight Motion. Ekstrak folder{' '}
            <code className="text-white font-semibold font-mono-tabular">slices/</code> ke Galeri/Pictures HP Anda, impor XML di AM, lalu ketuk
            layer → <strong className="text-white">Color &amp; Fill → Media</strong> untuk memilih PNG sesuai nama
            layer.
          </p>
        </div>

        {/* Streaming Progress */}
        {exportProgress && isExporting && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#F1F5F9] font-medium">{exportProgress.message}</span>
              <span className="font-mono-tabular font-semibold text-white">
                {exportProgress.current}/{exportProgress.total}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#1E222D] overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#CBD5E1] to-[#FFFFFF] transition-all duration-150"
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
            className="p-3 rounded-xl bg-[#181B23] border border-[#343A4A] text-xs font-medium text-[#F1F5F9]"
          >
            {exportNotice}
          </div>
        )}

        {/* Export CTAs */}
        <div className="flex flex-col sm:flex-row gap-3 mt-auto pt-1">
          <button
            type="button"
            onClick={onExportZip}
            disabled={!validation.allPassed || isExporting}
            className="min-h-[48px] flex-1 py-3 px-4 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] hover:from-[#FFFFFF] hover:to-[#E2E8F0] text-[#090A0D] font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:from-[#181B23] disabled:to-[#181B23] disabled:text-[#5B6275] disabled:border disabled:border-[#252934] disabled:cursor-not-allowed shadow-md"
          >
            <Download className="w-4 h-4" />
            <span>{isExporting ? 'Mengekspor ZIP...' : `Download Paket .ZIP (${project.layers.length})`}</span>
          </button>

          <button
            type="button"
            onClick={onExportXmlOnly}
            disabled={!validation.allPassed || isExporting}
            className="min-h-[48px] py-3 px-4 rounded-xl bg-[#181B23] hover:bg-[#212531] border border-[#2F3545] text-[#F1F5F9] font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <FileCode2 className="w-4 h-4 text-[#E2E8F0]" />
            <span>Unduh XML</span>
          </button>
        </div>

        {/* Capacitor APK Build Instructions */}
        <div className="border-t border-[#1E222D] pt-3">
          <button
            type="button"
            aria-expanded={showApkGuide}
            onClick={() => setShowApkGuide((v) => !v)}
            className="w-full min-h-[44px] flex items-center justify-between text-xs font-semibold text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#E2E8F0]" />
              <span>Panduan Build APK Android (Capacitor)</span>
            </span>
            {showApkGuide ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          {showApkGuide && (
            <div className="mt-2 flex flex-col gap-2">
              <p className="text-xs text-[#9CA3AF]">
                Workflow otomatis tersedia di <code className="text-white font-mono-tabular">.github/workflows/build-apk.yml</code> (ikon APK otomatis memakai logo AMCUT).
                Setelah push ke GitHub, buka tab <strong className="text-white">Actions → Build AM Cut Android APK</strong>{' '}
                untuk mengunduh <code className="text-white font-mono-tabular">AM-Cut-Android-APK</code>:
              </p>
              <pre className="p-3 rounded-xl bg-[#090A0D] border border-[#252934] text-xs text-[#CBD5E1] font-mono-tabular overflow-x-auto leading-relaxed">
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
