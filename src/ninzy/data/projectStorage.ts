import { createStarterProject, NinzyProject, NinzyProjectSummary } from '../domain/types';

const INDEX_KEY = 'ninzy3d_projects_index_v1';
const PROJECT_PREFIX = 'ninzy3d_project_v1_';
const ACTIVE_KEY = 'ninzy3d_active_project_v1';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getStorage(custom?: StorageLike): StorageLike | null {
  if (custom) return custom;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function validateAndMigrateProject(raw: unknown): NinzyProject {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Format file proyek NINZY3D tidak valid.');
  }
  const obj = raw as Partial<NinzyProject> & { version?: number };
  const schemaVersion = obj.schemaVersion ?? obj.version ?? 1;
  if (schemaVersion > 1) {
    throw new Error(`Versi skema ${schemaVersion} belum didukung.`);
  }
  if (!obj.id || !obj.name || !Array.isArray(obj.nodes)) {
    throw new Error('Data proyek tidak lengkap (id, name, atau nodes hilang).');
  }
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    format: 'NINZY3D',
    id: String(obj.id),
    name: String(obj.name),
    createdAt: obj.createdAt ?? now,
    updatedAt: obj.updatedAt ?? now,
    nodes: obj.nodes,
    tracks: Array.isArray(obj.tracks) ? obj.tracks : [],
    timeline: obj.timeline ?? {
      fps: 30,
      durationFrames: 120,
      currentFrame: 0,
      snapToFrame: true,
      zoom: 6,
      loop: true,
    },
    renderSettings: obj.renderSettings ?? {
      resolution: '1080p',
      fps: 30,
      showGrid: true,
      showShadows: true,
      backgroundColor: '#0A0B10',
      ambientIntensity: 0.45,
    },
    cameraRig: obj.cameraRig ?? {
      mode: 'free',
      speed: 1,
      radius: 7.5,
      height: 3.8,
      shake: 0,
      fov: 45,
      targetNodeId: null,
    },
  };
}

export function serializeProject(project: NinzyProject): string {
  return JSON.stringify({ ...project, schemaVersion: 1, format: 'NINZY3D' }, null, 2);
}

export function deserializeProject(json: string): NinzyProject {
  const parsed: unknown = JSON.parse(json);
  return validateAndMigrateProject(parsed);
}

export function summarizeProject(project: NinzyProject): NinzyProjectSummary {
  return {
    id: project.id,
    name: project.name,
    updatedAt: project.updatedAt,
    nodeCount: project.nodes.length,
    trackCount: project.tracks.length,
    fps: project.timeline.fps,
    durationFrames: project.timeline.durationFrames,
  };
}

export function listProjects(storageArg?: StorageLike): NinzyProjectSummary[] {
  const storage = getStorage(storageArg);
  if (!storage) return [];
  try {
    const raw = storage.getItem(INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as NinzyProjectSummary[];
    return Array.isArray(parsed)
      ? parsed.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
      : [];
  } catch {
    return [];
  }
}

export function saveProject(project: NinzyProject, storageArg?: StorageLike): void {
  const storage = getStorage(storageArg);
  if (!storage) return;
  const updated: NinzyProject = { ...project, updatedAt: new Date().toISOString() };
  storage.setItem(`${PROJECT_PREFIX}${updated.id}`, serializeProject(updated));
  storage.setItem(ACTIVE_KEY, updated.id);
  const existing = listProjects(storage).filter((p) => p.id !== updated.id);
  existing.unshift(summarizeProject(updated));
  storage.setItem(INDEX_KEY, JSON.stringify(existing));
}

export function loadProject(id: string, storageArg?: StorageLike): NinzyProject | null {
  const storage = getStorage(storageArg);
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${PROJECT_PREFIX}${id}`);
    if (!raw) return null;
    const project = deserializeProject(raw);
    storage.setItem(ACTIVE_KEY, project.id);
    return project;
  } catch {
    return null;
  }
}

export function deleteProject(id: string, storageArg?: StorageLike): void {
  const storage = getStorage(storageArg);
  if (!storage) return;
  storage.removeItem(`${PROJECT_PREFIX}${id}`);
  const remaining = listProjects(storage).filter((p) => p.id !== id);
  storage.setItem(INDEX_KEY, JSON.stringify(remaining));
  if (storage.getItem(ACTIVE_KEY) === id) {
    storage.removeItem(ACTIVE_KEY);
  }
}

export function loadOrCreateActiveProject(storageArg?: StorageLike): NinzyProject {
  const storage = getStorage(storageArg);
  if (storage) {
    const activeId = storage.getItem(ACTIVE_KEY);
    if (activeId) {
      const loaded = loadProject(activeId, storage);
      if (loaded) {
        if (loaded.name === 'NINZY Demo Scene') {
          loaded.name = 'Proyek Studio 1';
          saveProject(loaded, storage);
        }
        return loaded;
      }
    }
    const list = listProjects(storage);
    if (list.length > 0) {
      const first = loadProject(list[0].id, storage);
      if (first) {
        if (first.name === 'NINZY Demo Scene') {
          first.name = 'Proyek Studio 1';
          saveProject(first, storage);
        }
        return first;
      }
    }
  }
  const starter = createStarterProject('Proyek Studio 1');
  saveProject(starter, storage ?? undefined);
  return starter;
}
