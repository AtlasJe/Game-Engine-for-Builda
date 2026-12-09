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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-project-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[#171A23] ring-1 ring-white/10 rounded-[28px] overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 bg-[#1E222E]/70 border-b border-white/6">
          <h2 id="create-project-title" className="font-display text-base font-semibold text-white tracking-tight">
            Create New Project
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="m3-motion m3-press w-8 h-8 flex items-center justify-center rounded-full text-[#9CA4BA] hover:text-white hover:bg-[#262B3A] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A8C7FA]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-2 p-3.5 rounded-2xl bg-[#1E222E] ring-1 ring-white/6">
            <span className="block text-xs font-medium text-[#C4C9D6]">Project logo (optional)</span>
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
            <label htmlFor="project-name" className="block text-xs font-medium text-[#C4C9D6]">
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
              className="w-full px-3.5 py-2.5 bg-[#11131A] border border-white/10 rounded-xl text-sm text-white placeholder:text-[#747B90] focus:outline-none focus:border-[#A8C7FA]"
            />
            {error && (
              <p className="text-xs text-[#FFB4AB]" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="project-description" className="block text-xs font-medium text-[#C4C9D6]">
              Description (optional)
            </label>
            <input
              id="project-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Initial project notes"
              maxLength={120}
              className="w-full px-3.5 py-2.5 bg-[#11131A] border border-white/10 rounded-xl text-sm text-white placeholder:text-[#747B90] focus:outline-none focus:border-[#A8C7FA]"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#C4C9D6]">Texture Filter</span>
            <div className="grid grid-cols-2 rounded-full bg-[#11131A] p-1 ring-1 ring-white/8">
              <button
                type="button"
                onClick={() => setTextureFilter('linear')}
                className={`m3-motion py-1.5 text-xs font-semibold rounded-full cursor-pointer ${
                  textureFilter === 'linear' ? 'bg-[#244075] text-[#D6E3FF]' : 'text-[#9CA4BA] hover:text-white'
                }`}
              >
                Linear
              </button>
              <button
                type="button"
                onClick={() => setTextureFilter('nearest')}
                className={`m3-motion py-1.5 text-xs font-semibold rounded-full cursor-pointer ${
                  textureFilter === 'nearest' ? 'bg-[#244075] text-[#D6E3FF]' : 'text-[#9CA4BA] hover:text-white'
                }`}
              >
                Nearest
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-white/6">
            <button
              type="button"
              onClick={onClose}
              className="m3-motion m3-press h-9 px-4 text-xs font-medium text-[#DAE2F9] hover:text-white bg-[#262B3A] hover:bg-[#303749] rounded-full cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="m3-motion m3-press h-9 px-5 text-xs font-semibold text-[#062E6F] bg-[#A8C7FA] hover:bg-[#C2D8FC] rounded-full cursor-pointer"
            >
              Create & Open
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
