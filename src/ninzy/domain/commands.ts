import {
  createUuid,
  NinzyEasing,
  NinzyKeyframe,
  NinzyLightProps,
  NinzyMaterial,
  NinzyModifiers,
  NinzyProject,
  NinzySceneNode,
  NinzyText3DProps,
  NinzyTrackProperty,
  NinzyTransform,
  Vec3,
} from './types';

export type NinzyCommand =
  | { type: 'ADD_NODE'; node: NinzySceneNode }
  | { type: 'DELETE_NODES'; nodeIds: string[] }
  | { type: 'DUPLICATE_NODE'; nodeId: string; newId?: string }
  | { type: 'RENAME_NODE'; nodeId: string; name: string }
  | { type: 'SET_VISIBILITY'; nodeId: string; visible: boolean }
  | { type: 'SET_LOCKED'; nodeId: string; locked: boolean }
  | { type: 'REPARENT_NODE'; nodeId: string; parentId: string | null }
  | { type: 'SET_TRANSFORM'; nodeId: string; transform: Partial<NinzyTransform> }
  | { type: 'SET_MATERIAL'; nodeId: string; material: Partial<NinzyMaterial> }
  | { type: 'SET_LIGHT'; nodeId: string; light: Partial<NinzyLightProps> }
  | { type: 'SET_TEXT3D'; nodeId: string; text3d: Partial<NinzyText3DProps> }
  | { type: 'SET_MODIFIERS'; nodeId: string; modifiers: Partial<NinzyModifiers> }
  | {
      type: 'UPSERT_KEYFRAME';
      nodeId: string;
      property: NinzyTrackProperty;
      frame: number;
      value: Vec3 | number | string;
      easing?: NinzyEasing;
    }
  | { type: 'DELETE_KEYFRAME'; trackId: string; keyframeId: string }
  | { type: 'MOVE_KEYFRAME'; trackId: string; keyframeId: string; newFrame: number }
  | { type: 'SET_COLLECTION'; nodeId: string; collection: string }
  | { type: 'SET_KEYFRAME_EASING'; trackId: string; keyframeId: string; easing: NinzyEasing }
  | { type: 'DUPLICATE_KEYFRAME'; trackId: string; keyframeId: string; offsetFrames?: number };

export interface CommandHistory {
  past: NinzyProject[];
  present: NinzyProject;
  future: NinzyProject[];
  maxSize: number;
}

function cloneProject(project: NinzyProject): NinzyProject {
  return JSON.parse(JSON.stringify(project)) as NinzyProject;
}

export function createHistory(initial: NinzyProject, maxSize = 60): CommandHistory {
  return { past: [], present: cloneProject(initial), future: [], maxSize };
}

/** Collect a node ID and all of its descendants to prevent cycles or orphan graphs. */
export function collectSubtreeIds(nodes: NinzySceneNode[], rootIds: string[]): Set<string> {
  const result = new Set<string>(rootIds);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (node.parentId && result.has(node.parentId) && !result.has(node.id)) {
        result.add(node.id);
        changed = true;
      }
    }
  }
  return result;
}

export function wouldCreateCycle(nodes: NinzySceneNode[], nodeId: string, candidateParentId: string | null): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === nodeId) return true;
  let current: string | null = candidateParentId;
  const visited = new Set<string>();
  while (current) {
    if (current === nodeId) return true;
    if (visited.has(current)) return true;
    visited.add(current);
    const parent = nodes.find((n) => n.id === current);
    current = parent ? parent.parentId : null;
  }
  return false;
}

export function applyCommand(project: NinzyProject, command: NinzyCommand): NinzyProject {
  const next = cloneProject(project);
  next.updatedAt = new Date().toISOString();

  switch (command.type) {
    case 'ADD_NODE': {
      if (!next.nodes.some((n) => n.id === command.node.id)) {
        next.nodes.push(JSON.parse(JSON.stringify(command.node)) as NinzySceneNode);
      }
      return next;
    }
    case 'DELETE_NODES': {
      const toRemove = collectSubtreeIds(next.nodes, command.nodeIds);
      next.nodes = next.nodes.filter((n) => !toRemove.has(n.id));
      next.tracks = next.tracks.filter((t) => !toRemove.has(t.nodeId));
      return next;
    }
    case 'DUPLICATE_NODE': {
      const src = next.nodes.find((n) => n.id === command.nodeId);
      if (!src) return next;
      const copy = JSON.parse(JSON.stringify(src)) as NinzySceneNode;
      copy.id = command.newId ?? createUuid();
      copy.name = `${src.name} Salinan`;
      copy.transform.position.x += 0.8;
      next.nodes.push(copy);
      return next;
    }
    case 'RENAME_NODE': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (target && command.name.trim()) target.name = command.name.trim();
      return next;
    }
    case 'SET_VISIBILITY': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (target) target.visible = command.visible;
      return next;
    }
    case 'SET_LOCKED': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (target) target.locked = command.locked;
      return next;
    }
    case 'REPARENT_NODE': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (!target) return next;
      if (wouldCreateCycle(next.nodes, command.nodeId, command.parentId)) return project;
      target.parentId = command.parentId;
      return next;
    }
    case 'SET_TRANSFORM': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (!target) return next;
      if (command.transform.position) {
        target.transform.position = { ...target.transform.position, ...command.transform.position };
      }
      if (command.transform.rotation) {
        target.transform.rotation = { ...target.transform.rotation, ...command.transform.rotation };
      }
      if (command.transform.scale) {
        target.transform.scale = { ...target.transform.scale, ...command.transform.scale };
      }
      return next;
    }
    case 'SET_MATERIAL': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (target) {
        target.material = { ...target.material, ...command.material };
      }
      return next;
    }
    case 'SET_LIGHT': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (target && target.light) {
        target.light = { ...target.light, ...command.light };
      }
      return next;
    }
    case 'SET_TEXT3D': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (target && target.text3d) {
        target.text3d = { ...target.text3d, ...command.text3d };
      }
      return next;
    }
    case 'SET_MODIFIERS': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (target) {
        const base: NinzyModifiers = target.modifiers ?? {
          mirrorX: false,
          mirrorY: false,
          mirrorZ: false,
          arrayCount: 1,
          arrayOffsetX: 1.5,
          arrayOffsetY: 0,
          arrayOffsetZ: 0,
          wireframeOverlay: false,
          smoothShading: true,
          waveDisplace: 0,
        };
        target.modifiers = { ...base, ...command.modifiers };
      }
      return next;
    }
    case 'UPSERT_KEYFRAME': {
      const clampedFrame = Math.max(0, Math.min(next.timeline.durationFrames, Math.round(command.frame)));
      let track = next.tracks.find((t) => t.nodeId === command.nodeId && t.property === command.property);
      if (!track) {
        track = {
          id: createUuid(),
          nodeId: command.nodeId,
          property: command.property,
          keyframes: [],
        };
        next.tracks.push(track);
      }
      const existing = track.keyframes.find((k) => k.frame === clampedFrame);
      if (existing) {
        existing.value = JSON.parse(JSON.stringify(command.value)) as Vec3 | number | string;
        if (command.easing) existing.easing = command.easing;
      } else {
        const kf: NinzyKeyframe = {
          id: createUuid(),
          frame: clampedFrame,
          value: JSON.parse(JSON.stringify(command.value)) as Vec3 | number | string,
          easing: command.easing ?? 'easeInOut',
        };
        track.keyframes.push(kf);
      }
      track.keyframes.sort((a, b) => a.frame - b.frame);
      return next;
    }
    case 'DELETE_KEYFRAME': {
      const track = next.tracks.find((t) => t.id === command.trackId);
      if (!track) return next;
      track.keyframes = track.keyframes.filter((k) => k.id !== command.keyframeId);
      if (track.keyframes.length === 0) {
        next.tracks = next.tracks.filter((t) => t.id !== track.id);
      }
      return next;
    }
    case 'MOVE_KEYFRAME': {
      const track = next.tracks.find((t) => t.id === command.trackId);
      if (!track) return next;
      const kf = track.keyframes.find((k) => k.id === command.keyframeId);
      if (!kf) return next;
      const targetFrame = Math.max(0, Math.min(next.timeline.durationFrames, Math.round(command.newFrame)));
      if (track.keyframes.some((k) => k.id !== kf.id && k.frame === targetFrame)) {
        return project;
      }
      kf.frame = targetFrame;
      track.keyframes.sort((a, b) => a.frame - b.frame);
      return next;
    }
    case 'DUPLICATE_KEYFRAME': {
      const track = next.tracks.find((t) => t.id === command.trackId);
      if (!track) return next;
      const kf = track.keyframes.find((k) => k.id === command.keyframeId);
      if (!kf) return next;
      const offset = command.offsetFrames ?? 10;
      const desired = Math.max(0, Math.min(next.timeline.durationFrames, kf.frame + offset));
      const slot = track.keyframes.some((k) => k.frame === desired)
        ? Math.min(next.timeline.durationFrames, desired + 1)
        : desired;
      track.keyframes.push({
        id: createUuid(),
        frame: slot,
        value: JSON.parse(JSON.stringify(kf.value)) as Vec3 | number | string,
        easing: kf.easing,
        bezier: kf.bezier ? { ...kf.bezier } : undefined,
      });
      track.keyframes.sort((a, b) => a.frame - b.frame);
      return next;
    }
    case 'SET_COLLECTION': {
      const target = next.nodes.find((n) => n.id === command.nodeId);
      if (target) target.collection = command.collection;
      return next;
    }
    case 'SET_KEYFRAME_EASING': {
      const track = next.tracks.find((t) => t.id === command.trackId);
      if (!track) return next;
      const kf = track.keyframes.find((k) => k.id === command.keyframeId);
      if (!kf) return next;
      kf.easing = command.easing;
      return next;
    }
    default:
      return next;
  }
}

export function executeCommand(history: CommandHistory, command: NinzyCommand): CommandHistory {
  const nextPresent = applyCommand(history.present, command);
  if (nextPresent === history.present) return history;
  const nextPast = [...history.past, history.present];
  if (nextPast.length > history.maxSize) nextPast.shift();
  return {
    past: nextPast,
    present: nextPresent,
    future: [],
    maxSize: history.maxSize,
  };
}

export function undoCommand(history: CommandHistory): CommandHistory {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
    maxSize: history.maxSize,
  };
}

export function redoCommand(history: CommandHistory): CommandHistory {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
    maxSize: history.maxSize,
  };
}
