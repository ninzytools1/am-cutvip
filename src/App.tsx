import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Upload, Paintbrush, Layers, Images, Download, Wand2 } from 'lucide-react';
import { TabImport } from './components/TabImport';
import { TabCanvasEditor } from './components/TabCanvasEditor';
import { TabLayerInspector } from './components/TabLayerInspector';
import { TabPotonganPreview } from './components/TabPotonganPreview';
import { TabExportValidation } from './components/TabExportValidation';
import { TabStudioTools } from './components/TabStudioTools';
import {
  cleanMangaSpeechBubblesAuto,
  generateSampleMangaPanel,
  type MangaBubbleRegion,
} from './core/mangaCleaner';
import { generateSampleAnimeCharacter } from './core/sampleGenerator';
import {
  DEFAULT_LAYERS,
  MAX_LAYERS,
  MIN_LAYERS,
  applyBrushStroke,
  applyCutLineSplit,
  applyLassoPolygon,
  cleanOrphanPixels,
  getForegroundBounds,
  mergeLayers,
  rebalanceProjectToTarget,
  removeBackgroundFloodFill,
  sanitizeAsciiName,
  sliceImageIntoLayers,
  splitLayerById,
} from './core/slicer';
import { validateLayers } from './core/validator';
import { generateAlightMotionXML } from './core/xmlExporter';
import {
  exportProjectZipStreaming,
  exportSingleLayerPng,
  saveBlobCrossPlatform,
} from './core/zipStreamingExporter';
import type {
  CutMode,
  ExportOptions,
  ExportProgress,
  GridPattern,
  SliceProject,
} from './core/types';

type TabId = 'import' | 'canvas' | 'layers' | 'potongan' | 'export' | 'studio';

const MAX_IMAGE_SIDE = 2048;
const MAX_UNDO_STEPS = 6;

interface LoadedSource {
  name: string;
  width: number;
  height: number;
  wasDownscaled: boolean;
  originalRgba: Uint8ClampedArray;
}

function rgbaToDataUrl(rgba: Uint8ClampedArray, width: number, height: number): string {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(imgData, 0, 0);
  const url = c.toDataURL('image/png');
  c.width = 1;
  c.height = 1;
  return url;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('import');

  // Loaded image state
  const [loadedSource, setLoadedSource] = useState<LoadedSource | null>(null);
  const [mangaCleanEnabled, setMangaCleanEnabled] = useState(false);
  const [mangaBrightThresh, setMangaBrightThresh] = useState(228);
  const [mangaFeatherRadius, setMangaFeatherRadius] = useState(2);
  const [ignoredBubbleIds, setIgnoredBubbleIds] = useState<number[]>([]);
  const [showBubbleBoxes, setShowBubbleBoxes] = useState(true);
  const [compareOriginalManga, setCompareOriginalManga] = useState(false);

  const deferredMangaBright = useDeferredValue(mangaBrightThresh);
  const deferredMangaFeather = useDeferredValue(mangaFeatherRadius);

  const [removeBgEnabled, setRemoveBgEnabled] = useState(false);
  const [bgTolerance, setBgTolerance] = useState(15);
  const [bgExtraSeeds, setBgExtraSeeds] = useState<Array<{ x: number; y: number }>>([]);

  // Slicer settings (locked 41..90, default 80)
  const [mode, setMode] = useState<CutMode>('rig80');
  const [gridPattern, setGridPattern] = useState<GridPattern>('grid');
  const [targetCount, setTargetCount] = useState<number>(DEFAULT_LAYERS);

  // Slicing progress & errors
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active sliced project & bounded undo history
  const [project, setProject] = useState<SliceProject | null>(null);
  const [undoStack, setUndoStack] = useState<SliceProject[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState<number | null>(null);

  // Export & cleaner states
  const [exportOptions, setExportOptions] = useState<ExportOptions>({
    groupByNull: true,
    fullCanvasPng: false,
    guideVectorPlaceholder: false,
    splitExportByGroup: false,
    includeIdleAnimation: false,
    animationPreset: 'none',
    fps: 60,
    durationMs: 5000,
  });
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [orphanNotice, setOrphanNotice] = useState<string | null>(null);
  const [singlePngNotice, setSinglePngNotice] = useState<string | null>(null);

  // Effective RGBA after optional manga speech-bubble cleaning -> edge-protected flood-fill background removal
  const processedSource = useMemo(() => {
    if (!loadedSource) return null;

    const mangaResult = mangaCleanEnabled
      ? cleanMangaSpeechBubblesAuto(
          loadedSource.originalRgba,
          loadedSource.width,
          loadedSource.height,
          {
            bubbleBrightThreshold: deferredMangaBright,
            featherRadius: deferredMangaFeather,
            ignoredBubbleIds,
          }
        )
      : null;

    const afterMangaRgba = mangaResult ? mangaResult.cleanedRgba : loadedSource.originalRgba;

    const rgba = removeBgEnabled
      ? removeBackgroundFloodFill(
          afterMangaRgba,
          loadedSource.width,
          loadedSource.height,
          bgTolerance,
          bgExtraSeeds
        )
      : afterMangaRgba;

    const previewRgba =
      mangaCleanEnabled && compareOriginalManga ? loadedSource.originalRgba : rgba;

    const bounds = getForegroundBounds(rgba, loadedSource.width, loadedSource.height);
    const previewUrl = rgbaToDataUrl(previewRgba, loadedSource.width, loadedSource.height);
    return {
      rgba,
      foregroundPixels: bounds.foregroundCount,
      previewUrl,
      mangaBubbles: (mangaResult?.bubbles ?? []) as MangaBubbleRegion[],
      mangaBubblesCleaned: mangaResult?.bubblesDetected ?? 0,
      mangaTextPixelsRemoved: mangaResult?.textPixelsRemoved ?? 0,
    };
  }, [
    loadedSource,
    mangaCleanEnabled,
    deferredMangaBright,
    deferredMangaFeather,
    ignoredBubbleIds,
    compareOriginalManga,
    removeBgEnabled,
    bgTolerance,
    bgExtraSeeds,
  ]);

  // Real-time XML generation & 6-gate validation
  const { xmlPreview, validationReport } = useMemo(() => {
    if (!project) return { xmlPreview: '', validationReport: null };
    const xml = generateAlightMotionXML(project, exportOptions);
    const report = validateLayers(project, xml);
    return { xmlPreview: xml, validationReport: report };
  }, [project, exportOptions]);

  const commitProjectEdit = useCallback((nextProject: SliceProject) => {
    setProject((prev) => {
      if (prev && prev !== nextProject) {
        setUndoStack((stack) => [...stack.slice(-(MAX_UNDO_STEPS - 1)), prev]);
      }
      return nextProject;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setProject(previous);
      return stack.slice(0, -1);
    });
  }, []);

  const handleFileSelected = useCallback((file: File) => {
    setErrorMsg(null);
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let w = img.naturalWidth;
      let h = img.naturalHeight;
      let wasDownscaled = false;

      if (Math.max(w, h) > MAX_IMAGE_SIDE) {
        const scale = MAX_IMAGE_SIDE / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
        wasDownscaled = true;
      }

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setErrorMsg('Canvas 2D tidak didukung di perangkat ini.');
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      canvas.width = 1;
      canvas.height = 1;

      setLoadedSource({
        name: file.name,
        width: w,
        height: h,
        wasDownscaled,
        originalRgba: new Uint8ClampedArray(imageData.data),
      });
      setIgnoredBubbleIds([]);
      setCompareOriginalManga(false);
      setBgExtraSeeds([]);
      setProject(null);
      setUndoStack([]);
      setExportNotice(null);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setErrorMsg('Gagal membaca file gambar. Gunakan format PNG, JPG, atau WebP.');
    };
    img.src = objectUrl;
  }, []);

  const handleLoadSample = useCallback(() => {
    setErrorMsg(null);
    const { imageData } = generateSampleAnimeCharacter(720, 1080);
    setLoadedSource({
      name: 'Sample_Anime_Rig.png',
      width: imageData.width,
      height: imageData.height,
      wasDownscaled: false,
      originalRgba: new Uint8ClampedArray(imageData.data),
    });
    setMangaCleanEnabled(false);
    setIgnoredBubbleIds([]);
    setCompareOriginalManga(false);
    setRemoveBgEnabled(false);
    setBgExtraSeeds([]);
    setProject(null);
    setUndoStack([]);
    setExportNotice(null);
  }, []);

  const handleLoadMangaSample = useCallback(() => {
    setErrorMsg(null);
    const w = 640;
    const h = 900;
    const mangaRgba = generateSampleMangaPanel(w, h);
    setLoadedSource({
      name: 'Sample_Manga_Panel.png',
      width: w,
      height: h,
      wasDownscaled: false,
      originalRgba: new Uint8ClampedArray(mangaRgba),
    });
    setMangaCleanEnabled(true);
    setMangaBrightThresh(228);
    setMangaFeatherRadius(2);
    setIgnoredBubbleIds([]);
    setShowBubbleBoxes(true);
    setCompareOriginalManga(false);
    setRemoveBgEnabled(false);
    setBgExtraSeeds([]);
    setProject(null);
    setUndoStack([]);
    setExportNotice(null);
  }, []);

  const handleRunSlice = useCallback(async () => {
    if (!loadedSource || !processedSource) return;
    setErrorMsg(null);
    setIsProcessing(true);
    setProgressText('Memulai pemotongan...');
    setProgressPct(5);
    setExportNotice(null);

    try {
      const clampedTarget = Math.max(MIN_LAYERS, Math.min(MAX_LAYERS, targetCount));
      const sliced = await sliceImageIntoLayers(
        processedSource.rgba,
        loadedSource.width,
        loadedSource.height,
        {
          mode,
          targetCount: clampedTarget,
          gridPattern,
          yieldToUi: true,
          onProgress: (cur, tot, message) => {
            setProgressText(message);
            setProgressPct(Math.min(99, Math.round((cur / Math.max(1, tot)) * 100)));
          },
        }
      );

      setProgressPct(100);
      setProgressText(`Selesai (${sliced.layers.length} layer unik)`);
      setProject(sliced);
      setUndoStack([]);
      setSelectedLayerId(sliced.layers[0]?.id ?? null);
      setActiveTab('canvas');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan saat memotong gambar.');
    } finally {
      setIsProcessing(false);
    }
  }, [loadedSource, processedSource, targetCount, mode, gridPattern]);

  // Support ?autostart=1 for quick automated inspection
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && !loadedSource) {
      const { imageData } = generateSampleAnimeCharacter(720, 1080);
      const rgba = new Uint8ClampedArray(imageData.data);
      setLoadedSource({
        name: 'Sample_Anime_Rig.png',
        width: imageData.width,
        height: imageData.height,
        wasDownscaled: false,
        originalRgba: rgba,
      });
      sliceImageIntoLayers(rgba, imageData.width, imageData.height, {
        mode: 'rig80',
        targetCount: DEFAULT_LAYERS,
        gridPattern: 'grid',
      }).then((sliced) => {
        setProject(sliced);
        setSelectedLayerId(sliced.layers[0]?.id ?? null);
        setActiveTab('canvas');
      });
    }
  }, [loadedSource]);

  const handleToggleLayerVisibility = useCallback((layerId: number) => {
    setProject((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        layers: prev.layers.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
      };
    });
  }, []);

  const handleRenameLayer = useCallback(
    (layerId: number, rawNewName: string) => {
      if (!project) return;
      const safe = sanitizeAsciiName(rawNewName);
      const existingNames = new Set(
        project.layers.filter((l) => l.id !== layerId).map((l) => l.name)
      );
      let unique = safe;
      let suffix = 2;
      while (existingNames.has(unique)) {
        unique = `${safe}_${suffix++}`;
      }
      commitProjectEdit({
        ...project,
        layers: project.layers.map((l) => (l.id === layerId ? { ...l, name: unique } : l)),
      });
    },
    [project, commitProjectEdit]
  );

  const handleExportZip = useCallback(async () => {
    if (!project || !validationReport || !validationReport.allPassed) return;
    setIsExporting(true);
    setExportNotice(null);
    try {
      const { blob, filename } = await exportProjectZipStreaming(
        project,
        validationReport,
        exportOptions,
        (prog) => setExportProgress(prog)
      );
      const res = await saveBlobCrossPlatform(blob, filename);
      setExportNotice(res.message);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'Gagal mengekspor ZIP.');
    } finally {
      setIsExporting(false);
    }
  }, [project, validationReport, exportOptions]);

  const handleExportXmlOnly = useCallback(async () => {
    if (!project || !validationReport || !validationReport.allPassed || !xmlPreview) return;
    setExportNotice(null);
    try {
      const blob = new Blob([xmlPreview], { type: 'application/xml;charset=utf-8' });
      const filename = 'preset_am_cut.xml';
      const res = await saveBlobCrossPlatform(blob, filename);
      setExportNotice(res.message);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : 'Gagal mengekspor XML.');
    }
  }, [project, validationReport, xmlPreview]);

  const handleCleanOrphanPixels = useCallback(() => {
    if (!project) return;
    const { project: cleaned, cleanedPixels, cleanedIslands } = cleanOrphanPixels(project, 5);
    if (cleanedIslands > 0) {
      commitProjectEdit(cleaned);
      setOrphanNotice(
        `Debu piksel dibersihkan: ${cleanedIslands} pulau nyasar (${cleanedPixels} piksel) digabung ke tetangga terdekat.`
      );
    } else {
      setOrphanNotice('Tidak ditemukan debu piksel nyasar (1–5 px). Semua partisi sudah bersih.');
    }
  }, [project, commitProjectEdit]);

  const handleDownloadSinglePng = useCallback(
    async (layer: SliceProject['layers'][number]) => {
      if (!project) return;
      setSinglePngNotice(null);
      try {
        const res = await exportSingleLayerPng(project, layer);
        setSinglePngNotice(res.message);
      } catch (err) {
        setSinglePngNotice(err instanceof Error ? err.message : 'Gagal mengunduh PNG potongan.');
      }
    },
    [project]
  );

  const navItems: Array<{ id: TabId; label: string; icon: typeof Upload }> = [
    { id: 'import', label: 'Import', icon: Upload },
    { id: 'canvas', label: 'Kanvas', icon: Paintbrush },
    { id: 'layers', label: 'Layer', icon: Layers },
    { id: 'potongan', label: 'Potongan', icon: Images },
    { id: 'export', label: 'Export', icon: Download },
    { id: 'studio', label: 'Studio', icon: Wand2 },
  ];

  return (
    <div className="min-h-screen bg-[#090A0D] text-[#F1F5F9] flex flex-col">
      {/* Compact Sticky Top Bar (54px + safe-area top) — 3-Zone Contract */}
      <header className="sticky top-0 z-30 pt-safe bg-[#0D0F14]/95 backdrop-blur-md border-b border-[#252934]">
        <div className="max-w-7xl mx-auto h-[54px] px-4 sm:px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/assets/aistudio/file_00000000fd488211b7840461f118c831_ea15bcf5.png"
              alt="Logo AM Cut"
              className="w-8 h-8 rounded-lg border border-[#323846] object-cover shrink-0"
            />
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
              AM <span className="text-[#CBD5E1]">Cut</span>
            </span>
          </div>

          {/* Desktop 6-tab navigation */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Navigasi utama">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`min-h-[44px] px-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#F1F5F9] text-white font-semibold'
                      : 'border-transparent text-[#8B93A7] hover:text-[#E2E8F0]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Single contextual summary action */}
          <button
            type="button"
            onClick={() => setActiveTab(project ? 'export' : 'import')}
            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#181B23] hover:bg-[#F1F5F9] hover:text-[#090A0D] border border-[#2F3545] text-xs font-mono-tabular font-semibold text-[#E2E8F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {project
              ? `${project.layers.length}/${project.targetCount} Layer`
              : `Target ${targetCount} Layer`}
          </button>
        </div>
      </header>

      {/* Main Content Area (padded for fixed mobile bottom nav) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 pt-5 pb-24 md:pb-8">
        {activeTab === 'import' && (
          <TabImport
            imageName={loadedSource?.name ?? null}
            imageWidth={loadedSource?.width ?? 0}
            imageHeight={loadedSource?.height ?? 0}
            wasDownscaled={loadedSource?.wasDownscaled ?? false}
            previewDataUrl={processedSource?.previewUrl ?? null}
            foregroundPixels={processedSource?.foregroundPixels ?? 0}
            mangaCleanEnabled={mangaCleanEnabled}
            mangaBrightThresh={mangaBrightThresh}
            mangaFeatherRadius={mangaFeatherRadius}
            mangaBubbles={processedSource?.mangaBubbles ?? []}
            mangaBubblesCleaned={processedSource?.mangaBubblesCleaned ?? 0}
            mangaTextPixelsRemoved={processedSource?.mangaTextPixelsRemoved ?? 0}
            ignoredBubbleIds={ignoredBubbleIds}
            showBubbleBoxes={showBubbleBoxes}
            compareOriginalManga={compareOriginalManga}
            removeBgEnabled={removeBgEnabled}
            bgTolerance={bgTolerance}
            bgSeedCount={bgExtraSeeds.length}
            mode={mode}
            gridPattern={gridPattern}
            targetCount={targetCount}
            isProcessing={isProcessing}
            progressText={progressText}
            progressPct={progressPct}
            errorMsg={errorMsg}
            onFileSelected={handleFileSelected}
            onLoadSample={handleLoadSample}
            onLoadMangaSample={handleLoadMangaSample}
            onToggleMangaClean={(enabled) => {
              setMangaCleanEnabled(enabled);
              if (!enabled) setCompareOriginalManga(false);
            }}
            onChangeMangaBrightThresh={setMangaBrightThresh}
            onChangeMangaFeatherRadius={setMangaFeatherRadius}
            onToggleBubbleIgnore={(bubbleId) => {
              setIgnoredBubbleIds((prev) =>
                prev.includes(bubbleId) ? prev.filter((id) => id !== bubbleId) : [...prev, bubbleId]
              );
            }}
            onResetIgnoredBubbles={() => setIgnoredBubbleIds([])}
            onToggleShowBubbleBoxes={() => setShowBubbleBoxes((prev) => !prev)}
            onToggleCompareOriginalManga={() => setCompareOriginalManga((prev) => !prev)}
            onToggleRemoveBg={setRemoveBgEnabled}
            onChangeBgTolerance={setBgTolerance}
            onAddBgSeed={(pt) => setBgExtraSeeds((prev) => [...prev, pt])}
            onResetBgSeeds={() => setBgExtraSeeds([])}
            onChangeMode={setMode}
            onChangeGridPattern={setGridPattern}
            onChangeTargetCount={(n) => {
              const clamped = Math.max(MIN_LAYERS, Math.min(MAX_LAYERS, n));
              setTargetCount(clamped);
              if (project) {
                commitProjectEdit(rebalanceProjectToTarget(project, clamped));
              }
            }}
            onRunSlice={handleRunSlice}
          />
        )}

        {activeTab === 'canvas' && (
          <TabCanvasEditor
            project={project}
            selectedLayerId={selectedLayerId}
            canUndo={undoStack.length > 0}
            onSelectLayer={setSelectedLayerId}
            onToggleLayerVisibility={handleToggleLayerVisibility}
            onBrushStroke={(cx, cy, radius, layerId) => {
              if (project) commitProjectEdit(applyBrushStroke(project, cx, cy, radius, layerId));
            }}
            onLassoPolygon={(points, layerId) => {
              if (project) commitProjectEdit(applyLassoPolygon(project, points, layerId));
            }}
            onCutLineSplit={(p1, p2, layerId) => {
              if (project) {
                commitProjectEdit(
                  applyCutLineSplit(project, p1, p2, layerId, {
                    createNewLayer: project.layers.length < MAX_LAYERS,
                  })
                );
              }
            }}
            onUndo={handleUndo}
            onCleanOrphanPixels={handleCleanOrphanPixels}
            orphanNotice={orphanNotice}
            onGoImport={() => setActiveTab('import')}
          />
        )}

        {activeTab === 'layers' && (
          <TabLayerInspector
            project={project}
            validation={validationReport}
            selectedLayerId={selectedLayerId}
            onHighlightOnCanvas={(layerId) => {
              setSelectedLayerId(layerId);
              setActiveTab('canvas');
            }}
            onPreviewSlice={(layerId) => {
              setSelectedLayerId(layerId);
              setActiveTab('potongan');
            }}
            onToggleVisibility={handleToggleLayerVisibility}
            onRenameLayer={handleRenameLayer}
            onSplitLayer={(layerId) => {
              if (project) commitProjectEdit(splitLayerById(project, layerId));
            }}
            onMergeLayer={(fromId, intoId) => {
              if (project) commitProjectEdit(mergeLayers(project, fromId, intoId, false));
            }}
            onAutoRebalance={() => {
              if (project) commitProjectEdit(rebalanceProjectToTarget(project, project.targetCount));
            }}
            onCleanOrphanPixels={handleCleanOrphanPixels}
            orphanNotice={orphanNotice}
            onGoImport={() => setActiveTab('import')}
          />
        )}

        {activeTab === 'potongan' && (
          <TabPotonganPreview
            project={project}
            selectedLayerId={selectedLayerId}
            exportAnimationPreset={exportOptions.animationPreset ?? 'none'}
            onSyncPresetToExport={(preset) =>
              setExportOptions((prev) => ({
                ...prev,
                animationPreset: preset,
                includeIdleAnimation: true,
              }))
            }
            onSelectLayer={setSelectedLayerId}
            onEditOnCanvas={(layerId) => {
              setSelectedLayerId(layerId);
              setActiveTab('canvas');
            }}
            onDownloadSinglePng={handleDownloadSinglePng}
            downloadNotice={singlePngNotice}
            onGoImport={() => setActiveTab('import')}
          />
        )}

        {activeTab === 'export' && (
          <TabExportValidation
            project={project}
            validation={validationReport}
            exportOptions={exportOptions}
            isExporting={isExporting}
            exportProgress={exportProgress}
            exportNotice={exportNotice}
            onChangeOptions={setExportOptions}
            onExportZip={handleExportZip}
            onExportXmlOnly={handleExportXmlOnly}
            onGoImport={() => setActiveTab('import')}
          />
        )}

        {activeTab === 'studio' && (
          <TabStudioTools
            currentProjectXml={xmlPreview}
            project={project}
            onLoadSampleAndSlice={() => {
              const { imageData } = generateSampleAnimeCharacter(720, 1080);
              const rgba = new Uint8ClampedArray(imageData.data);
              setLoadedSource({
                name: 'Sample_Anime_Rig.png',
                width: imageData.width,
                height: imageData.height,
                wasDownscaled: false,
                originalRgba: rgba,
              });
              sliceImageIntoLayers(rgba, imageData.width, imageData.height, {
                mode: 'rig80',
                targetCount: DEFAULT_LAYERS,
                gridPattern: 'grid',
              }).then((sliced) => {
                setProject(sliced);
                setSelectedLayerId(sliced.layers[0]?.id ?? null);
              });
            }}
            onGoImport={() => setActiveTab('import')}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (56px height + safe area, <= 15% aggregate sticky height) */}
      <nav
        aria-label="Navigasi bawah mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0D0F14]/95 backdrop-blur-md border-t border-[#252934] pb-safe shadow-[0_-8px_24px_rgba(0,0,0,0.6)]"
      >
        <div className="grid grid-cols-6 h-14">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-0.5 transition-colors cursor-pointer ${
                  active ? 'text-[#F8FAFC]' : 'text-[#7C8499] hover:text-[#CBD5E1]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-0.5 rounded-full bg-[#E2E8F0]"
                  />
                )}
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={active ? 2.25 : 1.75} />
                <span className="text-[10px] font-medium tracking-tight leading-none whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
