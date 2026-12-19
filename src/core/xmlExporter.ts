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

function fmtAmFloat(n: number): string {
  return n.toFixed(6);
}

/**
 * Generates an Alight Motion compatible XML preset (`preset_am_cut.xml`).
 * Follows Alight Motion's real `<scene>` + `<media>` + `<shape s=".rect" fillType="media" fillImage="...">` schema
 * so imported layers appear as real media-bound rectangle layers with accurate positions and half-extent sizes.
 *
 * Coordinate precision:
 * - Unparented: `<location>` sits at `(cropCenterX, cropCenterY, 0)` on the AM canvas.
 * - Grouped under `<nullobj>`: parent `<nullobj>` sits at canvas center `(width/2, height/2, 0)` and
 *   each child layer `<location>` uses exact center-relative offset:
 *     `offsetX = cropCenterX - canvasWidth / 2`
 *     `offsetY = cropCenterY - canvasHeight / 2`
 * - `<property name="size" type="vec2">` uses AM `.rect` half-extents `(outW / 2, outH / 2)`.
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
    `<scene title="${escapeXml(`AM_Cut_${layers.length}Layers`)}" width="${width}" height="${height}" exportWidth="${width}" exportHeight="${height}" fps="${fps}" totalTime="${totalTime}" bgcolor="#00000000" amver="594" amplatform="android">`
  );

  // Top-level <media> declarations directly under <scene> (Alight Motion schema)
  for (const layer of sortedByZ) {
    const outW = options.fullCanvasPng ? width : layer.bbox.w;
    const outH = options.fullCanvasPng ? height : layer.bbox.h;
    const fileName = `${layer.name}.png`;
    const assetUri = `slices/${fileName}`;
    lines.push(
      `  <media uri="${escapeXml(assetUri)}" filename="${escapeXml(fileName)}" title="${escapeXml(fileName)}" type="image/png" width="${outW}" height="${outH}" />`
    );
  }

  // Optional Group Null parents (Grup A-G) centered at (width/2, height/2, 0)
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
      lines.push(`      <location value="${fmtAmFloat(width / 2)},${fmtAmFloat(height / 2)},0.000000" />`);
      lines.push('      <pivot value="0.000000,0.000000,0.000000" />');
      lines.push('      <scale value="1.000000,1.000000" />');
      lines.push('      <rotation value="0.000000" />');
      lines.push('      <opacity value="1.000000" />');
      lines.push('    </transform>');
      lines.push('  </nullobj>');
    }
  }

  // Render layers in exact anatomical Z-order using Alight Motion <shape s=".rect">
  for (const layer of sortedByZ) {
    const elemId = nextXmlId++;
    const assetPath = `slices/${layer.name}.png`;

    const cropCenterX = layer.bbox.x + layer.bbox.w / 2;
    const cropCenterY = layer.bbox.y + layer.bbox.h / 2;

    const outW = options.fullCanvasPng ? width : layer.bbox.w;
    const outH = options.fullCanvasPng ? height : layer.bbox.h;

    const offsetX = options.fullCanvasPng ? 0 : cropCenterX - width / 2;
    const offsetY = options.fullCanvasPng ? 0 : cropCenterY - height / 2;

    // Parented layers use center-relative offset; unparented layers use canvas center coordinates
    const locX = options.groupByNull
      ? offsetX
      : options.fullCanvasPng
      ? width / 2
      : cropCenterX;
    const locY = options.groupByNull
      ? offsetY
      : options.fullCanvasPng
      ? height / 2
      : cropCenterY;

    const parentAttr =
      options.groupByNull && groupParentIds.has(layer.group)
        ? ` parent="${groupParentIds.get(layer.group)}"`
        : '';

    const groupColor = GROUPS[layer.group]?.color ?? '#00f2ff';
    const halfW = outW / 2;
    const halfH = outH / 2;

    if (options.guideVectorPlaceholder) {
      // Guide outline box + fillImage attribute ready for relinking
      lines.push(
        `  <shape id="${elemId}"${parentAttr} label="${escapeXml(layer.name)}" startTime="0" endTime="${totalTime}" fillType="none" fillImage="${escapeXml(assetPath)}" mediaFillMode="fill" s=".rect">`
      );
      lines.push('    <transform>');
      lines.push(`      <location value="${fmtAmFloat(locX)},${fmtAmFloat(locY)},0.000000" />`);
      lines.push('      <pivot value="0.000000,0.000000,0.000000" />');
      lines.push('      <scale value="1.000000,1.000000" />');
      lines.push('      <rotation value="0.000000" />');
      lines.push('      <opacity value="1.000000" />');
      lines.push('    </transform>');
      lines.push(`    <stroke color="${escapeXml(groupColor)}" size="2" direction="inside" />`);
      lines.push(`    <property name="size" type="vec2" value="${fmtAmFloat(halfW)},${fmtAmFloat(halfH)}" />`);
      lines.push('  </shape>');
    } else {
      lines.push(
        `  <shape id="${elemId}"${parentAttr} label="${escapeXml(layer.name)}" startTime="0" endTime="${totalTime}" fillType="media" fillImage="${escapeXml(assetPath)}" mediaFillMode="fill" s=".rect">`
      );
      lines.push('    <transform>');
      lines.push(`      <location value="${fmtAmFloat(locX)},${fmtAmFloat(locY)},0.000000" />`);
      lines.push('      <pivot value="0.000000,0.000000,0.000000" />');
      lines.push('      <scale value="1.000000,1.000000" />');
      lines.push('      <rotation value="0.000000" />');
      lines.push('      <opacity value="1.000000" />');
      lines.push('    </transform>');
      lines.push(`    <property name="size" type="vec2" value="${fmtAmFloat(halfW)},${fmtAmFloat(halfH)}" />`);
      lines.push('  </shape>');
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
    'AM CUT — PANDUAN IMPOR XML & RELINK GAMBAR DI ALIGHT MOTION',
    '============================================================',
    '',
    `Total Layer Unik : ${project.layers.length}`,
    `Dimensi Kanvas   : ${project.width} x ${project.height} px (${options.fps} fps)`,
    `Mode PNG         : ${options.fullCanvasPng ? 'Full-Canvas (Terkunci 0,0)' : 'Tight-Cropped (Offset Presisi)'}`,
    `Grouping Null    : ${options.groupByNull ? 'Aktif (Grup A-G)' : 'Nonaktif'}`,
    '',
    'KENAPA GAMBAR TIDAK OTOMATIS MUNCUL SAAT IMPORT XML?',
    'Pada Android, Alight Motion hanya membaca struktur layer & posisi',
    'dari file .xml, dan TIDAK diizinkan membaca folder "slices/" secara',
    'otomatis dari penyimpanan Download. Karena itu media layer perlu',
    'dihubungkan (relink) ke PNG hasil potongan:',
    '',
    'LANGKAH IMPOR & RELINK KE ALIGHT MOTION:',
    '1. Ekstrak seluruh isi file .zip ini ke HP Anda, lalu pindahkan atau',
    '   buka folder "slices/" agar terbaca di Galeri / File Picker Android',
    '   (contoh: /Pictures/AM_Cut_Slices/).',
    '2. Buka Alight Motion -> Import XML -> pilih "preset_am_cut.xml".',
    '3. Di timeline Alight Motion, seluruh layer sudah berada di posisi',
    '   dan ukuran yang tepat (<shape fillType="media" s=".rect">).',
    '4. Ketuk layer -> pilih "Color & Fill" -> tab "Media" -> pilih file',
    '   PNG di folder "slices/" sesuai nama layer (contoh: layer',
    '   01_Ahoge_Helai_Atas -> 01_Ahoge_Helai_Atas.png).',
    '',
    'Tips: Jika ingin melihat kotak posisi setiap bagian sebelum relink,',
    'centang opsi "Guide Vector Placeholder" sebelum export.',
  ].join('\n');
}
