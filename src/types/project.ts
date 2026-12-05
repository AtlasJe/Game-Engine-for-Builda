import type { CharacterConfig, ObjectAssetType } from './asset';

export type TextureFilter = 'nearest' | 'linear';

export interface MapLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  locked?: boolean;
}

export type GameUiElementType = 'joystick' | 'move-button' | 'jump-button' | 'decoration';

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
  layers: MapLayer[];
  placements: MapPlacement[];
  createdAt: string;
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
  pinned: boolean;
  createdAt: string;
  lastOpenedAt: string;
}

export type ProjectFilter = 'all' | 'pinned';

export type SortOrder = 'recent' | 'name';
