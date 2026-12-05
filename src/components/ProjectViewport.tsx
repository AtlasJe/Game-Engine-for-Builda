import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FolderOpen, Grid3X3, LocateFixed, Play, Plus, Settings, Upload } from 'lucide-react';
import type { UniversalAsset } from '../types/asset';
import type { GameMap, GameProject } from '../types/project';
import { BuildaExportModal } from './BuildaExportModal';
import { GameRunModal } from './GameRunModal';
import { MapGridCanvas } from './MapGridCanvas';
import { MapSettingsModal } from './MapSettingsModal';
import { NewMapModal } from './NewMapModal';

interface ProjectViewportProps {
  project: GameProject;
  universalAssets: UniversalAsset[];
  onBack: () => void;
  onOpenAssets: () => void;
  onOpenProjectSettings: () => void;
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onDeleteAsset: (assetId: string) => Promise<void> | void;
  onAddMap: (name: string, x: number, y: number, gridCols: number, gridRows: number) => void;
  onMoveMap: (mapId: string, x: number, y: number) => void;
  onUpdateMap: (
    mapId: string,
    updates: { name: string; isStart: boolean; cameraZoom?: number }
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
        | 'layers'
        | 'placements'
      >
    >
  ) => void;
  onDeleteMap: (mapId: string) => void;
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
  onAddMap,
  onMoveMap,
  onUpdateMap,
  onUpdateMapData,
  onDeleteMap,
}: ProjectViewportProps) {
  const [openedMapId, setOpenedMapId] = useState<string | null>(null);
  const [runModalMapId, setRunModalMapId] = useState<string | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isNewMapOpen, setIsNewMapOpen] = useState(false);
  const [editingMap, setEditingMap] = useState<GameMap | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [mapDrag, setMapDrag] = useState<MapDragState | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const mapDragRef = useRef<MapDragState | null>(null);
  const panDragRef = useRef<PanDragState | null>(null);

  const openedMap = project.maps.find((m) => m.id === openedMapId) ?? null;

  useEffect(() => {
    if (openedMap || runModalMapId || isExportOpen || isNewMapOpen || editingMap) return;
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
  }, [openedMap, runModalMapId, isExportOpen, isNewMapOpen, editingMap, onBack]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (mapDragRef.current) {
        const drag = mapDragRef.current;
        const dx = e.clientX - drag.startClientX;
        const dy = e.clientY - drag.startClientY;
        const hasDragged = drag.hasDragged || Math.hypot(dx, dy) > 5;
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

    const handlePointerUp = () => {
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
          onBack={() => setOpenedMapId(null)}
          onOpenAssets={onOpenAssets}
          onOpenProjectSettings={onOpenProjectSettings}
          onRunMap={() => setRunModalMapId(openedMap.id)}
          onSaveAsset={onSaveAsset}
          onDeleteAsset={onDeleteAsset}
          onUpdateMapData={onUpdateMapData}
        />

        <GameRunModal
          isOpen={runModalMapId !== null}
          project={project}
          initialMapId={runModalMapId ?? openedMap.id}
          universalAssets={universalAssets}
          onClose={() => setRunModalMapId(null)}
        />
      </>
    );
  }

  const startMap = project.maps.find((m) => m.isStart) ?? project.maps[0] ?? null;

  const handleWorkspacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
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

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    setPan((prev) => ({
      x: Math.round(prev.x - e.deltaX),
      y: Math.round(prev.y - e.deltaY),
    }));
  };

  const handleMapPointerDown = (e: React.PointerEvent<HTMLDivElement>, map: GameMap) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const initial: MapDragState = {
      mapId: map.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      initialX: map.x,
      initialY: map.y,
      currentX: map.x,
      currentY: map.y,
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
    const x = Math.round(48 - pan.x + (offsetIndex % 3) * 28);
    const y = Math.round(48 - pan.y + offsetIndex * 36);
    onAddMap(name, x, y, gridCols, gridRows);
    setIsNewMapOpen(false);
  };

  return (
    <div
      className="min-h-screen w-full bg-black text-white flex flex-col p-3 sm:p-4 gap-3"
      aria-label={`Workspace for ${project.name}`}
    >
      <header className="h-10 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to projects"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[3px] bg-[#17181B] hover:bg-[#23252A] border border-[#2D2F36] text-xs font-medium text-[#E5E7EB] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Back</span>
          </button>

          <span className="text-xs font-medium text-[#D1D5DB] truncate">
            {project.name}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {(pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={() => setPan({ x: 0, y: 0 })}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-[3px] bg-[#17181B] hover:bg-[#23252A] border border-[#2D2F36] text-[11px] font-medium text-[#D1D5DB] hover:text-white transition-colors cursor-pointer"
            >
              <LocateFixed className="w-3 h-3" aria-hidden="true" />
              <span>Reset View</span>
            </button>
          )}
          <span className="text-xs text-[#8B93A1] font-mono tabular-nums whitespace-nowrap">
            {project.maps.length} {project.maps.length === 1 ? 'map' : 'maps'}
          </span>
        </div>
      </header>

      <main
        onPointerDown={handleWorkspacePointerDown}
        onWheel={handleWheel}
        className={`flex-1 bg-[#14161A] border border-[#272A31] rounded-[6px] relative overflow-hidden touch-none select-none ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
          <defs>
            <pattern
              id="workspace-grid"
              width="32"
              height="32"
              patternUnits="userSpaceOnUse"
              x={pan.x}
              y={pan.y}
            >
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#workspace-grid)" />
        </svg>

        <div
          className="absolute inset-0 pointer-events-none"
          style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0)` }}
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
                className={`pointer-events-auto absolute top-0 left-0 w-44 sm:w-48 bg-[#1E2128] hover:bg-[#252932] border rounded-[4px] p-3.5 flex flex-col justify-between gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB] ${
                  isDraggingThis && mapDrag.hasDragged
                    ? 'border-[#E5E7EB] z-30 cursor-grabbing shadow-xl'
                    : 'border-[#343844] hover:border-[#4B5162] z-10 cursor-grab'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#8B93A1]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      style={{ backgroundColor: map.backgroundColor || '#0A0B0D' }}
                      className="w-2.5 h-2.5 rounded-[2px] border border-white/25 shrink-0"
                      aria-hidden="true"
                    />
                    <Grid3X3 className="w-3 h-3" aria-hidden="true" />
                    <span>Map</span>
                  </span>
                  {map.isStart && (
                    <span className="text-[11px] font-medium text-[#E5E7EB]">
                      Start Map
                    </span>
                  )}
                </div>

                <div className="py-1 text-sm font-semibold text-white truncate">
                  {map.name}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#2C303A]">
                  <span className="text-[11px] font-mono tabular-nums text-[#9CA3AF]">
                    {map.gridCols}×{map.gridRows}
                  </span>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingMap(map);
                    }}
                    aria-label={`Settings for map ${map.name}`}
                    title="Map Settings"
                    className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#323642] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
                  >
                    <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="absolute top-4 right-4 z-20 flex flex-col gap-2">
          <button
            type="button"
            onClick={onOpenProjectSettings}
            className="flex flex-col items-center justify-center gap-1 w-16 h-14 rounded-[4px] bg-[#1E2128] hover:bg-[#272B34] border border-[#343844] text-[#E5E7EB] hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
            <span className="text-[11px] font-medium">Settings</span>
          </button>

          {startMap && (
            <button
              type="button"
              onClick={() => setRunModalMapId(startMap.id)}
              className="flex flex-col items-center justify-center gap-1 w-16 h-14 rounded-[4px] bg-[#E5E7EB] hover:bg-white text-[#141517] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span className="text-[11px] font-semibold">Run</span>
            </button>
          )}
        </div>

        <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenAssets}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-[4px] bg-[#1E2128] hover:bg-[#272B34] border border-[#343844] text-[#E5E7EB] hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
          >
            <FolderOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Assets</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExportOpen(true)}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-[4px] bg-[#1E2128] hover:bg-[#272B34] border border-[#343844] text-[#E5E7EB] hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Export</span>
          </button>
        </div>

        <div className="absolute bottom-4 right-4 z-20">
          <button
            type="button"
            onClick={() => setIsNewMapOpen(true)}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-[4px] bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>New Map</span>
          </button>
        </div>
      </main>

      <NewMapModal
        isOpen={isNewMapOpen}
        defaultName={`Map ${project.maps.length + 1}`}
        onClose={() => setIsNewMapOpen(false)}
        onCreate={handleCreateMapAtVisibleArea}
      />

      <MapSettingsModal
        map={editingMap}
        canDelete={project.maps.length > 1}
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

      <BuildaExportModal
        project={isExportOpen ? project : null}
        universalAssets={universalAssets}
        onClose={() => setIsExportOpen(false)}
      />
    </div>
  );
}
