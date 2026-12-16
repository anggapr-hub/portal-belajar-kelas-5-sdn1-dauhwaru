import React, { useEffect, useMemo, useState } from 'react';
import { buildDriveImageCandidates } from '../services/gasApi';

interface DriveImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
  onAllFailed?: () => void;
}

export const DriveImage: React.FC<DriveImageProps> = ({
  src,
  alt,
  className = '',
  fallback = null,
  onAllFailed,
}) => {
  const candidates = useMemo(() => buildDriveImageCandidates(src), [src]);
  const [idx, setIdx] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setIdx(0);
    setFailed(false);
  }, [src]);

  if (!src || candidates.length === 0 || failed) {
    return <>{fallback}</>;
  }

  const currentUrl = candidates[idx];

  return (
    <img
      src={currentUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (idx < candidates.length - 1) {
          setIdx((prev) => prev + 1);
        } else {
          setFailed(true);
          onAllFailed?.();
        }
      }}
    />
  );
};
