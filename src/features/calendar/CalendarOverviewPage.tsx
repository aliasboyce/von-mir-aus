import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TopBar } from '../../components/navigation/TopBar';
import { HelpButton } from '../../components/navigation/HelpButton';
import { useT } from '../../i18n';
import { useSettings } from '../../state/SettingsContext';
import { networkRepo } from '../safetyNet/networkRepo';
import { PersonLine } from './PersonAvatar';
import { AppointmentFormModal } from './AppointmentFormModal';
import { PlanSheet, planInfo } from './PlanSheet';
import { appointmentsRepo, calendarCategoriesRepo, calendarPeriodsRepo, personEntriesOf, startOf, type Appointment } from './calendarRepo';
import { ReminderMark } from './ReminderMark';
import { periodMeta } from './PeriodSheet';
import { useL } from '../projects/useL';

/** "Spaetere Termine schon eintragen und eine Terminuebersicht
 * anschauen — die Hauptseite zeigt aber immer nur die naechsten sieben
 * Tage"-Auftrag: every appointment, upcoming first (soonest on top),
 * past ones tucked under a toggle. */
export function CalendarOverviewPage() {
  const t = useT();
  const { L, lang } = useL();
  const { settings } = useSettings();
  const locale = settings.language === 'de' ? 'de-DE' : 'en-US';
  const [, setVersion] = useState(0);
  const [showPast, setShowPast] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  // /kalender/uebersicht?open=<id> — opened from a network person's next appointment
  const [editing, setEditing] = useState<Appointment | null>(() => appointmentsRepo.getById(searchParams.get('open') ?? '') ?? null);
  const now = Date.now();
  const all = appointmentsRepo.getAll();
  const upcoming = all.filter((a) => startOf(a).getTime() >= now - 60 * 60 * 1000).sort((a, b) => startOf(a).getTime() - startOf(b).getTime());
  const past = all.filter((a) => startOf(a).getTime() < now - 60 * 60 * 1000).sort((a, b) => startOf(b).getTime() - startOf(a).getTime());
  const categories = calendarCategoriesRepo.getAll();
  const people = networkRepo.getAll().filter((e) => e.category === 'person');

  function row(a: Appointment) {
    const cat = categories.find((c) => c.id === a.categoryId);
    const persons = personEntriesOf(a, people);
    return (
      <button key={a.id} onClick={() => setEditing(a)} className="text-left rounded-[var(--radius-lg)] p-3" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderLeft: `5px solid ${cat?.color ?? 'var(--color-text-faint)'}` }}>
        <p className="text-[12px] text-[var(--color-text-faint)] tabular-nums">
          {startOf(a).toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })} · {a.time}{a.endTime ? `–${a.endTime}` : ''}
          {cat && <span style={{ color: cat.color }}> · {cat.label}</span>}
          <ReminderMark a={a} lang={lang} />
        </p>
        <p className="text-[14.5px] text-[var(--color-text)]">{planInfo(a)?.emoji ?? ''} {a.title}</p>
        {persons.length > 0 && (
          <div className="mt-1 flex flex-col gap-1">
            {persons.map((person) => <PersonLine key={person.id} entry={person} size={26} />)}
          </div>
        )}
      </button>
    );
  }

  return (
    <div className="animate-in">
      <TopBar action={<HelpButton helpKey="kalender" />} />
      <div className="px-5 pb-12">
        <h1 className="text-[24px] mb-1">{t.calendar.overviewTitle}</h1>
        <p className="text-[14px] text-[var(--color-text-muted)] mb-5">{t.calendar.overviewSubtitle}</p>
        <Link to="/kalender" className="text-[13px] text-[var(--color-primary)] block mb-5 hit44">
          ← {t.calendar.title}
        </Link>

        {calendarPeriodsRepo.getAll().length > 0 && (
          <div className="mb-6" data-testid="overview-periods">
            <p className="text-[12px] uppercase tracking-wide text-[var(--color-text-faint)] mb-2">{L('Zeiträume, Aufenthalte, Urlaub', 'Periods, stays, holidays')}</p>
            <div className="flex flex-col gap-2">
              {calendarPeriodsRepo.getAll().sort((a, b) => b.from.localeCompare(a.from)).map((p) => {
                const m = periodMeta(p.kind);
                const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
                return (
                  <Link key={p.id} to={`/kalender?zeitraum=${p.id}`} className="rounded-[var(--radius-lg)] p-3 flex items-center gap-3" style={{ background: `${p.color ?? m.color}1f`, border: `1.5px solid ${p.color ?? m.color}` }}>
                    <span className="text-[22px]" aria-hidden>{m.emoji}</span>
                    <span className="min-w-0"><span className="block text-[12px] text-[var(--color-text-muted)] tabular-nums">{fmt(p.from)} – {fmt(p.to)}</span><span className="block text-[14.5px]">{p.title}</span></span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        <p className="text-[12px] uppercase tracking-wide text-[var(--color-text-faint)] mb-2">{t.calendar.overviewUpcoming}</p>
        <div className="flex flex-col gap-2 mb-6">
          {upcoming.length === 0 && <p className="text-[13px] text-[var(--color-text-faint)]">{t.calendar.overviewEmpty}</p>}
          {upcoming.map(row)}
        </div>

        {past.length > 0 && (
          <>
            <button onClick={() => setShowPast((v) => !v)} className="text-[13px] text-[var(--color-text-muted)] mb-2">
              {t.calendar.overviewPast} ({past.length}) {showPast ? '▲' : '▼'}
            </button>
            {showPast && <div className="flex flex-col gap-2 opacity-80">{past.map(row)}</div>}
          </>
        )}
      </div>
      <AppointmentFormModal
        key={editing?.id ?? 'none'}
        open={!!editing && !editing.plan}
        appointment={editing}
        onClose={() => {
          setEditing(null);
          if (searchParams.get('open')) setSearchParams({}, { replace: true });
        }}
        onSaved={() => {
          setEditing(null);
          if (searchParams.get('open')) setSearchParams({}, { replace: true });
          setVersion((v) => v + 1);
        }}
        onDeleted={() => {
          setEditing(null);
          setVersion((v) => v + 1);
        }}
      />
      {editing?.plan && <PlanSheet key={editing.id} kind={editing.plan.kind} day={editing.date} existing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setVersion((v) => v + 1); }} />}
    </div>
  );
}
