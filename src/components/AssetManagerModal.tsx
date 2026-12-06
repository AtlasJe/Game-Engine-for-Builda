import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CanvasConfig, ObjectAssetType, UniversalAsset } from '../types/asset';
import { formatDuration, readAudioFile, readImageFileWithDimensions } from '../utils/audio';
import {
  OBJECT_TYPE_OPTIONS,
  formatCharacterSummary,
  getObjectTypeMeta,
  resolveObjectSprite,
} from '../utils/objects';
import { CanvasSizeModal } from './CanvasSizeModal';
import { DrawingEditor } from './DrawingEditor';
import { ObjectMapEditor } from './ObjectMapEditor';
import { ObjectTypeGlyph } from './ObjectTypeGlyph';

type AssetManagerTab = 'image' | 'audio' | ObjectAssetType;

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

function isObjectTab(tab: AssetManagerTab): tab is ObjectAssetType {
  return tab === 'block' || tab === 'character' || tab === 'decoration' || tab === 'prop';
}

export function AssetManagerModal({
  isOpen,
  assets,
  onClose,
  onSaveAsset,
  onDeleteAsset,
}: AssetManagerModalProps) {
  const [activeTab, setActiveTab] = useState<AssetManagerTab>('image');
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

  const objectCounts = useMemo(() => {
    const counts: Record<ObjectAssetType, number> = {
      block: 0,
      character: 0,
      decoration: 0,
      prop: 0,
    };
    for (const a of assets) {
      if (a.kind === 'object' && a.objectType && a.objectType in counts) {
        counts[a.objectType] += 1;
      }
    }
    return counts;
  }, [assets]);

  const visibleAssets = useMemo(() => {
    let base: UniversalAsset[];
    if (activeTab === 'image') {
      base = imageAssets;
    } else if (activeTab === 'audio') {
      base = audioAssets;
    } else {
      base = assets.filter((a) => a.kind === 'object' && a.objectType === activeTab);
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((asset) => asset.name.toLowerCase().includes(q));
  }, [activeTab, assets, imageAssets, audioAssets, searchQuery]);

  if (!isOpen) return null;

  const handleSwitchTab = (tab: AssetManagerTab) => {
    setActiveTab(tab);
    setError('');
  };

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
          setActiveTab('image');
          setEditorState({ open: false, config: DEFAULT_CANVAS_CONFIG, editingAsset: null });
        }}
      />
    );
  }

  const activeObjectMeta = isObjectTab(activeTab) ? getObjectTypeMeta(activeTab) : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#121316] text-[#E5E7EB] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-labelledby="asset-manager-title"
    >
      <header className="h-12 px-4 sm:px-5 bg-[#18191D] border-b border-[#2A2C33] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Asset Manager"
            className="w-8 h-8 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#26282F] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <h2 id="asset-manager-title" className="text-sm font-semibold text-white truncate">
              Asset Manager
            </h2>
            <span className="hidden sm:inline text-xs text-[#8B93A1]">
              · Universal ({assets.length})
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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

          {activeTab === 'image' ? (
            <>
              <button
                type="button"
                onClick={() => imageUploadRef.current?.click()}
                className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#24262B] hover:bg-[#2E3138] border border-[#34363C] text-xs font-medium text-[#E5E7EB] hover:text-white rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Upload Image</span>
              </button>
              <button
                type="button"
                onClick={() => setIsCanvasSizeOpen(true)}
                className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Create Drawing</span>
              </button>
            </>
          ) : activeTab === 'audio' ? (
            <button
              type="button"
              onClick={() => audioUploadRef.current?.click()}
              className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                  initialType: activeTab,
                  editingObject: null,
                })
              }
              className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New {activeObjectMeta?.label}</span>
            </button>
          )}
        </div>
      </header>

      <div className="bg-[#16171B] border-b border-[#272930] px-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-5 overflow-x-auto">
          <button
            type="button"
            onClick={() => handleSwitchTab('image')}
            className={`py-2.5 px-1 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'image'
                ? 'border-[#E5E7EB] text-white'
                : 'border-transparent text-[#8B93A1] hover:text-white'
            }`}
          >
            Drawings ({imageAssets.length})
          </button>
          <button
            type="button"
            onClick={() => handleSwitchTab('audio')}
            className={`py-2.5 px-1 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'audio'
                ? 'border-[#E5E7EB] text-white'
                : 'border-transparent text-[#8B93A1] hover:text-white'
            }`}
          >
            Audio ({audioAssets.length})
          </button>

          <div className="w-px h-4 bg-[#2A2C33] shrink-0" aria-hidden="true" />

          {OBJECT_TYPE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSwitchTab(opt.id)}
              className={`py-2.5 px-1 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === opt.id
                  ? 'border-[#E5E7EB] text-white'
                  : 'border-transparent text-[#8B93A1] hover:text-white'
              }`}
            >
              {opt.pluralLabel} ({objectCounts[opt.id]})
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-60 py-2 lg:py-0 shrink-0">
          <Search
            className="w-3.5 h-3.5 text-[#8B93A1] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter assets..."
            aria-label="Filter assets"
            className="w-full h-8 pl-8 pr-2.5 bg-[#101114] border border-[#2E3036] rounded-[3px] text-xs text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
          />
        </div>
      </div>

      {error && (
        <div className="px-4 sm:px-5 py-2 bg-[#2B1D1F] border-b border-[#7F1D1D] text-xs text-[#FCA5A5]">
          {error}
        </div>
      )}

      <main className="flex-1 overflow-y-auto p-4 sm:p-6">
        {visibleAssets.length === 0 ? (
          <div className="max-w-md mx-auto mt-12 p-8 border border-[#282A31] bg-[#16181C] rounded-[4px] text-center space-y-3">
            <p className="text-sm font-medium text-white">
              {activeTab === 'image'
                ? 'No drawings yet'
                : activeTab === 'audio'
                ? 'No audio files yet'
                : `No ${activeObjectMeta?.pluralLabel.toLowerCase()} yet`}
            </p>
            <p className="text-xs text-[#9CA3AF]">
              {activeTab === 'image'
                ? 'Drawings created or uploaded here are universal and available across all your games and objects.'
                : activeTab === 'audio'
                ? 'Audio files uploaded here are universal and available across all your games.'
                : `${activeObjectMeta?.pluralLabel} created here are universal and can be placed from any map's Toolbox.`}
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {activeTab === 'image' ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsCanvasSizeOpen(true)}
                    className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Drawing</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => imageUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#24262B] hover:bg-[#2E3138] border border-[#34363C] text-xs font-medium text-[#E5E7EB] rounded-[3px] transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Image</span>
                  </button>
                </>
              ) : activeTab === 'audio' ? (
                <button
                  type="button"
                  onClick={() => audioUploadRef.current?.click()}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors cursor-pointer"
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
                      initialType: activeTab,
                      editingObject: null,
                    })
                  }
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New {activeObjectMeta?.label}</span>
                </button>
              )}
            </div>
          </div>
        ) : activeTab === 'image' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {visibleAssets.map((asset) => {
              const isRenaming = renamingId === asset.id;
              return (
                <article
                  key={asset.id}
                  className="bg-[#1A1C21] border border-[#2C2F37] hover:border-[#444854] rounded-[4px] overflow-hidden flex flex-col justify-between transition-colors"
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
                    className="relative aspect-square w-full bg-[#121316] border-b border-[#272A32] overflow-hidden cursor-pointer flex items-center justify-center p-2"
                  >
                    <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                      <defs>
                        <pattern id={`asset-chk-${asset.id}`} width="16" height="16" patternUnits="userSpaceOnUse">
                          <rect width="8" height="8" fill="#1E2026" />
                          <rect x="8" width="8" height="8" fill="#16171C" />
                          <rect y="8" width="8" height="8" fill="#16171C" />
                          <rect x="8" y="8" width="8" height="8" fill="#1E2026" />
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

                  <div className="p-2.5 space-y-1.5">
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
                          className="w-full px-1.5 py-1 bg-[#101114] border border-[#4B5563] rounded-[2px] text-xs text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleCommitRename(asset)}
                          aria-label="Save name"
                          className="p-1 text-[#E5E7EB] hover:text-white cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => handleStartRename(asset)}
                          title="Rename drawing"
                          className="text-xs font-medium text-white truncate text-left hover:underline cursor-pointer"
                        >
                          {asset.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(asset.id)}
                          aria-label={`Delete ${asset.name}`}
                          className="p-1 text-[#8B93A1] hover:text-[#FCA5A5] shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#8B93A1]">
                      <span>{asset.canvasType === 'smooth' ? 'Smooth' : 'Pixel'}</span>
                      <span className="font-mono tabular-nums">
                        {asset.width ?? 0}×{asset.height ?? 0}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : activeTab === 'audio' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-w-5xl">
            {visibleAssets.map((asset) => {
              const isPlaying = playingAudioId === asset.id;
              const isRenaming = renamingId === asset.id;
              return (
                <article
                  key={asset.id}
                  className="bg-[#1A1C21] border border-[#2C2F37] rounded-[4px] p-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePlayAudio(asset)}
                      aria-label={isPlaying ? `Pause ${asset.name}` : `Play ${asset.name}`}
                      className={`w-10 h-10 rounded-[3px] border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        isPlaying
                          ? 'bg-[#E5E7EB] text-[#141517] border-white'
                          : 'bg-[#121316] text-[#E5E7EB] border-[#2E3139] hover:bg-[#23262E]'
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
                            className="w-full px-1.5 py-0.5 bg-[#101114] border border-[#4B5563] rounded-[2px] text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleCommitRename(asset)}
                            aria-label="Save name"
                            className="p-1 text-[#E5E7EB] cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Music className="w-3 h-3 text-[#8B93A1] shrink-0" aria-hidden="true" />
                          <span className="text-xs font-medium text-white truncate">
                            {asset.name}
                          </span>
                        </div>
                      )}

                      <div className="text-[11px] text-[#8B93A1] font-mono tabular-nums">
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
                      className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#26282F] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(asset.id)}
                      aria-label={`Delete ${asset.name}`}
                      title="Delete"
                      className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-[#FCA5A5] hover:bg-[#2B1D1F] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {visibleAssets.map((obj) => {
              const sprite = resolveObjectSprite(obj, assets);
              return (
                <article
                  key={obj.id}
                  className="bg-[#1A1C21] border border-[#2C2F37] hover:border-[#444854] rounded-[4px] overflow-hidden flex flex-col justify-between transition-colors"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setObjectModalState({
                        open: true,
                        initialType: obj.objectType ?? activeTab,
                        editingObject: obj,
                      })
                    }
                    aria-label={`Edit ${obj.name}`}
                    className="relative aspect-square w-full bg-[#121316] border-b border-[#272A32] overflow-hidden cursor-pointer flex items-center justify-center p-3"
                  >
                    <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                      <defs>
                        <pattern id={`obj-chk-${obj.id}`} width="16" height="16" patternUnits="userSpaceOnUse">
                          <rect width="8" height="8" fill="#1E2026" />
                          <rect x="8" width="8" height="8" fill="#16171C" />
                          <rect y="8" width="8" height="8" fill="#16171C" />
                          <rect x="8" y="8" width="8" height="8" fill="#1E2026" />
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
                        className="relative z-10 w-8 h-8 text-[#6B7280]"
                      />
                    )}
                  </button>

                  <div className="p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-medium text-white truncate">
                        {obj.name}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setObjectModalState({
                              open: true,
                              initialType: obj.objectType ?? activeTab,
                              editingObject: obj,
                            })
                          }
                          aria-label={`Edit ${obj.name}`}
                          title="Edit"
                          className="p-1 text-[#8B93A1] hover:text-white cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(obj.id)}
                          aria-label={`Delete ${obj.name}`}
                          title="Delete"
                          className="p-1 text-[#8B93A1] hover:text-[#FCA5A5] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] text-[#8B93A1] truncate">
                      {obj.objectType === 'character'
                        ? formatCharacterSummary(obj.characterConfig)
                        : sprite
                        ? sprite.name
                        : 'No drawing'}
                    </div>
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
            setActiveTab(savedObj.objectType);
          }
        }}
      />
    </div>
  );
}
