import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FolderOpen,
  Lock,
  Mail,
  Pin,
  Play,
  Plus,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AssetManagerModal } from './components/AssetManagerModal';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { FeedbackModal } from './components/FeedbackModal';
import { NewProjectModal } from './components/NewProjectModal';
import { ProjectSettingsModal } from './components/ProjectSettingsModal';
import { ProjectThumbnail } from './components/ProjectThumbnail';
import { ProjectViewport } from './components/ProjectViewport';
import type { CustomComponentDefinition, UniversalAsset } from './types/asset';
import type {
  GameMap,
  GameOrientation,
  GameProject,
  GameTeam,
  GameUiLayout,
  GameVariable,
  GameVariableGroup,
  GameVariableTable,
  MapCameraMode,
  MapLayer,
  MapPlacementOverride,
  MobileControlsConfig,
  PcKeyBindings,
  ProjectFilter,
  SortOrder,
  TextureFilter,
} from './types/project';
import { normalizeObjectAnimations } from './utils/animations';
import { deleteUniversalAsset, loadUniversalAssets, saveUniversalAsset } from './utils/assetStorage';
import {
  normalizeComponents,
  normalizeCustomComponentDefinitions,
} from './utils/components';
import {
  normalizeChildObjects,
  normalizeCollisionBox,
  normalizeGameTeams,
  normalizeHitboxes,
  normalizeLocalAttributes,
} from './utils/objects';
import { createProjectBackup } from './utils/projectBackups';
import {
  downloadProjectExportFile,
  parseImportedProjectText,
} from './utils/projectIo';
import { normalizeObjectScripts } from './utils/scripts';
import {
  DEFAULT_MOBILE_CONTROLS,
  DEFAULT_PC_CONTROLS,
  createDefaultUiLayouts,
  normalizeMobileControls,
  normalizePcControls,
  normalizeUiLayouts,
} from './utils/ui';
import {
  normalizeVariableTables,
  reconcileVariableSets,
} from './utils/variables';

const STORAGE_KEY = 'forja_engine_projects_v1';
const LEGACY_DEFAULT_IDS = new Set(['proj-plataformas-base', 'proj-espacio-3d']);

function createDefaultMapLayers(): MapLayer[] {
  return [
    {
      id: 'layer-1',
      name: 'Layer 1',
      visible: true,
      opacity: 1,
      parallaxX: 1,
      parallaxY: 1,
    },
  ];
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
    cameraConstrained: true,
    resetOnExit: false,
    mirrorMode: false,
    mainActorPlacementId: null,
    layers: createDefaultMapLayers(),
    placements: [],
    scripts: [],
    components: [],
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
                  cameraConstrained: m.cameraConstrained !== false,
                  resetOnExit: Boolean(m.resetOnExit),
                  mirrorMode: Boolean(m.mirrorMode),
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
                          parallaxX:
                            typeof l?.parallaxX === 'number' && Number.isFinite(l.parallaxX)
                              ? Math.max(0, Math.min(3, Math.round(l.parallaxX * 100) / 100))
                              : 1,
                          parallaxY:
                            typeof l?.parallaxY === 'number' && Number.isFinite(l.parallaxY)
                              ? Math.max(0, Math.min(3, Math.round(l.parallaxY * 100) / 100))
                              : 1,
                        }))
                      : createDefaultMapLayers(),
                  placements: Array.isArray(m.placements) ? m.placements : [],
                  scripts: normalizeObjectScripts(m.scripts),
                  components: normalizeComponents(m.components),
                  createdAt: String(m.createdAt ?? createdAt),
                }))
              : [createDefaultMap(createdAt)];

          if (!maps.some((m) => m.isStart) && maps.length > 0) {
            maps[0] = { ...maps[0], isStart: true };
          }

          const uiLayouts = normalizeUiLayouts(p.uiLayouts);
          const activeUiLayoutId = uiLayouts.some((l) => l.id === p.activeUiLayoutId)
            ? String(p.activeUiLayoutId)
            : uiLayouts[0]?.id ?? '';

          const orientation: GameOrientation =
            p.orientation === 'landscape' || p.orientation === 'portrait'
              ? p.orientation
              : 'responsive';

          const { groups: variableGroups, variables } = reconcileVariableSets(
            p.variableGroups,
            p.variables
          );

          return {
            id: String(p.id),
            name: String(p.name ?? 'Project'),
            description: String(p.description ?? ''),
            textureFilter: filter,
            orientation,
            logoDataUrl: typeof p.logoDataUrl === 'string' ? p.logoDataUrl : undefined,
            maps,
            uiLayouts,
            activeUiLayoutId,
            pcControls: normalizePcControls(p.pcControls),
            mobileControls: normalizeMobileControls(p.mobileControls),
            variableGroups,
            variables,
            variableTables: normalizeVariableTables(p.variableTables),
            teams: normalizeGameTeams(p.teams),
            customComponents: normalizeCustomComponentDefinitions(p.customComponents),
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
  const [projectToDelete, setProjectToDelete] = useState<GameProject | null>(null);
  const [universalAssets, setUniversalAssets] = useState<UniversalAsset[]>([]);
  const [isAssetManagerOpen, setIsAssetManagerOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadUniversalAssets().then(setUniversalAssets);
  }, []);

  useEffect(() => {
    if (
      activeProjectId ||
      isCreateModalOpen ||
      settingsProjectId ||
      projectToDelete ||
      isAssetManagerOpen ||
      isFeedbackOpen
    ) {
      return;
    }
    const handleHubKeys = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === '/' && !isInput) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleHubKeys);
    return () => window.removeEventListener('keydown', handleHubKeys);
  }, [
    activeProjectId,
    isCreateModalOpen,
    settingsProjectId,
    projectToDelete,
    isAssetManagerOpen,
    isFeedbackOpen,
  ]);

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
    const uiLayouts = createDefaultUiLayouts();
    const activeUiLayoutId = uiLayouts[0]?.id ?? '';
    const newProject: GameProject = {
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: input.name,
      description: input.description,
      textureFilter: input.textureFilter,
      orientation: 'responsive',
      logoDataUrl: input.logoDataUrl,
      maps: [createDefaultMap(nowIso)],
      uiLayouts,
      activeUiLayoutId,
      pcControls: { ...DEFAULT_PC_CONTROLS },
      mobileControls: { ...DEFAULT_MOBILE_CONTROLS },
      variableGroups: [],
      variables: [],
      variableTables: [],
      teams: [],
      customComponents: [],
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
      variableTables: GameVariableTable[],
      variableGroups: GameVariableGroup[]
    ) => {
      const reconciled = reconcileVariableSets(variableGroups, variables);
      const validGroupIds = new Set(reconciled.groups.map((g) => g.id));
      const normalizedTables = normalizeVariableTables(variableTables).map((t) => ({
        ...t,
        groupId: t.groupId && validGroupIds.has(t.groupId) ? t.groupId : undefined,
      }));
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                variableGroups: reconciled.groups,
                variables: reconciled.variables,
                variableTables: normalizedTables,
              }
            : p
        )
      );
    },
    []
  );

  const handleImportProjectChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedProjectText(text);
      if (imported.assets.length > 0) {
        await Promise.all(imported.assets.map((asset) => saveUniversalAsset(asset)));
        setUniversalAssets((prev) => {
          const next = [...imported.assets, ...prev];
          return next.sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          );
        });
      }
      setProjects((prev) => [imported.project, ...prev]);
      setSelectedProjectId(imported.project.id);
      setImportNotice({
        kind: 'ok',
        text: `Imported "${imported.project.name}" (${imported.project.maps.length} ${
          imported.project.maps.length === 1 ? 'map' : 'maps'
        }, ${imported.assets.length} ${
          imported.assets.length === 1 ? 'asset' : 'assets'
        }).`,
      });
    } catch (err) {
      setImportNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to import project file.',
      });
    }
  };

  const handleSaveProjectSettings = (
    projectId: string,
    updates: {
      name: string;
      description: string;
      textureFilter: TextureFilter;
      orientation?: GameOrientation;
      logoDataUrl?: string;
      uiLayouts: GameUiLayout[];
      activeUiLayoutId: string;
      pcControls: PcKeyBindings;
      mobileControls: MobileControlsConfig;
      variableGroups?: GameVariableGroup[];
      variables?: GameVariable[];
      variableTables?: GameVariableTable[];
      teams?: GameTeam[];
    }
  ) => {
    const currentProject = projects.find((p) => p.id === projectId);
    const applyUpdates = (p: GameProject): GameProject => ({
      ...p,
      name: updates.name,
      description: updates.description,
      textureFilter: updates.textureFilter,
      orientation: updates.orientation ?? p.orientation ?? 'responsive',
      logoDataUrl: updates.logoDataUrl,
      uiLayouts: updates.uiLayouts,
      activeUiLayoutId: updates.activeUiLayoutId,
      pcControls: updates.pcControls,
      mobileControls: updates.mobileControls,
      ...(updates.variableGroups !== undefined
        ? { variableGroups: updates.variableGroups }
        : {}),
      ...(updates.variables !== undefined ? { variables: updates.variables } : {}),
      ...(updates.variableTables !== undefined
        ? { variableTables: updates.variableTables }
        : {}),
      ...(updates.teams !== undefined
        ? { teams: normalizeGameTeams(updates.teams) }
        : {}),
    });

    if (currentProject) {
      void createProjectBackup(applyUpdates(currentProject), universalAssets, {
        kind: 'auto',
        label: 'Guardado de ajustes del proyecto',
        throttleMs: 90_000,
      });
    }

    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? applyUpdates(p) : p))
    );
    setSettingsProjectId(null);
  };

  const handleUpdateProjectTeams = useCallback(
    (projectId: string, teams: GameTeam[]) => {
      const normalized = normalizeGameTeams(teams);
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, teams: normalized } : p))
      );
    },
    []
  );

  const handleUpdateProjectUiLayouts = useCallback(
    (projectId: string, uiLayouts: GameUiLayout[], activeUiLayoutId: string) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId ? { ...p, uiLayouts, activeUiLayoutId } : p
        )
      );
    },
    []
  );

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
      cameraConstrained: true,
      resetOnExit: false,
      mirrorMode: false,
      mainActorPlacementId: null,
      layers: createDefaultMapLayers(),
      placements: [],
      scripts: [],
      components: [],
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
      cameraConstrained?: boolean;
      resetOnExit?: boolean;
      mirrorMode?: boolean;
      scripts?: GameMap['scripts'];
      components?: GameMap['components'];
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
                cameraConstrained:
                  typeof updates.cameraConstrained === 'boolean'
                    ? updates.cameraConstrained
                    : m.cameraConstrained,
                resetOnExit:
                  typeof updates.resetOnExit === 'boolean'
                    ? updates.resetOnExit
                    : m.resetOnExit,
                mirrorMode:
                  typeof updates.mirrorMode === 'boolean'
                    ? updates.mirrorMode
                    : m.mirrorMode,
                scripts:
                  updates.scripts !== undefined
                    ? normalizeObjectScripts(updates.scripts)
                    : m.scripts,
                components:
                  updates.components !== undefined
                    ? normalizeComponents(updates.components)
                    : m.components,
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
          | 'cameraConstrained'
          | 'resetOnExit'
          | 'mirrorMode'
          | 'scripts'
          | 'components'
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

  const handleRestoreProjectBackup = useCallback(
    async (
      projectId: string,
      restoredProject: GameProject,
      restoredAssets: UniversalAsset[]
    ) => {
      if (restoredAssets.length > 0) {
        const mergedMap = new Map<string, UniversalAsset>();
        for (const existing of universalAssets) {
          mergedMap.set(existing.id, existing);
        }
        for (const incoming of restoredAssets) {
          await saveUniversalAsset(incoming);
          mergedMap.set(incoming.id, incoming);
        }
        setUniversalAssets(
          Array.from(mergedMap.values()).sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          )
        );
      }
      const nowIso = new Date().toISOString();
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...restoredProject,
                id: projectId,
                pinned: p.pinned,
                lastOpenedAt: nowIso,
                updatedAt: nowIso,
              }
            : p
        )
      );
    },
    [universalAssets]
  );

  const handleSaveCustomComponent = useCallback(
    (projectId: string, def: CustomComponentDefinition) => {
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          const existing = p.customComponents ?? [];
          const next = [def, ...existing.filter((d) => d.id !== def.id)];
          return { ...p, customComponents: next };
        })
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
        scripts: m.scripts ? normalizeObjectScripts(m.scripts) : undefined,
        components: m.components ? normalizeComponents(m.components) : undefined,
        placements: m.placements.map((pl) => ({
          ...pl,
          override: pl.override
            ? {
                ...pl.override,
                childObjects: pl.override.childObjects
                  ? normalizeChildObjects(pl.override.childObjects)
                  : undefined,
                components: pl.override.components
                  ? normalizeComponents(pl.override.components)
                  : undefined,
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
                  localAttributes: pl.override.localAttributes
                    ? normalizeLocalAttributes(pl.override.localAttributes)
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
        ...(() => {
          const reconciled = reconcileVariableSets(project.variableGroups, project.variables);
          return {
            variableGroups: reconciled.groups,
            variables: reconciled.variables,
          };
        })(),
        variableTables: normalizeVariableTables(project.variableTables),
        teams: normalizeGameTeams(project.teams),
        customComponents: normalizeCustomComponentDefinitions(project.customComponents),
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
                  description: ov.description ?? target.description,
                  tintColor: ov.tintColor ?? target.tintColor,
                  opacity: ov.opacity ?? target.opacity,
                  textureFit: ov.textureFit ?? target.textureFit,
                  team: ov.team ?? target.team,
                  enabled: ov.enabled ?? target.enabled,
                  blockBullets: ov.blockBullets ?? target.blockBullets,
                  childObjects:
                    ov.childObjects ?? target.childObjects
                      ? normalizeChildObjects(ov.childObjects ?? target.childObjects)
                      : undefined,
                  components:
                    ov.components ?? target.components
                      ? normalizeComponents(ov.components ?? target.components)
                      : undefined,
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
                  localAttributes:
                    ov.localAttributes ?? target.localAttributes
                      ? normalizeLocalAttributes(ov.localAttributes ?? target.localAttributes)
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
          onSaveCustomComponent={(def) =>
            handleSaveCustomComponent(activeProject.id, def)
          }
          onUpdateVariables={(variables, variableTables, variableGroups) =>
            handleUpdateProjectVariables(
              activeProject.id,
              variables,
              variableTables,
              variableGroups
            )
          }
          onUpdateUiLayouts={(uiLayouts, activeUiLayoutId) =>
            handleUpdateProjectUiLayouts(activeProject.id, uiLayouts, activeUiLayoutId)
          }
          onUpdateTeams={(teams) =>
            handleUpdateProjectTeams(activeProject.id, teams)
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
          onRestoreBackup={(restoredProject, restoredAssets) =>
            handleRestoreProjectBackup(activeProject.id, restoredProject, restoredAssets)
          }
        />
      ) : (
        <div className="min-h-screen w-full max-w-full overflow-x-hidden flex flex-col bg-[#11131A] text-[#E4E6F0]">
          <header className="h-14 px-4 sm:px-6 bg-[#171A23] border-b border-white/8 flex items-center justify-between gap-3 sm:gap-6 shrink-0 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-display text-base font-bold tracking-tight text-[#E4E6F0] whitespace-nowrap">
                Aether
              </span>
              <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-[#244075] text-[#D6E3FF] border border-[#A8C7FA]/30">
                Studio
              </span>
            </div>

            <span className="hidden xs:inline sm:inline text-xs text-[#9CA4BA] whitespace-nowrap shrink-0">
              Projects <span aria-hidden="true">·</span>{' '}
              <span className="font-mono tabular-nums text-[#E4E6F0]">{projects.length}</span>
            </span>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsFeedbackOpen(true)}
                title="Enviar errores, sugerencias o qué falta a atlas.yt.je@gmail.com"
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-3 sm:px-3.5 bg-[#1E222E] hover:bg-[#262B3A] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
              >
                <Mail className="w-3.5 h-3.5 text-[#A8C7FA] shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Sugerencias</span>
              </button>

              <button
                type="button"
                onClick={() => setIsCreateModalOpen(true)}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-3.5 sm:px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full shadow-sm whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>New Project</span>
              </button>
            </div>
          </header>

          <div className="flex-1 flex flex-col min-h-0 min-w-0">
            <div className="px-4 sm:px-6 py-3 bg-[#141720] border-b border-white/6 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                <div className="relative flex-1 min-w-[160px] max-w-xs">
                  <Search
                    className="w-4 h-4 text-[#9CA4BA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter projects... (/)"
                    aria-label="Filter projects"
                    className="m3-motion w-full h-9 pl-10 pr-8 bg-[#1E222E] hover:bg-[#232836] focus:bg-[#262B3A] border border-transparent focus:border-[#A8C7FA] rounded-full text-xs text-[#E4E6F0] placeholder:text-[#7D859B] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div
                  className="flex items-center bg-[#1E222E] rounded-full p-1 gap-0.5 shrink-0"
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
                      className={`m3-motion px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer ${
                        projectFilter === tab.id
                          ? 'bg-[#244075] text-[#D6E3FF]'
                          : 'text-[#9CA4BA] hover:text-[#E4E6F0]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,.forja.json,application/json"
                  onChange={(e) => void handleImportProjectChange(e)}
                  className="hidden"
                  aria-label="Import project file"
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-3.5 bg-[#1E222E] hover:bg-[#262B3A] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Import</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsAssetManagerOpen(true)}
                  className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-3.5 bg-[#2F374B] hover:bg-[#384259] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="tabular-nums">Assets ({universalAssets.length})</span>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <label htmlFor="sort-select" className="text-xs text-[#9CA4BA] whitespace-nowrap">
                    Sort:
                  </label>
                  <select
                    id="sort-select"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                    className="m3-motion h-9 px-3 bg-[#1E222E] hover:bg-[#262B3A] border border-transparent focus:border-[#A8C7FA] rounded-full text-xs text-[#E4E6F0] focus:outline-none cursor-pointer"
                  >
                    <option value="recent">Last opened</option>
                    <option value="name">Name</option>
                  </select>
                </div>
              </div>
            </div>

            {importNotice && (
              <div
                role={importNotice.kind === 'error' ? 'alert' : 'status'}
                className={`mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-xs ${
                  importNotice.kind === 'error'
                    ? 'bg-[#5C1E24] text-[#FFDAD6]'
                    : 'bg-[#1A3526] text-[#B8F3CD]'
                }`}
              >
                <span className="truncate font-medium">{importNotice.text}</span>
                <button
                  type="button"
                  onClick={() => setImportNotice(null)}
                  aria-label="Dismiss notification"
                  className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Aether Studio Hero Banner */}
            <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 pt-3 pb-1">
              <div className="relative w-full rounded-2xl overflow-hidden border border-white/10 shadow-lg bg-[#0F1117] group">
                <img
                  src="/assets/aistudio/banner_892a3da0.jpg"
                  alt="Aether Game Engine"
                  className="w-full h-28 xs:h-36 sm:h-48 md:h-56 object-cover object-center transform transition-transform duration-500 ease-out group-hover:scale-[1.01]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0e1017] via-[#0e1017]/40 to-transparent pointer-events-none" />
                <div className="absolute bottom-3 left-4 sm:bottom-4 sm:left-6 flex items-baseline gap-2.5">
                  <h1 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-white drop-shadow-md">
                    Aether
                  </h1>
                  <span className="text-xs sm:text-sm font-medium text-[#A8C7FA] drop-shadow">
                    Game Studio &amp; Engine
                  </span>
                </div>
              </div>
            </div>

            <div className="flex-1 w-full max-w-[1440px] mx-auto flex flex-col lg:flex-row min-h-0 p-4 sm:p-5 gap-4">
              <main className="flex-1 min-w-0 overflow-y-auto">
                {projects.length === 0 ? (
                  <div className="max-w-md mx-auto mt-10 p-8 rounded-3xl bg-[#171A23] border border-white/8 text-center space-y-3">
                    <p className="font-display text-base font-semibold text-[#E4E6F0]">
                      No saved projects
                    </p>
                    <p className="text-xs text-[#9CA4BA] leading-relaxed">
                      Create a new project or import an existing Aether bundle to start building.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsCreateModalOpen(true)}
                      className="m3-motion m3-press inline-flex items-center gap-2 h-9 px-5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Create Project</span>
                    </button>
                  </div>
                ) : filteredProjects.length === 0 ? (
                  <div className="max-w-md mx-auto mt-10 p-8 rounded-3xl bg-[#171A23] border border-white/8 text-center space-y-3">
                    <p className="font-display text-base font-semibold text-[#E4E6F0]">
                      No matches found
                    </p>
                    <p className="text-xs text-[#9CA4BA]">
                      No projects match the current filter or search query.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setProjectFilter('all');
                      }}
                      className="m3-motion m3-press h-9 px-4 text-xs font-semibold text-[#D6E3FF] bg-[#244075] hover:bg-[#2E4F8F] rounded-full cursor-pointer"
                    >
                      Reset filters
                    </button>
                  </div>
                ) : (
                  <ul className="space-y-2.5" aria-label="Project list">
                    {filteredProjects.map((project) => {
                      const isSelected = selectedProject?.id === project.id;
                      return (
                        <li
                          key={project.id}
                          tabIndex={0}
                          onClick={() => setSelectedProjectId(project.id)}
                          onDoubleClick={() => handleOpenProject(project.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleOpenProject(project.id);
                            }
                          }}
                          className={`group m3-motion px-3.5 sm:px-4 py-3 rounded-2xl flex items-center justify-between gap-3 sm:gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA] ${
                            isSelected
                              ? 'bg-[#212736] border border-[#A8C7FA]/45 shadow-md'
                              : 'bg-[#171A23] border border-white/6 hover:bg-[#1D222F]'
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0 flex-1">
                            <ProjectThumbnail
                              textureFilter={project.textureFilter}
                              logoDataUrl={project.logoDataUrl}
                              projectName={project.name}
                              alt={`${project.name} logo`}
                              className="w-16 h-11 sm:w-20 sm:h-12 shrink-0"
                            />

                            <div className="min-w-0 space-y-0.5 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-display text-sm font-semibold text-[#E4E6F0] truncate">
                                  {project.name}
                                </span>
                                {project.pinned && (
                                  <Pin
                                    className="w-3.5 h-3.5 text-[#A8C7FA] shrink-0"
                                    aria-label="Pinned"
                                  />
                                )}
                              </div>

                              {project.description && (
                                <p className="text-xs text-[#8891AA] truncate">
                                  {project.description}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#9CA4BA]">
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
                            className="flex items-center gap-1.5 sm:gap-2 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleTogglePin(project.id)}
                              aria-label={project.pinned ? `Unpin ${project.name}` : `Pin ${project.name}`}
                              title={project.pinned ? 'Unpin' : 'Pin'}
                              className={`m3-motion m3-press hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA] ${
                                project.pinned
                                  ? 'bg-[#244075]/75 text-[#A8C7FA] hover:bg-[#2F5294]'
                                  : 'bg-transparent text-[#7D859B] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[#2F374B]/70 hover:text-white'
                              }`}
                            >
                              <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setSettingsProjectId(project.id)}
                              aria-label={`Settings for ${project.name}`}
                              title="Settings"
                              className="m3-motion m3-press inline-flex items-center justify-center w-9 h-9 bg-[#2F374B]/70 hover:bg-[#3A435B] text-[#DAE2F9] hover:text-white rounded-full shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
                            >
                              <Settings className="w-4 h-4" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenProject(project.id)}
                              className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-3.5 sm:px-4 bg-[#244075] hover:bg-[#2F5294] text-[#D6E3FF] text-xs font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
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
                className="w-full lg:w-[320px] shrink-0 bg-[#171A23] border border-white/8 rounded-2xl p-5 flex flex-col justify-between gap-5"
                aria-label="Selected project details"
              >
                {selectedProject ? (
                  <div className="space-y-4">
                    <ProjectThumbnail
                      textureFilter={selectedProject.textureFilter}
                      logoDataUrl={selectedProject.logoDataUrl}
                      projectName={selectedProject.name}
                      alt={`${selectedProject.name} logo`}
                      className="w-full aspect-[16/10]"
                    />

                    <div className="space-y-1">
                      <h2 className="font-display text-lg font-semibold text-[#E4E6F0] break-words">
                        {selectedProject.name}
                      </h2>
                      <p className="text-xs text-[#9CA4BA] leading-relaxed">
                        {selectedProject.description || 'No description.'}
                      </p>
                    </div>

                    <dl className="divide-y divide-white/6 border-y border-white/6 text-xs">
                      <div className="flex items-center justify-between gap-4 py-2">
                        <dt className="text-[#9CA4BA]">Texture Filter</dt>
                        <dd className="font-mono text-[#E4E6F0]">
                          {formatTextureFilterLabel(selectedProject.textureFilter)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-2">
                        <dt className="text-[#9CA4BA]">Maps</dt>
                        <dd className="font-mono tabular-nums text-[#E4E6F0]">
                          {selectedProject.maps.length}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-2">
                        <dt className="text-[#9CA4BA]">Created</dt>
                        <dd className="font-mono tabular-nums text-[#E4E6F0]">
                          {formatDateCompact(selectedProject.createdAt)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 py-2">
                        <dt className="text-[#9CA4BA]">Last opened</dt>
                        <dd className="font-mono tabular-nums text-[#E4E6F0]">
                          {formatDateCompact(selectedProject.lastOpenedAt)}
                        </dd>
                      </div>
                    </dl>

                    <div className="pt-1 space-y-2.5">
                      <button
                        type="button"
                        onClick={() => handleOpenProject(selectedProject.id)}
                        className="m3-motion m3-press w-full h-10 inline-flex items-center justify-center gap-2 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Open Project</span>
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setSettingsProjectId(selectedProject.id)}
                          className="m3-motion m3-press h-9 inline-flex items-center justify-center gap-1.5 bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
                        >
                          <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Settings</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            downloadProjectExportFile(selectedProject, universalAssets)
                          }
                          className="m3-motion m3-press h-9 inline-flex items-center justify-center gap-1.5 bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Export</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => handleTogglePin(selectedProject.id)}
                          className="m3-motion m3-press h-9 inline-flex items-center justify-center gap-1.5 bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full cursor-pointer"
                        >
                          <Pin className="w-3 h-3" aria-hidden="true" />
                          <span>{selectedProject.pinned ? 'Unpin' : 'Pin'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDuplicateProject(selectedProject)}
                          className="m3-motion m3-press h-9 inline-flex items-center justify-center gap-1.5 bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full cursor-pointer"
                        >
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          <span>Clone</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setProjectToDelete(selectedProject)}
                          className="m3-motion m3-press h-9 inline-flex items-center justify-center gap-1.5 bg-[#262B3A] hover:bg-[#5C1E24] text-xs font-medium text-[#DAE2F9] hover:text-[#FFDAD6] rounded-full cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled
                        title="Publishing is temporarily locked"
                        className="w-full h-8 inline-flex items-center justify-center gap-1.5 bg-[#1E222E] text-[11px] font-medium text-[#6F7790] rounded-full opacity-65 cursor-not-allowed"
                      >
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        <span>Publish</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-[#9CA4BA] p-2">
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

      <FeedbackModal
        isOpen={isFeedbackOpen}
        contextLabel={selectedProject ? `Proyecto: ${selectedProject.name}` : 'Panel principal'}
        onClose={() => setIsFeedbackOpen(false)}
      />
    </>
  );
}
