import { useEffect, useRef, useState } from 'react';
import { Camera, Trash2, X } from 'lucide-react';
import type { GameMap } from '../types/project';

interface MapSettingsModalProps {
  map: GameMap | null;
  canDelete: boolean;
  onClose: () => void;
  onSave: (
    mapId: string,
    updates: { name: string; isStart: boolean; cameraZoom: number }
  ) => void;
  onDelete: (mapId: string) => void;
}

const CAMERA_ZOOM_PRESETS = [
  { label: '0.5× Far', value: 0.5 },
  { label: '0.75× Wide', value: 0.75 },
  { label: '1.0× Normal', value: 1.0 },
  { label: '1.5× Close', value: 1.5 },
  { label: '2.0× Near', value: 2.0 },
];

export function MapSettingsModal({
  map,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: MapSettingsModalProps) {
  const [name, setName] = useState('');
  const [isStart, setIsStart] = useState(false);
  const [cameraZoom, setCameraZoom] = useState(1.0);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!map) return;
    setName(map.name);
    setIsStart(map.isStart);
    setCameraZoom(
      typeof map.cameraZoom === 'number' && Number.isFinite(map.cameraZoom)
        ? Math.max(0.5, Math.min(2.5, map.cameraZoom))
        : 1.0
    );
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
      ? Math.max(0.5, Math.min(2.5, Math.round(cameraZoom * 100) / 100))
      : 1.0;
    onSave(map.id, { name: trimmed, isStart, cameraZoom: safeZoom });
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
      <div className="w-full max-w-sm bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A]">
          <h2 id="map-settings-title" className="text-sm font-semibold text-[#F3F4F6]">
            Map Settings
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

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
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

          {/* Camera Zoom / Distance Setting */}
          <div className="space-y-2 p-2.5 bg-[#141518] border border-[#2D2F36] rounded-[3px]">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="camera-zoom-range" className="text-xs font-medium text-[#D1D5DB] flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#9CA3AF]" aria-hidden="true" />
                <span>Camera Distance / Zoom</span>
              </label>
              <span className="text-xs font-mono font-semibold text-[#86EFAC] bg-[#162319] border border-[#166534] px-1.5 py-0.5 rounded-[2px]">
                {cameraZoom.toFixed(2)}×
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] text-[#9CA3AF] font-mono">0.5×</span>
              <input
                id="camera-zoom-range"
                type="range"
                min="0.5"
                max="2.5"
                step="0.05"
                value={cameraZoom}
                onChange={(e) => setCameraZoom(parseFloat(e.target.value))}
                className="flex-1 accent-[#E5E7EB] cursor-pointer h-1.5 bg-[#252830] rounded-lg"
              />
              <span className="text-[10px] text-[#9CA3AF] font-mono">2.5×</span>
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
              Adjusts viewport zoom and player tracking distance. Can be scripted in future updates.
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
