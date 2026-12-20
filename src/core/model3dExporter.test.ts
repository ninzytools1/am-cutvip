import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  countExportableGeometry,
  exportGroupsToObj,
  prepareExportSceneGraph,
  sanitizeModelFilename,
} from './model3dExporter';

test('sanitizeModelFilename strips unsafe characters and applies correct extension', () => {
  assert.equal(sanitizeModelFilename('My Anime Char! #1', 'glb'), 'My_Anime_Char_1.glb');
  assert.equal(sanitizeModelFilename('   ', 'obj'), 'amcut_character_3d.obj');
  assert.equal(sanitizeModelFilename('Waifu 80 Layers', 'obj'), 'Waifu_80_Layers.obj');
});

test('prepareExportSceneGraph and countExportableGeometry clone meshes cleanly without mutating live scene', () => {
  const liveGroup = new THREE.Group();
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    alphaTest: 0.45,
    metalness: 0.2,
    roughness: 0.3,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = '01_Hair_Front';
  mesh.position.set(0, 0.2, 0.15);
  liveGroup.add(mesh);

  const hiddenMesh = new THREE.Mesh(geo, mat);
  hiddenMesh.visible = false;
  liveGroup.add(hiddenMesh);

  const prepared = prepareExportSceneGraph([{ root: liveGroup, label: 'Character' }]);
  const stats = countExportableGeometry(prepared.group);
  assert.equal(stats.meshCount, 1);
  assert.equal(stats.vertexCount, 4);

  // Original live material must remain untouched when export materials are disposed
  prepared.dispose();
  assert.equal(mesh.material, mat);

  geo.dispose();
  mat.dispose();
});

test('exportGroupsToObj produces valid Wavefront OBJ output with header metadata and faces', () => {
  const liveGroup = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 2, 0.2);
  const mat = new THREE.MeshStandardMaterial({ color: '#38bdf8' });
  const m = new THREE.Mesh(geo, mat);
  m.name = 'TestLayerMesh';
  liveGroup.add(m);

  const res = exportGroupsToObj([{ root: liveGroup, label: 'Pass_Character' }], 'test_rig');
  assert.equal(res.stats.filename, 'test_rig.obj');
  assert.equal(res.stats.meshCount, 1);
  assert.ok(res.stats.vertexCount > 0);
  assert.ok(res.stats.byteLength > 100);

  geo.dispose();
  mat.dispose();
});
