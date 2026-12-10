import type {
  AnimationClip,
  AnimationFrame,
  NamedAnimationClip,
  ObjectAnimationsConfig,
  ObjectType,
  OnionSkinConfig,
} from '../types/asset';

export const DEFAULT_ONION_SKIN: OnionSkinConfig = {
  enabled: false,
  prevFrames: 1,
  nextFrames: 1,
  opacity: 0.35,
};

export function normalizeOnionSkin(
  raw: Partial<OnionSkinConfig> | boolean | undefined
): OnionSkinConfig {
  if (typeof raw === 'boolean') {
    return { ...DEFAULT_ONION_SKIN, enabled: raw };
  }
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_ONION_SKIN };
  }
  return {
    enabled: Boolean(raw.enabled),
    prevFrames:
      typeof raw.prevFrames === 'number' && Number.isFinite(raw.prevFrames)
        ? Math.max(0, Math.min(3, Math.round(raw.prevFrames)))
        : 1,
    nextFrames:
      typeof raw.nextFrames === 'number' && Number.isFinite(raw.nextFrames)
        ? Math.max(0, Math.min(3, Math.round(raw.nextFrames)))
        : 1,
    opacity:
      typeof raw.opacity === 'number' && Number.isFinite(raw.opacity)
        ? Math.max(0.05, Math.min(0.85, raw.opacity))
        : 0.35,
  };
}

export function createDefaultAnimationClip(fps = 8, loop = true): AnimationClip {
  return {
    frames: [],
    fps: Math.max(1, Math.min(30, Math.round(fps))),
    loop,
    onionSkin: { ...DEFAULT_ONION_SKIN },
  };
}

export function createNamedAnimationClip(
  name: string,
  fps = 8,
  loop = true
): NamedAnimationClip {
  return {
    id: `anim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || 'Animation',
    frames: [],
    fps: Math.max(1, Math.min(30, Math.round(fps))),
    loop,
    onionSkin: { ...DEFAULT_ONION_SKIN },
  };
}

export function normalizeAnimationClip(
  clip: Partial<AnimationClip> | undefined,
  defaultFps = 8,
  defaultLoop = true
): AnimationClip {
  const frames: AnimationFrame[] = Array.isArray(clip?.frames)
    ? clip.frames
        .filter((f) => f && typeof f.spriteAssetId === 'string' && f.spriteAssetId.length > 0)
        .map((f) => ({
          id:
            typeof f.id === 'string' && f.id.trim().length > 0
              ? f.id
              : `frame-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          spriteAssetId: f.spriteAssetId,
          durationMs:
            typeof f.durationMs === 'number' && Number.isFinite(f.durationMs)
              ? Math.max(20, Math.min(5000, Math.round(f.durationMs)))
              : undefined,
        }))
    : [];

  return {
    frames,
    fps:
      typeof clip?.fps === 'number' && Number.isFinite(clip.fps)
        ? Math.max(1, Math.min(30, Math.round(clip.fps)))
        : defaultFps,
    loop: typeof clip?.loop === 'boolean' ? clip.loop : defaultLoop,
    onionSkin: normalizeOnionSkin(clip?.onionSkin),
  };
}

export function normalizeObjectAnimations(
  raw: ObjectAnimationsConfig | undefined,
  _objectType?: ObjectType
): ObjectAnimationsConfig {
  const clips: NamedAnimationClip[] = [];
  const seenNames = new Set<string>();

  if (raw && Array.isArray(raw.clips)) {
    for (const item of raw.clips) {
      if (!item || typeof item !== 'object') continue;
      const base = normalizeAnimationClip(item);
      const rawName =
        typeof item.name === 'string' && item.name.trim()
          ? item.name.trim()
          : 'Animation';
      let name = rawName;
      let n = 2;
      while (seenNames.has(name.toLowerCase())) {
        name = `${rawName} ${n++}`;
      }
      seenNames.add(name.toLowerCase());
      clips.push({
        id:
          typeof item.id === 'string' && item.id.trim().length > 0
            ? item.id
            : `anim-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        ...base,
      });
    }
  } else if (raw) {
    const legacyCandidates: { key: keyof ObjectAnimationsConfig; label: string }[] = [
      { key: 'decoration', label: 'Animation' },
      { key: 'idle', label: 'Idle' },
      { key: 'move', label: 'Move' },
      { key: 'jump', label: 'Jump' },
      { key: 'fall', label: 'Fall' },
    ];
    for (const cand of legacyCandidates) {
      const legacy = raw[cand.key];
      if (!legacy || Array.isArray(legacy)) continue;
      const base = normalizeAnimationClip(legacy);
      if (base.frames.length === 0) continue;
      clips.push({
        id: `anim-migrated-${cand.key}`,
        name: cand.label,
        ...base,
      });
    }
  }

  return { clips };
}

export function getAnimationClipsList(
  animations: ObjectAnimationsConfig | undefined
): NamedAnimationClip[] {
  return normalizeObjectAnimations(animations).clips ?? [];
}

export function findAnimationClipByName(
  animations: ObjectAnimationsConfig | undefined,
  clipName: string
): NamedAnimationClip | undefined {
  const target = clipName.trim().toLowerCase();
  if (!target) return undefined;
  return getAnimationClipsList(animations).find(
    (c) => c.name.trim().toLowerCase() === target || c.id === clipName
  );
}

export function getTotalAnimationFrameCount(
  animations: ObjectAnimationsConfig | undefined,
  _objectType?: ObjectType
): number {
  return getAnimationClipsList(animations).reduce(
    (sum, clip) => sum + clip.frames.length,
    0
  );
}

export function collectAnimationFrameAssetIds(
  animations: ObjectAnimationsConfig | undefined
): string[] {
  if (!animations) return [];
  const ids: string[] = [];
  for (const clip of getAnimationClipsList(animations)) {
    for (const f of clip.frames) {
      if (f.spriteAssetId) ids.push(f.spriteAssetId);
    }
  }
  return ids;
}
