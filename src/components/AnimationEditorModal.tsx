import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  Film,
  Images,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CanvasConfig,
  NamedAnimationClip,
  ObjectAnimationsConfig,
  ObjectAssetType,
  OnionSkinConfig,
  UniversalAsset,
} from '../types/asset';
import type { TextureFilter } from '../types/project';
import {
  createNamedAnimationClip,
  getAnimationClipsList,
  normalizeObjectAnimations,
} from '../utils/animations';
import { readImageFileWithDimensions } from '../utils/audio';
import { CanvasSizeModal } from './CanvasSizeModal';
import { DrawingEditor, type OnionSkinLayer } from './DrawingEditor';
import { UnsavedChangesModal } from './UnsavedChangesModal';

interface AnimationEditorModalProps {
  isOpen: boolean;
  objectName: string;
  objectType: ObjectAssetType;
  initialAnimations?: ObjectAnimationsConfig;
  initialClipId?: string;
  defaultSpriteAssetId?: string;
  allAssets: UniversalAsset[];
  textureFilter: TextureFilter;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onApply: (animations: ObjectAnimationsConfig) => void;
  onClose: () => void;
}

export function AnimationEditorModal({
  isOpen,
  objectName,
  objectType,
  initialAnimations,
  initialClipId,
  defaultSpriteAssetId,
  allAssets,
  textureFilter,
  onSaveAsset,
  onApply,
  onClose,
}: AnimationEditorModalProps) {
  const [animations, setAnimations] = useState<ObjectAnimationsConfig>(() =>
    normalizeObjectAnimations(initialAnimations, objectType)
  );
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [newClipName, setNewClipName] = useState('');
  const [isCreatingClip, setIsCreatingClip] = useState(false);
  const [selectedFrameIndex, setSelectedFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playFrameIndex, setPlayFrameIndex] = useState(0);

  const [showExistingPicker, setShowExistingPicker] = useState(false);
  const [existingSearch, setExistingSearch] = useState('');
  const [isCanvasSizeOpen, setIsCanvasSizeOpen] = useState(false);
  const [drawingSession, setDrawingSession] = useState<{
    config: CanvasConfig;
    editingAsset: UniversalAsset | null;
    insertAfterIndex: number | null;
    targetFrameIndex: number | null;
  } | null>(null);
  const [error, setError] = useState('');
  const [baselineJson, setBaselineJson] = useState('');
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);

  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const normalized = normalizeObjectAnimations(initialAnimations, objectType);
    const list = getAnimationClipsList(normalized);
    setAnimations(normalized);
    setBaselineJson(JSON.stringify(normalized));
    setShowUnsavedPrompt(false);
    const preferred =
      initialClipId && list.some((c) => c.id === initialClipId)
        ? initialClipId
        : list[0]?.id ?? null;
    setActiveClipId(preferred);
    setNewClipName('');
    setIsCreatingClip(false);
    setSelectedFrameIndex(0);
    setPlayFrameIndex(0);
    setIsPlaying(false);
    setShowExistingPicker(false);
    setDrawingSession(null);
    setIsCanvasSizeOpen(false);
    setError('');
  }, [isOpen, initialAnimations, objectType, initialClipId]);

  const hasUnsavedChanges = useMemo(() => {
    if (!isOpen || !baselineJson) return false;
    return JSON.stringify(normalizeObjectAnimations(animations, objectType)) !== baselineJson;
  }, [isOpen, baselineJson, animations, objectType]);

  const clips = useMemo(() => getAnimationClipsList(animations), [animations]);

  const activeClip: NamedAnimationClip | null = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? clips[0] ?? null,
    [clips, activeClipId]
  );

  useEffect(() => {
    if (!activeClip || activeClip.frames.length === 0) {
      setSelectedFrameIndex(0);
      setIsPlaying(false);
    } else if (selectedFrameIndex >= activeClip.frames.length) {
      setSelectedFrameIndex(activeClip.frames.length - 1);
    }
  }, [activeClip, selectedFrameIndex]);

  useEffect(() => {
    if (!isOpen || !isPlaying || !activeClip || activeClip.frames.length <= 1) return;
    const intervalMs = Math.max(33, Math.round(1000 / Math.max(1, activeClip.fps)));
    const timer = window.setInterval(() => {
      setPlayFrameIndex((prev) => {
        const next = prev + 1;
        if (next >= activeClip.frames.length) {
          if (activeClip.loop) return 0;
          setIsPlaying(false);
          return activeClip.frames.length - 1;
        }
        return next;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isOpen, isPlaying, activeClip]);

  const imagesById = useMemo(() => {
    const map = new Map<string, UniversalAsset>();
    for (const a of allAssets) {
      if (a.kind === 'image') map.set(a.id, a);
    }
    return map;
  }, [allAssets]);

  const libraryImages = useMemo(() => {
    const imgs = allAssets.filter((a) => a.kind === 'image');
    const q = existingSearch.trim().toLowerCase();
    if (!q) return imgs;
    return imgs.filter((a) => a.name.toLowerCase().includes(q));
  }, [allAssets, existingSearch]);

  useEffect(() => {
    if (!isOpen || isCanvasSizeOpen || drawingSession) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (showUnsavedPrompt) setShowUnsavedPrompt(false);
        else if (hasUnsavedChanges) setShowUnsavedPrompt(true);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isCanvasSizeOpen, drawingSession, showUnsavedPrompt, hasUnsavedChanges, onClose]);

  if (!isOpen) return null;

  const updateActiveClip = (updater: (clip: NamedAnimationClip) => NamedAnimationClip) => {
    if (!activeClip) return;
    setAnimations((prev) => {
      const currentClips = getAnimationClipsList(prev);
      return {
        clips: currentClips.map((c) => (c.id === activeClip.id ? updater(c) : c)),
      };
    });
  };

  const handleCreateClip = (rawName?: string) => {
    const currentClips = getAnimationClipsList(animations);
    const trimmed = (rawName ?? newClipName).trim();
    const fallbackName = `Animación ${currentClips.length + 1}`;
    const baseName = trimmed || fallbackName;
    let uniqueName = baseName;
    let suffix = 2;
    while (currentClips.some((c) => c.name.toLowerCase() === uniqueName.toLowerCase())) {
      uniqueName = `${baseName} ${suffix}`;
      suffix += 1;
    }
    const created = createNamedAnimationClip(uniqueName, 8);
    setAnimations({ clips: [...currentClips, created] });
    setActiveClipId(created.id);
    setNewClipName('');
    setIsCreatingClip(false);
    setSelectedFrameIndex(0);
    setPlayFrameIndex(0);
    setIsPlaying(false);
  };

  const handleDuplicateClip = (clip: NamedAnimationClip) => {
    const currentClips = getAnimationClipsList(animations);
    let copyName = `${clip.name} Copy`;
    let suffix = 2;
    while (currentClips.some((c) => c.name.toLowerCase() === copyName.toLowerCase())) {
      copyName = `${clip.name} Copy ${suffix}`;
      suffix += 1;
    }
    const created: NamedAnimationClip = {
      ...clip,
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: copyName,
      frames: clip.frames.map((f) => ({
        ...f,
        id: `frm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      })),
      onionSkin: { ...clip.onionSkin },
    };
    const nextClips = [...currentClips, created];
    setAnimations({ clips: nextClips });
    setActiveClipId(created.id);
    setSelectedFrameIndex(0);
    setPlayFrameIndex(0);
    setIsPlaying(false);
  };

  const handleDeleteClip = (clipId: string) => {
    const currentClips = getAnimationClipsList(animations);
    const nextClips = currentClips.filter((c) => c.id !== clipId);
    setAnimations({ clips: nextClips });
    if (activeClip?.id === clipId) {
      setActiveClipId(nextClips[0]?.id ?? null);
      setSelectedFrameIndex(0);
      setPlayFrameIndex(0);
      setIsPlaying(false);
    }
  };

  const updateOnionSkin = (updates: Partial<OnionSkinConfig>) => {
    updateActiveClip((clip) => ({
      ...clip,
      onionSkin: { ...clip.onionSkin, ...updates },
    }));
  };

  const buildOnionSkinLayersForIndex = (
    centerIndex: number,
    isInsertingNew = false
  ): OnionSkinLayer[] => {
    if (!activeClip) return [];
    const os = activeClip.onionSkin;
    if (!os.enabled || activeClip.frames.length === 0) return [];
    const layers: OnionSkinLayer[] = [];

    if (os.prevFrames > 0) {
      for (let offset = os.prevFrames; offset >= 1; offset -= 1) {
        const idx = isInsertingNew ? centerIndex - offset + 1 : centerIndex - offset;
        if (idx >= 0 && idx < activeClip.frames.length) {
          const asset = imagesById.get(activeClip.frames[idx].spriteAssetId);
          if (asset) {
            layers.push({
              dataUrl: asset.dataUrl,
              role: 'prev',
              opacity: Math.max(0.08, os.opacity / offset),
            });
          }
        }
      }
    }

    if (os.nextFrames > 0) {
      for (let offset = 1; offset <= os.nextFrames; offset += 1) {
        const idx = centerIndex + offset;
        if (idx >= 0 && idx < activeClip.frames.length) {
          const asset = imagesById.get(activeClip.frames[idx].spriteAssetId);
          if (asset) {
            layers.push({
              dataUrl: asset.dataUrl,
              role: 'next',
              opacity: Math.max(0.08, os.opacity / offset),
            });
          }
        }
      }
    }

    return layers;
  };

  const inferDefaultCanvasConfig = (): CanvasConfig => {
    const refFrame =
      activeClip?.frames[selectedFrameIndex] ??
      activeClip?.frames[0] ??
      (defaultSpriteAssetId ? { spriteAssetId: defaultSpriteAssetId } : null);
    const refAsset = refFrame ? imagesById.get(refFrame.spriteAssetId) : undefined;
    if (refAsset) {
      const sz = Math.max(8, Math.min(256, refAsset.width || 32));
      return {
        type: refAsset.canvasType ?? (textureFilter === 'linear' ? 'smooth' : 'pixel'),
        size: sz,
        cellsX: refAsset.cellsX ?? 1,
        cellsY: refAsset.cellsY ?? 1,
      };
    }
    return {
      type: textureFilter === 'linear' ? 'smooth' : 'pixel',
      size: 32,
      cellsX: 1,
      cellsY: 1,
    };
  };

  const handleOpenEditFrame = (frameIndex: number) => {
    if (!activeClip) return;
    const frame = activeClip.frames[frameIndex];
    if (!frame) return;
    const asset = imagesById.get(frame.spriteAssetId);
    if (!asset) return;
    setIsPlaying(false);
    setDrawingSession({
      config: {
        type: asset.canvasType ?? (textureFilter === 'linear' ? 'smooth' : 'pixel'),
        size: Math.max(8, Math.min(256, asset.width || 32)),
        cellsX: asset.cellsX ?? 1,
        cellsY: asset.cellsY ?? 1,
      },
      editingAsset: asset,
      insertAfterIndex: null,
      targetFrameIndex: frameIndex,
    });
  };

  const handleDuplicateFrame = async (frameIndex: number) => {
    if (!activeClip) return;
    const frame = activeClip.frames[frameIndex];
    if (!frame) return;
    const asset = imagesById.get(frame.spriteAssetId);
    if (!asset) return;
    const now = new Date().toISOString();
    const clonedAsset: UniversalAsset = {
      ...asset,
      id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${objectName} (${activeClip.name} ${activeClip.frames.length + 1})`,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveAsset(clonedAsset);
    const newFrame = {
      id: `frm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      spriteAssetId: clonedAsset.id,
    };
    updateActiveClip((clip) => {
      const nextFrames = [...clip.frames];
      nextFrames.splice(frameIndex + 1, 0, newFrame);
      return { ...clip, frames: nextFrames };
    });
    setSelectedFrameIndex(frameIndex + 1);
  };

  const handleMoveFrame = (index: number, delta: -1 | 1) => {
    if (!activeClip) return;
    const target = index + delta;
    if (target < 0 || target >= activeClip.frames.length) return;
    updateActiveClip((clip) => {
      const next = [...clip.frames];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...clip, frames: next };
    });
    setSelectedFrameIndex(target);
  };

  const handleDeleteFrame = (index: number) => {
    if (!activeClip) return;
    updateActiveClip((clip) => ({
      ...clip,
      frames: clip.frames.filter((_, i) => i !== index),
    }));
    setSelectedFrameIndex((prev) => Math.max(0, Math.min(prev, activeClip.frames.length - 2)));
  };

  const handleImportFrameImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeClip) return;
    setError('');
    try {
      const { dataUrl, width, height } = await readImageFileWithDimensions(file);
      const now = new Date().toISOString();
      const baseName = file.name.replace(/\.[^.]+$/, '') || `${objectName} Frame`;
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
      const newFrame = {
        id: `frm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        spriteAssetId: newImage.id,
      };
      const insertAt =
        activeClip.frames.length > 0 ? selectedFrameIndex + 1 : 0;
      updateActiveClip((clip) => {
        const next = [...clip.frames];
        next.splice(insertAt, 0, newFrame);
        return { ...clip, frames: next };
      });
      setSelectedFrameIndex(insertAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import frame image.');
    }
  };

  const handleAppendExistingAsset = (assetId: string) => {
    if (!activeClip) return;
    const newFrame = {
      id: `frm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      spriteAssetId: assetId,
    };
    const insertAt =
      activeClip.frames.length > 0 ? selectedFrameIndex + 1 : 0;
    updateActiveClip((clip) => {
      const next = [...clip.frames];
      next.splice(insertAt, 0, newFrame);
      return { ...clip, frames: next };
    });
    setSelectedFrameIndex(insertAt);
    setShowExistingPicker(false);
  };

  const displayedIndex = isPlaying ? playFrameIndex : selectedFrameIndex;
  const displayedFrame = activeClip?.frames[displayedIndex];
  const displayedAsset = displayedFrame
    ? imagesById.get(displayedFrame.spriteAssetId)
    : undefined;
  const stageOnionLayers = !isPlaying && activeClip
    ? buildOnionSkinLayersForIndex(selectedFrameIndex, false)
    : [];

  const editorOnionLayers = drawingSession
    ? drawingSession.editingAsset && drawingSession.targetFrameIndex !== null
      ? buildOnionSkinLayersForIndex(drawingSession.targetFrameIndex, false)
      : buildOnionSkinLayersForIndex(drawingSession.insertAfterIndex ?? -1, true)
    : undefined;

  return (
    <>
      <div
        className="fixed inset-0 z-[80] bg-[#0B0D12] text-[#E4E6F0] flex flex-col p-2 gap-2 select-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby="animation-editor-title"
      >
        <header className="min-h-13 py-1.5 px-3 sm:px-4 bg-[#171A23] ring-1 ring-white/8 rounded-[20px] flex flex-wrap items-center justify-between gap-2 shrink-0 shadow-md">
          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                if (hasUnsavedChanges) setShowUnsavedPrompt(true);
                else onClose();
              }}
              aria-label="Close animation editor"
              className="m3-motion w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/8 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
            <Film className="w-4 h-4 text-[#A8C7FA] shrink-0" aria-hidden="true" />
            <h2
              id="animation-editor-title"
              className="font-display text-sm font-semibold text-white whitespace-nowrap"
            >
              Animations
            </h2>
            <span className="text-xs text-[#9CA4BA] truncate hidden sm:inline">
              · {objectName}
            </span>

            <div className="flex items-center gap-1 ml-2 p-1 bg-[#11131A] ring-1 ring-white/8 rounded-full overflow-x-auto max-w-full">
              {clips.map((clip) => {
                const active = activeClip?.id === clip.id;
                return (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() => {
                      setActiveClipId(clip.id);
                      setSelectedFrameIndex(0);
                      setPlayFrameIndex(0);
                      setIsPlaying(false);
                    }}
                    className={`m3-motion h-7 px-3 rounded-full text-xs whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#244075] text-[#D6E3FF] font-semibold'
                        : 'text-[#9CA4BA] hover:text-white'
                    }`}
                  >
                    {clip.name}{' '}
                    <span className="font-mono tabular-nums opacity-75">
                      ({clip.frames.length})
                    </span>
                  </button>
                );
              })}

              {isCreatingClip ? (
                <div className="flex items-center gap-1 pl-1">
                  <input
                    type="text"
                    value={newClipName}
                    onChange={(e) => setNewClipName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCreateClip();
                      }
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setIsCreatingClip(false);
                        setNewClipName('');
                      }
                    }}
                    placeholder="Nombre (ej. correr)..."
                    autoFocus
                    maxLength={32}
                    className="h-7 w-36 px-2.5 bg-[#1E222E] border border-[#A8C7FA] rounded-full text-xs text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleCreateClip()}
                    className="h-7 px-2.5 rounded-full bg-[#A8C7FA] text-[#062E6F] text-[11px] font-semibold cursor-pointer"
                  >
                    OK
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsCreatingClip(true)}
                  className="m3-motion inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-xs font-medium text-[#A8C7FA] hover:bg-[#244075]/45 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Nueva animación</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!activeClip || activeClip.frames.length === 0) return;
                setPlayFrameIndex(selectedFrameIndex);
                setIsPlaying((v) => !v);
              }}
              disabled={!activeClip || activeClip.frames.length === 0}
              className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#262B3A] hover:bg-[#303749] rounded-full text-xs font-medium text-[#DAE2F9] hover:text-white disabled:opacity-40 cursor-pointer whitespace-nowrap"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Preview</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onApply(normalizeObjectAnimations(animations, objectType))}
              className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{hasUnsavedChanges ? 'Guardar animaciones*' : 'Guardar animaciones'}</span>
            </button>
          </div>
        </header>

        {!activeClip ? (
          <div className="flex-1 flex flex-col items-center justify-center bg-[#11131A] ring-1 ring-white/8 rounded-[22px] p-8 text-center space-y-4">
            <Film className="w-10 h-10 text-[#7D859C]" aria-hidden="true" />
            <div className="space-y-1 max-w-md">
              <h3 className="font-display text-base font-semibold text-white">
                Sin animaciones todavía
              </h3>
              <p className="text-xs text-[#9CA4BA] leading-relaxed">
                No hay animaciones por defecto. Añade clips con nombre (por ejemplo: caminar, saltar, atacar) y reprodúcelos desde tus bloques de Script.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newClipName}
                onChange={(e) => setNewClipName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCreateClip();
                  }
                }}
                placeholder="Nombre de la animación..."
                maxLength={32}
                className="h-9 w-56 px-3.5 bg-[#171A23] border border-white/15 rounded-full text-xs text-white placeholder:text-[#7E869B] focus:outline-none focus:border-[#A8C7FA]"
              />
              <button
                type="button"
                onClick={() => handleCreateClip()}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Añadir animación</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col lg:flex-row min-h-0 gap-2 overflow-hidden">
            {/* Center Stage + Timeline */}
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#11131A] ring-1 ring-white/8 rounded-[22px]">
              {/* Preview Canvas */}
              <div className="flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6">
                <div className="relative w-full max-w-[300px] aspect-square bg-[#171A23] ring-1 ring-white/10 rounded-[24px] overflow-hidden flex items-center justify-center shadow-xl">
                  <svg
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    <defs>
                      <pattern
                        id="anim-checker"
                        width="24"
                        height="24"
                        patternUnits="userSpaceOnUse"
                      >
                        <rect width="12" height="12" fill="#23262E" />
                        <rect x="12" width="12" height="12" fill="#1A1C22" />
                        <rect y="12" width="12" height="12" fill="#1A1C22" />
                        <rect x="12" y="12" width="12" height="12" fill="#23262E" />
                      </pattern>
                    </defs>
                    <rect width="100%" height="100%" fill="url(#anim-checker)" />
                  </svg>

                  {stageOnionLayers.map((layer, idx) => (
                    <img
                      key={`stage-onion-${layer.role}-${idx}`}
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
                      className={`absolute inset-0 w-full h-full object-contain pointer-events-none ${
                        textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                      }`}
                    />
                  ))}

                  {displayedAsset ? (
                    <img
                      src={displayedAsset.dataUrl}
                      alt={`Frame ${displayedIndex + 1}`}
                      referrerPolicy="no-referrer"
                      className={`relative z-10 w-full h-full object-contain ${
                        textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                      }`}
                    />
                  ) : (
                    <div className="relative z-10 text-center px-4 space-y-2">
                      <Film className="w-7 h-7 text-[#7D859C] mx-auto" aria-hidden="true" />
                      <div className="font-display text-xs font-medium text-[#DAE2F9]">
                        Sin fotogramas en {activeClip.name}
                      </div>
                      <p className="text-[11px] text-[#9CA4BA]">
                        Dibuja o importa fotogramas abajo para este clip.
                      </p>
                    </div>
                  )}

                  {activeClip.frames.length > 0 && (
                    <div className="absolute top-2.5 left-2.5 z-20 px-2.5 py-0.5 bg-[#171A23]/90 backdrop-blur-md ring-1 ring-white/10 rounded-full text-[10px] font-mono tabular-nums text-[#E4E6F0]">
                      Frame {displayedIndex + 1} / {activeClip.frames.length}
                    </div>
                  )}
                </div>
              </div>

              {/* Bottom Frame Timeline */}
              <div className="bg-[#171A23] border-t border-white/8 p-3.5 space-y-3 shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsCanvasSizeOpen(true)}
                      className="m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] rounded-full text-[11px] font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Draw Frame</span>
                    </button>

                    <input
                      ref={importInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImportFrameImage}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] text-[#DAE2F9] hover:text-white cursor-pointer"
                    >
                      <Upload className="w-3 h-3" aria-hidden="true" />
                      <span>Import</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowExistingPicker((v) => !v)}
                      className={`m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 rounded-full text-[11px] cursor-pointer ${
                        showExistingPicker
                          ? 'bg-[#244075] text-[#D6E3FF]'
                          : 'bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] hover:text-white'
                      }`}
                    >
                      <Images className="w-3 h-3" aria-hidden="true" />
                      <span>From Library</span>
                    </button>

                    {defaultSpriteAssetId && activeClip.frames.length === 0 && (
                      <button
                        type="button"
                        onClick={() => handleAppendExistingAsset(defaultSpriteAssetId)}
                        className="m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] text-[#DAE2F9] hover:text-white cursor-pointer"
                      >
                        <span>Use Object Sprite</span>
                      </button>
                    )}
                  </div>

                  {activeClip.frames.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEditFrame(selectedFrameIndex)}
                        className="m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                        <span>Edit Frame</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateFrame(selectedFrameIndex)}
                        title="Duplicate selected frame as new image"
                        className="m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] text-[#DAE2F9] hover:text-white cursor-pointer"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>Duplicate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveFrame(selectedFrameIndex, -1)}
                        disabled={selectedFrameIndex === 0}
                        aria-label="Move frame left"
                        className="m3-motion w-8 h-8 flex items-center justify-center bg-[#262B3A] hover:bg-[#303749] rounded-full text-[#DAE2F9] disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveFrame(selectedFrameIndex, 1)}
                        disabled={selectedFrameIndex >= activeClip.frames.length - 1}
                        aria-label="Move frame right"
                        className="m3-motion w-8 h-8 flex items-center justify-center bg-[#262B3A] hover:bg-[#303749] rounded-full text-[#DAE2F9] disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFrame(selectedFrameIndex)}
                        aria-label="Delete selected frame"
                        className="m3-motion w-8 h-8 flex items-center justify-center bg-[#5C1E24]/70 hover:bg-[#70262D] rounded-full text-[#FFDAD6] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {error && <p className="text-[11px] text-[#FFB4AB]">{error}</p>}

                {showExistingPicker && (
                  <div className="bg-[#11131A] ring-1 ring-white/8 rounded-2xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="relative flex-1 max-w-xs">
                        <Search className="w-3.5 h-3.5 text-[#9CA4BA] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={existingSearch}
                          onChange={(e) => setExistingSearch(e.target.value)}
                          placeholder="Search drawings..."
                          className="w-full h-8 pl-8 pr-3 bg-[#171A23] border border-white/10 rounded-full text-[11px] text-white focus:outline-none focus:border-[#A8C7FA]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowExistingPicker(false)}
                        className="px-2.5 py-1 rounded-full text-[11px] text-[#9CA4BA] hover:text-white hover:bg-white/8 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {libraryImages.map((img) => (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => handleAppendExistingAsset(img.id)}
                          className="m3-motion w-12 h-12 shrink-0 bg-[#1E222E] ring-1 ring-white/10 hover:ring-[#A8C7FA] rounded-xl p-1.5 cursor-pointer"
                          title={img.name}
                        >
                          <img
                            src={img.dataUrl}
                            alt={img.name}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-contain ${
                              textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {activeClip.frames.length === 0 ? (
                    <div className="h-16 px-4 flex items-center text-[11px] text-[#7D859C] border border-dashed border-white/12 rounded-2xl">
                      Timeline empty — click Draw Frame to start frame-by-frame animation.
                    </div>
                  ) : (
                    activeClip.frames.map((frame, idx) => {
                      const img = imagesById.get(frame.spriteAssetId);
                      const isSelected = idx === displayedIndex;
                      return (
                        <button
                          key={frame.id}
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            setSelectedFrameIndex(idx);
                          }}
                          onDoubleClick={() => handleOpenEditFrame(idx)}
                          className={`m3-motion relative w-16 h-16 shrink-0 rounded-2xl p-1.5 cursor-pointer ${
                            isSelected
                              ? 'bg-[#244075]/45 ring-2 ring-[#A8C7FA]'
                              : 'bg-[#1E222E] ring-1 ring-white/10 hover:ring-white/30'
                          }`}
                        >
                          {img ? (
                            <img
                              src={img.dataUrl}
                              alt={`Frame ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className={`w-full h-full object-contain ${
                                textureFilter === 'nearest' ? '[image-rendering:pixelated]' : ''
                              }`}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[10px] text-[#7D859C]">
                              Missing
                            </div>
                          )}
                          <span className="absolute bottom-1 right-1 text-[9px] font-mono tabular-nums text-[#E4E6F0] bg-[#11131A]/85 px-1.5 rounded-full">
                            {idx + 1}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Right Settings Sidebar: Clip Name/Actions, Speed, Loop, and Onion Skin */}
            <aside className="lg:w-76 bg-[#171A23] ring-1 ring-white/8 rounded-[22px] p-4 overflow-y-auto shrink-0 space-y-3.5">
              <div className="pb-3 border-b border-white/8 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-xs font-semibold text-white">
                    Clip seleccionado
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDuplicateClip(activeClip)}
                      title="Duplicar animación"
                      aria-label="Duplicar animación"
                      className="w-7 h-7 flex items-center justify-center rounded-full bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteClip(activeClip.id)}
                      title="Eliminar animación"
                      aria-label="Eliminar animación"
                      className="w-7 h-7 flex items-center justify-center rounded-full bg-[#5C1E24]/70 hover:bg-[#70262D] text-[#FFDAD6] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={activeClip.name}
                  onChange={(e) =>
                    updateActiveClip((clip) => ({ ...clip, name: e.target.value }))
                  }
                  onBlur={() =>
                    updateActiveClip((clip) => ({
                      ...clip,
                      name: clip.name.trim() || 'Animación',
                    }))
                  }
                  maxLength={32}
                  aria-label="Nombre de la animación"
                  className="w-full h-8 px-3 bg-[#11131A] border border-white/10 rounded-xl text-xs font-semibold text-white focus:outline-none focus:border-[#A8C7FA]"
                />
                <div className="text-[11px] text-[#9CA4BA]">
                  Usa este nombre en tus bloques <span className="text-[#D6E3FF]">reproducir animación</span>.
                </div>
              </div>

              <div className="p-3.5 bg-[#1E222E] ring-1 ring-white/6 rounded-2xl space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#9CA4BA]">Speed (FPS)</span>
                    <span className="font-mono tabular-nums text-white">
                      {activeClip.fps} fps
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={30}
                    value={activeClip.fps}
                    onChange={(e) =>
                      updateActiveClip((clip) => ({
                        ...clip,
                        fps: Math.max(1, Math.min(30, Number(e.target.value) || 8)),
                      }))
                    }
                    aria-label="Animation FPS"
                    className="m3-slider w-full cursor-pointer"
                  />
                </div>

                <label className="flex items-center justify-between gap-2 pt-1 border-t border-white/6 cursor-pointer">
                  <span className="text-xs text-[#DAE2F9]">Loop by default</span>
                  <input
                    type="checkbox"
                    checked={activeClip.loop}
                    onChange={(e) =>
                      updateActiveClip((clip) => ({ ...clip, loop: e.target.checked }))
                    }
                    className="accent-[#A8C7FA] cursor-pointer"
                  />
                </label>
              </div>

              <div className="p-3.5 bg-[#1E222E] ring-1 ring-white/6 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-[#A8C7FA]" aria-hidden="true" />
                    <span className="font-display text-xs font-semibold text-white">Onion Skin</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={activeClip.onionSkin.enabled}
                    onChange={(e) => updateOnionSkin({ enabled: e.target.checked })}
                    aria-label="Enable Onion Skin for this animation"
                    className="accent-[#A8C7FA] cursor-pointer"
                  />
                </div>

                <p className="text-[11px] text-[#9CA4BA] leading-snug">
                  Show nearby frames dimmed behind the canvas while drawing this animation.
                </p>

                {activeClip.onionSkin.enabled && (
                  <div className="space-y-3 pt-1">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#93C5FD]">Previous Frames</span>
                        <span className="font-mono tabular-nums text-white">
                          {activeClip.onionSkin.prevFrames}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        value={activeClip.onionSkin.prevFrames}
                        onChange={(e) =>
                          updateOnionSkin({ prevFrames: Number(e.target.value) })
                        }
                        aria-label="Previous onion skin frames"
                        className="m3-slider w-full cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#86EFAC]">Next Frames</span>
                        <span className="font-mono tabular-nums text-white">
                          {activeClip.onionSkin.nextFrames}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        value={activeClip.onionSkin.nextFrames}
                        onChange={(e) =>
                          updateOnionSkin({ nextFrames: Number(e.target.value) })
                        }
                        aria-label="Next onion skin frames"
                        className="m3-slider w-full cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#9CA4BA]">Opacity</span>
                        <span className="font-mono tabular-nums text-white">
                          {Math.round(activeClip.onionSkin.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={80}
                        step={5}
                        value={Math.round(activeClip.onionSkin.opacity * 100)}
                        onChange={(e) =>
                          updateOnionSkin({ opacity: Number(e.target.value) / 100 })
                        }
                        aria-label="Onion skin opacity"
                        className="m3-slider w-full cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>

      <CanvasSizeModal
        isOpen={isCanvasSizeOpen}
        initialConfig={inferDefaultCanvasConfig()}
        title="New Frame Canvas Size"
        onClose={() => setIsCanvasSizeOpen(false)}
        onConfirm={(cfg) => {
          setIsCanvasSizeOpen(false);
          setIsPlaying(false);
          const insertAfter =
            activeClip && activeClip.frames.length > 0 ? selectedFrameIndex : -1;
          setDrawingSession({
            config: cfg,
            editingAsset: null,
            insertAfterIndex: insertAfter,
            targetFrameIndex: null,
          });
        }}
      />

      {drawingSession && activeClip && (
        <DrawingEditor
          initialConfig={drawingSession.config}
          editingAsset={drawingSession.editingAsset}
          onionSkinLayers={editorOnionLayers}
          onClose={() => setDrawingSession(null)}
          onSave={async (payload) => {
            const now = new Date().toISOString();
            const isUpdatingExisting =
              Boolean(payload.id) && Boolean(drawingSession.editingAsset);
            const savedAsset: UniversalAsset = {
              id:
                isUpdatingExisting && payload.id
                  ? payload.id
                  : `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              kind: 'image',
              name:
                payload.name.trim() ||
                `${objectName} ${activeClip.name} ${activeClip.frames.length + 1}`,
              dataUrl: payload.dataUrl,
              width: payload.width,
              height: payload.height,
              canvasType: payload.canvasType,
              cellsX: payload.cellsX,
              cellsY: payload.cellsY,
              createdAt: drawingSession.editingAsset?.createdAt ?? now,
              updatedAt: now,
            };
            await onSaveAsset(savedAsset);

            if (!isUpdatingExisting) {
              const newFrame = {
                id: `frm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                spriteAssetId: savedAsset.id,
              };
              const insertAt =
                drawingSession.insertAfterIndex !== null &&
                drawingSession.insertAfterIndex >= 0
                  ? Math.min(activeClip.frames.length, drawingSession.insertAfterIndex + 1)
                  : activeClip.frames.length;
              updateActiveClip((clip) => {
                const next = [...clip.frames];
                next.splice(insertAt, 0, newFrame);
                return { ...clip, frames: next };
              });
              setSelectedFrameIndex(insertAt);
            }
            setDrawingSession(null);
          }}
        />
      )}

      <UnsavedChangesModal
        isOpen={showUnsavedPrompt}
        targetLabel={`las animaciones de "${objectName}"`}
        saveLabel="Guardar y salir"
        discardLabel="Salir sin guardar"
        onSaveAndExit={() => {
          setShowUnsavedPrompt(false);
          onApply(normalizeObjectAnimations(animations, objectType));
        }}
        onDiscard={() => {
          setShowUnsavedPrompt(false);
          onClose();
        }}
        onCancel={() => setShowUnsavedPrompt(false)}
      />
    </>
  );
}
