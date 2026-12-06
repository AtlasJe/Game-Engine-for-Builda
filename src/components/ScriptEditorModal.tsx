import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Backpack,
  Check,
  Code2,
  Copy,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { ObjectScript, ScriptBackpackItem } from '../types/asset';
import {
  addScriptToBackpack,
  cloneObjectScript,
  createObjectScript,
  createObjectScriptFromBackpackItem,
  loadScriptBackpack,
  persistScriptBackpack,
} from '../utils/scripts';

interface ScriptEditorModalProps {
  isOpen: boolean;
  ownerLabel: string;
  scripts: ObjectScript[];
  initialScriptId?: string | null;
  initialShowBackpack?: boolean;
  onChangeScripts: (next: ObjectScript[]) => void;
  onClose: () => void;
}

const SCRIPT_CATEGORIES = [
  { id: 'events', label: 'Events', summary: 'When map starts, touched, or collided' },
  { id: 'motion', label: 'Motion', summary: 'Move, jump, velocity, and camera zoom' },
  { id: 'looks', label: 'Animation & Looks', summary: 'Play animation clip or toggle visibility' },
  { id: 'variables', label: 'Variables', summary: 'Read and modify variables or tables' },
  { id: 'ui', label: 'UI & Touch', summary: 'Check button press or UI decoration touch' },
];

export function ScriptEditorModal({
  isOpen,
  ownerLabel,
  scripts,
  initialScriptId,
  initialShowBackpack = false,
  onChangeScripts,
  onClose,
}: ScriptEditorModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(initialScriptId ?? null);
  const [showBackpack, setShowBackpack] = useState(initialShowBackpack);
  const [backpack, setBackpack] = useState<ScriptBackpackItem[]>(() => loadScriptBackpack());
  const [selectedCategory, setSelectedCategory] = useState(SCRIPT_CATEGORIES[0].id);
  const [editingBackpackId, setEditingBackpackId] = useState<string | null>(null);
  const [backpackDraftName, setBackpackDraftName] = useState('');
  const [backpackNotice, setBackpackNotice] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setBackpack(loadScriptBackpack());
    setShowBackpack(initialShowBackpack);
    setEditingBackpackId(null);
    setBackpackNotice('');
    if (initialScriptId && scripts.some((s) => s.id === initialScriptId)) {
      setSelectedId(initialScriptId);
    } else {
      setSelectedId(scripts[0]?.id ?? null);
    }
  }, [isOpen, initialScriptId, initialShowBackpack, scripts]);

  useEffect(() => {
    if (!isOpen) return;
    if (selectedId && !scripts.some((s) => s.id === selectedId)) {
      setSelectedId(scripts[0]?.id ?? null);
    }
  }, [isOpen, scripts, selectedId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const activeScript = useMemo(
    () => scripts.find((s) => s.id === selectedId) ?? scripts[0] ?? null,
    [scripts, selectedId]
  );

  if (!isOpen) return null;

  const handleAddScript = () => {
    const nextScript = createObjectScript(`Script ${scripts.length + 1}`);
    onChangeScripts([...scripts, nextScript]);
    setSelectedId(nextScript.id);
  };

  const handleUpdateScript = (scriptId: string, updates: Partial<ObjectScript>) => {
    const now = new Date().toISOString();
    onChangeScripts(
      scripts.map((s) => (s.id === scriptId ? { ...s, ...updates, updatedAt: now } : s))
    );
  };

  const handleDuplicateScript = (script: ObjectScript) => {
    const copy = cloneObjectScript(script);
    const idx = scripts.findIndex((s) => s.id === script.id);
    const next = [...scripts];
    next.splice(idx + 1, 0, copy);
    onChangeScripts(next);
    setSelectedId(copy.id);
  };

  const handleMoveScript = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= scripts.length) return;
    const next = [...scripts];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChangeScripts(next);
  };

  const handleDeleteScript = (scriptId: string) => {
    const next = scripts.filter((s) => s.id !== scriptId);
    onChangeScripts(next);
    if (selectedId === scriptId) {
      setSelectedId(next[0]?.id ?? null);
    }
  };

  const handleSaveToBackpack = (script: ObjectScript) => {
    const next = addScriptToBackpack(script, ownerLabel);
    setBackpack(next);
    setShowBackpack(true);
    setBackpackNotice(`Saved "${script.name}" to Backpack`);
    window.setTimeout(() => setBackpackNotice(''), 2200);
  };

  const handleInsertFromBackpack = (item: ScriptBackpackItem) => {
    const created = createObjectScriptFromBackpackItem(item);
    onChangeScripts([...scripts, created]);
    setSelectedId(created.id);
    setBackpackNotice(`Added "${created.name}" to ${ownerLabel}`);
    window.setTimeout(() => setBackpackNotice(''), 2200);
  };

  const handleDeleteBackpackItem = (id: string) => {
    const next = backpack.filter((item) => item.id !== id);
    persistScriptBackpack(next);
    setBackpack(next);
  };

  const handleCommitBackpackRename = (id: string) => {
    const trimmed = backpackDraftName.trim();
    setEditingBackpackId(null);
    if (!trimmed) return;
    const next = backpack.map((item) =>
      item.id === id ? { ...item, name: trimmed } : item
    );
    persistScriptBackpack(next);
    setBackpack(next);
  };

  const activeCategoryMeta =
    SCRIPT_CATEGORIES.find((c) => c.id === selectedCategory) ?? SCRIPT_CATEGORIES[0];

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#0B0C0E] text-[#E5E7EB] flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby="script-editor-title"
    >
      <header className="h-12 px-3 sm:px-4 bg-[#141518] border-b border-[#242730] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close script editor"
            className="w-8 h-8 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#242730] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>

          <Code2 className="w-4 h-4 text-[#9CA3AF] shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex items-center gap-2">
            <h2
              id="script-editor-title"
              className="text-sm font-semibold text-white whitespace-nowrap"
            >
              Scripts
            </h2>
            <span className="text-xs text-[#8B93A1] truncate hidden sm:inline">
              {ownerLabel}
            </span>
          </div>

          {activeScript && (
            <div className="hidden md:flex items-center gap-2 pl-2 ml-1 border-l border-[#242730]">
              <input
                type="text"
                value={activeScript.name}
                onChange={(e) =>
                  handleUpdateScript(activeScript.id, { name: e.target.value })
                }
                aria-label="Active script name"
                maxLength={40}
                className="h-7 w-44 px-2 bg-[#0E1014] border border-[#2C303A] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
              />
              <button
                type="button"
                onClick={() =>
                  handleUpdateScript(activeScript.id, {
                    enabled: !activeScript.enabled,
                  })
                }
                className={`h-7 px-2.5 rounded-[3px] border text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  activeScript.enabled
                    ? 'bg-[#262932] border-[#525866] text-white'
                    : 'bg-[#121317] border-[#272A33] text-[#8B93A1]'
                }`}
              >
                {activeScript.enabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeScript && (
            <button
              type="button"
              onClick={() => handleSaveToBackpack(activeScript)}
              title="Copy active script into Backpack"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 bg-[#1B1D24] hover:bg-[#262932] border border-[#2E323D] rounded-[3px] text-xs text-[#D1D5DB] hover:text-white cursor-pointer whitespace-nowrap"
            >
              <Backpack className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Save to Backpack</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowBackpack((v) => !v)}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[3px] border text-xs font-medium cursor-pointer whitespace-nowrap ${
              showBackpack
                ? 'bg-[#282B34] border-[#6B7280] text-white'
                : 'bg-[#181A20] border-[#2C303A] text-[#D1D5DB] hover:text-white'
            }`}
          >
            <Backpack className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Backpack</span>
            <span className="font-mono tabular-nums text-[11px] text-[#9CA3AF]">
              ({backpack.length})
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] cursor-pointer whitespace-nowrap"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Done</span>
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Sidebar: Scripts on Object & Future Block Categories */}
        <aside className="lg:w-64 bg-[#121317] border-b lg:border-b-0 lg:border-r border-[#22252D] flex flex-col min-h-0 shrink-0 max-h-56 lg:max-h-none">
          <div className="p-3 border-b border-[#22252D] flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
              Object Scripts ({scripts.length})
            </span>
            <button
              type="button"
              onClick={handleAddScript}
              className="inline-flex items-center gap-1 h-7 px-2 bg-[#E5E7EB] hover:bg-white text-[#141517] rounded-[3px] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Add</span>
            </button>
          </div>

          <div className="p-2 space-y-1 overflow-y-auto max-h-48 lg:max-h-64">
            {scripts.length === 0 ? (
              <p className="px-2 py-3 text-[11px] text-[#7D8594]">
                No scripts on this object yet. Add one above or insert from Backpack.
              </p>
            ) : (
              scripts.map((script, idx) => {
                const isSelected = activeScript?.id === script.id;
                return (
                  <div
                    key={script.id}
                    className={`group flex items-center gap-1 px-2 py-1.5 rounded-[3px] border ${
                      isSelected
                        ? 'bg-[#22252E] border-[#4B5563] text-white'
                        : 'bg-[#17191E] border-transparent text-[#D1D5DB] hover:bg-[#1D2027]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(script.id)}
                      className="flex-1 min-w-0 text-left text-xs truncate cursor-pointer"
                    >
                      <span className={script.enabled ? '' : 'line-through text-[#7D8594]'}>
                        {script.name}
                      </span>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleMoveScript(idx, -1)}
                        disabled={idx === 0}
                        title="Move up"
                        aria-label={`Move ${script.name} up`}
                        className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveScript(idx, 1)}
                        disabled={idx === scripts.length - 1}
                        title="Move down"
                        aria-label={`Move ${script.name} down`}
                        className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateScript(script)}
                        title="Duplicate script"
                        aria-label={`Duplicate ${script.name}`}
                        className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-white cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteScript(script.id)}
                        title="Delete script"
                        aria-label={`Delete ${script.name}`}
                        className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#8B93A1] hover:text-[#FCA5A5] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden lg:flex flex-col flex-1 min-h-0 border-t border-[#22252D]">
            <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#8B93A1]">
              Block Palette
            </div>
            <div className="px-2 pb-3 space-y-1 overflow-y-auto">
              {SCRIPT_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`w-full px-2.5 py-2 rounded-[3px] text-left cursor-pointer border ${
                    selectedCategory === cat.id
                      ? 'bg-[#20232B] border-[#3F4554] text-white'
                      : 'bg-transparent border-transparent text-[#9CA3AF] hover:bg-[#191B21] hover:text-white'
                  }`}
                >
                  <div className="text-xs font-medium">{cat.label}</div>
                  <div className="text-[10px] text-[#7D8594] mt-0.5 leading-snug">
                    {cat.summary}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Center Script Workspace */}
        <main
          className="flex-1 min-h-0 relative overflow-auto bg-[#0D0E12] p-6 flex items-center justify-center"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          {activeScript ? (
            <div className="w-full max-w-lg bg-[#14161B] border border-[#262933] rounded-[4px] p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#22252D]">
                <div className="min-w-0 flex-1 space-y-2">
                  <label
                    htmlFor="center-script-name"
                    className="block text-[11px] text-[#8B93A1]"
                  >
                    Script Name
                  </label>
                  <input
                    id="center-script-name"
                    type="text"
                    value={activeScript.name}
                    onChange={(e) =>
                      handleUpdateScript(activeScript.id, { name: e.target.value })
                    }
                    maxLength={40}
                    className="w-full h-8 px-2.5 bg-[#0E1014] border border-[#2C303A] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                  />
                </div>
                <div className="pt-5 flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateScript(activeScript.id, {
                        enabled: !activeScript.enabled,
                      })
                    }
                    className={`h-8 px-2.5 rounded-[3px] border text-xs font-medium cursor-pointer ${
                      activeScript.enabled
                        ? 'bg-[#262932] border-[#525866] text-white'
                        : 'bg-[#101216] border-[#272A33] text-[#8B93A1]'
                    }`}
                  >
                    {activeScript.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>

              <div className="bg-[#0F1116] border border-dashed border-[#2C303B] rounded-[4px] p-5 text-center space-y-2">
                <div className="text-xs font-semibold text-white">
                  {activeCategoryMeta.label} Blocks — Coming Soon
                </div>
                <p className="text-[11px] text-[#8B93A1] leading-relaxed max-w-md mx-auto">
                  The script editor shell is ready. Visual logic blocks for{' '}
                  {activeCategoryMeta.label.toLowerCase()} ({activeCategoryMeta.summary.toLowerCase()})
                  are not added yet. You can create, organize, copy, and store scripts in your Backpack now.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDuplicateScript(activeScript)}
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 bg-[#1B1D24] hover:bg-[#252832] border border-[#2D313C] rounded-[3px] text-xs text-[#D1D5DB] hover:text-white cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Duplicate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveToBackpack(activeScript)}
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 bg-[#1B1D24] hover:bg-[#252832] border border-[#2D313C] rounded-[3px] text-xs text-[#D1D5DB] hover:text-white cursor-pointer"
                  >
                    <Backpack className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save to Backpack</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleDeleteScript(activeScript.id)}
                  className="inline-flex items-center gap-1 h-8 px-2.5 bg-[#181A20] hover:bg-[#2B1D1F] border border-[#2D313C] hover:border-[#7F1D1D] rounded-[3px] text-xs text-[#9CA3AF] hover:text-[#FCA5A5] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-md bg-[#14161B] border border-[#262933] rounded-[4px] p-6 text-center space-y-3">
              <Code2 className="w-7 h-7 text-[#6B7280] mx-auto" aria-hidden="true" />
              <div className="text-sm font-semibold text-white">No Script Selected</div>
              <p className="text-xs text-[#8B93A1] leading-relaxed">
                Create a script for {ownerLabel} or insert a saved script from your Script Backpack.
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleAddScript}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New Script</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBackpack(true)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#1D2027] hover:bg-[#262932] border border-[#2E323D] text-xs text-white rounded-[3px] cursor-pointer"
                >
                  <Backpack className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Backpack</span>
                </button>
              </div>
            </div>
          )}
        </main>

        {/* Right Drawer: Script Backpack (Reusable Clipboard) */}
        {showBackpack && (
          <aside className="lg:w-72 bg-[#121317] border-t lg:border-t-0 lg:border-l border-[#22252D] flex flex-col min-h-0 shrink-0 max-h-64 lg:max-h-none">
            <div className="px-3 py-2.5 border-b border-[#22252D] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Backpack className="w-3.5 h-3.5 text-[#D1D5DB] shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-white truncate">
                  Script Backpack
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowBackpack(false)}
                aria-label="Close Backpack drawer"
                className="w-6 h-6 flex items-center justify-center rounded-[3px] text-[#8B93A1] hover:text-white hover:bg-[#22252D] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="px-3 py-2 border-b border-[#22252D] text-[11px] text-[#8B93A1] leading-snug">
              Shared script clipboard across all objects and maps.
            </div>

            {backpackNotice && (
              <div className="mx-3 mt-2 px-2.5 py-1.5 bg-[#1E222B] border border-[#3B4252] rounded-[3px] text-[11px] text-[#E5E7EB]">
                {backpackNotice}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {backpack.length === 0 ? (
                <p className="text-[11px] text-[#7D8594] py-4 text-center">
                  Backpack is empty. Save any script here to reuse it on other objects.
                </p>
              ) : (
                backpack.map((item) => (
                  <div
                    key={item.id}
                    className="p-2.5 bg-[#17191F] border border-[#262A34] rounded-[3px] space-y-2"
                  >
                    {editingBackpackId === item.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={backpackDraftName}
                          onChange={(e) => setBackpackDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleCommitBackpackRename(item.id);
                            if (e.key === 'Escape') setEditingBackpackId(null);
                          }}
                          autoFocus
                          maxLength={40}
                          className="flex-1 h-7 px-2 bg-[#0E1014] border border-[#4B5563] rounded-[3px] text-xs text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleCommitBackpackRename(item.id)}
                          aria-label="Save Backpack script name"
                          className="w-7 h-7 flex items-center justify-center rounded-[3px] bg-[#282B34] text-white cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-white truncate">
                            {item.name}
                          </div>
                          {item.sourceObjectName && (
                            <div className="text-[10px] text-[#7D8594] truncate">
                              From: {item.sourceObjectName}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBackpackId(item.id);
                              setBackpackDraftName(item.name);
                            }}
                            title="Rename in Backpack"
                            aria-label={`Rename ${item.name}`}
                            className="w-6 h-6 flex items-center justify-center rounded-[3px] text-[#8B93A1] hover:text-white hover:bg-[#242730] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBackpackItem(item.id)}
                            title="Remove from Backpack"
                            aria-label={`Remove ${item.name} from Backpack`}
                            className="w-6 h-6 flex items-center justify-center rounded-[3px] text-[#8B93A1] hover:text-[#FCA5A5] hover:bg-[#2B1D1F] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => handleInsertFromBackpack(item)}
                      className="w-full h-7 px-2 bg-[#23262F] hover:bg-[#2E323E] border border-[#343844] rounded-[3px] text-[11px] font-medium text-white cursor-pointer"
                    >
                      Insert Copy into {ownerLabel}
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
