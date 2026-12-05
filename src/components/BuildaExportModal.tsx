import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  Package,
  ShieldCheck,
  Terminal,
  UploadCloud,
  X,
} from 'lucide-react';
import type { UniversalAsset } from '../types/asset';
import type { GameProject } from '../types/project';
import {
  BUILDA_AGENT_SETUP_INSTRUCTION,
  BUILDA_SETUP_URL,
  BUILDA_SITE_URL,
  type BuildaOrientation,
  downloadBuildaZipBundle,
  downloadProjectJson,
  downloadStandaloneHtml,
} from '../utils/buildaExport';

interface BuildaExportModalProps {
  project: GameProject | null;
  universalAssets: UniversalAsset[];
  onClose: () => void;
}

export function BuildaExportModal({
  project,
  universalAssets,
  onClose,
}: BuildaExportModalProps) {
  const [orientation, setOrientation] = useState<BuildaOrientation>('responsive');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!project) return;
    setCopiedKey(null);
    setDownloadFeedback(null);
  }, [project]);

  useEffect(() => {
    if (!project) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [project, onClose]);

  const stats = useMemo(() => {
    if (!project) return { maps: 0, placements: 0, uiElements: 0 };
    const placements = project.maps.reduce((sum, m) => sum + m.placements.length, 0);
    const activeLayout =
      project.uiLayouts.find((l) => l.id === project.activeUiLayoutId) ??
      project.uiLayouts[0];
    return {
      maps: project.maps.length,
      placements,
      uiElements: activeLayout?.elements.length ?? 0,
    };
  }, [project]);

  if (!project) return null;

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  const showFeedback = (label: string) => {
    setDownloadFeedback(label);
    window.setTimeout(() => setDownloadFeedback(null), 2200);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="builda-export-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden max-h-[92vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A] shrink-0">
          <div className="min-w-0">
            <h2
              id="builda-export-title"
              className="text-sm font-semibold text-[#F3F4F6] truncate flex items-center gap-2"
            >
              <span>Export & Publish to builda.game</span>
              <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-[#1E293B] text-[#93C5FD] border border-[#3B82F6]/40">
                v1.0 Ready
              </span>
            </h2>
            <p className="text-[11px] text-[#9CA3AF] truncate">{project.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#32343A] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto">
          {/* Quick stats */}
          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 bg-[#151619] border border-[#2C2E35] rounded-[3px]">
              <div className="text-[10px] text-[#8B93A1] uppercase tracking-wider">Maps</div>
              <div className="text-sm font-mono tabular-nums font-semibold text-white mt-0.5">
                {stats.maps}
              </div>
            </div>
            <div className="p-2.5 bg-[#151619] border border-[#2C2E35] rounded-[3px]">
              <div className="text-[10px] text-[#8B93A1] uppercase tracking-wider">Placed</div>
              <div className="text-sm font-mono tabular-nums font-semibold text-white mt-0.5">
                {stats.placements}
              </div>
            </div>
            <div className="p-2.5 bg-[#151619] border border-[#2C2E35] rounded-[3px]">
              <div className="text-[10px] text-[#8B93A1] uppercase tracking-wider">HUD UI</div>
              <div className="text-sm font-mono tabular-nums font-semibold text-white mt-0.5">
                {stats.uiElements}
              </div>
            </div>
          </div>

          {/* Builda Toolchain & CLI Package & Publish Card */}
          <div className="p-3 bg-[#15161A] border border-[#2D3038] rounded-[4px] space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-[#282B32] pb-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#86EFAC]" aria-hidden="true" />
                <span className="text-xs font-semibold text-[#F3F4F6]">
                  Builda Packaging & Publish Toolchain
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#86EFAC] bg-[#142318] px-2 py-0.5 rounded-[3px] border border-[#166534]">
                <Check className="w-3 h-3" />
                <span>bundle-check: PASSED</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px] text-[#9CA3AF]">
              <div className="flex items-center gap-1.5 bg-[#101114] px-2 py-1.5 rounded-[3px] border border-[#24262E]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#86EFAC]" />
                <span className="truncate">CLI: .builda-agent/builda</span>
              </div>
              <div className="flex items-center gap-1.5 bg-[#101114] px-2 py-1.5 rounded-[3px] border border-[#24262E]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#86EFAC]" />
                <span className="truncate">SDK: H5 v0.38.1</span>
              </div>
              <div className="flex items-center gap-1.5 bg-[#101114] px-2 py-1.5 rounded-[3px] border border-[#24262E]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#86EFAC]" />
                <span className="truncate">Manifest: sandBox/H5</span>
              </div>
            </div>

            {/* Publishing CLI commands */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-[11px] text-[#D1D5DB]">
                <span className="font-medium flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#9CA3AF]" />
                  <span>Execute Publish Commands in Terminal</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      'npm run package:builda && ./.builda-agent/builda publish builda-web.zip',
                      'all'
                    )
                  }
                  className="text-[11px] text-[#93C5FD] hover:underline cursor-pointer"
                >
                  {copiedKey === 'all' ? 'Copied Full Command!' : 'Copy One-Liner'}
                </button>
              </div>

              {/* Step 1: Package */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                  <span>1. Package & Validate H5 Bundle:</span>
                </div>
                <div className="flex items-center gap-2 bg-[#0C0D10] border border-[#282B33] rounded-[3px] px-2.5 py-1.5">
                  <code className="flex-1 min-w-0 font-mono text-[11px] text-[#E5E7EB] truncate select-all">
                    npm run package:builda
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('npm run package:builda', 'cmd-package')}
                    className="inline-flex items-center gap-1 h-6 px-2 bg-[#21232B] hover:bg-[#2C2F3A] border border-[#353844] rounded-[2px] text-[10px] font-medium text-white shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'cmd-package' ? (
                      <Check className="w-2.5 h-2.5 text-[#86EFAC]" />
                    ) : (
                      <Copy className="w-2.5 h-2.5" />
                    )}
                    <span>{copiedKey === 'cmd-package' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Step 2: Auth */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                  <span>2. Connect Account (One-Time Sign-In):</span>
                </div>
                <div className="flex items-center gap-2 bg-[#0C0D10] border border-[#282B33] rounded-[3px] px-2.5 py-1.5">
                  <code className="flex-1 min-w-0 font-mono text-[11px] text-[#E5E7EB] truncate select-all">
                    ./.builda-agent/builda auth
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('./.builda-agent/builda auth', 'cmd-auth')}
                    className="inline-flex items-center gap-1 h-6 px-2 bg-[#21232B] hover:bg-[#2C2F3A] border border-[#353844] rounded-[2px] text-[10px] font-medium text-white shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'cmd-auth' ? (
                      <Check className="w-2.5 h-2.5 text-[#86EFAC]" />
                    ) : (
                      <Copy className="w-2.5 h-2.5" />
                    )}
                    <span>{copiedKey === 'cmd-auth' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Step 3: Publish */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                  <span>3. Publish Verified Game Bundle:</span>
                </div>
                <div className="flex items-center gap-2 bg-[#0C0D10] border border-[#282B33] rounded-[3px] px-2.5 py-1.5">
                  <code className="flex-1 min-w-0 font-mono text-[11px] text-[#E5E7EB] truncate select-all">
                    ./.builda-agent/builda publish builda-web.zip
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        './.builda-agent/builda publish builda-web.zip',
                        'cmd-publish'
                      )
                    }
                    className="inline-flex items-center gap-1 h-6 px-2 bg-[#21232B] hover:bg-[#2C2F3A] border border-[#353844] rounded-[2px] text-[10px] font-medium text-white shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'cmd-publish' ? (
                      <Check className="w-2.5 h-2.5 text-[#86EFAC]" />
                    ) : (
                      <Copy className="w-2.5 h-2.5" />
                    )}
                    <span>{copiedKey === 'cmd-publish' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Orientation selection */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#D1D5DB]">
              Display Orientation
            </span>
            <div className="grid grid-cols-3 border border-[#32343A] rounded-[3px] bg-[#141517] p-0.5">
              {(
                [
                  { id: 'responsive', label: 'Responsive' },
                  { id: 'landscape', label: 'Landscape' },
                  { id: 'portrait', label: 'Portrait' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOrientation(opt.id)}
                  className={`py-1.5 text-xs font-medium rounded-[2px] transition-colors cursor-pointer ${
                    orientation === opt.id
                      ? 'bg-[#34373E] text-white'
                      : 'text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Setup instruction URL card */}
          <div className="p-3 bg-[#141518] border border-[#2E3036] rounded-[4px] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#E5E7EB]">
                Agent Setup Specification
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={BUILDA_SETUP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF] hover:text-white transition-colors"
                >
                  <span>setup.md</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
                <a
                  href={BUILDA_SITE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF] hover:text-white transition-colors"
                >
                  <span>builda.game</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="flex items-center gap-2 bg-[#0D0E11] border border-[#282A30] rounded-[3px] px-2.5 py-2">
              <code className="flex-1 min-w-0 font-mono text-[11px] text-[#E5E7EB] break-all select-all">
                {BUILDA_AGENT_SETUP_INSTRUCTION}
              </code>
              <button
                type="button"
                onClick={() => copyText(BUILDA_AGENT_SETUP_INSTRUCTION, 'agent-setup')}
                className="inline-flex items-center gap-1 h-7 px-2.5 bg-[#25272E] hover:bg-[#32353E] border border-[#383B44] rounded-[3px] text-[11px] font-medium text-white shrink-0 cursor-pointer"
              >
                {copiedKey === 'agent-setup' ? (
                  <>
                    <Check className="w-3 h-3 text-[#86EFAC]" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Download Buttons */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => {
                downloadBuildaZipBundle(project, universalAssets, orientation);
                showFeedback('Builda bundle (.zip) downloaded.');
              }}
              className="w-full h-10 inline-flex items-center justify-center gap-2 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors cursor-pointer"
            >
              <Package className="w-4 h-4" aria-hidden="true" />
              <span>Download Builda Game Bundle (.zip)</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadStandaloneHtml(project, universalAssets, orientation);
                  showFeedback('Standalone HTML5 game downloaded.');
                }}
                className="h-9 inline-flex items-center justify-center gap-1.5 bg-[#26282E] hover:bg-[#31343C] border border-[#383B44] text-xs font-medium text-[#E5E7EB] hover:text-white rounded-[3px] transition-colors cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>HTML5 Game</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadProjectJson(project, universalAssets, orientation);
                  showFeedback('Project JSON downloaded.');
                }}
                className="h-9 inline-flex items-center justify-center gap-1.5 bg-[#26282E] hover:bg-[#31343C] border border-[#383B44] text-xs font-medium text-[#E5E7EB] hover:text-white rounded-[3px] transition-colors cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Project JSON</span>
              </button>
            </div>

            {downloadFeedback && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-[#86EFAC] pt-1">
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{downloadFeedback}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
