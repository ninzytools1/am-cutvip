import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLyricSegments,
  generateLyricAlightMotionXML,
  parseAutoLyrics,
  parseLrcLyrics,
  parseSrtLyrics,
} from './lyricXmlGenerator';
import { cleanMangaSpeechBubblesAuto, generateSampleMangaPanel, inpaintMangaMask } from './mangaCleaner';
import { sliceImageIntoLayers } from './slicer';
import { validateLayers, validateXML } from './validator';
import { generateAlightMotionXML } from './xmlExporter';
import { parseXmlSceneSummary, resizeAlightMotionXml } from './xmlCanvasResizer';

test('resizeAlightMotionXml scales 9:16 scene to 16:9 and 1:1 with exact parent/child hierarchy & keyframes', () => {
  const sampleXml = `<?xml version="1.0" encoding="utf-8"?>
<scene title="TikTok_Rig" width="1080" height="1920" exportWidth="1080" exportHeight="1920" precompose="dynamicResolution" bgcolor="#00000000" totalTime="5000" fps="60" amver="594" ffver="105">
  <nullobj id="1001" label="Grup_A" startTime="0" endTime="5000" mediaFillMode="fill" type="perspective">
    <transform>
      <location value="540.000000,960.000000,0.000000" />
      <scale value="1.000000,1.000000" />
      <rotation value="0.000000" />
    </transform>
  </nullobj>
  <shape id="1002" parent="1001" label="Kepala" startTime="0" endTime="5000" fillType="color" s=".rect">
    <transform>
      <location>
        <kf t="0.000000" v="0.000000,-300.000000,0.000000" e="cubicBezier 0.42 0.0 0.58 1.0" />
        <kf t="0.500000" v="0.000000,-310.000000,0.000000" />
      </location>
      <scale value="1.000000,1.000000" />
      <rotation value="0.000000" />
    </transform>
    <fillColor value="#ffffffff" />
    <property name="size" type="vec2" value="100.000000,120.000000" />
  </shape>
  <text id="1003" label="Judul" startTime="0" endTime="5000" fillType="color">
    <transform>
      <location value="540.000000,480.000000,0.000000" />
      <scale value="1.000000,1.000000" />
      <rotation value="0.000000" />
    </transform>
    <content>Hello</content>
  </text>
</scene>`;

  const summary = parseXmlSceneSummary(sampleXml);
  assert.ok(summary);
  assert.equal(summary.width, 1080);
  assert.equal(summary.height, 1920);
  assert.equal(summary.layerCount, 2);
  assert.equal(summary.nullCount, 1);

  // 1) Contain resize to 16:9 (1920x1080): scale = min(1920/1080, 1080/1920) = 1080/1920 = 0.5625
  const res169 = resizeAlightMotionXml(sampleXml, {
    targetWidth: 1920,
    targetHeight: 1080,
    fitMode: 'contain',
  });
  assert.equal(res169.targetWidth, 1920);
  assert.equal(res169.targetHeight, 1080);
  assert.ok(Math.abs(res169.scaleX - 0.5625) < 1e-6);
  assert.equal(validateXML(res169.xml).valid, true);
  assert.ok(res169.xml.includes('width="1920" height="1080"'));
  // Root null centered at (960, 540)
  assert.ok(res169.xml.includes('value="960.000000,540.000000,0.000000"'));
  // Child keyframe (-300 * 0.5625 = -168.75) stays parent-relative
  assert.ok(res169.xml.includes('v="0.000000,-168.750000,0.000000"'));
  // Shape vec2 size scaled (100 * 0.5625 = 56.25, 120 * 0.5625 = 67.5)
  assert.ok(res169.xml.includes('value="56.250000,67.500000"'));
  // Non-shape text layer at (540, 480): offset y = -480 * 0.5625 = -270 -> 540 - 270 = 270
  assert.ok(res169.xml.includes('value="960.000000,270.000000,0.000000"'));
  // Text scale updated to 0.5625
  assert.ok(res169.xml.includes('<scale value="0.562500,0.562500" />'));

  // 2) Cover resize to 1:1 (1080x1080): scale = max(1080/1080, 1080/1920) = 1.0
  const res11 = resizeAlightMotionXml(sampleXml, {
    targetWidth: 1080,
    targetHeight: 1080,
    fitMode: 'cover',
  });
  assert.equal(validateXML(res11.xml).valid, true);
  assert.ok(res11.xml.includes('width="1080" height="1080"'));
  assert.ok(res11.xml.includes('value="540.000000,540.000000,0.000000"'));
});

test('resizeAlightMotionXml accepts real Alight Motion v5 XML (single quotes, UTF-8 uppercase, comments, effects, precomp)', () => {
  const realAmXml = `\uFEFF<?xml version='1.0' encoding='UTF-8' ?><!--
Created by Alight Motion (http://alightmotion.com)
Exported: 2026-12-19 04:58 PM
5.0.273.1028425 (1028425)
2d5c0f8 (20 Mei 2026 04.16.19)
-->
<scene title='test am vip' width='1080' height='1080' exportWidth='1080' exportHeight='1080' fps='60' totalTime='3000'>
  <nullobj id='101' label='RootNull' startTime='0' endTime='3000'>
    <transform>
      <location value='540.000000,540.000000,0.000000' />
    </transform>
  </nullobj>
  <shape id='102' parent='101' label='GlowBox' startTime='0' endTime='3000' fillType='color' s='.rect'>
    <transform>
      <location value='0.000000,-100.000000,0.000000' />
    </transform>
    <effect id='com.alightcreative.effects.glow2' locallyApplied='true' />
    <property name='size' type='vec2' value='200.000000,200.000000' />
  </shape>
  <embedScene id='103' label='Precomp' startTime='0' endTime='3000'>
    <transform>
      <location value='540.000000,540.000000,0.000000' />
      <scale value='1.000000,1.000000' />
    </transform>
    <effect id='com.alightcreative.effects.glow2' locallyApplied='true' />
    <scene title='Inner' width='500' height='500' fps='60' totalTime='3000'>
      <shape id='101' label='InnerShape' startTime='0' endTime='3000' fillType='color' s='.rect'>
        <transform>
          <location value='250.000000,250.000000,0.000000' />
        </transform>
        <property name='size' type='vec2' value='50.000000,50.000000' />
      </shape>
    </scene>
  </embedScene>
</scene>`;

  assert.equal(validateXML(realAmXml).valid, true);
  const summary = parseXmlSceneSummary(realAmXml);
  assert.ok(summary);
  assert.equal(summary.width, 1080);
  assert.equal(summary.height, 1080);
  assert.equal(summary.nullCount, 1);

  const coverRes = resizeAlightMotionXml(realAmXml, {
    targetWidth: 1080,
    targetHeight: 1920,
    fitMode: 'cover',
    alignX: 0,
    alignY: 0,
  });

  // 1080x1080 -> 1080x1920 Cover scale = max(1, 1920/1080) = 1.777778
  assert.ok(Math.abs(coverRes.scaleX - 1920 / 1080) < 1e-5);
  assert.equal(validateXML(coverRes.xml).valid, true);
  assert.ok(coverRes.xml.includes('width="1080" height="1920"'));
  // Outer null centered at (540, 960)
  assert.ok(coverRes.xml.includes('value="540.000000,960.000000,0.000000"'));
  // Inner precomp scene dimensions stay untouched
  assert.ok(coverRes.xml.includes("<scene title='Inner' width='500' height='500'"));
  assert.ok(coverRes.xml.includes("value='250.000000,250.000000,0.000000'"));
});

test('cleanMangaSpeechBubblesAuto erases dialogue inside speech bubbles while preserving outer lineart', () => {
  const w = 640;
  const h = 900;
  const panel = generateSampleMangaPanel(w, h);

  // Measure a pixel inside bubble 1 text region (x=158, y=159 is dark text stroke inside bubble)
  // Actually let's check average dark pixel count inside bubble 1 box before and after
  const countDarkInRect = (rgba: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number) => {
    let dark = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const p = (y * w + x) * 4;
        const luma = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
        if (luma < 150) dark++;
      }
    }
    return dark;
  };

  const beforeBubbleText = countDarkInRect(panel, 145, 145, 265, 225);
  const beforeCharBust = countDarkInRect(panel, 400, 190, 480, 270);
  assert.ok(beforeBubbleText > 100, 'Sample bubble should contain dark text strokes');
  assert.ok(beforeCharBust > 500, 'Sample panel should contain dark character lineart');

  const res = cleanMangaSpeechBubblesAuto(panel, w, h);
  assert.equal(res.bubblesDetected, 2);
  assert.ok(res.textPixelsRemoved > 200);

  const afterBubbleText = countDarkInRect(res.cleanedRgba, 145, 145, 265, 225);
  const afterCharBust = countDarkInRect(res.cleanedRgba, 400, 190, 480, 270);

  assert.equal(afterBubbleText, 0, 'All text inside enclosed speech bubble must be cleaned');
  assert.equal(afterCharBust, beforeCharBust, 'Character lineart outside bubbles must remain 100% untouched');

  // Verify manual mask inpaint fills a custom patch cleanly
  const manualMask = new Uint8Array(w * h);
  for (let y = 100; y <= 110; y++) {
    for (let x = 100; x <= 110; x++) {
      manualMask[y * w + x] = 1;
    }
  }
  const manualOut = inpaintMangaMask(res.cleanedRgba, manualMask, w, h);
  assert.equal(manualOut.length, panel.length);
});

test('cleanMangaSpeechBubblesAuto supports ignoredBubbleIds and produces clean input before layer slicing', async () => {
  const w = 640;
  const h = 900;
  const panel = generateSampleMangaPanel(w, h);

  const countDarkInRect = (rgba: Uint8ClampedArray, x0: number, y0: number, x1: number, y1: number) => {
    let dark = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const p = (y * w + x) * 4;
        const luma = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
        if (luma < 150) dark++;
      }
    }
    return dark;
  };

  // Ignore bubble #1, clean only bubble #2
  const selective = cleanMangaSpeechBubblesAuto(panel, w, h, { ignoredBubbleIds: [1] });
  assert.equal(selective.bubbles.length, 2);
  assert.equal(selective.bubblesDetected, 1);
  assert.equal(selective.bubbles[0].ignored, true);
  assert.equal(selective.bubbles[1].ignored, false);
  assert.ok(countDarkInRect(selective.cleanedRgba, 145, 145, 265, 225) > 100, 'Ignored bubble 1 keeps original text');
  assert.equal(countDarkInRect(selective.cleanedRgba, 380, 585, 490, 665), 0, 'Active bubble 2 text is cleaned');

  // Full clean then slice into 80 layers (pre-slicing workflow)
  const fullyCleaned = cleanMangaSpeechBubblesAuto(panel, w, h);
  assert.equal(fullyCleaned.bubblesDetected, 2);
  const sliced = await sliceImageIntoLayers(fullyCleaned.cleanedRgba, w, h, {
    mode: 'smartGrid',
    gridPattern: 'grid',
    targetCount: 80,
  });
  assert.equal(sliced.layers.length, 80);
  const xml = generateAlightMotionXML(sliced, {
    groupByNull: true,
    fullCanvasPng: false,
    guideVectorPlaceholder: false,
    splitExportByGroup: false,
    includeIdleAnimation: false,
    fps: 60,
    durationMs: 5000,
  });
  const report = validateLayers(sliced, xml);
  assert.equal(report.allPassed, true);
});

test('Auto-Lyric parses LRC, SRT, and plain text, splits by line or word, and exports valid AM XML', () => {
  const lrc = `[00:01.00]Malam ini ku sendiri
[00:03.50]<00:03.50>Menatap <00:04.10>langit <00:04.80>biru`;

  const autoLrc = parseAutoLyrics(lrc);
  assert.equal(autoLrc.format, 'lrc');
  assert.equal(autoLrc.lines.length, 2);
  assert.equal(autoLrc.lines[0].startMs, 1000);
  assert.equal(autoLrc.lines[0].endMs, 3500);
  assert.equal(autoLrc.lines[1].words?.length, 3);

  const wordSegs = buildLyricSegments(autoLrc.lines, 'word');
  assert.equal(wordSegs.length, 7); // 4 words in line 1 + 3 enhanced words in line 2

  const srt = `1
00:00:02,000 --> 00:00:04,500
Baris pertama

2
00:00:04,600 --> 00:00:07,000
Baris kedua`;
  const srtParsed = parseSrtLyrics(srt);
  assert.equal(srtParsed.length, 2);
  assert.equal(srtParsed[0].startMs, 2000);
  assert.equal(srtParsed[1].endMs, 7000);

  const lrcLines = parseLrcLyrics(lrc);
  for (const motionPreset of ['none', 'pop', 'slideUp', 'beat'] as const) {
    const out = generateLyricAlightMotionXML(lrcLines, {
      width: 1080,
      height: 1920,
      fps: 60,
      splitMode: 'word',
      motionPreset,
      fontName: 'Montserrat-Bold',
      fontSize: 48,
      textColorHex: '#FFFFFF',
      yPositionPercent: 72,
    });
    assert.equal(out.segmentCount, 7);
    assert.equal(validateXML(out.xml).valid, true, `Invalid lyric XML for preset ${motionPreset}`);
    assert.ok(out.xml.includes('<text id="2001"'));
    assert.ok(out.xml.includes('<content>Malam</content>'));
  }
});
