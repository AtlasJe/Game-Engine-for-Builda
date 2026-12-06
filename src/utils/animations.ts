import type {
  AnimationClip,
  AnimationFrame,
  CharacterAnimationState,
  ObjectAnimationsConfig,
  ObjectAssetType,
  OnionSkinConfig,
} from '../types/asset';

export const CHARACTER_ANIMATION_STATES: {
  id: CharacterAnimationState;
  label: string;
}[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'move', label: 'Move' },
  { id: 'jump', label: 'Jump' },
  { id: 'fall', label: 'Fall' },
];

export const DEFAULT_ONION_SKIN: OnionSkinConfig = {
  enabled: false,
  prevFrames: 1,
  nextFrames: 1,
  opacity: 0.3,
};

export function createDefaultAnimationClip(fps = 8): AnimationClip {
  return {
    frames: [],
    fps,
    loop: true,
    onionSkin: { ...DEFAULT_ONION_SKIN },
  };
}

export function normalizeOnionSkinConfig(raw?: Partial<OnionSkinConfig> | null): OnionSkinConfig {
  const prevFrames =
    typeof raw?.prevFrames === 'number' && Number.isFinite(raw.prevFrames)
      ? Math.max(0, Math.min(4, Math.round(raw.prevFrames)))
      : DEFAULT_ONION_SKIN.prevFrames;
  const nextFrames =
    typeof raw?.nextFrames === 'number' && Number.isFinite(raw.nextFrames)
      ? Math.max(0, Math.min(4, Math.round(raw.nextFrames)))
      : DEFAULT_ONION_SKIN.nextFrames;
  const opacity =
    typeof raw?.opacity === 'number' && Number.isFinite(raw.opacity)
      ? Math.max(0.1, Math.min(0.8, Number(raw.opacity.toFixed(2))))
      : DEFAULT_ONION_SKIN.opacity;
  return {
    enabled: Boolean(raw?.enabled),
    prevFrames,
    nextFrames,
    opacity,
  };
}

export function normalizeAnimationClip(raw?: Partial<AnimationClip> | null): AnimationClip {
  const frames: AnimationFrame[] = Array.isArray(raw?.frames)
    ? raw.frames
        .filter((f) => f && typeof f === 'object' && typeof f.spriteAssetId === 'string' && f.spriteAssetId)
        .map((f, idx) => ({
          id: String(f.id || `frm-${idx}-${Date.now()}`),
          spriteAssetId: f.spriteAssetId,
        }))
    : [];
  const fps =
    typeof raw?.fps === 'number' && Number.isFinite(raw.fps)
      ? Math.max(1, Math.min(30, Math.round(raw.fps)))
      : 8;
  return {
    frames,
    fps,
    loop: raw?.loop !== false,
    onionSkin: normalizeOnionSkinConfig(raw?.onionSkin),
  };
}

export function normalizeObjectAnimations(
  raw?: Partial<ObjectAnimationsConfig> | null,
  objectType: ObjectAssetType = 'decoration'
): ObjectAnimationsConfig {
  if (objectType === 'character') {
    return {
      idle: normalizeAnimationClip(raw?.idle),
      move: normalizeAnimationClip(raw?.move),
      jump: normalizeAnimationClip(raw?.jump),
      fall: normalizeAnimationClip(raw?.fall),
    };
  }
  if (objectType === 'decoration') {
    return {
      decoration: normalizeAnimationClip(raw?.decoration),
    };
  }
  return {};
}

export function getTotalAnimationFrameCount(
  animations?: ObjectAnimationsConfig | null,
  objectType: ObjectAssetType = 'decoration'
): number {
  if (!animations) return 0;
  if (objectType === 'character') {
    return (
      (animations.idle?.frames.length ?? 0) +
      (animations.move?.frames.length ?? 0) +
      (animations.jump?.frames.length ?? 0) +
      (animations.fall?.frames.length ?? 0)
    );
  }
  if (objectType === 'decoration') {
    return animations.decoration?.frames.length ?? 0;
  }
  return 0;
}

export function collectAnimationFrameAssetIds(
  animations?: ObjectAnimationsConfig | null
): string[] {
  if (!animations) return [];
  const ids = new Set<string>();
  const clips = [
    animations.decoration,
    animations.idle,
    animations.move,
    animations.jump,
    animations.fall,
  ];
  for (const clip of clips) {
    if (!clip?.frames) continue;
    for (const frame of clip.frames) {
      if (frame.spriteAssetId) ids.add(frame.spriteAssetId);
    }
  }
  return Array.from(ids);
}
