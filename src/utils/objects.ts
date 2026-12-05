import type {
  CharacterConfig,
  CharacterMovementPattern,
  ObjectAssetType,
  UniversalAsset,
} from '../types/asset';
import type { MapPlacement } from '../types/project';

export const OBJECT_TYPE_OPTIONS: {
  id: ObjectAssetType;
  label: string;
  pluralLabel: string;
  defaultName: string;
}[] = [
  { id: 'block', label: 'Block', pluralLabel: 'Blocks', defaultName: 'New Block' },
  {
    id: 'character',
    label: 'Character',
    pluralLabel: 'Characters',
    defaultName: 'New Character',
  },
  {
    id: 'decoration',
    label: 'Decoration',
    pluralLabel: 'Decoration',
    defaultName: 'New Decoration',
  },
  { id: 'prop', label: 'Prop', pluralLabel: 'Props', defaultName: 'New Prop' },
];

export const CHARACTER_MOVEMENT_PATTERNS: {
  id: CharacterMovementPattern;
  label: string;
}[] = [
  { id: 'idle', label: 'Idle (Still)' },
  { id: 'patrol-horizontal', label: 'Horizontal Patrol' },
  { id: 'patrol-vertical', label: 'Vertical Patrol' },
  { id: 'wander', label: 'Wander' },
  { id: 'follow-player', label: 'Follow Player' },
];

export const DEFAULT_CHARACTER_CONFIG: CharacterConfig = {
  perspective: 'platformer',
  controlMode: 'player',
  movementPattern: 'patrol-horizontal',
  moveSpeed: 160,
  jumpForce: 320,
  gravity: 900,
  directions: '8-way',
};

export function normalizeCharacterConfig(cfg?: Partial<CharacterConfig>): CharacterConfig {
  return {
    perspective: cfg?.perspective === 'top-down' ? 'top-down' : 'platformer',
    controlMode: cfg?.controlMode === 'movement' ? 'movement' : 'player',
    movementPattern: cfg?.movementPattern ?? 'patrol-horizontal',
    moveSpeed:
      typeof cfg?.moveSpeed === 'number' && Number.isFinite(cfg.moveSpeed)
        ? Math.max(10, Math.min(1000, cfg.moveSpeed))
        : 160,
    jumpForce:
      typeof cfg?.jumpForce === 'number' && Number.isFinite(cfg.jumpForce)
        ? Math.max(0, Math.min(1500, cfg.jumpForce))
        : 320,
    gravity:
      typeof cfg?.gravity === 'number' && Number.isFinite(cfg.gravity)
        ? Math.max(0, Math.min(3000, cfg.gravity))
        : 900,
    directions: cfg?.directions === '4-way' ? '4-way' : '8-way',
  };
}

export function formatCharacterSummary(cfg?: CharacterConfig): string {
  const normalized = normalizeCharacterConfig(cfg);
  const perspectiveLabel = normalized.perspective === 'top-down' ? 'Top-Down' : 'Platformer';
  const controlLabel =
    normalized.controlMode === 'player'
      ? 'Player'
      : CHARACTER_MOVEMENT_PATTERNS.find((p) => p.id === normalized.movementPattern)?.label ??
        'Movement';
  return `${perspectiveLabel} · ${controlLabel}`;
}

export function getObjectTypeMeta(type: ObjectAssetType = 'block') {
  return OBJECT_TYPE_OPTIONS.find((item) => item.id === type) ?? OBJECT_TYPE_OPTIONS[0];
}

export function resolveObjectSprite(
  obj: UniversalAsset | undefined,
  assets: UniversalAsset[]
): UniversalAsset | undefined {
  if (!obj?.spriteAssetId) return undefined;
  return assets.find((a) => a.id === obj.spriteAssetId && a.kind === 'image');
}

export interface ResolvedPlacementProps {
  name: string;
  objectType: ObjectAssetType;
  spriteAssetId?: string;
  sprite?: UniversalAsset;
  characterConfig?: CharacterConfig;
  isOverridden: boolean;
  hasGlobal: boolean;
  globalObject?: UniversalAsset;
}

export function resolvePlacementProps(
  placement: MapPlacement,
  objectsById: Map<string, UniversalAsset>,
  allAssets: UniversalAsset[]
): ResolvedPlacementProps {
  const globalObject = placement.objectId ? objectsById.get(placement.objectId) : undefined;
  const ov = placement.override;

  const objectType: ObjectAssetType =
    ov?.objectType ?? globalObject?.objectType ?? 'block';
  const name = ov?.name ?? globalObject?.name ?? 'Local Object';

  let spriteAssetId: string | undefined;
  if (ov && 'spriteAssetId' in ov) {
    spriteAssetId = ov.spriteAssetId ?? undefined;
  } else {
    spriteAssetId = globalObject?.spriteAssetId;
  }

  const sprite = spriteAssetId
    ? allAssets.find((a) => a.id === spriteAssetId && a.kind === 'image')
    : undefined;

  const characterConfig =
    objectType === 'character'
      ? normalizeCharacterConfig(ov?.characterConfig ?? globalObject?.characterConfig)
      : undefined;

  return {
    name,
    objectType,
    spriteAssetId,
    sprite,
    characterConfig,
    isOverridden: Boolean(ov && Object.keys(ov).length > 0),
    hasGlobal: Boolean(globalObject),
    globalObject,
  };
}
