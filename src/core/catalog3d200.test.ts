import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_CATALOG_FEATURES,
  CATALOG_CATEGORIES,
  TOTAL_3D_FEATURE_COUNT,
  VIEWPORT_ASPECT_OPTIONS,
  filterCatalogFeatures,
  getExportSizeForAspect,
  pickRandomCatalogCombo,
  resolveCatalog3DOverrides,
  toggleCatalogFeatureId,
} from './catalog3d200';

test('Registry contains 200+ genuinely unique 3D features with ZERO duplicates', () => {
  assert.ok(TOTAL_3D_FEATURE_COUNT >= 224, `Expected >= 224 features, got ${TOTAL_3D_FEATURE_COUNT}`);
  assert.equal(ALL_CATALOG_FEATURES.length, TOTAL_3D_FEATURE_COUNT);

  const ids = new Set<string>();
  const codes = new Set<string>();
  const labels = new Set<string>();
  const sigs = new Set<string>();

  for (const f of ALL_CATALOG_FEATURES) {
    assert.ok(!ids.has(f.id), `Duplicate id: ${f.id}`);
    assert.ok(!codes.has(f.code), `Duplicate code: ${f.code}`);
    assert.ok(!labels.has(f.label.toLowerCase()), `Duplicate label: ${f.label}`);
    assert.ok(!sigs.has(f.effectSignature), `Duplicate effectSignature: ${f.effectSignature}`);
    ids.add(f.id);
    codes.add(f.code);
    labels.add(f.label.toLowerCase());
    sigs.add(f.effectSignature);
    assert.ok(f.summary.trim().length > 10, `Short summary on ${f.id}`);
  }

  // Verify every category has non-empty unique entries
  for (const cat of CATALOG_CATEGORIES) {
    const count = ALL_CATALOG_FEATURES.filter((f) => f.category === cat.id).length;
    assert.ok(count >= 20, `Category ${cat.id} should have >=20 features, got ${count}`);
  }

  // Verify bundleIds all point to real existing non-core features
  for (const f of ALL_CATALOG_FEATURES) {
    if (f.bundleIds) {
      for (const bid of f.bundleIds) {
        assert.ok(ids.has(bid), `Bundle item ${bid} on ${f.id} does not exist`);
      }
    }
  }
});

test('toggleCatalogFeatureId enforces exclusive slots and expands style combo bundles cleanly', () => {
  let ids: string[] = [];
  ids = toggleCatalogFeatureId(ids, 'opt_fisheye_18mm');
  assert.ok(ids.includes('opt_fisheye_18mm'));
  // Switching to 85mm replaces 18mm
  ids = toggleCatalogFeatureId(ids, 'opt_portrait_85mm');
  assert.ok(!ids.includes('opt_fisheye_18mm'));
  assert.ok(ids.includes('opt_portrait_85mm'));

  // Multi-stackable architecture props coexist
  ids = toggleCatalogFeatureId(ids, 'arch_hex_platform');
  ids = toggleCatalogFeatureId(ids, 'arch_holo_rings_triple');
  assert.ok(ids.includes('arch_hex_platform') && ids.includes('arch_holo_rings_triple'));

  // Style combo expands bundle and replaces conflicting optical slot
  ids = toggleCatalogFeatureId(ids, 'sty_cyber_shogun');
  assert.ok(ids.includes('arch_neon_arch_gate'));
  assert.ok(ids.includes('opt_cinema_35mm'));
  assert.ok(!ids.includes('opt_portrait_85mm'));

  // Toggling style combo off removes its bundle
  ids = toggleCatalogFeatureId(ids, 'sty_cyber_shogun');
  assert.ok(!ids.includes('sty_cyber_shogun'));
  assert.ok(!ids.includes('arch_neon_arch_gate'));
});

test('resolveCatalog3DOverrides maps active features into concrete 3D scene directives', () => {
  const resolved = resolveCatalog3DOverrides([
    'geo_spiral_depth',
    'geo_giant_scale',
    'opt_portrait_85mm',
    'opt_dutch_right',
    'mat_liquid_mercury',
    'lit_split_drama',
    'arch_hex_platform',
    'arch_horizon_sun',
    'pt_snow_drift',
    'pt_fog_dense_vault',
    'kin_zero_gravity',
    'kin_slow_motion',
    'col_agx_natural',
    'col_bg_midnight',
    'util_axes_helper',
  ]);

  assert.equal(resolved.geoShapeId, 'geo_spiral_depth');
  assert.equal(resolved.charScale, 1.28);
  assert.equal(resolved.fovOverride, 28);
  assert.equal(resolved.cameraRollDeg, 11);
  assert.equal(resolved.materialOverride?.id, 'mat_liquid_mercury');
  assert.equal(resolved.lightingOverride?.id, 'lit_split_drama');
  assert.deepEqual(resolved.archIds.sort(), ['arch_hex_platform', 'arch_horizon_sun']);
  assert.deepEqual(resolved.particleIds, ['pt_snow_drift']);
  assert.equal(resolved.fogDensityOverride, 0.22);
  assert.equal(resolved.kinematics.zeroGravity, true);
  assert.equal(resolved.kinematics.timeScale, 0.35);
  assert.equal(resolved.toneMappingId, 'col_agx_natural');
  assert.equal(resolved.bgColorOverride, '#050b1f');
  assert.equal(resolved.utilAxesHelper, true);
});

test('filterCatalogFeatures and pickRandomCatalogCombo operate deterministically', () => {
  const active = new Set(['arch_hex_platform', 'pt_snow_drift']);
  assert.equal(filterCatalogFeatures('active', '', active).length, 2);
  assert.ok(filterCatalogFeatures('all', 'salju', active).some((f) => f.id === 'pt_snow_drift'));
  assert.ok(filterCatalogFeatures('geometry', 'spiral', active).some((f) => f.id === 'geo_spiral_depth'));

  const combo = pickRandomCatalogCombo();
  assert.ok(combo.length >= 4);
});

test('VIEWPORT_ASPECT_OPTIONS cover Full, 16:9, 9:16, 4:5, 1:1, and 21:9 with accurate export sizes', () => {
  const ids = VIEWPORT_ASPECT_OPTIONS.map((o) => o.id);
  assert.deepEqual(ids, ['full', '16:9', '9:16', '4:5', '1:1', '21:9']);
  assert.deepEqual(getExportSizeForAspect('9:16', true), { w: 1080, h: 1920 });
  assert.deepEqual(getExportSizeForAspect('16:9', false), { w: 1280, h: 720 });
  assert.deepEqual(getExportSizeForAspect('1:1', true), { w: 1080, h: 1080 });
  assert.deepEqual(getExportSizeForAspect('4:5', true), { w: 1080, h: 1350 });
  assert.deepEqual(getExportSizeForAspect('21:9', true), { w: 2520, h: 1080 });
});
