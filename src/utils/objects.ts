import type {
  CharacterConfig,
  CharacterMovementPattern,
  ChildObjectAttachment,
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectComponentInstance,
  ObjectLocalAttribute,
  ObjectScript,
  ObjectTeam,
  ObjectType,
  TextureFitMode,
  UniversalAsset,
} from '../types/asset';
import type { GameTeam, MapPlacement } from '../types/project';
import { normalizeObjectAnimations } from './animations';
import { normalizeComponents } from './components';
import { normalizeObjectScripts } from './scripts';

export interface ObjectTypeMeta {
  id: ObjectType;
  type: ObjectType;
  label: string;
  pluralLabel: string;
  shortDesc: string;
  defaultName: string;
  accentHex: string;
}

export const OBJECT_TYPE_OPTIONS: ObjectTypeMeta[] = [
  {
    id: 'block',
    type: 'block',
    label: 'Block',
    pluralLabel: 'Blocks',
    shortDesc: 'Solid obstacle or tile that characters collide with.',
    defaultName: 'Block',
    accentHex: '#A8C7FA',
  },
  {
    id: 'decoration',
    type: 'decoration',
    label: 'Decoration',
    pluralLabel: 'Decorations',
    shortDesc: 'Visual or interactable object without team or collisions. Supports animations and scripts.',
    defaultName: 'Deco',
    accentHex: '#E0C0F8',
  },
  {
    id: 'prop',
    type: 'prop',
    label: 'Prop',
    pluralLabel: 'Props',
    shortDesc: 'Dynamic object with team, collisions, optional movement, and scripts.',
    defaultName: 'Prop',
    accentHex: '#FCD34D',
  },
  {
    id: 'character',
    type: 'character',
    label: 'Character',
    pluralLabel: 'Characters',
    shortDesc: 'Interactive actor with movement, scripts, and custom animations.',
    defaultName: 'Character',
    accentHex: '#A6F0C6',
  },
];

export const OBJECT_TYPE_META = OBJECT_TYPE_OPTIONS;

export const CHARACTER_MOVEMENT_PATTERNS: {
  id: CharacterMovementPattern;
  label: string;
}[] = [
  { id: 'patrol-horizontal', label: 'Patrol Horizontal' },
  { id: 'patrol-vertical', label: 'Patrol Vertical' },
  { id: 'wander', label: 'Wander' },
  { id: 'follow-player', label: 'Follow Player' },
];

export const TEXTURE_FIT_OPTIONS: {
  id: TextureFitMode;
  label: string;
}[] = [
  { id: 'stretch', label: 'Stretch' },
  { id: 'cover', label: 'Fill / Fit' },
  { id: 'tile', label: 'Tile' },
];

export const HITBOX_PRESETS_3X3: {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}[] = [
  { id: 'tl', label: 'Top Left', x: 0, y: 0, width: 34, height: 34 },
  { id: 'tc', label: 'Top', x: 33, y: 0, width: 34, height: 34 },
  { id: 'tr', label: 'Top Right', x: 66, y: 0, width: 34, height: 34 },
  { id: 'ml', label: 'Left', x: 0, y: 33, width: 34, height: 34 },
  { id: 'mc', label: 'Center', x: 33, y: 33, width: 34, height: 34 },
  { id: 'mr', label: 'Right', x: 66, y: 33, width: 34, height: 34 },
  { id: 'bl', label: 'Bottom Left', x: 0, y: 66, width: 34, height: 34 },
  { id: 'bc', label: 'Bottom', x: 33, y: 66, width: 34, height: 34 },
  { id: 'br', label: 'Bottom Right', x: 66, y: 66, width: 34, height: 34 },
];

export const TEAM_COLOR_PALETTE = [
  '#3B82F6',
  '#EF4444',
  '#10B981',
  '#F59E0B',
  '#A855F7',
  '#EC4899',
  '#06B6D4',
  '#F97316',
];

export function normalizeGameTeams(raw: GameTeam[] | undefined): GameTeam[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const out: GameTeam[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) continue;
    const id =
      typeof item.id === 'string' && item.id.trim().length > 0
        ? item.id.trim()
        : `team-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    const color =
      typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color.trim())
        ? item.color.trim().toUpperCase()
        : TEAM_COLOR_PALETTE[out.length % TEAM_COLOR_PALETTE.length];
    out.push({ id, name, color });
  }
  return out;
}

export function createGameTeam(name: string, color?: string): GameTeam {
  return {
    id: `team-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || 'Equipo',
    color: color || TEAM_COLOR_PALETTE[Math.floor(Math.random() * TEAM_COLOR_PALETTE.length)],
  };
}

export function resolveTeamLabel(
  teamId: string | undefined,
  teams: GameTeam[] | undefined
): string {
  const clean = (teamId ?? '').trim();
  if (!clean) return 'Sin equipo';
  const found = (teams ?? []).find(
    (t) => t.id === clean || t.name.toLowerCase() === clean.toLowerCase()
  );
  return found ? found.name : clean;
}

export function normalizeLocalAttributes(
  raw: ObjectLocalAttribute[] | undefined
): ObjectLocalAttribute[] {
  if (!Array.isArray(raw)) return [];
  const seenNames = new Set<string>();
  const out: ObjectLocalAttribute[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rawName = typeof item.name === 'string' ? item.name.trim() : '';
    if (!rawName) continue;
    let name = rawName;
    let suffix = 2;
    while (seenNames.has(name.toLowerCase())) {
      name = `${rawName} ${suffix++}`;
    }
    seenNames.add(name.toLowerCase());
    const type: ObjectLocalAttribute['type'] =
      item.type === 'text' || item.type === 'boolean' ? item.type : 'number';
    let value: number | string | boolean = item.value;
    if (type === 'number') {
      value =
        typeof item.value === 'number' && Number.isFinite(item.value)
          ? item.value
          : Number(item.value) || 0;
    } else if (type === 'boolean') {
      value = Boolean(item.value);
    } else {
      value = item.value !== undefined && item.value !== null ? String(item.value) : '';
    }
    out.push({
      id:
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id
          : `attr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      type,
      value,
    });
  }
  return out;
}

export function getObjectTypeMeta(type: ObjectType = 'block'): ObjectTypeMeta {
  return OBJECT_TYPE_OPTIONS.find((m) => m.id === type) ?? OBJECT_TYPE_OPTIONS[0];
}

export const DEFAULT_CHARACTER_CONFIG: CharacterConfig = {
  perspective: 'platformer',
  controlMode: 'player',
  movementPattern: 'patrol-horizontal',
  moveSpeed: 180,
  jumpForce: 340,
  gravity: 900,
  directions: '8-way',
};

export function getDefaultCharacterConfig(
  objectType: ObjectType = 'character'
): CharacterConfig {
  return {
    ...DEFAULT_CHARACTER_CONFIG,
    controlMode: objectType === 'prop' ? 'none' : 'player',
  };
}

export function normalizeCharacterConfig(
  cfg?: Partial<CharacterConfig>,
  objectType: ObjectType = 'character'
): CharacterConfig {
  const def = getDefaultCharacterConfig(objectType);
  const controlMode: CharacterConfig['controlMode'] =
    cfg?.controlMode === 'none' ||
    cfg?.controlMode === 'movement' ||
    cfg?.controlMode === 'player'
      ? cfg.controlMode
      : def.controlMode;
  return {
    perspective: cfg?.perspective === 'top-down' ? 'top-down' : 'platformer',
    controlMode,
    movementPattern:
      cfg?.movementPattern === 'patrol-vertical' ||
      cfg?.movementPattern === 'wander' ||
      cfg?.movementPattern === 'follow-player'
        ? cfg.movementPattern
        : 'patrol-horizontal',
    moveSpeed:
      typeof cfg?.moveSpeed === 'number' && Number.isFinite(cfg.moveSpeed)
        ? Math.max(10, Math.min(1000, Math.round(cfg.moveSpeed)))
        : def.moveSpeed,
    jumpForce:
      typeof cfg?.jumpForce === 'number' && Number.isFinite(cfg.jumpForce)
        ? Math.max(0, Math.min(1500, Math.round(cfg.jumpForce)))
        : def.jumpForce,
    gravity:
      typeof cfg?.gravity === 'number' && Number.isFinite(cfg.gravity)
        ? Math.max(0, Math.min(3000, Math.round(cfg.gravity)))
        : def.gravity,
    directions: cfg?.directions === '4-way' ? '4-way' : '8-way',
  };
}

export function formatCharacterSummary(
  cfg?: Partial<CharacterConfig>,
  objectType: ObjectType = 'character'
): string {
  const c = normalizeCharacterConfig(cfg, objectType);
  const persp = c.perspective === 'top-down' ? 'Top-Down' : 'Platformer';
  const ctrl =
    c.controlMode === 'none'
      ? 'Static'
      : c.controlMode === 'player'
      ? 'Player'
      : c.movementPattern;
  return `${persp} · ${ctrl}`;
}

export function resolveObjectSprite(
  asset: UniversalAsset,
  allAssets: UniversalAsset[]
): UniversalAsset | undefined {
  if (asset.spriteAssetId) {
    const found = allAssets.find(
      (a) => a.id === asset.spriteAssetId && a.kind === 'image'
    );
    if (found) return found;
  }
  return undefined;
}

export function getDefaultCollisionBox(type: ObjectType = 'block'): CollisionBoxConfig {
  return {
    enabled: type !== 'decoration',
    shape: 'box',
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  };
}

export function normalizeCollisionBox(
  cb: Partial<CollisionBoxConfig> | undefined,
  type: ObjectType = 'block'
): CollisionBoxConfig {
  const def = getDefaultCollisionBox(type);
  const shape = cb?.shape === 'circle' ? 'circle' : 'box';
  const width =
    typeof cb?.width === 'number' && Number.isFinite(cb.width)
      ? Math.max(10, Math.min(100, Math.round(cb.width)))
      : def.width;
  const height =
    typeof cb?.height === 'number' && Number.isFinite(cb.height)
      ? Math.max(10, Math.min(100, Math.round(cb.height)))
      : def.height;
  const x =
    typeof cb?.x === 'number' && Number.isFinite(cb.x)
      ? Math.max(0, Math.min(100 - width, Math.round(cb.x)))
      : def.x;
  const y =
    typeof cb?.y === 'number' && Number.isFinite(cb.y)
      ? Math.max(0, Math.min(100 - height, Math.round(cb.y)))
      : def.y;

  return {
    enabled:
      type === 'decoration'
        ? false
        : typeof cb?.enabled === 'boolean'
        ? cb.enabled
        : def.enabled,
    shape,
    x,
    y,
    width,
    height,
  };
}

export async function computeAutoCollisionBoxFromDataUrl(
  dataUrl: string,
  objectType: ObjectType = 'block'
): Promise<CollisionBoxConfig | null> {
  if (!dataUrl || typeof document === 'undefined') return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('load failed'));
      el.src = dataUrl;
    });
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (w <= 0 || h <= 0) return null;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = pixels[(y * w + x) * 4 + 3];
        if (a > 12) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return getDefaultCollisionBox(objectType);
    return normalizeCollisionBox(
      {
        enabled: objectType !== 'decoration',
        shape: 'box',
        x: Math.round((minX / w) * 100),
        y: Math.round((minY / h) * 100),
        width: Math.max(10, Math.round(((maxX - minX + 1) / w) * 100)),
        height: Math.max(10, Math.round(((maxY - minY + 1) / h) * 100)),
      },
      objectType
    );
  } catch {
    return null;
  }
}

export function normalizeHitboxes(list: HitboxConfig[] | undefined): HitboxConfig[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((hb) => hb && typeof hb === 'object')
    .map((hb, idx) => {
      const width =
        typeof hb.width === 'number' && Number.isFinite(hb.width)
          ? Math.max(10, Math.min(100, Math.round(hb.width)))
          : 50;
      const height =
        typeof hb.height === 'number' && Number.isFinite(hb.height)
          ? Math.max(10, Math.min(100, Math.round(hb.height)))
          : 50;
      const x =
        typeof hb.x === 'number' && Number.isFinite(hb.x)
          ? Math.max(0, Math.min(100 - width, Math.round(hb.x)))
          : 25;
      const y =
        typeof hb.y === 'number' && Number.isFinite(hb.y)
          ? Math.max(0, Math.min(100 - height, Math.round(hb.y)))
          : 25;
      return {
        id:
          typeof hb.id === 'string' && hb.id.trim().length > 0
            ? hb.id
            : `hb-${Date.now()}-${idx}`,
        name:
          typeof hb.name === 'string' && hb.name.trim().length > 0
            ? hb.name.trim()
            : `Hitbox ${idx + 1}`,
        shape: hb.shape === 'circle' ? 'circle' : 'box',
        x,
        y,
        width,
        height,
      };
    });
}

export function normalizeChildObjects(
  list: ChildObjectAttachment[] | undefined
): ChildObjectAttachment[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item.objectId === 'string' && item.objectId.trim().length > 0)
    .map((item, idx) => ({
      id:
        typeof item.id === 'string' && item.id.trim().length > 0
          ? item.id
          : `child-${Date.now()}-${idx}`,
      objectId: item.objectId,
      offsetX:
        typeof item.offsetX === 'number' && Number.isFinite(item.offsetX)
          ? Math.round(item.offsetX)
          : 0,
      offsetY:
        typeof item.offsetY === 'number' && Number.isFinite(item.offsetY)
          ? Math.round(item.offsetY)
          : 0,
    }));
}

export interface ResolvedPlacementProps {
  globalObject: UniversalAsset | undefined;
  hasGlobal: boolean;
  name: string;
  objectType: ObjectType;
  spriteAssetId: string | undefined;
  sprite: UniversalAsset | undefined;
  width: number | undefined;
  height: number | undefined;
  description: string;
  tintColor: string;
  opacity: number;
  textureFit: TextureFitMode;
  team: ObjectTeam;
  enabled: boolean;
  blockBullets: boolean;
  childObjects: ChildObjectAttachment[];
  components: ObjectComponentInstance[];
  characterConfig: CharacterConfig | undefined;
  collisionBox: CollisionBoxConfig;
  hitboxes: HitboxConfig[];
  scripts: ObjectScript[];
  animations: ObjectAnimationsConfig;
  localAttributes: ObjectLocalAttribute[];
  isOverridden: boolean;
  isOrphaned: boolean;
}

export function resolvePlacementProps(
  placement: MapPlacement,
  objectsById: Map<string, UniversalAsset>,
  universalAssets: UniversalAsset[]
): ResolvedPlacementProps {
  const globalObject = objectsById.get(placement.objectId);
  const ov = placement.override;
  const objectType: ObjectType =
    ov?.objectType ?? globalObject?.objectType ?? 'block';
  const meta = getObjectTypeMeta(objectType);
  const name = ov?.name ?? globalObject?.name ?? meta.defaultName;
  const spriteAssetId =
    ov && 'spriteAssetId' in ov
      ? ov.spriteAssetId ?? undefined
      : globalObject?.spriteAssetId;
  const sprite = spriteAssetId
    ? universalAssets.find((a) => a.id === spriteAssetId && a.kind === 'image')
    : undefined;
  const width =
    typeof placement.width === 'number' && Number.isFinite(placement.width)
      ? Math.max(8, Math.round(placement.width))
      : typeof ov?.width === 'number' && Number.isFinite(ov.width)
      ? Math.max(8, Math.round(ov.width))
      : typeof globalObject?.width === 'number' && Number.isFinite(globalObject.width)
      ? Math.max(8, Math.round(globalObject.width))
      : undefined;
  const height =
    typeof placement.height === 'number' && Number.isFinite(placement.height)
      ? Math.max(8, Math.round(placement.height))
      : typeof ov?.height === 'number' && Number.isFinite(ov.height)
      ? Math.max(8, Math.round(ov.height))
      : typeof globalObject?.height === 'number' && Number.isFinite(globalObject.height)
      ? Math.max(8, Math.round(globalObject.height))
      : undefined;

  const description = ov?.description ?? globalObject?.description ?? '';
  const tintColor = ov?.tintColor ?? globalObject?.tintColor ?? '#FFFFFF';
  const rawOpacity = ov?.opacity ?? globalObject?.opacity;
  const opacity =
    typeof rawOpacity === 'number' && Number.isFinite(rawOpacity)
      ? Math.max(0, Math.min(100, Math.round(rawOpacity)))
      : 100;
  const rawFit = ov?.textureFit ?? globalObject?.textureFit;
  const textureFit: TextureFitMode =
    rawFit === 'cover' || rawFit === 'tile' ? rawFit : 'stretch';
  const rawTeam = ov?.team !== undefined ? ov.team : globalObject?.team;
  const team: ObjectTeam =
    objectType === 'decoration'
      ? ''
      : typeof rawTeam === 'string'
      ? rawTeam.trim()
      : '';
  const enabled =
    typeof ov?.enabled === 'boolean'
      ? ov.enabled
      : typeof globalObject?.enabled === 'boolean'
      ? globalObject.enabled
      : true;
  const blockBullets =
    typeof ov?.blockBullets === 'boolean'
      ? ov.blockBullets
      : typeof globalObject?.blockBullets === 'boolean'
      ? globalObject.blockBullets
      : objectType === 'block';
  const childObjects = normalizeChildObjects(
    ov?.childObjects ?? globalObject?.childObjects
  );
  const components = normalizeComponents(
    ov?.components ?? globalObject?.components
  );

  const characterConfig =
    objectType === 'character' || objectType === 'prop'
      ? normalizeCharacterConfig(
          ov?.characterConfig ?? globalObject?.characterConfig,
          objectType
        )
      : undefined;

  const collisionBox = normalizeCollisionBox(
    ov?.collisionBox ?? globalObject?.collisionBox,
    objectType
  );
  const hitboxes =
    objectType === 'decoration'
      ? []
      : normalizeHitboxes(ov?.hitboxes ?? globalObject?.hitboxes);
  const scripts = normalizeObjectScripts(ov?.scripts ?? globalObject?.scripts);
  const animations = normalizeObjectAnimations(
    ov?.animations ?? globalObject?.animations,
    objectType
  );
  const localAttributes = normalizeLocalAttributes(
    ov?.localAttributes ?? globalObject?.localAttributes
  );

  return {
    globalObject,
    hasGlobal: Boolean(globalObject),
    name,
    objectType,
    spriteAssetId,
    sprite,
    width,
    height,
    description,
    tintColor,
    opacity,
    textureFit,
    team,
    enabled,
    blockBullets,
    childObjects,
    components,
    characterConfig,
    collisionBox,
    hitboxes,
    scripts,
    animations,
    localAttributes,
    isOverridden: Boolean(ov && Object.keys(ov).length > 0),
    isOrphaned: !globalObject,
  };
}
