import { useRef } from 'react';
import type {
  ColliderShape,
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAssetType,
} from '../types/asset';
import { normalizeCollisionBox, normalizeHitboxes } from '../utils/objects';

export type ActiveColliderTarget =
  | { kind: 'collision' }
  | { kind: 'hitbox'; id: string }
  | null;

type ResizeDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface MapColliderOverlayProps {
  objectWidth: number;
  objectHeight: number;
  objectType: ObjectAssetType;
  zoom: number;
  locked?: boolean;
  interactive: boolean;
  collisionBox: CollisionBoxConfig;
  hitboxes: HitboxConfig[];
  activeCollider: ActiveColliderTarget;
  onSelectCollider?: (target: ActiveColliderTarget) => void;
  onChangeCollisionBox?: (next: CollisionBoxConfig) => void;
  onChangeHitboxes?: (next: HitboxConfig[]) => void;
  onInteractionEnd?: () => void;
}

const HANDLES: { dir: ResizeDir; cursor: string; getPos: (s: number) => React.CSSProperties }[] = [
  { dir: 'nw', cursor: 'nwse-resize', getPos: (o) => ({ top: o, left: o }) },
  { dir: 'n', cursor: 'ns-resize', getPos: (o) => ({ top: o, left: '50%', marginLeft: o }) },
  { dir: 'ne', cursor: 'nesw-resize', getPos: (o) => ({ top: o, right: o }) },
  { dir: 'e', cursor: 'ew-resize', getPos: (o) => ({ top: '50%', marginTop: o, right: o }) },
  { dir: 'se', cursor: 'nwse-resize', getPos: (o) => ({ bottom: o, right: o }) },
  { dir: 's', cursor: 'ns-resize', getPos: (o) => ({ bottom: o, left: '50%', marginLeft: o }) },
  { dir: 'sw', cursor: 'nesw-resize', getPos: (o) => ({ bottom: o, left: o }) },
  { dir: 'w', cursor: 'ew-resize', getPos: (o) => ({ top: '50%', marginTop: o, left: o }) },
];

export function MapColliderOverlay({
  objectWidth,
  objectHeight,
  objectType,
  zoom,
  locked = false,
  interactive,
  collisionBox,
  hitboxes,
  activeCollider,
  onSelectCollider,
  onChangeCollisionBox,
  onChangeHitboxes,
  onInteractionEnd,
}: MapColliderOverlayProps) {
  const dragRef = useRef<{
    target: Exclude<ActiveColliderTarget, null>;
    mode: 'move' | 'resize';
    dir?: ResizeDir;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    shape: ColliderShape;
    didMutate: boolean;
  } | null>(null);

  const safeW = Math.max(1, objectWidth);
  const safeH = Math.max(1, objectHeight);
  const handleSize = Math.max(6, Math.min(11, 8 / zoom));
  const handleOffset = -handleSize / 2;

  const beginDrag = (
    e: React.PointerEvent<HTMLElement>,
    target: Exclude<ActiveColliderTarget, null>,
    mode: 'move' | 'resize',
    rect: { x: number; y: number; width: number; height: number; shape: ColliderShape },
    dir?: ResizeDir
  ) => {
    if (!interactive || locked || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelectCollider?.(target);
    dragRef.current = {
      target,
      mode,
      dir,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: rect.x,
      origY: rect.y,
      origW: rect.width,
      origH: rect.shape === 'circle' ? rect.width : rect.height,
      shape: rect.shape,
      didMutate: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();

    const dxPct = ((e.clientX - drag.startClientX) / (safeW * zoom)) * 100;
    const dyPct = ((e.clientY - drag.startClientY) / (safeH * zoom)) * 100;

    let nextX = drag.origX;
    let nextY = drag.origY;
    let nextW = drag.origW;
    let nextH = drag.origH;

    if (drag.mode === 'move') {
      nextX = Math.max(-50, Math.min(150, Math.round(drag.origX + dxPct)));
      nextY = Math.max(-50, Math.min(150, Math.round(drag.origY + dyPct)));
    } else if (drag.dir) {
      const dir = drag.dir;
      const origR = drag.origX + drag.origW;
      const origB = drag.origY + drag.origH;
      let left = drag.origX;
      let top = drag.origY;
      let right = origR;
      let bottom = origB;

      if (dir.includes('w')) {
        left = Math.max(-50, Math.min(origR - 5, Math.round(drag.origX + dxPct)));
      }
      if (dir.includes('e')) {
        right = Math.min(left + 200, Math.max(left + 5, Math.round(origR + dxPct)));
      }
      if (dir.includes('n')) {
        top = Math.max(-50, Math.min(origB - 5, Math.round(drag.origY + dyPct)));
      }
      if (dir.includes('s')) {
        bottom = Math.min(top + 200, Math.max(top + 5, Math.round(origB + dyPct)));
      }

      nextX = left;
      nextY = top;
      nextW = Math.max(5, Math.min(200, right - left));
      nextH = Math.max(5, Math.min(200, bottom - top));

      if (drag.shape === 'circle') {
        const size = dir === 'n' || dir === 's' ? nextH : nextW;
        if (dir.includes('w')) nextX = origR - size;
        if (dir.includes('n')) nextY = origB - size;
        nextW = size;
        nextH = size;
      }
    }

    if (
      nextX !== drag.origX ||
      nextY !== drag.origY ||
      nextW !== drag.origW ||
      nextH !== drag.origH
    ) {
      drag.didMutate = true;
    }

    if (drag.target.kind === 'collision') {
      onChangeCollisionBox?.(
        normalizeCollisionBox(
          {
            ...collisionBox,
            x: nextX,
            y: nextY,
            width: nextW,
            height: nextH,
          },
          objectType
        )
      );
    } else {
      const hbId = drag.target.id;
      onChangeHitboxes?.(
        normalizeHitboxes(
          hitboxes.map((hb) =>
            hb.id === hbId
              ? { ...hb, x: nextX, y: nextY, width: nextW, height: nextH }
              : hb
          )
        )
      );
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const mutated = drag.didMutate;
    dragRef.current = null;
    if (mutated) {
      onInteractionEnd?.();
    }
  };

  const borderPx = Math.max(1, 1.5 / zoom);

  return (
    <>
      {collisionBox.enabled && (() => {
        const isActive = interactive && activeCollider?.kind === 'collision';
        return (
          <div
            onPointerDown={(e) =>
              beginDrag(e, { kind: 'collision' }, 'move', collisionBox)
            }
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              left: `${collisionBox.x}%`,
              top: `${collisionBox.y}%`,
              width: `${collisionBox.width}%`,
              height: `${
                collisionBox.shape === 'circle' ? collisionBox.width : collisionBox.height
              }%`,
              borderWidth: `${isActive ? Math.max(1.5, 2 / zoom) : borderPx}px`,
            }}
            title={interactive ? 'Drag to move Collision Box' : undefined}
            className={`absolute ${
              collisionBox.shape === 'circle' ? 'rounded-full' : 'rounded-[1px]'
            } ${
              interactive
                ? 'pointer-events-auto cursor-move'
                : 'pointer-events-none'
            } ${
              isActive
                ? 'border-[#38BDF8] bg-[#38BDF8]/25 z-30'
                : 'border-[#38BDF8]/80 bg-[#38BDF8]/15 z-20'
            }`}
          >
            {isActive && !locked && (
              <>
                {HANDLES.map((h) => (
                  <button
                    key={h.dir}
                    type="button"
                    aria-label={`Resize collision ${h.dir}`}
                    onPointerDown={(e) =>
                      beginDrag(e, { kind: 'collision' }, 'resize', collisionBox, h.dir)
                    }
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    style={{
                      ...h.getPos(handleOffset),
                      width: `${handleSize}px`,
                      height: `${handleSize}px`,
                      cursor: h.cursor,
                    }}
                    className="pointer-events-auto absolute z-40 bg-[#38BDF8] border border-[#0B1120] rounded-[1px] shadow-sm"
                  />
                ))}
              </>
            )}
          </div>
        );
      })()}

      {hitboxes.map((hb) => {
        const isActive =
          interactive && activeCollider?.kind === 'hitbox' && activeCollider.id === hb.id;
        return (
          <div
            key={hb.id}
            onPointerDown={(e) =>
              beginDrag(e, { kind: 'hitbox', id: hb.id }, 'move', hb)
            }
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              left: `${hb.x}%`,
              top: `${hb.y}%`,
              width: `${hb.width}%`,
              height: `${hb.shape === 'circle' ? hb.width : hb.height}%`,
              borderWidth: `${isActive ? Math.max(1.5, 2 / zoom) : borderPx}px`,
            }}
            title={interactive ? `Drag hitbox: ${hb.name}` : undefined}
            className={`absolute ${
              hb.shape === 'circle' ? 'rounded-full' : 'rounded-[1px]'
            } ${
              interactive
                ? 'pointer-events-auto cursor-move'
                : 'pointer-events-none'
            } ${
              isActive
                ? 'border-[#F59E0B] bg-[#F59E0B]/25 z-30'
                : 'border-[#F59E0B]/75 bg-[#F59E0B]/12 z-20'
            }`}
          >
            {isActive && !locked && (
              <>
                {HANDLES.map((h) => (
                  <button
                    key={h.dir}
                    type="button"
                    aria-label={`Resize hitbox ${hb.name} ${h.dir}`}
                    onPointerDown={(e) =>
                      beginDrag(e, { kind: 'hitbox', id: hb.id }, 'resize', hb, h.dir)
                    }
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    style={{
                      ...h.getPos(handleOffset),
                      width: `${handleSize}px`,
                      height: `${handleSize}px`,
                      cursor: h.cursor,
                    }}
                    className="pointer-events-auto absolute z-40 bg-[#F59E0B] border border-[#1F1406] rounded-[1px] shadow-sm"
                  />
                ))}
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
