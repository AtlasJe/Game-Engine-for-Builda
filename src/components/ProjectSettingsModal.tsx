import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Gamepad2, Keyboard, LayoutTemplate, Plus, RotateCcw, Settings2, Shield, Trash2, Upload, X } from 'lucide-react';
import type { UniversalAsset } from '../types/asset';
import type {
  GameOrientation,
  GameProject,
  GameTeam,
  GameUiLayout,
  MobileControlsConfig,
  MobileUiVisibility,
  PcKeyBindings,
  TextureFilter,
} from '../types/project';
import { processLogoFile } from '../utils/image';
import { TEAM_COLOR_PALETTE, createGameTeam, normalizeGameTeams } from '../utils/objects';
import {
  DEFAULT_MOBILE_CONTROLS,
  DEFAULT_PC_CONTROLS,
  formatKeyCodeLabel,
} from '../utils/ui';
import { GameUiEditorModal } from './GameUiEditorModal';
import { ProjectThumbnail } from './ProjectThumbnail';
import { UnsavedChangesModal } from './UnsavedChangesModal';

type SettingsTab = 'general' | 'ui' | 'controls' | 'teams';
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
      orientation: GameOrientation;
      logoDataUrl?: string;
      uiLayouts: GameUiLayout[];
      activeUiLayoutId: string;
      pcControls: PcKeyBindings;
      mobileControls: MobileControlsConfig;
      teams: GameTeam[];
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
  const [orientation, setOrientation] = useState<GameOrientation>('responsive');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
  const [uiLayouts, setUiLayouts] = useState<GameUiLayout[]>([]);
  const [activeUiLayoutId, setActiveUiLayoutId] = useState('');
  const [pcControls, setPcControls] = useState<PcKeyBindings>(DEFAULT_PC_CONTROLS);
  const [mobileControls, setMobileControls] =
    useState<MobileControlsConfig>(DEFAULT_MOBILE_CONTROLS);
  const [teams, setTeams] = useState<GameTeam[]>([]);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamColor, setNewTeamColor] = useState<string>(TEAM_COLOR_PALETTE[0]);

  const [isUiEditorOpen, setIsUiEditorOpen] = useState(false);
  const [listeningKey, setListeningKey] = useState<KeyBindingField | null>(null);
  const [error, setError] = useState('');
  const [logoError, setLogoError] = useState('');
  const [baselineJson, setBaselineJson] = useState('');
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState(false);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!project) return;
    const initOrient = project.orientation ?? 'responsive';
    const initLayouts = project.uiLayouts.map((l) => ({
      ...l,
      elements: l.elements.map((el) => ({ ...el })),
    }));
    const initPc = { ...project.pcControls };
    const initMob = { ...project.mobileControls };
    const nextTeams = normalizeGameTeams(project.teams);

    setActiveTab('general');
    setName(project.name);
    setDescription(project.description);
    setTextureFilter(project.textureFilter);
    setOrientation(initOrient);
    setLogoDataUrl(project.logoDataUrl);
    setUiLayouts(initLayouts);
    setActiveUiLayoutId(project.activeUiLayoutId);
    setPcControls(initPc);
    setMobileControls(initMob);
    setTeams(nextTeams);
    setNewTeamName('');
    setNewTeamColor(TEAM_COLOR_PALETTE[nextTeams.length % TEAM_COLOR_PALETTE.length]);
    setIsUiEditorOpen(false);
    setListeningKey(null);
    setError('');
    setLogoError('');
    setShowUnsavedPrompt(false);
    setBaselineJson(
      JSON.stringify({
        name: project.name,
        description: project.description,
        textureFilter: project.textureFilter,
        orientation: initOrient,
        logoDataUrl: project.logoDataUrl,
        uiLayouts: initLayouts,
        activeUiLayoutId: project.activeUiLayoutId,
        pcControls: initPc,
        mobileControls: initMob,
        teams: nextTeams,
      })
    );
  }, [project]);

  const hasUnsavedChanges = useMemo(() => {
    if (!project || !baselineJson) return false;
    return (
      JSON.stringify({
        name,
        description,
        textureFilter,
        orientation,
        logoDataUrl,
        uiLayouts,
        activeUiLayoutId,
        pcControls,
        mobileControls,
        teams,
      }) !== baselineJson
    );
  }, [
    project,
    baselineJson,
    name,
    description,
    textureFilter,
    orientation,
    logoDataUrl,
    uiLayouts,
    activeUiLayoutId,
    pcControls,
    mobileControls,
    teams,
  ]);

  const handleAttemptClose = useCallback(() => {
    if (hasUnsavedChanges) setShowUnsavedPrompt(true);
    else onClose();
  }, [hasUnsavedChanges, onClose]);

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
        if (showUnsavedPrompt) setShowUnsavedPrompt(false);
        else handleAttemptClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [project, isUiEditorOpen, listeningKey, showUnsavedPrompt, handleAttemptClose]);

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

  const commitProjectSettings = (): boolean => {
    const trimmed = name.trim();
    if (!trimmed) {
      setActiveTab('general');
      setError('Project name is required.');
      window.setTimeout(() => nameInputRef.current?.focus(), 20);
      return false;
    }
    onSave(project.id, {
      name: trimmed,
      description: description.trim(),
      textureFilter,
      orientation,
      logoDataUrl,
      uiLayouts,
      activeUiLayoutId,
      pcControls,
      mobileControls,
      teams: normalizeGameTeams(teams),
    });
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    commitProjectSettings();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-settings-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleAttemptClose();
        }}
      >
        <div className="w-full max-w-lg bg-[#171A23] ring-1 ring-white/10 rounded-[28px] overflow-hidden max-h-[90vh] flex flex-col shadow-2xl">
          <div className="flex items-center justify-between px-5 py-4 bg-[#1E222E]/70 border-b border-white/6 shrink-0">
            <h2 id="project-settings-title" className="font-display text-base font-semibold text-white tracking-tight">
              Project Settings{hasUnsavedChanges ? ' *' : ''}
            </h2>
            <button
              type="button"
              onClick={handleAttemptClose}
              aria-label="Close dialog"
              className="m3-motion m3-press w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="px-5 py-2.5 bg-[#151822] border-b border-white/6 shrink-0">
            <div className="grid grid-cols-4 gap-1 p-1 rounded-full bg-[#11131A] ring-1 ring-white/8">
              {(
                [
                  { id: 'general', label: 'General', icon: Settings2 },
                  { id: 'teams', label: 'Teams', icon: Shield },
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
                    className={`m3-motion py-1.5 px-2 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-[#244075] text-[#D6E3FF]'
                        : 'text-[#9CA4BA] hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
            {activeTab === 'general' && (
              <>
                <div className="space-y-2 p-3.5 rounded-2xl bg-[#1E222E] ring-1 ring-white/6">
                  <span className="block text-xs font-medium text-[#C4C9D6]">Project logo</span>
                  <div className="flex items-center gap-3.5">
                    <ProjectThumbnail
                      textureFilter={textureFilter}
                      logoDataUrl={logoDataUrl}
                      projectName={name}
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
                        className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white rounded-full cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{logoDataUrl ? 'Change Logo' : 'Upload Logo'}</span>
                      </button>
                      {logoDataUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoDataUrl(undefined)}
                          className="m3-motion m3-press inline-flex items-center gap-1 h-8 px-3 bg-[#5C1E24]/80 hover:bg-[#70262D] text-xs font-medium text-[#FFDAD6] rounded-full cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {logoError && (
                    <p className="text-xs text-[#FFB4AB]" role="alert">
                      {logoError}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-project-name"
                    className="block text-xs font-medium text-[#C4C9D6]"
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
                    className="w-full px-3.5 py-2.5 bg-[#11131A] border border-white/10 rounded-xl text-sm text-white placeholder:text-[#747B90] focus:outline-none focus:border-[#A8C7FA]"
                  />
                  {error && (
                    <p className="text-xs text-[#FFB4AB]" role="alert">
                      {error}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-project-description"
                    className="block text-xs font-medium text-[#C4C9D6]"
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
                    className="w-full px-3.5 py-2.5 bg-[#11131A] border border-white/10 rounded-xl text-sm text-white placeholder:text-[#747B90] focus:outline-none focus:border-[#A8C7FA]"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#C4C9D6]">
                    Texture Filter
                  </span>
                  <div className="grid grid-cols-2 rounded-full bg-[#11131A] p-1 ring-1 ring-white/8">
                    <button
                      type="button"
                      onClick={() => setTextureFilter('linear')}
                      className={`m3-motion py-1.5 text-xs font-semibold rounded-full cursor-pointer ${
                        textureFilter === 'linear'
                          ? 'bg-[#244075] text-[#D6E3FF]'
                          : 'text-[#9CA4BA] hover:text-white'
                      }`}
                    >
                      Linear
                    </button>
                    <button
                      type="button"
                      onClick={() => setTextureFilter('nearest')}
                      className={`m3-motion py-1.5 text-xs font-semibold rounded-full cursor-pointer ${
                        textureFilter === 'nearest'
                          ? 'bg-[#244075] text-[#D6E3FF]'
                          : 'text-[#9CA4BA] hover:text-white'
                      }`}
                    >
                      Nearest
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#C4C9D6]">
                    Game Orientation
                  </span>
                  <div className="grid grid-cols-3 rounded-full bg-[#11131A] p-1 ring-1 ring-white/8">
                    {(
                      [
                        { id: 'responsive', label: 'Responsive' },
                        { id: 'landscape', label: 'Landscape' },
                        { id: 'portrait', label: 'Vertical' },
                      ] as { id: GameOrientation; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setOrientation(opt.id)}
                        className={`m3-motion py-1.5 text-xs font-semibold rounded-full cursor-pointer ${
                          orientation === opt.id
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'text-[#9CA4BA] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {activeTab === 'ui' && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Active Game UI Layout
                  </h3>
                  <p className="text-xs text-[#9CA4BA] leading-relaxed">
                    Configure on-screen UI layouts here. Multiple layouts can be created and switched later via scripts.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="settings-active-ui" className="block text-xs font-medium text-[#C4C9D6]">
                    Starting UI Layout
                  </label>
                  <select
                    id="settings-active-ui"
                    value={activeLayout?.id ?? ''}
                    onChange={(e) => setActiveUiLayoutId(e.target.value)}
                    className="w-full h-10 px-3 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#A8C7FA]"
                  >
                    {uiLayouts.map((layout) => (
                      <option key={layout.id} value={layout.id}>
                        {layout.name} ({layout.elements.length} elements)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-4 bg-[#1E222E] ring-1 ring-white/6 rounded-2xl flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-semibold text-white truncate">
                      {activeLayout?.name ?? 'Default HUD'}
                    </div>
                    <div className="text-[11px] text-[#9CA4BA]">
                      {activeLayout && activeLayout.elements.length > 0
                        ? `${activeLayout.elements.length} UI elements configured`
                        : 'No UI elements yet'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsUiEditorOpen(true)}
                    className="m3-motion m3-press inline-flex items-center gap-1.5 h-9 px-4 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LayoutTemplate className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open UI Editor</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#C4C9D6]">
                    Touch / UI Overlay Visibility
                  </span>
                  <div className="grid grid-cols-3 rounded-full bg-[#11131A] p-1 ring-1 ring-white/8">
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
                        onClick={() =>
                          setMobileControls((prev) => ({ ...prev, visibility: opt.id }))
                        }
                        className={`m3-motion py-1.5 text-[11px] font-semibold rounded-full cursor-pointer ${
                          mobileControls.visibility === opt.id
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'text-[#9CA4BA] hover:text-white'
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
                  <div className="flex items-center gap-2">
                    <Keyboard className="w-4 h-4 text-[#A8C7FA]" aria-hidden="true" />
                    <h3 className="font-display text-sm font-semibold text-white">
                      PC Keyboard Controls
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPcControls({ ...DEFAULT_PC_CONTROLS });
                      setListeningKey(null);
                    }}
                    className="m3-motion inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                </div>

                <div className="divide-y divide-white/6 ring-1 ring-white/6 rounded-2xl bg-[#1E222E] overflow-hidden">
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
                        className="px-4 py-2.5 flex items-center justify-between gap-3"
                      >
                        <span className="text-xs text-[#DAE2F9]">{item.label}</span>
                        <button
                          type="button"
                          onClick={() => setListeningKey(isListening ? null : item.key)}
                          className={`m3-motion m3-press min-w-[96px] h-8 px-3 rounded-full text-xs font-mono cursor-pointer ${
                            isListening
                              ? 'bg-[#A8C7FA] text-[#062E6F] font-semibold'
                              : 'bg-[#11131A] text-white ring-1 ring-white/10 hover:ring-[#A8C7FA]/50'
                          }`}
                        >
                          {isListening ? 'Press key...' : formatKeyCodeLabel(pcControls[item.key])}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <label className="flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[#1E222E] ring-1 ring-white/6 text-xs text-[#DAE2F9] cursor-pointer">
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
                    className="w-4 h-4 accent-[#A8C7FA] cursor-pointer"
                  />
                </label>

                <div className="text-[11px] text-[#9CA4BA] leading-relaxed">
                  Mobile touch controls (Joystick and Move/Jump buttons) are configured in the Game UI tab.
                </div>
              </div>
            )}

            {activeTab === 'teams' && (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h3 className="font-display text-sm font-semibold text-white">
                    Equipos personalizados
                  </h3>
                  <p className="text-xs text-[#9CA4BA] leading-relaxed">
                    No hay equipos predeterminados. Crea tus propios equipos para usarlos en batallas, colisiones y sensores.
                  </p>
                </div>

                <div className="p-3 bg-[#1E222E] ring-1 ring-white/8 rounded-2xl space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={newTeamColor}
                      onChange={(e) => setNewTeamColor(e.target.value.toUpperCase())}
                      aria-label="Color del nuevo equipo"
                      className="w-9 h-9 bg-transparent border border-white/15 rounded-xl cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={newTeamName}
                      onChange={(e) => setNewTeamName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const trimmed = newTeamName.trim();
                          if (!trimmed) return;
                          const created = createGameTeam(trimmed, newTeamColor);
                          setTeams((prev) => [...prev, created]);
                          setNewTeamName('');
                          setNewTeamColor(
                            TEAM_COLOR_PALETTE[(teams.length + 1) % TEAM_COLOR_PALETTE.length]
                          );
                        }
                      }}
                      placeholder="Nombre del equipo (ej. Enemy, Aliado)..."
                      maxLength={32}
                      className="flex-1 h-9 px-3 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white placeholder:text-[#747B90] focus:outline-none focus:border-[#A8C7FA]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = newTeamName.trim() || `Equipo ${teams.length + 1}`;
                        const created = createGameTeam(trimmed, newTeamColor);
                        setTeams((prev) => [...prev, created]);
                        setNewTeamName('');
                        setNewTeamColor(
                          TEAM_COLOR_PALETTE[(teams.length + 1) % TEAM_COLOR_PALETTE.length]
                        );
                      }}
                      className="m3-motion m3-press inline-flex items-center gap-1 h-9 px-3.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Crear</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {TEAM_COLOR_PALETTE.map((swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setNewTeamColor(swatch)}
                        aria-label={`Elegir color ${swatch}`}
                        style={{ backgroundColor: swatch }}
                        className={`w-5 h-5 rounded-full cursor-pointer ${
                          newTeamColor.toUpperCase() === swatch.toUpperCase()
                            ? 'ring-2 ring-white ring-offset-2 ring-offset-[#1E222E]'
                            : 'ring-1 ring-white/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {teams.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-[#11131A] ring-1 ring-white/8 text-center text-xs text-[#9CA4BA]">
                    Aún no hay equipos creados. Crea uno arriba para asignarlo a tus objetos.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {teams.map((tm) => (
                      <div
                        key={tm.id}
                        className="flex items-center gap-2 px-3 py-2 bg-[#1E222E] ring-1 ring-white/8 rounded-2xl"
                      >
                        <input
                          type="color"
                          value={tm.color}
                          onChange={(e) =>
                            setTeams((prev) =>
                              prev.map((item) =>
                                item.id === tm.id
                                  ? { ...item, color: e.target.value.toUpperCase() }
                                  : item
                              )
                            )
                          }
                          aria-label={`Color de ${tm.name}`}
                          className="w-7 h-7 bg-transparent border border-white/15 rounded-lg cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={tm.name}
                          onChange={(e) =>
                            setTeams((prev) =>
                              prev.map((item) =>
                                item.id === tm.id ? { ...item, name: e.target.value } : item
                              )
                            )
                          }
                          onBlur={() =>
                            setTeams((prev) =>
                              prev.map((item) =>
                                item.id === tm.id
                                  ? { ...item, name: item.name.trim() || 'Equipo' }
                                  : item
                              )
                            )
                          }
                          maxLength={32}
                          aria-label={`Nombre del equipo ${tm.name}`}
                          className="flex-1 min-w-0 h-8 px-2.5 bg-[#11131A] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-[#A8C7FA]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setTeams((prev) => prev.filter((item) => item.id !== tm.id))
                          }
                          aria-label={`Eliminar equipo ${tm.name}`}
                          className="w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-[#FFDAD6] hover:bg-[#5C1E24] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/6">
              <button
                type="button"
                onClick={handleAttemptClose}
                className="m3-motion m3-press h-9 px-4 text-xs font-medium text-[#DAE2F9] hover:text-white bg-[#262B3A] hover:bg-[#303749] rounded-full cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="m3-motion m3-press h-9 px-5 text-xs font-semibold text-[#062E6F] bg-[#A8C7FA] hover:bg-[#C2D8FC] rounded-full cursor-pointer"
              >
                {hasUnsavedChanges ? 'Guardar*' : 'Guardar'}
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
        projectOrientation={orientation}
        onSaveAsset={onSaveAsset}
        onClose={() => setIsUiEditorOpen(false)}
        onApply={(nextLayouts, nextActiveId) => {
          setUiLayouts(nextLayouts);
          setActiveUiLayoutId(nextActiveId);
          setIsUiEditorOpen(false);
        }}
      />

      <UnsavedChangesModal
        isOpen={showUnsavedPrompt}
        targetLabel={`los ajustes de "${name || project.name}"`}
        saveLabel="Guardar y cerrar"
        discardLabel="Salir sin guardar"
        onSaveAndExit={() => {
          commitProjectSettings();
          setShowUnsavedPrompt(false);
        }}
        onDiscard={() => {
          setShowUnsavedPrompt(false);
          onClose();
        }}
        onCancel={() => setShowUnsavedPrompt(false)}
      />
    </>
  );
}
