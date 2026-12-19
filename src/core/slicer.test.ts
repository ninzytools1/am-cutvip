import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBrushStroke,
  applyCutLineSplit,
  applyLassoPolygon,
  cleanOrphanPixels,
  mergeLayers,
  rebalanceProjectToTarget,
  removeBackgroundFloodFill,
  sanitizeAsciiName,
  sliceImageIntoLayers,
  splitLayerById,
} from './slicer';
import { computeExplodedLayout } from './explodedLayout';
import { validateLayers, validateXML } from './validator';
import { escapeXml, generateAlightMotionXML, generateGroupSplitXMLs } from './xmlExporter';
import { saveBlobCrossPlatform } from './zipStreamingExporter';

/**
 * Creates a synthetic RGBA character sprite with distinct colored regions and transparent margin.
 */
function createSyntheticCharacter(width: number, height: number, halfBodyOnly = false): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  const maxY = halfBodyOnly ? Math.floor(height * 0.45) : Math.floor(height * 0.94);
  for (let y = Math.floor(height * 0.05); y < maxY; y++) {
    for (let x = Math.floor(width * 0.22); x < Math.floor(width * 0.78); x++) {
      const idx = (y * width + x) * 4;
      data[idx] = (x * 3 + y) % 256;
      data[idx + 1] = (y * 5 + 40) % 256;
      data[idx + 2] = ((x ^ y) * 2 + 90) % 256;
      data[idx + 3] = 255;
    }
  }
  return data;
}

test('rig80 slices full-body image into exact 80 unique layers with 0 overlap and 0 pixel loss', async () => {
  const w = 160;
  const h = 240;
  const rgba = createSyntheticCharacter(w, h, false);
  const project = await sliceImageIntoLayers(rgba, w, h, {
    mode: 'rig80',
    targetCount: 80,
    gridPattern: 'grid',
  });

  const xml = generateAlightMotionXML(project, {
    groupByNull: true,
    fullCanvasPng: false,
    guideVectorPlaceholder: false,
    splitExportByGroup: false,
    includeIdleAnimation: false,
    fps: 60,
    durationMs: 5000,
  });

  const report = validateLayers(project, xml);
  assert.equal(report.actualCount, 80);
  assert.equal(report.targetCountOk, true);
  assert.equal(report.uniqueIdsOk, true);
  assert.equal(report.uniqueNamesOk, true);
  assert.equal(report.zeroEmptyOk, true);
  assert.equal(report.zeroDuplicateContentOk, true);
  assert.equal(report.missingPixels, 0);
  assert.equal(report.overlapPixels, 0);
  assert.equal(report.xmlValidOk, true);
  assert.equal(report.allPassed, true);
});

test('rig80 auto-rebalances half-body sparse sprite to exact target N (80 and 87)', async () => {
  const w = 160;
  const h = 240;
  const halfBody = createSyntheticCharacter(w, h, true);

  for (const target of [41, 80, 87]) {
    const project = await sliceImageIntoLayers(halfBody, w, h, {
      mode: 'rig80',
      targetCount: target,
      gridPattern: 'grid',
    });
    const xml = generateAlightMotionXML(project, {
      groupByNull: false,
      fullCanvasPng: false,
      guideVectorPlaceholder: true,
      splitExportByGroup: false,
      includeIdleAnimation: false,
      fps: 60,
      durationMs: 5000,
    });
    const report = validateLayers(project, xml);
    assert.equal(report.actualCount, target);
    assert.equal(report.allPassed, true, `Failed target ${target}: ${JSON.stringify(report)}`);
  }
});

test('smartGrid and rig80 support 120+ layers up to 160 with 0 overlap and 0 pixel loss', async () => {
  const w = 180;
  const h = 240;
  const rgba = createSyntheticCharacter(w, h, false);

  for (const [mode, pattern, target] of [
    ['rig80', 'grid', 120],
    ['rig80', 'grid', 160],
    ['smartGrid', 'grid', 120],
    ['smartGrid', 'diagonal', 144],
    ['smartGrid', 'voronoi', 160],
  ] as const) {
    const project = await sliceImageIntoLayers(rgba, w, h, {
      mode,
      targetCount: target,
      gridPattern: pattern,
    });
    const xml = generateAlightMotionXML(project, {
      groupByNull: true,
      fullCanvasPng: false,
      guideVectorPlaceholder: false,
      splitExportByGroup: false,
      includeIdleAnimation: false,
      fps: 60,
      durationMs: 5000,
    });
    const report = validateLayers(project, xml);
    assert.equal(report.actualCount, target);
    assert.equal(report.missingPixels, 0);
    assert.equal(report.overlapPixels, 0);
    assert.equal(report.allPassed, true, `Failed ${mode}/${pattern}/${target}`);
  }
});

test('manual brush, lasso, cutline, merge, split, and rebalance maintain 100% coverage and 0 overlap', async () => {
  const w = 120;
  const h = 160;
  const rgba = createSyntheticCharacter(w, h, false);
  let project = await sliceImageIntoLayers(rgba, w, h, {
    mode: 'rig80',
    targetCount: 80,
    gridPattern: 'grid',
  });

  // Brush stroke on layer 1
  project = applyBrushStroke(project, 60, 80, 10, 1);
  // Lasso polygon on layer 2
  project = applyLassoPolygon(
    project,
    [
      { x: 40, y: 40 },
      { x: 70, y: 40 },
      { x: 70, y: 65 },
      { x: 40, y: 65 },
    ],
    2
  );
  // Split layer 1 via cut line
  project = applyCutLineSplit(project, { x: 40, y: 70 }, { x: 80, y: 90 }, 1, { createNewLayer: true });
  // Merge two layers and rebalance back to 80
  project = mergeLayers(project, project.layers[0].id, project.layers[1].id, true);
  project = splitLayerById(project, project.layers[0].id);
  project = rebalanceProjectToTarget(project, 80);

  const xml = generateAlightMotionXML(project, {
    groupByNull: true,
    fullCanvasPng: false,
    guideVectorPlaceholder: false,
    splitExportByGroup: false,
    includeIdleAnimation: false,
    fps: 60,
    durationMs: 5000,
  });
  const report = validateLayers(project, xml);
  assert.equal(report.actualCount, 80);
  assert.equal(report.missingPixels, 0);
  assert.equal(report.overlapPixels, 0);
  assert.equal(report.allPassed, true);
});

test('background flood-fill removes only outer backdrop, preserves anti-aliased contours, inner parts, and bottom-cropped clothing', () => {
  const w = 28;
  const h = 28;
  const data = new Uint8ClampedArray(w * h * 4);
  // White backdrop (250,250,250), anti-aliased outer halo (218,218,224) at box-1,
  // dark character outline (25,25,35) at x=6..21, y=6..27 (cropped at bottom border!),
  // and white shirt + pale skin inside (x=7..20, y=7..27)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const inBox = x >= 6 && x <= 21 && y >= 6;
      const onOutline = inBox && (x === 6 || x === 21 || y === 6);
      const onAaOuterContour =
        !inBox && x >= 5 && x <= 22 && y >= 5 && (x === 5 || x === 22 || y === 5);

      if (onOutline) {
        data[p] = 25;
        data[p + 1] = 25;
        data[p + 2] = 35;
      } else if (onAaOuterContour) {
        // Soft anti-aliased contour pixel right outside dark lineart
        data[p] = 218;
        data[p + 1] = 218;
        data[p + 2] = 224;
      } else if (inBox && y >= 8 && y <= 14) {
        // Pale anime skin inside character
        data[p] = 253;
        data[p + 1] = 226;
        data[p + 2] = 210;
      } else {
        // Both outer backdrop AND bottom-cropped white shirt are (250,250,250)
        data[p] = 250;
        data[p + 1] = 250;
        data[p + 2] = 250;
      }
      data[p + 3] = 255;
    }
  }

  const cleaned = removeBackgroundFloodFill(data, w, h, 25);
  // Outer corners must be transparent
  assert.equal(cleaned[3], 0);
  assert.equal(cleaned[(w - 1) * 4 + 3], 0);
  // Anti-aliased contour pixel at (5, 10) right next to dark lineart MUST stay intact
  assert.equal(cleaned[(10 * w + 5) * 4 + 3], 255);
  // Dark outline at (6, 10) MUST stay intact
  assert.equal(cleaned[(10 * w + 6) * 4 + 3], 255);
  // Inner pale skin at (12, 10) MUST stay opaque
  assert.equal(cleaned[(10 * w + 12) * 4 + 3], 255);
  // Bottom-cropped white shirt at (12, 27) MUST NOT be auto-seeded/erased
  assert.equal(cleaned[(27 * w + 12) * 4 + 3], 255);

  // Already-transparent PNG border must NOT eat white character pixels
  const transparentPng = new Uint8ClampedArray(w * h * 4);
  for (let y = 7; y <= 18; y++) {
    for (let x = 7; x <= 18; x++) {
      const p = (y * w + x) * 4;
      transparentPng[p] = 255;
      transparentPng[p + 1] = 255;
      transparentPng[p + 2] = 255;
      transparentPng[p + 3] = 255;
    }
  }
  const cleanedPng = removeBackgroundFloodFill(transparentPng, w, h, 30);
  assert.equal(cleanedPng[(10 * w + 10) * 4 + 3], 255);

  // Explicit user tap inside an enclosed pocket removes ONLY that pocket
  const cleanedWithPocket = removeBackgroundFloodFill(data, w, h, 15, [{ x: 12, y: 20 }]);
  assert.equal(cleanedWithPocket[(20 * w + 12) * 4 + 3], 0);
});

test('validator blocks export on empty layer, duplicate name, missing pixel, or invalid XML', async () => {
  const w = 100;
  const h = 140;
  const rgba = createSyntheticCharacter(w, h, false);
  const project = await sliceImageIntoLayers(rgba, w, h, {
    mode: 'rig80',
    targetCount: 45,
    gridPattern: 'grid',
  });

  // 1. Corrupt a foreground pixel assignment -> missingPixels > 0
  const brokenProject = {
    ...project,
    labelMap: new Int32Array(project.labelMap),
    layers: project.layers.map((l) => ({ ...l })),
  };
  const firstFg = brokenProject.labelMap.findIndex((v) => v > 0);
  brokenProject.labelMap[firstFg] = 0;
  brokenProject.layers[0].name = brokenProject.layers[1].name; // duplicate name

  const validXml = generateAlightMotionXML(project, {
    groupByNull: false,
    fullCanvasPng: false,
    guideVectorPlaceholder: false,
    splitExportByGroup: false,
    includeIdleAnimation: false,
    fps: 60,
    durationMs: 5000,
  });

  const failedReport = validateLayers(brokenProject, validXml);
  assert.equal(failedReport.uniqueNamesOk, false);
  assert.equal(failedReport.zeroPixelLossOk, false);
  assert.ok(failedReport.missingPixels >= 1);
  assert.equal(failedReport.allPassed, false);

  // 2. Invalid XML check
  const badXml = validateXML('<?xml version="1.0" encoding="utf-8"?><scene><unclosed></scene>');
  assert.equal(badXml.valid, false);
});

test('XML escaping, Alight Motion shape fillType="media", and center-relative offset math are exact', async () => {
  assert.equal(escapeXml('A&B <"test">\x01'), 'A&amp;B &lt;&quot;test&quot;&gt;');
  assert.equal(sanitizeAsciiName('01 Ahoge Helai Atas!@#'), '01_Ahoge_Helai_Atas___');

  const w = 200;
  const h = 300;
  const rgba = createSyntheticCharacter(w, h, false);
  const project = await sliceImageIntoLayers(rgba, w, h, {
    mode: 'rig80',
    targetCount: 80,
    gridPattern: 'grid',
  });

  const xml = generateAlightMotionXML(project, {
    groupByNull: true,
    fullCanvasPng: false,
    guideVectorPlaceholder: false,
    splitExportByGroup: false,
    includeIdleAnimation: false,
    fps: 60,
    durationMs: 5000,
  });

  // Ensure every layer has a top-level <media> declaration & <shape s=".rect" fillType="media" fillImage="...">
  assert.ok(xml.includes('fillType="media"'));
  assert.ok(xml.includes('s=".rect"'));
  assert.ok(xml.includes('name="size" type="vec2"'));
  for (const layer of project.layers) {
    assert.ok(xml.includes(`fillImage="slices/${layer.name}.png"`), `Missing fillImage ref for ${layer.name}`);
    assert.ok(xml.includes(`uri="slices/${layer.name}.png"`), `Missing media uri ref for ${layer.name}`);
  }
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>'));
});

test('Capacitor Android saveBlobCrossPlatform uses recursive:true, falls back from restricted Documents to Cache+Share and DATA', async () => {
  const calls: Array<{ dir?: string; path: string; recursive?: boolean }> = [];
  let sharedUrl: string | undefined;

  (globalThis as unknown as { Capacitor?: unknown }).Capacitor = {
    isNativePlatform: () => true,
    Plugins: {
      Filesystem: {
        writeFile: async (opts: { path: string; data: string; directory?: string; recursive?: boolean }) => {
          calls.push({ dir: opts.directory, path: opts.path, recursive: opts.recursive });
          if (opts.directory === 'DOCUMENTS') {
            throw new Error('EACCES: Scoped Storage blocks public Documents');
          }
          return { uri: `file:///cache/${opts.path}` };
        },
      },
      Share: {
        share: async (opts: { url?: string }) => {
          sharedUrl = opts.url;
        },
      },
    },
  };

  try {
    const res = await saveBlobCrossPlatform(new Blob(['<scene/>'], { type: 'application/xml' }), 'preset_am_cut.xml');
    assert.equal(res.target, 'capacitor');
    assert.equal(calls.every((c) => c.recursive === true), true);
    assert.equal(calls[0].dir, 'CACHE');
    assert.equal(calls[0].path, 'preset_am_cut.xml');
    assert.equal(calls[1].dir, 'DOCUMENTS');
    assert.equal(sharedUrl, 'file:///cache/preset_am_cut.xml');
  } finally {
    delete (globalThis as unknown as { Capacitor?: unknown }).Capacitor;
  }
});

test('cleanOrphanPixels merges small 1-5px islands into touching neighbor without losing pixels or emptying layers', async () => {
  const w = 120;
  const h = 160;
  const rgba = createSyntheticCharacter(w, h, false);
  const project = await sliceImageIntoLayers(rgba, w, h, {
    mode: 'rig80',
    targetCount: 80,
    gridPattern: 'grid',
  });

  // Inject two stray 1px & 3px islands belonging to layer 1 deep inside layer 80's region
  const targetLayer = project.layers[project.layers.length - 1];
  const donorLayerId = project.layers[0].id;
  const bx = targetLayer.bbox.x;
  const by = targetLayer.bbox.y;

  const tamperedMap = new Int32Array(project.labelMap);
  let injected = 0;
  for (let y = by + 2; y < by + targetLayer.bbox.h - 2 && injected < 3; y++) {
    for (let x = bx + 2; x < bx + targetLayer.bbox.w - 2 && injected < 3; x++) {
      const idx = y * w + x;
      if (tamperedMap[idx] === targetLayer.id) {
        tamperedMap[idx] = donorLayerId;
        injected++;
      }
    }
  }
  assert.ok(injected > 0);

  const tamperedProject = { ...project, labelMap: tamperedMap };
  const { project: cleaned, cleanedPixels, cleanedIslands } = cleanOrphanPixels(tamperedProject, 5);
  assert.ok(cleanedIslands >= 1);
  assert.ok(cleanedPixels >= injected);

  const xml = generateAlightMotionXML(cleaned, {
    groupByNull: true,
    fullCanvasPng: false,
    guideVectorPlaceholder: false,
    splitExportByGroup: false,
    includeIdleAnimation: false,
    fps: 60,
    durationMs: 5000,
  });
  const report = validateLayers(cleaned, xml);
  assert.equal(report.actualCount, 80);
  assert.equal(report.missingPixels, 0);
  assert.equal(report.overlapPixels, 0);
  assert.equal(report.zeroEmptyOk, true);
  assert.equal(report.allPassed, true);
});

test('generateGroupSplitXMLs produces 7 lightweight per-group XMLs and includeIdleAnimation emits <kf> keyframes', async () => {
  const w = 160;
  const h = 240;
  const rgba = createSyntheticCharacter(w, h, false);
  const project = await sliceImageIntoLayers(rgba, w, h, {
    mode: 'rig80',
    targetCount: 80,
    gridPattern: 'grid',
  });

  const opts = {
    groupByNull: true,
    fullCanvasPng: false,
    guideVectorPlaceholder: false,
    splitExportByGroup: true,
    includeIdleAnimation: true,
    fps: 60,
    durationMs: 5000,
  };

  const masterXml = generateAlightMotionXML(project, opts);
  assert.equal(validateXML(masterXml).valid, true);
  assert.ok(masterXml.includes('<kf t="0.250000"'));
  assert.ok(masterXml.includes('e="cubicBezier 0.42 0.0 0.58 1.0"'));
  assert.ok(masterXml.includes('<scale>\n        <kf'));
  assert.ok(masterXml.includes('<rotation>\n        <kf'));

  const splitXmls = generateGroupSplitXMLs(project, opts);
  assert.equal(splitXmls.length, 7);
  const sumLayers = splitXmls.reduce((acc, item) => acc + item.layerCount, 0);
  assert.equal(sumLayers, project.layers.length);
  for (const item of splitXmls) {
    assert.ok(item.filename.startsWith('xml_grup/Grup_'));
    assert.equal(validateXML(item.xml).valid, true, `Invalid XML in ${item.filename}`);
    assert.ok(item.xml.includes('fillType="media"'));
  }
});

test('computeExplodedLayout keeps exact coordinates at 0% (Jadi Satu) and expands bounds at >0% (Menyebar)', async () => {
  const w = 160;
  const h = 240;
  const rgba = createSyntheticCharacter(w, h, false);
  const project = await sliceImageIntoLayers(rgba, w, h, {
    mode: 'rig80',
    targetCount: 80,
    gridPattern: 'grid',
  });

  const assembled = computeExplodedLayout(project, 0);
  assert.equal(assembled.placements.length, 80);
  assert.equal(assembled.bounds.width, w);
  assert.equal(assembled.bounds.height, h);
  for (const p of assembled.placements) {
    assert.equal(p.x, p.layer.bbox.x);
    assert.equal(p.y, p.layer.bbox.y);
  }

  const exploded = computeExplodedLayout(project, 60);
  assert.equal(exploded.placements.length, 80);
  assert.ok(exploded.bounds.width > w);
  assert.ok(exploded.bounds.height > h);
});


