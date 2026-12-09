import type { TextureFilter } from '../types/project';

interface ProjectThumbnailProps {
  textureFilter?: TextureFilter;
  logoDataUrl?: string;
  alt?: string;
  className?: string;
}

export function ProjectThumbnail({
  textureFilter = 'nearest',
  logoDataUrl,
  alt = 'Project logo',
  className = '',
}: ProjectThumbnailProps) {
  const isLinear = textureFilter === 'linear';

  if (logoDataUrl) {
    return (
      <div
        className={`relative overflow-hidden bg-[#171A23] ring-1 ring-white/10 rounded-2xl select-none flex items-center justify-center ${className}`}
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

  return (
    <div
      className={`relative overflow-hidden bg-[#171A23] ring-1 ring-white/10 rounded-2xl select-none ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 160 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full block"
      >
        <defs>
          <pattern id="grid-base" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" stroke="#242938" strokeWidth="1" />
          </pattern>
          <filter id="linear-filter" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.8" />
          </filter>
        </defs>

        <rect width="160" height="100" fill="url(#grid-base)" />
        <line x1="80" y1="16" x2="80" y2="84" stroke="#363E54" strokeWidth="1" />
        <line x1="24" y1="50" x2="136" y2="50" stroke="#363E54" strokeWidth="1" />

        {isLinear ? (
          <rect
            x="58"
            y="34"
            width="44"
            height="32"
            rx="6"
            fill="#A8C7FA"
            fillOpacity="0.45"
            filter="url(#linear-filter)"
          />
        ) : (
          <g shapeRendering="crispEdges">
            <rect x="64" y="34" width="16" height="16" fill="#3B4766" />
            <rect x="80" y="34" width="16" height="16" fill="#637BB0" />
            <rect x="64" y="50" width="16" height="16" fill="#637BB0" />
            <rect x="80" y="50" width="16" height="16" fill="#3B4766" />
          </g>
        )}
      </svg>
    </div>
  );
}
