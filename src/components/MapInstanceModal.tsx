import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CopyPlus,
  Globe,
  Images,
  Lock,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  CanvasConfig,
  CharacterConfig,
  CharacterMovementPattern,
  ObjectAssetType,
  UniversalAsset,
} from '../types/asset';
import type { MapLayer, MapPlacement, MapPlacementOverride, TextureFilter } from '../types/project';
import { readImageFileWithDimensions } from '../utils/audio';
import {
  CHARACTER_MOVEMENT_PATTERNS,
  DEFAULT_CHARACTER_CONFIG,
  getObjectTypeMeta,
  normalizeCharacterConfig,
  resolvePlacementProps,
} from '../utils/objects';
import { CanvasSizeModal } from './CanvasSizeModal';
import { DrawingEditor } from './DrawingEditor';
import { ObjectTypeGlyph } from './ObjectAssetModal';

interface MapInstanceModalProps {
  placement: MapPlacement | null;
  layers?: MapLayer[];
  allAssets: UniversalAsset[];
  textureFilter?: TextureFilter;
  onClose: () => void;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onUpdatePlacement: (
    placementId: string,
    updates: Partial<Pick<MapPlacement, 'objectId' | 'override' | 'layerId'>>
  ) => void;
  onDeletePlacement: (placementId: string) => void;
}

const DEFAULT_CANVAS_CONFIG: CanvasConfig = {
  type: 'pixel',
  size: 128,
  cellsX: 1,
  cellsY: 1,
};

export function MapInstanceModal({
  placement,
  layers = [],
  allAssets,
  textureFilter = 'nearest',
  onClose,
  onSaveAsset,
  onUpdatePlacement,
  onDeletePlacement,
}: MapInstanceModalProps) {
  const [objectType, setObjectType] = useState<ObjectAssetType>('block');
  const [name, setName] = useState('');
  const [layerId, setLayerId] = useState('');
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

  const objectsById = useMemo(() => {
    const rec = new Map<string, UniversalAsset>();
    for (const asset of allAssets) {
      if (asset.kind === 'object') rec.set(asset.id, asset);
    }
    return rec;
  }, [allAssets]);

  const resolved = useMemo(() => {
    if (!placement) return null;
    return resolvePlacementProps(placement, objectsById, allAssets);
  }, [placement, objectsById, allAssets]);

  useEffect(() => {
    if (!placement || !resolved) return;
    setObjectType(resolved.objectType);
    setName(resolved.name);
    setLayerId(placement.layerId);
    setSpriteAssetId(resolved.spriteAssetId);
    setCharacterConfig(normalizeCharacterConfig(resolved.characterConfig));
    setShowExistingPicker(false);
    setExistingSearch('');
    setError('');
    setIsCanvasSizeOpen(false);
    setDrawingEditorConfig(null);
  }, [placement, resolved]);

  useEffect(() => {
    if (!placement || isCanvasSizeOpen || drawingEditorConfig) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showExistingPicker) setShowExistingPicker(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [placement, isCanvasSizeOpen, drawingEditorConfig, showExistingPicker, onClose]);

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

  if (!placement || !resolved) return null;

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

  const validateName = (): string | null => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Name is required.');
      nameInputRef.current?.focus();
      return null;
    }
    return trimmed;
  };

  const handleSaveOnMapOnly = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = validateName();
    if (!trimmed) return;

    const g = resolved.globalObject;
    const normalizedChar =
      objectType === 'character' ? normalizeCharacterConfig(characterConfig) : undefined;

    if (g) {
      const gSprite = g.spriteAssetId ?? undefined;
      const gChar =
        g.objectType === 'character'
          ? normalizeCharacterConfig(g.characterConfig)
          : undefined;
      const sameBasics =
        g.name === trimmed &&
        (g.objectType ?? 'block') === objectType &&
        gSprite === spriteAssetId;
      const sameChar =
        objectType !== 'character' ||
        JSON.stringify(gChar) === JSON.stringify(normalizedChar);

      if (sameBasics && sameChar) {
        onUpdatePlacement(placement.id, {
          override: undefined,
          layerId: layerId || placement.layerId,
        });
        onClose();
        return;
      }

      const override: MapPlacementOverride = {
        name: trimmed,
        objectType,
        spriteAssetId: spriteAssetId ?? null,
        characterConfig: normalizedChar,
      };
      onUpdatePlacement(placement.id, {
        override,
        layerId: layerId || placement.layerId,
      });
      onClose();
    } else {
      const override: MapPlacementOverride = {
        name: trimmed,
        objectType,
        spriteAssetId: spriteAssetId ?? null,
        characterConfig: normalizedChar,
      };
      onUpdatePlacement(placement.id, {
        override,
        layerId: layerId || placement.layerId,
      });
      onClose();
    }
  };

  const handleUpdateGlobal = async () => {
    const trimmed = validateName();
    if (!trimmed || !resolved.globalObject) return;
    const now = new Date().toISOString();
    const updatedGlobal: UniversalAsset = {
      ...resolved.globalObject,
      name: trimmed,
      objectType,
      spriteAssetId,
      characterConfig:
        objectType === 'character' ? normalizeCharacterConfig(characterConfig) : undefined,
      updatedAt: now,
    };
    await onSaveAsset(updatedGlobal);
    onUpdatePlacement(placement.id, {
      objectId: updatedGlobal.id,
      override: undefined,
    });
    onClose();
  };

  const handleSaveAsNewGlobal = async () => {
    const trimmed = validateName();
    if (!trimmed) return;
    const g = resolved.globalObject;
    const newName =
      g && trimmed === g.name ? `${trimmed} (Copy)` : trimmed;

    const now = new Date().toISOString();
    const newGlobal: UniversalAsset = {
      id: `obj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind: 'object',
      name: newName,
      dataUrl: '',
      objectType,
      spriteAssetId,
      characterConfig:
        objectType === 'character' ? normalizeCharacterConfig(characterConfig) : undefined,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveAsset(newGlobal);
    onUpdatePlacement(placement.id, {
      objectId: newGlobal.id,
      override: undefined,
    });
    onClose();
  };

  const handleResetToGlobal = () => {
    if (!resolved.globalObject) return;
    onUpdatePlacement(placement.id, { override: undefined });
    onClose();
  };

  const meta = getObjectTypeMeta(objectType);

  return (
    <>
      <div
        className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/75"
        role="dialog"
        aria-modal="true"
        aria-labelledby="map-instance-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-md bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden max-h-[90vh] flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A] shrink-0">
            <div className="min-w-0">
              <h2 id="map-instance-modal-title" className="text-sm font-semibold text-[#F3F4F6] truncate">
                Edit Map Instance · {meta.label}
              </h2>
              <div className="text-[11px] text-[#9CA3AF] truncate">
                {resolved.globalObject
                  ? resolved.isOverridden
                    ? `Modified on map · Linked to Global: ${resolved.globalObject.name}`
                    : `Synced with Global: ${resolved.globalObject.name}`
                  : 'Local map object (not linked to a Global)'}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#32343A] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSaveOnMapOnly} className="p-4 space-y-4 overflow-y-auto">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="block text-xs font-medium text-[#D1D5DB]">Category</span>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#8B93A1]">
                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Locked</span>
                </span>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 bg-[#141517] border border-[#2E3036] rounded-[3px] text-xs text-[#D1D5DB]">
                <ObjectTypeGlyph type={objectType} className="w-4 h-4 text-[#9CA3AF]" />
                <span className="font-medium text-white">{meta.label}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="instance-name-input" className="block text-xs font-medium text-[#D1D5DB]">
                Name
              </label>
              <input
                ref={nameInputRef}
                id="instance-name-input"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                maxLength={48}
                className="w-full px-3 py-2 bg-[#141517] border border-[#32343A] rounded-[3px] text-sm text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
              />
              {error && (
                <p className="text-xs text-[#F87171]" role="alert">
                  {error}
                </p>
              )}
            </div>

            {layers.length > 0 && (
              <div className="space-y-1.5">
                <label htmlFor="instance-layer-select" className="block text-xs font-medium text-[#D1D5DB]">
                  Map Layer
                </label>
                <select
                  id="instance-layer-select"
                  value={layerId || placement.layerId}
                  onChange={(e) => setLayerId(e.target.value)}
                  className="w-full h-9 px-2.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                >
                  {layers.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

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
                      <pattern id="inst-modal-chk" width="12" height="12" patternUnits="userSpaceOnUse">
                        <rect width="6" height="6" fill="#23262E" />
                        <rect x="6" width="6" height="6" fill="#181A20" />
                        <rect y="6" width="6" height="6" fill="#181A20" />
                        <rect x="6" y="6" width="6" height="6" fill="#23262E" />
                      </pattern>
                    </defs>
                    <rect width="100%" height="100%" fill="url(#inst-modal-chk)" />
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
                      No drawings available yet.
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
                            className={`relative aspect-square rounded-[3px] border p-1 bg-[#1B1C20] overflow-hidden flex items-center justify-center cursor-pointer ${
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
                <span className="block text-xs font-medium text-[#D1D5DB]">
                  Character Movement
                </span>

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

                {characterConfig.controlMode === 'movement' && (
                  <select
                    value={characterConfig.movementPattern}
                    onChange={(e) =>
                      setCharacterConfig((prev) => ({
                        ...prev,
                        movementPattern: e.target.value as CharacterMovementPattern,
                      }))
                    }
                    aria-label="Movement pattern"
                    className="w-full h-8 px-2.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                  >
                    {CHARACTER_MOVEMENT_PATTERNS.map((pat) => (
                      <option key={pat.id} value={pat.id}>
                        {pat.label}
                      </option>
                    ))}
                  </select>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label htmlFor="inst-move-speed" className="block text-[11px] text-[#9CA3AF]">
                      Move Speed
                    </label>
                    <input
                      id="inst-move-speed"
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
                        <label htmlFor="inst-jump" className="block text-[11px] text-[#9CA3AF]">
                          Jump Force
                        </label>
                        <input
                          id="inst-jump"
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
                        <label htmlFor="inst-gravity" className="block text-[11px] text-[#9CA3AF]">
                          Gravity
                        </label>
                        <input
                          id="inst-gravity"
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

            {/* Global vs Map Persistence Actions */}
            <div className="space-y-2.5 pt-3 border-t border-[#2E3036]">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSaveAsNewGlobal}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 bg-[#282A2F] hover:bg-[#32353B] border border-[#383B42] text-[11px] font-medium text-[#E5E7EB] hover:text-white rounded-[3px] transition-colors cursor-pointer"
                >
                  <CopyPlus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Save as New Global</span>
                </button>

                {resolved.globalObject ? (
                  <button
                    type="button"
                    onClick={handleUpdateGlobal}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 bg-[#282A2F] hover:bg-[#32353B] border border-[#383B42] text-[11px] font-medium text-[#E5E7EB] hover:text-white rounded-[3px] transition-colors cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Save to Global</span>
                  </button>
                ) : (
                  <span />
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePlacement(placement.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-[#FCA5A5] bg-[#2B1D1F] hover:bg-[#3A2224] border border-[#7F1D1D] rounded-[3px] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>

                  {resolved.isOverridden && resolved.globalObject && (
                    <button
                      type="button"
                      onClick={handleResetToGlobal}
                      title="Reset map changes back to Global"
                      className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-medium text-[#D1D5DB] hover:text-white bg-[#282A2F] hover:bg-[#32353B] border border-[#383B42] rounded-[3px] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  className="h-9 px-4 text-xs font-semibold text-[#141517] bg-[#E5E7EB] hover:bg-white rounded-[3px] transition-colors cursor-pointer"
                >
                  Apply on Map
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
