import { useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Database,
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
  GameVariableTable,
  VariableTableColumn,
  VariableValue,
  VariableValueType,
} from '../types/project';
import { normalizeHex } from '../utils/color';
import {
  VARIABLE_TYPE_OPTIONS,
  getDefaultVariableValue,
  normalizeVariableValue,
  normalizeVariableTables,
  normalizeVariables,
  toBuildaCloudKey,
} from '../utils/variables';

interface VariablesModalProps {
  isOpen: boolean;
  project: GameProject;
  universalAssets: UniversalAsset[];
  onClose: () => void;
  onSave: (variables: GameVariable[], variableTables: GameVariableTable[]) => void;
}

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
          compact ? 'h-7 px-2 text-xs' : 'h-8 px-2.5 text-xs'
        } bg-[#101114] border border-[#2E3036] rounded-[3px] font-mono tabular-nums text-white focus:outline-none focus:border-[#9CA3AF]`}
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
          compact ? 'h-7 px-2 text-xs' : 'h-8 px-2.5 text-xs'
        } bg-[#101114] border border-[#2E3036] rounded-[3px] text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]`}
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
          } bg-transparent border border-[#32343A] rounded-[3px] cursor-pointer shrink-0`}
        />
        <input
          type="text"
          value={typeof value === 'string' ? value : hex}
          onChange={(e) => onChange(e.target.value)}
          onBlur={(e) => onChange(normalizeHex(e.target.value) ?? '#FFFFFF')}
          maxLength={7}
          className={`flex-1 min-w-0 ${
            compact ? 'h-7 px-1.5 text-[11px]' : 'h-8 px-2 text-xs'
          } bg-[#101114] border border-[#2E3036] rounded-[3px] font-mono text-white focus:outline-none focus:border-[#9CA3AF]`}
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
          } rounded-[3px] border border-[#32343A] bg-[#101114] flex items-center justify-center shrink-0 overflow-hidden p-0.5`}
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
            <span className="text-[9px] text-[#6B7280] font-mono">TEX</span>
          )}
        </div>
        <select
          value={texId}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Select texture"
          className={`flex-1 min-w-0 ${
            compact ? 'h-7 px-1.5 text-[11px]' : 'h-8 px-2 text-xs'
          } bg-[#101114] border border-[#2E3036] rounded-[3px] text-white focus:outline-none focus:border-[#9CA3AF]`}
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

  // coordinates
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
        <span className="text-[10px] font-mono text-[#8B93A1]">X</span>
        <input
          type="number"
          step="any"
          value={coords.x}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            onChange({ ...coords, x: Number.isFinite(parsed) ? parsed : 0 });
          }}
          className={`w-full ${
            compact ? 'h-7 px-1.5 text-[11px]' : 'h-8 px-2 text-xs'
          } bg-[#101114] border border-[#2E3036] rounded-[3px] font-mono tabular-nums text-white focus:outline-none focus:border-[#9CA3AF]`}
        />
      </label>
      <label className="flex items-center gap-1">
        <span className="text-[10px] font-mono text-[#8B93A1]">Y</span>
        <input
          type="number"
          step="any"
          value={coords.y}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            onChange({ ...coords, y: Number.isFinite(parsed) ? parsed : 0 });
          }}
          className={`w-full ${
            compact ? 'h-7 px-1.5 text-[11px]' : 'h-8 px-2 text-xs'
          } bg-[#101114] border border-[#2E3036] rounded-[3px] font-mono tabular-nums text-white focus:outline-none focus:border-[#9CA3AF]`}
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
  const [variables, setVariables] = useState<GameVariable[]>([]);
  const [tables, setTables] = useState<GameVariableTable[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const imageAssets = useMemo(
    () => universalAssets.filter((a) => a.kind === 'image'),
    [universalAssets]
  );

  useEffect(() => {
    if (!isOpen) return;
    const normVars = normalizeVariables(project.variables);
    const normTables = normalizeVariableTables(project.variableTables);
    setVariables(normVars);
    setTables(normTables);
    setSelectedTableId(normTables[0]?.id ?? null);
    setSearch('');
  }, [isOpen, project]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const filteredVariables = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return variables;
    return variables.filter((v) => v.name.toLowerCase().includes(q));
  }, [variables, search]);

  const selectedTable = tables.find((t) => t.id === selectedTableId) ?? tables[0] ?? null;

  if (!isOpen) return null;

  const handleAddVariable = () => {
    const idx = variables.length + 1;
    const newVar: GameVariable = {
      id: `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `var_${idx}`,
      type: 'number',
      value: 0,
      savePermanently: false,
    };
    setVariables((prev) => [...prev, newVar]);
  };

  const handleAddTable = () => {
    const idx = tables.length + 1;
    const col1Id = `col-${Date.now()}-1`;
    const newTable: GameVariableTable = {
      id: `tbl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `Table_${idx}`,
      savePermanently: false,
      columns: [
        { id: col1Id, name: 'Value', type: 'number' },
      ],
      rows: [
        { id: `row-${Date.now()}-1`, cells: { [col1Id]: 0 } },
      ],
    };
    setTables((prev) => [...prev, newTable]);
    setSelectedTableId(newTable.id);
    setActiveTab('tables');
  };

  const updateTable = (tableId: string, updater: (t: GameVariableTable) => GameVariableTable) => {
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
        { id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, cells },
      ],
    }));
  };

  const cloudVarCount = variables.filter((v) => v.savePermanently).length;
  const cloudTableCount = tables.filter((t) => t.savePermanently).length;

  const handleSaveAndClose = () => {
    onSave(normalizeVariables(variables), normalizeVariableTables(tables));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center p-3 sm:p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="variables-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden max-h-[92vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A] shrink-0">
          <div className="min-w-0">
            <h2 id="variables-modal-title" className="text-sm font-semibold text-[#F3F4F6] flex items-center gap-2">
              <Database className="w-4 h-4 text-[#93C5FD]" aria-hidden="true" />
              <span>Variables & Tables</span>
              {(cloudVarCount > 0 || cloudTableCount > 0) && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-[#0F2438] border border-[#1D4ED8]/60 text-[10px] font-medium text-[#93C5FD]">
                  <Cloud className="w-3 h-3" aria-hidden="true" />
                  <span>{cloudVarCount + cloudTableCount} Cloud</span>
                </span>
              )}
            </h2>
            <p className="text-[11px] text-[#9CA3AF] truncate">
              {project.name} · Static storage ready for future scripts & Builda Cloud
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#32343A] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Tabs */}
        <div className="grid grid-cols-2 bg-[#18191D] border-b border-[#2D2F35] shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('variables')}
            className={`py-2.5 px-3 inline-flex items-center justify-center gap-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'variables'
                ? 'border-[#E5E7EB] text-white bg-[#23252B]'
                : 'border-transparent text-[#8B93A1] hover:text-white'
            }`}
          >
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Variables ({variables.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('tables')}
            className={`py-2.5 px-3 inline-flex items-center justify-center gap-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'tables'
                ? 'border-[#E5E7EB] text-white bg-[#23252B]'
                : 'border-transparent text-[#8B93A1] hover:text-white'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Variable Tables ({tables.length})</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          {activeTab === 'variables' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search
                    className="w-3.5 h-3.5 text-[#8B93A1] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter variables..."
                    className="w-full h-8 pl-8 pr-2.5 bg-[#141517] border border-[#2E3036] rounded-[3px] text-xs text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddVariable}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New Variable</span>
                </button>
              </div>

              {filteredVariables.length === 0 ? (
                <div className="p-8 bg-[#16181C] border border-[#2C2E35] rounded-[4px] text-center space-y-2">
                  <p className="text-xs font-medium text-white">
                    {variables.length === 0 ? 'No variables created yet' : 'No matching variables'}
                  </p>
                  <p className="text-[11px] text-[#8B93A1]">
                    Create variables for numbers, text, colors, textures, or coordinates.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredVariables.map((v) => (
                    <div
                      key={v.id}
                      className="p-3 bg-[#16181C] border border-[#2D3038] rounded-[4px] grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center"
                    >
                      <div className="md:col-span-3 space-y-1">
                        <span className="block text-[10px] text-[#8B93A1]">Name</span>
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
                          className="w-full h-8 px-2.5 bg-[#101114] border border-[#2E3036] rounded-[3px] text-xs font-mono text-white focus:outline-none focus:border-[#9CA3AF]"
                        />
                      </div>

                      <div className="md:col-span-2 space-y-1">
                        <span className="block text-[10px] text-[#8B93A1]">Type</span>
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
                          className="w-full h-8 px-2 bg-[#101114] border border-[#2E3036] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                        >
                          {VARIABLE_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-4 space-y-1">
                        <span className="block text-[10px] text-[#8B93A1]">Initial Value</span>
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

                      <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-1.5 pt-1 md:pt-4">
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
                          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] border text-[11px] font-medium transition-colors cursor-pointer ${
                            v.savePermanently
                              ? 'bg-[#0F2438] border-[#2563EB] text-[#93C5FD]'
                              : 'bg-[#1F2128] border-[#32343C] text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          {v.savePermanently ? (
                            <Cloud className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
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
                          className="w-8 h-8 flex items-center justify-center rounded-[3px] bg-[#241B1D] hover:bg-[#3A2224] border border-[#522024] text-[#FCA5A5] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Tables List */}
              <div className="lg:col-span-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#D1D5DB]">Tables</span>
                  <button
                    type="button"
                    onClick={handleAddTable}
                    className="inline-flex items-center gap-1 h-7 px-2.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-[11px] font-semibold rounded-[3px] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>New Table</span>
                  </button>
                </div>

                {tables.length === 0 ? (
                  <div className="p-4 bg-[#16181C] border border-[#2C2E35] rounded-[4px] text-center text-[11px] text-[#8B93A1]">
                    No variable tables yet.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {tables.map((t) => {
                      const active = selectedTable?.id === t.id;
                      return (
                        <div
                          key={t.id}
                          onClick={() => setSelectedTableId(t.id)}
                          className={`p-2.5 rounded-[4px] border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                            active
                              ? 'bg-[#262932] border-white'
                              : 'bg-[#16181C] border-[#2C2E35] hover:border-[#4B5563]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-medium text-white truncate">
                                {t.name}
                              </span>
                              {t.savePermanently && (
                                <Cloud className="w-3 h-3 text-[#38BDF8] shrink-0" aria-hidden="true" />
                              )}
                            </div>
                            <div className="text-[10px] text-[#8B93A1] font-mono">
                              {t.columns.length} cols · {t.rows.length} rows
                            </div>
                          </div>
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
                            className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-[#FCA5A5] hover:bg-[#2B1D1F] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Selected Table Editor */}
              <div className="lg:col-span-8">
                {selectedTable ? (
                  <div className="p-3 bg-[#16181C] border border-[#2D3038] rounded-[4px] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#272930]">
                      <input
                        type="text"
                        value={selectedTable.name}
                        onChange={(e) =>
                          updateTable(selectedTable.id, (t) => ({ ...t, name: e.target.value }))
                        }
                        maxLength={40}
                        aria-label="Table name"
                        className="flex-1 min-w-[160px] h-8 px-2.5 bg-[#101114] border border-[#2E3036] rounded-[3px] text-xs font-mono font-semibold text-white focus:outline-none focus:border-[#9CA3AF]"
                      />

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
                          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] border text-[11px] font-medium cursor-pointer ${
                            selectedTable.savePermanently
                              ? 'bg-[#0F2438] border-[#2563EB] text-[#93C5FD]'
                              : 'bg-[#1F2128] border-[#32343C] text-[#9CA3AF] hover:text-white'
                          }`}
                        >
                          {selectedTable.savePermanently ? (
                            <Cloud className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                          ) : (
                            <CloudOff className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>Save Permanently</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAddColumn(selectedTable)}
                          className="inline-flex items-center gap-1 h-8 px-2.5 bg-[#262932] hover:bg-[#313540] border border-[#383C48] rounded-[3px] text-[11px] font-medium text-white cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Column</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleAddRow(selectedTable)}
                          disabled={selectedTable.columns.length === 0}
                          className="inline-flex items-center gap-1 h-8 px-2.5 bg-[#E5E7EB] hover:bg-white disabled:opacity-40 text-[#141517] rounded-[3px] text-[11px] font-semibold cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Row</span>
                        </button>
                      </div>
                    </div>

                    {selectedTable.columns.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#8B93A1]">
                        Add at least one column to define table fields.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left">
                          <thead>
                            <tr className="border-b border-[#2A2D36]">
                              <th className="py-1.5 pr-2 text-[10px] font-mono text-[#8B93A1] w-8">
                                #
                              </th>
                              {selectedTable.columns.map((col) => (
                                <th key={col.id} className="p-1.5 min-w-[155px] align-top">
                                  <div className="p-1.5 bg-[#111216] border border-[#2B2D36] rounded-[3px] space-y-1">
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
                                        className="flex-1 min-w-0 h-6 px-1.5 bg-[#181A20] border border-[#2E3036] rounded-[2px] text-[11px] font-medium text-white focus:outline-none"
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
                                        className="w-6 h-6 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-[#FCA5A5] cursor-pointer shrink-0"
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
                                      className="w-full h-6 px-1.5 bg-[#181A20] border border-[#2E3036] rounded-[2px] text-[10px] text-[#9CA3AF] focus:outline-none"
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
                              <th className="w-8" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#25272F]">
                            {selectedTable.rows.map((row, rIdx) => (
                              <tr key={row.id}>
                                <td className="py-1.5 pr-2 text-[11px] font-mono tabular-nums text-[#8B93A1]">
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
                                <td className="py-1.5 pl-1 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateTable(selectedTable.id, (t) => ({
                                        ...t,
                                        rows: t.rows.filter((r) => r.id !== row.id),
                                      }))
                                    }
                                    aria-label={`Delete row ${rIdx + 1}`}
                                    className="w-7 h-7 inline-flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-[#FCA5A5] hover:bg-[#2B1D1F] cursor-pointer"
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
                  <div className="p-8 bg-[#16181C] border border-[#2C2E35] rounded-[4px] text-center space-y-2">
                    <p className="text-xs font-medium text-white">Select or create a Variable Table</p>
                    <p className="text-[11px] text-[#8B93A1]">
                      Tables can store rows with any combination of Number, Text, Color, Texture, and Coordinates columns.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-[#1A1B1F] border-t border-[#2E3036] flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
          <p className="text-[11px] text-[#8B93A1]">
            Items with <span className="text-[#93C5FD]">Save Permanently</span> sync with Builda Cloud (<code className="font-mono text-[#D1D5DB]">Builda.privateKV</code>) when exported.
          </p>
          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[34px] px-3.5 py-1.5 text-xs font-medium text-[#D1D5DB] hover:text-white bg-[#282A2F] hover:bg-[#32353B] border border-[#383B42] rounded-[3px] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAndClose}
              className="min-h-[34px] px-4 py-1.5 text-xs font-semibold text-[#141517] bg-[#E5E7EB] hover:bg-white rounded-[3px] transition-colors cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
