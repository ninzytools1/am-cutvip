import JSZip from 'jszip';
import type { ExportOptions, ExportProgress, SliceProject, ValidationReport } from './types';
import { generateAlightMotionXML, generateManifestJson, generateReadmeTxt } from './xmlExporter';

/**
 * Helper to save a Blob cleanly in both Capacitor Android WebView (Filesystem API)
 * and standard mobile/desktop browsers (Object URL anchor download fallback).
 */
export async function saveBlobCrossPlatform(blob: Blob, filename: string): Promise<'capacitor' | 'browser'> {
  const cap = (window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {
        Filesystem?: {
          writeFile: (opts: { path: string; data: string; directory?: string }) => Promise<unknown>;
        };
      };
    };
  }).Capacitor;

  if (cap?.isNativePlatform?.() && cap.Plugins?.Filesystem) {
    const base64 = await blobToBase64(blob);
    await cap.Plugins.Filesystem.writeFile({
      path: `Download/${filename}`,
      data: base64,
      directory: 'DOCUMENTS',
    });
    return 'capacitor';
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
  return 'browser';
}

function blobToBase64(blob: Blob): Promise<string> {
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
