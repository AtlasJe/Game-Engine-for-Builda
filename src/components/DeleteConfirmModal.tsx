import { useEffect } from 'react';
import type { GameProject } from '../types/project';

interface DeleteConfirmModalProps {
  project: GameProject | null;
  onCancel: () => void;
  onConfirm: (projectId: string) => void;
}

export function DeleteConfirmModal({ project, onCancel, onConfirm }: DeleteConfirmModalProps) {
  useEffect(() => {
    if (!project) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [project, onCancel]);

  if (!project) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-project-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-sm bg-[#171A23] ring-1 ring-white/10 rounded-[28px] overflow-hidden shadow-2xl">
        <div className="px-5 py-4 bg-[#1E222E]/70 border-b border-white/6">
          <h2 id="delete-project-title" className="font-display text-base font-semibold text-white tracking-tight">
            Delete Project
          </h2>
        </div>

        <div className="p-5 space-y-5">
          <p className="text-xs text-[#C4C9D6] leading-relaxed">
            Are you sure you want to remove <span className="font-semibold text-white">{project.name}</span> from your project list?
          </p>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              className="m3-motion m3-press h-9 px-4 text-xs font-medium text-[#DAE2F9] hover:text-white bg-[#262B3A] hover:bg-[#303749] rounded-full cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm(project.id)}
              className="m3-motion m3-press h-9 px-4 text-xs font-semibold text-[#FFDAD6] bg-[#93000A] hover:bg-[#B91C1C] rounded-full cursor-pointer"
            >
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
