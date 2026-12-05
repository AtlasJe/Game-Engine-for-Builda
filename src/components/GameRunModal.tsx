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
import type { CharacterConfig, ObjectAssetType, UniversalAsset } from '../types/asset';
import type { GameProject, GameUiElement, UiMoveDirection } from '../types/project';
import { normalizeCharacterConfig, resolvePlacementProps } from '../utils/objects';
import { ObjectTypeGlyph } from './ObjectAssetModal';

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
  spriteUrl?: string;
  objectType: ObjectAssetType;
  config: CharacterConfig;
  patrolDir: 1 | -1;
  wanderTimer: number;
  wanderVx: number;
  wanderVy: number;
}

interface SolidRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function overlaps(a: SolidRect, b: SolidRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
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
  const [stageSize, setStageSize] = useState({ width: 800, height: 500 });

  const stageWrapRef = useRef<HTMLDivElement>(null);
  const actorsRef = useRef<RuntimeActor[]>([]);
  const solidsRef = useRef<SolidRect[]>([]);
  const pcKeysRef = useRef<Set<string>>(new Set());
  const activeMoveDirsRef = useRef<Map<string, UiMoveDirection>>(new Map());
  const activeJumpBtnsRef = useRef<Set<string>>(new Set());
  const joystickVectorsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const joystickTouchRef = useRef<Map<string, { pointerId: number; radius: number }>>(
    new Map()
  );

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
      objectType: ObjectAssetType;
    }[] = [];

    for (const layer of activeMap.layers) {
      if (!layer.visible) continue;
      for (const pl of activeMap.placements) {
        if (pl.layerId !== layer.id) continue;
        const resolved = resolvePlacementProps(pl, objectsById, universalAssets);
        if (resolved.objectType === 'character') continue;
        items.push({
          id: pl.id,
          name: resolved.name,
          x: pl.x,
          y: pl.y,
          width: pl.width,
          height: pl.height,
          opacity: layer.opacity,
          spriteUrl: resolved.sprite?.dataUrl,
          objectType: resolved.objectType,
        });
      }
    }
    return items;
  }, [activeMap, objectsById, universalAssets]);

  const resetActors = useCallback(() => {
    if (!activeMap) return;
    const actors: RuntimeActor[] = [];
    const solids: SolidRect[] = [];

    for (const layer of activeMap.layers) {
      if (!layer.visible) continue;
      for (const pl of activeMap.placements) {
        if (pl.layerId !== layer.id) continue;
        const resolved = resolvePlacementProps(pl, objectsById, universalAssets);
        if (resolved.objectType === 'block') {
          solids.push({
            x: pl.x,
            y: pl.y,
            width: pl.width,
            height: pl.height,
          });
        } else if (resolved.objectType === 'character') {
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
            spriteUrl: resolved.sprite?.dataUrl,
            objectType: resolved.objectType,
            config: normalizeCharacterConfig(resolved.characterConfig),
            patrolDir: 1,
            wanderTimer: 0,
            wanderVx: 0,
            wanderVy: 0,
          });
        }
      }
    }

    actorsRef.current = actors;
    solidsRef.current = solids;
    setRenderActors(actors.map((a) => ({ ...a })));
  }, [activeMap, objectsById, universalAssets]);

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
        const speed = actor.config.moveSpeed || 160;
        if (actor.config.controlMode === 'player') {
          if (actor.config.perspective === 'platformer') {
            actor.vx = rawInputX * speed;
            if (jumpHeld && actor.grounded) {
              actor.vy = -(actor.config.jumpForce || 320);
              actor.grounded = false;
            }
            actor.vy = Math.min(1600, actor.vy + (actor.config.gravity ?? 900) * dt);

            actor.x += actor.vx * dt;
            for (const solid of solids) {
              if (overlaps(actor, solid)) {
                if (actor.vx > 0) actor.x = solid.x - actor.width;
                else if (actor.vx < 0) actor.x = solid.x + solid.width;
              }
            }
            actor.x = Math.max(0, Math.min(boardWidth - actor.width, actor.x));

            actor.y += actor.vy * dt;
            actor.grounded = false;
            for (const solid of solids) {
              if (overlaps(actor, solid)) {
                if (actor.vy > 0) {
                  actor.y = solid.y - actor.height;
                  actor.vy = 0;
                  actor.grounded = true;
                } else if (actor.vy < 0) {
                  actor.y = solid.y + solid.height;
                  actor.vy = 0;
                }
              }
            }
            if (actor.y >= boardHeight - actor.height) {
              actor.y = boardHeight - actor.height;
              actor.vy = 0;
              actor.grounded = true;
            }
            if (actor.y < 0) {
              actor.y = 0;
              if (actor.vy < 0) actor.vy = 0;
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
            actor.x += dx * speed * dt;
            for (const solid of solids) {
              if (overlaps(actor, solid)) {
                if (dx > 0) actor.x = solid.x - actor.width;
                else if (dx < 0) actor.x = solid.x + solid.width;
              }
            }
            actor.x = Math.max(0, Math.min(boardWidth - actor.width, actor.x));

            actor.y += dy * speed * dt;
            for (const solid of solids) {
              if (overlaps(actor, solid)) {
                if (dy > 0) actor.y = solid.y - actor.height;
                else if (dy < 0) actor.y = solid.y + solid.height;
              }
            }
            actor.y = Math.max(0, Math.min(boardHeight - actor.height, actor.y));
          }
        } else {
          const pat = actor.config.movementPattern;
          if (pat === 'patrol-horizontal') {
            actor.x += actor.patrolDir * speed * 0.65 * dt;
            if (actor.x <= 0) {
              actor.x = 0;
              actor.patrolDir = 1;
            } else if (actor.x >= boardWidth - actor.width) {
              actor.x = boardWidth - actor.width;
              actor.patrolDir = -1;
            } else {
              for (const solid of solids) {
                if (overlaps(actor, solid)) {
                  actor.patrolDir = actor.patrolDir === 1 ? -1 : 1;
                  actor.x += actor.patrolDir * 2;
                  break;
                }
              }
            }
          } else if (pat === 'patrol-vertical') {
            actor.y += actor.patrolDir * speed * 0.65 * dt;
            if (actor.y <= 0) {
              actor.y = 0;
              actor.patrolDir = 1;
            } else if (actor.y >= boardHeight - actor.height) {
              actor.y = boardHeight - actor.height;
              actor.patrolDir = -1;
            } else {
              for (const solid of solids) {
                if (overlaps(actor, solid)) {
                  actor.patrolDir = actor.patrolDir === 1 ? -1 : 1;
                  actor.y += actor.patrolDir * 2;
                  break;
                }
              }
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
            actor.x = Math.max(0, Math.min(boardWidth - actor.width, actor.x + actor.wanderVx * dt));
            actor.y = Math.max(0, Math.min(boardHeight - actor.height, actor.y + actor.wanderVy * dt));
          } else if (pat === 'follow-player' && firstPlayer && firstPlayer.id !== actor.id) {
            const dx = firstPlayer.x - actor.x;
            const dy =
              actor.config.perspective === 'platformer' ? 0 : firstPlayer.y - actor.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 4) {
              actor.x = Math.max(
                0,
                Math.min(boardWidth - actor.width, actor.x + (dx / dist) * speed * 0.55 * dt)
              );
              actor.y = Math.max(
                0,
                Math.min(boardHeight - actor.height, actor.y + (dy / dist) * speed * 0.55 * dt)
              );
            }
          }
          if (actor.config.perspective === 'platformer' && pat !== 'patrol-vertical') {
            actor.vy = Math.min(1600, actor.vy + (actor.config.gravity ?? 900) * dt);
            actor.y += actor.vy * dt;
            for (const solid of solids) {
              if (overlaps(actor, solid) && actor.vy > 0) {
                actor.y = solid.y - actor.height;
                actor.vy = 0;
              }
            }
            if (actor.y >= boardHeight - actor.height) {
              actor.y = boardHeight - actor.height;
              actor.vy = 0;
            }
          }
        }
      }

      setRenderActors(actors.map((a) => ({ ...a })));
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, activeMap, project.pcControls]);

  if (!isOpen || !activeMap) return null;

  const boardWidth = (activeMap.gridCols || 20) * (activeMap.gridSize || 32);
  const boardHeight = (activeMap.gridRows || 15) * (activeMap.gridSize || 32);
  const cameraZoom =
    typeof activeMap.cameraZoom === 'number' && Number.isFinite(activeMap.cameraZoom)
      ? Math.max(0.5, Math.min(2.5, activeMap.cameraZoom))
      : 1.0;

  const baseScale = Math.max(
    0.2,
    Math.min(
      (stageSize.width - 24) / Math.max(1, boardWidth),
      (stageSize.height - 24) / Math.max(1, boardHeight)
    )
  );
  const scale = baseScale * cameraZoom;

  const maxViewW = Math.max(100, stageSize.width - 24);
  const maxViewH = Math.max(100, stageSize.height - 24);
  const viewW = Math.min(maxViewW, boardWidth * scale);
  const viewH = Math.min(maxViewH, boardHeight * scale);

  const targetActor =
    renderActors.find((a) => a.config.controlMode === 'player') ?? renderActors[0];
  const targetX = targetActor ? targetActor.x + targetActor.width / 2 : boardWidth / 2;
  const targetY = targetActor ? targetActor.y + targetActor.height / 2 : boardHeight / 2;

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
            title={`Camera zoom configured in map settings (${cameraZoom.toFixed(2)}x)`}
          >
            Cam: {cameraZoom.toFixed(2)}×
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
        className="flex-1 relative flex items-center justify-center overflow-hidden bg-[#050608] touch-none"
      >
        {/* Scaled Map World */}
        <div
          style={{
            width: `${viewW}px`,
            height: `${viewH}px`,
          }}
          className="relative overflow-hidden border border-[#2C303A] shadow-2xl"
        >
          <div
            style={{
              width: `${boardWidth}px`,
              height: `${boardHeight}px`,
              backgroundColor: activeMap.backgroundColor || '#0A0B0D',
              transform: `translate3d(${mapOffsetX}px, ${mapOffsetY}px, 0) scale(${scale})`,
              transformOrigin: '0 0',
            }}
            className="relative"
          >
            {staticDrawOrder.map((item) => (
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
                {item.spriteUrl ? (
                  <img
                    src={item.spriteUrl}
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
            ))}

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

              if (el.type === 'decoration') {
                return (
                  <div
                    key={el.id}
                    style={style}
                    className="absolute pointer-events-none flex items-center justify-center overflow-hidden rounded-[4px]"
                  >
                    {sprite ? (
                      <img
                        src={sprite.dataUrl}
                        alt={el.name}
                        referrerPolicy="no-referrer"
                        className={`w-full h-full object-contain ${
                          project.textureFilter === 'nearest'
                            ? '[image-rendering:pixelated]'
                            : ''
                        }`}
                      />
                    ) : (
                      <div
                        style={{ backgroundColor: el.backgroundColor || '#1E2028' }}
                        className="w-full h-full border border-[#4B5563] rounded-[4px] flex items-center justify-center px-2"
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
