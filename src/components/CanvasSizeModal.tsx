import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { CanvasConfig, CanvasType } from '../types/asset';

interface CanvasSizeModalProps {
  isOpen: boolean;
  initialConfig: CanvasConfig;
  title?: string;
  onClose: () => void;
  onConfirm: (config: CanvasConfig) => void;
}

const SIZE_OPTIONS = [16, 32, 64, 128, 256, 512];

export function CanvasSizeModal({
  isOpen,
  initialConfig,
  title = 'Canvas Size',
  onClose,
  onConfirm,
}: CanvasSizeModalProps) {
  const [type, setType] = useState<CanvasType>(initialConfig.type);
  const [size, setSize] = useState<number>(initialConfig.size);
  const [cellsX, setCellsX] = useState<number>(initialConfig.cellsX);
  const [cellsY, setCellsY] = useState<number>(initialConfig.cellsY);

  useEffect(() => {
    if (!isOpen) return;
    setType(initialConfig.type);
    setSize(initialConfig.size);
    setCellsX(initialConfig.cellsX);
    setCellsY(initialConfig.cellsY);
  }, [isOpen, initialConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const clampedX = Math.max(1, Math.min(8, Math.round(cellsX) || 1));
  const clampedY = Math.max(1, Math.min(8, Math.round(cellsY) || 1));

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="canvas-size-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A]">
          <h2 id="canvas-size-title" className="text-sm font-semibold text-[#F3F4F6]">
            {title}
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

        <div className="p-5 space-y-5">
          <div className="flex flex-col items-center">
            <div className="relative flex items-center gap-2">
              <div className="flex flex-col items-center justify-center pr-1">
                <span className="font-mono tabular-nums text-[11px] text-[#9CA3AF] bg-[#141517] border border-[#32343A] px-1.5 py-0.5 rounded-[2px]">
                  {size}px
                </span>
              </div>

              <div className="w-44 h-44 border border-[#4B5563] relative overflow-hidden bg-[#141517]">
                <svg className="w-full h-full block" viewBox="0 0 176 176" aria-hidden="true">
                  <defs>
                    <pattern id="canvas-size-checker" width="16" height="16" patternUnits="userSpaceOnUse">
                      <rect width="8" height="8" fill="#2A2D34" />
                      <rect x="8" width="8" height="8" fill="#1E2025" />
                      <rect y="8" width="8" height="8" fill="#1E2025" />
                      <rect x="8" y="8" width="8" height="8" fill="#2A2D34" />
                    </pattern>
                  </defs>
                  <rect width="176" height="176" fill="url(#canvas-size-checker)" />
                  {Array.from({ length: clampedX - 1 }).map((_, idx) => {
                    const xPos = ((idx + 1) / clampedX) * 176;
                    return (
                      <line
                        key={`vx-${idx}`}
                        x1={xPos}
                        y1={0}
                        x2={xPos}
                        y2={176}
                        stroke="rgba(229,231,235,0.45)"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                    );
                  })}
                  {Array.from({ length: clampedY - 1 }).map((_, idx) => {
                    const yPos = ((idx + 1) / clampedY) * 176;
                    return (
                      <line
                        key={`hy-${idx}`}
                        x1={0}
                        y1={yPos}
                        x2={176}
                        y2={yPos}
                        stroke="rgba(229,231,235,0.45)"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                    );
                  })}
                </svg>
              </div>
            </div>

            <div className="mt-2 pl-12">
              <span className="font-mono tabular-nums text-[11px] text-[#9CA3AF] bg-[#141517] border border-[#32343A] px-1.5 py-0.5 rounded-[2px]">
                {size}px
              </span>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#D1D5DB] font-medium">Canvas Type</span>
              <div className="grid grid-cols-2 border border-[#32343A] rounded-[3px] bg-[#141517] p-0.5 w-44">
                <button
                  type="button"
                  onClick={() => setType('pixel')}
                  className={`py-1.5 text-xs font-medium rounded-[2px] transition-colors cursor-pointer ${
                    type === 'pixel' ? 'bg-[#34373E] text-white' : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  Pixel
                </button>
                <button
                  type="button"
                  onClick={() => setType('smooth')}
                  className={`py-1.5 text-xs font-medium rounded-[2px] transition-colors cursor-pointer ${
                    type === 'smooth' ? 'bg-[#34373E] text-white' : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  Smooth
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <label htmlFor="canvas-size-select" className="text-[#D1D5DB] font-medium">
                Size
              </label>
              <select
                id="canvas-size-select"
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
                className="w-44 px-2.5 py-1.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs text-white font-mono focus:outline-none focus:border-[#9CA3AF]"
              >
                {SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt} × {opt} px
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-4">
              <span className="text-[#D1D5DB] font-medium">Grid Cells</span>
              <div className="flex items-center gap-2 w-44">
                <label htmlFor="cells-x" className="text-[#8B93A1] font-mono">
                  X
                </label>
                <input
                  id="cells-x"
                  type="number"
                  min={1}
                  max={8}
                  value={cellsX}
                  onChange={(e) => setCellsX(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs text-white font-mono tabular-nums text-center focus:outline-none focus:border-[#9CA3AF]"
                />
                <label htmlFor="cells-y" className="text-[#8B93A1] font-mono">
                  Y
                </label>
                <input
                  id="cells-y"
                  type="number"
                  min={1}
                  max={8}
                  value={cellsY}
                  onChange={(e) => setCellsY(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs text-white font-mono tabular-nums text-center focus:outline-none focus:border-[#9CA3AF]"
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onConfirm({
                type,
                size,
                cellsX: clampedX,
                cellsY: clampedY,
              })
            }
            className="w-full h-9 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors cursor-pointer"
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}
