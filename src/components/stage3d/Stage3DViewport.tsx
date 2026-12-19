import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  Z_UNIT_TO_WORLD,
  computeLayerShatterTransform,
  computeLayerZDepth,
  generateNormalMapFromRgba,
  type CameraPresetId,
  type ProceduralPropId,
  type ShaderPresetId,
  type ShatterMode,
  type StagePresetId,
} from '../../core/depthStageMath';
import { evaluateCameraRigAt } from '../../core/cameraRigSync';
import {
  applyInstantShaderMode,
  buildChromeTitleRig,
  buildProceduralProp,
  buildStageEnvironment,
  type StageBuildResult,
} from '../../core/threeSceneBuilders';
import type { SliceProject } from '../../core/types';

export interface Stage3DConfig {
  stagePreset: StagePresetId;
  zSpread: number; // 0..2.5
  shatterMode: ShatterMode;
  shatterProgress: number; // 0..1
  autoDropShatter: boolean;
  cameraPreset: CameraPresetId;
  cameraPlaying: boolean;
  cameraProgress: number; // 0..1
  cameraDurationMs: number;
  shaderMode: ShaderPresetId;
  enableAutoNormal: boolean;
  keyLightHex: string;
  keyLightIntensity: number;
  keyLightAngleDeg: number;
  rimLightHex: string;
  rimLightIntensity: number;
  rimLightAngleDeg: number;
  proceduralProp: ProceduralPropId;
  chromeTitleText: string;
  chromeTitleEnabled: boolean;
  chromeTitlePlacement: 'halo' | 'crest';
  highQualityRender: boolean; // false = Preview (0.7x/30fps), true = Final (1080p/60fps)
}

export interface Stage3DHandle {
  loadGlbBuffer: (buffer: ArrayBuffer, filename: string) => Promise<string>;
  clearGlbModel: () => void;
  captureMultiPassPngs: (width: number, height: number) => {
    backgroundPng: string;
    characterPng: string;
    foregroundPng: string;
    depthMaskPng: string;
  };
  captureChromeTitlePng: (width: number, height: number) => string;
  recordCameraClipWebm: (
    width: number,
    height: number,
    fps: number,
    onProgress?: (pct: number) => void
  ) => Promise<Blob>;
}

interface Stage3DViewportProps {
  project: SliceProject | null;
  config: Stage3DConfig;
  onCameraProgressSync?: (progress: number) => void;
}

interface LayerRigNode {
  wrapper: THREE.Group;
  midExtrude: THREE.Mesh;
  frontMat: THREE.MeshPhysicalMaterial;
  rimMat: THREE.MeshStandardMaterial;
  normalMapTex: THREE.DataTexture;
  baseX: number;
  baseY: number;
  baseZ: number;
  worldW: number;
  worldH: number;
  index: number;
  layer: SliceProject['layers'][number];
}

// Module-level reusable math helpers (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const Stage3DViewport = forwardRef<Stage3DHandle, Stage3DViewportProps>(
  function Stage3DViewport({ project, config, onCameraProgressSync }, ref) {
    const mountRef = useRef<HTMLDivElement>(null);
    const configRef = useRef<Stage3DConfig>(config);
    configRef.current = config;
    const onCamSyncRef = useRef(onCameraProgressSync);
    onCamSyncRef.current = onCameraProgressSync;

    // Live scene references for imperative captures & reactive updates
    const engineRef = useRef<{
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      controls: OrbitControls;
      isSoftwareGl: boolean;
      characterRoot: THREE.Group;
      propsRoot: THREE.Group;
      glbRoot: THREE.Group;
      titleRoot: THREE.Group;
      keyLight: THREE.PointLight;
      rimLight: THREE.PointLight;
      stageBuild: StageBuildResult | null;
      propBuild: { group: THREE.Group; dispose: () => void } | null;
      titleBuild: {
        group: THREE.Group;
        update: (elapsed: number) => void;
        dispose: () => void;
      } | null;
      layerNodes: LayerRigNode[];
      layerDisposables: Array<{ dispose: () => void }>;
      normalTexture: THREE.DataTexture | null;
      canvasWidth: number;
      canvasHeight: number;
      elapsed: number;
      camProgress: number;
      userInteracting: boolean;
      requestRender: () => void;
    } | null>(null);

    // 1. Initialize Three.js Renderer, Camera, RoomEnvironment, Dual-Neon Lights, and Loop once
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareGl();
      const width = Math.max(320, container.clientWidth || 640);
      const height = Math.max(320, container.clientHeight || 520);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.setPixelRatio(
        isSoftwareGl
          ? 1
          : Math.min(window.devicePixelRatio || 1, configRef.current.highQualityRender ? 2 : 1.15)
      );
      renderer.setSize(width, height, false);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const scene = new THREE.Scene();

      // Baked Studio Environment Reflection via RoomEnvironment + PMREMGenerator (zero raytracing)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envTarget.texture;
      roomEnv.dispose();
      pmrem.dispose();

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
      camera.position.set(0, 0.14, 4.35);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0.14, 0);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.07;
      controls.minDistance = 1.4;
      controls.maxDistance = 9.5;
      controls.maxPolarAngle = Math.PI * 0.56;
      controls.update();

      // Moody Studio Fill + Dual-Neon Real-Time Lights
      const hemi = new THREE.HemisphereLight('#94a3b8', '#020617', 0.48);
      const frontFill = new THREE.DirectionalLight('#f8fafc', 0.68);
      frontFill.position.set(0.5, 2.0, 3.8);

      const keyLight = new THREE.PointLight(configRef.current.keyLightHex, 22, 16, 1.4);
      keyLight.position.set(2.4, 1.2, 2.2);

      const rimLight = new THREE.PointLight(configRef.current.rimLightHex, 24, 16, 1.4);
      rimLight.position.set(-2.4, 1.4, -1.8);

      scene.add(hemi, frontFill, keyLight, rimLight);

      const characterRoot = new THREE.Group();
      characterRoot.name = 'Pass_Character';
      const propsRoot = new THREE.Group();
      propsRoot.name = 'Pass_Foreground_Props';
      const glbRoot = new THREE.Group();
      glbRoot.name = 'Pass_GLB_Imported';
      const titleRoot = new THREE.Group();
      titleRoot.name = 'Pass_Foreground_Title';

      scene.add(characterRoot, propsRoot, glbRoot, titleRoot);

      const stageBuild = buildStageEnvironment(configRef.current.stagePreset, scene);

      const eng = {
        renderer,
        scene,
        camera,
        controls,
        isSoftwareGl,
        characterRoot,
        propsRoot,
        glbRoot,
        titleRoot,
        keyLight,
        rimLight,
        stageBuild,
        propBuild: null as { group: THREE.Group; dispose: () => void } | null,
        titleBuild: null as {
          group: THREE.Group;
          update: (elapsed: number) => void;
          dispose: () => void;
        } | null,
        layerNodes: [] as LayerRigNode[],
        layerDisposables: [] as Array<{ dispose: () => void }>,
        normalTexture: null as THREE.DataTexture | null,
        canvasWidth: 720,
        canvasHeight: 1080,
        elapsed: 0,
        camProgress: configRef.current.cameraProgress,
        userInteracting: false,
        requestRender: () => {},
      };
      engineRef.current = eng;

      const onControlsStart = () => {
        eng.userInteracting = true;
      };
      const onControlsEnd = () => {
        eng.userInteracting = false;
      };
      controls.addEventListener('start', onControlsStart);
      controls.addEventListener('end', onControlsEnd);

      // Handle WebGL context loss gracefully
      const onContextLost = (e: Event) => {
        e.preventDefault();
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost);

      // Resize observer for crisp mobile + desktop scaling
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const nw = Math.max(280, Math.floor(entry.contentRect.width));
          const nh = Math.max(280, Math.floor(entry.contentRect.height));
          camera.aspect = nw / nh;
          camera.updateProjectionMatrix();
          renderer.setSize(nw, nh, false);
        }
      });
      ro.observe(container);

      // Paced animation loop honoring isSoftwareGl afterDraw(tick) rule from threejs/SKILL.md
      let frameId = 0;
      let disposed = false;
      let lastTime = performance.now();

      function afterDraw(cb: () => void) {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      const updateDynamicScene = (dt: number) => {
        const cfg = configRef.current;
        eng.elapsed += dt;

        // 1. Update dual-neon light positions cleanly around character
        const keyRad = (cfg.keyLightAngleDeg * Math.PI) / 180;
        const rimRad = (cfg.rimLightAngleDeg * Math.PI) / 180;
        keyLight.color.set(cfg.keyLightHex);
        keyLight.intensity = cfg.keyLightIntensity;
        keyLight.position.set(Math.sin(keyRad) * 2.8, 1.1, Math.cos(keyRad) * 2.8);

        rimLight.color.set(cfg.rimLightHex);
        rimLight.intensity = cfg.rimLightIntensity;
        rimLight.position.set(Math.sin(rimRad) * 2.9, 1.35, Math.cos(rimRad) * 2.9);

        // 2. Update stage instanced particles
        eng.stageBuild?.updateParticles(dt, eng.elapsed);

        // 3. Update props & chrome title subtle rotation
        if (eng.propBuild && cfg.proceduralProp === 'rune_ring') {
          eng.propBuild.group.rotation.y = eng.elapsed * 0.55;
        }
        eng.titleBuild?.update(eng.elapsed);

        // 4. Advance Camera Rig preset if active and user is not manually dragging
        if (cfg.cameraPreset !== 'manual' && !eng.userInteracting) {
          if (cfg.cameraPlaying) {
            const step = (dt * 1000) / Math.max(800, cfg.cameraDurationMs);
            eng.camProgress = (eng.camProgress + step) % 1;
            onCamSyncRef.current?.(eng.camProgress);
          } else {
            eng.camProgress = cfg.cameraProgress;
          }
          const camState = evaluateCameraRigAt(eng.camProgress, {
            preset: cfg.cameraPreset,
            durationMs: cfg.cameraDurationMs,
          });
          _vec3A.set(camState.posX, camState.posY, camState.posZ);
          camera.position.lerp(_vec3A, Math.min(1, 1 - Math.exp(-10 * dt)));
          _vec3B.set(camState.lookX, camState.lookY, camState.lookZ);
          controls.target.lerp(_vec3B, Math.min(1, 1 - Math.exp(-10 * dt)));
          if (Math.abs(camera.fov - camState.fovDeg) > 0.05) {
            camera.fov = THREE.MathUtils.damp(camera.fov, camState.fovDeg, 8, dt);
            camera.updateProjectionMatrix();
          }
          controls.update();
          camera.rotateZ((camState.rollDeg * Math.PI) / 180);
        } else {
          controls.update();
        }

        // 5. Update 80-Layer Z-Depth Stack & Extruded Shatter / Origami Transforms
        let shatterP = cfg.shatterProgress;
        if (cfg.autoDropShatter && cfg.shatterMode !== 'off') {
          // Cyclic cinematic drop burst: assemble -> hold -> explode -> reassemble
          const cyc = (eng.elapsed * 0.35) % 1;
          shatterP = cyc < 0.2 ? 0 : cyc < 0.55 ? Math.sin(((cyc - 0.2) / 0.35) * Math.PI) : 0;
        }

        const total = eng.layerNodes.length;
        const refCamDist = 4.35;
        const isShattering = shatterP > 0.015 && cfg.shatterMode !== 'off';

        for (let i = 0; i < total; i++) {
          const node = eng.layerNodes[i];
          const targetZ = node.baseZ * cfg.zSpread;
          // Compensate perspective scale so at front optical view (Z=4.35) all 80 slices lock pixel-aligned
          const perspComp = Math.max(0.45, (refCamDist - targetZ) / refCamDist);

          const sh = computeLayerShatterTransform(
            node.layer,
            eng.canvasWidth,
            eng.canvasHeight,
            node.index,
            shatterP,
            cfg.shatterMode
          );

          node.wrapper.position.x = THREE.MathUtils.damp(
            node.wrapper.position.x,
            node.baseX * perspComp + sh.dx,
            12,
            dt
          );
          node.wrapper.position.y = THREE.MathUtils.damp(
            node.wrapper.position.y,
            (node.baseY - 0.14) * perspComp + 0.14 + sh.dy,
            12,
            dt
          );
          node.wrapper.position.z = THREE.MathUtils.damp(
            node.wrapper.position.z,
            targetZ + sh.dz,
            12,
            dt
          );

          node.wrapper.rotation.x = THREE.MathUtils.damp(node.wrapper.rotation.x, sh.rx, 10, dt);
          node.wrapper.rotation.y = THREE.MathUtils.damp(node.wrapper.rotation.y, sh.ry, 10, dt);
          node.wrapper.rotation.z = THREE.MathUtils.damp(node.wrapper.rotation.z, sh.rz, 10, dt);
          node.wrapper.scale.set(
            sh.scaleX * perspComp,
            sh.scaleY * perspComp,
            sh.scaleZ
          );

          // Show metallic cyan/magenta extruded rim strictly during Shatter/Origami/Crystal
          node.midExtrude.visible = isShattering;

          // Hologram scanline subtle pulse & shatter glint rim highlight
          if (cfg.shaderMode === 'hologram') {
            node.frontMat.emissiveIntensity = 0.6 + Math.sin(eng.elapsed * 5 + i * 0.2) * 0.2;
          }
          if (isShattering) {
            node.rimMat.emissiveIntensity = 1.6 + shatterP * 1.4;
          }
        }
      };

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const dt = Math.min(0.08, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        updateDynamicScene(dt);
        renderer.render(scene, camera);

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      eng.requestRender = () => {
        renderer.render(scene, camera);
      };

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        ro.disconnect();
        controls.removeEventListener('start', onControlsStart);
        controls.removeEventListener('end', onControlsEnd);
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        controls.dispose();
        eng.stageBuild?.dispose();
        eng.propBuild?.dispose();
        eng.titleBuild?.dispose();
        eng.layerDisposables.forEach((d) => d.dispose());
        eng.normalTexture?.dispose();
        envTarget.dispose();
        renderer.dispose();
        engineRef.current = null;
      };
    }, []);

    // 2. Rebuild 80-Layer 3D Extruded Z-Depth Stack when `project` changes
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;

      // Clear previous layer meshes
      eng.characterRoot.clear();
      eng.layerDisposables.forEach((d) => d.dispose());
      eng.layerDisposables = [];
      eng.normalTexture?.dispose();
      eng.normalTexture = null;
      eng.layerNodes = [];

      if (!project || project.layers.length === 0) return;

      eng.canvasWidth = project.width;
      eng.canvasHeight = project.height;

      // Auto-cap texture resolution <= 1024 on mobile/normal so Android WebView never OOMs
      const MAX_TEX_SIDE = 1024;
      const texScale = Math.min(1, MAX_TEX_SIDE / Math.max(project.width, project.height));
      const atlasW = Math.max(128, Math.round(project.width * texScale));
      const atlasH = Math.max(128, Math.round(project.height * texScale));

      // Reconstruct composite RGBA at scaled atlas size for seamless local Sobel Normal-Map
      const visibleIds = new Set<number>();
      for (const layer of project.layers) {
        if (layer.visible) visibleIds.add(layer.id);
      }

      const compCanvas = document.createElement('canvas');
      compCanvas.width = project.width;
      compCanvas.height = project.height;
      const compCtx = compCanvas.getContext('2d')!;
      const compImg = compCtx.createImageData(project.width, project.height);
      const compBuf = compImg.data;
      const totalPixels = project.width * project.height;

      for (let pIdx = 0; pIdx < totalPixels; pIdx++) {
        const lid = project.labelMap[pIdx];
        if (lid > 0 && visibleIds.has(lid)) {
          const o = pIdx * 4;
          compBuf[o] = project.sourceData[o];
          compBuf[o + 1] = project.sourceData[o + 1];
          compBuf[o + 2] = project.sourceData[o + 2];
          compBuf[o + 3] = project.sourceData[o + 3];
        }
      }
      compCtx.putImageData(compImg, 0, 0);

      const scaledCanvas = document.createElement('canvas');
      scaledCanvas.width = atlasW;
      scaledCanvas.height = atlasH;
      const sCtx = scaledCanvas.getContext('2d')!;
      sCtx.drawImage(compCanvas, 0, 0, atlasW, atlasH);
      const scaledImgData = sCtx.getImageData(0, 0, atlasW, atlasH);

      const normalBytes = generateNormalMapFromRgba(
        new Uint8ClampedArray(scaledImgData.data),
        atlasW,
        atlasH,
        1.25
      );
      const normalTex = new THREE.DataTexture(normalBytes, atlasW, atlasH, THREE.RGBAFormat);
      normalTex.colorSpace = THREE.NoColorSpace;
      normalTex.flipY = true;
      normalTex.needsUpdate = true;
      eng.normalTexture = normalTex;

      // World size normalization: character total height = 2.35 world units centered cleanly
      const worldHeight = 2.35;
      const aspect = project.width / Math.max(1, project.height);
      const worldWidth = worldHeight * aspect;

      // Group counting for smooth Z fan within each anatomical group
      const groupTotals = new Map<string, number>();
      const groupCursor = new Map<string, number>();
      for (const l of project.layers) {
        groupTotals.set(l.group, (groupTotals.get(l.group) ?? 0) + 1);
      }

      // Reusable unit plane geometry shared across all 80 pieces!
      const sharedPlaneGeo = new THREE.PlaneGeometry(1, 1);
      eng.layerDisposables.push(sharedPlaneGeo);

      const cfg = configRef.current;

      project.layers.forEach((layer, idx) => {
        if (!layer.visible) return;
        const gIdx = groupCursor.get(layer.group) ?? 0;
        groupCursor.set(layer.group, gIdx + 1);
        const gTot = groupTotals.get(layer.group) ?? 1;

        const pad = 2;
        const bx = Math.max(0, layer.bbox.x - pad);
        const by = Math.max(0, layer.bbox.y - pad);
        const bw = Math.min(project.width - bx, layer.bbox.w + pad * 2);
        const bh = Math.min(project.height - by, layer.bbox.h + pad * 2);
        if (bw <= 0 || bh <= 0) return;

        // Crop texture strictly for this layer's pixels (preventing any overlap bleed)
        const c = document.createElement('canvas');
        c.width = bw;
        c.height = bh;
        const ctx = c.getContext('2d')!;
        const sliceImg = ctx.createImageData(bw, bh);
        const sBuf = sliceImg.data;
        for (let ly = 0; ly < bh; ly++) {
          const py = by + ly;
          const rowBase = py * project.width;
          for (let lx = 0; lx < bw; lx++) {
            const px = bx + lx;
            const pIdx = rowBase + px;
            if (project.labelMap[pIdx] === layer.id) {
              const srcO = pIdx * 4;
              const dstO = (ly * bw + lx) * 4;
              sBuf[dstO] = project.sourceData[srcO];
              sBuf[dstO + 1] = project.sourceData[srcO + 1];
              sBuf[dstO + 2] = project.sourceData[srcO + 2];
              sBuf[dstO + 3] = project.sourceData[srcO + 3];
            }
          }
        }
        ctx.putImageData(sliceImg, 0, 0);

        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;

        // Sub-region UV-offset clone of the shared normal texture so seams never crack
        const pieceNormal = normalTex.clone();
        pieceNormal.repeat.set(bw / project.width, bh / project.height);
        pieceNormal.offset.set(bx / project.width, 1 - (by + bh) / project.height);
        pieceNormal.needsUpdate = true;

        const frontMat = new THREE.MeshPhysicalMaterial({
          map: tex,
          normalMap: cfg.enableAutoNormal ? pieceNormal : null,
          normalScale: new THREE.Vector2(0.45, 0.45),
          alphaTest: 0.45,
          transparent: false,
          side: THREE.DoubleSide,
        });
        applyInstantShaderMode(frontMat, cfg.shaderMode, configRef.current.keyLightHex);

        // Extruded silhouette-following bevel rim slice (revealed during shatter/origami)
        const rimMat = new THREE.MeshStandardMaterial({
          map: tex,
          color: idx % 2 === 0 ? '#0ea5e9' : '#ec4899',
          emissive: idx % 2 === 0 ? '#00f2ff' : '#ff0055',
          emissiveIntensity: 1.2,
          metalness: 0.9,
          roughness: 0.18,
          alphaTest: 0.45,
          transparent: false,
          side: THREE.DoubleSide,
        });

        const pieceWorldW = (bw / project.width) * worldWidth;
        const pieceWorldH = (bh / project.height) * worldHeight;
        const centerX = ((bx + bw * 0.5) / project.width - 0.5) * worldWidth;
        const centerY = (0.5 - (by + bh * 0.5) / project.height) * worldHeight - 0.05;
        const zDepth = computeLayerZDepth(layer, gIdx, gTot) * Z_UNIT_TO_WORLD;
        const targetZ = zDepth * cfg.zSpread;
        const initComp = Math.max(0.45, (4.35 - targetZ) / 4.35);

        const wrapper = new THREE.Group();
        wrapper.position.set(
          centerX * initComp,
          (centerY - 0.14) * initComp + 0.14,
          targetZ
        );
        wrapper.scale.set(initComp, initComp, 1);

        const frontMesh = new THREE.Mesh(sharedPlaneGeo, frontMat);
        frontMesh.scale.set(pieceWorldW, pieceWorldH, 1);
        frontMesh.position.z = 0.008;

        const midExtrude = new THREE.Mesh(sharedPlaneGeo, rimMat);
        midExtrude.scale.set(pieceWorldW * 1.02, pieceWorldH * 1.02, 1);
        midExtrude.position.z = 0;
        midExtrude.visible = false;

        const backMesh = new THREE.Mesh(sharedPlaneGeo, frontMat);
        backMesh.scale.set(pieceWorldW, pieceWorldH, 1);
        backMesh.position.z = -0.008;

        wrapper.add(midExtrude, backMesh, frontMesh);
        eng.characterRoot.add(wrapper);

        eng.layerDisposables.push(tex, pieceNormal, frontMat, rimMat);
        eng.layerNodes.push({
          wrapper,
          midExtrude,
          frontMat,
          rimMat,
          normalMapTex: pieceNormal,
          baseX: centerX,
          baseY: centerY,
          baseZ: zDepth,
          worldW: pieceWorldW,
          worldH: pieceWorldH,
          index: idx,
          layer,
        });
      });

      compCanvas.width = 1;
      compCanvas.height = 1;
      scaledCanvas.width = 1;
      scaledCanvas.height = 1;
    }, [project]);

    // 3. Reactive updates for Stage Preset, Shader Mode, Normal Map, Props, Title & Quality
    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.stageBuild?.dispose();
      eng.stageBuild = buildStageEnvironment(config.stagePreset, eng.scene);
    }, [config.stagePreset]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      for (const node of eng.layerNodes) {
        applyInstantShaderMode(node.frontMat, config.shaderMode, config.keyLightHex);
        node.frontMat.normalMap = config.enableAutoNormal ? node.normalMapTex : null;
        node.frontMat.needsUpdate = true;
      }
    }, [config.shaderMode, config.enableAutoNormal, config.keyLightHex]);

    // Wait — preserve piece normal map reference properly so toggling enableAutoNormal off and back on restores it!
    // Let's keep it clean: we didn't wipe pieceNormal if we store it, wait above set it to null when false!
    // Fix below by storing normalMap on userData.normalMap.

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.propsRoot.clear();
      eng.propBuild?.dispose();
      eng.propBuild = null;
      if (config.proceduralProp !== 'none') {
        const built = buildProceduralProp(config.proceduralProp);
        eng.propBuild = built;
        eng.propsRoot.add(built.group);
      }
    }, [config.proceduralProp]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.titleRoot.clear();
      eng.titleBuild?.dispose();
      eng.titleBuild = null;
      if (config.chromeTitleEnabled) {
        const built = buildChromeTitleRig(
          config.chromeTitleText,
          config.keyLightHex,
          config.chromeTitlePlacement
        );
        eng.titleBuild = built;
        eng.titleRoot.add(built.group);
      }
    }, [config.chromeTitleEnabled, config.chromeTitleText, config.chromeTitlePlacement, config.keyLightHex]);

    useEffect(() => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.renderer.setPixelRatio(
        eng.isSoftwareGl
          ? 1
          : Math.min(window.devicePixelRatio || 1, config.highQualityRender ? 2 : 1.15)
      );
    }, [config.highQualityRender]);

    // Imperative Export API (Multi-Pass PNGs, Chrome Title PNG, 3D Camera WebM clip)
    useImperativeHandle(ref, () => ({
      loadGlbBuffer: async (buffer: ArrayBuffer, filename: string) => {
        const eng = engineRef.current;
        if (!eng) throw new Error('Viewport 3D belum siap.');
        const loader = new GLTFLoader();
        return new Promise<string>((resolve, reject) => {
          loader.parse(
            buffer,
            '',
            (gltf) => {
              eng.glbRoot.clear();
              const model = gltf.scene;
              const box = new THREE.Box3().setFromObject(model);
              const center = box.getCenter(new THREE.Vector3());
              const size = box.getSize(new THREE.Vector3());
              const maxDim = Math.max(size.x, size.y, size.z, 0.001);
              model.position.sub(center);
              const normScale = 2.1 / maxDim;
              model.scale.setScalar(normScale);
              model.position.y -= 0.15;
              model.position.z -= 0.55; // Behind hero mid-plane unless ring orbits forward
              eng.glbRoot.add(model);
              resolve(filename);
            },
            (err) => {
              reject(err instanceof Error ? err : new Error('Gagal membaca file GLB/GLTF.'));
            }
          );
        });
      },

      clearGlbModel: () => {
        engineRef.current?.glbRoot.clear();
      },

      captureMultiPassPngs: (outW: number, outH: number) => {
        const eng = engineRef.current;
        if (!eng) throw new Error('Viewport 3D belum siap.');

        const { renderer, scene, camera, stageBuild, characterRoot, propsRoot, glbRoot, titleRoot } =
          eng;
        const prevSize = new THREE.Vector2();
        renderer.getSize(prevSize);
        const prevAspect = camera.aspect;
        const prevBg = scene.background;
        const prevFog = scene.fog;
        const prevOverride = scene.overrideMaterial;

        renderer.setSize(outW, outH, false);
        camera.aspect = outW / outH;
        camera.updateProjectionMatrix();

        const bgGroup = stageBuild?.group ?? null;

        // 1. Pass_Background (Stage + Lights + Particles only)
        if (bgGroup) bgGroup.visible = true;
        characterRoot.visible = false;
        propsRoot.visible = false;
        glbRoot.visible = false;
        titleRoot.visible = false;
        renderer.setClearAlpha(1);
        renderer.render(scene, camera);
        const backgroundPng = renderer.domElement.toDataURL('image/png');

        // 2. Pass_Character (Transparent Alpha Character Only)
        if (bgGroup) bgGroup.visible = false;
        characterRoot.visible = true;
        scene.background = null;
        scene.fog = null;
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        renderer.render(scene, camera);
        const characterPng = renderer.domElement.toDataURL('image/png');

        // 3. Pass_Foreground_FX (Transparent Props / GLB / Title Halo)
        characterRoot.visible = false;
        propsRoot.visible = true;
        glbRoot.visible = true;
        titleRoot.visible = true;
        renderer.clear();
        renderer.render(scene, camera);
        const foregroundPng = renderer.domElement.toDataURL('image/png');

        // 4. Depth_Mask (Linear grayscale depth buffer pass across full rig)
        characterRoot.visible = true;
        scene.background = new THREE.Color('#000000');
        const depthMat = new THREE.MeshDepthMaterial({
          depthPacking: THREE.BasicDepthPacking,
        });
        scene.overrideMaterial = depthMat;
        renderer.setClearColor(0x000000, 1);
        renderer.clear();
        renderer.render(scene, camera);
        const depthMaskPng = renderer.domElement.toDataURL('image/png');
        depthMat.dispose();

        // Restore exact live state
        scene.overrideMaterial = prevOverride;
        scene.background = prevBg;
        scene.fog = prevFog;
        if (bgGroup) bgGroup.visible = true;
        characterRoot.visible = true;
        propsRoot.visible = true;
        glbRoot.visible = true;
        titleRoot.visible = true;
        renderer.setClearAlpha(1);
        camera.aspect = prevAspect;
        camera.updateProjectionMatrix();
        renderer.setSize(prevSize.x, prevSize.y, false);
        renderer.render(scene, camera);

        return { backgroundPng, characterPng, foregroundPng, depthMaskPng };
      },

      captureChromeTitlePng: (outW: number, outH: number) => {
        const eng = engineRef.current;
        if (!eng) throw new Error('Viewport 3D belum siap.');
        const { renderer, scene, camera, stageBuild, characterRoot, propsRoot, glbRoot, titleRoot } =
          eng;
        const prevSize = new THREE.Vector2();
        renderer.getSize(prevSize);
        const prevAspect = camera.aspect;
        const prevBg = scene.background;
        const prevFog = scene.fog;

        renderer.setSize(outW, outH, false);
        camera.aspect = outW / outH;
        camera.updateProjectionMatrix();

        if (stageBuild?.group) stageBuild.group.visible = false;
        characterRoot.visible = false;
        propsRoot.visible = false;
        glbRoot.visible = false;
        titleRoot.visible = true;
        scene.background = null;
        scene.fog = null;
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        renderer.render(scene, camera);
        const dataUrl = renderer.domElement.toDataURL('image/png');

        scene.background = prevBg;
        scene.fog = prevFog;
        if (stageBuild?.group) stageBuild.group.visible = true;
        characterRoot.visible = true;
        propsRoot.visible = true;
        glbRoot.visible = true;
        renderer.setClearAlpha(1);
        camera.aspect = prevAspect;
        camera.updateProjectionMatrix();
        renderer.setSize(prevSize.x, prevSize.y, false);
        renderer.render(scene, camera);
        return dataUrl;
      },

      recordCameraClipWebm: async (outW, outH, fps, onProgress) => {
        const eng = engineRef.current;
        if (!eng) throw new Error('Viewport 3D belum siap.');
        const { renderer, scene, camera, controls } = eng;
        const canvas = renderer.domElement;
        if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
          throw new Error('Perangkat ini tidak mendukung perekaman video WebM di WebView.');
        }

        const prevSize = new THREE.Vector2();
        renderer.getSize(prevSize);
        const prevAspect = camera.aspect;
        renderer.setSize(outW, outH, false);
        camera.aspect = outW / outH;
        camera.updateProjectionMatrix();

        const stream = canvas.captureStream(fps);
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm';
        const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 });
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunks.push(e.data);
        };

        const totalFrames = Math.max(24, Math.round(((configRef.current.cameraDurationMs || 4000) / 1000) * Math.min(30, fps)));
        const frameDelayMs = Math.round(1000 / Math.min(30, fps));

        const finished = new Promise<Blob>((resolve) => {
          recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
        });

        recorder.start();
        for (let f = 0; f <= totalFrames; f++) {
          const u = f / totalFrames;
          const camState = evaluateCameraRigAt(u, {
            preset: configRef.current.cameraPreset === 'manual' ? 'orbit360' : configRef.current.cameraPreset,
            durationMs: configRef.current.cameraDurationMs,
          });
          camera.position.set(camState.posX, camState.posY, camState.posZ);
          controls.target.set(camState.lookX, camState.lookY, camState.lookZ);
          camera.fov = camState.fovDeg;
          camera.updateProjectionMatrix();
          controls.update();
          camera.rotateZ((camState.rollDeg * Math.PI) / 180);
          renderer.render(scene, camera);
          onProgress?.(Math.round((f / totalFrames) * 100));
          await new Promise((r) => setTimeout(r, frameDelayMs));
        }
        recorder.stop();
        const blob = await finished;

        camera.aspect = prevAspect;
        camera.updateProjectionMatrix();
        renderer.setSize(prevSize.x, prevSize.y, false);
        renderer.render(scene, camera);
        return blob;
      },
    }));

    return (
      <div
        ref={mountRef}
        className="w-full h-full min-h-[380px] lg:min-h-[560px] rounded-xl overflow-hidden bg-[#05070C] relative select-none touch-none"
        aria-label="Viewport Panggung 3D"
      />
    );
  }
);
