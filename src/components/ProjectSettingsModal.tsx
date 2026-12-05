import { useEffect, useRef, useState } from 'react';
import { Gamepad2, Keyboard, LayoutTemplate, RotateCcw, Settings2, Trash2, Upload, X } from 'lucide-react';
import type { UniversalAsset } from '../types/asset';
import type {
  GameProject,
  GameUiLayout,
  MobileControlsConfig,
  MobileUiVisibility,
  PcKeyBindings,
  TextureFilter,
} from '../types/project';
import { processLogoFile } from '../utils/image';
import {
  DEFAULT_MOBILE_CONTROLS,
  DEFAULT_PC_CONTROLS,
  formatKeyCodeLabel,
} from '../utils/ui';
import { GameUiEditorModal } from './GameUiEditorModal';
import { ProjectThumbnail } from './ProjectThumbnail';

type SettingsTab = 'general' | 'ui' | 'controls';
type KeyBindingField = 'left' | 'right' | 'up' | 'down' | 'jump';

interface ProjectSettingsModalProps {
  project: GameProject | null;
  universalAssets: UniversalAsset[];
  onSaveAsset: (asset: UniversalAsset) => Promise<void> | void;
  onClose: () => void;
  onSave: (
    projectId: string,
    updates: {
      name: string;
      description: string;
      textureFilter: TextureFilter;
      logoDataUrl?: string;
      uiLayouts: GameUiLayout[];
      activeUiLayoutId: string;
      pcControls: PcKeyBindings;
      mobileControls: MobileControlsConfig;
    }
  ) => void;
}

export function ProjectSettingsModal({
  project,
  universalAssets,
  onSaveAsset,
  onClose,
  onSave,
}: ProjectSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [textureFilter, setTextureFilter] = useState<TextureFilter>('nearest');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
  const [uiLayouts, setUiLayouts] = useState<GameUiLayout[]>([]);
  const [activeUiLayoutId, setActiveUiLayoutId] = useState('');
  const [pcControls, setPcControls] = useState<PcKeyBindings>(DEFAULT_PC_CONTROLS);
  const [mobileControls, setMobileControls] =
    useState<MobileControlsConfig>(DEFAULT_MOBILE_CONTROLS);

  const [isUiEditorOpen, setIsUiEditorOpen] = useState(false);
  const [listeningKey, setListeningKey] = useState<KeyBindingField | null>(null);
  const [error, setError] = useState('');
  const [logoError, setLogoError] = useState('');

  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!project) return;
    setActiveTab('general');
    setName(project.name);
    setDescription(project.description);
    setTextureFilter(project.textureFilter);
    setLogoDataUrl(project.logoDataUrl);
    setUiLayouts(
      project.uiLayouts.map((l) => ({
        ...l,
        elements: l.elements.map((el) => ({ ...el })),
      }))
    );
    setActiveUiLayoutId(project.activeUiLayoutId);
    setPcControls({ ...project.pcControls });
    setMobileControls({ ...project.mobileControls });
    setIsUiEditorOpen(false);
    setListeningKey(null);
    setError('');
    setLogoError('');
  }, [project]);

  useEffect(() => {
    if (!project || isUiEditorOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (listeningKey) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key !== 'Escape') {
          setPcControls((prev) => ({ ...prev, [listeningKey]: e.code }));
        }
        setListeningKey(null);
        return;
      }
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [project, isUiEditorOpen, listeningKey, onClose]);

  if (!project) return null;

  const activeLayout =
    uiLayouts.find((l) => l.id === activeUiLayoutId) ?? uiLayouts[0] ?? null;

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError('');
    try {
      const processed = await processLogoFile(file);
      setLogoDataUrl(processed);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Failed to upload logo.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setActiveTab('general');
      setError('Project name is required.');
      window.setTimeout(() => nameInputRef.current?.focus(), 20);
      return;
    }
    onSave(project.id, {
      name: trimmed,
      description: description.trim(),
      textureFilter,
      logoDataUrl,
      uiLayouts,
      activeUiLayoutId,
      pcControls,
      mobileControls,
    });
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-settings-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full max-w-lg bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden max-h-[90vh] flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A] shrink-0">
            <h2 id="project-settings-title" className="text-sm font-semibold text-[#F3F4F6]">
              Project Settings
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

          <div className="grid grid-cols-3 bg-[#18191D] border-b border-[#2D2F35] shrink-0">
            {(
              [
                { id: 'general', label: 'General', icon: Settings2 },
                { id: 'ui', label: 'Game UI', icon: LayoutTemplate },
                { id: 'controls', label: 'Controls', icon: Gamepad2 },
              ] as { id: SettingsTab; label: string; icon: typeof Settings2 }[]
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setListeningKey(null);
                  }}
                  className={`py-2.5 px-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id
                      ? 'border-[#E5E7EB] text-white bg-[#23252B]'
                      : 'border-transparent text-[#8B93A1] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
            {activeTab === 'general' && (
              <>
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#D1D5DB]">Project logo</span>
                  <div className="flex items-center gap-3">
                    <ProjectThumbnail
                      textureFilter={textureFilter}
                      logoDataUrl={logoDataUrl}
                      alt={name || 'Project logo'}
                      className="w-20 h-14 shrink-0"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleLogoChange}
                        className="hidden"
                        aria-label="Upload project logo"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#282A2F] hover:bg-[#32353B] border border-[#383B42] text-xs font-medium text-[#E5E7EB] hover:text-white rounded-[3px] transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{logoDataUrl ? 'Change Logo' : 'Upload Logo'}</span>
                      </button>
                      {logoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoDataUrl(undefined)}
                          className="inline-flex items-center gap-1 h-8 px-2.5 bg-[#24262B] hover:bg-[#3A2224] border border-[#32343A] hover:border-[#7F1D1D] text-xs text-[#D1D5DB] hover:text-[#FCA5A5] rounded-[3px] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {logoError && (
                    <p className="text-xs text-[#F87171]" role="alert">
                      {logoError}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-project-name"
                    className="block text-xs font-medium text-[#D1D5DB]"
                  >
                    Rename project
                  </label>
                  <input
                    ref={nameInputRef}
                    id="settings-project-name"
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Project name"
                    maxLength={60}
                    className="w-full px-3 py-2 bg-[#141517] border border-[#32343A] rounded-[3px] text-sm text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
                  />
                  {error && (
                    <p className="text-xs text-[#F87171]" role="alert">
                      {error}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-project-description"
                    className="block text-xs font-medium text-[#D1D5DB]"
                  >
                    Description (optional)
                  </label>
                  <input
                    id="settings-project-description"
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Project notes"
                    maxLength={120}
                    className="w-full px-3 py-2 bg-[#141517] border border-[#32343A] rounded-[3px] text-sm text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#D1D5DB]">
                    Texture Filter
                  </span>
                  <div className="grid grid-cols-2 border border-[#32343A] rounded-[3px] bg-[#141517] p-0.5">
                    <button
                      type="button"
                      onClick={() => setTextureFilter('linear')}
                      className={`py-1.5 text-xs font-medium rounded-[2px] transition-colors cursor-pointer ${
                        textureFilter === 'linear'
                          ? 'bg-[#34373E] text-white'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      Linear
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextureFilter('nearest')}
                      className={`py-1.5 text-xs font-medium rounded-[2px] transition-colors cursor-pointer ${
                        textureFilter === 'nearest'
                          ? 'bg-[#34373E] text-white'
                          : 'text-[#9CA3AF] hover:text-white'
                      }`}
                    >
                      Nearest
                    </button>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'ui' && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-white">
                    Active Game UI Layout
                  </h3>
                  <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                    Configure on-screen UI layouts here. Multiple layouts can be created and switched later via scripts.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="settings-active-ui" className="block text-xs font-medium text-[#D1D5DB]">
                    Starting UI Layout
                  </label>
                  <select
                    id="settings-active-ui"
                    value={activeLayout?.id ?? ''}
                    onChange={(e) => setActiveUiLayoutId(e.target.value)}
                    className="w-full h-9 px-2.5 bg-[#141517] border border-[#32343A] rounded-[3px] text-xs text-white focus:outline-none focus:border-[#9CA3AF]"
                  >
                    {uiLayouts.map((layout) => (
                      <option key={layout.id} value={layout.id}>
                        {layout.name} ({layout.elements.length} elements)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-3.5 bg-[#16181C] border border-[#2D3038] rounded-[4px] flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-medium text-white truncate">
                      {activeLayout?.name ?? 'Default HUD'}
                    </div>
                    <div className="text-[11px] text-[#8B93A1]">
                      {activeLayout && activeLayout.elements.length > 0
                        ? `${activeLayout.elements.length} UI elements configured`
                        : 'No UI elements yet'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsUiEditorOpen(true)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open UI Editor</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#D1D5DB]">
                    Touch / UI Overlay Visibility
                  </span>
                  <div className="grid grid-cols-3 border border-[#32343A] rounded-[3px] bg-[#141517] p-0.5">
                    {(
                      [
                        { id: 'always', label: 'Always Show' },
                        { id: 'touch-only', label: 'Touch Only' },
                        { id: 'hidden', label: 'Hidden' },
                      ] as { id: MobileUiVisibility; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setMobileControls({ uiVisibility: opt.id })}
                        className={`py-1.5 text-[11px] font-medium rounded-[2px] transition-colors cursor-pointer ${
                          mobileControls.uiVisibility === opt.id
                            ? 'bg-[#34373E] text-white'
                            : 'text-[#9CA3AF] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'controls' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Keyboard className="w-3.5 h-3.5 text-[#D1D5DB]" aria-hidden="true" />
                    <h3 className="text-xs font-semibold text-white">
                      PC Keyboard Controls
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPcControls({ ...DEFAULT_PC_CONTROLS });
                      setListeningKey(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF] hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                </div>

                <div className="divide-y divide-[#292B31] border border-[#2D3038] rounded-[4px] bg-[#16181C]">
                  {(
                    [
                      { key: 'left', label: 'Move Left' },
                      { key: 'right', label: 'Move Right' },
                      { key: 'up', label: 'Move Up (Top-Down)' },
                      { key: 'down', label: 'Move Down (Top-Down)' },
                      { key: 'jump', label: 'Jump (Platformer only)' },
                    ] as { key: KeyBindingField; label: string }[]
                  ).map((item) => {
                    const isListening = listeningKey === item.key;
                    return (
                      <div
                        key={item.key}
                        className="px-3 py-2 flex items-center justify-between gap-3"
                      >
                        <span className="text-xs text-[#D1D5DB]">{item.label}</span>
                        <button
                          type="button"
                          onClick={() => setListeningKey(isListening ? null : item.key)}
                          className={`min-w-[88px] h-7 px-2.5 rounded-[3px] border text-xs font-mono transition-colors cursor-pointer ${
                            isListening
                              ? 'bg-[#E5E7EB] text-[#141517] border-white font-semibold'
                              : 'bg-[#101114] text-white border-[#34363C] hover:border-[#6B7280]'
                          }`}
                        >
                          {isListening ? 'Press key...' : formatKeyCodeLabel(pcControls[item.key])}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <label className="flex items-center justify-between text-xs text-[#D1D5DB] cursor-pointer pt-1">
                  <span>Also allow Arrow Keys on PC</span>
                  <input
                    type="checkbox"
                    checked={pcControls.alsoUseArrowKeys}
                    onChange={(e) =>
                      setPcControls((prev) => ({
                        ...prev,
                        alsoUseArrowKeys: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#E5E7EB] cursor-pointer"
                  />
                </label>

                <div className="pt-2 border-t border-[#2A2C32] text-[11px] text-[#8B93A1] leading-relaxed">
                  Mobile touch controls (Joystick and Move/Jump buttons) are configured in the Game UI tab.
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#2E3036]">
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
                Save
              </button>
            </div>
          </form>
        </div>
      </div>

      <GameUiEditorModal
        isOpen={isUiEditorOpen}
        uiLayouts={uiLayouts}
        activeUiLayoutId={activeUiLayoutId}
        allAssets={universalAssets}
        textureFilter={textureFilter}
        onSaveAsset={onSaveAsset}
        onClose={() => setIsUiEditorOpen(false)}
        onApply={(nextLayouts, nextActiveId) => {
          setUiLayouts(nextLayouts);
          setActiveUiLayoutId(nextActiveId);
          setIsUiEditorOpen(false);
        }}
      />
    </>
  );
}
