import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  Package,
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
  const [copiedCommand, setCopiedCommand] = useState(false);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!project) return;
    setCopiedCommand(false);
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

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(BUILDA_AGENT_SETUP_INSTRUCTION);
      setCopiedCommand(true);
      window.setTimeout(() => setCopiedCommand(false), 1800);
    } catch {
      setCopiedCommand(false);
    }
  };

  const showFeedback = (label: string) => {
    setDownloadFeedback(label);
    window.setTimeout(() => setDownloadFeedback(null), 2200);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="builda-export-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A] shrink-0">
          <div className="min-w-0">
            <h2
              id="builda-export-title"
              className="text-sm font-semibold text-[#F3F4F6] truncate"
            >
              Export to builda.game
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

          <div className="p-3 bg-[#141518] border border-[#2E3036] rounded-[4px] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#E5E7EB]">
                Builda.game Setup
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
                onClick={handleCopyCommand}
                className="inline-flex items-center gap-1 h-7 px-2.5 bg-[#25272E] hover:bg-[#32353E] border border-[#383B44] rounded-[3px] text-[11px] font-medium text-white shrink-0 cursor-pointer"
              >
                {copiedCommand ? (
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
              <span>Download Builda Bundle (.zip)</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  downloadStandaloneHtml(project, universalAssets, orientation);
                  showFeedback('Standalone HTML5 file downloaded.');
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
