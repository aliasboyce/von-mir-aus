import { useEffect, useState } from 'react';
import { ownMediaUrl } from '../../../services/mediaStore';

/** Bild als Vorschau (aus dem Gerätespeicher). */
export function FundusThumb({ mediaId, className = '' }: { mediaId?: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (mediaId) void ownMediaUrl(mediaId).then((u) => alive && setUrl(u));
    return () => { alive = false; };
  }, [mediaId]);
  if (!mediaId || !url) return null;
  return <img src={url} alt="" loading="lazy" className={className} />;
}
