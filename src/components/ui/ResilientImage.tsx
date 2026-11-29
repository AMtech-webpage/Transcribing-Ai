import { useState } from 'react';
import { AudioWaveform } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
  fallbackSubtitle?: string;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackTitle,
  fallbackSubtitle,
}: ResilientImageProps) {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`resilient-fallback flex flex-col items-center justify-center bg-gradient-to-br from-[#14141D] via-[#191923] to-[#09090F] p-8 text-center ${className}`}
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#09090F]">
          <AudioWaveform className="h-6 w-6 text-[#FF2D55]" aria-hidden="true" />
        </div>
        <p className="font-display text-base font-semibold text-white">{fallbackTitle}</p>
        {fallbackSubtitle && (
          <p className="mt-1 max-w-xs text-xs text-[#A1A1AA]">{fallbackSubtitle}</p>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
}
