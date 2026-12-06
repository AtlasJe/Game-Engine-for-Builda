import type {
  AnimationClip,
  CollisionBoxConfig,
  HitboxConfig,
  ObjectAssetType,
  ObjectScript,
  UniversalAsset,
} from '../types/asset';
import type {
  GameProject,
  GameUiLayout,
  VariableTableColumn,
  VariableTableRow,
  VariableValue,
  VariableValueType,
} from '../types/project';
import { collectAnimationFrameAssetIds } from './animations';
import { normalizeCharacterConfig, resolvePlacementProps } from './objects';
import {
  normalizeVariableTables,
  normalizeVariables,
  toBuildaCloudKey,
} from './variables';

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

interface SerializedAnimationClip {
  frames: string[];
  fps: number;
  loop: boolean;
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
  collisionBox: CollisionBoxConfig;
  hitboxes: HitboxConfig[];
  scripts?: ObjectScript[];
  animations?: Record<string, SerializedAnimationClip>;
}

export interface SerializedVariable {
  id: string;
  name: string;
  type: VariableValueType;
  value: VariableValue;
  savePermanently: boolean;
  cloudKey: string;
}

export interface SerializedVariableTable {
  id: string;
  name: string;
  savePermanently: boolean;
  cloudKey: string;
  columns: VariableTableColumn[];
  rows: VariableTableRow[];
}

interface SerializedMap {
  id: string;
  name: string;
  isStart: boolean;
  backgroundColor: string;
  width: number;
  height: number;
  cameraZoom?: number;
  cameraMode?: 'follow-main' | 'static' | 'drag';
  cameraFocusX?: number;
  cameraFocusY?: number;
  mainActorPlacementId?: string | null;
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
  variables: SerializedVariable[];
  variableTables: SerializedVariableTable[];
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

  const normalizedVars = normalizeVariables(project.variables);
  const normalizedTables = normalizeVariableTables(project.variableTables);

  for (const v of normalizedVars) {
    if (v.type === 'texture' && typeof v.value === 'string' && v.value) {
      const img = imagesById.get(v.value);
      if (img?.dataUrl) uiSprites[v.value] = img.dataUrl;
    }
  }

  for (const tbl of normalizedTables) {
    for (const col of tbl.columns) {
      if (col.type !== 'texture') continue;
      for (const row of tbl.rows) {
        const texId = row.cells[col.id];
        if (typeof texId === 'string' && texId) {
          const img = imagesById.get(texId);
          if (img?.dataUrl) uiSprites[texId] = img.dataUrl;
        }
      }
    }
  }

  const variables: SerializedVariable[] = normalizedVars.map((v) => ({
    id: v.id,
    name: v.name,
    type: v.type,
    value: v.value,
    savePermanently: v.savePermanently,
    cloudKey: toBuildaCloudKey('var', v.id),
  }));

  const variableTables: SerializedVariableTable[] = normalizedTables.map((t) => ({
    id: t.id,
    name: t.name,
    savePermanently: t.savePermanently,
    cloudKey: toBuildaCloudKey('tbl', t.id),
    columns: t.columns,
    rows: t.rows,
  }));

  const maps: SerializedMap[] = project.maps.map((map) => {
    const width = (map.gridCols || 20) * (map.gridSize || 32);
    const height = (map.gridRows || 15) * (map.gridSize || 32);
    const items: SerializedPlacement[] = [];

    for (const layer of map.layers) {
      if (!layer.visible) continue;
      for (const pl of map.placements) {
        if (pl.layerId !== layer.id) continue;
        const resolved = resolvePlacementProps(pl, objectsById, universalAssets);

        for (const frameAssetId of collectAnimationFrameAssetIds(resolved.animations)) {
          if (!uiSprites[frameAssetId]) {
            const img = imagesById.get(frameAssetId);
            if (img?.dataUrl) {
              uiSprites[frameAssetId] = img.dataUrl;
            }
          }
        }

        const serializedAnims: Record<string, SerializedAnimationClip> = {};
        const serializeClip = (key: string, clip?: AnimationClip) => {
          if (!clip || clip.frames.length === 0) return;
          const validIds = clip.frames
            .map((f) => f.spriteAssetId)
            .filter((fid) => Boolean(imagesById.get(fid)?.dataUrl));
          if (validIds.length > 0) {
            serializedAnims[key] = {
              frames: validIds,
              fps: Math.max(1, clip.fps || 8),
              loop: clip.loop !== false,
            };
          }
        };

        if (resolved.objectType === 'decoration') {
          serializeClip('decoration', resolved.animations.decoration);
        } else if (resolved.objectType === 'character') {
          serializeClip('idle', resolved.animations.idle);
          serializeClip('move', resolved.animations.move);
          serializeClip('jump', resolved.animations.jump);
          serializeClip('fall', resolved.animations.fall);
        }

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
          collisionBox: resolved.collisionBox,
          hitboxes: resolved.hitboxes,
          scripts: resolved.scripts.length > 0 ? resolved.scripts : undefined,
          animations: Object.keys(serializedAnims).length > 0 ? serializedAnims : undefined,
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
          ? Math.max(0.25, Math.min(8.0, map.cameraZoom))
          : 1.0,
      cameraMode:
        map.cameraMode === 'static' || map.cameraMode === 'drag' || map.cameraMode === 'follow-main'
          ? map.cameraMode
          : 'follow-main',
      cameraFocusX:
        typeof map.cameraFocusX === 'number' && Number.isFinite(map.cameraFocusX)
          ? Math.round(map.cameraFocusX)
          : Math.round(width / 2),
      cameraFocusY:
        typeof map.cameraFocusY === 'number' && Number.isFinite(map.cameraFocusY)
          ? Math.round(map.cameraFocusY)
          : Math.round(height / 2),
      mainActorPlacementId: map.mainActorPlacementId ?? null,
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
    variables,
    variableTables,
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
  <script src="builda-sdk.js"></script>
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
    .ui-action-btn {
      pointer-events: auto;
      border-radius: 6px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      cursor: pointer;
      transition: transform 0.08s ease, filter 0.08s ease;
    }
    .ui-touch-deco {
      pointer-events: auto;
      cursor: pointer;
      transition: transform 0.08s ease, filter 0.08s ease;
    }
    .ui-btn-active {
      background: rgba(255, 255, 255, 0.35) !important;
      border-color: #FFFFFF !important;
    }
    .ui-touch-active {
      transform: translate(-50%, -50%) scale(0.95) !important;
      filter: brightness(1.12);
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
      if (window.Builda && window.Builda.runtime && typeof window.Builda.runtime.ready === 'function') {
        window.Builda.runtime.ready();
      }
      var GAME = ${safeInlineJson(payload)};
      var appEl = document.getElementById('app');
      var wrapEl = document.getElementById('world-wrap');
      var worldEl = document.getElementById('world');
      var hudEl = document.getElementById('hud');

      var activeMap = GAME.maps.find(function (m) { return m.isStart; }) || GAME.maps[0];
      if (!activeMap) return;

      var solids = [];
      var actors = [];
      var animatedStatics = [];
      var animElapsed = 0;
      var staticTargets = {};
      var entityColliders = [];
      var keys = new Set();
      var moveDirs = new Map();
      var jumpBtns = new Set();
      var joyVecs = new Map();
      var uiState = {};
      var activeLayoutId = GAME.activeUiLayoutId;
      var dragCamCenter = null;
      var dragState = null;
      var clampedCenterX = activeMap.width / 2;
      var clampedCenterY = activeMap.height / 2;

      var ForjaVars = {};
      var ForjaTables = {};
      (GAME.variables || []).forEach(function (v) {
        ForjaVars[v.name] = v.value;
      });
      (GAME.variableTables || []).forEach(function (t) {
        ForjaTables[t.name] = {
          columns: t.columns || [],
          rows: t.rows || []
        };
      });
      window.ForjaVars = ForjaVars;
      window.ForjaTables = ForjaTables;
      window.ForjaUiState = uiState;
      window.ForjaColliders = { entities: entityColliders, solids: solids };

      var textEnc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
      var textDec = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;

      function encodeCloudValue(val) {
        var json = JSON.stringify(val);
        if (textEnc) return textEnc.encode(json);
        var arr = new Uint8Array(json.length);
        for (var i = 0; i < json.length; i++) arr[i] = json.charCodeAt(i) & 255;
        return arr;
      }

      function decodeCloudValue(raw) {
        if (raw == null) return undefined;
        try {
          if (typeof raw === 'string') return JSON.parse(raw);
          if (raw instanceof Uint8Array) {
            var str = textDec ? textDec.decode(raw) : String.fromCharCode.apply(null, Array.from(raw));
            return JSON.parse(str);
          }
          if (Array.isArray(raw)) {
            var u8 = new Uint8Array(raw);
            var s2 = textDec ? textDec.decode(u8) : String.fromCharCode.apply(null, raw);
            return JSON.parse(s2);
          }
        } catch (e) {
          return undefined;
        }
        return undefined;
      }

      function buildCloudEntries() {
        var entries = [];
        (GAME.variables || []).forEach(function (v) {
          if (v.savePermanently) {
            entries.push({ key: v.cloudKey, value: encodeCloudValue(ForjaVars[v.name]) });
          }
        });
        (GAME.variableTables || []).forEach(function (t) {
          if (t.savePermanently) {
            var tbl = ForjaTables[t.name];
            entries.push({ key: t.cloudKey, value: encodeCloudValue(tbl ? tbl.rows : t.rows) });
          }
        });
        return entries;
      }

      async function saveBuildaCloudVariables() {
        var kv = window.Builda && window.Builda.privateKV;
        if (!kv || typeof kv.setMany !== 'function') return;
        var entries = buildCloudEntries();
        for (var i = 0; i < entries.length; i += 32) {
          var chunk = entries.slice(i, i + 32);
          if (chunk.length > 0) {
            try { await kv.setMany(chunk); } catch (e) {}
          }
        }
      }
      window.saveBuildaCloudVariables = saveBuildaCloudVariables;

      async function initBuildaCloudStorage() {
        var kv = window.Builda && window.Builda.privateKV;
        if (!kv || typeof kv.getMany !== 'function') return;
        var varKeys = (GAME.variables || []).filter(function (v) { return v.savePermanently; });
        var tblKeys = (GAME.variableTables || []).filter(function (t) { return t.savePermanently; });
        var allKeys = varKeys.map(function (v) { return v.cloudKey; }).concat(tblKeys.map(function (t) { return t.cloudKey; }));
        if (allKeys.length === 0) return;

        var loaded = {};
        for (var i = 0; i < allKeys.length; i += 32) {
          var batch = allKeys.slice(i, i + 32);
          try {
            var res = await kv.getMany(batch);
            if (res && typeof res === 'object') {
              Object.keys(res).forEach(function (k) { loaded[k] = res[k]; });
            }
          } catch (e) {}
        }

        var missing = [];
        varKeys.forEach(function (v) {
          var parsed = decodeCloudValue(loaded[v.cloudKey]);
          if (parsed !== undefined) {
            ForjaVars[v.name] = parsed;
          } else {
            missing.push({ key: v.cloudKey, value: encodeCloudValue(ForjaVars[v.name]) });
          }
        });
        tblKeys.forEach(function (t) {
          var parsed = decodeCloudValue(loaded[t.cloudKey]);
          if (Array.isArray(parsed) && ForjaTables[t.name]) {
            ForjaTables[t.name].rows = parsed;
          } else {
            missing.push({ key: t.cloudKey, value: encodeCloudValue(t.rows || []) });
          }
        });

        if (missing.length > 0 && typeof kv.setMany === 'function') {
          for (var j = 0; j < missing.length; j += 32) {
            try { await kv.setMany(missing.slice(j, j + 32)); } catch (e) {}
          }
        }
      }
      initBuildaCloudStorage();

      function makeCollider(id, ex, ey, ew, eh, cb) {
        var c = cb || { enabled: false, shape: 'box', x: 0, y: 0, width: 100, height: 100 };
        var x = ex + (c.x / 100) * ew;
        var y = ey + (c.y / 100) * eh;
        var w = (c.width / 100) * ew;
        var h = ((c.shape === 'circle' ? c.width : c.height) / 100) * eh;
        return {
          id: id,
          shape: c.shape === 'circle' ? 'circle' : 'box',
          x: x,
          y: y,
          width: w,
          height: h,
          cx: x + w / 2,
          cy: y + h / 2,
          r: Math.max(1, Math.min(w, h) / 2)
        };
      }

      function shapesOverlap(a, b) {
        if (a.shape === 'box' && b.shape === 'box') {
          return a.x < b.x + b.width - 0.01 && a.x + a.width > b.x + 0.01 && a.y < b.y + b.height - 0.01 && a.y + a.height > b.y + 0.01;
        }
        if (a.shape === 'circle' && b.shape === 'circle') {
          var dx = a.cx - b.cx;
          var dy = a.cy - b.cy;
          var rs = a.r + b.r;
          return dx * dx + dy * dy < rs * rs - 0.05;
        }
        var circle = a.shape === 'circle' ? a : b;
        var box = a.shape === 'box' ? a : b;
        var clX = Math.max(box.x, Math.min(circle.cx, box.x + box.width));
        var clY = Math.max(box.y, Math.min(circle.cy, box.y + box.height));
        var ddx = circle.cx - clX;
        var ddy = circle.cy - clY;
        return ddx * ddx + ddy * ddy < circle.r * circle.r - 0.05;
      }

      function actorHitsSolids(actor) {
        if (!actor.collisionBox || !actor.collisionBox.enabled) return false;
        var hull = makeCollider(actor.id, actor.x, actor.y, actor.width, actor.height, actor.collisionBox);
        for (var i = 0; i < solids.length; i++) {
          if (shapesOverlap(hull, solids[i])) return true;
        }
        return false;
      }

      function moveActorX(actor, dx, boardW) {
        var prevX = actor.x;
        var targetX = Math.max(0, Math.min(boardW - actor.width, prevX + dx));
        actor.x = targetX;
        if (!actor.collisionBox || !actor.collisionBox.enabled || solids.length === 0) return;
        var hull = makeCollider(actor.id, actor.x, actor.y, actor.width, actor.height, actor.collisionBox);
        var hit = null;
        for (var i = 0; i < solids.length; i++) {
          if (shapesOverlap(hull, solids[i])) { hit = solids[i]; break; }
        }
        if (!hit) return;
        if (hull.shape === 'box' && hit.shape === 'box') {
          var offL = hull.x - actor.x;
          if (dx > 0) actor.x = hit.x - hull.width - offL;
          else if (dx < 0) actor.x = hit.x + hit.width - offL;
          actor.x = Math.max(0, Math.min(boardW - actor.width, actor.x));
          return;
        }
        var lo = 0, hi = 1;
        for (var k = 0; k < 8; k++) {
          var mid = (lo + hi) / 2;
          actor.x = prevX + (targetX - prevX) * mid;
          if (actorHitsSolids(actor)) hi = mid; else lo = mid;
        }
        actor.x = prevX + (targetX - prevX) * lo;
      }

      function moveActorY(actor, dy, boardH) {
        var prevY = actor.y;
        var targetY = Math.max(0, Math.min(boardH - actor.height, prevY + dy));
        actor.y = targetY;
        var hitAny = false;
        if (actor.collisionBox && actor.collisionBox.enabled && solids.length > 0 && actorHitsSolids(actor)) {
          hitAny = true;
          var hull = makeCollider(actor.id, actor.x, actor.y, actor.width, actor.height, actor.collisionBox);
          var boxHit = null;
          if (hull.shape === 'box') {
            for (var i = 0; i < solids.length; i++) {
              if (solids[i].shape === 'box' && shapesOverlap(hull, solids[i])) { boxHit = solids[i]; break; }
            }
          }
          if (boxHit) {
            var offT = hull.y - actor.y;
            if (dy > 0) actor.y = boxHit.y - hull.height - offT;
            else if (dy < 0) actor.y = boxHit.y + boxHit.height - offT;
            actor.y = Math.max(0, Math.min(boardH - actor.height, actor.y));
          } else {
            var lo = 0, hi = 1;
            for (var k = 0; k < 8; k++) {
              var mid = (lo + hi) / 2;
              actor.y = prevY + (targetY - prevY) * mid;
              if (actorHitsSolids(actor)) hi = mid; else lo = mid;
            }
            actor.y = prevY + (targetY - prevY) * lo;
          }
        }
        return hitAny;
      }

      function resolveClipFrameUrl(clip, elapsedSec) {
        if (!clip || !clip.frames || clip.frames.length === 0) return null;
        var fps = Math.max(1, clip.fps || 8);
        var rawIdx = Math.floor(Math.max(0, elapsedSec) * fps);
        var idx = clip.loop !== false ? rawIdx % clip.frames.length : Math.min(clip.frames.length - 1, rawIdx);
        var frameId = clip.frames[idx];
        return (frameId && GAME.uiSprites && GAME.uiSprites[frameId]) || null;
      }

      function pickCharacterClip(anims, state) {
        if (!anims) return null;
        if (anims[state] && anims[state].frames && anims[state].frames.length > 0) return anims[state];
        if (state === 'jump' && anims.fall && anims.fall.frames && anims.fall.frames.length > 0) return anims.fall;
        if (state === 'fall' && anims.jump && anims.jump.frames && anims.jump.frames.length > 0) return anims.jump;
        if (anims.idle && anims.idle.frames && anims.idle.frames.length > 0) return anims.idle;
        return null;
      }

      function initMap(map) {
        worldEl.innerHTML = '';
        worldEl.style.width = map.width + 'px';
        worldEl.style.height = map.height + 'px';
        worldEl.style.backgroundColor = map.backgroundColor || '#0A0B0D';
        solids = [];
        actors = [];
        animatedStatics = [];
        animElapsed = 0;
        entityColliders = [];
        window.ForjaColliders = { entities: entityColliders, solids: solids };
        staticTargets = {};
        dragCamCenter = null;
        dragState = null;

        map.items.forEach(function (item) {
          var div = document.createElement('div');
          div.className = 'entity';
          div.style.width = item.width + 'px';
          div.style.height = item.height + 'px';
          div.style.opacity = String(item.layerOpacity);
          div.style.transform = 'translate3d(' + item.x + 'px,' + item.y + 'px,0)';

          var initialAnimUrl = null;
          if (item.objectType === 'character' && item.animations) {
            initialAnimUrl = resolveClipFrameUrl(pickCharacterClip(item.animations, 'idle'), 0);
          } else if (item.objectType === 'decoration' && item.animations && item.animations.decoration) {
            initialAnimUrl = resolveClipFrameUrl(item.animations.decoration, 0);
          }
          var initialSrc = initialAnimUrl || item.spriteUrl || null;
          var imgEl = null;

          if (initialSrc) {
            imgEl = document.createElement('img');
            imgEl.src = initialSrc;
            imgEl.alt = item.name || '';
            if (GAME.textureFilter === 'nearest') imgEl.className = 'pixelated';
            div.appendChild(imgEl);
          } else {
            var box = document.createElement('div');
            box.className = 'fallback-box';
            box.textContent = (item.name || '').slice(0, 4);
            div.appendChild(box);
          }

          worldEl.appendChild(div);

          var cb = item.collisionBox || {
            enabled: item.objectType === 'block' || item.objectType === 'character',
            shape: 'box',
            x: 0,
            y: 0,
            width: 100,
            height: 100
          };
          var hbs = Array.isArray(item.hitboxes) ? item.hitboxes : [];
          entityColliders.push({
            id: item.id,
            name: item.name,
            objectType: item.objectType,
            collisionBox: cb,
            hitboxes: hbs
          });

          if (item.objectType === 'character') {
            actors.push({
              id: item.id,
              el: div,
              imgEl: imgEl,
              baseSpriteUrl: item.spriteUrl || null,
              lastSpriteUrl: initialSrc,
              animations: item.animations || null,
              animState: 'idle',
              stateTimer: 0,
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
              collisionBox: cb,
              hitboxes: hbs,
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
          } else {
            staticTargets[item.id] = { x: item.x, y: item.y, width: item.width, height: item.height };
            if (item.objectType === 'decoration' && item.animations && item.animations.decoration && imgEl) {
              animatedStatics.push({
                imgEl: imgEl,
                clip: item.animations.decoration,
                baseSpriteUrl: item.spriteUrl || null,
                lastUrl: initialSrc
              });
            }
            if (cb.enabled) {
              solids.push(makeCollider(item.id, item.x, item.y, item.width, item.height, cb));
            }
          }
        });
      }

      var currentScale = 1;
      var viewW = 800;
      var viewH = 600;

      function getMainCenter() {
        var anchorId = activeMap.mainActorPlacementId;
        if (anchorId) {
          var anchoredActor = actors.find(function (a) { return a.id === anchorId; });
          if (anchoredActor) {
            return { x: anchoredActor.x + anchoredActor.width / 2, y: anchoredActor.y + anchoredActor.height / 2 };
          }
          var anchoredStatic = staticTargets[anchorId];
          if (anchoredStatic) {
            return { x: anchoredStatic.x + anchoredStatic.width / 2, y: anchoredStatic.y + anchoredStatic.height / 2 };
          }
        }
        var primaryPlayer = actors.find(function (a) { return a.config.controlMode === 'player'; }) || actors[0];
        if (primaryPlayer) {
          return { x: primaryPlayer.x + primaryPlayer.width / 2, y: primaryPlayer.y + primaryPlayer.height / 2 };
        }
        return { x: activeMap.width / 2, y: activeMap.height / 2 };
      }

      function updateCamera() {
        var mode = activeMap.cameraMode || 'follow-main';
        var target = getMainCenter();
        var targetX = target.x;
        var targetY = target.y;

        if (mode === 'static') {
          targetX = typeof activeMap.cameraFocusX === 'number' ? Math.max(0, Math.min(activeMap.width, activeMap.cameraFocusX)) : activeMap.width / 2;
          targetY = typeof activeMap.cameraFocusY === 'number' ? Math.max(0, Math.min(activeMap.height, activeMap.cameraFocusY)) : activeMap.height / 2;
        } else if (mode === 'drag' && dragCamCenter) {
          targetX = dragCamCenter.x;
          targetY = dragCamCenter.y;
        }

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
        clampedCenterX = (viewW / 2 - mapOffsetX) / currentScale;
        clampedCenterY = (viewH / 2 - mapOffsetY) / currentScale;
        worldEl.style.transform = 'translate3d(' + Math.round(mapOffsetX) + 'px,' + Math.round(mapOffsetY) + 'px,0) scale(' + currentScale + ')';
      }

      wrapEl.addEventListener('pointerdown', function (ev) {
        if ((activeMap.cameraMode || 'follow-main') !== 'drag' || ev.button !== 0) return;
        wrapEl.setPointerCapture(ev.pointerId);
        dragState = {
          pointerId: ev.pointerId,
          startX: ev.clientX,
          startY: ev.clientY,
          centerX: clampedCenterX,
          centerY: clampedCenterY
        };
      });

      wrapEl.addEventListener('pointermove', function (ev) {
        if (!dragState || dragState.pointerId !== ev.pointerId) return;
        var dx = ev.clientX - dragState.startX;
        var dy = ev.clientY - dragState.startY;
        var minX = activeMap.width * currentScale > viewW ? viewW / (2 * currentScale) : activeMap.width / 2;
        var maxX = activeMap.width * currentScale > viewW ? activeMap.width - viewW / (2 * currentScale) : activeMap.width / 2;
        var minY = activeMap.height * currentScale > viewH ? viewH / (2 * currentScale) : activeMap.height / 2;
        var maxY = activeMap.height * currentScale > viewH ? activeMap.height - viewH / (2 * currentScale) : activeMap.height / 2;
        dragCamCenter = {
          x: Math.max(minX, Math.min(maxX, dragState.centerX - dx / currentScale)),
          y: Math.max(minY, Math.min(maxY, dragState.centerY - dy / currentScale))
        };
        updateCamera();
      });

      function endStageDrag(ev) {
        if (dragState && dragState.pointerId === ev.pointerId) dragState = null;
      }
      wrapEl.addEventListener('pointerup', endStageDrag);
      wrapEl.addEventListener('pointercancel', endStageDrag);

      function layoutStage() {
        var w = appEl.clientWidth || window.innerWidth;
        var h = appEl.clientHeight || window.innerHeight;
        var zoom = typeof activeMap.cameraZoom === 'number' && activeMap.cameraZoom > 0 ? Math.max(0.25, Math.min(8.0, activeMap.cameraZoom)) : 1.0;
        var refW = Math.min(activeMap.width, 640);
        var refH = Math.min(activeMap.height, 480);
        var baseScale = Math.max(0.2, Math.min((w - 16) / Math.max(1, refW), (h - 16) / Math.max(1, refH)));
        currentScale = baseScale * zoom;
        viewW = Math.max(120, w);
        viewH = Math.max(120, h);
        appEl.style.backgroundColor = activeMap.backgroundColor || '#0A0B0D';
        wrapEl.style.width = Math.round(viewW) + 'px';
        wrapEl.style.height = Math.round(viewH) + 'px';
        wrapEl.style.border = 'none';
        wrapEl.style.cursor = (activeMap.cameraMode || 'follow-main') === 'drag' ? 'grab' : 'default';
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
          var isInteractiveNode =
            el.type === 'move-button' || el.type === 'jump-button' || el.type === 'button';
          var node = document.createElement(isInteractiveNode ? 'button' : 'div');
          node.className = 'ui-el';
          node.style.left = el.x + '%';
          node.style.top = el.y + '%';
          node.style.width = Math.round(el.width * uiScale) + 'px';
          node.style.height = Math.round(el.height * uiScale) + 'px';

          if (el.type === 'button') {
            uiState[el.id] = uiState[el.id] || { pressed: false, touched: false, tapCount: 0 };
            node.className += ' ui-action-btn';
            node.style.opacity = String(el.opacity);
            var btnSrc = el.spriteAssetId && GAME.uiSprites && GAME.uiSprites[el.spriteAssetId];
            if (btnSrc) {
              node.style.background = 'transparent';
              node.style.border = 'none';
              var bImg = document.createElement('img');
              bImg.src = btnSrc;
              bImg.style.width = '100%';
              bImg.style.height = '100%';
              bImg.style.objectFit = 'contain';
              bImg.style.pointerEvents = 'none';
              if (GAME.textureFilter === 'nearest') bImg.className = 'pixelated';
              node.appendChild(bImg);
            } else {
              node.style.background = el.backgroundColor || '#2563EB';
              node.style.border = '2px solid rgba(255,255,255,0.6)';
              node.style.color = '#FFFFFF';
              node.style.fontWeight = '600';
              node.style.fontSize = '12px';
              node.textContent = el.label || el.name || '';
            }
            node.addEventListener('pointerdown', function (ev) {
              ev.stopPropagation();
              node.setPointerCapture(ev.pointerId);
              uiState[el.id].pressed = true;
              uiState[el.id].touched = true;
              uiState[el.id].tapCount += 1;
              node.classList.add('ui-touch-active');
            });
            function releaseActionBtn(ev) {
              ev.stopPropagation();
              uiState[el.id].pressed = false;
              uiState[el.id].touched = false;
              node.classList.remove('ui-touch-active');
            }
            node.addEventListener('pointerup', releaseActionBtn);
            node.addEventListener('pointercancel', releaseActionBtn);
            hudEl.appendChild(node);
            return;
          }

          if (el.type === 'decoration') {
            var isTouchDeco = Boolean(el.detectTouch);
            if (isTouchDeco) {
              uiState[el.id] = uiState[el.id] || { pressed: false, touched: false, tapCount: 0 };
              node.className += ' ui-touch-deco';
            }
            node.style.opacity = String(el.opacity);
            var src = el.spriteAssetId && GAME.uiSprites && GAME.uiSprites[el.spriteAssetId];
            if (src) {
              var img = document.createElement('img');
              img.src = src;
              img.style.width = '100%';
              img.style.height = '100%';
              img.style.objectFit = 'contain';
              img.style.pointerEvents = 'none';
              if (GAME.textureFilter === 'nearest') img.className = 'pixelated';
              node.appendChild(img);
            } else {
              node.style.background = el.backgroundColor || '#1E2028';
              node.style.border = isTouchDeco ? '1px solid rgba(96,165,250,0.75)' : '1px solid #4B5563';
              node.style.borderRadius = '4px';
              node.style.display = 'flex';
              node.style.alignItems = 'center';
              node.style.justifyContent = 'center';
              node.style.fontSize = '12px';
              node.textContent = el.label || el.name || '';
            }
            if (isTouchDeco) {
              node.addEventListener('pointerdown', function (ev) {
                ev.stopPropagation();
                node.setPointerCapture(ev.pointerId);
                uiState[el.id].pressed = true;
                uiState[el.id].touched = true;
                uiState[el.id].tapCount += 1;
                node.classList.add('ui-touch-active');
              });
              function releaseTouchDeco(ev) {
                ev.stopPropagation();
                uiState[el.id].pressed = false;
                uiState[el.id].touched = false;
                node.classList.remove('ui-touch-active');
              }
              node.addEventListener('pointerup', releaseTouchDeco);
              node.addEventListener('pointercancel', releaseTouchDeco);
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
        animElapsed += dt;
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
          var startX = actor.x;
          var startY = actor.y;
          var speed = actor.config.moveSpeed || 160;
          if (actor.config.controlMode === 'player') {
            if (actor.config.perspective === 'platformer') {
              actor.vx = inX * speed;
              if (jumpHeld && actor.grounded) {
                actor.vy = -(actor.config.jumpForce || 320);
                actor.grounded = false;
              }
              actor.vy = Math.min(1600, actor.vy + (actor.config.gravity ?? 900) * dt);
              moveActorX(actor, actor.vx * dt, activeMap.width);
              var hitY = moveActorY(actor, actor.vy * dt, activeMap.height);
              actor.grounded = false;
              if (hitY) {
                if (actor.vy > 0) {
                  actor.vy = 0;
                  actor.grounded = true;
                } else if (actor.vy < 0) {
                  actor.vy = 0;
                }
              }
              if (actor.y >= activeMap.height - actor.height) {
                actor.y = activeMap.height - actor.height;
                actor.vy = 0;
                actor.grounded = true;
              }
              if (actor.y <= 0 && actor.vy < 0) {
                actor.y = 0;
                actor.vy = 0;
              }
            } else {
              var dx = inX, dy = inY;
              if (actor.config.directions === '4-way') {
                if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0;
              }
              var mag = Math.hypot(dx, dy);
              if (mag > 1) { dx /= mag; dy /= mag; }
              moveActorX(actor, dx * speed * dt, activeMap.width);
              moveActorY(actor, dy * speed * dt, activeMap.height);
            }
          } else {
            var pat = actor.config.movementPattern;
            if (pat === 'patrol-horizontal') {
              var prevX = actor.x;
              var stepX = actor.patrolDir * speed * 0.65 * dt;
              moveActorX(actor, stepX, activeMap.width);
              if (actor.x <= 0 || actor.x >= activeMap.width - actor.width || Math.abs(actor.x - prevX) < Math.abs(stepX) * 0.4) {
                actor.patrolDir = actor.patrolDir === 1 ? -1 : 1;
              }
            } else if (pat === 'patrol-vertical') {
              var prevY = actor.y;
              var stepY = actor.patrolDir * speed * 0.65 * dt;
              var patHitY = moveActorY(actor, stepY, activeMap.height);
              if (patHitY || actor.y <= 0 || actor.y >= activeMap.height - actor.height || Math.abs(actor.y - prevY) < Math.abs(stepY) * 0.4) {
                actor.patrolDir = actor.patrolDir === 1 ? -1 : 1;
              }
            } else if (pat === 'wander') {
              actor.wanderTimer -= dt;
              if (actor.wanderTimer <= 0) {
                actor.wanderTimer = 1.2 + Math.random() * 1.3;
                var ang = Math.random() * Math.PI * 2;
                actor.wanderVx = Math.cos(ang) * speed * 0.5;
                actor.wanderVy = actor.config.perspective === 'platformer' ? 0 : Math.sin(ang) * speed * 0.5;
              }
              moveActorX(actor, actor.wanderVx * dt, activeMap.width);
              moveActorY(actor, actor.wanderVy * dt, activeMap.height);
            } else if (pat === 'follow-player' && firstPlayer && firstPlayer.id !== actor.id) {
              var fx = firstPlayer.x - actor.x;
              var fy = actor.config.perspective === 'platformer' ? 0 : firstPlayer.y - actor.y;
              var fd = Math.hypot(fx, fy);
              if (fd > 4) {
                moveActorX(actor, (fx / fd) * speed * 0.55 * dt, activeMap.width);
                moveActorY(actor, (fy / fd) * speed * 0.55 * dt, activeMap.height);
              }
            }
            if (actor.config.perspective === 'platformer' && pat !== 'patrol-vertical') {
              actor.vy = Math.min(1600, actor.vy + (actor.config.gravity ?? 900) * dt);
              var gravHitY = moveActorY(actor, actor.vy * dt, activeMap.height);
              if (gravHitY && actor.vy > 0) {
                actor.vy = 0;
                actor.grounded = true;
              } else {
                actor.grounded = false;
              }
              if (actor.y >= activeMap.height - actor.height) {
                actor.y = activeMap.height - actor.height;
                actor.vy = 0;
                actor.grounded = true;
              }
            }
          }

          if (actor.imgEl && actor.animations) {
            var movedHoriz = Math.abs(actor.x - startX) > 0.05 || (actor.config.controlMode === 'player' && Math.abs(actor.vx) > 5);
            var movedVert = Math.abs(actor.y - startY) > 0.05;
            var nextState = 'idle';
            if (actor.config.perspective === 'platformer') {
              if (!actor.grounded) {
                nextState = actor.vy < -5 ? 'jump' : 'fall';
              } else if (movedHoriz) {
                nextState = 'move';
              } else {
                nextState = 'idle';
              }
            } else if (movedHoriz || movedVert) {
              nextState = 'move';
            }
            if (nextState !== actor.animState) {
              actor.animState = nextState;
              actor.stateTimer = 0;
            } else {
              actor.stateTimer += dt;
            }
            var chosenClip = pickCharacterClip(actor.animations, actor.animState);
            var frameSrc = resolveClipFrameUrl(chosenClip, actor.stateTimer) || actor.baseSpriteUrl;
            if (frameSrc && frameSrc !== actor.lastSpriteUrl) {
              actor.imgEl.src = frameSrc;
              actor.lastSpriteUrl = frameSrc;
            }
          }

          actor.el.style.transform = 'translate3d(' + actor.x + 'px,' + actor.y + 'px,0)';
        });

        animatedStatics.forEach(function (st) {
          var decoUrl = resolveClipFrameUrl(st.clip, animElapsed) || st.baseSpriteUrl;
          if (decoUrl && decoUrl !== st.lastUrl) {
            st.imgEl.src = decoUrl;
            st.lastUrl = decoUrl;
          }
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

export function generateBuildaManifest(
  project: GameProject,
  orientation: BuildaOrientation = 'responsive'
) {
  const slug = slugifyFilename(project.name);
  return {
    $schema: 'https://ai.builda.game/agent/manifest.schema.json',
    name: slug,
    displayName: project.name.trim() || 'Forja Game',
    version: '1.0.0',
    description: project.description?.trim() || `2D game built with Forja.`,
    engine: 'h5',
    category: 'sandBox',
    orientation: orientation === 'portrait' ? 'portrait' : 'landscape',
    minChromeMajor: 81,
    minIOSMajor: 15,
    languages: ['en', 'es'],
  };
}

export function downloadBuildaZipBundle(
  project: GameProject,
  universalAssets: UniversalAsset[],
  orientation: BuildaOrientation = 'responsive'
): void {
  const slug = slugifyFilename(project.name);
  const html = generateStandaloneHtml(project, universalAssets, orientation);
  const payload = serializeProjectForRuntime(project, universalAssets, orientation);
  const manifest = generateBuildaManifest(project, orientation);
  const setupMd = generateBuildaSetupMarkdown(project);

  const zipBlob = createZipBlob([
    { name: 'index.html', content: html },
    { name: 'forja-project.json', content: JSON.stringify(payload, null, 2) },
    { name: 'builda.publish.json', content: JSON.stringify(manifest, null, 2) },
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
