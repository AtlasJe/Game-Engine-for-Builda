import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Database,
  FolderOpen,
  Grid3X3,
  LocateFixed,
  Lock,
  Mail,
  Play,
  Plus,
  Settings,
} from 'lucide-react';
import type { CustomComponentDefinition, UniversalAsset } from '../types/asset';
import type {
  GameMap,
  GameProject,
  GameTeam,
  GameUiLayout,
  GameVariable,
  GameVariableGroup,
  GameVariableTable,
} from '../types/project';
import { createProjectBackup } from '../utils/projectBackups';
import { BackupsModal } from './BackupsModal';
import { FeedbackModal } from './FeedbackModal';
import { GameRunModal } from './GameRunModal';
import { GameUiEditorModal } from './GameUiEditorModal';
import { MapGridCanvas } from './MapGridCanvas';
import { MapSettingsModal } from './MapSettingsModal';
import { NewMapModal } from './NewMapModal';
import { VariablesModal } from './VariablesModal';

interface ProjectViewportProps {
  project: GameProject;
  universalAssets: UniversalAsset[];
  onBack: () => void;
  onOpenAssets: () => void;
  onOpenProjectSettings: () => void;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onDeleteAsset: (assetId: string) => Promise<void> | void;
  onSaveCustomComponent?: (def: CustomComponentDefinition) => void;
  onUpdateVariables: (
    variables: GameVariable[],
    variableTables: GameVariableTable[],
    variableGroups: GameVariableGroup[]
  ) => void;
  onUpdateUiLayouts?: (uiLayouts: GameUiLayout[], activeUiLayoutId: string) => void;
  onUpdateTeams?: (teams: GameTeam[]) => void;
  onAddMap: (name: string, x: number, y: number, gridCols: number, gridRows: number) => void;
  onMoveMap: (mapId: string, x: number, y: number) => void;
  onUpdateMap: (
    mapId: string,
    updates: {
      name: string;
      isStart: boolean;
      backgroundColor?: string;
      cameraZoom?: number;
      cameraMode?: GameMap['cameraMode'];
      cameraFocusX?: number;
      cameraFocusY?: number;
      mainActorPlacementId?: string | null;
      cameraConstrained?: boolean;
      resetOnExit?: boolean;
      mirrorMode?: boolean;
      scripts?: GameMap['scripts'];
      components?: GameMap['components'];
    }
  ) => void;
  onUpdateMapData: (
    mapId: string,
    updates: Partial<
      Pick<
        GameMap,
        | 'backgroundColor'
        | 'gridSize'
        | 'gridCols'
        | 'gridRows'
        | 'cameraZoom'
        | 'cameraMode'
        | 'cameraFocusX'
        | 'cameraFocusY'
        | 'mainActorPlacementId'
        | 'cameraConstrained'
        | 'resetOnExit'
        | 'mirrorMode'
        | 'scripts'
        | 'components'
        | 'layers'
        | 'placements'
      >
    >
  ) => void;
  onDeleteMap: (mapId: string) => void;
  onRestoreBackup?: (
    restoredProject: GameProject,
    restoredAssets: UniversalAsset[]
  ) => Promise<void> | void;
}

interface MapDragState {
  mapId: string;
  startClientX: number;
  startClientY: number;
  initialX: number;
  initialY: number;
  currentX: number;
  currentY: number;
  hasDragged: boolean;
}

interface PanDragState {
  startClientX: number;
  startClientY: number;
  initialPanX: number;
  initialPanY: number;
}

export function ProjectViewport({
  project,
  universalAssets,
  onBack,
  onOpenAssets,
  onOpenProjectSettings,
  onSaveAsset,
  onDeleteAsset,
  onSaveCustomComponent,
  onUpdateVariables,
  onUpdateUiLayouts,
  onUpdateTeams,
  onAddMap,
  onMoveMap,
  onUpdateMap,
  onUpdateMapData,
  onDeleteMap,
  onRestoreBackup,
}: ProjectViewportProps) {
  const [openedMapId, setOpenedMapId] = useState<string | null>(null);
  const [runModalMapId, setRunModalMapId] = useState<string | null>(null);

  const mapNames = useMemo(
    () => project.maps.map((m) => m.name.trim()).filter(Boolean),
    [project.maps]
  );

  const uiElementNames = useMemo(
    () =>
      Array.from(
        new Set(
          (project.uiLayouts ?? []).flatMap((l) =>
            l.elements.map((el) => el.name.trim()).filter(Boolean)
          )
        )
      ),
    [project.uiLayouts]
  );
  const [isVariablesOpen, setIsVariablesOpen] = useState(false);
  const [isUiEditorOpen, setIsUiEditorOpen] = useState(false);
  const [isNewMapOpen, setIsNewMapOpen] = useState(false);
  const [isBackupsOpen, setIsBackupsOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [editingMap, setEditingMap] = useState<GameMap | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [mapDrag, setMapDrag] = useState<MapDragState | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const viewportRef = useRef<HTMLElement>(null);
  const mapDragRef = useRef<MapDragState | null>(null);
  const panDragRef = useRef<PanDragState | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    anchorWorldX: number;
    anchorWorldY: number;
  } | null>(null);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  panRef.current = pan;
  zoomRef.current = zoom;

  const openedMap = project.maps.find((m) => m.id === openedMapId) ?? null;

  useEffect(() => {
    if (
      openedMap ||
      runModalMapId ||
      isVariablesOpen ||
      isUiEditorOpen ||
      isNewMapOpen ||
      editingMap
    ) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onBack();
        return;
      }
      const step = e.shiftKey ? 80 : 32;
      if (e.key === 'ArrowLeft') setPan((p) => ({ ...p, x: p.x + step }));
      else if (e.key === 'ArrowRight') setPan((p) => ({ ...p, x: p.x - step }));
      else if (e.key === 'ArrowUp') setPan((p) => ({ ...p, y: p.y + step }));
      else if (e.key === 'ArrowDown') setPan((p) => ({ ...p, y: p.y - step }));
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openedMap, runModalMapId, isVariablesOpen, isUiEditorOpen, isNewMapOpen, editingMap, onBack]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || openedMap) return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const currentZoom = zoomRef.current;
      const currentPan = panRef.current;

      if (e.ctrlKey || e.metaKey || (e.deltaX === 0 && Math.abs(e.deltaY) > 0 && !e.shiftKey)) {
        const intensity = e.ctrlKey || e.metaKey ? 0.01 : 0.002;
        const factor = Math.exp(-e.deltaY * intensity);
        const nextZoom = Math.max(0.4, Math.min(2.5, Number((currentZoom * factor).toFixed(3))));
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const wx = (mx - currentPan.x) / currentZoom;
        const wy = (my - currentPan.y) / currentZoom;
        setZoom(nextZoom);
        setPan({
          x: Math.round(mx - wx * nextZoom),
          y: Math.round(my - wy * nextZoom),
        });
      } else {
        setPan({
          x: Math.round(currentPan.x - e.deltaX),
          y: Math.round(currentPan.y - e.deltaY),
        });
      }
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, [openedMap]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (activePointersRef.current.size >= 2 && pinchRef.current) {
        const pts = Array.from(activePointersRef.current.values());
        const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const rect = viewportRef.current?.getBoundingClientRect();
        if (rect) {
          const nextZoom = Math.max(
            0.4,
            Math.min(
              2.5,
              Number((pinchRef.current.startZoom * (dist / pinchRef.current.startDist)).toFixed(3))
            )
          );
          setZoom(nextZoom);
          setPan({
            x: Math.round(midX - rect.left - pinchRef.current.anchorWorldX * nextZoom),
            y: Math.round(midY - rect.top - pinchRef.current.anchorWorldY * nextZoom),
          });
        }
        return;
      }

      if (mapDragRef.current) {
        const drag = mapDragRef.current;
        const dx = (e.clientX - drag.startClientX) / zoomRef.current;
        const dy = (e.clientY - drag.startClientY) / zoomRef.current;
        const hasDragged =
          drag.hasDragged || Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 5;
        const next: MapDragState = {
          ...drag,
          currentX: Math.round(drag.initialX + dx),
          currentY: Math.round(drag.initialY + dy),
          hasDragged,
        };
        mapDragRef.current = next;
        setMapDrag(next);
        return;
      }

      if (panDragRef.current) {
        const p = panDragRef.current;
        const dx = e.clientX - p.startClientX;
        const dy = e.clientY - p.startClientY;
        setPan({
          x: Math.round(p.initialPanX + dx),
          y: Math.round(p.initialPanY + dy),
        });
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null;
      }

      if (mapDragRef.current) {
        const drag = mapDragRef.current;
        mapDragRef.current = null;
        setMapDrag(null);
        if (drag.hasDragged) {
          onMoveMap(drag.mapId, drag.currentX, drag.currentY);
        } else {
          setOpenedMapId(drag.mapId);
        }
      }

      if (panDragRef.current) {
        panDragRef.current = null;
        setIsPanning(false);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [onMoveMap]);

  if (openedMap) {
    return (
      <>
        <MapGridCanvas
          projectName={project.name}
          textureFilter={project.textureFilter}
          map={openedMap}
          universalAssets={universalAssets}
          customComponents={project.customComponents ?? []}
          onSaveCustomComponent={onSaveCustomComponent}
          variables={project.variables ?? []}
          variableTables={project.variableTables ?? []}
          teams={project.teams ?? []}
          mapNames={mapNames}
          uiElementNames={uiElementNames}
          onUpdateTeams={onUpdateTeams}
          onBack={() => setOpenedMapId(null)}
          onOpenAssets={onOpenAssets}
          onOpenVariables={() => setIsVariablesOpen(true)}
          onOpenUiEditor={() => setIsUiEditorOpen(true)}
          onOpenProjectSettings={onOpenProjectSettings}
          onRunMap={() => setRunModalMapId(openedMap.id)}
          onSaveAsset={onSaveAsset}
          onDeleteAsset={onDeleteAsset}
          onUpdateMapData={(mapId, updates) => {
            onUpdateMapData(mapId, updates);
            const nextProj: GameProject = {
              ...project,
              maps: project.maps.map((m) => (m.id === mapId ? { ...m, ...updates } : m)),
            };
            void createProjectBackup(nextProj, universalAssets, {
              kind: 'auto',
              label: `Map saved (${openedMap.name})`,
              throttleMs: 90_000,
            });
          }}
        />

        <GameRunModal
          isOpen={runModalMapId !== null}
          project={project}
          initialMapId={runModalMapId ?? openedMap.id}
          universalAssets={universalAssets}
          onClose={() => setRunModalMapId(null)}
        />

        <VariablesModal
          isOpen={isVariablesOpen}
          project={project}
          universalAssets={universalAssets}
          onClose={() => setIsVariablesOpen(false)}
          onSave={(variables, variableTables, variableGroups) => {
            onUpdateVariables(variables, variableTables, variableGroups);
            void createProjectBackup(
              { ...project, variables, variableTables, variableGroups },
              universalAssets,
              {
                kind: 'auto',
                label: 'Variables saved',
                throttleMs: 90_000,
              }
            );
            setIsVariablesOpen(false);
          }}
        />

        <GameUiEditorModal
          isOpen={isUiEditorOpen}
          uiLayouts={project.uiLayouts}
          activeUiLayoutId={project.activeUiLayoutId}
          allAssets={universalAssets}
          textureFilter={project.textureFilter}
          projectOrientation={project.orientation}
          variables={project.variables ?? []}
          variableTables={project.variableTables ?? []}
          mapNames={mapNames}
          onSaveAsset={onSaveAsset}
          onClose={() => setIsUiEditorOpen(false)}
          onApply={(nextLayouts, nextActiveId) => {
            onUpdateUiLayouts?.(nextLayouts, nextActiveId);
            void createProjectBackup(
              { ...project, uiLayouts: nextLayouts, activeUiLayoutId: nextActiveId },
              universalAssets,
              {
                kind: 'auto',
                label: 'UI layout saved',
                throttleMs: 90_000,
              }
            );
            setIsUiEditorOpen(false);
          }}
        />
      </>
    );
  }

  const startMap = project.maps.find((m) => m.isStart) ?? project.maps[0] ?? null;

  const handleWorkspacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = viewportRef.current?.getBoundingClientRect();
      if (rect) {
        pinchRef.current = {
          startDist: dist,
          startZoom: zoom,
          anchorWorldX: (midX - rect.left - pan.x) / zoom,
          anchorWorldY: (midY - rect.top - pan.y) / zoom,
        };
      }
      panDragRef.current = null;
      mapDragRef.current = null;
      setMapDrag(null);
      setIsPanning(false);
      return;
    }

    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      panDragRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        initialPanX: pan.x,
        initialPanY: pan.y,
      };
      setIsPanning(true);
      return;
    }

    if (e.button !== 0) return;
    if (e.target !== e.currentTarget) return;
    panDragRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialPanX: pan.x,
      initialPanY: pan.y,
    };
    setIsPanning(true);
  };

  const handleMapPointerDown = (e: React.PointerEvent<HTMLDivElement>, map: GameMap) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const startX = map.x ?? 48;
    const startY = map.y ?? 48;
    const initial: MapDragState = {
      mapId: map.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialX: startX,
      initialY: startY,
      currentX: startX,
      currentY: startY,
      hasDragged: false,
    };
    mapDragRef.current = initial;
    setMapDrag(initial);
  };

  const handleCreateMapAtVisibleArea = (
    name: string,
    gridCols: number,
    gridRows: number
  ) => {
    const offsetIndex = project.maps.length;
    const x = Math.round((72 - pan.x) / zoom + (offsetIndex % 3) * 32);
    const y = Math.round((88 - pan.y) / zoom + offsetIndex * 40);
    onAddMap(name, x, y, gridCols, gridRows);
    setIsNewMapOpen(false);
  };

  return (
    <div
      className="relative h-screen w-full overflow-hidden bg-[#0B0D12] text-[#E4E6F0] select-none"
      aria-label={`Workspace for ${project.name}`}
    >
      {/* Full-Bleed Spatial World Map Canvas */}
      <main
        ref={viewportRef}
        onPointerDown={handleWorkspacePointerDown}
        onContextMenu={(e) => e.preventDefault()}
        className={`absolute inset-0 bg-[#0D1017] touch-none select-none ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
          <defs>
            <pattern
              id="workspace-grid"
              width={32 * zoom}
              height={32 * zoom}
              patternUnits="userSpaceOnUse"
              x={pan.x}
              y={pan.y}
            >
              <path
                d={`M ${32 * zoom} 0 L 0 0 0 ${32 * zoom}`}
                fill="none"
                stroke="rgba(168,199,250,0.055)"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#workspace-grid)" />
        </svg>

        <div
          className="absolute inset-0 pointer-events-none origin-top-left"
          style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}
        >
          {project.maps.map((map) => {
            const isDraggingThis = mapDrag?.mapId === map.id;
            const posX = isDraggingThis ? mapDrag.currentX : map.x;
            const posY = isDraggingThis ? mapDrag.currentY : map.y;

            return (
              <div
                key={map.id}
                role="button"
                tabIndex={0}
                onPointerDown={(e) => handleMapPointerDown(e, map)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setOpenedMapId(map.id);
                  }
                }}
                style={{ transform: `translate3d(${posX}px, ${posY}px, 0)` }}
                className={`m3-motion pointer-events-auto absolute top-0 left-0 w-48 sm:w-52 bg-[#1E222E] hover:bg-[#252A38] rounded-[22px] p-3.5 flex flex-col justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA] ${
                  isDraggingThis && mapDrag.hasDragged
                    ? 'ring-2 ring-[#A8C7FA] z-30 cursor-grabbing shadow-2xl'
                    : map.isStart
                    ? 'ring-2 ring-[#A8C7FA]/55 z-10 cursor-grab shadow-xl'
                    : 'ring-1 ring-white/10 z-10 cursor-grab shadow-lg'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#9CA4BA]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      style={{ backgroundColor: map.backgroundColor || '#0A0B0D' }}
                      className="w-2.5 h-2.5 rounded-full ring-1 ring-white/25 shrink-0"
                      aria-hidden="true"
                    />
                    <Grid3X3 className="w-3 h-3" aria-hidden="true" />
                    <span>Map</span>
                  </span>
                  <span className="font-mono tabular-nums text-[10px]">
                    {map.gridCols}×{map.gridRows}
                  </span>
                </div>

                <div className="py-1 font-display text-sm font-semibold text-white text-center truncate">
                  {map.name}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/8">
                  {map.isStart ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#244075] text-[#D6E3FF] text-[10px] font-semibold">
                      Start Map
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#9CA4BA]">Tap to edit</span>
                  )}

                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingMap(map);
                    }}
                    aria-label={`Settings for map ${map.name}`}
                    title="Map Settings"
                    className="m3-motion w-7 h-7 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#303749] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
                  >
                    <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {/* Floating Top-Left: Circular Back + Project Title + Reset View */}
      <div className="absolute top-3.5 left-3.5 z-20 flex items-center gap-2 pointer-events-none">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to projects"
          title="Back to projects"
          className="m3-motion m3-press pointer-events-auto w-10 h-10 flex items-center justify-center rounded-full bg-[#171A23]/90 backdrop-blur-md hover:bg-[#232836] ring-1 ring-white/10 text-[#DAE2F9] hover:text-white shadow-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="pointer-events-auto h-10 px-4 rounded-full bg-[#171A23]/88 backdrop-blur-md ring-1 ring-white/10 flex items-center gap-2.5 shadow-lg max-w-[56vw]">
          <span className="font-display text-xs sm:text-sm font-semibold text-white truncate">
            {project.name}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#9CA4BA] shrink-0">
            {project.maps.length} {project.maps.length === 1 ? 'map' : 'maps'}
          </span>
        </div>

        {(pan.x !== 0 || pan.y !== 0 || Math.abs(zoom - 1) > 0.01) && (
          <button
            type="button"
            onClick={() => {
              setPan({ x: 0, y: 0 });
              setZoom(1);
            }}
            className="m3-motion m3-press pointer-events-auto inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-[#244075]/95 hover:bg-[#2D4F91] text-[11px] font-semibold text-[#D6E3FF] shadow-lg cursor-pointer"
          >
            <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="tabular-nums">{Math.round(zoom * 100)}%</span>
          </button>
        )}
      </div>

      {/* Floating Right-Edge Vertical Tool Rail (Settings + Run) */}
      <div className="absolute top-4 right-3.5 z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={onOpenProjectSettings}
          className="m3-motion m3-press flex flex-col items-center justify-center gap-1 w-15 h-14 rounded-2xl bg-[#171A23]/92 backdrop-blur-md hover:bg-[#232836] ring-1 ring-white/10 text-[#DAE2F9] hover:text-white shadow-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
        >
          <Settings className="w-4 h-4" aria-hidden="true" />
          <span className="text-[10px] font-medium">Settings</span>
        </button>

        {startMap && (
          <button
            type="button"
            onClick={() => setRunModalMapId(startMap.id)}
            className="m3-motion m3-press flex flex-col items-center justify-center gap-1 w-15 h-14 rounded-2xl bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] shadow-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span className="text-[10px] font-semibold">Run</span>
          </button>
        )}
      </div>

      {/* Floating Bottom-Left Action Stack / Pills */}
      <div className="absolute bottom-4 left-3.5 z-20 flex flex-wrap items-center gap-2 max-w-[calc(100vw-9.5rem)]">
        <button
          type="button"
          disabled
          title="Publishing is temporarily locked"
          className="inline-flex items-center gap-2 h-10 px-4 rounded-2xl bg-[#171A23]/85 ring-1 ring-white/6 text-[#6F7790] text-xs font-medium whitespace-nowrap shrink-0 opacity-65 cursor-not-allowed"
        >
          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Publish</span>
        </button>

        <button
          type="button"
          onClick={() => setIsBackupsOpen(true)}
          className="m3-motion m3-press inline-flex items-center gap-2 h-10 px-4 rounded-2xl bg-[#1E222E]/92 backdrop-blur-md hover:bg-[#262B3A] ring-1 ring-white/10 text-[#DAE2F9] hover:text-white text-xs font-medium shadow-lg whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
        >
          <Archive className="w-3.5 h-3.5 shrink-0 text-[#A8C7FA]" aria-hidden="true" />
          <span>Backups</span>
        </button>

        <button
          type="button"
          onClick={onOpenAssets}
          className="m3-motion m3-press inline-flex items-center gap-2 h-10 px-4 rounded-2xl bg-[#1E222E]/92 backdrop-blur-md hover:bg-[#262B3A] ring-1 ring-white/10 text-[#DAE2F9] hover:text-white text-xs font-medium shadow-lg whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
        >
          <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#A8C7FA]" aria-hidden="true" />
          <span>Assets</span>
        </button>

        <button
          type="button"
          onClick={() => setIsVariablesOpen(true)}
          className="m3-motion m3-press inline-flex items-center gap-2 h-10 px-4 rounded-2xl bg-[#1E222E]/92 backdrop-blur-md hover:bg-[#262B3A] ring-1 ring-white/10 text-[#DAE2F9] hover:text-white text-xs font-medium shadow-lg whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
        >
          <Database className="w-3.5 h-3.5 shrink-0 text-[#A8C7FA]" aria-hidden="true" />
          <span>Variables</span>
        </button>

        <button
          type="button"
          onClick={() => setIsFeedbackOpen(true)}
          title="Send bugs, suggestions, or missing features to atlas.yt.je@gmail.com"
          className="m3-motion m3-press inline-flex items-center gap-2 h-10 px-4 rounded-2xl bg-[#1E222E]/92 backdrop-blur-md hover:bg-[#262B3A] ring-1 ring-white/10 text-[#DAE2F9] hover:text-white text-xs font-medium shadow-lg whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
        >
          <Mail className="w-3.5 h-3.5 shrink-0 text-[#A8C7FA]" aria-hidden="true" />
          <span>Feedback</span>
        </button>
      </div>

      {/* Floating Bottom-Right Primary CTA: New Map */}
      <div className="absolute bottom-4 right-3.5 z-20">
        <button
          type="button"
          onClick={() => setIsNewMapOpen(true)}
          className="m3-motion m3-press inline-flex items-center gap-2 h-11 px-5 rounded-2xl bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold shadow-xl whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>New Map</span>
        </button>
      </div>

      <NewMapModal
        isOpen={isNewMapOpen}
        defaultName={`Map ${project.maps.length + 1}`}
        onClose={() => setIsNewMapOpen(false)}
        onCreate={handleCreateMapAtVisibleArea}
      />

      <MapSettingsModal
        map={editingMap}
        canDelete={project.maps.length > 1}
        universalAssets={universalAssets}
        customComponents={project.customComponents ?? []}
        onSaveCustomComponent={onSaveCustomComponent}
        variables={project.variables ?? []}
        variableTables={project.variableTables ?? []}
        teams={project.teams ?? []}
        mapNames={mapNames}
        uiElementNames={uiElementNames}
        onClose={() => setEditingMap(null)}
        onSave={(mapId, updates) => {
          onUpdateMap(mapId, updates);
          setEditingMap(null);
        }}
        onDelete={(mapId) => {
          onDeleteMap(mapId);
          setEditingMap(null);
        }}
      />

      <GameRunModal
        isOpen={runModalMapId !== null}
        project={project}
        initialMapId={runModalMapId ?? undefined}
        universalAssets={universalAssets}
        onClose={() => setRunModalMapId(null)}
      />

      <VariablesModal
        isOpen={isVariablesOpen}
        project={project}
        universalAssets={universalAssets}
        onClose={() => setIsVariablesOpen(false)}
        onSave={(variables, variableTables, variableGroups) => {
          onUpdateVariables(variables, variableTables, variableGroups);
          setIsVariablesOpen(false);
        }}
      />

      <BackupsModal
        isOpen={isBackupsOpen}
        project={project}
        universalAssets={universalAssets}
        onClose={() => setIsBackupsOpen(false)}
        onRestoreBackup={(restoredProject, restoredAssets) =>
          onRestoreBackup?.(restoredProject, restoredAssets)
        }
      />

      <FeedbackModal
        isOpen={isFeedbackOpen}
        contextLabel={`Project: ${project.name}`}
        onClose={() => setIsFeedbackOpen(false)}
      />
    </div>
  );
}
