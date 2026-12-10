import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Crosshair,
  Database,
  Eraser,
  Eye,
  EyeOff,
  FolderOpen,
  Grid3X3,
  Hand,
  HelpCircle,
  Layers,
  LocateFixed,
  Lock,
  Magnet,
  MousePointer2,
  Move,
  PaintBucket,
  Paintbrush,
  Palette,
  Pencil,
  Pipette,
  Play,
  Plus,
  Redo2,
  Save,
  Scissors,
  Search,
  Settings,
  SlidersHorizontal,
  Square,
  Trash2,
  Undo2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CharacterConfig,
  ChildObjectAttachment,
  CollisionBoxConfig,
  CustomComponentDefinition,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectAssetType,
  ObjectComponentInstance,
  ObjectLocalAttribute,
  ObjectScript,
  ObjectTeam,
  TextureFitMode,
  UniversalAsset,
} from '../types/asset';
import type {
  GameMap,
  GameTeam,
  GameVariable,
  GameVariableTable,
  MapCameraMode,
  MapLayer,
  MapPlacement,
  MapPlacementOverride,
  TextureFilter,
} from '../types/project';
import { normalizeObjectAnimations } from '../utils/animations';
import { hexToRgba, normalizeHex } from '../utils/color';
import { normalizeComponents } from '../utils/components';
import {
  OBJECT_TYPE_OPTIONS,
  formatCharacterSummary,
  getObjectTypeMeta,
  normalizeCharacterConfig,
  normalizeChildObjects,
  normalizeCollisionBox,
  normalizeGameTeams,
  normalizeHitboxes,
  normalizeLocalAttributes,
  resolveObjectSprite,
  resolvePlacementProps,
} from '../utils/objects';
import { normalizeObjectScripts } from '../utils/scripts';
import { type ActiveColliderTarget, MapColliderOverlay } from './MapColliderOverlay';
import { ObjectMapEditor } from './ObjectMapEditor';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';
import { type InspectorTab, PlacementInspectorPanel } from './PlacementInspectorPanel';
import { UnsavedChangesModal } from './UnsavedChangesModal';

type MapTool =
  | 'select'
  | 'place'
  | 'fill'
  | 'erase'
  | 'eyedropper'
  | 'pan'
  | 'anchor-main-actor'
  | 'pick-camera-center';
type FillMode = 'rect' | 'flood';
type BrushSize = 1 | 2 | 3;
type ResizeHandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface MapHistoryEntry {
  layers: MapLayer[];
  placements: MapPlacement[];
}

interface MapGridCanvasProps {
  projectName: string;
  textureFilter: TextureFilter;
  map: GameMap;
  universalAssets: UniversalAsset[];
  customComponents?: CustomComponentDefinition[];
  onSaveCustomComponent?: (def: CustomComponentDefinition) => void;
  variables?: GameVariable[];
  variableTables?: GameVariableTable[];
  teams?: GameTeam[];
  mapNames?: string[];
  uiElementNames?: string[];
  onUpdateTeams?: (teams: GameTeam[]) => void;
  onBack: () => void;
  onRunMap: () => void;
  onOpenAssets: () => void;
  onOpenProjectSettings: () => void;
  onOpenVariables?: () => void;
  onOpenUiEditor?: () => void;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onDeleteAsset: (assetId: string) => Promise<void> | void;
  onUpdateMapData: (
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
  ) => void;
}

const BG_PRESETS = [
  '#0A0B0D',
  '#18191B',
  '#0F172A',
  '#1E293B',
  '#1E1B2E',
  '#064E3B',
  '#38BDF8',
  '#7DD3FC',
  '#86EFAC',
  '#FEF3C7',
  '#E5E7EB',
  '#FFFFFF',
];

const GRID_CELL_SIZES = [16, 24, 32, 48, 64];

const GRID_DIMENSION_PRESETS = [
  { cols: 10, rows: 10 },
  { cols: 16, rows: 12 },
  { cols: 20, rows: 15 },
  { cols: 32, rows: 18 },
  { cols: 32, rows: 32 },
];

function isLightColor(hex: string): boolean {
  const [r, g, b] = hexToRgba(hex, 100);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.52;
}

function clonePlacementOverride(
  override: MapPlacementOverride | undefined
): MapPlacementOverride | undefined {
  if (!override) return undefined;
  return {
    ...override,
    childObjects: override.childObjects
      ? normalizeChildObjects(override.childObjects)
      : undefined,
    components: override.components
      ? normalizeComponents(override.components)
      : undefined,
    characterConfig: override.characterConfig
      ? { ...override.characterConfig }
      : undefined,
    collisionBox: override.collisionBox
      ? { ...override.collisionBox }
      : undefined,
    hitboxes: override.hitboxes
      ? override.hitboxes.map((h) => ({ ...h }))
      : undefined,
    scripts: override.scripts
      ? normalizeObjectScripts(override.scripts)
      : undefined,
    localAttributes: override.localAttributes
      ? normalizeLocalAttributes(override.localAttributes)
      : undefined,
    animations: override.animations
      ? normalizeObjectAnimations(
          override.animations,
          override.objectType ?? 'decoration'
        )
      : undefined,
  };
}

function getBrushOffsets(size: BrushSize): number[] {
  if (size === 2) return [0, 1];
  if (size === 3) return [-1, 0, 1];
  return [0];
}

export function MapGridCanvas({
  projectName,
  textureFilter,
  map: savedMap,
  universalAssets,
  customComponents = [],
  onSaveCustomComponent,
  variables = [],
  variableTables = [],
  teams = [],
  mapNames = [],
  uiElementNames = [],
  onUpdateTeams,
  onBack,
  onRunMap,
  onOpenAssets,
  onOpenProjectSettings,
  onOpenVariables,
  onOpenUiEditor,
  onSaveAsset,
  onDeleteAsset,
  onUpdateMapData: onCommitMapData,
}: MapGridCanvasProps) {
  const [draftMap, setDraftMap] = useState<GameMap>(() => savedMap);
  const lastSavedSnapshotRef = useRef<string>(JSON.stringify(savedMap));
  const [savedNotice, setSavedNotice] = useState(false);
  const [pendingExitAction, setPendingExitAction] = useState<'back' | 'ui' | 'run' | null>(null);

  useEffect(() => {
    const incomingJson = JSON.stringify(savedMap);
    if (savedMap.id !== draftMap.id) {
      lastSavedSnapshotRef.current = incomingJson;
      setDraftMap(savedMap);
      setPendingExitAction(null);
      return;
    }
    if (incomingJson !== lastSavedSnapshotRef.current) {
      const currentDraftJson = JSON.stringify(draftMap);
      if (currentDraftJson === lastSavedSnapshotRef.current) {
        setDraftMap(savedMap);
      }
      lastSavedSnapshotRef.current = incomingJson;
    }
  }, [savedMap, draftMap]);

  const map = draftMap;
  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(draftMap) !== JSON.stringify(savedMap),
    [draftMap, savedMap]
  );

  const onUpdateMapData = useCallback(
    (
      _mapId: string,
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
      setDraftMap((prev) => ({ ...prev, ...updates }));
    },
    []
  );

  const handleSaveMap = useCallback(() => {
    onCommitMapData(savedMap.id, {
      backgroundColor: draftMap.backgroundColor,
      gridSize: draftMap.gridSize,
      gridCols: draftMap.gridCols,
      gridRows: draftMap.gridRows,
      cameraZoom: draftMap.cameraZoom,
      cameraMode: draftMap.cameraMode,
      cameraFocusX: draftMap.cameraFocusX,
      cameraFocusY: draftMap.cameraFocusY,
      mainActorPlacementId: draftMap.mainActorPlacementId,
      cameraConstrained: draftMap.cameraConstrained,
      resetOnExit: draftMap.resetOnExit,
      mirrorMode: draftMap.mirrorMode,
      scripts: draftMap.scripts,
      components: draftMap.components,
      layers: draftMap.layers,
      placements: draftMap.placements,
    });
    lastSavedSnapshotRef.current = JSON.stringify({ ...savedMap, ...draftMap });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  }, [draftMap, onCommitMapData, savedMap]);

  const handleAttemptBack = useCallback(() => {
    if (hasUnsavedChanges) setPendingExitAction('back');
    else onBack();
  }, [hasUnsavedChanges, onBack]);

  const handleAttemptUiEditor = useCallback(() => {
    if (!onOpenUiEditor) return;
    if (hasUnsavedChanges) setPendingExitAction('ui');
    else onOpenUiEditor();
  }, [hasUnsavedChanges, onOpenUiEditor]);

  const handleAttemptRunMap = useCallback(() => {
    if (hasUnsavedChanges) setPendingExitAction('run');
    else onRunMap();
  }, [hasUnsavedChanges, onRunMap]);

  const handleCreateTeam = useCallback(
    (team: GameTeam) => {
      if (!onUpdateTeams) return;
      onUpdateTeams(normalizeGameTeams([...teams, team]));
    },
    [onUpdateTeams, teams]
  );
  const gridSize = map.gridSize || 32;
  const gridCols = map.gridCols || 20;
  const gridRows = map.gridRows || 15;
  const boardWidth = gridCols * gridSize;
  const boardHeight = gridRows * gridSize;

  const [tool, setTool] = useState<MapTool>('select');
  const [brushSize, setBrushSize] = useState<BrushSize>(1);
  const [fillMode, setFillMode] = useState<FillMode>('rect');
  const [overwriteCells, setOverwriteCells] = useState<boolean>(true);
  const [showShortcutsPopover, setShowShortcutsPopover] = useState<boolean>(false);
  const [showLayersPanel, setShowLayersPanel] = useState<boolean>(false);
  const [bottomDockCollapsed, setBottomDockCollapsed] = useState(false);
  const [isInspectorExpanded, setIsInspectorExpanded] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('general');
  const [activeCollider, setActiveCollider] = useState<ActiveColliderTarget>({ kind: 'collision' });
  const [showMapConfigPopover, setShowMapConfigPopover] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showColliders, setShowColliders] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [previewParallax, setPreviewParallax] = useState(true);

  const [colsInput, setColsInput] = useState(String(gridCols));
  const [rowsInput, setRowsInput] = useState(String(gridRows));

  const [globalTab, setGlobalTab] = useState<'all' | ObjectAssetType>('all');
  const [globalSearch, setGlobalSearch] = useState('');
  const [layerSearch, setLayerSearch] = useState('');
  const [layerItemsMode, setLayerItemsMode] = useState<'items' | 'all'>('items');
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedPlacementIds, setSelectedPlacementIds] = useState<string[]>([]);
  const selectedPlacementId = selectedPlacementIds[0] ?? null;

  const setSelectedPlacementId = useCallback(
    (idOrUpdater: string | null | ((prev: string | null) => string | null)) => {
      if (typeof idOrUpdater === 'function') {
        setSelectedPlacementIds((prevList) => {
          const nextId = idOrUpdater(prevList[0] ?? null);
          return nextId ? [nextId] : [];
        });
      } else {
        setSelectedPlacementIds(idOrUpdater ? [idOrUpdater] : []);
      }
    },
    []
  );

  const [marqueeBox, setMarqueeBox] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
  } | null>(null);

  const [fillRectPreview, setFillRectPreview] = useState<{
    minCol: number;
    maxCol: number;
    minRow: number;
    maxRow: number;
  } | null>(null);

  const clipboardPlacementsRef = useRef<MapPlacement[]>([]);
  const [clipboardCount, setClipboardCount] = useState(0);
  const pasteCascadeRef = useRef(0);
  const lastPaintedCellRef = useRef<{ col: number; row: number } | null>(null);

  const [activeLayerId, setActiveLayerId] = useState<string>(
    () => map.layers[0]?.id ?? 'layer-1'
  );
  const [expandedLayerId, setExpandedLayerId] = useState<string | null>(
    () => map.layers[0]?.id ?? 'layer-1'
  );
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [layerRenameValue, setLayerRenameValue] = useState('');

  const [bgHexInput, setBgHexInput] = useState(map.backgroundColor || '#0A0B0D');
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [zoom, setZoom] = useState(1);
  const [viewportSize, setViewportSize] = useState({ width: 900, height: 500 });
  const [hoverWorld, setHoverWorld] = useState<{ x: number; y: number } | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [canvasNotice, setCanvasNotice] = useState<{
    text: string;
    tone: 'info' | 'warn';
  } | null>(null);
  const lockedNoticeTimerRef = useRef<number | null>(null);

  const [objectModalState, setObjectModalState] = useState<{
    open: boolean;
    initialType: ObjectAssetType;
    editingObject: UniversalAsset | null;
  }>({
    open: false,
    initialType: 'block',
    editingObject: null,
  });

  const [historyIndex, setHistoryIndex] = useState(0);
  const historyRef = useRef<MapHistoryEntry[]>([
    { layers: map.layers, placements: map.placements },
  ]);
  const historyIndexRef = useRef(0);

  const viewportRef = useRef<HTMLDivElement>(null);
  const globalScrollRef = useRef<HTMLDivElement>(null);
  const focusAnimRef = useRef<number | null>(null);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  panRef.current = pan;
  zoomRef.current = zoom;
  const centeredMapIdRef = useRef<string | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    anchorWorldX: number;
    anchorWorldY: number;
  } | null>(null);
  const interactionRef = useRef<{
    mode: 'none' | 'pan' | 'place' | 'fill' | 'erase' | 'marquee' | 'drag-placement' | 'resize-placement' | 'pinch';
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    lastCellKey?: string;
    lastPlaceX?: number;
    lastPlaceY?: number;
    fillStartCol?: number;
    fillStartRow?: number;
    dragPlacementId?: string;
    dragIsBlock?: boolean;
    dragStartWorldX?: number;
    dragStartWorldY?: number;
    dragPlacementsOrig?: Map<string, { x: number; y: number }>;
    placementOrigX?: number;
    placementOrigY?: number;
    placementOrigW?: number;
    placementOrigH?: number;
    resizeHandle?: ResizeHandleDir;
    altClonePending?: boolean;
    dragActivated?: boolean;
    didMutate?: boolean;
  }>({
    mode: 'none',
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
  });

  const centerBoardInView = useCallback(
    (targetW = boardWidth, targetH = boardHeight) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      const padX = 72;
      const padY = 112;
      const fitScale = Math.min(
        1.5,
        Math.max(
          0.25,
          Math.min(
            (rect.width - padX) / Math.max(1, targetW),
            (rect.height - padY) / Math.max(1, targetH)
          )
        )
      );
      const nextZoom = Math.round(fitScale * 20) / 20;
      const nextPanX = Math.round((rect.width - targetW * nextZoom) / 2);
      const nextPanY = Math.round((rect.height - targetH * nextZoom) / 2);
      setZoom(nextZoom);
      setPan({ x: nextPanX, y: nextPanY });
    },
    [boardWidth, boardHeight]
  );

  useEffect(() => {
    setBgHexInput(map.backgroundColor || '#0A0B0D');
  }, [map.backgroundColor]);

  useEffect(() => {
    setColsInput(String(gridCols));
    setRowsInput(String(gridRows));
  }, [gridCols, gridRows]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    return () => {
      if (focusAnimRef.current !== null) {
        window.cancelAnimationFrame(focusAnimRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!map.layers.some((l) => l.id === activeLayerId) && map.layers[0]) {
      setActiveLayerId(map.layers[0].id);
      setExpandedLayerId(map.layers[0].id);
    }
  }, [map.layers, activeLayerId]);

  useEffect(() => {
    historyRef.current = [{ layers: map.layers, placements: map.placements }];
    historyIndexRef.current = 0;
    setHistoryIndex(0);
    setSelectedPlacementId(null);

    if (centeredMapIdRef.current !== map.id) {
      centeredMapIdRef.current = map.id;
      const timer = window.setTimeout(() => {
        centerBoardInView(
          (map.gridCols || 20) * (map.gridSize || 32),
          (map.gridRows || 15) * (map.gridSize || 32)
        );
      }, 20);
      return () => window.clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.id]);

  // Non-passive wheel zoom listener so Ctrl+Scroll / trackpad pinch zooms map instead of browser page
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || objectModalState.open) return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) === 0 && !e.ctrlKey && !e.metaKey) return;
      const rect = el.getBoundingClientRect();
      const curZoom = zoomRef.current;
      const curPan = panRef.current;
      const intensity = e.ctrlKey || e.metaKey ? 0.012 : 0.0045;
      const factor = Math.exp(-e.deltaY * intensity);
      const nextZoom = Math.max(0.15, Math.min(12, Number((curZoom * factor).toFixed(3))));
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const wx = (mx - curPan.x) / curZoom;
      const wy = (my - curPan.y) / curZoom;
      setZoom(nextZoom);
      setPan({
        x: Math.round(mx - wx * nextZoom),
        y: Math.round(my - wy * nextZoom),
      });
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, [objectModalState.open]);

  const recordHistory = useCallback(
    (nextLayers: MapLayer[], nextPlacements: MapPlacement[]) => {
      const sliced = historyRef.current.slice(0, historyIndexRef.current + 1);
      sliced.push({ layers: nextLayers, placements: nextPlacements });
      if (sliced.length > 40) sliced.shift();
      historyRef.current = sliced;
      historyIndexRef.current = sliced.length - 1;
      setHistoryIndex(historyIndexRef.current);
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    setHistoryIndex(historyIndexRef.current);
    const snap = historyRef.current[historyIndexRef.current];
    setSelectedPlacementId(null);
    onUpdateMapData(map.id, {
      layers: snap.layers,
      placements: snap.placements,
    });
  }, [map.id, onUpdateMapData]);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    setHistoryIndex(historyIndexRef.current);
    const snap = historyRef.current[historyIndexRef.current];
    setSelectedPlacementId(null);
    onUpdateMapData(map.id, {
      layers: snap.layers,
      placements: snap.placements,
    });
  }, [map.id, onUpdateMapData]);

  const objectsById = useMemo(() => {
    const rec = new Map<string, UniversalAsset>();
    for (const asset of universalAssets) {
      if (asset.kind === 'object') rec.set(asset.id, asset);
    }
    return rec;
  }, [universalAssets]);

  const globalFilteredObjects = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return universalAssets.filter((asset) => {
      if (asset.kind !== 'object') return false;
      if (globalTab !== 'all' && asset.objectType !== globalTab) return false;
      if (!q) return true;
      return asset.name.toLowerCase().includes(q);
    });
  }, [universalAssets, globalTab, globalSearch]);

  const activeObject = selectedObjectId ? objectsById.get(selectedObjectId) ?? null : null;
  const activeLayer = map.layers.find((l) => l.id === activeLayerId) ?? map.layers[0] ?? null;
  const selectedPlacement =
    map.placements.find((p) => p.id === selectedPlacementId) ?? null;
  const selectedPlacements = useMemo(() => {
    if (selectedPlacementIds.length === 0) return [];
    const ids = new Set(selectedPlacementIds);
    return map.placements.filter((p) => ids.has(p.id));
  }, [map.placements, selectedPlacementIds]);

  const multiSelectionBounds = useMemo(() => {
    if (selectedPlacements.length <= 1) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of selectedPlacements) {
      const pw = p.width ?? gridSize;
      const ph = p.height ?? gridSize;
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x + pw > maxX) maxX = p.x + pw;
      if (p.y + ph > maxY) maxY = p.y + ph;
    }
    if (!Number.isFinite(minX)) return null;
    return {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY),
    };
  }, [gridSize, selectedPlacements]);

  const selectActiveLayer = useCallback(
    (nextLayerId: string, expand = true) => {
      setActiveLayerId(nextLayerId);
      if (expand) setExpandedLayerId(nextLayerId);
      setSelectedPlacementId((prevId) => {
        if (!prevId) return null;
        const sel = map.placements.find((p) => p.id === prevId);
        return sel && sel.layerId === nextLayerId ? prevId : null;
      });
    },
    [map.placements]
  );

  const getLayerParallaxShift = useCallback(
    (layer: MapLayer | null | undefined) => {
      if (!previewParallax || !layer) return { x: 0, y: 0 };
      const px =
        typeof layer.parallaxX === 'number' && Number.isFinite(layer.parallaxX)
          ? Math.max(0, Math.min(3, layer.parallaxX))
          : 1;
      const py =
        typeof layer.parallaxY === 'number' && Number.isFinite(layer.parallaxY)
          ? Math.max(0, Math.min(3, layer.parallaxY))
          : 1;
      if (px === 1 && py === 1) return { x: 0, y: 0 };
      const viewCenterWorldX = (viewportSize.width / 2 - pan.x) / zoom;
      const viewCenterWorldY = (viewportSize.height / 2 - pan.y) / zoom;
      return {
        x: (viewCenterWorldX - boardWidth / 2) * (1 - px),
        y: (viewCenterWorldY - boardHeight / 2) * (1 - py),
      };
    },
    [previewParallax, viewportSize.width, viewportSize.height, pan.x, pan.y, zoom, boardWidth, boardHeight]
  );

  const activeLayerShift = useMemo(
    () => getLayerParallaxShift(activeLayer),
    [getLayerParallaxShift, activeLayer]
  );

  const getLayerObjectStats = useCallback(
    (layerId: string) => {
      const allInLayer = map.placements
        .filter((p) => p.layerId === layerId)
        .map((placement) => ({
          placement,
          resolved: resolvePlacementProps(placement, objectsById, universalAssets),
        }));
      const nonBlocks = allInLayer.filter((item) => item.resolved.objectType !== 'block');
      return {
        totalCount: allInLayer.length,
        nonBlockCount: nonBlocks.length,
        allInLayer,
        nonBlocks,
      };
    },
    [map.placements, objectsById, universalAssets]
  );

  const triggerNotice = useCallback(
    (text: string, tone: 'info' | 'warn' = 'info') => {
      setCanvasNotice({ text, tone });
      if (lockedNoticeTimerRef.current !== null) {
        window.clearTimeout(lockedNoticeTimerRef.current);
      }
      lockedNoticeTimerRef.current = window.setTimeout(() => {
        setCanvasNotice(null);
        lockedNoticeTimerRef.current = null;
      }, 1900);
    },
    []
  );

  const triggerLockedNotice = useCallback(
    (layerName: string) => {
      triggerNotice(`${layerName} is locked`, 'warn');
    },
    [triggerNotice]
  );

  useEffect(() => {
    return () => {
      if (lockedNoticeTimerRef.current !== null) {
        window.clearTimeout(lockedNoticeTimerRef.current);
      }
    };
  }, []);

  const mainActorPlacement = useMemo(
    () =>
      map.mainActorPlacementId
        ? map.placements.find((p) => p.id === map.mainActorPlacementId) ?? null
        : null,
    [map.mainActorPlacementId, map.placements]
  );

  const mainActorResolved = useMemo(() => {
    if (!mainActorPlacement) return null;
    return resolvePlacementProps(mainActorPlacement, objectsById, universalAssets);
  }, [mainActorPlacement, objectsById, universalAssets]);

  const deletePlacementById = useCallback(
    (placementId: string) => {
      const target = map.placements.find((p) => p.id === placementId);
      const targetLayer = target
        ? map.layers.find((l) => l.id === target.layerId)
        : undefined;
      if (targetLayer?.locked) {
        triggerLockedNotice(targetLayer.name);
        return;
      }
      const nextPlacements = map.placements.filter((p) => p.id !== placementId);
      setSelectedPlacementIds((prev) => prev.filter((id) => id !== placementId));
      onUpdateMapData(map.id, {
        placements: nextPlacements,
        ...(map.mainActorPlacementId === placementId
          ? { mainActorPlacementId: null }
          : {}),
      });
      recordHistory(map.layers, nextPlacements);
    },
    [
      map.id,
      map.layers,
      map.mainActorPlacementId,
      map.placements,
      onUpdateMapData,
      recordHistory,
      triggerLockedNotice,
    ]
  );

  const handleUpdatePlacement = useCallback(
    (
      placementId: string,
      updates: Partial<Pick<MapPlacement, 'objectId' | 'override' | 'layerId'>>,
      skipHistory = false
    ) => {
      const nextPlacements = map.placements.map((p) =>
        p.id === placementId ? { ...p, ...updates } : p
      );
      if (updates.layerId && updates.layerId !== activeLayerId) {
        setActiveLayerId(updates.layerId);
      }
      onUpdateMapData(map.id, { placements: nextPlacements });
      if (!skipHistory) {
        recordHistory(map.layers, nextPlacements);
      }
    },
    [activeLayerId, map.id, map.layers, map.placements, onUpdateMapData, recordHistory]
  );

  const updateSelectedPlacementFields = useCallback(
    (
      patch: {
        name?: string;
        spriteAssetId?: string | null;
        description?: string;
        tintColor?: string;
        opacity?: number;
        textureFit?: TextureFitMode;
        team?: ObjectTeam;
        enabled?: boolean;
        blockBullets?: boolean;
        childObjects?: ChildObjectAttachment[];
        components?: ObjectComponentInstance[];
        characterConfig?: CharacterConfig;
        collisionBox?: CollisionBoxConfig;
        hitboxes?: HitboxConfig[];
        scripts?: ObjectScript[];
        localAttributes?: ObjectLocalAttribute[];
        animations?: ObjectAnimationsConfig;
      },
      skipHistory = false
    ) => {
      if (!selectedPlacement) return;
      const resolved = resolvePlacementProps(selectedPlacement, objectsById, universalAssets);
      const nextName = patch.name !== undefined ? patch.name : resolved.name;
      const nextType = resolved.objectType;
      const nextSpriteId =
        'spriteAssetId' in patch
          ? patch.spriteAssetId ?? undefined
          : resolved.spriteAssetId;
      const nextDescription =
        patch.description !== undefined ? patch.description : resolved.description;
      const nextTintColor =
        patch.tintColor !== undefined ? patch.tintColor : resolved.tintColor;
      const nextOpacity =
        patch.opacity !== undefined
          ? Math.max(0, Math.min(100, Math.round(patch.opacity)))
          : resolved.opacity;
      const nextTextureFit =
        patch.textureFit !== undefined ? patch.textureFit : resolved.textureFit;
      const nextTeam = patch.team !== undefined ? patch.team : resolved.team;
      const nextEnabled =
        patch.enabled !== undefined ? patch.enabled : resolved.enabled;
      const nextBlockBullets =
        patch.blockBullets !== undefined ? patch.blockBullets : resolved.blockBullets;
      const nextChildObjects = normalizeChildObjects(
        patch.childObjects ?? resolved.childObjects
      );
      const nextComponents = normalizeComponents(
        patch.components ?? resolved.components
      );
      const nextChar =
        nextType === 'character' || nextType === 'prop'
          ? normalizeCharacterConfig(patch.characterConfig ?? resolved.characterConfig, nextType)
          : undefined;
      const nextCb = normalizeCollisionBox(
        patch.collisionBox ?? resolved.collisionBox,
        nextType
      );
      const nextHb = normalizeHitboxes(patch.hitboxes ?? resolved.hitboxes);
      const nextScripts = normalizeObjectScripts(patch.scripts ?? resolved.scripts);
      const nextLocalAttributes = normalizeLocalAttributes(
        patch.localAttributes ?? resolved.localAttributes
      );
      const nextAnimations = normalizeObjectAnimations(
        patch.animations ?? resolved.animations,
        nextType
      );

      const g = resolved.globalObject;
      if (g) {
        const gType = g.objectType ?? 'block';
        const gSprite = g.spriteAssetId ?? undefined;
        const gDescription = g.description ?? '';
        const gTintColor = g.tintColor ?? '#FFFFFF';
        const gOpacity =
          typeof g.opacity === 'number' && Number.isFinite(g.opacity)
            ? Math.max(0, Math.min(100, Math.round(g.opacity)))
            : 100;
        const gTextureFit: TextureFitMode =
          g.textureFit === 'cover' || g.textureFit === 'tile' ? g.textureFit : 'stretch';
        const gTeam: ObjectTeam = typeof g.team === 'string' ? g.team : '';
        const gEnabled = typeof g.enabled === 'boolean' ? g.enabled : true;
        const gBlockBullets =
          typeof g.blockBullets === 'boolean' ? g.blockBullets : gType === 'block';
        const gChildObjects = normalizeChildObjects(g.childObjects);
        const gComponents = normalizeComponents(g.components);
        const gChar =
          gType === 'character' || gType === 'prop'
            ? normalizeCharacterConfig(g.characterConfig, gType)
            : undefined;
        const gCb = normalizeCollisionBox(g.collisionBox, gType);
        const gHb = normalizeHitboxes(g.hitboxes);
        const gScripts = normalizeObjectScripts(g.scripts);
        const gLocalAttributes = normalizeLocalAttributes(g.localAttributes);
        const gAnimations = normalizeObjectAnimations(g.animations, gType);
        const sameBasics =
          g.name === nextName &&
          gType === nextType &&
          gSprite === nextSpriteId &&
          gDescription === nextDescription &&
          gTintColor === nextTintColor &&
          gOpacity === nextOpacity &&
          gTextureFit === nextTextureFit &&
          gTeam === nextTeam &&
          gEnabled === nextEnabled &&
          gBlockBullets === nextBlockBullets &&
          JSON.stringify(gChildObjects) === JSON.stringify(nextChildObjects) &&
          JSON.stringify(gComponents) === JSON.stringify(nextComponents) &&
          JSON.stringify(gCb) === JSON.stringify(nextCb) &&
          JSON.stringify(gHb) === JSON.stringify(nextHb) &&
          JSON.stringify(gScripts) === JSON.stringify(nextScripts) &&
          JSON.stringify(gLocalAttributes) === JSON.stringify(nextLocalAttributes) &&
          JSON.stringify(gAnimations) === JSON.stringify(nextAnimations);
        const sameChar =
          (nextType !== 'character' && nextType !== 'prop') ||
          JSON.stringify(gChar) === JSON.stringify(nextChar);

        if (sameBasics && sameChar) {
          handleUpdatePlacement(selectedPlacement.id, { override: undefined }, skipHistory);
          return;
        }
      }

      const nextOverride: MapPlacementOverride = {
        name: nextName,
        objectType: nextType,
        spriteAssetId: nextSpriteId ?? null,
        description: nextDescription,
        tintColor: nextTintColor,
        opacity: nextOpacity,
        textureFit: nextTextureFit,
        team: nextTeam,
        enabled: nextEnabled,
        blockBullets: nextBlockBullets,
        childObjects: nextChildObjects,
        components: nextComponents,
        characterConfig: nextChar,
        collisionBox: nextCb,
        hitboxes: nextHb,
        scripts: nextScripts,
        localAttributes: nextLocalAttributes,
        animations: nextAnimations,
      };
      handleUpdatePlacement(selectedPlacement.id, { override: nextOverride }, skipHistory);
    },
    [handleUpdatePlacement, objectsById, selectedPlacement, universalAssets]
  );

  const handleApplySelectedToGlobal = useCallback(async () => {
    if (!selectedPlacement) return;
    const resolved = resolvePlacementProps(selectedPlacement, objectsById, universalAssets);
    if (!resolved.globalObject) return;
    const now = new Date().toISOString();
    const updatedGlobal: UniversalAsset = {
      ...resolved.globalObject,
      name: resolved.name.trim() || resolved.globalObject.name,
      objectType: resolved.objectType,
      spriteAssetId: resolved.spriteAssetId,
      description: resolved.description,
      tintColor: resolved.tintColor,
      opacity: resolved.opacity,
      textureFit: resolved.textureFit,
      team: resolved.objectType === 'decoration' ? '' : resolved.team,
      enabled: resolved.enabled,
      blockBullets: resolved.blockBullets,
      childObjects: normalizeChildObjects(resolved.childObjects),
      components: normalizeComponents(resolved.components),
      characterConfig:
        resolved.objectType === 'character' || resolved.objectType === 'prop'
          ? normalizeCharacterConfig(resolved.characterConfig, resolved.objectType)
          : undefined,
      collisionBox: normalizeCollisionBox(resolved.collisionBox, resolved.objectType),
      hitboxes:
        resolved.objectType === 'decoration'
          ? []
          : normalizeHitboxes(resolved.hitboxes),
      scripts: normalizeObjectScripts(resolved.scripts),
      localAttributes: normalizeLocalAttributes(resolved.localAttributes),
      animations: normalizeObjectAnimations(resolved.animations, resolved.objectType),
      updatedAt: now,
    };
    await onSaveAsset(updatedGlobal);
    handleUpdatePlacement(selectedPlacement.id, {
      objectId: updatedGlobal.id,
      override: undefined,
    });
  }, [handleUpdatePlacement, objectsById, onSaveAsset, selectedPlacement, universalAssets]);

  const handleSaveSelectedAsNewGlobal = useCallback(async () => {
    if (!selectedPlacement) return;
    const resolved = resolvePlacementProps(selectedPlacement, objectsById, universalAssets);
    const trimmed = resolved.name.trim() || getObjectTypeMeta(resolved.objectType).defaultName;
    const newName =
      resolved.globalObject && trimmed === resolved.globalObject.name
        ? `${trimmed} (Copy)`
        : trimmed;
    const now = new Date().toISOString();
    const newGlobal: UniversalAsset = {
      id: `obj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'object',
      name: newName,
      dataUrl: '',
      objectType: resolved.objectType,
      spriteAssetId: resolved.spriteAssetId,
      description: resolved.description,
      tintColor: resolved.tintColor,
      opacity: resolved.opacity,
      textureFit: resolved.textureFit,
      team: resolved.objectType === 'decoration' ? '' : resolved.team,
      enabled: resolved.enabled,
      blockBullets: resolved.blockBullets,
      childObjects: normalizeChildObjects(resolved.childObjects),
      components: normalizeComponents(resolved.components),
      characterConfig:
        resolved.objectType === 'character' || resolved.objectType === 'prop'
          ? normalizeCharacterConfig(resolved.characterConfig, resolved.objectType)
          : undefined,
      collisionBox: normalizeCollisionBox(resolved.collisionBox, resolved.objectType),
      hitboxes:
        resolved.objectType === 'decoration'
          ? []
          : normalizeHitboxes(resolved.hitboxes),
      scripts: normalizeObjectScripts(resolved.scripts),
      localAttributes: normalizeLocalAttributes(resolved.localAttributes),
      animations: normalizeObjectAnimations(resolved.animations, resolved.objectType),
      createdAt: now,
      updatedAt: now,
    };
    await onSaveAsset(newGlobal);
    handleUpdatePlacement(selectedPlacement.id, {
      objectId: newGlobal.id,
      override: undefined,
    });
  }, [handleUpdatePlacement, objectsById, onSaveAsset, selectedPlacement, universalAssets]);

  const handleDeleteGlobalObject = useCallback(
    async (assetId: string) => {
      await onDeleteAsset(assetId);
      if (selectedObjectId === assetId) {
        setSelectedObjectId(null);
        if (tool === 'place') setTool('select');
      }
    },
    [onDeleteAsset, selectedObjectId, tool]
  );

  const cancelFocusAnimation = useCallback(() => {
    if (focusAnimRef.current !== null) {
      window.cancelAnimationFrame(focusAnimRef.current);
      focusAnimRef.current = null;
    }
  }, []);

  const animatePanTo = useCallback(
    (targetX: number, targetY: number) => {
      cancelFocusAnimation();
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const startX = panRef.current.x;
      const startY = panRef.current.y;
      if (prefersReduced || (Math.abs(targetX - startX) < 2 && Math.abs(targetY - startY) < 2)) {
        setPan({ x: Math.round(targetX), y: Math.round(targetY) });
        return;
      }
      const duration = 160;
      const startTime = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setPan({
          x: Math.round(startX + (targetX - startX) * eased),
          y: Math.round(startY + (targetY - startY) * eased),
        });
        if (t < 1) {
          focusAnimRef.current = window.requestAnimationFrame(tick);
        } else {
          focusAnimRef.current = null;
        }
      };
      focusAnimRef.current = window.requestAnimationFrame(tick);
    },
    [cancelFocusAnimation]
  );

  const focusPlacementOnMap = useCallback(
    (placement: MapPlacement, animate = true) => {
      setSelectedPlacementId(placement.id);
      setTool('select');
      if (placement.layerId !== activeLayerId) {
        setActiveLayerId(placement.layerId);
      }
      setExpandedLayerId(placement.layerId);
      const targetLayer = map.layers.find((l) => l.id === placement.layerId);
      const px =
        previewParallax &&
        typeof targetLayer?.parallaxX === 'number' &&
        Number.isFinite(targetLayer.parallaxX)
          ? Math.max(0, Math.min(3, targetLayer.parallaxX))
          : 1;
      const py =
        previewParallax &&
        typeof targetLayer?.parallaxY === 'number' &&
        Number.isFinite(targetLayer.parallaxY)
          ? Math.max(0, Math.min(3, targetLayer.parallaxY))
          : 1;

      window.requestAnimationFrame(() => {
        const rect = viewportRef.current?.getBoundingClientRect();
        if (!rect) return;
        const cx = placement.x + (placement.width ?? gridSize) / 2;
        const cy = placement.y + (placement.height ?? gridSize) / 2;
        const focusWorldX = px > 0.05 ? boardWidth / 2 + (cx - boardWidth / 2) / px : cx;
        const focusWorldY = py > 0.05 ? boardHeight / 2 + (cy - boardHeight / 2) / py : cy;
        const curZoom = zoomRef.current;
        const nextPanX = Math.round(rect.width / 2 - focusWorldX * curZoom);
        const nextPanY = Math.round(rect.height / 2 - focusWorldY * curZoom);
        if (animate) {
          animatePanTo(nextPanX, nextPanY);
        } else {
          cancelFocusAnimation();
          setPan({ x: nextPanX, y: nextPanY });
        }
      });
    },
    [activeLayerId, animatePanTo, boardHeight, boardWidth, cancelFocusAnimation, map.layers, previewParallax]
  );

  const handleZoomStep = useCallback(
    (direction: 1 | -1) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      const factor = direction === 1 ? 1.35 : 0.74;
      const nextZoom = Math.max(0.15, Math.min(12, Number((zoom * factor).toFixed(2))));
      if (rect) {
        const cx = rect.width / 2;
        const cy = rect.height / 2;
        const wx = (cx - pan.x) / zoom;
        const wy = (cy - pan.y) / zoom;
        setPan({
          x: Math.round(cx - wx * nextZoom),
          y: Math.round(cy - wy * nextZoom),
        });
      }
      setZoom(nextZoom);
    },
    [pan.x, pan.y, zoom]
  );

  const handleDuplicateSelectedPlacements = useCallback(() => {
    if (selectedPlacementIds.length === 0) return;
    const targetPlacements = map.placements.filter((p) =>
      selectedPlacementIds.includes(p.id)
    );
    if (targetPlacements.length === 0) return;

    const hasLocked = targetPlacements.some((p) => {
      const layer = map.layers.find((l) => l.id === p.layerId);
      return layer?.locked;
    });
    if (hasLocked) {
      triggerLockedNotice('Locked layer');
      return;
    }

    const newClones: MapPlacement[] = targetPlacements.map((p) => ({
      ...p,
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      x: p.x + gridSize,
      y: p.y,
      override: clonePlacementOverride(p.override),
    }));

    const nextPlacements = [...map.placements, ...newClones];
    setSelectedPlacementIds(newClones.map((c) => c.id));
    onUpdateMapData(map.id, { placements: nextPlacements });
    recordHistory(map.layers, nextPlacements);
    triggerNotice(
      `Duplicated ${newClones.length} ${newClones.length === 1 ? 'object' : 'objects'}`,
      'info'
    );
  }, [
    gridSize,
    map.id,
    map.layers,
    map.placements,
    onUpdateMapData,
    recordHistory,
    selectedPlacementIds,
    triggerLockedNotice,
    triggerNotice,
  ]);
  const handleDuplicateSelectedPlacement = handleDuplicateSelectedPlacements;

  const handleCopySelectedPlacements = useCallback(() => {
    if (selectedPlacementIds.length === 0) return;
    const toCopy = map.placements.filter((p) =>
      selectedPlacementIds.includes(p.id)
    );
    if (toCopy.length === 0) return;
    clipboardPlacementsRef.current = JSON.parse(JSON.stringify(toCopy));
    pasteCascadeRef.current = 0;
    setClipboardCount(toCopy.length);
    triggerNotice(
      `Copied ${toCopy.length} ${toCopy.length === 1 ? 'object' : 'objects'}`,
      'info'
    );
  }, [map.placements, selectedPlacementIds, triggerNotice]);

  const handleCutSelectedPlacements = useCallback(() => {
    if (selectedPlacementIds.length === 0) return;
    const idsSet = new Set(selectedPlacementIds);
    const toCut = map.placements.filter((p) => idsSet.has(p.id));
    if (toCut.length === 0) return;

    const hasLocked = toCut.some((p) => {
      const layer = map.layers.find((l) => l.id === p.layerId);
      return layer?.locked;
    });
    if (hasLocked) {
      triggerLockedNotice('Locked layer');
      return;
    }

    clipboardPlacementsRef.current = JSON.parse(JSON.stringify(toCut));
    pasteCascadeRef.current = 0;
    setClipboardCount(toCut.length);

    const nextPlacements = map.placements.filter((p) => !idsSet.has(p.id));
    const mainRemoved =
      Boolean(map.mainActorPlacementId) && idsSet.has(map.mainActorPlacementId!);
    setSelectedPlacementIds([]);
    onUpdateMapData(map.id, {
      placements: nextPlacements,
      ...(mainRemoved ? { mainActorPlacementId: null } : {}),
    });
    recordHistory(map.layers, nextPlacements);
    triggerNotice(
      `Cut ${toCut.length} ${toCut.length === 1 ? 'object' : 'objects'}`,
      'info'
    );
  }, [
    map.id,
    map.layers,
    map.mainActorPlacementId,
    map.placements,
    onUpdateMapData,
    recordHistory,
    selectedPlacementIds,
    triggerLockedNotice,
    triggerNotice,
  ]);

  const handlePastePlacements = useCallback(() => {
    const src = clipboardPlacementsRef.current;
    if (!src || src.length === 0) return;
    if (activeLayer?.locked) {
      triggerLockedNotice(activeLayer.name);
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let hasBlock = false;
    for (const p of src) {
      const pw = p.width ?? gridSize;
      const ph = p.height ?? gridSize;
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x + pw > maxX) maxX = p.x + pw;
      if (p.y + ph > maxY) maxY = p.y + ph;
      const resolved = resolvePlacementProps(p, objectsById, universalAssets);
      if (resolved.objectType === 'block') hasBlock = true;
    }

    const srcCenterX = (minX + maxX) / 2;
    const srcCenterY = (minY + maxY) / 2;

    const anchorWorld =
      hoverWorld &&
      hoverWorld.x >= 0 &&
      hoverWorld.x < boardWidth &&
      hoverWorld.y >= 0 &&
      hoverWorld.y < boardHeight
        ? hoverWorld
        : {
            x: (viewportSize.width / 2 - panRef.current.x) / zoomRef.current - activeLayerShift.x,
            y: (viewportSize.height / 2 - panRef.current.y) / zoomRef.current - activeLayerShift.y,
          };

    const distFromSrc = Math.hypot(anchorWorld.x - srcCenterX, anchorWorld.y - srcCenterY);
    let deltaX: number;
    let deltaY: number;
    if (distFromSrc < gridSize * 2) {
      pasteCascadeRef.current += 1;
      deltaX = gridSize * pasteCascadeRef.current;
      deltaY = gridSize * pasteCascadeRef.current;
    } else {
      pasteCascadeRef.current = 0;
      const rawDeltaX = anchorWorld.x - srcCenterX;
      const rawDeltaY = anchorWorld.y - srcCenterY;
      if (snapToGrid || hasBlock) {
        deltaX = Math.round(rawDeltaX / gridSize) * gridSize;
        deltaY = Math.round(rawDeltaY / gridSize) * gridSize;
      } else {
        deltaX = Math.round(rawDeltaX);
        deltaY = Math.round(rawDeltaY);
      }
    }

    const pasted: MapPlacement[] = src.map((p) => ({
      ...p,
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      layerId: activeLayerId,
      x: p.x + deltaX,
      y: p.y + deltaY,
      override: clonePlacementOverride(p.override),
    }));
    const nextPlacements = [...map.placements, ...pasted];
    setSelectedPlacementIds(pasted.map((p) => p.id));
    setTool('select');
    onUpdateMapData(map.id, { placements: nextPlacements });
    recordHistory(map.layers, nextPlacements);
    triggerNotice(
      `Pasted ${pasted.length} ${pasted.length === 1 ? 'object' : 'objects'}`,
      'info'
    );
  }, [
    activeLayer,
    activeLayerId,
    activeLayerShift.x,
    activeLayerShift.y,
    boardHeight,
    boardWidth,
    gridSize,
    hoverWorld,
    map.id,
    map.layers,
    map.placements,
    objectsById,
    onUpdateMapData,
    recordHistory,
    snapToGrid,
    triggerLockedNotice,
    triggerNotice,
    universalAssets,
    viewportSize.height,
    viewportSize.width,
  ]);

  const handleDeleteSelectedPlacements = useCallback(() => {
    if (selectedPlacementIds.length === 0) return;
    const idsSet = new Set(selectedPlacementIds);
    const hasLocked = map.placements.some((p) => {
      if (!idsSet.has(p.id)) return false;
      const layer = map.layers.find((l) => l.id === p.layerId);
      return layer?.locked;
    });
    if (hasLocked) {
      triggerLockedNotice('Locked layer');
      return;
    }
    const nextPlacements = map.placements.filter((p) => !idsSet.has(p.id));
    const mainRemoved =
      Boolean(map.mainActorPlacementId) && idsSet.has(map.mainActorPlacementId!);
    setSelectedPlacementIds([]);
    onUpdateMapData(map.id, {
      placements: nextPlacements,
      ...(mainRemoved ? { mainActorPlacementId: null } : {}),
    });
    recordHistory(map.layers, nextPlacements);
  }, [
    map.id,
    map.layers,
    map.mainActorPlacementId,
    map.placements,
    onUpdateMapData,
    recordHistory,
    selectedPlacementIds,
    triggerLockedNotice,
  ]);

  const handleMoveSelectedToLayer = useCallback(
    (targetLayerId: string) => {
      if (selectedPlacementIds.length === 0) return;
      const idsSet = new Set(selectedPlacementIds);
      const nextPlacements = map.placements.map((p) =>
        idsSet.has(p.id) ? { ...p, layerId: targetLayerId } : p
      );
      onUpdateMapData(map.id, { placements: nextPlacements });
      recordHistory(map.layers, nextPlacements);
    },
    [map.id, map.layers, map.placements, onUpdateMapData, recordHistory, selectedPlacementIds]
  );

  const handleSnapSelectedToGrid = useCallback(() => {
    if (selectedPlacementIds.length === 0) return;
    const idsSet = new Set(selectedPlacementIds);
    const nextPlacements = map.placements.map((p) => {
      if (!idsSet.has(p.id)) return p;
      return {
        ...p,
        x: Math.round(p.x / gridSize) * gridSize,
        y: Math.round(p.y / gridSize) * gridSize,
      };
    });
    onUpdateMapData(map.id, { placements: nextPlacements });
    recordHistory(map.layers, nextPlacements);
  }, [
    gridSize,
    map.id,
    map.layers,
    map.placements,
    onUpdateMapData,
    recordHistory,
    selectedPlacementIds,
  ]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.code === 'Space' && !isInput && !objectModalState.open) {
        e.preventDefault();
        setSpacePressed(true);
      }

      if (objectModalState.open) return;

      if (e.key === 'Escape') {
        if (renamingLayerId) {
          setRenamingLayerId(null);
          return;
        }
        if (showShortcutsPopover) {
          setShowShortcutsPopover(false);
          return;
        }
        if (showMapConfigPopover) {
          setShowMapConfigPopover(false);
          return;
        }
        if (
          tool === 'anchor-main-actor' ||
          tool === 'pick-camera-center' ||
          tool === 'eyedropper'
        ) {
          setTool('select');
          return;
        }
        if (selectedPlacementIds.length > 0) {
          setSelectedPlacementIds([]);
          return;
        }
        if (tool === 'place' || tool === 'fill' || tool === 'erase') {
          setTool('select');
          return;
        }
        handleAttemptBack();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveMap();
        return;
      }

      if (isInput) return;

      const lower = e.key.toLowerCase();

      if ((e.metaKey || e.ctrlKey) && lower === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && lower === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && lower === 'a') {
        e.preventDefault();
        const layerPlacements = map.placements.filter((p) => p.layerId === activeLayerId);
        setSelectedPlacementIds(layerPlacements.map((p) => p.id));
        return;
      }

      if ((e.metaKey || e.ctrlKey) && lower === 'c' && selectedPlacementIds.length > 0) {
        e.preventDefault();
        handleCopySelectedPlacements();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && lower === 'x' && selectedPlacementIds.length > 0) {
        e.preventDefault();
        handleCutSelectedPlacements();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && lower === 'v' && clipboardCount > 0) {
        e.preventDefault();
        handlePastePlacements();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && lower === 'd' && selectedPlacementIds.length > 0) {
        e.preventDefault();
        handleDuplicateSelectedPlacements();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPlacementIds.length > 0) {
        e.preventDefault();
        handleDeleteSelectedPlacements();
        return;
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        if (lower === 'v') {
          setTool('select');
          return;
        }
        if (lower === 'b' || lower === 'p') {
          if (!selectedObjectId && universalAssets.some((a) => a.kind === 'object')) {
            const first = universalAssets.find((a) => a.kind === 'object');
            if (first) setSelectedObjectId(first.id);
          }
          setTool('place');
          return;
        }
        if (lower === 'r') {
          if (!selectedObjectId && universalAssets.some((a) => a.kind === 'object')) {
            const first = universalAssets.find((a) => a.kind === 'object');
            if (first) setSelectedObjectId(first.id);
          }
          setTool('fill');
          return;
        }
        if (lower === 'e') {
          setTool('erase');
          return;
        }
        if (lower === 'i') {
          setTool((prev) => (prev === 'eyedropper' ? 'select' : 'eyedropper'));
          return;
        }
        if (e.key === '[') {
          setBrushSize((prev) => (prev === 3 ? 2 : 1));
          return;
        }
        if (e.key === ']') {
          setBrushSize((prev) => (prev === 1 ? 2 : 3));
          return;
        }
        if (e.key === '?') {
          setShowShortcutsPopover((v) => !v);
          return;
        }
        if (lower === 'h') {
          setTool('pan');
          return;
        }
        if (lower === 'g') {
          setShowGrid((v) => !v);
          return;
        }
        if (lower === 'm') {
          setSnapToGrid((v) => !v);
          return;
        }
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          handleZoomStep(1);
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          handleZoomStep(-1);
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          centerBoardInView();
          return;
        }
        if (lower === 'f' && selectedPlacement) {
          e.preventDefault();
          focusPlacementOnMap(selectedPlacement, true);
          return;
        }
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const dirX = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        const dirY = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;

        if (selectedPlacementIds.length > 0) {
          const idsSet = new Set(selectedPlacementIds);
          const hasLocked = map.placements.some((p) => {
            if (!idsSet.has(p.id)) return false;
            const targetLayer = map.layers.find((l) => l.id === p.layerId);
            return targetLayer?.locked;
          });
          if (hasLocked) {
            triggerLockedNotice('Locked layer');
            return;
          }

          const useSnap = snapToGrid && !e.shiftKey;
          const step = useSnap ? gridSize : e.shiftKey ? 1 : 4;
          const nextPlacements = map.placements.map((p) => {
            if (!idsSet.has(p.id)) return p;
            const rawX = p.x + dirX * step;
            const rawY = p.y + dirY * step;
            const nextX = useSnap ? Math.round(rawX / gridSize) * gridSize : rawX;
            const nextY = useSnap ? Math.round(rawY / gridSize) * gridSize : rawY;
            return { ...p, x: nextX, y: nextY };
          });
          onUpdateMapData(map.id, { placements: nextPlacements });
          recordHistory(map.layers, nextPlacements);
        } else {
          const panStep = e.shiftKey ? 80 : 32;
          setPan((prev) => ({
            x: prev.x - dirX * panStep,
            y: prev.y - dirY * panStep,
          }));
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    objectModalState.open,
    renamingLayerId,
    showMapConfigPopover,
    showShortcutsPopover,
    selectedPlacementId,
    selectedPlacementIds,
    selectedPlacement,
    selectedObjectId,
    activeLayerId,
    clipboardCount,
    tool,
    universalAssets,
    snapToGrid,
    gridSize,
    map.id,
    map.layers,
    map.placements,
    handleAttemptBack,
    handleSaveMap,
    onUpdateMapData,
    recordHistory,
    handleUndo,
    handleRedo,
    handleDuplicateSelectedPlacements,
    handleCopySelectedPlacements,
    handleCutSelectedPlacements,
    handlePastePlacements,
    handleDeleteSelectedPlacements,
    handleZoomStep,
    centerBoardInView,
    focusPlacementOnMap,
    triggerLockedNotice,
  ]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom]
  );

  const clientToActiveLayerWorld = useCallback(
    (clientX: number, clientY: number) => {
      const pt = clientToWorld(clientX, clientY);
      return {
        x: pt.x - activeLayerShift.x,
        y: pt.y - activeLayerShift.y,
      };
    },
    [clientToWorld, activeLayerShift.x, activeLayerShift.y]
  );

  const snapCoord = useCallback(
    (wx: number, wy: number, forceGrid = false) => {
      if (snapToGrid || forceGrid) {
        const col = Math.floor(wx / gridSize);
        const row = Math.floor(wy / gridSize);
        return {
          x: col * gridSize,
          y: row * gridSize,
          col,
          row,
        };
      }
      return {
        x: Math.round(wx - gridSize / 2),
        y: Math.round(wy - gridSize / 2),
        col: Math.floor(wx / gridSize),
        row: Math.floor(wy / gridSize),
      };
    },
    [gridSize, snapToGrid]
  );

  const isWithinBoard = useCallback(
    (wx: number, wy: number) =>
      wx >= 0 && wx < boardWidth && wy >= 0 && wy < boardHeight,
    [boardWidth, boardHeight]
  );

  const findTopPlacementAt = useCallback(
    (wx: number, wy: number, onlyActiveLayer = false): MapPlacement | null => {
      const layerOrder = new Map<string, number>();
      const visibleLayers = new Set<string>();
      map.layers.forEach((l, idx) => {
        layerOrder.set(l.id, idx);
        if (l.visible) visibleLayers.add(l.id);
      });

      const candidates = map.placements.filter((p) => {
        if (!visibleLayers.has(p.layerId)) return false;
        if (onlyActiveLayer && p.layerId !== activeLayerId) return false;
        const pw = p.width ?? gridSize;
        const ph = p.height ?? gridSize;
        return wx >= p.x && wx <= p.x + pw && wy >= p.y && wy <= p.y + ph;
      });

      if (candidates.length === 0) return null;
      candidates.sort((a, b) => {
        const la = layerOrder.get(a.layerId) ?? 0;
        const lb = layerOrder.get(b.layerId) ?? 0;
        if (la !== lb) return lb - la;
        return 0;
      });
      return candidates[candidates.length - 1] ?? candidates[0];
    },
    [map.layers, map.placements, activeLayerId]
  );

  const computeFloodFillCells = useCallback(
    (startCol: number, startRow: number): { col: number; row: number }[] => {
      if (!activeLayer || !selectedObjectId) return [];
      if (startCol < 0 || startCol >= gridCols || startRow < 0 || startRow >= gridRows) {
        return [];
      }

      const layerPlacements = map.placements.filter((p) => p.layerId === activeLayer.id);
      const cellObjectAt = (c: number, r: number): string | null => {
        const cx = (c + 0.5) * gridSize;
        const cy = (r + 0.5) * gridSize;
        for (let i = layerPlacements.length - 1; i >= 0; i--) {
          const p = layerPlacements[i];
          const pw = p.width ?? gridSize;
          const ph = p.height ?? gridSize;
          if (cx >= p.x && cx <= p.x + pw && cy >= p.y && cy <= p.y + ph) {
            return p.objectId;
          }
        }
        return null;
      };

      const targetObjectId = cellObjectAt(startCol, startRow);
      if (targetObjectId === selectedObjectId) return [];

      const total = gridCols * gridRows;
      const visited = new Uint8Array(total);
      const queue: number[] = [startRow * gridCols + startCol];
      visited[startRow * gridCols + startCol] = 1;
      const result: { col: number; row: number }[] = [];

      let head = 0;
      while (head < queue.length) {
        const idx = queue[head++];
        const r = Math.floor(idx / gridCols);
        const c = idx % gridCols;
        result.push({ col: c, row: r });

        const neighbors: [number, number][] = [
          [c + 1, r],
          [c - 1, r],
          [c, r + 1],
          [c, r - 1],
        ];
        for (const [nc, nr] of neighbors) {
          if (nc < 0 || nc >= gridCols || nr < 0 || nr >= gridRows) continue;
          const nIdx = nr * gridCols + nc;
          if (visited[nIdx]) continue;
          if (cellObjectAt(nc, nr) === targetObjectId) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }

      return result;
    },
    [activeLayer, gridCols, gridRows, gridSize, map.placements, selectedObjectId]
  );

  const placeObjectAt = useCallback(
    (
      worldPt: { x: number; y: number },
      currentPlacements: MapPlacement[]
    ): {
      nextPlacements: MapPlacement[];
      cellKey: string;
      added: boolean;
      removedIds: string[];
      placedCol: number;
      placedRow: number;
    } => {
      const targetObj = selectedObjectId ? objectsById.get(selectedObjectId) : undefined;
      const forceGrid = (targetObj?.objectType ?? 'block') === 'block';
      const snapped = snapCoord(worldPt.x, worldPt.y, forceGrid);
      const cellKey = `${activeLayerId}:${snapped.x}:${snapped.y}:b${brushSize}`;
      if (!selectedObjectId || !activeLayer) {
        return {
          nextPlacements: currentPlacements,
          cellKey,
          added: false,
          removedIds: [],
          placedCol: snapped.col,
          placedRow: snapped.row,
        };
      }

      const offsets = getBrushOffsets(brushSize);
      let working = currentPlacements;
      const addedItems: MapPlacement[] = [];
      const removedIds: string[] = [];

      if (snapToGrid || forceGrid) {
        for (const dr of offsets) {
          for (const dc of offsets) {
            const c = snapped.col + dc;
            const r = snapped.row + dr;
            if (c < 0 || c >= gridCols || r < 0 || r >= gridRows) continue;
            const x = c * gridSize;
            const y = r * gridSize;

            const existingInCell = working.filter(
              (p) => p.layerId === activeLayer.id && p.x === x && p.y === y
            );
            if (existingInCell.some((p) => p.objectId === selectedObjectId)) {
              continue;
            }
            if (existingInCell.length > 0) {
              if (!overwriteCells) continue;
              const toRemove = new Set(existingInCell.map((p) => p.id));
              for (const rem of existingInCell) removedIds.push(rem.id);
              working = working.filter((p) => !toRemove.has(p.id));
            }

            addedItems.push({
              id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              objectId: selectedObjectId,
              layerId: activeLayer.id,
              x,
              y,
              width: gridSize,
              height: gridSize,
            });
          }
        }
      } else {
        if (!isWithinBoard(worldPt.x, worldPt.y)) {
          return {
            nextPlacements: currentPlacements,
            cellKey,
            added: false,
            removedIds: [],
            placedCol: snapped.col,
            placedRow: snapped.row,
          };
        }
        const minSpacing = Math.max(8, gridSize * 0.45);
        for (const dr of offsets) {
          for (const dc of offsets) {
            const px = snapped.x + dc * gridSize;
            const py = snapped.y + dr * gridSize;
            if (!isWithinBoard(px + gridSize / 2, py + gridSize / 2)) continue;
            const tooClose = working.some(
              (p) =>
                p.layerId === activeLayer.id &&
                p.objectId === selectedObjectId &&
                Math.hypot(p.x - px, p.y - py) < minSpacing
            );
            if (tooClose) continue;
            addedItems.push({
              id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              objectId: selectedObjectId,
              layerId: activeLayer.id,
              x: px,
              y: py,
              width: gridSize,
              height: gridSize,
            });
          }
        }
      }

      if (addedItems.length === 0 && removedIds.length === 0) {
        return {
          nextPlacements: currentPlacements,
          cellKey,
          added: false,
          removedIds: [],
          placedCol: snapped.col,
          placedRow: snapped.row,
        };
      }

      return {
        nextPlacements: [...working, ...addedItems],
        cellKey,
        added: addedItems.length > 0 || removedIds.length > 0,
        removedIds,
        placedCol: snapped.col,
        placedRow: snapped.row,
      };
    },
    [
      activeLayer,
      activeLayerId,
      brushSize,
      gridCols,
      gridRows,
      gridSize,
      isWithinBoard,
      objectsById,
      overwriteCells,
      selectedObjectId,
      snapCoord,
      snapToGrid,
    ]
  );

  const paintLineBetweenCells = useCallback(
    (
      fromCol: number,
      fromRow: number,
      toCol: number,
      toRow: number,
      startPlacements: MapPlacement[]
    ) => {
      let acc = startPlacements;
      let changed = false;
      const allRemoved: string[] = [];

      let c = fromCol;
      let r = fromRow;
      const dc = Math.abs(toCol - fromCol);
      const dr = Math.abs(toRow - fromRow);
      const sc = fromCol < toCol ? 1 : -1;
      const sr = fromRow < toRow ? 1 : -1;
      let err = dc - dr;

      while (true) {
        const res = placeObjectAt(
          { x: (c + 0.5) * gridSize, y: (r + 0.5) * gridSize },
          acc
        );
        if (res.added) {
          acc = res.nextPlacements;
          changed = true;
          if (res.removedIds.length > 0) allRemoved.push(...res.removedIds);
        }
        if (c === toCol && r === toRow) break;
        const e2 = 2 * err;
        if (e2 > -dr) {
          err -= dr;
          c += sc;
        }
        if (e2 < dc) {
          err += dc;
          r += sr;
        }
      }

      return { nextPlacements: acc, changed, removedIds: allRemoved };
    },
    [gridSize, placeObjectAt]
  );

  const eraseAtPoint = useCallback(
    (worldPt: { x: number; y: number }, currentPlacements: MapPlacement[]) => {
      if (brushSize === 1) {
        const hit = currentPlacements.find((p) => {
          if (p.layerId !== activeLayerId) return false;
          const pw = p.width ?? gridSize;
          const ph = p.height ?? gridSize;
          return worldPt.x >= p.x && worldPt.x <= p.x + pw && worldPt.y >= p.y && worldPt.y <= p.y + ph;
        });
        if (!hit) return { nextPlacements: currentPlacements, removedIds: [] as string[] };
        return {
          nextPlacements: currentPlacements.filter((p) => p.id !== hit.id),
          removedIds: [hit.id],
        };
      }

      const offsets = getBrushOffsets(brushSize);
      const col = Math.floor(worldPt.x / gridSize);
      const row = Math.floor(worldPt.y / gridSize);
      const minX = (col + offsets[0]) * gridSize;
      const maxX = (col + offsets[offsets.length - 1] + 1) * gridSize;
      const minY = (row + offsets[0]) * gridSize;
      const maxY = (row + offsets[offsets.length - 1] + 1) * gridSize;

      const removedIds: string[] = [];
      const nextPlacements = currentPlacements.filter((p) => {
        if (p.layerId !== activeLayerId) return true;
        const pw = p.width ?? gridSize;
        const ph = p.height ?? gridSize;
        const overlaps =
          p.x < maxX && p.x + pw > minX && p.y < maxY && p.y + ph > minY;
        if (overlaps) {
          removedIds.push(p.id);
          return false;
        }
        return true;
      });
      return { nextPlacements, removedIds };
    },
    [activeLayerId, brushSize, gridSize]
  );

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    cancelFocusAnimation();
    if (showMapConfigPopover) setShowMapConfigPopover(false);
    if (showShortcutsPopover) setShowShortcutsPopover(false);

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dx = pts[1].x - pts[0].x;
      const dy = pts[1].y - pts[0].y;
      const dist = Math.max(12, Math.hypot(dx, dy));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = viewportRef.current?.getBoundingClientRect();
      if (rect) {
        pinchStateRef.current = {
          startDist: dist,
          startZoom: zoom,
          anchorWorldX: (midX - rect.left - pan.x) / zoom,
          anchorWorldY: (midY - rect.top - pan.y) / zoom,
        };
      }
      interactionRef.current = {
        mode: 'pinch',
        startClientX: midX,
        startClientY: midY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      return;
    }

    if (e.button === 1 || e.button === 2 || spacePressed || tool === 'pan') {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      interactionRef.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      return;
    }

    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rawWorldPt = clientToWorld(e.clientX, e.clientY);
    const worldPt = clientToActiveLayerWorld(e.clientX, e.clientY);

    if (tool === 'pick-camera-center') {
      const fx = Math.max(0, Math.min(boardWidth, Math.round(rawWorldPt.x)));
      const fy = Math.max(0, Math.min(boardHeight, Math.round(rawWorldPt.y)));
      onUpdateMapData(map.id, {
        cameraMode: 'static',
        cameraFocusX: fx,
        cameraFocusY: fy,
      });
      setTool('select');
      interactionRef.current = {
        mode: 'none',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      return;
    }

    if (tool === 'anchor-main-actor') {
      const hit = findTopPlacementAt(worldPt.x, worldPt.y, true);
      if (hit) {
        onUpdateMapData(map.id, { mainActorPlacementId: hit.id });
        focusPlacementOnMap(hit, true);
      }
      interactionRef.current = {
        mode: 'none',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      return;
    }

    if (
      tool === 'eyedropper' ||
      (e.altKey && (tool === 'place' || tool === 'fill' || tool === 'erase'))
    ) {
      const hit =
        findTopPlacementAt(worldPt.x, worldPt.y, true) ??
        findTopPlacementAt(worldPt.x, worldPt.y, false);
      if (hit && objectsById.has(hit.objectId)) {
        const picked = objectsById.get(hit.objectId)!;
        setSelectedObjectId(hit.objectId);
        if (tool === 'eyedropper') setTool('place');
        triggerNotice(`Picked ${picked.name}`, 'info');
      } else {
        triggerNotice('No global object under cursor', 'warn');
      }
      interactionRef.current = {
        mode: 'none',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      return;
    }

    if (tool === 'place' && selectedObjectId && activeLayer) {
      if (activeLayer.locked) {
        triggerLockedNotice(activeLayer.name);
        return;
      }
      if (!activeLayer.visible) {
        const unhidden = map.layers.map((l) =>
          l.id === activeLayer.id ? { ...l, visible: true } : l
        );
        onUpdateMapData(map.id, { layers: unhidden });
      }

      const targetCol = Math.max(0, Math.min(gridCols - 1, Math.floor(worldPt.x / gridSize)));
      const targetRow = Math.max(0, Math.min(gridRows - 1, Math.floor(worldPt.y / gridSize)));

      if (e.shiftKey && lastPaintedCellRef.current) {
        const lineRes = paintLineBetweenCells(
          lastPaintedCellRef.current.col,
          lastPaintedCellRef.current.row,
          targetCol,
          targetRow,
          map.placements
        );
        lastPaintedCellRef.current = { col: targetCol, row: targetRow };
        interactionRef.current = {
          mode: 'place',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
          lastPlaceX: worldPt.x,
          lastPlaceY: worldPt.y,
          didMutate: lineRes.changed,
        };
        if (lineRes.changed) {
          const mainRemoved =
            Boolean(map.mainActorPlacementId) &&
            lineRes.removedIds.includes(map.mainActorPlacementId!);
          onUpdateMapData(map.id, {
            placements: lineRes.nextPlacements,
            ...(mainRemoved ? { mainActorPlacementId: null } : {}),
          });
        }
        return;
      }

      const { nextPlacements, cellKey, added, removedIds, placedCol, placedRow } =
        placeObjectAt(worldPt, map.placements);
      lastPaintedCellRef.current = { col: placedCol, row: placedRow };
      interactionRef.current = {
        mode: 'place',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        lastCellKey: cellKey,
        lastPlaceX: worldPt.x,
        lastPlaceY: worldPt.y,
        didMutate: added,
      };
      if (added) {
        const mainRemoved =
          Boolean(map.mainActorPlacementId) &&
          removedIds.includes(map.mainActorPlacementId!);
        onUpdateMapData(map.id, {
          placements: nextPlacements,
          ...(mainRemoved ? { mainActorPlacementId: null } : {}),
        });
      }
      return;
    }

    if (tool === 'fill' && selectedObjectId && activeLayer) {
      if (activeLayer.locked) {
        triggerLockedNotice(activeLayer.name);
        return;
      }
      if (!activeLayer.visible) {
        const unhidden = map.layers.map((l) =>
          l.id === activeLayer.id ? { ...l, visible: true } : l
        );
        onUpdateMapData(map.id, { layers: unhidden });
      }
      const startCol = Math.max(0, Math.min(gridCols - 1, Math.floor(worldPt.x / gridSize)));
      const startRow = Math.max(0, Math.min(gridRows - 1, Math.floor(worldPt.y / gridSize)));

      if (fillMode === 'flood') {
        const cells = computeFloodFillCells(startCol, startRow);
        if (cells.length > 0) {
          const cellKeySet = new Set(cells.map((c) => `${c.col}:${c.row}`));
          const removedIds: string[] = [];
          const kept = map.placements.filter((p) => {
            if (p.layerId !== activeLayer.id) return true;
            const cx = p.x + (p.width ?? gridSize) / 2;
            const cy = p.y + (p.height ?? gridSize) / 2;
            const c = Math.floor(cx / gridSize);
            const r = Math.floor(cy / gridSize);
            if (cellKeySet.has(`${c}:${r}`)) {
              removedIds.push(p.id);
              return false;
            }
            return true;
          });
          const newItems: MapPlacement[] = cells.map(({ col, row }) => ({
            id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            objectId: selectedObjectId,
            layerId: activeLayer.id,
            x: col * gridSize,
            y: row * gridSize,
            width: gridSize,
            height: gridSize,
          }));
          const nextPlacements = [...kept, ...newItems];
          const mainRemoved =
            Boolean(map.mainActorPlacementId) &&
            removedIds.includes(map.mainActorPlacementId!);
          onUpdateMapData(map.id, {
            placements: nextPlacements,
            ...(mainRemoved ? { mainActorPlacementId: null } : {}),
          });
          recordHistory(map.layers, nextPlacements);
          triggerNotice(`Flood filled ${cells.length} cells`, 'info');
        }
        interactionRef.current = {
          mode: 'none',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
        };
        return;
      }

      interactionRef.current = {
        mode: 'fill',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        fillStartCol: startCol,
        fillStartRow: startRow,
        didMutate: false,
      };
      setFillRectPreview({
        minCol: startCol,
        maxCol: startCol,
        minRow: startRow,
        maxRow: startRow,
      });
      return;
    }

    if (tool === 'erase') {
      if (activeLayer?.locked) {
        triggerLockedNotice(activeLayer.name);
        return;
      }
      const { nextPlacements, removedIds } = eraseAtPoint(worldPt, map.placements);
      let didMutate = false;
      if (removedIds.length > 0) {
        const mainRemoved =
          Boolean(map.mainActorPlacementId) &&
          removedIds.includes(map.mainActorPlacementId!);
        onUpdateMapData(map.id, {
          placements: nextPlacements,
          ...(mainRemoved ? { mainActorPlacementId: null } : {}),
        });
        setSelectedPlacementIds((prev) => prev.filter((id) => !removedIds.includes(id)));
        didMutate = true;
      }
      interactionRef.current = {
        mode: 'erase',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        lastPlaceX: worldPt.x,
        lastPlaceY: worldPt.y,
        didMutate,
      };
      return;
    }

    const hit = findTopPlacementAt(worldPt.x, worldPt.y, true);
    const clickedInsideMultiBounds =
      !hit &&
      !e.shiftKey &&
      selectedPlacementIds.length > 1 &&
      multiSelectionBounds !== null &&
      worldPt.x >= multiSelectionBounds.minX &&
      worldPt.x <= multiSelectionBounds.maxX &&
      worldPt.y >= multiSelectionBounds.minY &&
      worldPt.y <= multiSelectionBounds.maxY;

    if (hit || clickedInsideMultiBounds) {
      let nextIds: string[];
      let anchorPlacement: MapPlacement | undefined;

      if (hit) {
        const hitLayer = map.layers.find((l) => l.id === hit.layerId);
        if (hitLayer?.locked) {
          triggerLockedNotice(hitLayer.name);
          focusPlacementOnMap(hit, true);
          interactionRef.current = {
            mode: 'none',
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPanX: pan.x,
            startPanY: pan.y,
          };
          return;
        }

        if (e.shiftKey) {
          if (selectedPlacementIds.includes(hit.id)) {
            nextIds = selectedPlacementIds.filter((id) => id !== hit.id);
          } else {
            nextIds = [...selectedPlacementIds, hit.id];
          }
        } else {
          if (selectedPlacementIds.includes(hit.id) && selectedPlacementIds.length > 1) {
            nextIds = selectedPlacementIds;
          } else {
            nextIds = [hit.id];
          }
        }
        anchorPlacement = hit;
      } else {
        nextIds = selectedPlacementIds;
        anchorPlacement = map.placements.find((p) => nextIds.includes(p.id));
      }

      setSelectedPlacementIds(nextIds);
      if (!anchorPlacement || nextIds.length === 0) {
        interactionRef.current = {
          mode: 'none',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
        };
        return;
      }

      const draggedItems = map.placements.filter((p) => nextIds.includes(p.id));
      const hasLockedInGroup = draggedItems.some((p) => {
        const layer = map.layers.find((l) => l.id === p.layerId);
        return layer?.locked;
      });
      if (hasLockedInGroup) {
        triggerLockedNotice('Locked layer');
        interactionRef.current = {
          mode: 'none',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startPanX: pan.x,
          startPanY: pan.y,
        };
        return;
      }

      const anyBlock = draggedItems.some(
        (p) => resolvePlacementProps(p, objectsById, universalAssets).objectType === 'block'
      );
      const origMap = new Map<string, { x: number; y: number }>();
      for (const p of draggedItems) {
        origMap.set(p.id, { x: p.x, y: p.y });
      }

      interactionRef.current = {
        mode: 'drag-placement',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        dragPlacementId: anchorPlacement.id,
        dragIsBlock: anyBlock,
        dragStartWorldX: worldPt.x,
        dragStartWorldY: worldPt.y,
        dragPlacementsOrig: origMap,
        placementOrigX: anchorPlacement.x,
        placementOrigY: anchorPlacement.y,
        altClonePending: e.altKey && !e.shiftKey,
        dragActivated: false,
        didMutate: false,
      };
    } else {
      if (!e.shiftKey) {
        setSelectedPlacementIds([]);
      }
      interactionRef.current = {
        mode: 'marquee',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        dragStartWorldX: worldPt.x,
        dragStartWorldY: worldPt.y,
      };
      setMarqueeBox({
        startX: worldPt.x,
        startY: worldPt.y,
        currentX: worldPt.x,
        currentY: worldPt.y,
      });
    }
  };

  const handleResizeHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    placement: MapPlacement,
    handle: ResizeHandleDir
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const hitLayer = map.layers.find((l) => l.id === placement.layerId);
    if (hitLayer?.locked) {
      triggerLockedNotice(hitLayer.name);
      return;
    }
    const worldPt = clientToActiveLayerWorld(e.clientX, e.clientY);
    viewportRef.current?.setPointerCapture(e.pointerId);
    interactionRef.current = {
      mode: 'resize-placement',
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      dragPlacementId: placement.id,
      dragStartWorldX: worldPt.x,
      dragStartWorldY: worldPt.y,
      placementOrigX: placement.x,
      placementOrigY: placement.y,
      placementOrigW: placement.width,
      placementOrigH: placement.height,
      resizeHandle: handle,
      didMutate: false,
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (
      interactionRef.current.mode === 'pinch' &&
      activePointersRef.current.size >= 2 &&
      pinchStateRef.current
    ) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = viewportRef.current?.getBoundingClientRect();
      if (rect) {
        const nextZoom = Math.max(
          0.15,
          Math.min(
            12,
            Number(
              (
                pinchStateRef.current.startZoom *
                (dist / pinchStateRef.current.startDist)
              ).toFixed(2)
            )
          )
        );
        setZoom(nextZoom);
        setPan({
          x: Math.round(midX - rect.left - pinchStateRef.current.anchorWorldX * nextZoom),
          y: Math.round(midY - rect.top - pinchStateRef.current.anchorWorldY * nextZoom),
        });
      }
      return;
    }

    const worldPt = clientToActiveLayerWorld(e.clientX, e.clientY);
    setHoverWorld(worldPt);

    const inter = interactionRef.current;
    if (inter.mode === 'none') return;

    if (inter.mode === 'pan') {
      const dx = e.clientX - inter.startClientX;
      const dy = e.clientY - inter.startClientY;
      setPan({
        x: Math.round(inter.startPanX + dx),
        y: Math.round(inter.startPanY + dy),
      });
      return;
    }

    if (inter.mode === 'place' && selectedObjectId && activeLayer) {
      const targetObj = objectsById.get(selectedObjectId);
      const isFreeStroke = !snapToGrid && (targetObj?.objectType ?? 'block') !== 'block';
      const prevX = inter.lastPlaceX ?? worldPt.x;
      const prevY = inter.lastPlaceY ?? worldPt.y;
      const dist = Math.hypot(worldPt.x - prevX, worldPt.y - prevY);
      if (isFreeStroke && dist < Math.max(10, gridSize * 0.75)) {
        return;
      }

      const stepSize = isFreeStroke
        ? Math.max(12, gridSize * 0.75)
        : Math.max(6, gridSize * 0.4);
      const steps = Math.max(1, Math.ceil(dist / stepSize));

      let currentPlacementsAcc = map.placements;
      let anyAdded = false;
      const allRemovedIds: string[] = [];
      let lastKey = inter.lastCellKey;

      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const pt = {
          x: prevX + (worldPt.x - prevX) * t,
          y: prevY + (worldPt.y - prevY) * t,
        };
        const res = placeObjectAt(pt, currentPlacementsAcc);
        if (res.added) {
          currentPlacementsAcc = res.nextPlacements;
          anyAdded = true;
          lastKey = res.cellKey;
          lastPaintedCellRef.current = { col: res.placedCol, row: res.placedRow };
          if (res.removedIds.length > 0) allRemovedIds.push(...res.removedIds);
        }
      }

      inter.lastPlaceX = worldPt.x;
      inter.lastPlaceY = worldPt.y;
      inter.lastCellKey = lastKey;

      if (anyAdded) {
        inter.didMutate = true;
        const mainRemoved =
          Boolean(map.mainActorPlacementId) &&
          allRemovedIds.includes(map.mainActorPlacementId!);
        onUpdateMapData(map.id, {
          placements: currentPlacementsAcc,
          ...(mainRemoved ? { mainActorPlacementId: null } : {}),
        });
      }
      return;
    }

    if (inter.mode === 'fill' && inter.fillStartCol !== undefined && inter.fillStartRow !== undefined) {
      const col = Math.max(0, Math.min(gridCols - 1, Math.floor(worldPt.x / gridSize)));
      const row = Math.max(0, Math.min(gridRows - 1, Math.floor(worldPt.y / gridSize)));
      setFillRectPreview({
        minCol: Math.min(inter.fillStartCol, col),
        maxCol: Math.max(inter.fillStartCol, col),
        minRow: Math.min(inter.fillStartRow, row),
        maxRow: Math.max(inter.fillStartRow, row),
      });
      return;
    }

    if (inter.mode === 'erase') {
      const prevX = inter.lastPlaceX ?? worldPt.x;
      const prevY = inter.lastPlaceY ?? worldPt.y;
      const dist = Math.hypot(worldPt.x - prevX, worldPt.y - prevY);
      const stepSize = Math.max(6, gridSize * 0.4);
      const steps = Math.max(1, Math.ceil(dist / stepSize));

      let currentPlacementsAcc = map.placements;
      let didRemoveAny = false;
      const removedIds: string[] = [];

      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const pt = {
          x: prevX + (worldPt.x - prevX) * t,
          y: prevY + (worldPt.y - prevY) * t,
        };
        const res = eraseAtPoint(pt, currentPlacementsAcc);
        if (res.removedIds.length > 0) {
          currentPlacementsAcc = res.nextPlacements;
          removedIds.push(...res.removedIds);
          didRemoveAny = true;
        }
      }

      inter.lastPlaceX = worldPt.x;
      inter.lastPlaceY = worldPt.y;

      if (didRemoveAny) {
        inter.didMutate = true;
        setSelectedPlacementIds((prev) => prev.filter((id) => !removedIds.includes(id)));
        const mainRemoved =
          Boolean(map.mainActorPlacementId) && removedIds.includes(map.mainActorPlacementId!);
        onUpdateMapData(map.id, {
          placements: currentPlacementsAcc,
          ...(mainRemoved ? { mainActorPlacementId: null } : {}),
        });
      }
      return;
    }

    if (inter.mode === 'marquee') {
      setMarqueeBox((prev) =>
        prev
          ? { ...prev, currentX: worldPt.x, currentY: worldPt.y }
          : { startX: worldPt.x, startY: worldPt.y, currentX: worldPt.x, currentY: worldPt.y }
      );
      return;
    }

    if (
      inter.mode === 'drag-placement' &&
      inter.dragPlacementId &&
      inter.dragStartWorldX !== undefined &&
      inter.dragStartWorldY !== undefined &&
      inter.placementOrigX !== undefined &&
      inter.placementOrigY !== undefined
    ) {
      let basePlacements = map.placements;
      if (!inter.dragActivated) {
        const screenDist = Math.hypot(
          e.clientX - inter.startClientX,
          e.clientY - inter.startClientY
        );
        if (screenDist < 5) return;
        inter.dragActivated = true;

        if (inter.altClonePending && inter.dragPlacementsOrig && inter.dragPlacementsOrig.size > 0) {
          inter.altClonePending = false;
          const origIds = Array.from(inter.dragPlacementsOrig.keys());
          const newOrigMap = new Map<string, { x: number; y: number }>();
          const clones: MapPlacement[] = [];
          let newAnchorId = inter.dragPlacementId;

          for (const p of map.placements) {
            if (origIds.includes(p.id)) {
              const cloneId = `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
              if (p.id === inter.dragPlacementId) newAnchorId = cloneId;
              newOrigMap.set(cloneId, { x: p.x, y: p.y });
              clones.push({
                ...p,
                id: cloneId,
                override: clonePlacementOverride(p.override),
              });
            }
          }

          if (clones.length > 0) {
            inter.dragPlacementsOrig = newOrigMap;
            inter.dragPlacementId = newAnchorId;
            inter.didMutate = true;
            basePlacements = [...map.placements, ...clones];
            setSelectedPlacementIds(clones.map((c) => c.id));
            triggerNotice(
              `Cloned ${clones.length} ${clones.length === 1 ? 'object' : 'objects'}`,
              'info'
            );
          }
        }
      }

      const dx = worldPt.x - inter.dragStartWorldX;
      const dy = worldPt.y - inter.dragStartWorldY;
      const rawX = inter.placementOrigX + dx;
      const rawY = inter.placementOrigY + dy;
      const shouldSnap = Boolean(inter.dragIsBlock) || (snapToGrid && !e.altKey);
      const nextX = shouldSnap ? Math.round(rawX / gridSize) * gridSize : Math.round(rawX);
      const nextY = shouldSnap ? Math.round(rawY / gridSize) * gridSize : Math.round(rawY);
      const stepX = nextX - inter.placementOrigX;
      const stepY = nextY - inter.placementOrigY;

      if (stepX !== 0 || stepY !== 0) {
        inter.didMutate = true;
      }

      if (inter.dragPlacementsOrig && inter.dragPlacementsOrig.size > 0) {
        const origMap = inter.dragPlacementsOrig;
        const nextPlacements = basePlacements.map((p) => {
          const orig = origMap.get(p.id);
          if (orig) {
            return { ...p, x: orig.x + stepX, y: orig.y + stepY };
          }
          return p;
        });
        onUpdateMapData(map.id, { placements: nextPlacements });
      } else {
        const nextPlacements = basePlacements.map((p) =>
          p.id === inter.dragPlacementId ? { ...p, x: nextX, y: nextY } : p
        );
        onUpdateMapData(map.id, { placements: nextPlacements });
      }
      return;
    }

    if (
      inter.mode === 'resize-placement' &&
      inter.dragPlacementId &&
      inter.resizeHandle &&
      inter.dragStartWorldX !== undefined &&
      inter.dragStartWorldY !== undefined &&
      inter.placementOrigX !== undefined &&
      inter.placementOrigY !== undefined &&
      inter.placementOrigW !== undefined &&
      inter.placementOrigH !== undefined
    ) {
      const dx = worldPt.x - inter.dragStartWorldX;
      const dy = worldPt.y - inter.dragStartWorldY;
      const h = inter.resizeHandle;
      const origX = inter.placementOrigX;
      const origY = inter.placementOrigY;
      const origW = inter.placementOrigW;
      const origH = inter.placementOrigH;
      const origR = origX + origW;
      const origB = origY + origH;
      const minSz = 8;
      const isCorner = h === 'nw' || h === 'ne' || h === 'sw' || h === 'se';

      let left = origX;
      let top = origY;
      let nextW = origW;
      let nextH = origH;

      if (isCorner && origW > 0 && origH > 0) {
        const aspect = origW / origH;
        const anchorX = h.includes('w') ? origR : origX;
        const anchorY = h.includes('n') ? origB : origY;
        const rawW = h.includes('w') ? origW - dx : origW + dx;
        const rawH = h.includes('n') ? origH - dy : origH + dy;
        const scaleX = rawW / origW;
        const scaleY = rawH / origH;
        const uniformScale =
          Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY;
        const minScale = Math.max(minSz / origW, minSz / origH);
        const clampedScale = Math.max(minScale, uniformScale);

        nextW = Math.max(minSz, Math.round(origW * clampedScale));
        if (snapToGrid && !e.altKey) {
          nextW = Math.max(gridSize, Math.round(nextW / gridSize) * gridSize);
        }
        nextH = Math.max(minSz, Math.round(nextW / aspect));
        left = h.includes('w') ? anchorX - nextW : anchorX;
        top = h.includes('n') ? anchorY - nextH : anchorY;
      } else {
        let right = origR;
        let bottom = origB;

        if (h.includes('w')) left = Math.min(origR - minSz, Math.round(origX + dx));
        if (h.includes('e')) right = Math.max(origX + minSz, Math.round(origR + dx));
        if (h.includes('n')) top = Math.min(origB - minSz, Math.round(origY + dy));
        if (h.includes('s')) bottom = Math.max(origY + minSz, Math.round(origB + dy));

        if (snapToGrid && !e.altKey) {
          if (h.includes('w')) left = Math.min(origR - gridSize, Math.round(left / gridSize) * gridSize);
          if (h.includes('e')) right = Math.max(left + gridSize, Math.round(right / gridSize) * gridSize);
          if (h.includes('n')) top = Math.min(origB - gridSize, Math.round(top / gridSize) * gridSize);
          if (h.includes('s')) bottom = Math.max(top + gridSize, Math.round(bottom / gridSize) * gridSize);
        }

        nextW = Math.max(minSz, Math.round(right - left));
        nextH = Math.max(minSz, Math.round(bottom - top));
        if (e.shiftKey && origW > 0 && origH > 0) {
          const aspect = origW / origH;
          if (h === 'n' || h === 's') {
            nextW = Math.max(minSz, Math.round(nextH * aspect));
          } else {
            nextH = Math.max(minSz, Math.round(nextW / aspect));
          }
          if (h.includes('n')) top = bottom - nextH;
        }
      }

      if (
        left !== inter.placementOrigX ||
        top !== inter.placementOrigY ||
        nextW !== inter.placementOrigW ||
        nextH !== inter.placementOrigH
      ) {
        inter.didMutate = true;
      }

      const nextPlacements = map.placements.map((p) =>
        p.id === inter.dragPlacementId
          ? { ...p, x: left, y: top, width: nextW, height: nextH }
          : p
      );
      onUpdateMapData(map.id, { placements: nextPlacements });
    }
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }

    const inter = interactionRef.current;
    const movedScreenDist = Math.hypot(
      e.clientX - inter.startClientX,
      e.clientY - inter.startClientY
    );

    if (inter.mode === 'marquee') {
      if (marqueeBox) {
        const minX = Math.min(marqueeBox.startX, marqueeBox.currentX);
        const maxX = Math.max(marqueeBox.startX, marqueeBox.currentX);
        const minY = Math.min(marqueeBox.startY, marqueeBox.currentY);
        const maxY = Math.max(marqueeBox.startY, marqueeBox.currentY);

        if (maxX - minX > 3 || maxY - minY > 3) {
          const inside = map.placements
            .filter((p) => {
              if (p.layerId !== activeLayerId) return false;
              const pw = p.width ?? gridSize;
              const ph = p.height ?? gridSize;
              return p.x + pw >= minX && p.x <= maxX && p.y + ph >= minY && p.y <= maxY;
            })
            .map((p) => p.id);

          if (e.shiftKey) {
            const combined = Array.from(new Set([...selectedPlacementIds, ...inside]));
            setSelectedPlacementIds(combined);
          } else {
            setSelectedPlacementIds(inside);
          }
        }
      }
      setMarqueeBox(null);
      interactionRef.current = {
        mode: 'none',
        startClientX: 0,
        startClientY: 0,
        startPanX: 0,
        startPanY: 0,
      };
      return;
    }

    if (inter.mode === 'fill' && fillRectPreview && selectedObjectId && activeLayer) {
      const { minCol, maxCol, minRow, maxRow } = fillRectPreview;
      const newItems: MapPlacement[] = [];
      let working = map.placements;
      const removedIds: string[] = [];

      const existingMap = new Map<string, MapPlacement[]>();
      for (const p of map.placements) {
        if (p.layerId === activeLayer.id) {
          const key = `${p.x}:${p.y}`;
          const list = existingMap.get(key) ?? [];
          list.push(p);
          existingMap.set(key, list);
        }
      }

      const toRemoveSet = new Set<string>();
      for (let r = minRow; r <= maxRow; r++) {
        for (let c = minCol; c <= maxCol; c++) {
          const x = c * gridSize;
          const y = r * gridSize;
          const cellItems = existingMap.get(`${x}:${y}`) ?? [];
          if (cellItems.some((p) => p.objectId === selectedObjectId)) {
            continue;
          }
          if (cellItems.length > 0) {
            if (!overwriteCells) continue;
            for (const rem of cellItems) {
              toRemoveSet.add(rem.id);
              removedIds.push(rem.id);
            }
          }
          newItems.push({
            id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            objectId: selectedObjectId,
            layerId: activeLayer.id,
            x,
            y,
            width: gridSize,
            height: gridSize,
          });
        }
      }

      if (toRemoveSet.size > 0) {
        working = working.filter((p) => !toRemoveSet.has(p.id));
      }

      setFillRectPreview(null);
      if (newItems.length > 0 || removedIds.length > 0) {
        const nextPlacements = [...working, ...newItems];
        const mainRemoved =
          Boolean(map.mainActorPlacementId) &&
          removedIds.includes(map.mainActorPlacementId!);
        onUpdateMapData(map.id, {
          placements: nextPlacements,
          ...(mainRemoved ? { mainActorPlacementId: null } : {}),
        });
        recordHistory(map.layers, nextPlacements);
        triggerNotice(`Filled ${newItems.length} cells`, 'info');
      }
      interactionRef.current = {
        mode: 'none',
        startClientX: 0,
        startClientY: 0,
        startPanX: 0,
        startPanY: 0,
      };
      return;
    }

    if (
      inter.mode === 'drag-placement' &&
      inter.dragPlacementId &&
      !inter.didMutate &&
      movedScreenDist < 5
    ) {
      const clickedPlacement = map.placements.find((p) => p.id === inter.dragPlacementId);
      if (clickedPlacement && selectedPlacementIds.length <= 1) {
        focusPlacementOnMap(clickedPlacement, true);
      }
    }

    if (
      (inter.mode === 'place' ||
        inter.mode === 'erase' ||
        inter.mode === 'drag-placement' ||
        inter.mode === 'resize-placement') &&
      inter.didMutate
    ) {
      recordHistory(map.layers, map.placements);
    }
    interactionRef.current = {
      mode: 'none',
      startClientX: 0,
      startClientY: 0,
      startPanX: 0,
      startPanY: 0,
    };
  };

  const applyGridDimensions = (nextColsRaw: number, nextRowsRaw: number) => {
    const nextCols = Math.max(1, Math.min(128, Math.round(nextColsRaw) || gridCols));
    const nextRows = Math.max(1, Math.min(128, Math.round(nextRowsRaw) || gridRows));
    setColsInput(String(nextCols));
    setRowsInput(String(nextRows));
    onUpdateMapData(map.id, { gridCols: nextCols, gridRows: nextRows });
    window.setTimeout(() => {
      centerBoardInView(nextCols * gridSize, nextRows * gridSize);
    }, 10);
  };

  const handleApplyGridInputs = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCols = parseInt(colsInput, 10);
    const parsedRows = parseInt(rowsInput, 10);
    applyGridDimensions(
      Number.isFinite(parsedCols) ? parsedCols : gridCols,
      Number.isFinite(parsedRows) ? parsedRows : gridRows
    );
  };

  const handleCellSizeChange = (nextSize: number) => {
    const ratio = nextSize / gridSize;
    const scaledPlacements = map.placements.map((p) => ({
      ...p,
      x: Math.round(p.x * ratio),
      y: Math.round(p.y * ratio),
      width: typeof p.width === 'number' ? Math.round(p.width * ratio) : undefined,
      height: typeof p.height === 'number' ? Math.round(p.height * ratio) : undefined,
    }));
    onUpdateMapData(map.id, {
      gridSize: nextSize,
      placements: scaledPlacements,
    });
    recordHistory(map.layers, scaledPlacements);
  };

  const handleAddLayer = () => {
    const newLayer: MapLayer = {
      id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: `Layer ${map.layers.length + 1}`,
      visible: true,
      opacity: 1,
      parallaxX: 1,
      parallaxY: 1,
    };
    const nextLayers = [...map.layers, newLayer];
    setActiveLayerId(newLayer.id);
    setExpandedLayerId(newLayer.id);
    onUpdateMapData(map.id, { layers: nextLayers });
    recordHistory(nextLayers, map.placements);
  };

  const handleMoveLayer = (idx: number, delta: 1 | -1) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= map.layers.length) return;
    const nextLayers = [...map.layers];
    const [item] = nextLayers.splice(idx, 1);
    nextLayers.splice(targetIdx, 0, item);
    onUpdateMapData(map.id, { layers: nextLayers });
    recordHistory(nextLayers, map.placements);
  };

  const handleToggleLayerVisibility = (layerId: string) => {
    const nextLayers = map.layers.map((l) =>
      l.id === layerId ? { ...l, visible: !l.visible } : l
    );
    onUpdateMapData(map.id, { layers: nextLayers });
  };

  const handleLayerOpacityChange = (layerId: string, opacity: number) => {
    const nextLayers = map.layers.map((l) =>
      l.id === layerId ? { ...l, opacity: Math.max(0, Math.min(1, opacity)) } : l
    );
    onUpdateMapData(map.id, { layers: nextLayers });
  };

  const handleLayerParallaxChange = (
    layerId: string,
    axis: 'parallaxX' | 'parallaxY' | 'both',
    value: number
  ) => {
    const clamped = Number.isFinite(value)
      ? Math.max(0, Math.min(3, Math.round(value * 100) / 100))
      : 1;
    const nextLayers = map.layers.map((l) => {
      if (l.id !== layerId) return l;
      if (axis === 'both') return { ...l, parallaxX: clamped, parallaxY: clamped };
      return { ...l, [axis]: clamped };
    });
    onUpdateMapData(map.id, { layers: nextLayers });
  };

  const handleMergeLayerDown = (layerId: string) => {
    const idx = map.layers.findIndex((l) => l.id === layerId);
    if (idx <= 0) return;
    const targetLayer = map.layers[idx - 1];
    const nextPlacements = map.placements.map((p) =>
      p.layerId === layerId ? { ...p, layerId: targetLayer.id } : p
    );
    const nextLayers = map.layers.filter((l) => l.id !== layerId);
    if (activeLayerId === layerId) {
      setActiveLayerId(targetLayer.id);
    }
    setExpandedLayerId(targetLayer.id);
    onUpdateMapData(map.id, {
      layers: nextLayers,
      placements: nextPlacements,
    });
    recordHistory(nextLayers, nextPlacements);
  };

  const handleCommitLayerRename = (layerId: string) => {
    const trimmed = layerRenameValue.trim();
    setRenamingLayerId(null);
    if (!trimmed) return;
    const nextLayers = map.layers.map((l) =>
      l.id === layerId ? { ...l, name: trimmed } : l
    );
    onUpdateMapData(map.id, { layers: nextLayers });
    recordHistory(nextLayers, map.placements);
  };

  const handleDeleteLayer = (layerId: string) => {
    if (map.layers.length <= 1) return;
    const nextLayers = map.layers.filter((l) => l.id !== layerId);
    const nextPlacements = map.placements.filter((p) => p.layerId !== layerId);
    const anchorStillExists =
      map.mainActorPlacementId &&
      nextPlacements.some((p) => p.id === map.mainActorPlacementId);
    if (activeLayerId === layerId && nextLayers[0]) {
      setActiveLayerId(nextLayers[0].id);
      setExpandedLayerId(nextLayers[0].id);
    }
    if (selectedPlacement && selectedPlacement.layerId === layerId) {
      setSelectedPlacementId(null);
    }
    onUpdateMapData(map.id, {
      layers: nextLayers,
      placements: nextPlacements,
      ...(map.mainActorPlacementId && !anchorStillExists
        ? { mainActorPlacementId: null }
        : {}),
    });
    recordHistory(nextLayers, nextPlacements);
  };

  const handleToggleLayerLock = (layerId: string) => {
    const nextLayers = map.layers.map((l) =>
      l.id === layerId ? { ...l, locked: !l.locked } : l
    );
    onUpdateMapData(map.id, { layers: nextLayers });
    recordHistory(nextLayers, map.placements);
  };

  const handleDuplicateLayer = (layerId: string) => {
    const sourceIdx = map.layers.findIndex((l) => l.id === layerId);
    if (sourceIdx < 0) return;
    const sourceLayer = map.layers[sourceIdx];
    const clonedLayerId = `layer-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const clonedLayer: MapLayer = {
      ...sourceLayer,
      id: clonedLayerId,
      name: `${sourceLayer.name} Copy`,
      locked: false,
    };
    const nextLayers = [...map.layers];
    nextLayers.splice(sourceIdx + 1, 0, clonedLayer);
    const clonedPlacements: MapPlacement[] = map.placements
      .filter((p) => p.layerId === layerId)
      .map((p) => ({
        ...p,
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        layerId: clonedLayerId,
        override: p.override
          ? {
              ...p.override,
              childObjects: p.override.childObjects
                ? normalizeChildObjects(p.override.childObjects)
                : undefined,
              components: p.override.components
                ? normalizeComponents(p.override.components)
                : undefined,
              characterConfig: p.override.characterConfig
                ? { ...p.override.characterConfig }
                : undefined,
              collisionBox: p.override.collisionBox
                ? { ...p.override.collisionBox }
                : undefined,
              hitboxes: p.override.hitboxes
                ? normalizeHitboxes(p.override.hitboxes)
                : undefined,
              scripts: p.override.scripts
                ? normalizeObjectScripts(p.override.scripts)
                : undefined,
              localAttributes: p.override.localAttributes
                ? normalizeLocalAttributes(p.override.localAttributes)
                : undefined,
              animations: p.override.animations
                ? normalizeObjectAnimations(
                    p.override.animations,
                    p.override.objectType ?? 'block'
                  )
                : undefined,
            }
          : undefined,
      }));
    const nextPlacements = [...map.placements, ...clonedPlacements];
    setActiveLayerId(clonedLayerId);
    setExpandedLayerId(clonedLayerId);
    onUpdateMapData(map.id, { layers: nextLayers, placements: nextPlacements });
    recordHistory(nextLayers, nextPlacements);
  };

  const handleResizeSelectedPlacement = (scaleFactor: number) => {
    if (!selectedPlacement) return;
    const layer = map.layers.find((l) => l.id === selectedPlacement.layerId);
    if (layer?.locked) {
      triggerLockedNotice(layer.name);
      return;
    }
    const nextSize = Math.max(
      Math.round(gridSize / 2),
      Math.min(gridSize * 6, gridSize * scaleFactor)
    );
    const nextPlacements = map.placements.map((p) =>
      p.id === selectedPlacement.id ? { ...p, width: nextSize, height: nextSize } : p
    );
    onUpdateMapData(map.id, { placements: nextPlacements });
    recordHistory(map.layers, nextPlacements);
  };

  const handleSetPlacementDimensions = (
    placementId: string,
    width: number,
    height: number
  ) => {
    const target = map.placements.find((p) => p.id === placementId);
    if (!target) return;
    const layer = map.layers.find((l) => l.id === target.layerId);
    if (layer?.locked) {
      triggerLockedNotice(layer.name);
      return;
    }
    const clampedW = Math.max(8, Math.min(gridSize * 16, Math.round(width) || target.width || gridSize));
    const clampedH = Math.max(8, Math.min(gridSize * 16, Math.round(height) || target.height || gridSize));
    const nextPlacements = map.placements.map((p) =>
      p.id === placementId ? { ...p, width: clampedW, height: clampedH } : p
    );
    onUpdateMapData(map.id, { placements: nextPlacements });
    recordHistory(map.layers, nextPlacements);
  };

  const bgColor = map.backgroundColor || '#0A0B0D';
  const brightBg = isLightColor(bgColor);
  const cellGridStroke = brightBg ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.13)';
  const boardBorderStroke = brightBg ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.32)';
  const hoverHighlightStroke = brightBg ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.85)';

  const hoverInsideBoard =
    hoverWorld !== null && isWithinBoard(hoverWorld.x, hoverWorld.y);
  const activeIsBlock = (activeObject?.objectType ?? 'block') === 'block';
  const shouldSnapHover =
    tool === 'fill' ||
    ((tool === 'place' || tool === 'erase') && (activeIsBlock || snapToGrid));
  const hoverSnap =
    hoverWorld && hoverInsideBoard
      ? snapCoord(hoverWorld.x, hoverWorld.y, shouldSnapHover)
      : null;

  const floodPreviewCells = useMemo(() => {
    if (
      tool !== 'fill' ||
      fillMode !== 'flood' ||
      !hoverInsideBoard ||
      !hoverWorld ||
      !selectedObjectId ||
      !activeLayer ||
      fillRectPreview
    ) {
      return [];
    }
    const col = Math.max(0, Math.min(gridCols - 1, Math.floor(hoverWorld.x / gridSize)));
    const row = Math.max(0, Math.min(gridRows - 1, Math.floor(hoverWorld.y / gridSize)));
    return computeFloodFillCells(col, row);
  }, [
    activeLayer,
    computeFloodFillCells,
    fillMode,
    fillRectPreview,
    gridCols,
    gridRows,
    gridSize,
    hoverInsideBoard,
    hoverWorld,
    selectedObjectId,
    tool,
  ]);

  const activeGlobalCreateType: ObjectAssetType =
    globalTab === 'all' ? 'block' : globalTab;
  const activeGlobalMeta = getObjectTypeMeta(activeGlobalCreateType);
  const activeObjectSprite = activeObject
    ? resolveObjectSprite(activeObject, universalAssets)
    : undefined;

  return (
    <div
      className="h-screen w-full bg-[#0B0D12] text-[#E4E6F0] flex flex-col relative select-none overflow-hidden"
      aria-label={`Map canvas for ${map.name}`}
    >
      {/* Unified Map Configuration Popover (Grid, Background Color, Camera Mode, Camera Zoom) */}
      {showMapConfigPopover && (() => {
        const currentCamZoom =
          typeof map.cameraZoom === 'number' && Number.isFinite(map.cameraZoom)
            ? Math.max(0.25, Math.min(8.0, map.cameraZoom))
            : 1.0;
        const currentCamMode: MapCameraMode =
          map.cameraMode === 'static' || map.cameraMode === 'drag' || map.cameraMode === 'follow-main'
            ? map.cameraMode
            : 'follow-main';
        const currentFocusX =
          typeof map.cameraFocusX === 'number' && Number.isFinite(map.cameraFocusX)
            ? Math.round(map.cameraFocusX)
            : Math.round(boardWidth / 2);
        const currentFocusY =
          typeof map.cameraFocusY === 'number' && Number.isFinite(map.cameraFocusY)
            ? Math.round(map.cameraFocusY)
            : Math.round(boardHeight / 2);
        const presets = [
          { label: '0.5×', value: 0.5 },
          { label: '1.0×', value: 1.0 },
          { label: '2.0×', value: 2.0 },
          { label: '4.0×', value: 4.0 },
          { label: '6.0×', value: 6.0 },
        ];

        return (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-16 right-20 z-40 w-80 sm:w-84 max-h-[82vh] overflow-y-auto bg-[#1E222E] ring-1 ring-white/12 rounded-[26px] p-4 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-[#E4E6F0] flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#A8C7FA]" aria-hidden="true" />
                <span>Map Configuration</span>
              </span>
              <button
                type="button"
                onClick={() => setShowMapConfigPopover(false)}
                aria-label="Close map configuration"
                className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#2F374B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Map Grid Setup */}
            <div className="space-y-2.5 p-3 rounded-2xl bg-[#151822] ring-1 ring-white/6">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#E4E6F0] flex items-center gap-1.5">
                  <Grid3X3 className="w-3.5 h-3.5 text-[#A8C7FA]" aria-hidden="true" />
                  <span>Map Grid</span>
                </span>
                <span className="text-[10px] font-mono tabular-nums text-[#9CA4BA]">
                  {gridCols}×{gridRows} · {gridSize}px
                </span>
              </div>

              <form onSubmit={handleApplyGridInputs} className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={128}
                    value={colsInput}
                    onChange={(e) => setColsInput(e.target.value)}
                    aria-label="Grid columns"
                    className="w-full h-8 px-2 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono tabular-nums text-[#E4E6F0] text-center focus:outline-none focus:border-[#A8C7FA]"
                  />
                  <span className="text-xs text-[#7E869B]" aria-hidden="true">×</span>
                  <input
                    type="number"
                    min={1}
                    max={128}
                    value={rowsInput}
                    onChange={(e) => setRowsInput(e.target.value)}
                    aria-label="Grid rows"
                    className="w-full h-8 px-2 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono tabular-nums text-[#E4E6F0] text-center focus:outline-none focus:border-[#A8C7FA]"
                  />
                  <button
                    type="submit"
                    className="m3-motion m3-press h-8 px-3.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-[11px] font-semibold rounded-full shrink-0 cursor-pointer"
                  >
                    Apply
                  </button>
                </div>

                <div className="grid grid-cols-5 gap-1">
                  {GRID_DIMENSION_PRESETS.map((preset) => {
                    const active = gridCols === preset.cols && gridRows === preset.rows;
                    return (
                      <button
                        key={`${preset.cols}x${preset.rows}`}
                        type="button"
                        onClick={() => applyGridDimensions(preset.cols, preset.rows)}
                        className={`m3-motion py-1 text-[10px] font-mono tabular-nums rounded-full cursor-pointer ${
                          active
                            ? 'bg-[#244075] text-[#D6E3FF] font-semibold'
                            : 'bg-[#262B3A]/70 text-[#9CA4BA] hover:text-white'
                        }`}
                      >
                        {preset.cols}×{preset.rows}
                      </button>
                    );
                  })}
                </div>
              </form>

              <div className="grid grid-cols-5 gap-1">
                {GRID_CELL_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => handleCellSizeChange(sz)}
                    className={`m3-motion py-1 text-[10px] font-mono tabular-nums rounded-full cursor-pointer ${
                      gridSize === sz
                        ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                        : 'bg-[#262B3A]/70 text-[#DAE2F9] hover:bg-[#303749]'
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#DAE2F9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showGrid}
                    onChange={(e) => setShowGrid(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#A8C7FA] cursor-pointer"
                  />
                  <span>Show Grid</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#DAE2F9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showColliders}
                    onChange={(e) => setShowColliders(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#A8C7FA] cursor-pointer"
                  />
                  <span>Show All Colliders</span>
                </label>
              </div>

              <div className="flex items-center justify-between gap-3 pt-0.5">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#DAE2F9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(map.resetOnExit)}
                    onChange={(e) =>
                      onUpdateMapData(map.id, { resetOnExit: e.target.checked })
                    }
                    className="w-3.5 h-3.5 accent-[#A8C7FA] cursor-pointer"
                  />
                  <span>Reset on Exit</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#DAE2F9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(map.mirrorMode)}
                    onChange={(e) =>
                      onUpdateMapData(map.id, { mirrorMode: e.target.checked })
                    }
                    className="w-3.5 h-3.5 accent-[#A8C7FA] cursor-pointer"
                  />
                  <span>Mirror Mode</span>
                </label>
              </div>
            </div>

            {/* Map Background Color */}
            <div className="space-y-2 p-3 rounded-2xl bg-[#151822] ring-1 ring-white/6">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#E4E6F0] flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[#DFB8F5]" aria-hidden="true" />
                  <span>Background Color</span>
                </span>
                <span className="text-[10px] font-mono text-[#9CA4BA]">{bgColor}</span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {BG_PRESETS.map((swatch) => {
                  const active = bgColor.toUpperCase() === swatch.toUpperCase();
                  return (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => onUpdateMapData(map.id, { backgroundColor: swatch })}
                      aria-label={`Set background ${swatch}`}
                      style={{ backgroundColor: swatch }}
                      className={`h-6 rounded-xl cursor-pointer transition-transform ${
                        active
                          ? 'ring-2 ring-[#A8C7FA] ring-offset-2 ring-offset-[#151822] scale-105'
                          : 'ring-1 ring-white/20 hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5 pt-0.5">
                <input
                  type="color"
                  value={normalizeHex(bgColor) ?? '#0A0B0D'}
                  onChange={(e) =>
                    onUpdateMapData(map.id, { backgroundColor: e.target.value.toUpperCase() })
                  }
                  aria-label="Custom background color"
                  className="w-8 h-8 bg-transparent border border-white/15 rounded-xl cursor-pointer shrink-0"
                />
                <input
                  type="text"
                  value={bgHexInput}
                  onChange={(e) => {
                    setBgHexInput(e.target.value);
                    const valid = normalizeHex(e.target.value);
                    if (valid) onUpdateMapData(map.id, { backgroundColor: valid });
                  }}
                  onBlur={() => setBgHexInput(bgColor)}
                  maxLength={7}
                  aria-label="Background hex color"
                  className="flex-1 min-w-0 h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl font-mono text-xs text-[#E4E6F0] focus:outline-none focus:border-[#A8C7FA]"
                />
                <button
                  type="button"
                  onClick={() => onUpdateMapData(map.id, { backgroundColor: '#0A0B0D' })}
                  className="m3-motion m3-press h-8 px-3 text-[11px] font-medium text-[#DAE2F9] hover:text-white bg-[#262B3A] hover:bg-[#303749] rounded-full cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Camera Mode */}
            <div className="space-y-2 p-3 rounded-2xl bg-[#151822] ring-1 ring-white/6">
              <span className="block text-[11px] font-semibold text-[#E4E6F0]">Camera Mode</span>
              <div className="grid grid-cols-3 gap-1 bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5">
                {(
                  [
                    { id: 'follow-main', label: 'Main Actor', icon: Crosshair },
                    { id: 'static', label: 'Static', icon: LocateFixed },
                    { id: 'drag', label: 'Drag Map', icon: Hand },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = currentCamMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateMapData(map.id, { cameraMode: opt.id })}
                      className={`m3-motion flex items-center justify-center gap-1 py-1.5 px-1.5 text-[10px] font-semibold rounded-full cursor-pointer ${
                        active
                          ? 'bg-[#244075] text-[#D6E3FF]'
                          : 'text-[#9CA4BA] hover:text-white'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {currentCamMode === 'follow-main' && (
                <div className="p-2.5 bg-[#1B1F2A] rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#9CA4BA]">Main Actor:</span>
                    {mainActorResolved ? (
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span className="px-2 py-0.5 rounded-full bg-[#244075] text-[#D6E3FF] text-[9px] font-semibold tracking-wider uppercase leading-tight shrink-0">
                          MAIN
                        </span>
                        <span className="text-[#E4E6F0] font-medium truncate">
                          {mainActorResolved.name}
                        </span>
                      </span>
                    ) : (
                      <span className="text-[#9CA4BA]">None (fallback Player)</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMapConfigPopover(false);
                        setTool('anchor-main-actor');
                      }}
                      className="m3-motion m3-press flex-1 h-7 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3 text-[#A8C7FA]" aria-hidden="true" />
                      <span>{mainActorResolved ? 'Move Anchor' : 'Anchor to Object'}</span>
                    </button>
                    {mainActorResolved && (
                      <button
                        type="button"
                        onClick={() => onUpdateMapData(map.id, { mainActorPlacementId: null })}
                        className="m3-motion m3-press h-7 px-2.5 bg-[#5C1E24] hover:bg-[#70262D] rounded-full text-[10px] font-medium text-[#FFDAD6] cursor-pointer"
                      >
                        Unlink
                      </button>
                    )}
                  </div>
                </div>
              )}

              {currentCamMode === 'static' && (
                <div className="p-2.5 bg-[#1B1F2A] rounded-xl space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex items-center gap-1.5 text-[11px] text-[#9CA4BA]">
                      <span>X:</span>
                      <input
                        type="number"
                        min={0}
                        max={boardWidth}
                        value={currentFocusX}
                        onChange={(e) =>
                          onUpdateMapData(map.id, {
                            cameraFocusX: Math.max(0, Math.min(boardWidth, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full h-7 px-2 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono text-[#E4E6F0]"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-[#9CA4BA]">
                      <span>Y:</span>
                      <input
                        type="number"
                        min={0}
                        max={boardHeight}
                        value={currentFocusY}
                        onChange={(e) =>
                          onUpdateMapData(map.id, {
                            cameraFocusY: Math.max(0, Math.min(boardHeight, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full h-7 px-2 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono text-[#E4E6F0]"
                      />
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMapConfigPopover(false);
                        setTool('pick-camera-center');
                      }}
                      className="m3-motion m3-press flex-1 h-7 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3 text-[#A8C7FA]" aria-hidden="true" />
                      <span>Pick Point on Map</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateMapData(map.id, {
                          cameraFocusX: Math.round(boardWidth / 2),
                          cameraFocusY: Math.round(boardHeight / 2),
                        })
                      }
                      className="m3-motion m3-press h-7 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[10px] font-medium text-[#DAE2F9] cursor-pointer"
                    >
                      Center
                    </button>
                  </div>
                </div>
              )}

              {currentCamMode === 'drag' && (
                <p className="text-[11px] text-[#9CA4BA] leading-relaxed p-2.5 bg-[#1B1F2A] rounded-xl">
                  Players can slide or drag across the screen to pan the camera around the map.
                </p>
              )}
            </div>

            {/* Camera Zoom */}
            <div className="space-y-2 p-3 rounded-2xl bg-[#151822] ring-1 ring-white/6">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#E4E6F0] flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-[#A8C7FA]" aria-hidden="true" />
                  <span>Camera Zoom</span>
                </span>
                <span className="text-xs font-mono font-semibold text-[#A6F0C6]">
                  {currentCamZoom.toFixed(2)}×
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[#9CA4BA] font-mono">0.25×</span>
                <input
                  type="range"
                  min="0.25"
                  max="8.0"
                  step="0.05"
                  value={currentCamZoom}
                  onChange={(e) =>
                    onUpdateMapData(map.id, {
                      cameraZoom: Math.round(parseFloat(e.target.value) * 100) / 100,
                    })
                  }
                  aria-label="Map camera zoom slider"
                  className="m3-slider flex-1"
                />
                <span className="text-[10px] text-[#9CA4BA] font-mono">8.0×</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {presets.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => onUpdateMapData(map.id, { cameraZoom: p.value })}
                    className={`m3-motion py-1 text-[10px] font-mono rounded-full cursor-pointer ${
                      Math.abs(currentCamZoom - p.value) < 0.04
                        ? 'bg-[#244075] text-[#D6E3FF] font-semibold'
                        : 'bg-[#262B3A]/70 text-[#9CA4BA] hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer select-none">
                <span className="text-[11px] text-[#DAE2F9]">Constrained Camera</span>
                <input
                  type="checkbox"
                  checked={map.cameraConstrained !== false}
                  onChange={(e) =>
                    onUpdateMapData(map.id, { cameraConstrained: e.target.checked })
                  }
                  className="w-3.5 h-3.5 accent-[#A8C7FA] cursor-pointer"
                />
              </label>
            </div>
          </div>
        );
      })()}

      {/* Full-Bleed Map Workspace */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        <main
          ref={viewportRef}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          onPointerLeave={() => setHoverWorld(null)}
          onContextMenu={(e) => e.preventDefault()}
          className={`w-full h-full relative overflow-hidden touch-none bg-[#090B10] ${
            spacePressed || tool === 'pan'
              ? 'cursor-grab active:cursor-grabbing'
              : (tool === 'place' && activeObject) ||
                (tool === 'fill' && activeObject) ||
                tool === 'eyedropper' ||
                tool === 'anchor-main-actor' ||
                tool === 'pick-camera-center'
              ? 'cursor-crosshair'
              : tool === 'erase'
              ? 'cursor-cell'
              : 'cursor-default'
          }`}
        >
          {/* Bounded Map Board Container */}
          <div
            className="absolute top-0 left-0 pointer-events-none"
            style={{
              width: `${boardWidth}px`,
              height: `${boardHeight}px`,
              backgroundColor: bgColor,
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: '0 0',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            }}
          >
            {/* Layers & Placed Objects (Inactive layers rendered semi-gray; per-layer parallax applied) */}
            {map.layers.map((layer) => {
              if (!layer.visible) return null;
              const isActiveLayer = layer.id === activeLayer?.id;
              const shift = getLayerParallaxShift(layer);
              const layerPlacements = map.placements.filter((p) => p.layerId === layer.id);
              return (
                <div
                  key={layer.id}
                  style={{
                    opacity: layer.opacity,
                    transform:
                      shift.x === 0 && shift.y === 0
                        ? undefined
                        : `translate3d(${shift.x}px, ${shift.y}px, 0)`,
                    filter: isActiveLayer
                      ? undefined
                      : 'grayscale(82%) saturate(0.35) brightness(0.76)',
                  }}
                  className="absolute inset-0"
                >
                  {layerPlacements.map((placement) => {
                    const resolved = resolvePlacementProps(
                      placement,
                      objectsById,
                      universalAssets
                    );
                    const isSelected = selectedPlacementIds.includes(placement.id);
                    const isMainAnchor = map.mainActorPlacementId === placement.id;
                    const isEditingColliders =
                      isSelected && (inspectorTab === 'colliders' || showColliders);
                    const canFreeResize =
                      isSelected &&
                      selectedPlacementIds.length === 1 &&
                      tool === 'select' &&
                      !layer.locked &&
                      !isEditingColliders &&
                      resolved.objectType !== 'block';
                    const handleSize = Math.max(7, Math.min(12, 9 / zoom));
                    const handleOffset = -handleSize / 2;

                    const hasTint =
                      resolved.tintColor &&
                      resolved.tintColor.toUpperCase() !== '#FFFFFF';
                    const outlineComp = resolved.components.find(
                      (c) => c.enabled && c.type === 'outline'
                    );
                    const outlineColor =
                      typeof outlineComp?.settings.color === 'string'
                        ? outlineComp.settings.color
                        : '#A8C7FA';
                    const outlineWidth =
                      typeof outlineComp?.settings.width === 'number'
                        ? Math.max(1, Math.min(8, outlineComp.settings.width))
                        : 2;

                    return (
                      <div
                        key={placement.id}
                        style={{
                          transform: `translate3d(${placement.x}px, ${placement.y}px, 0)`,
                          width: `${placement.width}px`,
                          height: `${placement.height}px`,
                          opacity:
                            (resolved.opacity / 100) * (resolved.enabled ? 1 : 0.42),
                          boxShadow: outlineComp
                            ? `0 0 0 ${outlineWidth}px ${outlineColor}`
                            : undefined,
                        }}
                        className={`absolute top-0 left-0 flex items-center justify-center ${
                          isSelected
                            ? 'ring-2 ring-[#A8C7FA] bg-[#A8C7FA]/10'
                            : isMainAnchor
                            ? 'ring-1 ring-white/30'
                            : !resolved.enabled
                            ? 'outline-1 outline-dashed outline-[#FFB4AB]/55'
                            : ''
                        }`}
                      >
                        {resolved.sprite ? (
                          resolved.textureFit === 'tile' ? (
                            <div
                              aria-label={resolved.name}
                              style={{
                                backgroundImage: `url(${resolved.sprite.dataUrl})`,
                                backgroundRepeat: 'repeat',
                                backgroundSize: `${Math.max(8, gridSize)}px ${Math.max(8, gridSize)}px`,
                                backgroundColor: hasTint ? resolved.tintColor : undefined,
                                backgroundBlendMode: hasTint ? 'multiply' : undefined,
                              }}
                              className={`w-full h-full ${
                                textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                              }`}
                            />
                          ) : (
                            <div className="relative w-full h-full overflow-hidden">
                              <img
                                src={resolved.sprite.dataUrl}
                                alt={resolved.name}
                                referrerPolicy="no-referrer"
                                className={`w-full h-full ${
                                  resolved.textureFit === 'cover' ? 'object-cover' : 'object-fill'
                                } ${
                                  textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                                }`}
                              />
                              {hasTint && (
                                <div
                                  style={{
                                    backgroundColor: resolved.tintColor,
                                    mixBlendMode: 'multiply',
                                  }}
                                  className="absolute inset-0 pointer-events-none"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                          )
                        ) : (
                          <div
                            style={{
                              backgroundColor: hasTint ? resolved.tintColor : undefined,
                            }}
                            className={`w-full h-full ring-1 ring-white/15 flex items-center justify-center ${
                              hasTint ? '' : 'bg-[#1E222E]/85'
                            }`}
                          >
                            <ObjectTypeGlyph
                              type={resolved.objectType}
                              className="w-4 h-4 text-black"
                            />
                          </div>
                        )}

                        {resolved.objectType !== 'decoration' &&
                          (showColliders || isEditingColliders) && (
                          <MapColliderOverlay
                            objectWidth={resolved.width ?? placement.width ?? gridSize}
                            objectHeight={resolved.height ?? placement.height ?? gridSize}
                            objectType={resolved.objectType}
                            zoom={zoom}
                            locked={Boolean(layer.locked)}
                            interactive={isSelected && inspectorTab === 'colliders'}
                            collisionBox={resolved.collisionBox}
                            hitboxes={resolved.hitboxes}
                            activeCollider={isSelected ? activeCollider : null}
                            onSelectCollider={(target) => {
                              setSelectedPlacementId(placement.id);
                              setActiveCollider(target);
                              setInspectorTab('colliders');
                            }}
                            onChangeCollisionBox={(nextCb) =>
                              updateSelectedPlacementFields({ collisionBox: nextCb }, true)
                            }
                            onChangeHitboxes={(nextHb) =>
                              updateSelectedPlacementFields({ hitboxes: nextHb }, true)
                            }
                            onInteractionEnd={() =>
                              recordHistory(map.layers, map.placements)
                            }
                          />
                        )}

                        {isMainAnchor && (
                          <span
                            className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full bg-[#244075]/90 text-[#D6E3FF] text-[7px] font-semibold tracking-wider uppercase leading-none pointer-events-none whitespace-nowrap shadow"
                            title="Main Actor"
                          >
                            MAIN
                          </span>
                        )}

                        {canFreeResize &&
                          (
                            [
                              { dir: 'nw', style: { top: handleOffset, left: handleOffset }, cursor: 'nwse-resize' },
                              { dir: 'n', style: { top: handleOffset, left: '50%', marginLeft: handleOffset }, cursor: 'ns-resize' },
                              { dir: 'ne', style: { top: handleOffset, right: handleOffset }, cursor: 'nesw-resize' },
                              { dir: 'e', style: { top: '50%', marginTop: handleOffset, right: handleOffset }, cursor: 'ew-resize' },
                              { dir: 'se', style: { bottom: handleOffset, right: handleOffset }, cursor: 'nwse-resize' },
                              { dir: 's', style: { bottom: handleOffset, left: '50%', marginLeft: handleOffset }, cursor: 'ns-resize' },
                              { dir: 'sw', style: { bottom: handleOffset, left: handleOffset }, cursor: 'nesw-resize' },
                              { dir: 'w', style: { top: '50%', marginTop: handleOffset, left: handleOffset }, cursor: 'ew-resize' },
                            ] as { dir: ResizeHandleDir; style: React.CSSProperties; cursor: string }[]
                          ).map((handle) => (
                            <button
                              key={handle.dir}
                              type="button"
                              aria-label={`Resize ${handle.dir}`}
                              onPointerDown={(e) =>
                                handleResizeHandlePointerDown(e, placement, handle.dir)
                              }
                              style={{
                                ...handle.style,
                                width: `${handleSize}px`,
                                height: `${handleSize}px`,
                                cursor: handle.cursor,
                              }}
                              className="pointer-events-auto absolute z-30 bg-[#A8C7FA] border border-[#062E6F] rounded-full shadow-sm hover:scale-125 transition-transform"
                            />
                          ))}
                      </div>
                    );
                  })}
                </div>
              );
            })}

            {/* Crisp Uniform Grid Lines, Map Board Outline & Static Camera Target */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none z-10"
              viewBox={`0 0 ${boardWidth} ${boardHeight}`}
              aria-hidden="true"
            >
              {showGrid && (
                <>
                  <defs>
                    <pattern
                      id="board-cell-grid"
                      width={gridSize}
                      height={gridSize}
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d={`M ${gridSize} 0 L 0 0 0 ${gridSize}`}
                        fill="none"
                        stroke={cellGridStroke}
                        strokeWidth={1 / zoom}
                      />
                    </pattern>
                  </defs>
                  <rect width={boardWidth} height={boardHeight} fill="url(#board-cell-grid)" />
                </>
              )}
              <rect
                x={0}
                y={0}
                width={boardWidth}
                height={boardHeight}
                fill="none"
                stroke={boardBorderStroke}
                strokeWidth={1.5 / zoom}
              />

              {(map.cameraMode === 'static' || tool === 'pick-camera-center') && (() => {
                const fx =
                  typeof map.cameraFocusX === 'number' && Number.isFinite(map.cameraFocusX)
                    ? map.cameraFocusX
                    : boardWidth / 2;
                const fy =
                  typeof map.cameraFocusY === 'number' && Number.isFinite(map.cameraFocusY)
                    ? map.cameraFocusY
                    : boardHeight / 2;
                const arm = Math.max(10, 14 / zoom);
                const r = Math.max(5, 7 / zoom);
                return (
                  <g>
                    <circle
                      cx={fx}
                      cy={fy}
                      r={r}
                      fill="rgba(168, 199, 250, 0.2)"
                      stroke="#A8C7FA"
                      strokeWidth={1.5 / zoom}
                    />
                    <line
                      x1={fx - arm}
                      y1={fy}
                      x2={fx + arm}
                      y2={fy}
                      stroke="#A8C7FA"
                      strokeWidth={1.5 / zoom}
                    />
                    <line
                      x1={fx}
                      y1={fy - arm}
                      x2={fx}
                      y2={fy + arm}
                      stroke="#A8C7FA"
                      strokeWidth={1.5 / zoom}
                    />
                  </g>
                );
              })()}

              {floodPreviewCells.length > 0 && (
                <g>
                  {floodPreviewCells.map(({ col, row }) => (
                    <rect
                      key={`flood-${col}-${row}`}
                      x={col * gridSize + activeLayerShift.x}
                      y={row * gridSize + activeLayerShift.y}
                      width={gridSize}
                      height={gridSize}
                      fill="rgba(168, 199, 250, 0.25)"
                      stroke="rgba(168, 199, 250, 0.72)"
                      strokeWidth={1 / zoom}
                    />
                  ))}
                </g>
              )}
            </svg>

            {/* Hover Brush / Eraser / Fill Preview */}
            {hoverSnap &&
              (tool === 'place' || tool === 'erase' || (tool === 'fill' && fillMode === 'rect')) &&
              (() => {
                const isBrushFootprint = tool === 'place' || tool === 'erase';
                const footprintCount = isBrushFootprint ? brushSize : 1;
                const offsets = isBrushFootprint ? getBrushOffsets(brushSize) : [0];
                const minOffset = offsets[0];
                const previewX = hoverSnap.x + minOffset * gridSize + activeLayerShift.x;
                const previewY = hoverSnap.y + minOffset * gridSize + activeLayerShift.y;
                const previewSize = footprintCount * gridSize;
                return (
                  <div
                    style={{
                      transform: `translate3d(${previewX}px, ${previewY}px, 0)`,
                      width: `${previewSize}px`,
                      height: `${previewSize}px`,
                      borderColor:
                        tool === 'erase' ? 'rgba(255,180,171,0.9)' : hoverHighlightStroke,
                      borderWidth: `${Math.max(1, 1.5 / zoom)}px`,
                    }}
                    className={`absolute top-0 left-0 z-20 grid border ${
                      tool === 'erase' ? 'bg-red-500/15' : 'bg-white/5'
                    }`}
                  >
                    <div
                      style={{
                        gridTemplateColumns: `repeat(${footprintCount}, minmax(0, 1fr))`,
                        gridTemplateRows: `repeat(${footprintCount}, minmax(0, 1fr))`,
                      }}
                      className="w-full h-full grid"
                    >
                      {offsets.map((dr) =>
                        offsets.map((dc) => (
                          <div
                            key={`cell-${dc}-${dr}`}
                            className={`flex items-center justify-center ${
                              footprintCount > 1 ? 'border border-white/20' : ''
                            }`}
                          >
                            {(tool === 'place' || tool === 'fill') && activeObject && (
                              <div className="w-full h-full opacity-65 flex items-center justify-center">
                                {activeObjectSprite ? (
                                  <img
                                    src={activeObjectSprite.dataUrl}
                                    alt=""
                                    referrerPolicy="no-referrer"
                                    className={`w-full h-full object-contain ${
                                      textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                                    }`}
                                  />
                                ) : (
                                  <ObjectTypeGlyph
                                    type={activeObject.objectType}
                                    className="w-4 h-4 text-black"
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })()}

            {/* Fill Rect Preview */}
            {fillRectPreview && (() => {
              const x = fillRectPreview.minCol * gridSize;
              const y = fillRectPreview.minRow * gridSize;
              const cols = fillRectPreview.maxCol - fillRectPreview.minCol + 1;
              const rows = fillRectPreview.maxRow - fillRectPreview.minRow + 1;
              const w = cols * gridSize;
              const h = rows * gridSize;
              const count = cols * rows;
              return (
                <div
                  style={{
                    transform: `translate3d(${x + activeLayerShift.x}px, ${y + activeLayerShift.y}px, 0)`,
                    width: `${w}px`,
                    height: `${h}px`,
                  }}
                  className="absolute top-0 left-0 z-20 pointer-events-none border-2 border-dashed border-[#A8C7FA] bg-[#A8C7FA]/20 flex items-center justify-center"
                >
                  <span className="px-2 py-0.5 rounded-full bg-[#171A23]/92 text-[#A8C7FA] text-[10px] font-mono font-semibold tracking-wide border border-[#A8C7FA]/40 shadow-sm pointer-events-none whitespace-nowrap">
                    {count} {count === 1 ? 'cell' : 'cells'} ({cols}×{rows})
                  </span>
                </div>
              );
            })()}

            {/* Multi-Selection Group Bounds */}
            {multiSelectionBounds && (
              <div
                style={{
                  transform: `translate3d(${multiSelectionBounds.minX + activeLayerShift.x}px, ${multiSelectionBounds.minY + activeLayerShift.y}px, 0)`,
                  width: `${multiSelectionBounds.width}px`,
                  height: `${multiSelectionBounds.height}px`,
                }}
                className="absolute top-0 left-0 z-20 pointer-events-none border border-dashed border-[#A8C7FA]/90 bg-[#A8C7FA]/6 rounded-[2px]"
              >
                <span className="absolute -top-5 left-0 px-1.5 py-0.5 rounded-full bg-[#171A23]/92 text-[#A8C7FA] text-[9px] font-mono font-semibold ring-1 ring-[#A8C7FA]/35 whitespace-nowrap shadow">
                  {selectedPlacementIds.length} selected · {Math.round(multiSelectionBounds.width)}×
                  {Math.round(multiSelectionBounds.height)}
                </span>
              </div>
            )}

            {/* Marquee Selection Box */}
            {marqueeBox && (() => {
              const minX = Math.min(marqueeBox.startX, marqueeBox.currentX);
              const maxX = Math.max(marqueeBox.startX, marqueeBox.currentX);
              const minY = Math.min(marqueeBox.startY, marqueeBox.currentY);
              const maxY = Math.max(marqueeBox.startY, marqueeBox.currentY);
              return (
                <div
                  style={{
                    transform: `translate3d(${minX + activeLayerShift.x}px, ${minY + activeLayerShift.y}px, 0)`,
                    width: `${Math.max(1, maxX - minX)}px`,
                    height: `${Math.max(1, maxY - minY)}px`,
                  }}
                  className="absolute top-0 left-0 z-30 pointer-events-none border border-[#A8C7FA] bg-[#A8C7FA]/15 rounded-[2px]"
                />
              );
            })()}
          </div>

          {/* Floating Top Header Bar (Responsive wrap prevents overlap on narrower screens) */}
          <div className="absolute top-3 inset-x-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            {/* Left: Back + Map Badge + Save + Undo/Redo */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="flex flex-wrap items-center gap-1.5 sm:gap-2 pointer-events-auto min-w-0"
            >
              <button
                type="button"
                onClick={handleAttemptBack}
                title="Back to World Map"
                aria-label="Back to World Map"
                className="m3-motion m3-press w-9 h-9 flex items-center justify-center rounded-full bg-[#1E222E]/90 hover:bg-[#282E3E] backdrop-blur-md ring-1 ring-white/10 text-[#E4E6F0] cursor-pointer shadow-lg shrink-0"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="hidden md:flex items-center gap-2 h-9 px-3.5 rounded-full bg-[#1E222E]/85 backdrop-blur-md ring-1 ring-white/10 text-xs shadow-lg min-w-0">
                <span className="text-[#9CA4BA] truncate max-w-[110px]">{projectName}</span>
                <span className="text-[#565E73]" aria-hidden="true">·</span>
                <span className="font-display font-semibold text-[#E4E6F0] truncate max-w-[140px]">
                  {map.name}
                </span>
                {hasUnsavedChanges && (
                  <span
                    title="Unsaved changes"
                    className="w-2 h-2 rounded-full bg-[#FBBF24] shrink-0"
                  />
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveMap}
                title="Save map changes (Ctrl+S)"
                className={`m3-motion m3-press h-9 px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-lg shrink-0 ${
                  hasUnsavedChanges
                    ? 'bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F]'
                    : savedNotice
                    ? 'bg-[#1A3526] text-[#B8F3CD] ring-1 ring-[#34D399]/35'
                    : 'bg-[#1E222E]/90 hover:bg-[#282E3E] text-[#CBD5E1] ring-1 ring-white/10'
                }`}
              >
                {savedNotice && !hasUnsavedChanges ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Saved</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {hasUnsavedChanges ? 'Save*' : 'Save'}
                    </span>
                  </>
                )}
              </button>

              <div className="flex items-center gap-0.5 h-9 px-1 rounded-full bg-[#1E222E]/90 backdrop-blur-md ring-1 ring-white/10 shadow-lg shrink-0">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={historyIndex <= 0}
                  title="Undo (Ctrl+Z)"
                  aria-label="Undo"
                  className="m3-motion m3-press w-7 h-7 flex items-center justify-center rounded-full text-[#DAE2F9] hover:text-white hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={historyIndex >= historyRef.current.length - 1}
                  title="Redo (Ctrl+Y)"
                  aria-label="Redo"
                  className="m3-motion m3-press w-7 h-7 flex items-center justify-center rounded-full text-[#DAE2F9] hover:text-white hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Center: [ Map | UI ⇄ ] Switcher */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="flex items-center bg-[#1E222E]/92 backdrop-blur-md ring-1 ring-white/12 rounded-full p-1 shadow-xl pointer-events-auto shrink-0"
            >
              <button
                type="button"
                className="m3-motion h-7 px-3.5 rounded-full bg-[#244075] text-[#D6E3FF] text-xs font-semibold cursor-default whitespace-nowrap"
              >
                Map
              </button>
              {onOpenUiEditor ? (
                <button
                  type="button"
                  onClick={handleAttemptUiEditor}
                  title="Switch to UI Editor"
                  className="m3-motion m3-press h-7 px-3.5 inline-flex items-center gap-1.5 rounded-full text-xs font-semibold text-[#C4C9DB] hover:text-white hover:bg-white/8 cursor-pointer whitespace-nowrap"
                >
                  <span>UI</span>
                  <ArrowLeftRight className="w-3 h-3 opacity-80" aria-hidden="true" />
                </button>
              ) : (
                <span className="h-7 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#565E73] whitespace-nowrap">
                  <span>UI</span>
                  <ArrowLeftRight className="w-3 h-3 opacity-50" aria-hidden="true" />
                </span>
              )}
            </div>

            {/* Right: Pan + Grid + Coords + Zoom + Shortcuts Capsule */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="flex items-center gap-0.5 px-1.5 py-1 bg-[#1E222E]/90 backdrop-blur-md ring-1 ring-white/10 rounded-full text-[11px] font-mono tabular-nums text-[#DAE2F9] shadow-xl pointer-events-auto shrink-0"
            >
              <button
                type="button"
                onClick={() => setTool((prev) => (prev === 'pan' ? 'select' : 'pan'))}
                title="Pan View (H or hold Space)"
                aria-label="Pan view"
                className={`m3-motion w-7 h-7 flex items-center justify-center rounded-full cursor-pointer ${
                  tool === 'pan'
                    ? 'bg-[#A8C7FA] text-[#062E6F]'
                    : 'text-[#DAE2F9] hover:text-white hover:bg-white/10'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowGrid((v) => !v)}
                title={showGrid ? 'Hide Grid (G)' : 'Show Grid (G)'}
                aria-label="Toggle grid"
                className={`m3-motion w-7 h-7 flex items-center justify-center rounded-full cursor-pointer ${
                  showGrid
                    ? 'bg-[#244075] text-[#D6E3FF]'
                    : 'text-[#9CA4BA] hover:text-white hover:bg-white/10'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
              </button>

              <div className="w-px h-4 bg-white/12 mx-0.5" aria-hidden="true" />

              {hoverSnap && (
                <>
                  <span className="hidden xl:inline px-1.5 text-[10px] text-[#9CA4BA]">
                    {hoverSnap.col + 1},{hoverSnap.row + 1}
                  </span>
                  <div className="hidden xl:block w-px h-4 bg-white/12 mx-0.5" aria-hidden="true" />
                </>
              )}
              <button
                type="button"
                onClick={() => handleZoomStep(-1)}
                aria-label="Zoom out"
                className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => centerBoardInView()}
                title="Reset zoom to fit map (0)"
                className="px-2 h-7 rounded-full hover:bg-white/10 cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => handleZoomStep(1)}
                aria-label="Zoom in"
                className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white/10 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => centerBoardInView()}
                title="Center map (0)"
                aria-label="Center map"
                className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white/10 text-[#A8C7FA] cursor-pointer"
              >
                <LocateFixed className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowShortcutsPopover((v) => !v)}
                title="Keyboard Shortcuts (?)"
                aria-label="Keyboard shortcuts"
                className={`m3-motion w-7 h-7 flex items-center justify-center rounded-full cursor-pointer ${
                  showShortcutsPopover
                    ? 'bg-[#A8C7FA] text-[#062E6F]'
                    : 'text-[#9CA4BA] hover:text-white hover:bg-white/10'
                }`}
              >
                <HelpCircle className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {showShortcutsPopover && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-15 right-20 z-40 w-72 bg-[#1E222E]/96 backdrop-blur-md ring-1 ring-white/12 rounded-2xl p-3.5 shadow-2xl space-y-2.5 text-xs"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                <span className="font-display font-semibold text-[#E4E6F0]">
                  Editor Shortcuts
                </span>
                <button
                  type="button"
                  onClick={() => setShowShortcutsPopover(false)}
                  aria-label="Close shortcuts"
                  className="w-6 h-6 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-[1fr_auto] gap-y-1.5 gap-x-3 text-[11px]">
                <span className="text-[#C4C9DB]">Select / Multi-select</span>
                <span className="font-mono text-[#A8C7FA]">V · Shift+Click</span>
                <span className="text-[#C4C9DB]">Clone &amp; move selection</span>
                <span className="font-mono text-[#A8C7FA]">Alt+Drag</span>
                <span className="text-[#C4C9DB]">Continuous brush / size</span>
                <span className="font-mono text-[#A8C7FA]">B · [ / ]</span>
                <span className="text-[#C4C9DB]">Straight line paint</span>
                <span className="font-mono text-[#A8C7FA]">Shift+Click</span>
                <span className="text-[#C4C9DB]">Fill / Eraser / Picker</span>
                <span className="font-mono text-[#A8C7FA]">R · E · I</span>
                <span className="text-[#C4C9DB]">Copy / Cut / Paste / Dup</span>
                <span className="font-mono text-[#A8C7FA]">Ctrl+C/X/V/D</span>
                <span className="text-[#C4C9DB]">Grid / Snap / Pan / Fit</span>
                <span className="font-mono text-[#A8C7FA]">G · M · Space · 0</span>
              </div>
            </div>
          )}

          {/* Floating Right-Edge Vertical Action Rail (Builda-inspired) */}
          <aside
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Map tools rail"
            className="absolute top-15 right-3 z-20 flex flex-col gap-1 p-1.5 bg-[#171A23]/92 backdrop-blur-md ring-1 ring-white/10 rounded-[22px] shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setShowMapConfigPopover((v) => !v)}
              title="Map Configuration (Grid, Background, Camera)"
              className={`m3-motion m3-press w-13 py-1.5 px-1 rounded-2xl flex flex-col items-center gap-0.5 cursor-pointer ${
                showMapConfigPopover
                  ? 'bg-[#244075] text-[#D6E3FF]'
                  : 'text-[#C4C9DB] hover:text-white hover:bg-white/8'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-[9px] font-semibold leading-tight">Config</span>
            </button>

            {onOpenVariables && (
              <button
                type="button"
                onClick={onOpenVariables}
                title="Variables & Tables"
                className="m3-motion m3-press w-13 py-1.5 px-1 rounded-2xl flex flex-col items-center gap-0.5 text-[#C4C9DB] hover:text-white hover:bg-white/8 cursor-pointer"
              >
                <Database className="w-4 h-4 shrink-0 text-[#A8C7FA]" aria-hidden="true" />
                <span className="text-[9px] font-semibold leading-tight">Data</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAssets}
              title="Resource Manager"
              className="m3-motion m3-press w-13 py-1.5 px-1 rounded-2xl flex flex-col items-center gap-0.5 text-[#C4C9DB] hover:text-white hover:bg-white/8 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-[9px] font-semibold leading-tight">Assets</span>
            </button>

            <button
              type="button"
              onClick={onOpenProjectSettings}
              title="Project Settings"
              className="m3-motion m3-press w-13 py-1.5 px-1 rounded-2xl flex flex-col items-center gap-0.5 text-[#C4C9DB] hover:text-white hover:bg-white/8 cursor-pointer"
            >
              <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="text-[9px] font-semibold leading-tight">Project</span>
            </button>

            <div className="h-px bg-white/10 mx-1.5 my-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={handleAttemptRunMap}
              title="Run this map"
              className="m3-motion m3-press w-13 py-2 px-1 rounded-2xl bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] flex flex-col items-center gap-0.5 cursor-pointer shadow-sm"
            >
              <Play className="w-4 h-4 shrink-0 fill-current" aria-hidden="true" />
              <span className="text-[9px] font-bold leading-tight">Run</span>
            </button>
          </aside>

          {/* Floating Left Layers Drawer (collapsible, overlays canvas without squeezing it) */}
          {showLayersPanel && (
            <aside
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-15 left-3 bottom-14 z-30 w-72 sm:w-80 bg-[#171A23]/95 backdrop-blur-md ring-1 ring-white/12 rounded-[24px] flex flex-col shadow-2xl min-h-0 overflow-hidden"
              aria-label="Map Layers"
            >
              <div className="h-11 px-3 border-b border-white/8 flex items-center justify-between gap-1.5 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Layers className="w-4 h-4 text-[#A8C7FA] shrink-0" aria-hidden="true" />
                  <span className="font-display text-sm font-semibold text-[#E4E6F0] truncate">
                    Layers
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[#9CA4BA]">
                    {map.layers.length}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewParallax((v) => !v)}
                    title="Preview layer parallax while panning"
                    className={`m3-motion h-7 px-2.5 rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap ${
                      previewParallax
                        ? 'bg-[#244075] text-[#D6E3FF]'
                        : 'bg-[#262B3A] text-[#9CA4BA] hover:text-white'
                    }`}
                  >
                    Parallax
                  </button>
                  <button
                    type="button"
                    onClick={handleAddLayer}
                    className="m3-motion m3-press inline-flex items-center gap-1 h-7 px-2.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-[11px] font-semibold rounded-full cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLayersPanel(false)}
                    title="Close Layers panel"
                    aria-label="Close Layers panel"
                    className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Compact Main Actor Anchor Card */}
              <div className="mx-2.5 mt-2.5 mb-1 px-2.5 py-2 bg-[#1E222E] ring-1 ring-white/6 rounded-2xl flex items-center gap-2 shrink-0">
                <span className="px-2 py-0.5 rounded-full bg-[#244075] text-[#D6E3FF] text-[9px] font-semibold tracking-wider uppercase leading-none shrink-0">
                  MAIN
                </span>
                {mainActorPlacement && mainActorResolved ? (
                  <>
                    <button
                      type="button"
                      onClick={() => focusPlacementOnMap(mainActorPlacement, true)}
                      className="flex-1 min-w-0 text-xs font-medium text-[#E4E6F0] hover:text-white truncate text-left cursor-pointer"
                      title="Focus Main Actor on map"
                    >
                      {mainActorResolved.name}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setTool((prev) =>
                          prev === 'anchor-main-actor' ? 'select' : 'anchor-main-actor'
                        )
                      }
                      className={`m3-motion h-6 px-2.5 rounded-full text-[10px] font-semibold cursor-pointer shrink-0 ${
                        tool === 'anchor-main-actor'
                          ? 'bg-[#A8C7FA] text-[#062E6F]'
                          : 'bg-[#262B3A] text-[#DAE2F9] hover:bg-[#303749]'
                      }`}
                    >
                      Move
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateMapData(map.id, { mainActorPlacementId: null })}
                      title="Remove Main Actor anchor"
                      aria-label="Remove Main Actor anchor"
                      className="m3-motion w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setTool((prev) =>
                        prev === 'anchor-main-actor' ? 'select' : 'anchor-main-actor'
                      )
                    }
                    className={`m3-motion flex-1 h-7 px-2.5 rounded-full text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                      tool === 'anchor-main-actor'
                        ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                        : 'bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9]'
                    }`}
                  >
                    <Crosshair className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {tool === 'anchor-main-actor' ? 'Click any object...' : 'Anchor Main Actor'}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
                {[...map.layers].reverse().map((layer, revIdx) => {
                  const actualIdx = map.layers.length - 1 - revIdx;
                  const isActive = layer.id === activeLayer?.id;
                  const isExpanded = expandedLayerId === layer.id;
                  const isRenaming = renamingLayerId === layer.id;
                  const px =
                    typeof layer.parallaxX === 'number' && Number.isFinite(layer.parallaxX)
                      ? layer.parallaxX
                      : 1;
                  const py =
                    typeof layer.parallaxY === 'number' && Number.isFinite(layer.parallaxY)
                      ? layer.parallaxY
                      : 1;
                  const hasParallax = Math.abs(px - 1) > 0.01 || Math.abs(py - 1) > 0.01;
                  const stats = getLayerObjectStats(layer.id);
                  const q = layerSearch.trim().toLowerCase();
                  const sourceList =
                    layerItemsMode === 'all' || stats.nonBlockCount === 0
                      ? stats.allInLayer
                      : stats.nonBlocks;
                  const filteredLayerObjects = q
                    ? sourceList.filter(({ resolved }) =>
                        resolved.name.toLowerCase().includes(q)
                      )
                    : sourceList;

                  return (
                    <div
                      key={layer.id}
                      className={`m3-motion rounded-2xl overflow-hidden ${
                        isActive
                          ? 'bg-[#222838] ring-1 ring-[#A8C7FA]/55'
                          : 'bg-[#1B1F2A] ring-1 ring-white/6 hover:bg-[#202533]'
                      }`}
                    >
                      {/* Layer Header Row */}
                      <div
                        onClick={() => selectActiveLayer(layer.id, true)}
                        className="px-2.5 py-2 flex items-center justify-between gap-1.5 cursor-pointer"
                      >
                        <div className="flex items-center gap-1 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!isActive) {
                                selectActiveLayer(layer.id, true);
                              } else {
                                setExpandedLayerId((prev) =>
                                  prev === layer.id ? null : layer.id
                                );
                              }
                            }}
                            aria-label={isExpanded ? `Collapse ${layer.name}` : `Expand ${layer.name}`}
                            className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/5 shrink-0 cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {isRenaming ? (
                            <div
                              className="flex items-center gap-1 flex-1 min-w-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                value={layerRenameValue}
                                onChange={(e) => setLayerRenameValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleCommitLayerRename(layer.id);
                                  if (e.key === 'Escape') setRenamingLayerId(null);
                                }}
                                onBlur={() => handleCommitLayerRename(layer.id)}
                                autoFocus
                                className="w-full h-6 px-2 bg-[#11131A] border border-[#A8C7FA] rounded-lg text-xs text-[#E4E6F0] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleCommitLayerRename(layer.id)}
                                aria-label="Save layer name"
                                className="p-1 text-[#A8C7FA] cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                setRenamingLayerId(layer.id);
                                setLayerRenameValue(layer.name);
                              }}
                              title="Click to edit layer · Double-click to rename"
                              className="min-w-0 flex items-center gap-1.5 flex-1"
                            >
                              <span
                                className={`text-xs truncate ${
                                  isActive ? 'font-semibold text-[#E4E6F0]' : 'font-medium text-[#C4C9DB]'
                                }`}
                              >
                                {layer.name}
                              </span>
                              <span className="text-[10px] font-mono tabular-nums text-[#9CA4BA] shrink-0">
                                {stats.totalCount}
                              </span>
                              {hasParallax && (
                                <span className="text-[10px] font-mono tabular-nums text-[#A8C7FA] shrink-0">
                                  {px === py ? `${px.toFixed(1)}×` : `${px.toFixed(1)}/${py.toFixed(1)}`}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div
                          className="flex items-center gap-0.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleLayerVisibility(layer.id)}
                            aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                            title={layer.visible ? 'Hide layer' : 'Show layer'}
                            className={`p-1 rounded-full hover:bg-white/5 cursor-pointer ${
                              layer.visible ? 'text-[#9CA4BA] hover:text-white' : 'text-[#565E73]'
                            }`}
                          >
                            {layer.visible ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleLayerLock(layer.id)}
                            aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                            title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                            className={`p-1 rounded-full hover:bg-white/5 cursor-pointer ${
                              layer.locked
                                ? 'text-[#FFB4AB] hover:text-white'
                                : 'text-[#9CA4BA] hover:text-white'
                            }`}
                          >
                            {layer.locked ? (
                              <Lock className="w-3 h-3" />
                            ) : (
                              <Unlock className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveLayer(actualIdx, 1)}
                            disabled={actualIdx >= map.layers.length - 1}
                            aria-label="Bring layer forward"
                            title="Bring forward"
                            className="p-1 rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/5 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveLayer(actualIdx, -1)}
                            disabled={actualIdx <= 0}
                            aria-label="Send layer backward"
                            title="Send backward"
                            className="p-1 rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/5 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Expanded Selected Layer Controls + Unfolded Objects */}
                      {isExpanded && (
                        <div className="px-3 pb-3 pt-2 space-y-2.5 border-t border-white/8 bg-[#181C26]">
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1 flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingLayerId(layer.id);
                                  setLayerRenameValue(layer.name);
                                }}
                                title="Rename layer"
                                className="m3-motion h-6 px-2.5 inline-flex items-center gap-1 rounded-full bg-[#262B3A] hover:bg-[#303749] text-[10px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer"
                              >
                                <Pencil className="w-2.5 h-2.5" />
                                <span>Rename</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDuplicateLayer(layer.id)}
                                title="Duplicate layer"
                                className="m3-motion h-6 px-2.5 inline-flex items-center gap-1 rounded-full bg-[#262B3A] hover:bg-[#303749] text-[10px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer"
                              >
                                <Copy className="w-2.5 h-2.5" />
                                <span>Copy</span>
                              </button>
                              {actualIdx > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleMergeLayerDown(layer.id)}
                                  title={`Merge objects down into ${map.layers[actualIdx - 1]?.name ?? 'lower layer'}`}
                                  className="m3-motion h-6 px-2.5 inline-flex items-center gap-1 rounded-full bg-[#262B3A] hover:bg-[#303749] text-[10px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer"
                                >
                                  <ArrowDownToLine className="w-2.5 h-2.5" />
                                  <span>Merge</span>
                                </button>
                              )}
                            </div>
                            {map.layers.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteLayer(layer.id)}
                                aria-label={`Delete ${layer.name}`}
                                title="Delete layer"
                                className="m3-motion w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {/* Opacity & Parallax Controls */}
                          <div className="space-y-2 pt-1.5 border-t border-white/8">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] text-[#9CA4BA] w-12 shrink-0">
                                Opacity
                              </span>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={Math.round(layer.opacity * 100)}
                                onChange={(e) =>
                                  handleLayerOpacityChange(layer.id, Number(e.target.value) / 100)
                                }
                                aria-label={`${layer.name} opacity`}
                                className="m3-slider flex-1"
                              />
                              <span className="w-8 text-right font-mono tabular-nums text-[10px] text-[#DAE2F9]">
                                {Math.round(layer.opacity * 100)}%
                              </span>
                            </div>

                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-[10px] text-[#9CA4BA]">Parallax</span>
                                <div className="flex items-center gap-1">
                                  {[
                                    { label: '0×', val: 0 },
                                    { label: '0.5×', val: 0.5 },
                                    { label: '1×', val: 1 },
                                    { label: '1.2×', val: 1.2 },
                                  ].map((preset) => {
                                    const activePreset =
                                      Math.abs(px - preset.val) < 0.02 &&
                                      Math.abs(py - preset.val) < 0.02;
                                    return (
                                      <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() =>
                                          handleLayerParallaxChange(layer.id, 'both', preset.val)
                                        }
                                        className={`m3-motion h-5 px-2 rounded-full text-[9px] font-mono tabular-nums cursor-pointer ${
                                          activePreset
                                            ? 'bg-[#244075] text-[#D6E3FF] font-semibold'
                                            : 'bg-[#11131A] text-[#9CA4BA] hover:text-white'
                                        }`}
                                      >
                                        {preset.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <label className="flex items-center gap-1 bg-[#11131A] border border-white/10 rounded-xl px-2 h-7">
                                  <span className="text-[10px] text-[#9CA4BA]">X</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={3}
                                    step={0.1}
                                    value={px}
                                    onChange={(e) =>
                                      handleLayerParallaxChange(
                                        layer.id,
                                        'parallaxX',
                                        parseFloat(e.target.value)
                                      )
                                    }
                                    aria-label={`${layer.name} parallax X`}
                                    className="w-full bg-transparent text-[11px] font-mono tabular-nums text-[#E4E6F0] text-right focus:outline-none"
                                  />
                                </label>
                                <label className="flex items-center gap-1 bg-[#11131A] border border-white/10 rounded-xl px-2 h-7">
                                  <span className="text-[10px] text-[#9CA4BA]">Y</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={3}
                                    step={0.1}
                                    value={py}
                                    onChange={(e) =>
                                      handleLayerParallaxChange(
                                        layer.id,
                                        'parallaxY',
                                        parseFloat(e.target.value)
                                      )
                                    }
                                    aria-label={`${layer.name} parallax Y`}
                                    className="w-full bg-transparent text-[11px] font-mono tabular-nums text-[#E4E6F0] text-right focus:outline-none"
                                  />
                                </label>
                              </div>
                            </div>
                          </div>

                          {/* Unfolded Objects Inside Selected Layer */}
                          <div className="space-y-1.5 pt-2 border-t border-white/8">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[10px] font-semibold text-[#C4C9DB]">
                                Objects in Layer
                              </span>
                              {stats.totalCount > 0 && stats.nonBlockCount < stats.totalCount && (
                                <div className="inline-flex items-center bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setLayerItemsMode('items')}
                                    className={`px-2 py-0.5 text-[9px] font-semibold rounded-full cursor-pointer ${
                                      layerItemsMode === 'items'
                                        ? 'bg-[#244075] text-[#D6E3FF]'
                                        : 'text-[#9CA4BA] hover:text-white'
                                    }`}
                                  >
                                    Items ({stats.nonBlockCount})
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setLayerItemsMode('all')}
                                    className={`px-2 py-0.5 text-[9px] font-semibold rounded-full cursor-pointer ${
                                      layerItemsMode === 'all'
                                        ? 'bg-[#244075] text-[#D6E3FF]'
                                        : 'text-[#9CA4BA] hover:text-white'
                                    }`}
                                  >
                                    All ({stats.totalCount})
                                  </button>
                                </div>
                              )}
                            </div>

                            {stats.totalCount > 4 && (
                              <div className="relative">
                                <Search
                                  className="w-3 h-3 text-[#9CA4BA] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                  aria-hidden="true"
                                />
                                <input
                                  type="search"
                                  value={layerSearch}
                                  onChange={(e) => setLayerSearch(e.target.value)}
                                  placeholder={`Filter in ${layer.name}...`}
                                  className="w-full h-7 pl-7 pr-2.5 bg-[#11131A] border border-white/10 rounded-full text-[11px] text-[#E4E6F0] placeholder:text-[#7E869B] focus:outline-none focus:border-[#A8C7FA]"
                                />
                              </div>
                            )}

                            {filteredLayerObjects.length === 0 ? (
                              <p className="text-[10px] text-[#9CA4BA] py-1">
                                {stats.totalCount === 0
                                  ? 'No objects placed on this layer yet.'
                                  : 'No matching objects on this layer.'}
                              </p>
                            ) : (
                              <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                                {filteredLayerObjects.map(({ placement, resolved }) => {
                                  const isSel = selectedPlacementId === placement.id;
                                  const isMain = map.mainActorPlacementId === placement.id;
                                  const objMeta = getObjectTypeMeta(resolved.objectType);
                                  return (
                                    <div
                                      key={placement.id}
                                      className={`m3-motion rounded-xl px-2 py-1.5 flex items-center justify-between gap-1.5 ${
                                        isSel
                                          ? 'bg-[#244075]/75 ring-1 ring-[#A8C7FA]'
                                          : 'bg-[#11131A] ring-1 ring-white/6 hover:bg-[#1E222E]'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => focusPlacementOnMap(placement, true)}
                                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                                      >
                                        <div className="w-6 h-6 rounded-lg bg-[#1B1F2A] flex items-center justify-center shrink-0 p-0.5">
                                          {resolved.sprite ? (
                                            <img
                                              src={resolved.sprite.dataUrl}
                                              alt={resolved.name}
                                              referrerPolicy="no-referrer"
                                              className={`w-full h-full object-contain ${
                                                textureFilter === 'nearest'
                                                  ? '[image-rendering:pixelated]'
                                                  : ''
                                              }`}
                                            />
                                          ) : (
                                            <ObjectTypeGlyph
                                              type={resolved.objectType}
                                              className="w-3.5 h-3.5 text-[#9CA4BA]"
                                            />
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <div className="text-[11px] font-medium text-[#E4E6F0] truncate">
                                            {resolved.name}
                                          </div>
                                          <div className="text-[9px] text-[#9CA4BA] truncate">
                                            {objMeta.label}
                                            {isMain ? ' · MAIN' : ''}
                                          </div>
                                        </div>
                                      </button>

                                      <div className="flex items-center gap-0.5 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => focusPlacementOnMap(placement, true)}
                                          title="Focus on map"
                                          aria-label={`Focus ${resolved.name}`}
                                          className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
                                        >
                                          <LocateFixed className="w-3 h-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => deletePlacementById(placement.id)}
                                          title="Delete from map"
                                          aria-label={`Delete ${resolved.name}`}
                                          className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </aside>
          )}

          {/* Interactive Anchor / Static Camera Pick Prompt */}
          {(tool === 'anchor-main-actor' || tool === 'pick-camera-center') && !canvasNotice && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-15 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-1.5 bg-[#232836]/95 backdrop-blur-md ring-1 ring-white/12 rounded-full text-xs font-medium text-[#E4E6F0] shadow-xl"
            >
              {tool === 'anchor-main-actor' ? (
                <>
                  <span className="px-2 py-0.5 rounded-full bg-[#244075] text-[#D6E3FF] text-[9px] font-semibold tracking-wider uppercase leading-none shrink-0">
                    MAIN
                  </span>
                  <span>Click any object on the map to anchor the Main Actor</span>
                </>
              ) : (
                <>
                  <Crosshair className="w-3.5 h-3.5 text-[#A8C7FA] shrink-0" aria-hidden="true" />
                  <span>Click anywhere on the map to set the Static Camera center</span>
                </>
              )}
              <button
                type="button"
                onClick={() => setTool('select')}
                className="ml-1 px-2.5 py-0.5 rounded-full bg-[#303749] hover:bg-[#3B445A] text-[10px] font-semibold text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Canvas Feedback Toast */}
          {canvasNotice && (
            <div
              className={`absolute top-15 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3.5 py-1.5 backdrop-blur-md ring-1 rounded-full text-xs font-medium pointer-events-none shadow-xl ${
                canvasNotice.tone === 'warn'
                  ? 'bg-[#5C1E24]/95 ring-[#FFB4AB]/30 text-[#FFDAD6]'
                  : 'bg-[#1E2538]/95 ring-[#A8C7FA]/35 text-[#D6E3FF]'
              }`}
            >
              {canvasNotice.tone === 'warn' ? (
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Check className="w-3.5 h-3.5 shrink-0 text-[#A8C7FA]" aria-hidden="true" />
              )}
              <span>{canvasNotice.text}</span>
            </div>
          )}

          {/* Floating Bottom Corner Strip above Bottom Sheet (Layer trigger + Selected quick actions + Grid/Free & Tools) */}
          <div className="absolute bottom-3 inset-x-3 z-20 flex items-end justify-between gap-2 pointer-events-none">
            {/* Bottom-Left: Active Layer Trigger Pill */}
            <div onPointerDown={(e) => e.stopPropagation()} className="pointer-events-auto">
              <button
                type="button"
                onClick={() => setShowLayersPanel((v) => !v)}
                className={`m3-motion m3-press h-9 px-3.5 inline-flex items-center gap-2 rounded-full backdrop-blur-md ring-1 shadow-lg text-xs font-semibold cursor-pointer ${
                  showLayersPanel
                    ? 'bg-[#244075] ring-[#A8C7FA]/50 text-[#D6E3FF]'
                    : 'bg-[#1E222E]/92 hover:bg-[#282E3E] ring-white/12 text-[#E4E6F0]'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-[#A8C7FA] shrink-0" aria-hidden="true" />
                <span className="max-w-[100px] truncate">{activeLayer?.name ?? 'Layer 1'}</span>
                <span className="font-mono tabular-nums text-[10px] text-[#9CA4BA]">
                  {map.layers.length}
                </span>
              </button>
            </div>

            {/* Bottom-Center: Multi-Selection Floating Action Bar */}
            {selectedPlacementIds.length > 1 && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto flex items-center gap-1 p-1.5 bg-[#171A23]/96 backdrop-blur-md ring-1 ring-[#A8C7FA]/40 rounded-full shadow-2xl"
              >
                <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#244075]/80 text-[#D6E3FF] text-xs font-semibold">
                  <span className="font-mono tabular-nums">{selectedPlacementIds.length}</span>
                  <span className="hidden xs:inline">selected</span>
                </div>
                <button
                  type="button"
                  onClick={handleDuplicateSelectedPlacements}
                  title="Duplicate selection (Ctrl+D)"
                  aria-label="Duplicate selection"
                  className="m3-motion m3-press h-8 px-2.5 inline-flex items-center gap-1.5 rounded-full text-xs font-medium text-[#DAE2F9] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-[#A8C7FA]" />
                  <span className="hidden sm:inline">Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopySelectedPlacements}
                  title="Copy selection (Ctrl+C)"
                  aria-label="Copy selection"
                  className="m3-motion m3-press h-8 px-2.5 inline-flex items-center gap-1.5 rounded-full text-xs font-medium text-[#DAE2F9] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-[#C4C9DB]" />
                  <span className="hidden sm:inline">Copy</span>
                </button>
                <button
                  type="button"
                  onClick={handleCutSelectedPlacements}
                  title="Cut selection (Ctrl+X)"
                  aria-label="Cut selection"
                  className="m3-motion m3-press h-8 px-2.5 inline-flex items-center gap-1.5 rounded-full text-xs font-medium text-[#DAE2F9] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5 text-[#C4C9DB]" />
                  <span className="hidden sm:inline">Cut</span>
                </button>
                <button
                  type="button"
                  onClick={handleSnapSelectedToGrid}
                  title="Snap selection to grid"
                  aria-label="Snap selection to grid"
                  className="m3-motion m3-press h-8 px-2.5 inline-flex items-center gap-1.5 rounded-full text-xs font-medium text-[#DAE2F9] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <Magnet className="w-3.5 h-3.5 text-[#A8C7FA]" />
                  <span className="hidden sm:inline">Snap</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelectedPlacements}
                  title="Delete selected (Del)"
                  aria-label="Delete selected"
                  className="m3-motion m3-press h-8 px-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#5C1E24]/80 hover:bg-[#70262D] text-[#FFDAD6] text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Delete</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPlacementIds([])}
                  title="Deselect all (Esc)"
                  aria-label="Deselect all"
                  className="m3-motion m3-press w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Bottom-Center: Single Selected Object Quick-Action Bar */}
            {selectedPlacement && selectedPlacementIds.length === 1 && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto flex items-center gap-1 p-1 bg-[#1E222E]/95 backdrop-blur-md ring-1 ring-white/12 rounded-full shadow-2xl"
              >
                <button
                  type="button"
                  onClick={() => deletePlacementById(selectedPlacement.id)}
                  title="Delete selected object"
                  aria-label="Delete selected object"
                  className="m3-motion m3-press w-8 h-8 flex items-center justify-center rounded-full bg-[#5C1E24]/70 hover:bg-[#70262D] text-[#FFDAD6] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSnapToGrid((v) => !v)}
                  title={snapToGrid ? 'Grid Snap (click for Free)' : 'Free Move (click for Grid Snap)'}
                  className={`m3-motion m3-press h-8 px-2.5 inline-flex items-center gap-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                    snapToGrid
                      ? 'bg-[#244075] text-[#D6E3FF]'
                      : 'bg-[#262B3A] text-[#C4C9DB] hover:text-white'
                  }`}
                >
                  {snapToGrid ? (
                    <Magnet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Move className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">{snapToGrid ? 'Grid' : 'Free'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateSelectedPlacement}
                  title="Duplicate selected object (Ctrl+D)"
                  aria-label="Duplicate selected object"
                  className="m3-motion m3-press w-8 h-8 flex items-center justify-center rounded-full text-[#DAE2F9] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => focusPlacementOnMap(selectedPlacement, true)}
                  title="Center view on object"
                  aria-label="Center view on object"
                  className="m3-motion m3-press w-8 h-8 flex items-center justify-center rounded-full text-[#DAE2F9] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPlacementIds([])}
                  title="Done editing (Esc)"
                  aria-label="Done editing"
                  className="m3-motion m3-press h-8 px-3 inline-flex items-center gap-1 rounded-full bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-[11px] font-semibold cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Done</span>
                </button>
              </div>
            )}

            {/* Bottom-Right: Contextual Brush/Fill Options + Tool Dock + Paste */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="pointer-events-auto flex flex-col items-end gap-1.5"
            >
              {(tool === 'place' || tool === 'fill' || tool === 'erase') && (
                <div className="flex items-center gap-1 px-2 py-1 bg-[#171A23]/94 backdrop-blur-md ring-1 ring-white/12 rounded-full shadow-lg text-[11px]">
                  {(tool === 'place' || tool === 'erase') && (
                    <div className="flex items-center gap-0.5">
                      {([1, 2, 3] as BrushSize[]).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setBrushSize(sz)}
                          title={`Brush size ${sz}×${sz} ([ / ])`}
                          className={`m3-motion h-6 px-2 rounded-full font-mono text-[10px] font-semibold cursor-pointer ${
                            brushSize === sz
                              ? 'bg-[#244075] text-[#D6E3FF]'
                              : 'text-[#9CA4BA] hover:text-white hover:bg-white/8'
                          }`}
                        >
                          {sz}×{sz}
                        </button>
                      ))}
                    </div>
                  )}

                  {tool === 'fill' && (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => setFillMode('rect')}
                        title="Rectangular drag fill"
                        className={`m3-motion inline-flex items-center gap-1 h-6 px-2 rounded-full text-[10px] font-semibold cursor-pointer ${
                          fillMode === 'rect'
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'text-[#9CA4BA] hover:text-white hover:bg-white/8'
                        }`}
                      >
                        <Square className="w-3 h-3" />
                        <span>Rect</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFillMode('flood')}
                        title="Flood fill connected matching cells"
                        className={`m3-motion inline-flex items-center gap-1 h-6 px-2 rounded-full text-[10px] font-semibold cursor-pointer ${
                          fillMode === 'flood'
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'text-[#9CA4BA] hover:text-white hover:bg-white/8'
                        }`}
                      >
                        <PaintBucket className="w-3 h-3" />
                        <span>Flood</span>
                      </button>
                    </div>
                  )}

                  {(tool === 'place' || (tool === 'fill' && fillMode === 'rect')) && (
                    <>
                      <div className="w-px h-3.5 bg-white/12 mx-0.5" aria-hidden="true" />
                      <button
                        type="button"
                        onClick={() => setOverwriteCells((v) => !v)}
                        title={
                          overwriteCells
                            ? 'Replace different objects in painted cells'
                            : 'Skip already occupied cells'
                        }
                        className={`m3-motion h-6 px-2 rounded-full text-[10px] font-semibold cursor-pointer ${
                          overwriteCells
                            ? 'bg-[#2B3750] text-[#A8C7FA]'
                            : 'text-[#9CA4BA] hover:text-white hover:bg-white/8'
                        }`}
                      >
                        {overwriteCells ? 'Replace' : 'Keep'}
                      </button>
                    </>
                  )}
                </div>
              )}

              <div className="flex items-center gap-1.5">
                {selectedPlacementIds.length === 0 && (
                  <div
                    className="flex items-center bg-[#1E222E]/92 backdrop-blur-md ring-1 ring-white/12 rounded-full p-0.5 shadow-lg"
                    title="Movement mode for non-blocks (M)"
                  >
                    <button
                      type="button"
                      onClick={() => setSnapToGrid(true)}
                      className={`m3-motion inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                        snapToGrid
                          ? 'bg-[#244075] text-[#D6E3FF]'
                          : 'text-[#9CA4BA] hover:text-white'
                      }`}
                    >
                      <Magnet className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="hidden sm:inline">Grid</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSnapToGrid(false)}
                      className={`m3-motion inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                        !snapToGrid
                          ? 'bg-[#244075] text-[#D6E3FF]'
                          : 'text-[#9CA4BA] hover:text-white'
                      }`}
                    >
                      <Move className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="hidden sm:inline">Free</span>
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-0.5 p-1 bg-[#1E222E]/92 backdrop-blur-md ring-1 ring-white/12 rounded-full shadow-lg">
                  <button
                    type="button"
                    onClick={() => setTool('select')}
                    title="Select & Move (V) · Shift+click or drag for multi-select · Alt+drag to clone"
                    aria-label="Select"
                    className={`m3-motion m3-press h-7 px-2.5 flex items-center gap-1 rounded-full cursor-pointer ${
                      tool === 'select'
                        ? 'bg-[#A8C7FA] text-[#062E6F]'
                        : 'text-[#DAE2F9] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <MousePointer2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[11px] font-semibold hidden md:inline">Select</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!selectedObjectId && universalAssets.some((a) => a.kind === 'object')) {
                        const first = universalAssets.find((a) => a.kind === 'object');
                        if (first) setSelectedObjectId(first.id);
                      }
                      setTool('place');
                      setSelectedPlacementIds([]);
                      setBottomDockCollapsed(false);
                    }}
                    title={
                      activeObject
                        ? `Continuous brush (B) · ${activeObject.name} · Shift+click for line`
                        : 'Continuous brush (B)'
                    }
                    aria-label="Brush"
                    className={`m3-motion m3-press h-7 px-2.5 flex items-center gap-1 rounded-full cursor-pointer ${
                      tool === 'place'
                        ? 'bg-[#A8C7FA] text-[#062E6F]'
                        : 'text-[#DAE2F9] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Paintbrush className="w-3.5 h-3.5 shrink-0" />
                    {activeObject && tool === 'place' ? (
                      <span className="text-[11px] font-semibold max-w-[78px] truncate hidden sm:inline">
                        {activeObject.name}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold hidden md:inline">Brush</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!selectedObjectId && universalAssets.some((a) => a.kind === 'object')) {
                        const first = universalAssets.find((a) => a.kind === 'object');
                        if (first) setSelectedObjectId(first.id);
                      }
                      setTool('fill');
                      setSelectedPlacementIds([]);
                      setBottomDockCollapsed(false);
                    }}
                    title={
                      activeObject
                        ? `Fill tool (R) · ${fillMode === 'flood' ? 'Flood' : 'Rect'} · ${activeObject.name}`
                        : 'Fill tool (R)'
                    }
                    aria-label="Fill"
                    className={`m3-motion m3-press h-7 px-2.5 flex items-center gap-1 rounded-full cursor-pointer ${
                      tool === 'fill'
                        ? 'bg-[#A8C7FA] text-[#062E6F]'
                        : 'text-[#DAE2F9] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <PaintBucket className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[11px] font-semibold hidden md:inline">Fill</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTool((prev) => (prev === 'erase' ? 'select' : 'erase'))}
                    title="Continuous eraser (E)"
                    aria-label="Eraser"
                    className={`m3-motion m3-press w-7 h-7 flex items-center justify-center rounded-full cursor-pointer ${
                      tool === 'erase'
                        ? 'bg-[#5C1E24] text-[#FFDAD6] ring-1 ring-[#FFB4AB]/40'
                        : 'text-[#DAE2F9] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setTool((prev) => (prev === 'eyedropper' ? 'select' : 'eyedropper'))
                    }
                    title="Eyedropper (I or Alt+Click while painting)"
                    aria-label="Eyedropper"
                    className={`m3-motion m3-press w-7 h-7 flex items-center justify-center rounded-full cursor-pointer ${
                      tool === 'eyedropper'
                        ? 'bg-[#A8C7FA] text-[#062E6F]'
                        : 'text-[#DAE2F9] hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Pipette className="w-3.5 h-3.5" />
                  </button>

                  {clipboardCount > 0 && (
                    <button
                      type="button"
                      onClick={handlePastePlacements}
                      title={`Paste ${clipboardCount} objects at cursor (Ctrl+V)`}
                      aria-label={`Paste ${clipboardCount} objects`}
                      className="m3-motion m3-press h-7 px-2 flex items-center gap-1 rounded-full bg-[#244075] text-[#D6E3FF] hover:bg-[#325699] text-[11px] font-semibold cursor-pointer"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5 shrink-0" />
                      <span className="tabular-nums font-mono">{clipboardCount}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>

      {/* Bottom Sheet: Builda-inspired Material 3 Shelf, Multi-Select Panel, or Selected Object Inspector */}
      <section
        aria-label={
          selectedPlacementIds.length > 1
            ? 'Multi-Selection Actions'
            : selectedPlacement
            ? 'Selected Object Properties'
            : 'Global Objects'
        }
        className={`shrink-0 bg-[#171A23] ring-1 ring-white/10 rounded-t-[28px] z-20 flex flex-col overflow-hidden shadow-2xl ${
          selectedPlacementIds.length > 1
            ? 'h-44 sm:h-48'
            : selectedPlacement
            ? isInspectorExpanded
              ? 'h-88 sm:h-[28rem]'
              : 'h-68 sm:h-76'
            : bottomDockCollapsed
            ? 'h-12'
            : 'h-48 sm:h-52'
        }`}
      >
        {selectedPlacementIds.length > 1 ? (
          <div className="flex flex-col h-full min-h-0 p-3 sm:p-4 gap-3">
            <div className="flex items-center justify-between gap-3 border-b border-white/8 pb-2 shrink-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-semibold text-[#E4E6F0]">
                  Multi-selection
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#244075] text-[#D6E3FF] text-[11px] font-mono font-semibold">
                  {selectedPlacementIds.length} objects
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPlacementIds([])}
                  className="m3-motion m3-press h-7 px-3 rounded-full text-xs font-medium text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  Deselect (Esc)
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 overflow-y-auto">
              <button
                type="button"
                onClick={handleDuplicateSelectedPlacements}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#2F374B] hover:bg-[#384259] text-xs font-semibold text-[#DAE2F9] hover:text-white cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-[#A8C7FA]" />
                <span>Duplicate group (Ctrl+D)</span>
              </button>
              <button
                type="button"
                onClick={handleCopySelectedPlacements}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#2F374B] hover:bg-[#384259] text-xs font-semibold text-[#DAE2F9] hover:text-white cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-[#C4C9DB]" />
                <span>Copy group (Ctrl+C)</span>
              </button>
              <button
                type="button"
                onClick={handleCutSelectedPlacements}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#2F374B] hover:bg-[#384259] text-xs font-semibold text-[#DAE2F9] hover:text-white cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5 text-[#C4C9DB]" />
                <span>Cut group (Ctrl+X)</span>
              </button>
              <button
                type="button"
                onClick={handleSnapSelectedToGrid}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#2F374B] hover:bg-[#384259] text-xs font-semibold text-[#DAE2F9] hover:text-white cursor-pointer"
              >
                <Magnet className="w-3.5 h-3.5 text-[#A8C7FA]" />
                <span>Snap to grid</span>
              </button>
              {map.layers.length > 1 && (
                <div className="flex items-center gap-1.5 bg-[#1F2330] rounded-full px-2.5 py-1 text-xs">
                  <span className="text-[#9CA4BA]">Move to layer:</span>
                  <select
                    value={activeLayerId}
                    onChange={(e) => handleMoveSelectedToLayer(e.target.value)}
                    className="bg-transparent text-xs text-[#A8C7FA] font-medium focus:outline-none cursor-pointer"
                  >
                    {map.layers.map((l) => (
                      <option key={l.id} value={l.id} className="bg-[#171A23] text-white">
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="button"
                onClick={handleDeleteSelectedPlacements}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#5C1E24]/80 hover:bg-[#70262D] text-xs font-semibold text-[#FFDAD6] cursor-pointer sm:ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete selection</span>
              </button>
            </div>
          </div>
        ) : selectedPlacement ? (
          (() => {
            const resolved = resolvePlacementProps(
              selectedPlacement,
              objectsById,
              universalAssets
            );
            const scopeLabel = !resolved.hasGlobal
              ? 'Local'
              : resolved.isOverridden
              ? 'Modified'
              : 'Global';
            return (
              <PlacementInspectorPanel
                mode="instance"
                layout="horizontal"
                activeTab={inspectorTab}
                onChangeTab={setInspectorTab}
                activeCollider={activeCollider}
                onChangeActiveCollider={setActiveCollider}
                objectType={resolved.objectType}
                canChangeType={false}
                name={resolved.name}
                onChangeName={(nextName) =>
                  updateSelectedPlacementFields({ name: nextName })
                }
                spriteAssetId={resolved.spriteAssetId}
                onChangeSpriteAssetId={(nextSpriteId, autoCb) =>
                  updateSelectedPlacementFields({
                    spriteAssetId: nextSpriteId ?? null,
                    ...(autoCb ? { collisionBox: autoCb } : {}),
                  })
                }
                characterConfig={
                  resolved.characterConfig ??
                  normalizeCharacterConfig(undefined, resolved.objectType)
                }
                onChangeCharacterConfig={(nextChar) =>
                  updateSelectedPlacementFields({ characterConfig: nextChar })
                }
                collisionBox={resolved.collisionBox}
                onChangeCollisionBox={(nextCb) =>
                  updateSelectedPlacementFields({ collisionBox: nextCb })
                }
                hitboxes={resolved.hitboxes}
                onChangeHitboxes={(nextHb) =>
                  updateSelectedPlacementFields({ hitboxes: nextHb })
                }
                scripts={resolved.scripts}
                onChangeScripts={(nextScripts) =>
                  updateSelectedPlacementFields({ scripts: nextScripts })
                }
                localAttributes={resolved.localAttributes}
                onChangeLocalAttributes={(nextLocalAttrs) =>
                  updateSelectedPlacementFields({ localAttributes: nextLocalAttrs })
                }
                animations={resolved.animations}
                onChangeAnimations={(nextAnims) =>
                  updateSelectedPlacementFields({ animations: nextAnims })
                }
                description={resolved.description}
                onChangeDescription={(nextDescription) =>
                  updateSelectedPlacementFields({ description: nextDescription })
                }
                tintColor={resolved.tintColor}
                onChangeTintColor={(nextTint) =>
                  updateSelectedPlacementFields({ tintColor: nextTint })
                }
                opacity={resolved.opacity}
                onChangeOpacity={(nextOpacity) =>
                  updateSelectedPlacementFields({ opacity: nextOpacity })
                }
                textureFit={resolved.textureFit}
                onChangeTextureFit={(nextFit) =>
                  updateSelectedPlacementFields({ textureFit: nextFit })
                }
                team={resolved.team}
                onChangeTeam={(nextTeam) =>
                  updateSelectedPlacementFields({ team: nextTeam })
                }
                teams={teams}
                onCreateTeam={handleCreateTeam}
                enabled={resolved.enabled}
                onChangeEnabled={(nextEnabled) =>
                  updateSelectedPlacementFields({ enabled: nextEnabled })
                }
                blockBullets={resolved.blockBullets}
                onChangeBlockBullets={(nextBlockBullets) =>
                  updateSelectedPlacementFields({ blockBullets: nextBlockBullets })
                }
                childObjects={resolved.childObjects}
                onChangeChildObjects={(nextChildObjects) =>
                  updateSelectedPlacementFields({ childObjects: nextChildObjects })
                }
                components={resolved.components}
                onChangeComponents={(nextComponents) =>
                  updateSelectedPlacementFields({ components: nextComponents })
                }
                customComponents={customComponents}
                onSaveCustomComponent={onSaveCustomComponent}
                variables={variables}
                variableTables={variableTables}
                mapNames={mapNames}
                uiElementNames={uiElementNames}
                allAssets={universalAssets}
                textureFilter={textureFilter}
                onSaveAsset={onSaveAsset}
                scopeLabel={scopeLabel}
                globalObjectName={resolved.globalObject?.name}
                layers={map.layers}
                layerId={selectedPlacement.layerId}
                onChangeLayerId={(nextLayerId) =>
                  handleUpdatePlacement(selectedPlacement.id, { layerId: nextLayerId })
                }
                isMainActor={map.mainActorPlacementId === selectedPlacement.id}
                onToggleMainActor={() =>
                  onUpdateMapData(map.id, {
                    mainActorPlacementId:
                      map.mainActorPlacementId === selectedPlacement.id
                        ? null
                        : selectedPlacement.id,
                  })
                }
                snapToGrid={snapToGrid}
                onChangeSnapToGrid={setSnapToGrid}
                widthPx={selectedPlacement.width}
                heightPx={selectedPlacement.height}
                gridSize={gridSize}
                onChangeDimensions={(w, h) =>
                  handleSetPlacementDimensions(selectedPlacement.id, w, h)
                }
                onQuickScale={(scale) => handleResizeSelectedPlacement(scale)}
                onFocusInstance={() => focusPlacementOnMap(selectedPlacement, true)}
                isDockExpanded={isInspectorExpanded}
                onToggleDockExpanded={() => setIsInspectorExpanded((v) => !v)}
                onDuplicateInstance={handleDuplicateSelectedPlacement}
                onDeleteInstance={() => deletePlacementById(selectedPlacement.id)}
                onClose={() => setSelectedPlacementId(null)}
                hasGlobal={resolved.hasGlobal}
                isOverridden={resolved.isOverridden}
                onEditGlobalInMap={
                  resolved.globalObject
                    ? () =>
                        setObjectModalState({
                          open: true,
                          initialType:
                            resolved.globalObject!.objectType ?? resolved.objectType,
                          editingObject: resolved.globalObject!,
                        })
                    : undefined
                }
                onApplyToGlobal={handleApplySelectedToGlobal}
                onSaveAsNewGlobal={handleSaveSelectedAsNewGlobal}
                onResetToGlobal={() =>
                  handleUpdatePlacement(selectedPlacement.id, { override: undefined })
                }
              />
            );
          })()
        ) : (
          <div className="flex flex-col h-full min-h-0">
            {/* Sheet Drag Handle + Builda Underline Category Tabs */}
            <div className="pt-1.5 px-4 border-b border-white/8 flex flex-col gap-1 shrink-0">
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setBottomDockCollapsed((v) => !v)}
                  title={bottomDockCollapsed ? 'Expand shelf' : 'Collapse shelf'}
                  aria-label={bottomDockCollapsed ? 'Expand shelf' : 'Collapse shelf'}
                  className="w-10 h-1.5 rounded-full bg-white/20 hover:bg-white/35 transition-colors cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pb-1 overflow-x-auto">
                <div className="flex items-center gap-4 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setGlobalTab('all');
                      if (bottomDockCollapsed) setBottomDockCollapsed(false);
                    }}
                    className={`m3-motion relative py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      globalTab === 'all'
                        ? 'text-[#A8C7FA]'
                        : 'text-[#9CA4BA] hover:text-[#E4E6F0]'
                    }`}
                  >
                    <span>All</span>
                    {globalTab === 'all' && (
                      <span className="absolute bottom-0 inset-x-0 h-0.5 rounded-full bg-[#A8C7FA]" />
                    )}
                  </button>
                  {OBJECT_TYPE_OPTIONS.map((opt) => {
                    const active = globalTab === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setGlobalTab(opt.id);
                          if (bottomDockCollapsed) setBottomDockCollapsed(false);
                        }}
                        className={`m3-motion relative py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          active
                            ? 'text-[#A8C7FA]'
                            : 'text-[#9CA4BA] hover:text-[#E4E6F0]'
                        }`}
                      >
                        <span>{opt.pluralLabel}</span>
                        {active && (
                          <span className="absolute bottom-0 inset-x-0 h-0.5 rounded-full bg-[#A8C7FA]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="relative w-32 sm:w-44">
                    <Search
                      className="w-3.5 h-3.5 text-[#9CA4BA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={globalSearch}
                      onChange={(e) => setGlobalSearch(e.target.value)}
                      placeholder={`Filter ${globalTab === 'all' ? 'objects' : activeGlobalMeta.pluralLabel.toLowerCase()}...`}
                      className="w-full h-7 pl-8 pr-2.5 bg-[#11131A] border border-white/10 rounded-full text-[11px] text-[#E4E6F0] placeholder:text-[#7E869B] focus:outline-none focus:border-[#A8C7FA]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setBottomDockCollapsed((v) => !v)}
                    title={bottomDockCollapsed ? 'Expand Objects Shelf' : 'Collapse Objects Shelf'}
                    aria-label={bottomDockCollapsed ? 'Expand Objects Shelf' : 'Collapse Objects Shelf'}
                    className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer shrink-0"
                  >
                    {bottomDockCollapsed ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Horizontal Object Tiles Strip with Leading Builda '+' Tile */}
            {!bottomDockCollapsed && (
              <div
                ref={globalScrollRef}
                onWheel={(e) => {
                  const el = globalScrollRef.current;
                  if (!el || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
                  if (el.scrollWidth > el.clientWidth) {
                    e.preventDefault();
                    el.scrollLeft += e.deltaY;
                  }
                }}
                className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden px-4 py-2.5 flex items-center gap-2.5"
              >
                {/* Builda-style Leading '+' Create Tile */}
                <button
                  type="button"
                  onClick={() =>
                    setObjectModalState({
                      open: true,
                      initialType: activeGlobalCreateType,
                      editingObject: null,
                    })
                  }
                  title={`New ${activeGlobalMeta.label}`}
                  className="m3-motion m3-press w-22 h-24 sm:w-24 sm:h-26 shrink-0 rounded-2xl bg-[#244075]/65 hover:bg-[#2E5090] ring-1 ring-[#A8C7FA]/45 flex flex-col items-center justify-center gap-1.5 text-[#D6E3FF] cursor-pointer"
                >
                  <Plus className="w-6 h-6" aria-hidden="true" />
                  <span className="text-[10px] font-semibold">New {activeGlobalMeta.label}</span>
                </button>

                {globalFilteredObjects.length === 0 ? (
                  <div className="flex-1 h-24 sm:h-26 flex items-center justify-center ring-1 ring-white/8 bg-[#1E222E] rounded-2xl px-4 text-center">
                    <span className="text-xs text-[#9CA4BA]">
                      {globalTab === 'all'
                        ? 'No global objects yet. Click + to create one.'
                        : `No global ${activeGlobalMeta.pluralLabel.toLowerCase()} yet.`}
                    </span>
                  </div>
                ) : (
                  globalFilteredObjects.map((obj) => {
                    const sprite = resolveObjectSprite(obj, universalAssets);
                    const isSelected = selectedObjectId === obj.id && tool === 'place';
                    const objMeta = getObjectTypeMeta(obj.objectType);
                    const tileTooltip =
                      obj.objectType === 'character' || obj.objectType === 'prop'
                        ? `${obj.name} · ${formatCharacterSummary(obj.characterConfig, obj.objectType)}`
                        : `${obj.name} · ${objMeta.label}`;

                    return (
                      <div
                        key={obj.id}
                        title={tileTooltip}
                        className={`m3-motion group relative w-22 h-24 sm:w-24 sm:h-26 shrink-0 rounded-2xl overflow-hidden ${
                          isSelected
                            ? 'bg-[#244075]/80 ring-2 ring-[#A8C7FA]'
                            : 'bg-[#1E222E] ring-1 ring-white/8 hover:bg-[#252A38]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setTool('select');
                            } else {
                              setSelectedObjectId(obj.id);
                              setSelectedPlacementId(null);
                              setTool('place');
                            }
                          }}
                          className="w-full h-full flex items-center justify-center p-2 pb-6 bg-[#13161E]/70 cursor-pointer"
                        >
                          {sprite ? (
                            <img
                              src={sprite.dataUrl}
                              alt={obj.name}
                              referrerPolicy="no-referrer"
                              className={`max-w-full max-h-full object-contain ${
                                textureFilter === 'nearest'
                                  ? '[image-rendering:pixelated]'
                                  : ''
                              }`}
                            />
                          ) : (
                            <ObjectTypeGlyph
                              type={obj.objectType}
                              className="w-7 h-7 text-black"
                            />
                          )}
                        </button>

                        {/* Bottom Name Strip */}
                        <div className="absolute inset-x-0 bottom-0 h-6 px-2 pr-7 bg-[#0B0D12]/80 backdrop-blur-xs flex items-center pointer-events-none">
                          <span className="text-[10px] font-medium text-[#E4E6F0] truncate">
                            {obj.name}
                          </span>
                        </div>

                        {/* Bottom-Right Edit Badge (Builda-inspired blue gear/edit pill) */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setObjectModalState({
                              open: true,
                              initialType: obj.objectType ?? activeGlobalCreateType,
                              editingObject: obj,
                            });
                          }}
                          aria-label={`Edit ${obj.name}`}
                          title="Edit global object"
                          className="m3-motion absolute bottom-1 right-1 w-5 h-5 flex items-center justify-center rounded-lg bg-[#244075] hover:bg-[#33579B] text-[#D6E3FF] shadow cursor-pointer"
                        >
                          <Settings className="w-2.5 h-2.5" aria-hidden="true" />
                        </button>

                        {/* Top-Right Hover Delete Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteGlobalObject(obj.id);
                          }}
                          aria-label={`Delete ${obj.name}`}
                          title="Delete global object"
                          className="m3-motion opacity-0 group-hover:opacity-100 focus:opacity-100 absolute top-1 right-1 w-5 h-5 inline-flex items-center justify-center rounded-full bg-[#171A23]/85 text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer"
                        >
                          <Trash2 className="w-2.5 h-2.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <ObjectMapEditor
        isOpen={objectModalState.open}
        initialType={objectModalState.initialType}
        editingObject={objectModalState.editingObject}
        allAssets={universalAssets}
        textureFilter={textureFilter}
        customComponents={customComponents}
        onSaveCustomComponent={onSaveCustomComponent}
        variables={variables}
        variableTables={variableTables}
        teams={teams}
        mapNames={mapNames}
        uiElementNames={uiElementNames}
        onCreateTeam={handleCreateTeam}
        onClose={() =>
          setObjectModalState({
            open: false,
            initialType: 'block',
            editingObject: null,
          })
        }
        onSaveAsset={onSaveAsset}
        onDeleteAsset={handleDeleteGlobalObject}
        onSavedObject={(savedObj) => {
          if (savedObj.objectType) setGlobalTab(savedObj.objectType);
          setSelectedObjectId(savedObj.id);
          setSelectedPlacementId(null);
          setBottomDockCollapsed(false);
          setTool('place');
        }}
      />

      <UnsavedChangesModal
        isOpen={pendingExitAction !== null}
        targetLabel={`map "${map.name}"`}
        saveLabel={
          pendingExitAction === 'run'
            ? 'Save & run'
            : pendingExitAction === 'ui'
            ? 'Save & open UI'
            : 'Save & exit'
        }
        discardLabel={
          pendingExitAction === 'run'
            ? 'Run without saving'
            : pendingExitAction === 'ui'
            ? 'Go to UI without saving'
            : 'Exit without saving'
        }
        onSaveAndExit={() => {
          const action = pendingExitAction;
          handleSaveMap();
          setPendingExitAction(null);
          if (action === 'back') onBack();
          else if (action === 'ui') onOpenUiEditor?.();
          else if (action === 'run') onRunMap();
        }}
        onDiscard={() => {
          const action = pendingExitAction;
          if (action === 'back') {
            setDraftMap(savedMap);
          }
          setPendingExitAction(null);
          if (action === 'back') onBack();
          else if (action === 'ui') onOpenUiEditor?.();
          else if (action === 'run') onRunMap();
        }}
        onCancel={() => setPendingExitAction(null)}
      />
    </div>
  );
}
