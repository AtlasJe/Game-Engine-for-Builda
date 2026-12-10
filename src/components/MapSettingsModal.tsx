import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronRight,
  Code2,
  Crosshair,
  Hand,
  Map as MapIcon,
  Plus,
  Puzzle,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CustomComponentDefinition,
  ObjectComponentInstance,
  ObjectScript,
  ScriptTriggerType,
  UniversalAsset,
} from '../types/asset';
import type {
  GameMap,
  GameTeam,
  GameVariable,
  GameVariableTable,
  MapCameraMode,
} from '../types/project';
import { normalizeHex } from '../utils/color';
import { normalizeComponents } from '../utils/components';
import { resolvePlacementProps } from '../utils/objects';
import {
  createObjectScript,
  normalizeObjectScripts,
} from '../utils/scripts';
import { AddComponentModal } from './AddComponentModal';
import { ScriptEditorModal } from './ScriptEditorModal';
import { UnsavedChangesModal } from './UnsavedChangesModal';

interface MapSettingsModalProps {
  map: GameMap | null;
  canDelete: boolean;
  universalAssets?: UniversalAsset[];
  customComponents?: CustomComponentDefinition[];
  onSaveCustomComponent?: (def: CustomComponentDefinition) => void;
  variables?: GameVariable[];
  variableTables?: GameVariableTable[];
  teams?: GameTeam[];
  mapNames?: string[];
  uiElementNames?: string[];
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
      cameraConstrained: boolean;
      resetOnExit: boolean;
      mirrorMode: boolean;
      scripts: ObjectScript[];
      components: ObjectComponentInstance[];
    }
  ) => void;
  onDelete: (mapId: string) => void;
}

const CAMERA_ZOOM_PRESETS = [
  { label: '0.5×', value: 0.5 },
  { label: '1.0×', value: 1.0 },
  { label: '2.0×', value: 2.0 },
  { label: '4.0×', value: 4.0 },
  { label: '6.0×', value: 6.0 },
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

const MAP_TRIGGER_SHORTCUTS: { id: ScriptTriggerType; label: string }[] = [
  { id: 'on-map-create', label: 'On Map Create' },
  { id: 'on-player-enter', label: 'On Player Enter Map' },
  { id: 'on-player-exit', label: 'On Player Exit Map' },
  { id: 'on-tick', label: 'Every Frame' },
  { id: 'on-broadcast', label: 'On Receive Broadcast' },
];

export function MapSettingsModal({
  map,
  canDelete,
  universalAssets = [],
  customComponents = [],
  onSaveCustomComponent,
  variables = [],
  variableTables = [],
  teams = [],
  mapNames = [],
  uiElementNames = [],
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
  const [cameraConstrained, setCameraConstrained] = useState(true);
  const [resetOnExit, setResetOnExit] = useState(false);
  const [mirrorMode, setMirrorMode] = useState(false);
  const [scripts, setScripts] = useState<ObjectScript[]>([]);
  const [components, setComponents] = useState<ObjectComponentInstance[]>([]);
  const [openMapSection, setOpenMapSection] = useState(true);
  const [openCameraSection, setOpenCameraSection] = useState(true);
  const [openScriptsSection, setOpenScriptsSection] = useState(false);
  const [openComponentsSection, setOpenComponentsSection] = useState(false);
  const [scriptEditorOpen, setScriptEditorOpen] = useState(false);
  const [activeScriptId, setActiveScriptId] = useState<string | null>(null);
  const [isAddCompOpen, setIsAddCompOpen] = useState(false);
  const [error, setError] = useState('');
  const [baselineJson, setBaselineJson] = useState('');
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);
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
    setCameraConstrained(map.cameraConstrained !== false);
    setResetOnExit(Boolean(map.resetOnExit));
    setMirrorMode(Boolean(map.mirrorMode));
    const nextScripts = normalizeObjectScripts(map.scripts);
    const nextComponents = normalizeComponents(map.components);
    const nextCameraMode =
      map.cameraMode === 'static' || map.cameraMode === 'drag' || map.cameraMode === 'follow-main'
        ? map.cameraMode
        : 'follow-main';
    const nextZoom =
      typeof map.cameraZoom === 'number' && Number.isFinite(map.cameraZoom)
        ? Math.max(0.25, Math.min(8.0, map.cameraZoom))
        : 1.0;
    const nextFocusX =
      typeof map.cameraFocusX === 'number' && Number.isFinite(map.cameraFocusX)
        ? Math.round(map.cameraFocusX)
        : Math.round(bw / 2);
    const nextFocusY =
      typeof map.cameraFocusY === 'number' && Number.isFinite(map.cameraFocusY)
        ? Math.round(map.cameraFocusY)
        : Math.round(bh / 2);
    const nextAnchor = map.mainActorPlacementId ?? null;
    const nextConstrained = map.cameraConstrained !== false;
    const nextResetOnExit = Boolean(map.resetOnExit);
    const nextMirrorMode = Boolean(map.mirrorMode);

    setScripts(nextScripts);
    setComponents(nextComponents);
    setBaselineJson(
      JSON.stringify({
        name: map.name,
        isStart: map.isStart,
        backgroundColor: bg,
        cameraZoom: nextZoom,
        cameraMode: nextCameraMode,
        focusX: nextFocusX,
        focusY: nextFocusY,
        mainActorPlacementId: nextAnchor,
        cameraConstrained: nextConstrained,
        resetOnExit: nextResetOnExit,
        mirrorMode: nextMirrorMode,
        scripts: nextScripts,
        components: nextComponents,
      })
    );
    setShowUnsavedPrompt(false);
    setOpenMapSection(true);
    setOpenCameraSection(true);
    setOpenScriptsSection((map.scripts?.length ?? 0) > 0);
    setOpenComponentsSection((map.components?.length ?? 0) > 0);
    setScriptEditorOpen(false);
    setActiveScriptId(null);
    setIsAddCompOpen(false);
    setError('');
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [map]);

  const hasUnsavedChanges = useMemo(() => {
    if (!map || !baselineJson) return false;
    return (
      JSON.stringify({
        name,
        isStart,
        backgroundColor,
        cameraZoom,
        cameraMode,
        focusX,
        focusY,
        mainActorPlacementId,
        cameraConstrained,
        resetOnExit,
        mirrorMode,
        scripts,
        components,
      }) !== baselineJson
    );
  }, [
    map,
    baselineJson,
    name,
    isStart,
    backgroundColor,
    cameraZoom,
    cameraMode,
    focusX,
    focusY,
    mainActorPlacementId,
    cameraConstrained,
    resetOnExit,
    mirrorMode,
    scripts,
    components,
  ]);

  const handleAttemptClose = useCallback(() => {
    if (hasUnsavedChanges) setShowUnsavedPrompt(true);
    else onClose();
  }, [hasUnsavedChanges, onClose]);

  useEffect(() => {
    if (!map || scriptEditorOpen || isAddCompOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showUnsavedPrompt) setShowUnsavedPrompt(false);
        else handleAttemptClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [map, scriptEditorOpen, isAddCompOpen, showUnsavedPrompt, handleAttemptClose]);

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

  const openQuickMapTrigger = (trigger: ScriptTriggerType) => {
    const existing = scripts.find((s) => s.events.some((ev) => ev.trigger === trigger));
    if (existing) {
      setActiveScriptId(existing.id);
      setScriptEditorOpen(true);
      return;
    }
    const label =
      MAP_TRIGGER_SHORTCUTS.find((t) => t.id === trigger)?.label ?? 'Map Script';
    const created = createObjectScript(label, true, trigger);
    setScripts((prev) => [...prev, created]);
    setActiveScriptId(created.id);
    setScriptEditorOpen(true);
  };

  const commitMapSettings = (): boolean => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Map name is required.');
      setOpenMapSection(true);
      inputRef.current?.focus();
      return false;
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
      cameraConstrained,
      resetOnExit,
      mirrorMode,
      scripts: normalizeObjectScripts(scripts),
      components: normalizeComponents(components),
    });
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    commitMapSettings();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleAttemptClose();
      }}
    >
      <div className="w-full max-w-md bg-[#171A23] ring-1 ring-white/10 rounded-[28px] overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
        {/* Centered Header matching Builda Map Settings */}
        <div className="relative flex items-center justify-center px-5 py-4 bg-[#171A23] border-b border-white/6 shrink-0">
          <h2 id="map-settings-title" className="font-display text-sm font-semibold text-white tracking-tight">
            Map Settings{hasUnsavedChanges ? ' *' : ''}
          </h2>
          <button
            type="button"
            onClick={handleAttemptClose}
            aria-label="Close dialog"
            className="m3-motion m3-press absolute right-3.5 w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto">
          {/* Map Accordion Card */}
          <div className="bg-[#1E222E] ring-1 ring-white/8 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenMapSection((v) => !v)}
              className="m3-motion w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/4 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-display text-xs font-semibold text-[#A8C7FA]">
                {openMapSection ? (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                )}
                <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Map</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#9CA4BA]">
                {map.gridCols}×{map.gridRows}
              </span>
            </button>

            {openMapSection && (
              <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-white/6">
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="edit-map-name" className="text-xs text-[#C4C9D6] shrink-0">
                    Map Name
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
                    className="w-52 max-w-[62%] h-9 px-3 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white text-center placeholder:text-[#747B90] focus:outline-none focus:border-[#A8C7FA]"
                  />
                </div>
                {error && (
                  <p className="text-xs text-[#FFB4AB] text-right" role="alert">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-[#C4C9D6] shrink-0">BG Color</span>
                  <div className="flex items-center gap-1.5 w-52 max-w-[62%]">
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
                      className="flex-1 min-w-0 h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl font-mono text-xs text-white text-center focus:outline-none focus:border-[#A8C7FA]"
                    />
                    <input
                      type="color"
                      value={normalizeHex(backgroundColor) ?? '#0A0B0D'}
                      onChange={(e) => {
                        const val = e.target.value.toUpperCase();
                        setBackgroundColor(val);
                        setBgHexInput(val);
                      }}
                      aria-label="Custom background color"
                      className="w-8 h-8 bg-transparent border border-white/15 rounded-xl cursor-pointer shrink-0 overflow-hidden"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="grid grid-cols-6 gap-1.5 flex-1">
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
                          className={`m3-motion m3-press h-6 rounded-full cursor-pointer ${
                            active
                              ? 'ring-2 ring-[#A8C7FA] ring-offset-2 ring-offset-[#1E222E]'
                              : 'ring-1 ring-white/15 hover:scale-105'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBackgroundColor('#0A0B0D');
                      setBgHexInput('#0A0B0D');
                    }}
                    className="m3-motion m3-press h-7 px-2.5 text-[11px] font-medium text-[#DAE2F9] hover:text-white bg-[#262B3A] hover:bg-[#303749] rounded-full cursor-pointer shrink-0"
                  >
                    Reset
                  </button>
                </div>

                <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer select-none">
                  <span className="text-xs text-[#C4C9D6]">Set as Start Map</span>
                  <input
                    type="checkbox"
                    checked={isStart}
                    disabled={map.isStart}
                    onChange={(e) => setIsStart(e.target.checked)}
                    className="w-4 h-4 accent-[#A8C7FA] cursor-pointer disabled:opacity-60"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                  <span className="text-xs text-[#C4C9D6]">Reset Map on Exit</span>
                  <input
                    type="checkbox"
                    checked={resetOnExit}
                    onChange={(e) => setResetOnExit(e.target.checked)}
                    className="w-4 h-4 accent-[#A8C7FA] cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                  <span className="text-xs text-[#C4C9D6]">Mirror Mode</span>
                  <input
                    type="checkbox"
                    checked={mirrorMode}
                    onChange={(e) => setMirrorMode(e.target.checked)}
                    className="w-4 h-4 accent-[#A8C7FA] cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Camera Accordion Card */}
          <div className="bg-[#1E222E] ring-1 ring-white/8 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenCameraSection((v) => !v)}
              className="m3-motion w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/4 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-display text-xs font-semibold text-[#A8C7FA]">
                {openCameraSection ? (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                )}
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Camera</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#86EFAC]">
                {cameraZoom.toFixed(2)}×
              </span>
            </button>

            {openCameraSection && (
              <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-white/6">
                <div className="grid grid-cols-3 gap-1 bg-[#11131A] ring-1 ring-white/8 rounded-full p-1">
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
                        className={`m3-motion flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-semibold rounded-full cursor-pointer ${
                          active
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'text-[#9CA4BA] hover:text-white'
                        }`}
                      >
                        <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {cameraMode === 'follow-main' && (
                  <div className="p-2.5 bg-[#151822] ring-1 ring-white/6 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#9CA4BA]">Main Actor Anchor</span>
                      {anchoredObjectInfo ? (
                        <span className="text-[#FDE68A] font-medium truncate">
                          ★ {anchoredObjectInfo.name} · {anchoredObjectInfo.type}
                        </span>
                      ) : (
                        <span className="text-[#9CA4BA]">None (Player fallback)</span>
                      )}
                    </div>
                    {anchoredObjectInfo && (
                      <button
                        type="button"
                        onClick={() => setMainActorPlacementId(null)}
                        className="text-[11px] text-[#FFB4AB] hover:underline cursor-pointer"
                      >
                        Unlink Main Actor anchor
                      </button>
                    )}
                    <p className="text-[10px] text-[#9CA4BA] leading-relaxed">
                      Max 1 Main Actor anchor per map. Multiple Player-controlled characters remain allowed.
                    </p>
                  </div>
                )}

                {cameraMode === 'static' && (
                  <div className="p-2.5 bg-[#151822] ring-1 ring-white/6 rounded-xl space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#9CA4BA]">Center Position (px)</span>
                      <button
                        type="button"
                        onClick={() => {
                          setFocusX(Math.round(boardWidth / 2));
                          setFocusY(Math.round(boardHeight / 2));
                        }}
                        className="text-[11px] font-medium text-[#A8C7FA] hover:underline cursor-pointer"
                      >
                        Center on Map
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex items-center gap-2 text-[11px] text-[#9CA4BA]">
                        <span>X</span>
                        <input
                          type="number"
                          min={0}
                          max={boardWidth}
                          value={focusX}
                          onChange={(e) => setFocusX(Number(e.target.value) || 0)}
                          className="w-full h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#A8C7FA]"
                        />
                      </label>
                      <label className="flex items-center gap-2 text-[11px] text-[#9CA4BA]">
                        <span>Y</span>
                        <input
                          type="number"
                          min={0}
                          max={boardHeight}
                          value={focusY}
                          onChange={(e) => setFocusY(Number(e.target.value) || 0)}
                          className="w-full h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono tabular-nums text-white focus:outline-none focus:border-[#A8C7FA]"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {cameraMode === 'drag' && (
                  <p className="text-[11px] text-[#9CA4BA] leading-relaxed p-2.5 bg-[#151822] ring-1 ring-white/6 rounded-xl">
                    Players can slide or drag across the screen to pan the camera around the map.
                  </p>
                )}

                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="camera-zoom-range" className="text-xs text-[#C4C9D6]">
                      Camera Zoom
                    </label>
                    <span className="text-xs font-mono font-semibold tabular-nums text-[#86EFAC]">
                      {cameraZoom.toFixed(2)}×
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[#9CA4BA] font-mono tabular-nums">0.25×</span>
                    <input
                      id="camera-zoom-range"
                      type="range"
                      min="0.25"
                      max="8.0"
                      step="0.05"
                      value={cameraZoom}
                      onChange={(e) => setCameraZoom(parseFloat(e.target.value))}
                      className="m3-slider flex-1"
                    />
                    <span className="text-[10px] text-[#9CA4BA] font-mono tabular-nums">8.0×</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {CAMERA_ZOOM_PRESETS.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setCameraZoom(p.value)}
                        className={`m3-motion py-1 text-[10px] font-medium rounded-full cursor-pointer ${
                          Math.abs(cameraZoom - p.value) < 0.04
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'bg-[#151822] text-[#9CA4BA] hover:text-white hover:bg-[#262B3A]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer select-none">
                  <span className="text-xs text-[#C4C9D6]">Constrained Camera</span>
                  <input
                    type="checkbox"
                    checked={cameraConstrained}
                    onChange={(e) => setCameraConstrained(e.target.checked)}
                    className="w-4 h-4 accent-[#A8C7FA] cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Map Scripts Accordion Card */}
          <div className="bg-[#1E222E] ring-1 ring-white/8 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenScriptsSection((v) => !v)}
              className="m3-motion w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/4 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-display text-xs font-semibold text-[#A8C7FA]">
                {openScriptsSection ? (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                )}
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Map Scripts</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#9CA4BA]">
                {scripts.length}
              </span>
            </button>

            {openScriptsSection && (
              <div className="px-3.5 pb-3.5 pt-2 space-y-2.5 border-t border-white/6">
                <div className="grid grid-cols-2 gap-1.5">
                  {MAP_TRIGGER_SHORTCUTS.map((trig) => (
                    <button
                      key={trig.id}
                      type="button"
                      onClick={() => openQuickMapTrigger(trig.id)}
                      className="m3-motion m3-press h-8 px-2.5 rounded-xl bg-[#11131A] hover:bg-[#262B3A] ring-1 ring-white/8 text-[11px] text-[#DAE2F9] flex items-center justify-between gap-1.5 cursor-pointer"
                    >
                      <span className="truncate">{trig.label}</span>
                      <Plus className="w-3.5 h-3.5 text-[#86EFAC] shrink-0" />
                    </button>
                  ))}
                </div>

                {scripts.length > 0 && (
                  <div className="space-y-1.5">
                    {scripts.map((scr) => (
                      <div
                        key={scr.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#151822] ring-1 ring-white/6"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveScriptId(scr.id);
                            setScriptEditorOpen(true);
                          }}
                          className="flex-1 min-w-0 text-left text-xs font-medium text-[#E4E6F0] hover:text-white truncate cursor-pointer"
                        >
                          {scr.name}
                        </button>
                        <span className="text-[10px] font-mono tabular-nums text-[#9CA4BA] shrink-0">
                          {scr.events.length} ev
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setScripts((prev) => prev.filter((item) => item.id !== scr.id))
                          }
                          aria-label={`Delete script ${scr.name}`}
                          className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const created = createObjectScript(
                      `Map Script ${scripts.length + 1}`,
                      true,
                      'on-map-create'
                    );
                    setScripts((prev) => [...prev, created]);
                    setActiveScriptId(created.id);
                    setScriptEditorOpen(true);
                  }}
                  className="m3-motion m3-press w-full h-8 rounded-full bg-[#244075] hover:bg-[#2F5294] text-[#D6E3FF] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Open Script Editor</span>
                </button>
              </div>
            )}
          </div>

          {/* Map Components Accordion Card */}
          <div className="bg-[#1E222E] ring-1 ring-white/8 rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenComponentsSection((v) => !v)}
              className="m3-motion w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-white/4 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-display text-xs font-semibold text-[#A8C7FA]">
                {openComponentsSection ? (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                )}
                <Puzzle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Map Components</span>
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#9CA4BA]">
                {components.length}
              </span>
            </button>

            {openComponentsSection && (
              <div className="px-3.5 pb-3.5 pt-2 space-y-2 border-t border-white/6">
                {components.length === 0 ? (
                  <p className="text-[11px] text-[#9CA4BA]">
                    No components attached to this map yet.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {components.map((comp) => (
                      <div
                        key={comp.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#151822] ring-1 ring-white/6"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-white truncate">
                            {comp.name}
                          </div>
                          <div className="text-[10px] text-[#9CA4BA]">{comp.type}</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={comp.enabled}
                          onChange={(e) =>
                            setComponents((prev) =>
                              prev.map((c) =>
                                c.id === comp.id ? { ...c, enabled: e.target.checked } : c
                              )
                            )
                          }
                          aria-label={`Enable ${comp.name}`}
                          className="w-4 h-4 accent-[#A8C7FA] cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setComponents((prev) => prev.filter((c) => c.id !== comp.id))
                          }
                          aria-label={`Remove ${comp.name}`}
                          className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setIsAddCompOpen(true)}
                  className="m3-motion m3-press w-full h-8 rounded-full bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#A8C7FA]" />
                  <span>Add Component</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            {canDelete ? (
              <button
                type="button"
                onClick={() => onDelete(map.id)}
                className="m3-motion m3-press inline-flex items-center gap-1.5 h-10 px-4 text-xs font-medium text-[#FFDAD6] bg-[#5C1E24] hover:bg-[#70262D] rounded-full cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Delete</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 flex-1 justify-end">
              <button
                type="button"
                onClick={onClose}
                className="m3-motion m3-press h-10 px-4 text-xs font-medium text-[#DAE2F9] hover:text-white bg-[#262B3A] hover:bg-[#303749] rounded-full cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="m3-motion m3-press h-10 px-6 text-xs font-semibold text-[#062E6F] bg-[#A8C7FA] hover:bg-[#C2D8FC] rounded-full cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </form>
      </div>

      <ScriptEditorModal
        isOpen={scriptEditorOpen}
        ownerLabel={`Map: ${name || map.name}`}
        ownerContext="map"
        scripts={scripts}
        initialScriptId={activeScriptId}
        variables={variables}
        variableTables={variableTables}
        teams={teams}
        universalAssets={universalAssets}
        mapNames={mapNames}
        uiElementNames={uiElementNames}
        onChangeScripts={setScripts}
        onClose={() => setScriptEditorOpen(false)}
      />

      <AddComponentModal
        isOpen={isAddCompOpen}
        existingComponents={components}
        customDefinitions={customComponents}
        onAddComponent={(instance) => setComponents((prev) => [...prev, instance])}
        onSaveCustomDefinition={onSaveCustomComponent}
        onClose={() => setIsAddCompOpen(false)}
      />

      <UnsavedChangesModal
        isOpen={showUnsavedPrompt}
        targetLabel={`settings for "${name || map.name}"`}
        saveLabel="Save & close"
        discardLabel="Exit without saving"
        onSaveAndExit={() => {
          if (commitMapSettings()) {
            setShowUnsavedPrompt(false);
          } else {
            setShowUnsavedPrompt(false);
          }
        }}
        onDiscard={() => {
          setShowUnsavedPrompt(false);
          onClose();
        }}
        onCancel={() => setShowUnsavedPrompt(false)}
      />
    </div>
  );
}
