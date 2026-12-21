import type { NinzyEasing, NinzyProject, NinzySceneNode, Vec3 } from '../domain/types';
import { FCURVE_PRESETS } from '../domain/blenderFeatures';
import { getText3DMaterialStyle } from '../domain/textShatter';

function getBlenderInterp(easing: NinzyEasing): string {
  const found = FCURVE_PRESETS.find((p) => p.id === easing);
  return found ? found.blenderInterp : 'BEZIER';
}

/**
 * Convert Three.js Y-up coordinates (x, y, z) to Blender Z-up (x, -z, y).
 */
export function threePosToBlender(p: Vec3): [number, number, number] {
  return [
    Number(p.x.toFixed(4)),
    Number((-p.z).toFixed(4)),
    Number(p.y.toFixed(4)),
  ];
}

/**
 * Convert Three.js Euler degrees (Y-up) to Blender radians (Z-up approx mapping).
 */
export function threeRotDegToBlenderRad(r: Vec3): [number, number, number] {
  const d2r = Math.PI / 180;
  return [
    Number((r.x * d2r).toFixed(5)),
    Number((-r.z * d2r).toFixed(5)),
    Number((r.y * d2r).toFixed(5)),
  ];
}

export function threeScaleToBlender(s: Vec3): [number, number, number] {
  return [
    Number(Math.max(0.01, s.x).toFixed(4)),
    Number(Math.max(0.01, s.z).toFixed(4)),
    Number(Math.max(0.01, s.y).toFixed(4)),
  ];
}

export function hexToBlenderRgba(hex: string, alpha = 1): [number, number, number, number] {
  const clean = (hex || '#FFFFFF').replace('#', '');
  const full =
    clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  const r = Number.isNaN(n) ? 1 : ((n >> 16) & 255) / 255;
  const g = Number.isNaN(n) ? 1 : ((n >> 8) & 255) / 255;
  const b = Number.isNaN(n) ? 1 : (n & 255) / 255;
  // Convert sRGB to linear for Blender Principled BSDF accuracy
  const lin = (c: number) => Number((c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)).toFixed(4));
  return [lin(r), lin(g), lin(b), Number(Math.max(0, Math.min(1, alpha)).toFixed(4))];
}

function pyStr(s: string): string {
  return JSON.stringify(String(s));
}

function safeId(node: NinzySceneNode): string {
  return `obj_${node.id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
}

function getResDims(res: '720p' | '1080p' | '1440p'): [number, number] {
  if (res === '720p') return [1280, 720];
  if (res === '1440p') return [2560, 1440];
  return [1920, 1080];
}

/**
 * Generate a complete, self-contained Blender Python (`bpy`) script recreating the entire
 * NINZY 3D scene: geometry, 3D extruded text, lights, camera, Principled BSDF materials,
 * parent-child hierarchy, Blender modifiers, and timeline keyframes.
 */
export function generateBlenderPythonScript(project: NinzyProject): string {
  const [resX, resY] = getResDims(project.renderSettings.resolution);
  const bgRgba = hexToBlenderRgba(project.renderSettings.backgroundColor, 1);

  const lines: string[] = [
    '"""',
    `NINZY 3D -> Blender Scene Exporter`,
    `Project : ${project.name}`,
    `FPS     : ${project.timeline.fps}`,
    `Frames  : 0 .. ${project.timeline.durationFrames}`,
    '',
    'Cara pakai di Blender (3.6 / 4.x):',
    '  1. Buka Blender -> workspace "Scripting" -> Open -> pilih file .py ini -> Run Script',
    '  2. Atau via terminal: blender --python nama_file.py',
    '"""',
    'import bpy',
    'import math',
    '',
    '# Reset scene cleanly',
    'bpy.ops.wm.read_factory_settings(use_empty=True)',
    'scene = bpy.context.scene',
    `scene.name = ${pyStr(project.name)}`,
    `scene.render.fps = ${project.timeline.fps}`,
    'scene.frame_start = 0',
    `scene.frame_end = ${project.timeline.durationFrames}`,
    `scene.render.resolution_x = ${resX}`,
    `scene.render.resolution_y = ${resY}`,
    'scene.render.resolution_percentage = 100',
    '',
    '# World background color',
    'world = bpy.data.worlds.new("NINZY_World")',
    'scene.world = world',
    'world.use_nodes = True',
    'bg_node = world.node_tree.nodes.get("Background")',
    'if bg_node:',
    `    bg_node.inputs[0].default_value = (${bgRgba.join(', ')})`,
    `    bg_node.inputs[1].default_value = ${Math.max(0.1, project.renderSettings.ambientIntensity).toFixed(3)}`,
    '',
    'collections_map = {}',
    'def get_or_create_col(name):',
    '    if name in collections_map:',
    '        return collections_map[name]',
    '    col = bpy.data.collections.new(name)',
    '    scene.collection.children.link(col)',
    '    collections_map[name] = col',
    '    return col',
    '',
    'collection = get_or_create_col("NINZY_Scene")',
    'objects_by_id = {}',
    '',
    'def make_material(name, color, metallic, roughness, emissive, emissive_strength, alpha):',
    '    mat = bpy.data.materials.new(name=name)',
    '    mat.use_nodes = True',
    '    bsdf = mat.node_tree.nodes.get("Principled BSDF")',
    '    if bsdf:',
    '        bsdf.inputs["Base Color"].default_value = color',
    '        bsdf.inputs["Metallic"].default_value = metallic',
    '        bsdf.inputs["Roughness"].default_value = roughness',
    '        if "Emission Color" in bsdf.inputs:',
    '            bsdf.inputs["Emission Color"].default_value = emissive',
    '            bsdf.inputs["Emission Strength"].default_value = emissive_strength',
    '        elif "Emission" in bsdf.inputs:',
    '            bsdf.inputs["Emission"].default_value = emissive',
    '        if "Alpha" in bsdf.inputs:',
    '            bsdf.inputs["Alpha"].default_value = alpha',
    '    return mat',
    '',
    'def link_to_col(obj, col_name="NINZY_Scene"):',
    '    target = get_or_create_col(col_name)',
    '    for c in list(obj.users_collection):',
    '        c.objects.unlink(obj)',
    '    target.objects.link(obj)',
    '',
  ];

  // Create nodes
  for (const node of project.nodes) {
    const v = safeId(node);
    const pos = threePosToBlender(node.transform.position);
    const rot = threeRotDegToBlenderRad(node.transform.rotation);
    const scl = threeScaleToBlender(node.transform.scale);

    lines.push(`# Node: ${node.name} (${node.type})`);

    switch (node.type) {
      case 'cube':
        lines.push('bpy.ops.mesh.primitive_cube_add(size=1.0)');
        break;
      case 'sphere':
        lines.push('bpy.ops.mesh.primitive_uv_sphere_add(radius=0.6, segments=28, ring_count=20)');
        break;
      case 'cylinder':
        lines.push('bpy.ops.mesh.primitive_cylinder_add(radius=0.5, depth=1.2, vertices=28)');
        break;
      case 'cone':
        lines.push('bpy.ops.mesh.primitive_cone_add(radius1=0.6, depth=1.25, vertices=28)');
        break;
      case 'torus':
        lines.push('bpy.ops.mesh.primitive_torus_add(major_radius=0.75, minor_radius=0.24)');
        break;
      case 'plane':
        lines.push('bpy.ops.mesh.primitive_plane_add(size=1.0)');
        break;
      case 'text3d': {
        const t3d = node.text3d;
        const txt = t3d?.text || 'NINZY';
        const depth = (t3d?.depth ?? 0.38) * 0.5;
        const bevel = t3d?.bevel ?? 0.04;
        lines.push('bpy.ops.object.text_add()');
        lines.push(`bpy.context.active_object.data.body = ${pyStr(txt)}`);
        lines.push(`bpy.context.active_object.data.extrude = ${depth.toFixed(4)}`);
        lines.push(`bpy.context.active_object.data.bevel_depth = ${bevel.toFixed(4)}`);
        lines.push('bpy.context.active_object.data.align_x = "CENTER"');
        lines.push('bpy.context.active_object.data.align_y = "CENTER"');
        break;
      }
      case 'light_dir':
        lines.push('bpy.ops.object.light_add(type="SUN")');
        break;
      case 'light_point':
        lines.push('bpy.ops.object.light_add(type="POINT")');
        break;
      case 'camera':
        lines.push('bpy.ops.object.camera_add()');
        break;
      case 'group':
        lines.push('bpy.ops.object.empty_add(type="ARROWS")');
        break;
      default:
        lines.push('bpy.ops.object.empty_add(type="PLAIN_AXES")');
        break;
    }

    const colName = node.collection || 'NINZY_Scene';
    lines.push(`${v} = bpy.context.active_object`);
    lines.push(`${v}.name = ${pyStr(node.name)}`);
    lines.push(`${v}.location = (${pos.join(', ')})`);
    lines.push(`${v}.rotation_euler = (${rot.join(', ')})`);
    lines.push(`${v}.scale = (${scl.join(', ')})`);
    lines.push(`${v}.hide_viewport = ${node.visible ? 'False' : 'True'}`);
    lines.push(`link_to_col(${v}, ${pyStr(colName)})`);
    lines.push(`objects_by_id[${pyStr(node.id)}] = ${v}`);

    // Apply light properties
    if ((node.type === 'light_dir' || node.type === 'light_point') && node.light) {
      const lc = hexToBlenderRgba(node.light.color, 1);
      const power = node.type === 'light_dir' ? node.light.intensity : node.light.intensity * 10;
      lines.push(`${v}.data.color = (${lc[0]}, ${lc[1]}, ${lc[2]})`);
      lines.push(`${v}.data.energy = ${power.toFixed(2)}`);
    }

    // Apply camera FOV
    if (node.type === 'camera' && node.camera) {
      lines.push(`${v}.data.angle = math.radians(${node.camera.fov.toFixed(2)})`);
      lines.push(`scene.camera = ${v}`);
    }

    // Apply Principled BSDF PBR Material
    if (
      node.type !== 'light_dir' &&
      node.type !== 'light_point' &&
      node.type !== 'camera' &&
      node.type !== 'group' &&
      node.type !== 'glb'
    ) {
      const matSrc =
        node.type === 'text3d' && node.text3d
          ? getText3DMaterialStyle(node.text3d.materialPreset)
          : node.material;
      const col = hexToBlenderRgba(matSrc.color, matSrc.opacity);
      const emi = hexToBlenderRgba(matSrc.emissive, 1);
      lines.push(
        `mat_${v} = make_material(${pyStr('Mat_' + node.name)}, (${col.join(', ')}), ${matSrc.metalness.toFixed(3)}, ${matSrc.roughness.toFixed(3)}, (${emi.join(', ')}), ${matSrc.emissiveIntensity.toFixed(3)}, ${matSrc.opacity.toFixed(3)})`
      );
      lines.push(`${v}.data.materials.append(mat_${v})`);
    }

    // Apply Blender Modifiers
    if (node.modifiers && node.type !== 'light_dir' && node.type !== 'light_point' && node.type !== 'camera' && node.type !== 'group') {
      const m = node.modifiers;
      const hasBevel = Boolean(m.bevel && m.bevel > 0.005);
      const hasTwist = Boolean(m.twist && Math.abs(m.twist) > 0.1);
      const hasBend = Boolean(m.bend && Math.abs(m.bend) > 0.1);
      const hasTaper = Boolean(m.taper && Math.abs(m.taper) > 0.001);
      const hasAnyMod =
        m.mirrorX || m.mirrorY || m.mirrorZ || m.arrayCount > 1 || m.wireframeOverlay || hasBevel || hasTwist || hasBend || hasTaper;
      if (hasAnyMod && node.type === 'text3d') {
        lines.push(`bpy.ops.object.select_all(action="DESELECT")`);
        lines.push(`${v}.select_set(True)`);
        lines.push(`bpy.context.view_layer.objects.active = ${v}`);
        lines.push(`bpy.ops.object.convert(target="MESH")`);
      }
      if (hasBevel) {
        lines.push(`mod_bev = ${v}.modifiers.new(name="Bevel", type="BEVEL")`);
        lines.push(`mod_bev.width = ${Math.min(0.35, m.bevel!).toFixed(4)}`);
        lines.push('mod_bev.segments = 3');
      }
      if (hasTaper) {
        lines.push(`mod_tap = ${v}.modifiers.new(name="Taper", type="SIMPLE_DEFORM")`);
        lines.push('mod_tap.deform_method = "TAPER"');
        lines.push('mod_tap.deform_axis = "Z"');
        lines.push(`mod_tap.factor = ${m.taper!.toFixed(3)}`);
      }
      if (hasTwist) {
        lines.push(`mod_tw = ${v}.modifiers.new(name="Twist", type="SIMPLE_DEFORM")`);
        lines.push('mod_tw.deform_method = "TWIST"');
        lines.push('mod_tw.deform_axis = "Z"');
        lines.push(`mod_tw.angle = math.radians(${m.twist!.toFixed(2)})`);
      }
      if (hasBend) {
        lines.push(`mod_bd = ${v}.modifiers.new(name="Bend", type="SIMPLE_DEFORM")`);
        lines.push('mod_bd.deform_method = "BEND"');
        lines.push('mod_bd.deform_axis = "Z"');
        lines.push(`mod_bd.angle = math.radians(${m.bend!.toFixed(2)})`);
      }
      if (m.mirrorX || m.mirrorY || m.mirrorZ) {
        lines.push(`mod_mir = ${v}.modifiers.new(name="Mirror", type="MIRROR")`);
        lines.push(`mod_mir.use_axis[0] = ${m.mirrorX ? 'True' : 'False'}`);
        lines.push(`mod_mir.use_axis[1] = ${m.mirrorZ ? 'True' : 'False'}`);
        lines.push(`mod_mir.use_axis[2] = ${m.mirrorY ? 'True' : 'False'}`);
      }
      if (m.arrayCount > 1) {
        lines.push(`mod_arr = ${v}.modifiers.new(name="Array", type="ARRAY")`);
        lines.push(`mod_arr.count = ${Math.min(12, Math.max(2, Math.round(m.arrayCount)))}`);
        lines.push('mod_arr.use_relative_offset = False');
        lines.push('mod_arr.use_constant_offset = True');
        const ao = threePosToBlender({ x: m.arrayOffsetX, y: m.arrayOffsetY, z: m.arrayOffsetZ });
        lines.push(`mod_arr.constant_offset_displace = (${ao.join(', ')})`);
      }
      if (m.wireframeOverlay) {
        lines.push(`mod_wf = ${v}.modifiers.new(name="Wireframe", type="WIREFRAME")`);
        lines.push('mod_wf.thickness = 0.03');
        lines.push('mod_wf.use_replace = False');
      }
      if (m.scatterCount && m.scatterCount > 0) {
        lines.push(`# Scatter metadata: ${m.scatterCount}x ${m.scatterShape || 'octa'} (radius ${m.scatterRadius ?? 1.6})`);
      }
    }

    lines.push('');
  }

  // Fallback default camera if none exists in scene
  if (!project.nodes.some((n) => n.type === 'camera')) {
    const lensMm = project.cameraRig?.focalLengthMm ?? 35;
    const dofOn = Boolean(project.cameraRig?.dofEnabled);
    const fstop = Math.max(1.2, 8 - (project.cameraRig?.dofBlur ?? 0.4) * 6.2).toFixed(2);
    const focusDist = (project.cameraRig?.dofFocusDist ?? 5.0).toFixed(2);
    lines.push('# Default NINZY Viewport Camera');
    lines.push('bpy.ops.object.camera_add(location=(5.5, -6.8, 4.2))');
    lines.push('default_cam = bpy.context.active_object');
    lines.push('default_cam.name = "NINZY_Camera"');
    lines.push('default_cam.rotation_euler = (math.radians(66), 0.0, math.radians(38))');
    lines.push(`default_cam.data.lens = ${lensMm.toFixed(1)}`);
    if (dofOn) {
      lines.push('default_cam.data.dof.use_dof = True');
      lines.push(`default_cam.data.dof.focus_distance = ${focusDist}`);
      lines.push(`default_cam.data.dof.aperture_fstop = ${fstop}`);
    }
    lines.push('link_to_col(default_cam, "Rig")');
    lines.push('scene.camera = default_cam');
    lines.push('');
  }

  // Parent-child hierarchy
  lines.push('# Parent-Child Hierarchy');
  for (const node of project.nodes) {
    if (node.parentId && project.nodes.some((n) => n.id === node.parentId)) {
      lines.push(
        `objects_by_id[${pyStr(node.id)}].parent = objects_by_id[${pyStr(node.parentId)}]`
      );
    }
  }
  lines.push('');

  // Keyframe animations + F-Curve interpolation
  if (project.tracks.length > 0) {
    lines.push('# Timeline Keyframes & F-Curve Interpolation (Three.js Y-up -> Blender Z-up)');
    for (const track of project.tracks) {
      if (!project.nodes.some((n) => n.id === track.nodeId)) continue;
      if (track.property !== 'position' && track.property !== 'rotation' && track.property !== 'scale') continue;
      const v = `objects_by_id[${pyStr(track.nodeId)}]`;
      const dataPath =
        track.property === 'position'
          ? 'location'
          : track.property === 'rotation'
            ? 'rotation_euler'
            : 'scale';
      for (const kf of track.keyframes) {
        if (typeof kf.value !== 'object' || kf.value === null) continue;
        if (track.property === 'position') {
          const p = threePosToBlender(kf.value as Vec3);
          lines.push(`${v}.location = (${p.join(', ')})`);
        } else if (track.property === 'rotation') {
          const r = threeRotDegToBlenderRad(kf.value as Vec3);
          lines.push(`${v}.rotation_euler = (${r.join(', ')})`);
        } else if (track.property === 'scale') {
          const s = threeScaleToBlender(kf.value as Vec3);
          lines.push(`${v}.scale = (${s.join(', ')})`);
        }
        lines.push(`${v}.keyframe_insert(data_path=${pyStr(dataPath)}, frame=${kf.frame})`);
      }
      // Assign F-Curve interpolation mode per keyframe
      lines.push(`if ${v}.animation_data and ${v}.animation_data.action:`);
      lines.push(`    for fc in ${v}.animation_data.action.fcurves:`);
      lines.push(`        if fc.data_path == ${pyStr(dataPath)}:`);
      track.keyframes.forEach((kf, idx) => {
        const interp = getBlenderInterp(kf.easing);
        lines.push(`            if len(fc.keyframe_points) > ${idx}: fc.keyframe_points[${idx}].interpolation = ${pyStr(interp)}`);
      });
    }
    lines.push('');
  }

  lines.push('scene.frame_set(0)');
  lines.push('print("NINZY 3D scene imported successfully!")');
  return lines.join('\n');
}
