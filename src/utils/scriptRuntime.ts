import type {
  CharacterConfig,
  ChildObjectAttachment,
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectComponentInstance,
  ObjectScript,
  ObjectTeam,
  ObjectType,
  ScriptBlock,
  ScriptEventStack,
  ScriptExpr,
  ScriptTargetScope,
  ScriptTriggerType,
  TextureFitMode,
  UniversalAsset,
} from '../types/asset';
import type {
  GameProject,
  GameUiLayout,
  GameVariable,
  GameVariableTable,
  MapPlacement,
} from '../types/project';
import {
  findAnimationClipByName,
  normalizeObjectAnimations,
} from './animations';
import {
  getDefaultCollisionBox,
  normalizeCharacterConfig,
  normalizeChildObjects,
  normalizeCollisionBox,
  normalizeHitboxes,
  normalizeLocalAttributes,
  resolvePlacementProps,
} from './objects';
import { normalizeComponents } from './components';
import { normalizeObjectScripts } from './scripts';

export type RuntimeValue = string | number | boolean;

export interface RuntimeEntity {
  id: string;
  objectId: string;
  name: string;
  objectType: ObjectType;
  layerId: string;
  layerOpacity: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  scriptVxImpulse: number;
  scriptVyImpulse: number;
  facingX: 1 | -1;
  grounded: boolean;
  isMoving: boolean;
  isJumping: boolean;
  isFalling: boolean;
  enabled: boolean;
  destroyed: boolean;
  opacity: number;
  tintColor: string;
  textureFit: TextureFitMode;
  team: ObjectTeam;
  blockBullets: boolean;
  spriteUrl?: string;
  baseSpriteUrl?: string;
  activeAnimName: string | null;
  animLoop: boolean;
  animPlaying: boolean;
  animTimer: number;
  patrolDir: 1 | -1;
  wanderTimer: number;
  wanderVx: number;
  wanderVy: number;
  particleAccum: number;
  parentId?: string;
  childOffsetX?: number;
  childOffsetY?: number;
  childObjects: ChildObjectAttachment[];
  components: ObjectComponentInstance[];
  characterConfig?: CharacterConfig;
  collisionBox: CollisionBoxConfig;
  hitboxes: HitboxConfig[];
  scripts: ObjectScript[];
  animations: ObjectAnimationsConfig;
  localAttributes: Record<string, RuntimeValue>;
  prevCollidingIds: Set<string>;
}

export interface RuntimeProjectile {
  id: string;
  ownerId: string;
  ownerTeam: ObjectTeam;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  damage: number;
  remainingRange: number;
}

export interface RuntimeParticle {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface RuntimeTween {
  id: string;
  ownerContext: 'object' | 'map' | 'ui';
  ownerId: string;
  scope: ScriptTargetScope;
  attr: string;
  startVal: number;
  endVal: number;
  elapsed: number;
  duration: number;
}

export interface RuntimeToast {
  id: string;
  text: string;
  x?: number;
  y?: number;
  color: string;
  ttl: number;
}

export interface UiElementRuntimeOverride {
  visible?: boolean;
  enabled?: boolean;
  text?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  opacity?: number;
  color?: string;
}

export interface DebugSnapshotData {
  time?: number;
  score?: number;
  playerX?: number;
  playerY?: number;
  entityCount?: number;
  entitiesCount?: number;
  mapName?: string;
  vars?: { name: string; value: string }[];
  variables?: { name: string; value: string }[];
}

export interface RuntimeWorldState {
  mapId: string;
  defaultLayerId?: string;
  backgroundColor: string;
  cameraZoom: number;
  cameraFocusX?: number;
  cameraFocusY?: number;
  mirrorMode: boolean;
  cameraConstrained: boolean;
  score: number;
  elapsedTime: number;
  gravityScale: number;
  entities: RuntimeEntity[];
  projectiles: RuntimeProjectile[];
  particles: RuntimeParticle[];
  tweens: RuntimeTween[];
  toasts: RuntimeToast[];
  uiOverlayVisible: boolean | null;
  activeUiLayoutId: string;
  uiDynamicText: Record<string, string>;
  uiElementOverrides: Record<string, UiElementRuntimeOverride>;
  debugSnapshot: DebugSnapshotData | null;
  variables: GameVariable[];
  variableTables: GameVariableTable[];
  pendingMapChange: string | null;
  pendingResetMap: boolean;
  pendingBroadcasts: string[];
  pendingAudioNames: string[];
  pendingAudioOps: PendingAudioOp[];
  pendingSpawnQueue: RuntimeEntity[];
  pendingDestroyQueue: RuntimeEntity[];
}

export interface PendingAudioOp {
  action: 'play' | 'stop';
  audioName: string;
  scope: ScriptTargetScope;
  loop: boolean;
  ownerId: string;
  mapId: string;
}

export interface SavedMapRuntimeState {
  entities: RuntimeEntity[];
  backgroundColor: string;
  cameraZoom: number;
  cameraFocusX?: number;
  cameraFocusY?: number;
  mirrorMode: boolean;
}

export interface ScriptExecutionFrame {
  blocks: ScriptBlock[];
  index: number;
  loopType: 'seq' | 'loop-times' | 'loop-forever' | 'loop-until' | 'loop-for-range';
  remainingCount?: number;
  condition?: ScriptExpr;
  rangeVar?: string;
  rangeCurrent?: number;
  rangeEnd?: number;
  rangeStep?: number;
}

export interface ScriptFiber {
  id: string;
  ownerContext: 'object' | 'map' | 'ui';
  ownerId: string;
  dedupeKey?: string;
  collidedEntityId?: string;
  frames: ScriptExecutionFrame[];
  waitTimer: number;
  waitCondition?: ScriptExpr;
  tempVars: Record<string, RuntimeValue>;
  done: boolean;
}

export interface ScriptRuntimeContext {
  world: RuntimeWorldState;
  project: GameProject;
  pressedKeys: Set<string>;
  imagesById: Map<string, UniversalAsset>;
  objectsById: Map<string, UniversalAsset>;
  universalAssets: UniversalAsset[];
  uiLayouts: GameUiLayout[];
}

export function getEnabledComponent(
  entity: RuntimeEntity,
  type: ObjectComponentInstance['type']
): ObjectComponentInstance | undefined {
  return entity.components.find((c) => c.enabled && c.type === type);
}

export function createRuntimeEntityFromPlacement(
  placement: MapPlacement,
  layerOpacity: number,
  objectsById: Map<string, UniversalAsset>,
  _imagesById: Map<string, UniversalAsset>,
  universalAssets: UniversalAsset[]
): RuntimeEntity {
  const resolved = resolvePlacementProps(placement, objectsById, universalAssets);
  const w = resolved.width ?? 32;
  const h = resolved.height ?? 32;
  const baseSpriteUrl = resolved.sprite?.dataUrl;

  const localAttributes: Record<string, RuntimeValue> = {};
  for (const attr of resolved.localAttributes) {
    localAttributes[attr.name] = attr.value;
  }

  return {
    id: placement.id,
    objectId: placement.objectId,
    name: resolved.name,
    objectType: resolved.objectType,
    layerId: placement.layerId,
    layerOpacity,
    x: placement.x,
    y: placement.y,
    originX: placement.x,
    originY: placement.y,
    width: w,
    height: h,
    vx: 0,
    vy: 0,
    scriptVxImpulse: 0,
    scriptVyImpulse: 0,
    facingX: 1,
    grounded: false,
    isMoving: false,
    isJumping: false,
    isFalling: false,
    enabled: resolved.enabled,
    destroyed: false,
    opacity: resolved.opacity,
    tintColor: resolved.tintColor,
    textureFit: resolved.textureFit,
    team: resolved.team,
    blockBullets: resolved.blockBullets,
    spriteUrl: baseSpriteUrl,
    baseSpriteUrl,
    activeAnimName: null,
    animLoop: true,
    animPlaying: false,
    animTimer: 0,
    patrolDir: 1,
    wanderTimer: 0,
    wanderVx: 0,
    wanderVy: 0,
    particleAccum: 0,
    childObjects: resolved.childObjects,
    components: resolved.components,
    characterConfig: resolved.characterConfig
      ? { ...resolved.characterConfig }
      : undefined,
    collisionBox: { ...resolved.collisionBox },
    hitboxes: resolved.hitboxes.map((hb) => ({ ...hb })),
    scripts: normalizeObjectScripts(resolved.scripts),
    animations: resolved.animations,
    localAttributes,
    prevCollidingIds: new Set<string>(),
  };
}

export function createRuntimeEntityFromGlobal(
  asset: UniversalAsset,
  layerId: string,
  layerOpacity: number,
  x: number,
  y: number,
  imagesById: Map<string, UniversalAsset>,
  _universalAssets: UniversalAsset[],
  attach?: { parentId: string; offsetX: number; offsetY: number }
): RuntimeEntity {
  const objectType: ObjectType = asset.objectType ?? 'block';
  const w = typeof asset.width === 'number' && asset.width > 0 ? asset.width : 32;
  const h = typeof asset.height === 'number' && asset.height > 0 ? asset.height : 32;
  const sprite = asset.spriteAssetId ? imagesById.get(asset.spriteAssetId) : undefined;
  const baseSpriteUrl = sprite?.dataUrl;
  const components = normalizeComponents(asset.components);
  const animations = normalizeObjectAnimations(asset.animations, objectType);
  const charCfg =
    objectType === 'character' || objectType === 'prop'
      ? normalizeCharacterConfig(asset.characterConfig, objectType)
      : undefined;
  const cb = normalizeCollisionBox(
    asset.collisionBox ?? getDefaultCollisionBox(objectType),
    objectType
  );
  const localAttributes: Record<string, RuntimeValue> = {};
  for (const attr of normalizeLocalAttributes(asset.localAttributes)) {
    localAttributes[attr.name] = attr.value;
  }

  return {
    id: `spawn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    objectId: asset.id,
    name: asset.name,
    objectType,
    layerId,
    layerOpacity,
    x,
    y,
    originX: x,
    originY: y,
    width: w,
    height: h,
    vx: 0,
    vy: 0,
    scriptVxImpulse: 0,
    scriptVyImpulse: 0,
    facingX: 1,
    grounded: false,
    isMoving: false,
    isJumping: false,
    isFalling: false,
    enabled: typeof asset.enabled === 'boolean' ? asset.enabled : true,
    destroyed: false,
    opacity:
      typeof asset.opacity === 'number' && Number.isFinite(asset.opacity)
        ? asset.opacity
        : 100,
    tintColor: asset.tintColor ?? '#FFFFFF',
    textureFit: asset.textureFit ?? 'stretch',
    team:
      objectType === 'decoration'
        ? ''
        : typeof asset.team === 'string'
        ? asset.team.trim()
        : '',
    blockBullets:
      typeof asset.blockBullets === 'boolean'
        ? asset.blockBullets
        : objectType === 'block',
    spriteUrl: baseSpriteUrl,
    baseSpriteUrl,
    activeAnimName: null,
    animLoop: true,
    animPlaying: false,
    animTimer: 0,
    patrolDir: 1,
    wanderTimer: 0,
    wanderVx: 0,
    wanderVy: 0,
    particleAccum: 0,
    parentId: attach?.parentId,
    childOffsetX: attach?.offsetX,
    childOffsetY: attach?.offsetY,
    childObjects: normalizeChildObjects(asset.childObjects),
    components,
    characterConfig: charCfg,
    collisionBox: cb,
    hitboxes: objectType === 'decoration' ? [] : normalizeHitboxes(asset.hitboxes),
    scripts: normalizeObjectScripts(asset.scripts),
    animations,
    localAttributes,
    prevCollidingIds: new Set<string>(),
  };
}

export function findPlayerEntity(world: RuntimeWorldState): RuntimeEntity | undefined {
  return (
    world.entities.find(
      (e) =>
        !e.destroyed &&
        e.enabled &&
        (e.objectType === 'character' || e.objectType === 'prop') &&
        e.characterConfig?.controlMode === 'player'
    ) ?? world.entities.find((e) => !e.destroyed && e.enabled && e.objectType === 'character')
  );
}

export function entitiesOverlap(a: RuntimeEntity, b: RuntimeEntity): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function entitiesOverlapWithMargin(
  a: RuntimeEntity,
  b: RuntimeEntity,
  margin = 1.5
): boolean {
  return (
    a.x < b.x + b.width + margin &&
    a.x + a.width + margin > b.x &&
    a.y < b.y + b.height + margin &&
    a.y + a.height + margin > b.y
  );
}

export function isKeyCodeMatch(actualCode: string, expectedKey: string): boolean {
  const actual = actualCode.trim().toLowerCase();
  const expected = expectedKey.trim().toLowerCase();
  if (!actual || !expected) return false;
  if (actual === expected || actual === `key${expected}` || actual === `digit${expected}`) {
    return true;
  }
  if (
    (expected === 'shift' || expected === 'shiftleft' || expected === 'shiftright') &&
    (actual === 'shiftleft' || actual === 'shiftright')
  ) {
    return true;
  }
  if (
    (expected === 'enter' || expected === 'numpadenter') &&
    (actual === 'enter' || actual === 'numpadenter')
  ) {
    return true;
  }
  if ((expected === ' ' || expected === 'spacebar') && actual === 'space') {
    return true;
  }
  return false;
}

export function hasPressedKeyMatch(pressedKeys: Set<string>, expectedKey: string): boolean {
  const key = expectedKey.trim();
  if (!key) return false;
  if (pressedKeys.has(key)) return true;
  for (const k of pressedKeys) {
    if (isKeyCodeMatch(k, key)) return true;
  }
  return false;
}

export function entityMatchesTarget(
  target: RuntimeEntity,
  selector: string,
  ctx: ScriptRuntimeContext
): boolean {
  const clean = selector.trim().toLowerCase();
  if (!clean || clean === 'any' || clean === 'cualquiera') return true;
  if (clean === 'player' || clean === 'jugador') {
    const p = findPlayerEntity(ctx.world);
    return p?.id === target.id;
  }
  const targetTeamLower = target.team.trim().toLowerCase();
  if (targetTeamLower && targetTeamLower === clean) return true;
  const matchedTeam = (ctx.project.teams ?? []).find(
    (t) =>
      t.id.toLowerCase() === clean || t.name.trim().toLowerCase() === clean
  );
  if (matchedTeam) {
    if (
      targetTeamLower === matchedTeam.id.toLowerCase() ||
      targetTeamLower === matchedTeam.name.trim().toLowerCase()
    ) {
      return true;
    }
  }
  if (
    target.id.toLowerCase() === clean ||
    target.objectId.toLowerCase() === clean ||
    target.name.trim().toLowerCase() === clean
  ) {
    return true;
  }
  return false;
}

export function findMatchingTargets(
  self: RuntimeEntity | undefined,
  target: string,
  ctx: ScriptRuntimeContext
): RuntimeEntity[] {
  const clean = target.trim().toLowerCase();
  const active = ctx.world.entities.filter(
    (e) => !e.destroyed && e.enabled && (!self || e.id !== self.id)
  );
  if (clean === 'self' && self) return [self];
  return active.filter((e) => entityMatchesTarget(e, clean, ctx));
}

export function toNumber(val: RuntimeValue | undefined): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string') {
    const n = Number(val);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

export function toBoolean(val: RuntimeValue | undefined): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    return s !== '' && s !== 'false' && s !== '0' && s !== 'falso';
  }
  return false;
}

function readLocalAttrValue(
  entity: RuntimeEntity | undefined,
  attrName: string
): RuntimeValue {
  if (!entity) return 0;
  if (attrName in entity.localAttributes) {
    return entity.localAttributes[attrName];
  }
  const lower = attrName.trim().toLowerCase();
  for (const [k, v] of Object.entries(entity.localAttributes)) {
    if (k.trim().toLowerCase() === lower) return v;
  }
  return 0;
}

function findUiElementAcrossLayouts(
  ctx: ScriptRuntimeContext,
  idOrName: string
) {
  const target = idOrName.trim();
  if (!target) return undefined;
  const lower = target.toLowerCase();
  const activeLayout =
    ctx.uiLayouts.find((l) => l.id === ctx.world.activeUiLayoutId) ?? ctx.uiLayouts[0];
  const inActive = activeLayout?.elements.find(
    (item) => item.id === target || item.name.trim().toLowerCase() === lower
  );
  if (inActive) return inActive;
  for (const layout of ctx.uiLayouts) {
    const found = layout.elements.find(
      (item) => item.id === target || item.name.trim().toLowerCase() === lower
    );
    if (found) return found;
  }
  return undefined;
}

function resolveAttrValue(
  scope: ScriptTargetScope,
  attr: string,
  self: RuntimeEntity | undefined,
  ctx: ScriptRuntimeContext,
  ownerContext?: 'object' | 'map' | 'ui',
  ownerId?: string
): RuntimeValue {
  if (scope === 'map' || scope === 'system') {
    switch (attr) {
      case 'score':
        return ctx.world.score;
      case 'time':
        return Number(ctx.world.elapsedTime.toFixed(2));
      case 'cameraZoom':
        return ctx.world.cameraZoom;
      case 'cameraX':
        return ctx.world.cameraFocusX ?? 0;
      case 'cameraY':
        return ctx.world.cameraFocusY ?? 0;
      case 'gravityScale':
        return ctx.world.gravityScale;
      case 'backgroundColor':
        return ctx.world.backgroundColor;
      default:
        return 0;
    }
  }

  if (scope === 'self' && ownerContext === 'ui' && ownerId) {
    const uiEl = findUiElementAcrossLayouts(ctx, ownerId);
    const ov = ctx.world.uiElementOverrides[ownerId];
    switch (attr) {
      case 'x':
        return Math.round(ov?.x ?? uiEl?.x ?? 0);
      case 'y':
        return Math.round(ov?.y ?? uiEl?.y ?? 0);
      case 'width':
        return Math.round(ov?.width ?? uiEl?.width ?? 0);
      case 'height':
        return Math.round(ov?.height ?? uiEl?.height ?? 0);
      case 'opacity':
        return ov?.opacity !== undefined
          ? ov.opacity
          : Math.round((uiEl?.opacity ?? 1) * 100);
      case 'color':
        return ov?.color ?? uiEl?.backgroundColor ?? '#FFFFFF';
      case 'enabled':
        return ov?.enabled !== undefined
          ? ov.enabled
          : ov?.visible !== undefined
          ? ov.visible
          : true;
      default:
        return 0;
    }
  }

  const target = scope === 'player' ? findPlayerEntity(ctx.world) : self;
  if (!target) return 0;
  switch (attr) {
    case 'x':
      return Math.round(target.x);
    case 'y':
      return Math.round(target.y);
    case 'vx':
      return Math.round(target.vx);
    case 'vy':
      return Math.round(target.vy);
    case 'facingX':
      return target.facingX;
    case 'width':
      return target.width;
    case 'height':
      return target.height;
    case 'moveSpeed':
      return target.characterConfig?.moveSpeed ?? 0;
    case 'jumpForce':
      return target.characterConfig?.jumpForce ?? 0;
    case 'gravity':
      return target.characterConfig?.gravity ?? 0;
    case 'opacity':
      return target.opacity;
    case 'color':
      return target.tintColor;
    case 'team':
      return target.team;
    case 'enabled':
      return target.enabled;
    default:
      return 0;
  }
}

function writeAttrValue(
  scope: ScriptTargetScope,
  attr: string,
  value: RuntimeValue,
  isAdd: boolean,
  self: RuntimeEntity | undefined,
  ctx: ScriptRuntimeContext,
  ownerContext?: 'object' | 'map' | 'ui',
  ownerId?: string
): void {
  if (scope === 'map' || scope === 'system') {
    const num = toNumber(value);
    if (attr === 'score') {
      ctx.world.score = isAdd ? ctx.world.score + num : num;
    } else if (attr === 'cameraZoom') {
      const next = isAdd ? ctx.world.cameraZoom + num : num;
      ctx.world.cameraZoom = Math.max(0.25, Math.min(8, next));
    } else if (attr === 'cameraX') {
      ctx.world.cameraFocusX = isAdd ? (ctx.world.cameraFocusX ?? 0) + num : num;
    } else if (attr === 'cameraY') {
      ctx.world.cameraFocusY = isAdd ? (ctx.world.cameraFocusY ?? 0) + num : num;
    } else if (attr === 'gravityScale') {
      ctx.world.gravityScale = Math.max(0, isAdd ? ctx.world.gravityScale + num : num);
    } else if (attr === 'backgroundColor') {
      ctx.world.backgroundColor = String(value);
    }
    return;
  }

  if (scope === 'self' && ownerContext === 'ui' && ownerId) {
    const uiEl = findUiElementAcrossLayouts(ctx, ownerId);
    const prev = ctx.world.uiElementOverrides[ownerId] ?? {};
    const next: UiElementRuntimeOverride = { ...prev };
    const num = toNumber(value);
    if (attr === 'x') {
      next.x = isAdd ? (prev.x ?? uiEl?.x ?? 0) + num : num;
    } else if (attr === 'y') {
      next.y = isAdd ? (prev.y ?? uiEl?.y ?? 0) + num : num;
    } else if (attr === 'width') {
      next.width = Math.max(8, isAdd ? (prev.width ?? uiEl?.width ?? 40) + num : num);
    } else if (attr === 'height') {
      next.height = Math.max(8, isAdd ? (prev.height ?? uiEl?.height ?? 40) + num : num);
    } else if (attr === 'opacity') {
      const baseOp = prev.opacity ?? Math.round((uiEl?.opacity ?? 1) * 100);
      next.opacity = Math.max(0, Math.min(100, isAdd ? baseOp + num : num));
    } else if (attr === 'color') {
      next.color = String(value);
    } else if (attr === 'enabled') {
      const flag = toBoolean(value);
      next.enabled = flag;
      next.visible = flag;
    }
    ctx.world.uiElementOverrides[ownerId] = next;
    return;
  }

  const target = scope === 'player' ? findPlayerEntity(ctx.world) : self;
  if (!target) return;
  const num = toNumber(value);

  switch (attr) {
    case 'x':
      target.x = isAdd ? target.x + num : num;
      break;
    case 'y':
      target.y = isAdd ? target.y + num : num;
      break;
    case 'vx': {
      const nextVx = isAdd ? target.vx + num : num;
      target.vx = nextVx;
      target.scriptVxImpulse = nextVx;
      break;
    }
    case 'vy': {
      const nextVy = isAdd ? target.vy + num : num;
      target.vy = nextVy;
      target.scriptVyImpulse = nextVy;
      break;
    }
    case 'facingX':
      target.facingX = num >= 0 ? 1 : -1;
      break;
    case 'width':
      target.width = Math.max(8, isAdd ? target.width + num : num);
      break;
    case 'height':
      target.height = Math.max(8, isAdd ? target.height + num : num);
      break;
    case 'moveSpeed':
      if (target.characterConfig) {
        target.characterConfig.moveSpeed = Math.max(
          10,
          isAdd ? target.characterConfig.moveSpeed + num : num
        );
      }
      break;
    case 'jumpForce':
      if (target.characterConfig) {
        target.characterConfig.jumpForce = Math.max(
          0,
          isAdd ? target.characterConfig.jumpForce + num : num
        );
      }
      break;
    case 'gravity':
      if (target.characterConfig) {
        target.characterConfig.gravity = Math.max(
          0,
          isAdd ? target.characterConfig.gravity + num : num
        );
      }
      break;
    case 'opacity':
      target.opacity = Math.max(
        0,
        Math.min(100, isAdd ? target.opacity + num : num)
      );
      break;
    case 'color':
      target.tintColor = String(value);
      break;
    case 'team':
      if (target.objectType !== 'decoration') {
        target.team = String(value).trim();
      }
      break;
    case 'enabled':
      target.enabled = toBoolean(value);
      break;
  }
}

export function stepWorldTweens(dt: number, ctx: ScriptRuntimeContext): void {
  if (ctx.world.tweens.length === 0) return;
  const remaining: RuntimeTween[] = [];
  for (const tw of ctx.world.tweens) {
    tw.elapsed += dt;
    const progress = tw.duration <= 0 ? 1 : Math.min(1, tw.elapsed / tw.duration);
    const val = tw.startVal + (tw.endVal - tw.startVal) * progress;
    const self =
      tw.ownerContext === 'object'
        ? ctx.world.entities.find((e) => e.id === tw.ownerId && !e.destroyed)
        : undefined;
    writeAttrValue(tw.scope, tw.attr, val, false, self, ctx, tw.ownerContext, tw.ownerId);
    if (progress < 1) {
      remaining.push(tw);
    }
  }
  ctx.world.tweens = remaining;
}

export function evaluateScriptExpr(
  expr: ScriptExpr | undefined,
  fiber: ScriptFiber,
  ctx: ScriptRuntimeContext
): RuntimeValue {
  if (!expr) return 0;
  const self =
    fiber.ownerContext === 'object'
      ? ctx.world.entities.find((e) => e.id === fiber.ownerId)
      : undefined;

  switch (expr.kind) {
    case 'number':
      return expr.value;
    case 'text':
      return expr.value;
    case 'boolean':
      return expr.value;
    case 'color':
      return expr.value;
    case 'local-var':
      return fiber.tempVars[expr.name] ?? 0;
    case 'local-attr':
      return readLocalAttrValue(self, expr.name);
    case 'game-var': {
      const v = ctx.world.variables.find(
        (item) =>
          item.id === expr.variableId ||
          item.name.trim().toLowerCase() === expr.variableId.trim().toLowerCase()
      );
      if (!v) return 0;
      if (typeof v.value === 'object' && v.value !== null) {
        return v.value.x;
      }
      return v.value;
    }
    case 'attr':
      return resolveAttrValue(
        expr.scope,
        expr.attr,
        self,
        ctx,
        fiber.ownerContext,
        fiber.ownerId
      );
    case 'table-cell': {
      const table = ctx.world.variableTables.find(
        (t) =>
          t.id === expr.tableId ||
          t.name.trim().toLowerCase() === expr.tableId.trim().toLowerCase()
      );
      if (!table || table.rows.length === 0) return 0;
      const rowIdx = Math.max(
        0,
        Math.min(
          table.rows.length - 1,
          Math.floor(toNumber(evaluateScriptExpr(expr.row, fiber, ctx))) - 1
        )
      );
      const col = table.columns.find(
        (c) =>
          c.id === expr.columnId ||
          c.name.trim().toLowerCase() === expr.columnId.trim().toLowerCase()
      );
      if (!col) return 0;
      const cell = table.rows[rowIdx]?.cells[col.id];
      if (typeof cell === 'object' && cell !== null) return cell.x;
      return cell ?? 0;
    }
    case 'table-rows': {
      const table = ctx.world.variableTables.find(
        (t) =>
          t.id === expr.tableId ||
          t.name.trim().toLowerCase() === expr.tableId.trim().toLowerCase()
      );
      return table ? table.rows.length : 0;
    }
    case 'math': {
      const l = toNumber(evaluateScriptExpr(expr.left, fiber, ctx));
      const r = toNumber(evaluateScriptExpr(expr.right, fiber, ctx));
      if (expr.op === '+') return l + r;
      if (expr.op === '-') return l - r;
      if (expr.op === '*') return l * r;
      if (expr.op === '/') return r === 0 ? 0 : l / r;
      return r === 0 ? 0 : l % r;
    }
    case 'math-fn': {
      const n = toNumber(evaluateScriptExpr(expr.arg, fiber, ctx));
      switch (expr.fn) {
        case 'abs':
          return Math.abs(n);
        case 'round':
          return Math.round(n);
        case 'floor':
          return Math.floor(n);
        case 'sin':
          return Math.sin((n * Math.PI) / 180);
        case 'cos':
          return Math.cos((n * Math.PI) / 180);
        case 'sqrt':
          return n < 0 ? 0 : Math.sqrt(n);
      }
      return n;
    }
    case 'random': {
      const a = toNumber(evaluateScriptExpr(expr.min, fiber, ctx));
      const b = toNumber(evaluateScriptExpr(expr.max, fiber, ctx));
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      if (expr.mode === 'float') {
        return lo + Math.random() * (hi - lo);
      }
      const ilo = Math.round(lo);
      const ihi = Math.round(hi);
      return ilo + Math.floor(Math.random() * (ihi - ilo + 1));
    }
    case 'compare': {
      const lv = evaluateScriptExpr(expr.left, fiber, ctx);
      const rv = evaluateScriptExpr(expr.right, fiber, ctx);
      const isBoolString = (v: RuntimeValue) => {
        if (typeof v !== 'string') return false;
        const s = v.trim().toLowerCase();
        return s === 'true' || s === 'false' || s === 'verdadero' || s === 'falso';
      };
      const bothBoolLike =
        (typeof lv === 'boolean' || isBoolString(lv)) &&
        (typeof rv === 'boolean' || isBoolString(rv));
      const bothNum =
        (typeof lv === 'number' ||
          (typeof lv === 'string' && lv.trim() !== '' && !Number.isNaN(Number(lv)))) &&
        (typeof rv === 'number' ||
          (typeof rv === 'string' && rv.trim() !== '' && !Number.isNaN(Number(rv))));
      const ln = bothNum ? toNumber(lv) : NaN;
      const rn = bothNum ? toNumber(rv) : NaN;
      switch (expr.op) {
        case '=':
          if (bothBoolLike || typeof lv === 'boolean' || typeof rv === 'boolean') {
            return toBoolean(lv) === toBoolean(rv);
          }
          return bothNum ? ln === rn : String(lv) === String(rv);
        case '!=':
          if (bothBoolLike || typeof lv === 'boolean' || typeof rv === 'boolean') {
            return toBoolean(lv) !== toBoolean(rv);
          }
          return bothNum ? ln !== rn : String(lv) !== String(rv);
        case '>':
          return toNumber(lv) > toNumber(rv);
        case '<':
          return toNumber(lv) < toNumber(rv);
        case '>=':
          return toNumber(lv) >= toNumber(rv);
        case '<=':
          return toNumber(lv) <= toNumber(rv);
      }
      return false;
    }
    case 'logic': {
      const l = toBoolean(evaluateScriptExpr(expr.left, fiber, ctx));
      if (expr.op === 'and') {
        return l && toBoolean(evaluateScriptExpr(expr.right, fiber, ctx));
      }
      return l || toBoolean(evaluateScriptExpr(expr.right, fiber, ctx));
    }
    case 'not':
      return !toBoolean(evaluateScriptExpr(expr.arg, fiber, ctx));
    case 'join-text':
      return (
        String(evaluateScriptExpr(expr.left, fiber, ctx)) +
        String(evaluateScriptExpr(expr.right, fiber, ctx))
      );
    case 'key-down':
      return hasPressedKeyMatch(ctx.pressedKeys, expr.key);
    case 'touching': {
      const subject = resolveTargetEntity(expr.scope ?? 'self', self, ctx);
      if (!subject || subject.destroyed) return false;
      return findMatchingTargets(subject, expr.target, ctx).some(
        (t) =>
          entitiesOverlapWithMargin(subject, t, 1.5) ||
          subject.prevCollidingIds.has(t.id)
      );
    }
    case 'touching-team': {
      const subject = resolveTargetEntity(expr.scope ?? 'self', self, ctx);
      if (!subject || subject.destroyed) return false;
      return findMatchingTargets(subject, expr.teamId, ctx).some(
        (t) =>
          entitiesOverlapWithMargin(subject, t, 1.5) ||
          subject.prevCollidingIds.has(t.id)
      );
    }
    case 'has-component': {
      const subject = resolveTargetEntity(expr.scope ?? 'self', self, ctx);
      if (!subject) return false;
      return Boolean(getEnabledComponent(subject, expr.component));
    }
    case 'self-coord': {
      const subject = resolveTargetEntity(expr.scope ?? 'self', self, ctx);
      if (!subject) return 0;
      return expr.axis === 'y' ? Math.round(subject.y) : Math.round(subject.x);
    }
    case 'distance-to': {
      const subject = resolveTargetEntity(expr.scope ?? 'self', self, ctx);
      if (!subject) return 0;
      const targets = findMatchingTargets(subject, expr.target, ctx);
      if (targets.length === 0) return 99999;
      let minDist = Infinity;
      const sx = subject.x + subject.width / 2;
      const sy = subject.y + subject.height / 2;
      for (const t of targets) {
        const dx = t.x + t.width / 2 - sx;
        const dy = t.y + t.height / 2 - sy;
        const d = Math.hypot(dx, dy);
        if (d < minDist) minDist = d;
      }
      return Math.round(minDist);
    }
    case 'is-moving': {
      const subject = resolveTargetEntity(expr.scope ?? 'self', self, ctx);
      return Boolean(subject?.isMoving);
    }
    case 'is-grounded': {
      const subject = resolveTargetEntity(expr.scope ?? 'self', self, ctx);
      return Boolean(subject?.grounded);
    }
    case 'is-jumping': {
      const subject = resolveTargetEntity(expr.scope ?? 'self', self, ctx);
      return Boolean(subject?.isJumping);
    }
    case 'is-falling': {
      const subject = resolveTargetEntity(expr.scope ?? 'self', self, ctx);
      return Boolean(subject?.isFalling);
    }
  }
}

export function createFiberFromStack(
  stack: ScriptEventStack,
  ownerContext: 'object' | 'map' | 'ui',
  ownerId: string,
  dedupeKey?: string,
  collidedEntityId?: string
): ScriptFiber {
  return {
    id: `fib-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ownerContext,
    ownerId,
    dedupeKey,
    collidedEntityId,
    frames: [
      {
        blocks: stack.blocks,
        index: 0,
        loopType: 'seq',
      },
    ],
    waitTimer: 0,
    tempVars: {},
    done: stack.blocks.length === 0,
  };
}

function getArgNum(
  block: ScriptBlock,
  key: string,
  fallback: number,
  fiber: ScriptFiber,
  ctx: ScriptRuntimeContext
): number {
  const expr = block.args?.[key];
  if (!expr) return fallback;
  return toNumber(evaluateScriptExpr(expr, fiber, ctx));
}

function getArgStr(
  block: ScriptBlock,
  key: string,
  fallback: string,
  fiber: ScriptFiber,
  ctx: ScriptRuntimeContext
): string {
  const expr = block.args?.[key];
  if (!expr) return fallback;
  return String(evaluateScriptExpr(expr, fiber, ctx));
}

function resolveTargetEntity(
  scope: ScriptTargetScope | undefined,
  self: RuntimeEntity | undefined,
  ctx: ScriptRuntimeContext
): RuntimeEntity | undefined {
  if (scope === 'player') return findPlayerEntity(ctx.world);
  return self;
}

function resolveAudioOwnerId(
  scope: ScriptTargetScope,
  fiber: ScriptFiber,
  self: RuntimeEntity | undefined,
  ctx: ScriptRuntimeContext
): string {
  if (scope === 'player') return findPlayerEntity(ctx.world)?.id ?? 'player';
  if (scope === 'map') return ctx.world.mapId;
  if (scope === 'system') return 'game';
  return self ? self.id : fiber.ownerId;
}

function executeCommandBlock(
  block: ScriptBlock,
  fiber: ScriptFiber,
  ctx: ScriptRuntimeContext
): void {
  const cmd = block.command;
  if (!cmd) return;
  const self =
    fiber.ownerContext === 'object'
      ? ctx.world.entities.find((e) => e.id === fiber.ownerId)
      : undefined;
  const scopedEntity = resolveTargetEntity(block.scope, self, ctx);

  switch (cmd) {
    case 'move-by': {
      if (!scopedEntity) return;
      scopedEntity.x += getArgNum(block, 'dx', 0, fiber, ctx);
      scopedEntity.y += getArgNum(block, 'dy', 0, fiber, ctx);
      break;
    }
    case 'set-position': {
      if (!scopedEntity) return;
      scopedEntity.x = getArgNum(block, 'x', scopedEntity.x, fiber, ctx);
      scopedEntity.y = getArgNum(block, 'y', scopedEntity.y, fiber, ctx);
      break;
    }
    case 'jump': {
      if (!scopedEntity) return;
      const force = Math.abs(
        getArgNum(block, 'force', scopedEntity.characterConfig?.jumpForce ?? 320, fiber, ctx)
      );
      scopedEntity.vy = -force;
      scopedEntity.scriptVyImpulse = -force;
      scopedEntity.grounded = false;
      break;
    }
    case 'broadcast': {
      const msg = getArgStr(block, 'message', '', fiber, ctx).trim();
      if (msg) ctx.world.pendingBroadcasts.push(msg);
      break;
    }
    case 'change-map': {
      const mapName = getArgStr(block, 'mapName', '', fiber, ctx).trim();
      if (mapName) ctx.world.pendingMapChange = mapName;
      break;
    }
    case 'reset-map': {
      ctx.world.pendingResetMap = true;
      break;
    }
    case 'show-ui':
    case 'hide-ui': {
      const targetName = getArgStr(block, 'elementName', '', fiber, ctx).trim();
      if (!targetName) {
        ctx.world.uiOverlayVisible = cmd === 'show-ui';
      } else {
        const el = findUiElementAcrossLayouts(ctx, targetName);
        if (el) {
          ctx.world.uiElementOverrides[el.id] = {
            ...ctx.world.uiElementOverrides[el.id],
            visible: cmd === 'show-ui',
            ...(cmd === 'show-ui' ? { enabled: true } : {}),
          };
        }
      }
      break;
    }
    case 'set-ui-text': {
      const targetName = getArgStr(block, 'elementName', '', fiber, ctx).trim();
      const textVal = getArgStr(block, 'text', '', fiber, ctx);
      const el = findUiElementAcrossLayouts(ctx, targetName);
      if (el) {
        ctx.world.uiDynamicText[el.id] = textVal;
        ctx.world.uiElementOverrides[el.id] = {
          ...ctx.world.uiElementOverrides[el.id],
          text: textVal,
        };
      }
      break;
    }
    case 'destroy-self': {
      if (scopedEntity && !scopedEntity.destroyed) {
        scopedEntity.destroyed = true;
        ctx.world.pendingDestroyQueue.push(scopedEntity);
      }
      break;
    }
    case 'destroy-other': {
      if (fiber.collidedEntityId) {
        const other = ctx.world.entities.find(
          (e) => e.id === fiber.collidedEntityId && !e.destroyed
        );
        if (other) {
          other.destroyed = true;
          ctx.world.pendingDestroyQueue.push(other);
        }
      }
      break;
    }
    case 'spawn-object': {
      const objKey = getArgStr(block, 'objectName', '', fiber, ctx).trim().toLowerCase();
      const asset = ctx.universalAssets.find(
        (a) =>
          a.kind === 'object' &&
          (a.id.toLowerCase() === objKey || a.name.trim().toLowerCase() === objKey)
      );
      if (!asset) return;
      const sx = getArgNum(block, 'x', self ? self.x : 100, fiber, ctx);
      const sy = getArgNum(block, 'y', self ? self.y : 100, fiber, ctx);
      const spawnLayerId = self?.layerId ?? ctx.world.defaultLayerId ?? 'default';
      const spawnLayerOpacity = self?.layerOpacity ?? 1;
      const spawned = createRuntimeEntityFromGlobal(
        asset,
        spawnLayerId,
        spawnLayerOpacity,
        sx,
        sy,
        ctx.imagesById,
        ctx.universalAssets
      );
      ctx.world.pendingSpawnQueue.push(spawned);
      for (const childRef of spawned.childObjects) {
        const childAsset = ctx.objectsById.get(childRef.objectId);
        if (!childAsset) continue;
        const childEntity = createRuntimeEntityFromGlobal(
          childAsset,
          spawnLayerId,
          spawnLayerOpacity,
          spawned.x + childRef.offsetX,
          spawned.y + childRef.offsetY,
          ctx.imagesById,
          ctx.universalAssets,
          {
            parentId: spawned.id,
            offsetX: childRef.offsetX,
            offsetY: childRef.offsetY,
          }
        );
        ctx.world.pendingSpawnQueue.push(childEntity);
      }
      break;
    }
    case 'play-audio': {
      const audioName = (
        getArgStr(block, 'audioName', '', fiber, ctx) ||
        block.audioName ||
        ''
      ).trim();
      if (audioName) {
        const scope: ScriptTargetScope = block.scope ?? 'self';
        ctx.world.pendingAudioOps.push({
          action: 'play',
          audioName,
          scope,
          loop: Boolean(block.audioLoop),
          ownerId: resolveAudioOwnerId(scope, fiber, self, ctx),
          mapId: ctx.world.mapId,
        });
      }
      break;
    }
    case 'spawn-effect': {
      const color = getArgStr(block, 'color', '#FDE68A', fiber, ctx) || '#FDE68A';
      const count = Math.max(1, Math.min(40, Math.round(getArgNum(block, 'count', 12, fiber, ctx))));
      const origin = scopedEntity ?? findPlayerEntity(ctx.world);
      const cx = origin ? origin.x + origin.width / 2 : 160;
      const cy = origin ? origin.y + origin.height / 2 : 120;
      for (let i = 0; i < count; i++) {
        if (ctx.world.particles.length >= 220) break;
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = 40 + Math.random() * 110;
        const life = 0.45 + Math.random() * 0.45;
        ctx.world.particles.push({
          id: `fx-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 20,
          size: 3 + Math.random() * 4,
          color,
          life,
          maxLife: life,
        });
      }
      break;
    }
    case 'show-toast': {
      const text = getArgStr(block, 'text', '', fiber, ctx);
      if (!text.trim()) break;
      const color = getArgStr(block, 'color', '#FFFFFF', fiber, ctx) || '#FFFFFF';
      const isScreen = block.scope === 'system' || block.scope === 'map';
      const origin = isScreen ? undefined : scopedEntity;
      ctx.world.toasts.push({
        id: `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text,
        x: origin ? origin.x + origin.width / 2 : undefined,
        y: origin ? Math.max(4, origin.y - 10) : undefined,
        color,
        ttl: 1.4,
      });
      if (ctx.world.toasts.length > 24) {
        ctx.world.toasts = ctx.world.toasts.slice(-24);
      }
      break;
    }
    case 'watch-value': {
      const label = getArgStr(block, 'label', 'Value', fiber, ctx).trim() || 'Value';
      const rawVal = block.args?.value
        ? evaluateScriptExpr(block.args.value, fiber, ctx)
        : '';
      const player = findPlayerEntity(ctx.world);
      const prevVars = ctx.world.debugSnapshot?.vars ?? [];
      const nextVars = [
        ...prevVars.filter((v) => v.name !== label),
        { name: label, value: String(rawVal) },
      ].slice(-12);
      ctx.world.debugSnapshot = {
        time: Number(ctx.world.elapsedTime.toFixed(1)),
        score: ctx.world.score,
        playerX: player ? Math.round(player.x) : undefined,
        playerY: player ? Math.round(player.y) : undefined,
        entityCount: ctx.world.entities.filter((e) => !e.destroyed).length,
        vars: nextVars,
      };
      break;
    }
    case 'set-game-var':
    case 'add-game-var': {
      const varName = getArgStr(block, 'varName', '', fiber, ctx).trim();
      const targetVar = ctx.world.variables.find(
        (v) =>
          v.name.trim().toLowerCase() === varName.toLowerCase() || v.id === varName
      );
      if (!targetVar) return;
      const valExpr =
        cmd === 'add-game-var'
          ? block.args?.delta ?? block.args?.value
          : block.args?.value;
      const val = valExpr ? evaluateScriptExpr(valExpr, fiber, ctx) : 0;
      if (cmd === 'add-game-var') {
        targetVar.value =
          toNumber(
            typeof targetVar.value === 'object' ? targetVar.value.x : targetVar.value
          ) + toNumber(val);
      } else {
        targetVar.value = (
          typeof val === 'boolean' ? (val ? 1 : 0) : val
        ) as GameVariable['value'];
      }
      break;
    }
    case 'set-table-cell': {
      const tblName = getArgStr(block, 'tableName', '', fiber, ctx).trim();
      const table = ctx.world.variableTables.find(
        (t) =>
          t.name.trim().toLowerCase() === tblName.toLowerCase() || t.id === tblName
      );
      if (!table || table.rows.length === 0) return;
      const rowIdx = Math.max(
        0,
        Math.min(
          table.rows.length - 1,
          Math.floor(getArgNum(block, 'row', 1, fiber, ctx)) - 1
        )
      );
      const colKey = getArgStr(block, 'colName', '', fiber, ctx).trim();
      const col = table.columns.find(
        (c) => c.id === colKey || c.name.trim().toLowerCase() === colKey.toLowerCase()
      );
      if (!col) return;
      const val = block.args?.value
        ? evaluateScriptExpr(block.args.value, fiber, ctx)
        : '';
      table.rows[rowIdx].cells[col.id] =
        typeof val === 'boolean' ? (val ? 1 : 0) : val;
      break;
    }
  }
}

export function stepScriptFiber(
  fiber: ScriptFiber,
  dt: number,
  ctx: ScriptRuntimeContext
): void {
  if (fiber.done) return;

  if (fiber.waitTimer > 0) {
    fiber.waitTimer = Math.max(0, fiber.waitTimer - dt);
    if (fiber.waitTimer > 0) return;
  }

  if (fiber.waitCondition) {
    const satisfied = toBoolean(
      evaluateScriptExpr(fiber.waitCondition, fiber, ctx)
    );
    if (!satisfied) return;
    fiber.waitCondition = undefined;
  }

  let budget = 250;
  while (budget > 0 && !fiber.done && fiber.frames.length > 0) {
    budget -= 1;
    const top = fiber.frames[fiber.frames.length - 1];

    if (top.index >= top.blocks.length) {
      if (top.loopType === 'loop-forever') {
        top.index = 0;
        break;
      }
      if (top.loopType === 'loop-times' && (top.remainingCount ?? 0) > 1) {
        top.remainingCount = (top.remainingCount ?? 1) - 1;
        top.index = 0;
        break;
      }
      if (top.loopType === 'loop-until') {
        const condDone = toBoolean(
          evaluateScriptExpr(top.condition, fiber, ctx)
        );
        if (!condDone) {
          top.index = 0;
          break;
        }
      }
      if (
        top.loopType === 'loop-for-range' &&
        top.rangeVar !== undefined &&
        top.rangeCurrent !== undefined &&
        top.rangeEnd !== undefined &&
        top.rangeStep !== undefined
      ) {
        const nextVal = top.rangeCurrent + top.rangeStep;
        const keepGoing =
          top.rangeStep >= 0 ? nextVal <= top.rangeEnd : nextVal >= top.rangeEnd;
        if (keepGoing) {
          top.rangeCurrent = nextVal;
          fiber.tempVars[top.rangeVar] = nextVal;
          top.index = 0;
          break;
        }
      }
      fiber.frames.pop();
      if (fiber.frames.length === 0) {
        fiber.done = true;
      }
      continue;
    }

    const block = top.blocks[top.index];
    top.index += 1;
    const self =
      fiber.ownerContext === 'object'
        ? ctx.world.entities.find((e) => e.id === fiber.ownerId)
        : undefined;

    switch (block.type) {
      case 'wait-seconds': {
        const secs = Math.max(
          0,
          block.expr
            ? toNumber(evaluateScriptExpr(block.expr, fiber, ctx))
            : block.durationSec ?? 1
        );
        if (secs > 0) {
          fiber.waitTimer = secs;
          return;
        }
        break;
      }
      case 'wait-until': {
        if (!toBoolean(evaluateScriptExpr(block.condition, fiber, ctx))) {
          fiber.waitCondition = block.condition;
          return;
        }
        break;
      }
      case 'exit-script': {
        fiber.frames = [];
        fiber.done = true;
        return;
      }
      case 'break': {
        while (fiber.frames.length > 0) {
          const popped = fiber.frames.pop();
          if (popped && popped.loopType !== 'seq') break;
        }
        if (fiber.frames.length === 0) fiber.done = true;
        break;
      }
      case 'continue': {
        while (fiber.frames.length > 0) {
          const cur = fiber.frames[fiber.frames.length - 1];
          if (cur.loopType !== 'seq') {
            cur.index = cur.blocks.length;
            break;
          }
          fiber.frames.pop();
        }
        break;
      }
      case 'if-else': {
        const branchOk = toBoolean(
          evaluateScriptExpr(block.condition, fiber, ctx)
        );
        const branch = branchOk ? block.children : block.elseChildren;
        if (branch && branch.length > 0) {
          fiber.frames.push({
            blocks: branch,
            index: 0,
            loopType: 'seq',
          });
        }
        break;
      }
      case 'random-chance': {
        const pct = block.expr
          ? toNumber(evaluateScriptExpr(block.expr, fiber, ctx))
          : 50;
        const hit = Math.random() * 100 < pct;
        const branch = hit ? block.children : block.elseChildren;
        if (branch && branch.length > 0) {
          fiber.frames.push({
            blocks: branch,
            index: 0,
            loopType: 'seq',
          });
        }
        break;
      }
      case 'loop-times': {
        const count = Math.max(
          0,
          Math.floor(toNumber(evaluateScriptExpr(block.count, fiber, ctx)))
        );
        if (count > 0 && block.children && block.children.length > 0) {
          fiber.frames.push({
            blocks: block.children,
            index: 0,
            loopType: 'loop-times',
            remainingCount: count,
          });
        }
        break;
      }
      case 'loop-forever': {
        if (block.children && block.children.length > 0) {
          fiber.frames.push({
            blocks: block.children,
            index: 0,
            loopType: 'loop-forever',
          });
        }
        break;
      }
      case 'loop-until': {
        if (
          block.children &&
          block.children.length > 0 &&
          !toBoolean(evaluateScriptExpr(block.condition, fiber, ctx))
        ) {
          fiber.frames.push({
            blocks: block.children,
            index: 0,
            loopType: 'loop-until',
            condition: block.condition,
          });
        }
        break;
      }
      case 'loop-for-range': {
        const start = Math.round(toNumber(evaluateScriptExpr(block.fromExpr, fiber, ctx)));
        const end = Math.round(toNumber(evaluateScriptExpr(block.toExpr, fiber, ctx)));
        const varName = (block.varName ?? 'i').trim() || 'i';
        const step = start <= end ? 1 : -1;
        if (block.children && block.children.length > 0) {
          fiber.tempVars[varName] = start;
          fiber.frames.push({
            blocks: block.children,
            index: 0,
            loopType: 'loop-for-range',
            rangeVar: varName,
            rangeCurrent: start,
            rangeEnd: end,
            rangeStep: step,
          });
        }
        break;
      }
      case 'create-local-var':
      case 'set-local-var': {
        const key = (block.varName ?? 'my_variable').trim();
        if (key) {
          fiber.tempVars[key] = evaluateScriptExpr(block.expr, fiber, ctx);
        }
        break;
      }
      case 'set-local-attr':
      case 'add-local-attr': {
        if (!self) break;
        const key = (block.varName ?? '').trim();
        if (!key) break;
        const val = evaluateScriptExpr(block.expr, fiber, ctx);
        if (block.type === 'add-local-attr') {
          const prev = toNumber(readLocalAttrValue(self, key));
          self.localAttributes[key] = prev + toNumber(val);
        } else {
          self.localAttributes[key] = val;
        }
        break;
      }
      case 'set-attribute':
      case 'add-attribute': {
        const val = evaluateScriptExpr(block.expr, fiber, ctx);
        writeAttrValue(
          block.scope ?? 'self',
          block.attr ?? 'x',
          val,
          block.type === 'add-attribute',
          self,
          ctx,
          fiber.ownerContext,
          fiber.ownerId
        );
        break;
      }
      case 'tween-attribute': {
        const scope = block.scope ?? 'self';
        const attr = block.attr ?? 'x';
        const endVal = toNumber(evaluateScriptExpr(block.expr, fiber, ctx));
        const startVal = toNumber(
          resolveAttrValue(scope, attr, self, ctx, fiber.ownerContext, fiber.ownerId)
        );
        const duration = Math.max(0.05, block.durationSec ?? 0.5);
        ctx.world.tweens.push({
          id: `tw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ownerContext: fiber.ownerContext,
          ownerId: fiber.ownerId,
          scope,
          attr,
          startVal,
          endVal,
          elapsed: 0,
          duration,
        });
        break;
      }
      case 'play-anim': {
        const target = resolveTargetEntity(block.scope, self, ctx);
        if (!target) break;
        const clipName = (block.animName ?? block.varName ?? '').trim();
        if (!clipName) break;
        const clip = findAnimationClipByName(target.animations, clipName);
        if (!clip) break;
        const desiredLoop = block.animLoop !== false;
        const alreadyPlayingSame =
          target.animPlaying &&
          target.activeAnimName?.trim().toLowerCase() === clip.name.trim().toLowerCase();
        if (!alreadyPlayingSame) {
          target.activeAnimName = clip.name;
          target.animTimer = 0;
        }
        target.animPlaying = true;
        target.animLoop = desiredLoop;
        if (clip.frames.length > 0 && !alreadyPlayingSame) {
          const frame0 = ctx.imagesById.get(clip.frames[0].spriteAssetId);
          if (frame0?.dataUrl) {
            target.spriteUrl = frame0.dataUrl;
          }
        }
        break;
      }
      case 'stop-anim': {
        const target = resolveTargetEntity(block.scope, self, ctx);
        if (!target) break;
        target.animPlaying = false;
        target.activeAnimName = null;
        target.animTimer = 0;
        target.spriteUrl = target.baseSpriteUrl;
        break;
      }
      case 'play-audio': {
        const audioName = (
          block.audioName ??
          getArgStr(block, 'audioName', '', fiber, ctx)
        ).trim();
        if (!audioName) break;
        const scope: ScriptTargetScope = block.scope ?? 'self';
        ctx.world.pendingAudioOps.push({
          action: 'play',
          audioName,
          scope,
          loop: Boolean(block.audioLoop),
          ownerId: resolveAudioOwnerId(scope, fiber, self, ctx),
          mapId: ctx.world.mapId,
        });
        break;
      }
      case 'stop-audio': {
        const audioName = (
          block.audioName ??
          getArgStr(block, 'audioName', '', fiber, ctx)
        ).trim();
        const scope: ScriptTargetScope = block.scope ?? 'self';
        ctx.world.pendingAudioOps.push({
          action: 'stop',
          audioName,
          scope,
          loop: false,
          ownerId: resolveAudioOwnerId(scope, fiber, self, ctx),
          mapId: ctx.world.mapId,
        });
        break;
      }
      case 'run-command': {
        executeCommandBlock(block, fiber, ctx);
        break;
      }
    }
  }
}
