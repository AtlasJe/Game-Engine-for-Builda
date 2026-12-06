import type {
  CharacterConfig,
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectAssetType,
  ObjectScript,
} from './asset';

export type TextureFilter = 'nearest' | 'linear';

export interface MapLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  locked?: boolean;
}

export type GameUiElementType =
  | 'joystick'
  | 'move-button'
  | 'jump-button'
  | 'button'
  | 'decoration';

export type UiMoveDirection = 'up' | 'down' | 'left' | 'right';

export interface GameUiElement {
  id: string;
  type: GameUiElementType;
  name: string;
  /** Center X position as percentage (0..100) of game viewport width */
  x: number;
  /** Center Y position as percentage (0..100) of game viewport height */
  y: number;
  width: number;
  height: number;
  opacity: number;
  direction?: UiMoveDirection;
  label?: string;
  spriteAssetId?: string;
  backgroundColor?: string;
  /** Allows UI decoration elements to register touch/press detection for scripts */
  detectTouch?: boolean;
  scripts?: ObjectScript[];
}

export interface GameUiLayout {
  id: string;
  name: string;
  elements: GameUiElement[];
}

export interface PcKeyBindings {
  left: string;
  right: string;
  up: string;
  down: string;
  jump: string;
  alsoUseArrowKeys: boolean;
}

export type MobileUiVisibility = 'always' | 'touch-only' | 'hidden';

export interface MobileControlsConfig {
  uiVisibility: MobileUiVisibility;
}

export interface MapPlacementOverride {
  name?: string;
  objectType?: ObjectAssetType;
  /** string = custom drawing id, null = explicitly cleared, undefined = inherit from global */
  spriteAssetId?: string | null;
  characterConfig?: CharacterConfig;
  collisionBox?: CollisionBoxConfig;
  hitboxes?: HitboxConfig[];
  scripts?: ObjectScript[];
  animations?: ObjectAnimationsConfig;
}

export interface MapPlacement {
  id: string;
  objectId: string;
  layerId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  override?: MapPlacementOverride;
}

export type MapCameraMode = 'follow-main' | 'static' | 'drag';

export interface GameMap {
  id: string;
  name: string;
  isStart: boolean;
  x: number;
  y: number;
  backgroundColor: string;
  gridSize: number;
  gridCols: number;
  gridRows: number;
  cameraZoom?: number;
  cameraMode?: MapCameraMode;
  cameraFocusX?: number;
  cameraFocusY?: number;
  mainActorPlacementId?: string | null;
  layers: MapLayer[];
  placements: MapPlacement[];
  createdAt: string;
}

export type VariableValueType =
  | 'number'
  | 'text'
  | 'color'
  | 'texture'
  | 'coordinates';

export interface CoordinatesValue {
  x: number;
  y: number;
}

export type VariableValue = number | string | CoordinatesValue;

export interface GameVariable {
  id: string;
  name: string;
  type: VariableValueType;
  value: VariableValue;
  /** When true, exported Builda builds sync this variable with Builda.privateKV cloud storage */
  savePermanently: boolean;
}

export interface VariableTableColumn {
  id: string;
  name: string;
  type: VariableValueType;
}

export interface VariableTableRow {
  id: string;
  cells: Record<string, VariableValue>;
}

export interface GameVariableTable {
  id: string;
  name: string;
  /** When true, exported Builda builds sync this table with Builda.privateKV cloud storage */
  savePermanently: boolean;
  columns: VariableTableColumn[];
  rows: VariableTableRow[];
}

export interface GameProject {
  id: string;
  name: string;
  description: string;
  textureFilter: TextureFilter;
  logoDataUrl?: string;
  maps: GameMap[];
  uiLayouts: GameUiLayout[];
  activeUiLayoutId: string;
  pcControls: PcKeyBindings;
  mobileControls: MobileControlsConfig;
  variables?: GameVariable[];
  variableTables?: GameVariableTable[];
  pinned: boolean;
  createdAt: string;
  lastOpenedAt: string;
}

export type ProjectFilter = 'all' | 'pinned';

export type SortOrder = 'recent' | 'name';
