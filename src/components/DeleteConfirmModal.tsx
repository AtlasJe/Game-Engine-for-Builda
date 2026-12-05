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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-project-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-sm bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden">
        <div className="px-4 py-3 bg-[#24262A] border-b border-[#32343A]">
          <h2 id="delete-project-title" className="text-sm font-semibold text-[#F3F4F6]">
            Delete Project
          </h2>
        </div>

        <div className="p-4 space-y-4">
          <p className="text-xs text-[#D1D5DB] leading-relaxed">
            Are you sure you want to remove <span className="font-semibold text-white">{project.name}</span> from your project list?
          </p>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[36px] px-3.5 py-1.5 text-xs font-medium text-[#D1D5DB] hover:text-white bg-[#282A2F] hover:bg-[#32353B] border border-[#383B42] rounded-[3px] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm(project.id)}
              className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-[3px] transition-colors cursor-pointer"
            >
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
