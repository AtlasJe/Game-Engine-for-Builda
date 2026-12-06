import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, FolderOpen, Pin, Play, Plus, Search, Settings, Trash2, Upload } from 'lucide-react';
import { AssetManagerModal } from './components/AssetManagerModal';
import { BuildaExportModal } from './components/BuildaExportModal';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { NewProjectModal } from './components/NewProjectModal';
import { ProjectSettingsModal } from './components/ProjectSettingsModal';
import { ProjectThumbnail } from './components/ProjectThumbnail';
import { ProjectViewport } from './components/ProjectViewport';
import type { UniversalAsset } from './types/asset';
import type {
  GameMap,
  GameProject,
  GameUiLayout,
  GameVariable,
  GameVariableTable,
  MapCameraMode,
  MapPlacementOverride,
  MobileControlsConfig,
  PcKeyBindings,
  ProjectFilter,
  SortOrder,
  TextureFilter,
} from './types/project';
import { normalizeObjectAnimations } from './utils/animations';
import { deleteUniversalAsset, loadUniversalAssets, saveUniversalAsset } from './utils/assetStorage';
import { normalizeCollisionBox, normalizeHitboxes } from './utils/objects';
import { normalizeObjectScripts } from './utils/scripts';
import {
  DEFAULT_MOBILE_CONTROLS,
  DEFAULT_PC_CONTROLS,
  createDefaultUiLayouts,
  normalizeMobileControls,
  normalizePcControls,
  normalizeUiLayouts,
} from './utils/ui';
import { normalizeVariables, normalizeVariableTables } from './utils/variables';

const STORAGE_KEY = 'forja_engine_projects_v1';
const LEGACY_DEFAULT_IDS = new Set(['proj-plataformas-base', 'proj-espacio-3d']);

function createDefaultMapLayers() {
  return [{ id: 'layer-1', name: 'Layer 1', visible: true, opacity: 1 }];
}

function createDefaultMap(createdAt: string): GameMap {
  return {
    id: `map-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: 'Start',
    isStart: true,
    x: 48,
    y: 48,
    backgroundColor: '#0A0B0D',
    gridSize: 32,
    gridCols: 20,
    gridRows: 15,
    cameraZoom: 1.0,
    cameraMode: 'follow-main',
    cameraFocusX: 320,
    cameraFocusY: 240,
    mainActorPlacementId: null,
    layers: createDefaultMapLayers(),
    placements: [],
    createdAt,
  };
}

function loadStoredProjects(): GameProject[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((p) => p && !LEGACY_DEFAULT_IDS.has(p.id))
        .map((p) => {
          const createdAt = String(p.createdAt ?? new Date().toISOString());
          const filter: TextureFilter =
            p.textureFilter === 'linear' || p.renderStyle === 'blur' || p.blur === true
              ? 'linear'
              : 'nearest';
          const maps: GameMap[] =
            Array.isArray(p.maps) && p.maps.length > 0
              ? p.maps.map((m: Partial<GameMap>, index: number) => ({
                  id: String(m.id ?? `map-${index}`),
                  name: String(m.name ?? `Map ${index + 1}`),
                  isStart: Boolean(m.isStart),
                  x: typeof m.x === 'number' && Number.isFinite(m.x) ? m.x : 48,
                  y: typeof m.y === 'number' && Number.isFinite(m.y) ? m.y : 48 + index * 144,
                  backgroundColor:
                    typeof m.backgroundColor === 'string' && m.backgroundColor
                      ? m.backgroundColor
                      : '#0A0B0D',
                  gridSize:
                    typeof m.gridSize === 'number' && Number.isFinite(m.gridSize)
                      ? m.gridSize
                      : 32,
                  gridCols:
                    typeof m.gridCols === 'number' && Number.isFinite(m.gridCols)
                      ? Math.max(1, Math.min(128, Math.round(m.gridCols)))
                      : 20,
                  gridRows:
                    typeof m.gridRows === 'number' && Number.isFinite(m.gridRows)
                      ? Math.max(1, Math.min(128, Math.round(m.gridRows)))
                      : 15,
                  cameraZoom:
                    typeof m.cameraZoom === 'number' && Number.isFinite(m.cameraZoom)
                      ? Math.max(0.25, Math.min(8.0, m.cameraZoom))
                      : 1.0,
                  cameraMode:
                    m.cameraMode === 'static' || m.cameraMode === 'drag' || m.cameraMode === 'follow-main'
                      ? (m.cameraMode as MapCameraMode)
                      : 'follow-main',
                  cameraFocusX:
                    typeof m.cameraFocusX === 'number' && Number.isFinite(m.cameraFocusX)
                      ? m.cameraFocusX
                      : undefined,
                  cameraFocusY:
                    typeof m.cameraFocusY === 'number' && Number.isFinite(m.cameraFocusY)
                      ? m.cameraFocusY
                      : undefined,
                  mainActorPlacementId:
                    typeof m.mainActorPlacementId === 'string' && m.mainActorPlacementId
                      ? m.mainActorPlacementId
                      : null,
                  layers:
                    Array.isArray(m.layers) && m.layers.length > 0
                      ? m.layers.map((l, lIdx) => ({
                          id: String(l?.id ?? `layer-${lIdx + 1}`),
                          name: String(l?.name ?? `Layer ${lIdx + 1}`),
                          visible: l?.visible !== false,
                          opacity:
                            typeof l?.opacity === 'number' && Number.isFinite(l.opacity)
                              ? Math.max(0, Math.min(1, l.opacity))
                              : 1,
                          locked: Boolean(l?.locked),
                        }))
                      : createDefaultMapLayers(),
                  placements: Array.isArray(m.placements) ? m.placements : [],
                  createdAt: String(m.createdAt ?? createdAt),
                }))
              : [createDefaultMap(createdAt)];

          if (!maps.some((m) => m.isStart) && maps.length > 0) {
            maps[0] = { ...maps[0], isStart: true };
          }

          const { uiLayouts, activeUiLayoutId } = normalizeUiLayouts(
            p.uiLayouts,
            p.activeUiLayoutId
          );

          return {
            id: String(p.id),
            name: String(p.name ?? 'Project'),
            description: String(p.description ?? ''),
            textureFilter: filter,
            logoDataUrl: typeof p.logoDataUrl === 'string' ? p.logoDataUrl : undefined,
            maps,
            uiLayouts,
            activeUiLayoutId,
            pcControls: normalizePcControls(p.pcControls),
            mobileControls: normalizeMobileControls(p.mobileControls),
            variables: normalizeVariables(p.variables),
            variableTables: normalizeVariableTables(p.variableTables),
            pinned: Boolean(p.pinned),
            createdAt,
            lastOpenedAt: String(p.lastOpenedAt ?? createdAt),
          };
        });
    }
    return [];
  } catch {
    return [];
  }
}

function formatDateCompact(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return `Today ${date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })}`;
  }

  return date.toLocaleDateString('en-US', {
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
  });
}

function formatTextureFilterLabel(filter: TextureFilter): string {
  return filter === 'linear' ? 'Linear' : 'Nearest';
}

export default function App() {
  const [projects, setProjects] = useState<GameProject[]>(loadStoredProjects);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => {
    const initial = loadStoredProjects();
    return initial[0]?.id ?? null;
  });
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('recent');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [settingsProjectId, setSettingsProjectId] = useState<string | null>(null);
  const [exportProjectId, setExportProjectId] = useState<string | null>(null);
  const [projectToDelete, setProjectToDelete] = useState<GameProject | null>(null);
  const [universalAssets, setUniversalAssets] = useState<UniversalAsset[]>([]);
  const [isAssetManagerOpen, setIsAssetManagerOpen] = useState(false);

  useEffect(() => {
    loadUniversalAssets().then(setUniversalAssets);
  }, []);

  useEffect(() => {
    const handleGlobalWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };

    const handleGesture = (e: Event) => {
      e.preventDefault();
    };

    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          (target.tagName === 'INPUT' &&
            !['button', 'checkbox', 'radio', 'range', 'color', 'submit'].includes(
              (target as HTMLInputElement).type
            )) ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
    };

    const handleKeyDownZoom = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '-' || e.key === '=' || e.key === '0')) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        e.preventDefault();
      }
    };

    window.addEventListener('wheel', handleGlobalWheel, { passive: false });
    window.addEventListener('gesturestart', handleGesture, { passive: false });
    window.addEventListener('gesturechange', handleGesture, { passive: false });
    window.addEventListener('gestureend', handleGesture, { passive: false });
    window.addEventListener('keydown', handleKeyDownZoom);
    document.addEventListener('contextmenu', handleContextMenu);

    return () => {
      window.removeEventListener('wheel', handleGlobalWheel);
      window.removeEventListener('gesturestart', handleGesture);
      window.removeEventListener('gesturechange', handleGesture);
      window.removeEventListener('gestureend', handleGesture);
      window.removeEventListener('keydown', handleKeyDownZoom);
      document.removeEventListener('contextmenu', handleContextMenu);
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    } catch {
      // Ignore storage quota errors
    }
  }, [projects]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId]
  );

  const settingsProject = useMemo(
    () => projects.find((p) => p.id === settingsProjectId) ?? null,
    [projects, settingsProjectId]
  );

  const exportProject = useMemo(
    () => projects.find((p) => p.id === exportProjectId) ?? null,
    [projects, exportProjectId]
  );

  const filteredProjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const matching = projects.filter((project) => {
      if (projectFilter === 'pinned' && !project.pinned) return false;

      if (!query) return true;
      return (
        project.name.toLowerCase().includes(query) ||
        project.description.toLowerCase().includes(query)
      );
    });

    return [...matching].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortOrder === 'name') {
        return a.name.localeCompare(b.name, 'en');
      }
      return new Date(b.lastOpenedAt).getTime() - new Date(a.lastOpenedAt).getTime();
    });
  }, [projects, searchQuery, projectFilter, sortOrder]);

  const selectedProject = useMemo(() => {
    return (
      filteredProjects.find((p) => p.id === selectedProjectId) ??
      filteredProjects[0] ??
      null
    );
  }, [filteredProjects, selectedProjectId]);

  const handleOpenProject = (projectId: string) => {
    const nowIso = new Date().toISOString();
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, lastOpenedAt: nowIso } : p))
    );
    setSelectedProjectId(projectId);
    setActiveProjectId(projectId);
  };

  const handleCreateProject = (input: {
    name: string;
    description: string;
    textureFilter: TextureFilter;
    logoDataUrl?: string;
  }) => {
    const nowIso = new Date().toISOString();
    const { uiLayouts, activeUiLayoutId } = createDefaultUiLayouts();
    const newProject: GameProject = {
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: input.name,
      description: input.description,
      textureFilter: input.textureFilter,
      logoDataUrl: input.logoDataUrl,
      maps: [createDefaultMap(nowIso)],
      uiLayouts,
      activeUiLayoutId,
      pcControls: { ...DEFAULT_PC_CONTROLS },
      mobileControls: { ...DEFAULT_MOBILE_CONTROLS },
      variables: [],
      variableTables: [],
      pinned: false,
      createdAt: nowIso,
      lastOpenedAt: nowIso,
    };

    setProjects((prev) => [newProject, ...prev]);
    setSelectedProjectId(newProject.id);
    setIsCreateModalOpen(false);
    setActiveProjectId(newProject.id);
  };

  const handleUpdateProjectVariables = useCallback(
    (
      projectId: string,
      variables: GameVariable[],
      variableTables: GameVariableTable[]
    ) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                variables: normalizeVariables(variables),
                variableTables: normalizeVariableTables(variableTables),
              }
            : p
        )
      );
    },
    []
  );

  const handleSaveProjectSettings = (
    projectId: string,
    updates: {
      name: string;
      description: string;
      textureFilter: TextureFilter;
      logoDataUrl?: string;
      uiLayouts: GameUiLayout[];
      activeUiLayoutId: string;
      pcControls: PcKeyBindings;
      mobileControls: MobileControlsConfig;
      variables?: GameVariable[];
      variableTables?: GameVariableTable[];
    }
  ) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              name: updates.name,
              description: updates.description,
              textureFilter: updates.textureFilter,
              logoDataUrl: updates.logoDataUrl,
              uiLayouts: updates.uiLayouts,
              activeUiLayoutId: updates.activeUiLayoutId,
              pcControls: updates.pcControls,
              mobileControls: updates.mobileControls,
              ...(updates.variables !== undefined ? { variables: updates.variables } : {}),
              ...(updates.variableTables !== undefined
                ? { variableTables: updates.variableTables }
                : {}),
            }
          : p
      )
    );
    setSettingsProjectId(null);
  };

  const handleAddMap = (
    projectId: string,
    name: string,
    x: number,
    y: number,
    gridCols = 20,
    gridRows = 15
  ) => {
    const nowIso = new Date().toISOString();
    const newMap: GameMap = {
      id: `map-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      isStart: false,
      x,
      y,
      backgroundColor: '#0A0B0D',
      gridSize: 32,
      gridCols,
      gridRows,
      cameraZoom: 1.0,
      cameraMode: 'follow-main',
      cameraFocusX: Math.round((gridCols * 32) / 2),
      cameraFocusY: Math.round((gridRows * 32) / 2),
      mainActorPlacementId: null,
      layers: createDefaultMapLayers(),
      placements: [],
      createdAt: nowIso,
    };
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId ? { ...p, maps: [...p.maps, newMap] } : p
      )
    );
  };

  const handleMoveMap = useCallback((projectId: string, mapId: string, x: number, y: number) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              maps: p.maps.map((m) => (m.id === mapId ? { ...m, x, y } : m)),
            }
          : p
      )
    );
  }, []);

  const handleUpdateMap = (
    projectId: string,
    mapId: string,
    updates: {
      name: string;
      isStart: boolean;
      backgroundColor?: string;
      cameraZoom?: number;
      cameraMode?: MapCameraMode;
      cameraFocusX?: number;
      cameraFocusY?: number;
      mainActorPlacementId?: string | null;
    }
  ) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          maps: p.maps.map((m) => {
            if (m.id === mapId) {
              return {
                ...m,
                name: updates.name,
                isStart: updates.isStart ? true : m.isStart,
                backgroundColor:
                  typeof updates.backgroundColor === 'string' && updates.backgroundColor
                    ? updates.backgroundColor
                    : m.backgroundColor,
                cameraZoom:
                  typeof updates.cameraZoom === 'number' && Number.isFinite(updates.cameraZoom)
                    ? Math.max(0.25, Math.min(8.0, updates.cameraZoom))
                    : m.cameraZoom ?? 1.0,
                cameraMode: updates.cameraMode ?? m.cameraMode ?? 'follow-main',
                cameraFocusX:
                  typeof updates.cameraFocusX === 'number' && Number.isFinite(updates.cameraFocusX)
                    ? updates.cameraFocusX
                    : m.cameraFocusX,
                cameraFocusY:
                  typeof updates.cameraFocusY === 'number' && Number.isFinite(updates.cameraFocusY)
                    ? updates.cameraFocusY
                    : m.cameraFocusY,
                mainActorPlacementId:
                  updates.mainActorPlacementId !== undefined
                    ? updates.mainActorPlacementId
                    : m.mainActorPlacementId,
              };
            }
            return updates.isStart ? { ...m, isStart: false } : m;
          }),
        };
      })
    );
  };

  const handleUpdateMapData = useCallback(
    (
      projectId: string,
      mapId: string,
      updates: Partial<
        Pick<
          GameMap,
          | 'backgroundColor'
          | 'gridSize'
          | 'gridCols'
          | 'gridRows'
          | 'cameraZoom'
          | 'cameraMode'
          | 'cameraFocusX'
          | 'cameraFocusY'
          | 'mainActorPlacementId'
          | 'layers'
          | 'placements'
        >
      >
    ) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                maps: p.maps.map((m) =>
                  m.id === mapId ? { ...m, ...updates } : m
                ),
              }
            : p
        )
      );
    },
    []
  );

  const handleDeleteMap = (projectId: string, mapId: string) => {
    setProjects((prev) =>
      prev.map((p) => {
        if (p.id !== projectId) return p;
        const remaining = p.maps.filter((m) => m.id !== mapId);
        if (remaining.length > 0 && !remaining.some((m) => m.isStart)) {
          remaining[0] = { ...remaining[0], isStart: true };
        }
        return { ...p, maps: remaining };
      })
    );
  };

  const handleTogglePin = (projectId: string) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, pinned: !p.pinned } : p))
    );
  };

  const handleDuplicateProject = (project: GameProject) => {
    const nowIso = new Date().toISOString();
    const copy: GameProject = {
      ...project,
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${project.name} (copy)`,
      maps: project.maps.map((m, idx) => ({
        ...m,
        id: `map-${Date.now()}-${idx}`,
        layers: m.layers.map((l) => ({ ...l })),
        placements: m.placements.map((pl) => ({
          ...pl,
          override: pl.override
            ? {
                ...pl.override,
                characterConfig: pl.override.characterConfig
                  ? { ...pl.override.characterConfig }
                  : undefined,
                collisionBox: pl.override.collisionBox
                  ? { ...pl.override.collisionBox }
                  : undefined,
                hitboxes: pl.override.hitboxes
                  ? normalizeHitboxes(pl.override.hitboxes)
                  : undefined,
                scripts: pl.override.scripts
                  ? normalizeObjectScripts(pl.override.scripts)
                  : undefined,
                animations: pl.override.animations
                  ? normalizeObjectAnimations(
                      pl.override.animations,
                      pl.override.objectType ?? 'block'
                    )
                  : undefined,
              }
            : undefined,
        })),
      })),
      uiLayouts: project.uiLayouts.map((layout) => ({
        ...layout,
        elements: layout.elements.map((el) => ({
          ...el,
          scripts: el.scripts ? normalizeObjectScripts(el.scripts) : undefined,
        })),
      })),
      pcControls: { ...project.pcControls },
      mobileControls: { ...project.mobileControls },
      variables: normalizeVariables(project.variables),
      variableTables: normalizeVariableTables(project.variableTables),
      pinned: false,
      createdAt: nowIso,
      lastOpenedAt: nowIso,
    };
    setProjects((prev) => [copy, ...prev]);
    setSelectedProjectId(copy.id);
  };

  const handleConfirmDelete = (projectId: string) => {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== projectId);
      if (selectedProjectId === projectId) {
        setSelectedProjectId(next[0]?.id ?? null);
      }
      return next;
    });
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
    }
    if (settingsProjectId === projectId) {
      setSettingsProjectId(null);
    }
    setProjectToDelete(null);
  };

  const handleSaveUniversalAsset = async (asset: UniversalAsset) => {
    await saveUniversalAsset(asset);
    setUniversalAssets((prev) => {
      const next = [asset, ...prev.filter((a) => a.id !== asset.id)];
      return next.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
    });
  };

  const handleDeleteUniversalAsset = async (assetId: string) => {
    const target = universalAssets.find((a) => a.id === assetId);
    if (target?.kind === 'object') {
      setProjects((prev) =>
        prev.map((project) => ({
          ...project,
          maps: project.maps.map((m) => {
            const hasAffected = m.placements.some((p) => p.objectId === assetId);
            if (!hasAffected) return m;
            return {
              ...m,
              placements: m.placements.map((p) => {
                if (p.objectId !== assetId) return p;
                const ov = p.override ?? {};
                const effectiveType =
                  ov.objectType !== undefined ? ov.objectType : target.objectType ?? 'block';
                const nextOverride: MapPlacementOverride = {
                  ...ov,
                  name: ov.name !== undefined ? ov.name : target.name,
                  objectType: effectiveType,
                  spriteAssetId:
                    'spriteAssetId' in ov ? ov.spriteAssetId : target.spriteAssetId ?? null,
                  characterConfig:
                    ov.characterConfig ?? target.characterConfig
                      ? { ...(ov.characterConfig ?? target.characterConfig)! }
                      : undefined,
                  collisionBox:
                    ov.collisionBox ?? target.collisionBox
                      ? normalizeCollisionBox(ov.collisionBox ?? target.collisionBox, effectiveType)
                      : undefined,
                  hitboxes:
                    ov.hitboxes ?? target.hitboxes
                      ? normalizeHitboxes(ov.hitboxes ?? target.hitboxes)
                      : undefined,
                  scripts:
                    ov.scripts ?? target.scripts
                      ? normalizeObjectScripts(ov.scripts ?? target.scripts)
                      : undefined,
                  animations:
                    ov.animations ?? target.animations
                      ? normalizeObjectAnimations(
                          ov.animations ?? target.animations,
                          effectiveType
                        )
                      : undefined,
                };
                return {
                  ...p,
                  objectId: '',
                  override: nextOverride,
                };
              }),
            };
          }),
        }))
      );
    }
    await deleteUniversalAsset(assetId);
    setUniversalAssets((prev) => prev.filter((a) => a.id !== assetId));
  };

  return (
    <>
      {activeProject ? (
        <ProjectViewport
          project={activeProject}
          universalAssets={universalAssets}
          onBack={() => setActiveProjectId(null)}
          onOpenAssets={() => setIsAssetManagerOpen(true)}
          onOpenProjectSettings={() => setSettingsProjectId(activeProject.id)}
          onSaveAsset={handleSaveUniversalAsset}
          onDeleteAsset={handleDeleteUniversalAsset}
          onUpdateVariables={(variables, variableTables) =>
            handleUpdateProjectVariables(activeProject.id, variables, variableTables)
          }
          onAddMap={(name, x, y, cols, rows) =>
            handleAddMap(activeProject.id, name, x, y, cols, rows)
          }
          onMoveMap={(mapId, x, y) => handleMoveMap(activeProject.id, mapId, x, y)}
          onUpdateMap={(mapId, updates) =>
            handleUpdateMap(activeProject.id, mapId, updates)
          }
          onUpdateMapData={(mapId, updates) =>
            handleUpdateMapData(activeProject.id, mapId, updates)
          }
          onDeleteMap={(mapId) => handleDeleteMap(activeProject.id, mapId)}
        />
      ) : (
        <div className="min-h-screen flex flex-col bg-[#18191B] text-[#E5E7EB]">
          <header className="h-12 px-4 sm:px-5 bg-[#1F2023] border-b border-[#2D2F34] flex items-center justify-between gap-8 shrink-0">
            <span className="text-sm font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
              Forja
            </span>

            <span className="text-xs text-[#9CA3AF] whitespace-nowrap">
              Projects (<span className="font-mono tabular-nums text-[#E5E7EB]">{projects.length}</span>)
            </span>

            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>New Project</span>
            </button>
          </header>

          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-4 sm:px-5 py-2.5 bg-[#1B1C1F] border-b border-[#2A2C31] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-64">
                  <Search
                    className="w-3.5 h-3.5 text-[#8B93A1] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter projects..."
                    aria-label="Filter projects"
                    className="w-full h-8 pl-8 pr-2.5 bg-[#141517] border border-[#2E3036] rounded-[3px] text-xs text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
                  />
                </div>

                <div
                  className="flex items-center border border-[#2E3036] rounded-[3px] bg-[#141517] p-0.5"
                  role="group"
                  aria-label="Filter projects"
                >
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'pinned', label: 'Pinned' },
                    ] as { id: ProjectFilter; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setProjectFilter(tab.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-[2px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        projectFilter === tab.id
                          ? 'bg-[#2E3138] text-white'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAssetManagerOpen(true)}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 bg-[#141517] hover:bg-[#24262C] border border-[#2E3036] rounded-[3px] text-xs font-medium text-[#E5E7EB] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Assets ({universalAssets.length})</span>
                </button>

                <label htmlFor="sort-select" className="text-xs text-[#9CA3AF] whitespace-nowrap">
                  Sort:
                </label>
                <select
                  id="sort-select"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                  className="h-8 px-2.5 bg-[#141517] border border-[#2E3036] rounded-[3px] text-xs text-[#E5E7EB] focus:outline-none focus:border-[#9CA3AF]"
                >
                  <option value="recent">Last opened</option>
                  <option value="name">Name</option>
                </select>
              </div>
            </div>

            <div className="flex-1 flex flex-col lg:flex-row min-h-0">
              <main className="flex-1 min-w-0 overflow-y-auto">
                {projects.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm font-medium text-white">No saved projects</p>
                    <p className="text-xs text-[#9CA3AF]">
                      Create a new project to start building your game.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsCreateModalOpen(true)}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Create Project</span>
                    </button>
                  </div>
                ) : filteredProjects.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm font-medium text-white">No matches found</p>
                    <p className="text-xs text-[#9CA3AF]">
                      No projects match the current filter or search query.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setProjectFilter('all');
                      }}
                      className="h-8 px-3 text-xs font-medium text-[#E5E7EB] bg-[#282A2F] hover:bg-[#32353B] border border-[#383B42] rounded-[3px] transition-colors cursor-pointer"
                    >
                      Reset filters
                    </button>
                  </div>
                ) : (
                  <ul className="divide-y divide-[#25272B]" aria-label="Project list">
                    {filteredProjects.map((project) => {
                      const isSelected = selectedProject?.id === project.id;
                      return (
                        <li
                          key={project.id}
                          onClick={() => setSelectedProjectId(project.id)}
                          onDoubleClick={() => handleOpenProject(project.id)}
                          className={`px-4 sm:px-5 py-3 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                            isSelected ? 'bg-[#23252A]' : 'hover:bg-[#1E2024]'
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <ProjectThumbnail
                              textureFilter={project.textureFilter}
                              logoDataUrl={project.logoDataUrl}
                              alt={`${project.name} logo`}
                              className="w-20 h-12 shrink-0"
                            />

                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-white truncate">
                                  {project.name}
                                </span>
                                {project.pinned && (
                                  <Pin
                                    className="w-3 h-3 text-[#D1D5DB] shrink-0"
                                    aria-label="Pinned"
                                  />
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#9CA3AF]">
                                <span>{formatTextureFilterLabel(project.textureFilter)}</span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {project.maps.length} {project.maps.length === 1 ? 'map' : 'maps'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="tabular-nums">
                                  {formatDateCompact(project.lastOpenedAt)}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-1.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => setSettingsProjectId(project.id)}
                              aria-label={`Settings for ${project.name}`}
                              title="Settings"
                              className="inline-flex items-center justify-center w-8 h-8 bg-[#24262B] hover:bg-[#2E3138] border border-[#32343A] text-[#D1D5DB] hover:text-white rounded-[3px] transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
                            >
                              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenProject(project.id)}
                              className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#2E3138] hover:bg-[#3A3E47] border border-[#424650] text-white text-xs font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
                            >
                              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                              <span>Open</span>
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </main>

              <aside
                className="w-full lg:w-[300px] shrink-0 bg-[#1B1C1F] border-t lg:border-t-0 lg:border-l border-[#2B2D32] p-4 sm:p-5 flex flex-col justify-between gap-6"
                aria-label="Selected project details"
              >
                {selectedProject ? (
                  <div className="space-y-4">
                    <ProjectThumbnail
                      textureFilter={selectedProject.textureFilter}
                      logoDataUrl={selectedProject.logoDataUrl}
                      alt={`${selectedProject.name} logo`}
                      className="w-full aspect-[16/10]"
                    />

                    <div className="space-y-1">
                      <h2 className="text-base font-semibold text-white break-words">
                        {selectedProject.name}
                      </h2>
                      <p className="text-xs text-[#9CA3AF] leading-relaxed">
                        {selectedProject.description || 'No description.'}
                      </p>
                    </div>

                    <dl className="border-t border-[#2A2C31] pt-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-4">
                        <dt className="text-[#8B93A1]">Texture Filter</dt>
                        <dd className="font-mono text-[#E5E7EB]">
                          {formatTextureFilterLabel(selectedProject.textureFilter)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <dt className="text-[#8B93A1]">Maps</dt>
                        <dd className="font-mono tabular-nums text-[#E5E7EB]">
                          {selectedProject.maps.length}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <dt className="text-[#8B93A1]">Created</dt>
                        <dd className="font-mono tabular-nums text-[#E5E7EB]">
                          {formatDateCompact(selectedProject.createdAt)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <dt className="text-[#8B93A1]">Last opened</dt>
                        <dd className="font-mono tabular-nums text-[#E5E7EB]">
                          {formatDateCompact(selectedProject.lastOpenedAt)}
                        </dd>
                      </div>
                    </dl>

                    <div className="pt-2 space-y-2">
                      <button
                        type="button"
                        onClick={() => handleOpenProject(selectedProject.id)}
                        className="w-full h-9 inline-flex items-center justify-center gap-2 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Open Project</span>
                      </button>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSettingsProjectId(selectedProject.id)}
                          className="h-8 inline-flex items-center justify-center gap-1.5 bg-[#24262B] hover:bg-[#2E3138] border border-[#32343A] text-xs font-medium text-[#E5E7EB] hover:text-white rounded-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
                        >
                          <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Settings</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setExportProjectId(selectedProject.id)}
                          className="h-8 inline-flex items-center justify-center gap-1.5 bg-[#24262B] hover:bg-[#2E3138] border border-[#32343A] text-xs font-medium text-[#E5E7EB] hover:text-white rounded-[3px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
                        >
                          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Export</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(selectedProject.id)}
                          className="h-8 inline-flex items-center justify-center gap-1.5 bg-[#24262B] hover:bg-[#2E3138] border border-[#32343A] text-xs text-[#D1D5DB] hover:text-white rounded-[3px] transition-colors cursor-pointer"
                        >
                          <Pin className="w-3 h-3" aria-hidden="true" />
                          <span>{selectedProject.pinned ? 'Unpin' : 'Pin'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDuplicateProject(selectedProject)}
                          className="h-8 inline-flex items-center justify-center gap-1.5 bg-[#24262B] hover:bg-[#2E3138] border border-[#32343A] text-xs text-[#D1D5DB] hover:text-white rounded-[3px] transition-colors cursor-pointer"
                        >
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          <span>Clone</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setProjectToDelete(selectedProject)}
                          className="h-8 inline-flex items-center justify-center gap-1.5 bg-[#24262B] hover:bg-[#3A2224] border border-[#32343A] hover:border-[#7F1D1D] text-xs text-[#D1D5DB] hover:text-[#FCA5A5] rounded-[3px] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-[#8B93A1]">
                    Select a project from the list to view its details or open it.
                  </div>
                )}
              </aside>
            </div>
          </div>

          <NewProjectModal
            isOpen={isCreateModalOpen}
            onClose={() => setIsCreateModalOpen(false)}
            onCreate={handleCreateProject}
          />

          <DeleteConfirmModal
            project={projectToDelete}
            onCancel={() => setProjectToDelete(null)}
            onConfirm={handleConfirmDelete}
          />
        </div>
      )}

      <ProjectSettingsModal
        project={settingsProject}
        universalAssets={universalAssets}
        onSaveAsset={handleSaveUniversalAsset}
        onClose={() => setSettingsProjectId(null)}
        onSave={handleSaveProjectSettings}
      />

      <AssetManagerModal
        isOpen={isAssetManagerOpen}
        assets={universalAssets}
        onClose={() => setIsAssetManagerOpen(false)}
        onSaveAsset={handleSaveUniversalAsset}
        onDeleteAsset={handleDeleteUniversalAsset}
      />

      <BuildaExportModal
        project={exportProject}
        universalAssets={universalAssets}
        onClose={() => setExportProjectId(null)}
      />
    </>
  );
}
