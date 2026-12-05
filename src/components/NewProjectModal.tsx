import { useEffect, useRef, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import type { TextureFilter } from '../types/project';
import { processLogoFile } from '../utils/image';
import { ProjectThumbnail } from './ProjectThumbnail';

interface NewProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    description: string;
    textureFilter: TextureFilter;
    logoDataUrl?: string;
  }) => void;
}

export function NewProjectModal({ isOpen, onClose, onCreate }: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [textureFilter, setTextureFilter] = useState<TextureFilter>('nearest');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');
  const [logoError, setLogoError] = useState('');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName('');
    setDescription('');
    setTextureFilter('nearest');
    setLogoDataUrl(undefined);
    setError('');
    setLogoError('');
    const timer = window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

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
      setError('Project name is required.');
      nameInputRef.current?.focus();
      return;
    }
    onCreate({
      name: trimmed,
      description: description.trim(),
      textureFilter,
      logoDataUrl,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#1F2023] border border-[#34363C] rounded-[4px] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 bg-[#24262A] border-b border-[#32343A]">
          <h2 id="create-project-title" className="text-sm font-semibold text-[#F3F4F6]">
            Create New Project
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-7 h-7 flex items-center justify-center rounded-[3px] text-[#9CA3AF] hover:text-white hover:bg-[#32343A] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5E7EB]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#D1D5DB]">Project logo (optional)</span>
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
            <label htmlFor="project-name" className="block text-xs font-medium text-[#D1D5DB]">
              Project name
            </label>
            <input
              ref={nameInputRef}
              id="project-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. My Game"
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
            <label htmlFor="project-description" className="block text-xs font-medium text-[#D1D5DB]">
              Description (optional)
            </label>
            <input
              id="project-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Initial project notes"
              maxLength={120}
              className="w-full px-3 py-2 bg-[#141517] border border-[#32343A] rounded-[3px] text-sm text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#9CA3AF]"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#D1D5DB]">Texture Filter</span>
            <div className="grid grid-cols-2 border border-[#32343A] rounded-[3px] bg-[#141517] p-0.5">
              <button
                type="button"
                onClick={() => setTextureFilter('linear')}
                className={`py-1.5 text-xs font-medium rounded-[2px] transition-colors cursor-pointer ${
                  textureFilter === 'linear' ? 'bg-[#34373E] text-white' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                Linear
              </button>
              <button
                type="button"
                onClick={() => setTextureFilter('nearest')}
                className={`py-1.5 text-xs font-medium rounded-[2px] transition-colors cursor-pointer ${
                  textureFilter === 'nearest' ? 'bg-[#34373E] text-white' : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                Nearest
              </button>
            </div>
          </div>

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
              Create & Open
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
