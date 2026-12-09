import { useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Copy,
  Database,
  FolderOpen,
  Layers,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type { UniversalAsset } from '../types/asset';
import type {
  CoordinatesValue,
  GameProject,
  GameVariable,
  GameVariableGroup,
  GameVariableTable,
  VariableTableColumn,
  VariableValue,
  VariableValueType,
} from '../types/project';
import { normalizeHex } from '../utils/color';
import {
  VARIABLE_TYPE_OPTIONS,
  getDefaultVariableValue,
  normalizeVariableTables,
  normalizeVariableValue,
  reconcileVariableSets,
  toBuildaCloudKey,
} from '../utils/variables';
import { UnsavedChangesModal } from './UnsavedChangesModal';

interface VariablesModalProps {
  isOpen: boolean;
  project: GameProject;
  universalAssets: UniversalAsset[];
  onClose: () => void;
  onSave: (
    variables: GameVariable[],
    variableTables: GameVariableTable[],
    variableGroups: GameVariableGroup[]
  ) => void;
}

const QUICK_SET_PRESETS = ['Game', 'Player', 'Inventory', 'Enemies', 'World'];

function VariableValueInput({
  type,
  value,
  imageAssets,
  compact = false,
  onChange,
}: {
  type: VariableValueType;
  value: VariableValue;
  imageAssets: UniversalAsset[];
  compact?: boolean;
  onChange: (next: VariableValue) => void;
}) {
  if (type === 'number') {
    const numVal = typeof value === 'number' && Number.isFinite(value) ? value : 0;
    return (
      <input
        type="number"
        step="any"
        value={numVal}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          onChange(Number.isFinite(parsed) ? parsed : 0);
        }}
        className={`w-full ${
          compact ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-xs'
        } bg-[#11131A] border border-white/10 rounded-xl font-mono tabular-nums text-white focus:outline-none focus:border-[#A8C7FA]`}
      />
    );
  }

  if (type === 'text') {
    const strVal = typeof value === 'string' ? value : '';
    return (
      <input
        type="text"
        value={strVal}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Text value..."
        className={`w-full ${
          compact ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-xs'
        } bg-[#11131A] border border-white/10 rounded-xl text-white placeholder:text-[#7D859C] focus:outline-none focus:border-[#A8C7FA]`}
      />
    );
  }

  if (type === 'color') {
    const hex = typeof value === 'string' ? normalizeHex(value) ?? '#FFFFFF' : '#FFFFFF';
    return (
      <div className="flex items-center gap-1.5">
        <input
          type="color"
          value={hex}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          aria-label="Pick color"
          className={`${
            compact ? 'w-7 h-7' : 'w-8 h-8'
          } bg-transparent border border-white/15 rounded-xl cursor-pointer shrink-0`}
        />
        <input
          type="text"
          value={typeof value === 'string' ? value : hex}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onChange(normalizeHex(e.target.value) ?? '#FFFFFF')}
          maxLength={7}
          className={`flex-1 min-w-0 ${
            compact ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-xs'
          } bg-[#11131A] border border-white/10 rounded-xl font-mono text-white focus:outline-none focus:border-[#A8C7FA]`}
        />
      </div>
    );
  }

  if (type === 'texture') {
    const texId = typeof value === 'string' ? value : '';
    const selectedImg = texId ? imageAssets.find((a) => a.id === texId) : undefined;
    return (
      <div className="flex items-center gap-1.5">
        <div
          className={`${
            compact ? 'w-7 h-7' : 'w-8 h-8'
          } rounded-xl ring-1 ring-white/12 bg-[#11131A] flex items-center justify-center shrink-0 overflow-hidden p-0.5`}
        >
          {selectedImg ? (
            <img
              src={selectedImg.dataUrl}
              alt={selectedImg.name}
              referrerPolicy="no-referrer"
              className={`w-full h-full object-contain ${
                selectedImg.canvasType !== 'smooth' ? '[image-rendering:pixelated]' : ''
              }`}
            />
          ) : (
            <span className="text-[9px] text-[#7D859C] font-mono">TEX</span>
          )}
        </div>
        <select
          value={texId}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Select texture"
          className={`flex-1 min-w-0 ${
            compact ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-xs'
          } bg-[#11131A] border border-white/10 rounded-xl text-white focus:outline-none focus:border-[#A8C7FA]`}
        >
          <option value="">None (Empty)</option>
          {imageAssets.map((img) => (
            <option key={img.id} value={img.id}>
              {img.name}
            </option>
          ))}
        </select>
      </div>
    );
  }

  const coords: CoordinatesValue =
    value && typeof value === 'object'
      ? {
          x: typeof value.x === 'number' && Number.isFinite(value.x) ? value.x : 0,
          y: typeof value.y === 'number' && Number.isFinite(value.y) ? value.y : 0,
        }
      : { x: 0, y: 0 };

  return (
    <div className="grid grid-cols-2 gap-1.5">
      <label className="flex items-center gap-1">
        <span className="text-[10px] font-mono text-[#9CA4BA]">X</span>
        <input
          type="number"
          step="any"
          value={coords.x}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            onChange({ ...coords, x: Number.isFinite(parsed) ? parsed : 0 });
          }}
          className={`w-full ${
            compact ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-xs'
          } bg-[#11131A] border border-white/10 rounded-xl font-mono tabular-nums text-white focus:outline-none focus:border-[#A8C7FA]`}
        />
      </label>
      <label className="flex items-center gap-1">
        <span className="text-[10px] font-mono text-[#9CA4BA]">Y</span>
        <input
          type="number"
          step="any"
          value={coords.y}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            onChange({ ...coords, y: Number.isFinite(parsed) ? parsed : 0 });
          }}
          className={`w-full ${
            compact ? 'h-7 px-2 text-[11px]' : 'h-8 px-2.5 text-xs'
          } bg-[#11131A] border border-white/10 rounded-xl font-mono tabular-nums text-white focus:outline-none focus:border-[#A8C7FA]`}
        />
      </label>
    </div>
  );
}

export function VariablesModal({
  isOpen,
  project,
  universalAssets,
  onClose,
  onSave,
}: VariablesModalProps) {
  const [activeTab, setActiveTab] = useState<'variables' | 'tables'>('variables');
  const [groups, setGroups] = useState<GameVariableGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [variables, setVariables] = useState<GameVariable[]>([]);
  const [tables, setTables] = useState<GameVariableTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [baselineJson, setBaselineJson] = useState('');
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);

  const imageAssets = useMemo(
    () => universalAssets.filter((a) => a.kind === 'image'),
    [universalAssets]
  );

  useEffect(() => {
    if (!isOpen) return;
    const { groups: initGroups, variables: initVars } = reconcileVariableSets(
      project.variableGroups,
      project.variables
    );
    const normTables = normalizeVariableTables(project.variableTables);
    setGroups(initGroups);
    setVariables(initVars);
    setSelectedGroupId(initGroups[0]?.id ?? 'all');
    setTables(normTables);
    setSelectedTableId(normTables[0]?.id ?? null);
    setSearch('');
    setTableSearch('');
    setBaselineJson(
      JSON.stringify({
        groups: initGroups,
        variables: initVars,
        tables: normTables,
      })
    );
    setShowUnsavedPrompt(false);
  }, [isOpen, project]);

  const hasUnsavedChanges = useMemo(() => {
    if (!isOpen || !baselineJson) return false;
    return JSON.stringify({ groups, variables, tables }) !== baselineJson;
  }, [isOpen, baselineJson, groups, variables, tables]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showUnsavedPrompt) setShowUnsavedPrompt(false);
        else if (hasUnsavedChanges) setShowUnsavedPrompt(true);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, showUnsavedPrompt, hasUnsavedChanges, onClose]);

  const groupMap = useMemo(() => {
    const map = new Map<string, GameVariableGroup>();
    for (const g of groups) map.set(g.id, g);
    return map;
  }, [groups]);

  const selectedGroup =
    selectedGroupId !== 'all' ? groupMap.get(selectedGroupId) ?? null : null;

  const filteredVariables = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variables.filter((v) => {
      if (selectedGroup && v.groupId !== selectedGroup.id) return false;
      if (!q) return true;
      const gName = v.groupId ? groupMap.get(v.groupId)?.name ?? '' : '';
      return (
        v.name.toLowerCase().includes(q) || gName.toLowerCase().includes(q)
      );
    });
  }, [variables, selectedGroup, search, groupMap]);

  const filteredTables = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return tables;
    return tables.filter((t) => {
      const gName = t.groupId ? groupMap.get(t.groupId)?.name ?? '' : '';
      return (
        t.name.toLowerCase().includes(q) || gName.toLowerCase().includes(q)
      );
    });
  }, [tables, tableSearch, groupMap]);

  const selectedTable =
    tables.find((t) => t.id === selectedTableId) ?? tables[0] ?? null;

  if (!isOpen) return null;

  const handleCreateGroup = (presetName?: string) => {
    const baseName = presetName?.trim();
    const existingNames = new Set(groups.map((g) => g.name.toLowerCase()));
    let name = baseName || `Set ${groups.length + 1}`;
    if (existingNames.has(name.toLowerCase())) {
      let n = 2;
      while (existingNames.has(`${name} ${n}`.toLowerCase())) n++;
      name = `${name} ${n}`;
    }
    const newGroup: GameVariableGroup = {
      id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
    };
    setGroups((prev) => [...prev, newGroup]);
    setSelectedGroupId(newGroup.id);
    return newGroup.id;
  };

  const handleDuplicateGroup = (group: GameVariableGroup) => {
    const newGroupId = `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const clonedGroup: GameVariableGroup = {
      id: newGroupId,
      name: `${group.name} (Copy)`,
    };
    const sourceVars = variables.filter((v) => v.groupId === group.id);
    const clonedVars: GameVariable[] = sourceVars.map((v, i) => ({
      ...v,
      id: `var-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
      groupId: newGroupId,
      value:
        typeof v.value === 'object' && v.value !== null
          ? { ...v.value }
          : v.value,
    }));
    setGroups((prev) => [...prev, clonedGroup]);
    setVariables((prev) => [...prev, ...clonedVars]);
    setSelectedGroupId(newGroupId);
  };

  const handleDeleteGroup = (groupId: string) => {
    const nextGroups = groups.filter((g) => g.id !== groupId);
    setGroups(nextGroups);
    setVariables((prev) => prev.filter((v) => v.groupId !== groupId));
    setTables((prev) =>
      prev.map((t) => (t.groupId === groupId ? { ...t, groupId: undefined } : t))
    );
    if (selectedGroupId === groupId) {
      setSelectedGroupId(nextGroups[0]?.id ?? 'all');
    }
  };

  const handleAddVariable = (targetGroupId?: string) => {
    let resolvedGroupId = targetGroupId ?? selectedGroup?.id ?? groups[0]?.id;
    if (!resolvedGroupId) {
      resolvedGroupId = handleCreateGroup('Game');
    }
    const idx = variables.length + 1;
    const newVar: GameVariable = {
      id: `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `var_${idx}`,
      type: 'number',
      value: 0,
      savePermanently: false,
      groupId: resolvedGroupId,
    };
    setVariables((prev) => [...prev, newVar]);
  };

  const handleToggleGroupPermanent = (groupId: string) => {
    const groupVars = variables.filter((v) => v.groupId === groupId);
    if (groupVars.length === 0) return;
    const allSaved = groupVars.every((v) => v.savePermanently);
    setVariables((prev) =>
      prev.map((v) =>
        v.groupId === groupId ? { ...v, savePermanently: !allSaved } : v
      )
    );
  };

  const handleAddTable = () => {
    const idx = tables.length + 1;
    const col1Id = `col-${Date.now()}-1`;
    const newTable: GameVariableTable = {
      id: `tbl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Table_${idx}`,
      savePermanently: false,
      groupId: selectedGroup?.id,
      columns: [{ id: col1Id, name: 'Value', type: 'number' }],
      rows: [{ id: `row-${Date.now()}-1`, cells: { [col1Id]: 0 } }],
    };
    setTables((prev) => [...prev, newTable]);
    setSelectedTableId(newTable.id);
    setActiveTab('tables');
  };

  const handleDuplicateTable = (table: GameVariableTable) => {
    const colIdMap = new Map<string, string>();
    const nextCols: VariableTableColumn[] = table.columns.map((col, idx) => {
      const nextId = `col-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      colIdMap.set(col.id, nextId);
      return { ...col, id: nextId };
    });
    const nextRows = table.rows.map((row, rIdx) => {
      const nextCells: Record<string, VariableValue> = {};
      for (const oldCol of table.columns) {
        const newColId = colIdMap.get(oldCol.id) ?? oldCol.id;
        const val = row.cells[oldCol.id];
        nextCells[newColId] =
          typeof val === 'object' && val !== null ? { ...val } : val;
      }
      return {
        id: `row-${Date.now()}-${rIdx}-${Math.random().toString(36).slice(2, 5)}`,
        cells: nextCells,
      };
    });
    const cloned: GameVariableTable = {
      id: `tbl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${table.name}_copy`,
      savePermanently: table.savePermanently,
      groupId: table.groupId,
      columns: nextCols,
      rows: nextRows,
    };
    setTables((prev) => [...prev, cloned]);
    setSelectedTableId(cloned.id);
  };

  const updateTable = (
    tableId: string,
    updater: (t: GameVariableTable) => GameVariableTable
  ) => {
    setTables((prev) => prev.map((t) => (t.id === tableId ? updater(t) : t)));
  };

  const handleAddColumn = (table: GameVariableTable) => {
    const colId = `col-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const nextCol: VariableTableColumn = {
      id: colId,
      name: `Col ${table.columns.length + 1}`,
      type: 'text',
    };
    updateTable(table.id, (t) => ({
      ...t,
      columns: [...t.columns, nextCol],
      rows: t.rows.map((r) => ({
        ...r,
        cells: { ...r.cells, [colId]: getDefaultVariableValue('text') },
      })),
    }));
  };

  const handleAddRow = (table: GameVariableTable) => {
    const cells: Record<string, VariableValue> = {};
    for (const col of table.columns) {
      cells[col.id] = getDefaultVariableValue(col.type);
    }
    updateTable(table.id, (t) => ({
      ...t,
      rows: [
        ...t.rows,
        {
          id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          cells,
        },
      ],
    }));
  };

  const cloudVarCount = variables.filter((v) => v.savePermanently).length;
  const cloudTableCount = tables.filter((t) => t.savePermanently).length;

  const handleSaveAndClose = () => {
    const reconciled = reconcileVariableSets(groups, variables);
    const validGroupIds = new Set(reconciled.groups.map((g) => g.id));
    const cleanedTables = normalizeVariableTables(tables).map((t) => ({
      ...t,
      groupId: t.groupId && validGroupIds.has(t.groupId) ? t.groupId : undefined,
    }));
    onSave(reconciled.variables, cleanedTables, reconciled.groups);
    onClose();
  };

  const handleAttemptClose = () => {
    if (hasUnsavedChanges) setShowUnsavedPrompt(true);
    else onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="variables-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleAttemptClose();
      }}
    >
      <div className="w-full max-w-5xl bg-[#171A23] ring-1 ring-white/10 rounded-[28px] overflow-hidden max-h-[92vh] flex flex-col shadow-2xl">
        {/* Centered Header matching Builda Data Manager */}
        <div className="relative flex items-center justify-center px-5 py-4 bg-[#171A23] shrink-0">
          <div className="text-center min-w-0">
            <h2
              id="variables-modal-title"
              className="font-display text-sm sm:text-base font-semibold text-white inline-flex items-center gap-2"
            >
              <Database className="w-4 h-4 text-[#A8C7FA]" aria-hidden="true" />
              <span>Data Management{hasUnsavedChanges ? ' *' : ''}</span>
            </h2>
            <p className="text-[11px] text-[#9CA4BA] truncate mt-0.5">
              {project.name} · {groups.length} {groups.length === 1 ? 'set' : 'sets'} · {variables.length} vars · {tables.length} {tables.length === 1 ? 'table' : 'tables'}
              {cloudVarCount + cloudTableCount > 0 ? ` · ${cloudVarCount + cloudTableCount} Cloud` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleAttemptClose}
            aria-label="Close dialog"
            className="m3-motion m3-press absolute right-4 w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Centered Underline Tabs matching Builda */}
        <div className="px-5 bg-[#171A23] border-b border-white/8 shrink-0">
          <div className="flex items-center justify-center gap-10">
            <button
              type="button"
              onClick={() => setActiveTab('variables')}
              className={`m3-motion relative py-2.5 px-2 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                activeTab === 'variables'
                  ? 'text-white'
                  : 'text-[#9CA4BA] hover:text-[#DAE2F9]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Variable Sets ({groups.length})
              </span>
              {activeTab === 'variables' && (
                <span className="absolute left-2 right-2 bottom-0 h-[3px] rounded-full bg-[#A8C7FA]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tables')}
              className={`m3-motion relative py-2.5 px-2 inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                activeTab === 'tables'
                  ? 'text-white'
                  : 'text-[#9CA4BA] hover:text-[#DAE2F9]'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Variable Tables ({tables.length})</span>
              {activeTab === 'tables' && (
                <span className="absolute left-2 right-2 bottom-0 h-[3px] rounded-full bg-[#A8C7FA]" />
              )}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5">
          {activeTab === 'variables' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left Column: Variable Sets */}
              <div className="lg:col-span-4 space-y-2.5">
                <button
                  type="button"
                  onClick={() => handleCreateGroup()}
                  className="m3-motion m3-press w-full h-11 px-4 bg-[#262B3A] hover:bg-[#303749] ring-1 ring-white/10 text-white text-xs font-semibold rounded-2xl flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#A8C7FA]" aria-hidden="true" />
                  <span>Create Variable Set</span>
                </button>

                {/* Quick Set Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_SET_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleCreateGroup(preset)}
                      className="m3-motion h-6 px-2.5 bg-[#1E222E] hover:bg-[#262B3A] ring-1 ring-white/8 rounded-full text-[10px] font-medium text-[#9CA4BA] hover:text-white cursor-pointer"
                    >
                      + {preset}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setSelectedGroupId('all')}
                    className={`m3-motion w-full p-3 rounded-2xl text-left flex items-center justify-between gap-2 cursor-pointer ${
                      selectedGroupId === 'all'
                        ? 'bg-[#244075]/65 ring-1 ring-[#A8C7FA]/55'
                        : 'bg-[#1E222E] ring-1 ring-white/6 hover:ring-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FolderOpen className="w-3.5 h-3.5 text-[#A8C7FA] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-medium text-white truncate">
                        All Variables
                      </span>
                    </div>
                    <span className="text-[10px] font-mono tabular-nums text-[#9CA4BA]">
                      {variables.length}
                    </span>
                  </button>

                  {groups.length === 0 ? (
                    <div className="p-4 bg-[#1E222E] ring-1 ring-white/8 rounded-2xl text-center text-[11px] text-[#9CA4BA]">
                      No variable sets yet. Create sets like Game, Player, or World.
                    </div>
                  ) : (
                    groups.map((g) => {
                      const active = selectedGroup?.id === g.id;
                      const gVars = variables.filter((v) => v.groupId === g.id);
                      const gCloud = gVars.filter((v) => v.savePermanently).length;
                      return (
                        <div
                          key={g.id}
                          onClick={() => setSelectedGroupId(g.id)}
                          className={`m3-motion p-3 rounded-2xl cursor-pointer flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-[#244075]/65 ring-1 ring-[#A8C7FA]/55'
                              : 'bg-[#1E222E] ring-1 ring-white/6 hover:ring-white/20'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-white truncate">
                                {g.name}
                              </span>
                              {gCloud > 0 && (
                                <Cloud
                                  className="w-3 h-3 text-[#7DD3FC] shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <div className="text-[10px] text-[#9CA4BA] font-mono tabular-nums mt-0.5">
                              {gVars.length} {gVars.length === 1 ? 'var' : 'vars'}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDuplicateGroup(g);
                              }}
                              title={`Duplicate set ${g.name}`}
                              aria-label={`Duplicate set ${g.name}`}
                              className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteGroup(g.id);
                              }}
                              title={`Delete set ${g.name}`}
                              aria-label={`Delete set ${g.name}`}
                              className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24]/70 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column: Variables inside Selected Set (or All) */}
              <div className="lg:col-span-8 space-y-3">
                {selectedGroup && (
                  <div className="p-3.5 bg-[#1E222E] ring-1 ring-white/8 rounded-2xl flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-1 min-w-[180px]">
                      <span className="text-[11px] font-medium text-[#9CA4BA] shrink-0">
                        Set Name
                      </span>
                      <input
                        type="text"
                        value={selectedGroup.name}
                        onChange={(e) =>
                          setGroups((prev) =>
                            prev.map((g) =>
                              g.id === selectedGroup.id ? { ...g, name: e.target.value } : g
                            )
                          )
                        }
                        maxLength={40}
                        aria-label="Variable set name"
                        className="flex-1 min-w-0 h-8 px-3 bg-[#11131A] border border-white/10 rounded-xl text-xs font-semibold text-white focus:outline-none focus:border-[#A8C7FA]"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={variables.every((v) => v.groupId !== selectedGroup.id)}
                      onClick={() => handleToggleGroupPermanent(selectedGroup.id)}
                      className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#262B3A] hover:bg-[#303749] disabled:opacity-40 text-[11px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer"
                    >
                      <Cloud className="w-3.5 h-3.5 text-[#7DD3FC]" aria-hidden="true" />
                      <span>Toggle Cloud for Set</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search
                      className="w-3.5 h-3.5 text-[#9CA4BA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={
                        selectedGroup
                          ? `Filter in ${selectedGroup.name}...`
                          : 'Filter all variables...'
                      }
                      className="w-full h-8 pl-8 pr-3 bg-[#11131A] border border-white/10 rounded-full text-xs text-white placeholder:text-[#7D859C] focus:outline-none focus:border-[#A8C7FA]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddVariable()}
                    className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {selectedGroup
                        ? `New in ${selectedGroup.name}`
                        : 'New Variable'}
                    </span>
                  </button>
                </div>

                {filteredVariables.length === 0 ? (
                  <div className="p-8 bg-[#1E222E] ring-1 ring-white/8 rounded-2xl text-center space-y-2">
                    <p className="font-display text-xs font-medium text-white">
                      {variables.length === 0
                        ? 'No variables created yet'
                        : selectedGroup
                        ? `No variables in ${selectedGroup.name}`
                        : 'No matching variables'}
                    </p>
                    <p className="text-[11px] text-[#9CA4BA]">
                      Organize variables into sets (Game, Player, World) for numbers, text, colors, textures, or coordinates.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {filteredVariables.map((v) => (
                      <div
                        key={v.id}
                        className="p-3.5 bg-[#1E222E] ring-1 ring-white/8 rounded-2xl space-y-2.5"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                          <div className="md:col-span-3 space-y-1">
                            <span className="block text-[10px] font-medium text-[#9CA4BA]">Name</span>
                            <input
                              type="text"
                              value={v.name}
                              onChange={(e) =>
                                setVariables((prev) =>
                                  prev.map((item) =>
                                    item.id === v.id ? { ...item, name: e.target.value } : item
                                  )
                                )
                              }
                              maxLength={40}
                              className="w-full h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono text-white focus:outline-none focus:border-[#A8C7FA]"
                            />
                          </div>

                          <div className="md:col-span-2 space-y-1">
                            <span className="block text-[10px] font-medium text-[#9CA4BA]">Type</span>
                            <select
                              value={v.type}
                              onChange={(e) => {
                                const nextType = e.target.value as VariableValueType;
                                setVariables((prev) =>
                                  prev.map((item) =>
                                    item.id === v.id
                                      ? {
                                          ...item,
                                          type: nextType,
                                          value: getDefaultVariableValue(nextType),
                                        }
                                      : item
                                  )
                                );
                              }}
                              className="w-full h-8 px-2 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#A8C7FA]"
                            >
                              {VARIABLE_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="md:col-span-4 space-y-1">
                            <span className="block text-[10px] font-medium text-[#9CA4BA]">
                              Initial Value
                            </span>
                            <VariableValueInput
                              type={v.type}
                              value={v.value}
                              imageAssets={imageAssets}
                              onChange={(nextVal) =>
                                setVariables((prev) =>
                                  prev.map((item) =>
                                    item.id === v.id ? { ...item, value: nextVal } : item
                                  )
                                )
                              }
                            />
                          </div>

                          <div className="md:col-span-3 space-y-1">
                            <span className="block text-[10px] font-medium text-[#9CA4BA]">Set</span>
                            <select
                              value={v.groupId ?? groups[0]?.id ?? ''}
                              onChange={(e) =>
                                setVariables((prev) =>
                                  prev.map((item) =>
                                    item.id === v.id
                                      ? { ...item, groupId: e.target.value }
                                      : item
                                  )
                                )
                              }
                              aria-label={`Variable set for ${v.name}`}
                              className="w-full h-8 px-2 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#A8C7FA]"
                            >
                              {groups.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/8">
                          <button
                            type="button"
                            onClick={() =>
                              setVariables((prev) =>
                                prev.map((item) =>
                                  item.id === v.id
                                    ? { ...item, savePermanently: !item.savePermanently }
                                    : item
                                )
                              )
                            }
                            title={
                              v.savePermanently
                                ? `Saved permanently to Builda Cloud (key: ${toBuildaCloudKey('var', v.id)})`
                                : 'Session only — click to save permanently to Builda Cloud'
                            }
                            className={`m3-motion inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[11px] font-medium cursor-pointer ${
                              v.savePermanently
                                ? 'bg-[#244075] text-[#D6E3FF] ring-1 ring-[#A8C7FA]/35'
                                : 'bg-[#262B3A] text-[#9CA4BA] hover:text-white'
                            }`}
                          >
                            {v.savePermanently ? (
                              <Cloud className="w-3.5 h-3.5 text-[#7DD3FC]" aria-hidden="true" />
                            ) : (
                              <CloudOff className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>Save Permanently</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setVariables((prev) => prev.filter((item) => item.id !== v.id))
                            }
                            aria-label={`Delete variable ${v.name}`}
                            className="m3-motion w-8 h-8 flex items-center justify-center rounded-full bg-[#5C1E24]/70 hover:bg-[#70262D] text-[#FFDAD6] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Tables List */}
              <div className="lg:col-span-4 space-y-2.5">
                <button
                  type="button"
                  onClick={handleAddTable}
                  className="m3-motion m3-press w-full h-11 px-4 bg-[#262B3A] hover:bg-[#303749] ring-1 ring-white/10 text-white text-xs font-semibold rounded-2xl flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#A8C7FA]" aria-hidden="true" />
                  <span>Create Variable Table</span>
                </button>

                {tables.length > 2 && (
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-[#9CA4BA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={tableSearch}
                      onChange={(e) => setTableSearch(e.target.value)}
                      placeholder="Filter tables..."
                      className="w-full h-8 pl-8 pr-3 bg-[#11131A] border border-white/10 rounded-full text-xs text-white placeholder:text-[#7D859C] focus:outline-none focus:border-[#A8C7FA]"
                    />
                  </div>
                )}

                {filteredTables.length === 0 ? (
                  <div className="p-4 bg-[#1E222E] ring-1 ring-white/8 rounded-2xl text-center text-[11px] text-[#9CA4BA]">
                    {tables.length === 0 ? 'No variable tables yet.' : 'No matching tables.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredTables.map((t) => {
                      const active = selectedTable?.id === t.id;
                      const linkedGroup = t.groupId ? groupMap.get(t.groupId) : undefined;
                      return (
                        <div
                          key={t.id}
                          onClick={() => setSelectedTableId(t.id)}
                          className={`m3-motion p-3 rounded-2xl cursor-pointer flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-[#244075]/65 ring-1 ring-[#A8C7FA]/55'
                              : 'bg-[#1E222E] ring-1 ring-white/6 hover:ring-white/20'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-white truncate">
                                {t.name}
                              </span>
                              {t.savePermanently && (
                                <Cloud className="w-3 h-3 text-[#7DD3FC] shrink-0" aria-hidden="true" />
                              )}
                            </div>
                            <div className="text-[10px] text-[#9CA4BA] font-mono tabular-nums truncate mt-0.5">
                              {linkedGroup ? `${linkedGroup.name} · ` : ''}
                              {t.columns.length} cols · {t.rows.length} rows
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDuplicateTable(t);
                              }}
                              title={`Duplicate table ${t.name}`}
                              aria-label={`Duplicate table ${t.name}`}
                              className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const next = tables.filter((item) => item.id !== t.id);
                                setTables(next);
                                if (selectedTableId === t.id) {
                                  setSelectedTableId(next[0]?.id ?? null);
                                }
                              }}
                              aria-label={`Delete table ${t.name}`}
                              className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24]/70 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Selected Table Editor */}
              <div className="lg:col-span-8">
                {selectedTable ? (
                  <div className="p-4 bg-[#1E222E] ring-1 ring-white/8 rounded-2xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/8">
                      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
                        <input
                          type="text"
                          value={selectedTable.name}
                          onChange={(e) =>
                            updateTable(selectedTable.id, (t) => ({ ...t, name: e.target.value }))
                          }
                          maxLength={40}
                          aria-label="Table name"
                          className="flex-1 min-w-[140px] h-8 px-3 bg-[#11131A] border border-white/10 rounded-xl text-xs font-mono font-semibold text-white focus:outline-none focus:border-[#A8C7FA]"
                        />

                        {groups.length > 0 && (
                          <select
                            value={selectedTable.groupId ?? ''}
                            onChange={(e) =>
                              updateTable(selectedTable.id, (t) => ({
                                ...t,
                                groupId: e.target.value || undefined,
                              }))
                            }
                            aria-label="Table variable set"
                            className="h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl text-xs text-[#DAE2F9] focus:outline-none focus:border-[#A8C7FA]"
                          >
                            <option value="">Standalone Table</option>
                            {groups.map((g) => (
                              <option key={g.id} value={g.id}>
                                Set: {g.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateTable(selectedTable.id, (t) => ({
                              ...t,
                              savePermanently: !t.savePermanently,
                            }))
                          }
                          title={
                            selectedTable.savePermanently
                              ? `Saved permanently to Builda Cloud (key: ${toBuildaCloudKey('tbl', selectedTable.id)})`
                              : 'Session only — click to save permanently to Builda Cloud'
                          }
                          className={`m3-motion inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[11px] font-medium cursor-pointer ${
                            selectedTable.savePermanently
                              ? 'bg-[#244075] text-[#D6E3FF] ring-1 ring-[#A8C7FA]/35'
                              : 'bg-[#262B3A] text-[#9CA4BA] hover:text-white'
                          }`}
                        >
                          {selectedTable.savePermanently ? (
                            <Cloud className="w-3.5 h-3.5 text-[#7DD3FC]" aria-hidden="true" />
                          ) : (
                            <CloudOff className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>Save Permanently</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAddColumn(selectedTable)}
                          className="m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 bg-[#262B3A] hover:bg-[#303749] rounded-full text-[11px] font-medium text-[#DAE2F9] hover:text-white cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Column</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAddRow(selectedTable)}
                          disabled={selectedTable.columns.length === 0}
                          className="m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 bg-[#A8C7FA] hover:bg-[#C2D8FC] disabled:opacity-40 text-[#062E6F] rounded-full text-[11px] font-semibold cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Row</span>
                        </button>
                      </div>
                    </div>

                    {selectedTable.columns.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#9CA4BA]">
                        Add at least one column to define table fields.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                          <thead>
                            <tr className="border-b border-white/10">
                              <th className="py-1.5 pr-2 text-[10px] font-mono text-[#9CA4BA] w-8">
                                #
                              </th>
                              {selectedTable.columns.map((col) => (
                                <th key={col.id} className="p-1.5 min-w-[155px] align-top">
                                  <div className="p-2 bg-[#11131A] ring-1 ring-white/8 rounded-xl space-y-1.5">
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="text"
                                        value={col.name}
                                        onChange={(e) =>
                                          updateTable(selectedTable.id, (t) => ({
                                            ...t,
                                            columns: t.columns.map((c) =>
                                              c.id === col.id ? { ...c, name: e.target.value } : c
                                            ),
                                          }))
                                        }
                                        aria-label="Column name"
                                        className="flex-1 min-w-0 h-7 px-2 bg-[#171A23] border border-white/10 rounded-lg text-[11px] font-medium text-white focus:outline-none focus:border-[#A8C7FA]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          updateTable(selectedTable.id, (t) => ({
                                            ...t,
                                            columns: t.columns.filter((c) => c.id !== col.id),
                                            rows: t.rows.map((r) => {
                                              const nextCells = { ...r.cells };
                                              delete nextCells[col.id];
                                              return { ...r, cells: nextCells };
                                            }),
                                          }))
                                        }
                                        aria-label={`Delete column ${col.name}`}
                                        className="w-6 h-6 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24]/70 cursor-pointer shrink-0"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                    <select
                                      value={col.type}
                                      onChange={(e) => {
                                        const nextType = e.target.value as VariableValueType;
                                        updateTable(selectedTable.id, (t) => ({
                                          ...t,
                                          columns: t.columns.map((c) =>
                                            c.id === col.id ? { ...c, type: nextType } : c
                                          ),
                                          rows: t.rows.map((r) => ({
                                            ...r,
                                            cells: {
                                              ...r.cells,
                                              [col.id]: normalizeVariableValue(
                                                nextType,
                                                r.cells[col.id]
                                              ),
                                            },
                                          })),
                                        }));
                                      }}
                                      aria-label={`Column ${col.name} type`}
                                      className="w-full h-6 px-2 bg-[#171A23] border border-white/10 rounded-lg text-[10px] text-[#9CA4BA] focus:outline-none focus:border-[#A8C7FA]"
                                    >
                                      {VARIABLE_TYPE_OPTIONS.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </th>
                              ))}
                              <th className="w-14" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/6">
                            {selectedTable.rows.map((row, rIdx) => (
                              <tr key={row.id}>
                                <td className="py-1.5 pr-2 text-[11px] font-mono tabular-nums text-[#9CA4BA]">
                                  {rIdx + 1}
                                </td>
                                {selectedTable.columns.map((col) => (
                                  <td key={col.id} className="p-1.5 align-middle">
                                    <VariableValueInput
                                      type={col.type}
                                      value={row.cells[col.id] ?? getDefaultVariableValue(col.type)}
                                      imageAssets={imageAssets}
                                      compact
                                      onChange={(nextVal) =>
                                        updateTable(selectedTable.id, (t) => ({
                                          ...t,
                                          rows: t.rows.map((r) =>
                                            r.id === row.id
                                              ? { ...r, cells: { ...r.cells, [col.id]: nextVal } }
                                              : r
                                          ),
                                        }))
                                      }
                                    />
                                  </td>
                                ))}
                                <td className="py-1.5 pl-1 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateTable(selectedTable.id, (t) => ({
                                        ...t,
                                        rows: [
                                          ...t.rows,
                                          {
                                            id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                            cells: { ...row.cells },
                                          },
                                        ],
                                      }))
                                    }
                                    title={`Duplicate row ${rIdx + 1}`}
                                    aria-label={`Duplicate row ${rIdx + 1}`}
                                    className="w-7 h-7 inline-flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateTable(selectedTable.id, (t) => ({
                                        ...t,
                                        rows: t.rows.filter((r) => r.id !== row.id),
                                      }))
                                    }
                                    aria-label={`Delete row ${rIdx + 1}`}
                                    className="w-7 h-7 inline-flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24]/70 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-8 bg-[#1E222E] ring-1 ring-white/8 rounded-2xl text-center space-y-2">
                    <p className="font-display text-xs font-medium text-white">
                      Select or create a Variable Table
                    </p>
                    <p className="text-[11px] text-[#9CA4BA]">
                      Create distinct tables (e.g. Items, Enemies, Levels) with Number, Text, Color, Texture, and Coordinates columns.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#1E222E] border-t border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <p className="text-[11px] text-[#9CA4BA]">
            Items with <span className="text-[#A8C7FA]">Save Permanently</span> sync with Builda Cloud (
            <code className="font-mono text-[#DAE2F9]">Builda.privateKV</code>).
          </p>
          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={handleAttemptClose}
              className="m3-motion m3-press h-9 px-4 text-xs font-medium text-[#DAE2F9] hover:text-white bg-[#262B3A] hover:bg-[#303749] rounded-full cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAndClose}
              className="m3-motion m3-press h-9 px-5 text-xs font-semibold text-[#062E6F] bg-[#A8C7FA] hover:bg-[#C2D8FC] rounded-full cursor-pointer"
            >
              {hasUnsavedChanges ? 'Guardar cambios*' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      </div>

      <UnsavedChangesModal
        isOpen={showUnsavedPrompt}
        targetLabel="las variables y tablas"
        saveLabel="Guardar y cerrar"
        discardLabel="Salir sin guardar"
        onSaveAndExit={() => {
          setShowUnsavedPrompt(false);
          handleSaveAndClose();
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
