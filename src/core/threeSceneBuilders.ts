import * as THREE from 'three';
import {
  STAGE_PRESETS,
  generateNormalMapFromRgba,
  type ProceduralPropId,
  type ShaderPresetId,
  type StagePresetId,
} from './depthStageMath';

export interface StageBuildResult {
  group: THREE.Group;
  instancedParticles: THREE.InstancedMesh | null;
  particleVelocities: Float32Array;
  particleBounds: { spreadX: number; minY: number; maxY: number; spreadZ: number };
  updateParticles: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

/**
 * Generates an environment stage group matching the chosen preset.
 * Uses InstancedMesh (1 draw call) for rain / crystals / dust motes and baked PBR finishes.
 */
export function buildStageEnvironment(
  presetId: StagePresetId,
  scene: THREE.Scene
): StageBuildResult {
  const preset = STAGE_PRESETS.find((p) => p.id === presetId) ?? STAGE_PRESETS[0];
  scene.background = new THREE.Color(preset.bgHex);
  scene.fog = new THREE.FogExp2(preset.fogHex, preset.fogDensity);

  const group = new THREE.Group();
  group.name = 'Pass_Background';
  const disposables: Array<{ dispose: () => void }> = [];

  // Ground reflective disc / stage deck
  const floorGeo = new THREE.CircleGeometry(14, 64);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: preset.floorHex,
    metalness: presetId === 'obsidian_glass' || presetId === 'neon_rain' ? 0.88 : 0.45,
    roughness: presetId === 'obsidian_glass' ? 0.12 : presetId === 'neon_rain' ? 0.18 : 0.48,
    envMapIntensity: 1.35,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -1.35;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);
  disposables.push(floorGeo, floorMat);

  // Contact shadow disc directly beneath character feet (Y offset >= 0.02 to avoid Z-fighting)
  const contactCanvas = document.createElement('canvas');
  contactCanvas.width = 256;
  contactCanvas.height = 256;
  const cCtx = contactCanvas.getContext('2d');
  if (cCtx) {
    const grad = cCtx.createRadialGradient(128, 128, 8, 128, 128, 124);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.82)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.35)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    cCtx.fillStyle = grad;
    cCtx.fillRect(0, 0, 256, 256);
  }
  const contactTex = new THREE.CanvasTexture(contactCanvas);
  const contactGeo = new THREE.PlaneGeometry(2.8, 2.8);
  contactGeo.rotateX(-Math.PI / 2);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const contactMesh = new THREE.Mesh(contactGeo, contactMat);
  contactMesh.position.y = -1.33;
  group.add(contactMesh);
  disposables.push(contactTex, contactGeo, contactMat);

  // Circular pedestal bezel rim around feet
  const rimGeo = new THREE.RingGeometry(1.18, 1.24, 64);
  rimGeo.rotateX(-Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: preset.accentHex,
    emissive: preset.accentHex,
    emissiveIntensity: presetId === 'obsidian_glass' ? 0.35 : 0.9,
    metalness: 0.7,
    roughness: 0.25,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.position.y = -1.32;
  group.add(rimMesh);
  disposables.push(rimGeo, rimMat);

  // Preset-specific architectural props
  if (presetId === 'neon_rain') {
    // Twin alley neon light monoliths framing depth behind character
    const pillarGeo = new THREE.BoxGeometry(0.12, 4.6, 0.14);
    const frameGeo = new THREE.BoxGeometry(0.18, 4.75, 0.18);
    const cyanMat = new THREE.MeshStandardMaterial({
      color: '#00f2ff',
      emissive: '#00f2ff',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const magentaMat = new THREE.MeshStandardMaterial({
      color: '#ff0055',
      emissive: '#ff0055',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: '#111622',
      metalness: 0.85,
      roughness: 0.35,
    });
    disposables.push(pillarGeo, frameGeo, cyanMat, magentaMat, darkMetalMat);

    const offsets = [
      { x: -2.4, z: -2.6, mat: cyanMat },
      { x: 2.4, z: -2.6, mat: magentaMat },
      { x: -3.4, z: -4.4, mat: magentaMat },
      { x: 3.4, z: -4.4, mat: cyanMat },
    ];
    for (const o of offsets) {
      const strip = new THREE.Mesh(pillarGeo, o.mat);
      strip.position.set(o.x, 0.95, o.z);
      const housing = new THREE.Mesh(frameGeo, darkMetalMat);
      housing.position.set(o.x, 0.95, o.z - 0.1);
      group.add(housing, strip);
    }
  } else if (presetId === 'cyber_grid') {
    const grid = new THREE.GridHelper(24, 36, preset.accentHex, '#15253B');
    grid.position.y = -1.335;
    group.add(grid);
    disposables.push(grid);
  } else if (presetId === 'obsidian_glass') {
    const outerRingGeo = new THREE.RingGeometry(2.15, 2.22, 64);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      metalness: 0.92,
      roughness: 0.15,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerMat);
    outerRing.position.y = -1.325;
    group.add(outerRing);
    disposables.push(outerRingGeo, outerMat);
  }

  // InstancedMesh particle layer (1 draw call!)
  const count = presetId === 'neon_rain' ? 180 : presetId === 'crystal_void' ? 68 : 90;
  let pGeo: THREE.BufferGeometry;
  let pMat: THREE.MeshStandardMaterial;

  if (presetId === 'neon_rain') {
    pGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.42, 4);
    pMat = new THREE.MeshStandardMaterial({
      color: '#a5f3fc',
      emissive: '#00f2ff',
      emissiveIntensity: 1.25,
      transparent: true,
      opacity: 0.72,
      roughness: 0.15,
    });
  } else if (presetId === 'crystal_void') {
    pGeo = new THREE.OctahedronGeometry(0.09, 0);
    pMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      emissive: '#38bdf8',
      emissiveIntensity: 0.45,
      metalness: 0.9,
      roughness: 0.12,
    });
  } else {
    pGeo = new THREE.OctahedronGeometry(0.024, 0);
    pMat = new THREE.MeshStandardMaterial({
      color: preset.accentHex,
      emissive: preset.accentHex,
      emissiveIntensity: 1.1,
      roughness: 0.25,
    });
  }
  disposables.push(pGeo, pMat);

  const instancedParticles = new THREE.InstancedMesh(pGeo, pMat, count);
  instancedParticles.frustumCulled = false; // Safe against orbital camera cuts
  const dummy = new THREE.Object3D();
  const velocities = new Float32Array(count * 4); // x, y, z, speed/phase
  const bounds = { spreadX: 6.5, minY: -1.3, maxY: 3.4, spreadZ: 6.5 };

  for (let i = 0; i < count; i++) {
    const px = ((Math.sin(i * 19.31) * 43758.5453) % 1 + 1) % 1;
    const py = ((Math.sin(i * 73.17) * 23421.631) % 1 + 1) % 1;
    const pz = ((Math.sin(i * 41.89) * 19453.177) % 1 + 1) % 1;

    const wx = (px - 0.5) * bounds.spreadX * 2;
    const wy = bounds.minY + py * (bounds.maxY - bounds.minY);
    const wz = presetId === 'neon_rain' ? -5.5 + pz * 7.4 : (pz - 0.5) * bounds.spreadZ * 2;

    // Keep immediate character face lane mostly clear
    const pushX = Math.abs(wx) < 1.15 ? (wx >= 0 ? 1.35 : -1.35) : wx;
    velocities[i * 4] = pushX;
    velocities[i * 4 + 1] = wy;
    velocities[i * 4 + 2] = wz;
    velocities[i * 4 + 3] = 0.6 + (i % 7) * 0.14;

    dummy.position.set(pushX, wy, wz);
    const s = presetId === 'crystal_void' ? 0.85 + (i % 5) * 0.25 : 1;
    dummy.scale.setScalar(s);
    dummy.rotation.set(i * 0.3, i * 0.5, 0);
    dummy.updateMatrix();
    instancedParticles.setMatrixAt(i, dummy.matrix);

    const tint =
      i % 3 === 0
        ? new THREE.Color('#00f2ff')
        : i % 3 === 1
        ? new THREE.Color('#ff0055')
        : new THREE.Color('#e2e8f0');
    instancedParticles.setColorAt(i, tint);
  }
  instancedParticles.instanceMatrix.needsUpdate = true;
  if (instancedParticles.instanceColor) instancedParticles.instanceColor.needsUpdate = true;
  instancedParticles.computeBoundingSphere();
  group.add(instancedParticles);
  scene.add(group);

  const updateParticles = (dt: number, elapsed: number) => {
    for (let i = 0; i < count; i++) {
      const idx = i * 4;
      let x = velocities[idx];
      let y = velocities[idx + 1];
      const z = velocities[idx + 2];
      const spd = velocities[idx + 3];

      if (presetId === 'neon_rain') {
        y -= dt * (4.2 + spd * 2.5);
        if (y < bounds.minY) y = bounds.maxY;
        velocities[idx + 1] = y;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0.08);
        dummy.scale.setScalar(1);
      } else {
        const hoverY = y + Math.sin(elapsed * spd + i) * 0.16;
        const rotAngle = elapsed * 0.4 * spd;
        dummy.position.set(x, hoverY, z);
        dummy.rotation.set(rotAngle * 0.7, rotAngle, rotAngle * 0.3);
        const s = presetId === 'crystal_void' ? 0.85 + (i % 5) * 0.25 : 1;
        dummy.scale.setScalar(s);
      }
      dummy.updateMatrix();
      instancedParticles.setMatrixAt(i, dummy.matrix);
    }
    instancedParticles.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    instancedParticles,
    particleVelocities: velocities,
    particleBounds: bounds,
    updateParticles,
    dispose: () => {
      scene.remove(group);
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Composite 3–12 Part Procedural 3D Props (no single bare primitives)
 * so users have high-detail 3D props ready alongside custom .glb / .gltf uploads.
 */
export function buildProceduralProp(propId: ProceduralPropId): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = `Prop_${propId}`;
  const disposables: Array<{ dispose: () => void }> = [];

  if (propId === 'katana') {
    const steelMat = new THREE.MeshPhysicalMaterial({
      color: '#e2e8f0',
      metalness: 0.96,
      roughness: 0.12,
      clearcoat: 0.8,
    });
    const guardMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.88,
      roughness: 0.3,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#00f2ff',
      emissive: '#00f2ff',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: '#090a0d',
      metalness: 0.15,
      roughness: 0.78,
    });
    disposables.push(steelMat, guardMat, glowMat, gripMat);

    // Tapered extruded blade spine
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.lineTo(0.055, 0);
    bladeShape.lineTo(0.045, 1.85);
    bladeShape.lineTo(0.005, 2.08);
    bladeShape.lineTo(0, 1.9);
    bladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    });
    bladeGeo.center();
    const bladeMesh = new THREE.Mesh(bladeGeo, steelMat);
    bladeMesh.position.set(0, 0.35, 0);

    // Glowing fuller edge stripe
    const edgeGeo = new THREE.BoxGeometry(0.012, 1.75, 0.024);
    const edgeMesh = new THREE.Mesh(edgeGeo, glowMat);
    edgeMesh.position.set(-0.022, 0.32, 0);

    // Tsuba circular handguard + inner ring
    const tsubaGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.032, 24);
    const tsubaMesh = new THREE.Mesh(tsubaGeo, guardMat);
    tsubaMesh.position.set(0, -0.7, 0);

    const tsubaRingGeo = new THREE.TorusGeometry(0.145, 0.012, 8, 24);
    tsubaRingGeo.rotateX(Math.PI / 2);
    const tsubaRingMesh = new THREE.Mesh(tsubaRingGeo, glowMat);
    tsubaRingMesh.position.set(0, -0.7, 0);

    // Tsuka hilt + pommel
    const gripGeo = new THREE.CylinderGeometry(0.032, 0.036, 0.56, 16);
    const gripMesh = new THREE.Mesh(gripGeo, gripMat);
    gripMesh.position.set(0, -1.0, 0);

    const pommelGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.06, 16);
    const pommelMesh = new THREE.Mesh(pommelGeo, guardMat);
    pommelMesh.position.set(0, -1.29, 0);

    group.add(bladeMesh, edgeMesh, tsubaMesh, tsubaRingMesh, gripMesh, pommelMesh);
    group.position.set(0.32, 0.05, -0.45);
    group.rotation.z = -0.48;
    disposables.push(bladeGeo, edgeGeo, tsubaGeo, tsubaRingGeo, gripGeo, pommelGeo);
  } else if (propId === 'wings') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: '#1e222d',
      metalness: 0.9,
      roughness: 0.25,
    });
    const featherMat = new THREE.MeshPhysicalMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.55,
      metalness: 0.35,
      roughness: 0.15,
      clearcoat: 1,
      transparent: true,
      opacity: 0.88,
    });
    disposables.push(frameMat, featherMat);

    // Symmetrical left & right crystal cyber-wings behind character back
    const wingBladeShape = new THREE.Shape();
    wingBladeShape.moveTo(0, 0);
    wingBladeShape.lineTo(0.95, 0.32);
    wingBladeShape.lineTo(0.75, 0.02);
    wingBladeShape.lineTo(0.08, -0.06);
    wingBladeShape.closePath();
    const bladeGeo = new THREE.ExtrudeGeometry(wingBladeShape, {
      depth: 0.025,
      bevelEnabled: true,
      bevelThickness: 0.01,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    const spineGeo = new THREE.CylinderGeometry(0.025, 0.04, 0.72, 12);
    const hubGeo = new THREE.OctahedronGeometry(0.11, 0);
    disposables.push(bladeGeo, spineGeo, hubGeo);

    const hub = new THREE.Mesh(hubGeo, frameMat);
    hub.position.set(0, 0.15, -0.48);
    group.add(hub);

    for (const side of [-1, 1]) {
      const wingRoot = new THREE.Group();
      wingRoot.position.set(side * 0.14, 0.16, -0.48);
      const spine = new THREE.Mesh(spineGeo, frameMat);
      spine.rotation.z = side * -0.92;
      spine.position.set(side * 0.3, 0.18, 0);
      wingRoot.add(spine);

      for (let f = 0; f < 4; f++) {
        const feather = new THREE.Mesh(bladeGeo, featherMat);
        feather.scale.set(side * (1.0 - f * 0.16), 0.9 - f * 0.12, 1);
        feather.position.set(side * (0.14 + f * 0.08), 0.28 - f * 0.16, -f * 0.03);
        feather.rotation.z = side * (0.34 - f * 0.26);
        wingRoot.add(feather);
      }
      group.add(wingRoot);
    }
  } else if (propId === 'rune_ring') {
    const outerMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      metalness: 0.94,
      roughness: 0.18,
    });
    const neonMat = new THREE.MeshStandardMaterial({
      color: '#00f2ff',
      emissive: '#00f2ff',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: '#ff0055',
      emissive: '#ff0055',
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    disposables.push(outerMat, neonMat, rimMat);

    // 3 concentric orbital rune rings rotating around character waist/chest
    const t1 = new THREE.TorusGeometry(1.12, 0.018, 12, 72);
    const m1 = new THREE.Mesh(t1, neonMat);
    m1.rotation.x = Math.PI / 2 - 0.18;

    const t2 = new THREE.TorusGeometry(1.24, 0.025, 12, 72);
    const m2 = new THREE.Mesh(t2, outerMat);
    m2.rotation.x = Math.PI / 2 + 0.14;

    const t3 = new THREE.TorusGeometry(0.98, 0.014, 10, 64);
    const m3 = new THREE.Mesh(t3, rimMat);
    m3.rotation.x = Math.PI / 2 + 0.28;

    // 6 orbiting diamond glyphs around the ring
    const gemGeo = new THREE.OctahedronGeometry(0.065, 0);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const gem = new THREE.Mesh(gemGeo, i % 2 === 0 ? neonMat : rimMat);
      gem.position.set(Math.cos(ang) * 1.18, 0, Math.sin(ang) * 1.18);
      m2.add(gem);
    }

    group.add(m1, m2, m3);
    group.position.set(0, -0.22, 0);
    disposables.push(t1, t2, t3, gemGeo);
  }

  return {
    group,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Generates the procedural 3D Chrome Title + Orbit Halo / Crest behind character head.
 * Zero external font JSON files required; crisp metallic texture + Sobel beveled normalMap + halo torus rig.
 */
export function buildChromeTitleRig(
  titleText: string,
  accentColorHex: string,
  placement: 'halo' | 'crest'
): {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'Pass_Foreground_TitleHalo';
  const disposables: Array<{ dispose: () => void }> = [];

  const cleanText = (titleText.trim() || 'AM CUT 3D').toUpperCase().slice(0, 22);

  // Draw crisp brushed-chrome typography onto 1024x256 canvas
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Chrome gradient fill
  const fontSize = cleanText.length > 14 ? 76 : cleanText.length > 9 ? 96 : 112;
  ctx.font = `900 ${fontSize}px "Outfit", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Extruded dark chrome bevel stroke + specular gradient body
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#0f172a';
  ctx.strokeText(cleanText, w / 2, h / 2);

  const chromeGrad = ctx.createLinearGradient(0, h * 0.25, 0, h * 0.78);
  chromeGrad.addColorStop(0, '#f8fafc');
  chromeGrad.addColorStop(0.45, '#94a3b8');
  chromeGrad.addColorStop(0.55, '#1e293b');
  chromeGrad.addColorStop(0.85, '#e2e8f0');
  chromeGrad.addColorStop(1, '#64748b');
  ctx.fillStyle = chromeGrad;
  ctx.fillText(cleanText, w / 2, h / 2);

  const imgData = ctx.getImageData(0, 0, w, h);
  const normalBuf = generateNormalMapFromRgba(new Uint8ClampedArray(imgData.data), w, h, 3.2);
  const normalTex = new THREE.DataTexture(normalBuf, w, h, THREE.RGBAFormat);
  normalTex.colorSpace = THREE.NoColorSpace;
  normalTex.flipY = true;
  normalTex.needsUpdate = true;

  const colorTex = new THREE.CanvasTexture(canvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.needsUpdate = true;
  disposables.push(colorTex, normalTex);

  const titleMat = new THREE.MeshPhysicalMaterial({
    map: colorTex,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(1.4, 1.4),
    metalness: 0.94,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.85,
    alphaTest: 0.25,
    transparent: true,
    side: THREE.DoubleSide,
  });
  disposables.push(titleMat);

  if (placement === 'halo') {
    // Curved cylindrical text band orbiting cleanly above & behind the crown of the head
    const cylGeo = new THREE.CylinderGeometry(1.02, 1.02, 0.34, 48, 1, true, Math.PI * 0.65, Math.PI * 0.7);
    const cylMat = titleMat;
    const band = new THREE.Mesh(cylGeo, cylMat);
    band.position.set(0, 1.18, -0.26);
    band.rotation.y = Math.PI; // Facing camera front

    // Metallic bevel crown ring
    const haloRingGeo = new THREE.TorusGeometry(0.9, 0.018, 12, 64);
    haloRingGeo.rotateX(Math.PI / 2);
    const haloRingMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      metalness: 0.96,
      roughness: 0.14,
      envMapIntensity: 1.7,
    });
    const haloRing = new THREE.Mesh(haloRingGeo, haloRingMat);
    haloRing.position.set(0, 0.99, -0.24);

    const accentRingGeo = new THREE.TorusGeometry(0.99, 0.011, 8, 64);
    accentRingGeo.rotateX(Math.PI / 2);
    const accentRingMat = new THREE.MeshStandardMaterial({
      color: accentColorHex,
      emissive: accentColorHex,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    const accentRing = new THREE.Mesh(accentRingGeo, accentRingMat);
    accentRing.position.set(0, 1.01, -0.24);

    group.add(haloRing, accentRing, band);
    disposables.push(cylGeo, haloRingGeo, haloRingMat, accentRingGeo, accentRingMat);

    return {
      group,
      update: (elapsed: number) => {
        group.rotation.y = Math.sin(elapsed * 0.85) * 0.28;
        haloRing.rotation.z = Math.sin(elapsed * 0.5) * 0.05;
        accentRing.rotation.y = elapsed * 0.45;
      },
      dispose: () => disposables.forEach((d) => d.dispose()),
    };
  } else {
    // Bold crest nameplate behind head/shoulders + stepped chrome frame
    const planeGeo = new THREE.PlaneGeometry(1.9, 0.48);
    const backSlabGeo = new THREE.BoxGeometry(1.98, 0.52, 0.04);
    const backSlabMat = new THREE.MeshPhysicalMaterial({
      color: '#0f172a',
      metalness: 0.9,
      roughness: 0.22,
      clearcoat: 0.9,
    });
    const textMesh = new THREE.Mesh(planeGeo, titleMat);
    textMesh.position.set(0, 0, 0.028);
    const slabMesh = new THREE.Mesh(backSlabGeo, backSlabMat);

    const crestGroup = new THREE.Group();
    crestGroup.add(slabMesh, textMesh);
    crestGroup.position.set(0, 0.84, -0.92);

    const ringGeo = new THREE.TorusGeometry(0.95, 0.016, 10, 64);
    const ringMat = new THREE.MeshStandardMaterial({
      color: accentColorHex,
      emissive: accentColorHex,
      emissiveIntensity: 1.25,
      roughness: 0.2,
    });
    const backRing = new THREE.Mesh(ringGeo, ringMat);
    backRing.position.set(0, 0.45, -1.08);

    group.add(backRing, crestGroup);
    disposables.push(planeGeo, backSlabGeo, backSlabMat, ringGeo, ringMat);

    return {
      group,
      update: (elapsed: number) => {
        crestGroup.position.y = 0.84 + Math.sin(elapsed * 1.4) * 0.04;
        crestGroup.rotation.y = Math.sin(elapsed * 0.7) * 0.14;
        backRing.rotation.z = elapsed * 0.35;
      },
      dispose: () => disposables.forEach((d) => d.dispose()),
    };
  }
}

/**
 * Applies one-tap instant shader look (Original Figurine / Dark Metallic Chrome / Hologram Scanline / Fresnel Glass Rim)
 * to a layer MeshStandardMaterial / MeshPhysicalMaterial.
 */
export function applyInstantShaderMode(
  mat: THREE.MeshPhysicalMaterial,
  mode: ShaderPresetId,
  accentHex = '#00f2ff'
): void {
  if (mode === 'chrome') {
    mat.color.set('#cbd5e1');
    mat.metalness = 0.94;
    mat.roughness = 0.14;
    mat.clearcoat = 1.0;
    mat.emissive.set('#020617');
    mat.emissiveIntensity = 0.2;
    mat.transparent = false;
    mat.opacity = 1.0;
    mat.envMapIntensity = 2.0;
  } else if (mode === 'hologram') {
    mat.color.set(accentHex);
    mat.metalness = 0.25;
    mat.roughness = 0.35;
    mat.clearcoat = 0.2;
    mat.emissive.set('#00f2ff');
    mat.emissiveIntensity = 0.72;
    mat.transparent = true;
    mat.opacity = 0.86;
    mat.envMapIntensity = 1.2;
  } else if (mode === 'fresnel') {
    mat.color.set('#e2e8f0');
    mat.metalness = 0.75;
    mat.roughness = 0.06;
    mat.clearcoat = 1.0;
    mat.clearcoatRoughness = 0.04;
    mat.emissive.set('#ff0055');
    mat.emissiveIntensity = 0.28;
    mat.transparent = true;
    mat.opacity = 0.92;
    mat.envMapIntensity = 2.2;
  } else {
    // Original figurine look
    mat.color.set('#ffffff');
    mat.metalness = 0.12;
    mat.roughness = 0.36;
    mat.clearcoat = 0.35;
    mat.emissive.set('#000000');
    mat.emissiveIntensity = 0;
    mat.transparent = false;
    mat.opacity = 1.0;
    mat.envMapIntensity = 1.1;
  }
  mat.needsUpdate = true;
}
