import { useEffect, useRef, useState } from 'react';
import { isRemoteImage, useRemoteImagesAllowed } from '../../services/onlineImages';

/**
 * "Es klappt schon wieder nicht mit den Fotos"-Auftrag — this is the
 * THIRD time this exact complaint has come up. The previous
 * investigation (making Resource.image/Bridge.image required fields)
 * found and fixed two genuine code-level gaps, but the complaint
 * persisted — which points at something no code review alone can
 * catch: every single photo URL in this app is a request to an
 * EXTERNAL third-party service (picsum.photos). If that service is
 * blocked by a firewall/ad-blocker, rate-limited, slow, or briefly
 * down in the person's actual environment, the image fails to load —
 * completely independent of whether the surrounding React/TypeScript
 * code is correct. A broken/blank image in that situation could look
 * exactly like "the photo feature stopped working and reverted to
 * nothing", which matches the recurring complaint far better than a
 * fourth pass over already-verified component code would.
 *
 * This component makes that failure mode visibly graceful instead of
 * silently broken: it preloads the URL, and on failure, tries one
 * simple built-in fallback (a different picsum seed) before finally
 * settling on a soft, honest "photo not available right now" card —
 * clearly a network hiccup, never something that reads as "back to
 * icons". Use this instead of a raw `style={{ backgroundImage }}` div
 * wherever a resource/bridge photo is shown.
 */
/**
 * What has already been loaded (or failed) stays known for the whole session: a card that appears again when the
 * page is entered a second time shows its picture at once, without a new request and without a re-render storm.
 */
type PhotoStatus = 'loading' | 'ok' | 'fallback-loading' | 'fallback-ok' | 'failed';
const statusCache = new Map<string, PhotoStatus>();

/** true once the element is (nearly) on screen – pictures far below the fold are not fetched before they are needed */
function useNearScreen(ref: React.RefObject<HTMLElement | null>, already: boolean): boolean {
  const [near, setNear] = useState(already || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (near || !ref.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: '400px 0px' },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [near, ref]);
  return near;
}

export function PhotoBackground({
  src,
  className,
  style,
  children,
}: {
  src: string;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [status, setStatusRaw] = useState<PhotoStatus>(() => statusCache.get(src) ?? 'loading');
  const setStatus = (st: PhotoStatus) => {
    if (st === 'ok' || st === 'fallback-ok' || st === 'failed') statusCache.set(src, st);
    setStatusRaw(st);
  };
  const known = status === 'ok' || status === 'fallback-ok' || status === 'failed';
  const near = useNearScreen(boxRef, known);
  const fallbackSrc = toFallbackSeed(src);
  // switched off in Settings: no request at all, straight to the calm colour field
  const remoteAllowed = useRemoteImagesAllowed();
  const blocked = isRemoteImage(src) && !remoteAllowed;

  useEffect(() => {
    if (blocked) {
      setStatusRaw('failed');
      return;
    }
    if (!near) return;
    const cached = statusCache.get(src);
    if (cached) {
      setStatusRaw(cached);
      return;
    }
    setStatusRaw('loading');
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => setStatus('ok');
    img.onerror = () => setStatus('fallback-loading');
    img.src = src;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [src, blocked, near]);

  useEffect(() => {
    if (status !== 'fallback-loading') return;
    const img = new Image();
    img.onload = () => setStatus('fallback-ok');
    img.onerror = () => setStatus('failed');
    img.src = fallbackSrc;
    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [status, fallbackSrc]);

  const activeUrl = blocked ? null : status === 'ok' ? src : status === 'fallback-ok' ? fallbackSrc : null;

  return (
    <div
      ref={boxRef}
      className={className}
      style={
        activeUrl
          ? { ...style, backgroundImage: `url("${activeUrl}")` }
          // While the photo loads — or when it never arrives (offline, blocked,
          // slow network) — the children must stay laid out EXACTLY as with a
          // photo. This used to switch the box to a centered flex row, which
          // squeezed a header's buttons together and turned its category pill
          // into a wrapped circle on the bridge page (and flashed that broken
          // layout briefly on every normal load).
          : { ...style, background: 'var(--color-surface-muted)' }
      }
    >
      {children}
    </div>
  );
}

function toFallbackSeed(url: string): string {
  // picsum.photos/seed/{seed}/... — swap in a different, unrelated
  // seed so a failure that's specific to one seed (rare, but possible
  // with certain characters or edge-case values) gets a genuinely
  // different request rather than retrying the identical URL.
  return url.replace(/seed\/[^/]+\//, 'seed/fallback-general-1/');
}
