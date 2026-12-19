import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import JSZip from 'jszip';
import type { ExportOptions, ExportProgress, LayerMetadata, SliceProject, ValidationReport } from './types';
import {
  generateAlightMotionXML,
  generateGroupSplitXMLs,
  generateManifestJson,
  generateReadmeTxt,
} from './xmlExporter';

export interface SaveResult {
  target: 'capacitor' | 'browser';
  message: string;
}

interface NativeFsLike {
  writeFile: (opts: {
    path: string;
    data: string;
    directory?: string;
    recursive?: boolean;
  }) => Promise<{ uri?: string }>;
  getUri?: (opts: { path: string; directory: string }) => Promise<{ uri: string }>;
}

interface NativeShareLike {
  share: (opts: {
    title?: string;
    text?: string;
    url?: string;
    files?: string[];
    dialogTitle?: string;
  }) => Promise<unknown>;
}

/**
 * Helper to save a Blob cleanly in both Capacitor Android WebView (Filesystem + Share API)
 * and standard mobile/desktop browsers (Object URL anchor download fallback).
 */
export async function saveBlobCrossPlatform(blob: Blob, filename: string): Promise<SaveResult> {
  const globalCap = (globalThis as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {
        Filesystem?: NativeFsLike;
        Share?: NativeShareLike;
      };
    };
  }).Capacitor;

  const isNative = Boolean(globalCap?.isNativePlatform?.() || Capacitor.isNativePlatform());

  if (isNative) {
    // Prefer injected test/bridge plugin if provided, otherwise use official Capacitor 7 ESM plugins
    const fsPlugin: NativeFsLike = globalCap?.Plugins?.Filesystem ?? {
      writeFile: (opts) =>
        Filesystem.writeFile({
          path: opts.path,
          data: opts.data,
          directory: (opts.directory as Directory | undefined) ?? Directory.Cache,
          recursive: opts.recursive ?? true,
        }),
      getUri: (opts) =>
        Filesystem.getUri({
          path: opts.path,
          directory: opts.directory as Directory,
        }),
    };

    const sharePlugin: NativeShareLike = globalCap?.Plugins?.Share ?? {
      share: (opts) => Share.share(opts),
    };

    const base64 = await blobToBase64(blob);
    let savedDocs = false;
    let savedExternal = false;
    let cacheUri: string | undefined;
    let lastError = '';

    // 1. Write to app Cache root first (matches <cache-path path="." /> in FileProvider, zero permissions needed)
    try {
      const cacheRes = await fsPlugin.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      cacheUri = cacheRes?.uri;
      if (!cacheUri && fsPlugin.getUri) {
        const uriRes = await fsPlugin.getUri({
          path: filename,
          directory: Directory.Cache,
        });
        cacheUri = uriRes?.uri;
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }

    // 2. Also try persistent copy in Documents/AM_Cut/ (may work for app-created files on Android 11+)
    try {
      await fsPlugin.writeFile({
        path: `AM_Cut/${filename}`,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      savedDocs = true;
    } catch {
      // Scoped storage on some Android 11-15 ROMs blocks non-media files in Documents
    }

    // 3. Also try app's external files dir (/Android/data/<appId>/files/AM_Cut/, accessible via File Manager)
    try {
      await fsPlugin.writeFile({
        path: `AM_Cut/${filename}`,
        data: base64,
        directory: Directory.External,
        recursive: true,
      });
      savedExternal = true;
    } catch {
      // Ignore if external storage unavailable
    }

    // 4. Trigger Android Share / Save sheet so user can save straight to Download or open in AM/ZArchiver
    if (cacheUri) {
      try {
        await sharePlugin.share({
          title: filename,
          text: `Ekspor ${filename} dari AM Cut`,
          url: cacheUri,
          dialogTitle: 'Simpan atau Bagikan File AM Cut',
        });
        return {
          target: 'capacitor',
          message: savedDocs
            ? `Tersimpan di Documents/AM_Cut/${filename} & menu Bagikan dibuka.`
            : `File ${filename} siap disimpan ke Download/Folder lewat menu Bagikan Android.`,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('cancel') || msg.includes('abort')) {
          if (savedDocs || savedExternal) {
            return {
              target: 'capacitor',
              message: savedDocs
                ? `Tersimpan di Documents/AM_Cut/${filename}.`
                : `Tersimpan di Android/data/com.amcut.rigslicer/files/AM_Cut/${filename}.`,
            };
          }
          return {
            target: 'capacitor',
            message: `Berbagi dibatalkan. Ketuk lagi untuk menyimpan ${filename}.`,
          };
        }
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    if (savedDocs) {
      return {
        target: 'capacitor',
        message: `Tersimpan di penyimpanan Android: Documents/AM_Cut/${filename}`,
      };
    }

    if (savedExternal) {
      return {
        target: 'capacitor',
        message: `Tersimpan di folder Android/data/com.amcut.rigslicer/files/AM_Cut/${filename}`,
      };
    }

    // 5. Final fallback: internal app Data directory (never fall through to broken blob <a download> in APK!)
    try {
      await fsPlugin.writeFile({
        path: `exports/${filename}`,
        data: base64,
        directory: Directory.Data,
        recursive: true,
      });
      return {
        target: 'capacitor',
        message: `Tersimpan di penyimpanan internal aplikasi: exports/${filename}`,
      };
    } catch (err) {
      const dataErr = err instanceof Error ? err.message : String(err);
      throw new Error(`Gagal menyimpan ${filename} di Android (${lastError || dataErr}).`);
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
  return {
    target: 'browser',
    message: `Berhasil mengunduh ${filename} (${Math.max(1, Math.round(blob.size / 1024))} KB).`,
  };
}

async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof FileReader === 'undefined') {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Gagal mengonversi kanvas ke PNG Blob'));
    }, 'image/png');
  });
}

function yieldNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/**
 * Single-Buffer Streaming ZIP Exporter (Android WebView OOM-safe).
 * Uses strictly ONE reusable scratch <canvas> and streams each PNG directly into JSZip
 * using compression: 'STORE' (saves CPU/RAM since PNGs are already compressed).
 */
export async function exportProjectZipStreaming(
  project: SliceProject,
  validation: ValidationReport,
  options: ExportOptions,
  onProgress: (progress: ExportProgress) => void
): Promise<{ blob: Blob; filename: string }> {
  if (!validation.allPassed) {
    throw new Error('Export diblokir: Validasi wajib belum lolos 100%.');
  }

  const zip = new JSZip();
  const slicesFolder = zip.folder('slices')!;
  const sortedByZ = [...project.layers].sort((a, b) => a.zOrder - b.zOrder || a.id - b.id);
  const total = sortedByZ.length;

  // SINGLE reusable scratch canvas (never hold N canvases/ImageData in RAM!)
  const scratchCanvas = document.createElement('canvas');
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: false });
  if (!ctx) throw new Error('Canvas 2D context tidak tersedia');

  const { width: imgW, height: imgH, sourceData, labelMap } = project;

  for (let i = 0; i < total; i++) {
    const layer = sortedByZ[i];
    const outW = options.fullCanvasPng ? imgW : layer.bbox.w;
    const outH = options.fullCanvasPng ? imgH : layer.bbox.h;
    const startX = options.fullCanvasPng ? 0 : layer.bbox.x;
    const startY = options.fullCanvasPng ? 0 : layer.bbox.y;

    scratchCanvas.width = outW;
    scratchCanvas.height = outH;

    const imgData = ctx.createImageData(outW, outH);
    const dest = imgData.data;

    const copyXMin = Math.max(0, layer.bbox.x - startX);
    const copyXMax = Math.min(outW, layer.bbox.x + layer.bbox.w - startX);
    const copyYMin = Math.max(0, layer.bbox.y - startY);
    const copyYMax = Math.min(outH, layer.bbox.y + layer.bbox.h - startY);

    for (let dy = copyYMin; dy < copyYMax; dy++) {
      const sy = startY + dy;
      const srcRow = sy * imgW;
      const dstRow = dy * outW;
      for (let dx = copyXMin; dx < copyXMax; dx++) {
        const sx = startX + dx;
        const sIdx = srcRow + sx;
        if (labelMap[sIdx] === layer.id) {
          const sp = sIdx * 4;
          const dp = (dstRow + dx) * 4;
          dest[dp] = sourceData[sp];
          dest[dp + 1] = sourceData[sp + 1];
          dest[dp + 2] = sourceData[sp + 2];
          dest[dp + 3] = sourceData[sp + 3];
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    const pngBlob = await canvasToPngBlob(scratchCanvas);
    slicesFolder.file(`${layer.name}.png`, pngBlob, { compression: 'STORE' });

    // Clear scratch buffer immediately before next iteration
    ctx.clearRect(0, 0, outW, outH);

    onProgress({
      phase: 'layers',
      current: i + 1,
      total,
      message: `Memproses layer ${i + 1}/${total}...`,
    });

    // Yield every 2 layers so mobile UI & progress bar remain silky smooth
    if ((i + 1) % 2 === 0) {
      await yieldNextFrame();
    }
  }

  // Render rekonstruksi_preview.png on the SAME single scratch canvas
  onProgress({
    phase: 'preview',
    current: total,
    total,
    message: 'Membuat rekonstruksi_preview.png...',
  });
  scratchCanvas.width = imgW;
  scratchCanvas.height = imgH;
  const reconData = ctx.createImageData(imgW, imgH);
  const reconDest = reconData.data;
  for (let i = 0; i < imgW * imgH; i++) {
    if (labelMap[i] > 0) {
      const p = i * 4;
      reconDest[p] = sourceData[p];
      reconDest[p + 1] = sourceData[p + 1];
      reconDest[p + 2] = sourceData[p + 2];
      reconDest[p + 3] = sourceData[p + 3];
    }
  }
  ctx.putImageData(reconData, 0, 0);
  const previewBlob = await canvasToPngBlob(scratchCanvas);
  zip.file('rekonstruksi_preview.png', previewBlob, { compression: 'STORE' });

  // Release scratch canvas memory completely
  scratchCanvas.width = 1;
  scratchCanvas.height = 1;

  onProgress({
    phase: 'xml',
    current: total,
    total,
    message: 'Menyusun preset_am_cut.xml & manifest...',
  });

  const xmlStr = generateAlightMotionXML(project, options);
  const manifestStr = generateManifestJson(project, validation, options);
  const readmeStr = generateReadmeTxt(project, options);

  zip.file('preset_am_cut.xml', xmlStr);
  if (options.splitExportByGroup) {
    const groupXmls = generateGroupSplitXMLs(project, options);
    for (const gItem of groupXmls) {
      zip.file(gItem.filename, gItem.xml);
    }
  }
  zip.file('manifest_validasi.json', manifestStr);
  zip.file('README_IMPORT_AM.txt', readmeStr);

  onProgress({
    phase: 'zip',
    current: total,
    total,
    message: 'Membungkus arsip ZIP (STORE)...',
  });
  await yieldNextFrame();

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE',
  });

  onProgress({
    phase: 'done',
    current: total,
    total,
    message: 'Ekspor ZIP selesai!',
  });

  const filename = `AM_Cut_${project.layers.length}Layers_${project.width}x${project.height}.zip`;
  return { blob: zipBlob, filename };
}

/**
 * Exports a single isolated layer as a cropped transparent PNG using one scratch canvas.
 */
export async function exportSingleLayerPng(
  project: SliceProject,
  layer: LayerMetadata
): Promise<SaveResult> {
  const { width: imgW, sourceData, labelMap } = project;
  const { x: bx, y: by, w: outW, h: outH } = layer.bbox;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D tidak tersedia');

  const imgData = ctx.createImageData(outW, outH);
  const dest = imgData.data;

  for (let dy = 0; dy < outH; dy++) {
    const srcRow = (by + dy) * imgW;
    const dstRow = dy * outW;
    for (let dx = 0; dx < outW; dx++) {
      const sIdx = srcRow + bx + dx;
      if (labelMap[sIdx] === layer.id) {
        const sp = sIdx * 4;
        const dp = (dstRow + dx) * 4;
        dest[dp] = sourceData[sp];
        dest[dp + 1] = sourceData[sp + 1];
        dest[dp + 2] = sourceData[sp + 2];
        dest[dp + 3] = sourceData[sp + 3];
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const blob = await canvasToPngBlob(canvas);
  canvas.width = 1;
  canvas.height = 1;
  return saveBlobCrossPlatform(blob, `${layer.name}.png`);
}
