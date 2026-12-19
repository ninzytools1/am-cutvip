import React, { useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Box,
  Camera,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  Layers,
  Pause,
  Play,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { generateCameraTrackAlightMotionXML } from '../core/cameraRigSync';
import {
  STAGE_PRESETS,
  type CameraPresetId,
  type ProceduralPropId,
  type ShaderPresetId,
  type ShatterMode,
  type StagePresetId,
} from '../core/depthStageMath';
import type { SliceProject } from '../core/types';
import { validateXML } from '../core/validator';
import { saveBlobCrossPlatform } from '../core/zipStreamingExporter';
import {
  Stage3DViewport,
  type Stage3DConfig,
  type Stage3DHandle,
} from './stage3d/Stage3DViewport';

interface Tab3DStageProps {
  project: SliceProject | null;
  onLoadSampleAndSlice: () => void;
  onGoImport: () => void;
}

type StageControlTab = 'stage' | 'shatter' | 'camera' | 'export';

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const Tab3DStage: React.FC<Tab3DStageProps> = ({
  project,
  onLoadSampleAndSlice,
  onGoImport,
}) => {
  const viewportRef = useRef<Stage3DHandle>(null);
  const glbInputRef = useRef<HTMLInputElement>(null);

  const [controlTab, setControlTab] = useState<StageControlTab>('stage');
  const [zenMode, setZenMode] = useState(false);
  const [glbName, setGlbName] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [config, setConfig] = useState<Stage3DConfig>({
    stagePreset: 'neon_rain',
    zSpread: 1.0,
    shatterMode: 'off',
    shatterProgress: 0,
    autoDropShatter: false,
    cameraPreset: 'manual',
    cameraPlaying: false,
    cameraProgress: 0,
    cameraDurationMs: 4000,
    shaderMode: 'original',
    enableAutoNormal: true,
    keyLightHex: '#00f2ff',
    keyLightIntensity: 24,
    keyLightAngleDeg: 45,
    rimLightHex: '#ff0055',
    rimLightIntensity: 26,
    rimLightAngleDeg: -135,
    proceduralProp: 'rune_ring',
    chromeTitleText: 'AM CUT 3D',
    chromeTitleEnabled: true,
    chromeTitlePlacement: 'halo',
    highQualityRender: false,
  });

  const patchConfig = (partial: Partial<Stage3DConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));
  };

  const handleUploadGlb = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !viewportRef.current) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (reader.result instanceof ArrayBuffer) {
        try {
          const loaded = await viewportRef.current!.loadGlbBuffer(reader.result, file.name);
          setGlbName(loaded);
          setStatusNotice(`Model 3D ${loaded} berhasil dimuat ke panggung dengan auto-occlusion.`);
        } catch (err) {
          setStatusNotice(err instanceof Error ? err.message : 'Gagal memuat file .glb/.gltf.');
        }
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleExportMultiPassZip = async () => {
    if (!viewportRef.current) return;
    setIsExporting(true);
    setStatusNotice('Merender 4 pass terpisah (Background, Character, Foreground FX, Depth Mask)...');
    try {
      const outW = config.highQualityRender ? 1080 : 720;
      const outH = config.highQualityRender ? 1920 : 1280;
      const passes = viewportRef.current.captureMultiPassPngs(outW, outH);

      const zip = new JSZip();
      zip.file('Pass_Background.png', dataUrlToUint8Array(passes.backgroundPng));
      zip.file('Pass_Character.png', dataUrlToUint8Array(passes.characterPng));
      zip.file('Pass_Foreground_FX.png', dataUrlToUint8Array(passes.foregroundPng));
      zip.file('Depth_Mask.png', dataUrlToUint8Array(passes.depthMaskPng));

      const docXml = `<?xml version="1.0" encoding="utf-8"?>
<scene title="AM_Cut_3D_MultiPass" width="${outW}" height="${outH}" exportWidth="${outW}" exportHeight="${outH}" precompose="dynamicResolution" bgcolor="#ff000000" totalTime="5000" fps="60" amver="594" ffver="105" am="com.alightcreative.motion/4.2.0" amplatform="android">
  <shape id="8001" label="Pass_Background" startTime="0" endTime="5000" fillType="color" s=".rect"><transform><location value="${outW / 2},${outH / 2},0" /></transform><fillColor value="#ff0a0e17" /></shape>
  <shape id="8002" label="Pass_Character" startTime="0" endTime="5000" fillType="color" s=".rect"><transform><location value="${outW / 2},${outH / 2},0" /></transform><fillColor value="#ff38bdf8" /></shape>
  <shape id="8003" label="Pass_Foreground_FX" startTime="0" endTime="5000" fillType="color" s=".rect"><transform><location value="${outW / 2},${outH / 2},0" /></transform><fillColor value="#ffff0055" /></shape>
</scene>`;
      zip.file('am_multipass_guide.xml', docXml);

      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const res = await saveBlobCrossPlatform(blob, 'am_cut_3d_multipass.zip');
      setStatusNotice(`Multi-Pass ZIP selesai (${outW}×${outH}px): ${res.message}`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Gagal mengekspor Multi-Pass ZIP.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportCameraXmlOnly = async () => {
    const outW = config.highQualityRender ? 1080 : 720;
    const outH = config.highQualityRender ? 1920 : 1280;
    const presetToSync = config.cameraPreset === 'manual' ? 'orbit360' : config.cameraPreset;
    const result = generateCameraTrackAlightMotionXML({
      preset: presetToSync,
      durationMs: config.cameraDurationMs,
      fps: 60,
      sceneWidth: outW,
      sceneHeight: outH,
      sampleFps: 24,
      titleLabel: `3D_Cam_${presetToSync}`,
    });
    const check = validateXML(result.xml);
    if (!check.valid) {
      setStatusNotice(check.errorMessage ?? 'XML Camera Sync tidak valid.');
      return;
    }
    const blob = new Blob([result.xml], { type: 'application/xml;charset=utf-8' });
    const res = await saveBlobCrossPlatform(blob, `camera_sync_${presetToSync}.xml`);
    setStatusNotice(
      `XML Camera Track (${result.keyframeCount} keyframe Null tersinkron) disimpan: ${res.message}`
    );
  };

  const handleExportCameraBundleZip = async () => {
    if (!viewportRef.current) return;
    setIsExporting(true);
    const presetToSync = config.cameraPreset === 'manual' ? 'orbit360' : config.cameraPreset;
    const outW = config.highQualityRender ? 1080 : 720;
    const outH = config.highQualityRender ? 1920 : 1280;
    setStatusNotice('Merekam adegan 3D + menyinkronkan keyframe XML Alight Motion...');

    try {
      const xmlData = generateCameraTrackAlightMotionXML({
        preset: presetToSync,
        durationMs: config.cameraDurationMs,
        fps: 60,
        sceneWidth: outW,
        sceneHeight: outH,
        sampleFps: 24,
        titleLabel: `3D_Cam_${presetToSync}`,
      });

      const zip = new JSZip();
      zip.file(`camera_sync_${presetToSync}.xml`, xmlData.xml);

      try {
        const videoBlob = await viewportRef.current.recordCameraClipWebm(
          outW,
          outH,
          config.highQualityRender ? 60 : 30
        );
        zip.file(`render_3d_${presetToSync}.webm`, videoBlob);
      } catch {
        // Fallback still frame passes if WebM MediaRecorder unavailable on older WebView
        const passes = viewportRef.current.captureMultiPassPngs(outW, outH);
        zip.file('Pass_Character_SyncFrame.png', dataUrlToUint8Array(passes.characterPng));
      }

      const bundleBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const res = await saveBlobCrossPlatform(bundleBlob, `am_3d_sync_${presetToSync}.zip`);
      setStatusNotice(`Paket 3D Render + XML Null Sync siap (${xmlData.keyframeCount} KF): ${res.message}`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Gagal mengekspor paket sinkronisasi 3D.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportChromeTitlePng = async () => {
    if (!viewportRef.current) return;
    const outW = config.highQualityRender ? 1080 : 720;
    const outH = config.highQualityRender ? 1080 : 720;
    const dataUrl = viewportRef.current.captureChromeTitlePng(outW, outH);
    const bytes = dataUrlToUint8Array(dataUrl);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' });
    const res = await saveBlobCrossPlatform(blob, 'chrome_title_halo_3d.png');
    setStatusNotice(`Judul Chrome 3D transparan (${outW}×${outH}px) disimpan: ${res.message}`);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Top Action Strip: Quality Mode + Character Auto-Load + Zen Toggle */}
      <div className="bg-[#12141A] border border-[#252934] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col">
          <h2 className="text-base font-semibold text-[#F1F5F9]">
            Panggung 3D Multi-Layer &amp; Camera Sync
          </h2>
          <span className="text-xs text-[#9CA3AF]">
            {project
              ? `${project.layers.length} layer aktif terpisah di sumbu kedalaman Z (-60 s.d. +34)`
              : 'Muat atau potong karakter dulu agar Z-Depth Stack 80 layer tampil di panggung 3D.'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!project && (
            <>
              <button
                type="button"
                onClick={onLoadSampleAndSlice}
                className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] text-[#090A0D] text-xs font-bold cursor-pointer"
              >
                Muat Karakter 80 Layer
              </button>
              <button
                type="button"
                onClick={onGoImport}
                className="min-h-[40px] px-3 rounded-xl bg-[#181B23] border border-[#2F3545] text-xs font-semibold text-[#E2E8F0] cursor-pointer"
              >
                Impor Gambar
              </button>
            </>
          )}

          {/* Preview vs Final Quality Switcher */}
          <div
            role="group"
            aria-label="Kualitas Render Viewport"
            className="flex items-center p-1 rounded-xl bg-[#0D0F14] border border-[#252934]"
          >
            <button
              type="button"
              onClick={() => patchConfig({ highQualityRender: false })}
              className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                !config.highQualityRender
                  ? 'bg-[#F1F5F9] text-[#090A0D]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Preview 0.7×
            </button>
            <button
              type="button"
              onClick={() => patchConfig({ highQualityRender: true })}
              className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                config.highQualityRender
                  ? 'bg-[#F1F5F9] text-[#090A0D]'
                  : 'text-[#9CA3AF] hover:text-white'
              }`}
            >
              Final 1080p
            </button>
          </div>

          <button
            type="button"
            onClick={() => setZenMode((v) => !v)}
            className="min-h-[40px] px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-xs font-semibold text-[#E2E8F0] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {zenMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{zenMode ? 'Tampilkan Kontrol' : 'Mode Sinema'}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Unobstructed 3D Viewport + Tabbed Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section
          className={`${
            zenMode ? 'lg:col-span-12' : 'lg:col-span-7'
          } bg-[#12141A] border border-[#252934] rounded-2xl p-3 flex flex-col gap-2.5`}
        >
          <div className="relative flex-1 min-h-[400px] lg:min-h-[580px]">
            <Stage3DViewport
              ref={viewportRef}
              project={project}
              config={config}
              onCameraProgressSync={(p) =>
                setConfig((prev) => (prev.cameraPlaying ? { ...prev, cameraProgress: p } : prev))
              }
            />

            {/* Minimal HUD Telemetry (solid surface, zero backdrop-blur over WebGL) */}
            <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-mono-tabular overflow-hidden">
              <span className="px-2.5 py-1 rounded-lg bg-[#090A0D]/90 border border-[#252934] text-[#E2E8F0] whitespace-nowrap truncate">
                Z-Spread {config.zSpread.toFixed(2)}× · {project?.layers.length ?? 0} Mesh
              </span>
              <span className="hidden sm:inline-block px-2.5 py-1 rounded-lg bg-[#090A0D]/90 border border-[#252934] text-[#CBD5E1] whitespace-nowrap shrink-0">
                Orbit 360° · Pinch Zoom
              </span>
            </div>
          </div>
        </section>

        {!zenMode && (
          <section className="lg:col-span-5 bg-[#12141A] border border-[#252934] rounded-2xl p-4 flex flex-col gap-4">
            {/* 4 Control Group Switcher */}
            <div
              role="tablist"
              aria-label="Panel Pengaturan 3D"
              className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#0D0F14] border border-[#252934]"
            >
              {(
                [
                  { id: 'stage', label: 'Z & Stage', icon: Layers },
                  { id: 'shatter', label: 'Shatter', icon: Sparkles },
                  { id: 'camera', label: 'Kamera', icon: Camera },
                  { id: 'export', label: 'Ekspor', icon: Download },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = controlTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setControlTab(tab.id)}
                    className={`min-h-[40px] px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                      active ? 'bg-[#F1F5F9] text-[#090A0D]' : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* SUB-TAB 1: 80-Layer Z-Depth Stack, Stage Presets & GLB Import */}
            {controlTab === 'stage' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex justify-between text-xs">
                    <label htmlFor="z-spread-slider" className="font-semibold text-[#F1F5F9]">
                      Z-Spread (Jarak Lapisan Kedalaman)
                    </label>
                    <span className="font-mono-tabular font-semibold text-[#E2E8F0]">
                      {config.zSpread.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    id="z-spread-slider"
                    type="range"
                    min={0}
                    max={2.5}
                    step={0.05}
                    value={config.zSpread}
                    onChange={(e) => patchConfig({ zSpread: Number(e.target.value) })}
                    className="w-full accent-[#F1F5F9] cursor-pointer"
                  />
                  <div className="flex justify-between text-[11px] text-[#9CA3AF] font-mono-tabular">
                    <span>Rambut Blkg -60</span>
                    <span>Badan 0 · Mata +16</span>
                    <span>Poni +34</span>
                  </div>
                </div>

                {/* 4 Stage Templates */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-[#CBD5E1]">
                    Template Panggung 3D
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {STAGE_PRESETS.map((st) => {
                      const active = config.stagePreset === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => patchConfig({ stagePreset: st.id as StagePresetId })}
                          className={`min-h-[48px] px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                              : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1] hover:border-[#475569]'
                          }`}
                        >
                          <div className="text-xs font-bold leading-tight">{st.label}</div>
                          <div
                            className={`text-[10px] mt-0.5 line-clamp-1 ${
                              active ? 'text-[#334155]' : 'text-[#7C8499]'
                            }`}
                          >
                            {st.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Properti 3D & Import .GLB / .GLTF */}
                <div className="pt-3 border-t border-[#1E222D] flex flex-col gap-2.5">
                  <span className="text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5">
                    <Box className="w-3.5 h-3.5" />
                    <span>Properti 3D &amp; Import .GLB / .GLTF</span>
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'none', label: 'Kosong' },
                        { id: 'rune_ring', label: 'Cincin Rune' },
                        { id: 'katana', label: 'Katana' },
                        { id: 'wings', label: 'Sayap' },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => patchConfig({ proceduralProp: p.id as ProceduralPropId })}
                        className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          config.proceduralProp === p.id
                            ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                            : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      ref={glbInputRef}
                      type="file"
                      accept=".glb,.gltf"
                      onChange={handleUploadGlb}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => glbInputRef.current?.click()}
                      className="min-h-[42px] flex-1 px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{glbName ? `GLB: ${glbName}` : 'Impor Model .GLB / .GLTF'}</span>
                    </button>
                    {glbName && (
                      <button
                        type="button"
                        onClick={() => {
                          viewportRef.current?.clearGlbModel();
                          setGlbName(null);
                          setStatusNotice('Model .GLB dihapus dari panggung.');
                        }}
                        aria-label="Hapus model GLB"
                        className="min-h-[42px] px-3 rounded-xl bg-[#0D0F14] border border-[#252934] text-[#9CA3AF] hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB 2: Extruded Shatter / Origami + Dual-Neon Relighting + Instant Shaders */}
            {controlTab === 'shatter' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold text-[#CBD5E1]">
                    3D Extruded Shatter &amp; Origami Flip
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'off', label: 'Utuh' },
                        { id: 'explode', label: 'Shatter' },
                        { id: 'origami', label: 'Origami' },
                        { id: 'crystal', label: 'Kristal' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          patchConfig({
                            shatterMode: m.id as ShatterMode,
                            shatterProgress:
                              m.id !== 'off' && config.shatterProgress === 0
                                ? 0.45
                                : m.id === 'off'
                                ? 0
                                : config.shatterProgress,
                          })
                        }
                        className={`min-h-[38px] px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                          config.shatterMode === m.id
                            ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                            : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex justify-between text-xs mt-1">
                    <label htmlFor="shatter-slider" className="text-[#9CA3AF]">
                      Progres Ledakan / Lipatan
                    </label>
                    <span className="font-mono-tabular font-semibold text-white">
                      {Math.round(config.shatterProgress * 100)}%
                    </span>
                  </div>
                  <input
                    id="shatter-slider"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    disabled={config.shatterMode === 'off'}
                    value={config.shatterProgress}
                    onChange={(e) =>
                      patchConfig({
                        shatterProgress: Number(e.target.value),
                        autoDropShatter: false,
                      })
                    }
                    className="w-full accent-[#F1F5F9] cursor-pointer disabled:opacity-40"
                  />

                  <label className="flex items-center justify-between min-h-[38px] px-3 rounded-xl bg-[#0D0F14] border border-[#252934] text-xs text-[#E2E8F0] cursor-pointer">
                    <span>Animasi Siklus Drop Otomatis</span>
                    <input
                      type="checkbox"
                      checked={config.autoDropShatter}
                      disabled={config.shatterMode === 'off'}
                      onChange={(e) => patchConfig({ autoDropShatter: e.target.checked })}
                      className="accent-[#F1F5F9]"
                    />
                  </label>
                </div>

                {/* Instant Shader Mode + Auto Normal-Map */}
                <div className="pt-3 border-t border-[#1E222D] flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#CBD5E1]">
                      Mode Shader Instan
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] text-[#E2E8F0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.enableAutoNormal}
                        onChange={(e) => patchConfig({ enableAutoNormal: e.target.checked })}
                        className="accent-[#F1F5F9]"
                      />
                      <span>Auto Normal-Map</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'original', label: 'Figurin Asli' },
                        { id: 'chrome', label: 'Dark Chrome' },
                        { id: 'hologram', label: 'Hologram Scan' },
                        { id: 'fresnel', label: 'Fresnel Glass Rim' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => patchConfig({ shaderMode: s.id as ShaderPresetId })}
                        className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                          config.shaderMode === s.id
                            ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                            : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1]'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Dual-Neon Real-Time Lights */}
                <div className="pt-3 border-t border-[#1E222D] flex flex-col gap-2.5">
                  <span className="text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5" />
                    <span>Dual-Neon Real-Time Relighting</span>
                  </span>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[#CBD5E1]">Key Light</span>
                        <input
                          type="color"
                          aria-label="Warna Key Light"
                          value={config.keyLightHex}
                          onChange={(e) => patchConfig({ keyLightHex: e.target.value })}
                          className="w-7 h-5 rounded border border-[#252934] bg-transparent cursor-pointer"
                        />
                      </div>
                      <input
                        type="range"
                        aria-label="Sudut Key Light"
                        min={-180}
                        max={180}
                        value={config.keyLightAngleDeg}
                        onChange={(e) => patchConfig({ keyLightAngleDeg: Number(e.target.value) })}
                        className="w-full accent-[#00f2ff]"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[#CBD5E1]">Rim Light</span>
                        <input
                          type="color"
                          aria-label="Warna Rim Light"
                          value={config.rimLightHex}
                          onChange={(e) => patchConfig({ rimLightHex: e.target.value })}
                          className="w-7 h-5 rounded border border-[#252934] bg-transparent cursor-pointer"
                        />
                      </div>
                      <input
                        type="range"
                        aria-label="Sudut Rim Light"
                        min={-180}
                        max={180}
                        value={config.rimLightAngleDeg}
                        onChange={(e) => patchConfig({ rimLightAngleDeg: Number(e.target.value) })}
                        className="w-full accent-[#ff0055]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* SUB-TAB 3: 3D Camera Rig & 3D Chrome Title Halo Maker */}
            {controlTab === 'camera' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold text-[#CBD5E1]">
                    Preset Pergerakan Kamera 3D
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'manual', label: 'Orbit Manual' },
                        { id: 'orbit360', label: 'Orbit 360°' },
                        { id: 'crash_zoom', label: 'Crash-Zoom Tilt' },
                        { id: 'whip_pan', label: 'Whip-Pan Dolly' },
                        { id: 'dutch_drift', label: 'Dutch Angle Drift' },
                      ] as const
                    ).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() =>
                          patchConfig({
                            cameraPreset: cam.id as CameraPresetId,
                            cameraPlaying: cam.id !== 'manual',
                            cameraProgress: 0,
                          })
                        }
                        className={`min-h-[38px] px-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                          config.cameraPreset === cam.id
                            ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                            : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1]'
                        }`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>

                  {config.cameraPreset !== 'manual' && (
                    <div className="flex items-center gap-2 mt-1">
                      <button
                        type="button"
                        onClick={() => patchConfig({ cameraPlaying: !config.cameraPlaying })}
                        className="min-h-[38px] px-3 rounded-lg bg-[#181B23] border border-[#2F3545] text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                      >
                        {config.cameraPlaying ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>{config.cameraPlaying ? 'Jeda' : 'Putar'}</span>
                      </button>
                      <input
                        type="range"
                        aria-label="Timeline Kamera 3D"
                        min={0}
                        max={1}
                        step={0.01}
                        value={config.cameraProgress}
                        onChange={(e) =>
                          patchConfig({
                            cameraPlaying: false,
                            cameraProgress: Number(e.target.value),
                          })
                        }
                        className="flex-1 accent-[#F1F5F9]"
                      />
                    </div>
                  )}
                </div>

                {/* 3D Chrome Title & Orbit Ring Maker */}
                <div className="pt-3 border-t border-[#1E222D] flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5">
                      <Type className="w-3.5 h-3.5" />
                      <span>3D Chrome Title &amp; Orbit Halo</span>
                    </span>
                    <input
                      type="checkbox"
                      aria-label="Aktifkan Judul Chrome 3D"
                      checked={config.chromeTitleEnabled}
                      onChange={(e) => patchConfig({ chromeTitleEnabled: e.target.checked })}
                      className="accent-[#F1F5F9]"
                    />
                  </div>

                  <input
                    type="text"
                    value={config.chromeTitleText}
                    onChange={(e) => patchConfig({ chromeTitleText: e.target.value })}
                    placeholder="Nama Kreator / Judul Edit..."
                    maxLength={22}
                    className="w-full min-h-[40px] rounded-xl bg-[#090A0D] border border-[#252934] px-3 text-xs font-bold tracking-wide text-white focus:outline-none focus:border-[#E2E8F0]"
                  />

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => patchConfig({ chromeTitlePlacement: 'halo' })}
                      className={`min-h-[38px] rounded-lg border text-xs font-semibold cursor-pointer ${
                        config.chromeTitlePlacement === 'halo'
                          ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                          : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1]'
                      }`}
                    >
                      Orbit Halo Kepala
                    </button>
                    <button
                      type="button"
                      onClick={() => patchConfig({ chromeTitlePlacement: 'crest' })}
                      className={`min-h-[38px] rounded-lg border text-xs font-semibold cursor-pointer ${
                        config.chromeTitlePlacement === 'crest'
                          ? 'bg-[#F1F5F9] border-[#F1F5F9] text-[#090A0D]'
                          : 'bg-[#0D0F14] border-[#252934] text-[#CBD5E1]'
                      }`}
                    >
                      Crest Belakang
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportChromeTitlePng}
                    className="min-h-[42px] px-3 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Ekspor PNG Judul Chrome Transparan</span>
                  </button>
                </div>
              </div>
            )}

            {/* SUB-TAB 4: Multi-Pass Export & 3D Camera Rig -> AM XML Sync */}
            {controlTab === 'export' && (
              <div className="flex flex-col gap-3">
                <div className="text-xs text-[#9CA3AF]">
                  Resolusi ekspor saat ini:{' '}
                  <strong className="text-white font-mono-tabular">
                    {config.highQualityRender ? '1080×1920 (Final)' : '720×1280 (Cepat)'}
                  </strong>
                </div>

                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleExportCameraBundleZip}
                  className="min-h-[46px] px-4 rounded-xl bg-gradient-to-b from-[#F8FAFC] to-[#CBD5E1] hover:from-white hover:to-[#E2E8F0] text-[#090A0D] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <FileArchive className="w-4 h-4" />
                  <span>Ekspor Paket 3D + XML Camera Sync (ZIP)</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCameraXmlOnly}
                  className="min-h-[42px] px-4 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Unduh XML Null Camera Track Saja</span>
                </button>

                <div className="pt-3 border-t border-[#1E222D] flex flex-col gap-2">
                  <span className="text-xs font-semibold text-[#CBD5E1]">
                    Multi-Pass Render Terpisah ke AM
                  </span>
                  <p className="text-[11px] text-[#9CA3AF]">
                    Menghasilkan 4 pass terpisah: Pass_Background, Pass_Character (transparan),
                    Pass_Foreground_FX, dan Depth_Mask dalam satu ZIP.
                  </p>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handleExportMultiPassZip}
                    className="min-h-[44px] px-4 rounded-xl bg-[#181B23] hover:bg-[#222733] border border-[#2F3545] text-xs font-semibold text-[#F1F5F9] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Layers className="w-4 h-4" />
                    <span>Ekspor Multi-Pass 4 Lapisan (ZIP)</span>
                  </button>
                </div>
              </div>
            )}

            {statusNotice && (
              <div
                role="status"
                className="mt-auto px-3 py-2.5 rounded-xl bg-[#0D0F14] border border-[#252934] text-xs text-[#E2E8F0]"
              >
                {statusNotice}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
