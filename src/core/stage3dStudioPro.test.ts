import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCameraEase,
  buildPostFxCssFilter,
  computeAudioBandsFromSpectrum,
  computeCurvedScreenParams,
  createDefaultPostFxConfig,
  createNeutralPoseMap,
  evaluateMultiShotTimeline,
  generateMultiShotAlightMotionXML,
  getBackdropClearParams,
  mapAudioToStageModulation,
  POSE_PRESETS,
  type CameraShotKeyframe,
} from './stage3dStudioPro';

const sampleShots: CameraShotKeyframe[] = [
  {
    id: 's1',
    label: 'Shot A',
    posX: -1.5,
    posY: 0.4,
    posZ: 5.0,
    lookX: 0,
    lookY: 0.1,
    lookZ: 0,
    fovDeg: 42,
    charOffsetX: 0,
    charOffsetY: 0,
    charOffsetZ: 0,
    ease: 'linear',
  },
  {
    id: 's2',
    label: 'Shot B',
    posX: 1.5,
    posY: 0.8,
    posZ: 3.2,
    lookX: 0.2,
    lookY: 0.3,
    lookZ: 0,
    fovDeg: 35,
    charOffsetX: 0.3,
    charOffsetY: 0.1,
    charOffsetZ: 0,
    ease: 'whip',
  },
];

test('evaluateMultiShotTimeline handles empty, single, endpoints, and midpoint easing', () => {
  assert.equal(evaluateMultiShotTimeline([], 0.5), null);

  const single = evaluateMultiShotTimeline([sampleShots[0]], 0.7);
  assert.ok(single);
  assert.equal(single.posX, -1.5);

  const start = evaluateMultiShotTimeline(sampleShots, 0);
  const end = evaluateMultiShotTimeline(sampleShots, 1);
  assert.ok(start && end);
  assert.equal(start.posX, -1.5);
  assert.equal(end.posX, 1.5);
  assert.equal(end.charOffsetX, 0.3);

  const mid = evaluateMultiShotTimeline(sampleShots, 0.5);
  assert.ok(mid);
  assert.ok(Math.abs(mid.posX) < 0.001);
  assert.equal(applyCameraEase(0, 'bounce'), 0);
  assert.equal(applyCameraEase(1, 'bounce'), 1);
  assert.ok(applyCameraEase(0.5, 'easeInOut') > 0.49 && applyCameraEase(0.5, 'easeInOut') < 0.51);
});

test('generateMultiShotAlightMotionXML emits valid AM XML with nullobj keyframes', () => {
  const res = generateMultiShotAlightMotionXML(sampleShots, {
    durationMs: 3000,
    sceneWidth: 1280,
    sceneHeight: 720,
    sampleFps: 12,
  });
  assert.ok(res.xml.startsWith("<?xml version='1.0' encoding='UTF-8' ?>"));
  assert.ok(res.xml.includes('<nullobj'));
  assert.ok(res.xml.includes('<location>'));
  assert.ok(res.xml.includes('<scale>'));
  assert.ok(res.xml.includes('<rotation>'));
  assert.ok(res.keyframeCount >= 10);
});

test('computeAudioBandsFromSpectrum and mapAudioToStageModulation react deterministically', () => {
  const bins = new Uint8Array(128);
  bins.fill(200, 0, 2); // strong bass
  bins.fill(100, 4, 16); // mid
  bins.fill(50, 20, 80); // treble

  const bands = computeAudioBandsFromSpectrum(bins, 44100, 256);
  assert.ok(bands.bass > bands.mid);
  assert.ok(bands.mid > bands.treble);
  assert.ok(bands.overall > 0.2);

  const silentMod = mapAudioToStageModulation({ ...bands, beatHit: false, playing: false }, 1.0);
  assert.equal(silentMod.scaleKick, 0);

  const activeMod = mapAudioToStageModulation({ ...bands, beatHit: true, playing: true }, 1.2);
  assert.ok(activeMod.scaleKick > 0.05);
  assert.ok(activeMod.lightBoost > 0.5);
  assert.ok(activeMod.ringPulse > 0.1);
});

test('POSE_PRESETS cover all 7 anatomical groups and neutral pose starts at zero', () => {
  const neutral = createNeutralPoseMap();
  const keys = Object.keys(neutral);
  assert.deepEqual(keys.sort(), ['A', 'B', 'C', 'D', 'E', 'F', 'G']);
  assert.equal(neutral.A.ry, 0);
  assert.ok(POSE_PRESETS.length >= 5);
  const lookRight = POSE_PRESETS.find((p) => p.id === 'look_right');
  assert.ok(lookRight && lookRight.map.A.ry > 10);
});

test('getBackdropClearParams and buildPostFxCssFilter produce expected export/filter states', () => {
  const green = getBackdropClearParams('green');
  assert.equal(green.hex, '#00ff00');
  assert.equal(green.hideStage, true);
  assert.equal(green.alpha, 1);

  const alpha = getBackdropClearParams('alpha');
  assert.equal(alpha.alpha, 0);
  assert.equal(alpha.hideStage, true);

  const fx = createDefaultPostFxConfig();
  assert.equal(buildPostFxCssFilter('none', fx, 0), 'none');
  const glowFilter = buildPostFxCssFilter(
    'contrast(1.1)',
    { ...fx, bloomEnabled: true, bloomStrength: 1.0, glitchEnabled: true, glitchIntensity: 0.8 },
    1.0
  );
  assert.ok(glowFilter.includes('brightness('));
  assert.ok(glowFilter.includes('hue-rotate('));
});

test('computeCurvedScreenParams handles flat plane and curved cylinder arc math', () => {
  const flat = computeCurvedScreenParams(0, 5, 1.0, 16 / 9);
  assert.equal(flat.isFlat, true);
  assert.equal(flat.posZ, -5);
  assert.ok(flat.width > flat.height);

  const curved = computeCurvedScreenParams(90, 4.8, 1.2, 16 / 9);
  assert.equal(curved.isFlat, false);
  assert.ok(curved.radius > 2.2);
  assert.ok(Math.abs(curved.thetaLength - Math.PI / 2) < 0.001);
});
