import type { UniversalAsset } from '../types/asset';

const DB_NAME = 'forja_universal_assets_db';
const DB_VERSION = 1;
const STORE_NAME = 'assets';
const FALLBACK_KEY = 'forja_universal_assets_fallback_v1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error ?? new Error('Failed to open database'));
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
  });
}

export async function loadUniversalAssets(): Promise<UniversalAsset[]> {
  try {
    const db = await openDatabase();
    return await new Promise<UniversalAsset[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as UniversalAsset[]) : [];
        items.sort(
          (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
        resolve(items);
      };
    });
  } catch {
    try {
      const raw = window.localStorage.getItem(FALLBACK_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as UniversalAsset[]) : [];
    } catch {
      return [];
    }
  }
}

export async function saveUniversalAsset(asset: UniversalAsset): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(asset);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve();
    });
  } catch {
    try {
      const existing = await loadUniversalAssets();
      const next = [asset, ...existing.filter((a) => a.id !== asset.id)];
      window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage fallback error
    }
  }
}

export async function deleteUniversalAsset(assetId: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(assetId);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve();
    });
  } catch {
    try {
      const existing = await loadUniversalAssets();
      const next = existing.filter((a) => a.id !== assetId);
      window.localStorage.setItem(FALLBACK_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage fallback error
    }
  }
}
