import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface NewMapModalProps {
  isOpen: boolean;
  defaultName: string;
  onClose: () => void;
  onCreate: (name: string, gridCols: number, gridRows: number) => void;
}

export function NewMapModal({ isOpen, defaultName, onClose, onCreate }: NewMapModalProps) {
  const [name, setName] = useState(defaultName);
  const [gridCols, setGridCols] = useState(20);
  const [gridRows, setGridRows] = useState(15);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName(defaultName);
    setGridCols(20);
    setGridRows(15);
    setError('');
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, defaultName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Map name is required.');
      inputRef.current?.focus();
      return;
    }
    const cols = Math.max(1, Math.min(128, Math.round(gridCols) || 20));
    const rows = Math.max(1, Math.min(128, Math.round(gridRows) || 15));
    onCreate(trimmed, cols, rows);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-map-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A]">
          <h2 id="new-map-title" className="text-sm font-semibold text-[#F3F4F6]">
            New Map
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
            <label htmlFor="map-name-input" className="block text-xs font-medium text-[#D1D5DB]">
              Map name
            </label>
            <input
              ref={inputRef}
              id="map-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Level 1"
              maxLength={48}
              className="w-full px-3 py-2 bg-[#141517] border border-[#32343A] rounded-[3px] text-sm text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
            />
            {error && (
              <p className="text-xs text-[#F87171]" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#D1D5DB]">
              Grid size (Cells)
            </span>
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-1.5">
                <label htmlFor="new-map-cols" className="text-[11px] text-[#8B93A1] font-mono">
                  W
                </label>
                <input
                  id="new-map-cols"
                  type="number"
                  min={1}
                  max={128}
                  value={gridCols}
                  onChange={(e) => setGridCols(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#9CA3AF]"
                />
              </div>
              <span className="text-xs text-[#6B7280]" aria-hidden="true">×</span>
              <div className="flex-1 flex items-center gap-1.5">
                <label htmlFor="new-map-rows" className="text-[11px] text-[#8B93A1] font-mono">
                  H
                </label>
                <input
                  id="new-map-rows"
                  type="number"
                  min={1}
                  max={128}
                  value={gridRows}
                  onChange={(e) => setGridRows(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#9CA3AF]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2E3036]">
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
              Add Map
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
