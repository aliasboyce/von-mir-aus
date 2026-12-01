import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { GripVertical } from 'lucide-react';
import { useL } from '../../features/projects/useL';

/**
 * Reihenfolge per Ziehen ändern – ganz einfach: den Griff links anfassen und an die Stelle ziehen.
 * - Funktioniert mit Finger und Maus (Pointer-Events); nur der Griff fängt die Berührung, normales Scrollen bleibt frei.
 * - Am Rand scrollt die Seite von selbst mit.
 * - Ohne Ziehen: Pfeiltaste hoch/runter auf dem fokussierten Griff verschiebt um einen Platz.
 * - Während des Ziehens ändert sich nichts an den Daten; erst beim Loslassen wird die neue Reihenfolge gemeldet.
 */
export interface DragHandleProps {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
}

export function moveItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= arr.length || to >= arr.length) return arr;
  const next = [...arr];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  let p = el?.parentElement ?? null;
  while (p) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    p = p.parentElement;
  }
  return null;
}

/** welcher Platz liegt unter der Mitte des gezogenen Eintrags */
function overIndex(tops: number[], heights: number[], center: number): number {
  if (center < tops[0]) return 0;
  for (let i = 0; i < tops.length; i++) {
    const end = i < tops.length - 1 ? tops[i + 1] : tops[i] + heights[i];
    if (center < end) return i;
  }
  return tops.length - 1;
}

interface DragState { id: string; from: number; over: number; dy: number }

export function DragList<T extends { id: string }>({
  items,
  onReorder,
  renderItem,
  className,
  itemClassName,
  testId,
  itemTestId,
  itemProps,
}: {
  items: T[];
  onReorder: (next: T[]) => void;
  renderItem: (item: T, ctx: { handle: ReactNode; dragging: boolean; index: number }) => ReactNode;
  className?: string;
  itemClassName?: string;
  testId?: string;
  itemTestId?: string;
  /** zusätzliche Attribute je Eintrag (z. B. data-done) */
  itemProps?: (item: T) => Record<string, string>;
}) {
  const { L } = useL();
  const [drag, setDrag] = useState<DragState | null>(null);
  const liRefs = useRef(new Map<string, HTMLLIElement>());
  const geo = useRef<{ tops: number[]; heights: number[]; stride: number; sp: HTMLElement | null; scroll0: number; startY: number; lastY: number } | null>(null);
  const raf = useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    geo.current = null;
    setDrag(null);
  }, []);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const scrollNow = () => (geo.current?.sp ? geo.current.sp.scrollTop : window.scrollY);

  const compute = useCallback((clientY: number, id: string, from: number) => {
    const g = geo.current;
    if (!g) return;
    const dy = clientY - g.startY + (scrollNow() - g.scroll0);
    const center = g.tops[from] + g.heights[from] / 2 + dy;
    const over = overIndex(g.tops, g.heights, center);
    setDrag({ id, from, over, dy });
  }, []);

  const begin = (e: ReactPointerEvent<HTMLElement>, id: string) => {
    if (e.button !== undefined && e.button > 0) return;
    const list = itemsRef.current;
    const from = list.findIndex((x) => x.id === id);
    if (from < 0 || list.length < 2) return;
    e.preventDefault();
    const els = list.map((x) => liRefs.current.get(x.id));
    if (els.some((x) => !x)) return;
    const rects = els.map((x) => x!.getBoundingClientRect());
    const sp = scrollParentOf(els[0]!);
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
    const stride = rects[from].height + gap;
    geo.current = { tops: rects.map((r) => r.top), heights: rects.map((r) => r.height), stride, sp, scroll0: sp ? sp.scrollTop : window.scrollY, startY: e.clientY, lastY: e.clientY };
    const target = e.currentTarget;
    try { target.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    setDrag({ id, from, over: from, dy: 0 });
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch { /* ignore */ } }

    const move = (ev: PointerEvent) => {
      if (!geo.current) return;
      geo.current.lastY = ev.clientY;
      compute(ev.clientY, id, from);
    };
    const tick = () => {
      const g = geo.current;
      if (!g) return;
      const vh = window.innerHeight;
      const edge = 80;
      let d = 0;
      if (g.lastY < edge) d = -Math.ceil((edge - g.lastY) / 6);
      else if (g.lastY > vh - edge) d = Math.ceil((g.lastY - (vh - edge)) / 6);
      if (d !== 0) {
        if (g.sp) g.sp.scrollTop += d; else window.scrollBy(0, d);
        compute(g.lastY, id, from);
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    const end = (ev: PointerEvent, cancelled: boolean) => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', cancel);
      try { target.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
      const g = geo.current;
      let over = from;
      if (g && !cancelled) {
        const dy = ev.clientY - g.startY + (scrollNow() - g.scroll0);
        const center = g.tops[from] + g.heights[from] / 2 + dy;
        over = overIndex(g.tops, g.heights, center);
      }
      stop();
      if (!cancelled && over !== from) onReorderRef.current(moveItem(itemsRef.current, from, over));
    };
    const up = (ev: PointerEvent) => end(ev, false);
    const cancel = (ev: PointerEvent) => end(ev, true);
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', cancel);
  };

  const key = (e: KeyboardEvent<HTMLElement>, id: string) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const list = itemsRef.current;
    const from = list.findIndex((x) => x.id === id);
    const to = from + (e.key === 'ArrowUp' ? -1 : 1);
    if (to < 0 || to >= list.length) return;
    onReorderRef.current(moveItem(list, from, to));
    const el = e.currentTarget;
    requestAnimationFrame(() => el.focus());
  };

  return (
    <ul className={className} data-testid={testId} data-dragging={drag ? '1' : '0'}>
      {items.map((item, index) => {
        let style: CSSProperties | undefined;
        const dragging = drag?.id === item.id;
        if (drag && geo.current) {
          if (dragging) {
            style = { transform: `translateY(${drag.dy}px)`, zIndex: 20, position: 'relative', boxShadow: '0 8px 22px rgba(0,0,0,0.18)', transition: 'box-shadow 120ms', touchAction: 'none' };
          } else {
            const { from, over } = drag;
            let shift = 0;
            if (from < over && index > from && index <= over) shift = -geo.current.stride;
            else if (from > over && index < from && index >= over) shift = geo.current.stride;
            style = { transform: shift ? `translateY(${shift}px)` : undefined, transition: 'transform 150ms ease' };
          }
        }
        const handle = (
          <button
            type="button"
            onPointerDown={(e) => begin(e, item.id)}
            onKeyDown={(e) => key(e, item.id)}
            className="shrink-0 w-9 h-11 flex items-center justify-center text-[var(--color-text-faint)] cursor-grab active:cursor-grabbing no-print"
            style={{ touchAction: 'none', WebkitTapHighlightColor: 'transparent' }}
            aria-label={L('Reihenfolge ändern: festhalten und ziehen (oder Pfeiltaste hoch/runter)', 'Change order: hold and drag (or arrow up/down)')}
            data-testid="drag-handle"
          >
            <GripVertical size={18} />
          </button>
        );
        return (
          <li
            key={item.id}
            ref={(el) => { if (el) liRefs.current.set(item.id, el); else liRefs.current.delete(item.id); }}
            className={itemClassName}
            style={style}
            data-testid={itemTestId}
            data-drag-id={item.id}
            {...(itemProps ? itemProps(item) : {})}
          >
            {renderItem(item, { handle, dragging, index })}
          </li>
        );
      })}
    </ul>
  );
}
