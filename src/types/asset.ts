export type AssetKind = 'image' | 'audio' | 'object';

export type ObjectAssetType = 'block' | 'character' | 'decoration' | 'prop';

export type CharacterPerspective = 'platformer' | 'top-down';

export type CharacterControlMode = 'player' | 'movement';

export type CharacterMovementPattern =
  | 'idle'
  | 'patrol-horizontal'
  | 'patrol-vertical'
  | 'wander'
  | 'follow-player';

export interface CharacterConfig {
  perspective: CharacterPerspective;
  controlMode: CharacterControlMode;
  movementPattern: CharacterMovementPattern;
  moveSpeed: number;
  jumpForce: number;
  gravity: number;
  directions: '4-way' | '8-way';
}

export type CanvasType = 'pixel' | 'smooth';

export interface CanvasConfig {
  type: CanvasType;
  size: number;
  cellsX: number;
  cellsY: number;
}

export interface UniversalAsset {
  id: string;
  kind: AssetKind;
  name: string;
  dataUrl: string;
  width?: number;
  height?: number;
  canvasType?: CanvasType;
  cellsX?: number;
  cellsY?: number;
  durationSec?: number;
  objectType?: ObjectAssetType;
  spriteAssetId?: string;
  characterConfig?: CharacterConfig;
  createdAt: string;
  updatedAt: string;
}
