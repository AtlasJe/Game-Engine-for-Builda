import { useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Pipette, X } from 'lucide-react';
import {
  PRESET_COLORS,
  type SavedColor,
  hexToHsv,
  hexWithAlphaCss,
  hsvToHex,
  normalizeHex,
} from '../utils/color';

interface ColorPickerPopoverProps {
  color: string;
  opacity: number;
  savedColors: SavedColor[];
  onChangeColor: (hex: string) => void;
  onChangeOpacity: (opacity: number) => void;
  onSaveColor: (hex: string, opacity: number) => void;
  onDeleteSavedColor: (id: string) => void;
  onActivateEyedropper: () => void;
  onClose: () => void;
}

export function ColorPickerPopover({
  color,
  opacity,
  savedColors,
  onChangeColor,
  onChangeOpacity,
  onSaveColor,
  onDeleteSavedColor,
  onActivateEyedropper,
  onClose,
}: ColorPickerPopoverProps) {
  const [hsv, setHsv] = useState(() => hexToHsv(color));
  const [hexInput, setHexInput] = useState(color.toUpperCase());

  const svSquareRef = useRef<HTMLDivElement>(null);
  const hueBarRef = useRef<HTMLDivElement>(null);
  const opacityBarRef = useRef<HTMLDivElement>(null);
  const isDraggingSvRef = useRef(false);
  const isDraggingHueRef = useRef(false);
  const isDraggingOpacityRef = useRef(false);

  useEffect(() => {
    const normalized = normalizeHex(color) ?? '#FFFFFF';
    setHexInput(normalized);
    const nextHsv = hexToHsv(normalized);
    setHsv((prev) => ({
      h: nextHsv.s === 0 || nextHsv.v === 0 ? prev.h : nextHsv.h,
      s: nextHsv.s,
      v: nextHsv.v,
    }));
  }, [color]);

  const updateSvFromPointer = (clientX: number, clientY: number) => {
    const rect = svSquareRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const s = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const v = Math.max(0, Math.min(100, (1 - (clientY - rect.top) / rect.height) * 100));
    const next = { h: hsv.h, s, v };
    setHsv(next);
    const nextHex = hsvToHex(next.h, next.s, next.v);
    setHexInput(nextHex);
    onChangeColor(nextHex);
  };

  const updateHueFromPointer = (clientX: number) => {
    const rect = hueBarRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const h = Math.max(0, Math.min(359.9, ((clientX - rect.left) / rect.width) * 360));
    const next = { ...hsv, h };
    setHsv(next);
    const nextHex = hsvToHex(next.h, next.s, next.v);
    setHexInput(nextHex);
    onChangeColor(nextHex);
  };

  const updateOpacityFromPointer = (clientX: number) => {
    const rect = opacityBarRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const pct = Math.round(
      Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100))
    );
    onChangeOpacity(pct);
  };

  const handleHexCommit = () => {
    const valid = normalizeHex(hexInput);
    if (valid) {
      setHexInput(valid);
      onChangeColor(valid);
    } else {
      setHexInput(color.toUpperCase());
    }
  };

  const hueColor = hsvToHex(hsv.h, 100, 100);
  const isCurrentSaved = savedColors.some(
    (item) => item.hex.toUpperCase() === color.toUpperCase() && item.opacity === opacity
  );

  return (
    <div
      className="w-72 sm:w-80 bg-[#1E222E] ring-1 ring-white/12 rounded-[24px] p-4 space-y-3.5 shadow-2xl"
      role="dialog"
      aria-label="Color and transparency picker"
    >
      <div className="flex items-center justify-between">
        <span className="font-display text-xs font-semibold text-[#E4E6F0]">
          Color &amp; Opacity
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onActivateEyedropper}
            title="Pick color from canvas"
            aria-label="Pick color from canvas"
            className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/8 cursor-pointer"
          >
            <Pipette className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close color picker"
            className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/8 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 2D Saturation / Brightness Picker */}
      <div
        ref={svSquareRef}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          isDraggingSvRef.current = true;
          updateSvFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (isDraggingSvRef.current) {
            updateSvFromPointer(e.clientX, e.clientY);
          }
        }}
        onPointerUp={() => {
          isDraggingSvRef.current = false;
        }}
        onPointerCancel={() => {
          isDraggingSvRef.current = false;
        }}
        style={{ backgroundColor: hueColor }}
        className="relative w-full h-36 rounded-2xl ring-1 ring-white/12 overflow-hidden touch-none cursor-crosshair"
      >
        <div className="absolute inset-0 bg-gradient-to-r from-white to-transparent pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-black to-transparent pointer-events-none" />
        <span
          style={{
            left: `${hsv.s}%`,
            top: `${100 - hsv.v}%`,
            backgroundColor: color,
          }}
          className="absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.7)] pointer-events-none"
        />
      </div>

      {/* Hue Slider */}
      <div className="space-y-2.5">
        <div
          ref={hueBarRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            isDraggingHueRef.current = true;
            updateHueFromPointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (isDraggingHueRef.current) {
              updateHueFromPointer(e.clientX);
            }
          }}
          onPointerUp={() => {
            isDraggingHueRef.current = false;
          }}
          onPointerCancel={() => {
            isDraggingHueRef.current = false;
          }}
          style={{
            background:
              'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
          }}
          className="relative h-3.5 rounded-full ring-1 ring-white/12 touch-none cursor-pointer"
          role="slider"
          aria-label="Hue"
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(hsv.h)}
        >
          <span
            style={{ left: `${(hsv.h / 360) * 100}%` }}
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-4.5 bg-white ring-1 ring-black/60 rounded-full shadow pointer-events-none"
          />
        </div>

        {/* Opacity / Transparency Slider */}
        <div className="flex items-center gap-2.5">
          <div
            ref={opacityBarRef}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              isDraggingOpacityRef.current = true;
              updateOpacityFromPointer(e.clientX);
            }}
            onPointerMove={(e) => {
              if (isDraggingOpacityRef.current) {
                updateOpacityFromPointer(e.clientX);
              }
            }}
            onPointerUp={() => {
              isDraggingOpacityRef.current = false;
            }}
            onPointerCancel={() => {
              isDraggingOpacityRef.current = false;
            }}
            className="relative flex-1 h-3.5 rounded-full ring-1 ring-white/12 overflow-hidden touch-none cursor-pointer"
            role="slider"
            aria-label="Opacity"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={opacity}
          >
            <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
              <defs>
                <pattern id="alpha-track-chk" width="8" height="8" patternUnits="userSpaceOnUse">
                  <rect width="4" height="4" fill="#32353E" />
                  <rect x="4" width="4" height="4" fill="#1D1F24" />
                  <rect y="4" width="4" height="4" fill="#1D1F24" />
                  <rect x="4" y="4" width="4" height="4" fill="#32353E" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#alpha-track-chk)" />
            </svg>
            <div
              style={{
                background: `linear-gradient(to right, rgba(0,0,0,0) 0%, ${color} 100%)`,
              }}
              className="absolute inset-0 pointer-events-none"
            />
            <span
              style={{ left: `${opacity}%` }}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-4.5 bg-white ring-1 ring-black/60 rounded-full shadow pointer-events-none"
            />
          </div>

          <span className="w-10 text-right font-mono tabular-nums text-[11px] text-[#DAE2F9]">
            {opacity}%
          </span>
        </div>
      </div>

      {/* Preview Swatch, Hex Input & Save Color Button */}
      <div className="flex items-center gap-2">
        <div className="relative w-8 h-8 rounded-full ring-1 ring-white/18 overflow-hidden shrink-0">
          <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
            <defs>
              <pattern id="swatch-preview-chk" width="8" height="8" patternUnits="userSpaceOnUse">
                <rect width="4" height="4" fill="#32353E" />
                <rect x="4" width="4" height="4" fill="#1D1F24" />
                <rect y="4" width="4" height="4" fill="#1D1F24" />
                <rect x="4" y="4" width="4" height="4" fill="#32353E" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#swatch-preview-chk)" />
          </svg>
          <span
            style={{ backgroundColor: hexWithAlphaCss(color, opacity) }}
            className="absolute inset-0 block"
          />
        </div>

        <input
          type="text"
          value={hexInput}
          onChange={(e) => {
            const val = e.target.value;
            setHexInput(val);
            const valid = normalizeHex(val);
            if (valid) onChangeColor(valid);
          }}
          onBlur={handleHexCommit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleHexCommit();
          }}
          aria-label="Hex color code"
          maxLength={7}
          className="flex-1 min-w-0 h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl font-mono text-xs text-white focus:outline-none focus:border-[#A8C7FA]"
        />

        <button
          type="button"
          onClick={() => onChangeOpacity(opacity === 0 ? 100 : 0)}
          title={opacity === 0 ? 'Set 100% opaque' : 'Set 0% transparent'}
          className={`m3-motion m3-press h-8 px-2.5 text-[11px] font-medium rounded-full whitespace-nowrap shrink-0 cursor-pointer ${
            opacity === 0
              ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
              : 'bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] hover:text-white'
          }`}
        >
          {opacity === 0 ? 'Opaque' : 'Clear 0%'}
        </button>

        <button
          type="button"
          onClick={() => onSaveColor(color, opacity)}
          disabled={isCurrentSaved}
          title={isCurrentSaved ? 'Color already saved' : 'Save current color'}
          aria-label="Save color"
          className="m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 bg-[#A8C7FA] hover:bg-[#C2D8FC] disabled:opacity-40 disabled:pointer-events-none text-[#062E6F] text-[11px] font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          <span>Save</span>
        </button>
      </div>

      {/* Preset Palette */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-[#9CA4BA]">
          <span>Presets</span>
          <div className="flex items-center gap-1">
            {[25, 50, 75, 100].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => onChangeOpacity(pct)}
                className={`m3-motion px-2 py-0.5 rounded-full font-mono tabular-nums cursor-pointer ${
                  opacity === pct
                    ? 'bg-[#244075] text-[#D6E3FF]'
                    : 'text-[#9CA4BA] hover:text-white hover:bg-white/6'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {PRESET_COLORS.map((swatch) => {
            const active = color.toUpperCase() === swatch && opacity > 0;
            return (
              <button
                key={swatch}
                type="button"
                onClick={() => {
                  onChangeColor(swatch);
                  if (opacity === 0) onChangeOpacity(100);
                }}
                aria-label={`Select preset color ${swatch}`}
                style={{ backgroundColor: swatch }}
                className={`m3-motion h-6 rounded-full ring-1 cursor-pointer ${
                  active
                    ? 'ring-2 ring-[#A8C7FA] scale-105'
                    : 'ring-white/15 hover:ring-white/40'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Saved Colors */}
      <div className="pt-2.5 border-t border-white/8 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-[#9CA4BA]">
          <span>Saved Colors ({savedColors.length})</span>
        </div>

        {savedColors.length === 0 ? (
          <p className="text-[11px] text-[#7D859C] py-1">
            No saved colors yet. Click Save to keep colors across drawings.
          </p>
        ) : (
          <div className="grid grid-cols-6 gap-1.5 max-h-24 overflow-y-auto pr-0.5">
            {savedColors.map((saved) => {
              const active =
                color.toUpperCase() === saved.hex.toUpperCase() && opacity === saved.opacity;
              return (
                <div key={saved.id} className="relative group">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeColor(saved.hex);
                      onChangeOpacity(saved.opacity);
                    }}
                    title={`${saved.hex} · ${saved.opacity}%`}
                    aria-label={`Select saved color ${saved.hex} at ${saved.opacity}% opacity`}
                    className={`m3-motion relative w-full h-6 rounded-full ring-1 overflow-hidden cursor-pointer ${
                      active ? 'ring-2 ring-[#A8C7FA]' : 'ring-white/15 hover:ring-white/40'
                    }`}
                  >
                    <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                      <rect width="100%" height="100%" fill="url(#swatch-preview-chk)" />
                    </svg>
                    <span
                      style={{ backgroundColor: hexWithAlphaCss(saved.hex, saved.opacity) }}
                      className="absolute inset-0 block"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSavedColor(saved.id);
                    }}
                    aria-label={`Remove saved color ${saved.hex}`}
                    className={`absolute -top-1 -right-1 w-3.5 h-3.5 bg-[#11131A] ring-1 ring-white/25 rounded-full text-[9px] leading-none text-[#DAE2F9] hover:text-white items-center justify-center cursor-pointer ${
                      active ? 'flex' : 'hidden group-hover:flex'
                    }`}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
