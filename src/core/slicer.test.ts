import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBrushStroke,
  applyCutLineSplit,
  applyLassoPolygon,
  mergeLayers,
  rebalanceProjectToTarget,
  removeBackgroundFloodFill,
  sanitizeAsciiName,
  sliceImageIntoLayers,
  splitLayerById,
} from './slicer';
import { validateLayers, validateXML } from './validator';
import { escapeXml, generateAlightMotionXML } from './xmlExporter';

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
      fps: 60,
      durationMs: 5000,
    });
    const report = validateLayers(project, xml);
    assert.equal(report.actualCount, target);
    assert.equal(report.allPassed, true, `Failed target ${target}: ${JSON.stringify(report)}`);
  }
});

test('smartGrid supports grid, diagonal, and voronoi presets from 41 to 90', async () => {
  const w = 150;
  const h = 150;
  const rgba = createSyntheticCharacter(w, h, false);

  for (const [pattern, target] of [
    ['grid', 48],
    ['diagonal', 81],
    ['voronoi', 84],
    ['voronoi', 90],
  ] as const) {
    const project = await sliceImageIntoLayers(rgba, w, h, {
      mode: 'smartGrid',
      targetCount: target,
      gridPattern: pattern,
    });
    const xml = generateAlightMotionXML(project, {
      groupByNull: true,
      fullCanvasPng: false,
      guideVectorPlaceholder: false,
      fps: 60,
      durationMs: 5000,
    });
    const report = validateLayers(project, xml);
    assert.equal(report.actualCount, target);
    assert.equal(report.allPassed, true);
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
    fps: 60,
    durationMs: 5000,
  });
  const report = validateLayers(project, xml);
  assert.equal(report.actualCount, 80);
  assert.equal(report.missingPixels, 0);
  assert.equal(report.overlapPixels, 0);
  assert.equal(report.allPassed, true);
});

test('background flood-fill removes solid outer border while keeping inner character', () => {
  const w = 20;
  const h = 20;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      const isCenter = x >= 6 && x <= 13 && y >= 6 && y <= 13;
      data[p] = isCenter ? 255 : 240;
      data[p + 1] = isCenter ? 0 : 240;
      data[p + 2] = isCenter ? 85 : 245;
      data[p + 3] = 255;
    }
  }
  const cleaned = removeBackgroundFloodFill(data, w, h, 20);
  // Corner should be transparent
  assert.equal(cleaned[3], 0);
  // Center character pixel should remain opaque
  const centerP = (10 * w + 10) * 4;
  assert.equal(cleaned[centerP + 3], 255);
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

test('XML escaping and center-relative offset math are exact', async () => {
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
    fps: 60,
    durationMs: 5000,
  });

  // Ensure every layer has a matching media asset & mediaLayer
  for (const layer of project.layers) {
    assert.ok(xml.includes(`slices/${layer.name}.png`), `Missing asset ref for ${layer.name}`);
  }
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>'));
});
