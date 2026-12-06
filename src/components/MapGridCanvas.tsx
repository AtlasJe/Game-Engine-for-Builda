import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  Check,
  Copy,
  Crosshair,
  Database,
  Eraser,
  Eye,
  EyeOff,
  FolderOpen,
  Grid3X3,
  Hand,
  LocateFixed,
  Lock,
  Magnet,
  MousePointer2,
  Move,
  Palette,
  PanelLeft,
  Pencil,
  Play,
  Plus,
  Redo2,
  Search,
  Settings,
  SlidersHorizontal,
  Stamp,
  Trash2,
  Undo2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CharacterConfig,
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectAssetType,
  ObjectScript,
  UniversalAsset,
} from '../types/asset';
import type {
  GameMap,
  MapCameraMode,
  MapLayer,
  MapPlacement,
  MapPlacementOverride,
  TextureFilter,
} from '../types/project';
import { normalizeObjectAnimations } from '../utils/animations';
import { hexToRgba, normalizeHex } from '../utils/color';
import {
  OBJECT_TYPE_OPTIONS,
  formatCharacterSummary,
  getObjectTypeMeta,
  normalizeCharacterConfig,
  normalizeCollisionBox,
  normalizeHitboxes,
  resolveObjectSprite,
  resolvePlacementProps,
} from '../utils/objects';
import { normalizeObjectScripts } from '../utils/scripts';
import { type ActiveColliderTarget, MapColliderOverlay } from './MapColliderOverlay';
import { ObjectMapEditor } from './ObjectMapEditor';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';
import { type InspectorTab, PlacementInspectorPanel } from './PlacementInspectorPanel';

type MapTool = 'select' | 'place' | 'erase' | 'pan' | 'anchor-main-actor' | 'pick-camera-center';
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
  onBack: () => void;
  onRunMap: () => void;
  onOpenAssets: () => void;
  onOpenProjectSettings: () => void;
  onOpenVariables?: () => void;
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

export function MapGridCanvas({
  projectName,
  textureFilter,
  map,
  universalAssets,
  onBack,
  onRunMap,
  onOpenAssets,
  onOpenProjectSettings,
  onOpenVariables,
  onSaveAsset,
  onDeleteAsset,
  onUpdateMapData,
}: MapGridCanvasProps) {
  const gridSize = map.gridSize || 32;
  const gridCols = map.gridCols || 20;
  const gridRows = map.gridRows || 15;
  const boardWidth = gridCols * gridSize;
  const boardHeight = gridRows * gridSize;

  const [tool, setTool] = useState<MapTool>('select');
  const [showToolbox, setShowToolbox] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('general');
  const [activeCollider, setActiveCollider] = useState<ActiveColliderTarget>({ kind: 'collision' });
  const [showMapConfigPopover, setShowMapConfigPopover] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showColliders, setShowColliders] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);

  const [colsInput, setColsInput] = useState(String(gridCols));
  const [rowsInput, setRowsInput] = useState(String(gridRows));

  const [toolboxScope, setToolboxScope] = useState<'global' | 'map' | 'depth'>('global');
  const [toolboxTab, setToolboxTab] = useState<ObjectAssetType>('block');
  const [mapFilterType, setMapFilterType] = useState<'all' | ObjectAssetType>('all');
  const [toolboxSearch, setToolboxSearch] = useState('');
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(null);

  const [activeLayerId, setActiveLayerId] = useState<string>(
    () => map.layers[0]?.id ?? 'layer-1'
  );
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [layerRenameValue, setLayerRenameValue] = useState('');

  const [bgHexInput, setBgHexInput] = useState(map.backgroundColor || '#0A0B0D');
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [zoom, setZoom] = useState(1);
  const [hoverWorld, setHoverWorld] = useState<{ x: number; y: number } | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);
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
    mode: 'none' | 'pan' | 'place' | 'erase' | 'drag-placement' | 'resize-placement' | 'pinch';
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    lastCellKey?: string;
    lastPlaceX?: number;
    lastPlaceY?: number;
    dragPlacementId?: string;
    dragIsBlock?: boolean;
    dragStartWorldX?: number;
    dragStartWorldY?: number;
    placementOrigX?: number;
    placementOrigY?: number;
    placementOrigW?: number;
    placementOrigH?: number;
    resizeHandle?: ResizeHandleDir;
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
    if (!map.layers.some((l) => l.id === activeLayerId) && map.layers[0]) {
      setActiveLayerId(map.layers[0].id);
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

  const toolboxObjects = useMemo(() => {
    const q = toolboxSearch.trim().toLowerCase();
    return universalAssets.filter((asset) => {
      if (asset.kind !== 'object' || asset.objectType !== toolboxTab) return false;
      if (!q) return true;
      return asset.name.toLowerCase().includes(q);
    });
  }, [universalAssets, toolboxTab, toolboxSearch]);

  const activeObject = selectedObjectId ? objectsById.get(selectedObjectId) ?? null : null;
  const activeLayer = map.layers.find((l) => l.id === activeLayerId) ?? map.layers[0] ?? null;
  const selectedPlacement =
    map.placements.find((p) => p.id === selectedPlacementId) ?? null;

  const selectActiveLayer = useCallback(
    (nextLayerId: string) => {
      setActiveLayerId(nextLayerId);
      setSelectedPlacementId((prevId) => {
        if (!prevId) return null;
        const sel = map.placements.find((p) => p.id === prevId);
        return sel && sel.layerId === nextLayerId ? prevId : null;
      });
    },
    [map.placements]
  );

  const inLayerBaseItems = useMemo(() => {
    const currentLayerId = activeLayer?.id ?? activeLayerId;
    const currentLayerName = activeLayer?.name ?? 'Layer';
    return map.placements
      .filter((placement) => placement.layerId === currentLayerId)
      .map((placement) => ({
        placement,
        resolved: resolvePlacementProps(placement, objectsById, universalAssets),
        layerName: currentLayerName,
      }))
      .filter(({ resolved }) => resolved.objectType !== 'block');
  }, [map.placements, activeLayer, activeLayerId, objectsById, universalAssets]);

  const mapToolboxItems = useMemo(() => {
    const q = toolboxSearch.trim().toLowerCase();
    return inLayerBaseItems.filter(({ resolved }) => {
      if (mapFilterType !== 'all' && resolved.objectType !== mapFilterType) return false;
      if (!q) return true;
      return resolved.name.toLowerCase().includes(q);
    });
  }, [inLayerBaseItems, mapFilterType, toolboxSearch]);

  const triggerLockedNotice = useCallback((layerName: string) => {
    setLockedNotice(`${layerName} is locked`);
    if (lockedNoticeTimerRef.current !== null) {
      window.clearTimeout(lockedNoticeTimerRef.current);
    }
    lockedNoticeTimerRef.current = window.setTimeout(() => {
      setLockedNotice(null);
      lockedNoticeTimerRef.current = null;
    }, 1800);
  }, []);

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
      setSelectedPlacementId((prev) => (prev === placementId ? null : prev));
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
        characterConfig?: CharacterConfig;
        collisionBox?: CollisionBoxConfig;
        hitboxes?: HitboxConfig[];
        scripts?: ObjectScript[];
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
      const nextChar =
        nextType === 'character'
          ? normalizeCharacterConfig(patch.characterConfig ?? resolved.characterConfig)
          : undefined;
      const nextCb = normalizeCollisionBox(
        patch.collisionBox ?? resolved.collisionBox,
        nextType
      );
      const nextHb = normalizeHitboxes(patch.hitboxes ?? resolved.hitboxes);
      const nextScripts = normalizeObjectScripts(patch.scripts ?? resolved.scripts);
      const nextAnimations = normalizeObjectAnimations(
        patch.animations ?? resolved.animations,
        nextType
      );

      const g = resolved.globalObject;
      if (g) {
        const gSprite = g.spriteAssetId ?? undefined;
        const gChar =
          g.objectType === 'character'
            ? normalizeCharacterConfig(g.characterConfig)
            : undefined;
        const gCb = normalizeCollisionBox(g.collisionBox, g.objectType ?? 'block');
        const gHb = normalizeHitboxes(g.hitboxes);
        const gScripts = normalizeObjectScripts(g.scripts);
        const gAnimations = normalizeObjectAnimations(g.animations, g.objectType ?? 'block');
        const sameBasics =
          g.name === nextName &&
          (g.objectType ?? 'block') === nextType &&
          gSprite === nextSpriteId &&
          JSON.stringify(gCb) === JSON.stringify(nextCb) &&
          JSON.stringify(gHb) === JSON.stringify(nextHb) &&
          JSON.stringify(gScripts) === JSON.stringify(nextScripts) &&
          JSON.stringify(gAnimations) === JSON.stringify(nextAnimations);
        const sameChar =
          nextType !== 'character' ||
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
        characterConfig: nextChar,
        collisionBox: nextCb,
        hitboxes: nextHb,
        scripts: nextScripts,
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
      characterConfig:
        resolved.objectType === 'character'
          ? normalizeCharacterConfig(resolved.characterConfig)
          : undefined,
      collisionBox: normalizeCollisionBox(resolved.collisionBox, resolved.objectType),
      hitboxes: normalizeHitboxes(resolved.hitboxes),
      scripts: normalizeObjectScripts(resolved.scripts),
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
      characterConfig:
        resolved.objectType === 'character'
          ? normalizeCharacterConfig(resolved.characterConfig)
          : undefined,
      collisionBox: normalizeCollisionBox(resolved.collisionBox, resolved.objectType),
      hitboxes: normalizeHitboxes(resolved.hitboxes),
      scripts: normalizeObjectScripts(resolved.scripts),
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

  const focusPlacementOnMap = useCallback(
    (placement: MapPlacement) => {
      setSelectedPlacementId(placement.id);
      setTool('select');
      if (placement.layerId !== activeLayerId) {
        setActiveLayerId(placement.layerId);
      }
      const rect = viewportRef.current?.getBoundingClientRect();
      if (rect) {
        const cx = placement.x + placement.width / 2;
        const cy = placement.y + placement.height / 2;
        setPan({
          x: Math.round(rect.width / 2 - cx * zoom),
          y: Math.round(rect.height / 2 - cy * zoom),
        });
      }
    },
    [activeLayerId, zoom]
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

  const handleDuplicateSelectedPlacement = useCallback(() => {
    if (!selectedPlacement) return;
    const copy: MapPlacement = {
      ...selectedPlacement,
      id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      x: selectedPlacement.x + gridSize,
      y: selectedPlacement.y,
      override: selectedPlacement.override
        ? {
            ...selectedPlacement.override,
            characterConfig: selectedPlacement.override.characterConfig
              ? { ...selectedPlacement.override.characterConfig }
              : undefined,
            collisionBox: selectedPlacement.override.collisionBox
              ? { ...selectedPlacement.override.collisionBox }
              : undefined,
            hitboxes: selectedPlacement.override.hitboxes
              ? selectedPlacement.override.hitboxes.map((h) => ({ ...h }))
              : undefined,
            scripts: selectedPlacement.override.scripts
              ? normalizeObjectScripts(selectedPlacement.override.scripts)
              : undefined,
            animations: selectedPlacement.override.animations
              ? normalizeObjectAnimations(
                  selectedPlacement.override.animations,
                  selectedPlacement.override.objectType ?? 'decoration'
                )
              : undefined,
          }
        : undefined,
    };
    const nextPlacements = [...map.placements, copy];
    setSelectedPlacementId(copy.id);
    onUpdateMapData(map.id, { placements: nextPlacements });
    recordHistory(map.layers, nextPlacements);
  }, [gridSize, map.id, map.layers, map.placements, onUpdateMapData, recordHistory, selectedPlacement]);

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
        if (showMapConfigPopover) {
          setShowMapConfigPopover(false);
          return;
        }
        if (tool === 'anchor-main-actor' || tool === 'pick-camera-center') {
          setTool('select');
          return;
        }
        if (selectedPlacementId) {
          setSelectedPlacementId(null);
          return;
        }
        if (tool === 'place' && selectedObjectId) {
          setTool('select');
          return;
        }
        onBack();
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

      if ((e.metaKey || e.ctrlKey) && lower === 'd' && selectedPlacementId) {
        e.preventDefault();
        handleDuplicateSelectedPlacement();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPlacementId) {
        e.preventDefault();
        deletePlacementById(selectedPlacementId);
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
        if (lower === 'e') {
          setTool('erase');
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
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const dirX = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        const dirY = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;

        if (selectedPlacement) {
          const targetLayer = map.layers.find((l) => l.id === selectedPlacement.layerId);
          if (targetLayer?.locked) {
            triggerLockedNotice(targetLayer.name);
            return;
          }
          const selResolved = resolvePlacementProps(selectedPlacement, objectsById, universalAssets);
          const selIsBlock = selResolved.objectType === 'block';
          const useSnap = selIsBlock || (snapToGrid && !e.shiftKey);
          const step = useSnap ? gridSize : e.shiftKey ? 1 : 4;
          const rawX = selectedPlacement.x + dirX * step;
          const rawY = selectedPlacement.y + dirY * step;
          const nextX = useSnap ? Math.round(rawX / gridSize) * gridSize : rawX;
          const nextY = useSnap ? Math.round(rawY / gridSize) * gridSize : rawY;
          const nextPlacements = map.placements.map((p) =>
            p.id === selectedPlacement.id ? { ...p, x: nextX, y: nextY } : p
          );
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
    selectedPlacementId,
    selectedPlacement,
    selectedObjectId,
    tool,
    universalAssets,
    snapToGrid,
    gridSize,
    map.id,
    map.layers,
    map.placements,
    onBack,
    onUpdateMapData,
    recordHistory,
    handleUndo,
    handleRedo,
    handleDuplicateSelectedPlacement,
    deletePlacementById,
    handleZoomStep,
    centerBoardInView,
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
        return wx >= p.x && wx <= p.x + p.width && wy >= p.y && wy <= p.y + p.height;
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

  const placeObjectAt = useCallback(
    (
      worldPt: { x: number; y: number },
      currentPlacements: MapPlacement[]
    ): { nextPlacements: MapPlacement[]; cellKey: string; added: boolean } => {
      const targetObj = selectedObjectId ? objectsById.get(selectedObjectId) : undefined;
      const forceGrid = (targetObj?.objectType ?? 'block') === 'block';
      const snapped = snapCoord(worldPt.x, worldPt.y, forceGrid);
      const cellKey = `${activeLayerId}:${snapped.x}:${snapped.y}`;
      if (!selectedObjectId || !activeLayer) {
        return { nextPlacements: currentPlacements, cellKey, added: false };
      }

      if (
        (snapToGrid || forceGrid) &&
        (snapped.col < 0 ||
          snapped.col >= gridCols ||
          snapped.row < 0 ||
          snapped.row >= gridRows)
      ) {
        return { nextPlacements: currentPlacements, cellKey, added: false };
      }

      if (!snapToGrid && !forceGrid && !isWithinBoard(worldPt.x, worldPt.y)) {
        return { nextPlacements: currentPlacements, cellKey, added: false };
      }

      const alreadyInCell = currentPlacements.some(
        (p) =>
          p.layerId === activeLayer.id &&
          p.x === snapped.x &&
          p.y === snapped.y &&
          p.objectId === selectedObjectId
      );
      if (alreadyInCell) {
        return { nextPlacements: currentPlacements, cellKey, added: false };
      }

      const newPlacement: MapPlacement = {
        id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        objectId: selectedObjectId,
        layerId: activeLayer.id,
        x: snapped.x,
        y: snapped.y,
        width: gridSize,
        height: gridSize,
      };
      return {
        nextPlacements: [...currentPlacements, newPlacement],
        cellKey,
        added: true,
      };
    },
    [
      activeLayer,
      activeLayerId,
      gridCols,
      gridRows,
      gridSize,
      isWithinBoard,
      objectsById,
      selectedObjectId,
      snapCoord,
      snapToGrid,
    ]
  );

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (showMapConfigPopover) setShowMapConfigPopover(false);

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
    const worldPt = clientToWorld(e.clientX, e.clientY);

    if (tool === 'pick-camera-center') {
      const fx = Math.max(0, Math.min(boardWidth, Math.round(worldPt.x)));
      const fy = Math.max(0, Math.min(boardHeight, Math.round(worldPt.y)));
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
        setSelectedPlacementId(hit.id);
        setTool('select');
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
      const { nextPlacements, cellKey, added } = placeObjectAt(worldPt, map.placements);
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
        onUpdateMapData(map.id, { placements: nextPlacements });
      }
      return;
    }

    if (tool === 'erase') {
      if (activeLayer?.locked) {
        triggerLockedNotice(activeLayer.name);
        return;
      }
      const hit = findTopPlacementAt(worldPt.x, worldPt.y, true);
      let didMutate = false;
      if (hit) {
        const nextPlacements = map.placements.filter((p) => p.id !== hit.id);
        onUpdateMapData(map.id, {
          placements: nextPlacements,
          ...(map.mainActorPlacementId === hit.id ? { mainActorPlacementId: null } : {}),
        });
        if (selectedPlacementId === hit.id) setSelectedPlacementId(null);
        didMutate = true;
      }
      interactionRef.current = {
        mode: 'erase',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        didMutate,
      };
      return;
    }

    const hit = findTopPlacementAt(worldPt.x, worldPt.y, true);
    if (hit) {
      setSelectedPlacementId(hit.id);
      const hitLayer = map.layers.find((l) => l.id === hit.layerId);
      const hitResolved = resolvePlacementProps(hit, objectsById, universalAssets);
      if (hitLayer?.locked) {
        triggerLockedNotice(hitLayer.name);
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
        mode: 'drag-placement',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        dragPlacementId: hit.id,
        dragIsBlock: hitResolved.objectType === 'block',
        dragStartWorldX: worldPt.x,
        dragStartWorldY: worldPt.y,
        placementOrigX: hit.x,
        placementOrigY: hit.y,
        didMutate: false,
      };
    } else {
      setSelectedPlacementId(null);
      interactionRef.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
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
    const worldPt = clientToWorld(e.clientX, e.clientY);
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

    const worldPt = clientToWorld(e.clientX, e.clientY);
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

    if (inter.mode === 'place') {
      const targetObj = selectedObjectId ? objectsById.get(selectedObjectId) : undefined;
      const forceGrid = (targetObj?.objectType ?? 'block') === 'block';
      if (!snapToGrid && !forceGrid && inter.lastPlaceX !== undefined && inter.lastPlaceY !== undefined) {
        if (Math.hypot(worldPt.x - inter.lastPlaceX, worldPt.y - inter.lastPlaceY) < gridSize * 0.85) {
          return;
        }
      }
      const { nextPlacements, cellKey, added } = placeObjectAt(worldPt, map.placements);
      if (cellKey !== inter.lastCellKey && added) {
        inter.lastCellKey = cellKey;
        inter.lastPlaceX = worldPt.x;
        inter.lastPlaceY = worldPt.y;
        inter.didMutate = true;
        onUpdateMapData(map.id, { placements: nextPlacements });
      }
      return;
    }

    if (inter.mode === 'erase') {
      const hit = findTopPlacementAt(worldPt.x, worldPt.y, true);
      if (hit) {
        inter.didMutate = true;
        const nextPlacements = map.placements.filter((p) => p.id !== hit.id);
        onUpdateMapData(map.id, {
          placements: nextPlacements,
          ...(map.mainActorPlacementId === hit.id ? { mainActorPlacementId: null } : {}),
        });
        if (selectedPlacementId === hit.id) setSelectedPlacementId(null);
      }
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
      const dx = worldPt.x - inter.dragStartWorldX;
      const dy = worldPt.y - inter.dragStartWorldY;
      const rawX = inter.placementOrigX + dx;
      const rawY = inter.placementOrigY + dy;
      const shouldSnap = Boolean(inter.dragIsBlock) || (snapToGrid && !e.altKey);
      const nextX = shouldSnap ? Math.round(rawX / gridSize) * gridSize : Math.round(rawX);
      const nextY = shouldSnap ? Math.round(rawY / gridSize) * gridSize : Math.round(rawY);
      if (nextX !== inter.placementOrigX || nextY !== inter.placementOrigY) {
        inter.didMutate = true;
      }
      const nextPlacements = map.placements.map((p) =>
        p.id === inter.dragPlacementId ? { ...p, x: nextX, y: nextY } : p
      );
      onUpdateMapData(map.id, { placements: nextPlacements });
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
      width: Math.round(p.width * ratio),
      height: Math.round(p.height * ratio),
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
      name: `Depth ${map.layers.length + 1}`,
      visible: true,
      opacity: 1,
    };
    const nextLayers = [...map.layers, newLayer];
    setActiveLayerId(newLayer.id);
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
    const clampedW = Math.max(8, Math.min(gridSize * 16, Math.round(width) || target.width));
    const clampedH = Math.max(8, Math.min(gridSize * 16, Math.round(height) || target.height));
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
  const hoverSnap =
    hoverWorld && hoverInsideBoard
      ? snapCoord(hoverWorld.x, hoverWorld.y, tool === 'place' && activeIsBlock)
      : null;

  const activeToolboxMeta = getObjectTypeMeta(toolboxTab);
  const activeObjectSprite = activeObject
    ? resolveObjectSprite(activeObject, universalAssets)
    : undefined;

  return (
    <div
      className="h-screen w-full bg-[#090A0D] text-white flex flex-col relative select-none overflow-hidden"
      aria-label={`Map canvas for ${map.name}`}
    >
      <header className="h-12 px-3 sm:px-4 bg-[#141518] border-b border-[#26282E] flex items-center justify-between gap-2 shrink-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] bg-[#1E2025] hover:bg-[#282B32] border border-[#34363C] text-xs font-medium text-[#E5E7EB] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="hidden md:flex items-center gap-1.5 text-xs truncate">
            <span className="text-[#8B93A1] truncate">{projectName}</span>
            <span className="text-[#4B5563]" aria-hidden="true">/</span>
            <span className="font-medium text-white truncate">{map.name}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => setShowToolbox((v) => !v)}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showToolbox
                ? 'bg-[#E5E7EB] text-[#141517] border-white'
                : 'bg-[#1E2025] hover:bg-[#282B32] border-[#34363C] text-[#E5E7EB] hover:text-white'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Toolbox</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMapConfigPopover((v) => !v)}
            aria-label="Map configuration"
            title="Map Configuration (Grid, Background, Camera Mode & Zoom)"
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showMapConfigPopover
                ? 'bg-[#2C2F37] border-[#9CA3AF] text-white'
                : 'bg-[#1E2025] hover:bg-[#282B32] border-[#34363C] text-[#E5E7EB] hover:text-white'
            }`}
          >
            <span
              style={{ backgroundColor: bgColor }}
              className="w-3 h-3 rounded-[2px] border border-white/40 shrink-0"
            />
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Map Config</span>
            <span className="font-mono tabular-nums text-[11px] text-[#9CA3AF]">
              {(typeof map.cameraZoom === 'number' && Number.isFinite(map.cameraZoom) ? map.cameraZoom : 1.0).toFixed(2)}×
            </span>
          </button>

          {onOpenVariables && (
            <button
              type="button"
              onClick={onOpenVariables}
              title="Variables & Tables"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] bg-[#1E2025] hover:bg-[#282B32] border border-[#34363C] text-xs font-medium text-[#E5E7EB] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Variables</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAssets}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] bg-[#1E2025] hover:bg-[#282B32] border border-[#34363C] text-xs font-medium text-[#E5E7EB] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Assets</span>
          </button>

          <button
            type="button"
            onClick={onOpenProjectSettings}
            aria-label="Project Settings"
            title="Settings"
            className="inline-flex items-center justify-center w-8 h-8 rounded-[3px] bg-[#1E2025] hover:bg-[#282B32] border border-[#34363C] text-[#E5E7EB] hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onRunMap}
            title="Run this map"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[3px] bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Run</span>
          </button>
        </div>
      </header>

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
          <div className="absolute top-14 right-4 sm:right-16 z-40 w-80 max-h-[82vh] overflow-y-auto bg-[#1B1C20] border border-[#34363C] rounded-[4px] p-3.5 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
                <span>Map Configuration</span>
              </span>
              <button
                type="button"
                onClick={() => setShowMapConfigPopover(false)}
                aria-label="Close map configuration"
                className="p-0.5 text-[#9CA3AF] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Map Grid Setup */}
            <div className="space-y-2.5 pt-2 border-t border-[#2A2C33]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#D1D5DB] flex items-center gap-1.5">
                  <Grid3X3 className="w-3 h-3 text-[#9CA3AF]" aria-hidden="true" />
                  <span>Map Grid</span>
                </span>
                <span className="text-[10px] font-mono tabular-nums text-[#8B93A1]">
                  {gridCols}×{gridRows} · {gridSize}px
                </span>
              </div>

              <form onSubmit={handleApplyGridInputs} className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={128}
                    value={colsInput}
                    onChange={(e) => setColsInput(e.target.value)}
                    aria-label="Grid columns"
                    className="w-full h-7 px-2 bg-[#101114] border border-[#2E3036] rounded-[3px] text-xs font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#9CA3AF]"
                  />
                  <span className="text-xs text-[#8B93A1]" aria-hidden="true">×</span>
                  <input
                    type="number"
                    min={1}
                    max={128}
                    value={rowsInput}
                    onChange={(e) => setRowsInput(e.target.value)}
                    aria-label="Grid rows"
                    className="w-full h-7 px-2 bg-[#101114] border border-[#2E3036] rounded-[3px] text-xs font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#9CA3AF]"
                  />
                  <button
                    type="submit"
                    className="h-7 px-2.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-[11px] font-semibold rounded-[3px] shrink-0 cursor-pointer"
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
                        className={`py-1 text-[10px] font-mono tabular-nums rounded-[2px] border cursor-pointer ${
                          active
                            ? 'bg-[#34373E] text-white border-[#9CA3AF]'
                            : 'bg-[#141517] text-[#9CA3AF] border-[#2E3036] hover:text-white'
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
                    className={`py-1 text-[10px] font-mono tabular-nums rounded-[2px] border cursor-pointer ${
                      gridSize === sz
                        ? 'bg-[#E5E7EB] text-[#141517] border-white font-semibold'
                        : 'bg-[#141517] text-[#D1D5DB] border-[#2E3036] hover:border-[#4B5563]'
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3 pt-0.5">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#D1D5DB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showGrid}
                    onChange={(e) => setShowGrid(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#E5E7EB] cursor-pointer"
                  />
                  <span>Show Grid</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#D1D5DB] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showColliders}
                    onChange={(e) => setShowColliders(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#38BDF8] cursor-pointer"
                  />
                  <span>Show All Colliders</span>
                </label>
              </div>
            </div>

            {/* Map Background Color */}
            <div className="space-y-2 pt-2.5 border-t border-[#2A2C33]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#D1D5DB] flex items-center gap-1.5">
                  <Palette className="w-3 h-3 text-[#9CA3AF]" aria-hidden="true" />
                  <span>Background Color</span>
                </span>
                <span className="text-[10px] font-mono text-[#8B93A1]">{bgColor}</span>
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
                      className={`h-5 rounded-[2px] border cursor-pointer ${
                        active ? 'border-white ring-1 ring-white' : 'border-[#4B5563]'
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
                  className="w-7 h-7 bg-transparent border border-[#383B42] rounded-[3px] cursor-pointer shrink-0"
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
                  className="flex-1 min-w-0 h-7 px-2 bg-[#101114] border border-[#2E3036] rounded-[3px] font-mono text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                />
                <button
                  type="button"
                  onClick={() => onUpdateMapData(map.id, { backgroundColor: '#0A0B0D' })}
                  className="h-7 px-2 text-[10px] text-[#D1D5DB] hover:text-white bg-[#25272D] border border-[#34363C] rounded-[3px] cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Camera Mode */}
            <div className="space-y-2 pt-2.5 border-t border-[#2A2C33]">
              <span className="block text-[11px] font-medium text-[#D1D5DB]">Camera Mode</span>
              <div className="grid grid-cols-3 gap-1 bg-[#101114] border border-[#2A2C34] rounded-[3px] p-0.5">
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
                      className={`flex items-center justify-center gap-1 py-1.5 px-1 text-[10px] font-medium rounded-[2px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#313642] text-white'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {currentCamMode === 'follow-main' && (
                <div className="p-2 bg-[#121318] border border-[#282B33] rounded-[3px] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#9CA3AF]">Main Actor:</span>
                    {mainActorResolved ? (
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-[1px] rounded-[2px] bg-[#2A2D36] border border-[#3B3F4C] text-[#D1D5DB] text-[9px] font-semibold tracking-wider uppercase leading-tight shrink-0">
                          MAIN
                        </span>
                        <span className="text-[#E5E7EB] font-medium truncate">
                          {mainActorResolved.name}
                        </span>
                      </span>
                    ) : (
                      <span className="text-[#8B93A1]">None (fallback Player)</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMapConfigPopover(false);
                        setTool('anchor-main-actor');
                      }}
                      className="flex-1 h-7 px-2 bg-[#2B2D36] hover:bg-[#353844] border border-[#3F4350] rounded-[3px] text-[11px] font-medium text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3 text-[#9CA3AF]" aria-hidden="true" />
                      <span>{mainActorResolved ? 'Move Anchor' : 'Anchor to Object'}</span>
                    </button>
                    {mainActorResolved && (
                      <button
                        type="button"
                        onClick={() => onUpdateMapData(map.id, { mainActorPlacementId: null })}
                        className="h-7 px-2 bg-[#2B1D1F] hover:bg-[#3A2224] border border-[#7F1D1D] rounded-[3px] text-[10px] text-[#FCA5A5] cursor-pointer"
                      >
                        Unlink
                      </button>
                    )}
                  </div>
                </div>
              )}

              {currentCamMode === 'static' && (
                <div className="p-2 bg-[#121318] border border-[#282B33] rounded-[3px] space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex items-center gap-1 text-[11px] text-[#9CA3AF]">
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
                        className="w-full h-7 px-1.5 bg-[#181A20] border border-[#32343A] rounded-[2px] text-xs font-mono text-white"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[11px] text-[#9CA3AF]">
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
                        className="w-full h-7 px-1.5 bg-[#181A20] border border-[#32343A] rounded-[2px] text-xs font-mono text-white"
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
                      className="flex-1 h-7 px-2 bg-[#2B2D36] hover:bg-[#353844] border border-[#3F4350] rounded-[3px] text-[11px] font-medium text-white inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3 text-[#93C5FD]" aria-hidden="true" />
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
                      className="h-7 px-2 bg-[#25272D] hover:bg-[#31343D] border border-[#34363C] rounded-[3px] text-[10px] text-[#D1D5DB] cursor-pointer"
                    >
                      Center
                    </button>
                  </div>
                </div>
              )}

              {currentCamMode === 'drag' && (
                <p className="text-[10px] text-[#8B93A1] leading-tight p-2 bg-[#121318] border border-[#282B33] rounded-[3px]">
                  Players can slide / drag across the screen to pan the camera around the map.
                </p>
              )}
            </div>

            {/* Camera Zoom */}
            <div className="space-y-2 pt-2.5 border-t border-[#2A2C33]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[#D1D5DB] flex items-center gap-1.5">
                  <Camera className="w-3 h-3 text-[#9CA3AF]" aria-hidden="true" />
                  <span>Camera Zoom</span>
                </span>
                <span className="text-xs font-mono font-semibold text-[#86EFAC] bg-[#162319] border border-[#166534] px-1.5 py-0.5 rounded-[2px]">
                  {currentCamZoom.toFixed(2)}×
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-[#9CA3AF] font-mono">0.25×</span>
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
                  className="flex-1 accent-[#E5E7EB] cursor-pointer h-1.5 bg-[#252830] rounded-lg"
                />
                <span className="text-[10px] text-[#9CA3AF] font-mono">8.0×</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {presets.map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => onUpdateMapData(map.id, { cameraZoom: p.value })}
                    className={`py-1 text-[10px] font-mono rounded-[2px] border cursor-pointer ${
                      Math.abs(currentCamZoom - p.value) < 0.04
                        ? 'bg-[#34373E] text-white border-[#9CA3AF]'
                        : 'bg-[#141517] text-[#9CA3AF] border-[#2E3036] hover:text-white'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Left Toolbox Panel */}
        {showToolbox && (
          <aside
            className="absolute inset-y-0 left-0 z-30 lg:static lg:z-20 w-64 sm:w-72 bg-[#141518] border-r border-[#26282E] flex flex-col shrink-0 shadow-2xl lg:shadow-none"
            aria-label="Map Toolbox"
          >
            <div className="px-2 pt-2 pb-1.5 bg-[#18191D] border-b border-[#26282E] flex items-center gap-1.5">
              <div
                className="grid grid-cols-3 flex-1 border border-[#2E3036] rounded-[3px] bg-[#101114] p-0.5"
                role="tablist"
                aria-label="Toolbox sections"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={toolboxScope === 'global'}
                  onClick={() => setToolboxScope('global')}
                  className={`py-1 text-[11px] font-semibold rounded-[2px] transition-colors cursor-pointer ${
                    toolboxScope === 'global'
                      ? 'bg-[#2E3138] text-white'
                      : 'text-[#8B93A1] hover:text-white'
                  }`}
                >
                  Global
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={toolboxScope === 'map'}
                  onClick={() => setToolboxScope('map')}
                  className={`py-1 text-[11px] font-semibold rounded-[2px] transition-colors cursor-pointer truncate px-1 ${
                    toolboxScope === 'map'
                      ? 'bg-[#2E3138] text-white'
                      : 'text-[#8B93A1] hover:text-white'
                  }`}
                >
                  In Layer ({inLayerBaseItems.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={toolboxScope === 'depth'}
                  onClick={() => setToolboxScope('depth')}
                  className={`py-1 text-[11px] font-semibold rounded-[2px] transition-colors cursor-pointer truncate px-1 ${
                    toolboxScope === 'depth'
                      ? 'bg-[#2E3138] text-white'
                      : 'text-[#8B93A1] hover:text-white'
                  }`}
                >
                  Depth ({map.layers.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowToolbox(false)}
                aria-label="Close toolbox"
                className="lg:hidden w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#2A2D34] shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Compact Main Actor Anchor Bar */}
            <div className="px-2.5 py-1.5 bg-[#15171D] border-b border-[#24262E] flex items-center gap-1.5">
              <span className="px-1 py-[1px] rounded-[2px] bg-[#252831] border border-[#343844] text-[#9CA3AF] text-[8px] font-semibold tracking-wider uppercase leading-none shrink-0">
                MAIN
              </span>
              {mainActorPlacement && mainActorResolved ? (
                <>
                  <button
                    type="button"
                    onClick={() => focusPlacementOnMap(mainActorPlacement)}
                    className="flex-1 min-w-0 text-[11px] text-[#E5E7EB] hover:text-white truncate text-left cursor-pointer"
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
                    className={`h-6 px-1.5 rounded-[2px] text-[10px] font-medium border cursor-pointer shrink-0 ${
                      tool === 'anchor-main-actor'
                        ? 'bg-[#E5E7EB] text-[#141517] border-white'
                        : 'bg-[#20232B] text-[#D1D5DB] border-[#323642] hover:text-white'
                    }`}
                  >
                    Move
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateMapData(map.id, { mainActorPlacementId: null })}
                    title="Remove Main Actor anchor"
                    aria-label="Remove Main Actor anchor"
                    className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-[#FCA5A5] cursor-pointer shrink-0"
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
                  className={`flex-1 h-6 px-2 rounded-[2px] text-[10px] font-medium border flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                    tool === 'anchor-main-actor'
                      ? 'bg-[#E5E7EB] text-[#141517] border-white font-semibold'
                      : 'bg-[#1D2028] hover:bg-[#252834] text-[#D1D5DB] border-[#2E323D]'
                  }`}
                >
                  <Crosshair className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {tool === 'anchor-main-actor' ? 'Click any object...' : 'Anchor Main Actor'}
                  </span>
                </button>
              )}
            </div>

            {toolboxScope === 'global' ? (
              <>
                <div className="grid grid-cols-4 border-b border-[#26282E] bg-[#18191D]">
                  {OBJECT_TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setToolboxTab(opt.id)}
                      className={`py-2 px-1 text-[11px] font-semibold border-b-2 transition-colors truncate cursor-pointer ${
                        toolboxTab === opt.id
                          ? 'border-[#E5E7EB] text-white bg-[#1F2127]'
                          : 'border-transparent text-[#8B93A1] hover:text-white'
                      }`}
                    >
                      {opt.pluralLabel}
                    </button>
                  ))}
                </div>

                <div className="p-2.5 border-b border-[#24262C] space-y-2">
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-[#8B93A1] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={toolboxSearch}
                      onChange={(e) => setToolboxSearch(e.target.value)}
                      placeholder={`Filter global ${activeToolboxMeta.pluralLabel.toLowerCase()}...`}
                      className="w-full h-7 pl-8 pr-2 bg-[#0F1013] border border-[#2E3036] rounded-[3px] text-xs text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setObjectModalState({
                        open: true,
                        initialType: toolboxTab,
                        editingObject: null,
                      })
                    }
                    className="w-full h-8 inline-flex items-center justify-center gap-1.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>New {activeToolboxMeta.label}</span>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2.5">
                  {toolboxObjects.length === 0 ? (
                    <div className="p-4 border border-[#26282E] bg-[#181A1F] rounded-[4px] text-center space-y-2 mt-2">
                      <p className="text-xs font-medium text-white">
                        No global {activeToolboxMeta.pluralLabel.toLowerCase()} yet
                      </p>
                      <p className="text-[11px] text-[#8B93A1] leading-relaxed">
                        Create one above with Import, Use Existing, or Draw to place it on maps.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {toolboxObjects.map((obj) => {
                        const sprite = resolveObjectSprite(obj, universalAssets);
                        const isSelected = selectedObjectId === obj.id && tool === 'place';
                        return (
                          <div
                            key={obj.id}
                            className={`rounded-[4px] border overflow-hidden flex flex-col justify-between transition-colors ${
                              isSelected
                                ? 'bg-[#262932] border-white'
                                : 'bg-[#1A1C21] border-[#2C2F37] hover:border-[#4B5563]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedObjectId(obj.id);
                                setSelectedPlacementId(null);
                                setTool('place');
                              }}
                              className="w-full text-left cursor-pointer"
                            >
                              <div className="relative aspect-square w-full bg-[#121316] border-b border-[#252830] flex items-center justify-center p-2">
                                {sprite ? (
                                  <img
                                    src={sprite.dataUrl}
                                    alt={obj.name}
                                    referrerPolicy="no-referrer"
                                    className={`w-full h-full object-contain ${
                                      textureFilter === 'nearest'
                                        ? '[image-rendering:pixelated]'
                                        : ''
                                    }`}
                                  />
                                ) : (
                                  <ObjectTypeGlyph
                                    type={obj.objectType}
                                    className="w-7 h-7 text-[#6B7280]"
                                  />
                                )}
                              </div>
                              <div className="px-2 pt-1.5 pb-1 space-y-0.5">
                                <div className="text-[11px] font-medium text-white truncate">
                                  {obj.name}
                                </div>
                                {obj.objectType === 'character' && (
                                  <div className="text-[10px] text-[#8B93A1] truncate">
                                    {formatCharacterSummary(obj.characterConfig)}
                                  </div>
                                )}
                              </div>
                            </button>

                            <div className="px-1.5 py-1 border-t border-[#252830] bg-[#15171C] flex items-center justify-between gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setObjectModalState({
                                    open: true,
                                    initialType: obj.objectType ?? toolboxTab,
                                    editingObject: obj,
                                  });
                                }}
                                aria-label={`Edit ${obj.name}`}
                                title="Edit global object"
                                className="flex-1 h-6 inline-flex items-center justify-center gap-1 rounded-[2px] text-[10px] font-medium text-[#D1D5DB] hover:text-white hover:bg-[#262932] transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteGlobalObject(obj.id);
                                }}
                                aria-label={`Delete ${obj.name}`}
                                title="Delete global object"
                                className="w-6 h-6 inline-flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-[#FCA5A5] hover:bg-[#2B1D1F] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : toolboxScope === 'map' ? (
              <>
                <div className="p-2.5 border-b border-[#24262C] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium text-[#8B93A1] shrink-0">
                      Layer
                    </span>
                    <select
                      value={activeLayer?.id ?? activeLayerId}
                      onChange={(e) => selectActiveLayer(e.target.value)}
                      aria-label="Filter In Layer by active layer"
                      className="flex-1 min-w-0 h-7 px-2 bg-[#0F1013] border border-[#2E3036] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                    >
                      {[...map.layers].reverse().map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-[#8B93A1] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={toolboxSearch}
                      onChange={(e) => setToolboxSearch(e.target.value)}
                      placeholder={`Filter in ${activeLayer?.name ?? 'layer'}...`}
                      className="w-full h-7 pl-8 pr-2 bg-[#0F1013] border border-[#2E3036] rounded-[3px] text-xs text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
                    />
                  </div>

                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => setMapFilterType('all')}
                      className={`px-2 py-1 text-[10px] font-medium rounded-[2px] border whitespace-nowrap cursor-pointer ${
                        mapFilterType === 'all'
                          ? 'bg-[#2E3138] border-[#4B5563] text-white'
                          : 'bg-[#101114] border-[#26282E] text-[#8B93A1] hover:text-white'
                      }`}
                    >
                      All
                    </button>
                    {OBJECT_TYPE_OPTIONS.filter((opt) => opt.id !== 'block').map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMapFilterType(opt.id)}
                        className={`px-2 py-1 text-[10px] font-medium rounded-[2px] border whitespace-nowrap cursor-pointer ${
                          mapFilterType === opt.id
                            ? 'bg-[#2E3138] border-[#4B5563] text-white'
                            : 'bg-[#101114] border-[#26282E] text-[#8B93A1] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                  {mapToolboxItems.length === 0 ? (
                    <div className="p-4 border border-[#26282E] bg-[#181A1F] rounded-[4px] text-center space-y-2 mt-2">
                      <p className="text-xs font-medium text-white">
                        No objects in {activeLayer?.name ?? 'this layer'}
                      </p>
                      <p className="text-[11px] text-[#8B93A1] leading-relaxed">
                        Place characters, decorations, or props on this layer to inspect them here.
                      </p>
                    </div>
                  ) : (
                    mapToolboxItems.map(({ placement, resolved, layerName }) => {
                      const isSelected = selectedPlacementId === placement.id;
                      const originText = !resolved.hasGlobal
                        ? 'Local'
                        : resolved.isOverridden
                        ? 'Modified'
                        : 'Global';
                      return (
                        <div
                          key={placement.id}
                          className={`rounded-[4px] border p-2 flex items-center justify-between gap-2 transition-colors ${
                            isSelected
                              ? 'bg-[#262932] border-white'
                              : 'bg-[#1A1C21] border-[#2C2F37] hover:border-[#4B5563]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => focusPlacementOnMap(placement)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="w-9 h-9 rounded-[3px] bg-[#121316] border border-[#262930] flex items-center justify-center shrink-0 p-1">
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
                                  className="w-4 h-4 text-[#8B93A1]"
                                />
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="text-xs font-medium text-white truncate">
                                {resolved.name}
                              </div>
                              <div className="text-[10px] text-[#8B93A1] truncate">
                                {layerName} · {originText}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => focusPlacementOnMap(placement)}
                              aria-label={`Inspect ${resolved.name}`}
                              title="Inspect on map"
                              className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#D1D5DB] hover:text-white hover:bg-[#2E3138] cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deletePlacementById(placement.id)}
                              aria-label={`Delete ${resolved.name} from map`}
                              title="Delete from map"
                              className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#8B93A1] hover:text-[#FCA5A5] hover:bg-[#2B1D1F] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="h-9 px-3 bg-[#16181D] border-b border-[#26282E] flex items-center justify-between shrink-0">
                  <span className="text-[11px] font-medium text-[#9CA3AF]">
                    Draw Order · Back to Front
                  </span>
                  <button
                    type="button"
                    onClick={handleAddLayer}
                    className="inline-flex items-center gap-1 h-6 px-2 bg-[#E5E7EB] hover:bg-white text-[#141517] text-[11px] font-semibold rounded-[2px] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add</span>
                  </button>
                </div>

                <ul className="flex-1 overflow-y-auto divide-y divide-[#22242A]">
                  {[...map.layers].reverse().map((layer, revIdx) => {
                    const actualIdx = map.layers.length - 1 - revIdx;
                    const isActive = layer.id === activeLayer?.id;
                    const isRenaming = renamingLayerId === layer.id;
                    const countOnLayer = map.placements.filter(
                      (p) => p.layerId === layer.id
                    ).length;

                    return (
                      <li
                        key={layer.id}
                        onClick={() => selectActiveLayer(layer.id)}
                        className={`p-3 space-y-2 cursor-pointer transition-colors ${
                          isActive ? 'bg-[#23262F]' : 'hover:bg-[#1A1C21]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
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
                                autoFocus
                                className="w-full h-6 px-1.5 bg-[#0F1013] border border-[#4B5563] rounded-[2px] text-xs text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => handleCommitLayerRename(layer.id)}
                                aria-label="Save depth name"
                                className="p-1 text-white cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span className="text-xs font-medium text-white truncate">
                                {layer.name}
                              </span>
                              <span className="text-[10px] font-mono tabular-nums text-[#8B93A1]">
                                ({countOnLayer})
                              </span>
                            </div>
                          )}

                          <div
                            className="flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleLayerLock(layer.id)}
                              aria-label={layer.locked ? `Unlock ${layer.name}` : `Lock ${layer.name}`}
                              title={layer.locked ? 'Unlock' : 'Lock'}
                              className={`p-1 cursor-pointer ${
                                layer.locked
                                  ? 'text-[#FCA5A5] hover:text-white'
                                  : 'text-[#8B93A1] hover:text-white'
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
                              onClick={() => handleDuplicateLayer(layer.id)}
                              aria-label={`Duplicate ${layer.name}`}
                              title="Duplicate"
                              className="p-1 text-[#8B93A1] hover:text-white cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingLayerId(layer.id);
                                setLayerRenameValue(layer.name);
                              }}
                              aria-label={`Rename ${layer.name}`}
                              title="Rename"
                              className="p-1 text-[#8B93A1] hover:text-white cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveLayer(actualIdx, 1)}
                              disabled={actualIdx >= map.layers.length - 1}
                              aria-label="Bring forward"
                              className="p-1 text-[#8B93A1] hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveLayer(actualIdx, -1)}
                              disabled={actualIdx <= 0}
                              aria-label="Send backward"
                              className="p-1 text-[#8B93A1] hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleLayerVisibility(layer.id)}
                              aria-label={layer.visible ? 'Hide' : 'Show'}
                              className="p-1 text-[#8B93A1] hover:text-white cursor-pointer"
                            >
                              {layer.visible ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                            {map.layers.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteLayer(layer.id)}
                                aria-label={`Delete ${layer.name}`}
                                className="p-1 text-[#8B93A1] hover:text-[#FCA5A5] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex items-center gap-2"
                        >
                          <span className="text-[10px] text-[#8B93A1]">Opacity</span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round(layer.opacity * 100)}
                            onChange={(e) =>
                              handleLayerOpacityChange(layer.id, Number(e.target.value) / 100)
                            }
                            aria-label={`${layer.name} opacity`}
                            className="flex-1 h-1 accent-[#E5E7EB] cursor-pointer"
                          />
                          <span className="w-8 text-right font-mono tabular-nums text-[10px] text-[#D1D5DB]">
                            {Math.round(layer.opacity * 100)}%
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </aside>
        )}

        {/* Main Map Viewport (Dark Workspace Surround + Clear Bounded Map Grid Board) */}
        <main
          ref={viewportRef}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          onPointerLeave={() => setHoverWorld(null)}
          onContextMenu={(e) => e.preventDefault()}
          className={`flex-1 relative overflow-hidden touch-none bg-[#090A0D] ${
            spacePressed || tool === 'pan'
              ? 'cursor-grab active:cursor-grabbing'
              : (tool === 'place' && activeObject) ||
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
            {/* Layers & Placed Objects */}
            {map.layers.map((layer) => {
              if (!layer.visible) return null;
              const layerPlacements = map.placements.filter((p) => p.layerId === layer.id);
              return (
                <div
                  key={layer.id}
                  style={{ opacity: layer.opacity }}
                  className="absolute inset-0"
                >
                  {layerPlacements.map((placement) => {
                    const resolved = resolvePlacementProps(
                      placement,
                      objectsById,
                      universalAssets
                    );
                    const isSelected = selectedPlacementId === placement.id;
                    const isMainAnchor = map.mainActorPlacementId === placement.id;
                    const isEditingColliders =
                      isSelected && (inspectorTab === 'colliders' || showColliders);
                    const canFreeResize =
                      isSelected &&
                      tool === 'select' &&
                      !layer.locked &&
                      !isEditingColliders &&
                      resolved.objectType !== 'block';
                    const handleSize = Math.max(7, Math.min(12, 9 / zoom));
                    const handleOffset = -handleSize / 2;

                    return (
                      <div
                        key={placement.id}
                        style={{
                          transform: `translate3d(${placement.x}px, ${placement.y}px, 0)`,
                          width: `${placement.width}px`,
                          height: `${placement.height}px`,
                        }}
                        className={`absolute top-0 left-0 flex items-center justify-center ${
                          isSelected
                            ? 'ring-2 ring-white bg-white/10'
                            : isMainAnchor
                            ? 'ring-1 ring-white/30'
                            : ''
                        }`}
                      >
                        {resolved.sprite ? (
                          <img
                            src={resolved.sprite.dataUrl}
                            alt={resolved.name}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-contain ${
                              textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                            }`}
                          />
                        ) : (
                          <div className="w-full h-full bg-[#24262C]/85 border border-[#4B5563] flex items-center justify-center">
                            <ObjectTypeGlyph
                              type={resolved.objectType}
                              className="w-4 h-4 text-[#D1D5DB]"
                            />
                          </div>
                        )}

                        {(showColliders || isEditingColliders) && (
                          <MapColliderOverlay
                            objectWidth={placement.width}
                            objectHeight={placement.height}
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
                            className="absolute -top-3 left-1/2 -translate-x-1/2 px-1 py-[1px] rounded-[2px] bg-[#141517]/75 border border-white/15 text-[#9CA3AF] text-[7px] font-medium tracking-wider uppercase leading-none pointer-events-none whitespace-nowrap"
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
                              className="pointer-events-auto absolute z-30 bg-white border border-[#141517] rounded-[1px] shadow-sm hover:scale-125 transition-transform"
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
                      fill="rgba(96, 165, 250, 0.18)"
                      stroke="#60A5FA"
                      strokeWidth={1.5 / zoom}
                    />
                    <line
                      x1={fx - arm}
                      y1={fy}
                      x2={fx + arm}
                      y2={fy}
                      stroke="#60A5FA"
                      strokeWidth={1.5 / zoom}
                    />
                    <line
                      x1={fx}
                      y1={fy - arm}
                      x2={fx}
                      y2={fy + arm}
                      stroke="#60A5FA"
                      strokeWidth={1.5 / zoom}
                    />
                  </g>
                );
              })()}
            </svg>

            {/* Hover Cell Preview */}
            {hoverSnap && (tool === 'place' || tool === 'erase') && (
              <div
                style={{
                  transform: `translate3d(${hoverSnap.x}px, ${hoverSnap.y}px, 0)`,
                  width: `${gridSize}px`,
                  height: `${gridSize}px`,
                  borderColor:
                    tool === 'erase' ? 'rgba(248,113,113,0.9)' : hoverHighlightStroke,
                  borderWidth: `${Math.max(1, 1.5 / zoom)}px`,
                }}
                className={`absolute top-0 left-0 z-20 flex items-center justify-center border ${
                  tool === 'erase' ? 'bg-red-500/15' : 'bg-white/5'
                }`}
              >
                {tool === 'place' && activeObject && (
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
                        className="w-4 h-4 text-white"
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Interactive Anchor / Static Camera Pick Prompt */}
          {(tool === 'anchor-main-actor' || tool === 'pick-camera-center') && !lockedNotice && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 bg-[#1B1C20]/95 border border-[#4B5563] rounded-[4px] text-xs font-medium text-[#E5E7EB] shadow-lg"
            >
              {tool === 'anchor-main-actor' ? (
                <>
                  <span className="px-1.5 py-[1px] rounded-[2px] bg-[#2A2D36] border border-[#3B3F4C] text-[#D1D5DB] text-[9px] font-semibold tracking-wider uppercase leading-none shrink-0">
                    MAIN
                  </span>
                  <span>Click any object on the map to anchor the Main Actor</span>
                </>
              ) : (
                <>
                  <Crosshair className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" aria-hidden="true" />
                  <span>Click anywhere on the map to set the Static Camera center</span>
                </>
              )}
              <button
                type="button"
                onClick={() => setTool('select')}
                className="ml-1 px-1.5 py-0.5 rounded-[2px] bg-[#2E313A] hover:bg-[#3A3E4A] text-[10px] text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Locked Layer Notice */}
          {lockedNotice && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3 py-1.5 bg-[#2A1B1D]/95 border border-[#7F1D1D] rounded-[4px] text-xs font-medium text-[#FCA5A5] pointer-events-none">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{lockedNotice}</span>
            </div>
          )}

          {/* Bottom-Center Map Tools Dock */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1 bg-[#1B1C20]/95 border border-[#32343A] rounded-[4px]"
          >
            <button
              type="button"
              onClick={() => setTool('select')}
              title="Select & Move"
              aria-label="Select and move"
              className={`w-9 h-9 flex items-center justify-center rounded-[3px] transition-colors cursor-pointer ${
                tool === 'select'
                  ? 'bg-[#E5E7EB] text-[#141517]'
                  : 'text-[#D1D5DB] hover:text-white hover:bg-[#2A2D34]'
              }`}
            >
              <MousePointer2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (!selectedObjectId && universalAssets.some((a) => a.kind === 'object')) {
                  const first = universalAssets.find((a) => a.kind === 'object');
                  if (first) setSelectedObjectId(first.id);
                }
                setTool('place');
                if (!showToolbox) setShowToolbox(true);
              }}
              title={activeObject ? `Place ${activeObject.name}` : 'Place Object'}
              aria-label="Place object"
              className={`h-9 px-2.5 flex items-center gap-1.5 rounded-[3px] transition-colors cursor-pointer ${
                tool === 'place'
                  ? 'bg-[#E5E7EB] text-[#141517]'
                  : 'text-[#D1D5DB] hover:text-white hover:bg-[#2A2D34]'
              }`}
            >
              <Stamp className="w-4 h-4 shrink-0" />
              {activeObject && (
                <span className="text-[11px] font-medium max-w-[84px] truncate hidden sm:inline">
                  {activeObject.name}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setTool('erase')}
              title="Erase on active layer"
              aria-label="Erase"
              className={`w-9 h-9 flex items-center justify-center rounded-[3px] transition-colors cursor-pointer ${
                tool === 'erase'
                  ? 'bg-[#E5E7EB] text-[#141517]'
                  : 'text-[#D1D5DB] hover:text-white hover:bg-[#2A2D34]'
              }`}
            >
              <Eraser className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setTool('pan')}
              title="Pan View (or hold Space)"
              aria-label="Pan view"
              className={`w-9 h-9 flex items-center justify-center rounded-[3px] transition-colors cursor-pointer ${
                tool === 'pan'
                  ? 'bg-[#E5E7EB] text-[#141517]'
                  : 'text-[#D1D5DB] hover:text-white hover:bg-[#2A2D34]'
              }`}
            >
              <Hand className="w-4 h-4" />
            </button>

            <div className="w-px h-6 bg-[#32343A] mx-0.5" aria-hidden="true" />

            <div
              className="flex items-center bg-[#101114] border border-[#2C2F37] rounded-[3px] p-0.5"
              title="Movement mode for non-blocks (Grid auto-snaps, Free moves & resizes freely)"
            >
              <button
                type="button"
                onClick={() => setSnapToGrid(true)}
                className={`inline-flex items-center gap-1 h-7 px-2 rounded-[2px] text-[11px] font-medium transition-colors cursor-pointer ${
                  snapToGrid
                    ? 'bg-[#E5E7EB] text-[#141517] font-semibold'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <Magnet className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Grid</span>
              </button>
              <button
                type="button"
                onClick={() => setSnapToGrid(false)}
                className={`inline-flex items-center gap-1 h-7 px-2 rounded-[2px] text-[11px] font-medium transition-colors cursor-pointer ${
                  !snapToGrid
                    ? 'bg-[#E5E7EB] text-[#141517] font-semibold'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                <Move className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Free</span>
              </button>
            </div>

            <div className="w-px h-6 bg-[#32343A] mx-0.5" aria-hidden="true" />

            <button
              type="button"
              onClick={handleUndo}
              disabled={historyIndex <= 0}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="w-9 h-9 flex items-center justify-center rounded-[3px] text-[#D1D5DB] hover:text-white hover:bg-[#2A2D34] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Undo2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleRedo}
              disabled={historyIndex >= historyRef.current.length - 1}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="w-9 h-9 flex items-center justify-center rounded-[3px] text-[#D1D5DB] hover:text-white hover:bg-[#2A2D34] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>

          {/* Top-Right Compact Zoom Controls */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="flex absolute top-3 right-3 z-20 items-center gap-0.5 px-1.5 py-1 bg-[#1B1C20]/90 border border-[#32343A] rounded-[4px] text-[11px] font-mono tabular-nums text-[#D1D5DB]"
          >
            {hoverSnap && (
              <>
                <span className="hidden xl:inline px-1.5 text-[10px] text-[#9CA3AF]">
                  {hoverSnap.col + 1},{hoverSnap.row + 1}
                </span>
                <div className="hidden xl:block w-px h-4 bg-[#32343A] mx-0.5" aria-hidden="true" />
              </>
            )}
            <button
              type="button"
              onClick={() => handleZoomStep(-1)}
              aria-label="Zoom out"
              className="w-7 h-7 sm:w-6 sm:h-6 flex items-center justify-center rounded-[2px] hover:bg-[#2A2D34] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => centerBoardInView()}
              title="Reset zoom to fit map (0)"
              className="px-1.5 h-7 sm:h-6 rounded-[2px] hover:bg-[#2A2D34] cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => handleZoomStep(1)}
              aria-label="Zoom in"
              className="w-7 h-7 sm:w-6 sm:h-6 flex items-center justify-center rounded-[2px] hover:bg-[#2A2D34] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => centerBoardInView()}
              title="Center map"
              aria-label="Center map"
              className="w-7 h-7 sm:w-6 sm:h-6 flex items-center justify-center rounded-[2px] hover:bg-[#2A2D34] text-white cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
            </button>
          </div>
        </main>

        {/* Contextual Right Inspector (only visible when an object on the map is selected) */}
        {selectedPlacement && (() => {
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
            <aside
              className="absolute inset-y-0 right-0 z-30 lg:static lg:z-20 w-72 sm:w-80 bg-[#141518] border-l border-[#22252D] flex flex-col shrink-0 shadow-2xl lg:shadow-none min-h-0"
              aria-label="Object Inspector"
            >
              <PlacementInspectorPanel
                mode="instance"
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
                  resolved.characterConfig ?? normalizeCharacterConfig(undefined)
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
                animations={resolved.animations}
                onChangeAnimations={(nextAnims) =>
                  updateSelectedPlacementFields({ animations: nextAnims })
                }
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
            </aside>
          );
        })()}
      </div>

      <ObjectMapEditor
        isOpen={objectModalState.open}
        initialType={objectModalState.initialType}
        editingObject={objectModalState.editingObject}
        allAssets={universalAssets}
        textureFilter={textureFilter}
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
          if (savedObj.objectType) setToolboxTab(savedObj.objectType);
          setToolboxScope('global');
          setSelectedObjectId(savedObj.id);
          setTool('place');
          setShowToolbox(true);
        }}
      />
    </div>
  );
}
