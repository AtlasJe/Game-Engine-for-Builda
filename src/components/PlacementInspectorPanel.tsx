import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Backpack,
  Check,
  Circle,
  Code2,
  Copy,
  CopyPlus,
  Crosshair,
  Film,
  Globe,
  Images,
  Magnet,
  Move,
  Pencil,
  Plus,
  RotateCcw,
  Scan,
  Search,
  Shield,
  Square,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CanvasConfig,
  CharacterAnimationState,
  CharacterConfig,
  CharacterMovementPattern,
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectAssetType,
  ObjectScript,
  UniversalAsset,
} from '../types/asset';
import type { MapLayer, TextureFilter } from '../types/project';
import {
  CHARACTER_ANIMATION_STATES,
  getTotalAnimationFrameCount,
} from '../utils/animations';
import { readImageFileWithDimensions } from '../utils/audio';
import {
  CHARACTER_MOVEMENT_PATTERNS,
  OBJECT_TYPE_OPTIONS,
  computeAutoCollisionBoxFromDataUrl,
  getDefaultCollisionBox,
  getObjectTypeMeta,
  normalizeCharacterConfig,
  normalizeCollisionBox,
  normalizeHitboxes,
} from '../utils/objects';
import {
  addScriptToBackpack,
  cloneObjectScript,
  createObjectScript,
} from '../utils/scripts';
import { AnimationEditorModal } from './AnimationEditorModal';
import { CanvasSizeModal } from './CanvasSizeModal';
import { DrawingEditor } from './DrawingEditor';
import type { ActiveColliderTarget } from './MapColliderOverlay';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';
import { ScriptEditorModal } from './ScriptEditorModal';

export type InspectorTab = 'general' | 'colliders';

interface PlacementInspectorPanelProps {
  mode: 'global' | 'instance';
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  activeCollider: ActiveColliderTarget;
  onChangeActiveCollider: (target: ActiveColliderTarget) => void;

  // Core object fields
  objectType: ObjectAssetType;
  canChangeType?: boolean;
  onChangeType?: (nextType: ObjectAssetType) => void;
  name: string;
  onChangeName: (nextName: string) => void;
  spriteAssetId?: string;
  onChangeSpriteAssetId: (
    nextSpriteId: string | undefined,
    autoCollisionBox?: CollisionBoxConfig | null
  ) => void;
  characterConfig: CharacterConfig;
  onChangeCharacterConfig: (next: CharacterConfig) => void;
  collisionBox: CollisionBoxConfig;
  onChangeCollisionBox: (next: CollisionBoxConfig) => void;
  hitboxes: HitboxConfig[];
  onChangeHitboxes: (next: HitboxConfig[]) => void;
  scripts?: ObjectScript[];
  onChangeScripts?: (next: ObjectScript[]) => void;
  animations?: ObjectAnimationsConfig;
  onChangeAnimations?: (next: ObjectAnimationsConfig) => void;

  allAssets: UniversalAsset[];
  textureFilter?: TextureFilter;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;

  // Instance-only props
  scopeLabel?: 'Global' | 'Modified' | 'Local';
  globalObjectName?: string;
  layers?: MapLayer[];
  layerId?: string;
  onChangeLayerId?: (layerId: string) => void;
  isMainActor?: boolean;
  onToggleMainActor?: () => void;
  snapToGrid?: boolean;
  onChangeSnapToGrid?: (snap: boolean) => void;
  widthPx?: number;
  heightPx?: number;
  gridSize?: number;
  onChangeDimensions?: (w: number, h: number) => void;
  onQuickScale?: (scale: number) => void;
  onDuplicateInstance?: () => void;
  onDeleteInstance?: () => void;
  onClose?: () => void;
  onEditGlobalInMap?: () => void;
  onApplyToGlobal?: () => void;
  onSaveAsNewGlobal?: () => void;
  onResetToGlobal?: () => void;
  isOverridden?: boolean;
  hasGlobal?: boolean;
}

const DEFAULT_CANVAS_CONFIG: CanvasConfig = {
  type: 'pixel',
  size: 128,
  cellsX: 1,
  cellsY: 1,
};

export function PlacementInspectorPanel({
  mode,
  activeTab,
  onChangeTab,
  activeCollider,
  onChangeActiveCollider,
  objectType,
  canChangeType = false,
  onChangeType,
  name,
  onChangeName,
  spriteAssetId,
  onChangeSpriteAssetId,
  characterConfig,
  onChangeCharacterConfig,
  collisionBox,
  onChangeCollisionBox,
  hitboxes,
  onChangeHitboxes,
  scripts = [],
  onChangeScripts,
  animations = {},
  onChangeAnimations,
  allAssets,
  textureFilter = 'nearest',
  onSaveAsset,
  scopeLabel,
  globalObjectName,
  layers = [],
  layerId,
  onChangeLayerId,
  isMainActor = false,
  onToggleMainActor,
  snapToGrid = true,
  onChangeSnapToGrid,
  widthPx,
  heightPx,
  gridSize = 32,
  onChangeDimensions,
  onQuickScale,
  onDuplicateInstance,
  onDeleteInstance,
  onClose,
  onEditGlobalInMap,
  onApplyToGlobal,
  onSaveAsNewGlobal,
  onResetToGlobal,
  isOverridden = false,
  hasGlobal = false,
}: PlacementInspectorPanelProps) {
  const [showExistingPicker, setShowExistingPicker] = useState(false);
  const [existingSearch, setExistingSearch] = useState('');
  const [spriteError, setSpriteError] = useState('');
  const [isCanvasSizeOpen, setIsCanvasSizeOpen] = useState(false);
  const [drawingEditorState, setDrawingEditorState] = useState<{
    open: boolean;
    config: CanvasConfig;
    editingAsset: UniversalAsset | null;
  }>({
    open: false,
    config: DEFAULT_CANVAS_CONFIG,
    editingAsset: null,
  });

  const [scriptModalState, setScriptModalState] = useState<{
    open: boolean;
    initialScriptId: string | null;
    initialShowBackpack: boolean;
  }>({
    open: false,
    initialScriptId: null,
    initialShowBackpack: false,
  });
  const [renamingScriptId, setRenamingScriptId] = useState<string | null>(null);
  const [scriptNameDraft, setScriptNameDraft] = useState('');
  const [savedBackpackFeedbackId, setSavedBackpackFeedbackId] = useState<string | null>(null);

  const [animModalState, setAnimModalState] = useState<{
    open: boolean;
    initialClipKey?: 'decoration' | CharacterAnimationState;
  }>({
    open: false,
  });

  const importInputRef = useRef<HTMLInputElement>(null);

  const drawingAssets = useMemo(() => {
    const imgs = allAssets.filter((a) => a.kind === 'image');
    const q = existingSearch.trim().toLowerCase();
    if (!q) return imgs;
    return imgs.filter((a) => a.name.toLowerCase().includes(q));
  }, [allAssets, existingSearch]);

  const assignedDrawing = useMemo(() => {
    if (!spriteAssetId) return undefined;
    return allAssets.find((a) => a.id === spriteAssetId && a.kind === 'image');
  }, [allAssets, spriteAssetId]);

  const selectedHitbox = useMemo(() => {
    if (activeCollider?.kind === 'hitbox') {
      return hitboxes.find((h) => h.id === activeCollider.id) ?? hitboxes[0] ?? null;
    }
    return hitboxes[0] ?? null;
  }, [activeCollider, hitboxes]);

  const meta = getObjectTypeMeta(objectType);

  const applySpriteWithAutoBounds = async (
    nextSpriteId: string,
    dataUrl: string,
    forceAutoForCharacter = true
  ) => {
    if (objectType === 'character' && forceAutoForCharacter) {
      const autoCb = await computeAutoCollisionBoxFromDataUrl(dataUrl, 'character');
      onChangeSpriteAssetId(nextSpriteId, autoCb);
    } else {
      onChangeSpriteAssetId(nextSpriteId, undefined);
    }
  };

  const openDrawEditor = () => {
    if (assignedDrawing) {
      setDrawingEditorState({
        open: true,
        config: {
          type: assignedDrawing.canvasType ?? 'pixel',
          size:
            assignedDrawing.width &&
            [16, 32, 64, 128, 256, 512].includes(assignedDrawing.width)
              ? assignedDrawing.width
              : 128,
          cellsX: assignedDrawing.cellsX ?? 1,
          cellsY: assignedDrawing.cellsY ?? 1,
        },
        editingAsset: assignedDrawing,
      });
    } else {
      setIsCanvasSizeOpen(true);
    }
  };

  const handleImportImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSpriteError('');
    try {
      const { dataUrl, width, height } = await readImageFileWithDimensions(file);
      const now = new Date().toISOString();
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'Imported Image';
      const newImageAsset: UniversalAsset = {
        id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind: 'image',
        name: baseName,
        dataUrl,
        width,
        height,
        canvasType: textureFilter === 'linear' ? 'smooth' : 'pixel',
        cellsX: 1,
        cellsY: 1,
        createdAt: now,
        updatedAt: now,
      };
      await onSaveAsset(newImageAsset);
      await applySpriteWithAutoBounds(newImageAsset.id, newImageAsset.dataUrl, true);
      setShowExistingPicker(false);
    } catch (err) {
      setSpriteError(err instanceof Error ? err.message : 'Failed to import image.');
    }
  };

  const handleAutoFitBorders = async () => {
    if (!assignedDrawing?.dataUrl) return;
    const autoCb = await computeAutoCollisionBoxFromDataUrl(assignedDrawing.dataUrl, objectType);
    if (autoCb) {
      onChangeCollisionBox({ ...autoCb, enabled: true });
      onChangeActiveCollider({ kind: 'collision' });
    }
  };

  const handleAddHitbox = () => {
    const idx = hitboxes.length + 1;
    const newHitbox: HitboxConfig = {
      id: `hb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: idx === 1 ? 'sensor' : `hitbox_${idx}`,
      shape: 'box',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    };
    const next = [...hitboxes, newHitbox];
    onChangeHitboxes(next);
    onChangeActiveCollider({ kind: 'hitbox', id: newHitbox.id });
    onChangeTab('colliders');
  };

  const metaSubtitle =
    mode === 'global'
      ? `Global ${meta.label}`
      : scopeLabel === 'Local'
      ? `${meta.label} · Local`
      : globalObjectName && globalObjectName !== name
      ? `${meta.label} · ${scopeLabel} · ${globalObjectName}`
      : `${meta.label} · ${scopeLabel ?? 'Instance'}`;

  return (
    <>
      <div className="flex flex-col h-full min-h-0 bg-[#141518] text-[#E5E7EB]">
        {/* Top Object Identity Header */}
        <div className="px-3.5 pt-3 pb-2.5 border-b border-[#22252D] space-y-2.5 shrink-0">
          <div className="flex items-start gap-2.5">
            <button
              type="button"
              onClick={openDrawEditor}
              title={assignedDrawing ? 'Edit drawing' : 'Draw sprite'}
              className="w-10 h-10 rounded-[4px] border border-[#2C303A] hover:border-[#6B7280] bg-[#0E1014] overflow-hidden shrink-0 flex items-center justify-center p-1 transition-colors cursor-pointer"
            >
              {assignedDrawing ? (
                <img
                  src={assignedDrawing.dataUrl}
                  alt={assignedDrawing.name}
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-contain ${
                    assignedDrawing.canvasType !== 'smooth' ? '[image-rendering:pixelated]' : ''
                  }`}
                />
              ) : (
                <ObjectTypeGlyph type={objectType} className="w-4 h-4 text-[#6B7280]" />
              )}
            </button>

            <div className="flex-1 min-w-0 space-y-0.5">
              <input
                id="inspector-obj-name"
                type="text"
                value={name}
                onChange={(e) => onChangeName(e.target.value)}
                placeholder={meta.defaultName}
                maxLength={48}
                aria-label="Object name"
                className="w-full h-6 px-1.5 -ml-1.5 bg-transparent hover:bg-[#1A1C22] focus:bg-[#0E1014] border border-transparent focus:border-[#4B5563] rounded-[3px] text-[13px] font-semibold text-white placeholder:text-[#6B7280] focus:outline-none truncate"
              />
              <div className="text-[11px] text-[#8B93A1] truncate">{metaSubtitle}</div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0 -mr-1">
              {mode === 'instance' && onDuplicateInstance && (
                <button
                  type="button"
                  onClick={onDuplicateInstance}
                  title="Duplicate (Ctrl+D)"
                  aria-label="Duplicate object"
                  className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#22252E] transition-colors cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
              {mode === 'instance' && onDeleteInstance && (
                <button
                  type="button"
                  onClick={onDeleteInstance}
                  title="Delete (Delete)"
                  aria-label="Delete object"
                  className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-[#FCA5A5] hover:bg-[#2B1D1F] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  title="Close Inspector (Esc)"
                  aria-label="Close Inspector"
                  className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#22252E] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {canChangeType && onChangeType && (
            <div className="grid grid-cols-4 bg-[#0E1014] border border-[#242730] rounded-[3px] p-0.5">
              {OBJECT_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeType(opt.id)}
                  className={`py-1 text-[10px] font-medium rounded-[2px] transition-colors cursor-pointer truncate whitespace-nowrap ${
                    objectType === opt.id
                      ? 'bg-[#292D36] text-white'
                      : 'text-[#8B93A1] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Clean Underline Sub-Tabs */}
        <div className="grid grid-cols-2 border-b border-[#22252D] bg-[#141518] shrink-0">
          <button
            type="button"
            onClick={() => onChangeTab('general')}
            className={`py-2 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'general'
                ? 'border-white text-white'
                : 'border-transparent text-[#8B93A1] hover:text-[#D1D5DB]'
            }`}
          >
            Properties
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeTab('colliders');
              if (!activeCollider) {
                if (collisionBox.enabled || hitboxes.length === 0) {
                  onChangeActiveCollider({ kind: 'collision' });
                } else {
                  onChangeActiveCollider({ kind: 'hitbox', id: hitboxes[0].id });
                }
              }
            }}
            className={`py-2 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'colliders'
                ? 'border-white text-white'
                : 'border-transparent text-[#8B93A1] hover:text-[#D1D5DB]'
            }`}
          >
            {hitboxes.length > 0 ? `Colliders · ${hitboxes.length}` : 'Colliders'}
          </button>
        </div>

        {/* Scrollable Flat-Section Body */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#22252D]">
          {activeTab === 'colliders' ? (
            <>
              {/* Collision Box Section */}
              <section className="px-3.5 py-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeActiveCollider({ kind: 'collision' })}
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                      activeCollider?.kind === 'collision' ? 'text-[#7DD3FC]' : 'text-[#D1D5DB]'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                    <span>Collision Box</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {assignedDrawing && (
                      <button
                        type="button"
                        onClick={handleAutoFitBorders}
                        title="Auto-fit collision box to visible sprite borders"
                        className="inline-flex items-center gap-1 h-6 px-2 text-[10px] font-medium text-[#BAE6FD] bg-[#122230] hover:bg-[#193044] border border-[#0284C7]/50 rounded-[2px] cursor-pointer whitespace-nowrap"
                      >
                        <Scan className="w-2.5 h-2.5" aria-hidden="true" />
                        <span>Auto-Fit</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onChangeCollisionBox({
                          ...getDefaultCollisionBox(objectType),
                          enabled: collisionBox.enabled,
                        })
                      }
                      title="Reset collision box"
                      aria-label="Reset collision box"
                      className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-white hover:bg-[#22252E] cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    </button>

                    <label className="inline-flex items-center gap-1.5 pl-1 text-[11px] text-[#D1D5DB] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={collisionBox.enabled}
                        onChange={(e) => {
                          onChangeCollisionBox({ ...collisionBox, enabled: e.target.checked });
                          if (e.target.checked) onChangeActiveCollider({ kind: 'collision' });
                        }}
                        className="w-3.5 h-3.5 accent-[#38BDF8] cursor-pointer"
                      />
                      <span>Solid</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 bg-[#0E1014] border border-[#242730] rounded-[3px] p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeActiveCollider({ kind: 'collision' });
                      onChangeCollisionBox(
                        normalizeCollisionBox({ ...collisionBox, shape: 'box' }, objectType)
                      );
                    }}
                    className={`py-1 inline-flex items-center justify-center gap-1 text-[11px] font-medium rounded-[2px] cursor-pointer ${
                      collisionBox.shape === 'box'
                        ? 'bg-[#292D36] text-white'
                        : 'text-[#8B93A1] hover:text-white'
                    }`}
                  >
                    <Square className="w-3 h-3" aria-hidden="true" />
                    <span>Box</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeActiveCollider({ kind: 'collision' });
                      onChangeCollisionBox(
                        normalizeCollisionBox(
                          { ...collisionBox, shape: 'circle', height: collisionBox.width },
                          objectType
                        )
                      );
                    }}
                    className={`py-1 inline-flex items-center justify-center gap-1 text-[11px] font-medium rounded-[2px] cursor-pointer ${
                      collisionBox.shape === 'circle'
                        ? 'bg-[#292D36] text-white'
                        : 'text-[#8B93A1] hover:text-white'
                    }`}
                  >
                    <Circle className="w-3 h-3" aria-hidden="true" />
                    <span>Circle</span>
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { key: 'x', label: 'X %', min: -50, max: 150 },
                      { key: 'y', label: 'Y %', min: -50, max: 150 },
                      {
                        key: 'width',
                        label: collisionBox.shape === 'circle' ? 'Size %' : 'W %',
                        min: 5,
                        max: 200,
                      },
                      ...(collisionBox.shape === 'box'
                        ? [{ key: 'height' as const, label: 'H %', min: 5, max: 200 }]
                        : []),
                    ] as const
                  ).map((field) => (
                    <label key={field.key} className="space-y-1">
                      <span className="block text-[10px] text-[#8B93A1]">{field.label}</span>
                      <input
                        type="number"
                        min={field.min}
                        max={field.max}
                        value={collisionBox[field.key]}
                        onFocus={() => onChangeActiveCollider({ kind: 'collision' })}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          onChangeCollisionBox(
                            normalizeCollisionBox(
                              {
                                ...collisionBox,
                                [field.key]: Number.isFinite(val) ? val : 0,
                                ...(field.key === 'width' && collisionBox.shape === 'circle'
                                  ? { height: Number.isFinite(val) ? val : 100 }
                                  : {}),
                              },
                              objectType
                            )
                          );
                        }}
                        className="w-full h-7 px-1 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-[11px] font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#38BDF8]"
                      />
                    </label>
                  ))}
                </div>
              </section>

              {/* Hitboxes Section */}
              <section className="px-3.5 py-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FBBF24]">
                    <Target className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hitboxes ({hitboxes.length})</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleAddHitbox}
                    className="inline-flex items-center gap-1 h-6 px-2 bg-[#E5E7EB] hover:bg-white text-[#141517] text-[10px] font-semibold rounded-[2px] cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Add</span>
                  </button>
                </div>

                {hitboxes.length === 0 ? (
                  <p className="text-[11px] text-[#8B93A1]">
                    No hitboxes yet. Add named detection regions to adjust them directly on the map.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-1">
                      {hitboxes.map((hb) => {
                        const active =
                          activeCollider?.kind === 'hitbox' && activeCollider.id === hb.id;
                        return (
                          <button
                            key={hb.id}
                            type="button"
                            onClick={() => onChangeActiveCollider({ kind: 'hitbox', id: hb.id })}
                            className={`inline-flex items-center gap-1 h-6 px-2 rounded-[2px] border text-[11px] font-mono cursor-pointer ${
                              active
                                ? 'bg-[#332712] border-[#F59E0B] text-[#FDE68A]'
                                : 'bg-[#0E1014] border-[#282B34] text-[#9CA3AF] hover:text-white'
                            }`}
                          >
                            {hb.shape === 'circle' ? (
                              <Circle className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                              <Square className="w-2.5 h-2.5 shrink-0" />
                            )}
                            <span className="truncate max-w-[110px]">{hb.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    {selectedHitbox && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={selectedHitbox.name}
                            onChange={(e) => {
                              onChangeActiveCollider({ kind: 'hitbox', id: selectedHitbox.id });
                              onChangeHitboxes(
                                hitboxes.map((h) =>
                                  h.id === selectedHitbox.id ? { ...h, name: e.target.value } : h
                                )
                              );
                            }}
                            onBlur={() => onChangeHitboxes(normalizeHitboxes(hitboxes))}
                            maxLength={32}
                            placeholder="sensor"
                            aria-label="Hitbox name"
                            className="flex-1 min-w-0 h-7 px-2 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-xs font-mono text-white focus:outline-none focus:border-[#F59E0B]"
                          />
                          <div className="grid grid-cols-2 h-7 bg-[#0E1014] border border-[#282B34] rounded-[3px] p-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onChangeHitboxes(
                                  normalizeHitboxes(
                                    hitboxes.map((h) =>
                                      h.id === selectedHitbox.id ? { ...h, shape: 'box' } : h
                                    )
                                  )
                                )
                              }
                              title="Box hitbox"
                              aria-label="Box hitbox"
                              className={`w-6 flex items-center justify-center rounded-[2px] cursor-pointer ${
                                selectedHitbox.shape === 'box'
                                  ? 'bg-[#292D36] text-white'
                                  : 'text-[#8B93A1] hover:text-white'
                              }`}
                            >
                              <Square className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeHitboxes(
                                  normalizeHitboxes(
                                    hitboxes.map((h) =>
                                      h.id === selectedHitbox.id
                                        ? { ...h, shape: 'circle', height: h.width }
                                        : h
                                    )
                                  )
                                )
                              }
                              title="Circle hitbox"
                              aria-label="Circle hitbox"
                              className={`w-6 flex items-center justify-center rounded-[2px] cursor-pointer ${
                                selectedHitbox.shape === 'circle'
                                  ? 'bg-[#292D36] text-white'
                                  : 'text-[#8B93A1] hover:text-white'
                              }`}
                            >
                              <Circle className="w-3 h-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = hitboxes.filter((h) => h.id !== selectedHitbox.id);
                              onChangeHitboxes(next);
                              onChangeActiveCollider(
                                next[0] ? { kind: 'hitbox', id: next[0].id } : { kind: 'collision' }
                              );
                            }}
                            title="Delete hitbox"
                            aria-label={`Delete hitbox ${selectedHitbox.name}`}
                            className="w-7 h-7 flex items-center justify-center rounded-[3px] bg-[#2B1D1F] hover:bg-[#3A2224] border border-[#7F1D1D] text-[#FCA5A5] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          {(
                            [
                              { key: 'x', label: 'X %', min: -50, max: 150 },
                              { key: 'y', label: 'Y %', min: -50, max: 150 },
                              {
                                key: 'width',
                                label: selectedHitbox.shape === 'circle' ? 'Size %' : 'W %',
                                min: 5,
                                max: 200,
                              },
                              ...(selectedHitbox.shape === 'box'
                                ? [{ key: 'height' as const, label: 'H %', min: 5, max: 200 }]
                                : []),
                            ] as const
                          ).map((field) => (
                            <label key={field.key} className="space-y-1">
                              <span className="block text-[10px] text-[#8B93A1]">{field.label}</span>
                              <input
                                type="number"
                                min={field.min}
                                max={field.max}
                                value={selectedHitbox[field.key]}
                                onFocus={() =>
                                  onChangeActiveCollider({ kind: 'hitbox', id: selectedHitbox.id })
                                }
                                onChange={(e) => {
                                  const val = Number(e.target.value);
                                  onChangeHitboxes(
                                    normalizeHitboxes(
                                      hitboxes.map((h) =>
                                        h.id === selectedHitbox.id
                                          ? {
                                              ...h,
                                              [field.key]: Number.isFinite(val) ? val : 0,
                                              ...(field.key === 'width' &&
                                              selectedHitbox.shape === 'circle'
                                                ? { height: Number.isFinite(val) ? val : 100 }
                                                : {}),
                                            }
                                          : h
                                      )
                                    )
                                  );
                                }}
                                className="w-full h-7 px-1 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-[11px] font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#F59E0B]"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </>
          ) : (
            <>
              {/* Placement & Transform (Instance Mode) */}
              {mode === 'instance' && (
                <section className="px-3.5 py-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    {layers.length > 0 && onChangeLayerId && (
                      <label className="space-y-1 min-w-0">
                        <span className="block text-[10px] text-[#8B93A1]">Depth</span>
                        <select
                          id="inspector-layer-select"
                          value={layerId}
                          onChange={(e) => onChangeLayerId(e.target.value)}
                          className="w-full h-7 px-2 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#6B7280]"
                        >
                          {layers.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {onToggleMainActor && (
                      <div className="space-y-1 min-w-0">
                        <span className="block text-[10px] text-[#8B93A1]">Main Actor</span>
                        <button
                          type="button"
                          onClick={onToggleMainActor}
                          className={`w-full h-7 px-2 rounded-[3px] text-[11px] font-medium border flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                            isMainActor
                              ? 'bg-[#292D36] border-[#6B7280] text-white'
                              : 'bg-[#0E1014] hover:bg-[#1C1F27] border-[#282B34] text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          <Crosshair className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{isMainActor ? 'Main · Unlink' : 'Set Main'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {widthPx !== undefined && heightPx !== undefined && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[#8B93A1]">Size</span>
                        {objectType !== 'block' && onChangeSnapToGrid && (
                          <div className="inline-flex items-center bg-[#0E1014] border border-[#242730] rounded-[2px] p-0.5">
                            <button
                              type="button"
                              onClick={() => onChangeSnapToGrid(true)}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] rounded-[1px] cursor-pointer ${
                                snapToGrid ? 'bg-[#292D36] text-white font-medium' : 'text-[#8B93A1]'
                              }`}
                            >
                              <Magnet className="w-2.5 h-2.5" />
                              <span>Grid</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onChangeSnapToGrid(false)}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] rounded-[1px] cursor-pointer ${
                                !snapToGrid ? 'bg-[#292D36] text-white font-medium' : 'text-[#8B93A1]'
                              }`}
                            >
                              <Move className="w-2.5 h-2.5" />
                              <span>Free</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {objectType !== 'block' && onChangeDimensions ? (
                          <div className="flex items-center gap-1 flex-1 min-w-0">
                            <input
                              type="number"
                              min={8}
                              max={gridSize * 16}
                              value={widthPx}
                              onChange={(e) => onChangeDimensions(Number(e.target.value), heightPx)}
                              aria-label="Width px"
                              className="w-full h-7 px-1 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-[11px] font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#6B7280]"
                            />
                            <span className="text-[10px] text-[#6B7280]">×</span>
                            <input
                              type="number"
                              min={8}
                              max={gridSize * 16}
                              value={heightPx}
                              onChange={(e) => onChangeDimensions(widthPx, Number(e.target.value))}
                              aria-label="Height px"
                              className="w-full h-7 px-1 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-[11px] font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#6B7280]"
                            />
                          </div>
                        ) : (
                          <span className="text-xs font-mono tabular-nums text-[#D1D5DB] flex-1">
                            {widthPx} × {heightPx} px
                          </span>
                        )}

                        {onQuickScale && (
                          <div className="flex items-center gap-1 shrink-0">
                            {[1, 2, 3].map((scale) => {
                              const targetPx = gridSize * scale;
                              const active = widthPx === targetPx && heightPx === targetPx;
                              return (
                                <button
                                  key={scale}
                                  type="button"
                                  onClick={() => onQuickScale(scale)}
                                  className={`h-7 px-2 text-[10px] font-mono tabular-nums rounded-[3px] border cursor-pointer ${
                                    active
                                      ? 'bg-[#E5E7EB] border-white text-[#141517] font-semibold'
                                      : 'bg-[#0E1014] border-[#282B34] text-[#D1D5DB] hover:border-[#4B5563]'
                                  }`}
                                >
                                  {scale}×
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Sprite / Appearance Section */}
              <section className="px-3.5 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#D1D5DB] truncate">
                    {assignedDrawing ? `Sprite · ${assignedDrawing.name}` : 'Sprite'}
                  </span>
                  {assignedDrawing && (
                    <button
                      type="button"
                      onClick={() => onChangeSpriteAssetId(undefined)}
                      className="text-[10px] text-[#8B93A1] hover:text-[#FCA5A5] cursor-pointer shrink-0"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <input
                  ref={importInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImportImage}
                  className="hidden"
                />

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={openDrawEditor}
                    className="flex-1 h-7 px-2 inline-flex items-center justify-center gap-1.5 bg-[#E5E7EB] hover:bg-white rounded-[3px] text-[11px] font-semibold text-[#141517] cursor-pointer whitespace-nowrap"
                  >
                    <Pencil className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{assignedDrawing ? 'Edit Draw' : 'Draw'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowExistingPicker((v) => !v)}
                    className={`h-7 px-2.5 inline-flex items-center justify-center gap-1 border rounded-[3px] text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                      showExistingPicker
                        ? 'bg-[#292D36] border-[#6B7280] text-white'
                        : 'bg-[#0E1014] hover:bg-[#1C1F27] border-[#282B34] text-[#D1D5DB]'
                    }`}
                  >
                    <Images className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Library</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => importInputRef.current?.click()}
                    title="Import image file"
                    className="h-7 px-2.5 inline-flex items-center justify-center gap-1 bg-[#0E1014] hover:bg-[#1C1F27] border border-[#282B34] rounded-[3px] text-[11px] font-medium text-[#D1D5DB] cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Import</span>
                  </button>

                  {assignedDrawing && (
                    <button
                      type="button"
                      onClick={() => setIsCanvasSizeOpen(true)}
                      title="Create new drawing"
                      aria-label="Create new drawing"
                      className="w-7 h-7 inline-flex items-center justify-center bg-[#0E1014] hover:bg-[#1C1F27] border border-[#282B34] rounded-[3px] text-[#D1D5DB] cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {spriteError && (
                  <p className="text-[11px] text-[#FCA5A5]" role="alert">
                    {spriteError}
                  </p>
                )}

                {showExistingPicker && (
                  <div className="pt-1.5 space-y-2">
                    <div className="relative">
                      <Search
                        className="w-3 h-3 text-[#8B93A1] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={existingSearch}
                        onChange={(e) => setExistingSearch(e.target.value)}
                        placeholder="Search drawings..."
                        className="w-full h-7 pl-7 pr-2 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-[11px] text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#6B7280]"
                      />
                    </div>

                    {drawingAssets.length === 0 ? (
                      <p className="text-[10px] text-[#8B93A1] py-2 text-center">
                        No drawings yet.
                      </p>
                    ) : (
                      <div className="grid grid-cols-4 gap-1 max-h-36 overflow-y-auto">
                        {drawingAssets.map((img) => {
                          const isSelected = img.id === spriteAssetId;
                          return (
                            <button
                              key={img.id}
                              type="button"
                              onClick={async () => {
                                await applySpriteWithAutoBounds(img.id, img.dataUrl, true);
                                setShowExistingPicker(false);
                              }}
                              title={img.name}
                              className={`relative aspect-square rounded-[2px] border p-1 bg-[#0E1014] flex items-center justify-center cursor-pointer ${
                                isSelected
                                  ? 'border-white ring-1 ring-white'
                                  : 'border-[#282B34] hover:border-[#6B7280]'
                              }`}
                            >
                              <img
                                src={img.dataUrl}
                                alt={img.name}
                                referrerPolicy="no-referrer"
                                className={`w-full h-full object-contain ${
                                  img.canvasType !== 'smooth' ? '[image-rendering:pixelated]' : ''
                                }`}
                              />
                              {isSelected && (
                                <span className="absolute top-0.5 right-0.5 w-3.5 h-3.5 bg-white text-[#141517] rounded-[1px] flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Character Movement Section */}
              {objectType === 'character' && (
                <section className="px-3.5 py-3 space-y-2.5">
                  <span className="block text-[11px] font-medium text-[#D1D5DB]">Movement</span>

                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="grid grid-cols-2 border border-[#242730] rounded-[3px] bg-[#0E1014] p-0.5">
                      {(
                        [
                          { id: 'platformer', label: 'Platform' },
                          { id: 'top-down', label: 'Top-Down' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onChangeCharacterConfig(
                              normalizeCharacterConfig({ ...characterConfig, perspective: opt.id })
                            )
                          }
                          className={`py-1 text-[10px] font-medium rounded-[2px] cursor-pointer truncate ${
                            characterConfig.perspective === opt.id
                              ? 'bg-[#292D36] text-white'
                              : 'text-[#8B93A1] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 border border-[#242730] rounded-[3px] bg-[#0E1014] p-0.5">
                      {(
                        [
                          { id: 'player', label: 'Player' },
                          { id: 'movement', label: 'Pattern' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            onChangeCharacterConfig(
                              normalizeCharacterConfig({ ...characterConfig, controlMode: opt.id })
                            )
                          }
                          className={`py-1 text-[10px] font-medium rounded-[2px] cursor-pointer truncate ${
                            characterConfig.controlMode === opt.id
                              ? 'bg-[#292D36] text-white'
                              : 'text-[#8B93A1] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {characterConfig.controlMode === 'movement' && (
                    <select
                      value={characterConfig.movementPattern}
                      onChange={(e) =>
                        onChangeCharacterConfig(
                          normalizeCharacterConfig({
                            ...characterConfig,
                            movementPattern: e.target.value as CharacterMovementPattern,
                          })
                        )
                      }
                      aria-label="Movement pattern"
                      className="w-full h-7 px-2 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#6B7280]"
                    >
                      {CHARACTER_MOVEMENT_PATTERNS.map((pat) => (
                        <option key={pat.id} value={pat.id}>
                          {pat.label}
                        </option>
                      ))}
                    </select>
                  )}

                  {characterConfig.perspective === 'platformer' ? (
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="space-y-1">
                        <span className="block text-[10px] text-[#8B93A1]">Speed</span>
                        <input
                          type="number"
                          min={10}
                          max={1000}
                          value={characterConfig.moveSpeed}
                          onChange={(e) =>
                            onChangeCharacterConfig({
                              ...characterConfig,
                              moveSpeed: Number(e.target.value) || 0,
                            })
                          }
                          onBlur={() =>
                            onChangeCharacterConfig(normalizeCharacterConfig(characterConfig))
                          }
                          className="w-full h-7 px-1.5 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-[11px] font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#6B7280]"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="block text-[10px] text-[#8B93A1]">Jump</span>
                        <input
                          type="number"
                          min={0}
                          max={1500}
                          value={characterConfig.jumpForce}
                          onChange={(e) =>
                            onChangeCharacterConfig({
                              ...characterConfig,
                              jumpForce: Number(e.target.value) || 0,
                            })
                          }
                          onBlur={() =>
                            onChangeCharacterConfig(normalizeCharacterConfig(characterConfig))
                          }
                          className="w-full h-7 px-1.5 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-[11px] font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#6B7280]"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="block text-[10px] text-[#8B93A1]">Gravity</span>
                        <input
                          type="number"
                          min={0}
                          max={3000}
                          value={characterConfig.gravity}
                          onChange={(e) =>
                            onChangeCharacterConfig({
                              ...characterConfig,
                              gravity: Number(e.target.value) || 0,
                            })
                          }
                          onBlur={() =>
                            onChangeCharacterConfig(normalizeCharacterConfig(characterConfig))
                          }
                          className="w-full h-7 px-1.5 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-[11px] font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#6B7280]"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-1">
                        <span className="block text-[10px] text-[#8B93A1]">Speed</span>
                        <input
                          type="number"
                          min={10}
                          max={1000}
                          value={characterConfig.moveSpeed}
                          onChange={(e) =>
                            onChangeCharacterConfig({
                              ...characterConfig,
                              moveSpeed: Number(e.target.value) || 0,
                            })
                          }
                          onBlur={() =>
                            onChangeCharacterConfig(normalizeCharacterConfig(characterConfig))
                          }
                          className="w-full h-7 px-2 bg-[#0E1014] border border-[#282B34] rounded-[3px] text-[11px] font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#6B7280]"
                        />
                      </label>

                      <div className="space-y-1">
                        <span className="block text-[10px] text-[#8B93A1]">Directions</span>
                        <div className="grid grid-cols-2 h-7 border border-[#282B34] rounded-[3px] bg-[#0E1014] p-0.5">
                          {(['8-way', '4-way'] as const).map((dir) => (
                            <button
                              key={dir}
                              type="button"
                              onClick={() =>
                                onChangeCharacterConfig(
                                  normalizeCharacterConfig({ ...characterConfig, directions: dir })
                                )
                              }
                              className={`text-[10px] font-mono rounded-[2px] cursor-pointer ${
                                characterConfig.directions === dir
                                  ? 'bg-[#292D36] text-white'
                                  : 'text-[#8B93A1] hover:text-white'
                              }`}
                            >
                              {dir === '8-way' ? '8W' : '4W'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Animations Section (Decoration & Character) */}
              {(objectType === 'decoration' || objectType === 'character') &&
                onChangeAnimations && (
                  <section className="px-3.5 py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#D1D5DB]">
                        <Film className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
                        <span>
                          Animations (
                          {getTotalAnimationFrameCount(animations, objectType)})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setAnimModalState({
                            open: true,
                            initialClipKey:
                              objectType === 'character' ? 'idle' : 'decoration',
                          })
                        }
                        className="h-6 px-2 bg-[#E5E7EB] hover:bg-white text-[#141517] rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Edit Frames
                      </button>
                    </div>

                    {objectType === 'character' ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        {CHARACTER_ANIMATION_STATES.map((st) => {
                          const clip = animations[st.id];
                          const count = clip?.frames.length ?? 0;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() =>
                                setAnimModalState({
                                  open: true,
                                  initialClipKey: st.id,
                                })
                              }
                              className="h-7 px-2 bg-[#0E1014] hover:bg-[#1C1F27] border border-[#282B34] rounded-[3px] flex items-center justify-between gap-1 text-[11px] cursor-pointer"
                            >
                              <span className="text-[#D1D5DB]">{st.label}</span>
                              <span className="font-mono tabular-nums text-[10px] text-[#8B93A1]">
                                {count}f
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setAnimModalState({
                            open: true,
                            initialClipKey: 'decoration',
                          })
                        }
                        className="w-full h-7 px-2.5 bg-[#0E1014] hover:bg-[#1C1F27] border border-[#282B34] rounded-[3px] flex items-center justify-between text-[11px] cursor-pointer"
                      >
                        <span className="text-[#D1D5DB]">Default Animation</span>
                        <span className="font-mono tabular-nums text-[10px] text-[#8B93A1]">
                          {animations.decoration?.frames.length ?? 0}f ·{' '}
                          {animations.decoration?.fps ?? 8} fps
                        </span>
                      </button>
                    )}
                  </section>
                )}

              {/* Scripts Section */}
              {onChangeScripts && (
                <section className="px-3.5 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#D1D5DB]">
                      <Code2 className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
                      <span>Scripts ({scripts.length})</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setScriptModalState({
                            open: true,
                            initialScriptId: scripts[0]?.id ?? null,
                            initialShowBackpack: true,
                          })
                        }
                        title="Open Script Backpack"
                        className="inline-flex items-center gap-1 h-6 px-2 bg-[#0E1014] hover:bg-[#1C1F27] border border-[#282B34] rounded-[2px] text-[10px] text-[#D1D5DB] hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        <Backpack className="w-3 h-3" aria-hidden="true" />
                        <span>Backpack</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextScript = createObjectScript(
                            `Script ${scripts.length + 1}`
                          );
                          onChangeScripts([...scripts, nextScript]);
                        }}
                        className="inline-flex items-center gap-1 h-6 px-2 bg-[#E5E7EB] hover:bg-white text-[#141517] rounded-[2px] text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>

                  {scripts.length === 0 ? (
                    <p className="text-[11px] text-[#8B93A1]">
                      No scripts yet. Add a script or paste one from Backpack.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {scripts.map((scr, idx) => (
                        <div
                          key={scr.id}
                          className="flex items-center gap-1 px-2 py-1 bg-[#0E1014] border border-[#252832] rounded-[3px]"
                        >
                          <input
                            type="checkbox"
                            checked={scr.enabled}
                            onChange={(e) => {
                              const now = new Date().toISOString();
                              onChangeScripts(
                                scripts.map((item) =>
                                  item.id === scr.id
                                    ? { ...item, enabled: e.target.checked, updatedAt: now }
                                    : item
                                )
                              );
                            }}
                            aria-label={`Toggle ${scr.name}`}
                            className="w-3.5 h-3.5 accent-[#E5E7EB] cursor-pointer shrink-0"
                          />

                          {renamingScriptId === scr.id ? (
                            <input
                              type="text"
                              value={scriptNameDraft}
                              onChange={(e) => setScriptNameDraft(e.target.value)}
                              onBlur={() => {
                                const trimmed = scriptNameDraft.trim();
                                setRenamingScriptId(null);
                                if (!trimmed) return;
                                onChangeScripts(
                                  scripts.map((item) =>
                                    item.id === scr.id
                                      ? {
                                          ...item,
                                          name: trimmed,
                                          updatedAt: new Date().toISOString(),
                                        }
                                      : item
                                  )
                                );
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                if (e.key === 'Escape') setRenamingScriptId(null);
                              }}
                              autoFocus
                              maxLength={40}
                              className="flex-1 min-w-0 h-6 px-1.5 bg-[#16181F] border border-[#4B5563] rounded-[2px] text-[11px] text-white focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setScriptModalState({
                                  open: true,
                                  initialScriptId: scr.id,
                                  initialShowBackpack: false,
                                })
                              }
                              title="Open script editor"
                              className={`flex-1 min-w-0 text-left text-[11px] truncate cursor-pointer hover:text-white ${
                                scr.enabled ? 'text-[#E5E7EB]' : 'text-[#6B7280] line-through'
                              }`}
                            >
                              {scr.name}
                            </button>
                          )}

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingScriptId(scr.id);
                                setScriptNameDraft(scr.name);
                              }}
                              title="Rename script"
                              aria-label={`Rename ${scr.name}`}
                              className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-white cursor-pointer"
                            >
                              <Pencil className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (idx === 0) return;
                                const next = [...scripts];
                                const [moved] = next.splice(idx, 1);
                                next.splice(idx - 1, 0, moved);
                                onChangeScripts(next);
                              }}
                              disabled={idx === 0}
                              title="Move up"
                              aria-label={`Move ${scr.name} up`}
                              className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (idx >= scripts.length - 1) return;
                                const next = [...scripts];
                                const [moved] = next.splice(idx, 1);
                                next.splice(idx + 1, 0, moved);
                                onChangeScripts(next);
                              }}
                              disabled={idx >= scripts.length - 1}
                              title="Move down"
                              aria-label={`Move ${scr.name} down`}
                              className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const copy = cloneObjectScript(scr);
                                const next = [...scripts];
                                next.splice(idx + 1, 0, copy);
                                onChangeScripts(next);
                              }}
                              title="Duplicate script"
                              aria-label={`Duplicate ${scr.name}`}
                              className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-white cursor-pointer"
                            >
                              <Copy className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                addScriptToBackpack(scr, name || meta.label);
                                setSavedBackpackFeedbackId(scr.id);
                                window.setTimeout(
                                  () => setSavedBackpackFeedbackId(null),
                                  1600
                                );
                              }}
                              title="Save to Backpack"
                              aria-label={`Save ${scr.name} to Backpack`}
                              className={`w-5 h-5 flex items-center justify-center rounded-[2px] cursor-pointer ${
                                savedBackpackFeedbackId === scr.id
                                  ? 'text-[#86EFAC]'
                                  : 'text-[#8B93A1] hover:text-white'
                              }`}
                            >
                              {savedBackpackFeedbackId === scr.id ? (
                                <Check className="w-2.5 h-2.5" />
                              ) : (
                                <Backpack className="w-2.5 h-2.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onChangeScripts(scripts.filter((item) => item.id !== scr.id))
                              }
                              title="Delete script"
                              aria-label={`Delete ${scr.name}`}
                              className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-[#FCA5A5] cursor-pointer"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Global Sync Actions (Instance Mode) */}
              {mode === 'instance' && (
                <section className="px-3.5 py-3 space-y-1.5">
                  <span className="block text-[10px] text-[#8B93A1]">Global Link</span>
                  <div className="flex flex-wrap gap-1.5">
                    {hasGlobal && onEditGlobalInMap && (
                      <button
                        type="button"
                        onClick={onEditGlobalInMap}
                        className="flex-1 min-w-[110px] h-7 px-2 inline-flex items-center justify-center gap-1 bg-[#1B1E26] hover:bg-[#252934] border border-[#2D313D] rounded-[3px] text-[10px] font-medium text-white cursor-pointer whitespace-nowrap"
                      >
                        <Globe className="w-3 h-3 text-[#9CA3AF]" aria-hidden="true" />
                        <span>Edit Global</span>
                      </button>
                    )}

                    {hasGlobal && onApplyToGlobal && (
                      <button
                        type="button"
                        onClick={onApplyToGlobal}
                        className="h-7 px-2.5 inline-flex items-center justify-center gap-1 bg-[#0E1014] hover:bg-[#1C1F27] border border-[#282B34] rounded-[3px] text-[10px] font-medium text-[#D1D5DB] hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        <span>Sync</span>
                      </button>
                    )}

                    {onSaveAsNewGlobal && (
                      <button
                        type="button"
                        onClick={onSaveAsNewGlobal}
                        title="Save as new global object"
                        className="h-7 px-2.5 inline-flex items-center justify-center gap-1 bg-[#0E1014] hover:bg-[#1C1F27] border border-[#282B34] rounded-[3px] text-[10px] font-medium text-[#D1D5DB] hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        <CopyPlus className="w-3 h-3 shrink-0" />
                        <span>New Global</span>
                      </button>
                    )}

                    {isOverridden && hasGlobal && onResetToGlobal && (
                      <button
                        type="button"
                        onClick={onResetToGlobal}
                        className="w-full h-7 px-2 inline-flex items-center justify-center gap-1 bg-[#0E1014] hover:bg-[#1C1F27] border border-[#282B34] rounded-[3px] text-[10px] font-medium text-[#9CA3AF] hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset to Global</span>
                      </button>
                    )}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>

      <CanvasSizeModal
        isOpen={isCanvasSizeOpen}
        initialConfig={DEFAULT_CANVAS_CONFIG}
        title="Canvas Size"
        onClose={() => setIsCanvasSizeOpen(false)}
        onConfirm={(cfg) => {
          setIsCanvasSizeOpen(false);
          setDrawingEditorState({ open: true, config: cfg, editingAsset: null });
        }}
      />

      {drawingEditorState.open && (
        <DrawingEditor
          initialConfig={drawingEditorState.config}
          editingAsset={drawingEditorState.editingAsset}
          onClose={() =>
            setDrawingEditorState({
              open: false,
              config: DEFAULT_CANVAS_CONFIG,
              editingAsset: null,
            })
          }
          onSave={async (payload) => {
            const now = new Date().toISOString();
            const existing = drawingEditorState.editingAsset;
            const savedImage: UniversalAsset = {
              id: payload.id ?? `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              kind: 'image',
              name: payload.name,
              dataUrl: payload.dataUrl,
              width: payload.width,
              height: payload.height,
              canvasType: payload.canvasType,
              cellsX: payload.cellsX,
              cellsY: payload.cellsY,
              createdAt: existing?.createdAt ?? now,
              updatedAt: now,
            };
            await onSaveAsset(savedImage);
            await applySpriteWithAutoBounds(savedImage.id, savedImage.dataUrl, true);
            setDrawingEditorState({
              open: false,
              config: DEFAULT_CANVAS_CONFIG,
              editingAsset: null,
            });
            setShowExistingPicker(false);
          }}
        />
      )}

      {onChangeScripts && (
        <ScriptEditorModal
          isOpen={scriptModalState.open}
          ownerLabel={name || meta.label}
          scripts={scripts}
          initialScriptId={scriptModalState.initialScriptId}
          initialShowBackpack={scriptModalState.initialShowBackpack}
          onChangeScripts={onChangeScripts}
          onClose={() =>
            setScriptModalState({
              open: false,
              initialScriptId: null,
              initialShowBackpack: false,
            })
          }
        />
      )}

      {onChangeAnimations && (
        <AnimationEditorModal
          isOpen={animModalState.open}
          objectName={name || meta.label}
          objectType={objectType}
          initialAnimations={animations}
          initialClipKey={animModalState.initialClipKey}
          defaultSpriteAssetId={spriteAssetId}
          allAssets={allAssets}
          textureFilter={textureFilter}
          onSaveAsset={onSaveAsset}
          onApply={(nextAnims) => {
            onChangeAnimations(nextAnims);
            setAnimModalState({ open: false });
          }}
          onClose={() => setAnimModalState({ open: false })}
        />
      )}
    </>
  );
}
