import type {
  CharacterConfig,
  CharacterMovementPattern,
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectAssetType,
  ObjectScript,
  UniversalAsset,
} from '../types/asset';
import type { MapPlacement } from '../types/project';
import { normalizeObjectAnimations } from './animations';
import { normalizeObjectScripts } from './scripts';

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

export function getDefaultCollisionBox(objectType: ObjectAssetType = 'block'): CollisionBoxConfig {
  return {
    enabled: objectType === 'block' || objectType === 'character',
    shape: 'box',
    x: 0,
    y: 0,
    width: 100,
    height: 100,
  };
}

function clampPct(val: unknown, min: number, max: number, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(min, Math.min(max, Math.round(val)))
    : fallback;
}

export function normalizeCollisionBox(
  cfg?: Partial<CollisionBoxConfig> | null,
  objectType: ObjectAssetType = 'block'
): CollisionBoxConfig {
  const def = getDefaultCollisionBox(objectType);
  if (!cfg) return def;
  const shape = cfg.shape === 'circle' ? 'circle' : 'box';
  const width = clampPct(cfg.width, 5, 200, def.width);
  const height = shape === 'circle' ? width : clampPct(cfg.height, 5, 200, def.height);
  return {
    enabled: typeof cfg.enabled === 'boolean' ? cfg.enabled : def.enabled,
    shape,
    x: clampPct(cfg.x, -50, 150, def.x),
    y: clampPct(cfg.y, -50, 150, def.y),
    width,
    height,
  };
}

export function normalizeHitboxes(list?: HitboxConfig[] | null): HitboxConfig[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((h) => h && typeof h === 'object')
    .map((h, idx) => {
      const shape = h.shape === 'circle' ? 'circle' : 'box';
      const width = clampPct(h.width, 5, 200, 100);
      const height = shape === 'circle' ? width : clampPct(h.height, 5, 200, 100);
      return {
        id: String(h.id || `hb-${idx}-${Date.now()}`),
        name: String(h.name || `hitbox_${idx + 1}`).trim() || `hitbox_${idx + 1}`,
        shape,
        x: clampPct(h.x, -50, 150, 0),
        y: clampPct(h.y, -50, 150, 0),
        width,
        height,
      };
    });
}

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
  collisionBox: CollisionBoxConfig;
  hitboxes: HitboxConfig[];
  scripts: ObjectScript[];
  animations: ObjectAnimationsConfig;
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

  const collisionBox = normalizeCollisionBox(
    ov?.collisionBox ?? globalObject?.collisionBox,
    objectType
  );
  const hitboxes = normalizeHitboxes(ov?.hitboxes ?? globalObject?.hitboxes);
  const scripts = normalizeObjectScripts(ov?.scripts ?? globalObject?.scripts);
  const animations = normalizeObjectAnimations(
    ov?.animations ?? globalObject?.animations,
    objectType
  );

  return {
    name,
    objectType,
    spriteAssetId,
    sprite,
    characterConfig,
    collisionBox,
    hitboxes,
    scripts,
    animations,
    isOverridden: Boolean(ov && Object.keys(ov).length > 0),
    hasGlobal: Boolean(globalObject),
    globalObject,
  };
}

/**
 * Computes a tight CollisionBoxConfig (in 0..100% object coordinates) around the
 * non-transparent pixels of an image/drawing data URL.
 * Returns null if the image has no visible pixels or cannot be decoded.
 */
export function computeAutoCollisionBoxFromDataUrl(
  dataUrl: string,
  objectType: ObjectAssetType = 'character'
): Promise<CollisionBoxConfig | null> {
  return new Promise((resolve) => {
    if (!dataUrl || typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) {
        resolve(null);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;

      let minX = w;
      let minY = h;
      let maxX = -1;
      let maxY = -1;

      for (let py = 0; py < h; py += 1) {
        const rowOffset = py * w * 4;
        for (let px = 0; px < w; px += 1) {
          const alpha = data[rowOffset + px * 4 + 3];
          if (alpha > 12) {
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
        }
      }

      if (maxX < minX || maxY < minY) {
        resolve(null);
        return;
      }

      const xPct = Math.round((minX / w) * 100);
      const yPct = Math.round((minY / h) * 100);
      const wPct = Math.max(5, Math.min(200, Math.round(((maxX + 1 - minX) / w) * 100)));
      const hPct = Math.max(5, Math.min(200, Math.round(((maxY + 1 - minY) / h) * 100)));

      resolve(
        normalizeCollisionBox(
          {
            enabled: true,
            shape: 'box',
            x: xPct,
            y: yPct,
            width: wPct,
            height: hPct,
          },
          objectType
        )
      );
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
