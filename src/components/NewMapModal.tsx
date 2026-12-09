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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-map-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm bg-[#171A23] ring-1 ring-white/10 rounded-[28px] overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 bg-[#1E222E]/70 border-b border-white/6">
          <h2 id="new-map-title" className="font-display text-base font-semibold text-white tracking-tight">
            New Map
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="m3-motion m3-press w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="map-name-input" className="block text-xs font-medium text-[#C4C9D6]">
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
              className="w-full px-3.5 py-2.5 bg-[#11131A] border border-white/10 rounded-xl text-sm text-white placeholder:text-[#747B90] focus:outline-none focus:border-[#A8C7FA]"
            />
            {error && (
              <p className="text-xs text-[#FFB4AB]" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="space-y-2 p-3.5 rounded-2xl bg-[#1E222E] ring-1 ring-white/6">
            <span className="block text-xs font-medium text-[#C4C9D6]">
              Grid size (Cells)
            </span>
            <div className="flex items-center gap-2.5">
              <div className="flex-1 flex items-center gap-2">
                <label htmlFor="new-map-cols" className="text-[11px] text-[#9CA4BA] font-mono">
                  W
                </label>
                <input
                  id="new-map-cols"
                  type="number"
                  min={1}
                  max={128}
                  value={gridCols}
                  onChange={(e) => setGridCols(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#A8C7FA]"
                />
              </div>
              <span className="text-xs text-[#747B90]" aria-hidden="true">×</span>
              <div className="flex-1 flex items-center gap-2">
                <label htmlFor="new-map-rows" className="text-[11px] text-[#9CA4BA] font-mono">
                  H
                </label>
                <input
                  id="new-map-rows"
                  type="number"
                  min={1}
                  max={128}
                  value={gridRows}
                  onChange={(e) => setGridRows(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#A8C7FA]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/6">
            <button
              type="button"
              onClick={onClose}
              className="m3-motion m3-press h-9 px-4 text-xs font-medium text-[#DAE2F9] hover:text-white bg-[#262B3A] hover:bg-[#303749] rounded-full cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="m3-motion m3-press h-9 px-5 text-xs font-semibold text-[#062E6F] bg-[#A8C7FA] hover:bg-[#C2D8FC] rounded-full cursor-pointer"
            >
              Add Map
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
