import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Gamepad2,
  Hand,
  Images,
  Layers,
  Magnet,
  Monitor,
  MousePointerClick,
  Pencil,
  Plus,
  Save,
  Search,
  Settings,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import type { CanvasConfig, ObjectScript, UniversalAsset } from '../types/asset';
import type {
  GameOrientation,
  GameUiElement,
  GameUiElementType,
  GameUiLayout,
  GameVariable,
  GameVariableTable,
  TextureFilter,
  UiMoveDirection,
} from '../types/project';
import { readImageFileWithDimensions } from '../utils/audio';
import {
  cloneObjectScript,
  createObjectScript,
  normalizeObjectScripts,
} from '../utils/scripts';
import { createUiElementPreset, getUiElementTypeLabel } from '../utils/ui';
import { CanvasSizeModal } from './CanvasSizeModal';
import { DrawingEditor } from './DrawingEditor';
import { ScriptEditorModal } from './ScriptEditorModal';
import { UnsavedChangesModal } from './UnsavedChangesModal';

interface GameUiEditorModalProps {
  isOpen: boolean;
  uiLayouts: GameUiLayout[];
  activeUiLayoutId: string;
  allAssets: UniversalAsset[];
  textureFilter: TextureFilter;
  projectOrientation?: GameOrientation;
  variables?: GameVariable[];
  variableTables?: GameVariableTable[];
  mapNames?: string[];
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onClose: () => void;
  onApply: (layouts: GameUiLayout[], activeLayoutId: string) => void;
}

type PreviewAspect = 'landscape' | 'portrait' | 'desktop';
type UiResizeDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const DEFAULT_CANVAS_CONFIG: CanvasConfig = {
  type: 'pixel',
  size: 128,
  cellsX: 1,
  cellsY: 1,
};

function MoveDirectionIcon({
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

export function GameUiEditorModal({
  isOpen,
  uiLayouts: initialLayouts,
  activeUiLayoutId: initialActiveId,
  allAssets,
  textureFilter,
  projectOrientation = 'responsive',
  variables = [],
  variableTables = [],
  mapNames = [],
  onSaveAsset,
  onClose,
  onApply,
}: GameUiEditorModalProps) {
  const [layouts, setLayouts] = useState<GameUiLayout[]>(initialLayouts);
  const [currentLayoutId, setCurrentLayoutId] = useState(initialActiveId);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [previewAspect, setPreviewAspect] = useState<PreviewAspect>(
    projectOrientation === 'portrait' ? 'portrait' : 'landscape'
  );
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [isRenamingLayout, setIsRenamingLayout] = useState(false);
  const [layoutNameInput, setLayoutNameInput] = useState('');
  const [isLayoutPopoverOpen, setIsLayoutPopoverOpen] = useState(false);
  const [isShelfCollapsed, setIsShelfCollapsed] = useState(false);
  const [openInspectorSections, setOpenInspectorSections] = useState<{
    basic: boolean;
    text: boolean;
    dimensions: boolean;
    sprite: boolean;
    scripts: boolean;
  }>({
    basic: true,
    text: true,
    dimensions: true,
    sprite: true,
    scripts: true,
  });

  const [showExistingPicker, setShowExistingPicker] = useState(false);
  const [existingSearch, setExistingSearch] = useState('');
  const [isCanvasSizeOpen, setIsCanvasSizeOpen] = useState(false);
  const [drawingConfig, setDrawingConfig] = useState<CanvasConfig | null>(null);
  const [isScriptMenuOpen, setIsScriptMenuOpen] = useState(false);
  const [activeScriptId, setActiveScriptId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [baselineSnapshot, setBaselineSnapshot] = useState('');
  const [pendingExitAction, setPendingExitAction] = useState<'close' | 'map' | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{
    mode: 'none' | 'move' | 'resize';
    resizeDir: UiResizeDir;
    elementId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  }>({
    mode: 'none',
    resizeDir: 'se',
    elementId: '',
    startClientX: 0,
    startClientY: 0,
    origX: 50,
    origY: 50,
    origW: 60,
    origH: 60,
  });

  useEffect(() => {
    if (!isOpen) return;
    const cloned = initialLayouts.map((l) => ({
      ...l,
      elements: l.elements.map((el) => ({
        ...el,
        scripts: el.scripts ? normalizeObjectScripts(el.scripts) : undefined,
      })),
    }));
    setLayouts(cloned);
    const validId = cloned.some((l) => l.id === initialActiveId)
      ? initialActiveId
      : cloned[0]?.id ?? '';
    setCurrentLayoutId(validId);
    setBaselineSnapshot(JSON.stringify({ layouts: cloned, activeId: validId }));
    setPendingExitAction(null);
    setSelectedElementId(null);
    setPreviewAspect(projectOrientation === 'portrait' ? 'portrait' : 'landscape');
    setIsRenamingLayout(false);
    setIsLayoutPopoverOpen(false);
    setIsShelfCollapsed(false);
    setShowExistingPicker(false);
    setIsScriptMenuOpen(false);
    setActiveScriptId(null);
    setError('');
  }, [isOpen, initialLayouts, initialActiveId, projectOrientation]);

  const activeLayout = useMemo(
    () => layouts.find((l) => l.id === currentLayoutId) ?? layouts[0] ?? null,
    [layouts, currentLayoutId]
  );

  const selectedElement = useMemo(
    () => activeLayout?.elements.find((e) => e.id === selectedElementId) ?? null,
    [activeLayout, selectedElementId]
  );

  const uiElementNames = useMemo(
    () =>
      Array.from(
        new Set(
          layouts.flatMap((l) => l.elements.map((e) => e.name.trim()).filter(Boolean))
        )
      ),
    [layouts]
  );

  const drawingAssets = useMemo(() => {
    const imgs = allAssets.filter((a) => a.kind === 'image');
    const q = existingSearch.trim().toLowerCase();
    if (!q) return imgs;
    return imgs.filter((a) => a.name.toLowerCase().includes(q));
  }, [allAssets, existingSearch]);

  const imagesById = useMemo(() => {
    const map = new Map<string, UniversalAsset>();
    for (const a of allAssets) {
      if (a.kind === 'image') map.set(a.id, a);
    }
    return map;
  }, [allAssets]);

  const hasUnsavedChanges = useMemo(() => {
    if (!baselineSnapshot) return false;
    return JSON.stringify({ layouts, activeId: currentLayoutId }) !== baselineSnapshot;
  }, [layouts, currentLayoutId, baselineSnapshot]);

  const handleAttemptClose = (action: 'close' | 'map' = 'close') => {
    if (hasUnsavedChanges) {
      setPendingExitAction(action);
    } else {
      onClose();
    }
  };

  useEffect(() => {
    if (!isOpen || isCanvasSizeOpen || drawingConfig || isScriptMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (activeLayout) {
          onApply(layouts, activeLayout.id);
        }
        return;
      }
      if (e.key === 'Escape') {
        if (pendingExitAction) setPendingExitAction(null);
        else if (isRenamingLayout) setIsRenamingLayout(false);
        else if (showExistingPicker) setShowExistingPicker(false);
        else if (hasUnsavedChanges) setPendingExitAction('close');
        else onClose();
        return;
      }
      if (!isInput && (e.key === 'Delete' || e.key === 'Backspace') && selectedElementId) {
        e.preventDefault();
        setLayouts((prev) =>
          prev.map((l) =>
            l.id === currentLayoutId
              ? { ...l, elements: l.elements.filter((el) => el.id !== selectedElementId) }
              : l
          )
        );
        setSelectedElementId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen,
    isCanvasSizeOpen,
    drawingConfig,
    isScriptMenuOpen,
    isRenamingLayout,
    showExistingPicker,
    pendingExitAction,
    hasUnsavedChanges,
    selectedElementId,
    currentLayoutId,
    activeLayout,
    layouts,
    onApply,
    onClose,
  ]);

  if (!isOpen || !activeLayout) return null;

  const updateActiveElements = (updater: (elements: GameUiElement[]) => GameUiElement[]) => {
    setLayouts((prev) =>
      prev.map((l) =>
        l.id === activeLayout.id ? { ...l, elements: updater(l.elements) } : l
      )
    );
  };

  const updateSelectedElement = (updates: Partial<GameUiElement>) => {
    if (!selectedElementId) return;
    updateActiveElements((els) =>
      els.map((el) => (el.id === selectedElementId ? { ...el, ...updates } : el))
    );
  };

  const handleAddElement = (
    type: GameUiElementType,
    overrides: Partial<GameUiElement> = {}
  ) => {
    const newEl = createUiElementPreset(type, overrides);
    updateActiveElements((els) => [...els, newEl]);
    setSelectedElementId(newEl.id);
    setShowExistingPicker(false);
  };

  const handleDuplicateSelected = () => {
    if (!selectedElement) return;
    const copy: GameUiElement = {
      ...selectedElement,
      id: `ui-el-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${selectedElement.name} (Copy)`,
      x: Math.min(94, selectedElement.x + 5),
      y: Math.min(92, selectedElement.y + 5),
      scripts: selectedElement.scripts
        ? selectedElement.scripts.map((sc) => cloneObjectScript(sc, sc.name))
        : undefined,
    };
    updateActiveElements((els) => [...els, copy]);
    setSelectedElementId(copy.id);
  };

  const handleDeleteSelected = () => {
    if (!selectedElementId) return;
    updateActiveElements((els) => els.filter((el) => el.id !== selectedElementId));
    setSelectedElementId(null);
  };

  const handleApplyPreset = (preset: 'platformer' | 'topdown' | 'clear') => {
    if (preset === 'clear') {
      updateActiveElements(() => []);
      setSelectedElementId(null);
      return;
    }
    if (preset === 'platformer') {
      const els: GameUiElement[] = [
        createUiElementPreset('move-button', {
          direction: 'left',
          name: 'Left',
          x: 10,
          y: 79,
          width: 64,
          height: 64,
        }),
        createUiElementPreset('move-button', {
          direction: 'right',
          name: 'Right',
          x: 22,
          y: 79,
          width: 64,
          height: 64,
        }),
        createUiElementPreset('jump-button', {
          name: 'Jump',
          x: 86,
          y: 77,
          width: 78,
          height: 78,
        }),
      ];
      updateActiveElements(() => els);
      setSelectedElementId(els[0].id);
      return;
    }
    const els: GameUiElement[] = [
      createUiElementPreset('joystick', {
        name: 'Move Stick',
        x: 16,
        y: 76,
        width: 118,
        height: 118,
      }),
    ];
    updateActiveElements(() => els);
    setSelectedElementId(els[0].id);
  };

  const handleCreateLayout = () => {
    const newId = `ui-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const newLayout: GameUiLayout = {
      id: newId,
      name: `UI Layout ${layouts.length + 1}`,
      elements: [],
    };
    setLayouts((prev) => [...prev, newLayout]);
    setCurrentLayoutId(newId);
    setSelectedElementId(null);
  };

  const handleDeleteLayout = () => {
    if (layouts.length <= 1) return;
    const remaining = layouts.filter((l) => l.id !== activeLayout.id);
    setLayouts(remaining);
    setCurrentLayoutId(remaining[0].id);
    setSelectedElementId(null);
  };

  const handleCommitRenameLayout = () => {
    const trimmed = layoutNameInput.trim();
    setIsRenamingLayout(false);
    if (!trimmed) return;
    setLayouts((prev) =>
      prev.map((l) => (l.id === activeLayout.id ? { ...l, name: trimmed } : l))
    );
  };

  const handleElementPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    el: GameUiElement,
    mode: 'move' | 'resize',
    resizeDir: UiResizeDir = 'se'
  ) => {
    e.stopPropagation();
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedElementId(el.id);
    dragRef.current = {
      mode,
      resizeDir,
      elementId: el.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: el.x,
      origY: el.y,
      origW: el.width,
      origH: el.height,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag.mode === 'none') return;
    const stageRect = stageRef.current?.getBoundingClientRect();
    if (!stageRect || stageRect.width === 0 || stageRect.height === 0) return;

    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;

    if (drag.mode === 'move') {
      let nextX = drag.origX + (dx / stageRect.width) * 100;
      let nextY = drag.origY + (dy / stageRect.height) * 100;
      if (snapToGrid) {
        nextX = Math.round(nextX / 2) * 2;
        nextY = Math.round(nextY / 2) * 2;
      } else {
        nextX = Number(nextX.toFixed(1));
        nextY = Number(nextY.toFixed(1));
      }
      nextX = Math.max(4, Math.min(96, nextX));
      nextY = Math.max(6, Math.min(94, nextY));
      updateActiveElements((els) =>
        els.map((item) =>
          item.id === drag.elementId ? { ...item, x: nextX, y: nextY } : item
        )
      );
      return;
    }

    if (drag.mode === 'resize') {
      const target = activeLayout.elements.find((item) => item.id === drag.elementId);
      if (!target) return;
      if (target.type === 'joystick') {
        const delta = Math.max(dx, dy);
        const nextSize = Math.max(40, Math.min(240, Math.round(drag.origW + delta)));
        updateActiveElements((els) =>
          els.map((item) =>
            item.id === drag.elementId
              ? { ...item, width: nextSize, height: nextSize }
              : item
          )
        );
        return;
      }

      const dir = drag.resizeDir;
      const origCxPx = (drag.origX / 100) * stageRect.width;
      const origCyPx = (drag.origY / 100) * stageRect.height;
      let left = origCxPx - drag.origW / 2;
      let right = origCxPx + drag.origW / 2;
      let top = origCyPx - drag.origH / 2;
      let bottom = origCyPx + drag.origH / 2;
      const minW = 28;
      const minH = 24;

      if (dir.includes('e')) {
        right = Math.max(left + minW, Math.min(left + 480, right + dx));
      }
      if (dir.includes('w')) {
        left = Math.min(right - minW, Math.max(right - 480, left + dx));
      }
      if (dir.includes('s')) {
        bottom = Math.max(top + minH, Math.min(top + 360, bottom + dy));
      }
      if (dir.includes('n')) {
        top = Math.min(bottom - minH, Math.max(bottom - 360, top + dy));
      }

      const nextW = Math.round(right - left);
      const nextH = Math.round(bottom - top);
      const nextX = Math.max(
        4,
        Math.min(96, Number((((left + right) / 2 / stageRect.width) * 100).toFixed(1)))
      );
      const nextY = Math.max(
        6,
        Math.min(94, Number((((top + bottom) / 2 / stageRect.height) * 100).toFixed(1)))
      );

      updateActiveElements((els) =>
        els.map((item) =>
          item.id === drag.elementId
            ? { ...item, x: nextX, y: nextY, width: nextW, height: nextH }
            : item
        )
      );
    }
  };

  const handleStagePointerUp = () => {
    dragRef.current.mode = 'none';
  };

  const handleImportImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const { dataUrl, width, height } = await readImageFileWithDimensions(file);
      const now = new Date().toISOString();
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'UI Image';
      const newImage: UniversalAsset = {
        id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind: 'image',
        name: baseName,
        dataUrl,
        width,
        height,
        canvasType: textureFilter === 'linear' ? 'smooth' : 'pixel',
        cellsX: 1,
        cellsY: 1,
        createdAt: now,
        updatedAt: now,
      };
      await onSaveAsset(newImage);
      updateSelectedElement({ spriteAssetId: newImage.id });
      setShowExistingPicker(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import image.');
    }
  };

  const assignedDecorationImage =
    selectedElement?.spriteAssetId ? imagesById.get(selectedElement.spriteAssetId) : undefined;

  const toggleInspectorSection = (key: keyof typeof openInspectorSections) => {
    setOpenInspectorSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[70] bg-[#0B0D12] text-[#E4E6F0] flex flex-col overflow-hidden select-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-ui-editor-title"
      >
        {/* Fullscreen Interactive Stage with Floating Builda Overlays */}
        <div className="relative flex-1 min-h-0 flex overflow-hidden">
          <h2 id="game-ui-editor-title" className="sr-only">
            Game UI Editor
          </h2>

          {/* Floating Top Header Overlay */}
          <div className="absolute top-3 inset-x-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            {/* Top-Left: Circular Back */}
            <div className="flex items-center gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => handleAttemptClose('close')}
                aria-label="Back to Map"
                title="Back to Map"
                className="m3-motion m3-press w-10 h-10 rounded-full bg-[#171A23]/92 ring-1 ring-white/12 text-[#DAE2F9] hover:text-white hover:bg-[#232836] shadow-lg backdrop-blur-md flex items-center justify-center cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              {hasUnsavedChanges && (
                <span className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-[#3A2910]/90 ring-1 ring-[#FBBF24]/40 text-[#FCD34D] text-[11px] font-semibold shadow">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FBBF24]" />
                  <span>Unsaved</span>
                </span>
              )}
            </div>

            {/* Top-Center: [ Map | UI ⇄ ] Switcher */}
            <div className="flex items-center p-1 rounded-full bg-[#171A23]/94 ring-1 ring-white/12 shadow-lg backdrop-blur-md pointer-events-auto">
              <button
                type="button"
                onClick={() => handleAttemptClose('map')}
                className="m3-motion px-3.5 py-1 rounded-full text-xs font-semibold text-[#9CA4BA] hover:text-white cursor-pointer"
              >
                Map
              </button>
              <span className="m3-motion px-3.5 py-1 rounded-full text-xs font-semibold bg-[#A8C7FA] text-[#062E6F] inline-flex items-center gap-1">
                <span>UI</span>
                <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
              </span>
            </div>

            {/* Top-Right: Preview Aspect, Snap & Save */}
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <div className="hidden md:flex items-center ring-1 ring-white/12 rounded-full bg-[#171A23]/92 p-1 gap-0.5 shadow-lg backdrop-blur-md">
                {(
                  [
                    { id: 'landscape', label: '16:9', icon: Smartphone },
                    { id: 'portrait', label: '9:16', icon: Smartphone },
                    { id: 'desktop', label: 'PC', icon: Monitor },
                  ] as { id: PreviewAspect; label: string; icon: typeof Smartphone }[]
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPreviewAspect(item.id)}
                      className={`m3-motion inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-full whitespace-nowrap cursor-pointer ${
                        previewAspect === item.id
                          ? 'bg-[#244075] text-[#D6E3FF]'
                          : 'text-[#9CA4BA] hover:text-white'
                      }`}
                    >
                      <Icon className="w-3 h-3" aria-hidden="true" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setSnapToGrid((v) => !v)}
                title="Snap positions to 2% grid"
                className={`m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-xs font-medium shadow-lg backdrop-blur-md cursor-pointer ${
                  snapToGrid
                    ? 'bg-[#244075] text-[#D6E3FF] ring-1 ring-[#A8C7FA]/45'
                    : 'bg-[#171A23]/92 text-[#9CA4BA] hover:text-white ring-1 ring-white/12'
                }`}
              >
                <Magnet className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Snap</span>
              </button>

              <button
                type="button"
                onClick={() => onApply(layouts, activeLayout.id)}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full whitespace-nowrap shrink-0 shadow-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{hasUnsavedChanges ? 'Save UI*' : 'Save UI'}</span>
              </button>
            </div>
          </div>

          {/* Center Simulated Screen Canvas */}
          <main
            onPointerDown={() => {
              setSelectedElementId(null);
              setIsLayoutPopoverOpen(false);
            }}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
            className="relative flex-1 min-h-0 flex items-center justify-center p-4 sm:p-8 pt-16 overflow-hidden bg-[#11131A]"
          >
            {/* Subtle Builda Dimmed Background Grid */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-35" aria-hidden="true">
              <defs>
                <pattern id="ui-outer-grid" width="40" height="40" patternUnits="userSpaceOnUse">
                  <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#ui-outer-grid)" />
            </svg>

            <div
              ref={stageRef}
              className={`relative z-10 bg-[#171A23] ring-2 ring-[#A8C7FA]/75 rounded-2xl overflow-hidden shadow-2xl touch-none ${
                previewAspect === 'portrait'
                  ? 'h-full max-h-[540px] aspect-[9/16]'
                  : 'w-full max-w-[780px] aspect-video'
              }`}
            >
              {/* Subtle Screen Placement Grid */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                <defs>
                  <pattern id="ui-stage-grid" width="10%" height="10%" patternUnits="userSpaceOnUse">
                    <path
                      d="M 100 0 L 0 0 0 100"
                      fill="none"
                      stroke="rgba(255,255,255,0.05)"
                      strokeWidth="1"
                    />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#ui-stage-grid)" />
                <line
                  x1="50%"
                  y1="0"
                  x2="50%"
                  y2="100%"
                  stroke="rgba(168,199,250,0.16)"
                  strokeDasharray="4 4"
                />
                <line
                  x1="0"
                  y1="50%"
                  x2="100%"
                  y2="50%"
                  stroke="rgba(168,199,250,0.16)"
                  strokeDasharray="4 4"
                />
              </svg>

              {activeLayout.elements.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
                  <Layers className="w-7 h-7 text-[#7D859C] mb-2" aria-hidden="true" />
                  <p className="font-display text-xs font-medium text-[#DAE2F9]">
                    Empty UI Screen ({activeLayout.name})
                  </p>
                  <p className="text-[11px] text-[#9CA4BA] max-w-xs mt-1">
                    Tap any widget tile from the bottom shelf to add controls, text, buttons, or panels.
                  </p>
                </div>
              )}

              {activeLayout.elements.map((el) => {
                const isSelected = el.id === selectedElementId;
                const sprite = el.spriteAssetId ? imagesById.get(el.spriteAssetId) : undefined;
                const minDim = Math.min(el.width, el.height);
                const isWideJump = el.width > el.height * 1.45;
                const autoTextSize = Math.max(10, Math.min(64, Math.round(el.height * 0.54)));
                const resolvedTextSize = el.fontSize ?? autoTextSize;
                const autoBtnFont = Math.max(10, Math.min(28, Math.round(minDim * 0.34)));
                const autoBtnRadius = Math.min(14, Math.max(4, Math.round(minDim * 0.18)));
                const moveIconSize = Math.max(14, Math.round(minDim * 0.46));
                const jumpIconSize = Math.max(12, Math.round(minDim * 0.36));
                const jumpLabelSize = Math.max(9, Math.min(22, Math.round(minDim * 0.22)));

                const resizeHandles: {
                  dir: UiResizeDir;
                  className: string;
                  cursor: string;
                }[] =
                  el.type === 'joystick'
                    ? [
                        {
                          dir: 'se',
                          className: '-bottom-1.5 -right-1.5 w-3.5 h-3.5',
                          cursor: 'nwse-resize',
                        },
                      ]
                    : [
                        { dir: 'nw', className: '-top-1.5 -left-1.5 w-3 h-3', cursor: 'nwse-resize' },
                        { dir: 'n', className: '-top-1.5 left-1/2 -translate-x-1/2 w-3.5 h-2.5', cursor: 'ns-resize' },
                        { dir: 'ne', className: '-top-1.5 -right-1.5 w-3 h-3', cursor: 'nesw-resize' },
                        { dir: 'e', className: 'top-1/2 -translate-y-1/2 -right-1.5 w-2.5 h-3.5', cursor: 'ew-resize' },
                        { dir: 'se', className: '-bottom-1.5 -right-1.5 w-3 h-3', cursor: 'nwse-resize' },
                        { dir: 's', className: '-bottom-1.5 left-1/2 -translate-x-1/2 w-3.5 h-2.5', cursor: 'ns-resize' },
                        { dir: 'sw', className: '-bottom-1.5 -left-1.5 w-3 h-3', cursor: 'nesw-resize' },
                        { dir: 'w', className: 'top-1/2 -translate-y-1/2 -left-1.5 w-2.5 h-3.5', cursor: 'ew-resize' },
                      ];

                return (
                  <div
                    key={el.id}
                    onPointerDown={(e) => handleElementPointerDown(e, el, 'move')}
                    style={{
                      left: `${el.x}%`,
                      top: `${el.y}%`,
                      width: `${el.width}px`,
                      height: `${el.height}px`,
                      opacity: el.opacity,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className={`absolute touch-none cursor-grab active:cursor-grabbing ${
                      isSelected ? 'ring-2 ring-[#A8C7FA] z-20' : 'z-10'
                    }`}
                  >
                    {el.type === 'joystick' && (
                      <div className="w-full h-full rounded-full bg-white/10 border-2 border-white/40 flex items-center justify-center">
                        <div className="w-[42%] h-[42%] rounded-full bg-white/75 border border-white shadow-md" />
                      </div>
                    )}

                    {el.type === 'move-button' && (
                      <div
                        style={{ borderRadius: `${autoBtnRadius}px` }}
                        className="w-full h-full bg-[#1E2129]/85 border-2 border-white/45 flex items-center justify-center text-white"
                      >
                        <span style={{ width: `${moveIconSize}px`, height: `${moveIconSize}px` }} className="flex items-center justify-center">
                          <MoveDirectionIcon
                            direction={el.direction}
                            className="w-full h-full"
                          />
                        </span>
                      </div>
                    )}

                    {el.type === 'jump-button' && (
                      <div
                        className={`w-full h-full rounded-full bg-[#1E2129]/85 border-2 border-white/50 flex items-center justify-center text-white px-2 ${
                          isWideJump ? 'flex-row gap-1.5' : 'flex-col gap-0.5'
                        }`}
                      >
                        <ArrowUp
                          style={{ width: `${jumpIconSize}px`, height: `${jumpIconSize}px` }}
                          className="shrink-0"
                        />
                        <span
                          style={{ fontSize: `${jumpLabelSize}px` }}
                          className="font-semibold tracking-wide leading-none truncate"
                        >
                          {el.label || 'JUMP'}
                        </span>
                      </div>
                    )}

                    {el.type === 'interact-button' && (
                      <div
                        className={`w-full h-full rounded-full bg-[#1E2129]/88 border-2 border-[#34D399]/75 flex items-center justify-center text-white px-2 shadow-lg ${
                          isWideJump ? 'flex-row gap-1.5' : 'flex-col gap-0.5'
                        }`}
                      >
                        <Hand
                          style={{ width: `${jumpIconSize}px`, height: `${jumpIconSize}px` }}
                          className="shrink-0 text-[#34D399]"
                        />
                        <span
                          style={{ fontSize: `${jumpLabelSize}px` }}
                          className="font-semibold tracking-wide leading-none truncate"
                        >
                          {el.label || 'INTERACT'}
                        </span>
                      </div>
                    )}

                    {el.type === 'button' && (
                      <div
                        style={{
                          backgroundColor: sprite
                            ? 'transparent'
                            : el.backgroundColor || '#2563EB',
                          borderRadius: sprite ? '4px' : `${autoBtnRadius}px`,
                        }}
                        className={`w-full h-full flex items-center justify-center overflow-hidden ${
                          sprite ? '' : 'border-2 border-white/60 shadow-sm px-2'
                        }`}
                      >
                        {sprite ? (
                          <img
                            src={sprite.dataUrl}
                            alt={el.name}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-fill pointer-events-none ${
                              textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                            }`}
                          />
                        ) : (
                          <span
                            style={{ fontSize: `${autoBtnFont}px` }}
                            className="font-semibold tracking-wide text-white truncate leading-none"
                          >
                            {el.label || el.name}
                          </span>
                        )}
                      </div>
                    )}

                    {el.type === 'text' && (
                      <div
                        style={{
                          backgroundColor: el.backgroundColor || 'transparent',
                          justifyContent:
                            el.textAlign === 'left'
                              ? 'flex-start'
                              : el.textAlign === 'right'
                              ? 'flex-end'
                              : 'center',
                        }}
                        className={`w-full h-full rounded-[4px] flex items-center px-2 overflow-hidden ${
                          el.backgroundColor
                            ? ''
                            : isSelected
                            ? ''
                            : 'border border-dashed border-white/20'
                        }`}
                      >
                        <span
                          style={{
                            fontSize: `${resolvedTextSize}px`,
                            color: el.textColor || '#FFFFFF',
                            textAlign: el.textAlign || 'center',
                          }}
                          className="font-semibold leading-tight break-words w-full"
                        >
                          {el.label || 'Text'}
                        </span>
                      </div>
                    )}

                    {el.type === 'decoration' && (
                      <div
                        style={{
                          backgroundColor: sprite
                            ? 'transparent'
                            : el.backgroundColor || '#1E2028',
                        }}
                        className={`w-full h-full rounded-[4px] flex items-center justify-center overflow-hidden ${
                          sprite
                            ? ''
                            : el.detectTouch
                            ? 'border border-[#60A5FA]/70'
                            : 'border border-[#4B5563]'
                        }`}
                      >
                        {sprite ? (
                          <img
                            src={sprite.dataUrl}
                            alt={el.name}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-fill pointer-events-none ${
                              textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                            }`}
                          />
                        ) : (
                          <span
                            style={{ fontSize: `${Math.max(10, Math.min(24, Math.round(minDim * 0.3)))}px` }}
                            className="font-medium text-[#D1D5DB] px-2 truncate"
                          >
                            {el.label || el.name}
                          </span>
                        )}
                      </div>
                    )}

                    {isSelected &&
                      resizeHandles.map((handle) => (
                        <button
                          key={handle.dir}
                          type="button"
                          onPointerDown={(e) =>
                            handleElementPointerDown(e, el, 'resize', handle.dir)
                          }
                          aria-label={`Resize ${el.name} (${handle.dir})`}
                          title="Drag to stretch / resize"
                          style={{ cursor: handle.cursor }}
                          className={`absolute bg-[#A8C7FA] border border-[#062E6F] rounded-full touch-none shadow-sm z-30 ${handle.className}`}
                        />
                      ))}
                  </div>
                );
              })}
            </div>

            {/* Bottom-Left Floating Layout Switcher Pill (matching Builda UI1 pill) */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-3 left-3 z-30"
            >
              {isLayoutPopoverOpen && (
                <div className="mb-2 w-60 p-3 bg-[#171A23]/96 ring-1 ring-white/12 rounded-2xl shadow-2xl backdrop-blur-md space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#DAE2F9]">UI Layouts</span>
                    <button
                      type="button"
                      onClick={handleCreateLayout}
                      className="m3-motion inline-flex items-center gap-1 h-6 px-2.5 bg-[#A8C7FA] text-[#062E6F] text-[10px] font-semibold rounded-full cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>New</span>
                    </button>
                  </div>

                  <div className="space-y-1 max-h-32 overflow-y-auto">
                    {layouts.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => {
                          setCurrentLayoutId(l.id);
                          setSelectedElementId(null);
                          setIsLayoutPopoverOpen(false);
                        }}
                        className={`m3-motion w-full px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                          l.id === activeLayout.id
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'bg-[#1E222E] text-[#DAE2F9] hover:bg-[#262B3A]'
                        }`}
                      >
                        <span className="truncate">{l.name}</span>
                        <span className="text-[10px] font-mono tabular-nums opacity-75">
                          {l.elements.length}
                        </span>
                      </button>
                    ))}
                  </div>

                  {isRenamingLayout ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={layoutNameInput}
                        onChange={(e) => setLayoutNameInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitRenameLayout();
                          if (e.key === 'Escape') setIsRenamingLayout(false);
                        }}
                        autoFocus
                        maxLength={32}
                        className="flex-1 min-w-0 h-7 px-2 bg-[#11131A] border border-[#A8C7FA]/60 rounded-lg text-xs text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCommitRenameLayout}
                        aria-label="Save UI layout name"
                        className="w-7 h-7 flex items-center justify-center rounded-full bg-[#A8C7FA] text-[#062E6F] cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 pt-1 border-t border-white/8">
                      <button
                        type="button"
                        onClick={() => {
                          setLayoutNameInput(activeLayout.name);
                          setIsRenamingLayout(true);
                        }}
                        className="flex-1 h-7 px-2 bg-[#1E222E] hover:bg-[#262B3A] rounded-full text-[11px] text-[#DAE2F9] inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Rename</span>
                      </button>
                      {layouts.length > 1 && (
                        <button
                          type="button"
                          onClick={handleDeleteLayout}
                          aria-label="Delete UI layout"
                          className="w-7 h-7 flex items-center justify-center rounded-full bg-[#5C1E24]/70 hover:bg-[#70262D] text-[#FFDAD6] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}

                  <div className="pt-1 border-t border-white/8 space-y-1">
                    <span className="block text-[10px] font-medium text-[#9CA4BA]">Presets</span>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          handleApplyPreset('platformer');
                          setIsLayoutPopoverOpen(false);
                        }}
                        className="h-6 px-2.5 bg-[#1E222E] hover:bg-[#262B3A] rounded-full text-[10px] text-[#DAE2F9] cursor-pointer"
                      >
                        Platformer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleApplyPreset('topdown');
                          setIsLayoutPopoverOpen(false);
                        }}
                        className="h-6 px-2.5 bg-[#1E222E] hover:bg-[#262B3A] rounded-full text-[10px] text-[#DAE2F9] cursor-pointer"
                      >
                        Joystick
                      </button>
                      {activeLayout.elements.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            handleApplyPreset('clear');
                            setIsLayoutPopoverOpen(false);
                          }}
                          className="h-6 px-2.5 bg-[#5C1E24]/60 hover:bg-[#70262D] rounded-full text-[10px] text-[#FFDAD6] cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setIsLayoutPopoverOpen((v) => !v)}
                className="m3-motion m3-press h-8 px-4 rounded-full bg-[#244075]/95 hover:bg-[#2E4F8E] text-[#D6E3FF] ring-1 ring-[#A8C7FA]/50 text-xs font-semibold shadow-lg backdrop-blur-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{activeLayout.name}</span>
                <span className="text-[10px] font-mono tabular-nums opacity-80">
                  ({activeLayout.elements.length})
                </span>
              </button>
            </div>
          </main>

          {/* Right Element Inspector Drawer (shown when element is selected) */}
          {selectedElement && (
            <aside className="w-80 bg-[#171A23] border-l border-white/8 p-3.5 pt-16 overflow-y-auto shrink-0 z-20 space-y-2.5">
              {/* Element Header */}
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/8">
                <div className="min-w-0">
                  <div className="font-display text-xs font-semibold text-white truncate">
                    {selectedElement.name}
                  </div>
                  <div className="text-[11px] text-[#9CA4BA] truncate">
                    {getUiElementTypeLabel(selectedElement.type)}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    title="Duplicate element"
                    aria-label="Duplicate element"
                    className="m3-motion w-8 h-8 flex items-center justify-center rounded-full text-[#DAE2F9] hover:text-white hover:bg-white/8 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    title="Delete element"
                    aria-label="Delete element"
                    className="m3-motion w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24]/70 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedElementId(null)}
                    title="Close inspector"
                    aria-label="Close inspector"
                    className="m3-motion w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/8 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Basic Accordion Card */}
              <div className="bg-[#1E222E] ring-1 ring-white/8 rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleInspectorSection('basic')}
                  className="m3-motion w-full px-3 py-2 flex items-center justify-between text-left hover:bg-white/4 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-[#A8C7FA]">
                    {openInspectorSections.basic ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <span>Basic Attributes</span>
                  </span>
                </button>
                {openInspectorSections.basic && (
                  <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-white/6">
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label htmlFor="ui-el-name" className="text-[11px] text-[#9CA4BA] shrink-0">
                        Name
                      </label>
                      <input
                        id="ui-el-name"
                        type="text"
                        value={selectedElement.name}
                        onChange={(e) => updateSelectedElement({ name: e.target.value })}
                        maxLength={32}
                        className="w-40 h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white text-center focus:outline-none focus:border-[#A8C7FA]"
                      />
                    </div>

                    {selectedElement.type === 'move-button' && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#9CA4BA] shrink-0">Direction</span>
                        <div className="grid grid-cols-4 ring-1 ring-white/8 rounded-full bg-[#11131A] p-0.5 gap-0.5 w-40">
                          {(['left', 'right', 'up', 'down'] as UiMoveDirection[]).map((dir) => (
                            <button
                              key={dir}
                              type="button"
                              onClick={() => updateSelectedElement({ direction: dir })}
                              className={`m3-motion py-1 flex items-center justify-center rounded-full cursor-pointer ${
                                selectedElement.direction === dir
                                  ? 'bg-[#244075] text-[#D6E3FF]'
                                  : 'text-[#9CA4BA] hover:text-white'
                              }`}
                              aria-label={`Direction ${dir}`}
                            >
                              <MoveDirectionIcon direction={dir} className="w-3.5 h-3.5" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {(selectedElement.type === 'jump-button' ||
                      selectedElement.type === 'interact-button' ||
                      selectedElement.type === 'button' ||
                      selectedElement.type === 'text' ||
                      selectedElement.type === 'decoration') && (
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="ui-el-label" className="text-[11px] text-[#9CA4BA] shrink-0">
                          {selectedElement.type === 'text' ? 'Text' : 'Label'}
                        </label>
                        <input
                          id="ui-el-label"
                          type="text"
                          value={selectedElement.label ?? ''}
                          onChange={(e) => updateSelectedElement({ label: e.target.value })}
                          placeholder={
                            selectedElement.type === 'jump-button'
                              ? 'JUMP'
                              : selectedElement.type === 'interact-button'
                              ? 'INTERACT'
                              : selectedElement.type === 'button'
                              ? 'ACTION'
                              : selectedElement.type === 'text'
                              ? 'Score: 0'
                              : 'Optional'
                          }
                          maxLength={80}
                          className="w-40 h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white text-center focus:outline-none focus:border-[#A8C7FA]"
                        />
                      </div>
                    )}

                    {selectedElement.type === 'interact-button' && (
                      <p className="text-[10px] text-[#34D399]/90 leading-relaxed pt-0.5">
                        Only appears in-game when the player is near an object with the Interactable component.
                      </p>
                    )}

                    {selectedElement.type === 'decoration' && (
                      <label className="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
                        <span className="text-[11px] text-[#C4C9D6]">Detect Touch</span>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedElement.detectTouch)}
                          onChange={(e) =>
                            updateSelectedElement({ detectTouch: e.target.checked })
                          }
                          className="w-4 h-4 accent-[#A8C7FA] cursor-pointer"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* Text Style Accordion */}
              {selectedElement.type === 'text' && (
                <div className="bg-[#1E222E] ring-1 ring-white/8 rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleInspectorSection('text')}
                    className="m3-motion w-full px-3 py-2 flex items-center justify-between text-left hover:bg-white/4 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-[#A8C7FA]">
                      {openInspectorSections.text ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      <span>Typography</span>
                    </span>
                  </button>
                  {openInspectorSections.text && (
                    <div className="px-3 pb-3 pt-1.5 space-y-2.5 border-t border-white/6">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#9CA4BA]">Font Size</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono tabular-nums text-white">
                              {selectedElement.fontSize
                                ? `${selectedElement.fontSize}px`
                                : `Auto (${Math.max(10, Math.min(64, Math.round(selectedElement.height * 0.54)))}px)`}
                            </span>
                            {selectedElement.fontSize !== undefined && (
                              <button
                                type="button"
                                onClick={() => updateSelectedElement({ fontSize: undefined })}
                                className="text-[10px] text-[#A8C7FA] hover:underline cursor-pointer"
                              >
                                Auto
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={72}
                          value={
                            selectedElement.fontSize ??
                            Math.max(10, Math.min(64, Math.round(selectedElement.height * 0.54)))
                          }
                          onChange={(e) =>
                            updateSelectedElement({ fontSize: Number(e.target.value) })
                          }
                          aria-label="Text font size"
                          className="m3-slider w-full cursor-pointer"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#9CA4BA]">Alignment</span>
                        <div className="grid grid-cols-3 ring-1 ring-white/8 rounded-full bg-[#11131A] p-0.5 gap-0.5 w-32">
                          {(
                            [
                              { id: 'left', icon: AlignLeft, label: 'Left' },
                              { id: 'center', icon: AlignCenter, label: 'Center' },
                              { id: 'right', icon: AlignRight, label: 'Right' },
                            ] as const
                          ).map((opt) => {
                            const Icon = opt.icon;
                            const active = (selectedElement.textAlign || 'center') === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateSelectedElement({ textAlign: opt.id })}
                                aria-label={`Align ${opt.label}`}
                                className={`m3-motion py-1 flex items-center justify-center rounded-full cursor-pointer ${
                                  active
                                    ? 'bg-[#244075] text-[#D6E3FF]'
                                    : 'text-[#9CA4BA] hover:text-white'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#9CA4BA]">Text Color</span>
                        <input
                          type="color"
                          value={selectedElement.textColor || '#FFFFFF'}
                          onChange={(e) =>
                            updateSelectedElement({ textColor: e.target.value.toUpperCase() })
                          }
                          aria-label="Text color"
                          className="w-8 h-7 bg-transparent border border-white/15 rounded-xl cursor-pointer"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#9CA4BA]">Background</span>
                        <div className="flex items-center gap-1.5">
                          {selectedElement.backgroundColor ? (
                            <>
                              <input
                                type="color"
                                value={selectedElement.backgroundColor}
                                onChange={(e) =>
                                  updateSelectedElement({
                                    backgroundColor: e.target.value.toUpperCase(),
                                  })
                                }
                                aria-label="Text background color"
                                className="w-8 h-7 bg-transparent border border-white/15 rounded-xl cursor-pointer"
                              />
                              <button
                                type="button"
                                onClick={() => updateSelectedElement({ backgroundColor: undefined })}
                                className="text-[10px] text-[#9CA4BA] hover:text-[#FFDAD6] cursor-pointer"
                              >
                                Clear
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updateSelectedElement({ backgroundColor: '#141517' })}
                              className="h-7 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[10px] font-medium text-[#DAE2F9] cursor-pointer"
                            >
                              Add Fill
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Size & Opacity Accordion */}
              <div className="bg-[#1E222E] ring-1 ring-white/8 rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleInspectorSection('dimensions')}
                  className="m3-motion w-full px-3 py-2 flex items-center justify-between text-left hover:bg-white/4 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-[#A8C7FA]">
                    {openInspectorSections.dimensions ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <span>Size &amp; Opacity</span>
                  </span>
                </button>
                {openInspectorSections.dimensions && (
                  <div className="px-3 pb-3 pt-1.5 space-y-2.5 border-t border-white/6">
                    {selectedElement.type !== 'joystick' ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-[#9CA4BA] shrink-0">Size (W × H)</span>
                        <div className="flex items-center gap-1.5 w-40">
                          <input
                            id="ui-el-w"
                            type="number"
                            min={28}
                            max={480}
                            aria-label="Width (px)"
                            value={selectedElement.width}
                            onChange={(e) => {
                              const v = Math.max(28, Math.min(480, Number(e.target.value) || 28));
                              updateSelectedElement({ width: v });
                            }}
                            className="w-full h-8 px-2 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#A8C7FA]"
                          />
                          <input
                            id="ui-el-h"
                            type="number"
                            min={24}
                            max={360}
                            aria-label="Height (px)"
                            value={selectedElement.height}
                            onChange={(e) => {
                              const v = Math.max(24, Math.min(360, Number(e.target.value) || 24));
                              updateSelectedElement({ height: v });
                            }}
                            className="w-full h-8 px-2 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono tabular-nums text-white text-center focus:outline-none focus:border-[#A8C7FA]"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#9CA4BA]">Size</span>
                          <span className="font-mono tabular-nums text-white">
                            {selectedElement.width}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={40}
                          max={240}
                          value={selectedElement.width}
                          onChange={(e) => {
                            const sz = Number(e.target.value);
                            updateSelectedElement({ width: sz, height: sz });
                          }}
                          aria-label="Element size"
                          className="m3-slider w-full cursor-pointer"
                        />
                      </div>
                    )}

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#9CA4BA]">Opacity</span>
                        <span className="font-mono tabular-nums text-white">
                          {Math.round(selectedElement.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={Math.round(selectedElement.opacity * 100)}
                        onChange={(e) =>
                          updateSelectedElement({ opacity: Number(e.target.value) / 100 })
                        }
                        aria-label="Element opacity"
                        className="m3-slider w-full cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Image / Drawing Accordion */}
              {(selectedElement.type === 'decoration' ||
                selectedElement.type === 'button') && (
                <div className="bg-[#1E222E] ring-1 ring-white/8 rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleInspectorSection('sprite')}
                    className="m3-motion w-full px-3 py-2 flex items-center justify-between text-left hover:bg-white/4 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-[#A8C7FA]">
                      {openInspectorSections.sprite ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      <span>Texture / Drawing</span>
                    </span>
                    {assignedDecorationImage && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          updateSelectedElement({ spriteAssetId: undefined });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.stopPropagation();
                            updateSelectedElement({ spriteAssetId: undefined });
                          }
                        }}
                        className="text-[10px] text-[#FFB4AB] hover:underline"
                      >
                        Clear
                      </span>
                    )}
                  </button>
                  {openInspectorSections.sprite && (
                    <div className="px-3 pb-3 pt-1.5 space-y-2.5 border-t border-white/6">
                      <input
                        ref={importInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleImportImage}
                        className="hidden"
                      />

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => importInputRef.current?.click()}
                          className="m3-motion m3-press inline-flex items-center gap-1 h-7 px-2.5 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] text-[#DAE2F9] hover:text-white cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Import</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowExistingPicker((v) => !v)}
                          className="m3-motion m3-press inline-flex items-center gap-1 h-7 px-2.5 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] text-[#DAE2F9] hover:text-white cursor-pointer"
                        >
                          <Images className="w-3 h-3" />
                          <span>Use Existing</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsCanvasSizeOpen(true)}
                          className="m3-motion m3-press inline-flex items-center gap-1 h-7 px-2.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] rounded-full text-[11px] font-semibold text-[#062E6F] cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Draw</span>
                        </button>
                      </div>

                      {error && <p className="text-[11px] text-[#FFB4AB]">{error}</p>}

                      {showExistingPicker && (
                        <div className="bg-[#11131A] ring-1 ring-white/8 rounded-2xl p-2 space-y-2">
                          <div className="relative">
                            <Search className="w-3 h-3 text-[#9CA4BA] absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              type="search"
                              value={existingSearch}
                              onChange={(e) => setExistingSearch(e.target.value)}
                              placeholder="Search drawings..."
                              className="w-full h-7 pl-7 pr-2.5 bg-[#171A23] border border-white/10 rounded-full text-[11px] text-white focus:outline-none focus:border-[#A8C7FA]"
                            />
                          </div>
                          <div className="grid grid-cols-4 gap-1.5 max-h-32 overflow-y-auto">
                            {drawingAssets.map((img) => (
                              <button
                                key={img.id}
                                type="button"
                                onClick={() => {
                                  updateSelectedElement({ spriteAssetId: img.id });
                                  setShowExistingPicker(false);
                                }}
                                className="aspect-square bg-[#1E222E] ring-1 ring-white/10 hover:ring-[#A8C7FA] rounded-xl p-1 cursor-pointer"
                              >
                                <img
                                  src={img.dataUrl}
                                  alt={img.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain"
                                />
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {!assignedDecorationImage && (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="text-[11px] text-[#9CA4BA]">Panel Color</span>
                          <input
                            type="color"
                            value={selectedElement.backgroundColor || '#1E2028'}
                            onChange={(e) =>
                              updateSelectedElement({
                                backgroundColor: e.target.value.toUpperCase(),
                              })
                            }
                            aria-label="Decoration panel color"
                            className="w-8 h-7 bg-transparent border border-white/15 rounded-xl cursor-pointer"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Scripts Accordion */}
              {(selectedElement.type === 'button' ||
                selectedElement.type === 'decoration') && (
                <div className="bg-[#1E222E] ring-1 ring-white/8 rounded-2xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleInspectorSection('scripts')}
                    className="m3-motion w-full px-3 py-2 flex items-center justify-between text-left hover:bg-white/4 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5 font-display text-xs font-semibold text-[#A8C7FA]">
                      {openInspectorSections.scripts ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      <span>Scripts ({selectedElement.scripts?.length ?? 0})</span>
                    </span>
                  </button>
                  {openInspectorSections.scripts && (
                    <div className="px-3 pb-3 pt-1.5 space-y-2 border-t border-white/6">
                      {selectedElement.type === 'button' || selectedElement.detectTouch ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const existing = selectedElement.scripts ?? [];
                              const created = createObjectScript(
                                `On Touch ${existing.length + 1}`,
                                true,
                                'on-touch-down'
                              );
                              updateSelectedElement({ scripts: [...existing, created] });
                              setActiveScriptId(created.id);
                              setIsScriptMenuOpen(true);
                            }}
                            className="m3-motion flex-1 inline-flex items-center justify-center gap-1 h-7 px-2.5 bg-[#1E4B35]/75 hover:bg-[#255E42] rounded-full text-[10px] font-semibold text-[#B8F3CD] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>On Touch</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const existing = selectedElement.scripts ?? [];
                              const created = createObjectScript(
                                `On Release ${existing.length + 1}`,
                                true,
                                'on-touch-up'
                              );
                              updateSelectedElement({ scripts: [...existing, created] });
                              setActiveScriptId(created.id);
                              setIsScriptMenuOpen(true);
                            }}
                            className="m3-motion flex-1 inline-flex items-center justify-center gap-1 h-7 px-2.5 bg-[#1E4B35]/75 hover:bg-[#255E42] rounded-full text-[10px] font-semibold text-[#B8F3CD] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>On Release</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const existing = selectedElement.scripts ?? [];
                              const created = createObjectScript(
                                `Script ${existing.length + 1}`,
                                true,
                                'on-tick'
                              );
                              updateSelectedElement({ scripts: [...existing, created] });
                              setActiveScriptId(created.id);
                              setIsScriptMenuOpen(true);
                            }}
                            className="m3-motion flex-1 inline-flex items-center justify-center gap-1 h-7 px-2.5 bg-[#1E4B35]/75 hover:bg-[#255E42] rounded-full text-[10px] font-semibold text-[#B8F3CD] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>On Frame</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const existing = selectedElement.scripts ?? [];
                              const created = createObjectScript(
                                `On Broadcast ${existing.length + 1}`,
                                true,
                                'on-broadcast'
                              );
                              updateSelectedElement({ scripts: [...existing, created] });
                              setActiveScriptId(created.id);
                              setIsScriptMenuOpen(true);
                            }}
                            className="m3-motion flex-1 inline-flex items-center justify-center gap-1 h-7 px-2.5 bg-[#1E4B35]/75 hover:bg-[#255E42] rounded-full text-[10px] font-semibold text-[#B8F3CD] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>On Broadcast</span>
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveScriptId(selectedElement.scripts?.[0]?.id ?? null);
                          setIsScriptMenuOpen(true);
                        }}
                        className="m3-motion w-full inline-flex items-center justify-center gap-1 h-7 px-2.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] rounded-full text-[11px] font-semibold text-[#062E6F] cursor-pointer"
                      >
                        <Code2 className="w-3 h-3" />
                        <span>Open Script Editor</span>
                      </button>
                      {(selectedElement.scripts?.length ?? 0) > 0 && (
                        <div className="space-y-1 max-h-28 overflow-y-auto">
                          {selectedElement.scripts?.map((sc) => (
                            <button
                              key={sc.id}
                              type="button"
                              onClick={() => {
                                setActiveScriptId(sc.id);
                                setIsScriptMenuOpen(true);
                              }}
                              className="m3-motion w-full h-8 px-3 bg-[#11131A] hover:bg-[#262B3A] ring-1 ring-white/6 rounded-xl flex items-center justify-between gap-2 text-left text-[11px] text-white cursor-pointer"
                            >
                              <span className="truncate">{sc.name}</span>
                              <span className="text-[10px] text-[#9CA4BA] shrink-0">
                                {sc.enabled ? 'On' : 'Off'}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </aside>
          )}
        </div>

        {/* Bottom Builda UI Shelf Sheet */}
        <section
          aria-label="UI Elements Shelf"
          className="bg-[#171A23] border-t border-white/10 rounded-t-[28px] shadow-[0_-12px_36px_rgba(0,0,0,0.45)] shrink-0 z-30"
        >
          {/* Collapse Handle */}
          <div className="flex justify-center pt-2 pb-1">
            <button
              type="button"
              onClick={() => setIsShelfCollapsed((v) => !v)}
              aria-label={isShelfCollapsed ? 'Expand UI shelf' : 'Collapse UI shelf'}
              className="w-12 h-1.5 rounded-full bg-white/20 hover:bg-white/40 cursor-pointer"
            />
          </div>

          {/* Tab Header & Placed Elements Strip */}
          <div className="px-4 sm:px-5 pb-2 flex items-center justify-between gap-3 border-b border-white/6">
            <div className="flex items-center gap-4">
              <span className="relative py-1 text-xs font-semibold text-white">
                UI
                <span className="absolute left-0 right-0 -bottom-2 h-[2.5px] rounded-full bg-[#A8C7FA]" />
              </span>
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-[60vw]">
                {activeLayout.elements.map((el) => (
                  <button
                    key={el.id}
                    type="button"
                    onClick={() => setSelectedElementId(el.id)}
                    className={`m3-motion h-6 px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      el.id === selectedElementId
                        ? 'bg-[#244075] text-[#D6E3FF] ring-1 ring-[#A8C7FA]/50'
                        : 'bg-[#1E222E] text-[#9CA4BA] hover:text-white'
                    }`}
                  >
                    {el.name}
                  </button>
                ))}
              </div>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[#9CA4BA] shrink-0">
              {activeLayout.elements.length} items
            </span>
          </div>

          {!isShelfCollapsed && (
            <div className="px-4 sm:px-5 py-3 flex items-center gap-2.5 overflow-x-auto">
              {/* Leading Builda + Quick Presets Trigger */}
              <button
                type="button"
                onClick={() => setIsLayoutPopoverOpen((v) => !v)}
                aria-label="UI Layout & Presets"
                title="UI Layouts & Presets"
                className="m3-motion m3-press w-16 h-16 rounded-2xl bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] flex items-center justify-center shrink-0 shadow-md cursor-pointer"
              >
                <Plus className="w-6 h-6 stroke-[2.5]" />
              </button>

              {(
                [
                  {
                    label: 'Text',
                    icon: Type,
                    onClick: () => handleAddElement('text'),
                  },
                  {
                    label: 'Button',
                    icon: MousePointerClick,
                    onClick: () => handleAddElement('button'),
                  },
                  {
                    label: 'Panel',
                    icon: Sparkles,
                    onClick: () => handleAddElement('decoration'),
                  },
                  {
                    label: 'Joystick',
                    icon: Gamepad2,
                    onClick: () => handleAddElement('joystick'),
                  },
                  {
                    label: 'Move',
                    icon: ArrowRight,
                    onClick: () => handleAddElement('move-button', { direction: 'right' }),
                  },
                  {
                    label: 'Jump',
                    icon: ArrowUp,
                    onClick: () => handleAddElement('jump-button'),
                  },
                  {
                    label: 'Interact',
                    icon: Hand,
                    onClick: () => handleAddElement('interact-button'),
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.onClick}
                    className="m3-motion m3-press relative w-16 h-16 rounded-2xl bg-[#1E222E] hover:bg-[#262B3A] ring-1 ring-white/10 hover:ring-[#A8C7FA]/55 overflow-hidden flex flex-col items-center justify-center pb-4 shrink-0 cursor-pointer"
                  >
                    <Icon className="w-5 h-5 text-[#A8C7FA]" aria-hidden="true" />
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#244075] text-[#D6E3FF] flex items-center justify-center">
                      <Settings className="w-2.5 h-2.5" aria-hidden="true" />
                    </span>
                    <span className="absolute inset-x-0 bottom-0 bg-[#0B0D12]/80 px-1 py-0.5 text-[10px] font-medium text-white text-center truncate">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <CanvasSizeModal
        isOpen={isCanvasSizeOpen}
        initialConfig={DEFAULT_CANVAS_CONFIG}
        title="Canvas Size"
        onClose={() => setIsCanvasSizeOpen(false)}
        onConfirm={(cfg) => {
          setIsCanvasSizeOpen(false);
          setDrawingConfig(cfg);
        }}
      />

      {drawingConfig && (
        <DrawingEditor
          initialConfig={drawingConfig}
          editingAsset={null}
          onClose={() => setDrawingConfig(null)}
          onSave={async (payload) => {
            const now = new Date().toISOString();
            const newDrawing: UniversalAsset = {
              id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              kind: 'image',
              name: payload.name,
              dataUrl: payload.dataUrl,
              width: payload.width,
              height: payload.height,
              canvasType: payload.canvasType,
              cellsX: payload.cellsX,
              cellsY: payload.cellsY,
              createdAt: now,
              updatedAt: now,
            };
            await onSaveAsset(newDrawing);
            updateSelectedElement({ spriteAssetId: newDrawing.id });
            setDrawingConfig(null);
            setShowExistingPicker(false);
          }}
        />
      )}

      {selectedElement && (
        <ScriptEditorModal
          isOpen={isScriptMenuOpen}
          ownerLabel={selectedElement.name}
          ownerContext="ui"
          ownerHasTouchable={
            selectedElement.type === 'button' || Boolean(selectedElement.detectTouch)
          }
          scripts={selectedElement.scripts ?? []}
          initialScriptId={activeScriptId}
          variables={variables}
          variableTables={variableTables}
          universalAssets={allAssets}
          mapNames={mapNames}
          uiElementNames={uiElementNames}
          onClose={() => setIsScriptMenuOpen(false)}
          onChangeScripts={(nextScripts: ObjectScript[]) =>
            updateSelectedElement({ scripts: nextScripts })
          }
        />
      )}

      <UnsavedChangesModal
        isOpen={pendingExitAction !== null}
        targetLabel={`UI layout "${activeLayout.name}"`}
        saveLabel="Save UI & exit"
        discardLabel="Exit without saving"
        onSaveAndExit={() => {
          setPendingExitAction(null);
          onApply(layouts, activeLayout.id);
        }}
        onDiscard={() => {
          setPendingExitAction(null);
          onClose();
        }}
        onCancel={() => setPendingExitAction(null)}
      />
    </>
  );
}
