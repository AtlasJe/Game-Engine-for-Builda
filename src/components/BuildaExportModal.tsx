import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  KeyRound,
  Loader2,
  Package,
  RefreshCw,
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
  generateBuildaManifest,
  generateStandaloneHtml,
  serializeProjectForRuntime,
} from '../utils/buildaExport';

interface BuildaExportModalProps {
  project: GameProject | null;
  universalAssets: UniversalAsset[];
  onClose: () => void;
}

interface BuildaServerStatus {
  available: boolean;
  cliInstalled: boolean;
  version?: string;
  sdkVersion?: string;
  engine?: string;
  authAuthorized?: boolean;
  gameId?: string | null;
  appZipBytes?: number | null;
  gameZipBytes?: number | null;
  error?: string;
}

interface BuildaAuthPayload {
  status?: string;
  authorizationUrl?: string;
  authorizationCode?: string;
  activationUrl?: string;
  expiresInMinutes?: number;
}

interface BuildaDraftInfo {
  gameId?: string | null;
  version?: string | null;
  bundleVersion?: string | null;
  orientation?: string | null;
}

export function BuildaExportModal({
  project,
  universalAssets,
  onClose,
}: BuildaExportModalProps) {
  const [orientation, setOrientation] = useState<BuildaOrientation>('responsive');
  const [publishTarget, setPublishTarget] = useState<'project' | 'app'>('project');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);

  const [serverStatus, setServerStatus] = useState<BuildaServerStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [runningAction, setRunningAction] = useState<'package' | 'auth' | 'publish' | null>(null);
  const [cliLogs, setCliLogs] = useState<string[]>([]);
  const [pendingAuth, setPendingAuth] = useState<BuildaAuthPayload | null>(null);
  const [publishSuccess, setPublishSuccess] = useState<BuildaDraftInfo | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastCheckedZipBytes, setLastCheckedZipBytes] = useState<number | null>(null);

  const fetchStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch('/api/builda/status');
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) {
        setServerStatus({ available: false, cliInstalled: false });
        return;
      }
      const data = (await res.json()) as BuildaServerStatus;
      setServerStatus(data);
    } catch {
      setServerStatus({ available: false, cliInstalled: false });
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!project) return;
    setCopiedKey(null);
    setDownloadFeedback(null);
    setCliLogs([]);
    setPendingAuth(null);
    setPublishSuccess(null);
    setActionError(null);
    setLastCheckedZipBytes(null);
    void fetchStatus();
  }, [project, fetchStatus]);

  useEffect(() => {
    if (!project) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [project, onClose]);

  const stats = useMemo(() => {
    if (!project) return { maps: 0, placements: 0, uiElements: 0, cloudSaves: 0 };
    const placements = project.maps.reduce((sum, m) => sum + m.placements.length, 0);
    const activeLayout =
      project.uiLayouts.find((l) => l.id === project.activeUiLayoutId) ??
      project.uiLayouts[0];
    const cloudVars = (project.variables ?? []).filter((v) => v.savePermanently).length;
    const cloudTables = (project.variableTables ?? []).filter((t) => t.savePermanently).length;
    return {
      maps: project.maps.length,
      placements,
      uiElements: activeLayout?.elements.length ?? 0,
      cloudSaves: cloudVars + cloudTables,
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

  const buildRequestPayload = () => {
    if (publishTarget === 'app') {
      return { target: 'app' as const };
    }
    const html = generateStandaloneHtml(project, universalAssets, orientation);
    const runtimePayload = serializeProjectForRuntime(project, universalAssets, orientation);
    const manifest = generateBuildaManifest(project, orientation);
    return {
      target: 'project' as const,
      html,
      projectJson: JSON.stringify(runtimePayload, null, 2),
      manifest,
    };
  };

  const handleRunPackage = async () => {
    setRunningAction('package');
    setActionError(null);
    setPublishSuccess(null);
    setCliLogs(['Executing Builda packaging and bundle-check...']);
    try {
      const res = await fetch('/api/builda/package', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildRequestPayload()),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        bundleBytes?: number | null;
        logs?: string[];
        error?: string;
      };
      if (Array.isArray(data.logs) && data.logs.length > 0) {
        setCliLogs(data.logs);
      }
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Packaging or bundle-check failed.');
      } else {
        setLastCheckedZipBytes(data.bundleBytes ?? null);
        await fetchStatus();
      }
    } catch {
      setActionError('Could not reach local Builda CLI runner server.');
    } finally {
      setRunningAction(null);
    }
  };

  const handleRunAuth = async () => {
    setRunningAction('auth');
    setActionError(null);
    try {
      const res = await fetch('/api/builda/auth', { method: 'POST' });
      const data = (await res.json()) as {
        ok?: boolean;
        authorized?: boolean;
        auth?: BuildaAuthPayload | null;
        logs?: string[];
        error?: string;
      };
      if (Array.isArray(data.logs) && data.logs.length > 0) {
        setCliLogs(data.logs);
      }
      if (data.authorized) {
        setPendingAuth(null);
        await fetchStatus();
      } else if (data.auth?.authorizationUrl) {
        setPendingAuth(data.auth);
      } else if (!data.ok) {
        setActionError(data.error || 'Failed to initiate Builda authorization.');
      }
    } catch {
      setActionError('Could not reach local Builda CLI runner server.');
    } finally {
      setRunningAction(null);
    }
  };

  const handleRunPublish = async () => {
    setRunningAction('publish');
    setActionError(null);
    setPublishSuccess(null);
    setCliLogs(['Running package, bundle-check, and Builda publish...']);
    try {
      const res = await fetch('/api/builda/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildRequestPayload()),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        needsAuth?: boolean;
        auth?: BuildaAuthPayload | null;
        bundleBytes?: number | null;
        draftInfo?: BuildaDraftInfo;
        logs?: string[];
        error?: string;
      };
      if (Array.isArray(data.logs) && data.logs.length > 0) {
        setCliLogs(data.logs);
      }
      if (typeof data.bundleBytes === 'number') {
        setLastCheckedZipBytes(data.bundleBytes);
      }
      if (data.needsAuth) {
        setPendingAuth(data.auth ?? null);
        await fetchStatus();
        return;
      }
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Publish command failed. See logs below.');
      } else {
        setPendingAuth(null);
        setPublishSuccess(data.draftInfo ?? {});
        await fetchStatus();
      }
    } catch {
      setActionError('Could not reach local Builda CLI runner server.');
    } finally {
      setRunningAction(null);
    }
  };

  const runnerReady = Boolean(serverStatus?.available && serverStatus?.cliInstalled);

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
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#1E293B] text-[#93C5FD] border border-[#3B82F6]/40">
                H5 SDK 0.38.1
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
          <div className="grid grid-cols-4 gap-2">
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
            <div className="p-2.5 bg-[#151619] border border-[#2C2E35] rounded-[3px]">
              <div className="text-[10px] text-[#8B93A1] uppercase tracking-wider">Cloud KV</div>
              <div className="text-sm font-mono tabular-nums font-semibold text-[#86EFAC] mt-0.5">
                {stats.cloudSaves}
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

          {/* Direct Builda CLI Runner Panel */}
          <div className="p-3 bg-[#15161A] border border-[#2D3038] rounded-[4px] space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-[#282B32] pb-2">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#86EFAC]" aria-hidden="true" />
                <span className="text-xs font-semibold text-[#F3F4F6]">
                  Builda Packaging & Publish Runner
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchStatus()}
                disabled={statusLoading}
                className="inline-flex items-center gap-1 text-[11px] text-[#9CA3AF] hover:text-white cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${statusLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {runnerReady ? (
              <>
                <div className="grid grid-cols-3 gap-1.5 text-[11px] text-[#9CA3AF]">
                  <div className="flex items-center gap-1.5 bg-[#101114] px-2 py-1.5 rounded-[3px] border border-[#24262E]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#86EFAC]" />
                    <span className="truncate">CLI v{serverStatus?.version ?? '0.4.188'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-[#101114] px-2 py-1.5 rounded-[3px] border border-[#24262E]">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        serverStatus?.authAuthorized ? 'bg-[#86EFAC]' : 'bg-[#FBBF24]'
                      }`}
                    />
                    <span className="truncate">
                      {serverStatus?.authAuthorized ? 'Account Linked' : 'Auth Needed'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-[#101114] px-2 py-1.5 rounded-[3px] border border-[#24262E]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#86EFAC]" />
                    <span className="truncate">
                      {lastCheckedZipBytes
                        ? `${Math.round(lastCheckedZipBytes / 1024)} KB OK`
                        : serverStatus?.gameId
                        ? `ID: ${serverStatus.gameId}`
                        : 'Ready'}
                    </span>
                  </div>
                </div>

                {/* Target selector: Current Game vs Forja App */}
                <div className="space-y-1">
                  <span className="block text-[11px] text-[#9CA3AF]">Publish Target</span>
                  <div className="grid grid-cols-2 border border-[#2C2E35] rounded-[3px] bg-[#101114] p-0.5">
                    <button
                      type="button"
                      onClick={() => setPublishTarget('project')}
                      className={`py-1 text-[11px] font-medium rounded-[2px] transition-colors cursor-pointer ${
                        publishTarget === 'project'
                          ? 'bg-[#2C303A] text-white'
                          : 'text-[#8B93A1] hover:text-white'
                      }`}
                    >
                      This Game ({project.name})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPublishTarget('app')}
                      className={`py-1 text-[11px] font-medium rounded-[2px] transition-colors cursor-pointer ${
                        publishTarget === 'app'
                          ? 'bg-[#2C303A] text-white'
                          : 'text-[#8B93A1] hover:text-white'
                      }`}
                    >
                      Forja Engine Build (dist/)
                    </button>
                  </div>
                </div>

                {/* Real Command Execution Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={runningAction !== null}
                    onClick={() => void handleRunPackage()}
                    className="h-9 inline-flex items-center justify-center gap-1.5 bg-[#252831] hover:bg-[#303440] border border-[#3B3F4C] text-xs font-medium text-white rounded-[3px] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {runningAction === 'package' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Package className="w-3.5 h-3.5" />
                    )}
                    <span>1. Package & Verify</span>
                  </button>

                  <button
                    type="button"
                    disabled={runningAction !== null}
                    onClick={() => void handleRunPublish()}
                    className="h-9 inline-flex items-center justify-center gap-1.5 bg-[#E5E7EB] hover:bg-white text-[#141517] text-xs font-semibold rounded-[3px] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {runningAction === 'publish' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5" />
                    )}
                    <span>2. Package & Publish Draft</span>
                  </button>
                </div>

                {!serverStatus?.authAuthorized && !pendingAuth && (
                  <button
                    type="button"
                    disabled={runningAction !== null}
                    onClick={() => void handleRunAuth()}
                    className="w-full h-8 inline-flex items-center justify-center gap-1.5 bg-[#1B1E26] hover:bg-[#242834] border border-[#353B4B] text-[11px] font-medium text-[#93C5FD] rounded-[3px] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {runningAction === 'auth' ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <KeyRound className="w-3 h-3" />
                    )}
                    <span>Connect Builda Account (Get Sign-In Link)</span>
                  </button>
                )}

                {/* Pending Builda Auth Prompt */}
                {pendingAuth?.authorizationUrl && (
                  <div className="p-2.5 bg-[#1A1C24] border border-[#3B82F6]/50 rounded-[3px] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#93C5FD]">
                        Authorize Builda Account
                      </span>
                      {pendingAuth.authorizationCode && (
                        <span className="text-[11px] font-mono bg-[#0F172A] text-white px-2 py-0.5 rounded border border-[#3B82F6]/40">
                          Code: {pendingAuth.authorizationCode}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#D1D5DB] leading-relaxed">
                      Open the sign-in link below to authorize this workspace, then click Verify & Publish.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={pendingAuth.authorizationUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#2563EB] hover:bg-[#3B82F6] text-white text-xs font-semibold rounded-[3px]"
                      >
                        <span>Open Builda Sign-In</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        disabled={runningAction !== null}
                        onClick={() => void handleRunPublish()}
                        className="inline-flex items-center gap-1.5 h-8 px-3 bg-[#252831] hover:bg-[#323642] border border-[#454A59] text-white text-xs font-medium rounded-[3px] cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 text-[#86EFAC]" />
                        <span>Verify Auth & Publish</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Draft Published Info */}
                {publishSuccess && (
                  <div className="p-2.5 bg-[#122017] border border-[#166534] rounded-[3px] space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#86EFAC]">
                      <Check className="w-4 h-4" />
                      <span>Draft synced to Builda pending-release area!</span>
                    </div>
                    <p className="text-[11px] text-[#D1FAE5]">
                      {publishSuccess.gameId ? `Game ID: ${publishSuccess.gameId} · ` : ''}
                      {publishSuccess.version ? `Version: ${publishSuccess.version} · ` : ''}
                      {publishSuccess.bundleVersion
                        ? `Bundle: ${publishSuccess.bundleVersion} · `
                        : ''}
                      Open the Builda App to playtest your draft and submit it for public release.
                    </p>
                  </div>
                )}

                {actionError && (
                  <div className="p-2 bg-[#2B1B1D] border border-[#7F1D1D] rounded-[3px] text-[11px] text-[#FCA5A5]">
                    {actionError}
                  </div>
                )}

                {cliLogs.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#8B93A1]">
                      <Terminal className="w-3 h-3" />
                      <span>Command Output</span>
                    </div>
                    <pre className="max-h-36 overflow-y-auto bg-[#0B0C0F] border border-[#262932] rounded-[3px] p-2 text-[10px] font-mono text-[#D1D5DB] whitespace-pre-wrap break-all">
                      {cliLogs.join('\n')}
                    </pre>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-2 text-[11px] text-[#9CA3AF]">
                <p>
                  Local Builda CLI runner is unavailable on static hosting. Download the bundle below or run these commands locally:
                </p>
                <div className="flex items-center gap-2 bg-[#0C0D10] border border-[#282B33] rounded-[3px] px-2.5 py-1.5">
                  <code className="flex-1 min-w-0 font-mono text-[11px] text-[#E5E7EB] truncate select-all">
                    npm run package:builda && ./.builda-agent/builda publish builda-web.zip
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        'npm run package:builda && ./.builda-agent/builda publish builda-web.zip',
                        'cli-all'
                      )
                    }
                    className="inline-flex items-center gap-1 h-6 px-2 bg-[#21232B] hover:bg-[#2C2F3A] border border-[#353844] rounded-[2px] text-[10px] font-medium text-white shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'cli-all' ? (
                      <Check className="w-2.5 h-2.5 text-[#86EFAC]" />
                    ) : (
                      <Copy className="w-2.5 h-2.5" />
                    )}
                    <span>{copiedKey === 'cli-all' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Setup instruction URL card */}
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
              className="w-full h-9 inline-flex items-center justify-center gap-2 bg-[#2A2D36] hover:bg-[#343844] border border-[#3F4452] text-white text-xs font-semibold rounded-[3px] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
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
