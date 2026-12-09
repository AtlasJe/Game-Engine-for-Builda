export type CanvasType = 'pixel' | 'smooth';

export type ObjectType = 'block' | 'decoration' | 'prop' | 'character';

export type ObjectAssetType = ObjectType;

export type TextureFitMode = 'stretch' | 'cover' | 'tile';

export type ObjectTeam = string;

export interface ObjectLocalAttribute {
  id: string;
  name: string;
  type: 'number' | 'text' | 'boolean';
  value: number | string | boolean;
}

export type CharacterPerspective = 'platformer' | 'top-down';

export type CharacterControlMode = 'none' | 'player' | 'movement';

export type CharacterMovementPattern =
  | 'patrol-horizontal'
  | 'patrol-vertical'
  | 'wander'
  | 'follow-player';

export type CharacterDirections = '8-way' | '4-way';

export interface CharacterConfig {
  perspective: CharacterPerspective;
  controlMode: CharacterControlMode;
  movementPattern: CharacterMovementPattern;
  moveSpeed: number;
  jumpForce: number;
  gravity: number;
  directions: CharacterDirections;
}

export type ColliderShape = 'box' | 'circle';

export interface CollisionBoxConfig {
  enabled: boolean;
  shape: ColliderShape;
  x: number;
  y: number;
  width: number;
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

export interface ChildObjectAttachment {
  id: string;
  objectId: string;
  offsetX: number;
  offsetY: number;
}

export type BuiltinComponentType =
  | 'physics'
  | 'interaction'
  | 'prevent-pass'
  | 'texture-clone'
  | 'nine-slice'
  | 'outline'
  | 'particles'
  | 'touch-panel'
  | 'touchable'
  | 'drag-and-drop';

export type ComponentCategory = 'general' | 'visual' | 'interact';

export type ComponentSettingValue = string | number | boolean;

export interface ObjectComponentInstance {
  id: string;
  type: BuiltinComponentType;
  name: string;
  enabled: boolean;
  settings: Record<string, ComponentSettingValue>;
  /** @deprecated Legacy compat only */
  customDefinitionId?: string;
}

/** @deprecated Legacy compat only */
export interface CustomComponentField {
  id: string;
  name: string;
  type: 'number' | 'text' | 'boolean';
  defaultValue: number | string | boolean;
}

/** @deprecated Legacy compat only */
export interface CustomComponentDefinition {
  id: string;
  name: string;
  attributes: CustomComponentField[];
  commands: string[];
  triggers: string[];
}

export type ScriptTriggerType =
  | 'on-object-create'
  | 'on-object-destroy'
  | 'on-map-create'
  | 'on-player-enter'
  | 'on-player-exit'
  | 'on-tick'
  | 'on-broadcast'
  | 'on-touch-down'
  | 'on-touch-up'
  | 'on-collision'
  | 'on-interact'
  | 'on-key-press';

export type ScriptTargetScope = 'self' | 'player' | 'map' | 'system';

export type ScriptMathOp = '+' | '-' | '*' | '/' | '%';
export type ScriptCompareOp = '=' | '!=' | '>' | '<' | '>=' | '<=';
export type ScriptLogicOp = 'and' | 'or';
export type ScriptMathFn = 'abs' | 'round' | 'floor' | 'sin' | 'cos' | 'sqrt';

export type ScriptExpr =
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'color'; value: string }
  | { kind: 'local-var'; name: string }
  | { kind: 'game-var'; variableId: string }
  | { kind: 'local-attr'; name: string }
  | { kind: 'table-cell'; tableId: string; row: ScriptExpr; columnId: string }
  | { kind: 'table-rows'; tableId: string }
  | { kind: 'attr'; scope: ScriptTargetScope; attr: string }
  | { kind: 'math'; op: ScriptMathOp; left: ScriptExpr; right: ScriptExpr }
  | { kind: 'math-fn'; fn: ScriptMathFn; arg: ScriptExpr }
  | { kind: 'random'; mode?: 'int' | 'float'; min: ScriptExpr; max: ScriptExpr }
  | { kind: 'compare'; op: ScriptCompareOp; left: ScriptExpr; right: ScriptExpr }
  | { kind: 'logic'; op: ScriptLogicOp; left: ScriptExpr; right: ScriptExpr }
  | { kind: 'not'; arg: ScriptExpr }
  | { kind: 'join-text'; left: ScriptExpr; right: ScriptExpr }
  | { kind: 'touching'; scope?: 'self' | 'player'; target: string }
  | { kind: 'touching-team'; scope?: 'self' | 'player'; teamId: string }
  | { kind: 'key-down'; key: string }
  | { kind: 'has-component'; scope?: 'self' | 'player'; component: BuiltinComponentType }
  | { kind: 'self-coord'; scope?: 'self' | 'player'; axis: 'x' | 'y' }
  | { kind: 'distance-to'; scope?: 'self' | 'player'; target: string }
  | { kind: 'is-moving'; scope?: 'self' | 'player' }
  | { kind: 'is-grounded'; scope?: 'self' | 'player' }
  | { kind: 'is-jumping'; scope?: 'self' | 'player' }
  | { kind: 'is-falling'; scope?: 'self' | 'player' };

export type ScriptCommandId =
  | 'move-by'
  | 'set-position'
  | 'jump'
  | 'broadcast'
  | 'change-map'
  | 'reset-map'
  | 'show-ui'
  | 'hide-ui'
  | 'set-ui-text'
  | 'destroy-self'
  | 'destroy-other'
  | 'spawn-object'
  | 'play-audio'
  | 'spawn-effect'
  | 'show-toast'
  | 'watch-value'
  | 'set-game-var'
  | 'add-game-var'
  | 'set-table-cell';

export type ScriptBlockType =
  | 'create-local-var'
  | 'set-local-var'
  | 'set-local-attr'
  | 'add-local-attr'
  | 'set-attribute'
  | 'add-attribute'
  | 'tween-attribute'
  | 'run-command'
  | 'wait-seconds'
  | 'wait-until'
  | 'loop-forever'
  | 'loop-until'
  | 'loop-times'
  | 'loop-for-range'
  | 'loop-for-each'
  | 'random-chance'
  | 'if-else'
  | 'break'
  | 'continue'
  | 'exit-script'
  | 'play-anim'
  | 'stop-anim'
  | 'play-audio'
  | 'stop-audio';

export interface ScriptBlock {
  id: string;
  type: ScriptBlockType;
  command?: ScriptCommandId;
  args?: Record<string, ScriptExpr>;
  expr?: ScriptExpr;
  condition?: ScriptExpr;
  count?: ScriptExpr;
  fromExpr?: ScriptExpr;
  toExpr?: ScriptExpr;
  children?: ScriptBlock[];
  elseChildren?: ScriptBlock[];
  varName?: string;
  indexVarName?: string;
  listName?: string;
  scope?: ScriptTargetScope;
  attr?: string;
  durationSec?: number;
  animName?: string;
  animLoop?: boolean;
  audioName?: string;
  audioLoop?: boolean;
}

export interface ScriptEventStack {
  id: string;
  trigger: ScriptTriggerType;
  triggerParam?: string;
  blocks: ScriptBlock[];
  x?: number;
  y?: number;
  detached?: boolean;
}

export interface ObjectScript {
  id: string;
  name: string;
  enabled: boolean;
  events: ScriptEventStack[];
  createdAt: string;
  updatedAt: string;
}

export interface AnimationFrame {
  id: string;
  spriteAssetId: string;
  durationMs?: number;
}

export interface OnionSkinConfig {
  enabled: boolean;
  prevFrames: number;
  nextFrames: number;
  opacity: number;
}

export interface AnimationClip {
  frames: AnimationFrame[];
  fps: number;
  loop?: boolean;
  onionSkin: OnionSkinConfig;
}

export interface NamedAnimationClip extends AnimationClip {
  id: string;
  name: string;
}

export interface ObjectAnimationsConfig {
  clips?: NamedAnimationClip[];
  /** @deprecated Legacy clip fields kept only for migration */
  decoration?: AnimationClip;
  idle?: AnimationClip;
  jump?: AnimationClip;
  move?: AnimationClip;
  fall?: AnimationClip;
}

export interface CanvasConfig {
  type: CanvasType;
  size: number;
  cellsX: number;
  cellsY: number;
}

export type AssetKind = 'image' | 'object' | 'audio';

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
  mimeType?: string;
  objectType?: ObjectType;
  spriteAssetId?: string;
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
  createdAt: string;
  updatedAt: string;
}
