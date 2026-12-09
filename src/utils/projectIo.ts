import type { UniversalAsset } from '../types/asset';
import type { GameProject } from '../types/project';
import { normalizeObjectAnimations } from './animations';
import { normalizeComponents } from './components';
import {
  normalizeCharacterConfig,
  normalizeChildObjects,
  normalizeCollisionBox,
  normalizeGameTeams,
  normalizeHitboxes,
  normalizeLocalAttributes,
} from './objects';
import { normalizeObjectScripts } from './scripts';
import { normalizeMobileControls, normalizePcControls, normalizeUiLayouts } from './ui';
import { normalizeVariableTables, reconcileVariableSets } from './variables';

export interface ProjectArchivePayload {
  format: 'forja-project-backup';
  version: 1;
  exportedAt: string;
  project: GameProject;
  assets: UniversalAsset[];
}

export function buildProjectArchiveJson(
  project: GameProject,
  assets: UniversalAsset[]
): ProjectArchivePayload {
  return {
    format: 'forja-project-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    project,
    assets,
  };
}

export function downloadProjectArchiveFile(
  project: GameProject,
  assets: UniversalAsset[]
): void {
  const payload = buildProjectArchiveJson(project, assets);
  const slug =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'forja-project';
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}-backup.forja-project.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const downloadProjectExportFile = downloadProjectArchiveFile;

export function parseImportedProjectText(
  rawText: string
): { project: GameProject; assets: UniversalAsset[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid project file.');
  }

  const record = parsed as Record<string, unknown>;
  const rawProj = (
    record.project && typeof record.project === 'object' ? record.project : record
  ) as GameProject;

  if (!rawProj || !Array.isArray(rawProj.maps) || rawProj.maps.length === 0) {
    throw new Error('Project file has no valid maps.');
  }

  const now = new Date().toISOString();
  const uiLayouts = normalizeUiLayouts(rawProj.uiLayouts);
  const { groups: variableGroups, variables } = reconcileVariableSets(
    rawProj.variableGroups,
    rawProj.variables
  );

  const normalizedProject: GameProject = {
    ...rawProj,
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: typeof rawProj.name === 'string' && rawProj.name.trim() ? rawProj.name.trim() : 'Imported Project',
    description: typeof rawProj.description === 'string' ? rawProj.description : '',
    textureFilter: rawProj.textureFilter === 'linear' ? 'linear' : 'nearest',
    orientation:
      rawProj.orientation === 'landscape' || rawProj.orientation === 'portrait'
        ? rawProj.orientation
        : 'responsive',
    pcControls: normalizePcControls(rawProj.pcControls),
    mobileControls: normalizeMobileControls(rawProj.mobileControls),
    teams: normalizeGameTeams(rawProj.teams),
    uiLayouts,
    activeUiLayoutId:
      uiLayouts.find((l) => l.id === rawProj.activeUiLayoutId)?.id ?? uiLayouts[0].id,
    variableGroups,
    variables,
    variableTables: normalizeVariableTables(rawProj.variableTables),
    maps: rawProj.maps.map((m) => ({
      ...m,
      scripts: normalizeObjectScripts(m.scripts),
      placements: Array.isArray(m.placements)
        ? m.placements.map((pl) => ({
            ...pl,
            override: pl.override
              ? {
                  ...pl.override,
                  components: normalizeComponents(pl.override.components),
                  childObjects: normalizeChildObjects(pl.override.childObjects),
                  scripts: normalizeObjectScripts(pl.override.scripts),
                  animations: normalizeObjectAnimations(pl.override.animations),
                  localAttributes: normalizeLocalAttributes(pl.override.localAttributes),
                }
              : undefined,
          }))
        : [],
    })),
    pinned: false,
    lastOpenedAt: now,
    createdAt: rawProj.createdAt || now,
    updatedAt: now,
  };

  const rawAssets = Array.isArray(record.assets)
    ? (record.assets as UniversalAsset[])
    : [];
  const normalizedAssets = rawAssets
    .filter((a) => a && typeof a === 'object' && typeof a.id === 'string')
    .map((a) => ({
      ...a,
      team:
        a.kind === 'object' && a.objectType === 'decoration'
          ? ''
          : typeof a.team === 'string'
          ? a.team.trim()
          : '',
      components: a.kind === 'object' ? normalizeComponents(a.components) : undefined,
      childObjects: a.kind === 'object' ? normalizeChildObjects(a.childObjects) : undefined,
      characterConfig:
        a.kind === 'object' && (a.objectType === 'character' || a.objectType === 'prop')
          ? normalizeCharacterConfig(a.characterConfig, a.objectType)
          : undefined,
      collisionBox:
        a.kind === 'object'
          ? normalizeCollisionBox(a.collisionBox, a.objectType)
          : undefined,
      hitboxes:
        a.kind === 'object'
          ? a.objectType === 'decoration'
            ? []
            : normalizeHitboxes(a.hitboxes)
          : undefined,
      scripts: a.kind === 'object' ? normalizeObjectScripts(a.scripts) : undefined,
      animations:
        a.kind === 'object'
          ? normalizeObjectAnimations(a.animations, a.objectType)
          : undefined,
      localAttributes:
        a.kind === 'object' ? normalizeLocalAttributes(a.localAttributes) : undefined,
    }));

  return {
    project: normalizedProject,
    assets: normalizedAssets,
  };
}

export async function parseProjectArchiveFile(
  file: File
): Promise<{ project: GameProject; assets: UniversalAsset[] }> {
  const text = await file.text();
  return parseImportedProjectText(text);
}
