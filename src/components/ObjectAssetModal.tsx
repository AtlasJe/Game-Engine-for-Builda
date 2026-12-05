import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  Flower2,
  Images,
  Lock,
  Package,
  Pencil,
  Search,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import type {
  CanvasConfig,
  CharacterConfig,
  CharacterMovementPattern,
  ObjectAssetType,
  UniversalAsset,
} from '../types/asset';
import type { TextureFilter } from '../types/project';
import { readImageFileWithDimensions } from '../utils/audio';
import {
  CHARACTER_MOVEMENT_PATTERNS,
  DEFAULT_CHARACTER_CONFIG,
  OBJECT_TYPE_OPTIONS,
  getObjectTypeMeta,
  normalizeCharacterConfig,
} from '../utils/objects';
import { CanvasSizeModal } from './CanvasSizeModal';
import { DrawingEditor } from './DrawingEditor';

interface ObjectAssetModalProps {
  isOpen: boolean;
  initialType: ObjectAssetType;
  editingObject: UniversalAsset | null;
  allAssets: UniversalAsset[];
  textureFilter?: TextureFilter;
  onClose: () => void;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onDeleteAsset?: (assetId: string) => Promise<void> | void;
  onSavedObject?: (savedObject: UniversalAsset) => void;
}

const DEFAULT_CANVAS_CONFIG: CanvasConfig = {
  type: 'pixel',
  size: 128,
  cellsX: 1,
  cellsY: 1,
};

export function ObjectTypeGlyph({
  type,
  className = 'w-5 h-5',
}: {
  type?: ObjectAssetType;
  className?: string;
}) {
  if (type === 'character') return <User className={className} aria-hidden="true" />;
  if (type === 'decoration') return <Flower2 className={className} aria-hidden="true" />;
  if (type === 'prop') return <Package className={className} aria-hidden="true" />;
  return <Box className={className} aria-hidden="true" />;
}

export function ObjectAssetModal({
  isOpen,
  initialType,
  editingObject,
  allAssets,
  textureFilter = 'nearest',
  onClose,
  onSaveAsset,
  onDeleteAsset,
  onSavedObject,
}: ObjectAssetModalProps) {
  const [objectType, setObjectType] = useState<ObjectAssetType>(initialType);
  const [name, setName] = useState('');
  const [spriteAssetId, setSpriteAssetId] = useState<string | undefined>(undefined);
  const [characterConfig, setCharacterConfig] = useState<CharacterConfig>(
    DEFAULT_CHARACTER_CONFIG
  );
  const [showExistingPicker, setShowExistingPicker] = useState(false);
  const [existingSearch, setExistingSearch] = useState('');
  const [error, setError] = useState('');

  const [isCanvasSizeOpen, setIsCanvasSizeOpen] = useState(false);
  const [drawingEditorConfig, setDrawingEditorConfig] = useState<CanvasConfig | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const type = editingObject?.objectType ?? initialType;
    setObjectType(type);
    setName(editingObject?.name ?? getObjectTypeMeta(type).defaultName);
    setSpriteAssetId(editingObject?.spriteAssetId);
    setCharacterConfig(normalizeCharacterConfig(editingObject?.characterConfig));
    setShowExistingPicker(false);
    setExistingSearch('');
    setError('');
    setIsCanvasSizeOpen(false);
    setDrawingEditorConfig(null);
    const timer = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialType, editingObject]);

  useEffect(() => {
    if (!isOpen || isCanvasSizeOpen || drawingEditorConfig) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showExistingPicker) {
          setShowExistingPicker(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isCanvasSizeOpen, drawingEditorConfig, showExistingPicker, onClose]);

  const drawingAssets = useMemo(() => {
    const imgs = allAssets.filter((a) => a.kind === 'image');
    const q = existingSearch.trim().toLowerCase();
    if (!q) return imgs;
    return imgs.filter((a) => a.name.toLowerCase().includes(q));
  }, [allAssets, existingSearch]);

  const assignedDrawing = useMemo(() => {
    if (!spriteAssetId) return undefined;
    return allAssets.find((a) => a.id === spriteAssetId && a.kind === 'image');
  }, [allAssets, spriteAssetId]);

  if (!isOpen) return null;

  const handleImportImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      const { dataUrl, width, height } = await readImageFileWithDimensions(file);
      const now = new Date().toISOString();
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'Imported Image';
      const newImageAsset: UniversalAsset = {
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
      await onSaveAsset(newImageAsset);
      setSpriteAssetId(newImageAsset.id);
      setShowExistingPicker(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import image.');
    }
  };

  const handleTypeChange = (nextType: ObjectAssetType) => {
    if (editingObject) return;
    const currentDefault = getObjectTypeMeta(objectType).defaultName;
    if (name.trim() === '' || name.trim() === currentDefault) {
      setName(getObjectTypeMeta(nextType).defaultName);
    }
    setObjectType(nextType);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Name is required.');
      nameInputRef.current?.focus();
      return;
    }
    const lockedType = editingObject?.objectType ?? objectType;
    const now = new Date().toISOString();
    const objectAsset: UniversalAsset = {
      id: editingObject?.id ?? `obj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'object',
      name: trimmed,
      dataUrl: '',
      objectType: lockedType,
      spriteAssetId,
      characterConfig:
        lockedType === 'character' ? normalizeCharacterConfig(characterConfig) : undefined,
      createdAt: editingObject?.createdAt ?? now,
      updatedAt: now,
    };
    await onSaveAsset(objectAsset);
    onSavedObject?.(objectAsset);
    onClose();
  };

  const meta = getObjectTypeMeta(objectType);

  return (
    <>
      <div
        className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/75"
        role="dialog"
        aria-modal="true"
        aria-labelledby="object-asset-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-md bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden max-h-[90vh] flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A] shrink-0">
            <h2 id="object-asset-modal-title" className="text-sm font-semibold text-[#F3F4F6]">
              {editingObject ? `Edit ${meta.label}` : `New ${meta.label}`}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#32343A] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 space-y-4 overflow-y-auto">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="block text-xs font-medium text-[#D1D5DB]">Category</span>
                {editingObject && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-[#8B93A1]">
                    <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                    <span>Locked</span>
                  </span>
                )}
              </div>
              {editingObject ? (
                <div className="flex items-center gap-2 px-3 py-2 bg-[#141517] border border-[#2E3036] rounded-[3px] text-xs text-[#D1D5DB]">
                  <ObjectTypeGlyph type={objectType} className="w-4 h-4 text-[#9CA3AF]" />
                  <span className="font-medium text-white">{meta.label}</span>
                </div>
              ) : (
                <div className="grid grid-cols-4 border border-[#32343A] rounded-[3px] bg-[#141517] p-0.5">
                  {OBJECT_TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleTypeChange(opt.id)}
                      className={`py-1.5 text-[11px] font-medium rounded-[2px] transition-colors cursor-pointer whitespace-nowrap ${
                        objectType === opt.id
                          ? 'bg-[#34373E] text-white'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="object-name-input" className="block text-xs font-medium text-[#D1D5DB]">
                Name
              </label>
              <input
                ref={nameInputRef}
                id="object-name-input"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                placeholder={meta.defaultName}
                maxLength={48}
                className="w-full px-3 py-2 bg-[#141517] border border-[#32343A] rounded-[3px] text-sm text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
              />
              {error && (
                <p className="text-xs text-[#F87171]" role="alert">
                  {error}
                </p>
              )}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#2E3036]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#D1D5DB]">Image / Drawing</span>
                {assignedDrawing && (
                  <button
                    type="button"
                    onClick={() => setSpriteAssetId(undefined)}
                    className="text-[11px] text-[#9CA3AF] hover:text-[#FCA5A5] transition-colors cursor-pointer"
                  >
                    Remove image
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="relative w-20 h-20 rounded-[4px] border border-[#34363C] bg-[#141517] overflow-hidden shrink-0 flex items-center justify-center p-1.5">
                  <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                    <defs>
                      <pattern id="obj-modal-chk" width="12" height="12" patternUnits="userSpaceOnUse">
                        <rect width="6" height="6" fill="#23262E" />
                        <rect x="6" width="6" height="6" fill="#181A20" />
                        <rect y="6" width="6" height="6" fill="#181A20" />
                        <rect x="6" y="6" width="6" height="6" fill="#23262E" />
                      </pattern>
                    </defs>
                    <rect width="100%" height="100%" fill="url(#obj-modal-chk)" />
                  </svg>

                  {assignedDrawing ? (
                    <img
                      src={assignedDrawing.dataUrl}
                      alt={assignedDrawing.name}
                      referrerPolicy="no-referrer"
                      className={`relative z-10 w-full h-full object-contain ${
                        assignedDrawing.canvasType !== 'smooth'
                          ? '[image-rendering:pixelated]'
                          : ''
                      }`}
                    />
                  ) : (
                    <ObjectTypeGlyph
                      type={objectType}
                      className="relative z-10 w-6 h-6 text-[#6B7280]"
                    />
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div className="text-xs text-[#D1D5DB] truncate">
                    {assignedDrawing ? assignedDrawing.name : 'No drawing assigned'}
                  </div>
                  {assignedDrawing && (
                    <div className="text-[11px] text-[#8B93A1] font-mono tabular-nums">
                      {assignedDrawing.width ?? 0}×{assignedDrawing.height ?? 0}px
                    </div>
                  )}

                  <input
                    ref={importInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleImportImage}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="inline-flex items-center gap-1 h-7 px-2.5 bg-[#282A2F] hover:bg-[#32353B] border border-[#383B42] rounded-[3px] text-[11px] font-medium text-[#E5E7EB] hover:text-white transition-colors cursor-pointer"
                    >
                      <Upload className="w-3 h-3" aria-hidden="true" />
                      <span>Import</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowExistingPicker((v) => !v)}
                      className={`inline-flex items-center gap-1 h-7 px-2.5 border rounded-[3px] text-[11px] font-medium transition-colors cursor-pointer ${
                        showExistingPicker
                          ? 'bg-[#34373E] border-[#9CA3AF] text-white'
                          : 'bg-[#282A2F] hover:bg-[#32353B] border-[#383B42] text-[#E5E7EB] hover:text-white'
                      }`}
                    >
                      <Images className="w-3 h-3" aria-hidden="true" />
                      <span>Use Existing</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsCanvasSizeOpen(true)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 bg-[#E5E7EB] hover:bg-white rounded-[3px] text-[11px] font-semibold text-[#141517] transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                      <span>Draw</span>
                    </button>
                  </div>
                </div>
              </div>

              {showExistingPicker && (
                <div className="bg-[#141517] border border-[#32343A] rounded-[4px] p-2.5 space-y-2">
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-[#8B93A1] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={existingSearch}
                      onChange={(e) => setExistingSearch(e.target.value)}
                      placeholder="Search universal drawings..."
                      className="w-full h-7 pl-8 pr-2 bg-[#1B1C20] border border-[#2E3036] rounded-[3px] text-xs text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
                    />
                  </div>

                  {drawingAssets.length === 0 ? (
                    <p className="text-[11px] text-[#8B93A1] py-3 text-center">
                      No drawings available yet. Use Import or Draw to create one.
                    </p>
                  ) : (
                    <div className="grid grid-cols-4 gap-1.5 max-h-40 overflow-y-auto">
                      {drawingAssets.map((img) => {
                        const isSelected = img.id === spriteAssetId;
                        return (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => {
                              setSpriteAssetId(img.id);
                              setShowExistingPicker(false);
                            }}
                            title={img.name}
                            className={`relative aspect-square rounded-[3px] border p-1 bg-[#1B1C20] overflow-hidden flex flex-col items-center justify-center cursor-pointer ${
                              isSelected
                                ? 'border-white ring-1 ring-white'
                                : 'border-[#2E3036] hover:border-[#6B7280]'
                            }`}
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.name}
                              referrerPolicy="no-referrer"
                              className={`w-full h-full object-contain ${
                                img.canvasType !== 'smooth' ? '[image-rendering:pixelated]' : ''
                              }`}
                            />
                            {isSelected && (
                              <span className="absolute top-0.5 right-0.5 w-4 h-4 bg-white text-[#141517] rounded-[2px] flex items-center justify-center">
                                <Check className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {objectType === 'character' && (
              <div className="space-y-3 pt-2 border-t border-[#2E3036]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#D1D5DB]">
                    Character Movement
                  </span>
                  <span className="text-[11px] text-[#8B93A1]">Per-character</span>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] text-[#9CA3AF]">Style</span>
                  <div className="grid grid-cols-2 border border-[#32343A] rounded-[3px] bg-[#141517] p-0.5">
                    {(
                      [
                        { id: 'platformer', label: 'Platformer' },
                        { id: 'top-down', label: 'Top-Down' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setCharacterConfig((prev) => ({
                            ...prev,
                            perspective: opt.id,
                          }))
                        }
                        className={`py-1.5 text-xs font-medium rounded-[2px] transition-colors cursor-pointer ${
                          characterConfig.perspective === opt.id
                            ? 'bg-[#34373E] text-white'
                            : 'text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[11px] text-[#9CA3AF]">Control</span>
                  <div className="grid grid-cols-2 border border-[#32343A] rounded-[3px] bg-[#141517] p-0.5">
                    {(
                      [
                        { id: 'player', label: 'Player Controlled' },
                        { id: 'movement', label: 'Movement Pattern' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setCharacterConfig((prev) => ({
                            ...prev,
                            controlMode: opt.id,
                          }))
                        }
                        className={`py-1.5 text-xs font-medium rounded-[2px] transition-colors cursor-pointer ${
                          characterConfig.controlMode === opt.id
                            ? 'bg-[#34373E] text-white'
                            : 'text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {characterConfig.controlMode === 'movement' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="char-movement-pattern"
                      className="block text-[11px] text-[#9CA3AF]"
                    >
                      Movement
                    </label>
                    <select
                      id="char-movement-pattern"
                      value={characterConfig.movementPattern}
                      onChange={(e) =>
                        setCharacterConfig((prev) => ({
                          ...prev,
                          movementPattern: e.target.value as CharacterMovementPattern,
                        }))
                      }
                      className="w-full h-8 px-2.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                    >
                      {CHARACTER_MOVEMENT_PATTERNS.map((pat) => (
                        <option key={pat.id} value={pat.id}>
                          {pat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="char-move-speed"
                      className="block text-[11px] text-[#9CA3AF]"
                    >
                      Move Speed
                    </label>
                    <input
                      id="char-move-speed"
                      type="number"
                      min={10}
                      max={1000}
                      value={characterConfig.moveSpeed}
                      onChange={(e) =>
                        setCharacterConfig((prev) => ({
                          ...prev,
                          moveSpeed: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full h-8 px-2.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#9CA3AF]"
                    />
                  </div>

                  {characterConfig.perspective === 'platformer' ? (
                    <>
                      <div className="space-y-1">
                        <label
                          htmlFor="char-jump-force"
                          className="block text-[11px] text-[#9CA3AF]"
                        >
                          Jump Force
                        </label>
                        <input
                          id="char-jump-force"
                          type="number"
                          min={0}
                          max={1500}
                          value={characterConfig.jumpForce}
                          onChange={(e) =>
                            setCharacterConfig((prev) => ({
                              ...prev,
                              jumpForce: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full h-8 px-2.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#9CA3AF]"
                        />
                      </div>

                      <div className="space-y-1 col-span-2">
                        <label
                          htmlFor="char-gravity"
                          className="block text-[11px] text-[#9CA3AF]"
                        >
                          Gravity
                        </label>
                        <input
                          id="char-gravity"
                          type="number"
                          min={0}
                          max={3000}
                          value={characterConfig.gravity}
                          onChange={(e) =>
                            setCharacterConfig((prev) => ({
                              ...prev,
                              gravity: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full h-8 px-2.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#9CA3AF]"
                        />
                      </div>
                    </>
                  ) : (
                    <div className="space-y-1">
                      <span className="block text-[11px] text-[#9CA3AF]">Directions</span>
                      <div className="grid grid-cols-2 h-8 border border-[#32343A] rounded-[3px] bg-[#141517] p-0.5">
                        {(['8-way', '4-way'] as const).map((dir) => (
                          <button
                            key={dir}
                            type="button"
                            onClick={() =>
                              setCharacterConfig((prev) => ({ ...prev, directions: dir }))
                            }
                            className={`text-[11px] font-mono rounded-[2px] cursor-pointer ${
                              characterConfig.directions === dir
                                ? 'bg-[#34373E] text-white'
                                : 'text-[#9CA3AF] hover:text-white'
                            }`}
                          >
                            {dir === '8-way' ? '8-Way' : '4-Way'}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#2E3036]">
              {editingObject && onDeleteAsset ? (
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteAsset(editingObject.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium text-[#FCA5A5] bg-[#2B1D1F] hover:bg-[#3A2224] border border-[#7F1D1D] rounded-[3px] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-[#D1D5DB] hover:text-white bg-[#282A2F] hover:bg-[#32353B] border border-[#383B42] rounded-[3px] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[36px] px-4 py-1.5 text-xs font-semibold text-[#141517] bg-[#E5E7EB] hover:bg-white rounded-[3px] transition-colors cursor-pointer"
                >
                  {editingObject ? 'Save Global' : `Create ${meta.label}`}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>

      <CanvasSizeModal
        isOpen={isCanvasSizeOpen}
        initialConfig={DEFAULT_CANVAS_CONFIG}
        title="Canvas Size"
        onClose={() => setIsCanvasSizeOpen(false)}
        onConfirm={(cfg) => {
          setIsCanvasSizeOpen(false);
          setDrawingEditorConfig(cfg);
        }}
      />

      {drawingEditorConfig && (
        <DrawingEditor
          initialConfig={drawingEditorConfig}
          editingAsset={null}
          onClose={() => setDrawingEditorConfig(null)}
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
            setSpriteAssetId(newDrawing.id);
            setDrawingEditorConfig(null);
            setShowExistingPicker(false);
          }}
        />
      )}
    </>
  );
}
