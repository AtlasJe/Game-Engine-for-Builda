import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Code2,
  Copy,
  Gamepad2,
  Images,
  Layers,
  Magnet,
  Monitor,
  MousePointerClick,
  Pencil,
  Plus,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CanvasConfig, ObjectScript, UniversalAsset } from '../types/asset';
import type {
  GameUiElement,
  GameUiElementType,
  GameUiLayout,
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

interface GameUiEditorModalProps {
  isOpen: boolean;
  uiLayouts: GameUiLayout[];
  activeUiLayoutId: string;
  allAssets: UniversalAsset[];
  textureFilter: TextureFilter;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onClose: () => void;
  onApply: (layouts: GameUiLayout[], activeLayoutId: string) => void;
}

type PreviewAspect = 'landscape' | 'portrait' | 'desktop';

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
  onSaveAsset,
  onClose,
  onApply,
}: GameUiEditorModalProps) {
  const [layouts, setLayouts] = useState<GameUiLayout[]>(initialLayouts);
  const [currentLayoutId, setCurrentLayoutId] = useState(initialActiveId);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [previewAspect, setPreviewAspect] = useState<PreviewAspect>('landscape');
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [isRenamingLayout, setIsRenamingLayout] = useState(false);
  const [layoutNameInput, setLayoutNameInput] = useState('');

  const [showExistingPicker, setShowExistingPicker] = useState(false);
  const [existingSearch, setExistingSearch] = useState('');
  const [isCanvasSizeOpen, setIsCanvasSizeOpen] = useState(false);
  const [drawingConfig, setDrawingConfig] = useState<CanvasConfig | null>(null);
  const [isScriptMenuOpen, setIsScriptMenuOpen] = useState(false);
  const [activeScriptId, setActiveScriptId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const stageRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{
    mode: 'none' | 'move' | 'resize';
    elementId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  }>({
    mode: 'none',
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
    setSelectedElementId(null);
    setIsRenamingLayout(false);
    setShowExistingPicker(false);
    setIsScriptMenuOpen(false);
    setActiveScriptId(null);
    setError('');
  }, [isOpen, initialLayouts, initialActiveId]);

  const activeLayout = useMemo(
    () => layouts.find((l) => l.id === currentLayoutId) ?? layouts[0] ?? null,
    [layouts, currentLayoutId]
  );

  const selectedElement = useMemo(
    () => activeLayout?.elements.find((e) => e.id === selectedElementId) ?? null,
    [activeLayout, selectedElementId]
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

  useEffect(() => {
    if (!isOpen || isCanvasSizeOpen || drawingConfig || isScriptMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (e.key === 'Escape') {
        if (isRenamingLayout) setIsRenamingLayout(false);
        else if (showExistingPicker) setShowExistingPicker(false);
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
    selectedElementId,
    currentLayoutId,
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
    mode: 'move' | 'resize'
  ) => {
    e.stopPropagation();
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedElementId(el.id);
    dragRef.current = {
      mode,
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
      if (target.type === 'decoration' || target.type === 'button') {
        const nextW = Math.max(28, Math.min(320, Math.round(drag.origW + dx)));
        const nextH = Math.max(28, Math.min(320, Math.round(drag.origH + dy)));
        updateActiveElements((els) =>
          els.map((item) =>
            item.id === drag.elementId ? { ...item, width: nextW, height: nextH } : item
          )
        );
      } else {
        const delta = Math.max(dx, dy);
        const nextSize = Math.max(40, Math.min(220, Math.round(drag.origW + delta)));
        updateActiveElements((els) =>
          els.map((item) =>
            item.id === drag.elementId
              ? { ...item, width: nextSize, height: nextSize }
              : item
          )
        );
      }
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

  return (
    <>
      <div
        className="fixed inset-0 z-[70] bg-[#0B0C0E] text-[#E5E7EB] flex flex-col select-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-ui-editor-title"
      >
        <header className="h-12 px-3 sm:px-4 bg-[#16171B] border-b border-[#2A2C33] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close UI editor"
              className="w-8 h-8 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#26282F] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>

            <h2
              id="game-ui-editor-title"
              className="text-sm font-semibold text-white whitespace-nowrap shrink-0"
            >
              Game UI Editor
            </h2>

            <div className="hidden md:flex items-center gap-1.5 pl-2 border-l border-[#2A2C33]">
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
                    className="h-7 w-36 px-2 bg-[#101114] border border-[#4B5563] rounded-[3px] text-xs text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCommitRenameLayout}
                    aria-label="Save UI layout name"
                    className="w-7 h-7 flex items-center justify-center rounded-[3px] bg-[#282A2F] text-white cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <select
                    value={activeLayout.id}
                    onChange={(e) => {
                      setCurrentLayoutId(e.target.value);
                      setSelectedElementId(null);
                    }}
                    aria-label="Select UI layout"
                    className="h-7 px-2 bg-[#101114] border border-[#2E3036] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                  >
                    {layouts.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.elements.length})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setLayoutNameInput(activeLayout.name);
                      setIsRenamingLayout(true);
                    }}
                    title="Rename UI layout"
                    aria-label="Rename UI layout"
                    className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#26282F] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateLayout}
                    title="New UI layout"
                    aria-label="New UI layout"
                    className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#26282F] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  {layouts.length > 1 && (
                    <button
                      type="button"
                      onClick={handleDeleteLayout}
                      title="Delete UI layout"
                      aria-label="Delete UI layout"
                      className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-[#FCA5A5] hover:bg-[#2B1D1F] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:flex items-center border border-[#2E3036] rounded-[3px] bg-[#101114] p-0.5">
              {(
                [
                  { id: 'landscape', label: '16:9 Mobile', icon: Smartphone },
                  { id: 'portrait', label: '9:16', icon: Smartphone },
                  { id: 'desktop', label: 'PC 16:9', icon: Monitor },
                ] as { id: PreviewAspect; label: string; icon: typeof Smartphone }[]
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPreviewAspect(item.id)}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-[2px] whitespace-nowrap cursor-pointer ${
                      previewAspect === item.id
                        ? 'bg-[#2E3138] text-white'
                        : 'text-[#8B93A1] hover:text-white'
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
              className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-[3px] border text-xs font-medium cursor-pointer ${
                snapToGrid
                  ? 'bg-[#282B33] border-[#6B7280] text-white'
                  : 'bg-[#181A1F] border-[#2E3036] text-[#9CA3AF] hover:text-white'
              }`}
            >
              <Magnet className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Snap</span>
            </button>

            <button
              type="button"
              onClick={() => onApply(layouts, activeLayout.id)}
              className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save UI</span>
            </button>
          </div>
        </header>

        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Add Elements Palette */}
          <aside className="lg:w-60 bg-[#141518] border-b lg:border-b-0 lg:border-r border-[#26282E] p-3 flex flex-col gap-3 shrink-0 overflow-x-auto lg:overflow-y-auto">
            <div className="flex lg:flex-col gap-2 min-w-max lg:min-w-0">
              <div className="hidden lg:block text-[11px] font-semibold text-[#9CA3AF]">
                Add UI Element
              </div>

              <button
                type="button"
                onClick={() => handleAddElement('joystick')}
                className="flex items-center gap-2.5 px-3 py-2 bg-[#1B1D23] hover:bg-[#252831] border border-[#2E313A] rounded-[4px] text-left cursor-pointer whitespace-nowrap"
              >
                <Gamepad2 className="w-4 h-4 text-[#E5E7EB] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white">Joystick</div>
                  <div className="hidden lg:block text-[10px] text-[#8B93A1]">
                    Linked to movement
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleAddElement('move-button', { direction: 'right' })}
                className="flex items-center gap-2.5 px-3 py-2 bg-[#1B1D23] hover:bg-[#252831] border border-[#2E313A] rounded-[4px] text-left cursor-pointer whitespace-nowrap"
              >
                <ArrowRight className="w-4 h-4 text-[#E5E7EB] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white">Move Button</div>
                  <div className="hidden lg:block text-[10px] text-[#8B93A1]">
                    Directional movement
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleAddElement('jump-button')}
                className="flex items-center gap-2.5 px-3 py-2 bg-[#1B1D23] hover:bg-[#252831] border border-[#2E313A] rounded-[4px] text-left cursor-pointer whitespace-nowrap"
              >
                <ArrowUp className="w-4 h-4 text-[#E5E7EB] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white">Jump Button</div>
                  <div className="hidden lg:block text-[10px] text-[#8B93A1]">
                    Platformer only
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleAddElement('button')}
                className="flex items-center gap-2.5 px-3 py-2 bg-[#1B1D23] hover:bg-[#252831] border border-[#2E313A] rounded-[4px] text-left cursor-pointer whitespace-nowrap"
              >
                <MousePointerClick className="w-4 h-4 text-[#E5E7EB] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white">Button</div>
                  <div className="hidden lg:block text-[10px] text-[#8B93A1]">
                    Interactive press button
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleAddElement('decoration')}
                className="flex items-center gap-2.5 px-3 py-2 bg-[#1B1D23] hover:bg-[#252831] border border-[#2E313A] rounded-[4px] text-left cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-[#E5E7EB] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-white">UI Decoration</div>
                  <div className="hidden lg:block text-[10px] text-[#8B93A1]">
                    Visual or touchable panel
                  </div>
                </div>
              </button>
            </div>

            <div className="hidden lg:block pt-3 border-t border-[#24262C] space-y-2">
              <div className="text-[11px] font-semibold text-[#9CA3AF]">Quick Presets</div>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleApplyPreset('platformer')}
                  className="h-7 px-2.5 bg-[#191B20] hover:bg-[#242730] border border-[#2E313A] rounded-[3px] text-[11px] text-[#D1D5DB] hover:text-white text-left cursor-pointer"
                >
                  Platformer Controls
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset('topdown')}
                  className="h-7 px-2.5 bg-[#191B20] hover:bg-[#242730] border border-[#2E313A] rounded-[3px] text-[11px] text-[#D1D5DB] hover:text-white text-left cursor-pointer"
                >
                  Top-Down Joystick
                </button>
                {activeLayout.elements.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleApplyPreset('clear')}
                    className="h-7 px-2.5 bg-[#191B20] hover:bg-[#2B1D1F] border border-[#2E313A] hover:border-[#7F1D1D] rounded-[3px] text-[11px] text-[#9CA3AF] hover:text-[#FCA5A5] text-left cursor-pointer"
                  >
                    Clear Layout
                  </button>
                )}
              </div>
            </div>

            <div className="hidden lg:block pt-3 border-t border-[#24262C] space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                <span>Elements ({activeLayout.elements.length})</span>
              </div>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {activeLayout.elements.map((el) => (
                  <button
                    key={el.id}
                    type="button"
                    onClick={() => setSelectedElementId(el.id)}
                    className={`w-full px-2 py-1.5 rounded-[3px] text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                      el.id === selectedElementId
                        ? 'bg-[#282B34] text-white border border-[#4B5563]'
                        : 'bg-[#181A1F] text-[#D1D5DB] hover:bg-[#202229] border border-transparent'
                    }`}
                  >
                    <span className="truncate">{el.name}</span>
                    <span className="text-[10px] font-mono tabular-nums text-[#8B93A1] shrink-0">
                      {el.width}px
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Center Simulated Screen Canvas */}
          <main
            onPointerDown={() => setSelectedElementId(null)}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerCancel={handleStagePointerUp}
            className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 overflow-hidden bg-[#090A0D]"
          >
            <div
              ref={stageRef}
              className={`relative bg-[#13151A] border border-[#343844] rounded-[4px] overflow-hidden shadow-2xl touch-none ${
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
                      stroke="rgba(255,255,255,0.04)"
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
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray="4 4"
                />
                <line
                  x1="0"
                  y1="50%"
                  x2="100%"
                  y2="50%"
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray="4 4"
                />
              </svg>

              {activeLayout.elements.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
                  <Layers className="w-7 h-7 text-[#4B5563] mb-2" aria-hidden="true" />
                  <p className="text-xs font-medium text-[#D1D5DB]">
                    Empty Game UI Layout
                  </p>
                  <p className="text-[11px] text-[#8B93A1] max-w-xs mt-1">
                    Add a Joystick, Move Button, Jump Button (Platformer), or UI Decoration from the left panel, then drag and resize it here.
                  </p>
                </div>
              )}

              {activeLayout.elements.map((el) => {
                const isSelected = el.id === selectedElementId;
                const sprite = el.spriteAssetId ? imagesById.get(el.spriteAssetId) : undefined;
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
                      isSelected ? 'ring-2 ring-white z-20' : 'z-10'
                    }`}
                  >
                    {el.type === 'joystick' && (
                      <div className="w-full h-full rounded-full bg-white/10 border-2 border-white/40 flex items-center justify-center">
                        <div className="w-[42%] h-[42%] rounded-full bg-white/75 border border-white shadow-md" />
                      </div>
                    )}

                    {el.type === 'move-button' && (
                      <div className="w-full h-full rounded-[6px] bg-[#1E2129]/85 border-2 border-white/45 flex items-center justify-center text-white">
                        <MoveDirectionIcon
                          direction={el.direction}
                          className="w-[48%] h-[48%]"
                        />
                      </div>
                    )}

                    {el.type === 'jump-button' && (
                      <div className="w-full h-full rounded-full bg-[#1E2129]/85 border-2 border-white/50 flex flex-col items-center justify-center text-white">
                        <ArrowUp className="w-[40%] h-[40%]" />
                        <span className="text-[10px] font-semibold tracking-wide leading-none">
                          {el.label || 'JUMP'}
                        </span>
                      </div>
                    )}

                    {el.type === 'button' && (
                      <div
                        style={{
                          backgroundColor: sprite
                            ? 'transparent'
                            : el.backgroundColor || '#2563EB',
                        }}
                        className={`w-full h-full rounded-[6px] flex items-center justify-center overflow-hidden ${
                          sprite ? '' : 'border-2 border-white/60 shadow-sm'
                        }`}
                      >
                        {sprite ? (
                          <img
                            src={sprite.dataUrl}
                            alt={el.name}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-contain pointer-events-none ${
                              textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                            }`}
                          />
                        ) : (
                          <span className="text-xs font-semibold tracking-wide text-white px-2 truncate">
                            {el.label || el.name}
                          </span>
                        )}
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
                            className={`w-full h-full object-contain pointer-events-none ${
                              textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                            }`}
                          />
                        ) : (
                          <span className="text-xs font-medium text-[#D1D5DB] px-2 truncate">
                            {el.label || el.name}
                          </span>
                        )}
                      </div>
                    )}

                    {isSelected && (
                      <button
                        type="button"
                        onPointerDown={(e) => handleElementPointerDown(e, el, 'resize')}
                        aria-label={`Resize ${el.name}`}
                        title="Drag to resize"
                        className="absolute -bottom-2 -right-2 w-5 h-5 bg-white text-[#141517] border border-[#141517] rounded-[2px] flex items-center justify-center cursor-nwse-resize touch-none shadow"
                      >
                        <span className="w-2 h-2 border-r-2 border-b-2 border-[#141517]" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </main>

          {/* Right Element Inspector */}
          <aside className="lg:w-72 bg-[#141518] border-t lg:border-t-0 lg:border-l border-[#26282E] p-3.5 overflow-y-auto shrink-0 max-h-64 lg:max-h-none">
            {selectedElement ? (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#24262C]">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {getUiElementTypeLabel(selectedElement.type)}
                    </div>
                    <div className="text-[11px] text-[#8B93A1]">
                      {selectedElement.type === 'jump-button'
                        ? 'Platformer only'
                        : selectedElement.type === 'button'
                        ? 'Interactive UI button'
                        : selectedElement.type === 'decoration'
                        ? selectedElement.detectTouch
                          ? 'Touchable decoration'
                          : 'Decorative only'
                        : 'Adapts to player control'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={handleDuplicateSelected}
                      title="Duplicate element"
                      aria-label="Duplicate element"
                      className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#D1D5DB] hover:text-white hover:bg-[#26282F] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      title="Delete element"
                      aria-label="Delete element"
                      className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-[#FCA5A5] hover:bg-[#2B1D1F] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="ui-el-name" className="block text-[11px] text-[#9CA3AF]">
                    Element Name
                  </label>
                  <input
                    id="ui-el-name"
                    type="text"
                    value={selectedElement.name}
                    onChange={(e) => updateSelectedElement({ name: e.target.value })}
                    maxLength={32}
                    className="w-full h-8 px-2.5 bg-[#0F1013] border border-[#2E3036] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                  />
                </div>

                {selectedElement.type === 'move-button' && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] text-[#9CA3AF]">Direction</span>
                    <div className="grid grid-cols-4 border border-[#2E3036] rounded-[3px] bg-[#0F1013] p-0.5">
                      {(['left', 'right', 'up', 'down'] as UiMoveDirection[]).map((dir) => (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => updateSelectedElement({ direction: dir })}
                          className={`py-1.5 flex items-center justify-center rounded-[2px] cursor-pointer ${
                            selectedElement.direction === dir
                              ? 'bg-[#2E3138] text-white'
                              : 'text-[#8B93A1] hover:text-white'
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
                  selectedElement.type === 'button' ||
                  selectedElement.type === 'decoration') && (
                  <div className="space-y-1">
                    <label htmlFor="ui-el-label" className="block text-[11px] text-[#9CA3AF]">
                      Label
                    </label>
                    <input
                      id="ui-el-label"
                      type="text"
                      value={selectedElement.label ?? ''}
                      onChange={(e) => updateSelectedElement({ label: e.target.value })}
                      placeholder={
                        selectedElement.type === 'jump-button'
                          ? 'JUMP'
                          : selectedElement.type === 'button'
                          ? 'ACTION'
                          : 'Optional text'
                      }
                      maxLength={24}
                      className="w-full h-8 px-2.5 bg-[#0F1013] border border-[#2E3036] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                    />
                  </div>
                )}

                {selectedElement.type === 'decoration' && (
                  <div className="pt-1 border-t border-[#24262C]">
                    <label className="flex items-start gap-2.5 py-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedElement.detectTouch)}
                        onChange={(e) =>
                          updateSelectedElement({ detectTouch: e.target.checked })
                        }
                        className="mt-0.5 accent-[#E5E7EB] cursor-pointer"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-white">
                          Detect Touch
                        </span>
                        <span className="block text-[11px] text-[#8B93A1] leading-snug">
                          Allow detecting whether this decoration was touched or held.
                        </span>
                      </span>
                    </label>
                  </div>
                )}

                {selectedElement.type === 'decoration' || selectedElement.type === 'button' ? (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label htmlFor="ui-el-w" className="block text-[11px] text-[#9CA3AF]">
                        Width (px)
                      </label>
                      <input
                        id="ui-el-w"
                        type="number"
                        min={28}
                        max={320}
                        value={selectedElement.width}
                        onChange={(e) => {
                          const v = Math.max(28, Math.min(320, Number(e.target.value) || 28));
                          updateSelectedElement({ width: v });
                        }}
                        className="w-full h-8 px-2 bg-[#0F1013] border border-[#2E3036] rounded-[3px] text-xs font-mono tabular-nums text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="ui-el-h" className="block text-[11px] text-[#9CA3AF]">
                        Height (px)
                      </label>
                      <input
                        id="ui-el-h"
                        type="number"
                        min={28}
                        max={320}
                        value={selectedElement.height}
                        onChange={(e) => {
                          const v = Math.max(28, Math.min(320, Number(e.target.value) || 28));
                          updateSelectedElement({ height: v });
                        }}
                        className="w-full h-8 px-2 bg-[#0F1013] border border-[#2E3036] rounded-[3px] text-xs font-mono tabular-nums text-white"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#9CA3AF]">Size</span>
                      <span className="font-mono tabular-nums text-white">
                        {selectedElement.width}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={220}
                      value={selectedElement.width}
                      onChange={(e) => {
                        const sz = Number(e.target.value);
                        updateSelectedElement({ width: sz, height: sz });
                      }}
                      aria-label="Element size"
                      className="w-full accent-[#E5E7EB] cursor-pointer"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9CA3AF]">Opacity</span>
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
                    className="w-full accent-[#E5E7EB] cursor-pointer"
                  />
                </div>

                {(selectedElement.type === 'decoration' ||
                  selectedElement.type === 'button') && (
                  <div className="space-y-2 pt-2 border-t border-[#24262C]">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#D1D5DB]">
                        Image / Drawing
                      </span>
                      {assignedDecorationImage && (
                        <button
                          type="button"
                          onClick={() => updateSelectedElement({ spriteAssetId: undefined })}
                          className="text-[11px] text-[#9CA3AF] hover:text-[#FCA5A5] cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>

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
                        className="inline-flex items-center gap-1 h-7 px-2 bg-[#25272E] hover:bg-[#30333C] border border-[#363942] rounded-[3px] text-[11px] text-[#E5E7EB] cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Import</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowExistingPicker((v) => !v)}
                        className="inline-flex items-center gap-1 h-7 px-2 bg-[#25272E] hover:bg-[#30333C] border border-[#363942] rounded-[3px] text-[11px] text-[#E5E7EB] cursor-pointer"
                      >
                        <Images className="w-3 h-3" />
                        <span>Use Existing</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsCanvasSizeOpen(true)}
                        className="inline-flex items-center gap-1 h-7 px-2 bg-[#E5E7EB] hover:bg-white rounded-[3px] text-[11px] font-semibold text-[#141517] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Draw</span>
                      </button>
                    </div>

                    {error && <p className="text-[11px] text-[#F87171]">{error}</p>}

                    {showExistingPicker && (
                      <div className="bg-[#0F1013] border border-[#2E3036] rounded-[4px] p-2 space-y-2">
                        <div className="relative">
                          <Search className="w-3 h-3 text-[#8B93A1] absolute left-2 top-1/2 -translate-y-1/2" />
                          <input
                            type="search"
                            value={existingSearch}
                            onChange={(e) => setExistingSearch(e.target.value)}
                            placeholder="Search drawings..."
                            className="w-full h-7 pl-7 pr-2 bg-[#16181D] border border-[#2E3036] rounded-[3px] text-[11px] text-white"
                          />
                        </div>
                        <div className="grid grid-cols-4 gap-1 max-h-32 overflow-y-auto">
                          {drawingAssets.map((img) => (
                            <button
                              key={img.id}
                              type="button"
                              onClick={() => {
                                updateSelectedElement({ spriteAssetId: img.id });
                                setShowExistingPicker(false);
                              }}
                              className="aspect-square bg-[#181A1F] border border-[#2E3036] hover:border-white rounded-[2px] p-1 cursor-pointer"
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
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#9CA3AF]">Panel Color</span>
                        <input
                          type="color"
                          value={selectedElement.backgroundColor || '#1E2028'}
                          onChange={(e) =>
                            updateSelectedElement({
                              backgroundColor: e.target.value.toUpperCase(),
                            })
                          }
                          aria-label="Decoration panel color"
                          className="w-8 h-7 bg-transparent border border-[#34363C] rounded-[3px] cursor-pointer"
                        />
                      </div>
                    )}
                  </div>
                )}

                {(selectedElement.type === 'button' ||
                  (selectedElement.type === 'decoration' && selectedElement.detectTouch)) && (
                  <div className="space-y-2 pt-2 border-t border-[#24262C]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#D1D5DB]">
                        Scripts ({selectedElement.scripts?.length ?? 0})
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const existing = selectedElement.scripts ?? [];
                            const created = createObjectScript(
                              `Script ${existing.length + 1}`
                            );
                            updateSelectedElement({ scripts: [...existing, created] });
                            setActiveScriptId(created.id);
                            setIsScriptMenuOpen(true);
                          }}
                          className="inline-flex items-center gap-1 h-6 px-2 bg-[#25272E] hover:bg-[#30333C] border border-[#363942] rounded-[3px] text-[10px] font-medium text-white cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>New</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveScriptId(selectedElement.scripts?.[0]?.id ?? null);
                            setIsScriptMenuOpen(true);
                          }}
                          className="inline-flex items-center gap-1 h-6 px-2 bg-[#E5E7EB] hover:bg-white rounded-[3px] text-[10px] font-semibold text-[#141517] cursor-pointer"
                        >
                          <Code2 className="w-3 h-3" />
                          <span>Menu</span>
                        </button>
                      </div>
                    </div>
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
                            className="w-full h-7 px-2 bg-[#0F1013] hover:bg-[#1E2028] border border-[#2E3036] rounded-[3px] flex items-center justify-between gap-2 text-left text-[11px] text-white cursor-pointer"
                          >
                            <span className="truncate">{sc.name}</span>
                            <span className="text-[10px] text-[#8B93A1] shrink-0">
                              {sc.enabled ? 'On' : 'Off'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-[#8B93A1] space-y-1.5">
                <p className="font-medium text-[#D1D5DB]">No element selected</p>
                <p className="text-[11px] leading-relaxed">
                  Click an element on the screen to move, resize (drag its bottom-right handle or use the slider), or customize it.
                </p>
              </div>
            )}
          </aside>
        </div>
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
          scripts={selectedElement.scripts ?? []}
          initialScriptId={activeScriptId}
          onClose={() => setIsScriptMenuOpen(false)}
          onChangeScripts={(nextScripts: ObjectScript[]) =>
            updateSelectedElement({ scripts: nextScripts })
          }
        />
      )}
    </>
  );
}
