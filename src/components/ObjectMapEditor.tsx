import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Grid3X3,
  LocateFixed,
  Trash2,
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
  GameTeam,
  GameVariable,
  GameVariableTable,
  TextureFilter,
} from '../types/project';
import { normalizeObjectAnimations } from '../utils/animations';
import { hexToRgba } from '../utils/color';
import { normalizeComponents } from '../utils/components';
import {
  getDefaultCharacterConfig,
  getDefaultCollisionBox,
  getObjectTypeMeta,
  normalizeCharacterConfig,
  normalizeChildObjects,
  normalizeCollisionBox,
  normalizeHitboxes,
  normalizeLocalAttributes,
} from '../utils/objects';
import { normalizeObjectScripts } from '../utils/scripts';
import { type ActiveColliderTarget, MapColliderOverlay } from './MapColliderOverlay';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';
import { type InspectorTab, PlacementInspectorPanel } from './PlacementInspectorPanel';
import { UnsavedChangesModal } from './UnsavedChangesModal';

interface ObjectMapEditorProps {
  isOpen: boolean;
  initialType: ObjectAssetType;
  editingObject: UniversalAsset | null;
  allAssets: UniversalAsset[];
  textureFilter?: TextureFilter;
  customComponents?: CustomComponentDefinition[];
  onSaveCustomComponent?: (def: CustomComponentDefinition) => void;
  variables?: GameVariable[];
  variableTables?: GameVariableTable[];
  teams?: GameTeam[];
  mapNames?: string[];
  uiElementNames?: string[];
  onCreateTeam?: (team: GameTeam) => void;
  onClose: () => void;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onDeleteAsset?: (assetId: string) => Promise<void> | void;
  onSavedObject?: (savedObject: UniversalAsset) => void;
}

const PREVIEW_GRID_SIZE = 48;
const PREVIEW_COLS = 9;
const PREVIEW_ROWS = 9;
const BOARD_W = PREVIEW_COLS * PREVIEW_GRID_SIZE;
const BOARD_H = PREVIEW_ROWS * PREVIEW_GRID_SIZE;

const PREVIEW_BG_SWATCHES = ['#0A0B0D', '#1E293B', '#64748B', '#E5E7EB'];

function isLightBg(hex: string): boolean {
  const [r, g, b] = hexToRgba(hex, 100);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.52;
}

export function ObjectMapEditor({
  isOpen,
  initialType,
  editingObject,
  allAssets,
  textureFilter = 'nearest',
  customComponents = [],
  onSaveCustomComponent,
  variables = [],
  variableTables = [],
  teams = [],
  mapNames = [],
  uiElementNames = [],
  onCreateTeam,
  onClose,
  onSaveAsset,
  onDeleteAsset,
  onSavedObject,
}: ObjectMapEditorProps) {
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('general');
  const [activeCollider, setActiveCollider] = useState<ActiveColliderTarget>({ kind: 'collision' });

  const [objectType, setObjectType] = useState<ObjectAssetType>(initialType);
  const [name, setName] = useState('');
  const [spriteAssetId, setSpriteAssetId] = useState<string | undefined>(undefined);
  const [description, setDescription] = useState('');
  const [tintColor, setTintColor] = useState('#FFFFFF');
  const [opacity, setOpacity] = useState(100);
  const [textureFit, setTextureFit] = useState<TextureFitMode>('stretch');
  const [team, setTeam] = useState<ObjectTeam>('');
  const [enabled, setEnabled] = useState(true);
  const [blockBullets, setBlockBullets] = useState(true);
  const [childObjects, setChildObjects] = useState<ChildObjectAttachment[]>([]);
  const [components, setComponents] = useState<ObjectComponentInstance[]>([]);
  const [characterConfig, setCharacterConfig] = useState<CharacterConfig>(() =>
    getDefaultCharacterConfig(initialType)
  );
  const [collisionBox, setCollisionBox] = useState<CollisionBoxConfig>(() =>
    getDefaultCollisionBox(initialType)
  );
  const [hitboxes, setHitboxes] = useState<HitboxConfig[]>([]);
  const [scripts, setScripts] = useState<ObjectScript[]>([]);
  const [localAttributes, setLocalAttributes] = useState<ObjectLocalAttribute[]>([]);
  const [animations, setAnimations] = useState<ObjectAnimationsConfig>({});
  const [error, setError] = useState('');
  const [baselineJson, setBaselineJson] = useState('');
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);

  // Map preview studio state
  const [showGrid, setShowGrid] = useState(true);
  const [previewBg, setPreviewBg] = useState('#0F1218');
  const [previewScale, setPreviewScale] = useState(2);
  const [objPos, setObjPos] = useState({
    x: Math.round((BOARD_W - PREVIEW_GRID_SIZE * 2) / 2),
    y: Math.round((BOARD_H - PREVIEW_GRID_SIZE * 2) / 2),
  });
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [zoom, setZoom] = useState(1.25);

  const viewportRef = useRef<HTMLDivElement>(null);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  panRef.current = pan;
  zoomRef.current = zoom;

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    anchorWorldX: number;
    anchorWorldY: number;
  } | null>(null);
  const dragModeRef = useRef<{
    kind: 'none' | 'pan' | 'obj' | 'pinch';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  }>({ kind: 'none', startClientX: 0, startClientY: 0, origX: 0, origY: 0 });

  const centerPreviewBoard = useCallback(() => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const fit = Math.min(
      1.6,
      Math.max(0.5, Math.min((rect.width - 72) / BOARD_W, (rect.height - 72) / BOARD_H))
    );
    const nextZoom = Math.round(fit * 20) / 20;
    setZoom(nextZoom);
    setPan({
      x: Math.round((rect.width - BOARD_W * nextZoom) / 2),
      y: Math.round((rect.height - BOARD_H * nextZoom) / 2),
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const type = editingObject?.objectType ?? initialType;
    const initName = editingObject?.name ?? getObjectTypeMeta(type).defaultName;
    const initSprite = editingObject?.spriteAssetId;
    const initDesc = editingObject?.description ?? '';
    const initTint = editingObject?.tintColor ?? '#FFFFFF';
    const initOpacity =
      typeof editingObject?.opacity === 'number' && Number.isFinite(editingObject.opacity)
        ? editingObject.opacity
        : 100;
    const initFit = editingObject?.textureFit ?? 'stretch';
    const initTeam = type === 'decoration' ? '' : editingObject?.team ?? '';
    const initEnabled = editingObject?.enabled !== false;
    const initBlockBullets =
      typeof editingObject?.blockBullets === 'boolean'
        ? editingObject.blockBullets
        : type === 'block';
    const initChildren = normalizeChildObjects(editingObject?.childObjects);
    const initComps = normalizeComponents(editingObject?.components);
    const initChar = normalizeCharacterConfig(editingObject?.characterConfig, type);
    const initBox = normalizeCollisionBox(editingObject?.collisionBox, type);
    const initHitboxes = type === 'decoration' ? [] : normalizeHitboxes(editingObject?.hitboxes);
    const initScripts = normalizeObjectScripts(editingObject?.scripts);
    const initLocalAttrs = normalizeLocalAttributes(editingObject?.localAttributes);
    const initAnims = normalizeObjectAnimations(editingObject?.animations, type);

    setInspectorTab('general');
    setActiveCollider({ kind: 'collision' });
    setObjectType(type);
    setName(initName);
    setSpriteAssetId(initSprite);
    setDescription(initDesc);
    setTintColor(initTint);
    setOpacity(initOpacity);
    setTextureFit(initFit);
    setTeam(initTeam);
    setEnabled(initEnabled);
    setBlockBullets(initBlockBullets);
    setChildObjects(initChildren);
    setComponents(initComps);
    setCharacterConfig(initChar);
    setCollisionBox(initBox);
    setHitboxes(initHitboxes);
    setScripts(initScripts);
    setLocalAttributes(initLocalAttrs);
    setAnimations(initAnims);
    setError('');
    setShowUnsavedPrompt(false);
    setBaselineJson(
      JSON.stringify({
        objectType: type,
        name: initName,
        spriteAssetId: initSprite,
        description: initDesc,
        tintColor: initTint,
        opacity: initOpacity,
        textureFit: initFit,
        team: initTeam,
        enabled: initEnabled,
        blockBullets: initBlockBullets,
        childObjects: initChildren,
        components: initComps,
        characterConfig: initChar,
        collisionBox: initBox,
        hitboxes: initHitboxes,
        scripts: initScripts,
        localAttributes: initLocalAttrs,
        animations: initAnims,
      })
    );
    setPreviewScale(2);
    const sz = PREVIEW_GRID_SIZE * 2;
    setObjPos({
      x: Math.round((BOARD_W - sz) / 2),
      y: Math.round((BOARD_H - sz) / 2),
    });
    const timer = window.setTimeout(() => centerPreviewBoard(), 20);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialType, editingObject, centerPreviewBoard]);

  const hasUnsavedChanges = useMemo(() => {
    if (!isOpen || !baselineJson) return false;
    return (
      JSON.stringify({
        objectType,
        name,
        spriteAssetId,
        description,
        tintColor,
        opacity,
        textureFit,
        team,
        enabled,
        blockBullets,
        childObjects,
        components,
        characterConfig,
        collisionBox,
        hitboxes,
        scripts,
        localAttributes,
        animations,
      }) !== baselineJson
    );
  }, [
    isOpen,
    baselineJson,
    objectType,
    name,
    spriteAssetId,
    description,
    tintColor,
    opacity,
    textureFit,
    team,
    enabled,
    blockBullets,
    childObjects,
    components,
    characterConfig,
    collisionBox,
    hitboxes,
    scripts,
    localAttributes,
    animations,
  ]);

  // Non-passive wheel zoom listener so Ctrl+Scroll / trackpad pinch zooms map instead of browser page
  useEffect(() => {
    const el = viewportRef.current;
    if (!el || !isOpen) return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (Math.abs(e.deltaY) === 0 && !e.ctrlKey && !e.metaKey) return;
      const rect = el.getBoundingClientRect();
      const curZoom = zoomRef.current;
      const curPan = panRef.current;
      const intensity = e.ctrlKey || e.metaKey ? 0.012 : 0.0045;
      const factor = Math.exp(-e.deltaY * intensity);
      const nextZoom = Math.max(0.2, Math.min(12, Number((curZoom * factor).toFixed(3))));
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
  }, [isOpen]);

  const assignedDrawing = useMemo(() => {
    if (!spriteAssetId) return undefined;
    return allAssets.find((a) => a.id === spriteAssetId && a.kind === 'image');
  }, [allAssets, spriteAssetId]);

  if (!isOpen) return null;

  const objSize = PREVIEW_GRID_SIZE * previewScale;
  const meta = getObjectTypeMeta(objectType);
  const brightBg = isLightBg(previewBg);
  const gridStroke = brightBg ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.12)';
  const borderStroke = brightBg ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.28)';

  const handleTypeChange = (nextType: ObjectAssetType) => {
    if (editingObject) return;
    const currentDefault = getObjectTypeMeta(objectType).defaultName;
    if (name.trim() === '' || name.trim() === currentDefault) {
      setName(getObjectTypeMeta(nextType).defaultName);
    }
    setObjectType(nextType);
    if (nextType === 'decoration') {
      setTeam('');
      setHitboxes([]);
      setInspectorTab('general');
    } else if (nextType === 'prop' || nextType === 'character') {
      setCharacterConfig((prev) => ({
        ...prev,
        controlMode: nextType === 'prop' ? 'none' : 'player',
      }));
    }
    setCollisionBox((prev) => ({
      ...prev,
      enabled: nextType !== 'decoration',
    }));
  };

  const handleSaveObject = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setInspectorTab('general');
      setError('Name is required.');
      return;
    }
    const lockedType = editingObject?.objectType ?? objectType;
    const now = new Date().toISOString();
    const saved: UniversalAsset = {
      id: editingObject?.id ?? `obj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'object',
      name: trimmed,
      dataUrl: '',
      objectType: lockedType,
      spriteAssetId,
      description,
      tintColor,
      opacity,
      textureFit,
      team: lockedType === 'decoration' ? '' : team,
      enabled,
      blockBullets: lockedType === 'block' ? blockBullets : undefined,
      childObjects: normalizeChildObjects(childObjects),
      components: normalizeComponents(components),
      characterConfig:
        lockedType === 'character' || lockedType === 'prop'
          ? normalizeCharacterConfig(characterConfig, lockedType)
          : undefined,
      collisionBox: normalizeCollisionBox(collisionBox, lockedType),
      hitboxes: lockedType === 'decoration' ? [] : normalizeHitboxes(hitboxes),
      scripts: normalizeObjectScripts(scripts),
      localAttributes: normalizeLocalAttributes(localAttributes),
      animations: normalizeObjectAnimations(animations, lockedType),
      createdAt: editingObject?.createdAt ?? now,
      updatedAt: now,
    };
    await onSaveAsset(saved);
    onSavedObject?.(saved);
    onClose();
  };

  const handleScaleChange = (scale: number) => {
    setPreviewScale(scale);
    const nextSz = PREVIEW_GRID_SIZE * scale;
    setObjPos({
      x: Math.round((BOARD_W - nextSz) / 2),
      y: Math.round((BOARD_H - nextSz) / 2),
    });
  };

  const handleZoomStep = (dir: 1 | -1) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    const factor = dir === 1 ? 1.35 : 0.74;
    const nextZoom = Math.max(0.2, Math.min(12, Number((zoom * factor).toFixed(2))));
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
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = viewportRef.current?.getBoundingClientRect();
      if (rect) {
        pinchRef.current = {
          startDist: dist,
          startZoom: zoom,
          anchorWorldX: (midX - rect.left - pan.x) / zoom,
          anchorWorldY: (midY - rect.top - pan.y) / zoom,
        };
      }
      dragModeRef.current = { kind: 'pinch', startClientX: midX, startClientY: midY, origX: pan.x, origY: pan.y };
      return;
    }

    if (e.button === 1 || e.button === 2 || e.button === 0) {
      if (e.button !== 0) e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragModeRef.current = {
        kind: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
    }
  };

  const handleObjectPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    viewportRef.current?.setPointerCapture(e.pointerId);
    dragModeRef.current = {
      kind: 'obj',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: objPos.x,
      origY: objPos.y,
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    const drag = dragModeRef.current;
    if (drag.kind === 'pinch' && activePointersRef.current.size >= 2 && pinchRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = viewportRef.current?.getBoundingClientRect();
      if (rect) {
        const nextZoom = Math.max(
          0.2,
          Math.min(12, Number((pinchRef.current.startZoom * (dist / pinchRef.current.startDist)).toFixed(3)))
        );
        setZoom(nextZoom);
        setPan({
          x: Math.round(midX - rect.left - pinchRef.current.anchorWorldX * nextZoom),
          y: Math.round(midY - rect.top - pinchRef.current.anchorWorldY * nextZoom),
        });
      }
      return;
    }

    if (drag.kind === 'pan') {
      setPan({
        x: Math.round(drag.origX + (e.clientX - drag.startClientX)),
        y: Math.round(drag.origY + (e.clientY - drag.startClientY)),
      });
      return;
    }

    if (drag.kind === 'obj') {
      const dx = (e.clientX - drag.startClientX) / zoom;
      const dy = (e.clientY - drag.startClientY) / zoom;
      setObjPos({
        x: Math.max(-objSize / 2, Math.min(BOARD_W - objSize / 2, Math.round(drag.origX + dx))),
        y: Math.max(-objSize / 2, Math.min(BOARD_H - objSize / 2, Math.round(drag.origY + dy))),
      });
    }
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    dragModeRef.current = { kind: 'none', startClientX: 0, startClientY: 0, origX: 0, origY: 0 };
  };

  const colliderInteractive = objectType !== 'decoration';

  return (
    <div
      className="fixed inset-0 z-[65] bg-[#0B0D12] text-[#E4E6F0] flex flex-col gap-2 p-2 select-none overflow-hidden"
      aria-label={editingObject ? `Edit global ${meta.label}` : `Create global ${meta.label}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top Bar */}
      <header className="h-13 px-3.5 bg-[#171A23] ring-1 ring-white/8 rounded-[20px] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (hasUnsavedChanges) setShowUnsavedPrompt(true);
              else onClose();
            }}
            className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <ObjectTypeGlyph type={objectType} className="w-4 h-4 text-[#A8C7FA] shrink-0" />
            <span className="font-display text-sm font-semibold text-[#E4E6F0] truncate">
              {editingObject ? `Global ${meta.label}: ${name || meta.label}` : `New Global ${meta.label}`}
            </span>
            {hasUnsavedChanges && (
              <span
                title="Unsaved changes"
                className="w-2 h-2 rounded-full bg-[#FBBF24] shrink-0"
              />
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 overflow-x-auto">
          {/* Preview Scale */}
          <div className="hidden sm:flex items-center bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5">
            {[1, 2, 3].map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => handleScaleChange(scale)}
                className={`m3-motion h-6 px-2.5 text-[11px] font-mono rounded-full cursor-pointer ${
                  previewScale === scale
                    ? 'bg-[#244075] text-[#D6E3FF] font-semibold'
                    : 'text-[#9CA4BA] hover:text-white'
                }`}
              >
                {scale}×
              </button>
            ))}
          </div>

          {/* Bg Swatches */}
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 bg-[#11131A] ring-1 ring-white/8 rounded-full">
            {PREVIEW_BG_SWATCHES.map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => setPreviewBg(sw)}
                aria-label={`Set preview map background ${sw}`}
                style={{ backgroundColor: sw }}
                className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                  previewBg === sw
                    ? 'ring-2 ring-[#A8C7FA] ring-offset-2 ring-offset-[#11131A] scale-110'
                    : 'ring-1 ring-white/25 hover:scale-105'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            className={`m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium cursor-pointer ${
              showGrid
                ? 'bg-[#244075] text-[#D6E3FF]'
                : 'bg-[#262B3A] hover:bg-[#303749] text-[#9CA4BA] hover:text-white'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Grid</span>
          </button>

          {editingObject && onDeleteAsset && (
            <button
              type="button"
              onClick={async () => {
                await onDeleteAsset(editingObject.id);
                onClose();
              }}
              className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#5C1E24] hover:bg-[#70262D] text-xs font-medium text-[#FFDAD6] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveObject}
            className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-4 rounded-full bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold cursor-pointer shadow-sm"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{editingObject ? 'Save Global' : `Create ${meta.label}`}</span>
          </button>
        </div>
      </header>

      {error && (
        <div className="px-4 py-2 rounded-2xl bg-[#5C1E24] text-xs text-[#FFDAD6] shrink-0">
          {error}
        </div>
      )}

      {/* Map Studio + Inline Inspector */}
      <div className="flex-1 flex flex-col lg:flex-row gap-2 min-h-0 overflow-hidden">
        {/* Object Map Preview Canvas */}
        <main
          ref={viewportRef}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          className="flex-1 relative overflow-hidden touch-none bg-[#090B10] rounded-[22px] ring-1 ring-white/8 cursor-grab active:cursor-grabbing"
        >
          <div
            className="absolute top-0 left-0 pointer-events-none"
            style={{
              width: `${BOARD_W}px`,
              height: `${BOARD_H}px`,
              backgroundColor: previewBg,
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: '0 0',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            }}
          >
            {/* Object Instance Placed on Studio Map */}
            <div
              onPointerDown={handleObjectPointerDown}
              style={{
                transform: `translate3d(${objPos.x}px, ${objPos.y}px, 0)`,
                width: `${objSize}px`,
                height: `${objSize}px`,
                opacity: enabled ? opacity / 100 : (opacity / 100) * 0.35,
              }}
              className="pointer-events-auto absolute top-0 left-0 flex items-center justify-center ring-1 ring-[#A8C7FA]/60 cursor-move"
            >
              {assignedDrawing ? (
                textureFit === 'tile' ? (
                  <div
                    style={{
                      backgroundImage: `url(${assignedDrawing.dataUrl})`,
                      backgroundRepeat: 'repeat',
                      backgroundSize: `${Math.max(16, Math.round(objSize / 2))}px ${Math.max(16, Math.round(objSize / 2))}px`,
                    }}
                    className={`w-full h-full pointer-events-none ${
                      textureFilter === 'nearest' && assignedDrawing.canvasType !== 'smooth'
                        ? '[image-rendering:pixelated]'
                        : ''
                    }`}
                  />
                ) : (
                  <img
                    src={assignedDrawing.dataUrl}
                    alt={name || meta.label}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full pointer-events-none ${
                      textureFit === 'cover' ? 'object-cover' : 'object-fill'
                    } ${
                      textureFilter === 'nearest' && assignedDrawing.canvasType !== 'smooth'
                        ? '[image-rendering:pixelated]'
                        : ''
                    }`}
                  />
                )
              ) : (
                <div className="w-full h-full bg-[#1E222E]/85 ring-1 ring-white/15 flex items-center justify-center pointer-events-none">
                  <ObjectTypeGlyph type={objectType} className="w-6 h-6 text-black" />
                </div>
              )}
              {tintColor && tintColor.toUpperCase() !== '#FFFFFF' && (
                <div
                  style={{ backgroundColor: tintColor, mixBlendMode: 'multiply' }}
                  className="absolute inset-0 pointer-events-none opacity-65"
                />
              )}

              {colliderInteractive && (
                <MapColliderOverlay
                  objectWidth={objSize}
                  objectHeight={objSize}
                  objectType={objectType}
                  zoom={zoom}
                  interactive={true}
                  collisionBox={collisionBox}
                  hitboxes={hitboxes}
                  activeCollider={activeCollider}
                  onSelectCollider={(target) => {
                    setActiveCollider(target);
                    setInspectorTab('colliders');
                  }}
                  onChangeCollisionBox={setCollisionBox}
                  onChangeHitboxes={setHitboxes}
                />
              )}
            </div>

            {/* Grid Overlay */}
            <svg
              className="absolute inset-0 w-full h-full pointer-events-none z-10"
              viewBox={`0 0 ${BOARD_W} ${BOARD_H}`}
              aria-hidden="true"
            >
              {showGrid && (
                <>
                  <defs>
                    <pattern
                      id="obj-studio-grid"
                      width={PREVIEW_GRID_SIZE}
                      height={PREVIEW_GRID_SIZE}
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d={`M ${PREVIEW_GRID_SIZE} 0 L 0 0 0 ${PREVIEW_GRID_SIZE}`}
                        fill="none"
                        stroke={gridStroke}
                        strokeWidth={1 / zoom}
                      />
                    </pattern>
                  </defs>
                  <rect width={BOARD_W} height={BOARD_H} fill="url(#obj-studio-grid)" />
                </>
              )}
              <rect
                x={0}
                y={0}
                width={BOARD_W}
                height={BOARD_H}
                fill="none"
                stroke={borderStroke}
                strokeWidth={1.5 / zoom}
              />
            </svg>
          </div>

          {/* Studio Hint */}
          <div className="absolute top-3 left-3 z-20 px-3.5 py-1.5 bg-[#232836]/90 backdrop-blur-md ring-1 ring-white/10 rounded-full text-[11px] text-[#C4C9DB] pointer-events-none shadow-lg">
            {objectType === 'decoration'
              ? 'Global Object Map · Decorations are visual/interactable (no collisions or team) · Scroll or pinch to zoom'
              : 'Global Object Map · Drag Collision Box or Hitboxes directly on object · Scroll or pinch to zoom'}
          </div>

          {/* Bottom-Right Zoom Controls */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-3 right-3 z-20 flex items-center gap-0.5 px-2 py-1 bg-[#232836]/90 backdrop-blur-md ring-1 ring-white/10 rounded-full text-[11px] font-mono tabular-nums text-[#DAE2F9] shadow-xl"
          >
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
              onClick={centerPreviewBoard}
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
              onClick={centerPreviewBoard}
              aria-label="Center preview"
              title="Center preview"
              className="w-7 h-7 flex items-center justify-center rounded-full hover:bg-white/10 text-[#A8C7FA] cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
            </button>
          </div>
        </main>

        {/* Right Inline Inspector Toolbar */}
        <aside
          className="w-full lg:w-[348px] xl:w-[368px] h-72 lg:h-auto shrink-0 bg-[#171A23] ring-1 ring-white/8 rounded-[22px] flex flex-col min-h-0 overflow-hidden"
          aria-label="Global Object Inspector"
        >
          <PlacementInspectorPanel
            mode="global"
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            activeCollider={activeCollider}
            onChangeActiveCollider={setActiveCollider}
            objectType={objectType}
            canChangeType={!editingObject}
            onChangeType={handleTypeChange}
            name={name}
            onChangeName={(val) => {
              setName(val);
              if (error) setError('');
            }}
            spriteAssetId={spriteAssetId}
            onChangeSpriteAssetId={(nextId, autoCb) => {
              setSpriteAssetId(nextId);
              if (autoCb) {
                setCollisionBox(autoCb);
              }
            }}
            characterConfig={characterConfig}
            onChangeCharacterConfig={setCharacterConfig}
            collisionBox={collisionBox}
            onChangeCollisionBox={setCollisionBox}
            hitboxes={hitboxes}
            onChangeHitboxes={setHitboxes}
            scripts={scripts}
            onChangeScripts={setScripts}
            localAttributes={localAttributes}
            onChangeLocalAttributes={setLocalAttributes}
            animations={animations}
            onChangeAnimations={setAnimations}
            description={description}
            onChangeDescription={setDescription}
            tintColor={tintColor}
            onChangeTintColor={setTintColor}
            opacity={opacity}
            onChangeOpacity={setOpacity}
            textureFit={textureFit}
            onChangeTextureFit={setTextureFit}
            team={team}
            onChangeTeam={setTeam}
            teams={teams}
            onCreateTeam={onCreateTeam}
            enabled={enabled}
            onChangeEnabled={setEnabled}
            blockBullets={blockBullets}
            onChangeBlockBullets={setBlockBullets}
            childObjects={childObjects}
            onChangeChildObjects={setChildObjects}
            components={components}
            onChangeComponents={setComponents}
            customComponents={customComponents}
            onSaveCustomComponent={onSaveCustomComponent}
            variables={variables}
            variableTables={variableTables}
            mapNames={mapNames}
            uiElementNames={uiElementNames}
            allAssets={allAssets}
            textureFilter={textureFilter}
            onSaveAsset={onSaveAsset}
          />
        </aside>
      </div>

      <UnsavedChangesModal
        isOpen={showUnsavedPrompt}
        targetLabel={`object "${name || meta.label}"`}
        saveLabel="Save & exit"
        discardLabel="Exit without saving"
        onSaveAndExit={() => {
          setShowUnsavedPrompt(false);
          void handleSaveObject();
        }}
        onDiscard={() => {
          setShowUnsavedPrompt(false);
          onClose();
        }}
        onCancel={() => setShowUnsavedPrompt(false)}
      />
    </div>
  );
}
