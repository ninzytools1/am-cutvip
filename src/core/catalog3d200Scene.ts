import * as THREE from 'three';

export interface CatalogModuleBuild {
  group: THREE.Group;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

/**
 * Helper to create a clean disposable tracker for procedural Three.js assemblies.
 */
function makeTracker() {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const dispose = () => {
    for (const d of disposables) d.dispose();
    disposables.length = 0;
  };
  return { track, dispose };
}

/**
 * Builds all selected architectural 3D props stacked inside one group.
 * Every prop uses lightweight PBR geometries with clear silhouette & material contrast.
 */
export function buildCatalogArchitectureAssembly(
  archIds: string[],
  accentHex: string,
  secondaryHex: string
): CatalogModuleBuild {
  const group = new THREE.Group();
  group.name = 'Catalog_Architecture';
  const { track, dispose } = makeTracker();
  const updaters: Array<(dt: number, elapsed: number) => void> = [];

  const accent = new THREE.Color(accentHex || '#00f2ff');
  const secondary = new THREE.Color(secondaryHex || '#ff0055');

  const darkMetal = track(
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      metalness: 0.85,
      roughness: 0.32,
      envMapIntensity: 1.35,
    })
  );
  const neonMatA = track(
    new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 1.55,
      metalness: 0.4,
      roughness: 0.2,
    })
  );
  const neonMatB = track(
    new THREE.MeshStandardMaterial({
      color: secondary,
      emissive: secondary,
      emissiveIntensity: 1.45,
      metalness: 0.4,
      roughness: 0.2,
    })
  );

  for (const id of archIds) {
    if (id === 'arch_hex_platform') {
      const g = new THREE.Group();
      const base = new THREE.Mesh(track(new THREE.CylinderGeometry(1.75, 1.9, 0.14, 6)), darkMetal);
      base.position.y = -1.28;
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(1.78, 0.028, 8, 6)), neonMatA);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = -1.21;
      g.add(base, rim);
      group.add(g);
    } else if (id === 'arch_holo_rings_triple') {
      const g = new THREE.Group();
      const r1 = new THREE.Mesh(track(new THREE.TorusGeometry(1.85, 0.018, 12, 72)), neonMatA);
      const r2 = new THREE.Mesh(track(new THREE.TorusGeometry(2.12, 0.014, 12, 72)), neonMatB);
      const r3 = new THREE.Mesh(track(new THREE.TorusGeometry(2.4, 0.012, 12, 72)), neonMatA);
      r1.rotation.set(0.45, 0.2, 0);
      r2.rotation.set(-0.6, 0.5, 0.2);
      r3.rotation.set(1.1, -0.3, 0.1);
      g.add(r1, r2, r3);
      group.add(g);
      updaters.push((_, t) => {
        r1.rotation.y = t * 0.55;
        r2.rotation.z = -t * 0.42;
        r3.rotation.x = 1.1 + Math.sin(t * 0.5) * 0.35;
      });
    } else if (id === 'arch_floating_monoliths') {
      const g = new THREE.Group();
      const geo = track(new THREE.BoxGeometry(0.28, 1.1, 0.22));
      const nodes: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        const m = new THREE.Mesh(geo, darkMetal);
        m.position.set(Math.cos(ang) * 2.65, -0.35 + (i % 3) * 0.48, Math.sin(ang) * 2.2 - 0.6);
        m.rotation.set(0.08 * i, ang, 0.05 * ((i % 2) ? 1 : -1));
        nodes.push(m);
        g.add(m);
      }
      group.add(g);
      updaters.push((_, t) => {
        nodes.forEach((m, i) => {
          m.position.y = -0.35 + (i % 3) * 0.48 + Math.sin(t * 1.1 + i * 1.3) * 0.14;
        });
      });
    } else if (id === 'arch_neon_arch_gate') {
      const g = new THREE.Group();
      const arch = new THREE.Mesh(track(new THREE.TorusGeometry(2.35, 0.075, 16, 64, Math.PI)), neonMatA);
      arch.position.set(0, -1.25, -1.65);
      const outer = new THREE.Mesh(track(new THREE.TorusGeometry(2.58, 0.04, 12, 64, Math.PI)), darkMetal);
      outer.position.set(0, -1.25, -1.72);
      g.add(outer, arch);
      group.add(g);
    } else if (id === 'arch_pillar_colonnade') {
      const g = new THREE.Group();
      const pGeo = track(new THREE.CylinderGeometry(0.14, 0.17, 4.4, 12));
      const ringGeo = track(new THREE.TorusGeometry(0.18, 0.02, 8, 20));
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const z = -1.6 - i * 1.75;
          const x = side * (2.6 + i * 0.35);
          const p = new THREE.Mesh(pGeo, darkMetal);
          p.position.set(x, 0.85, z);
          const c = new THREE.Mesh(ringGeo, i % 2 === 0 ? neonMatA : neonMatB);
          c.rotation.x = Math.PI / 2;
          c.position.set(x, 1.35, z);
          g.add(p, c);
        }
      }
      group.add(g);
    } else if (id === 'arch_floating_cubes') {
      const g = new THREE.Group();
      const geo = track(new THREE.BoxGeometry(0.18, 0.18, 0.18));
      const cubes: THREE.Mesh[] = [];
      for (let i = 0; i < 12; i++) {
        const m = new THREE.Mesh(geo, i % 2 === 0 ? neonMatA : neonMatB);
        cubes.push(m);
        g.add(m);
      }
      group.add(g);
      updaters.push((_, t) => {
        cubes.forEach((m, i) => {
          const a = t * 0.55 + (i / 12) * Math.PI * 2;
          const r = 1.9 + (i % 3) * 0.45;
          m.position.set(Math.cos(a) * r, -0.4 + Math.sin(t * 1.4 + i) * 0.75, Math.sin(a) * r - 0.3);
          m.rotation.set(t + i, t * 0.7, i);
        });
      });
    } else if (id === 'arch_octa_crystals') {
      const g = new THREE.Group();
      const geo = track(new THREE.OctahedronGeometry(0.42, 0));
      const left = new THREE.Mesh(geo, neonMatA);
      const right = new THREE.Mesh(geo, neonMatB);
      left.position.set(-1.95, 0.72, -0.55);
      right.position.set(1.95, 0.72, -0.55);
      left.scale.set(0.72, 1.35, 0.72);
      right.scale.set(0.72, 1.35, 0.72);
      g.add(left, right);
      group.add(g);
      updaters.push((_, t) => {
        left.rotation.y = t * 0.9;
        right.rotation.y = -t * 0.9;
        left.position.y = 0.72 + Math.sin(t * 1.8) * 0.15;
        right.position.y = 0.72 + Math.cos(t * 1.8) * 0.15;
      });
    } else if (id === 'arch_laser_beams_x') {
      const g = new THREE.Group();
      const beamGeo = track(new THREE.CylinderGeometry(0.015, 0.08, 7.5, 8));
      const bMatA = track(new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false }));
      const bMatB = track(new THREE.MeshBasicMaterial({ color: secondary, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false }));
      const beams: THREE.Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(beamGeo, i % 2 === 0 ? bMatA : bMatB);
        b.position.set((i < 2 ? -1 : 1) * 2.2, 0.6, -2.1 - (i % 2) * 0.8);
        b.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.62;
        beams.push(b);
        g.add(b);
      }
      group.add(g);
      updaters.push((_, t) => {
        beams.forEach((b, i) => {
          b.rotation.z = (i % 2 === 0 ? 1 : -1) * (0.55 + Math.sin(t * 1.4 + i) * 0.25);
        });
      });
    } else if (id === 'arch_step_pedestal') {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const r = 1.45 + i * 0.48;
        const cyl = new THREE.Mesh(track(new THREE.CylinderGeometry(r, r + 0.06, 0.1, 36)), darkMetal);
        cyl.position.y = -1.2 - i * 0.1;
        const ring = new THREE.Mesh(track(new THREE.TorusGeometry(r, 0.016, 8, 48)), i === 0 ? neonMatA : neonMatB);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -1.15 - i * 0.1;
        g.add(cyl, ring);
      }
      group.add(g);
    } else if (id === 'arch_star_icosa') {
      const ico = new THREE.Mesh(
        track(new THREE.IcosahedronGeometry(3.2, 1)),
        track(new THREE.MeshBasicMaterial({ color: accent, wireframe: true, transparent: true, opacity: 0.28 }))
      );
      group.add(ico);
      updaters.push((_, t) => {
        ico.rotation.set(t * 0.12, t * 0.22, 0);
      });
    } else if (id === 'arch_cyber_gate_frames') {
      const g = new THREE.Group();
      const mat = track(new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.65 }));
      for (let i = 0; i < 4; i++) {
        const s = 3.2 + i * 0.8;
        const edges = new THREE.LineSegments(
          track(new THREE.EdgesGeometry(track(new THREE.BoxGeometry(s, s * 0.68, 0.06)))),
          track(new THREE.LineBasicMaterial({ color: i % 2 === 0 ? accent : secondary, transparent: true, opacity: 0.72 }))
        );
        edges.position.set(0, 0.25, -1.6 - i * 1.65);
        g.add(edges);
      }
      void mat;
      group.add(g);
    } else if (id === 'arch_orbit_shards') {
      const g = new THREE.Group();
      const geo = track(new THREE.TetrahedronGeometry(0.16, 0));
      const shards: THREE.Mesh[] = [];
      for (let i = 0; i < 16; i++) {
        const s = new THREE.Mesh(geo, i % 2 === 0 ? neonMatA : neonMatB);
        s.scale.set(0.6, 1.8, 0.5);
        shards.push(s);
        g.add(s);
      }
      group.add(g);
      updaters.push((_, t) => {
        shards.forEach((s, i) => {
          const a = t * 1.15 + (i / 16) * Math.PI * 2;
          const r = 1.65 + (i % 4) * 0.24;
          s.position.set(Math.cos(a) * r, -0.5 + (i % 5) * 0.34, Math.sin(a) * r);
          s.rotation.set(t * 2 + i, a, 0.4);
        });
      });
    } else if (id === 'arch_data_towers') {
      const g = new THREE.Group();
      const specs = [
        [-3.9, 1.2, -4.2], [-2.8, 2.0, -4.9], [-1.7, 1.0, -5.2],
        [1.7, 1.4, -5.2], [2.8, 2.3, -4.9], [3.9, 1.6, -4.2],
      ];
      for (let i = 0; i < specs.length; i++) {
        const [x, h, z] = specs[i];
        const tMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, h * 2, 0.55)), darkMetal);
        tMesh.position.set(x, -1.35 + h, z);
        const strip = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, h * 2, 0.05)), i % 2 === 0 ? neonMatA : neonMatB);
        strip.position.set(x, -1.35 + h, z + 0.29);
        g.add(tMesh, strip);
      }
      group.add(g);
    } else if (id === 'arch_floating_discs') {
      const g = new THREE.Group();
      const geo = track(new THREE.CylinderGeometry(0.45, 0.45, 0.04, 24));
      const discs: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const m = new THREE.Mesh(geo, i % 2 === 0 ? darkMetal : neonMatA);
        m.position.set((i % 2 === 0 ? -1 : 1) * (1.7 + (i % 3) * 0.45), -0.6 + i * 0.36, -0.8 - (i % 2) * 0.6);
        m.rotation.z = 0.2 * (i % 2 === 0 ? 1 : -1);
        discs.push(m);
        g.add(m);
      }
      group.add(g);
      updaters.push((_, t) => {
        discs.forEach((d, i) => {
          d.rotation.y = t * (0.8 + i * 0.12);
          d.position.y = -0.6 + i * 0.36 + Math.sin(t * 1.3 + i) * 0.1;
        });
      });
    } else if (id === 'arch_helix_dna') {
      const g = new THREE.Group();
      const sphGeo = track(new THREE.SphereGeometry(0.065, 10, 10));
      for (let i = 0; i < 24; i++) {
        const y = -1.1 + i * 0.14;
        const a = i * 0.48;
        const s1 = new THREE.Mesh(sphGeo, neonMatA);
        const s2 = new THREE.Mesh(sphGeo, neonMatB);
        s1.position.set(Math.cos(a) * 1.75, y, Math.sin(a) * 1.75 - 0.5);
        s2.position.set(Math.cos(a + Math.PI) * 1.75, y, Math.sin(a + Math.PI) * 1.75 - 0.5);
        g.add(s1, s2);
      }
      group.add(g);
      updaters.push((_, t) => {
        g.rotation.y = t * 0.48;
      });
    } else if (id === 'arch_prism_array') {
      const g = new THREE.Group();
      const pGeo = track(new THREE.ConeGeometry(0.42, 1.4, 3));
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 1.35;
        const m = new THREE.Mesh(pGeo, i % 2 === 0 ? neonMatB : darkMetal);
        m.position.set(x, -0.62, -2.8 - Math.abs(i - 2) * 0.45);
        g.add(m);
      }
      group.add(g);
    } else if (id === 'arch_horizon_sun') {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 0, 256);
        grad.addColorStop(0, '#fff07c');
        grad.addColorStop(0.5, '#ff5e7e');
        grad.addColorStop(1, '#7c3aed');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(128, 128, 124, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'destination-out';
        for (let y = 135; y < 252; y += 16) {
          ctx.fillRect(0, y, 256, 4 + (y - 135) * 0.06);
        }
      }
      const tex = track(new THREE.CanvasTexture(c));
      tex.colorSpace = THREE.SRGBColorSpace;
      const sun = new THREE.Mesh(
        track(new THREE.PlaneGeometry(5.6, 5.6)),
        track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, depthWrite: false }))
      );
      sun.position.set(0, 0.8, -6.8);
      group.add(sun);
    } else if (id === 'arch_cross_floor_bars') {
      const g = new THREE.Group();
      const bGeo = track(new THREE.BoxGeometry(0.08, 0.03, 7.5));
      for (let i = -3; i <= 3; i++) {
        const bar = new THREE.Mesh(bGeo, i % 2 === 0 ? neonMatA : neonMatB);
        bar.position.set(i * 0.85, -1.32, -0.5);
        g.add(bar);
      }
      group.add(g);
    } else if (id === 'arch_halo_crown_3d') {
      const g = new THREE.Group();
      g.position.set(0, 0.88, -0.35);
      const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.72, 0.025, 10, 48)), neonMatA);
      g.add(ring);
      const spikeGeo = track(new THREE.ConeGeometry(0.04, 0.34, 4));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const s = new THREE.Mesh(spikeGeo, i % 2 === 0 ? neonMatA : neonMatB);
        s.position.set(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0);
        s.rotation.z = a - Math.PI / 2;
        g.add(s);
      }
      group.add(g);
      updaters.push((_, t) => {
        g.rotation.z = t * 0.38;
      });
    } else if (id === 'arch_wire_sphere_cage') {
      const cage = new THREE.Mesh(
        track(new THREE.SphereGeometry(5.2, 16, 12)),
        track(new THREE.MeshBasicMaterial({ color: accent, wireframe: true, transparent: true, opacity: 0.22 }))
      );
      group.add(cage);
      updaters.push((_, t) => {
        cage.rotation.y = -t * 0.09;
      });
    }
  }

  return {
    group,
    update: (dt, elapsed) => {
      for (const fn of updaters) fn(dt, elapsed);
    },
    dispose,
  };
}

/**
 * Builds all stacked particle systems using fast Points/InstancedMesh (1 draw call each).
 */
export function buildCatalogParticlesAssembly(particleIds: string[]): CatalogModuleBuild {
  const group = new THREE.Group();
  group.name = 'Catalog_Particles';
  const { track, dispose } = makeTracker();
  const updaters: Array<(dt: number, elapsed: number) => void> = [];

  for (const id of particleIds) {
    const isOrb = id === 'pt_energy_orbs';
    if (isOrb) {
      const geo = track(new THREE.SphereGeometry(0.11, 12, 12));
      const mat = track(new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
      const orbs: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const o = new THREE.Mesh(geo, mat);
        orbs.push(o);
        group.add(o);
      }
      updaters.push((_, t) => {
        orbs.forEach((o, i) => {
          const a = t * 1.4 + (i / 6) * Math.PI * 2;
          o.position.set(Math.cos(a) * 1.6, Math.sin(t * 2 + i) * 0.35 + 0.15, Math.sin(a) * 1.4);
        });
      });
      continue;
    }

    const count =
      id === 'pt_starfield_warp'
        ? 420
        : id === 'pt_mist_layers'
        ? 140
        : id === 'pt_cyan_rain_heavy' || id === 'pt_binary_stream'
        ? 260
        : 180;
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const o = i * 3;
      positions[o] = (Math.random() - 0.5) * (id === 'pt_mist_layers' ? 9 : 7.5);
      positions[o + 1] =
        id === 'pt_mist_layers' ? -1.2 + Math.random() * 0.45 : (Math.random() - 0.5) * 5.2 + 0.3;
      positions[o + 2] = (Math.random() - 0.5) * 7.5 - 0.5;
      speeds[i] = 0.4 + Math.random() * 1.4;
    }

    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const colorMap: Record<string, string> = {
      pt_snow_drift: '#f8fafc',
      pt_golden_sparks: '#fbbf24',
      pt_cyan_rain_heavy: '#00f2ff',
      pt_violet_nebula: '#a855f7',
      pt_fireflies: '#bef264',
      pt_ash_fall: '#9ca3af',
      pt_bubble_rise: '#bae6fd',
      pt_starfield_warp: '#ffffff',
      pt_confetti_neon: '#ff007a',
      pt_binary_stream: '#22c55e',
      pt_crystal_dust: '#e0f2fe',
      pt_blood_petals: '#e11d48',
      pt_mist_layers: '#94a3b8',
      pt_laser_motes: '#38bdf8',
    };
    const sizeMap: Record<string, number> = {
      pt_mist_layers: 0.42,
      pt_bubble_rise: 0.12,
      pt_violet_nebula: 0.11,
      pt_confetti_neon: 0.1,
      pt_blood_petals: 0.09,
      pt_cyan_rain_heavy: 0.055,
      pt_binary_stream: 0.065,
    };

    const mat = track(
      new THREE.PointsMaterial({
        color: colorMap[id] ?? '#ffffff',
        size: sizeMap[id] ?? 0.075,
        transparent: true,
        opacity: id === 'pt_mist_layers' ? 0.25 : 0.85,
        depthWrite: false,
        blending: id === 'pt_ash_fall' ? THREE.NormalBlending : THREE.AdditiveBlending,
      })
    );

    const pts = new THREE.Points(geo, mat);
    group.add(pts);

    updaters.push((dt, elapsed) => {
      const attr = geo.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const o = i * 3;
        const sp = speeds[i];
        if (id === 'pt_starfield_warp') {
          arr[o + 2] += dt * sp * 5.2;
          if (arr[o + 2] > 4.2) arr[o + 2] = -6.5;
        } else if (id === 'pt_golden_sparks' || id === 'pt_bubble_rise') {
          arr[o + 1] += dt * sp * (id === 'pt_bubble_rise' ? 0.75 : 1.45);
          arr[o] += Math.sin(elapsed * 2 + i) * dt * 0.22;
          if (arr[o + 1] > 3.1) arr[o + 1] = -1.4;
        } else if (id === 'pt_cyan_rain_heavy' || id === 'pt_binary_stream') {
          arr[o + 1] -= dt * sp * (id === 'pt_cyan_rain_heavy' ? 4.8 : 2.2);
          if (arr[o + 1] < -1.5) arr[o + 1] = 3.2;
        } else if (id === 'pt_laser_motes') {
          arr[o] += dt * sp * 2.4;
          arr[o + 1] -= dt * sp * 1.4;
          if (arr[o] > 4.2 || arr[o + 1] < -1.5) {
            arr[o] = -4.2;
            arr[o + 1] = 2.8;
          }
        } else if (id === 'pt_snow_drift' || id === 'pt_ash_fall' || id === 'pt_confetti_neon' || id === 'pt_blood_petals') {
          arr[o + 1] -= dt * sp * 0.65;
          arr[o] += Math.sin(elapsed + i * 0.7) * dt * (id === 'pt_blood_petals' ? 0.65 : 0.28);
          if (arr[o + 1] < -1.45) arr[o + 1] = 2.95;
        } else if (id === 'pt_fireflies') {
          arr[o] += Math.sin(elapsed * 1.3 + i) * dt * 0.35;
          arr[o + 1] += Math.cos(elapsed * 1.1 + i * 1.7) * dt * 0.25;
        } else if (id === 'pt_violet_nebula' || id === 'pt_mist_layers') {
          arr[o] += Math.sin(elapsed * 0.3 + i) * dt * 0.14;
        }
      }
      attr.needsUpdate = true;
      if (id === 'pt_violet_nebula' || id === 'pt_crystal_dust') {
        pts.rotation.y = elapsed * 0.08;
      }
    });
  }

  return {
    group,
    update: (dt, elapsed) => {
      for (const fn of updaters) fn(dt, elapsed);
    },
    dispose,
  };
}

/**
 * Builds technical 3D helper gizmos toggled from the Utilitas category.
 */
export function buildCatalogUtilitiesAssembly(opts: {
  axes: boolean;
  polarGrid: boolean;
  boundingBox: boolean;
  mirrorFloorGrid: boolean;
  depthRings: boolean;
  shadowCatcher: boolean;
  pedestalTurntable: boolean;
}): CatalogModuleBuild {
  const group = new THREE.Group();
  group.name = 'Catalog_Utilities';
  const { track, dispose } = makeTracker();

  if (opts.axes) {
    const axes = new THREE.AxesHelper(2.2);
    axes.position.y = -1.25;
    group.add(axes);
    track(axes);
  }
  if (opts.polarGrid) {
    const polar = new THREE.PolarGridHelper(3.4, 12, 6, 64, '#38bdf8', '#1e293b');
    polar.position.y = -1.31;
    group.add(polar);
    track(polar);
  }
  if (opts.boundingBox) {
    const box = new THREE.LineSegments(
      track(new THREE.EdgesGeometry(track(new THREE.BoxGeometry(1.7, 2.55, 1.15)))),
      track(new THREE.LineBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.8 }))
    );
    box.position.set(0, -0.04, 0);
    group.add(box);
  }
  if (opts.mirrorFloorGrid) {
    const grid = new THREE.GridHelper(18, 54, '#00f2ff', '#0f2f47');
    grid.position.y = -1.315;
    group.add(grid);
    track(grid);
  }
  if (opts.depthRings) {
    const ringGeo = track(new THREE.RingGeometry(1.5, 1.54, 48));
    const ringMat = track(new THREE.MeshBasicMaterial({ color: '#94a3b8', side: THREE.DoubleSide, transparent: true, opacity: 0.45 }));
    for (const z of [-1.2, 0, 1.2]) {
      const m = new THREE.Mesh(ringGeo, ringMat);
      m.position.set(0, -0.05, z);
      group.add(m);
    }
  }
  if (opts.shadowCatcher) {
    const disc = new THREE.Mesh(
      track(new THREE.CircleGeometry(1.65, 48)),
      track(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.62, depthWrite: false }))
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -1.29;
    group.add(disc);
  }
  if (opts.pedestalTurntable) {
    const base = new THREE.Mesh(
      track(new THREE.CylinderGeometry(1.38, 1.48, 0.28, 48)),
      track(new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.78, roughness: 0.26, envMapIntensity: 1.4 }))
    );
    base.position.y = -1.22;
    const lip = new THREE.Mesh(
      track(new THREE.TorusGeometry(1.39, 0.022, 10, 48)),
      track(new THREE.MeshStandardMaterial({ color: '#e2e8f0', emissive: '#38bdf8', emissiveIntensity: 0.85, roughness: 0.2 }))
    );
    lip.rotation.x = Math.PI / 2;
    lip.position.y = -1.08;
    group.add(base, lip);
  }

  return {
    group,
    update: () => {},
    dispose,
  };
}
