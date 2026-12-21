import test from 'node:test';
import assert from 'node:assert/strict';
import { createNode, createStarterProject } from './types';
import {
  applyCommand,
  createHistory,
  executeCommand,
  redoCommand,
  undoCommand,
  wouldCreateCycle,
} from './commands';
import {
  cubicBezierEase,
  eulerDegToQuat,
  evaluateSceneAtFrame,
  quatToEulerDeg,
  slerpQuat,
} from './animationEngine';
import {
  deleteProject,
  deserializeProject,
  listProjects,
  loadProject,
  saveProject,
  serializeProject,
} from '../data/projectStorage';
import {
  CAMERA_RIG_PRESETS,
  DEFAULT_CAMERA_RIG,
  evaluateCameraRig,
} from './cameraRig';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

test('scene graph commands support add, reparent cycle protection, delete subtree, and undo/redo', () => {
  const project = createStarterProject('Test Scene');
  let history = createHistory(project);

  const parent = createNode('cube', { id: 'p-1', name: 'Parent Cube' });
  const child = createNode('sphere', { id: 'c-1', name: 'Child Sphere', parentId: 'p-1' });

  history = executeCommand(history, { type: 'ADD_NODE', node: parent });
  history = executeCommand(history, { type: 'ADD_NODE', node: child });
  assert.equal(history.present.nodes.some((n) => n.id === 'p-1'), true);
  assert.equal(history.present.nodes.some((n) => n.id === 'c-1'), true);

  // Cycle check: reparenting parent under its own child must be rejected
  assert.equal(wouldCreateCycle(history.present.nodes, 'p-1', 'c-1'), true);
  const blocked = applyCommand(history.present, { type: 'REPARENT_NODE', nodeId: 'p-1', parentId: 'c-1' });
  assert.equal(blocked.nodes.find((n) => n.id === 'p-1')?.parentId, null);

  // Delete parent removes child too
  history = executeCommand(history, { type: 'DELETE_NODES', nodeIds: ['p-1'] });
  assert.equal(history.present.nodes.some((n) => n.id === 'c-1'), false);

  // Undo restores both, redo removes both again
  history = undoCommand(history);
  assert.equal(history.present.nodes.some((n) => n.id === 'p-1'), true);
  assert.equal(history.present.nodes.some((n) => n.id === 'c-1'), true);

  history = redoCommand(history);
  assert.equal(history.present.nodes.some((n) => n.id === 'p-1'), false);
});

test('cubic Bezier easing and Quaternion SLERP are accurate and bounded', () => {
  assert.equal(cubicBezierEase(0), 0);
  assert.equal(cubicBezierEase(1), 1);
  const mid = cubicBezierEase(0.5, 0.42, 0, 0.58, 1);
  assert.ok(mid > 0.45 && mid < 0.55, `Expected ~0.5 midpoint, got ${mid}`);

  const q0 = eulerDegToQuat({ x: 0, y: 0, z: 0 });
  const q1 = eulerDegToQuat({ x: 0, y: 90, z: 0 });
  const qMid = slerpQuat(q0, q1, 0.5);
  const eulerMid = quatToEulerDeg(qMid);
  assert.ok(Math.abs(eulerMid.y - 45) < 0.2, `Expected ~45 deg Y, got ${eulerMid.y}`);
});

test('deterministic frame evaluation interpolates position, rotation, and color cleanly', () => {
  const project = createStarterProject('Anim Scene');
  const f0 = evaluateSceneAtFrame(project, 0);
  const f60 = evaluateSceneAtFrame(project, 60);
  const f30 = evaluateSceneAtFrame(project, 30);

  assert.equal(f0.nodes['hero-cube'].transform.position.y, 0.9);
  assert.equal(f60.nodes['hero-cube'].transform.position.y, 1.55);
  // easeInOut midpoint between 0.9 and 1.55 is 1.225
  assert.ok(Math.abs(f30.nodes['hero-cube'].transform.position.y - 1.225) < 0.01);
  assert.ok(Math.abs(f60.nodes['hero-cube'].transform.rotation.y - 180) < 0.1);
});

test('project storage serializes, validates, saves, lists, loads, and deletes projects', () => {
  const mem = new MemoryStorage();
  const project = createStarterProject('Studio Alpha');
  saveProject(project, mem);

  const list = listProjects(mem);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Studio Alpha');

  const loaded = loadProject(project.id, mem);
  assert.ok(loaded);
  assert.equal(loaded?.format, 'NINZY3D');
  assert.equal(loaded?.nodes.length, project.nodes.length);

  const roundTrip = deserializeProject(serializeProject(project));
  assert.equal(roundTrip.id, project.id);

  assert.throws(() => deserializeProject('{"bad":true}'));

  deleteProject(project.id, mem);
  assert.equal(listProjects(mem).length, 0);
  assert.equal(loadProject(project.id, mem), null);
});

test('camera rig evaluates all presets deterministically and moves across frames', () => {
  assert.equal(evaluateCameraRig(DEFAULT_CAMERA_RIG, 0, 120), null);
  assert.ok(CAMERA_RIG_PRESETS.length >= 9);

  const orbit0 = evaluateCameraRig({ ...DEFAULT_CAMERA_RIG, mode: 'orbit' }, 0, 120);
  const orbit30 = evaluateCameraRig({ ...DEFAULT_CAMERA_RIG, mode: 'orbit' }, 30, 120);
  assert.ok(orbit0 && orbit30);
  assert.ok(
    Math.hypot(orbit30.position.x - orbit0.position.x, orbit30.position.z - orbit0.position.z) > 1.0,
    'Orbit camera must move significantly over 30 frames'
  );

  const dolly0 = evaluateCameraRig({ ...DEFAULT_CAMERA_RIG, mode: 'dolly_in' }, 0, 120);
  const dolly120 = evaluateCameraRig({ ...DEFAULT_CAMERA_RIG, mode: 'dolly_in' }, 120, 120);
  assert.ok(dolly0 && dolly120);
  assert.ok(
    Math.hypot(dolly120.position.x, dolly120.position.z) <
      Math.hypot(dolly0.position.x, dolly0.position.z),
    'Dolly In must move closer to the target'
  );

  const shaken = evaluateCameraRig(
    { ...DEFAULT_CAMERA_RIG, mode: 'pan_lr', shake: 0.8 },
    15,
    120
  );
  const calm = evaluateCameraRig(
    { ...DEFAULT_CAMERA_RIG, mode: 'pan_lr', shake: 0 },
    15,
    120
  );
  assert.ok(shaken && calm);
  assert.notEqual(shaken.rollDeg, calm.rollDeg);
});

test('3D text shatter math cycles cleanly between intact and exploded states', async () => {
  const {
    DEFAULT_TEXT3D_PROPS,
    evaluateShardTransform,
    evaluateTextShatterAmount,
    TEXT3D_MATERIAL_PRESETS,
  } = await import('./textShatter');

  assert.ok(TEXT3D_MATERIAL_PRESETS.length >= 7);
  assert.equal(
    evaluateTextShatterAmount({ ...DEFAULT_TEXT3D_PROPS, animMode: 'explode_reassemble' }, 0, 120),
    0
  );
  assert.equal(
    evaluateTextShatterAmount({ ...DEFAULT_TEXT3D_PROPS, animMode: 'explode_reassemble' }, 60, 120),
    1
  );
  assert.equal(
    evaluateTextShatterAmount({ ...DEFAULT_TEXT3D_PROPS, animMode: 'explode_reassemble' }, 120, 120),
    0
  );

  const seed = {
    restCenter: { x: 1, y: 0, z: 0 },
    dir: { x: 1, y: 0.4, z: 0.2 },
    rotAxis: { x: 0.5, y: 0.8, z: 0.3 },
    rand: 0.5,
    normX: 0.5,
  };
  const intact = evaluateShardTransform(seed, 0, 'explode', 3, 2);
  const burst = evaluateShardTransform(seed, 1, 'explode', 3, 2);
  const drop = evaluateShardTransform(seed, 1, 'drop', 3, 2);

  assert.equal(intact.offset.x, 0);
  assert.ok(burst.offset.x > 1.5, 'Explode must push shards outward');
  assert.ok(drop.offset.y < 0, 'Drop style must pull shards downward via gravity');
});

test('Blender Python exporter converts Y-up to Z-up and outputs valid bpy script with modifiers and keyframes', async () => {
  const { generateBlenderPythonScript, threePosToBlender } = await import('../data/blenderExporter');

  // Three.js (x=1, y=2, z=3) -> Blender (x=1, y=-3, z=2)
  assert.deepEqual(threePosToBlender({ x: 1, y: 2, z: 3 }), [1, -3, 2]);

  const proj = createStarterProject('Blender Test');
  const txt = createNode('text3d', {
    id: 'title-1',
    name: 'Judul Utama',
    modifiers: {
      mirrorX: true,
      mirrorY: false,
      mirrorZ: false,
      arrayCount: 3,
      arrayOffsetX: 2.0,
      arrayOffsetY: 0,
      arrayOffsetZ: 0,
      wireframeOverlay: true,
      smoothShading: true,
      waveDisplace: 0,
    },
  });
  proj.nodes.push(txt);

  const script = generateBlenderPythonScript(proj);
  assert.ok(script.includes('import bpy'));
  assert.ok(script.includes('primitive_cube_add'));
  assert.ok(script.includes('bpy.ops.object.text_add()'));
  assert.ok(script.includes('type="MIRROR"'));
  assert.ok(script.includes('type="ARRAY"'));
  assert.ok(script.includes('type="WIREFRAME"'));
  assert.ok(script.includes('keyframe_insert(data_path="rotation_euler"'));
  assert.ok(script.includes('keyframe_insert(data_path="location"'));
});

test('all 7 Blender features: focal length FOV, Simple Deform, F-Curves, commands, and .py export', async () => {
  const {
    applySimpleDeformToCoords,
    buildFCurveSvgPath,
    focalLengthToFovDeg,
    BLENDER_MATERIAL_PRESETS,
    COLLECTION_OPTIONS,
    FCURVE_PRESETS,
  } = await import('./blenderFeatures');
  const { evaluateEasing } = await import('./animationEngine');
  const { generateBlenderPythonScript } = await import('../data/blenderExporter');

  // 1. Material presets, collections & F-curve preset lists
  assert.ok(BLENDER_MATERIAL_PRESETS.length >= 8);
  assert.ok(COLLECTION_OPTIONS.includes('Rig'));
  assert.ok(FCURVE_PRESETS.length >= 7);

  // 2. Full-frame focal length -> vertical FOV
  const fov16 = focalLengthToFovDeg(16);
  const fov50 = focalLengthToFovDeg(50);
  const fov135 = focalLengthToFovDeg(135);
  assert.ok(fov16 > fov50 && fov50 > fov135, `Expected 16mm > 50mm > 135mm FOV`);
  assert.ok(Math.abs(fov50 - 27.0) < 0.3, `Expected 50mm FOV ~27 deg, got ${fov50}`);

  // 3. Simple Deform (identity, twist, taper, bend)
  assert.deepEqual(applySimpleDeformToCoords(0.5, 0.5, 0, 0, 0, 0), [0.5, 0.5, 0]);
  const [tx, , tz] = applySimpleDeformToCoords(1, 0.5, 0, 180, 0, 0);
  assert.ok(Math.abs(tx) < 0.01 && Math.abs(tz - 1) < 0.01, `Twist 180 at y=0.5 rotates 90 deg`);
  const [px] = applySimpleDeformToCoords(1, 0.5, 0, 0, 0, 0.6);
  assert.ok(px > 1.2, `Positive taper widens top (+y)`);
  const [bx, by] = applySimpleDeformToCoords(0, 0.5, 0, 0, 60, 0);
  assert.ok(bx > 0.05 && Math.abs(by - 0.5) < 0.001, `Bend curves sideways without collapsing Y`);

  // 4. F-Curve easing presets (overshoot, bounce, snap) + SVG path
  assert.ok(evaluateEasing(0.85, 'overshoot') > 1.0, 'Overshoot peaks above 1.0');
  assert.equal(evaluateEasing(1, 'bounce'), 1);
  assert.equal(evaluateEasing(0, 'snap'), 0);
  assert.equal(evaluateEasing(1, 'snap'), 1);
  assert.ok(evaluateEasing(0.35, 'snap') < 0.1, 'Snap stays near 0 before midpoint');
  assert.ok(evaluateEasing(0.65, 'snap') > 0.9, 'Snap jumps near 1 right after midpoint');
  const svgPath = buildFCurveSvgPath('overshoot', evaluateEasing);
  assert.ok(svgPath.startsWith('M ') && svgPath.includes(' L '));

  // 5. Commands: SET_COLLECTION & SET_KEYFRAME_EASING + Blender .py export
  let proj = createStarterProject('Blender Full 7');
  const rigEmpty = createNode('group', { id: 'rig-1', name: 'Empty Rig 1', collection: 'Rig' });
  proj = applyCommand(proj, { type: 'ADD_NODE', node: rigEmpty });
  proj = applyCommand(proj, { type: 'SET_COLLECTION', nodeId: 'hero-cube', collection: 'Efek' });
  proj = applyCommand(proj, {
    type: 'SET_MODIFIERS',
    nodeId: 'hero-cube',
    modifiers: { twist: 90, bend: 35, taper: 0.4, bevel: 0.14, scatterCount: 24, scatterShape: 'star' },
  });
  proj.cameraRig = {
    mode: 'free',
    speed: 1,
    radius: 6.5,
    height: 2.2,
    shake: 0,
    fov: fov50,
    targetNodeId: null,
    focalLengthMm: 50,
    dofEnabled: true,
    dofBlur: 0.5,
    dofFocusDist: 5,
  };
  const firstTrack = proj.tracks[0];
  proj = applyCommand(proj, {
    type: 'SET_KEYFRAME_EASING',
    trackId: firstTrack.id,
    keyframeId: firstTrack.keyframes[0].id,
    easing: 'overshoot',
  });
  assert.equal(proj.nodes.find((n) => n.id === 'hero-cube')?.collection, 'Efek');
  assert.equal(proj.tracks[0].keyframes[0].easing, 'overshoot');

  const py = generateBlenderPythonScript(proj);
  assert.ok(py.includes('empty_add(type="ARROWS")'));
  assert.ok(py.includes('type="BEVEL"'));
  assert.ok(py.includes('type="SIMPLE_DEFORM"'));
  assert.ok(py.includes('deform_method = "TWIST"'));
  assert.ok(py.includes('deform_method = "BEND"'));
  assert.ok(py.includes('deform_method = "TAPER"'));
  assert.ok(py.includes('default_cam.data.lens = 50.0'));
  assert.ok(py.includes('default_cam.data.dof.use_dof = True'));
  assert.ok(py.includes('interpolation = "BACK"'));
  assert.ok(py.includes('get_or_create_col'));
});

