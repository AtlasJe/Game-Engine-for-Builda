import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import type { UniversalAsset } from '../types/asset';
import type { GameProject } from '../types/project';
import {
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

const PUBLISH_TEMPORARILY_LOCKED = true;

export function BuildaExportModal({
  project,
  universalAssets,
  onClose,
}: BuildaExportModalProps) {
  const [serverStatus, setServerStatus] = useState<BuildaServerStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [runningAction, setRunningAction] = useState<'auth' | 'publish' | null>(null);
  const [cliLogs, setCliLogs] = useState<string[]>([]);
  const [pendingAuth, setPendingAuth] = useState<BuildaAuthPayload | null>(null);
  const [publishSuccess, setPublishSuccess] = useState<BuildaDraftInfo | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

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
    setCliLogs([]);
    setPendingAuth(null);
    setPublishSuccess(null);
    setActionError(null);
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

  const orientation = project.orientation ?? 'responsive';

  const buildRequestPayload = () => {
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

  const handleRunAuth = async () => {
    if (PUBLISH_TEMPORARILY_LOCKED) return;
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
    if (PUBLISH_TEMPORARILY_LOCKED) return;
    setRunningAction('publish');
    setActionError(null);
    setPublishSuccess(null);
    setCliLogs(['Packaging game and publishing to Builda...']);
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
        draftInfo?: BuildaDraftInfo;
        logs?: string[];
        error?: string;
      };
      if (Array.isArray(data.logs) && data.logs.length > 0) {
        setCliLogs(data.logs);
      }
      if (data.needsAuth) {
        setPendingAuth(data.auth ?? null);
        await fetchStatus();
        return;
      }
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Publish failed. See logs below.');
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
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="builda-publish-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#171A23] ring-1 ring-white/10 rounded-[28px] overflow-hidden max-h-[92vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 bg-[#1E222E]/70 border-b border-white/6 shrink-0">
          <div className="min-w-0">
            <h2
              id="builda-publish-title"
              className="font-display text-base font-semibold text-white truncate flex items-center gap-2 tracking-tight"
            >
              <span>Publish to builda.game</span>
            </h2>
            <p className="text-[11px] text-[#9CA4BA] truncate mt-0.5">
              {project.name} ·{' '}
              {orientation === 'portrait'
                ? 'Vertical'
                : orientation === 'landscape'
                ? 'Landscape'
                : 'Responsive'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close publish modal"
            className="m3-motion m3-press w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-4 gap-2">
            <div className="p-3 bg-[#1E222E] ring-1 ring-white/6 rounded-2xl">
              <div className="text-[10px] text-[#9CA4BA] uppercase tracking-wider">Maps</div>
              <div className="text-sm font-mono tabular-nums font-semibold text-white mt-0.5">
                {stats.maps}
              </div>
            </div>
            <div className="p-3 bg-[#1E222E] ring-1 ring-white/6 rounded-2xl">
              <div className="text-[10px] text-[#9CA4BA] uppercase tracking-wider">Placed</div>
              <div className="text-sm font-mono tabular-nums font-semibold text-white mt-0.5">
                {stats.placements}
              </div>
            </div>
            <div className="p-3 bg-[#1E222E] ring-1 ring-white/6 rounded-2xl">
              <div className="text-[10px] text-[#9CA4BA] uppercase tracking-wider">HUD UI</div>
              <div className="text-sm font-mono tabular-nums font-semibold text-white mt-0.5">
                {stats.uiElements}
              </div>
            </div>
            <div className="p-3 bg-[#1E222E] ring-1 ring-white/6 rounded-2xl">
              <div className="text-[10px] text-[#9CA4BA] uppercase tracking-wider">Cloud KV</div>
              <div className="text-sm font-mono tabular-nums font-semibold text-[#86EFAC] mt-0.5">
                {stats.cloudSaves}
              </div>
            </div>
          </div>

          <div className="p-4 bg-[#1E222E] ring-1 ring-white/6 rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-white/6 pb-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#86EFAC]" aria-hidden="true" />
                <span className="text-xs font-semibold text-white">
                  Auto Publish
                </span>
              </div>
              <button
                type="button"
                onClick={() => void fetchStatus()}
                disabled={statusLoading}
                className="m3-motion inline-flex items-center gap-1.5 text-[11px] text-[#9CA4BA] hover:text-white cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${statusLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            <button
              type="button"
              disabled={PUBLISH_TEMPORARILY_LOCKED || !runnerReady || runningAction !== null}
              onClick={() => void handleRunPublish()}
              className="w-full h-10 inline-flex items-center justify-center gap-2 bg-[#151822] ring-1 ring-white/8 text-xs font-semibold text-[#9CA4BA] rounded-full opacity-70 cursor-not-allowed"
            >
              {runningAction === 'publish' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Publish (Temporarily Locked)</span>
            </button>

            {runnerReady && !serverStatus?.authAuthorized && !pendingAuth && !PUBLISH_TEMPORARILY_LOCKED && (
              <button
                type="button"
                disabled={runningAction !== null}
                onClick={() => void handleRunAuth()}
                className="m3-motion m3-press w-full h-9 inline-flex items-center justify-center gap-1.5 bg-[#244075] hover:bg-[#2F5396] text-xs font-medium text-[#D6E3FF] rounded-full cursor-pointer disabled:opacity-50"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Connect Builda Account</span>
              </button>
            )}

            {pendingAuth?.authorizationUrl && (
              <div className="p-3 bg-[#151822] ring-1 ring-[#A8C7FA]/30 rounded-xl space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#A8C7FA]">
                    Authorize Builda Account
                  </span>
                  {pendingAuth.authorizationCode && (
                    <span className="text-[11px] font-mono bg-[#11131A] text-white px-2.5 py-0.5 rounded-full ring-1 ring-[#A8C7FA]/30">
                      {pendingAuth.authorizationCode}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={pendingAuth.authorizationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="m3-motion m3-press inline-flex items-center gap-1.5 h-8 px-3.5 bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-semibold rounded-full"
                  >
                    <span>Open Builda Sign-In</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}

            {publishSuccess && (
              <div className="p-3 bg-[#162C20] ring-1 ring-[#86EFAC]/25 rounded-xl space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#86EFAC]">
                  <Check className="w-4 h-4" />
                  <span>Published to Builda draft!</span>
                </div>
              </div>
            )}

            {actionError && (
              <div className="p-3 bg-[#5C1E24]/70 ring-1 ring-[#FFB4AB]/25 rounded-xl text-[11px] text-[#FFDAD6]">
                {actionError}
              </div>
            )}

            {cliLogs.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#9CA4BA]">
                  <Terminal className="w-3 h-3" />
                  <span>Output</span>
                </div>
                <pre className="max-h-36 overflow-y-auto bg-[#11131A] ring-1 ring-white/6 rounded-xl p-2.5 text-[10px] font-mono text-[#DAE2F9] whitespace-pre-wrap break-all">
                  {cliLogs.join('\n')}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
