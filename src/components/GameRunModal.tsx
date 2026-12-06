import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Eye,
  EyeOff,
  RotateCcw,
  Square,
} from 'lucide-react';
import type {
  AnimationClip,
  CharacterAnimationState,
  CharacterConfig,
  ColliderShape,
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAnimationsConfig,
  ObjectAssetType,
  UniversalAsset,
} from '../types/asset';
import type { GameProject, GameUiElement, UiMoveDirection } from '../types/project';
import {
  normalizeCharacterConfig,
  normalizeCollisionBox,
  normalizeHitboxes,
  resolvePlacementProps,
} from '../utils/objects';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';

interface GameRunModalProps {
  isOpen: boolean;
  project: GameProject;
  initialMapId?: string;
  universalAssets: UniversalAsset[];
  onClose: () => void;
}

interface RuntimeActor {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  vx: number;
  vy: number;
  grounded: boolean;
  layerId: string;
  layerOpacity: number;
  baseSpriteUrl?: string;
  spriteUrl?: string;
  animations?: ObjectAnimationsConfig;
  animState: CharacterAnimationState;
  stateTimer: number;
  objectType: ObjectAssetType;
  config: CharacterConfig;
  collisionBox: CollisionBoxConfig;
  hitboxes: HitboxConfig[];
  patrolDir: 1 | -1;
  wanderTimer: number;
  wanderVx: number;
  wanderVy: number;
}

function resolveClipFrameUrl(
  clip: AnimationClip | undefined,
  elapsedSec: number,
  imagesById: Map<string, UniversalAsset>
): string | undefined {
  if (!clip || clip.frames.length === 0) return undefined;
  const fps = Math.max(1, clip.fps || 8);
  const rawIdx = Math.floor(Math.max(0, elapsedSec) * fps);
  const idx =
    clip.loop !== false
      ? rawIdx % clip.frames.length
      : Math.min(clip.frames.length - 1, rawIdx);
  const frame = clip.frames[idx];
  if (!frame) return undefined;
  return imagesById.get(frame.spriteAssetId)?.dataUrl;
}

function pickCharacterClip(
  animations: ObjectAnimationsConfig | undefined,
  state: CharacterAnimationState
): AnimationClip | undefined {
  if (!animations) return undefined;
  const direct = animations[state];
  if (direct && direct.frames.length > 0) return direct;
  if (state === 'jump' && animations.fall && animations.fall.frames.length > 0) {
    return animations.fall;
  }
  if (state === 'fall' && animations.jump && animations.jump.frames.length > 0) {
    return animations.jump;
  }
  if (animations.idle && animations.idle.frames.length > 0) {
    return animations.idle;
  }
  return undefined;
}

interface SolidCollider {
  id: string;
  shape: ColliderShape;
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  r: number;
}

function makeCollider(
  id: string,
  entityX: number,
  entityY: number,
  entityW: number,
  entityH: number,
  cb: CollisionBoxConfig
): SolidCollider {
  const x = entityX + (cb.x / 100) * entityW;
  const y = entityY + (cb.y / 100) * entityH;
  const width = (cb.width / 100) * entityW;
  const height = ((cb.shape === 'circle' ? cb.width : cb.height) / 100) * entityH;
  return {
    id,
    shape: cb.shape === 'circle' ? 'circle' : 'box',
    x,
    y,
    width,
    height,
    cx: x + width / 2,
    cy: y + height / 2,
    r: Math.max(1, Math.min(width, height) / 2),
  };
}

function shapesOverlap(a: SolidCollider, b: SolidCollider): boolean {
  if (a.shape === 'box' && b.shape === 'box') {
    return (
      a.x < b.x + b.width - 0.01 &&
      a.x + a.width > b.x + 0.01 &&
      a.y < b.y + b.height - 0.01 &&
      a.y + a.height > b.y + 0.01
    );
  }
  if (a.shape === 'circle' && b.shape === 'circle') {
    const dx = a.cx - b.cx;
    const dy = a.cy - b.cy;
    const rSum = a.r + b.r;
    return dx * dx + dy * dy < rSum * rSum - 0.05;
  }
  const circle = a.shape === 'circle' ? a : b;
  const box = a.shape === 'box' ? a : b;
  const closestX = Math.max(box.x, Math.min(circle.cx, box.x + box.width));
  const closestY = Math.max(box.y, Math.min(circle.cy, box.y + box.height));
  const dx = circle.cx - closestX;
  const dy = circle.cy - closestY;
  return dx * dx + dy * dy < circle.r * circle.r - 0.05;
}

function actorHitsSolids(actor: RuntimeActor, solids: SolidCollider[]): boolean {
  if (!actor.collisionBox.enabled) return false;
  const hull = makeCollider(
    actor.id,
    actor.x,
    actor.y,
    actor.width,
    actor.height,
    actor.collisionBox
  );
  for (const solid of solids) {
    if (shapesOverlap(hull, solid)) return true;
  }
  return false;
}

function moveActorX(actor: RuntimeActor, dx: number, solids: SolidCollider[], boardWidth: number) {
  const prevX = actor.x;
  const targetX = Math.max(0, Math.min(boardWidth - actor.width, prevX + dx));
  actor.x = targetX;
  if (!actor.collisionBox.enabled || solids.length === 0) return;

  const hull = makeCollider(
    actor.id,
    actor.x,
    actor.y,
    actor.width,
    actor.height,
    actor.collisionBox
  );
  let collidedSolid: SolidCollider | null = null;
  for (const solid of solids) {
    if (shapesOverlap(hull, solid)) {
      collidedSolid = solid;
      break;
    }
  }
  if (!collidedSolid) return;

  if (hull.shape === 'box' && collidedSolid.shape === 'box') {
    const offsetLeft = hull.x - actor.x;
    if (dx > 0) actor.x = collidedSolid.x - hull.width - offsetLeft;
    else if (dx < 0) actor.x = collidedSolid.x + collidedSolid.width - offsetLeft;
    actor.x = Math.max(0, Math.min(boardWidth - actor.width, actor.x));
    return;
  }

  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) / 2;
    actor.x = prevX + (targetX - prevX) * mid;
    if (actorHitsSolids(actor, solids)) {
      hi = mid;
    } else {
      lo = mid;
    }
  }
  actor.x = prevX + (targetX - prevX) * lo;
}

function moveActorY(
  actor: RuntimeActor,
  dy: number,
  solids: SolidCollider[],
  boardHeight: number
): boolean {
  const prevY = actor.y;
  const targetY = Math.max(0, Math.min(boardHeight - actor.height, prevY + dy));
  actor.y = targetY;

  let hit = false;
  if (actor.collisionBox.enabled && solids.length > 0 && actorHitsSolids(actor, solids)) {
    hit = true;
    const hull = makeCollider(
      actor.id,
      actor.x,
      actor.y,
      actor.width,
      actor.height,
      actor.collisionBox
    );
    const boxHit =
      hull.shape === 'box'
        ? solids.find((s) => s.shape === 'box' && shapesOverlap(hull, s))
        : undefined;
    if (boxHit) {
      const offsetTop = hull.y - actor.y;
      if (dy > 0) actor.y = boxHit.y - hull.height - offsetTop;
      else if (dy < 0) actor.y = boxHit.y + boxHit.height - offsetTop;
      actor.y = Math.max(0, Math.min(boardHeight - actor.height, actor.y));
    } else {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        actor.y = prevY + (targetY - prevY) * mid;
        if (actorHitsSolids(actor, solids)) {
          hi = mid;
        } else {
          lo = mid;
        }
      }
      actor.y = prevY + (targetY - prevY) * lo;
    }
  }
  return hit;
}

function MoveIcon({
  direction,
  className = 'w-5 h-5',
}: {
  direction?: UiMoveDirection;
  className?: string;
}) {
  switch (direction) {
    case 'left':
      return <ArrowLeft className={className} />;
    case 'up':
      return <ArrowUp className={className} />;
    case 'down':
      return <ArrowDown className={className} />;
    case 'right':
    default:
      return <ArrowRight className={className} />;
  }
}

export function GameRunModal({
  isOpen,
  project,
  initialMapId,
  universalAssets,
  onClose,
}: GameRunModalProps) {
  const startMap =
    project.maps.find((m) => m.id === initialMapId) ??
    project.maps.find((m) => m.isStart) ??
    project.maps[0];

  const [currentMapId, setCurrentMapId] = useState(startMap?.id ?? '');
  const [currentUiLayoutId, setCurrentUiLayoutId] = useState(project.activeUiLayoutId);
  const [showHudOverride, setShowHudOverride] = useState<boolean | null>(null);
  const [joystickOffsets, setJoystickOffsets] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [activeButtons, setActiveButtons] = useState<Record<string, boolean>>({});
  const [renderActors, setRenderActors] = useState<RuntimeActor[]>([]);
  const [staticAnimUrls, setStaticAnimUrls] = useState<Record<string, string>>({});
  const [stageSize, setStageSize] = useState({ width: 800, height: 500 });
  const [dragCamCenter, setDragCamCenter] = useState<{ x: number; y: number } | null>(null);

  const stageWrapRef = useRef<HTMLDivElement>(null);
  const actorsRef = useRef<RuntimeActor[]>([]);
  const solidsRef = useRef<SolidCollider[]>([]);
  const animElapsedRef = useRef<number>(0);
  const staticAnimFramesRef = useRef<Record<string, string>>({});
  const pcKeysRef = useRef<Set<string>>(new Set());
  const activeMoveDirsRef = useRef<Map<string, UiMoveDirection>>(new Map());
  const activeJumpBtnsRef = useRef<Set<string>>(new Set());
  const joystickVectorsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const joystickTouchRef = useRef<Map<string, { pointerId: number; radius: number }>>(
    new Map()
  );
  const dragPanRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startCenterX: number;
    startCenterY: number;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const preferred =
      project.maps.find((m) => m.id === initialMapId) ??
      project.maps.find((m) => m.isStart) ??
      project.maps[0];
    setCurrentMapId(preferred?.id ?? '');
    setCurrentUiLayoutId(project.activeUiLayoutId);
    setShowHudOverride(null);
    pcKeysRef.current.clear();
    activeMoveDirsRef.current.clear();
    activeJumpBtnsRef.current.clear();
    joystickVectorsRef.current.clear();
    dragPanRef.current = null;
    setDragCamCenter(null);
    setJoystickOffsets({});
    setActiveButtons({});
  }, [isOpen, initialMapId, project.maps, project.activeUiLayoutId]);

  const activeMap = useMemo(
    () => project.maps.find((m) => m.id === currentMapId) ?? project.maps[0],
    [project.maps, currentMapId]
  );

  const activeUiLayout = useMemo(
    () =>
      project.uiLayouts.find((l) => l.id === currentUiLayoutId) ??
      project.uiLayouts[0] ??
      null,
    [project.uiLayouts, currentUiLayoutId]
  );

  const objectsById = useMemo(() => {
    const map = new Map<string, UniversalAsset>();
    for (const asset of universalAssets) {
      if (asset.kind === 'object') map.set(asset.id, asset);
    }
    return map;
  }, [universalAssets]);

  const imagesById = useMemo(() => {
    const map = new Map<string, UniversalAsset>();
    for (const asset of universalAssets) {
      if (asset.kind === 'image') map.set(asset.id, asset);
    }
    return map;
  }, [universalAssets]);

  const staticDrawOrder = useMemo(() => {
    if (!activeMap) return [];
    const items: {
      id: string;
      name: string;
      x: number;
      y: number;
      width: number;
      height: number;
      opacity: number;
      spriteUrl?: string;
      animations?: ObjectAnimationsConfig;
      objectType: ObjectAssetType;
    }[] = [];

    for (const layer of activeMap.layers) {
      if (!layer.visible) continue;
      for (const pl of activeMap.placements) {
        if (pl.layerId !== layer.id) continue;
        const resolved = resolvePlacementProps(pl, objectsById, universalAssets);
        if (resolved.objectType === 'character') continue;
        const initialDecoFrame =
          resolved.objectType === 'decoration'
            ? resolveClipFrameUrl(resolved.animations.decoration, 0, imagesById)
            : undefined;
        items.push({
          id: pl.id,
          name: resolved.name,
          x: pl.x,
          y: pl.y,
          width: pl.width,
          height: pl.height,
          opacity: layer.opacity,
          spriteUrl: initialDecoFrame ?? resolved.sprite?.dataUrl,
          animations:
            resolved.objectType === 'decoration' ? resolved.animations : undefined,
          objectType: resolved.objectType,
        });
      }
    }
    return items;
  }, [activeMap, objectsById, universalAssets, imagesById]);

  const resetActors = useCallback(() => {
    if (!activeMap) return;
    const actors: RuntimeActor[] = [];
    const solids: SolidCollider[] = [];

    for (const layer of activeMap.layers) {
      if (!layer.visible) continue;
      for (const pl of activeMap.placements) {
        if (pl.layerId !== layer.id) continue;
        const resolved = resolvePlacementProps(pl, objectsById, universalAssets);
        if (resolved.objectType === 'character') {
          const initialIdleUrl = resolveClipFrameUrl(
            pickCharacterClip(resolved.animations, 'idle'),
            0,
            imagesById
          );
          actors.push({
            id: pl.id,
            name: resolved.name,
            x: pl.x,
            y: pl.y,
            width: pl.width,
            height: pl.height,
            vx: 0,
            vy: 0,
            grounded: false,
            layerId: layer.id,
            layerOpacity: layer.opacity,
            baseSpriteUrl: resolved.sprite?.dataUrl,
            spriteUrl: initialIdleUrl ?? resolved.sprite?.dataUrl,
            animations: resolved.animations,
            animState: 'idle',
            stateTimer: 0,
            objectType: resolved.objectType,
            config: normalizeCharacterConfig(resolved.characterConfig),
            collisionBox: normalizeCollisionBox(resolved.collisionBox, 'character'),
            hitboxes: normalizeHitboxes(resolved.hitboxes),
            patrolDir: 1,
            wanderTimer: 0,
            wanderVx: 0,
            wanderVy: 0,
          });
        } else if (resolved.collisionBox.enabled) {
          solids.push(
            makeCollider(
              pl.id,
              pl.x,
              pl.y,
              pl.width,
              pl.height,
              resolved.collisionBox
            )
          );
        }
      }
    }

    actorsRef.current = actors;
    solidsRef.current = solids;
    animElapsedRef.current = 0;
    staticAnimFramesRef.current = {};
    dragPanRef.current = null;
    setDragCamCenter(null);
    setStaticAnimUrls({});
    setRenderActors(actors.map((a) => ({ ...a })));
  }, [activeMap, objectsById, universalAssets, imagesById]);

  useEffect(() => {
    if (!isOpen) return;
    resetActors();
  }, [isOpen, resetActors]);

  useEffect(() => {
    if (!isOpen) return;
    const updateSize = () => {
      const rect = stageWrapRef.current?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey) {
        resetActors();
        return;
      }
      pcKeysRef.current.add(e.code);
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      pcKeysRef.current.delete(e.code);
    };
    const handleBlur = () => {
      pcKeysRef.current.clear();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [isOpen, onClose, resetActors]);

  useEffect(() => {
    if (!isOpen || !activeMap) return;
    const boardWidth = (activeMap.gridCols || 20) * (activeMap.gridSize || 32);
    const boardHeight = (activeMap.gridRows || 15) * (activeMap.gridSize || 32);

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      animElapsedRef.current += dt;

      const pc = project.pcControls;
      const keys = pcKeysRef.current;

      let btnLeft = false;
      let btnRight = false;
      let btnUp = false;
      let btnDown = false;
      for (const dir of activeMoveDirsRef.current.values()) {
        if (dir === 'left') btnLeft = true;
        if (dir === 'right') btnRight = true;
        if (dir === 'up') btnUp = true;
        if (dir === 'down') btnDown = true;
      }

      const keyLeft =
        keys.has(pc.left) || (pc.alsoUseArrowKeys && keys.has('ArrowLeft')) || btnLeft;
      const keyRight =
        keys.has(pc.right) || (pc.alsoUseArrowKeys && keys.has('ArrowRight')) || btnRight;
      const keyUp =
        keys.has(pc.up) || (pc.alsoUseArrowKeys && keys.has('ArrowUp')) || btnUp;
      const keyDown =
        keys.has(pc.down) || (pc.alsoUseArrowKeys && keys.has('ArrowDown')) || btnDown;
      const jumpHeld = keys.has(pc.jump) || activeJumpBtnsRef.current.size > 0;

      let joyX = 0;
      let joyY = 0;
      for (const v of joystickVectorsRef.current.values()) {
        joyX += v.x;
        joyY += v.y;
      }
      const rawInputX = Math.max(-1, Math.min(1, joyX + (keyRight ? 1 : 0) - (keyLeft ? 1 : 0)));
      const rawInputY = Math.max(-1, Math.min(1, joyY + (keyDown ? 1 : 0) - (keyUp ? 1 : 0)));

      const actors = actorsRef.current;
      const solids = solidsRef.current;
      const firstPlayer = actors.find((a) => a.config.controlMode === 'player') ?? null;

      for (const actor of actors) {
        const prevX = actor.x;
        const prevY = actor.y;
        const speed = actor.config.moveSpeed || 160;
        if (actor.config.controlMode === 'player') {
          if (actor.config.perspective === 'platformer') {
            actor.vx = rawInputX * speed;
            if (jumpHeld && actor.grounded) {
              actor.vy = -(actor.config.jumpForce || 320);
              actor.grounded = false;
            }
            actor.vy = Math.min(1600, actor.vy + (actor.config.gravity ?? 900) * dt);

            moveActorX(actor, actor.vx * dt, solids, boardWidth);

            const dyMove = actor.vy * dt;
            const hitY = moveActorY(actor, dyMove, solids, boardHeight);
            actor.grounded = false;
            if (hitY) {
              if (actor.vy > 0) {
                actor.vy = 0;
                actor.grounded = true;
              } else if (actor.vy < 0) {
                actor.vy = 0;
              }
            }
            if (actor.y >= boardHeight - actor.height) {
              actor.y = boardHeight - actor.height;
              actor.vy = 0;
              actor.grounded = true;
            }
            if (actor.y <= 0 && actor.vy < 0) {
              actor.y = 0;
              actor.vy = 0;
            }
          } else {
            let dx = rawInputX;
            let dy = rawInputY;
            if (actor.config.directions === '4-way') {
              if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
              else dx = 0;
            }
            const mag = Math.hypot(dx, dy);
            if (mag > 1) {
              dx /= mag;
              dy /= mag;
            }
            moveActorX(actor, dx * speed * dt, solids, boardWidth);
            moveActorY(actor, dy * speed * dt, solids, boardHeight);
          }
        } else {
          const pat = actor.config.movementPattern;
          if (pat === 'patrol-horizontal') {
            const stepX = actor.patrolDir * speed * 0.65 * dt;
            moveActorX(actor, stepX, solids, boardWidth);
            if (
              actor.x <= 0 ||
              actor.x >= boardWidth - actor.width ||
              Math.abs(actor.x - prevX) < Math.abs(stepX) * 0.4
            ) {
              actor.patrolDir = actor.patrolDir === 1 ? -1 : 1;
            }
          } else if (pat === 'patrol-vertical') {
            const stepY = actor.patrolDir * speed * 0.65 * dt;
            const hitY = moveActorY(actor, stepY, solids, boardHeight);
            if (
              hitY ||
              actor.y <= 0 ||
              actor.y >= boardHeight - actor.height ||
              Math.abs(actor.y - prevY) < Math.abs(stepY) * 0.4
            ) {
              actor.patrolDir = actor.patrolDir === 1 ? -1 : 1;
            }
          } else if (pat === 'wander') {
            actor.wanderTimer -= dt;
            if (actor.wanderTimer <= 0) {
              actor.wanderTimer = 1.1 + Math.random() * 1.4;
              const angle = Math.random() * Math.PI * 2;
              actor.wanderVx = Math.cos(angle) * speed * 0.5;
              actor.wanderVy =
                actor.config.perspective === 'platformer' ? 0 : Math.sin(angle) * speed * 0.5;
            }
            moveActorX(actor, actor.wanderVx * dt, solids, boardWidth);
            moveActorY(actor, actor.wanderVy * dt, solids, boardHeight);
          } else if (pat === 'follow-player' && firstPlayer && firstPlayer.id !== actor.id) {
            const dx = firstPlayer.x - actor.x;
            const dy =
              actor.config.perspective === 'platformer' ? 0 : firstPlayer.y - actor.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 4) {
              moveActorX(actor, (dx / dist) * speed * 0.55 * dt, solids, boardWidth);
              moveActorY(actor, (dy / dist) * speed * 0.55 * dt, solids, boardHeight);
            }
          }
          if (actor.config.perspective === 'platformer' && pat !== 'patrol-vertical') {
            actor.vy = Math.min(1600, actor.vy + (actor.config.gravity ?? 900) * dt);
            const hitY = moveActorY(actor, actor.vy * dt, solids, boardHeight);
            if (hitY && actor.vy > 0) {
              actor.vy = 0;
              actor.grounded = true;
            } else {
              actor.grounded = false;
            }
            if (actor.y >= boardHeight - actor.height) {
              actor.y = boardHeight - actor.height;
              actor.vy = 0;
              actor.grounded = true;
            }
          }
        }

        const movedHoriz = Math.abs(actor.x - prevX) > 0.05 || (actor.config.controlMode === 'player' && Math.abs(actor.vx) > 5);
        const movedVert = Math.abs(actor.y - prevY) > 0.05;
        let nextAnimState: CharacterAnimationState = 'idle';
        if (actor.config.perspective === 'platformer') {
          if (!actor.grounded) {
            nextAnimState = actor.vy < -5 ? 'jump' : 'fall';
          } else if (movedHoriz) {
            nextAnimState = 'move';
          } else {
            nextAnimState = 'idle';
          }
        } else if (movedHoriz || movedVert) {
          nextAnimState = 'move';
        }

        if (nextAnimState !== actor.animState) {
          actor.animState = nextAnimState;
          actor.stateTimer = 0;
        } else {
          actor.stateTimer += dt;
        }
        const activeClip = pickCharacterClip(actor.animations, actor.animState);
        actor.spriteUrl =
          resolveClipFrameUrl(activeClip, actor.stateTimer, imagesById) ??
          actor.baseSpriteUrl;
      }

      let animMapChanged = false;
      const nextStaticMap: Record<string, string> = { ...staticAnimFramesRef.current };
      for (const item of staticDrawOrder) {
        const clip = item.animations?.decoration;
        if (!clip || clip.frames.length === 0) continue;
        const resolvedUrl =
          resolveClipFrameUrl(clip, animElapsedRef.current, imagesById) ??
          item.spriteUrl ??
          '';
        if (nextStaticMap[item.id] !== resolvedUrl) {
          nextStaticMap[item.id] = resolvedUrl;
          animMapChanged = true;
        }
      }
      if (animMapChanged) {
        staticAnimFramesRef.current = nextStaticMap;
        setStaticAnimUrls(nextStaticMap);
      }

      setRenderActors(actors.map((a) => ({ ...a })));
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, activeMap, project.pcControls, imagesById, staticDrawOrder]);

  if (!isOpen || !activeMap) return null;

  const boardWidth = (activeMap.gridCols || 20) * (activeMap.gridSize || 32);
  const boardHeight = (activeMap.gridRows || 15) * (activeMap.gridSize || 32);
  const cameraZoom =
    typeof activeMap.cameraZoom === 'number' && Number.isFinite(activeMap.cameraZoom)
      ? Math.max(0.25, Math.min(8.0, activeMap.cameraZoom))
      : 1.0;
  const cameraMode =
    activeMap.cameraMode === 'static' ||
    activeMap.cameraMode === 'drag' ||
    activeMap.cameraMode === 'follow-main'
      ? activeMap.cameraMode
      : 'follow-main';

  const viewW = Math.max(120, stageSize.width);
  const viewH = Math.max(120, stageSize.height);
  const refBoardW = Math.min(boardWidth, 640);
  const refBoardH = Math.min(boardHeight, 480);

  const baseScale = Math.max(
    0.2,
    Math.min(
      (viewW - 24) / Math.max(1, refBoardW),
      (viewH - 24) / Math.max(1, refBoardH)
    )
  );
  const scale = baseScale * cameraZoom;

  const anchorId = activeMap.mainActorPlacementId ?? null;
  const anchoredRuntimeActor = anchorId
    ? renderActors.find((a) => a.id === anchorId)
    : undefined;
  const anchoredStaticItem =
    anchorId && !anchoredRuntimeActor
      ? staticDrawOrder.find((s) => s.id === anchorId)
      : undefined;
  const fallbackActor =
    renderActors.find((a) => a.config.controlMode === 'player') ?? renderActors[0];

  const mainCenter = anchoredRuntimeActor
    ? {
        x: anchoredRuntimeActor.x + anchoredRuntimeActor.width / 2,
        y: anchoredRuntimeActor.y + anchoredRuntimeActor.height / 2,
      }
    : anchoredStaticItem
    ? {
        x: anchoredStaticItem.x + anchoredStaticItem.width / 2,
        y: anchoredStaticItem.y + anchoredStaticItem.height / 2,
      }
    : fallbackActor
    ? {
        x: fallbackActor.x + fallbackActor.width / 2,
        y: fallbackActor.y + fallbackActor.height / 2,
      }
    : { x: boardWidth / 2, y: boardHeight / 2 };

  let targetX = mainCenter.x;
  let targetY = mainCenter.y;

  if (cameraMode === 'static') {
    targetX =
      typeof activeMap.cameraFocusX === 'number' && Number.isFinite(activeMap.cameraFocusX)
        ? Math.max(0, Math.min(boardWidth, activeMap.cameraFocusX))
        : boardWidth / 2;
    targetY =
      typeof activeMap.cameraFocusY === 'number' && Number.isFinite(activeMap.cameraFocusY)
        ? Math.max(0, Math.min(boardHeight, activeMap.cameraFocusY))
        : boardHeight / 2;
  } else if (cameraMode === 'drag' && dragCamCenter) {
    targetX = dragCamCenter.x;
    targetY = dragCamCenter.y;
  }

  const targetScreenX = targetX * scale;
  const targetScreenY = targetY * scale;

  let mapOffsetX = viewW / 2 - targetScreenX;
  let mapOffsetY = viewH / 2 - targetScreenY;

  if (boardWidth * scale > viewW) {
    mapOffsetX = Math.max(viewW - boardWidth * scale, Math.min(0, mapOffsetX));
  } else {
    mapOffsetX = (viewW - boardWidth * scale) / 2;
  }

  if (boardHeight * scale > viewH) {
    mapOffsetY = Math.max(viewH - boardHeight * scale, Math.min(0, mapOffsetY));
  } else {
    mapOffsetY = (viewH - boardHeight * scale) / 2;
  }

  const clampedCenterX = (viewW / 2 - mapOffsetX) / scale;
  const clampedCenterY = (viewH / 2 - mapOffsetY) / scale;

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cameraMode !== 'drag' || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragPanRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCenterX: clampedCenterX,
      startCenterY: clampedCenterY,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragPanRef.current;
    if (cameraMode !== 'drag' || !drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    const minX = boardWidth * scale > viewW ? viewW / (2 * scale) : boardWidth / 2;
    const maxX = boardWidth * scale > viewW ? boardWidth - viewW / (2 * scale) : boardWidth / 2;
    const minY = boardHeight * scale > viewH ? viewH / (2 * scale) : boardHeight / 2;
    const maxY = boardHeight * scale > viewH ? boardHeight - viewH / (2 * scale) : boardHeight / 2;
    const nextX = Math.max(minX, Math.min(maxX, drag.startCenterX - dx / scale));
    const nextY = Math.max(minY, Math.min(maxY, drag.startCenterY - dy / scale));
    setDragCamCenter({ x: nextX, y: nextY });
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPanRef.current && dragPanRef.current.pointerId === e.pointerId) {
      dragPanRef.current = null;
    }
  };

  const isTouchDevice =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  const defaultShowHud =
    project.mobileControls.uiVisibility === 'always'
      ? true
      : project.mobileControls.uiVisibility === 'hidden'
      ? false
      : isTouchDevice;
  const shouldShowHud = showHudOverride ?? defaultShowHud;

  const playerActors = renderActors.filter((a) => a.config.controlMode === 'player');
  const hasPlayer = playerActors.length > 0;
  const hasPlatformerPlayer = playerActors.some(
    (a) => a.config.perspective === 'platformer'
  );
  const hasTopDownPlayer = playerActors.some(
    (a) => a.config.perspective === 'top-down'
  );
  const joystickMode: 'disabled' | 'horizontal' | '4-way' | '8-way' = !hasPlayer
    ? 'disabled'
    : hasPlatformerPlayer && !hasTopDownPlayer
    ? 'horizontal'
    : !hasPlatformerPlayer &&
      playerActors.every(
        (a) => a.config.perspective === 'top-down' && a.config.directions === '4-way'
      )
    ? '4-way'
    : '8-way';

  const uiScale = Math.max(
    0.65,
    Math.min(1, Math.min(stageSize.width / 520, stageSize.height / 360))
  );

  const handleJoystickStart = (
    e: React.PointerEvent<HTMLDivElement>,
    el: GameUiElement
  ) => {
    e.stopPropagation();
    if (joystickMode === 'disabled') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const radius = el.width * uiScale * 0.34;
    joystickTouchRef.current.set(el.id, { pointerId: e.pointerId, radius });
    updateJoystickFromEvent(e, el, radius);
  };

  const updateJoystickFromEvent = (
    e: React.PointerEvent<HTMLDivElement>,
    el: GameUiElement,
    radius: number
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;

    if (joystickMode === 'horizontal') {
      dy = 0;
    } else if (joystickMode === '4-way') {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
    }

    const dist = Math.hypot(dx, dy);
    if (dist > radius && dist > 0) {
      dx = (dx / dist) * radius;
      dy = (dy / dist) * radius;
    }
    const normX = radius > 0 ? dx / radius : 0;
    const normY = radius > 0 ? dy / radius : 0;
    joystickVectorsRef.current.set(el.id, { x: normX, y: normY });
    setJoystickOffsets((prev) => ({ ...prev, [el.id]: { x: dx, y: dy } }));
  };

  const handleJoystickMove = (
    e: React.PointerEvent<HTMLDivElement>,
    el: GameUiElement
  ) => {
    const touch = joystickTouchRef.current.get(el.id);
    if (!touch || touch.pointerId !== e.pointerId) return;
    updateJoystickFromEvent(e, el, touch.radius);
  };

  const handleJoystickEnd = (
    e: React.PointerEvent<HTMLDivElement>,
    el: GameUiElement
  ) => {
    const touch = joystickTouchRef.current.get(el.id);
    if (!touch || touch.pointerId !== e.pointerId) return;
    joystickTouchRef.current.delete(el.id);
    joystickVectorsRef.current.delete(el.id);
    setJoystickOffsets((prev) => ({ ...prev, [el.id]: { x: 0, y: 0 } }));
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-[#08090B] text-white flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`Run preview for ${project.name}`}
    >
      <header className="h-12 px-3 sm:px-4 bg-[#141519] border-b border-[#262830] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" aria-hidden="true" />
            <span>Stop</span>
          </button>

          {project.maps.length > 1 ? (
            <select
              value={activeMap.id}
              onChange={(e) => setCurrentMapId(e.target.value)}
              aria-label="Switch map"
              className="h-8 px-2 bg-[#1D1F25] border border-[#32343C] rounded-[3px] text-xs text-white focus:outline-none"
            >
              {project.maps.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-medium text-[#D1D5DB] truncate">
              {activeMap.name}
            </span>
          )}

          <span
            className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-[3px] bg-[#1D1F25] border border-[#32343C] text-[11px] font-mono text-[#9CA3AF]"
            title={`Camera mode & zoom (${cameraMode}, ${cameraZoom.toFixed(2)}x)`}
          >
            Cam: {cameraMode === 'static' ? 'Static' : cameraMode === 'drag' ? 'Drag' : 'Main'} · {cameraZoom.toFixed(2)}×
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {project.uiLayouts.length > 1 && (
            <select
              value={activeUiLayout?.id ?? ''}
              onChange={(e) => setCurrentUiLayoutId(e.target.value)}
              aria-label="Switch active UI layout"
              className="hidden sm:block h-8 px-2 bg-[#1D1F25] border border-[#32343C] rounded-[3px] text-xs text-white focus:outline-none"
            >
              {project.uiLayouts.map((l) => (
                <option key={l.id} value={l.id}>
                  UI: {l.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowHudOverride(!shouldShowHud)}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 bg-[#1D1F25] hover:bg-[#272A32] border border-[#32343C] rounded-[3px] text-xs text-[#E5E7EB] cursor-pointer whitespace-nowrap"
          >
            {shouldShowHud ? (
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>UI</span>
          </button>

          <button
            type="button"
            onClick={resetActors}
            title="Reset actors (R)"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 bg-[#1D1F25] hover:bg-[#272A32] border border-[#32343C] rounded-[3px] text-xs text-[#E5E7EB] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </header>

      <div
        ref={stageWrapRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerEnd}
        onPointerCancel={handleStagePointerEnd}
        style={{ backgroundColor: activeMap.backgroundColor || '#0A0B0D' }}
        className={`flex-1 relative overflow-hidden touch-none ${
          cameraMode === 'drag' ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        {/* Scaled Map Camera Viewport */}
        <div
          style={{
            width: `${viewW}px`,
            height: `${viewH}px`,
          }}
          className="relative overflow-hidden"
        >
          <div
            style={{
              width: `${boardWidth}px`,
              height: `${boardHeight}px`,
              backgroundColor: activeMap.backgroundColor || '#0A0B0D',
              transform: `translate3d(${Math.round(mapOffsetX)}px, ${Math.round(mapOffsetY)}px, 0) scale(${scale})`,
              transformOrigin: '0 0',
            }}
            className="relative outline outline-1 outline-white/10"
          >
            {staticDrawOrder.map((item) => {
              const displaySpriteUrl = staticAnimUrls[item.id] || item.spriteUrl;
              return (
                <div
                  key={item.id}
                  style={{
                    transform: `translate3d(${item.x}px, ${item.y}px, 0)`,
                    width: `${item.width}px`,
                    height: `${item.height}px`,
                    opacity: item.opacity,
                  }}
                  className="absolute top-0 left-0 flex items-center justify-center"
                >
                  {displaySpriteUrl ? (
                    <img
                      src={displaySpriteUrl}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-contain ${
                        project.textureFilter === 'nearest'
                          ? '[image-rendering:pixelated]'
                          : ''
                      }`}
                    />
                  ) : (
                    <div className="w-full h-full bg-[#262932]/85 border border-[#4B5563] flex items-center justify-center">
                      <ObjectTypeGlyph
                        type={item.objectType}
                        className="w-4 h-4 text-[#D1D5DB]"
                      />
                    </div>
                  )}
                </div>
              );
            })}

            {renderActors.map((actor) => (
              <div
                key={actor.id}
                style={{
                  transform: `translate3d(${actor.x}px, ${actor.y}px, 0)`,
                  width: `${actor.width}px`,
                  height: `${actor.height}px`,
                  opacity: actor.layerOpacity,
                }}
                className="absolute top-0 left-0 flex items-center justify-center"
              >
                {actor.spriteUrl ? (
                  <img
                    src={actor.spriteUrl}
                    alt={actor.name}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-contain ${
                      project.textureFilter === 'nearest'
                        ? '[image-rendering:pixelated]'
                        : ''
                    }`}
                  />
                ) : (
                  <div className="w-full h-full bg-[#313644] border border-white/50 flex items-center justify-center">
                    <ObjectTypeGlyph type="character" className="w-4 h-4 text-white" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Game UI / Touch Controls Overlay */}
        {shouldShowHud && activeUiLayout && activeUiLayout.elements.length > 0 && (
          <div className="absolute inset-0 pointer-events-none z-20">
            {activeUiLayout.elements.map((el) => {
              const sprite = el.spriteAssetId ? imagesById.get(el.spriteAssetId) : undefined;
              const dir = el.direction ?? 'right';
              const isVerticalMove = dir === 'up' || dir === 'down';
              const isMoveButtonActive =
                hasPlayer && (!isVerticalMove || hasTopDownPlayer);
              const isDimmed =
                (el.type === 'jump-button' && !hasPlatformerPlayer) ||
                (el.type === 'joystick' && joystickMode === 'disabled') ||
                (el.type === 'move-button' && !isMoveButtonActive);

              const scaledW = Math.round(el.width * uiScale);
              const scaledH = Math.round(el.height * uiScale);

              const style: React.CSSProperties = {
                left: `${el.x}%`,
                top: `${el.y}%`,
                width: `${scaledW}px`,
                height: `${scaledH}px`,
                opacity: isDimmed ? el.opacity * 0.35 : el.opacity,
                transform: 'translate(-50%, -50%)',
              };

              if (el.type === 'button') {
                const pressed = Boolean(activeButtons[el.id]);
                return (
                  <button
                    key={el.id}
                    type="button"
                    style={style}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setActiveButtons((prev) => ({ ...prev, [el.id]: true }));
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                    }}
                    onPointerCancel={() => {
                      setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                    }}
                    aria-label={el.label || el.name}
                    className={`absolute pointer-events-auto touch-none rounded-[6px] flex items-center justify-center overflow-hidden transition-transform cursor-pointer ${
                      pressed ? 'scale-95 brightness-110' : ''
                    }`}
                  >
                    {sprite ? (
                      <img
                        src={sprite.dataUrl}
                        alt={el.name}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-contain pointer-events-none ${
                          project.textureFilter === 'nearest'
                            ? '[image-rendering:pixelated]'
                            : ''
                        }`}
                      />
                    ) : (
                      <div
                        style={{ backgroundColor: el.backgroundColor || '#2563EB' }}
                        className={`w-full h-full border-2 rounded-[6px] flex items-center justify-center px-2 ${
                          pressed ? 'border-white' : 'border-white/60'
                        }`}
                      >
                        <span className="text-xs font-semibold tracking-wide text-white truncate">
                          {el.label || el.name}
                        </span>
                      </div>
                    )}
                  </button>
                );
              }

              if (el.type === 'decoration') {
                const isTouchable = Boolean(el.detectTouch);
                const touched = isTouchable && Boolean(activeButtons[el.id]);
                return (
                  <div
                    key={el.id}
                    style={style}
                    onPointerDown={
                      isTouchable
                        ? (e) => {
                            e.stopPropagation();
                            e.currentTarget.setPointerCapture(e.pointerId);
                            setActiveButtons((prev) => ({ ...prev, [el.id]: true }));
                          }
                        : undefined
                    }
                    onPointerUp={
                      isTouchable
                        ? (e) => {
                            e.stopPropagation();
                            setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                          }
                        : undefined
                    }
                    onPointerCancel={
                      isTouchable
                        ? () => {
                            setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                          }
                        : undefined
                    }
                    className={`absolute flex items-center justify-center overflow-hidden rounded-[4px] transition-transform ${
                      isTouchable
                        ? `pointer-events-auto touch-none cursor-pointer ${
                            touched ? 'scale-95 brightness-110' : ''
                          }`
                        : 'pointer-events-none'
                    }`}
                  >
                    {sprite ? (
                      <img
                        src={sprite.dataUrl}
                        alt={el.name}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-contain pointer-events-none ${
                          project.textureFilter === 'nearest'
                            ? '[image-rendering:pixelated]'
                            : ''
                        }`}
                      />
                    ) : (
                      <div
                        style={{ backgroundColor: el.backgroundColor || '#1E2028' }}
                        className={`w-full h-full border rounded-[4px] flex items-center justify-center px-2 ${
                          touched
                            ? 'border-white'
                            : isTouchable
                            ? 'border-[#60A5FA]/70'
                            : 'border-[#4B5563]'
                        }`}
                      >
                        <span className="text-xs font-medium text-[#E5E7EB] truncate">
                          {el.label || el.name}
                        </span>
                      </div>
                    )}
                  </div>
                );
              }

              if (el.type === 'joystick') {
                const rawOffset = joystickOffsets[el.id] ?? { x: 0, y: 0 };
                const offset =
                  joystickMode === 'horizontal'
                    ? { x: rawOffset.x, y: 0 }
                    : rawOffset;
                return (
                  <div
                    key={el.id}
                    style={style}
                    title={
                      joystickMode === 'disabled'
                        ? 'Add a Player Controlled character to use Joystick'
                        : joystickMode === 'horizontal'
                        ? 'Adapted to Platformer (Left / Right)'
                        : joystickMode === '4-way'
                        ? 'Adapted to Top-Down (4-Way)'
                        : 'Adapted to Top-Down (360°)'
                    }
                    onPointerDown={(e) => handleJoystickStart(e, el)}
                    onPointerMove={(e) => handleJoystickMove(e, el)}
                    onPointerUp={(e) => handleJoystickEnd(e, el)}
                    onPointerCancel={(e) => handleJoystickEnd(e, el)}
                    className={`absolute pointer-events-auto touch-none rounded-full bg-white/10 border-2 flex items-center justify-center ${
                      joystickMode === 'disabled'
                        ? 'border-white/25 cursor-not-allowed'
                        : 'border-white/40 cursor-pointer'
                    }`}
                  >
                    {joystickMode === 'horizontal' && (
                      <div
                        className="absolute inset-x-[14%] h-[2px] bg-white/25 pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                    {joystickMode === '4-way' && (
                      <>
                        <div
                          className="absolute inset-x-[16%] h-[2px] bg-white/20 pointer-events-none"
                          aria-hidden="true"
                        />
                        <div
                          className="absolute inset-y-[16%] w-[2px] bg-white/20 pointer-events-none"
                          aria-hidden="true"
                        />
                      </>
                    )}
                    <div
                      style={{
                        transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
                      }}
                      className="w-[42%] h-[42%] rounded-full bg-white/80 border border-white shadow-lg pointer-events-none"
                    />
                  </div>
                );
              }

              if (el.type === 'move-button') {
                const pressed = Boolean(activeButtons[el.id]) && isMoveButtonActive;
                return (
                  <button
                    key={el.id}
                    type="button"
                    style={style}
                    title={
                      !hasPlayer
                        ? 'Add a Player Controlled character to move'
                        : !isMoveButtonActive
                        ? 'Vertical move buttons apply to Top-Down characters'
                        : el.name
                    }
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (!isMoveButtonActive) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      activeMoveDirsRef.current.set(el.id, dir);
                      setActiveButtons((prev) => ({ ...prev, [el.id]: true }));
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      activeMoveDirsRef.current.delete(el.id);
                      setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                    }}
                    onPointerCancel={() => {
                      activeMoveDirsRef.current.delete(el.id);
                      setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                    }}
                    aria-label={el.name}
                    className={`absolute pointer-events-auto touch-none rounded-[6px] border-2 flex items-center justify-center text-white transition-transform ${
                      !isMoveButtonActive
                        ? 'bg-[#1E2129]/60 border-white/25 cursor-not-allowed'
                        : pressed
                        ? 'bg-white/35 border-white scale-95 cursor-pointer'
                        : 'bg-[#1E2129]/80 border-white/45 cursor-pointer'
                    }`}
                  >
                    <MoveIcon direction={dir} className="w-[48%] h-[48%]" />
                  </button>
                );
              }

              const jumpPressed = Boolean(activeButtons[el.id]);
              return (
                <button
                  key={el.id}
                  type="button"
                  style={style}
                  title={
                    hasPlatformerPlayer
                      ? 'Jump'
                      : 'Jump is active only in Platformer mode'
                  }
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (!hasPlatformerPlayer) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    activeJumpBtnsRef.current.add(el.id);
                    setActiveButtons((prev) => ({ ...prev, [el.id]: true }));
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    activeJumpBtnsRef.current.delete(el.id);
                    setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                  }}
                  onPointerCancel={() => {
                    activeJumpBtnsRef.current.delete(el.id);
                    setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                  }}
                  aria-label={el.label || 'Jump'}
                  className={`absolute pointer-events-auto touch-none rounded-full border-2 flex flex-col items-center justify-center text-white transition-transform ${
                    !hasPlatformerPlayer
                      ? 'bg-[#1E2129]/60 border-white/25 cursor-not-allowed'
                      : jumpPressed
                      ? 'bg-white/35 border-white scale-95 cursor-pointer'
                      : 'bg-[#1E2129]/85 border-white/50 cursor-pointer'
                  }`}
                >
                  <ArrowUp className="w-[40%] h-[40%]" />
                  <span className="text-[10px] font-semibold leading-none">
                    {el.label || 'JUMP'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
