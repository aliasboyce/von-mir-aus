import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useL } from '../projects/useL';
import { appointmentsRepo, calendarBookmarksRepo, calendarCategoriesRepo, calendarPeriodsRepo, dayKey, wishesRepo } from './calendarRepo';
import { periodMeta } from './PeriodSheet';
import { schedulesOnDay } from '../routines/routineSchedule';

interface DayInfo { appts: { color: string; plan: boolean }[]; wishes: number; bookmarks: number; periods: string[] }

function useCalendarIndex(version: number): Map<string, DayInfo> {
  return useMemo(() => {
    void version;
    const map = new Map<string, DayInfo>();
    const get = (k: string) => { let v = map.get(k); if (!v) { v = { appts: [], wishes: 0, bookmarks: 0, periods: [] }; map.set(k, v); } return v; };
    const cats = calendarCategoriesRepo.getAll();
    appointmentsRepo.getAll().forEach((a) => get(a.date).appts.push({ color: cats.find((c) => c.id === a.categoryId)?.color ?? 'var(--color-text-faint)', plan: !!a.plan }));
    wishesRepo.getAll().forEach((w) => { get(w.day).wishes += 1; });
    calendarBookmarksRepo.getAll().forEach((b) => { get(b.day).bookmarks += 1; });
    calendarPeriodsRepo.getAll().forEach((p) => {
      const meta = periodMeta(p.kind);
      const [y, m, d] = p.from.split('-').map(Number);
      const end = new Date(`${p.to}T12:00:00`).getTime();
      for (let i = 0; i < 800; i++) {
        const cur = new Date(y, m - 1, d + i, 12);
        if (cur.getTime() > end) break;
        get(dayKey(cur)).periods.push(p.color ?? meta.color);
      }
    });
    return map;
  }, [version]);
}

/**
 * Monats- und Jahresansicht des Kalenders (gleiches Prinzip wie die Monatsübersicht im Scrapbook):
 * auf einen Blick, wo etwas steht. Ein Tipp auf einen Tag wählt ihn aus – darunter erscheint wie gewohnt sein Tag.
 */
export function CalendarMonthView({ mode, selected, todayKey, version, onSelect }: { mode: 'monat' | 'jahr'; selected: string; todayKey: string; version: number; onSelect: (day: string) => void }) {
  const { L, lang } = useL();
  const index = useCalendarIndex(version);
  const init = new Date(`${selected}T12:00:00`);
  const [cursor, setCursor] = useState({ y: init.getFullYear(), m: init.getMonth() });
  const [yearMode, setYearMode] = useState(mode === 'jahr');
  const locale = lang === 'en' ? 'en-GB' : 'de-DE';
  const wd = lang === 'en' ? ['M', 'T', 'W', 'T', 'F', 'S', 'S'] : ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const asYear = mode === 'jahr' && yearMode;

  const shiftMonth = (d: number) => setCursor((c) => { const n = new Date(c.y, c.m + d, 1); return { y: n.getFullYear(), m: n.getMonth() }; });
  const shiftYear = (d: number) => setCursor((c) => ({ y: c.y + d, m: c.m }));

  function monthCells(y: number, m: number): (number | null)[] {
    const lead = (new Date(y, m, 1).getDay() + 6) % 7;
    const n = new Date(y, m + 1, 0).getDate();
    return [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => i + 1)];
  }

  if (asYear) {
    return (
      <div data-testid="cal-year">
        <div className="flex items-center justify-between mb-3">
          <button type="button" onClick={() => shiftYear(-1)} className="w-11 h-11 flex items-center justify-center rounded-full" aria-label={L('Voriges Jahr', 'Previous year')} data-testid="cal-year-prev"><ChevronLeft size={20} /></button>
          <p className="text-[18px]" data-testid="cal-year-name">{cursor.y}</p>
          <button type="button" onClick={() => shiftYear(1)} className="w-11 h-11 flex items-center justify-center rounded-full" aria-label={L('Nächstes Jahr', 'Next year')} data-testid="cal-year-next"><ChevronRight size={20} /></button>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          {Array.from({ length: 12 }, (_, m) => {
            const cells = monthCells(cursor.y, m);
            const name = new Date(cursor.y, m, 1).toLocaleDateString(locale, { month: 'short' });
            const count = cells.reduce<number>((n, d) => (d ? n + (index.get(dayKey(new Date(cursor.y, m, d)))?.appts.length ?? 0) : n), 0);
            return (
              <button key={m} type="button" onClick={() => { setCursor({ y: cursor.y, m }); setYearMode(false); }} className="rounded-[var(--radius-md)] p-1.5 text-left border border-[var(--color-border)] bg-[var(--color-surface)]" aria-label={`${name} ${cursor.y}${count ? `, ${count}` : ''}`} data-testid="cal-year-month">
                <span className="flex items-baseline justify-between mb-1"><span className="text-[12.5px] capitalize">{name}</span>{count > 0 && <span className="text-[10px] text-[var(--color-text-faint)]">{count}</span>}</span>
                <span className="grid grid-cols-7 gap-[2px]" aria-hidden>
                  {cells.map((d, i) => {
                    if (!d) return <span key={`e${i}`} className="aspect-square" />;
                    const k = dayKey(new Date(cursor.y, m, d));
                    const inf = index.get(k);
                    const col = inf?.appts[0]?.color ?? (inf?.periods[0]) ?? (inf && (inf.wishes || inf.bookmarks) ? 'var(--color-accent-clay)' : undefined);
                    return <span key={k} className="aspect-square rounded-full" style={{ background: col ?? 'var(--color-border)', outline: k === todayKey ? '2px solid var(--color-primary)' : undefined, opacity: col ? 1 : 0.55 }} />;
                  })}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const cells = monthCells(cursor.y, cursor.m);
  const monthName = new Date(cursor.y, cursor.m, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  return (
    <div data-testid="cal-month">
      <div className="flex items-center justify-between mb-2">
        <button type="button" onClick={() => shiftMonth(-1)} className="w-11 h-11 flex items-center justify-center rounded-full" aria-label={L('Voriger Monat', 'Previous month')} data-testid="cal-month-prev"><ChevronLeft size={20} /></button>
        <button type="button" onClick={() => mode === 'jahr' && setYearMode(true)} className="text-[17px] capitalize min-h-[44px] px-3" data-testid="cal-month-name" aria-label={mode === 'jahr' ? L('Zur Jahresübersicht', 'To the year overview') : monthName}>{monthName}</button>
        <button type="button" onClick={() => shiftMonth(1)} className="w-11 h-11 flex items-center justify-center rounded-full" aria-label={L('Nächster Monat', 'Next month')} data-testid="cal-month-next"><ChevronRight size={20} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 mb-1">{wd.map((w, i) => <div key={i} className="text-center text-[11.5px] text-[var(--color-text-faint)]">{w}</div>)}</div>
      <div className="grid grid-cols-7 gap-1" data-testid="cal-month-grid">
        {cells.map((d, i) => {
          if (d === null) return <div key={`e${i}`} />;
          const k = dayKey(new Date(cursor.y, cursor.m, d));
          const inf = index.get(k);
          const isSel = k === selected;
          const pc = inf?.periods[0];
          const hasRoutine = schedulesOnDay(k).length > 0;
          return (
            <button
              key={k}
              type="button"
              onClick={() => onSelect(k)}
              aria-pressed={isSel}
              aria-label={`${d}. ${monthName}${inf?.appts.length ? `, ${inf.appts.length} ${L('Termine', 'appointments')}` : ''}`}
              className="relative aspect-square rounded-[10px] flex flex-col items-center pt-1"
              style={{ background: pc ? `${pc}2b` : isSel ? 'var(--color-primary-soft)' : 'var(--color-surface)', border: isSel ? '2px solid var(--color-primary)' : k === todayKey ? '2px solid var(--color-primary)' : '1px solid var(--color-border)' }}
              data-testid={inf && (inf.appts.length || inf.wishes || inf.bookmarks) ? 'cal-month-day-filled' : 'cal-month-day'}
            >
              <span className="text-[13px] leading-none" style={{ fontWeight: k === todayKey ? 700 : 400 }}>{d}</span>
              <span className="flex gap-[3px] mt-1 flex-wrap justify-center px-0.5">
                {inf?.appts.slice(0, 3).map((a, j) => <span key={j} className="w-[6px] h-[6px] rounded-full" style={{ background: a.color }} />)}
              </span>
              <span className="absolute bottom-0.5 left-0 right-0 flex justify-center gap-1 text-[9px] leading-none text-[var(--color-text-muted)]">
                {inf && inf.appts.length > 3 && <span>+{inf.appts.length - 3}</span>}
                {inf && inf.wishes > 0 && <span style={{ color: 'var(--color-accent-clay)' }}>♡</span>}
                {inf && inf.bookmarks > 0 && <span>🔖</span>}
                {hasRoutine && <span>🌱</span>}
              </span>
              {pc && <span className="absolute top-0 left-1 right-1 h-[3px] rounded-full" style={{ background: pc }} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
