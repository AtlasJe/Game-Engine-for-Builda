import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Eye,
  EyeOff,
  Hand,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import type {
  ColliderShape,
  CollisionBoxConfig,
  ScriptTargetScope,
  ScriptTriggerType,
  UniversalAsset,
} from '../types/asset';
import type { GameMap, GameProject, GameUiElement, UiMoveDirection } from '../types/project';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';
import { findAnimationClipByName } from '../utils/animations';
import {
  createFiberFromStack,
  createRuntimeEntityFromGlobal,
  createRuntimeEntityFromPlacement,
  entitiesOverlap,
  entityMatchesTarget,
  findPlayerEntity,
  getEnabledComponent,
  isKeyCodeMatch,
  stepScriptFiber,
  stepWorldTweens,
  type DebugSnapshotData,
  type PendingAudioOp,
  type RuntimeEntity,
  type RuntimeParticle,
  type RuntimeProjectile,
  type RuntimeToast,
  type RuntimeWorldState,
  type SavedMapRuntimeState,
  type ScriptFiber,
  type ScriptRuntimeContext,
  type UiElementRuntimeOverride,
} from '../utils/scriptRuntime';

interface GameRunModalProps {
  isOpen: boolean;
  project: GameProject;
  initialMapId?: string;
  universalAssets: UniversalAsset[];
  onClose: () => void;
}

interface RenderFrameSnapshot {
  entities: RuntimeEntity[];
  projectiles: RuntimeProjectile[];
  particles: RuntimeParticle[];
  toasts: RuntimeToast[];
  backgroundColor: string;
  cameraZoom: number;
  cameraFocusX?: number;
  cameraFocusY?: number;
  mirrorMode: boolean;
  cameraConstrained: boolean;
  uiOverlayVisible: boolean | null;
  activeUiLayoutId: string;
  uiDynamicText: Record<string, string>;
  uiElementOverrides: Record<string, UiElementRuntimeOverride>;
  debugSnapshot: DebugSnapshotData | null;
}

function resolveNamedClipFrameUrl(
  clip: { frames: { spriteAssetId: string }[]; fps: number; loop?: boolean } | undefined,
  elapsedSec: number,
  animLoop: boolean,
  imagesById: Map<string, UniversalAsset>
): { url?: string; finished: boolean } {
  if (!clip || clip.frames.length === 0) return { url: undefined, finished: true };
  const fps = Math.max(1, clip.fps || 8);
  const rawIdx = Math.floor(Math.max(0, elapsedSec) * fps);
  const loopMode = animLoop && clip.loop !== false;
  const finished = !loopMode && rawIdx >= clip.frames.length;
  const idx = loopMode
    ? rawIdx % clip.frames.length
    : Math.min(clip.frames.length - 1, rawIdx);
  const frame = clip.frames[idx];
  return {
    url: frame ? imagesById.get(frame.spriteAssetId)?.dataUrl : undefined,
    finished,
  };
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

function exprUsesKeyCode(expr: unknown, targetCode: string): boolean {
  if (!expr || typeof expr !== 'object') return false;
  const e = expr as Record<string, unknown>;
  if (e.kind === 'key-down' && typeof e.key === 'string') {
    return isKeyCodeMatch(targetCode, e.key);
  }
  return (
    exprUsesKeyCode(e.left, targetCode) ||
    exprUsesKeyCode(e.right, targetCode) ||
    exprUsesKeyCode(e.arg, targetCode) ||
    exprUsesKeyCode(e.min, targetCode) ||
    exprUsesKeyCode(e.max, targetCode) ||
    exprUsesKeyCode(e.row, targetCode)
  );
}

function blocksUseKeyCode(blocks: unknown[] | undefined, targetCode: string): boolean {
  if (!Array.isArray(blocks)) return false;
  for (const raw of blocks) {
    if (!raw || typeof raw !== 'object') continue;
    const b = raw as Record<string, unknown>;
    if (
      exprUsesKeyCode(b.expr, targetCode) ||
      exprUsesKeyCode(b.condition, targetCode) ||
      exprUsesKeyCode(b.count, targetCode) ||
      exprUsesKeyCode(b.fromExpr, targetCode) ||
      exprUsesKeyCode(b.toExpr, targetCode)
    ) {
      return true;
    }
    if (b.args && typeof b.args === 'object') {
      for (const v of Object.values(b.args as Record<string, unknown>)) {
        if (exprUsesKeyCode(v, targetCode)) return true;
      }
    }
    if (
      blocksUseKeyCode(b.children as unknown[] | undefined, targetCode) ||
      blocksUseKeyCode(b.elseChildren as unknown[] | undefined, targetCode)
    ) {
      return true;
    }
  }
  return false;
}

function scriptsBindKeyCode(
  scripts:
    | {
        enabled: boolean;
        events: {
          detached?: boolean;
          trigger: string;
          triggerParam?: string;
          blocks: unknown[];
        }[];
      }[]
    | undefined,
  targetCode: string
): boolean {
  if (!scripts) return false;
  for (const scr of scripts) {
    if (!scr.enabled) continue;
    for (const ev of scr.events) {
      if (ev.detached) continue;
      if (
        ev.trigger === 'on-key-press' &&
        isKeyCodeMatch(targetCode, ev.triggerParam || 'Space')
      ) {
        return true;
      }
      if (blocksUseKeyCode(ev.blocks, targetCode)) return true;
    }
  }
  return false;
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

function actorHitsSolids(
  actor: RuntimeEntity,
  solids: SolidCollider[],
  hitIds?: Set<string>
): boolean {
  if (!actor.collisionBox.enabled) return false;
  const hull = makeCollider(
    actor.id,
    actor.x,
    actor.y,
    actor.width,
    actor.height,
    actor.collisionBox
  );
  let matched = false;
  for (const solid of solids) {
    if (solid.id !== actor.id && shapesOverlap(hull, solid)) {
      hitIds?.add(solid.id);
      matched = true;
      if (!hitIds) return true;
    }
  }
  return matched;
}

function moveActorX(
  actor: RuntimeEntity,
  dx: number,
  solids: SolidCollider[],
  boardWidth: number,
  hitIds?: Set<string>
) {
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
    if (solid.id !== actor.id && shapesOverlap(hull, solid)) {
      hitIds?.add(solid.id);
      if (!collidedSolid) collidedSolid = solid;
      if (!hitIds) break;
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
  actor: RuntimeEntity,
  dy: number,
  solids: SolidCollider[],
  boardHeight: number,
  hitIds?: Set<string>
): boolean {
  const prevY = actor.y;
  const targetY = Math.max(0, Math.min(boardHeight - actor.height, prevY + dy));
  actor.y = targetY;

  let hit = false;
  if (actor.collisionBox.enabled && solids.length > 0 && actorHitsSolids(actor, solids, hitIds)) {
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
        ? solids.find(
            (s) => s.id !== actor.id && s.shape === 'box' && shapesOverlap(hull, s)
          )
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
  const [showHudOverride, setShowHudOverride] = useState<boolean | null>(null);
  const [joystickOffsets, setJoystickOffsets] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [activeButtons, setActiveButtons] = useState<Record<string, boolean>>({});
  const [frameSnap, setFrameSnap] = useState<RenderFrameSnapshot>({
    entities: [],
    projectiles: [],
    particles: [],
    toasts: [],
    backgroundColor: startMap?.backgroundColor || '#0A0B0D',
    cameraZoom: startMap?.cameraZoom ?? 1,
    cameraFocusX: startMap?.cameraFocusX,
    cameraFocusY: startMap?.cameraFocusY,
    mirrorMode: Boolean(startMap?.mirrorMode),
    cameraConstrained: startMap?.cameraConstrained !== false,
    uiOverlayVisible: null,
    activeUiLayoutId: project.activeUiLayoutId,
    uiDynamicText: {},
    uiElementOverrides: {},
    debugSnapshot: null,
  });
  const [stageSize, setStageSize] = useState({ width: 800, height: 500 });
  const [dragCamCenter, setDragCamCenter] = useState<{ x: number; y: number } | null>(null);

  const stageWrapRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<RuntimeWorldState | null>(null);
  const fibersRef = useRef<ScriptFiber[]>([]);
  const savedMapsRef = useRef<Map<string, SavedMapRuntimeState>>(new Map());
  const pendingTriggerQueueRef = useRef<
    {
      ownerContext: 'object' | 'map' | 'ui';
      ownerId: string;
      trigger: ScriptTriggerType;
      param?: string;
    }[]
  >([]);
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
  const dragEntityRef = useRef<{
    entityId: string;
    pointerId: number;
    offsetX: number;
    offsetY: number;
    lockX: boolean;
    lockY: boolean;
  } | null>(null);
  const scaleRef = useRef<number>(1);
  const mapOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const mirrorRef = useRef<boolean>(false);
  const boardWidthRef = useRef<number>(640);
  const activeAudioRef = useRef<
    {
      key: string;
      scope: ScriptTargetScope;
      ownerId: string;
      mapId: string;
      audioName: string;
      loop: boolean;
      el: HTMLAudioElement;
    }[]
  >([]);

  const stopTrackedAudio = useCallback(
    (
      predicate: (entry: {
        key: string;
        scope: ScriptTargetScope;
        ownerId: string;
        mapId: string;
        audioName: string;
        loop: boolean;
        el: HTMLAudioElement;
      }) => boolean
    ) => {
      const remaining = [];
      for (const entry of activeAudioRef.current) {
        if (predicate(entry)) {
          try {
            entry.el.pause();
            entry.el.currentTime = 0;
          } catch {
            // ignore
          }
        } else {
          remaining.push(entry);
        }
      }
      activeAudioRef.current = remaining;
    },
    []
  );

  const activeMap = useMemo(
    () => project.maps.find((m) => m.id === currentMapId) ?? project.maps[0],
    [project.maps, currentMapId]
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

  const audioByNameOrId = useMemo(() => {
    const map = new Map<string, UniversalAsset>();
    for (const asset of universalAssets) {
      if (asset.kind === 'audio') {
        map.set(asset.id, asset);
        map.set(asset.name.trim().toLowerCase(), asset);
      }
    }
    return map;
  }, [universalAssets]);

  const buildFreshEntitiesForMap = useCallback(
    (map: GameMap): RuntimeEntity[] => {
      const entities: RuntimeEntity[] = [];
      for (const layer of map.layers) {
        if (!layer.visible) continue;
        for (const pl of map.placements) {
          if (pl.layerId !== layer.id) continue;
          const parentEntity = createRuntimeEntityFromPlacement(
            pl,
            layer.opacity,
            objectsById,
            imagesById,
            universalAssets
          );
          entities.push(parentEntity);

          for (const childRef of parentEntity.childObjects) {
            const childAsset = objectsById.get(childRef.objectId);
            if (!childAsset) continue;
            const childEntity = createRuntimeEntityFromGlobal(
              childAsset,
              layer.id,
              layer.opacity,
              parentEntity.x + childRef.offsetX,
              parentEntity.y + childRef.offsetY,
              imagesById,
              universalAssets,
              {
                parentId: parentEntity.id,
                offsetX: childRef.offsetX,
                offsetY: childRef.offsetY,
              }
            );
            entities.push(childEntity);
          }
        }
      }
      return entities;
    },
    [objectsById, imagesById, universalAssets]
  );

  const enqueueScriptsForTrigger = useCallback(
    (
      ownerContext: 'object' | 'map' | 'ui',
      ownerId: string,
      trigger: ScriptTriggerType,
      param?: string,
      dedupe?: boolean,
      collidedEntityId?: string
    ) => {
      const world = worldRef.current;
      if (!world) return;
      let scripts = undefined;
      if (ownerContext === 'object') {
        scripts = world.entities.find((e) => e.id === ownerId)?.scripts;
      } else if (ownerContext === 'map') {
        scripts = project.maps.find((m) => m.id === ownerId)?.scripts;
      } else if (ownerContext === 'ui') {
        const layout =
          project.uiLayouts.find((l) => l.id === world.activeUiLayoutId) ??
          project.uiLayouts[0];
        scripts = layout?.elements.find((el) => el.id === ownerId)?.scripts;
      }
      if (!scripts || scripts.length === 0) return;

      for (const script of scripts) {
        if (!script.enabled) continue;
        for (const stack of script.events) {
          if (stack.detached || stack.trigger !== trigger) continue;
          if (stack.triggerParam && stack.triggerParam.trim()) {
            const expected = stack.triggerParam.trim().toLowerCase();
            const actual = (param ?? '').trim().toLowerCase();
            if (trigger === 'on-collision') {
              if (expected !== 'any' && expected !== 'cualquiera') {
                const otherEnt = collidedEntityId
                  ? world.entities.find((e) => e.id === collidedEntityId)
                  : undefined;
                const matchCtx: ScriptRuntimeContext = {
                  world,
                  project,
                  pressedKeys: pcKeysRef.current,
                  imagesById,
                  objectsById,
                  universalAssets,
                  uiLayouts: project.uiLayouts,
                };
                const matched = otherEnt
                  ? entityMatchesTarget(otherEnt, expected, matchCtx)
                  : actual === expected;
                if (!matched) continue;
              }
            } else if (trigger === 'on-key-press') {
              if (!isKeyCodeMatch(param ?? '', stack.triggerParam ?? '')) continue;
            } else if (actual !== expected) {
              continue;
            }
          }
          const dedupeKey = dedupe ? `${ownerContext}:${ownerId}:${stack.id}` : undefined;
          if (dedupeKey && fibersRef.current.some((f) => !f.done && f.dedupeKey === dedupeKey)) {
            continue;
          }
          fibersRef.current.push(
            createFiberFromStack(stack, ownerContext, ownerId, dedupeKey, collidedEntityId)
          );
        }
      }
    },
    [imagesById, objectsById, project, universalAssets]
  );

  const loadMapIntoWorld = useCallback(
    (targetMap: GameMap, opts?: { forceReset?: boolean; keepSessionVars?: boolean }) => {
      const prevWorld = worldRef.current;
      const saved = !opts?.forceReset ? savedMapsRef.current.get(targetMap.id) : undefined;
      if (opts?.forceReset) {
        savedMapsRef.current.delete(targetMap.id);
      }

      const entities = saved
        ? saved.entities.map((e) => ({
            ...e,
            prevCollidingIds: new Set(e.prevCollidingIds),
          }))
        : buildFreshEntitiesForMap(targetMap);

      const variables =
        opts?.keepSessionVars && prevWorld
          ? prevWorld.variables
          : (project.variables ?? []).map((v) => ({
              ...v,
              value:
                typeof v.value === 'object' && v.value !== null
                  ? { ...v.value }
                  : v.value,
            }));

      const variableTables =
        opts?.keepSessionVars && prevWorld
          ? prevWorld.variableTables
          : (project.variableTables ?? []).map((t) => ({
              ...t,
              columns: t.columns.map((c) => ({ ...c })),
              rows: t.rows.map((r) => ({ ...r, cells: { ...r.cells } })),
            }));

      if (!opts?.keepSessionVars) {
        stopTrackedAudio(() => true);
      } else {
        stopTrackedAudio((entry) => entry.scope !== 'system');
      }

      const defaultLayerId =
        targetMap.layers.find((l) => l.visible)?.id ?? targetMap.layers[0]?.id ?? 'default';

      const nextWorld: RuntimeWorldState = {
        mapId: targetMap.id,
        defaultLayerId,
        backgroundColor: saved
          ? saved.backgroundColor
          : targetMap.backgroundColor || '#0A0B0D',
        cameraZoom: saved
          ? saved.cameraZoom
          : typeof targetMap.cameraZoom === 'number'
          ? targetMap.cameraZoom
          : 1,
        cameraFocusX: saved ? saved.cameraFocusX : targetMap.cameraFocusX,
        cameraFocusY: saved ? saved.cameraFocusY : targetMap.cameraFocusY,
        mirrorMode: saved ? saved.mirrorMode : Boolean(targetMap.mirrorMode),
        cameraConstrained: targetMap.cameraConstrained !== false,
        score: opts?.keepSessionVars && prevWorld ? prevWorld.score : 0,
        elapsedTime: opts?.keepSessionVars && prevWorld ? prevWorld.elapsedTime : 0,
        gravityScale: opts?.keepSessionVars && prevWorld ? prevWorld.gravityScale : 1,
        entities,
        projectiles: [],
        particles: [],
        tweens: [],
        toasts: [],
        uiOverlayVisible:
          opts?.keepSessionVars && prevWorld ? prevWorld.uiOverlayVisible : null,
        activeUiLayoutId:
          opts?.keepSessionVars && prevWorld
            ? prevWorld.activeUiLayoutId
            : project.activeUiLayoutId,
        uiDynamicText:
          opts?.keepSessionVars && prevWorld ? prevWorld.uiDynamicText : {},
        uiElementOverrides:
          opts?.keepSessionVars && prevWorld ? prevWorld.uiElementOverrides : {},
        variables,
        variableTables,
        debugSnapshot: null,
        pendingMapChange: null,
        pendingResetMap: false,
        pendingBroadcasts: [],
        pendingAudioNames: [],
        pendingAudioOps: [],
        pendingSpawnQueue: [],
        pendingDestroyQueue: [],
      };

      worldRef.current = nextWorld;
      fibersRef.current = [];
      pendingTriggerQueueRef.current = [];
      dragPanRef.current = null;
      dragEntityRef.current = null;
      setDragCamCenter(null);

      if (!saved) {
        enqueueScriptsForTrigger('map', targetMap.id, 'on-map-create');
        for (const ent of entities) {
          if (!ent.destroyed && ent.enabled) {
            enqueueScriptsForTrigger('object', ent.id, 'on-map-create');
            enqueueScriptsForTrigger('object', ent.id, 'on-object-create');
          }
        }
      }
      enqueueScriptsForTrigger('map', targetMap.id, 'on-player-enter');
      for (const ent of entities) {
        if (!ent.destroyed && ent.enabled) {
          enqueueScriptsForTrigger('object', ent.id, 'on-player-enter');
        }
      }

      setFrameSnap({
        entities: entities.map((e) => ({ ...e })),
        projectiles: [],
        particles: [],
        toasts: [],
        backgroundColor: nextWorld.backgroundColor,
        cameraZoom: nextWorld.cameraZoom,
        cameraFocusX: nextWorld.cameraFocusX,
        cameraFocusY: nextWorld.cameraFocusY,
        mirrorMode: nextWorld.mirrorMode,
        cameraConstrained: nextWorld.cameraConstrained,
        uiOverlayVisible: nextWorld.uiOverlayVisible,
        activeUiLayoutId: nextWorld.activeUiLayoutId,
        uiDynamicText: { ...nextWorld.uiDynamicText },
        uiElementOverrides: { ...nextWorld.uiElementOverrides },
        debugSnapshot: null,
      });
    },
    [
      buildFreshEntitiesForMap,
      enqueueScriptsForTrigger,
      project.activeUiLayoutId,
      project.variables,
      project.variableTables,
      stopTrackedAudio,
    ]
  );

  const switchMapRuntime = useCallback(
    (targetMapNameOrId: string) => {
      const lower = targetMapNameOrId.trim().toLowerCase();
      const targetMap = project.maps.find(
        (m) => m.id === targetMapNameOrId || m.name.trim().toLowerCase() === lower
      );
      if (!targetMap) return;

      const world = worldRef.current;
      if (world) {
        const leavingMap = project.maps.find((m) => m.id === world.mapId);
        enqueueScriptsForTrigger('map', world.mapId, 'on-player-exit');
        for (const ent of world.entities) {
          if (!ent.destroyed && ent.enabled) {
            enqueueScriptsForTrigger('object', ent.id, 'on-player-exit');
          }
        }
        const ctx: ScriptRuntimeContext = {
          world,
          project,
          pressedKeys: pcKeysRef.current,
          imagesById,
          objectsById,
          universalAssets,
          uiLayouts: project.uiLayouts,
        };
        for (const f of fibersRef.current) {
          if (!f.done) {
            stepScriptFiber(f, 0, ctx);
          }
        }
        if (leavingMap) {
          if (leavingMap.resetOnExit) {
            savedMapsRef.current.delete(leavingMap.id);
          } else {
            savedMapsRef.current.set(leavingMap.id, {
              entities: world.entities.map((e) => ({
                ...e,
                prevCollidingIds: new Set(e.prevCollidingIds),
              })),
              backgroundColor: world.backgroundColor,
              cameraZoom: world.cameraZoom,
              cameraFocusX: world.cameraFocusX,
              cameraFocusY: world.cameraFocusY,
              mirrorMode: world.mirrorMode,
            });
          }
        }
      }

      setCurrentMapId(targetMap.id);
      loadMapIntoWorld(targetMap, { keepSessionVars: true });
    },
    [
      enqueueScriptsForTrigger,
      imagesById,
      loadMapIntoWorld,
      objectsById,
      project,
      universalAssets,
    ]
  );

  // Initialize session when modal opens and stop all audio when closing
  useEffect(() => {
    if (!isOpen) {
      stopTrackedAudio(() => true);
      return;
    }
    const preferred =
      project.maps.find((m) => m.id === initialMapId) ??
      project.maps.find((m) => m.isStart) ??
      project.maps[0];
    savedMapsRef.current.clear();
    pcKeysRef.current.clear();
    activeMoveDirsRef.current.clear();
    activeJumpBtnsRef.current.clear();
    joystickVectorsRef.current.clear();
    setShowHudOverride(null);
    setJoystickOffsets({});
    setActiveButtons({});
    if (preferred) {
      setCurrentMapId(preferred.id);
      loadMapIntoWorld(preferred, { forceReset: true, keepSessionVars: false });
    }
    return () => {
      stopTrackedAudio(() => true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialMapId]);

  const resetCurrentMap = useCallback(() => {
    if (!activeMap) return;
    loadMapIntoWorld(activeMap, { forceReset: true, keepSessionVars: true });
  }, [activeMap, loadMapIntoWorld]);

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
  }, [isOpen, project.orientation]);

  const handleInteractTrigger = useCallback(() => {
    const world = worldRef.current;
    if (!world) return;
    const player = findPlayerEntity(world);
    if (!player) return;
    const px = player.x + player.width / 2;
    const py = player.y + player.height / 2;
    for (const ent of world.entities) {
      if (ent.id === player.id || ent.destroyed || !ent.enabled) continue;
      const interact = getEnabledComponent(ent, 'interaction');
      if (!interact) continue;
      const radius = Math.max(24, Number(interact.settings.radius ?? 72) || 72);
      const dist = Math.hypot(
        ent.x + ent.width / 2 - px,
        ent.y + ent.height / 2 - py
      );
      if (dist <= radius) {
        enqueueScriptsForTrigger('object', ent.id, 'on-interact');
      }
    }
  }, [enqueueScriptsForTrigger]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey) {
        const w = worldRef.current;
        const mapHasR = scriptsBindKeyCode(activeMap?.scripts, 'KeyR');
        const entHasR = Boolean(
          w?.entities.some((ent) => !ent.destroyed && ent.enabled && scriptsBindKeyCode(ent.scripts, 'KeyR'))
        );
        const activeUiLayoutObj =
          project.uiLayouts.find((l) => l.id === (w?.activeUiLayoutId ?? project.activeUiLayoutId)) ??
          project.uiLayouts[0];
        const uiHasR = Boolean(
          activeUiLayoutObj?.elements.some((el) => scriptsBindKeyCode(el.scripts, 'KeyR'))
        );
        if (!mapHasR && !entHasR && !uiHasR) {
          resetCurrentMap();
          return;
        }
      }
      const firstPress = !pcKeysRef.current.has(e.code);
      pcKeysRef.current.add(e.code);

      if (firstPress && worldRef.current) {
        const world = worldRef.current;
        enqueueScriptsForTrigger('map', world.mapId, 'on-key-press', e.code);
        for (const ent of world.entities) {
          if (!ent.destroyed && ent.enabled) {
            enqueueScriptsForTrigger('object', ent.id, 'on-key-press', e.code);
          }
        }
        const activeUi =
          project.uiLayouts.find((l) => l.id === world.activeUiLayoutId) ??
          project.uiLayouts[0];
        if (activeUi) {
          for (const el of activeUi.elements) {
            enqueueScriptsForTrigger('ui', el.id, 'on-key-press', e.code);
          }
        }

        if (e.code === 'KeyE') {
          handleInteractTrigger();
        } else {
          // Check custom interaction keys on nearby entities
          const pl = findPlayerEntity(world);
          if (pl) {
            const px = pl.x + pl.width / 2;
            const py = pl.y + pl.height / 2;
            for (const ent of world.entities) {
              if (ent.id === pl.id || ent.destroyed || !ent.enabled) continue;
              const interact = getEnabledComponent(ent, 'interaction');
              if (!interact) continue;
              const reqKey = String(interact.settings.key ?? 'KeyE').trim();
              if (
                reqKey &&
                reqKey !== 'KeyE' &&
                (e.code === reqKey || e.key.toLowerCase() === reqKey.toLowerCase())
              ) {
                const rad = Math.max(24, Number(interact.settings.radius ?? 72) || 72);
                const d = Math.hypot(ent.x + ent.width / 2 - px, ent.y + ent.height / 2 - py);
                if (d <= rad) enqueueScriptsForTrigger('object', ent.id, 'on-interact');
              }
            }
          }
        }
      }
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
  }, [
    isOpen,
    onClose,
    resetCurrentMap,
    enqueueScriptsForTrigger,
    project.uiLayouts,
    handleInteractTrigger,
  ]);

  // Main Game Loop
  useEffect(() => {
    if (!isOpen || !activeMap) return;
    const boardWidth = (activeMap.gridCols || 20) * (activeMap.gridSize || 32);
    const boardHeight = (activeMap.gridRows || 15) * (activeMap.gridSize || 32);

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const world = worldRef.current;
      if (!world) {
        rafId = window.requestAnimationFrame(step);
        return;
      }

      world.elapsedTime += dt;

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

      // Solid colliders from enabled non-character, non-decoration entities with collisionBox or prevent-pass
      const solids: SolidCollider[] = [];
      for (const ent of world.entities) {
        if (
          ent.destroyed ||
          !ent.enabled ||
          ent.objectType === 'character' ||
          ent.objectType === 'decoration'
        ) {
          continue;
        }
        const preventPass = getEnabledComponent(ent, 'prevent-pass');
        const passActive = preventPass ? preventPass.settings.active !== false : false;
        const isDynamicProp =
          ent.objectType === 'prop' &&
          ((ent.characterConfig && ent.characterConfig.controlMode !== 'none') ||
            Boolean(getEnabledComponent(ent, 'physics')));
        if (isDynamicProp && !passActive) continue;
        if (ent.collisionBox.enabled || passActive) {
          solids.push(
            makeCollider(ent.id, ent.x, ent.y, ent.width, ent.height, ent.collisionBox)
          );
        }
      }

      const firstPlayer = findPlayerEntity(world) ?? null;
      const frameSolidHits = new Map<string, Set<string>>();

      // Update components (particles), characters, and script-driven animations
      for (const ent of world.entities) {
        if (ent.destroyed || !ent.enabled) continue;

        // Particles component
        const partComp = getEnabledComponent(ent, 'particles');
        if (partComp) {
          const rate = Math.max(0, Math.min(40, Number(partComp.settings.rate ?? 6) || 6));
          const pSpeed = Math.max(4, Number(partComp.settings.speed ?? 32) || 32);
          const pSize = Math.max(2, Math.min(16, Number(partComp.settings.size ?? 4) || 4));
          const pColor = String(partComp.settings.color ?? '#FDE68A');
          ent.particleAccum += rate * dt;
          while (ent.particleAccum >= 1 && world.particles.length < 180) {
            ent.particleAccum -= 1;
            const angle = Math.random() * Math.PI * 2;
            const spd = pSpeed * (0.5 + Math.random() * 0.7);
            world.particles.push({
              id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              x: ent.x + Math.random() * ent.width,
              y: ent.y + Math.random() * ent.height,
              vx: Math.cos(angle) * spd,
              vy: Math.sin(angle) * spd - 8,
              size: pSize,
              color: pColor,
              life: 0.75 + Math.random() * 0.45,
              maxLife: 1.1,
            });
          }
        }

        // Character, Prop & Scripted-Block movement & physics
        const hasVelocityOrPhysics =
          Math.abs(ent.vx) > 0.01 ||
          Math.abs(ent.vy) > 0.01 ||
          Math.abs(ent.scriptVxImpulse) > 0.01 ||
          Math.abs(ent.scriptVyImpulse) > 0.01 ||
          getEnabledComponent(ent, 'physics') !== undefined;

        if (
          (ent.objectType === 'character' || ent.objectType === 'prop') &&
          ent.characterConfig &&
          !ent.parentId
        ) {
          const cfg = ent.characterConfig;
          const prevX = ent.x;
          const prevY = ent.y;
          const speed = cfg.moveSpeed || 160;
          const physicsComp = getEnabledComponent(ent, 'physics');
          const gravMult =
            physicsComp !== undefined
              ? Math.max(0, Number(physicsComp.settings.gravityMult ?? 1) || 0)
              : 1;
          const effectiveGravity = (cfg.gravity ?? 900) * gravMult * world.gravityScale;

          const solidHits = new Set<string>();
          frameSolidHits.set(ent.id, solidHits);
          if (cfg.controlMode === 'player') {
            if (cfg.perspective === 'platformer') {
              if (Math.abs(rawInputX) > 0.05) {
                ent.vx = rawInputX * speed;
                ent.scriptVxImpulse = 0;
              } else if (Math.abs(ent.scriptVxImpulse) > 0.5) {
                ent.vx = ent.scriptVxImpulse;
                ent.scriptVxImpulse *= Math.exp(-(ent.grounded ? 7 : 3) * dt);
                if (Math.abs(ent.scriptVxImpulse) < 1) ent.scriptVxImpulse = 0;
              } else {
                ent.vx = 0;
                ent.scriptVxImpulse = 0;
              }
              if (ent.vx > 1) ent.facingX = 1;
              else if (ent.vx < -1) ent.facingX = -1;

              if (jumpHeld && ent.grounded) {
                ent.vy = -(cfg.jumpForce || 320);
                ent.grounded = false;
              }
              ent.vy = Math.min(1600, ent.vy + effectiveGravity * dt);

              moveActorX(ent, ent.vx * dt, solids, boardWidth, solidHits);

              const dyMove = ent.vy * dt;
              const hitY = moveActorY(ent, dyMove, solids, boardHeight, solidHits);
              ent.grounded = false;
              if (hitY) {
                if (ent.vy > 0) {
                  ent.vy = 0;
                  ent.grounded = true;
                } else if (ent.vy < 0) {
                  ent.vy = 0;
                }
              }
              if (ent.y >= boardHeight - ent.height) {
                ent.y = boardHeight - ent.height;
                ent.vy = 0;
                ent.grounded = true;
              }
              if (ent.y <= 0 && ent.vy < 0) {
                ent.y = 0;
                ent.vy = 0;
              }
            } else {
              let dx = rawInputX;
              let dy = rawInputY;
              if (cfg.directions === '4-way') {
                if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
                else dx = 0;
              }
              const mag = Math.hypot(dx, dy);
              if (mag > 1) {
                dx /= mag;
                dy /= mag;
              }
              const totalVx = dx * speed + ent.scriptVxImpulse;
              const totalVy = dy * speed + ent.scriptVyImpulse;
              ent.vx = totalVx;
              ent.vy = totalVy;
              if (totalVx > 1) ent.facingX = 1;
              else if (totalVx < -1) ent.facingX = -1;
              moveActorX(ent, totalVx * dt, solids, boardWidth, solidHits);
              moveActorY(ent, totalVy * dt, solids, boardHeight, solidHits);
              if (Math.abs(ent.scriptVxImpulse) > 0.5) {
                ent.scriptVxImpulse *= Math.exp(-6 * dt);
                if (Math.abs(ent.scriptVxImpulse) < 1) ent.scriptVxImpulse = 0;
              } else {
                ent.scriptVxImpulse = 0;
              }
              if (Math.abs(ent.scriptVyImpulse) > 0.5) {
                ent.scriptVyImpulse *= Math.exp(-6 * dt);
                if (Math.abs(ent.scriptVyImpulse) < 1) ent.scriptVyImpulse = 0;
              } else {
                ent.scriptVyImpulse = 0;
              }
            }
          } else if (cfg.controlMode === 'movement') {
            const pat = cfg.movementPattern;
            if (pat === 'patrol-horizontal') {
              const stepX = ent.patrolDir * speed * 0.65 * dt;
              ent.facingX = ent.patrolDir;
              moveActorX(ent, stepX, solids, boardWidth, solidHits);
              if (
                ent.x <= 0 ||
                ent.x >= boardWidth - ent.width ||
                Math.abs(ent.x - prevX) < Math.abs(stepX) * 0.4
              ) {
                ent.patrolDir = ent.patrolDir === 1 ? -1 : 1;
              }
            } else if (pat === 'patrol-vertical') {
              const stepY = ent.patrolDir * speed * 0.65 * dt;
              const hitY = moveActorY(ent, stepY, solids, boardHeight, solidHits);
              if (
                hitY ||
                ent.y <= 0 ||
                ent.y >= boardHeight - ent.height ||
                Math.abs(ent.y - prevY) < Math.abs(stepY) * 0.4
              ) {
                ent.patrolDir = ent.patrolDir === 1 ? -1 : 1;
              }
            } else if (pat === 'wander') {
              ent.wanderTimer -= dt;
              if (ent.wanderTimer <= 0) {
                ent.wanderTimer = 1.1 + Math.random() * 1.4;
                const angle = Math.random() * Math.PI * 2;
                ent.wanderVx = Math.cos(angle) * speed * 0.5;
                ent.wanderVy =
                  cfg.perspective === 'platformer' ? 0 : Math.sin(angle) * speed * 0.5;
              }
              if (ent.wanderVx > 1) ent.facingX = 1;
              else if (ent.wanderVx < -1) ent.facingX = -1;
              moveActorX(ent, ent.wanderVx * dt, solids, boardWidth, solidHits);
              moveActorY(ent, ent.wanderVy * dt, solids, boardHeight, solidHits);
            } else if (pat === 'follow-player' && firstPlayer && firstPlayer.id !== ent.id) {
              const dx = firstPlayer.x - ent.x;
              const dy = cfg.perspective === 'platformer' ? 0 : firstPlayer.y - ent.y;
              const dist = Math.hypot(dx, dy);
              if (dist > 4) {
                if (dx > 1) ent.facingX = 1;
                else if (dx < -1) ent.facingX = -1;
                moveActorX(ent, (dx / dist) * speed * 0.55 * dt, solids, boardWidth, solidHits);
                moveActorY(ent, (dy / dist) * speed * 0.55 * dt, solids, boardHeight, solidHits);
              }
            }
            if (cfg.perspective === 'platformer' && pat !== 'patrol-vertical') {
              ent.vy = Math.min(1600, ent.vy + effectiveGravity * dt);
              const hitY = moveActorY(ent, ent.vy * dt, solids, boardHeight, solidHits);
              if (hitY && ent.vy > 0) {
                ent.vy = 0;
                ent.grounded = true;
              } else {
                ent.grounded = false;
              }
              if (ent.y >= boardHeight - ent.height) {
                ent.y = boardHeight - ent.height;
                ent.vy = 0;
                ent.grounded = true;
              }
            }
          } else if (hasVelocityOrPhysics) {
            if (physicsComp !== undefined && cfg.perspective === 'platformer') {
              ent.vy = Math.min(1600, ent.vy + effectiveGravity * dt);
            }
            if (Math.abs(ent.vx) > 0.01) {
              if (ent.vx > 1) ent.facingX = 1;
              else if (ent.vx < -1) ent.facingX = -1;
              moveActorX(ent, ent.vx * dt, solids, boardWidth, solidHits);
            }
            const hitY = moveActorY(ent, ent.vy * dt, solids, boardHeight, solidHits);
            if (hitY) {
              if (ent.vy > 0) {
                ent.vy = 0;
                ent.grounded = true;
              } else if (ent.vy < 0) {
                ent.vy = 0;
              }
            } else {
              ent.grounded = false;
            }
            if (ent.y >= boardHeight - ent.height) {
              ent.y = boardHeight - ent.height;
              ent.vy = 0;
              ent.grounded = true;
            }
          }

          const movedHoriz =
            Math.abs(ent.x - prevX) > 0.05 ||
            (cfg.controlMode === 'player' && Math.abs(ent.vx) > 5);
          const movedVert = Math.abs(ent.y - prevY) > 0.05;
          ent.isMoving =
            cfg.perspective === 'platformer' ? movedHoriz : movedHoriz || movedVert;
          ent.isJumping =
            cfg.perspective === 'platformer' ? !ent.grounded && ent.vy < -5 : false;
          ent.isFalling =
            cfg.perspective === 'platformer' ? !ent.grounded && ent.vy > 5 : false;
        } else if (!ent.parentId && hasVelocityOrPhysics) {
          const prevX = ent.x;
          const prevY = ent.y;
          const physicsComp = getEnabledComponent(ent, 'physics');
          const solidHits = new Set<string>();
          frameSolidHits.set(ent.id, solidHits);
          const entSolids = solids.filter((s) => s.id !== ent.id);
          if (physicsComp !== undefined) {
            const gravMult = Math.max(0, Number(physicsComp.settings.gravityMult ?? 1) || 0);
            ent.vy = Math.min(1600, ent.vy + 900 * gravMult * world.gravityScale * dt);
          }
          if (Math.abs(ent.vx) > 0.01) {
            moveActorX(ent, ent.vx * dt, entSolids, boardWidth, solidHits);
          }
          if (Math.abs(ent.vy) > 0.01) {
            const hitY = moveActorY(ent, ent.vy * dt, entSolids, boardHeight, solidHits);
            if (hitY) {
              if (ent.vy > 0) {
                ent.vy = 0;
                ent.grounded = true;
              } else if (ent.vy < 0) {
                ent.vy = 0;
              }
            } else {
              ent.grounded = false;
            }
            if (ent.y >= boardHeight - ent.height) {
              ent.y = boardHeight - ent.height;
              ent.vy = 0;
              ent.grounded = true;
            }
          }
          ent.isMoving = Math.abs(ent.x - prevX) > 0.05 || Math.abs(ent.y - prevY) > 0.05;
          ent.isJumping = !ent.grounded && ent.vy < -5;
          ent.isFalling = !ent.grounded && ent.vy > 5;
        } else {
          ent.isMoving = false;
          ent.isJumping = false;
          ent.isFalling = false;
        }

        // Script-driven animation playback (no automatic idle/move/jump/fall)
        if (ent.animPlaying && ent.activeAnimName) {
          const clip = findAnimationClipByName(ent.animations, ent.activeAnimName);
          if (clip && clip.frames.length > 0) {
            ent.animTimer += dt;
            const { url, finished } = resolveNamedClipFrameUrl(
              clip,
              ent.animTimer,
              ent.animLoop,
              imagesById
            );
            if (finished) {
              ent.animPlaying = false;
              ent.activeAnimName = null;
              ent.animTimer = 0;
              ent.spriteUrl = ent.baseSpriteUrl;
            } else if (url) {
              ent.spriteUrl = url;
            }
          } else {
            ent.animPlaying = false;
            ent.activeAnimName = null;
            ent.animTimer = 0;
            ent.spriteUrl = ent.baseSpriteUrl;
          }
        }
      }

      // Sync childObjects anchored to parent entities
      const entitiesById = new Map(world.entities.map((e) => [e.id, e]));
      for (const ent of world.entities) {
        if (!ent.parentId || ent.destroyed) continue;
        const parent = entitiesById.get(ent.parentId);
        if (!parent || parent.destroyed) {
          ent.destroyed = true;
          world.pendingDestroyQueue.push(ent);
          continue;
        }
        ent.enabled = parent.enabled;
        ent.x = parent.x + (ent.childOffsetX ?? 0);
        ent.y = parent.y + (ent.childOffsetY ?? 0);
      }

      world.projectiles = [];

      // Step particles & toasts
      world.particles = world.particles
        .map((pt) => ({
          ...pt,
          x: pt.x + pt.vx * dt,
          y: pt.y + pt.vy * dt,
          life: pt.life - dt,
        }))
        .filter((pt) => pt.life > 0);
      world.toasts = world.toasts
        .map((t) => ({
          ...t,
          y: t.y !== undefined ? t.y - 18 * dt : undefined,
          ttl: t.ttl - dt,
        }))
        .filter((t) => t.ttl > 0);

      // Entity-entity overlaps: trigger on-collision once on entry per pair (decorations do not collide)
      const activeEntities = world.entities.filter(
        (e) => !e.destroyed && e.enabled && e.objectType !== 'decoration'
      );
      for (let i = 0; i < activeEntities.length; i++) {
        const a = activeEntities[i];
        const aSolidHits = frameSolidHits.get(a.id);
        const currentCollisions = new Set<string>();
        for (let j = 0; j < activeEntities.length; j++) {
          if (i === j) continue;
          const b = activeEntities[j];
          const bSolidHits = frameSolidHits.get(b.id);
          if (!entitiesOverlap(a, b) && !aSolidHits?.has(b.id) && !bSolidHits?.has(a.id)) {
            continue;
          }
          currentCollisions.add(b.id);

          if (!a.prevCollidingIds.has(b.id)) {
            enqueueScriptsForTrigger('object', a.id, 'on-collision', b.name, false, b.id);
          }
        }
        a.prevCollidingIds = currentCollisions;
      }

      // Enqueue on-tick scripts
      enqueueScriptsForTrigger('map', world.mapId, 'on-tick', undefined, true);
      for (const ent of world.entities) {
        if (!ent.destroyed && ent.enabled) {
          enqueueScriptsForTrigger('object', ent.id, 'on-tick', undefined, true);
        }
      }
      const activeUi =
        project.uiLayouts.find((l) => l.id === world.activeUiLayoutId) ??
        project.uiLayouts[0];
      if (activeUi) {
        for (const el of activeUi.elements) {
          enqueueScriptsForTrigger('ui', el.id, 'on-tick', undefined, true);
        }
      }

      // Process any queued imperative triggers (e.g. pointer clicks from React handlers)
      if (pendingTriggerQueueRef.current.length > 0) {
        const batch = pendingTriggerQueueRef.current.splice(0);
        for (const item of batch) {
          enqueueScriptsForTrigger(item.ownerContext, item.ownerId, item.trigger, item.param);
        }
      }

      // Build runtime context & step tweens + fibers
      const ctx: ScriptRuntimeContext = {
        world,
        project,
        pressedKeys: keys,
        imagesById,
        objectsById,
        universalAssets,
        uiLayouts: project.uiLayouts,
      };

      stepWorldTweens(dt, ctx);

      for (const fiber of fibersRef.current) {
        if (!fiber.done) {
          stepScriptFiber(fiber, dt, ctx);
        }
      }

      // Dispatch broadcasts, spawns, destroys, and audio queued during frame
      if (world.pendingBroadcasts.length > 0) {
        const broadcasts = world.pendingBroadcasts.splice(0);
        for (const ch of broadcasts) {
          enqueueScriptsForTrigger('map', world.mapId, 'on-broadcast', ch);
          for (const ent of world.entities) {
            if (!ent.destroyed && ent.enabled) {
              enqueueScriptsForTrigger('object', ent.id, 'on-broadcast', ch);
            }
          }
          if (activeUi) {
            for (const el of activeUi.elements) {
              enqueueScriptsForTrigger('ui', el.id, 'on-broadcast', ch);
            }
          }
        }
      }

      if (world.pendingSpawnQueue.length > 0) {
        const spawns = world.pendingSpawnQueue.splice(0);
        for (const s of spawns) {
          world.entities.push(s);
          if (!s.destroyed && s.enabled) {
            enqueueScriptsForTrigger('object', s.id, 'on-object-create');
          }
        }
      }

      if (world.pendingDestroyQueue.length > 0) {
        const destroys = world.pendingDestroyQueue.splice(0);
        const destroyedIds = new Set(destroys.map((d) => d.id));
        stopTrackedAudio(
          (entry) =>
            (entry.scope === 'self' || entry.scope === 'player') &&
            destroyedIds.has(entry.ownerId)
        );
        for (const d of destroys) {
          enqueueScriptsForTrigger('object', d.id, 'on-object-destroy');
        }
        const destroyFibers = fibersRef.current.filter(
          (f) => !f.done && destroys.some((d) => d.id === f.ownerId)
        );
        for (const df of destroyFibers) {
          stepScriptFiber(df, 0, ctx);
        }
        world.entities = world.entities.filter((e) => !e.destroyed);
      }

      if (world.pendingAudioOps.length > 0) {
        const ops: PendingAudioOp[] = world.pendingAudioOps.splice(0);
        for (const op of ops) {
          if (op.action === 'stop') {
            const targetName = op.audioName.trim().toLowerCase();
            stopTrackedAudio((entry) => {
              if (entry.scope !== op.scope) return false;
              if (
                (op.scope === 'self' || op.scope === 'player') &&
                entry.ownerId !== op.ownerId
              ) {
                return false;
              }
              if (op.scope === 'map' && entry.mapId !== op.mapId) {
                return false;
              }
              if (targetName && entry.audioName.toLowerCase() !== targetName) {
                return false;
              }
              return true;
            });
            continue;
          }

          const rawName = op.audioName.trim();
          if (!rawName) continue;
          const asset =
            audioByNameOrId.get(rawName) ?? audioByNameOrId.get(rawName.toLowerCase());
          if (!asset?.dataUrl) continue;
          const normalizedName = asset.name.trim().toLowerCase();
          const key = `${op.scope}:${op.ownerId}:${normalizedName}`;
          if (op.loop) {
            const alreadyPlaying = activeAudioRef.current.find(
              (entry) => entry.loop && entry.key === key && !entry.el.paused && !entry.el.ended
            );
            if (alreadyPlaying) continue;
          }
          const audio = new Audio(asset.dataUrl);
          audio.loop = op.loop;
          const entry = {
            key,
            scope: op.scope,
            ownerId: op.ownerId,
            mapId: op.mapId,
            audioName: asset.name.trim(),
            loop: op.loop,
            el: audio,
          };
          if (!op.loop) {
            audio.addEventListener('ended', () => {
              activeAudioRef.current = activeAudioRef.current.filter((item) => item.el !== audio);
            });
          }
          activeAudioRef.current.push(entry);
          audio.play().catch(() => {
            activeAudioRef.current = activeAudioRef.current.filter((item) => item.el !== audio);
          });
        }
      }

      if (world.pendingAudioNames.length > 0) {
        const audioList = world.pendingAudioNames.splice(0);
        for (const name of audioList) {
          const asset =
            audioByNameOrId.get(name) ?? audioByNameOrId.get(name.toLowerCase());
          if (asset?.dataUrl) {
            const audio = new Audio(asset.dataUrl);
            audio.play().catch(() => {
              // Ignore browser autoplay restrictions silently
            });
          }
        }
      }

      // Prune completed fibers
      fibersRef.current = fibersRef.current.filter((f) => !f.done);

      // Handle map switch or reset requested by script commands
      if (world.pendingResetMap) {
        world.pendingResetMap = false;
        resetCurrentMap();
        rafId = window.requestAnimationFrame(step);
        return;
      }
      if (world.pendingMapChange) {
        const nextMapName = world.pendingMapChange;
        world.pendingMapChange = null;
        switchMapRuntime(nextMapName);
        rafId = window.requestAnimationFrame(step);
        return;
      }

      setFrameSnap({
        entities: world.entities.map((e) => ({ ...e })),
        projectiles: [...world.projectiles],
        particles: [...world.particles],
        toasts: [...world.toasts],
        backgroundColor: world.backgroundColor,
        cameraZoom: world.cameraZoom,
        cameraFocusX: world.cameraFocusX,
        cameraFocusY: world.cameraFocusY,
        mirrorMode: world.mirrorMode,
        cameraConstrained: world.cameraConstrained,
        uiOverlayVisible: world.uiOverlayVisible,
        activeUiLayoutId: world.activeUiLayoutId,
        uiDynamicText: { ...world.uiDynamicText },
        uiElementOverrides: { ...world.uiElementOverrides },
        debugSnapshot: world.debugSnapshot ? { ...world.debugSnapshot } : null,
      });

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isOpen,
    activeMap,
    project,
    imagesById,
    objectsById,
    universalAssets,
    audioByNameOrId,
    enqueueScriptsForTrigger,
    resetCurrentMap,
    switchMapRuntime,
    stopTrackedAudio,
  ]);

  if (!isOpen || !activeMap) return null;

  const boardWidth = (activeMap.gridCols || 20) * (activeMap.gridSize || 32);
  const boardHeight = (activeMap.gridRows || 15) * (activeMap.gridSize || 32);
  boardWidthRef.current = boardWidth;

  const cameraZoom = Math.max(0.25, Math.min(8.0, frameSnap.cameraZoom || 1.0));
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
  scaleRef.current = scale;
  mirrorRef.current = frameSnap.mirrorMode;

  const anchorId = activeMap.mainActorPlacementId ?? null;
  const anchoredEntity = anchorId
    ? frameSnap.entities.find((a) => a.id === anchorId && !a.destroyed)
    : undefined;
  const fallbackActor =
    frameSnap.entities.find(
      (a) =>
        !a.destroyed &&
        (a.objectType === 'character' || a.objectType === 'prop') &&
        a.characterConfig?.controlMode === 'player'
    ) ?? frameSnap.entities.find((a) => !a.destroyed && a.objectType === 'character');

  const mainCenter = anchoredEntity
    ? {
        x: anchoredEntity.x + anchoredEntity.width / 2,
        y: anchoredEntity.y + anchoredEntity.height / 2,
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
      typeof frameSnap.cameraFocusX === 'number' &&
      Number.isFinite(frameSnap.cameraFocusX)
        ? Math.max(0, Math.min(boardWidth, frameSnap.cameraFocusX))
        : boardWidth / 2;
    targetY =
      typeof frameSnap.cameraFocusY === 'number' &&
      Number.isFinite(frameSnap.cameraFocusY)
        ? Math.max(0, Math.min(boardHeight, frameSnap.cameraFocusY))
        : boardHeight / 2;
  } else if (cameraMode === 'drag' && dragCamCenter) {
    targetX = dragCamCenter.x;
    targetY = dragCamCenter.y;
  }

  const targetScreenX = targetX * scale;
  const targetScreenY = targetY * scale;

  let mapOffsetX = viewW / 2 - targetScreenX;
  let mapOffsetY = viewH / 2 - targetScreenY;

  if (frameSnap.cameraConstrained) {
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
  }

  mapOffsetRef.current = { x: mapOffsetX, y: mapOffsetY };
  const clampedCenterX = (viewW / 2 - mapOffsetX) / scale;
  const clampedCenterY = (viewH / 2 - mapOffsetY) / scale;

  const clientToWorld = (clientX: number, clientY: number) => {
    const rect = stageWrapRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    let wx = (sx - mapOffsetRef.current.x) / scaleRef.current;
    const wy = (sy - mapOffsetRef.current.y) / scaleRef.current;
    if (mirrorRef.current) {
      wx = boardWidthRef.current - wx;
    }
    return { x: wx, y: wy };
  };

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
    const dragEnt = dragEntityRef.current;
    if (dragEnt && dragEnt.pointerId === e.pointerId && worldRef.current) {
      const target = worldRef.current.entities.find((item) => item.id === dragEnt.entityId);
      if (target && !target.destroyed && target.enabled) {
        const worldPt = clientToWorld(e.clientX, e.clientY);
        if (!dragEnt.lockX) target.x = worldPt.x - dragEnt.offsetX;
        if (!dragEnt.lockY) target.y = worldPt.y - dragEnt.offsetY;
      }
      return;
    }

    const drag = dragPanRef.current;
    if (cameraMode !== 'drag' || !drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    const nextX = frameSnap.cameraConstrained
      ? Math.max(
          boardWidth * scale > viewW ? viewW / (2 * scale) : boardWidth / 2,
          Math.min(
            boardWidth * scale > viewW ? boardWidth - viewW / (2 * scale) : boardWidth / 2,
            drag.startCenterX - dx / scale
          )
        )
      : drag.startCenterX - dx / scale;
    const nextY = frameSnap.cameraConstrained
      ? Math.max(
          boardHeight * scale > viewH ? viewH / (2 * scale) : boardHeight / 2,
          Math.min(
            boardHeight * scale > viewH ? boardHeight - viewH / (2 * scale) : boardHeight / 2,
            drag.startCenterY - dy / scale
          )
        )
      : drag.startCenterY - dy / scale;
    setDragCamCenter({ x: nextX, y: nextY });
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragEntityRef.current && dragEntityRef.current.pointerId === e.pointerId) {
      pendingTriggerQueueRef.current.push({
        ownerContext: 'object',
        ownerId: dragEntityRef.current.entityId,
        trigger: 'on-touch-up',
      });
      dragEntityRef.current = null;
    }
    if (dragPanRef.current && dragPanRef.current.pointerId === e.pointerId) {
      dragPanRef.current = null;
    }
  };

  const activeUiLayout =
    project.uiLayouts.find((l) => l.id === frameSnap.activeUiLayoutId) ??
    project.uiLayouts[0] ??
    null;

  const isTouchDevice =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  const defaultShowHud =
    project.mobileControls.visibility === 'always'
      ? true
      : project.mobileControls.visibility === 'hidden'
      ? false
      : isTouchDevice;
  const showTouchControls = frameSnap.uiOverlayVisible ?? showHudOverride ?? defaultShowHud;
  const showCustomUi = frameSnap.uiOverlayVisible ?? showHudOverride ?? true;
  const shouldShowHud = showTouchControls || showCustomUi;

  const playerActors = frameSnap.entities.filter(
    (a) =>
      !a.destroyed &&
      a.enabled &&
      (a.objectType === 'character' || a.objectType === 'prop') &&
      a.characterConfig?.controlMode === 'player'
  );
  const hasPlayer = playerActors.length > 0;
  const hasPlatformerPlayer = playerActors.some(
    (a) => a.characterConfig?.perspective === 'platformer'
  );
  const hasTopDownPlayer = playerActors.some(
    (a) => a.characterConfig?.perspective === 'top-down'
  );
  const joystickMode: 'disabled' | 'horizontal' | '4-way' | '8-way' = !hasPlayer
    ? 'disabled'
    : hasPlatformerPlayer && !hasTopDownPlayer
    ? 'horizontal'
    : !hasPlatformerPlayer &&
      playerActors.every(
        (a) =>
          a.characterConfig?.perspective === 'top-down' &&
          a.characterConfig?.directions === '4-way'
      )
    ? '4-way'
    : '8-way';

  const uiScale = Math.max(
    0.65,
    Math.min(1, Math.min(stageSize.width / 520, stageSize.height / 360))
  );

  // Check if player is near an interaction entity
  const nearbyInteractPrompt = (() => {
    const player = playerActors[0];
    if (!player) return null;
    const px = player.x + player.width / 2;
    const py = player.y + player.height / 2;
    for (const ent of frameSnap.entities) {
      if (ent.id === player.id || ent.destroyed || !ent.enabled) continue;
      const interact = getEnabledComponent(ent, 'interaction');
      if (!interact) continue;
      const rad = Math.max(24, Number(interact.settings.radius ?? 72) || 72);
      const dist = Math.hypot(ent.x + ent.width / 2 - px, ent.y + ent.height / 2 - py);
      if (dist <= rad) {
        const promptLabel = String(interact.settings.prompt ?? 'Interact');
        return { entityName: ent.name, label: promptLabel };
      }
    }
    return null;
  })();

  const hasCustomInteractUi = Boolean(
    activeUiLayout?.elements.some((el) => el.type === 'interact-button')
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

  const orientationFrameClass =
    project.orientation === 'portrait'
      ? 'w-full max-w-[440px] h-full mx-auto'
      : project.orientation === 'landscape'
      ? 'w-full h-full max-h-[calc(100vw*0.5625)] my-auto mx-auto'
      : 'w-full h-full';

  return (
    <div
      className="fixed inset-0 z-[75] bg-[#0B0D12] text-[#E4E6F0] flex flex-col p-2 gap-2 select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`Run preview for ${project.name}`}
    >
      <header className="h-13 px-3 sm:px-4 bg-[#171A23] ring-1 ring-white/8 rounded-[20px] flex items-center justify-between gap-2 shrink-0 shadow-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" aria-hidden="true" />
            <span>Stop</span>
          </button>

          {project.maps.length > 1 ? (
            <select
              value={activeMap.id}
              onChange={(e) => switchMapRuntime(e.target.value)}
              aria-label="Switch map"
              className="h-8 px-3 bg-[#11131A] border border-white/10 rounded-full text-xs text-white focus:outline-none focus:border-[#A8C7FA]"
            >
              {project.maps.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="font-display text-xs font-medium text-[#DAE2F9] truncate">
              {activeMap.name}
            </span>
          )}

          <span
            className="hidden sm:inline text-[11px] font-mono tabular-nums text-[#9CA4BA]"
            title={`Camera mode & zoom (${cameraMode}, ${cameraZoom.toFixed(2)}x)`}
          >
            · Cam: {cameraMode === 'static' ? 'Static' : cameraMode === 'drag' ? 'Drag' : 'Main'} ·{' '}
            {cameraZoom.toFixed(2)}×
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {project.uiLayouts.length > 1 && (
            <select
              value={activeUiLayout?.id ?? ''}
              onChange={(e) => {
                if (worldRef.current) {
                  worldRef.current.activeUiLayoutId = e.target.value;
                }
                setFrameSnap((prev) => ({ ...prev, activeUiLayoutId: e.target.value }));
              }}
              aria-label="Switch active UI layout"
              className="hidden sm:block h-8 px-3 bg-[#11131A] border border-white/10 rounded-full text-xs text-white focus:outline-none focus:border-[#A8C7FA]"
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
            onClick={() => {
              const next = !shouldShowHud;
              if (worldRef.current) worldRef.current.uiOverlayVisible = null;
              setShowHudOverride(next);
            }}
            className={`m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs cursor-pointer whitespace-nowrap ${
              shouldShowHud
                ? 'bg-[#244075] text-[#D6E3FF] ring-1 ring-[#A8C7FA]/35'
                : 'bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] hover:text-white'
            }`}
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
            onClick={resetCurrentMap}
            title="Reset map (R)"
            className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-xs text-[#DAE2F9] hover:text-white cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
        <div
          ref={stageWrapRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerEnd}
          onPointerCancel={handleStagePointerEnd}
          style={{ backgroundColor: frameSnap.backgroundColor || '#0A0B0D' }}
          className={`${orientationFrameClass} relative overflow-hidden rounded-[22px] ring-1 ring-white/8 touch-none ${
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
                backgroundColor: frameSnap.backgroundColor || '#0A0B0D',
                transform: `translate3d(${Math.round(mapOffsetX)}px, ${Math.round(mapOffsetY)}px, 0) scale(${scale})${
                  frameSnap.mirrorMode ? ` translateX(${boardWidth}px) scaleX(-1)` : ''
                }`,
                transformOrigin: '0 0',
              }}
              className="relative outline outline-1 outline-white/10"
            >
              {activeMap.layers.map((layer) => {
                if (!layer.visible) return null;
                const px =
                  typeof layer.parallaxX === 'number' && Number.isFinite(layer.parallaxX)
                    ? Math.max(0, Math.min(3, layer.parallaxX))
                    : 1;
                const py =
                  typeof layer.parallaxY === 'number' && Number.isFinite(layer.parallaxY)
                    ? Math.max(0, Math.min(3, layer.parallaxY))
                    : 1;
                const shiftX = px === 1 ? 0 : (clampedCenterX - boardWidth / 2) * (1 - px);
                const shiftY = py === 1 ? 0 : (clampedCenterY - boardHeight / 2) * (1 - py);
                const layerEntities = frameSnap.entities.filter(
                  (ent) => ent.layerId === layer.id && !ent.destroyed && ent.enabled
                );

                return (
                  <div
                    key={layer.id}
                    style={{
                      opacity: layer.opacity,
                      transform:
                        shiftX === 0 && shiftY === 0
                          ? undefined
                          : `translate3d(${shiftX}px, ${shiftY}px, 0)`,
                    }}
                    className="absolute inset-0 pointer-events-none"
                  >
                    {layerEntities.map((ent) => {
                      const outlineComp = getEnabledComponent(ent, 'outline');
                      const texCloneComp = getEnabledComponent(ent, 'texture-clone');
                      const touchableComp = getEnabledComponent(ent, 'touchable');
                      const touchPanelComp = getEnabledComponent(ent, 'touch-panel');
                      const dragComp = getEnabledComponent(ent, 'drag-and-drop');

                      const hasTouchScript = ent.scripts.some(
                        (s) =>
                          s.enabled &&
                          s.events.some(
                            (ev) =>
                              !ev.detached &&
                              (ev.trigger === 'on-touch-down' || ev.trigger === 'on-touch-up')
                          )
                      );

                      const isPointerInteractive = Boolean(
                        touchableComp || touchPanelComp || dragComp || hasTouchScript
                      );

                      const entOpacity = ent.opacity / 100;
                      const outlineWidth = outlineComp
                        ? Math.max(1, Number(outlineComp.settings.width ?? 2) || 2)
                        : 0;
                      const outlineColor = outlineComp
                        ? String(outlineComp.settings.color ?? '#A8C7FA')
                        : '#A8C7FA';
                      const tint = ent.tintColor && ent.tintColor.toUpperCase() !== '#FFFFFF'
                        ? ent.tintColor
                        : null;

                      const repeatX = texCloneComp
                        ? Math.max(1, Number(texCloneComp.settings.repeatX ?? 2) || 2)
                        : 1;
                      const repeatY = texCloneComp
                        ? Math.max(1, Number(texCloneComp.settings.repeatY ?? 2) || 2)
                        : 1;

                      const fitClass =
                        ent.textureFit === 'cover' ? 'object-cover' : 'object-fill';

                      return (
                        <div
                          key={ent.id}
                          onPointerDown={
                            isPointerInteractive
                              ? (e) => {
                                  e.stopPropagation();
                                  if (!dragComp) {
                                    e.currentTarget.setPointerCapture(e.pointerId);
                                  }
                                  pendingTriggerQueueRef.current.push({
                                    ownerContext: 'object',
                                    ownerId: ent.id,
                                    trigger: 'on-touch-down',
                                  });
                                  if (dragComp) {
                                    const pt = clientToWorld(e.clientX, e.clientY);
                                    dragEntityRef.current = {
                                      entityId: ent.id,
                                      pointerId: e.pointerId,
                                      offsetX: pt.x - ent.x,
                                      offsetY: pt.y - ent.y,
                                      lockX: Boolean(dragComp.settings.lockX),
                                      lockY: Boolean(dragComp.settings.lockY),
                                    };
                                    stageWrapRef.current?.setPointerCapture(e.pointerId);
                                  }
                                }
                              : undefined
                          }
                          onPointerUp={
                            isPointerInteractive && !dragComp
                              ? (e) => {
                                  e.stopPropagation();
                                  pendingTriggerQueueRef.current.push({
                                    ownerContext: 'object',
                                    ownerId: ent.id,
                                    trigger: 'on-touch-up',
                                  });
                                }
                              : undefined
                          }
                          onPointerCancel={
                            isPointerInteractive && !dragComp
                              ? (e) => {
                                  e.stopPropagation();
                                  pendingTriggerQueueRef.current.push({
                                    ownerContext: 'object',
                                    ownerId: ent.id,
                                    trigger: 'on-touch-up',
                                  });
                                }
                              : undefined
                          }
                          style={{
                            transform: `translate3d(${ent.x}px, ${ent.y}px, 0)`,
                            width: `${ent.width}px`,
                            height: `${ent.height}px`,
                            opacity: entOpacity,
                            filter: outlineComp
                              ? `drop-shadow(${outlineWidth}px 0 0 ${outlineColor}) drop-shadow(-${outlineWidth}px 0 0 ${outlineColor}) drop-shadow(0 ${outlineWidth}px 0 ${outlineColor}) drop-shadow(0 -${outlineWidth}px 0 ${outlineColor})`
                              : undefined,
                          }}
                          className={`absolute top-0 left-0 flex items-center justify-center ${
                            isPointerInteractive
                              ? `pointer-events-auto cursor-pointer ${
                                  touchableComp?.settings.highlightOnHover ? 'hover:brightness-110' : ''
                                }`
                              : 'pointer-events-none'
                          }`}
                        >
                          {ent.spriteUrl ? (
                            texCloneComp || ent.textureFit === 'tile' ? (
                              <div
                                style={{
                                  backgroundImage: `url(${ent.spriteUrl})`,
                                  backgroundRepeat: 'repeat',
                                  backgroundSize: texCloneComp
                                    ? `${100 / repeatX}% ${100 / repeatY}%`
                                    : '32px 32px',
                                }}
                                className={`w-full h-full ${
                                  project.textureFilter === 'nearest'
                                    ? '[image-rendering:pixelated]'
                                    : ''
                                }`}
                              />
                            ) : (
                              <img
                                src={ent.spriteUrl}
                                alt={ent.name}
                                referrerPolicy="no-referrer"
                                className={`w-full h-full ${fitClass} ${
                                  project.textureFilter === 'nearest'
                                    ? '[image-rendering:pixelated]'
                                    : ''
                                }`}
                              />
                            )
                          ) : (
                            <div
                              style={tint ? { backgroundColor: tint } : undefined}
                              className="w-full h-full bg-[#262932]/85 border border-[#4B5563] flex items-center justify-center"
                            >
                              <ObjectTypeGlyph
                                type={ent.objectType}
                                className="w-4 h-4 text-black"
                              />
                            </div>
                          )}

                          {tint && ent.spriteUrl && (
                            <div
                              style={{ backgroundColor: tint }}
                              className="absolute inset-0 mix-blend-multiply opacity-70 pointer-events-none"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              {/* Fallback layer for spawned entities whose layerId does not match any visible map layer */}
              {(() => {
                const visibleLayerIds = new Set(
                  activeMap.layers.filter((l) => l.visible).map((l) => l.id)
                );
                const unmatched = frameSnap.entities.filter(
                  (ent) => !ent.destroyed && ent.enabled && !visibleLayerIds.has(ent.layerId)
                );
                if (unmatched.length === 0) return null;
                return (
                  <div className="absolute inset-0 pointer-events-none">
                    {unmatched.map((ent) => {
                      const tint =
                        ent.tintColor && ent.tintColor.toUpperCase() !== '#FFFFFF'
                          ? ent.tintColor
                          : null;
                      return (
                        <div
                          key={ent.id}
                          style={{
                            transform: `translate3d(${ent.x}px, ${ent.y}px, 0)`,
                            width: `${ent.width}px`,
                            height: `${ent.height}px`,
                            opacity: ent.opacity / 100,
                          }}
                          className="absolute top-0 left-0 flex items-center justify-center pointer-events-none"
                        >
                          {ent.spriteUrl ? (
                            <img
                              src={ent.spriteUrl}
                              alt={ent.name}
                              referrerPolicy="no-referrer"
                              className={`w-full h-full ${
                                ent.textureFit === 'cover' ? 'object-cover' : 'object-fill'
                              } ${
                                project.textureFilter === 'nearest'
                                  ? '[image-rendering:pixelated]'
                                  : ''
                              }`}
                            />
                          ) : (
                            <div
                              style={tint ? { backgroundColor: tint } : undefined}
                              className="w-full h-full bg-[#262932]/85 border border-[#4B5563] flex items-center justify-center"
                            >
                              <ObjectTypeGlyph
                                type={ent.objectType}
                                className="w-4 h-4 text-black"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Projectiles */}
              {frameSnap.projectiles.map((p) => (
                <div
                  key={p.id}
                  style={{
                    transform: `translate3d(${p.x - p.radius}px, ${p.y - p.radius}px, 0)`,
                    width: `${p.radius * 2}px`,
                    height: `${p.radius * 2}px`,
                    backgroundColor: p.color,
                  }}
                  className="absolute top-0 left-0 rounded-full shadow-sm pointer-events-none"
                />
              ))}

              {/* Particles */}
              {frameSnap.particles.map((pt) => (
                <div
                  key={pt.id}
                  style={{
                    transform: `translate3d(${pt.x}px, ${pt.y}px, 0)`,
                    width: `${pt.size}px`,
                    height: `${pt.size}px`,
                    backgroundColor: pt.color,
                    opacity: Math.max(0, Math.min(1, pt.life / pt.maxLife)),
                  }}
                  className="absolute top-0 left-0 rounded-full pointer-events-none"
                />
              ))}

              {/* World-space toasts */}
              {frameSnap.toasts
                .filter((t) => t.x !== undefined && t.y !== undefined)
                .map((t) => (
                  <div
                    key={t.id}
                    style={{
                      transform: `translate3d(${t.x}px, ${t.y}px, 0) translateX(-50%)`,
                      color: t.color || '#FFFFFF',
                    }}
                    className="absolute top-0 left-0 px-2 py-0.5 rounded bg-[#11131A]/85 border border-white/15 text-[10px] font-bold pointer-events-none shadow"
                  >
                    {t.text}
                  </div>
                ))}
            </div>
          </div>

          {/* Screen-space Debug Toasts */}
          {frameSnap.toasts.some((t) => t.x === undefined) && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex flex-col gap-1 items-center pointer-events-none">
              {frameSnap.toasts
                .filter((t) => t.x === undefined)
                .slice(-4)
                .map((t) => (
                  <div
                    key={t.id}
                    className="px-3 py-1 rounded-full bg-[#171A23]/95 border border-[#A8C7FA]/40 text-xs text-[#E4E6F0] shadow-lg"
                  >
                    {t.text}
                  </div>
                ))}
            </div>
          )}

          {/* Debug Snapshot Card (only shown when triggered by debug-snapshot block) */}
          {frameSnap.debugSnapshot && (
            <div className="absolute top-3 right-3 z-30 w-56 bg-[#171A23]/95 border border-white/15 rounded-2xl p-2.5 text-[11px] text-[#E4E6F0] shadow-xl">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-semibold text-[#A8C7FA]">Snapshot</span>
                <button
                  type="button"
                  onClick={() => {
                    if (worldRef.current) worldRef.current.debugSnapshot = null;
                    setFrameSnap((prev) => ({ ...prev, debugSnapshot: null }));
                  }}
                  className="text-[#9CA4BA] hover:text-white cursor-pointer"
                  aria-label="Close snapshot"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-0.5 text-[#9CA4BA] font-mono text-[10px]">
                <div>Time: {frameSnap.debugSnapshot.time}s · Score: {frameSnap.debugSnapshot.score}</div>
                {frameSnap.debugSnapshot.playerX !== undefined && (
                  <div>
                    Player: {frameSnap.debugSnapshot.playerX}, {frameSnap.debugSnapshot.playerY}
                  </div>
                )}
                <div>Objects: {frameSnap.debugSnapshot.entityCount}</div>
                {(frameSnap.debugSnapshot.vars ?? []).map((item) => (
                  <div key={item.name} className="truncate">
                    {item.name}: {item.value}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Fallback Interaction Prompt Pill when UI layout has no custom interact-button */}
          {nearbyInteractPrompt && !hasCustomInteractUi && (
            <button
              type="button"
              onClick={handleInteractTrigger}
              className="m3-motion m3-press absolute bottom-20 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-[#171A23]/95 border border-[#34D399]/60 text-xs font-medium text-[#E4E6F0] shadow-lg hover:bg-[#244075] cursor-pointer"
            >
              [E] {nearbyInteractPrompt.label} · {nearbyInteractPrompt.entityName}
            </button>
          )}

          {/* Game UI / Touch Controls Overlay (interact-button also renders whenever player is near an interaction entity) */}
          {(shouldShowHud || (nearbyInteractPrompt && hasCustomInteractUi)) &&
            activeUiLayout &&
            activeUiLayout.elements.length > 0 && (
              <div className="absolute inset-0 pointer-events-none z-20">
                {activeUiLayout.elements.map((el) => {
                  const ov = frameSnap.uiElementOverrides[el.id];
                  if (ov?.enabled === false || ov?.visible === false) return null;
                  if (el.type === 'interact-button' && !nearbyInteractPrompt) return null;
                  const isTouchControlEl =
                    el.type === 'joystick' ||
                    el.type === 'move-button' ||
                    el.type === 'jump-button';
                  if (el.type !== 'interact-button') {
                    if (isTouchControlEl && !showTouchControls && ov?.visible !== true) {
                      return null;
                    }
                    if (!isTouchControlEl && !showCustomUi && ov?.visible !== true) {
                      return null;
                    }
                  }

                const sprite = el.spriteAssetId ? imagesById.get(el.spriteAssetId) : undefined;
                const dir = el.direction ?? 'right';
                const isVerticalMove = dir === 'up' || dir === 'down';
                const isMoveButtonActive =
                  hasPlayer && (!isVerticalMove || hasTopDownPlayer);
                const isDimmed =
                  (el.type === 'jump-button' && !hasPlatformerPlayer) ||
                  (el.type === 'joystick' && joystickMode === 'disabled') ||
                  (el.type === 'move-button' && !isMoveButtonActive);

                const rawW = ov?.width ?? el.width;
                const rawH = ov?.height ?? el.height;
                const scaledW = Math.round(rawW * uiScale);
                const scaledH = Math.round(rawH * uiScale);
                const minDim = Math.min(scaledW, scaledH);
                const isWideJump = scaledW > scaledH * 1.45;
                const autoTextSize = Math.max(8, Math.min(64, Math.round(scaledH * 0.54)));
                const resolvedTextSize =
                  typeof el.fontSize === 'number'
                    ? Math.max(8, Math.round(el.fontSize * uiScale))
                    : autoTextSize;
                const autoBtnFont = Math.max(9, Math.min(28, Math.round(minDim * 0.34)));
                const autoBtnRadius = Math.min(14, Math.max(4, Math.round(minDim * 0.18)));
                const moveIconSize = Math.max(12, Math.round(minDim * 0.46));
                const jumpIconSize = Math.max(10, Math.round(minDim * 0.36));
                const jumpLabelSize = Math.max(8, Math.min(22, Math.round(minDim * 0.22)));

                const baseOpacity =
                  ov?.opacity !== undefined ? ov.opacity / 100 : el.opacity;
                const displayLabel =
                  frameSnap.uiDynamicText[el.id] ?? el.label ?? el.name;

                const style: React.CSSProperties = {
                  left: `${ov?.x ?? el.x}%`,
                  top: `${ov?.y ?? el.y}%`,
                  width: `${scaledW}px`,
                  height: `${scaledH}px`,
                  opacity: isDimmed ? baseOpacity * 0.35 : baseOpacity,
                  transform: 'translate(-50%, -50%)',
                };

                if (el.type === 'button') {
                  const pressed = Boolean(activeButtons[el.id]);
                  return (
                    <button
                      key={el.id}
                      type="button"
                      style={{
                        ...style,
                        borderRadius: sprite ? '4px' : `${autoBtnRadius}px`,
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setActiveButtons((prev) => ({ ...prev, [el.id]: true }));
                        pendingTriggerQueueRef.current.push({
                          ownerContext: 'ui',
                          ownerId: el.id,
                          trigger: 'on-touch-down',
                        });
                      }}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                        pendingTriggerQueueRef.current.push({
                          ownerContext: 'ui',
                          ownerId: el.id,
                          trigger: 'on-touch-up',
                        });
                      }}
                      onPointerCancel={() => {
                        setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                      }}
                      aria-label={displayLabel}
                      className={`absolute pointer-events-auto touch-none flex items-center justify-center overflow-hidden transition-transform cursor-pointer ${
                        pressed ? 'scale-95 brightness-110' : ''
                      }`}
                    >
                      {sprite ? (
                        <img
                          src={sprite.dataUrl}
                          alt={el.name}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-fill pointer-events-none ${
                            project.textureFilter === 'nearest'
                              ? '[image-rendering:pixelated]'
                              : ''
                          }`}
                        />
                      ) : (
                        <div
                          style={{
                            backgroundColor: ov?.color || el.backgroundColor || '#2563EB',
                            borderRadius: `${autoBtnRadius}px`,
                          }}
                          className={`w-full h-full border-2 flex items-center justify-center px-2 ${
                            pressed ? 'border-white' : 'border-white/60'
                          }`}
                        >
                          <span
                            style={{ fontSize: `${autoBtnFont}px` }}
                            className="font-semibold tracking-wide text-white truncate leading-none"
                          >
                            {displayLabel}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                }

                if (el.type === 'text') {
                  return (
                    <div
                      key={el.id}
                      style={{
                        ...style,
                        backgroundColor: ov?.color || el.backgroundColor || 'transparent',
                        justifyContent:
                          el.textAlign === 'left'
                            ? 'flex-start'
                            : el.textAlign === 'right'
                            ? 'flex-end'
                            : 'center',
                      }}
                      className="absolute pointer-events-none rounded-[4px] flex items-center px-1.5 overflow-hidden"
                    >
                      <span
                        style={{
                          fontSize: `${resolvedTextSize}px`,
                          color: el.textColor || '#FFFFFF',
                          textAlign: el.textAlign || 'center',
                        }}
                        className="font-semibold leading-tight break-words w-full"
                      >
                        {frameSnap.uiDynamicText[el.id] ?? el.label ?? ''}
                      </span>
                    </div>
                  );
                }

                if (el.type === 'decoration') {
                  const isTouchable =
                    Boolean(el.detectTouch) ||
                    Boolean(
                      el.scripts?.some(
                        (s) =>
                          s.enabled &&
                          s.events.some(
                            (ev) =>
                              !ev.detached &&
                              (ev.trigger === 'on-touch-down' || ev.trigger === 'on-touch-up')
                          )
                      )
                    );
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
                              pendingTriggerQueueRef.current.push({
                                ownerContext: 'ui',
                                ownerId: el.id,
                                trigger: 'on-touch-down',
                              });
                            }
                          : undefined
                      }
                      onPointerUp={
                        isTouchable
                          ? (e) => {
                              e.stopPropagation();
                              setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                              pendingTriggerQueueRef.current.push({
                                ownerContext: 'ui',
                                ownerId: el.id,
                                trigger: 'on-touch-up',
                              });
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
                          className={`w-full h-full object-fill pointer-events-none ${
                            project.textureFilter === 'nearest'
                              ? '[image-rendering:pixelated]'
                              : ''
                          }`}
                        />
                      ) : (
                        <div
                          style={{
                            backgroundColor: ov?.color || el.backgroundColor || '#1E2028',
                          }}
                          className={`w-full h-full border rounded-[4px] flex items-center justify-center px-2 ${
                            touched
                              ? 'border-white'
                              : isTouchable
                              ? 'border-[#60A5FA]/70'
                              : 'border-[#4B5563]'
                          }`}
                        >
                          <span
                            style={{
                              fontSize: `${Math.max(9, Math.min(24, Math.round(minDim * 0.3)))}px`,
                            }}
                            className="font-medium text-[#E5E7EB] truncate"
                          >
                            {displayLabel}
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
                      style={{ ...style, borderRadius: `${autoBtnRadius}px` }}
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
                      className={`absolute pointer-events-auto touch-none border-2 flex items-center justify-center text-white transition-transform ${
                        !isMoveButtonActive
                          ? 'bg-[#1E2129]/60 border-white/25 cursor-not-allowed'
                          : pressed
                          ? 'bg-white/35 border-white scale-95 cursor-pointer'
                          : 'bg-[#1E2129]/80 border-white/45 cursor-pointer'
                      }`}
                    >
                      <span
                        style={{ width: `${moveIconSize}px`, height: `${moveIconSize}px` }}
                        className="flex items-center justify-center"
                      >
                        <MoveIcon direction={dir} className="w-full h-full" />
                      </span>
                    </button>
                  );
                }

                if (el.type === 'interact-button') {
                  const interactPressed = Boolean(activeButtons[el.id]);
                  return (
                    <button
                      key={el.id}
                      type="button"
                      style={style}
                      title={`${el.label || nearbyInteractPrompt?.label || 'Interact'} (E)`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        setActiveButtons((prev) => ({ ...prev, [el.id]: true }));
                        handleInteractTrigger();
                      }}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                      }}
                      onPointerCancel={() => {
                        setActiveButtons((prev) => ({ ...prev, [el.id]: false }));
                      }}
                      aria-label={displayLabel || 'Interact'}
                      className={`absolute pointer-events-auto touch-none rounded-full border-2 flex items-center justify-center text-white transition-transform px-2 shadow-xl cursor-pointer ${
                        isWideJump ? 'flex-row gap-1.5' : 'flex-col gap-0.5'
                      } ${
                        interactPressed
                          ? 'bg-[#34D399]/35 border-white scale-95'
                          : 'bg-[#171A23]/92 border-[#34D399]/80 hover:bg-[#1E293B]'
                      }`}
                    >
                      <Hand
                        style={{ width: `${jumpIconSize}px`, height: `${jumpIconSize}px` }}
                        className="shrink-0 text-[#34D399]"
                      />
                      <span
                        style={{ fontSize: `${jumpLabelSize}px` }}
                        className="font-semibold leading-none truncate"
                      >
                        {displayLabel || nearbyInteractPrompt?.label || 'INTERACT'}
                      </span>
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
                    className={`absolute pointer-events-auto touch-none rounded-full border-2 flex items-center justify-center text-white transition-transform px-2 ${
                      isWideJump ? 'flex-row gap-1.5' : 'flex-col gap-0.5'
                    } ${
                      !hasPlatformerPlayer
                        ? 'bg-[#1E2129]/60 border-white/25 cursor-not-allowed'
                        : jumpPressed
                        ? 'bg-white/35 border-white scale-95 cursor-pointer'
                        : 'bg-[#1E2129]/85 border-white/50 cursor-pointer'
                    }`}
                  >
                    <ArrowUp
                      style={{ width: `${jumpIconSize}px`, height: `${jumpIconSize}px` }}
                      className="shrink-0"
                    />
                    <span
                      style={{ fontSize: `${jumpLabelSize}px` }}
                      className="font-semibold leading-none truncate"
                    >
                      {el.label || 'JUMP'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
