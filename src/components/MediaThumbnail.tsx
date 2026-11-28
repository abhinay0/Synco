import React, { useState } from 'react';
import { ListVideo, Music, Play, Tv } from 'lucide-react';
import { MediaContentType } from '../models/downloadModels';

interface MediaThumbnailProps {
  src?: string;
  alt: string;
  isAudioOnly?: boolean;
  contentType?: MediaContentType;
  className?: string;
  iconSize?: string;
}

export const MediaThumbnail: React.FC<MediaThumbnailProps> = ({
  src,
  alt,
  isAudioOnly,
  contentType,
  className = '',
  iconSize = 'w-5 h-5',
}) => {
  const [failed, setFailed] = useState(false);

  const showImage = Boolean(src) && !failed;

  const renderFallbackIcon = () => {
    if (isAudioOnly) return <Music className={`${iconSize} opacity-60`} />;
    if (contentType === MediaContentType.playlist)
      return <ListVideo className={`${iconSize} opacity-60`} />;
    if (contentType === MediaContentType.channel)
      return <Tv className={`${iconSize} opacity-60`} />;
    return <Play className={`${iconSize} opacity-60`} />;
  };

  return (
    <div
      className={`relative overflow-hidden bg-[var(--synco-surface-elevated)] flex items-center justify-center ${className}`}
    >
      {showImage ? (
        <img
          src={src}
          alt={alt}
          onError={() => setFailed(true)}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-200/70 to-zinc-300/40 dark:from-zinc-900 dark:to-zinc-800/80 text-[var(--synco-text-muted)]">
          {renderFallbackIcon()}
        </div>
      )}
    </div>
  );
};
