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
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectAssetType,
  ObjectScript,
  UniversalAsset,
} from '../types/asset';
import type { TextureFilter } from '../types/project';
import { normalizeObjectAnimations } from '../utils/animations';
import { hexToRgba } from '../utils/color';
import {
  DEFAULT_CHARACTER_CONFIG,
  getDefaultCollisionBox,
  getObjectTypeMeta,
  normalizeCharacterConfig,
  normalizeCollisionBox,
  normalizeHitboxes,
} from '../utils/objects';
import { normalizeObjectScripts } from '../utils/scripts';
import { type ActiveColliderTarget, MapColliderOverlay } from './MapColliderOverlay';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';
import { type InspectorTab, PlacementInspectorPanel } from './PlacementInspectorPanel';

interface ObjectMapEditorProps {
  isOpen: boolean;
  initialType: ObjectAssetType;
  editingObject: UniversalAsset | null;
  allAssets: UniversalAsset[];
  textureFilter?: TextureFilter;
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
  const [characterConfig, setCharacterConfig] = useState<CharacterConfig>(DEFAULT_CHARACTER_CONFIG);
  const [collisionBox, setCollisionBox] = useState<CollisionBoxConfig>(() =>
    getDefaultCollisionBox(initialType)
  );
  const [hitboxes, setHitboxes] = useState<HitboxConfig[]>([]);
  const [scripts, setScripts] = useState<ObjectScript[]>([]);
  const [animations, setAnimations] = useState<ObjectAnimationsConfig>({});
  const [error, setError] = useState('');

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
    setInspectorTab('general');
    setActiveCollider({ kind: 'collision' });
    setObjectType(type);
    setName(editingObject?.name ?? getObjectTypeMeta(type).defaultName);
    setSpriteAssetId(editingObject?.spriteAssetId);
    setCharacterConfig(normalizeCharacterConfig(editingObject?.characterConfig));
    setCollisionBox(normalizeCollisionBox(editingObject?.collisionBox, type));
    setHitboxes(normalizeHitboxes(editingObject?.hitboxes));
    setScripts(normalizeObjectScripts(editingObject?.scripts));
    setAnimations(normalizeObjectAnimations(editingObject?.animations, type));
    setError('');
    setPreviewScale(2);
    const sz = PREVIEW_GRID_SIZE * 2;
    setObjPos({
      x: Math.round((BOARD_W - sz) / 2),
      y: Math.round((BOARD_H - sz) / 2),
    });
    const timer = window.setTimeout(() => centerPreviewBoard(), 20);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialType, editingObject, centerPreviewBoard]);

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
    setCollisionBox((prev) => ({
      ...prev,
      enabled: nextType === 'block' || nextType === 'character',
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
      characterConfig:
        lockedType === 'character' ? normalizeCharacterConfig(characterConfig) : undefined,
      collisionBox: normalizeCollisionBox(collisionBox, lockedType),
      hitboxes: normalizeHitboxes(hitboxes),
      scripts: normalizeObjectScripts(scripts),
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

  const colliderInteractive = true;

  return (
    <div
      className="fixed inset-0 z-[65] bg-[#090A0D] text-white flex flex-col select-none overflow-hidden"
      aria-label={editingObject ? `Edit global ${meta.label}` : `Create global ${meta.label}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top Bar */}
      <header className="h-12 px-3 sm:px-4 bg-[#141518] border-b border-[#26282E] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] bg-[#1E2025] hover:bg-[#282B32] border border-[#34363C] text-xs font-medium text-[#E5E7EB] hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <ObjectTypeGlyph type={objectType} className="w-4 h-4 text-[#9CA3AF] shrink-0" />
            <span className="text-xs font-semibold text-white truncate">
              {editingObject ? `Global ${meta.label}: ${name || meta.label}` : `New Global ${meta.label}`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 overflow-x-auto">
          {/* Preview Scale */}
          <div className="hidden sm:flex items-center bg-[#101114] border border-[#2C2F37] rounded-[3px] p-0.5">
            {[1, 2, 3].map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => handleScaleChange(scale)}
                className={`h-6 px-2 text-[10px] font-mono rounded-[2px] cursor-pointer ${
                  previewScale === scale
                    ? 'bg-[#2E323C] text-white font-semibold'
                    : 'text-[#8B93A1] hover:text-white'
                }`}
              >
                {scale}×
              </button>
            ))}
          </div>

          {/* Bg Swatches */}
          <div className="hidden md:flex items-center gap-1 px-1.5 py-1 bg-[#101114] border border-[#2C2F37] rounded-[3px]">
            {PREVIEW_BG_SWATCHES.map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => setPreviewBg(sw)}
                aria-label={`Set preview map background ${sw}`}
                style={{ backgroundColor: sw }}
                className={`w-4 h-4 rounded-[2px] border cursor-pointer ${
                  previewBg === sw ? 'border-white ring-1 ring-white' : 'border-[#4B5563]'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] border text-xs font-medium cursor-pointer ${
              showGrid
                ? 'bg-[#252830] border-[#4B5563] text-white'
                : 'bg-[#1E2025] border-[#34363C] text-[#9CA3AF] hover:text-white'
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
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-[3px] bg-[#2B1D1F] hover:bg-[#3A2224] border border-[#7F1D1D] text-xs font-medium text-[#FCA5A5] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveObject}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-[3px] bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{editingObject ? 'Save Global' : `Create ${meta.label}`}</span>
          </button>
        </div>
      </header>

      {error && (
        <div className="px-4 py-1.5 bg-[#2B1D1F] border-b border-[#7F1D1D] text-xs text-[#FCA5A5] shrink-0">
          {error}
        </div>
      )}

      {/* Map Studio + Inline Inspector */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Object Map Preview Canvas */}
        <main
          ref={viewportRef}
          onPointerDown={handleViewportPointerDown}
          onPointerMove={handleViewportPointerMove}
          onPointerUp={handleViewportPointerUp}
          onPointerCancel={handleViewportPointerUp}
          className="flex-1 relative overflow-hidden touch-none bg-[#090A0D] cursor-grab active:cursor-grabbing"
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
              }}
              className="pointer-events-auto absolute top-0 left-0 flex items-center justify-center ring-1 ring-white/45 cursor-move"
            >
              {assignedDrawing ? (
                <img
                  src={assignedDrawing.dataUrl}
                  alt={name || meta.label}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-contain pointer-events-none ${
                    textureFilter === 'nearest' && assignedDrawing.canvasType !== 'smooth'
                      ? '[image-rendering:pixelated]'
                      : ''
                  }`}
                />
              ) : (
                <div className="w-full h-full bg-[#24262C]/85 border border-[#4B5563] flex items-center justify-center pointer-events-none">
                  <ObjectTypeGlyph type={objectType} className="w-6 h-6 text-[#D1D5DB]" />
                </div>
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
          <div className="absolute top-3 left-3 z-20 px-2.5 py-1 bg-[#141518]/90 border border-[#2B2E36] rounded-[3px] text-[11px] text-[#9CA3AF] pointer-events-none">
            Global Object Map · Drag Collision Box or Hitboxes directly on object · Scroll / Pinch to zoom
          </div>

          {/* Bottom-Right Zoom Controls */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-3 right-3 z-20 flex items-center gap-1 px-2 py-1 bg-[#1B1C20]/90 border border-[#32343A] rounded-[4px] text-[11px] font-mono tabular-nums text-[#D1D5DB]"
          >
            <button
              type="button"
              onClick={() => handleZoomStep(-1)}
              aria-label="Zoom out"
              className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[#2A2D34] cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={centerPreviewBoard}
              className="px-1.5 h-6 rounded-[2px] hover:bg-[#2A2D34] cursor-pointer"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => handleZoomStep(1)}
              aria-label="Zoom in"
              className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[#2A2D34] cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={centerPreviewBoard}
              aria-label="Center preview"
              title="Center preview"
              className="w-6 h-6 flex items-center justify-center rounded-[2px] hover:bg-[#2A2D34] text-white cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
            </button>
          </div>
        </main>

        {/* Right Inline Inspector Toolbar */}
        <aside
          className="w-full lg:w-80 xl:w-[340px] h-72 lg:h-auto shrink-0 bg-[#141518] border-t lg:border-t-0 lg:border-l border-[#26282E] flex flex-col min-h-0"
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
            animations={animations}
            onChangeAnimations={setAnimations}
            allAssets={allAssets}
            textureFilter={textureFilter}
            onSaveAsset={onSaveAsset}
          />
        </aside>
      </div>
    </div>
  );
}
