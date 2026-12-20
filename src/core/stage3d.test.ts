import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateCameraRigAt,
  generateCameraTrackAlightMotionXML,
  projectCameraStateToAlightMotionNull,
} from './cameraRigSync';
import {
  COLOR_GRADE_PRESETS,
  LIGHTING_PRESETS,
  STAGE_PRESETS,
  computeLayerFanSpreadOffset,
  computeLayerIdleMotionOffset,
  computeLayerShatterTransform,
  computeLayerZDepth,
  evaluateBeatPulse,
  generateNormalMapFromRgba,
} from './depthStageMath';
import { validateXML } from './validator';

test('computeLayerZDepth assigns exact anatomical depth order from Back Hair (-60) to Poni (+34)', () => {
  const backHair = computeLayerZDepth(
    { id: 1, group: 'D', name: 'back_hair_1', bbox: { x: 0, y: 0, w: 10, h: 10 } },
    0,
    1
  );
  const torso = computeLayerZDepth(
    { id: 2, group: 'E', name: 'torso_1', bbox: { x: 0, y: 0, w: 10, h: 10 } },
    0,
    1
  );
  const face = computeLayerZDepth(
    { id: 3, group: 'C', name: 'face_1', bbox: { x: 0, y: 0, w: 10, h: 10 } },
    0,
    1
  );
  const eyes = computeLayerZDepth(
    { id: 4, group: 'B', name: 'eye_iris_1', bbox: { x: 0, y: 0, w: 10, h: 10 } },
    0,
    1
  );
  const bangs = computeLayerZDepth(
    { id: 5, group: 'A', name: 'ahoge_front', bbox: { x: 0, y: 0, w: 10, h: 10 } },
    0,
    1
  );

  assert.equal(backHair, -60);
  assert.ok(backHair < torso && torso < face && face < eyes && eyes < bangs);
  assert.ok(bangs >= 26 && bangs <= 36);
});

test('computeLayerShatterTransform returns identity at progress 0 and diverges cleanly in explode/origami/crystal modes', () => {
  const layer = { id: 12, bbox: { x: 100, y: 200, w: 60, h: 80 } };
  const idle = computeLayerShatterTransform(layer, 720, 1080, 5, 0, 'explode');
  assert.equal(idle.dx, 0);
  assert.equal(idle.dy, 0);
  assert.equal(idle.dz, 0);
  assert.equal(idle.rx, 0);

  for (const mode of ['explode', 'origami', 'crystal'] as const) {
    const burst = computeLayerShatterTransform(layer, 720, 1080, 5, 0.75, mode);
    const totalDisplacement = Math.hypot(burst.dx, burst.dy, burst.dz);
    assert.ok(totalDisplacement > 0.25, `Mode ${mode} should displace layers in 3D space`);
    assert.ok(Math.abs(burst.rx) + Math.abs(burst.ry) > 0.1, `Mode ${mode} should rotate slabs`);
  }
});

test('generateNormalMapFromRgba produces valid linear tangent-space normals reacting to lineart edges', () => {
  const w = 16;
  const h = 16;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const v = x < 8 ? 30 : 240;
      rgba[o] = v;
      rgba[o + 1] = v;
      rgba[o + 2] = v;
      rgba[o + 3] = 255;
    }
  }
  const normals = generateNormalMapFromRgba(rgba, w, h, 3.0);
  assert.equal(normals.length, w * h * 4);

  const edgeOffset = (8 * w + 8) * 4;
  assert.notEqual(normals[edgeOffset], 128, 'Sobel normal X must react across luminance gradient');
  assert.ok(normals[edgeOffset + 2] > 128, 'Normal Z must point outward (+Z)');
});

test('All 7 camera rig trajectories + shake sync cleanly to valid Alight Motion XML', () => {
  const presets = [
    'orbit360',
    'crash_zoom',
    'whip_pan',
    'dutch_drift',
    'helix_rise',
    'figure_eight',
    'vertigo_dolly',
  ] as const;

  for (const preset of presets) {
    const start = evaluateCameraRigAt(0, { preset, durationMs: 4000 });
    const mid = evaluateCameraRigAt(0.5, { preset, durationMs: 4000 });
    const shaken = evaluateCameraRigAt(0.5, { preset, durationMs: 4000, shakeAmount: 0.8 });
    const projMid = projectCameraStateToAlightMotionNull(mid, 1080, 1920);
    assert.ok(Number.isFinite(projMid.amX) && Number.isFinite(projMid.amY));
    assert.ok(projMid.scalePct > 0.2 && projMid.scalePct < 4.0);
    assert.notDeepEqual(start, mid, `Preset ${preset} should animate camera over time`);
    assert.notEqual(shaken.rollDeg, mid.rollDeg, `Shake should perturb roll for ${preset}`);

    const xmlRes = generateCameraTrackAlightMotionXML({
      preset,
      durationMs: 4000,
      sceneWidth: 1080,
      sceneHeight: 1920,
      shakeAmount: 0.35,
    });
    const check = validateXML(xmlRes.xml);
    assert.equal(check.valid, true, `Camera sync XML invalid for ${preset}: ${check.errorMessage}`);
    assert.ok(xmlRes.xml.includes('<nullobj id="9001" label="Null_3D_Camera_Sync"'));
    assert.ok(xmlRes.xml.includes('parent="9001"'));
    assert.ok(xmlRes.keyframeCount >= 30);
  }
});

test('Catalog presets include >=7 stages, >=6 lighting moods, and >=5 color grades', () => {
  assert.ok(STAGE_PRESETS.length >= 7);
  assert.ok(LIGHTING_PRESETS.length >= 6);
  assert.ok(COLOR_GRADE_PRESETS.length >= 5);
  for (const st of STAGE_PRESETS) {
    assert.match(st.bgHex, /^#[0-9a-fA-F]{6}$/);
    assert.ok(st.fogDensity > 0 && st.fogDensity < 0.2);
  }
  for (const lp of LIGHTING_PRESETS) {
    assert.match(lp.keyHex, /^#[0-9a-fA-F]{6}$/);
    assert.match(lp.rimHex, /^#[0-9a-fA-F]{6}$/);
  }
});

test('Beat pulse reactor, idle parallax motion, and fan spread math behave deterministically', () => {
  const offBeat = evaluateBeatPulse(0.1, 120, false);
  assert.equal(offBeat.pulse, 0);
  const hitBeat = evaluateBeatPulse(0.0, 120, true);
  const decayBeat = evaluateBeatPulse(0.35, 120, true);
  assert.ok(hitBeat.pulse > 0.9 && hitBeat.zKick > 0);
  assert.ok(decayBeat.pulse < hitBeat.pulse);

  const feetBreathe = computeLayerIdleMotionOffset('G', 1.2, 0, 'breathe');
  const hairBreathe = computeLayerIdleMotionOffset('A', 1.2, 0, 'breathe');
  assert.equal(feetBreathe.dy, 0, 'Feet should stay grounded during breathing');
  assert.notEqual(hairBreathe.dy, 0, 'Upper layers should move smoothly during breathing');

  const idleOff = computeLayerIdleMotionOffset('A', 1.2, 0, 'none');
  assert.equal(idleOff.dx, 0);
  assert.equal(idleOff.dy, 0);

  const fanZero = computeLayerFanSpreadOffset(0, 80, 0);
  assert.equal(fanZero.dx, 0);
  const fanLeft = computeLayerFanSpreadOffset(0, 80, 1);
  const fanRight = computeLayerFanSpreadOffset(79, 80, 1);
  assert.ok(fanLeft.dx < 0 && fanRight.dx > 0);
  assert.equal(Math.round((fanLeft.dx + fanRight.dx) * 1000), 0);
});
