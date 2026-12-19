import { GROUP_ORDER, GROUPS } from './rigDefinitions';
import type { ExportOptions, GroupId, LayerMetadata, SliceProject, ValidationReport } from './types';

/**
 * Escapes XML attribute/text content and strips illegal XML 1.0 control characters.
 */
export function escapeXml(raw: string): string {
  const safe = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function fmtCoord(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/**
 * Generates an Alight Motion compatible XML preset (`preset_am_cut.xml`).
 * - Sorted strictly by zOrder ascending (bottom-most first, top-most last).
 * - Unique sequential integer IDs across null parent containers and all N layers.
 * - Center-relative `location` coordinates:
 *     offsetX = (cropCenterX - canvasWidth / 2)
 *     offsetY = (cropCenterY - canvasHeight / 2)
 */
export function generateAlightMotionXML(
  project: SliceProject,
  options: ExportOptions
): string {
  const { width, height, layers } = project;
  const fps = Math.max(24, Math.min(120, Math.round(options.fps || 60)));
  const totalTime = Math.max(1000, Math.round(options.durationMs || 5000));

  const sortedByZ = [...layers].sort((a, b) => a.zOrder - b.zOrder || a.id - b.id);

  let nextXmlId = 1001;
  const groupParentIds = new Map<GroupId, number>();

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="utf-8"?>');
  lines.push(
    `<scene title="${escapeXml(`AM_Cut_${layers.length}Layers`)}" width="${width}" height="${height}" fps="${fps}" totalTime="${totalTime}" bgcolor="#00000000" exportMode="${options.fullCanvasPng ? 'full-canvas' : 'tight-crop'}">`
  );

  // Media asset manifest entries (1:1 match with slices/*.png)
  lines.push('  <media>');
  for (const layer of sortedByZ) {
    const assetUri = `slices/${layer.name}.png`;
    lines.push(
      `    <asset id="${nextXmlId++}" name="${escapeXml(layer.name)}" src="${escapeXml(assetUri)}" type="image/png" width="${options.fullCanvasPng ? width : layer.bbox.w}" height="${options.fullCanvasPng ? height : layer.bbox.h}" />`
    );
  }
  lines.push('  </media>');

  // Optional Group Null parents (Grup A-G) to keep timeline tidy with 80+ layers
  if (options.groupByNull) {
    const activeGroups = GROUP_ORDER.filter((g) => sortedByZ.some((l) => l.group === g));
    for (const g of activeGroups) {
      const parentId = nextXmlId++;
      groupParentIds.set(g, parentId);
      const groupInfo = GROUPS[g];
      lines.push(
        `  <nullobj id="${parentId}" label="${escapeXml(`Grup_${g}_${groupInfo.shortTitle.replace(/[^A-Za-z0-9_]/g, '_')}`)}" startTime="0" endTime="${totalTime}" blend="normal">`
      );
      lines.push('    <transform>');
      lines.push('      <location value="0,0,0" />');
      lines.push('      <pivot value="0,0,0" />');
      lines.push('      <scale value="1,1" />');
      lines.push('      <rotation value="0" />');
      lines.push('      <opacity value="1" />');
      lines.push('    </transform>');
      lines.push('  </nullobj>');
    }
  }

  // Render layers in exact anatomical Z-order
  for (const layer of sortedByZ) {
    const elemId = nextXmlId++;
    const assetPath = `slices/${layer.name}.png`;

    const cropCenterX = layer.bbox.x + layer.bbox.w / 2;
    const cropCenterY = layer.bbox.y + layer.bbox.h / 2;

    const offsetX = options.fullCanvasPng ? 0 : cropCenterX - width / 2;
    const offsetY = options.fullCanvasPng ? 0 : cropCenterY - height / 2;
    const outW = options.fullCanvasPng ? width : layer.bbox.w;
    const outH = options.fullCanvasPng ? height : layer.bbox.h;

    const parentAttr =
      options.groupByNull && groupParentIds.has(layer.group)
        ? ` parent="${groupParentIds.get(layer.group)}"`
        : '';

    const groupColor = GROUPS[layer.group]?.color ?? '#00f2ff';

    if (options.guideVectorPlaceholder) {
      // Guide vector rectangle with group color outline + linked media ref for relinking
      lines.push(
        `  <shape id="${elemId}"${parentAttr} label="${escapeXml(layer.name)}" s=".rect" media="${escapeXml(assetPath)}" src="${escapeXml(assetPath)}" startTime="0" endTime="${totalTime}" zOrder="${layer.zOrder}" fillType="none">`
      );
      lines.push('    <transform>');
      lines.push(`      <location value="${fmtCoord(offsetX)},${fmtCoord(offsetY)},0" />`);
      lines.push('      <pivot value="0,0,0" />');
      lines.push(`      <size value="${outW},${outH}" />`);
      lines.push('      <scale value="1,1" />');
      lines.push('      <rotation value="0" />');
      lines.push('      <opacity value="1" />');
      lines.push('    </transform>');
      lines.push(`    <stroke color="${escapeXml(groupColor)}" size="2" direction="inside" />`);
      lines.push(
        `    <property name="size" type="vec2" value="${outW},${outH}" />`
      );
      lines.push('  </shape>');
    } else {
      lines.push(
        `  <mediaLayer id="${elemId}"${parentAttr} label="${escapeXml(layer.name)}" media="${escapeXml(assetPath)}" src="${escapeXml(assetPath)}" startTime="0" endTime="${totalTime}" zOrder="${layer.zOrder}" blend="normal">`
      );
      lines.push('    <transform>');
      lines.push(`      <location value="${fmtCoord(offsetX)},${fmtCoord(offsetY)},0" />`);
      lines.push('      <pivot value="0,0,0" />');
      lines.push(`      <size value="${outW},${outH}" />`);
      lines.push('      <scale value="1,1" />');
      lines.push('      <rotation value="0" />');
      lines.push('      <opacity value="1" />');
      lines.push('    </transform>');
      lines.push('  </mediaLayer>');
    }
  }

  lines.push('</scene>');
  return lines.join('\n');
}

export function generateManifestJson(
  project: SliceProject,
  validation: ValidationReport,
  options: ExportOptions
): string {
  const sortedByZ = [...project.layers].sort((a, b) => a.zOrder - b.zOrder || a.id - b.id);
  const payload = {
    generator: 'AM Cut',
    exportedAt: new Date().toISOString(),
    canvas: {
      width: project.width,
      height: project.height,
      fps: options.fps,
      totalTimeMs: options.durationMs,
      pngMode: options.fullCanvasPng ? 'full-canvas' : 'tight-crop',
      groupByNull: options.groupByNull,
      guideVectorPlaceholder: options.guideVectorPlaceholder,
    },
    validationSummary: {
      allPassed: validation.allPassed,
      layerCount: `${validation.actualCount}/${validation.targetCount}`,
      emptyLayers: validation.emptyCount,
      duplicateContent: validation.duplicateContentCount,
      missingPixels: validation.missingPixels,
      overlapPixels: validation.overlapPixels,
      coveragePercent:
        validation.foregroundPixels > 0
          ? Number(((validation.assignedPixels / validation.foregroundPixels) * 100).toFixed(4))
          : 0,
      xmlValid: validation.xmlValidOk,
    },
    layers: sortedByZ.map((l: LayerMetadata) => ({
      id: l.id,
      name: l.name,
      file: `slices/${l.name}.png`,
      group: l.group,
      zOrder: l.zOrder,
      bbox: l.bbox,
      amOffset: {
        x: options.fullCanvasPng ? 0 : Number((l.bbox.x + l.bbox.w / 2 - project.width / 2).toFixed(2)),
        y: options.fullCanvasPng ? 0 : Number((l.bbox.y + l.bbox.h / 2 - project.height / 2).toFixed(2)),
      },
      pixelCount: l.pixelCount,
      contentHash: l.contentHash,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function generateReadmeTxt(project: SliceProject, options: ExportOptions): string {
  return [
    '============================================================',
    'AM CUT — PANDUAN IMPOR XML & RELINK KE ALIGHT MOTION',
    '============================================================',
    '',
    `Total Layer Unik : ${project.layers.length}`,
    `Dimensi Kanvas   : ${project.width} x ${project.height} px (${options.fps} fps)`,
    `Mode PNG         : ${options.fullCanvasPng ? 'Full-Canvas (Terkunci 0,0)' : 'Tight-Cropped (Offset Center Presisi)'}`,
    `Grouping Null    : ${options.groupByNull ? 'Aktif (Grup A-G)' : 'Nonaktif'}`,
    '',
    'LANGKAH IMPOR KE ALIGHT MOTION:',
    '1. Ekstrak seluruh isi file .zip ini ke satu folder di penyimpanan HP Anda',
    '   (contoh: /Download/AM_Cut_Project/).',
    '2. Pastikan folder "slices/" berada di direktori yang sama dengan file',
    '   "preset_am_cut.xml".',
    '3. Buka Alight Motion -> pilih tab Projects / Templates -> Import XML',
    '   dan pilih file "preset_am_cut.xml".',
    '4. Jika Alight Motion meminta relink media:',
    '   Arahkan ke folder "slices/" dan pilih file PNG sesuai nama layer',
    '   (contoh: 01_Ahoge_Helai_Atas.png -> layer 01_Ahoge_Helai_Atas).',
    '5. Seluruh posisi offset (location) sudah dihitung relatif titik tengah',
    '   kanvas AM sehingga seluruh bagian langsung menyatu tanpa bergeser.',
    '',
    'Catatan Validasi:',
    '- Cek "rekonstruksi_preview.png" sebagai referensi gabungan 100% utuh.',
    '- Cek "manifest_validasi.json" untuk audit bbox, zOrder, dan hash FNV-1a.',
  ].join('\n');
}
