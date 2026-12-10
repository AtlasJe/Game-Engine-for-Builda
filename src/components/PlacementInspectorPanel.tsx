import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Backpack,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  Code2,
  Copy,
  CopyPlus,
  Crosshair,
  Film,
  Globe,
  Images,
  Layers,
  LocateFixed,
  Magnet,
  Maximize2,
  Minimize2,
  Move,
  Pencil,
  Plus,
  Puzzle,
  RotateCcw,
  Scan,
  Search,
  Shield,
  Sliders,
  Square,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CanvasConfig,
  CharacterConfig,
  CharacterMovementPattern,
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
  ScriptTriggerType,
  TextureFitMode,
  UniversalAsset,
} from '../types/asset';
import type {
  GameTeam,
  GameVariable,
  GameVariableTable,
  MapLayer,
  TextureFilter,
} from '../types/project';
import {
  getAnimationClipsList,
  getTotalAnimationFrameCount,
} from '../utils/animations';
import { readImageFileWithDimensions } from '../utils/audio';
import {
  BUILTIN_COMPONENT_CATALOG,
  formatComponentSettingLabel,
} from '../utils/components';
import {
  CHARACTER_MOVEMENT_PATTERNS,
  HITBOX_PRESETS_3X3,
  OBJECT_TYPE_OPTIONS,
  TEAM_COLOR_PALETTE,
  TEXTURE_FIT_OPTIONS,
  computeAutoCollisionBoxFromDataUrl,
  createGameTeam,
  getDefaultCollisionBox,
  getObjectTypeMeta,
  normalizeCharacterConfig,
  normalizeChildObjects,
  normalizeCollisionBox,
  normalizeHitboxes,
  normalizeLocalAttributes,
} from '../utils/objects';
import {
  addScriptToBackpack,
  cloneObjectScript,
  createObjectScript,
} from '../utils/scripts';
import { AddComponentModal } from './AddComponentModal';
import { AnimationEditorModal } from './AnimationEditorModal';
import { CanvasSizeModal } from './CanvasSizeModal';
import { DrawingEditor } from './DrawingEditor';
import type { ActiveColliderTarget } from './MapColliderOverlay';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';
import { ScriptEditorModal } from './ScriptEditorModal';

export type InspectorTab = 'general' | 'colliders';

interface PlacementInspectorPanelProps {
  mode: 'global' | 'instance';
  layout?: 'vertical' | 'horizontal';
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
  localAttributes?: ObjectLocalAttribute[];
  onChangeLocalAttributes?: (next: ObjectLocalAttribute[]) => void;
  animations?: ObjectAnimationsConfig;
  onChangeAnimations?: (next: ObjectAnimationsConfig) => void;

  // Builda Basic Attributes & Components
  description?: string;
  onChangeDescription?: (next: string) => void;
  tintColor?: string;
  onChangeTintColor?: (next: string) => void;
  opacity?: number;
  onChangeOpacity?: (next: number) => void;
  textureFit?: TextureFitMode;
  onChangeTextureFit?: (next: TextureFitMode) => void;
  team?: ObjectTeam;
  onChangeTeam?: (next: ObjectTeam) => void;
  teams?: GameTeam[];
  onCreateTeam?: (team: GameTeam) => void;
  enabled?: boolean;
  onChangeEnabled?: (next: boolean) => void;
  blockBullets?: boolean;
  onChangeBlockBullets?: (next: boolean) => void;
  childObjects?: ChildObjectAttachment[];
  onChangeChildObjects?: (next: ChildObjectAttachment[]) => void;
  components?: ObjectComponentInstance[];
  onChangeComponents?: (next: ObjectComponentInstance[]) => void;
  customComponents?: CustomComponentDefinition[];
  onSaveCustomComponent?: (def: CustomComponentDefinition) => void;
  variables?: GameVariable[];
  variableTables?: GameVariableTable[];
  mapNames?: string[];
  uiElementNames?: string[];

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
  onFocusInstance?: () => void;
  isDockExpanded?: boolean;
  onToggleDockExpanded?: () => void;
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
  layout = 'vertical',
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
  localAttributes = [],
  onChangeLocalAttributes,
  animations = {},
  onChangeAnimations,
  description = '',
  onChangeDescription,
  tintColor = '#FFFFFF',
  onChangeTintColor,
  opacity = 100,
  onChangeOpacity,
  textureFit = 'stretch',
  onChangeTextureFit,
  team = '',
  onChangeTeam,
  teams = [],
  onCreateTeam,
  enabled = true,
  onChangeEnabled,
  blockBullets,
  onChangeBlockBullets,
  childObjects = [],
  onChangeChildObjects,
  components = [],
  onChangeComponents,
  customComponents = [],
  onSaveCustomComponent,
  variables = [],
  variableTables = [],
  mapNames = [],
  uiElementNames = [],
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
  onFocusInstance,
  isDockExpanded = false,
  onToggleDockExpanded,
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
    initialClipId?: string;
  }>({
    open: false,
  });
  const [isAddComponentOpen, setIsAddComponentOpen] = useState(false);
  const [showChildPicker, setShowChildPicker] = useState(false);
  const [expandedComponentId, setExpandedComponentId] = useState<string | null>(null);
  const [showQuickTeamForm, setShowQuickTeamForm] = useState(false);
  const [quickTeamName, setQuickTeamName] = useState('');
  const [quickTeamColor, setQuickTeamColor] = useState<string>(TEAM_COLOR_PALETTE[0]);
  const [newAttrName, setNewAttrName] = useState('');
  const [newAttrType, setNewAttrType] = useState<ObjectLocalAttribute['type']>('number');

  const [openSections, setOpenSections] = useState({
    placement: true,
    attributes: true,
    localAttributes: true,
    sprite: true,
    movement: true,
    animations: true,
    components: true,
    scripts: true,
    collisionBox: true,
    hitboxes: true,
  });
  const toggleSection = (key: keyof typeof openSections) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const openOrCreateTriggerScript = (trigger: ScriptTriggerType, scriptLabel: string) => {
    if (!onChangeScripts) return;
    const existing = scripts.find((s) => s.events.some((ev) => ev.trigger === trigger));
    if (existing) {
      setScriptModalState({
        open: true,
        initialScriptId: existing.id,
        initialShowBackpack: false,
      });
      return;
    }
    const created = createObjectScript(scriptLabel, true, trigger);
    onChangeScripts([...scripts, created]);
    setScriptModalState({
      open: true,
      initialScriptId: created.id,
      initialShowBackpack: false,
    });
  };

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
    if (
      (objectType === 'character' || objectType === 'prop') &&
      forceAutoForCharacter
    ) {
      const autoCb = await computeAutoCollisionBoxFromDataUrl(dataUrl, objectType);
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

  const isHorizontal = layout === 'horizontal';

  const identityHeader = isHorizontal ? (
    <div className="px-3.5 py-2.5 bg-[#171A23] border-b border-white/8 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
      {/* Left: Sprite + Full Name + Clean Subtitle */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={openDrawEditor}
          title={assignedDrawing ? 'Edit drawing' : 'Draw sprite'}
          className="m3-motion m3-press w-10 h-10 rounded-xl bg-[#1E222E] ring-1 ring-white/10 hover:ring-[#A8C7FA]/60 overflow-hidden shrink-0 flex items-center justify-center p-1 cursor-pointer"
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
            <ObjectTypeGlyph type={objectType} className="w-4 h-4 text-black" />
          )}
        </button>

        <div className="min-w-0 space-y-0.5">
          <input
            id="inspector-obj-name"
            type="text"
            value={name}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder={meta.defaultName}
            maxLength={48}
            aria-label="Object name"
            className="w-44 sm:w-56 h-7 px-2.5 bg-[#11131A]/75 hover:bg-[#11131A] focus:bg-[#11131A] border border-transparent focus:border-[#A8C7FA] rounded-xl font-display text-[13px] font-semibold text-[#E4E6F0] placeholder:text-[#7E869B] focus:outline-none"
          />
          <div className="px-1 text-[11px] text-[#9CA4BA] whitespace-nowrap truncate max-w-[260px]">
            {metaSubtitle}
          </div>
        </div>
      </div>

      {/* Center: M3 Expressive Segmented Capsule */}
      <div className="inline-flex items-center bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5 shrink-0">
        <button
          type="button"
          onClick={() => onChangeTab('general')}
          className={`m3-motion px-3.5 py-1.5 text-[11px] font-semibold rounded-full whitespace-nowrap cursor-pointer ${
            activeTab === 'general' || objectType === 'decoration'
              ? 'bg-[#244075] text-[#D6E3FF]'
              : 'text-[#9CA4BA] hover:text-white'
          }`}
        >
          Properties
        </button>
        {objectType !== 'decoration' && (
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
            className={`m3-motion px-3.5 py-1.5 text-[11px] font-semibold rounded-full whitespace-nowrap cursor-pointer ${
              activeTab === 'colliders'
                ? 'bg-[#244075] text-[#D6E3FF]'
                : 'text-[#9CA4BA] hover:text-white'
            }`}
          >
            {hitboxes.length > 0 ? `Colliders · ${hitboxes.length}` : 'Colliders'}
          </button>
        )}
      </div>

      {/* Right: Global Sync Pills + Instance Actions */}
      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
        {mode === 'instance' && (
          <div className="flex items-center gap-1">
            {hasGlobal && onEditGlobalInMap && (
              <button
                type="button"
                onClick={onEditGlobalInMap}
                className="m3-motion m3-press h-7 px-2.5 inline-flex items-center gap-1 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3 h-3 text-[#A8C7FA]" aria-hidden="true" />
                <span>Edit Global</span>
              </button>
            )}
            {hasGlobal && onApplyToGlobal && (
              <button
                type="button"
                onClick={onApplyToGlobal}
                className="m3-motion m3-press h-7 px-2.5 inline-flex items-center gap-1 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer whitespace-nowrap"
              >
                <span>Sync</span>
              </button>
            )}
            {onSaveAsNewGlobal && (
              <button
                type="button"
                onClick={onSaveAsNewGlobal}
                title="Save as new global object"
                className="m3-motion m3-press h-7 px-2.5 inline-flex items-center gap-1 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer whitespace-nowrap"
              >
                <CopyPlus className="w-3 h-3 shrink-0 text-[#A8C7FA]" />
                <span>New Global</span>
              </button>
            )}
            {isOverridden && hasGlobal && onResetToGlobal && (
              <button
                type="button"
                onClick={onResetToGlobal}
                title="Reset overrides to global"
                className="m3-motion m3-press h-7 px-2.5 inline-flex items-center gap-1 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#9CA4BA] hover:text-white cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-1 pl-1 border-l border-white/10">
          {mode === 'instance' && onFocusInstance && (
            <button
              type="button"
              onClick={onFocusInstance}
              title="Focus on map (F)"
              aria-label="Focus object on map"
              className="m3-motion m3-press w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
            </button>
          )}
          {mode === 'instance' && onDuplicateInstance && (
            <button
              type="button"
              onClick={onDuplicateInstance}
              title="Duplicate (Ctrl+D)"
              aria-label="Duplicate object"
              className="m3-motion m3-press w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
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
              className="m3-motion m3-press w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onToggleDockExpanded && (
            <button
              type="button"
              onClick={onToggleDockExpanded}
              title={isDockExpanded ? 'Compact panel' : 'Expand panel'}
              aria-label={isDockExpanded ? 'Compact panel' : 'Expand panel'}
              className="m3-motion m3-press w-7 h-7 hidden md:flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
            >
              {isDockExpanded ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Deselect & return to Global Objects (Esc)"
              aria-label="Deselect object"
              className="m3-motion m3-press w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  ) : (
    <div className="px-4 pt-3.5 pb-3 border-b border-white/8 space-y-3 shrink-0">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={openDrawEditor}
          title={assignedDrawing ? 'Edit drawing' : 'Draw sprite'}
          className="m3-motion m3-press w-11 h-11 rounded-2xl bg-[#1E222E] ring-1 ring-white/10 hover:ring-[#A8C7FA]/60 overflow-hidden shrink-0 flex items-center justify-center p-1 cursor-pointer"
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
            <ObjectTypeGlyph type={objectType} className="w-5 h-5 text-black" />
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
            className="w-full h-7 px-2 -ml-2 bg-transparent hover:bg-[#1E222E] focus:bg-[#11131A] border border-transparent focus:border-[#A8C7FA] rounded-xl font-display text-sm font-semibold text-[#E4E6F0] placeholder:text-[#7E869B] focus:outline-none truncate"
          />
          <div className="text-[11px] text-[#9CA4BA] truncate">{metaSubtitle}</div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0 -mr-1">
          {mode === 'instance' && onFocusInstance && (
            <button
              type="button"
              onClick={onFocusInstance}
              title="Focus on map (F)"
              aria-label="Focus object on map"
              className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
            </button>
          )}
          {mode === 'instance' && onDuplicateInstance && (
            <button
              type="button"
              onClick={onDuplicateInstance}
              title="Duplicate (Ctrl+D)"
              aria-label="Duplicate object"
              className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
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
              className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Deselect (Esc)"
              aria-label="Deselect object"
              className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {canChangeType && onChangeType && (
        <div className="grid grid-cols-4 bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5">
          {OBJECT_TYPE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeType(opt.id)}
              className={`m3-motion py-1 text-[10px] font-semibold rounded-full cursor-pointer truncate whitespace-nowrap ${
                objectType === opt.id
                  ? 'bg-[#244075] text-[#D6E3FF]'
                  : 'text-[#9CA4BA] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const subTabsBar =
    objectType !== 'decoration' ? (
      <div className="px-3.5 py-2 border-b border-white/8 bg-[#171A23] shrink-0">
        <div className="grid grid-cols-2 bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5">
          <button
            type="button"
            onClick={() => onChangeTab('general')}
            className={`m3-motion py-1.5 text-[11px] font-semibold rounded-full whitespace-nowrap cursor-pointer ${
              activeTab === 'general'
                ? 'bg-[#244075] text-[#D6E3FF]'
                : 'text-[#9CA4BA] hover:text-white'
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
            className={`m3-motion py-1.5 text-[11px] font-semibold rounded-full whitespace-nowrap cursor-pointer ${
              activeTab === 'colliders'
                ? 'bg-[#244075] text-[#D6E3FF]'
                : 'text-[#9CA4BA] hover:text-white'
            }`}
          >
            {hitboxes.length > 0 ? `Colliders · ${hitboxes.length}` : 'Colliders'}
          </button>
        </div>
      </div>
    ) : null;

  const cardShellClass =
    'rounded-[20px] bg-[#1E222E] ring-1 ring-white/8 overflow-hidden';

  const rowClass = 'flex items-center justify-between gap-3 min-h-8';
  const rowLabelClass = 'text-xs text-[#C4C9DB] shrink-0';

  const collisionBoxSection = (
    <section className={cardShellClass}>
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            toggleSection('collisionBox');
            onChangeActiveCollider({ kind: 'collision' });
          }}
          className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
            openSections.collisionBox ? 'text-[#A8C7FA]' : 'text-[#E4E6F0]'
          }`}
        >
          {openSections.collisionBox ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <Shield className="w-3.5 h-3.5 text-[#7DD3FC] shrink-0" aria-hidden="true" />
          <span>Collision Box</span>
        </button>

        <div className="flex items-center gap-1.5">
          {assignedDrawing && (
            <button
              type="button"
              onClick={handleAutoFitBorders}
              title="Auto-fit collision box to visible sprite borders"
              className="m3-motion m3-press inline-flex items-center gap-1 h-6 px-2.5 text-[10px] font-semibold text-[#D6E3FF] bg-[#244075] hover:bg-[#2E508F] rounded-full cursor-pointer whitespace-nowrap"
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
            className="m3-motion w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#2B3142] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
          </button>

          <label className="inline-flex items-center gap-1.5 pl-1 text-[11px] text-[#DAE2F9] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={collisionBox.enabled}
              onChange={(e) => {
                onChangeCollisionBox({ ...collisionBox, enabled: e.target.checked });
                if (e.target.checked) onChangeActiveCollider({ kind: 'collision' });
              }}
              className="w-3.5 h-3.5 accent-[#A8C7FA] cursor-pointer"
            />
            <span>Solid</span>
          </label>
        </div>
      </div>

      {openSections.collisionBox && (
        <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/6 space-y-2.5">
          <div className={rowClass}>
            <span className={rowLabelClass}>Shape</span>
            <div className="w-40 grid grid-cols-2 bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5">
              <button
                type="button"
                onClick={() => {
                  onChangeActiveCollider({ kind: 'collision' });
                  onChangeCollisionBox(
                    normalizeCollisionBox({ ...collisionBox, shape: 'box' }, objectType)
                  );
                }}
                className={`m3-motion py-1 inline-flex items-center justify-center gap-1 text-[11px] font-medium rounded-full cursor-pointer ${
                  collisionBox.shape === 'box'
                    ? 'bg-[#244075] text-[#D6E3FF]'
                    : 'text-[#9CA4BA] hover:text-white'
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
                className={`m3-motion py-1 inline-flex items-center justify-center gap-1 text-[11px] font-medium rounded-full cursor-pointer ${
                  collisionBox.shape === 'circle'
                    ? 'bg-[#244075] text-[#D6E3FF]'
                    : 'text-[#9CA4BA] hover:text-white'
                }`}
              >
                <Circle className="w-3 h-3" aria-hidden="true" />
                <span>Circle</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-0.5">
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
                <span className="block text-[10px] text-[#9CA4BA]">{field.label}</span>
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
                  className="w-full h-8 px-1.5 bg-[#11131A] border border-white/10 rounded-full text-[11px] font-mono tabular-nums text-[#E4E6F0] text-center focus:outline-none focus:border-[#A8C7FA]"
                />
              </label>
            ))}
          </div>

          <div className="pt-1 space-y-1.5">
            <span className="block text-[10px] font-medium text-[#9CA4BA]">Quick 3×3 Alignment</span>
            <div className="grid grid-cols-3 gap-1 w-28">
              {HITBOX_PRESETS_3X3.map((preset) => {
                const isActive =
                  collisionBox.shape === 'box' &&
                  collisionBox.x === preset.x &&
                  collisionBox.y === preset.y &&
                  collisionBox.width === preset.width &&
                  collisionBox.height === preset.height;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.label}
                    aria-label={`Set hitbox ${preset.label}`}
                    onClick={() => {
                      onChangeActiveCollider({ kind: 'collision' });
                      onChangeCollisionBox({
                        shape: 'box',
                        x: preset.x,
                        y: preset.y,
                        width: preset.width,
                        height: preset.height,
                        enabled: collisionBox.enabled,
                      });
                    }}
                    className={`m3-motion h-6 rounded-lg border flex items-center justify-center cursor-pointer ${
                      isActive
                        ? 'bg-[#244075] border-[#A8C7FA] text-[#D6E3FF]'
                        : 'bg-[#11131A] border-white/10 text-[#7E869B] hover:border-white/25'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-[2px] bg-current" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );

  const hitboxesSection = (
    <section className={cardShellClass}>
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => toggleSection('hitboxes')}
          className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
            openSections.hitboxes ? 'text-[#FBBF24]' : 'text-[#E4E6F0]'
          }`}
        >
          {openSections.hitboxes ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <Target className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" aria-hidden="true" />
          <span>Hitboxes ({hitboxes.length})</span>
        </button>
        <button
          type="button"
          onClick={handleAddHitbox}
          className="m3-motion m3-press inline-flex items-center gap-1 h-6 px-2.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-[10px] font-semibold rounded-full cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
          <span>Add</span>
        </button>
      </div>

      {openSections.hitboxes && (
        <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/6 space-y-2.5">
          {hitboxes.length === 0 ? (
            <p className="text-[11px] text-[#9CA4BA]">
              No hitboxes yet. Add named detection regions to adjust them directly on the map.
            </p>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {hitboxes.map((hb) => {
                  const active =
                    activeCollider?.kind === 'hitbox' && activeCollider.id === hb.id;
                  return (
                    <button
                      key={hb.id}
                      type="button"
                      onClick={() => onChangeActiveCollider({ kind: 'hitbox', id: hb.id })}
                      className={`m3-motion inline-flex items-center gap-1 h-7 px-3 rounded-full text-[11px] font-mono cursor-pointer ${
                        active
                          ? 'bg-[#3D2E14] ring-1 ring-[#F59E0B] text-[#FDE68A]'
                          : 'bg-[#11131A] ring-1 ring-white/8 text-[#9CA4BA] hover:text-white'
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
                      className="flex-1 min-w-0 h-8 px-3 bg-[#11131A] border border-white/10 rounded-full text-xs font-mono text-[#E4E6F0] focus:outline-none focus:border-[#F59E0B]"
                    />
                    <div className="grid grid-cols-2 h-8 bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5 shrink-0">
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
                        className={`w-8 flex items-center justify-center rounded-full cursor-pointer ${
                          selectedHitbox.shape === 'box'
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'text-[#9CA4BA] hover:text-white'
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
                        className={`w-8 flex items-center justify-center rounded-full cursor-pointer ${
                          selectedHitbox.shape === 'circle'
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'text-[#9CA4BA] hover:text-white'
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
                      className="m3-motion w-8 h-8 flex items-center justify-center rounded-full bg-[#5C1E24] hover:bg-[#70262D] text-[#FFDAD6] cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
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
                        <span className="block text-[10px] text-[#9CA4BA]">{field.label}</span>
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
                          className="w-full h-8 px-1.5 bg-[#11131A] border border-white/10 rounded-full text-[11px] font-mono tabular-nums text-[#E4E6F0] text-center focus:outline-none focus:border-[#F59E0B]"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );

  const placementSection =
    mode === 'instance' ? (
      <section className={cardShellClass}>
        <button
          type="button"
          onClick={() => toggleSection('placement')}
          className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer ${
            openSections.placement ? 'text-[#A8C7FA]' : 'text-[#E4E6F0]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {openSections.placement ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>Basic & Size</span>
          </span>
          {widthPx !== undefined && heightPx !== undefined && (
            <span className="text-[10px] font-mono tabular-nums text-[#9CA4BA] font-normal">
              {widthPx}×{heightPx}
            </span>
          )}
        </button>

        {openSections.placement && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-white/6 space-y-2.5">
            {layers.length > 0 && onChangeLayerId && (
              <div className={rowClass}>
                <label htmlFor="inspector-layer-select" className={rowLabelClass}>
                  Layer
                </label>
                <select
                  id="inspector-layer-select"
                  value={layerId}
                  onChange={(e) => onChangeLayerId(e.target.value)}
                  className="w-40 sm:w-44 h-8 px-3 bg-[#11131A] border border-white/10 rounded-full text-xs text-[#E4E6F0] focus:outline-none focus:border-[#A8C7FA]"
                >
                  {layers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {onToggleMainActor && (
              <div className={rowClass}>
                <span className={rowLabelClass}>Main Actor</span>
                <button
                  type="button"
                  onClick={onToggleMainActor}
                  className={`m3-motion m3-press w-40 sm:w-44 h-8 px-3 rounded-full text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    isMainActor
                      ? 'bg-[#244075] text-[#D6E3FF] ring-1 ring-[#A8C7FA]/40'
                      : 'bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] hover:text-white'
                  }`}
                >
                  <Crosshair className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{isMainActor ? 'Main · Unlink' : 'Set Main'}</span>
                </button>
              </div>
            )}

            {objectType !== 'block' && onChangeSnapToGrid && (
              <div className={rowClass}>
                <span className={rowLabelClass}>Placement</span>
                <div className="w-40 sm:w-44 grid grid-cols-2 bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5">
                  <button
                    type="button"
                    onClick={() => onChangeSnapToGrid(true)}
                    className={`m3-motion inline-flex items-center justify-center gap-1 py-1 text-[10px] rounded-full cursor-pointer ${
                      snapToGrid ? 'bg-[#244075] text-[#D6E3FF] font-semibold' : 'text-[#9CA4BA]'
                    }`}
                  >
                    <Magnet className="w-2.5 h-2.5" />
                    <span>Grid</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeSnapToGrid(false)}
                    className={`m3-motion inline-flex items-center justify-center gap-1 py-1 text-[10px] rounded-full cursor-pointer ${
                      !snapToGrid ? 'bg-[#244075] text-[#D6E3FF] font-semibold' : 'text-[#9CA4BA]'
                    }`}
                  >
                    <Move className="w-2.5 h-2.5" />
                    <span>Free</span>
                  </button>
                </div>
              </div>
            )}

            {widthPx !== undefined && heightPx !== undefined && (
              <>
                <div className={rowClass}>
                  <span className={rowLabelClass}>Size (px)</span>
                  {objectType !== 'block' && onChangeDimensions ? (
                    <div className="w-40 sm:w-44 flex items-center gap-1.5">
                      <input
                        type="number"
                        min={8}
                        max={gridSize * 16}
                        value={widthPx}
                        onChange={(e) => onChangeDimensions(Number(e.target.value), heightPx)}
                        aria-label="Width px"
                        className="w-full h-8 px-1.5 bg-[#11131A] border border-white/10 rounded-full text-[11px] font-mono tabular-nums text-[#E4E6F0] text-center focus:outline-none focus:border-[#A8C7FA]"
                      />
                      <span className="text-[11px] text-[#7E869B]">×</span>
                      <input
                        type="number"
                        min={8}
                        max={gridSize * 16}
                        value={heightPx}
                        onChange={(e) => onChangeDimensions(widthPx, Number(e.target.value))}
                        aria-label="Height px"
                        className="w-full h-8 px-1.5 bg-[#11131A] border border-white/10 rounded-full text-[11px] font-mono tabular-nums text-[#E4E6F0] text-center focus:outline-none focus:border-[#A8C7FA]"
                      />
                    </div>
                  ) : (
                    <span className="text-xs font-mono tabular-nums text-[#DAE2F9]">
                      {widthPx} × {heightPx} px
                    </span>
                  )}
                </div>

                {onQuickScale && (
                  <div className={rowClass}>
                    <span className={rowLabelClass}>Scale</span>
                    <div className="w-40 sm:w-44 grid grid-cols-3 gap-1">
                      {[1, 2, 3].map((scale) => {
                        const targetPx = gridSize * scale;
                        const active = widthPx === targetPx && heightPx === targetPx;
                        return (
                          <button
                            key={scale}
                            type="button"
                            onClick={() => onQuickScale(scale)}
                            className={`m3-motion m3-press h-7 text-[10px] font-mono tabular-nums rounded-full cursor-pointer ${
                              active
                                ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                                : 'bg-[#262B3A] text-[#DAE2F9] hover:bg-[#303749]'
                            }`}
                          >
                            {scale}×
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    ) : null;

  const spriteSection = (
    <section className={cardShellClass}>
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => toggleSection('sprite')}
          className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer min-w-0 ${
            openSections.sprite ? 'text-[#A8C7FA]' : 'text-[#E4E6F0]'
          }`}
        >
          {openSections.sprite ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">
            {assignedDrawing ? `Texture · ${assignedDrawing.name}` : 'Texture / Sprite'}
          </span>
        </button>

        {assignedDrawing && (
          <button
            type="button"
            onClick={() => onChangeSpriteAssetId(undefined)}
            className="text-[11px] text-[#9CA4BA] hover:text-[#FFB4AB] cursor-pointer shrink-0"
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

      {openSections.sprite && (
        <div className="px-3.5 pb-3.5 pt-2.5 border-t border-white/6 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openDrawEditor}
              className="m3-motion m3-press flex-1 h-8 px-3 inline-flex items-center justify-center gap-1.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] rounded-full text-[11px] font-semibold text-[#062E6F] cursor-pointer whitespace-nowrap"
            >
              <Pencil className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{assignedDrawing ? 'Edit Draw' : 'Draw'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowExistingPicker((v) => !v)}
              className={`m3-motion m3-press h-8 px-3 inline-flex items-center justify-center gap-1 rounded-full text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                showExistingPicker
                  ? 'bg-[#244075] text-[#D6E3FF]'
                  : 'bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9]'
              }`}
            >
              <Images className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Library</span>
            </button>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              title="Import image file"
              className="m3-motion m3-press h-8 px-3 inline-flex items-center justify-center gap-1 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] cursor-pointer whitespace-nowrap"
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
                className="m3-motion m3-press w-8 h-8 inline-flex items-center justify-center bg-[#262B3A] hover:bg-[#303749] rounded-full text-[#DAE2F9] cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {spriteError && (
            <p className="text-[11px] text-[#FFB4AB]" role="alert">
              {spriteError}
            </p>
          )}

          {showExistingPicker && (
            <div className="pt-1 space-y-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#9CA4BA] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={existingSearch}
                  onChange={(e) => setExistingSearch(e.target.value)}
                  placeholder="Search drawings..."
                  className="w-full h-8 pl-8 pr-3 bg-[#11131A] border border-white/10 rounded-full text-[11px] text-[#E4E6F0] placeholder:text-[#7E869B] focus:outline-none focus:border-[#A8C7FA]"
                />
              </div>

              {drawingAssets.length === 0 ? (
                <p className="text-[11px] text-[#9CA4BA] py-2 text-center">
                  No drawings yet.
                </p>
              ) : (
                <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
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
                        className={`m3-motion relative aspect-square rounded-xl p-1.5 bg-[#11131A] flex items-center justify-center cursor-pointer ${
                          isSelected
                            ? 'ring-2 ring-[#A8C7FA]'
                            : 'ring-1 ring-white/8 hover:ring-white/25'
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
                          <span className="absolute top-1 right-1 w-4 h-4 bg-[#A8C7FA] text-[#062E6F] rounded-full flex items-center justify-center">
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
        </div>
      )}
    </section>
  );

  const movementSection =
    objectType === 'character' || objectType === 'prop' ? (
      <section className={cardShellClass}>
        <button
          type="button"
          onClick={() => toggleSection('movement')}
          className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer ${
            openSections.movement ? 'text-[#A8C7FA]' : 'text-[#E4E6F0]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {openSections.movement ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>Movement</span>
          </span>
          <span className="text-[10px] font-mono text-[#9CA4BA] font-normal capitalize">
            {characterConfig.controlMode === 'none'
              ? 'Static'
              : `${characterConfig.perspective} · ${characterConfig.controlMode}`}
          </span>
        </button>

        {openSections.movement && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-white/6 space-y-2.5">
            <div className={rowClass}>
              <span className={rowLabelClass}>Control</span>
              <div className="w-44 sm:w-48 grid grid-cols-3 ring-1 ring-white/8 rounded-full bg-[#11131A] p-0.5">
                {(
                  [
                    { id: 'none', label: 'Static' },
                    { id: 'player', label: 'Player' },
                    { id: 'movement', label: 'Pattern' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onChangeCharacterConfig(
                        normalizeCharacterConfig(
                          { ...characterConfig, controlMode: opt.id },
                          objectType
                        )
                      )
                    }
                    className={`m3-motion py-1 text-[10px] font-semibold rounded-full cursor-pointer truncate ${
                      characterConfig.controlMode === opt.id
                        ? 'bg-[#244075] text-[#D6E3FF]'
                        : 'text-[#9CA4BA] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {characterConfig.controlMode === 'none' ? (
              <p className="text-[11px] text-[#9CA4BA] leading-relaxed">
                Static by default. Switch to Player or Pattern to move as a character, or move it with Scripts / Physics.
              </p>
            ) : (
              <>
                <div className={rowClass}>
                  <span className={rowLabelClass}>Perspective</span>
                  <div className="w-40 sm:w-44 grid grid-cols-2 ring-1 ring-white/8 rounded-full bg-[#11131A] p-0.5">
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
                            normalizeCharacterConfig(
                              { ...characterConfig, perspective: opt.id },
                              objectType
                            )
                          )
                        }
                        className={`m3-motion py-1 text-[10px] font-semibold rounded-full cursor-pointer truncate ${
                          characterConfig.perspective === opt.id
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'text-[#9CA4BA] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {characterConfig.controlMode === 'movement' && (
                  <div className={rowClass}>
                    <span className={rowLabelClass}>Pattern</span>
                    <select
                      value={characterConfig.movementPattern}
                      onChange={(e) =>
                        onChangeCharacterConfig(
                          normalizeCharacterConfig(
                            {
                              ...characterConfig,
                              movementPattern: e.target.value as CharacterMovementPattern,
                            },
                            objectType
                          )
                        )
                      }
                      aria-label="Movement pattern"
                      className="w-40 sm:w-44 h-8 px-3 bg-[#11131A] border border-white/10 rounded-full text-xs text-[#E4E6F0] focus:outline-none focus:border-[#A8C7FA]"
                    >
                      {CHARACTER_MOVEMENT_PATTERNS.map((pat) => (
                        <option key={pat.id} value={pat.id}>
                          {pat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className={rowClass}>
                  <span className={rowLabelClass}>Move Speed</span>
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
                      onChangeCharacterConfig(
                        normalizeCharacterConfig(characterConfig, objectType)
                      )
                    }
                    aria-label="Move speed"
                    className="w-40 sm:w-44 h-8 px-3 bg-[#11131A] border border-white/10 rounded-full text-xs font-mono tabular-nums text-[#E4E6F0] text-center focus:outline-none focus:border-[#A8C7FA]"
                  />
                </div>

                {characterConfig.perspective === 'platformer' ? (
                  <>
                    <div className={rowClass}>
                      <span className={rowLabelClass}>Jump Force</span>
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
                          onChangeCharacterConfig(
                            normalizeCharacterConfig(characterConfig, objectType)
                          )
                        }
                        aria-label="Jump force"
                        className="w-40 sm:w-44 h-8 px-3 bg-[#11131A] border border-white/10 rounded-full text-xs font-mono tabular-nums text-[#E4E6F0] text-center focus:outline-none focus:border-[#A8C7FA]"
                      />
                    </div>

                    <div className={rowClass}>
                      <span className={rowLabelClass}>Gravity</span>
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
                          onChangeCharacterConfig(
                            normalizeCharacterConfig(characterConfig, objectType)
                          )
                        }
                        aria-label="Gravity"
                        className="w-40 sm:w-44 h-8 px-3 bg-[#11131A] border border-white/10 rounded-full text-xs font-mono tabular-nums text-[#E4E6F0] text-center focus:outline-none focus:border-[#A8C7FA]"
                      />
                    </div>
                  </>
                ) : (
                  <div className={rowClass}>
                    <span className={rowLabelClass}>Directions</span>
                    <div className="w-40 sm:w-44 grid grid-cols-2 h-8 ring-1 ring-white/8 rounded-full bg-[#11131A] p-0.5">
                      {(['8-way', '4-way'] as const).map((dir) => (
                        <button
                          key={dir}
                          type="button"
                          onClick={() =>
                            onChangeCharacterConfig(
                              normalizeCharacterConfig(
                                { ...characterConfig, directions: dir },
                                objectType
                              )
                            )
                          }
                          className={`m3-motion text-[10px] font-mono rounded-full cursor-pointer ${
                            characterConfig.directions === dir
                              ? 'bg-[#244075] text-[#D6E3FF]'
                              : 'text-[#9CA4BA] hover:text-white'
                          }`}
                        >
                          {dir === '8-way' ? '8-Way' : '4-Way'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </section>
    ) : null;

  const animClips = useMemo(() => getAnimationClipsList(animations), [animations]);

  const animationsSection =
    (objectType === 'decoration' || objectType === 'prop' || objectType === 'character') &&
    onChangeAnimations ? (
      <section className={cardShellClass}>
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => toggleSection('animations')}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
              openSections.animations ? 'text-[#DFB8F5]' : 'text-[#E4E6F0]'
            }`}
          >
            {openSections.animations ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <Film className="w-3.5 h-3.5 text-[#DFB8F5] shrink-0" aria-hidden="true" />
            <span>
              Animations ({animClips.length} · {getTotalAnimationFrameCount(animations)}f)
            </span>
          </button>
          <button
            type="button"
            onClick={() =>
              setAnimModalState({
                open: true,
                initialClipId: animClips[0]?.id,
              })
            }
            className="m3-motion m3-press h-6 px-2.5 bg-[#262B3A] hover:bg-[#303749] text-[#D6E3FF] rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap"
          >
            {animClips.length > 0 ? 'Edit Clips' : '+ Add'}
          </button>
        </div>

        {openSections.animations && (
          <div className="px-3.5 pb-3.5 pt-2 border-t border-white/6 space-y-2">
            {animClips.length === 0 ? (
              <p className="text-[11px] text-[#9CA4BA]">
                No animations yet. Create named clips and control them from Scripts.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                {animClips.map((clip) => (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() =>
                      setAnimModalState({
                        open: true,
                        initialClipId: clip.id,
                      })
                    }
                    className="m3-motion h-8 px-3 bg-[#11131A] hover:bg-[#262B3A] ring-1 ring-white/8 rounded-full flex items-center justify-between gap-1 text-[11px] cursor-pointer"
                  >
                    <span className="text-[#DAE2F9] truncate">{clip.name}</span>
                    <span className="font-mono tabular-nums text-[10px] text-[#9CA4BA] shrink-0">
                      {clip.frames.length}f
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    ) : null;

  const scriptsSection = onChangeScripts ? (
    <section className={cardShellClass}>
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => toggleSection('scripts')}
          className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
            openSections.scripts ? 'text-[#A8C7FA]' : 'text-[#E4E6F0]'
          }`}
        >
          {openSections.scripts ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <Code2 className="w-3.5 h-3.5 text-[#A8C7FA] shrink-0" aria-hidden="true" />
          <span>Scripts ({scripts.length})</span>
        </button>
        <div className="flex items-center gap-1.5">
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
            className="m3-motion m3-press inline-flex items-center gap-1 h-6 px-2.5 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[10px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer whitespace-nowrap"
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
            className="m3-motion m3-press inline-flex items-center gap-1 h-6 px-2.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {openSections.scripts && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-white/6 space-y-1.5">
          {scripts.length === 0 ? (
            <p className="text-[11px] text-[#9CA4BA]">
              No scripts yet. Add a script or paste one from Backpack.
            </p>
          ) : (
            <div className="space-y-1.5">
              {scripts.map((scr, idx) => (
                <div
                  key={scr.id}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#11131A] ring-1 ring-white/8 rounded-2xl"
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
                    className="w-3.5 h-3.5 accent-[#A8C7FA] cursor-pointer shrink-0"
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
                      className="flex-1 min-w-0 h-6 px-2 bg-[#171A23] border border-[#A8C7FA] rounded-lg text-[11px] text-[#E4E6F0] focus:outline-none"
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
                        scr.enabled ? 'text-[#E4E6F0]' : 'text-[#7E869B] line-through'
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
                      className="w-5 h-5 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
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
                      className="w-5 h-5 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] disabled:opacity-30 cursor-pointer"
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
                      className="w-5 h-5 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] disabled:opacity-30 cursor-pointer"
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
                      className="w-5 h-5 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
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
                      className={`w-5 h-5 flex items-center justify-center rounded-full hover:bg-[#262B3A] cursor-pointer ${
                        savedBackpackFeedbackId === scr.id
                          ? 'text-[#A6F0C6]'
                          : 'text-[#9CA4BA] hover:text-white'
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
                      className="w-5 h-5 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  ) : null;

  const globalLinkSection =
    mode === 'instance' ? (
      <section className="rounded-[20px] bg-[#1E222E] ring-1 ring-white/8 p-3.5 space-y-2.5">
        <span className="block text-xs font-semibold text-[#E4E6F0]">Global Link</span>
        <div className="flex flex-wrap gap-1.5">
          {hasGlobal && onEditGlobalInMap && (
            <button
              type="button"
              onClick={onEditGlobalInMap}
              className="m3-motion m3-press flex-1 min-w-[100px] h-7 px-3 inline-flex items-center justify-center gap-1 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-3 h-3 text-[#A8C7FA]" aria-hidden="true" />
              <span>Edit Global</span>
            </button>
          )}

          {hasGlobal && onApplyToGlobal && (
            <button
              type="button"
              onClick={onApplyToGlobal}
              className="m3-motion m3-press h-7 px-3 inline-flex items-center justify-center gap-1 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer whitespace-nowrap"
            >
              <span>Sync</span>
            </button>
          )}

          {onSaveAsNewGlobal && (
            <button
              type="button"
              onClick={onSaveAsNewGlobal}
              title="Save as new global object"
              className="m3-motion m3-press h-7 px-3 inline-flex items-center justify-center gap-1 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer whitespace-nowrap"
            >
              <CopyPlus className="w-3 h-3 shrink-0" />
              <span>New Global</span>
            </button>
          )}

          {isOverridden && hasGlobal && onResetToGlobal && (
            <button
              type="button"
              onClick={onResetToGlobal}
              className="m3-motion m3-press w-full h-7 px-3 inline-flex items-center justify-center gap-1 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#9CA4BA] hover:text-white cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset to Global</span>
            </button>
          )}
        </div>
      </section>
    ) : null;

  const resolvedTeam: ObjectTeam = typeof team === 'string' ? team : '';
  const resolvedBlockBullets =
    typeof blockBullets === 'boolean' ? blockBullets : objectType === 'block';
  const availableChildObjects = allAssets.filter((a) => a.kind === 'object');
  const hasAnyAttributeCallbacks = Boolean(
    onChangeDescription ||
      onChangeTintColor ||
      onChangeOpacity ||
      onChangeTextureFit ||
      onChangeTeam ||
      onChangeEnabled ||
      onChangeBlockBullets ||
      onChangeChildObjects
  );

  const basicAttributesSection = hasAnyAttributeCallbacks ? (
    <section className={cardShellClass}>
      <button
        type="button"
        onClick={() => toggleSection('attributes')}
        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer ${
          openSections.attributes ? 'text-[#A8C7FA]' : 'text-[#E4E6F0]'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          {openSections.attributes ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <Layers className="w-3.5 h-3.5 text-[#A8C7FA] shrink-0" aria-hidden="true" />
          <span>Basic Attributes</span>
        </span>
        <span className="text-[10px] font-mono text-[#9CA4BA] font-normal">
          {enabled ? 'Enabled' : 'Disabled'} · {opacity}%
        </span>
      </button>

      {openSections.attributes && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-white/6 space-y-2.5">
          {onChangeDescription && (
            <div className={rowClass}>
              <label htmlFor="attr-desc" className={rowLabelClass}>
                Description
              </label>
              <input
                id="attr-desc"
                type="text"
                value={description}
                onChange={(e) => onChangeDescription(e.target.value)}
                placeholder="Write here..."
                maxLength={120}
                className="w-40 sm:w-44 h-8 px-3 bg-[#11131A] border border-white/10 rounded-full text-xs text-[#E4E6F0] placeholder:text-[#7E869B] focus:outline-none focus:border-[#A8C7FA]"
              />
            </div>
          )}

          {onChangeTintColor && (
            <div className={rowClass}>
              <span className={rowLabelClass}>Color Tint</span>
              <div className="w-40 sm:w-44 flex items-center justify-end gap-1.5">
                <input
                  type="color"
                  value={tintColor || '#FFFFFF'}
                  onChange={(e) => onChangeTintColor(e.target.value.toUpperCase())}
                  aria-label="Object tint color"
                  className="w-8 h-7 bg-transparent border border-white/15 rounded-xl cursor-pointer shrink-0"
                />
                <span className="text-[11px] font-mono text-[#DAE2F9]">
                  {(tintColor || '#FFFFFF').toUpperCase()}
                </span>
                {tintColor && tintColor.toUpperCase() !== '#FFFFFF' && (
                  <button
                    type="button"
                    onClick={() => onChangeTintColor('#FFFFFF')}
                    className="text-[10px] text-[#A8C7FA] hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          )}

          {onChangeOpacity && (
            <div className={rowClass}>
              <span className={rowLabelClass}>Opacity</span>
              <div className="w-40 sm:w-44 flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={opacity}
                  onChange={(e) => onChangeOpacity(Number(e.target.value))}
                  aria-label="Object opacity"
                  className="m3-slider flex-1"
                />
                <span className="w-9 text-right text-[11px] font-mono tabular-nums text-[#E4E6F0]">
                  {opacity}%
                </span>
              </div>
            </div>
          )}

          {onChangeTextureFit && (
            <div className={rowClass}>
              <span className={rowLabelClass}>Texture Fit</span>
              <div className="w-40 sm:w-44 grid grid-cols-3 bg-[#11131A] ring-1 ring-white/8 rounded-full p-0.5">
                {TEXTURE_FIT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeTextureFit(opt.id)}
                    className={`m3-motion py-1 text-[10px] font-semibold rounded-full cursor-pointer truncate ${
                      textureFit === opt.id
                        ? 'bg-[#244075] text-[#D6E3FF]'
                        : 'text-[#9CA4BA] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {onChangeTeam && objectType !== 'decoration' && (
            <div className="space-y-1.5">
              <div className={rowClass}>
                <span className={rowLabelClass}>Team</span>
                <div className="w-40 sm:w-44 flex items-center gap-1">
                  <select
                    value={resolvedTeam}
                    onChange={(e) => onChangeTeam(e.target.value)}
                    aria-label="Object team"
                    className="flex-1 min-w-0 h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-full text-xs text-[#E4E6F0] focus:outline-none focus:border-[#A8C7FA]"
                  >
                    <option value="">No team</option>
                    {teams.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.name}
                      </option>
                    ))}
                  </select>
                  {onCreateTeam && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickTeamColor(
                          TEAM_COLOR_PALETTE[teams.length % TEAM_COLOR_PALETTE.length]
                        );
                        setShowQuickTeamForm((v) => !v);
                      }}
                      title="Create new team"
                      aria-label="Create new team"
                      className="w-8 h-8 flex items-center justify-center rounded-full bg-[#262B3A] hover:bg-[#303749] text-[#A8C7FA] shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {showQuickTeamForm && onCreateTeam && (
                <div className="p-2 bg-[#11131A] ring-1 ring-white/10 rounded-2xl flex items-center gap-1.5">
                  <input
                    type="color"
                    value={quickTeamColor}
                    onChange={(e) => setQuickTeamColor(e.target.value.toUpperCase())}
                    aria-label="Team color"
                    className="w-6 h-6 bg-transparent border border-white/15 rounded-lg cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={quickTeamName}
                    onChange={(e) => setQuickTeamName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const trimmed = quickTeamName.trim();
                        if (!trimmed) return;
                        const created = createGameTeam(trimmed, quickTeamColor);
                        onCreateTeam(created);
                        onChangeTeam(created.id);
                        setQuickTeamName('');
                        setShowQuickTeamForm(false);
                      }
                    }}
                    placeholder="New team..."
                    maxLength={28}
                    className="flex-1 min-w-0 h-7 px-2.5 bg-[#171A23] border border-white/10 rounded-full text-[11px] text-white focus:outline-none focus:border-[#A8C7FA]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = quickTeamName.trim() || `Team ${teams.length + 1}`;
                      const created = createGameTeam(trimmed, quickTeamColor);
                      onCreateTeam(created);
                      onChangeTeam(created.id);
                      setQuickTeamName('');
                      setShowQuickTeamForm(false);
                    }}
                    className="h-7 px-2.5 rounded-full bg-[#A8C7FA] text-[#062E6F] text-[10px] font-semibold cursor-pointer shrink-0"
                  >
                    Create
                  </button>
                </div>
              )}
            </div>
          )}

          {onChangeEnabled && (
            <label className={`${rowClass} cursor-pointer select-none`}>
              <span className={rowLabelClass}>Enabled</span>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => onChangeEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#A8C7FA] cursor-pointer"
              />
            </label>
          )}

          {objectType === 'block' && onChangeBlockBullets && (
            <label className={`${rowClass} cursor-pointer select-none`}>
              <span className={rowLabelClass}>Block Bullets</span>
              <input
                type="checkbox"
                checked={resolvedBlockBullets}
                onChange={(e) => onChangeBlockBullets(e.target.checked)}
                className="w-4 h-4 accent-[#A8C7FA] cursor-pointer"
              />
            </label>
          )}

          {onChangeChildObjects && (
            <div className="space-y-1.5 pt-1 border-t border-white/6">
              <div className={rowClass}>
                <span className={rowLabelClass}>Child Objects ({childObjects.length})</span>
                <button
                  type="button"
                  onClick={() => setShowChildPicker((v) => !v)}
                  className="m3-motion m3-press inline-flex items-center gap-1 h-6 px-2.5 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[10px] font-semibold text-[#D6E3FF] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Child</span>
                </button>
              </div>

              {showChildPicker && (
                <div className="p-2 bg-[#11131A] ring-1 ring-white/8 rounded-2xl space-y-1 max-h-32 overflow-y-auto">
                  {availableChildObjects.length === 0 ? (
                    <p className="text-[10px] text-[#9CA4BA] text-center py-1">
                      Create global objects first to attach children.
                    </p>
                  ) : (
                    availableChildObjects.map((obj) => (
                      <button
                        key={obj.id}
                        type="button"
                        onClick={() => {
                          onChangeChildObjects(
                            normalizeChildObjects([
                              ...childObjects,
                              {
                                id: `child-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                objectId: obj.id,
                                offsetX: 0,
                                offsetY: -24,
                              },
                            ])
                          );
                          setShowChildPicker(false);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#1E222E] hover:bg-[#262B3A] flex items-center justify-between text-[11px] text-[#E4E6F0] cursor-pointer"
                      >
                        <span className="truncate">{obj.name}</span>
                        <Plus className="w-3 h-3 text-[#A8C7FA] shrink-0" />
                      </button>
                    ))
                  )}
                </div>
              )}

              {childObjects.map((ch) => {
                const targetObj = allAssets.find((a) => a.id === ch.objectId);
                return (
                  <div
                    key={ch.id}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#11131A] ring-1 ring-white/6 rounded-xl text-[11px]"
                  >
                    <span className="flex-1 min-w-0 truncate text-[#E4E6F0]">
                      {targetObj?.name ?? 'Object'}
                    </span>
                    <input
                      type="number"
                      value={ch.offsetX}
                      onChange={(e) =>
                        onChangeChildObjects(
                          childObjects.map((item) =>
                            item.id === ch.id
                              ? { ...item, offsetX: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      aria-label="Child offset X"
                      className="w-12 h-6 px-1 bg-[#1E222E] rounded-lg text-[10px] font-mono text-center text-white"
                    />
                    <input
                      type="number"
                      value={ch.offsetY}
                      onChange={(e) =>
                        onChangeChildObjects(
                          childObjects.map((item) =>
                            item.id === ch.id
                              ? { ...item, offsetY: Number(e.target.value) || 0 }
                              : item
                          )
                        )
                      }
                      aria-label="Child offset Y"
                      className="w-12 h-6 px-1 bg-[#1E222E] rounded-lg text-[10px] font-mono text-center text-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onChangeChildObjects(childObjects.filter((item) => item.id !== ch.id))
                      }
                      aria-label="Remove child object"
                      className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {onChangeScripts && (
            <div className="pt-1.5 border-t border-white/6 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  openOrCreateTriggerScript('on-object-create', 'On Object Create')
                }
                className="m3-motion m3-press flex-1 min-w-[115px] h-7 px-2.5 bg-[#1E4B35]/75 hover:bg-[#255E42] rounded-full text-[10px] font-semibold text-[#B8F3CD] inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3 h-3 shrink-0" />
                <span>On Object Create</span>
              </button>
              {objectType !== 'decoration' && (
                <button
                  type="button"
                  onClick={() =>
                    openOrCreateTriggerScript('on-collision', 'On Collision')
                  }
                  className="m3-motion m3-press flex-1 min-w-[115px] h-7 px-2.5 bg-[#1E4B35]/75 hover:bg-[#255E42] rounded-full text-[10px] font-semibold text-[#B8F3CD] inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3 h-3 shrink-0" />
                  <span>On Collision</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  ) : null;

  const handleAddLocalAttr = () => {
    if (!onChangeLocalAttributes) return;
    const baseName = newAttrName.trim() || `attr_${localAttributes.length + 1}`;
    let uniqueName = baseName;
    let idx = 2;
    while (localAttributes.some((a) => a.name.toLowerCase() === uniqueName.toLowerCase())) {
      uniqueName = `${baseName}_${idx}`;
      idx += 1;
    }
    const created: ObjectLocalAttribute = {
      id: `lattr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: uniqueName,
      type: newAttrType,
      value: newAttrType === 'number' ? 0 : newAttrType === 'boolean' ? false : '',
    };
    onChangeLocalAttributes(normalizeLocalAttributes([...localAttributes, created]));
    setNewAttrName('');
  };

  const localAttributesSection = onChangeLocalAttributes ? (
    <section className={cardShellClass}>
      <button
        type="button"
        onClick={() => toggleSection('localAttributes')}
        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer ${
          openSections.localAttributes ? 'text-[#86EFAC]' : 'text-[#E4E6F0]'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          {openSections.localAttributes ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <Sliders className="w-3.5 h-3.5 text-[#86EFAC] shrink-0" aria-hidden="true" />
          <span>Local Attributes ({localAttributes.length})</span>
        </span>
        <span className="text-[10px] text-[#9CA4BA] font-normal">Per instance</span>
      </button>

      {openSections.localAttributes && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-white/6 space-y-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newAttrName}
              onChange={(e) => setNewAttrName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddLocalAttr();
                }
              }}
              placeholder="e.g. health, energy..."
              maxLength={28}
              className="flex-1 min-w-0 h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white placeholder:text-[#7E869B] focus:outline-none focus:border-[#86EFAC]"
            />
            <select
              value={newAttrType}
              onChange={(e) => setNewAttrType(e.target.value as ObjectLocalAttribute['type'])}
              aria-label="Local attribute type"
              className="h-8 px-2 bg-[#11131A] border border-white/10 rounded-xl text-[11px] text-[#DAE2F9] focus:outline-none"
            >
              <option value="number">Num</option>
              <option value="text">Text</option>
              <option value="boolean">Bool</option>
            </select>
            <button
              type="button"
              onClick={handleAddLocalAttr}
              className="m3-motion m3-press h-8 px-2.5 rounded-full bg-[#1E4B35] hover:bg-[#255E42] text-[#B8F3CD] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>Create</span>
            </button>
          </div>

          {localAttributes.length === 0 ? (
            <p className="text-[11px] text-[#9CA4BA]">
              Create local variables owned by this object (e.g. health = 100). Each copy on the map has its own independent value.
            </p>
          ) : (
            <div className="space-y-1.5">
              {localAttributes.map((attr) => (
                <div
                  key={attr.id}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#11131A] ring-1 ring-white/8 rounded-xl"
                >
                  <input
                    type="text"
                    value={attr.name}
                    onChange={(e) =>
                      onChangeLocalAttributes(
                        localAttributes.map((a) =>
                          a.id === attr.id ? { ...a, name: e.target.value } : a
                        )
                      )
                    }
                    onBlur={() => onChangeLocalAttributes(normalizeLocalAttributes(localAttributes))}
                    maxLength={28}
                    aria-label="Attribute name"
                    className="flex-1 min-w-0 h-7 px-2 bg-[#171A23] rounded-lg text-[11px] font-mono text-white focus:outline-none focus:ring-1 focus:ring-[#86EFAC]"
                  />
                  {attr.type === 'boolean' ? (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeLocalAttributes(
                          localAttributes.map((a) =>
                            a.id === attr.id
                              ? { ...a, value: !Boolean(a.value) }
                              : a
                          )
                        )
                      }
                      className={`h-7 px-2.5 rounded-lg text-[10px] font-mono cursor-pointer shrink-0 ${
                        attr.value
                          ? 'bg-[#1E4B35] text-[#B8F3CD]'
                          : 'bg-[#262B3A] text-[#9CA4BA]'
                      }`}
                    >
                      {attr.value ? 'true' : 'false'}
                    </button>
                  ) : (
                    <input
                      type={attr.type === 'number' ? 'number' : 'text'}
                      step={attr.type === 'number' ? 'any' : undefined}
                      value={String(attr.value)}
                      onChange={(e) =>
                        onChangeLocalAttributes(
                          localAttributes.map((a) =>
                            a.id === attr.id
                              ? {
                                  ...a,
                                  value:
                                    attr.type === 'number'
                                      ? Number(e.target.value) || 0
                                      : e.target.value,
                                }
                              : a
                          )
                        )
                      }
                      aria-label={`Initial value of ${attr.name}`}
                      className="w-20 h-7 px-2 bg-[#171A23] rounded-lg text-[11px] font-mono text-center text-[#86EFAC] focus:outline-none focus:ring-1 focus:ring-[#86EFAC]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onChangeLocalAttributes(
                        localAttributes.filter((a) => a.id !== attr.id)
                      )
                    }
                    aria-label={`Delete attribute ${attr.name}`}
                    className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  ) : null;

  const componentsSection = onChangeComponents ? (
    <section className={cardShellClass}>
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => toggleSection('components')}
          className={`inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer ${
            openSections.components ? 'text-[#A8C7FA]' : 'text-[#E4E6F0]'
          }`}
        >
          {openSections.components ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <Puzzle className="w-3.5 h-3.5 text-[#A8C7FA] shrink-0" aria-hidden="true" />
          <span>Components ({components.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setIsAddComponentOpen(true)}
          className="m3-motion m3-press inline-flex items-center gap-1 h-6 px-2.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] rounded-full text-[10px] font-semibold cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3 h-3" aria-hidden="true" />
          <span>Add</span>
        </button>
      </div>

      {openSections.components && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-white/6 space-y-2">
          {components.length === 0 ? (
            <p className="text-[11px] text-[#9CA4BA]">
              Add physics, visual, or interaction components (Touch, Interact, Outline, Particles).
            </p>
          ) : (
            components.map((cmp) => {
              const catalogItem = BUILTIN_COMPONENT_CATALOG.find((c) => c.type === cmp.type);
              const isOpen = expandedComponentId === cmp.id;
              const settingEntries = Object.entries(cmp.settings);

              return (
                <div
                  key={cmp.id}
                  className="bg-[#11131A] ring-1 ring-white/8 rounded-2xl overflow-hidden"
                >
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedComponentId((prev) => (prev === cmp.id ? null : cmp.id))
                      }
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-3 h-3 text-[#9CA4BA] shrink-0" />
                      ) : (
                        <ChevronRight className="w-3 h-3 text-[#9CA4BA] shrink-0" />
                      )}
                      <span
                        className={`text-xs font-semibold truncate ${
                          cmp.enabled ? 'text-[#A8C7FA]' : 'text-[#7E869B] line-through'
                        }`}
                      >
                        {cmp.name}
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="checkbox"
                        checked={cmp.enabled}
                        onChange={(e) =>
                          onChangeComponents(
                            components.map((item) =>
                              item.id === cmp.id
                                ? { ...item, enabled: e.target.checked }
                                : item
                            )
                          )
                        }
                        aria-label={`Toggle ${cmp.name}`}
                        className="w-3.5 h-3.5 accent-[#A8C7FA] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onChangeComponents(components.filter((item) => item.id !== cmp.id))
                        }
                        title={`Delete ${cmp.name}`}
                        aria-label={`Delete ${cmp.name}`}
                        className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="px-3 pb-3 pt-2 border-t border-white/6 space-y-2">
                      {settingEntries.map(([key, val]) => {
                        const label = formatComponentSettingLabel(key);
                        const updateVal = (nextVal: string | number | boolean) =>
                          onChangeComponents(
                            components.map((item) =>
                              item.id === cmp.id
                                ? { ...item, settings: { ...item.settings, [key]: nextVal } }
                                : item
                            )
                          );

                        if (typeof val === 'boolean') {
                          return (
                            <label
                              key={key}
                              className="flex items-center justify-between gap-2 text-[11px] text-[#C4C9DB] cursor-pointer"
                            >
                              <span>{label}</span>
                              <input
                                type="checkbox"
                                checked={val}
                                onChange={(e) => updateVal(e.target.checked)}
                                className="w-3.5 h-3.5 accent-[#A8C7FA] cursor-pointer"
                              />
                            </label>
                          );
                        }

                        if (key === 'color') {
                          return (
                            <div
                              key={key}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="text-[#C4C9DB]">{label}</span>
                              <input
                                type="color"
                                value={String(val || '#FFFFFF')}
                                onChange={(e) => updateVal(e.target.value.toUpperCase())}
                                className="w-8 h-6 bg-transparent border border-white/15 rounded-lg cursor-pointer"
                              />
                            </div>
                          );
                        }

                        return (
                          <div
                            key={key}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-[#C4C9DB] truncate">{label}</span>
                            <input
                              type={typeof val === 'number' ? 'number' : 'text'}
                              step={typeof val === 'number' ? 'any' : undefined}
                              value={val}
                              onChange={(e) =>
                                updateVal(
                                  typeof val === 'number'
                                    ? Number(e.target.value) || 0
                                    : e.target.value
                                )
                              }
                              className="w-28 h-7 px-2.5 bg-[#1E222E] border border-white/10 rounded-full text-[11px] font-mono text-white text-center focus:outline-none focus:border-[#A8C7FA]"
                            />
                          </div>
                        );
                      })}

                      {onChangeScripts && catalogItem && catalogItem.triggers.length > 0 && (
                        <div className="pt-1.5 border-t border-white/6 flex flex-wrap gap-1.5">
                          {catalogItem.triggers
                            .filter((tr) =>
                              cmp.type === 'touchable'
                                ? tr.id === 'on-touch-down' || tr.id === 'on-touch-up'
                                : cmp.type === 'interaction'
                                ? tr.id === 'on-interact'
                                : tr.id === 'on-collision'
                            )
                            .map((tr) => (
                              <button
                                key={`${tr.id}-${tr.label}`}
                                type="button"
                                onClick={() => openOrCreateTriggerScript(tr.id, tr.label)}
                                className="m3-motion m3-press h-6 px-2.5 bg-[#1E4B35]/75 hover:bg-[#255E42] rounded-full text-[10px] font-semibold text-[#B8F3CD] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-2.5 h-2.5" />
                                <span>{tr.label}</span>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  ) : null;

  const hasMiddleColumn = Boolean(movementSection || animationsSection || componentsSection);

  return (
    <>
      {isHorizontal ? (
        <div className="flex flex-col h-full min-h-0 bg-[#171A23] text-[#E4E6F0]">
          {identityHeader}

          {/* Builda-style Collapsible Accordion Cards Grid */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 bg-[#13161E]">
            {activeTab === 'colliders' && objectType !== 'decoration' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                {collisionBoxSection}
                {hitboxesSection}
              </div>
            ) : hasMiddleColumn && scriptsSection ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
                <div className="space-y-3">
                  {placementSection}
                  {basicAttributesSection}
                  {localAttributesSection}
                  {spriteSection}
                </div>
                <div className="space-y-3">
                  {movementSection}
                  {animationsSection}
                  {componentsSection}
                </div>
                <div className="space-y-3">{scriptsSection}</div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                <div className="space-y-3">
                  {placementSection}
                  {basicAttributesSection}
                  {localAttributesSection}
                  {spriteSection}
                </div>
                <div className="space-y-3">
                  {movementSection}
                  {animationsSection}
                  {componentsSection}
                  {scriptsSection}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col h-full min-h-0 bg-[#171A23] text-[#E4E6F0]">
          {identityHeader}
          {subTabsBar}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-[#13161E]">
            {activeTab === 'colliders' && objectType !== 'decoration' ? (
              <>
                {collisionBoxSection}
                {hitboxesSection}
              </>
            ) : (
              <>
                {placementSection}
                {basicAttributesSection}
                {localAttributesSection}
                {spriteSection}
                {movementSection}
                {animationsSection}
                {componentsSection}
                {scriptsSection}
                {globalLinkSection}
              </>
            )}
          </div>
        </div>
      )}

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
          ownerContext="object"
          ownerObjectType={objectType}
          ownerHasTouchable={components.some((c) => c.enabled && c.type === 'touchable')}
          ownerHasInteraction={components.some((c) => c.enabled && c.type === 'interaction')}
          ownerLocalAttributes={localAttributes}
          ownerClips={animClips}
          teams={teams}
          scripts={scripts}
          initialScriptId={scriptModalState.initialScriptId}
          initialShowBackpack={scriptModalState.initialShowBackpack}
          variables={variables}
          variableTables={variableTables}
          universalAssets={allAssets}
          mapNames={mapNames}
          uiElementNames={uiElementNames}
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

      {onChangeComponents && (
        <AddComponentModal
          isOpen={isAddComponentOpen}
          objectType={objectType}
          existingComponents={components}
          customDefinitions={customComponents}
          onAddComponent={(inst) => {
            onChangeComponents([...components, inst]);
            setExpandedComponentId(inst.id);
          }}
          onSaveCustomDefinition={onSaveCustomComponent}
          onClose={() => setIsAddComponentOpen(false)}
        />
      )}

      {onChangeAnimations && (
        <AnimationEditorModal
          isOpen={animModalState.open}
          objectName={name || meta.label}
          objectType={objectType}
          initialAnimations={animations}
          initialClipId={animModalState.initialClipId}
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
