import type { UniversalAsset } from '../types/asset';
import type { GameProject } from '../types/project';
import { buildProjectArchiveJson, type ProjectArchivePayload } from './projectIo';

export type ProjectBackupKind = 'manual' | 'auto';

export interface ProjectBackupEntry {
  id: string;
  projectId: string;
  projectName: string;
  label: string;
  kind: ProjectBackupKind;
  createdAt: string;
  mapCount: number;
  assetCount: number;
  archive: ProjectArchivePayload;
}

const DB_NAME = 'forja_project_backups_db';
const DB_VERSION = 1;
const STORE_NAME = 'backups';
const FALLBACK_KEY = 'forja_project_backups_fallback_v1';
const MAX_AUTO_BACKUPS_PER_PROJECT = 12;
const MAX_TOTAL_BACKUPS_PER_PROJECT = 30;

const lastAutoBackupTimeByProject = new Map<string, number>();

function openBackupsDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error ?? new Error('Failed to open backups DB'));
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
  });
}

async function loadAllBackups(): Promise<ProjectBackupEntry[]> {
  try {
    const db = await openBackupsDatabase();
    return await new Promise<ProjectBackupEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as ProjectBackupEntry[]) : [];
        items.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        resolve(items);
      };
    });
  } catch {
    try {
      const raw = window.localStorage.getItem(FALLBACK_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return (parsed as ProjectBackupEntry[]).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    } catch {
      return [];
    }
  }
}

async function putBackupEntry(entry: ProjectBackupEntry): Promise<void> {
  try {
    const db = await openBackupsDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(entry);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve();
    });
  } catch {
    try {
      const existing = await loadAllBackups();
      const next = [entry, ...existing.filter((b) => b.id !== entry.id)].slice(0, 20);
      window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(next));
    } catch {
      // ignore fallback quota issues
    }
  }
}

export async function deleteProjectBackup(backupId: string): Promise<void> {
  try {
    const db = await openBackupsDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(backupId);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve();
    });
  } catch {
    try {
      const existing = await loadAllBackups();
      const next = existing.filter((b) => b.id !== backupId);
      window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(next));
    } catch {
      // ignore fallback errors
    }
  }
}

export async function listProjectBackups(projectId?: string): Promise<ProjectBackupEntry[]> {
  const all = await loadAllBackups();
  if (!projectId) return all;
  return all.filter((b) => b.projectId === projectId);
}

export async function createProjectBackup(
  project: GameProject,
  assets: UniversalAsset[],
  options?: {
    label?: string;
    kind?: ProjectBackupKind;
    throttleMs?: number;
  }
): Promise<ProjectBackupEntry | null> {
  const kind: ProjectBackupKind = options?.kind ?? 'manual';
  const throttleMs = options?.throttleMs ?? 0;

  if (kind === 'auto' && throttleMs > 0) {
    const lastTs = lastAutoBackupTimeByProject.get(project.id) ?? 0;
    if (Date.now() - lastTs < throttleMs) {
      return null;
    }
  }

  const now = new Date().toISOString();
  const clonedArchive = JSON.parse(
    JSON.stringify(buildProjectArchiveJson(project, assets))
  ) as ProjectArchivePayload;

  const entry: ProjectBackupEntry = {
    id: `bak-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    projectId: project.id,
    projectName: project.name,
    label:
      options?.label?.trim() ||
      (kind === 'manual' ? 'Copia manual' : 'Guardado automático'),
    kind,
    createdAt: now,
    mapCount: project.maps.length,
    assetCount: assets.length,
    archive: clonedArchive,
  };

  await putBackupEntry(entry);
  if (kind === 'auto') {
    lastAutoBackupTimeByProject.set(project.id, Date.now());
  }

  // Prune old backups for this project so storage stays bounded
  const projectBackups = await listProjectBackups(project.id);
  const autoList = projectBackups.filter((b) => b.kind === 'auto');
  if (autoList.length > MAX_AUTO_BACKUPS_PER_PROJECT) {
    for (const stale of autoList.slice(MAX_AUTO_BACKUPS_PER_PROJECT)) {
      await deleteProjectBackup(stale.id);
    }
  }
  const afterAuto = await listProjectBackups(project.id);
  if (afterAuto.length > MAX_TOTAL_BACKUPS_PER_PROJECT) {
    for (const stale of afterAuto.slice(MAX_TOTAL_BACKUPS_PER_PROJECT)) {
      await deleteProjectBackup(stale.id);
    }
  }

  return entry;
}

export function downloadBackupEntry(entry: ProjectBackupEntry): void {
  const slug =
    entry.projectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'forja-project';
  const datePart = entry.createdAt.slice(0, 16).replace(/[:T]/g, '-');
  const blob = new Blob([JSON.stringify(entry.archive, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-${datePart}.forja-project.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
