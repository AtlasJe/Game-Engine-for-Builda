import type { ObjectAssetType, UniversalAsset } from '../types/asset';
import type { GameProject, GameUiLayout } from '../types/project';
import { normalizeCharacterConfig, resolvePlacementProps } from './objects';

export const BUILDA_AGENT_SETUP_INSTRUCTION =
  'Install Builda game tools from https://ai.builda.game/agent/setup.md';

export const BUILDA_SETUP_URL = 'https://ai.builda.game/agent/setup.md';
export const BUILDA_SITE_URL = 'https://builda.game';

export type BuildaOrientation = 'responsive' | 'landscape' | 'portrait';

interface ZipInputFile {
  name: string;
  content: string | Uint8Array;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createZipBlob(files: ZipInputFile[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes =
      typeof file.content === 'string' ? encoder.encode(file.content) : file.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // Stored (no compression)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const part of centralParts) centralSize += part.length;

  const endRecord = new Uint8Array(22);
  const ev = new DataView(endRecord.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [
    ...localParts.map((u) => u.slice().buffer),
    ...centralParts.map((u) => u.slice().buffer),
    endRecord.slice().buffer,
  ];
  return new Blob(blobParts, { type: 'application/zip' });
}

export function slugifyFilename(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'forja-game';
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, 150);
}

interface SerializedPlacement {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  layerOpacity: number;
  objectType: ObjectAssetType;
  spriteUrl?: string;
  characterConfig?: ReturnType<typeof normalizeCharacterConfig>;
}

interface SerializedMap {
  id: string;
  name: string;
  isStart: boolean;
  backgroundColor: string;
  width: number;
  height: number;
  cameraZoom?: number;
  items: SerializedPlacement[];
}

export interface SerializedRuntimePayload {
  title: string;
  description: string;
  version: string;
  orientation: BuildaOrientation;
  textureFilter: GameProject['textureFilter'];
  pcControls: GameProject['pcControls'];
  mobileControls: GameProject['mobileControls'];
  activeUiLayoutId: string;
  uiLayouts: GameUiLayout[];
  uiSprites: Record<string, string>;
  maps: SerializedMap[];
}

export function serializeProjectForRuntime(
  project: GameProject,
  universalAssets: UniversalAsset[],
  orientation: BuildaOrientation = 'responsive'
): SerializedRuntimePayload {
  const objectsById = new Map<string, UniversalAsset>();
  const imagesById = new Map<string, UniversalAsset>();
  for (const asset of universalAssets) {
    if (asset.kind === 'object') objectsById.set(asset.id, asset);
    if (asset.kind === 'image') imagesById.set(asset.id, asset);
  }

  const uiSprites: Record<string, string> = {};
  for (const layout of project.uiLayouts) {
    for (const el of layout.elements) {
      if (el.spriteAssetId) {
        const img = imagesById.get(el.spriteAssetId);
        if (img?.dataUrl) {
          uiSprites[el.spriteAssetId] = img.dataUrl;
        }
      }
    }
  }

  const maps: SerializedMap[] = project.maps.map((map) => {
    const width = (map.gridCols || 20) * (map.gridSize || 32);
    const height = (map.gridRows || 15) * (map.gridSize || 32);
    const items: SerializedPlacement[] = [];

    for (const layer of map.layers) {
      if (!layer.visible) continue;
      for (const pl of map.placements) {
        if (pl.layerId !== layer.id) continue;
        const resolved = resolvePlacementProps(pl, objectsById, universalAssets);
        items.push({
          id: pl.id,
          name: resolved.name,
          x: pl.x,
          y: pl.y,
          width: pl.width,
          height: pl.height,
          layerOpacity: layer.opacity,
          objectType: resolved.objectType,
          spriteUrl: resolved.sprite?.dataUrl,
          characterConfig:
            resolved.objectType === 'character'
              ? normalizeCharacterConfig(resolved.characterConfig)
              : undefined,
        });
      }
    }

    return {
      id: map.id,
      name: map.name,
      isStart: map.isStart,
      backgroundColor: map.backgroundColor || '#0A0B0D',
      width,
      height,
      cameraZoom:
        typeof map.cameraZoom === 'number' && Number.isFinite(map.cameraZoom)
          ? Math.max(0.5, Math.min(2.5, map.cameraZoom))
          : 1.0,
      items,
    };
  });

  return {
    title: project.name,
    description: project.description || '',
    version: '1.0.0',
    orientation,
    textureFilter: project.textureFilter,
    pcControls: project.pcControls,
    mobileControls: project.mobileControls,
    activeUiLayoutId: project.activeUiLayoutId,
    uiLayouts: project.uiLayouts,
    uiSprites,
    maps,
  };
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeInlineJson(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function generateStandaloneHtml(
  project: GameProject,
  universalAssets: UniversalAsset[],
  orientation: BuildaOrientation = 'responsive'
): string {
  const payload = serializeProjectForRuntime(project, universalAssets, orientation);
  const safeTitle = escapeHtmlText(project.name);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #08090B;
      color: #F3F4F6;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    #app {
      position: relative;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      touch-action: none;
    }
    #world-wrap {
      position: relative;
      overflow: hidden;
      border: 1px solid #2C303A;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
    }
    #world {
      position: relative;
      transform-origin: 0 0;
    }
    .entity {
      position: absolute;
      top: 0;
      left: 0;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .entity img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }
    .pixelated {
      image-rendering: pixelated;
    }
    .fallback-box {
      width: 100%;
      height: 100%;
      background: rgba(42, 46, 56, 0.88);
      border: 1px solid #4B5563;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      color: #E5E7EB;
      overflow: hidden;
    }
    #hud {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 20;
    }
    .ui-el {
      position: absolute;
      transform: translate(-50%, -50%);
      touch-action: none;
    }
    .ui-joystick {
      pointer-events: auto;
      border-radius: 9999px;
      background: rgba(255, 255, 255, 0.1);
      border: 2px solid rgba(255, 255, 255, 0.4);
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .ui-joystick-knob {
      width: 42%;
      height: 42%;
      border-radius: 9999px;
      background: rgba(255, 255, 255, 0.82);
      border: 1px solid #FFFFFF;
      pointer-events: none;
    }
    .ui-move-btn {
      pointer-events: auto;
      border-radius: 6px;
      border: 2px solid rgba(255, 255, 255, 0.45);
      background: rgba(30, 33, 41, 0.82);
      color: #FFFFFF;
      font-weight: 700;
      font-size: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .ui-jump-btn {
      pointer-events: auto;
      border-radius: 9999px;
      border: 2px solid rgba(255, 255, 255, 0.5);
      background: rgba(30, 33, 41, 0.85);
      color: #FFFFFF;
      font-weight: 700;
      font-size: 11px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .ui-btn-active {
      background: rgba(255, 255, 255, 0.35) !important;
      border-color: #FFFFFF !important;
    }
  </style>
</head>
<body>
  <div id="app">
    <div id="world-wrap"><div id="world"></div></div>
    <div id="hud"></div>
  </div>

  <script>
    (function () {
      var GAME = ${safeInlineJson(payload)};
      var appEl = document.getElementById('app');
      var wrapEl = document.getElementById('world-wrap');
      var worldEl = document.getElementById('world');
      var hudEl = document.getElementById('hud');

      var activeMap = GAME.maps.find(function (m) { return m.isStart; }) || GAME.maps[0];
      if (!activeMap) return;

      var solids = [];
      var actors = [];
      var keys = new Set();
      var moveDirs = new Map();
      var jumpBtns = new Set();
      var joyVecs = new Map();
      var activeLayoutId = GAME.activeUiLayoutId;

      function overlaps(a, b) {
        return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
      }

      function initMap(map) {
        worldEl.innerHTML = '';
        worldEl.style.width = map.width + 'px';
        worldEl.style.height = map.height + 'px';
        worldEl.style.backgroundColor = map.backgroundColor || '#0A0B0D';
        solids = [];
        actors = [];

        map.items.forEach(function (item) {
          var div = document.createElement('div');
          div.className = 'entity';
          div.style.width = item.width + 'px';
          div.style.height = item.height + 'px';
          div.style.opacity = String(item.layerOpacity);
          div.style.transform = 'translate3d(' + item.x + 'px,' + item.y + 'px,0)';

          if (item.spriteUrl) {
            var img = document.createElement('img');
            img.src = item.spriteUrl;
            img.alt = item.name || '';
            if (GAME.textureFilter === 'nearest') img.className = 'pixelated';
            div.appendChild(img);
          } else {
            var box = document.createElement('div');
            box.className = 'fallback-box';
            box.textContent = (item.name || '').slice(0, 4);
            div.appendChild(box);
          }

          worldEl.appendChild(div);

          if (item.objectType === 'block') {
            solids.push({ x: item.x, y: item.y, width: item.width, height: item.height });
          } else if (item.objectType === 'character') {
            actors.push({
              id: item.id,
              el: div,
              x: item.x,
              y: item.y,
              width: item.width,
              height: item.height,
              vx: 0,
              vy: 0,
              grounded: false,
              patrolDir: 1,
              wanderTimer: 0,
              wanderVx: 0,
              wanderVy: 0,
              config: item.characterConfig || {
                perspective: 'platformer',
                controlMode: 'player',
                movementPattern: 'idle',
                moveSpeed: 160,
                jumpForce: 320,
                gravity: 900,
                directions: '8-way'
              }
            });
          }
        });
      }

      var currentScale = 1;
      var viewW = 800;
      var viewH = 600;

      function updateCamera() {
        var primaryPlayer = actors.find(function (a) { return a.config.controlMode === 'player'; }) || actors[0];
        var targetX = primaryPlayer ? primaryPlayer.x + primaryPlayer.width / 2 : activeMap.width / 2;
        var targetY = primaryPlayer ? primaryPlayer.y + primaryPlayer.height / 2 : activeMap.height / 2;
        var targetScreenX = targetX * currentScale;
        var targetScreenY = targetY * currentScale;
        var mapOffsetX = viewW / 2 - targetScreenX;
        var mapOffsetY = viewH / 2 - targetScreenY;
        if (activeMap.width * currentScale > viewW) {
          mapOffsetX = Math.max(viewW - activeMap.width * currentScale, Math.min(0, mapOffsetX));
        } else {
          mapOffsetX = (viewW - activeMap.width * currentScale) / 2;
        }
        if (activeMap.height * currentScale > viewH) {
          mapOffsetY = Math.max(viewH - activeMap.height * currentScale, Math.min(0, mapOffsetY));
        } else {
          mapOffsetY = (viewH - activeMap.height * currentScale) / 2;
        }
        worldEl.style.transform = 'translate3d(' + Math.round(mapOffsetX) + 'px,' + Math.round(mapOffsetY) + 'px,0) scale(' + currentScale + ')';
      }

      function layoutStage() {
        var w = appEl.clientWidth || window.innerWidth;
        var h = appEl.clientHeight || window.innerHeight;
        var zoom = typeof activeMap.cameraZoom === 'number' && activeMap.cameraZoom > 0 ? activeMap.cameraZoom : 1.0;
        var baseScale = Math.max(0.2, Math.min((w - 16) / Math.max(1, activeMap.width), (h - 16) / Math.max(1, activeMap.height)));
        currentScale = baseScale * zoom;
        viewW = Math.min(Math.max(100, w - 16), activeMap.width * currentScale);
        viewH = Math.min(Math.max(100, h - 16), activeMap.height * currentScale);
        wrapEl.style.width = Math.round(viewW) + 'px';
        wrapEl.style.height = Math.round(viewH) + 'px';
        updateCamera();
        renderHud();
      }

      function renderHud() {
        hudEl.innerHTML = '';
        var isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
        var vis = GAME.mobileControls && GAME.mobileControls.uiVisibility;
        if (vis === 'hidden' || (vis === 'touch-only' && !isTouch)) return;

        var layout = (GAME.uiLayouts || []).find(function (l) { return l.id === activeLayoutId; }) || (GAME.uiLayouts && GAME.uiLayouts[0]);
        if (!layout || !layout.elements) return;

        var players = actors.filter(function (a) { return a.config.controlMode === 'player'; });
        var hasPlayer = players.length > 0;
        var hasPlatformer = players.some(function (a) { return a.config.perspective === 'platformer'; });
        var hasTopDown = players.some(function (a) { return a.config.perspective === 'top-down'; });
        var joyMode = !hasPlayer ? 'disabled' : (hasPlatformer && !hasTopDown) ? 'horizontal' : (!hasPlatformer && players.every(function (a) { return a.config.directions === '4-way'; })) ? '4-way' : '8-way';

        var stageW = appEl.clientWidth || window.innerWidth;
        var stageH = appEl.clientHeight || window.innerHeight;
        var uiScale = Math.max(0.65, Math.min(1, Math.min(stageW / 520, stageH / 360)));

        layout.elements.forEach(function (el) {
          var node = document.createElement(el.type === 'move-button' || el.type === 'jump-button' ? 'button' : 'div');
          node.className = 'ui-el';
          node.style.left = el.x + '%';
          node.style.top = el.y + '%';
          node.style.width = Math.round(el.width * uiScale) + 'px';
          node.style.height = Math.round(el.height * uiScale) + 'px';

          if (el.type === 'decoration') {
            node.style.opacity = String(el.opacity);
            var src = el.spriteAssetId && GAME.uiSprites && GAME.uiSprites[el.spriteAssetId];
            if (src) {
              var img = document.createElement('img');
              img.src = src;
              img.style.width = '100%';
              img.style.height = '100%';
              img.style.objectFit = 'contain';
              if (GAME.textureFilter === 'nearest') img.className = 'pixelated';
              node.appendChild(img);
            } else {
              node.style.background = el.backgroundColor || '#1E2028';
              node.style.border = '1px solid #4B5563';
              node.style.borderRadius = '4px';
              node.style.display = 'flex';
              node.style.alignItems = 'center';
              node.style.justifyContent = 'center';
              node.style.fontSize = '12px';
              node.textContent = el.label || el.name || '';
            }
            hudEl.appendChild(node);
            return;
          }

          if (el.type === 'joystick') {
            node.className += ' ui-joystick';
            node.style.opacity = String(joyMode === 'disabled' ? el.opacity * 0.35 : el.opacity);
            var knob = document.createElement('div');
            knob.className = 'ui-joystick-knob';
            node.appendChild(knob);

            var pointerId = null;
            var radius = el.width * uiScale * 0.34;
            function updateJoy(ev) {
              var r = node.getBoundingClientRect();
              var dx = ev.clientX - (r.left + r.width / 2);
              var dy = ev.clientY - (r.top + r.height / 2);
              if (joyMode === 'horizontal') dy = 0;
              else if (joyMode === '4-way') { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
              var d = Math.hypot(dx, dy);
              if (d > radius && d > 0) { dx = (dx / d) * radius; dy = (dy / d) * radius; }
              joyVecs.set(el.id, { x: radius > 0 ? dx / radius : 0, y: radius > 0 ? dy / radius : 0 });
              knob.style.transform = 'translate3d(' + dx + 'px,' + dy + 'px,0)';
            }
            node.addEventListener('pointerdown', function (ev) {
              ev.stopPropagation();
              if (joyMode === 'disabled') return;
              pointerId = ev.pointerId;
              node.setPointerCapture(ev.pointerId);
              updateJoy(ev);
            });
            node.addEventListener('pointermove', function (ev) {
              if (pointerId !== ev.pointerId) return;
              updateJoy(ev);
            });
            function endJoy(ev) {
              if (pointerId !== ev.pointerId) return;
              pointerId = null;
              joyVecs.delete(el.id);
              knob.style.transform = 'translate3d(0,0,0)';
            }
            node.addEventListener('pointerup', endJoy);
            node.addEventListener('pointercancel', endJoy);
            hudEl.appendChild(node);
            return;
          }

          if (el.type === 'move-button') {
            var dir = el.direction || 'right';
            var isVert = dir === 'up' || dir === 'down';
            var active = hasPlayer && (!isVert || hasTopDown);
            node.className += ' ui-move-btn';
            node.style.opacity = String(active ? el.opacity : el.opacity * 0.35);
            node.textContent = dir === 'left' ? '←' : dir === 'right' ? '→' : dir === 'up' ? '↑' : '↓';
            node.addEventListener('pointerdown', function (ev) {
              ev.stopPropagation();
              if (!active) return;
              node.setPointerCapture(ev.pointerId);
              moveDirs.set(el.id, dir);
              node.classList.add('ui-btn-active');
            });
            function releaseMove(ev) {
              ev.stopPropagation();
              moveDirs.delete(el.id);
              node.classList.remove('ui-btn-active');
            }
            node.addEventListener('pointerup', releaseMove);
            node.addEventListener('pointercancel', releaseMove);
            hudEl.appendChild(node);
            return;
          }

          node.className += ' ui-jump-btn';
          node.style.opacity = String(hasPlatformer ? el.opacity : el.opacity * 0.35);
          node.textContent = el.label || 'JUMP';
          node.addEventListener('pointerdown', function (ev) {
            ev.stopPropagation();
            if (!hasPlatformer) return;
            node.setPointerCapture(ev.pointerId);
            jumpBtns.add(el.id);
            node.classList.add('ui-btn-active');
          });
          function releaseJump(ev) {
            ev.stopPropagation();
            jumpBtns.delete(el.id);
            node.classList.remove('ui-btn-active');
          }
          node.addEventListener('pointerup', releaseJump);
          node.addEventListener('pointercancel', releaseJump);
          hudEl.appendChild(node);
        });
      }

      window.addEventListener('keydown', function (e) { keys.add(e.code); });
      window.addEventListener('keyup', function (e) { keys.delete(e.code); });
      window.addEventListener('blur', function () { keys.clear(); });
      window.addEventListener('resize', layoutStage);

      initMap(activeMap);
      layoutStage();

      var lastTime = performance.now();
      function tick(now) {
        var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        var pc = GAME.pcControls || { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', jump: 'Space', alsoUseArrowKeys: true };

        var btnL = false, btnR = false, btnU = false, btnD = false;
        moveDirs.forEach(function (d) {
          if (d === 'left') btnL = true;
          if (d === 'right') btnR = true;
          if (d === 'up') btnU = true;
          if (d === 'down') btnD = true;
        });

        var kL = keys.has(pc.left) || (pc.alsoUseArrowKeys && keys.has('ArrowLeft')) || btnL;
        var kR = keys.has(pc.right) || (pc.alsoUseArrowKeys && keys.has('ArrowRight')) || btnR;
        var kU = keys.has(pc.up) || (pc.alsoUseArrowKeys && keys.has('ArrowUp')) || btnU;
        var kD = keys.has(pc.down) || (pc.alsoUseArrowKeys && keys.has('ArrowDown')) || btnD;
        var jumpHeld = keys.has(pc.jump) || jumpBtns.size > 0;

        var jx = 0, jy = 0;
        joyVecs.forEach(function (v) { jx += v.x; jy += v.y; });
        var inX = Math.max(-1, Math.min(1, jx + (kR ? 1 : 0) - (kL ? 1 : 0)));
        var inY = Math.max(-1, Math.min(1, jy + (kD ? 1 : 0) - (kU ? 1 : 0)));

        var firstPlayer = actors.find(function (a) { return a.config.controlMode === 'player'; });

        actors.forEach(function (actor) {
          var speed = actor.config.moveSpeed || 160;
          if (actor.config.controlMode === 'player') {
            if (actor.config.perspective === 'platformer') {
              actor.vx = inX * speed;
              if (jumpHeld && actor.grounded) {
                actor.vy = -(actor.config.jumpForce || 320);
                actor.grounded = false;
              }
              actor.vy = Math.min(1600, actor.vy + (actor.config.gravity ?? 900) * dt);
              actor.x += actor.vx * dt;
              for (var i = 0; i < solids.length; i++) {
                if (overlaps(actor, solids[i])) {
                  if (actor.vx > 0) actor.x = solids[i].x - actor.width;
                  else if (actor.vx < 0) actor.x = solids[i].x + solids[i].width;
                }
              }
              actor.x = Math.max(0, Math.min(activeMap.width - actor.width, actor.x));
              actor.y += actor.vy * dt;
              actor.grounded = false;
              for (var j = 0; j < solids.length; j++) {
                if (overlaps(actor, solids[j])) {
                  if (actor.vy > 0) {
                    actor.y = solids[j].y - actor.height;
                    actor.vy = 0;
                    actor.grounded = true;
                  } else if (actor.vy < 0) {
                    actor.y = solids[j].y + solids[j].height;
                    actor.vy = 0;
                  }
                }
              }
              if (actor.y >= activeMap.height - actor.height) {
                actor.y = activeMap.height - actor.height;
                actor.vy = 0;
                actor.grounded = true;
              }
              if (actor.y < 0) {
                actor.y = 0;
                if (actor.vy < 0) actor.vy = 0;
              }
            } else {
              var dx = inX, dy = inY;
              if (actor.config.directions === '4-way') {
                if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
              }
              var mag = Math.hypot(dx, dy);
              if (mag > 1) { dx /= mag; dy /= mag; }
              actor.x += dx * speed * dt;
              for (var s1 = 0; s1 < solids.length; s1++) {
                if (overlaps(actor, solids[s1])) {
                  if (dx > 0) actor.x = solids[s1].x - actor.width;
                  else if (dx < 0) actor.x = solids[s1].x + solids[s1].width;
                }
              }
              actor.x = Math.max(0, Math.min(activeMap.width - actor.width, actor.x));
              actor.y += dy * speed * dt;
              for (var s2 = 0; s2 < solids.length; s2++) {
                if (overlaps(actor, solids[s2])) {
                  if (dy > 0) actor.y = solids[s2].y - actor.height;
                  else if (dy < 0) actor.y = solids[s2].y + solids[s2].height;
                }
              }
              actor.y = Math.max(0, Math.min(activeMap.height - actor.height, actor.y));
            }
          } else {
            var pat = actor.config.movementPattern;
            if (pat === 'patrol-horizontal') {
              actor.x += actor.patrolDir * speed * 0.65 * dt;
              if (actor.x <= 0) { actor.x = 0; actor.patrolDir = 1; }
              else if (actor.x >= activeMap.width - actor.width) { actor.x = activeMap.width - actor.width; actor.patrolDir = -1; }
            } else if (pat === 'patrol-vertical') {
              actor.y += actor.patrolDir * speed * 0.65 * dt;
              if (actor.y <= 0) { actor.y = 0; actor.patrolDir = 1; }
              else if (actor.y >= activeMap.height - actor.height) { actor.y = activeMap.height - actor.height; actor.patrolDir = -1; }
            } else if (pat === 'wander') {
              actor.wanderTimer -= dt;
              if (actor.wanderTimer <= 0) {
                actor.wanderTimer = 1.2 + Math.random() * 1.3;
                var ang = Math.random() * Math.PI * 2;
                actor.wanderVx = Math.cos(ang) * speed * 0.5;
                actor.wanderVy = actor.config.perspective === 'platformer' ? 0 : Math.sin(ang) * speed * 0.5;
              }
              actor.x = Math.max(0, Math.min(activeMap.width - actor.width, actor.x + actor.wanderVx * dt));
              actor.y = Math.max(0, Math.min(activeMap.height - actor.height, actor.y + actor.wanderVy * dt));
            } else if (pat === 'follow-player' && firstPlayer && firstPlayer.id !== actor.id) {
              var fx = firstPlayer.x - actor.x;
              var fy = actor.config.perspective === 'platformer' ? 0 : firstPlayer.y - actor.y;
              var fd = Math.hypot(fx, fy);
              if (fd > 4) {
                actor.x = Math.max(0, Math.min(activeMap.width - actor.width, actor.x + (fx / fd) * speed * 0.55 * dt));
                actor.y = Math.max(0, Math.min(activeMap.height - actor.height, actor.y + (fy / fd) * speed * 0.55 * dt));
              }
            }
            if (actor.config.perspective === 'platformer' && pat !== 'patrol-vertical') {
              actor.vy = Math.min(1600, actor.vy + (actor.config.gravity ?? 900) * dt);
              actor.y += actor.vy * dt;
              for (var s3 = 0; s3 < solids.length; s3++) {
                if (overlaps(actor, solids[s3]) && actor.vy > 0) {
                  actor.y = solids[s3].y - actor.height;
                  actor.vy = 0;
                }
              }
              if (actor.y >= activeMap.height - actor.height) {
                actor.y = activeMap.height - actor.height;
                actor.vy = 0;
              }
            }
          }

          actor.el.style.transform = 'translate3d(' + actor.x + 'px,' + actor.y + 'px,0)';
        });

        updateCamera();
        window.requestAnimationFrame(tick);
      }

      window.requestAnimationFrame(tick);
    })();
  </script>
</body>
</html>
`;
}

export function generateBuildaSetupMarkdown(project: GameProject): string {
  return `# ${project.name} — Builda.game Export

This folder was exported from **Forja v1.0.0** as a standalone HTML5 game package ready for **builda.game**.

## Included Files
- \`index.html\` — Self-contained playable HTML5 game build (includes maps, objects, sprites, UI HUD, and PC/mobile controls)
- \`forja-project.json\` — Serialized project data and layout configuration
- \`BUILDA_SETUP.md\` — Builda.game packaging & publishing reference

## Setup Command

\`\`\`text
${BUILDA_AGENT_SETUP_INSTRUCTION}
\`\`\`

Setup guide: ${BUILDA_SETUP_URL}
Platform: ${BUILDA_SITE_URL}
`;
}

export function downloadBuildaZipBundle(
  project: GameProject,
  universalAssets: UniversalAsset[],
  orientation: BuildaOrientation = 'responsive'
): void {
  const slug = slugifyFilename(project.name);
  const html = generateStandaloneHtml(project, universalAssets, orientation);
  const payload = serializeProjectForRuntime(project, universalAssets, orientation);
  const setupMd = generateBuildaSetupMarkdown(project);

  const zipBlob = createZipBlob([
    { name: 'index.html', content: html },
    { name: 'forja-project.json', content: JSON.stringify(payload, null, 2) },
    { name: 'BUILDA_SETUP.md', content: setupMd },
  ]);

  triggerBlobDownload(zipBlob, `${slug}-builda.zip`);
}

export function downloadStandaloneHtml(
  project: GameProject,
  universalAssets: UniversalAsset[],
  orientation: BuildaOrientation = 'responsive'
): void {
  const slug = slugifyFilename(project.name);
  const html = generateStandaloneHtml(project, universalAssets, orientation);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, `${slug}.html`);
}

export function downloadProjectJson(
  project: GameProject,
  universalAssets: UniversalAsset[],
  orientation: BuildaOrientation = 'responsive'
): void {
  const slug = slugifyFilename(project.name);
  const payload = serializeProjectForRuntime(project, universalAssets, orientation);
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(blob, `${slug}.forja.json`);
}
