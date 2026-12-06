import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Crosshair,
  Hand,
  Palette,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { UniversalAsset } from '../types/asset';
import type { GameMap, MapCameraMode } from '../types/project';
import { normalizeHex } from '../utils/color';
import { resolvePlacementProps } from '../utils/objects';

interface MapSettingsModalProps {
  map: GameMap | null;
  canDelete: boolean;
  universalAssets?: UniversalAsset[];
  onClose: () => void;
  onSave: (
    mapId: string,
    updates: {
      name: string;
      isStart: boolean;
      backgroundColor: string;
      cameraZoom: number;
      cameraMode: MapCameraMode;
      cameraFocusX: number;
      cameraFocusY: number;
      mainActorPlacementId: string | null;
    }
  ) => void;
  onDelete: (mapId: string) => void;
}

const CAMERA_ZOOM_PRESETS = [
  { label: '0.5× Far', value: 0.5 },
  { label: '1.0× Normal', value: 1.0 },
  { label: '2.0× Close', value: 2.0 },
  { label: '4.0× Near', value: 4.0 },
  { label: '6.0× Macro', value: 6.0 },
];

const BG_PRESETS = [
  '#0A0B0D',
  '#18191B',
  '#0F172A',
  '#1E293B',
  '#1E1B2E',
  '#064E3B',
  '#38BDF8',
  '#7DD3FC',
  '#86EFAC',
  '#FEF3C7',
  '#E5E7EB',
  '#FFFFFF',
];

export function MapSettingsModal({
  map,
  canDelete,
  universalAssets = [],
  onClose,
  onSave,
  onDelete,
}: MapSettingsModalProps) {
  const [name, setName] = useState('');
  const [isStart, setIsStart] = useState(false);
  const [backgroundColor, setBackgroundColor] = useState('#0A0B0D');
  const [bgHexInput, setBgHexInput] = useState('#0A0B0D');
  const [cameraZoom, setCameraZoom] = useState(1.0);
  const [cameraMode, setCameraMode] = useState<MapCameraMode>('follow-main');
  const [focusX, setFocusX] = useState(320);
  const [focusY, setFocusY] = useState(240);
  const [mainActorPlacementId, setMainActorPlacementId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const boardWidth = map ? (map.gridCols || 20) * (map.gridSize || 32) : 640;
  const boardHeight = map ? (map.gridRows || 15) * (map.gridSize || 32) : 480;

  useEffect(() => {
    if (!map) return;
    const bw = (map.gridCols || 20) * (map.gridSize || 32);
    const bh = (map.gridRows || 15) * (map.gridSize || 32);
    setName(map.name);
    setIsStart(map.isStart);
    const bg = map.backgroundColor || '#0A0B0D';
    setBackgroundColor(bg);
    setBgHexInput(bg);
    setCameraZoom(
      typeof map.cameraZoom === 'number' && Number.isFinite(map.cameraZoom)
        ? Math.max(0.25, Math.min(8.0, map.cameraZoom))
        : 1.0
    );
    setCameraMode(
      map.cameraMode === 'static' || map.cameraMode === 'drag' || map.cameraMode === 'follow-main'
        ? map.cameraMode
        : 'follow-main'
    );
    setFocusX(
      typeof map.cameraFocusX === 'number' && Number.isFinite(map.cameraFocusX)
        ? Math.round(map.cameraFocusX)
        : Math.round(bw / 2)
    );
    setFocusY(
      typeof map.cameraFocusY === 'number' && Number.isFinite(map.cameraFocusY)
        ? Math.round(map.cameraFocusY)
        : Math.round(bh / 2)
    );
    setMainActorPlacementId(map.mainActorPlacementId ?? null);
    setError('');
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [map, onClose]);

  const anchoredObjectInfo = useMemo(() => {
    if (!map || !mainActorPlacementId) return null;
    const placement = map.placements.find((p) => p.id === mainActorPlacementId);
    if (!placement) return null;
    const objectsById = new Map<string, UniversalAsset>();
    for (const asset of universalAssets) {
      if (asset.kind === 'object') objectsById.set(asset.id, asset);
    }
    const resolved = resolvePlacementProps(placement, objectsById, universalAssets);
    return {
      id: placement.id,
      name: resolved.name,
      type: resolved.objectType,
    };
  }, [map, mainActorPlacementId, universalAssets]);

  if (!map) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Map name is required.');
      inputRef.current?.focus();
      return;
    }
    const safeZoom = Number.isFinite(cameraZoom)
      ? Math.max(0.25, Math.min(8.0, Math.round(cameraZoom * 100) / 100))
      : 1.0;
    const safeFocusX = Number.isFinite(focusX)
      ? Math.max(0, Math.min(boardWidth, Math.round(focusX)))
      : Math.round(boardWidth / 2);
    const safeFocusY = Number.isFinite(focusY)
      ? Math.max(0, Math.min(boardHeight, Math.round(focusY)))
      : Math.round(boardHeight / 2);
    const validAnchor =
      mainActorPlacementId && map.placements.some((p) => p.id === mainActorPlacementId)
        ? mainActorPlacementId
        : null;

    onSave(map.id, {
      name: trimmed,
      isStart,
      backgroundColor,
      cameraZoom: safeZoom,
      cameraMode,
      cameraFocusX: safeFocusX,
      cameraFocusY: safeFocusY,
      mainActorPlacementId: validAnchor,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A] shrink-0">
          <h2 id="map-settings-title" className="text-sm font-semibold text-[#F3F4F6]">
            Map Configuration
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
            <label htmlFor="edit-map-name" className="block text-xs font-medium text-[#D1D5DB]">
              Map name
            </label>
            <input
              ref={inputRef}
              id="edit-map-name"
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

          {/* Map Background Color */}
          <div className="space-y-2 p-2.5 bg-[#141518] border border-[#2D2F36] rounded-[3px]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#D1D5DB] flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
                <span>Background Color</span>
              </span>
              <span className="text-[11px] font-mono text-[#9CA3AF]">{backgroundColor}</span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {BG_PRESETS.map((swatch) => {
                const active = backgroundColor.toUpperCase() === swatch.toUpperCase();
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => {
                      setBackgroundColor(swatch);
                      setBgHexInput(swatch);
                    }}
                    aria-label={`Set background ${swatch}`}
                    style={{ backgroundColor: swatch }}
                    className={`h-6 rounded-[2px] border cursor-pointer ${
                      active ? 'border-white ring-1 ring-white' : 'border-[#4B5563]'
                    }`}
                  />
                );
              })}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="color"
                value={normalizeHex(backgroundColor) ?? '#0A0B0D'}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setBackgroundColor(val);
                  setBgHexInput(val);
                }}
                aria-label="Custom background color"
                className="w-8 h-8 bg-transparent border border-[#383B42] rounded-[3px] cursor-pointer shrink-0"
              />
              <input
                type="text"
                value={bgHexInput}
                onChange={(e) => {
                  setBgHexInput(e.target.value);
                  const valid = normalizeHex(e.target.value);
                  if (valid) setBackgroundColor(valid);
                }}
                onBlur={() => setBgHexInput(backgroundColor)}
                maxLength={7}
                aria-label="Background hex color"
                className="flex-1 min-w-0 h-8 px-2 bg-[#101114] border border-[#2E3036] rounded-[3px] font-mono text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
              />
              <button
                type="button"
                onClick={() => {
                  setBackgroundColor('#0A0B0D');
                  setBgHexInput('#0A0B0D');
                }}
                className="h-8 px-2.5 text-[11px] text-[#D1D5DB] hover:text-white bg-[#25272D] border border-[#34363C] rounded-[3px] cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>

          {/* Camera Mode */}
          <div className="space-y-2.5 p-2.5 bg-[#141518] border border-[#2D2F36] rounded-[3px]">
            <span className="block text-xs font-medium text-[#D1D5DB]">Camera Mode</span>
            <div className="grid grid-cols-3 gap-1 bg-[#0F1013] border border-[#2A2C34] rounded-[3px] p-0.5">
              {(
                [
                  { id: 'follow-main', label: 'Main Actor', icon: Star },
                  { id: 'static', label: 'Static Point', icon: Crosshair },
                  { id: 'drag', label: 'Drag / Swipe', icon: Hand },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = cameraMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCameraMode(opt.id)}
                    className={`flex items-center justify-center gap-1 py-1.5 px-1 text-[11px] font-medium rounded-[2px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#313642] text-white'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {cameraMode === 'follow-main' && (
              <div className="p-2 bg-[#101114] border border-[#272A32] rounded-[3px] space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#9CA3AF]">Main Actor Anchor:</span>
                  {anchoredObjectInfo ? (
                    <span className="text-[#FDE68A] font-medium truncate">
                      ★ {anchoredObjectInfo.name} ({anchoredObjectInfo.type})
                    </span>
                  ) : (
                    <span className="text-[#8B93A1]">None (fallback to Player)</span>
                  )}
                </div>
                {anchoredObjectInfo && (
                  <button
                    type="button"
                    onClick={() => setMainActorPlacementId(null)}
                    className="text-[10px] text-[#FCA5A5] hover:underline cursor-pointer"
                  >
                    Unlink Main Actor anchor
                  </button>
                )}
                <p className="text-[10px] text-[#8B93A1] leading-tight">
                  Only 1 Main Actor anchor can exist on a map, attached to any placed object. Multiple Player-controlled characters can still exist.
                </p>
              </div>
            )}

            {cameraMode === 'static' && (
              <div className="p-2 bg-[#101114] border border-[#272A32] rounded-[3px] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#9CA3AF]">Center Position (px)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setFocusX(Math.round(boardWidth / 2));
                      setFocusY(Math.round(boardHeight / 2));
                    }}
                    className="text-[10px] text-[#93C5FD] hover:underline cursor-pointer"
                  >
                    Center on Map
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                    <span>X:</span>
                    <input
                      type="number"
                      min={0}
                      max={boardWidth}
                      value={focusX}
                      onChange={(e) => setFocusX(Number(e.target.value) || 0)}
                      className="w-full h-7 px-2 bg-[#181A20] border border-[#32343A] rounded-[2px] text-xs font-mono text-white"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-[#9CA3AF]">
                    <span>Y:</span>
                    <input
                      type="number"
                      min={0}
                      max={boardHeight}
                      value={focusY}
                      onChange={(e) => setFocusY(Number(e.target.value) || 0)}
                      className="w-full h-7 px-2 bg-[#181A20] border border-[#32343A] rounded-[2px] text-xs font-mono text-white"
                    />
                  </label>
                </div>
                <p className="text-[10px] text-[#8B93A1] leading-tight">
                  Fixes the camera at this coordinate (can also be picked visually inside the map editor).
                </p>
              </div>
            )}

            {cameraMode === 'drag' && (
              <p className="text-[10px] text-[#8B93A1] leading-tight p-2 bg-[#101114] border border-[#272A32] rounded-[3px]">
                Players can slide / drag across the screen to pan the camera around the map.
              </p>
            )}
          </div>

          {/* Camera Zoom / Character Distance */}
          <div className="space-y-2 p-2.5 bg-[#141518] border border-[#2D2F36] rounded-[3px]">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="camera-zoom-range" className="text-xs font-medium text-[#D1D5DB] flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
                <span>Camera Zoom (Character Distance)</span>
              </label>
              <span className="text-xs font-mono font-semibold text-[#86EFAC] bg-[#162319] border border-[#166534] px-1.5 py-0.5 rounded-[2px]">
                {cameraZoom.toFixed(2)}×
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] text-[#9CA3AF] font-mono">0.25×</span>
              <input
                id="camera-zoom-range"
                type="range"
                min="0.25"
                max="8.0"
                step="0.05"
                value={cameraZoom}
                onChange={(e) => setCameraZoom(parseFloat(e.target.value))}
                className="flex-1 accent-[#E5E7EB] cursor-pointer h-1.5 bg-[#252830] rounded-lg"
              />
              <span className="text-[10px] text-[#9CA3AF] font-mono">8.0×</span>
            </div>

            <div className="grid grid-cols-5 gap-1 pt-1">
              {CAMERA_ZOOM_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => setCameraZoom(p.value)}
                  className={`py-1 text-[10px] rounded-[2px] transition-colors cursor-pointer border ${
                    Math.abs(cameraZoom - p.value) < 0.04
                      ? 'bg-[#313642] text-white border-[#555C6E]'
                      : 'bg-[#181A1F] text-[#9CA3AF] border-[#2A2C34] hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <p className="text-[10px] text-[#8B93A1] leading-tight">
              Controls how close or far the game camera sees the character. Can be changed via scripts in future updates.
            </p>
          </div>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none">
            <span className="text-xs font-medium text-[#D1D5DB]">Set as Start Map</span>
            <input
              type="checkbox"
              checked={isStart}
              disabled={map.isStart}
              onChange={(e) => setIsStart(e.target.checked)}
              className="w-4 h-4 accent-[#E5E7EB] cursor-pointer disabled:opacity-60"
            />
          </label>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#2E3036]">
            {canDelete ? (
              <button
                type="button"
                onClick={() => onDelete(map.id)}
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
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
