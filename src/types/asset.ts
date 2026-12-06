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

export type ColliderShape = 'box' | 'circle';

export interface CollisionBoxConfig {
  enabled: boolean;
  shape: ColliderShape;
  /** Offset X as % (-50..150) of object width */
  x: number;
  /** Offset Y as % (-50..150) of object height */
  y: number;
  /** Width as % (5..200) of object width */
  width: number;
  /** Height as % (5..200) of object height */
  height: number;
}

export interface HitboxConfig {
  id: string;
  name: string;
  shape: ColliderShape;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ObjectScript {
  id: string;
  name: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ScriptBackpackItem {
  id: string;
  name: string;
  enabled: boolean;
  savedAt: string;
  sourceObjectName?: string;
}

export type CharacterAnimationState = 'idle' | 'jump' | 'move' | 'fall';

export interface OnionSkinConfig {
  enabled: boolean;
  prevFrames: number;
  nextFrames: number;
  opacity: number;
}

export interface AnimationFrame {
  id: string;
  spriteAssetId: string;
}

export interface AnimationClip {
  frames: AnimationFrame[];
  fps: number;
  loop: boolean;
  onionSkin: OnionSkinConfig;
}

export interface ObjectAnimationsConfig {
  decoration?: AnimationClip;
  idle?: AnimationClip;
  jump?: AnimationClip;
  move?: AnimationClip;
  fall?: AnimationClip;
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
  collisionBox?: CollisionBoxConfig;
  hitboxes?: HitboxConfig[];
  scripts?: ObjectScript[];
  animations?: ObjectAnimationsConfig;
  createdAt: string;
  updatedAt: string;
}
