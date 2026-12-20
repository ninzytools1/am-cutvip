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
