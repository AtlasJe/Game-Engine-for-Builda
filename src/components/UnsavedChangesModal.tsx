import { AlertTriangle, Check, Trash2, X } from 'lucide-react';

interface UnsavedChangesModalProps {
  isOpen: boolean;
  targetLabel?: string;
  saveLabel?: string;
  discardLabel?: string;
  onSaveAndExit: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

export function UnsavedChangesModal({
  isOpen,
  targetLabel = 'este editor',
  saveLabel = 'Guardar y salir',
  discardLabel = 'Salir sin guardar',
  onSaveAndExit,
  onDiscard,
  onCancel,
}: UnsavedChangesModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cambios sin guardar"
      onClick={(e) => {
        e.stopPropagation();
        onCancel();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-[#171A23] border border-white/12 shadow-2xl overflow-hidden text-[#E4E6F0]"
      >
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-[#4A3211] text-[#FBBF24] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <h2 className="font-display text-sm font-bold text-white truncate">
              Cambios sin guardar
            </h2>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#9CA4BA] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-[#CBD5E1] leading-relaxed">
            Tienes cambios sin guardar en <strong className="text-white">{targetLabel}</strong>. Si sales ahora sin guardar, se perderán las modificaciones recientes.
          </p>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onSaveAndExit}
              className="m3-motion m3-press w-full h-10 px-4 rounded-full bg-[#A8C7FA] hover:bg-[#C2D8FC] text-[#062E6F] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saveLabel}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onDiscard}
                className="m3-motion m3-press h-9 px-3 rounded-full bg-[#5C1E24] hover:bg-[#70262D] text-[#FFDAD6] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{discardLabel}</span>
              </button>

              <button
                type="button"
                onClick={onCancel}
                className="m3-motion m3-press h-9 px-3 rounded-full bg-[#262B3A] hover:bg-[#303749] text-[#DAE2F9] hover:text-white text-xs font-semibold inline-flex items-center justify-center cursor-pointer"
              >
                Seguir editando
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
