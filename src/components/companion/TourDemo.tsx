import { useEffect, useRef, useState } from 'react';
import { useSettings } from '../../state/SettingsContext';
import { TOUR_DEMOS } from './tourDemos';

interface Props {
  stopId: string | undefined;
  /** changes → run again */
  runKey: number;
  playing: boolean;
  speed?: number;
}

const wait = (ms: number) => new Promise<void>((res) => setTimeout(res, ms));
const visible = (e: Element) => {
  const r = e.getBoundingClientRect();
  return r.width > 4 && r.height > 4 && !e.closest('[data-tour-ui]');
};

function findEl(spec: string): HTMLElement | null {
  if (spec.startsWith('css:')) {
    const all = [...document.querySelectorAll<HTMLElement>(spec.slice(4))];
    return all.find(visible) ?? null;
  }
  const needle = spec.toLowerCase();
  const cands = [...document.querySelectorAll<HTMLElement>('button,a,[role=button],label,summary,h1,h2,h3')].filter(visible);
  const hits = cands.filter((e) => (e.innerText || e.getAttribute('aria-label') || '').toLowerCase().includes(needle));
  // the smallest match is the real control, not a big wrapper
  hits.sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height - b.getBoundingClientRect().width * b.getBoundingClientRect().height);
  return hits[0] ?? null;
}

interface View {
  x: number;
  y: number;
  ms: number;
  press: boolean;
  rect?: { l: number; t: number; w: number; h: number };
  bubble?: { text: string; above: boolean; left: number; top: number; tail: number; inside?: boolean };
  ripple: number;
  /** ring/finger glide to the element only on arrival; afterwards they simply stick to it */
  glide: boolean;
}

/** top edge of the tour card (the page area above it is the free stage) */
const stageBottom = () => {
  const cards = [...document.querySelectorAll<HTMLElement>('[data-tour-ui]')].map((c) => c.getBoundingClientRect().top).filter((v) => v > 80);
  return cards.length ? Math.min(...cards) - 8 : window.innerHeight;
};

/**
 * The "Zeigefinger": walks over the real page and says in a speech bubble what one does here.
 * Purely visual – nothing is tapped, nothing saved.
 */
function ringStyle(r: { l: number; t: number; w: number; h: number }, glide: boolean): React.CSSProperties {
  // the ring sits 4px outside the element but never leaves the screen
  const pad = 4;
  const l = Math.max(3, r.l - pad);
  const t = r.t - pad;
  const right = Math.min(window.innerWidth - 3, r.l + r.w + pad);
  return { left: l, top: t, width: Math.max(8, right - l), height: r.h + pad * 2, border: '2px solid var(--color-primary)', boxSizing: 'border-box', transition: glide ? 'all 0.5s ease' : 'none' };
}

export function TourDemo({ stopId, runKey, playing, speed = 1 }: Props) {
  const { settings } = useSettings();
  const en = settings.language === 'en';
  const reduce = !!settings.reduceMotion;
  const [view, setView] = useState<View | null>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const trackRef = useRef<HTMLElement | null>(null);

  // ring, finger and bubble stick to the element if the page moves or reflows (fonts, images, scroll)
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = trackRef.current;
      if (el) {
        if (!el.isConnected) {
          trackRef.current = null;
          setView(null);
        } else {
          const r = el.getBoundingClientRect();
          setView((v) => {
            if (!v || !v.rect) return v;
            const dx = r.left - v.rect.l;
            const dy = r.top - v.rect.t;
            const dw = r.width - v.rect.w;
            const dh = r.height - v.rect.h;
            if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(dw) < 1 && Math.abs(dh) < 1) return v;
            return {
              ...v,
              glide: false,
              ms: 0,
              x: v.x + dx + dw / 2,
              y: v.y + dy + dh / 2,
              rect: { l: r.left, t: r.top, w: r.width, h: r.height },
              bubble: v.bubble ? v.bubble.inside ? v.bubble : { ...v.bubble, top: v.bubble.top + dy + (v.bubble.above ? 0 : dh), left: v.bubble.left + dx } : v.bubble,
            };
          });
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const steps = stopId ? TOUR_DEMOS[stopId] : undefined;
    setView(null);
    if (!steps || steps.length === 0) return;
    let cancelled = false;
    // time that stands still while paused
    const sleep = async (ms: number) => {
      let left = ms;
      while (left > 0 && !cancelled) {
        await wait(80);
        if (playingRef.current) left -= 80 * speedRef.current;
      }
    };
    (async () => {
      await sleep(1500);
      for (const s of steps) {
        if (cancelled) return;
        let el: HTMLElement | null = null;
        for (let i = 0; i < 8 && !el && !cancelled; i++) {
          el = findEl(s.find);
          if (!el) await wait(250);
        }
        if (!el || cancelled) continue;
        trackRef.current = null;
        const stage = stageBottom();
        const r0 = el.getBoundingClientRect();
        // bring the element into the free area above the card (not behind the card, not under the header)
        const wantTop = 84;
        const wantBottom = stage;
        if (r0.top < wantTop || r0.bottom > wantBottom || r0.height > wantBottom - wantTop) {
          const mid = wantTop + Math.min(0.42, 1) * Math.max(0, wantBottom - wantTop - Math.min(r0.height, wantBottom - wantTop));
          window.scrollBy({ top: r0.top - mid, behavior: reduce ? 'auto' : 'smooth' });
        }
        // wait until the scrolling has really stopped
        let lastTop = Number.NaN;
        let still = 0;
        for (let i = 0; i < 30 && still < 3 && !cancelled; i++) {
          await wait(60);
          const tp = el.getBoundingClientRect().top;
          still = Math.abs(tp - lastTop) < 0.5 ? still + 1 : 0;
          lastTop = tp;
        }
        if (cancelled) return;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const rect = { l: r.left, t: r.top, w: r.width, h: r.height };
        const bw = Math.min(280, window.innerWidth - 24);
        const text = en ? s.en : s.de;
        // rough height of the bubble so it never slips behind the tour card
        const bh = 26 + Math.ceil((text.length * 7.2) / (bw - 28)) * 19;
        const spaceBelow = stage - r.bottom - 14;
        const spaceAbove = r.top - 84 - 14;
        const fitsBelow = spaceBelow >= bh;
        const fitsAbove = spaceAbove >= bh;
        const inside = !fitsBelow && !fitsAbove;
        const above = !fitsBelow && fitsAbove;
        const left = Math.min(Math.max(12, cx - bw / 2), window.innerWidth - bw - 12);
        const bubble = { text, above, inside, left, top: inside ? stage - bh - 4 : above ? r.top - 14 : r.bottom + 14, tail: Math.min(Math.max(18, cx - left), bw - 18) };
        const startX = s.act === 'slide' ? r.left + r.width * 0.12 : cx;
        // glide to the element
        setView((v) => ({ x: startX, y: cy, ms: reduce ? 0 : 800, press: false, rect, bubble, ripple: v?.ripple ?? 0, glide: true }));
        trackRef.current = el;
        await sleep(reduce ? 300 : 950);
        if (cancelled) return;
        if (s.act === 'tap') {
          setView((v) => (v ? { ...v, press: true, ripple: v.ripple + 1 } : v));
          await sleep(500);
          setView((v) => (v ? { ...v, press: false } : v));
        } else if (s.act === 'slide') {
          setView((v) => (v ? { ...v, press: true } : v));
          await sleep(150);
          setView((v) => (v ? { ...v, x: r.left + r.width * 0.78, ms: reduce ? 0 : 1600 } : v));
          await sleep(1800);
          setView((v) => (v ? { ...v, press: false } : v));
        }
        await sleep(1200 + (en ? s.en : s.de).length * 38);
      }
      if (!cancelled) { trackRef.current = null; setView(null); }
    })();
    return () => {
      cancelled = true;
      trackRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopId, runKey, en, reduce]);

  if (!view) return null;
  const b = view.bubble;
  return (
    <div className="fixed inset-0 z-[240] pointer-events-none no-print" aria-hidden="true" data-testid="tour-demo">
      {view.rect && (
        <div
          className="absolute rounded-[14px] tour-demo-ring"
          style={ringStyle(view.rect, view.glide && !reduce)}
        />
      )}
      {b && (
        <div
          className="absolute rounded-[18px] bg-[var(--color-surface)] border border-[var(--color-primary)] shadow-[var(--shadow-lg)] px-3.5 py-2.5 text-[13.5px] leading-snug text-[var(--color-text)] animate-in"
          style={{ left: b.left, width: Math.min(280, window.innerWidth - 24), ...(b.above ? { bottom: window.innerHeight - b.top } : { top: b.top }) }}
          data-testid="tour-demo-bubble"
        >
          {b.text}
          {!b.inside && <span
            className="absolute w-3 h-3 bg-[var(--color-surface)] border-[var(--color-primary)]"
            style={{ left: b.tail - 6, ...(b.above ? { bottom: -7, borderRight: '1px solid', borderBottom: '1px solid' } : { top: -7, borderLeft: '1px solid', borderTop: '1px solid' }), transform: 'rotate(45deg)' }}
          />}
        </div>
      )}
      <div className="absolute left-0 top-0" style={{ transform: `translate(${view.x - 20}px, ${view.y - 20}px)`, transition: reduce ? 'none' : `transform ${view.ms}ms cubic-bezier(.4,.1,.2,1)` }}>
        <div key={view.ripple} className={view.ripple > 0 ? 'tour-demo-ripple' : ''} style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '2px solid var(--color-primary)' }} />
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: '50%',
            background: 'color-mix(in srgb, var(--color-primary) 38%, transparent)',
            border: '2px solid var(--color-primary)',
            boxShadow: '0 4px 14px rgba(0,0,0,.25)',
            transform: view.press ? 'scale(0.72)' : 'scale(1)',
            transition: reduce ? 'none' : 'transform .18s ease',
          }}
        />
      </div>
    </div>
  );
}
