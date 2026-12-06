import type { ObjectScript, ScriptBackpackItem } from '../types/asset';

const BACKPACK_STORAGE_KEY = 'forja_script_backpack_v1';

export function createObjectScript(name?: string, enabled = true): ObjectScript {
  const now = new Date().toISOString();
  return {
    id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: (name ?? '').trim() || 'New Script',
    enabled,
    createdAt: now,
    updatedAt: now,
  };
}

export function cloneObjectScript(script: ObjectScript, nameOverride?: string): ObjectScript {
  const now = new Date().toISOString();
  return {
    id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: (nameOverride ?? `${script.name} Copy`).trim() || 'Script Copy',
    enabled: script.enabled,
    createdAt: now,
    updatedAt: now,
  };
}

export function normalizeObjectScripts(list?: ObjectScript[] | null): ObjectScript[] {
  if (!Array.isArray(list)) return [];
  const now = new Date().toISOString();
  return list
    .filter((item) => item && typeof item === 'object')
    .map((item, idx) => ({
      id: String(item.id || `scr-${idx}-${Date.now()}`),
      name: String(item.name || `Script ${idx + 1}`).trim() || `Script ${idx + 1}`,
      enabled: item.enabled !== false,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : now,
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : now,
    }));
}

export function loadScriptBackpack(): ScriptBackpackItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BACKPACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = new Date().toISOString();
    return parsed
      .filter((item) => item && typeof item === 'object')
      .map((item, idx) => ({
        id: String(item.id || `bp-${idx}-${Date.now()}`),
        name: String(item.name || `Saved Script ${idx + 1}`).trim() || `Saved Script ${idx + 1}`,
        enabled: item.enabled !== false,
        savedAt: typeof item.savedAt === 'string' ? item.savedAt : now,
        sourceObjectName:
          typeof item.sourceObjectName === 'string' && item.sourceObjectName.trim()
            ? item.sourceObjectName.trim()
            : undefined,
      }));
  } catch {
    return [];
  }
}

export function persistScriptBackpack(items: ScriptBackpackItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BACKPACK_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function addScriptToBackpack(
  script: ObjectScript,
  sourceObjectName?: string
): ScriptBackpackItem[] {
  const current = loadScriptBackpack();
  const nextItem: ScriptBackpackItem = {
    id: `bp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: script.name.trim() || 'Saved Script',
    enabled: script.enabled,
    savedAt: new Date().toISOString(),
    sourceObjectName: sourceObjectName?.trim() || undefined,
  };
  const next = [nextItem, ...current];
  persistScriptBackpack(next);
  return next;
}

export function createObjectScriptFromBackpackItem(item: ScriptBackpackItem): ObjectScript {
  const now = new Date().toISOString();
  return {
    id: `scr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: item.name.trim() || 'Script',
    enabled: item.enabled,
    createdAt: now,
    updatedAt: now,
  };
}
