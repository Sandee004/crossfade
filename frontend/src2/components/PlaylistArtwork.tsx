import { useState } from 'react';
import { Disc3 } from 'lucide-react';

interface PlaylistArtworkProps {
  src: string;
  alt: string;
  title: string;
  cropTight?: boolean;
  className?: string;
}

export function PlaylistArtwork({
  src,
  alt,
  title,
  cropTight = false,
  className = 'w-16 h-16 rounded-lg',
}: PlaylistArtworkProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center overflow-hidden border border-black/[0.08] bg-gradient-to-br from-[#23232A] to-[#111116] p-2 text-center text-[#F5F5F7] dark:border-white/[0.08] ${className}`}
        aria-label={alt}
      >
        <Disc3 className="h-6 w-6 opacity-70" aria-hidden="true" />
        <span className="mt-1 line-clamp-1 text-[10px] font-medium opacity-80">
          {title}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`overflow-hidden border border-black/[0.08] bg-[#141418] dark:border-white/[0.08] ${className}`}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover transition-transform duration-300 ${
          cropTight ? 'scale-[1.22]' : 'scale-100'
        }`}
      />
    </div>
  );
}
