import { useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import type { GameMap } from '../types/project';

interface MapSettingsModalProps {
  map: GameMap | null;
  canDelete: boolean;
  onClose: () => void;
  onSave: (mapId: string, updates: { name: string; isStart: boolean }) => void;
  onDelete: (mapId: string) => void;
}

export function MapSettingsModal({
  map,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: MapSettingsModalProps) {
  const [name, setName] = useState('');
  const [isStart, setIsStart] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!map) return;
    setName(map.name);
    setIsStart(map.isStart);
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
    onSave(map.id, { name: trimmed, isStart });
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
