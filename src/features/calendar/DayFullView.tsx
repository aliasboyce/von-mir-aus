import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Check, Play, ArrowRight, X } from 'lucide-react';
import { useL } from '../projects/useL';
import { useSettings } from '../../state/SettingsContext';
import { networkRepo } from '../safetyNet/networkRepo';
import { routinesRepo } from '../routines/routinesRepo';
import { describePattern, markHandled, schedulesOnDay, type RoutineSchedule } from '../routines/routineSchedule';
import { personLabelOf, appointmentsOnDay, bookmarksOnDay, calendarCategoriesRepo, parseDay, periodsOnDay, wishesOnDay, wishesRepo, type Appointment, type CalendarBookmark } from './calendarRepo';
import { ReminderMark } from './ReminderMark';
import { periodDayInfo, periodMeta } from './PeriodSheet';
import { planInfo } from './PlanSheet';
import { IntentBadges } from './wishIntents';

type Item = { time: string; kind: 'appt'; a: Appointment } | { time: string; kind: 'sched'; s: RoutineSchedule } | { time: string; kind: 'bm'; b: CalendarBookmark };

/**
 * „Tag groß“: der gewählte Tag füllt den ganzen Bildschirm – Termine, Routinen (mit großem Starten-Knopf) und
 * „Ich muss gar nichts, aber ich will“ in einer ruhigen Zeitleiste. Nichts muss abgehakt werden; es wird nichts gezählt.
 */
export function DayFullView({ day, todayKey, onClose, onEditAppt, onEditSched }: { day: string; todayKey: string; onClose: () => void; onEditAppt: (a: Appointment) => void; onEditSched: (s: RoutineSchedule) => void }) {
  const { L, lang } = useL();
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [, setV] = useState(0);
  const locale = settings.language === 'de' ? 'de-DE' : 'en-US';
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 30000); return () => window.clearInterval(t); }, []);
  const categories = calendarCategoriesRepo.getAll();
  const people = networkRepo.getAll();
  const items: Item[] = [
    ...appointmentsOnDay(day).map((a) => ({ time: a.time, kind: 'appt' as const, a })),
    ...schedulesOnDay(day).map((s) => ({ time: s.time, kind: 'sched' as const, s })),
    ...bookmarksOnDay(day).map((b) => ({ time: b.time, kind: 'bm' as const, b })),
  ].sort((x, y) => x.time.localeCompare(y.time));
  const wishes = wishesOnDay(day);
  const periods = periodsOnDay(day);
  const isToday = day === todayKey;
  const nowHM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const markerIdx = isToday ? items.findIndex((i) => i.time > nowHM) : -1;
  const big = 'w-full text-left rounded-[22px] p-4 flex items-center gap-3.5';

  return createPortal(
    <div className="fixed inset-0 z-[260] overflow-y-auto" style={{ background: 'var(--color-bg)' }} data-testid="day-full">
      <div className="max-w-[560px] mx-auto px-5 pb-16" style={{ paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            {isToday && <p className="text-[13px] uppercase tracking-wide text-[var(--color-primary)]">{L('Heute', 'Today')}</p>}
            <h1 className="text-[30px] leading-tight font-light">{parseDay(day).toLocaleDateString(locale, { weekday: 'long' })}</h1>
            <p className="text-[16px] text-[var(--color-text-muted)]">{parseDay(day).toLocaleDateString(locale, { day: 'numeric', month: 'long' })}</p>
          </div>
          <button onClick={onClose} aria-label={L('Schließen', 'Close')} className="w-12 h-12 rounded-full border border-[var(--color-border-strong)] flex items-center justify-center shrink-0" data-testid="day-full-close"><X size={22} /></button>
        </div>

        {periods.map((p) => {
          const m = periodMeta(p.kind);
          const info = periodDayInfo(p, day);
          return (
            <div key={p.id} className="flex items-center gap-3.5 rounded-[22px] p-4 mb-3" style={{ background: `${p.color ?? m.color}1f`, border: `2px solid ${p.color ?? m.color}` }} data-testid="day-full-period">
              <span className="text-[28px]" aria-hidden>{m.emoji}</span>
              <span><span className="block text-[13px] text-[var(--color-text-muted)]">{lang === 'en' ? m.en : m.de}{info ? ` · ${L(`Tag ${info.n} von ${info.total}`, `day ${info.n} of ${info.total}`)}` : ''}</span><span className="block text-[18px]">{p.title}</span></span>
            </div>
          );
        })}
        {items.length === 0 && <p className="text-[15px] text-[var(--color-text-muted)] mb-6" data-testid="day-full-empty">{L('Für diesen Tag steht nichts an.', 'Nothing is planned for this day.')}</p>}
        <div className="flex flex-col gap-3 mb-8">
          {items.map((it, i) => (
            <div key={it.kind === 'appt' ? it.a.id : it.kind === 'bm' ? `b-${it.b.id}` : `${it.s.id}`}>
              {markerIdx === i && <div className="flex items-center gap-2 my-1 text-[12px] text-[var(--color-primary)]" aria-hidden="true"><span className="flex-1 border-t-2 border-[var(--color-primary)]" />{L('jetzt', 'now')} {nowHM}</div>}
              {it.kind === 'bm' ? (
                <div className="flex items-stretch rounded-[22px] overflow-hidden" style={{ background: 'var(--color-surface-muted)', border: '2px dotted var(--color-primary)' }} data-testid="day-full-bm">
                  <div className="flex-1 min-w-0 flex items-center gap-3.5 p-4">
                    <span className="w-14 h-14 rounded-full flex items-center justify-center text-[28px] shrink-0 bg-[var(--color-primary-soft)]" aria-hidden>{it.b.emoji ?? '🔖'}</span>
                    <span className="min-w-0"><span className="block text-[13px] tabular-nums text-[var(--color-text-muted)]">{it.b.time} · {L('Lesezeichen', 'Bookmark')}</span><span className="block text-[18px] leading-snug">{it.b.title}</span></span>
                  </div>
                  <button onClick={() => navigate(it.b.path)} className="shrink-0 w-[92px] flex flex-col items-center justify-center gap-1 text-[14px] bg-[var(--color-primary-soft)]"><ArrowRight size={22} />{L('Öffnen', 'Open')}</button>
                </div>
              ) : it.kind === 'sched' ? (
                (() => {
                  const r = routinesRepo.getById(it.s.routineId);
                  const color = r?.color ?? '#6fbf73';
                  return (
                    <div className="flex items-stretch rounded-[22px] overflow-hidden" style={{ background: `${color}1f`, border: `2px dashed ${color}` }} data-testid="day-full-routine">
                      <button onClick={() => onEditSched(it.s)} className="flex-1 min-w-0 text-left flex items-center gap-3.5 p-4">
                        <span className="w-14 h-14 rounded-full flex items-center justify-center text-[28px] shrink-0" style={{ background: `${color}40` }} aria-hidden>{r?.emoji ?? '🌱'}</span>
                        <span className="min-w-0">
                          <span className="block text-[13px] tabular-nums text-[var(--color-text-muted)]">{it.s.time} · {L('Routine', 'Routine')} · {describePattern(it.s, lang)}</span>
                          <span className="block text-[18px] leading-snug">{r?.title}</span>
                        </span>
                      </button>
                      <button onClick={() => { markHandled(it.s.id, day); navigate(`/entdecken/routinen/${it.s.routineId}/start`); }} className="shrink-0 w-[92px] flex flex-col items-center justify-center gap-1 text-[14px]" style={{ background: `${color}40` }} data-testid="day-full-start"><Play size={22} />{L('Starten', 'Start')}</button>
                    </div>
                  );
                })()
              ) : (
                (() => {
                  const a = it.a;
                  const pi = planInfo(a);
                  const person = personLabelOf(a, people, lang);
                  const color = pi?.color ?? categories.find((c) => c.id === a.categoryId)?.color ?? 'var(--color-text-faint)';
                  return (
                    <div className="flex items-stretch rounded-[22px] overflow-hidden" style={{ background: pi ? `${color}1f` : 'var(--color-surface)', border: pi ? `2px dashed ${color}` : '1px solid var(--color-border)', borderLeft: pi ? undefined : `6px solid ${color}` }}>
                      <button onClick={() => onEditAppt(a)} className={`${big} flex-1`}>
                        {pi && <span className="w-14 h-14 rounded-full flex items-center justify-center text-[28px] shrink-0" style={{ background: `${color}40` }} aria-hidden>{pi.emoji}</span>}
                        <span className="min-w-0">
                          <span className="block text-[13px] tabular-nums text-[var(--color-text-muted)]">{a.time}{a.endTime ? `–${a.endTime}` : ''}{person ? ` · ${person.name}` : ''}<ReminderMark a={a} lang={lang} /></span>
                          <span className="block text-[18px] leading-snug">{a.title}</span>
                          {a.note && <span className="block text-[13.5px] text-[var(--color-text-muted)] mt-1 whitespace-pre-line">{a.note}</span>}
                          {(a.takeAlong ?? []).length > 0 && <span className="block text-[13px] text-[var(--color-text-muted)] mt-1">{lang === 'en' ? 'Take along' : 'Mitnehmen'}: {(a.takeAlong ?? []).map((x) => `${x.done ? '☑' : '☐'} ${x.text}`).join('  ')}</span>}
                        </span>
                      </button>
                      {pi?.exists && <button onClick={() => navigate(pi.open)} className="shrink-0 w-[92px] flex flex-col items-center justify-center gap-1 text-[14px]" style={{ background: `${color}40` }}>{a.plan?.kind === 'routine' ? <Play size={22} /> : <ArrowRight size={22} />}{lang === 'en' ? pi.openLabelEn : pi.openLabelDe}</button>}
                    </div>
                  );
                })()
              )}
            </div>
          ))}
          {isToday && markerIdx === -1 && items.length > 0 && <div className="flex items-center gap-2 my-1 text-[12px] text-[var(--color-primary)]" aria-hidden="true"><span className="flex-1 border-t-2 border-[var(--color-primary)]" />{L('jetzt', 'now')} {nowHM}</div>}
        </div>

        {wishes.length > 0 && (
          <div className="rounded-[var(--radius-lg)] p-4" style={{ background: 'var(--color-surface-muted)' }}>
            <p className="text-[14px] font-medium mb-2">{L('Ich muss gar nichts, aber ich will:', 'I don’t have to, but I’d like to:')}</p>
            {wishes.map((w) => (
              <button key={w.id} onClick={() => { wishesRepo.save({ ...w, done: !w.done }); setV((v) => v + 1); }} aria-pressed={w.done} className="w-full flex items-center gap-3 min-h-[52px] text-left">
                <span className="w-7 h-7 rounded-full flex items-center justify-center shrink-0" style={w.done ? { background: 'var(--color-text-faint)', color: '#fff' } : { border: '1.5px solid var(--color-primary)' }}>{w.done && <Check size={15} />}</span>
                <span className="flex flex-col gap-1.5 py-1.5">
                  <span className="text-[17px]" style={{ textDecoration: w.done ? 'line-through' : 'none', opacity: w.done ? 0.7 : 1 }}>{w.text}</span>
                  {!w.done && w.carriedFrom && w.carriedFrom < w.day && <span className="text-[12px] text-[var(--color-text-muted)]">{L('mitgenommen von', 'carried over from')} {new Date(`${w.carriedFrom}T12:00:00`).toLocaleDateString(lang === 'en' ? 'en-US' : 'de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}</span>}
                  <IntentBadges wish={w} lang={lang} size={13} />
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
