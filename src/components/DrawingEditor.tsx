import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Circle,
  ClipboardPaste,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  ImagePlus,
  Lasso,
  Layers,
  PaintBucket,
  Pencil,
  Pipette,
  Plus,
  Redo2,
  Scissors,
  SlidersHorizontal,
  Square,
  SquareDashed,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { CanvasConfig, UniversalAsset } from '../types/asset';
import {
  type SavedColor,
  hexToRgba,
  hexWithAlphaCss,
  loadSavedColors,
  persistSavedColors,
  rgbaToHex,
} from '../utils/color';
import { CanvasSizeModal } from './CanvasSizeModal';
import { ColorPickerPopover } from './ColorPickerPopover';
import { UnsavedChangesModal } from './UnsavedChangesModal';

type DrawTool =
  | 'pencil'
  | 'bucket'
  | 'circle'
  | 'rect'
  | 'eraser'
  | 'eyedropper'
  | 'select-rect'
  | 'select-lasso';

interface Point {
  x: number;
  y: number;
}

type SelectionRegion =
  | { type: 'rect'; x: number; y: number; width: number; height: number }
  | {
      type: 'lasso';
      points: Point[];
      bounds: { x: number; y: number; width: number; height: number };
    };

interface FloatingSelection {
  canvas: HTMLCanvasElement;
  offsetX: number;
  offsetY: number;
  originSelection: SelectionRegion;
}

interface DrawLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  canvas: HTMLCanvasElement;
}

interface HistorySnapshot {
  width: number;
  height: number;
  activeLayerIndex: number;
  layers: {
    id: string;
    name: string;
    visible: boolean;
    opacity: number;
    imageData: ImageData;
  }[];
}

export interface OnionSkinLayer {
  dataUrl: string;
  role: 'prev' | 'next';
  opacity: number;
}

interface DrawingEditorProps {
  initialConfig: CanvasConfig;
  editingAsset?: UniversalAsset | null;
  onionSkinLayers?: OnionSkinLayer[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    name: string;
    dataUrl: string;
    width: number;
    height: number;
    canvasType: 'pixel' | 'smooth';
    cellsX: number;
    cellsY: number;
  }) => void;
}

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function getSelectionBounds(
  selection: SelectionRegion,
  offsetX = 0,
  offsetY = 0
): { x: number; y: number; width: number; height: number } {
  if (selection.type === 'rect') {
    return {
      x: selection.x + offsetX,
      y: selection.y + offsetY,
      width: selection.width,
      height: selection.height,
    };
  }
  return {
    x: selection.bounds.x + offsetX,
    y: selection.bounds.y + offsetY,
    width: selection.bounds.width,
    height: selection.bounds.height,
  };
}

function shiftSelection(
  selection: SelectionRegion,
  dx: number,
  dy: number
): SelectionRegion {
  if (selection.type === 'rect') {
    return {
      ...selection,
      x: selection.x + dx,
      y: selection.y + dy,
    };
  }
  return {
    type: 'lasso',
    points: selection.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
    bounds: {
      ...selection.bounds,
      x: selection.bounds.x + dx,
      y: selection.bounds.y + dy,
    },
  };
}

function pointInPolygon(x: number, y: number, points: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x;
    const yi = points[i].y;
    const xj = points[j].x;
    const yj = points[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInSelection(
  pt: Point,
  selection: SelectionRegion,
  offsetX = 0,
  offsetY = 0
): boolean {
  const px = pt.x - offsetX;
  const py = pt.y - offsetY;
  if (selection.type === 'rect') {
    return (
      px >= selection.x &&
      px <= selection.x + selection.width &&
      py >= selection.y &&
      py <= selection.y + selection.height
    );
  }
  if (
    px < selection.bounds.x ||
    px > selection.bounds.x + selection.bounds.width ||
    py < selection.bounds.y ||
    py > selection.bounds.y + selection.bounds.height
  ) {
    return false;
  }
  return pointInPolygon(px, py, selection.points);
}

function applySelectionPath(
  ctx: CanvasRenderingContext2D,
  selection: SelectionRegion,
  offsetX = 0,
  offsetY = 0
) {
  ctx.beginPath();
  if (selection.type === 'rect') {
    ctx.rect(
      selection.x + offsetX,
      selection.y + offsetY,
      selection.width,
      selection.height
    );
  } else {
    selection.points.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x + offsetX, p.y + offsetY);
      else ctx.lineTo(p.x + offsetX, p.y + offsetY);
    });
    ctx.closePath();
  }
}

function buildSelectionMask(
  size: number,
  selection: SelectionRegion | null
): Uint8Array | null {
  if (!selection) return null;
  const maskCanvas = createOffscreenCanvas(size, size);
  const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  applySelectionPath(ctx, selection);
  ctx.fill();
  const data = ctx.getImageData(0, 0, size, size).data;
  const mask = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) {
    mask[i] = data[i * 4 + 3] > 127 ? 1 : 0;
  }
  return mask;
}

function floodFillCanvas(
  canvas: HTMLCanvasElement,
  startX: number,
  startY: number,
  fillHex: string,
  opacityPercent: number,
  selectionMask: Uint8Array | null
): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const { width, height } = canvas;
  const x0 = Math.floor(startX);
  const y0 = Math.floor(startY);
  if (x0 < 0 || y0 < 0 || x0 >= width || y0 >= height) return false;
  if (selectionMask && !selectionMask[y0 * width + x0]) return false;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const startIdx = (y0 * width + x0) * 4;
  const targetR = data[startIdx];
  const targetG = data[startIdx + 1];
  const targetB = data[startIdx + 2];
  const targetA = data[startIdx + 3];

  const [rawR, rawG, rawB, fillA] = hexToRgba(fillHex, opacityPercent);
  const fillR = fillA === 0 ? 0 : rawR;
  const fillG = fillA === 0 ? 0 : rawG;
  const fillB = fillA === 0 ? 0 : rawB;

  if (
    targetR === fillR &&
    targetG === fillG &&
    targetB === fillB &&
    targetA === fillA
  ) {
    return false;
  }

  const visited = new Uint8Array(width * height);
  const stack: number[] = [x0, y0];

  while (stack.length > 0) {
    const cy = stack.pop()!;
    const cx = stack.pop()!;
    const pIdx = cy * width + cx;
    if (visited[pIdx]) continue;
    if (selectionMask && !selectionMask[pIdx]) continue;
    visited[pIdx] = 1;

    const i = pIdx * 4;
    if (
      Math.abs(data[i] - targetR) > 12 ||
      Math.abs(data[i + 1] - targetG) > 12 ||
      Math.abs(data[i + 2] - targetB) > 12 ||
      Math.abs(data[i + 3] - targetA) > 12
    ) {
      continue;
    }

    data[i] = fillR;
    data[i + 1] = fillG;
    data[i + 2] = fillB;
    data[i + 3] = fillA;

    if (cx > 0) stack.push(cx - 1, cy);
    if (cx < width - 1) stack.push(cx + 1, cy);
    if (cy > 0) stack.push(cx, cy - 1);
    if (cy < height - 1) stack.push(cx, cy + 1);
  }

  ctx.putImageData(imgData, 0, 0);
  return true;
}

export function DrawingEditor({
  initialConfig,
  editingAsset,
  onionSkinLayers,
  onClose,
  onSave,
}: DrawingEditorProps) {
  const [config, setConfig] = useState<CanvasConfig>(initialConfig);
  const [name, setName] = useState(editingAsset?.name ?? 'New Drawing');
  const [tool, setTool] = useState<DrawTool>('pencil');
  const [color, setColor] = useState('#FFFFFF');
  const [opacity, setOpacity] = useState(100);
  const [savedColors, setSavedColors] = useState<SavedColor[]>(() => loadSavedColors());
  const [brushSize, setBrushSize] = useState(
    initialConfig.size <= 32 ? 1 : initialConfig.size <= 64 ? 2 : 4
  );
  const [layers, setLayers] = useState<DrawLayer[]>(() => [
    {
      id: 'layer-1',
      name: 'Layer 1',
      visible: true,
      opacity: 1,
      canvas: createOffscreenCanvas(initialConfig.size, initialConfig.size),
    },
  ]);
  const [activeLayerIndex, setActiveLayerIndex] = useState(0);
  const [showLayersPopover, setShowLayersPopover] = useState(false);
  const [showColorPopover, setShowColorPopover] = useState(false);
  const [isSizeModalOpen, setIsSizeModalOpen] = useState(false);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);

  const initialName = editingAsset?.name ?? 'New Drawing';
  const hasUnsavedChanges =
    historyIndex > 0 ||
    name !== initialName ||
    config.size !== initialConfig.size ||
    config.type !== initialConfig.type ||
    config.cellsX !== initialConfig.cellsX ||
    config.cellsY !== initialConfig.cellsY;

  const [selection, setSelection] = useState<SelectionRegion | null>(null);
  const [selectionDraft, setSelectionDraft] = useState<SelectionRegion | null>(null);
  const [floatingOffset, setFloatingOffset] = useState<Point>({ x: 0, y: 0 });
  const [hasClipboard, setHasClipboard] = useState(false);

  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const strokeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isStrokePreviewActiveRef = useRef(false);
  const historyRef = useRef<HistorySnapshot[]>([]);
  const historyIndexRef = useRef(0);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<Point | null>(null);
  const shapeStartRef = useRef<Point | null>(null);
  const shapePreviewRef = useRef<ImageData | null>(null);

  const selectionModeRef = useRef<'none' | 'create-rect' | 'create-lasso' | 'move'>('none');
  const selectionStartRef = useRef<Point | null>(null);
  const lassoPointsRef = useRef<Point[]>([]);
  const moveStartRef = useRef<{ pt: Point; startOffsetX: number; startOffsetY: number } | null>(
    null
  );
  const floatingRef = useRef<FloatingSelection | null>(null);
  const clipboardRef = useRef<HTMLCanvasElement | null>(null);
  const handleSaveDrawingRef = useRef<() => void>(() => {});

  const compositeLayers = useCallback(
    (
      targetLayers: DrawLayer[] = layers,
      cfg: CanvasConfig = config,
      activeIdx: number = activeLayerIndex,
      activeSel: SelectionRegion | null = selection
    ) => {
      const display = displayCanvasRef.current;
      if (!display) return;
      if (display.width !== cfg.size || display.height !== cfg.size) {
        display.width = cfg.size;
        display.height = cfg.size;
      }
      const ctx = display.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = cfg.type === 'smooth';
      ctx.clearRect(0, 0, cfg.size, cfg.size);

      targetLayers.forEach((layer, idx) => {
        if (!layer.visible) return;
        ctx.save();
        ctx.globalAlpha = layer.opacity;
        ctx.drawImage(layer.canvas, 0, 0);
        ctx.restore();

        if (idx === activeIdx) {
          const floating = floatingRef.current;
          if (floating) {
            ctx.save();
            ctx.globalAlpha = layer.opacity;
            ctx.imageSmoothingEnabled = cfg.type === 'smooth';
            ctx.drawImage(floating.canvas, floating.offsetX, floating.offsetY);
            ctx.restore();
          }

          if (isStrokePreviewActiveRef.current && strokeCanvasRef.current) {
            ctx.save();
            if (activeSel) {
              applySelectionPath(ctx, activeSel);
              ctx.clip();
            }
            ctx.globalAlpha = (opacity / 100) * layer.opacity;
            ctx.drawImage(strokeCanvasRef.current, 0, 0);
            ctx.restore();
          }
        }
      });
    },
    [layers, config, activeLayerIndex, selection, opacity]
  );

  const pushHistory = useCallback(
    (targetLayers: DrawLayer[], activeIdx: number, cfg: CanvasConfig) => {
      const snapshot: HistorySnapshot = {
        width: cfg.size,
        height: cfg.size,
        activeLayerIndex: activeIdx,
        layers: targetLayers.map((l) => {
          const ctx = l.canvas.getContext('2d', { willReadFrequently: true })!;
          return {
            id: l.id,
            name: l.name,
            visible: l.visible,
            opacity: l.opacity,
            imageData: ctx.getImageData(0, 0, cfg.size, cfg.size),
          };
        }),
      };

      const sliced = historyRef.current.slice(0, historyIndexRef.current + 1);
      sliced.push(snapshot);
      if (sliced.length > 30) {
        sliced.shift();
      }
      historyRef.current = sliced;
      historyIndexRef.current = sliced.length - 1;
      setHistoryIndex(historyIndexRef.current);
    },
    []
  );

  const commitFloatingSelection = useCallback(
    (clearSelectionAfter: boolean, pushHist = true) => {
      const floating = floatingRef.current;
      if (!floating) {
        if (clearSelectionAfter) {
          setSelection(null);
          setFloatingOffset({ x: 0, y: 0 });
        }
        return false;
      }

      const activeLayer = layers[activeLayerIndex];
      if (activeLayer) {
        const ctx = activeLayer.canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = config.type === 'smooth';
          ctx.drawImage(floating.canvas, floating.offsetX, floating.offsetY);
        }
      }

      const nextSel = clearSelectionAfter
        ? null
        : shiftSelection(floating.originSelection, floating.offsetX, floating.offsetY);

      floatingRef.current = null;
      setFloatingOffset({ x: 0, y: 0 });
      setSelection(nextSel);
      compositeLayers(layers, config, activeLayerIndex, nextSel);
      if (pushHist) {
        pushHistory(layers, activeLayerIndex, config);
      }
      return true;
    },
    [layers, activeLayerIndex, config, compositeLayers, pushHistory]
  );

  useEffect(() => {
    const baseLayer: DrawLayer = {
      id: 'layer-1',
      name: 'Layer 1',
      visible: true,
      opacity: 1,
      canvas: createOffscreenCanvas(initialConfig.size, initialConfig.size),
    };

    if (editingAsset?.dataUrl) {
      const img = new Image();
      img.onload = () => {
        const ctx = baseLayer.canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = initialConfig.type === 'smooth';
          ctx.drawImage(img, 0, 0, initialConfig.size, initialConfig.size);
        }
        const nextLayers = [baseLayer];
        setLayers(nextLayers);
        setActiveLayerIndex(0);
        compositeLayers(nextLayers, initialConfig, 0, null);
        historyRef.current = [];
        historyIndexRef.current = -1;
        pushHistory(nextLayers, 0, initialConfig);
      };
      img.src = editingAsset.dataUrl;
    } else {
      const nextLayers = [baseLayer];
      setLayers(nextLayers);
      setActiveLayerIndex(0);
      compositeLayers(nextLayers, initialConfig, 0, null);
      historyRef.current = [];
      historyIndexRef.current = -1;
      pushHistory(nextLayers, 0, initialConfig);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    compositeLayers(layers, config, activeLayerIndex, selection);
  }, [layers, config, activeLayerIndex, selection, compositeLayers]);

  const applySnapshot = useCallback(
    (snapshot: HistorySnapshot) => {
      floatingRef.current = null;
      setFloatingOffset({ x: 0, y: 0 });
      setSelection(null);
      setSelectionDraft(null);
      const restoredLayers: DrawLayer[] = snapshot.layers.map((l) => {
        const c = createOffscreenCanvas(snapshot.width, snapshot.height);
        const ctx = c.getContext('2d');
        ctx?.putImageData(l.imageData, 0, 0);
        return {
          id: l.id,
          name: l.name,
          visible: l.visible,
          opacity: l.opacity ?? 1,
          canvas: c,
        };
      });
      const nextIdx = Math.min(snapshot.activeLayerIndex, restoredLayers.length - 1);
      setConfig((prev) => ({ ...prev, size: snapshot.width }));
      setLayers(restoredLayers);
      setActiveLayerIndex(nextIdx);
      compositeLayers(restoredLayers, { ...config, size: snapshot.width }, nextIdx, null);
    },
    [compositeLayers, config]
  );

  const handleUndo = useCallback(() => {
    if (floatingRef.current) {
      commitFloatingSelection(true, false);
    }
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    setHistoryIndex(historyIndexRef.current);
    applySnapshot(historyRef.current[historyIndexRef.current]);
  }, [applySnapshot, commitFloatingSelection]);

  const handleRedo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    setHistoryIndex(historyIndexRef.current);
    applySnapshot(historyRef.current[historyIndexRef.current]);
  }, [applySnapshot]);

  const liftSelectionToFloating = useCallback(
    (activeLayer: DrawLayer, region: SelectionRegion) => {
      const floatingCanvas = createOffscreenCanvas(config.size, config.size);
      const fCtx = floatingCanvas.getContext('2d');
      const aCtx = activeLayer.canvas.getContext('2d');
      if (!fCtx || !aCtx) return;

      fCtx.save();
      applySelectionPath(fCtx, region);
      fCtx.clip();
      fCtx.drawImage(activeLayer.canvas, 0, 0);
      fCtx.restore();

      aCtx.save();
      applySelectionPath(aCtx, region);
      aCtx.clip();
      aCtx.clearRect(0, 0, config.size, config.size);
      aCtx.restore();

      floatingRef.current = {
        canvas: floatingCanvas,
        offsetX: 0,
        offsetY: 0,
        originSelection: region,
      };
      setFloatingOffset({ x: 0, y: 0 });
    },
    [config.size]
  );

  const handleCopySelection = useCallback(() => {
    if (!selection) return;
    const activeLayer = layers[activeLayerIndex];
    if (!activeLayer) return;

    const floating = floatingRef.current;
    const offX = floating ? floating.offsetX : 0;
    const offY = floating ? floating.offsetY : 0;
    const bounds = getSelectionBounds(selection, offX, offY);

    const bx = Math.max(0, Math.floor(bounds.x));
    const by = Math.max(0, Math.floor(bounds.y));
    const bx2 = Math.min(config.size, Math.ceil(bounds.x + bounds.width));
    const by2 = Math.min(config.size, Math.ceil(bounds.y + bounds.height));
    const bw = Math.max(1, bx2 - bx);
    const bh = Math.max(1, by2 - by);

    const clipCanvas = createOffscreenCanvas(bw, bh);
    const cCtx = clipCanvas.getContext('2d');
    if (!cCtx) return;

    cCtx.save();
    cCtx.translate(-bx, -by);
    applySelectionPath(cCtx, selection, offX, offY);
    cCtx.clip();
    if (floating) {
      cCtx.drawImage(floating.canvas, floating.offsetX, floating.offsetY);
    } else {
      cCtx.drawImage(activeLayer.canvas, 0, 0);
    }
    cCtx.restore();

    clipboardRef.current = clipCanvas;
    setHasClipboard(true);
  }, [selection, layers, activeLayerIndex, config.size]);

  const handleDeleteSelection = useCallback(() => {
    if (!selection) return;
    if (floatingRef.current) {
      floatingRef.current = null;
      setFloatingOffset({ x: 0, y: 0 });
      setSelection(null);
      compositeLayers(layers, config, activeLayerIndex, null);
      pushHistory(layers, activeLayerIndex, config);
      return;
    }

    const activeLayer = layers[activeLayerIndex];
    if (!activeLayer) return;
    const ctx = activeLayer.canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    applySelectionPath(ctx, selection);
    ctx.clip();
    ctx.clearRect(0, 0, config.size, config.size);
    ctx.restore();

    setSelection(null);
    compositeLayers(layers, config, activeLayerIndex, null);
    pushHistory(layers, activeLayerIndex, config);
  }, [selection, layers, activeLayerIndex, config, compositeLayers, pushHistory]);

  const handleCutSelection = useCallback(() => {
    if (!selection) return;
    handleCopySelection();
    handleDeleteSelection();
  }, [selection, handleCopySelection, handleDeleteSelection]);

  const handlePasteClipboard = useCallback(() => {
    const clip = clipboardRef.current;
    if (!clip) return;

    if (floatingRef.current) {
      commitFloatingSelection(true, true);
    }

    const pasteX = Math.max(0, Math.floor((config.size - clip.width) / 2));
    const pasteY = Math.max(0, Math.floor((config.size - clip.height) / 2));

    const floatingCanvas = createOffscreenCanvas(config.size, config.size);
    const fCtx = floatingCanvas.getContext('2d');
    if (!fCtx) return;
    fCtx.imageSmoothingEnabled = config.type === 'smooth';
    fCtx.drawImage(clip, pasteX, pasteY);

    const newSelection: SelectionRegion = {
      type: 'rect',
      x: pasteX,
      y: pasteY,
      width: clip.width,
      height: clip.height,
    };

    floatingRef.current = {
      canvas: floatingCanvas,
      offsetX: 0,
      offsetY: 0,
      originSelection: newSelection,
    };
    setFloatingOffset({ x: 0, y: 0 });
    setSelection(newSelection);
    setTool('select-rect');
    compositeLayers(layers, config, activeLayerIndex, newSelection);
  }, [
    commitFloatingSelection,
    config,
    layers,
    activeLayerIndex,
    compositeLayers,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (showUnsavedPrompt) {
          setShowUnsavedPrompt(false);
          return;
        }
        if (showColorPopover || showLayersPopover) {
          setShowColorPopover(false);
          setShowLayersPopover(false);
          return;
        }
        if (selection || floatingRef.current) {
          commitFloatingSelection(true, true);
          return;
        }
        if (!isSizeModalOpen) {
          if (hasUnsavedChanges) setShowUnsavedPrompt(true);
          else onClose();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveDrawingRef.current();
        return;
      }

      if (isInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && selection) {
        e.preventDefault();
        handleCopySelection();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'x' && selection) {
        e.preventDefault();
        handleCutSelection();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && hasClipboard) {
        e.preventDefault();
        handlePasteClipboard();
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selection) {
        e.preventDefault();
        handleDeleteSelection();
        return;
      }

      if (
        selection &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)
      ) {
        e.preventDefault();
        const activeLayer = layers[activeLayerIndex];
        if (!activeLayer) return;
        if (!floatingRef.current) {
          liftSelectionToFloating(activeLayer, selection);
        }
        const step = e.shiftKey ? 4 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        if (floatingRef.current) {
          floatingRef.current.offsetX += dx;
          floatingRef.current.offsetY += dy;
          setFloatingOffset({
            x: floatingRef.current.offsetX,
            y: floatingRef.current.offsetY,
          });
          compositeLayers(layers, config, activeLayerIndex, selection);
        }
        return;
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const lower = e.key.toLowerCase();
        const commitIfFloating = (next: DrawTool) => {
          if (floatingRef.current && next !== 'select-rect' && next !== 'select-lasso') {
            commitFloatingSelection(false, true);
          }
          setTool(next);
        };
        if (lower === 'p') commitIfFloating('pencil');
        else if (lower === 'f' || lower === 'b') commitIfFloating('bucket');
        else if (lower === 'c') commitIfFloating('circle');
        else if (lower === 'r') commitIfFloating('rect');
        else if (lower === 'e') commitIfFloating('eraser');
        else if (lower === 'i') commitIfFloating('eyedropper');
        else if (lower === 's') commitIfFloating('select-rect');
        else if (lower === 'l') commitIfFloating('select-lasso');
        else if (e.key === '[') setBrushSize((s) => Math.max(1, s - 1));
        else if (e.key === ']') setBrushSize((s) => Math.min(24, s + 1));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showColorPopover,
    showLayersPopover,
    showUnsavedPrompt,
    isSizeModalOpen,
    hasUnsavedChanges,
    onClose,
    selection,
    hasClipboard,
    layers,
    activeLayerIndex,
    config,
    commitFloatingSelection,
    handleUndo,
    handleRedo,
    handleCopySelection,
    handleCutSelection,
    handlePasteClipboard,
    handleDeleteSelection,
    liftSelectionToFloating,
    compositeLayers,
  ]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = displayCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const drawStrokeSegment = (
    ctx: CanvasRenderingContext2D,
    from: Point,
    to: Point,
    strokeColor: string,
    isErase: boolean
  ) => {
    ctx.save();
    ctx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over';
    ctx.fillStyle = strokeColor;

    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y)));
    const half = Math.floor(brushSize / 2);

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = Math.floor(from.x + (to.x - from.x) * t) - half;
      const py = Math.floor(from.y + (to.y - from.y) * t) - half;
      if (config.type === 'pixel') {
        ctx.fillRect(px, py, brushSize, brushSize);
      } else {
        ctx.beginPath();
        ctx.arc(px + brushSize / 2, py + brushSize / 2, brushSize / 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  };

  const drawShape = (
    ctx: CanvasRenderingContext2D,
    shapeTool: 'rect' | 'circle',
    start: Point,
    end: Point,
    strokeColor: string,
    isErase: boolean
  ) => {
    ctx.save();
    ctx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over';
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = brushSize;

    if (shapeTool === 'rect') {
      const rx = Math.round(Math.min(start.x, end.x));
      const ry = Math.round(Math.min(start.y, end.y));
      const rw = Math.round(Math.abs(end.x - start.x));
      const rh = Math.round(Math.abs(end.y - start.y));
      ctx.strokeRect(rx, ry, rw, rh);
    } else {
      const cx = (start.x + end.x) / 2;
      const cy = (start.y + end.y) / 2;
      const rx = Math.abs(end.x - start.x) / 2;
      const ry = Math.abs(end.y - start.y) / 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  };

  const ensureStrokeCanvas = () => {
    if (
      !strokeCanvasRef.current ||
      strokeCanvasRef.current.width !== config.size ||
      strokeCanvasRef.current.height !== config.size
    ) {
      strokeCanvasRef.current = createOffscreenCanvas(config.size, config.size);
    }
    const ctx = strokeCanvasRef.current.getContext('2d', { willReadFrequently: true });
    ctx?.clearRect(0, 0, config.size, config.size);
    return { canvas: strokeCanvasRef.current, ctx };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const activeLayer = layers[activeLayerIndex];
    if (!activeLayer) return;

    if (showColorPopover) setShowColorPopover(false);
    if (showLayersPopover) setShowLayersPopover(false);

    const pt = getCanvasPoint(e);

    if (tool === 'eyedropper') {
      const displayCtx = displayCanvasRef.current?.getContext('2d', {
        willReadFrequently: true,
      });
      if (displayCtx) {
        const px = Math.max(0, Math.min(config.size - 1, Math.floor(pt.x)));
        const py = Math.max(0, Math.min(config.size - 1, Math.floor(pt.y)));
        const data = displayCtx.getImageData(px, py, 1, 1).data;
        if (data[3] > 0) {
          setColor(rgbaToHex(data[0], data[1], data[2]));
          setOpacity(Math.max(1, Math.round((data[3] / 255) * 100)));
        } else {
          setOpacity(0);
        }
      }
      setTool('pencil');
      return;
    }

    if (tool === 'select-rect' || tool === 'select-lasso') {
      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      const floating = floatingRef.current;
      const offX = floating ? floating.offsetX : 0;
      const offY = floating ? floating.offsetY : 0;

      if (selection && pointInSelection(pt, selection, offX, offY)) {
        if (!floating) {
          liftSelectionToFloating(activeLayer, selection);
        }
        selectionModeRef.current = 'move';
        moveStartRef.current = {
          pt,
          startOffsetX: floatingRef.current?.offsetX ?? 0,
          startOffsetY: floatingRef.current?.offsetY ?? 0,
        };
        compositeLayers(layers, config, activeLayerIndex, selection);
        return;
      }

      if (floatingRef.current) {
        commitFloatingSelection(true, true);
      }

      selectionStartRef.current = pt;
      if (tool === 'select-rect') {
        selectionModeRef.current = 'create-rect';
        const sx = config.type === 'pixel' ? Math.round(pt.x) : pt.x;
        const sy = config.type === 'pixel' ? Math.round(pt.y) : pt.y;
        setSelectionDraft({ type: 'rect', x: sx, y: sy, width: 0, height: 0 });
      } else {
        selectionModeRef.current = 'create-lasso';
        lassoPointsRef.current = [pt];
        setSelectionDraft({
          type: 'lasso',
          points: [pt],
          bounds: { x: pt.x, y: pt.y, width: 0, height: 0 },
        });
      }
      return;
    }

    if (floatingRef.current) {
      commitFloatingSelection(false, true);
    }

    if (tool === 'bucket') {
      const mask = buildSelectionMask(config.size, selection);
      const changed = floodFillCanvas(
        activeLayer.canvas,
        pt.x,
        pt.y,
        color,
        opacity,
        mask
      );
      if (changed) {
        compositeLayers(layers, config, activeLayerIndex, selection);
        pushHistory(layers, activeLayerIndex, config);
      }
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    lastPointRef.current = pt;

    const layerCtx = activeLayer.canvas.getContext('2d', { willReadFrequently: true });
    if (!layerCtx) return;

    const isEraseAction = tool === 'eraser' || opacity === 0;

    if (tool === 'pencil' || tool === 'eraser') {
      if (isEraseAction) {
        layerCtx.save();
        if (selection) {
          applySelectionPath(layerCtx, selection);
          layerCtx.clip();
        }
        drawStrokeSegment(layerCtx, pt, pt, '#000000', true);
        layerCtx.restore();
        isStrokePreviewActiveRef.current = false;
      } else {
        const { ctx: sCtx } = ensureStrokeCanvas();
        if (sCtx) {
          drawStrokeSegment(sCtx, pt, pt, color, false);
          isStrokePreviewActiveRef.current = true;
        }
      }
      compositeLayers(layers, config, activeLayerIndex, selection);
    } else if (tool === 'circle' || tool === 'rect') {
      shapeStartRef.current = pt;
      if (isEraseAction) {
        shapePreviewRef.current = layerCtx.getImageData(0, 0, config.size, config.size);
        isStrokePreviewActiveRef.current = false;
      } else {
        ensureStrokeCanvas();
        isStrokePreviewActiveRef.current = true;
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const activeLayer = layers[activeLayerIndex];
    if (!activeLayer) return;

    const pt = getCanvasPoint(e);

    if (selectionModeRef.current === 'move' && moveStartRef.current && floatingRef.current) {
      const rawDx = pt.x - moveStartRef.current.pt.x;
      const rawDy = pt.y - moveStartRef.current.pt.y;
      const nextOffX =
        config.type === 'pixel'
          ? Math.round(moveStartRef.current.startOffsetX + rawDx)
          : moveStartRef.current.startOffsetX + rawDx;
      const nextOffY =
        config.type === 'pixel'
          ? Math.round(moveStartRef.current.startOffsetY + rawDy)
          : moveStartRef.current.startOffsetY + rawDy;
      floatingRef.current.offsetX = nextOffX;
      floatingRef.current.offsetY = nextOffY;
      setFloatingOffset({ x: nextOffX, y: nextOffY });
      compositeLayers(layers, config, activeLayerIndex, selection);
      return;
    }

    if (selectionModeRef.current === 'create-rect' && selectionStartRef.current) {
      const start = selectionStartRef.current;
      const x1 = Math.max(0, Math.min(config.size, Math.min(start.x, pt.x)));
      const y1 = Math.max(0, Math.min(config.size, Math.min(start.y, pt.y)));
      const x2 = Math.max(0, Math.min(config.size, Math.max(start.x, pt.x)));
      const y2 = Math.max(0, Math.min(config.size, Math.max(start.y, pt.y)));

      const rx = config.type === 'pixel' ? Math.floor(x1) : x1;
      const ry = config.type === 'pixel' ? Math.floor(y1) : y1;
      const rx2 = config.type === 'pixel' ? Math.ceil(x2) : x2;
      const ry2 = config.type === 'pixel' ? Math.ceil(y2) : y2;

      setSelectionDraft({
        type: 'rect',
        x: rx,
        y: ry,
        width: Math.max(0, rx2 - rx),
        height: Math.max(0, ry2 - ry),
      });
      return;
    }

    if (selectionModeRef.current === 'create-lasso') {
      const clamped: Point = {
        x: Math.max(0, Math.min(config.size, pt.x)),
        y: Math.max(0, Math.min(config.size, pt.y)),
      };
      const pts = lassoPointsRef.current;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(clamped.x - last.x, clamped.y - last.y) >= 0.75) {
        const nextPts = [...pts, clamped];
        lassoPointsRef.current = nextPts;
        let minX = nextPts[0].x;
        let minY = nextPts[0].y;
        let maxX = nextPts[0].x;
        let maxY = nextPts[0].y;
        for (const p of nextPts) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        setSelectionDraft({
          type: 'lasso',
          points: nextPts,
          bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
        });
      }
      return;
    }

    const layerCtx = activeLayer.canvas.getContext('2d', { willReadFrequently: true });
    if (!layerCtx) return;

    const isEraseAction = tool === 'eraser' || opacity === 0;

    if (tool === 'pencil' || tool === 'eraser') {
      const from = lastPointRef.current ?? pt;
      if (isEraseAction) {
        layerCtx.save();
        if (selection) {
          applySelectionPath(layerCtx, selection);
          layerCtx.clip();
        }
        drawStrokeSegment(layerCtx, from, pt, '#000000', true);
        layerCtx.restore();
      } else {
        const sCtx = strokeCanvasRef.current?.getContext('2d', {
          willReadFrequently: true,
        });
        if (sCtx) {
          drawStrokeSegment(sCtx, from, pt, color, false);
        }
      }
      lastPointRef.current = pt;
      compositeLayers(layers, config, activeLayerIndex, selection);
    } else if ((tool === 'circle' || tool === 'rect') && shapeStartRef.current) {
      const start = shapeStartRef.current;
      if (isEraseAction && shapePreviewRef.current) {
        layerCtx.putImageData(shapePreviewRef.current, 0, 0);
        layerCtx.save();
        if (selection) {
          applySelectionPath(layerCtx, selection);
          layerCtx.clip();
        }
        drawShape(layerCtx, tool, start, pt, '#000000', true);
        layerCtx.restore();
      } else if (strokeCanvasRef.current) {
        const sCtx = strokeCanvasRef.current.getContext('2d');
        if (sCtx) {
          sCtx.clearRect(0, 0, config.size, config.size);
          drawShape(sCtx, tool, start, pt, color, false);
        }
      }
      compositeLayers(layers, config, activeLayerIndex, selection);
    }
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    if (selectionModeRef.current === 'create-rect') {
      const draft = selectionDraft;
      selectionModeRef.current = 'none';
      selectionStartRef.current = null;
      setSelectionDraft(null);
      if (draft && draft.type === 'rect' && draft.width >= 1 && draft.height >= 1) {
        setSelection(draft);
      } else {
        setSelection(null);
      }
      return;
    }

    if (selectionModeRef.current === 'create-lasso') {
      const draft = selectionDraft;
      selectionModeRef.current = 'none';
      selectionStartRef.current = null;
      lassoPointsRef.current = [];
      setSelectionDraft(null);
      if (
        draft &&
        draft.type === 'lasso' &&
        draft.points.length >= 3 &&
        draft.bounds.width >= 2 &&
        draft.bounds.height >= 2
      ) {
        setSelection(draft);
      } else {
        setSelection(null);
      }
      return;
    }

    if (selectionModeRef.current === 'move') {
      selectionModeRef.current = 'none';
      moveStartRef.current = null;
      return;
    }

    const activeLayer = layers[activeLayerIndex];
    if (activeLayer && isStrokePreviewActiveRef.current && strokeCanvasRef.current) {
      const layerCtx = activeLayer.canvas.getContext('2d');
      if (layerCtx) {
        layerCtx.save();
        if (selection) {
          applySelectionPath(layerCtx, selection);
          layerCtx.clip();
        }
        layerCtx.globalAlpha = opacity / 100;
        layerCtx.drawImage(strokeCanvasRef.current, 0, 0);
        layerCtx.restore();
      }
      const sCtx = strokeCanvasRef.current.getContext('2d');
      sCtx?.clearRect(0, 0, config.size, config.size);
    }

    isStrokePreviewActiveRef.current = false;
    lastPointRef.current = null;
    shapeStartRef.current = null;
    shapePreviewRef.current = null;
    compositeLayers(layers, config, activeLayerIndex, selection);
    pushHistory(layers, activeLayerIndex, config);
  };

  const handleImportImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (floatingRef.current) commitFloatingSelection(true, false);
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        const activeLayer = layers[activeLayerIndex];
        if (!activeLayer) return;
        const ctx = activeLayer.canvas.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = config.type === 'smooth';
        ctx.drawImage(img, 0, 0, config.size, config.size);
        compositeLayers(layers, config, activeLayerIndex, selection);
        pushHistory(layers, activeLayerIndex, config);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const handleResizeConfig = (nextConfig: CanvasConfig) => {
    setIsSizeModalOpen(false);
    if (floatingRef.current) commitFloatingSelection(true, false);
    setSelection(null);
    if (nextConfig.size !== config.size) {
      const resizedLayers = layers.map((l) => {
        const c = createOffscreenCanvas(nextConfig.size, nextConfig.size);
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = nextConfig.type === 'smooth';
          ctx.drawImage(l.canvas, 0, 0, nextConfig.size, nextConfig.size);
        }
        return { ...l, canvas: c };
      });
      setConfig(nextConfig);
      setLayers(resizedLayers);
      compositeLayers(resizedLayers, nextConfig, activeLayerIndex, null);
      pushHistory(resizedLayers, activeLayerIndex, nextConfig);
    } else {
      setConfig(nextConfig);
    }
  };

  const handleAddLayer = () => {
    if (floatingRef.current) commitFloatingSelection(true, false);
    const newLayer: DrawLayer = {
      id: `layer-${Date.now()}`,
      name: `Layer ${layers.length + 1}`,
      visible: true,
      opacity: 1,
      canvas: createOffscreenCanvas(config.size, config.size),
    };
    const nextLayers = [...layers, newLayer];
    const nextIndex = nextLayers.length - 1;
    setLayers(nextLayers);
    setActiveLayerIndex(nextIndex);
    pushHistory(nextLayers, nextIndex, config);
  };

  const handleToggleLayerVisibility = (idx: number) => {
    const nextLayers = layers.map((l, i) =>
      i === idx ? { ...l, visible: !l.visible } : l
    );
    setLayers(nextLayers);
    compositeLayers(nextLayers, config, activeLayerIndex, selection);
  };

  const handleChangeLayerOpacity = (idx: number, nextOpacity: number) => {
    const clamped = Math.max(0, Math.min(1, nextOpacity));
    const nextLayers = layers.map((l, i) =>
      i === idx ? { ...l, opacity: clamped } : l
    );
    setLayers(nextLayers);
    compositeLayers(nextLayers, config, activeLayerIndex, selection);
  };

  const handleDeleteLayer = (idx: number) => {
    if (layers.length <= 1) return;
    if (floatingRef.current) commitFloatingSelection(true, false);
    const nextLayers = layers.filter((_, i) => i !== idx);
    const nextIdx = Math.min(activeLayerIndex, nextLayers.length - 1);
    setLayers(nextLayers);
    setActiveLayerIndex(nextIdx);
    compositeLayers(nextLayers, config, nextIdx, selection);
    pushHistory(nextLayers, nextIdx, config);
  };

  const handleSaveColorToPalette = (hex: string, alphaPercent: number) => {
    const normalized = hex.toUpperCase();
    const exists = savedColors.some(
      (item) => item.hex.toUpperCase() === normalized && item.opacity === alphaPercent
    );
    if (exists) return;
    const next: SavedColor[] = [
      {
        id: `clr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        hex: normalized,
        opacity: alphaPercent,
      },
      ...savedColors,
    ];
    setSavedColors(next);
    persistSavedColors(next);
  };

  const handleDeleteSavedColor = (id: string) => {
    const next = savedColors.filter((item) => item.id !== id);
    setSavedColors(next);
    persistSavedColors(next);
  };

  const handleSaveDrawing = () => {
    if (floatingRef.current) {
      commitFloatingSelection(true, false);
    }
    const output = createOffscreenCanvas(config.size, config.size);
    const ctx = output.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = config.type === 'smooth';
      for (const layer of layers) {
        if (layer.visible) {
          ctx.save();
          ctx.globalAlpha = layer.opacity;
          ctx.drawImage(layer.canvas, 0, 0);
          ctx.restore();
        }
      }
    }
    onSave({
      id: editingAsset?.id,
      name: name.trim() || 'Untitled Drawing',
      dataUrl: output.toDataURL('image/png'),
      width: config.size,
      height: config.size,
      canvasType: config.type,
      cellsX: config.cellsX,
      cellsY: config.cellsY,
    });
  };
  handleSaveDrawingRef.current = handleSaveDrawing;

  const handleSelectTool = (nextTool: DrawTool) => {
    if (
      floatingRef.current &&
      nextTool !== 'select-rect' &&
      nextTool !== 'select-lasso'
    ) {
      commitFloatingSelection(false, true);
    }
    setTool(nextTool);
    setShowColorPopover(false);
    setShowLayersPopover(false);
  };

  const activeSelectionToRender = selectionDraft ?? selection;
  const renderOffsetX = selectionDraft ? 0 : floatingOffset.x;
  const renderOffsetY = selectionDraft ? 0 : floatingOffset.y;
  const strokeUnit = Math.max(0.4, config.size / 260);

  return (
    <div className="fixed inset-0 z-[80] bg-[#0B0D12] text-[#E4E6F0] flex flex-col p-2 gap-2 select-none">
      <header className="h-13 px-3 sm:px-4 bg-[#171A23] ring-1 ring-white/8 rounded-[20px] flex items-center justify-between gap-3 shrink-0 shadow-md">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (hasUnsavedChanges) setShowUnsavedPrompt(true);
              else onClose();
            }}
            aria-label="Close drawing editor"
            className="m3-motion w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/8 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <input
            ref={importInputRef}
            type="file"
            accept="image/*"
            onChange={handleImportImage}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            title="Import image onto canvas"
            aria-label="Import image onto canvas"
            className="m3-motion w-8 h-8 flex items-center justify-center rounded-full text-[#DAE2F9] hover:text-white hover:bg-white/8 cursor-pointer"
          >
            <ImagePlus className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Drawing name"
            maxLength={40}
            className="w-36 sm:w-48 h-8 px-3 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#A8C7FA]"
          />
        </div>

        <div className="flex items-center gap-1 bg-[#11131A] ring-1 ring-white/8 rounded-full p-1">
          <button
            type="button"
            onClick={handleUndo}
            disabled={historyIndex <= 0}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#DAE2F9] hover:text-white hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyIndex >= historyRef.current.length - 1}
            aria-label="Redo"
            title="Redo (Ctrl+Y)"
            className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#DAE2F9] hover:text-white hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsSizeModalOpen(true)}
            aria-label="Canvas settings"
            title="Canvas Size"
            className="m3-motion w-8 h-8 flex items-center justify-center rounded-full text-[#DAE2F9] hover:text-white hover:bg-white/8 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleSaveDrawing}
            className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{hasUnsavedChanges ? 'Guardar*' : 'Done'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 relative flex items-center justify-center px-4 pt-4 pb-28 sm:p-8 overflow-hidden bg-[#11131A] ring-1 ring-white/8 rounded-[22px]">
        <div className="absolute bottom-18 left-1/2 -translate-x-1/2 sm:bottom-auto sm:left-4 sm:top-1/2 sm:translate-x-0 sm:-translate-y-1/2 z-20 bg-[#1E222E]/95 backdrop-blur-md ring-1 ring-white/12 rounded-[22px] px-3.5 py-2 sm:p-3 flex flex-row sm:flex-col items-center gap-3 sm:gap-2.5 shadow-xl">
          <div className="flex flex-row sm:flex-col items-center gap-2">
            <span className="font-mono tabular-nums text-[10px] text-[#DAE2F9] w-8 sm:w-auto text-center">
              {brushSize}px
            </span>
            <input
              type="range"
              min={1}
              max={24}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              aria-label="Brush size"
              className="m3-slider w-20 cursor-pointer"
            />
          </div>
          <div className="w-px h-5 sm:w-full sm:h-auto sm:pt-2 sm:border-t border-white/10 bg-white/10 sm:bg-transparent shrink-0 sm:hidden" aria-hidden="true" />
          <div className="sm:w-full sm:pt-2 sm:border-t border-white/10 flex flex-row sm:flex-col items-center gap-2 sm:gap-1.5">
            <span className="font-mono tabular-nums text-[10px] text-[#9CA4BA] w-8 sm:w-auto text-center">
              {opacity}%
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              aria-label="Brush opacity"
              className="m3-slider w-20 cursor-pointer"
            />
          </div>
        </div>

        <div className="relative w-full max-w-[460px] aspect-square ring-1 ring-white/15 rounded-2xl overflow-hidden bg-[#171A23] shadow-2xl">
          <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
            <defs>
              <pattern id="editor-checker" width="24" height="24" patternUnits="userSpaceOnUse">
                <rect width="12" height="12" fill="#2A2D34" />
                <rect x="12" width="12" height="12" fill="#1F2127" />
                <rect y="12" width="12" height="12" fill="#1F2127" />
                <rect x="12" y="12" width="12" height="12" fill="#2A2D34" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#editor-checker)" />
          </svg>

          {onionSkinLayers &&
            onionSkinLayers.map((layer, idx) => (
              <img
                key={`onion-${layer.role}-${idx}`}
                src={layer.dataUrl}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                style={{
                  opacity: layer.opacity,
                  filter:
                    layer.role === 'prev'
                      ? 'sepia(0.85) hue-rotate(170deg) saturate(2.4)'
                      : 'sepia(0.85) hue-rotate(85deg) saturate(2.1)',
                }}
                className={`absolute inset-0 w-full h-full object-contain pointer-events-none z-[5] ${
                  config.type === 'pixel' ? '[image-rendering:pixelated]' : ''
                }`}
              />
            ))}

          <canvas
            ref={displayCanvasRef}
            width={config.size}
            height={config.size}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`relative z-10 w-full h-full block touch-none ${
              tool === 'select-rect' || tool === 'select-lasso'
                ? 'cursor-crosshair'
                : 'cursor-crosshair'
            } ${config.type === 'pixel' ? '[image-rendering:pixelated]' : ''}`}
          />

          {(config.cellsX > 1 || config.cellsY > 1) && (
            <svg
              className="absolute inset-0 w-full h-full z-20 pointer-events-none"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {Array.from({ length: config.cellsX - 1 }).map((_, idx) => {
                const x = ((idx + 1) / config.cellsX) * 100;
                return (
                  <line
                    key={`cell-x-${idx}`}
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={100}
                    stroke="rgba(255,255,255,0.35)"
                    strokeWidth="0.4"
                    strokeDasharray="1.5 1.5"
                  />
                );
              })}
              {Array.from({ length: config.cellsY - 1 }).map((_, idx) => {
                const y = ((idx + 1) / config.cellsY) * 100;
                return (
                  <line
                    key={`cell-y-${idx}`}
                    x1={0}
                    y1={y}
                    x2={100}
                    y2={y}
                    stroke="rgba(255,255,255,0.35)"
                    strokeWidth="0.4"
                    strokeDasharray="1.5 1.5"
                  />
                );
              })}
            </svg>
          )}

          {activeSelectionToRender && (
            <svg
              className="absolute inset-0 w-full h-full z-20 pointer-events-none"
              viewBox={`0 0 ${config.size} ${config.size}`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {activeSelectionToRender.type === 'rect' ? (
                <>
                  <rect
                    x={activeSelectionToRender.x + renderOffsetX}
                    y={activeSelectionToRender.y + renderOffsetY}
                    width={activeSelectionToRender.width}
                    height={activeSelectionToRender.height}
                    fill="rgba(255,255,255,0.06)"
                    stroke="rgba(0,0,0,0.85)"
                    strokeWidth={strokeUnit * 1.4}
                  />
                  <rect
                    x={activeSelectionToRender.x + renderOffsetX}
                    y={activeSelectionToRender.y + renderOffsetY}
                    width={activeSelectionToRender.width}
                    height={activeSelectionToRender.height}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={strokeUnit}
                    strokeDasharray={`${strokeUnit * 3} ${strokeUnit * 2}`}
                  />
                </>
              ) : (
                <>
                  <polygon
                    points={activeSelectionToRender.points
                      .map((p) => `${p.x + renderOffsetX},${p.y + renderOffsetY}`)
                      .join(' ')}
                    fill="rgba(255,255,255,0.06)"
                    stroke="rgba(0,0,0,0.85)"
                    strokeWidth={strokeUnit * 1.4}
                    strokeLinejoin="round"
                  />
                  <polygon
                    points={activeSelectionToRender.points
                      .map((p) => `${p.x + renderOffsetX},${p.y + renderOffsetY}`)
                      .join(' ')}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={strokeUnit}
                    strokeDasharray={`${strokeUnit * 3} ${strokeUnit * 2}`}
                    strokeLinejoin="round"
                  />
                </>
              )}
            </svg>
          )}
        </div>

        {(selection || hasClipboard) && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1 bg-[#1E222E]/95 backdrop-blur-md ring-1 ring-white/12 rounded-full shadow-xl">
            {selection && (
              <>
                <button
                  type="button"
                  onClick={handleCutSelection}
                  title="Cut selection (Ctrl+X)"
                  className="m3-motion inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium text-[#DAE2F9] hover:text-white hover:bg-white/10 rounded-full whitespace-nowrap cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Cut</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopySelection}
                  title="Copy selection (Ctrl+C)"
                  className="m3-motion inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium text-[#DAE2F9] hover:text-white hover:bg-white/10 rounded-full whitespace-nowrap cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy</span>
                </button>
              </>
            )}

            {hasClipboard && (
              <button
                type="button"
                onClick={handlePasteClipboard}
                title="Paste (Ctrl+V)"
                className="m3-motion inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium text-[#DAE2F9] hover:text-white hover:bg-white/10 rounded-full whitespace-nowrap cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Paste</span>
              </button>
            )}

            {selection && (
              <>
                <button
                  type="button"
                  onClick={handleDeleteSelection}
                  title="Clear selection (Delete)"
                  className="m3-motion inline-flex items-center gap-1 h-7 px-2.5 text-[11px] font-medium text-[#FFDAD6] hover:bg-[#5C1E24]/70 rounded-full whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
                <div className="w-px h-4 bg-white/12 mx-0.5" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => commitFloatingSelection(true, true)}
                  title="Deselect (Esc)"
                  className="m3-motion m3-press inline-flex items-center gap-1 h-7 px-3 text-[11px] font-semibold bg-[#A8C7FA] text-[#062E6F] hover:bg-[#C2D8FC] rounded-full whitespace-nowrap cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Deselect</span>
                </button>
              </>
            )}
          </div>
        )}

        {showColorPopover && (
          <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30">
            <ColorPickerPopover
              color={color}
              opacity={opacity}
              savedColors={savedColors}
              onChangeColor={setColor}
              onChangeOpacity={setOpacity}
              onSaveColor={handleSaveColorToPalette}
              onDeleteSavedColor={handleDeleteSavedColor}
              onActivateEyedropper={() => {
                setTool('eyedropper');
                setShowColorPopover(false);
              }}
              onClose={() => setShowColorPopover(false)}
            />
          </div>
        )}

        {showLayersPopover && (
          <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-68 bg-[#1E222E] ring-1 ring-white/12 rounded-[24px] overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-2.5 bg-[#242938] border-b border-white/8">
              <span className="font-display text-xs font-semibold text-white">Layers</span>
              <button
                type="button"
                onClick={handleAddLayer}
                aria-label="Add layer"
                className="m3-motion m3-press inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#A8C7FA] hover:bg-[#C2D8FC] rounded-full text-[#062E6F] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add</span>
              </button>
            </div>
            <ul className="divide-y divide-white/8 max-h-56 overflow-y-auto">
              {[...layers].reverse().map((layer, revIdx) => {
                const actualIdx = layers.length - 1 - revIdx;
                const isActive = actualIdx === activeLayerIndex;
                return (
                  <li
                    key={layer.id}
                    onClick={() => {
                      if (floatingRef.current && actualIdx !== activeLayerIndex) {
                        commitFloatingSelection(true, true);
                      }
                      setActiveLayerIndex(actualIdx);
                    }}
                    className={`m3-motion px-3.5 py-2.5 space-y-1.5 text-xs cursor-pointer ${
                      isActive ? 'bg-[#244075]/55 text-white' : 'text-[#9CA4BA] hover:bg-white/6'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{layer.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleLayerVisibility(actualIdx);
                          }}
                          aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                          className="p-1 rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          {layer.visible ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {layers.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteLayer(actualIdx);
                            }}
                            aria-label="Delete layer"
                            className="p-1 rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24]/70 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-2"
                    >
                      <span className="text-[10px] text-[#9CA4BA]">Opacity</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(layer.opacity * 100)}
                        onChange={(e) =>
                          handleChangeLayerOpacity(actualIdx, Number(e.target.value) / 100)
                        }
                        aria-label={`${layer.name} opacity`}
                        className="m3-slider flex-1 cursor-pointer"
                      />
                      <span className="w-8 text-right font-mono tabular-nums text-[10px] text-[#DAE2F9]">
                        {Math.round(layer.opacity * 100)}%
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1.5 bg-[#1E222E]/95 backdrop-blur-md ring-1 ring-white/12 rounded-full max-w-[calc(100vw-1rem)] overflow-x-auto shadow-2xl">
          {(
            [
              { id: 'pencil', label: 'Pencil', icon: Pencil },
              { id: 'bucket', label: 'Fill', icon: PaintBucket },
              { id: 'circle', label: 'Circle', icon: Circle },
              { id: 'rect', label: 'Rectangle', icon: Square },
              { id: 'eraser', label: 'Eraser', icon: Eraser },
              { id: 'eyedropper', label: 'Eyedropper', icon: Pipette },
              { id: 'select-rect', label: 'Box Select', icon: SquareDashed },
              { id: 'select-lasso', label: 'Lasso Select', icon: Lasso },
            ] as { id: DrawTool; label: string; icon: typeof Pencil }[]
          ).map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTool(item.id)}
                aria-label={item.label}
                title={item.label}
                className={`m3-motion w-9 h-9 shrink-0 flex items-center justify-center rounded-full cursor-pointer ${
                  active
                    ? 'bg-[#A8C7FA] text-[#062E6F] shadow-sm'
                    : 'text-[#DAE2F9] hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </button>
            );
          })}

          <div className="w-px h-6 bg-white/12 mx-0.5 shrink-0" aria-hidden="true" />

          <button
            type="button"
            onClick={() => {
              setShowColorPopover((v) => !v);
              setShowLayersPopover(false);
            }}
            aria-label="Color and opacity picker"
            title={`Color ${color} (${opacity}%)`}
            className={`m3-motion w-9 h-9 shrink-0 flex items-center justify-center rounded-full cursor-pointer ${
              showColorPopover ? 'bg-[#244075]' : 'hover:bg-white/10'
            }`}
          >
            <span className="relative w-4 h-4 rounded-full ring-1 ring-white/70 overflow-hidden block">
              <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                <defs>
                  <pattern id="btn-swatch-chk" width="6" height="6" patternUnits="userSpaceOnUse">
                    <rect width="3" height="3" fill="#4B5563" />
                    <rect x="3" width="3" height="3" fill="#1F2937" />
                    <rect y="3" width="3" height="3" fill="#1F2937" />
                    <rect x="3" y="3" width="3" height="3" fill="#4B5563" />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#btn-swatch-chk)" />
              </svg>
              <span
                style={{ backgroundColor: hexWithAlphaCss(color, opacity) }}
                className="absolute inset-0 block"
              />
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowLayersPopover((v) => !v);
              setShowColorPopover(false);
            }}
            aria-label="Layers"
            title="Layers"
            className={`m3-motion w-9 h-9 shrink-0 flex items-center justify-center rounded-full cursor-pointer ${
              showLayersPopover
                ? 'bg-[#244075] text-[#D6E3FF]'
                : 'text-[#DAE2F9] hover:text-white hover:bg-white/10'
            }`}
          >
            <Layers className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <CanvasSizeModal
        isOpen={isSizeModalOpen}
        initialConfig={config}
        title="Canvas Settings"
        onClose={() => setIsSizeModalOpen(false)}
        onConfirm={handleResizeConfig}
      />

      <UnsavedChangesModal
        isOpen={showUnsavedPrompt}
        targetLabel={`el dibujo "${name.trim() || 'New Drawing'}"`}
        saveLabel="Guardar y cerrar"
        onSaveAndExit={() => {
          setShowUnsavedPrompt(false);
          handleSaveDrawing();
        }}
        onDiscard={() => {
          setShowUnsavedPrompt(false);
          onClose();
        }}
        onCancel={() => setShowUnsavedPrompt(false)}
      />
    </div>
  );
}
