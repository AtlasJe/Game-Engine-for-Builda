import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  Clock,
  Download,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { UniversalAsset } from '../types/asset';
import type { GameProject } from '../types/project';
import {
  type ProjectBackupEntry,
  createProjectBackup,
  deleteProjectBackup,
  downloadBackupEntry,
  listProjectBackups,
} from '../utils/projectBackups';
import {
  downloadProjectExportFile,
  parseProjectArchiveFile,
} from '../utils/projectIo';

interface BackupsModalProps {
  isOpen: boolean;
  project: GameProject;
  universalAssets: UniversalAsset[];
  onClose: () => void;
  onRestoreBackup: (
    restoredProject: GameProject,
    restoredAssets: UniversalAsset[]
  ) => Promise<void> | void;
}

function formatBackupDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-ES', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function BackupsModal({
  isOpen,
  project,
  universalAssets,
  onClose,
  onRestoreBackup,
}: BackupsModalProps) {
  const [backups, setBackups] = useState<ProjectBackupEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [labelInput, setLabelInput] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const importFileRef = useRef<HTMLInputElement>(null);

  const refreshBackups = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listProjectBackups(project.id);
      setBackups(list);
    } finally {
      setLoading(false);
    }
  }, [project.id]);

  useEffect(() => {
    if (!isOpen) return;
    setLabelInput('');
    setNotice(null);
    setConfirmRestoreId(null);
    void refreshBackups();
  }, [isOpen, refreshBackups]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmRestoreId) setConfirmRestoreId(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, confirmRestoreId, onClose]);

  if (!isOpen) return null;

  const handleCreateManualBackup = async () => {
    const label = labelInput.trim() || `Copia manual`;
    const created = await createProjectBackup(project, universalAssets, {
      kind: 'manual',
      label,
    });
    if (created) {
      setLabelInput('');
      setNotice({ kind: 'ok', text: `Copia "${created.label}" creada.` });
      await refreshBackups();
    }
  };

  const handleRestoreEntry = async (entry: ProjectBackupEntry) => {
    await createProjectBackup(project, universalAssets, {
      kind: 'auto',
      label: 'Antes de restaurar',
    });
    await onRestoreBackup(entry.archive.project, entry.archive.assets ?? []);
    setConfirmRestoreId(null);
    setNotice({
      kind: 'ok',
      text: `Proyecto restaurado desde "${entry.label}".`,
    });
    await refreshBackups();
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { project: parsedProj, assets: parsedAssets } =
        await parseProjectArchiveFile(file);
      await createProjectBackup(project, universalAssets, {
        kind: 'auto',
        label: 'Antes de importar backup',
      });
      await onRestoreBackup(
        {
          ...parsedProj,
          id: project.id,
        },
        parsedAssets
      );
      setNotice({
        kind: 'ok',
        text: `Archivo "${file.name}" restaurado en este proyecto.`,
      });
      await refreshBackups();
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'No se pudo leer el archivo de backup.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Copias de seguridad del proyecto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[88vh] rounded-3xl bg-[#171A23] border border-white/12 shadow-2xl flex flex-col overflow-hidden text-[#E4E6F0]"
      >
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#244075] text-[#A8C7FA] flex items-center justify-center shrink-0">
              <Archive className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-white truncate">
                Backups de {project.name}
              </h2>
              <p className="text-[11px] text-[#9CA4BA] truncate">
                Crea puntos de restauración locales o exporta/importa archivos completos
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 border-b border-white/8 shrink-0">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleCreateManualBackup();
                }
              }}
              placeholder="Nombre de la copia (ej. Antes de editar jefe)..."
              maxLength={60}
              className="flex-1 h-9 px-3.5 rounded-xl bg-[#11131A] border border-white/10 focus:border-[#A8C7FA] text-xs text-white placeholder:text-[#6F7790] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCreateManualBackup()}
              className="m3-motion m3-press h-9 px-4 rounded-full bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Crear backup</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadProjectExportFile(project, universalAssets)}
              className="m3-motion m3-press h-8 px-3.5 rounded-full bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#A8C7FA]" aria-hidden="true" />
              <span>Exportar archivo (.json)</span>
            </button>

            <input
              ref={importFileRef}
              type="file"
              accept=".json,.forja.json,application/json"
              onChange={(e) => void handleImportBackupFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => importFileRef.current?.click()}
              className="m3-motion m3-press h-8 px-3.5 rounded-full bg-[#262B3A] hover:bg-[#303749] text-xs font-medium text-[#DAE2F9] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#A8C7FA]" aria-hidden="true" />
              <span>Restaurar desde archivo</span>
            </button>
          </div>

          {notice && (
            <div
              className={`px-3.5 py-2 rounded-2xl text-xs font-medium flex items-center justify-between gap-2 ${
                notice.kind === 'error'
                  ? 'bg-[#5C1E24] text-[#FFDAD6]'
                  : 'bg-[#1A3526] text-[#B8F3CD]'
              }`}
            >
              <span className="truncate">{notice.text}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {loading ? (
            <p className="text-xs text-[#9CA4BA] text-center py-8">Cargando copias...</p>
          ) : backups.length === 0 ? (
            <p className="text-xs text-[#9CA4BA] text-center py-8 leading-relaxed">
              Aún no hay copias guardadas para este proyecto. Crea una copia manual o guarda cambios en tus mapas y UI para generar respaldos automáticos.
            </p>
          ) : (
            backups.map((entry) => {
              const isConfirming = confirmRestoreId === entry.id;
              return (
                <div
                  key={entry.id}
                  className="p-3.5 rounded-2xl bg-[#1E222E] border border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-white truncate">
                        {entry.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          entry.kind === 'manual'
                            ? 'bg-[#244075] text-[#D6E3FF]'
                            : 'bg-white/10 text-[#CBD5E1]'
                        }`}
                      >
                        {entry.kind === 'manual' ? 'Manual' : 'Auto'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#9CA4BA]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {formatBackupDate(entry.createdAt)}
                      </span>
                      <span>·</span>
                      <span>{entry.mapCount} mapa(s)</span>
                      <span>·</span>
                      <span>{entry.assetCount} asset(s)</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleRestoreEntry(entry)}
                          className="h-8 px-3 rounded-full bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          <span>Confirmar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(null)}
                          className="h-8 px-2.5 rounded-full bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] text-[11px] font-medium cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(entry.id)}
                          title="Restaurar este backup"
                          className="h-8 px-3 rounded-full bg-[#244075] hover:bg-[#2D4F91] text-[#D6E3FF] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Restaurar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadBackupEntry(entry)}
                          title="Descargar archivo .json"
                          aria-label={`Descargar backup ${entry.label}`}
                          className="w-8 h-8 rounded-full bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] hover:text-white flex items-center justify-center cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteProjectBackup(entry.id);
                            await refreshBackups();
                          }}
                          title="Eliminar backup"
                          aria-label={`Eliminar backup ${entry.label}`}
                          className="w-8 h-8 rounded-full bg-[#262B3A] hover:bg-[#5C1E24] text-[#9CA4BA] hover:text-[#FFDAD6] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
