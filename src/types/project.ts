import type {
  CharacterConfig,
  ChildObjectAttachment,
  CollisionBoxConfig,
  CustomComponentDefinition,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectComponentInstance,
  ObjectLocalAttribute,
  ObjectScript,
  ObjectTeam,
  ObjectType,
  TextureFitMode,
} from './asset';

export type TextureFilter = 'nearest' | 'linear';

export type GameOrientation = 'responsive' | 'landscape' | 'portrait';

export type GameResolution = 'low' | 'medium' | 'high';

export type MapCameraMode = 'follow-main' | 'static' | 'drag';

export type ProjectFilter = 'all' | 'pinned';

export type SortOrder = 'recent' | 'name';

export interface GameTeam {
  id: string;
  name: string;
  color: string;
}

export interface PcControlsConfig {
  left: string;
  right: string;
  up: string;
  down: string;
  jump: string;
  alsoUseArrowKeys: boolean;
}

export type PcKeyBindings = PcControlsConfig;

export type MobileUiVisibility = 'touch-only' | 'always' | 'hidden';

export interface MobileControlsConfig {
  visibility: MobileUiVisibility;
  buttonSize: number;
  opacity: number;
}

export interface MapLayer {
  id: string;
  name: string;
  visible: boolean;
  locked?: boolean;
  opacity: number;
  parallaxX?: number;
  parallaxY?: number;
}

export interface MapPlacementOverride {
  name?: string;
  objectType?: ObjectType;
  spriteAssetId?: string | null;
  width?: number;
  height?: number;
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
  animations?: ObjectAnimationsConfig;
  localAttributes?: ObjectLocalAttribute[];
}

export interface MapPlacement {
  id: string;
  objectId: string;
  layerId: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  snapToGrid?: boolean;
  override?: MapPlacementOverride;
}

export type GameUiElementType =
  | 'joystick'
  | 'move-button'
  | 'jump-button'
  | 'interact-button'
  | 'button'
  | 'text'
  | 'decoration';

export type UiMoveDirection = 'left' | 'right' | 'up' | 'down';

export type UiTextAlign = 'left' | 'center' | 'right';

export interface GameUiElement {
  id: string;
  type: GameUiElementType;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  direction?: UiMoveDirection;
  label?: string;
  fontSize?: number;
  textAlign?: UiTextAlign;
  textColor?: string;
  backgroundColor?: string;
  spriteAssetId?: string;
  detectTouch?: boolean;
  scripts?: ObjectScript[];
}

export interface GameUiLayout {
  id: string;
  name: string;
  elements: GameUiElement[];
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

export interface GameVariableGroup {
  id: string;
  name: string;
}

export interface GameVariable {
  id: string;
  name: string;
  type: VariableValueType;
  value: VariableValue;
  savePermanently: boolean;
  groupId?: string;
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
  savePermanently: boolean;
  groupId?: string;
  columns: VariableTableColumn[];
  rows: VariableTableRow[];
}

export interface GameMap {
  id: string;
  name: string;
  isStart: boolean;
  x?: number;
  y?: number;
  gridSize: number;
  gridCols: number;
  gridRows: number;
  backgroundColor: string;
  cameraConstrained: boolean;
  cameraMode?: MapCameraMode;
  cameraZoom?: number;
  cameraFocusX?: number;
  cameraFocusY?: number;
  mirrorMode?: boolean;
  physicsEnabled?: boolean;
  resetOnExit?: boolean;
  components?: ObjectComponentInstance[];
  scripts?: ObjectScript[];
  mainActorPlacementId?: string | null;
  layers: MapLayer[];
  placements: MapPlacement[];
  createdAt?: string;
}

export interface GameProject {
  id: string;
  name: string;
  description: string;
  logoDataUrl?: string;
  textureFilter: TextureFilter;
  orientation: GameOrientation;
  resolution?: GameResolution;
  pcControls: PcControlsConfig;
  mobileControls: MobileControlsConfig;
  teams: GameTeam[];
  maps: GameMap[];
  uiLayouts: GameUiLayout[];
  activeUiLayoutId: string;
  variableGroups?: GameVariableGroup[];
  variables?: GameVariable[];
  variableTables?: GameVariableTable[];
  /** @deprecated Legacy compat only */
  customComponents?: CustomComponentDefinition[];
  pinned?: boolean;
  lastOpenedAt: string;
  createdAt: string;
  updatedAt?: string;
}
