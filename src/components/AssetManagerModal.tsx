import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CanvasConfig, ObjectAssetType, UniversalAsset } from '../types/asset';
import { formatDuration, readAudioFile, readImageFileWithDimensions } from '../utils/audio';
import {
  OBJECT_TYPE_OPTIONS,
  getObjectTypeMeta,
  resolveObjectSprite,
} from '../utils/objects';
import { CanvasSizeModal } from './CanvasSizeModal';
import { DrawingEditor } from './DrawingEditor';
import { ObjectMapEditor } from './ObjectMapEditor';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';

type PrimaryAssetTab = 'image' | 'audio' | 'objects';
type ObjectSubTab = 'all' | ObjectAssetType;

interface AssetManagerModalProps {
  isOpen: boolean;
  assets: UniversalAsset[];
  onClose: () => void;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onDeleteAsset: (assetId: string) => Promise<void> | void;
}

const DEFAULT_CANVAS_CONFIG: CanvasConfig = {
  type: 'pixel',
  size: 256,
  cellsX: 1,
  cellsY: 1,
};

export function AssetManagerModal({
  isOpen,
  assets,
  onClose,
  onSaveAsset,
  onDeleteAsset,
}: AssetManagerModalProps) {
  const [primaryTab, setPrimaryTab] = useState<PrimaryAssetTab>('image');
  const [objectFilter, setObjectFilter] = useState<ObjectSubTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState('');
  const [isCanvasSizeOpen, setIsCanvasSizeOpen] = useState(false);
  const [editorState, setEditorState] = useState<{
    open: boolean;
    config: CanvasConfig;
    editingAsset: UniversalAsset | null;
  }>({
    open: false,
    config: DEFAULT_CANVAS_CONFIG,
    editingAsset: null,
  });
  const [objectModalState, setObjectModalState] = useState<{
    open: boolean;
    initialType: ObjectAssetType;
    editingObject: UniversalAsset | null;
  }>({
    open: false,
    initialType: 'block',
    editingObject: null,
  });

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);

  const imageUploadRef = useRef<HTMLInputElement>(null);
  const audioUploadRef = useRef<HTMLInputElement>(null);
  const audioElementRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current = null;
      }
      setPlayingAudioId(null);
      return;
    }
    setError('');
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen || isCanvasSizeOpen || editorState.open || objectModalState.open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (renamingId) {
          setRenamingId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCanvasSizeOpen, editorState.open, objectModalState.open, renamingId, onClose]);

  const imageAssets = useMemo(
    () => assets.filter((a) => a.kind === 'image'),
    [assets]
  );

  const audioAssets = useMemo(
    () => assets.filter((a) => a.kind === 'audio'),
    [assets]
  );

  const objectAssets = useMemo(
    () => assets.filter((a) => a.kind === 'object'),
    [assets]
  );

  const objectCounts = useMemo(() => {
    const counts: Record<ObjectAssetType, number> = {
      block: 0,
      decoration: 0,
      prop: 0,
      character: 0,
    };
    for (const a of objectAssets) {
      if (a.objectType && a.objectType in counts) {
        counts[a.objectType] += 1;
      }
    }
    return counts;
  }, [objectAssets]);

  const visibleAssets = useMemo(() => {
    let base: UniversalAsset[];
    if (primaryTab === 'image') {
      base = imageAssets;
    } else if (primaryTab === 'audio') {
      base = audioAssets;
    } else if (objectFilter === 'all') {
      base = objectAssets;
    } else {
      base = objectAssets.filter((a) => a.objectType === objectFilter);
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((asset) => asset.name.toLowerCase().includes(q));
  }, [primaryTab, objectFilter, imageAssets, audioAssets, objectAssets, searchQuery]);

  if (!isOpen) return null;

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError('');
    try {
      for (const file of Array.from(files)) {
        const { dataUrl, width, height } = await readImageFileWithDimensions(file);
        const now = new Date().toISOString();
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'Drawing';
        const asset: UniversalAsset = {
          id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          kind: 'image',
          name: baseName,
          dataUrl,
          width,
          height,
          canvasType: 'pixel',
          cellsX: 1,
          cellsY: 1,
          createdAt: now,
          updatedAt: now,
        };
        await onSaveAsset(asset);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setError('');
    try {
      for (const file of Array.from(files)) {
        const { dataUrl, durationSec } = await readAudioFile(file);
        const now = new Date().toISOString();
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'Audio';
        const asset: UniversalAsset = {
          id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          kind: 'audio',
          name: baseName,
          dataUrl,
          durationSec,
          createdAt: now,
          updatedAt: now,
        };
        await onSaveAsset(asset);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload audio.');
    } finally {
      e.target.value = '';
    }
  };

  const handleTogglePlayAudio = (asset: UniversalAsset) => {
    if (playingAudioId === asset.id && audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current = null;
      setPlayingAudioId(null);
      return;
    }

    if (audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current = null;
    }

    const audio = new Audio(asset.dataUrl);
    audio.addEventListener('ended', () => {
      setPlayingAudioId(null);
      audioElementRef.current = null;
    });
    audio.play().catch(() => {
      setPlayingAudioId(null);
    });
    audioElementRef.current = audio;
    setPlayingAudioId(asset.id);
  };

  const handleStartRename = (asset: UniversalAsset) => {
    setRenamingId(asset.id);
    setRenameValue(asset.name);
  };

  const handleCommitRename = async (asset: UniversalAsset) => {
    const trimmed = renameValue.trim();
    setRenamingId(null);
    if (!trimmed || trimmed === asset.name) return;
    await onSaveAsset({
      ...asset,
      name: trimmed,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDelete = async (assetId: string) => {
    if (playingAudioId === assetId && audioElementRef.current) {
      audioElementRef.current.pause();
      audioElementRef.current = null;
      setPlayingAudioId(null);
    }
    await onDeleteAsset(assetId);
  };

  if (editorState.open) {
    return (
      <DrawingEditor
        initialConfig={editorState.config}
        editingAsset={editorState.editingAsset}
        onClose={() =>
          setEditorState({ open: false, config: DEFAULT_CANVAS_CONFIG, editingAsset: null })
        }
        onSave={async (payload) => {
          const now = new Date().toISOString();
          const existing = editorState.editingAsset;
          const asset: UniversalAsset = {
            id: payload.id ?? `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            kind: 'image',
            name: payload.name,
            dataUrl: payload.dataUrl,
            width: payload.width,
            height: payload.height,
            canvasType: payload.canvasType,
            cellsX: payload.cellsX,
            cellsY: payload.cellsY,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
          };
          await onSaveAsset(asset);
          setPrimaryTab('image');
          setEditorState({ open: false, config: DEFAULT_CANVAS_CONFIG, editingAsset: null });
        }}
      />
    );
  }

  const targetObjectCreateType: ObjectAssetType =
    objectFilter === 'all' ? 'block' : objectFilter;
  const activeObjectMeta =
    primaryTab === 'objects' && objectFilter !== 'all'
      ? getObjectTypeMeta(objectFilter)
      : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B0D12] text-[#E4E6F0] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-labelledby="asset-manager-title"
    >
      {/* Top Bar matching Builda Resource Manager */}
      <header className="relative h-14 px-4 sm:px-6 bg-[#171A23] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 z-10">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Asset Manager"
            className="m3-motion m3-press w-9 h-9 flex items-center justify-center rounded-full bg-[#1E222E] text-[#DAE2F9] hover:text-white hover:bg-[#262B3A] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="hidden md:inline text-xs font-mono tabular-nums text-[#9CA4BA]">
            {assets.length} total
          </span>
        </div>

        <h2
          id="asset-manager-title"
          className="font-display text-sm sm:text-base font-semibold text-white tracking-tight truncate"
        >
          Resource Manager
        </h2>

        <div className="flex items-center gap-2 shrink-0 z-10">
          <input
            ref={imageUploadRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleImageUpload}
            className="hidden"
          />
          <input
            ref={audioUploadRef}
            type="file"
            accept="audio/*"
            multiple
            onChange={handleAudioUpload}
            className="hidden"
          />

          {primaryTab === 'image' ? (
            <>
              <button
                type="button"
                onClick={() => imageUploadRef.current?.click()}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-3.5 bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Upload</span>
              </button>
              <button
                type="button"
                onClick={() => setIsCanvasSizeOpen(true)}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create</span>
              </button>
            </>
          ) : primaryTab === 'audio' ? (
            <button
              type="button"
              onClick={() => audioUploadRef.current?.click()}
              className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload Audio</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                setObjectModalState({
                  open: true,
                  initialType: targetObjectCreateType,
                  editingObject: null,
                })
              }
              className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New {activeObjectMeta ? activeObjectMeta.label : 'Object'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Centered Primary Underline Tabs + Secondary Object Filter Strip */}
      <div className="bg-[#171A23] border-b border-white/8 px-4 sm:px-6 shrink-0">
        <div className="flex items-center justify-center gap-8 sm:gap-14 border-b border-white/6">
          {(
            [
              { id: 'image', label: 'Drawings', count: imageAssets.length },
              { id: 'audio', label: 'Audio', count: audioAssets.length },
              { id: 'objects', label: 'Objects', count: objectAssets.length },
            ] as const
          ).map((tab) => {
            const active = primaryTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setPrimaryTab(tab.id);
                  setError('');
                }}
                className={`m3-motion relative py-2.5 px-2 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                  active ? 'text-white' : 'text-[#9CA4BA] hover:text-[#DAE2F9]'
                }`}
              >
                <span>
                  {tab.label} ({tab.count})
                </span>
                {active && (
                  <span className="absolute left-2 right-2 bottom-0 h-[3px] rounded-full bg-[#A8C7FA]" />
                )}
              </button>
            );
          })}
        </div>

        <div className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          {primaryTab === 'objects' ? (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0">
              <button
                type="button"
                onClick={() => setObjectFilter('all')}
                className={`m3-motion px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  objectFilter === 'all'
                    ? 'bg-[#244075] text-[#D6E3FF]'
                    : 'text-[#9CA4BA] hover:text-white hover:bg-[#232836]'
                }`}
              >
                All ({objectAssets.length})
              </button>
              {OBJECT_TYPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setObjectFilter(opt.id)}
                  className={`m3-motion px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    objectFilter === opt.id
                      ? 'bg-[#244075] text-[#D6E3FF]'
                      : 'text-[#9CA4BA] hover:text-white hover:bg-[#232836]'
                  }`}
                >
                  {opt.pluralLabel} ({objectCounts[opt.id]})
                </button>
              ))}
            </div>
          ) : (
            <span className="text-[11px] text-[#9CA4BA]">
              {primaryTab === 'image'
                ? 'Universal pixel and smooth sprites'
                : 'Universal sound effects and music'}
            </span>
          )}

          <div className="relative w-full sm:w-64 shrink-0">
            <Search
              className="w-3.5 h-3.5 text-[#9CA4BA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter resources..."
              aria-label="Filter assets"
              className="w-full h-8 pl-9 pr-3.5 bg-[#11131A] border border-white/10 rounded-full text-xs text-white placeholder:text-[#747B90] focus:outline-none focus:border-[#A8C7FA]"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="px-4 sm:px-6 py-2.5 bg-[#5C1E24]/70 border-b border-[#FFB4AB]/20 text-xs text-[#FFDAD6]">
          {error}
        </div>
      )}

      <main className="flex-1 overflow-y-auto p-4 sm:p-5 bg-[#11131A]">
        {visibleAssets.length === 0 ? (
          <div className="max-w-md mx-auto mt-12 p-8 ring-1 ring-white/8 bg-[#171A23] rounded-[28px] text-center space-y-3.5">
            <p className="font-display text-base font-semibold text-white">
              {primaryTab === 'image'
                ? 'No drawings yet'
                : primaryTab === 'audio'
                ? 'No audio files yet'
                : `No ${activeObjectMeta ? activeObjectMeta.pluralLabel.toLowerCase() : 'objects'} yet`}
            </p>
            <p className="text-xs text-[#9CA4BA] leading-relaxed">
              {primaryTab === 'image'
                ? 'Drawings created or uploaded here are universal and available across all your games and objects.'
                : primaryTab === 'audio'
                ? 'Audio files uploaded here are universal and available across all your games.'
                : 'Objects created here are universal and can be placed from any map shelf.'}
            </p>
            <div className="flex items-center justify-center gap-2.5 pt-2">
              {primaryTab === 'image' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsCanvasSizeOpen(true)}
                    className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Drawing</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => imageUploadRef.current?.click()}
                    className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Image</span>
                  </button>
                </>
              ) : primaryTab === 'audio' ? (
                <button
                  type="button"
                  onClick={() => audioUploadRef.current?.click()}
                  className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Audio</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setObjectModalState({
                      open: true,
                      initialType: targetObjectCreateType,
                      editingObject: null,
                    })
                  }
                  className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New {activeObjectMeta ? activeObjectMeta.label : 'Object'}</span>
                </button>
              )}
            </div>
          </div>
        ) : primaryTab === 'image' ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5">
            {/* Leading Builda-style + tile */}
            <button
              type="button"
              onClick={() => setIsCanvasSizeOpen(true)}
              aria-label="Create new drawing"
              className="m3-motion m3-press aspect-square rounded-2xl bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] flex flex-col items-center justify-center gap-1 cursor-pointer shadow-md"
            >
              <Plus className="w-7 h-7 stroke-[2.5]" />
              <span className="text-[11px] font-semibold">Create</span>
            </button>

            {visibleAssets.map((asset) => {
              const isRenaming = renamingId === asset.id;
              return (
                <article
                  key={asset.id}
                  className="group relative aspect-square rounded-2xl overflow-hidden bg-[#171A23] ring-1 ring-white/10 hover:ring-[#A8C7FA]/55 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setEditorState({
                        open: true,
                        config: {
                          type: asset.canvasType ?? 'pixel',
                          size:
                            asset.width && [16, 32, 64, 128, 256, 512].includes(asset.width)
                              ? asset.width
                              : 256,
                          cellsX: asset.cellsX ?? 1,
                          cellsY: asset.cellsY ?? 1,
                        },
                        editingAsset: asset,
                      })
                    }
                    aria-label={`Edit ${asset.name} in drawing editor`}
                    className="relative w-full h-full bg-[#171A23] overflow-hidden cursor-pointer flex items-center justify-center p-2.5 pb-6"
                  >
                    <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-60" aria-hidden="true">
                      <defs>
                        <pattern id={`asset-chk-${asset.id}`} width="16" height="16" patternUnits="userSpaceOnUse">
                          <rect width="8" height="8" fill="#1E222E" />
                          <rect x="8" width="8" height="8" fill="#151822" />
                          <rect y="8" width="8" height="8" fill="#151822" />
                          <rect x="8" y="8" width="8" height="8" fill="#1E222E" />
                        </pattern>
                      </defs>
                      <rect width="100%" height="100%" fill={`url(#asset-chk-${asset.id})`} />
                    </svg>
                    <img
                      src={asset.dataUrl}
                      alt={asset.name}
                      referrerPolicy="no-referrer"
                      className={`relative z-10 w-full h-full object-contain ${
                        asset.canvasType !== 'smooth' ? '[image-rendering:pixelated]' : ''
                      }`}
                    />
                  </button>

                  {/* Top-right compact actions */}
                  <div className="absolute top-1.5 right-1.5 z-20 flex items-center gap-1 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleStartRename(asset);
                      }}
                      title="Rename"
                      aria-label={`Rename ${asset.name}`}
                      className="w-6 h-6 rounded-full bg-[#0B0D12]/80 text-[#DAE2F9] hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(asset.id);
                      }}
                      title="Delete"
                      aria-label={`Delete ${asset.name}`}
                      className="w-6 h-6 rounded-full bg-[#0B0D12]/80 text-[#FFDAD6] hover:bg-[#5C1E24] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Bottom translucent label strip matching Builda */}
                  {isRenaming ? (
                    <div className="absolute inset-x-1 bottom-1 z-30 flex items-center gap-1 bg-[#0B0D12]/95 rounded-lg p-1 ring-1 ring-[#A8C7FA]">
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitRename(asset);
                          if (e.key === 'Escape') setRenamingId(null);
                        }}
                        autoFocus
                        className="w-full min-w-0 px-1.5 py-0.5 bg-transparent text-[11px] text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleCommitRename(asset)}
                        aria-label="Save name"
                        className="p-0.5 text-[#A8C7FA] cursor-pointer shrink-0"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="absolute inset-x-0 bottom-0 z-20 bg-[#0B0D12]/78 backdrop-blur-[2px] px-2 py-1 flex items-center justify-between gap-1 pointer-events-none">
                      <span className="text-[11px] font-medium text-white truncate">
                        {asset.name}
                      </span>
                      <span className="text-[9px] font-mono tabular-nums text-[#9CA4BA] shrink-0">
                        {asset.width ?? 0}
                      </span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : primaryTab === 'audio' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-w-5xl">
            {visibleAssets.map((asset) => {
              const isPlaying = playingAudioId === asset.id;
              const isRenaming = renamingId === asset.id;
              return (
                <article
                  key={asset.id}
                  className="bg-[#171A23] ring-1 ring-white/8 rounded-2xl p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePlayAudio(asset)}
                      aria-label={isPlaying ? `Pause ${asset.name}` : `Play ${asset.name}`}
                      className={`m3-motion m3-press w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                        isPlaying
                          ? 'bg-[#A8C7FA] text-[#062E6F]'
                          : 'bg-[#262B3A] text-[#DAE2F9] hover:bg-[#303749]'
                      }`}
                    >
                      {isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleCommitRename(asset);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            autoFocus
                            className="w-full px-2 py-0.5 bg-[#11131A] border border-white/15 rounded-lg text-xs text-white focus:outline-none focus:border-[#A8C7FA]"
                          />
                          <button
                            type="button"
                            onClick={() => handleCommitRename(asset)}
                            aria-label="Save name"
                            className="p-1 text-[#A8C7FA] cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Music className="w-3.5 h-3.5 text-[#A8C7FA] shrink-0" aria-hidden="true" />
                          <span className="text-xs font-medium text-white truncate">
                            {asset.name}
                          </span>
                        </div>
                      )}

                      <div className="text-[11px] text-[#9CA4BA] font-mono tabular-nums">
                        {formatDuration(asset.durationSec)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartRename(asset)}
                      aria-label={`Rename ${asset.name}`}
                      title="Rename"
                      className="m3-motion w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(asset.id)}
                      aria-label={`Delete ${asset.name}`}
                      title="Delete"
                      className="m3-motion w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFB4AB] hover:bg-[#5C1E24]/60 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5">
            {/* Leading + Create Object tile */}
            <button
              type="button"
              onClick={() =>
                setObjectModalState({
                  open: true,
                  initialType: targetObjectCreateType,
                  editingObject: null,
                })
              }
              aria-label={`New ${activeObjectMeta ? activeObjectMeta.label : 'Object'}`}
              className="m3-motion m3-press aspect-square rounded-2xl bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] flex flex-col items-center justify-center gap-1 cursor-pointer shadow-md"
            >
              <Plus className="w-7 h-7 stroke-[2.5]" />
              <span className="text-[11px] font-semibold">
                {activeObjectMeta ? activeObjectMeta.label : 'Object'}
              </span>
            </button>

            {visibleAssets.map((obj) => {
              const sprite = resolveObjectSprite(obj, assets);
              return (
                <article
                  key={obj.id}
                  className="group relative aspect-square rounded-2xl overflow-hidden bg-[#171A23] ring-1 ring-white/10 hover:ring-[#A8C7FA]/55 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setObjectModalState({
                        open: true,
                        initialType: obj.objectType ?? 'block',
                        editingObject: obj,
                      })
                    }
                    aria-label={`Edit ${obj.name}`}
                    className="relative w-full h-full bg-[#171A23] overflow-hidden cursor-pointer flex items-center justify-center p-2.5 pb-6"
                  >
                    <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-60" aria-hidden="true">
                      <defs>
                        <pattern id={`obj-chk-${obj.id}`} width="16" height="16" patternUnits="userSpaceOnUse">
                          <rect width="8" height="8" fill="#1E222E" />
                          <rect x="8" width="8" height="8" fill="#151822" />
                          <rect y="8" width="8" height="8" fill="#151822" />
                          <rect x="8" y="8" width="8" height="8" fill="#1E222E" />
                        </pattern>
                      </defs>
                      <rect width="100%" height="100%" fill={`url(#obj-chk-${obj.id})`} />
                    </svg>
                    {sprite ? (
                      <img
                        src={sprite.dataUrl}
                        alt={obj.name}
                        referrerPolicy="no-referrer"
                        className={`relative z-10 w-full h-full object-contain ${
                          sprite.canvasType !== 'smooth' ? '[image-rendering:pixelated]' : ''
                        }`}
                      />
                    ) : (
                      <ObjectTypeGlyph
                        type={obj.objectType}
                        className="relative z-10 w-8 h-8 text-[#747B90]"
                      />
                    )}
                  </button>

                  <div className="absolute top-1.5 right-1.5 z-20 flex items-center gap-1 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(obj.id);
                      }}
                      aria-label={`Delete ${obj.name}`}
                      title="Delete"
                      className="w-6 h-6 rounded-full bg-[#0B0D12]/80 text-[#FFDAD6] hover:bg-[#5C1E24] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 z-20 bg-[#0B0D12]/78 backdrop-blur-[2px] px-2 py-1 flex items-center justify-between gap-1 pointer-events-none">
                    <span className="text-[11px] font-medium text-white truncate">
                      {obj.name}
                    </span>
                    <span className="text-[9px] font-semibold uppercase text-[#A8C7FA] shrink-0">
                      {obj.objectType?.slice(0, 3)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <CanvasSizeModal
        isOpen={isCanvasSizeOpen}
        initialConfig={DEFAULT_CANVAS_CONFIG}
        title="Canvas Size"
        onClose={() => setIsCanvasSizeOpen(false)}
        onConfirm={(config) => {
          setIsCanvasSizeOpen(false);
          setEditorState({ open: true, config, editingAsset: null });
        }}
      />

      <ObjectMapEditor
        isOpen={objectModalState.open}
        initialType={objectModalState.initialType}
        editingObject={objectModalState.editingObject}
        allAssets={assets}
        onClose={() =>
          setObjectModalState({
            open: false,
            initialType: 'block',
            editingObject: null,
          })
        }
        onSaveAsset={onSaveAsset}
        onDeleteAsset={handleDelete}
        onSavedObject={(savedObj) => {
          if (savedObj.objectType) {
            setPrimaryTab('objects');
            setObjectFilter(savedObj.objectType);
          }
        }}
      />
    </div>
  );
}

