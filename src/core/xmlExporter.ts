import { GROUP_ORDER, GROUPS } from './rigDefinitions';
import {
  ANIMATION_PRESETS,
  isEyeAnimatedLayer,
  isGroundedFootLayer,
  resolveXmlAnimationPreset,
} from './rigAnimator';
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

/** Converts #RRGGBB into Alight Motion #AARRGGBB color string. */
function toAmColor(hex: string, alphaHex = 'ff'): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 8) return `#${clean.toLowerCase()}`;
  if (clean.length === 6) return `#${alphaHex}${clean.toLowerCase()}`;
  return `#${alphaHex}e2e8f0`;
}

const EASE_IN_OUT = 'cubicBezier 0.42 0.0 0.58 1.0';

function renderAnimatedLocation(
  lines: string[],
  baseX: number,
  baseY: number,
  liftY: number,
  shiftX = 0
): void {
  const peakY = baseY - liftY;
  lines.push('      <location>');
  lines.push(`        <kf t="0.000000" v="${fmtAmFloat(baseX)},${fmtAmFloat(baseY)},0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.250000" v="${fmtAmFloat(baseX + shiftX)},${fmtAmFloat(peakY)},0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.500000" v="${fmtAmFloat(baseX)},${fmtAmFloat(baseY)},0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.750000" v="${fmtAmFloat(baseX - shiftX * 0.65)},${fmtAmFloat(peakY)},0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="1.000000" v="${fmtAmFloat(baseX)},${fmtAmFloat(baseY)},0.000000" />`);
  lines.push('      </location>');
}

function renderWindLocation(
  lines: string[],
  baseX: number,
  baseY: number,
  gustX: number,
  liftY: number
): void {
  lines.push('      <location>');
  lines.push(`        <kf t="0.000000" v="${fmtAmFloat(baseX)},${fmtAmFloat(baseY)},0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.250000" v="${fmtAmFloat(baseX + gustX)},${fmtAmFloat(baseY - liftY)},0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.500000" v="${fmtAmFloat(baseX + gustX * 0.35)},${fmtAmFloat(baseY - liftY * 0.3)},0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.750000" v="${fmtAmFloat(baseX - gustX * 0.55)},${fmtAmFloat(baseY - liftY * 0.65)},0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="1.000000" v="${fmtAmFloat(baseX)},${fmtAmFloat(baseY)},0.000000" />`);
  lines.push('      </location>');
}

function renderAnimatedScale(lines: string[], sx: number, sy: number): void {
  lines.push('      <scale>');
  lines.push(`        <kf t="0.000000" v="1.000000,1.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.250000" v="${fmtAmFloat(sx)},${fmtAmFloat(sy)}" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.500000" v="1.000000,1.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.750000" v="${fmtAmFloat(sx)},${fmtAmFloat(sy)}" e="${EASE_IN_OUT}" />`);
  lines.push('        <kf t="1.000000" v="1.000000,1.000000" />');
  lines.push('      </scale>');
}

function renderBlinkScale(lines: string[]): void {
  lines.push('      <scale>');
  lines.push(`        <kf t="0.000000" v="1.000000,1.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.440000" v="1.000000,1.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.500000" v="1.000000,0.080000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.560000" v="1.000000,1.000000" e="${EASE_IN_OUT}" />`);
  lines.push('        <kf t="1.000000" v="1.000000,1.000000" />');
  lines.push('      </scale>');
}

function renderAnimatedRotation(lines: string[], ampDeg: number): void {
  lines.push('      <rotation>');
  lines.push(`        <kf t="0.000000" v="0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.250000" v="${fmtAmFloat(ampDeg)}" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.500000" v="0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.750000" v="${fmtAmFloat(-ampDeg)}" e="${EASE_IN_OUT}" />`);
  lines.push('        <kf t="1.000000" v="0.000000" />');
  lines.push('      </rotation>');
}

function renderWindRotation(lines: string[], ampDeg: number): void {
  lines.push('      <rotation>');
  lines.push(`        <kf t="0.000000" v="0.000000" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.250000" v="${fmtAmFloat(ampDeg)}" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.500000" v="${fmtAmFloat(ampDeg * 0.35)}" e="${EASE_IN_OUT}" />`);
  lines.push(`        <kf t="0.750000" v="${fmtAmFloat(-ampDeg * 0.65)}" e="${EASE_IN_OUT}" />`);
  lines.push('        <kf t="1.000000" v="0.000000" />');
  lines.push('      </rotation>');
}

function buildSceneXMLForSubset(
  project: SliceProject,
  subsetLayers: LayerMetadata[],
  sceneTitle: string,
  options: ExportOptions
): string {
  const { width, height } = project;
  const fps = Math.max(24, Math.min(120, Math.round(options.fps || 60)));
  const totalTime = Math.max(1000, Math.round(options.durationMs || 5000));

  const sortedByZ = [...subsetLayers].sort((a, b) => a.zOrder - b.zOrder || a.id - b.id);

  let nextXmlId = 1001;
  const groupParentIds = new Map<GroupId, number>();

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="utf-8"?>');
  lines.push('<!-- Created by AM Cut -->');
  // Universally compatible Alight Motion v4/v5 scene attributes (amver="594")
  // Avoiding unresolvable fake content:// MediaStore URIs ensures 0 import errors in AM Android.
  lines.push(
    `<scene title="${escapeXml(sceneTitle)}" width="${width}" height="${height}" exportWidth="${width}" exportHeight="${height}" precompose="dynamicResolution" bgcolor="#00000000" totalTime="${totalTime}" fps="${fps}" modifiedTime="1700000000000" amver="594" ffver="105" am="com.alightcreative.motion/4.2.0" amplatform="android" retime="freeze" retimeAdaptFPS="false">`
  );

  // Optional Group Null parents (Grup A-G) centered at (width/2, height/2, 0)
  if (options.groupByNull) {
    const activeGroups = GROUP_ORDER.filter((g) => sortedByZ.some((l) => l.group === g));
    for (const g of activeGroups) {
      const parentId = nextXmlId++;
      groupParentIds.set(g, parentId);
      const groupInfo = GROUPS[g];
      const safeGroupLabel = groupInfo.shortTitle
        .replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      lines.push(
        `  <nullobj id="${parentId}" label="${escapeXml(`Grup_${safeGroupLabel}`)}" startTime="0" endTime="${totalTime}" mediaFillMode="fill" type="perspective">`
      );
      lines.push('    <transform>');
      lines.push(`      <location value="${fmtAmFloat(width / 2)},${fmtAmFloat(height / 2)},0.000000" />`);
      lines.push('      <scale value="1.000000,1.000000" />');
      lines.push('      <rotation value="0.000000" />');
      lines.push('    </transform>');
      lines.push('  </nullobj>');
    }
  }

  // Render layers in exact anatomical Z-order using universal Alight Motion <shape fillType="color" s=".rect">
  sortedByZ.forEach((layer, idx) => {
    const elemId = nextXmlId++;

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

    const groupHex = GROUPS[layer.group]?.color ?? '#e2e8f0';
    const fillColor = options.guideVectorPlaceholder ? toAmColor(groupHex, '44') : '#00000000';
    const halfW = outW / 2;
    const halfH = outH / 2;

    lines.push(
      `  <shape id="${elemId}"${parentAttr} label="${escapeXml(layer.name)}" startTime="0" endTime="${totalTime}" fillType="color" s=".rect">`
    );

    lines.push('    <transform>');

    const animPreset = resolveXmlAnimationPreset(options);

    if (animPreset === 'none') {
      lines.push(`      <location value="${fmtAmFloat(locX)},${fmtAmFloat(locY)},0.000000" />`);
      lines.push('      <scale value="1.000000,1.000000" />');
      lines.push('      <rotation value="0.000000" />');
    } else if (animPreset === 'wind') {
      const sign = idx % 2 === 0 ? 1 : -1;
      const isAhoge = /Ahoge/i.test(layer.name);
      if (layer.group === 'E') {
        renderAnimatedLocation(lines, locX, locY, 1.8);
        renderAnimatedScale(lines, 1.008, 1.010);
        lines.push('      <rotation value="0.000000" />');
      } else if (layer.group === 'A') {
        renderWindLocation(lines, locX, locY, isAhoge ? 2.8 : 2.0, 1.6);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderWindRotation(lines, isAhoge ? 9.0 : 5.2);
      } else if (layer.group === 'B') {
        renderWindLocation(lines, locX, locY, 3.0, 1.5);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderWindRotation(lines, 6.8);
      } else if (layer.group === 'C' || layer.group === 'D') {
        renderAnimatedLocation(lines, locX, locY, 1.8, 1.2);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderAnimatedRotation(lines, 1.1);
      } else if (layer.group === 'F') {
        renderAnimatedLocation(lines, locX, locY, 1.2);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderAnimatedRotation(lines, 2.5 * sign);
      } else {
        lines.push(`      <location value="${fmtAmFloat(locX)},${fmtAmFloat(locY)},0.000000" />`);
        lines.push('      <scale value="1.000000,1.000000" />');
        lines.push('      <rotation value="0.000000" />');
      }
    } else if (animPreset === 'bounce') {
      const sign = idx % 2 === 0 ? 1 : -1;
      const isAhoge = /Ahoge/i.test(layer.name);
      if (layer.group === 'E') {
        renderAnimatedLocation(lines, locX, locY, 7.5);
        renderAnimatedScale(lines, 0.980, 1.026);
        lines.push('      <rotation value="0.000000" />');
      } else if (layer.group === 'A') {
        renderAnimatedLocation(lines, locX, locY, 8.6);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderAnimatedRotation(lines, (isAhoge ? 6.2 : 2.8) * sign);
      } else if (layer.group === 'B') {
        renderAnimatedLocation(lines, locX, locY, 8.2);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderAnimatedRotation(lines, -3.4 * sign);
      } else if (layer.group === 'C' || layer.group === 'D') {
        renderAnimatedLocation(lines, locX, locY, 9.0);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderAnimatedRotation(lines, 1.6);
      } else if (layer.group === 'F') {
        renderAnimatedLocation(lines, locX, locY, 7.0);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderAnimatedRotation(lines, 5.2 * sign);
      } else if (layer.group === 'G' && !isGroundedFootLayer(layer)) {
        renderAnimatedLocation(lines, locX, locY, 2.0);
        lines.push('      <scale value="1.000000,1.000000" />');
        lines.push('      <rotation value="0.000000" />');
      } else {
        lines.push(`      <location value="${fmtAmFloat(locX)},${fmtAmFloat(locY)},0.000000" />`);
        lines.push('      <scale value="1.000000,1.000000" />');
        lines.push('      <rotation value="0.000000" />');
      }
    } else {
      // 'idle' or 'blink'
      const sign = idx % 2 === 0 ? 1 : -1;
      const isAhoge = /Ahoge/i.test(layer.name);
      if (layer.group === 'E') {
        renderAnimatedLocation(lines, locX, locY, 2.8);
        renderAnimatedScale(lines, 1.011, 1.015);
        lines.push('      <rotation value="0.000000" />');
      } else if (layer.group === 'A') {
        renderAnimatedLocation(lines, locX, locY, 2.6);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderAnimatedRotation(lines, (isAhoge ? 4.0 : 2.1) * sign);
      } else if (layer.group === 'B') {
        renderAnimatedLocation(lines, locX, locY, 2.4);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderAnimatedRotation(lines, -2.5 * sign);
      } else if (layer.group === 'C' || layer.group === 'D') {
        renderAnimatedLocation(lines, locX, locY, 2.7);
        if (animPreset === 'blink' && isEyeAnimatedLayer(layer)) {
          renderBlinkScale(lines);
        } else {
          lines.push('      <scale value="1.000000,1.000000" />');
        }
        renderAnimatedRotation(lines, 0.65);
      } else if (layer.group === 'F') {
        renderAnimatedLocation(lines, locX, locY, 2.4);
        lines.push('      <scale value="1.000000,1.000000" />');
        renderAnimatedRotation(lines, 1.8 * sign);
      } else {
        // Group G (legs & shoes) stays planted on the ground
        lines.push(`      <location value="${fmtAmFloat(locX)},${fmtAmFloat(locY)},0.000000" />`);
        lines.push('      <scale value="1.000000,1.000000" />');
        lines.push('      <rotation value="0.000000" />');
      }
    }

    lines.push('    </transform>');
    lines.push(`    <fillColor value="${escapeXml(fillColor)}" />`);
    lines.push(`    <property name="size" type="vec2" value="${fmtAmFloat(halfW)},${fmtAmFloat(halfH)}" />`);
    lines.push('  </shape>');
  });

  lines.push('</scene>');
  return lines.join('\n');
}

/**
 * Generates Master Alight Motion XML preset (`preset_am_cut.xml`).
 */
export function generateAlightMotionXML(
  project: SliceProject,
  options: ExportOptions
): string {
  return buildSceneXMLForSubset(
    project,
    project.layers,
    `AM_Cut_${project.layers.length}Layers`,
    options
  );
}

/**
 * Generates up to 7 lightweight per-group XML files (Grup A-G) for low-RAM phones.
 */
export function generateGroupSplitXMLs(
  project: SliceProject,
  options: ExportOptions
): Array<{ group: GroupId; filename: string; xml: string; layerCount: number }> {
  const result: Array<{ group: GroupId; filename: string; xml: string; layerCount: number }> = [];
  for (const g of GROUP_ORDER) {
    const subset = project.layers.filter((l) => l.group === g);
    if (subset.length === 0) continue;
    const safeGroupTag = GROUPS[g].shortTitle.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const filename = `xml_grup/Grup_${safeGroupTag}.xml`;
    const xml = buildSceneXMLForSubset(
      project,
      subset,
      `AM_Cut_Grup_${g}_${subset.length}Layers`,
      options
    );
    result.push({
      group: g,
      filename,
      xml,
      layerCount: subset.length,
    });
  }
  return result;
}

export function generateManifestJson(
  project: SliceProject,
  validation: ValidationReport,
  options: ExportOptions
): string {
  const animPreset = resolveXmlAnimationPreset(options);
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
      splitExportByGroup: options.splitExportByGroup,
      includeIdleAnimation: animPreset !== 'none',
      animationPreset: animPreset,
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
  const animPreset = resolveXmlAnimationPreset(options);
  const presetLabel =
    ANIMATION_PRESETS.find((p) => p.id === animPreset)?.label ?? 'Nonaktif (Pose Statis)';

  return [
    '============================================================',
    'AM CUT — PANDUAN IMPOR XML & RELINK GAMBAR DI ALIGHT MOTION',
    '============================================================',
    '',
    `Total Layer Unik : ${project.layers.length}`,
    `Dimensi Kanvas   : ${project.width} x ${project.height} px (${options.fps} fps)`,
    `Mode PNG         : ${options.fullCanvasPng ? 'Full-Canvas (Terkunci 0,0)' : 'Tight-Cropped (Offset Presisi)'}`,
    `Grouping Null    : ${options.groupByNull ? 'Aktif (Grup A-G)' : 'Nonaktif'}`,
    `Split 7 XML Grup : ${options.splitExportByGroup ? 'Aktif (folder xml_grup/)' : 'Nonaktif'}`,
    `Preset Animasi   : ${presetLabel}`,
    '',
    'KENAPA GAMBAR TIDAK OTOMATIS MUNCUL SAAT IMPORT XML?',
    'Pada Android, file .xml tidak boleh mereferensikan ID MediaStore',
    'palsu karena akan ditolak oleh Alight Motion saat impor.',
    'Karena itu setiap layer dibuat sebagai placeholder <shape fillType="color">',
    'dengan koordinat & ukuran persis agar 100% aman diimpor di semua versi AM.',
    '',
    'LANGKAH IMPOR & RELINK KE ALIGHT MOTION:',
    '1. Ekstrak seluruh isi file .zip ini ke HP Anda, lalu pindahkan atau',
    '   buka folder "slices/" agar terbaca di Galeri / File Picker Android',
    '   (contoh: /Pictures/AM_Cut_Slices/).',
    '2. Buka Alight Motion -> Import XML -> pilih "preset_am_cut.xml"',
    '   (atau pilih XML per grup di folder "xml_grup/" jika HP terasa berat).',
    '3. Di timeline Alight Motion, seluruh layer sudah berada di posisi',
    '   dan ukuran yang tepat (<shape fillType="color" s=".rect">).',
    '4. Ketuk layer -> pilih "Color & Fill" -> tab "Media" -> pilih file',
    '   PNG di folder "slices/" sesuai nama layer (contoh: layer',
    '   01_Ahoge_Helai_Atas -> 01_Ahoge_Helai_Atas.png).',
    '',
    'Tips: Centang "Guide Vector Placeholder" sebelum export jika ingin',
    'kotak posisi berwarna terlihat di timeline sebelum relink PNG.',
  ].join('\n');
}
