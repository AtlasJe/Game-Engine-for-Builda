import type { TextureFilter } from '../types/project';

interface ProjectThumbnailProps {
  textureFilter?: TextureFilter;
  logoDataUrl?: string;
  projectName?: string;
  alt?: string;
  className?: string;
}

function getInitials(name?: string): string {
  const cleaned = (name ?? '').trim();
  if (!cleaned) return '';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function ProjectThumbnail({
  textureFilter = 'nearest',
  logoDataUrl,
  projectName,
  alt = 'Project logo',
  className = '',
}: ProjectThumbnailProps) {
  const isLinear = textureFilter === 'linear';

  if (logoDataUrl) {
    return (
      <div
        className={`relative overflow-hidden bg-[#141722] ring-1 ring-white/10 rounded-xl select-none flex items-center justify-center ${className}`}
      >
        <img
          src={logoDataUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-contain block ${isLinear ? '' : '[image-rendering:pixelated]'}`}
        />
      </div>
    );
  }

  const initials = getInitials(projectName);

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#1B2030] via-[#151926] to-[#11141E] ring-1 ring-white/8 rounded-xl select-none flex items-center justify-center ${className}`}
      aria-hidden="true"
    >
      <div className="absolute inset-0 opacity-35 bg-[radial-gradient(circle_at_25%_20%,rgba(168,199,250,0.16),transparent_60%)]" />
      {initials ? (
        <span className="relative font-display font-semibold tracking-wider text-[#9FB2D8] text-sm sm:text-base">
          {initials}
        </span>
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="relative w-5 h-5 text-[#6F7A96]"
        >
          <path d="M12 3 3 7.5 12 12l9-4.5Z" />
          <path d="m3 12 9 4.5 9-4.5" />
          <path d="m3 16.5 9 4.5 9-4.5" />
        </svg>
      )}
    </div>
  );
}
