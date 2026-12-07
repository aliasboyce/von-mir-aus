import { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { useL } from '../projects/useL';
import { OffsetChips } from './OffsetChips';
import {
  appointmentsRepo, calendarBookmarksRepo, calendarPeriodsRepo, dayKey, getReminderRules, reminderOffsets, reminderRulesStore, withReminders,
  type Appointment, type ReminderRules,
} from './calendarRepo';

/** Termine, die an anderer Stelle gepflegt werden (Projekt, Budget) – ihre Erinnerung ändert man dort. */
export const isManagedElsewhere = (a: Appointment) => !!a.projectId || a.id.startsWith('bud-');

/**
 * „Erinnerungen“ im Drei-Punkte-Menü des Kalenders: oben die allgemeinen Regeln (z. B. „immer 1 Tag vorher im Postfach“),
 * darunter jeder kommende Termin einzeln. Alles ist individuell: ob, wann, wie oft. Die Regeln gelten für Neues,
 * Bestehendes ändert sich nur, wenn die Person es ausdrücklich sagt („auf alle kommenden anwenden“).
 */
export function ReminderSheet({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const { L, lang } = useL();
  const [rules, setRulesState] = useState<ReminderRules>(() => getReminderRules());
  const [, setV] = useState(0);
  const [applied, setApplied] = useState<string | null>(null);
  const today = dayKey(new Date());
  const setRules = (r: ReminderRules) => { setRulesState(r); reminderRulesStore.set(r); onChanged(); };
  const refresh = () => { setV((v) => v + 1); onChanged(); };

  const upcoming = appointmentsRepo.getAll().filter((a) => a.date >= today).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)).slice(0, 40);
  const bookmarks = calendarBookmarksRepo.getAll().filter((b) => b.day >= today).sort((a, b) => `${a.day} ${a.time}`.localeCompare(`${b.day} ${b.time}`));
  const dateLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(lang === 'en' ? 'en-GB' : 'de-DE', { weekday: 'short', day: 'numeric', month: 'short' });

  function applyToAppointments() {
    const offs = rules.appointments.enabled ? rules.appointments.offsets : [];
    let n = 0;
    appointmentsRepo.getAll().forEach((a) => {
      if (a.date < today || isManagedElsewhere(a)) return;
      appointmentsRepo.save(withReminders({ ...a }, offs));
      n++;
    });
    setApplied(L(`${n} kommende Termine angepasst.`, `${n} upcoming appointments updated.`));
    refresh();
  }
  function applyToPeriods() {
    let n = 0;
    calendarPeriodsRepo.getAll().filter((p) => p.to >= today).forEach((p) => {
      calendarPeriodsRepo.save({ ...p, remindStart: rules.periods.remindStart, offerPdfAtEnd: rules.periods.offerPdfAtEnd });
      n++;
    });
    setApplied(L(`${n} Zeiträume angepasst.`, `${n} periods updated.`));
    refresh();
  }

  const card = 'rounded-[var(--radius-lg)] p-3.5 border border-[var(--color-border)] bg-[var(--color-surface)]';
  const h = 'text-[14.5px] font-medium mb-0.5';
  const sub = 'text-[12px] text-[var(--color-text-faint)] mb-2';
  const apply = 'mt-2.5 text-[12.5px] underline text-[var(--color-primary)] min-h-[36px] text-left';

  return (
    <Modal open onClose={onClose} title={L('Erinnerungen', 'Reminders')}>
      <div className="flex flex-col gap-3.5 pb-2" data-testid="reminder-sheet">
        <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed">{L('Erinnerungen erscheinen im Postfach, solange die App offen ist. Du bestimmst, ob, wann und wie oft – und alles lässt sich jederzeit einzeln ändern.', 'Reminders appear in the mailbox while the app is open. You decide whether, when and how often – and everything can be changed individually at any time.')}</p>

        <section className={card} data-testid="rule-appointments">
          <p className={h}>📅 {L('Termine', 'Appointments')}</p>
          <p className={sub}>{L('Voreinstellung für neue Termine (und eingeplante Routinen / Projekte).', 'Default for new appointments (and planned routines / projects).')}</p>
          <label className="flex items-center gap-2.5 text-[13.5px] min-h-[40px] mb-1"><input type="checkbox" className="w-5 h-5" checked={rules.appointments.enabled} onChange={(e) => setRules({ ...rules, appointments: { ...rules.appointments, enabled: e.target.checked } })} data-testid="rule-appt-on" />{L('Neue Termine erinnern mich automatisch', 'New appointments remind me automatically')}</label>
          {rules.appointments.enabled && <OffsetChips value={rules.appointments.offsets} onChange={(v) => setRules({ ...rules, appointments: { ...rules.appointments, offsets: v } })} lang={lang} testId="rule-appt-offsets" />}
          <button type="button" onClick={applyToAppointments} className={apply} data-testid="rule-appt-apply">{L('Auf alle kommenden Termine anwenden', 'Apply to all upcoming appointments')}</button>
        </section>

        <section className={card} data-testid="rule-wishes">
          <p className={h}>♡ {L('„Ich will“-Dinge / To-dos', '“I’d like to” things / to-dos')}</p>
          <p className={sub}>{L('Ein leiser Hinweis mit allem, was für den Tag auf deiner Liste steht – „mach ich nich“ und „kann ich nicht“ bleiben draußen.', 'One gentle note with what is on your list for the day – “I won’t” and “I can’t” items stay out.')}</p>
          <label className="flex items-center gap-2.5 text-[13.5px] min-h-[40px]"><input type="checkbox" className="w-5 h-5" checked={rules.wishes.enabled} onChange={(e) => setRules({ ...rules, wishes: { ...rules.wishes, enabled: e.target.checked } })} data-testid="rule-wish-on" />{L('Am Tag selbst erinnern', 'Remind me on the day')}</label>
          <label className="flex items-center gap-2.5 text-[13.5px] min-h-[40px]"><input type="checkbox" className="w-5 h-5" checked={rules.wishes.carryOver !== false} onChange={(e) => setRules({ ...rules, wishes: { ...rules.wishes, carryOver: e.target.checked } })} data-testid="rule-wish-carry" />{L('Offene Punkte von allein auf heute mitnehmen', 'Carry open items over to today automatically')}</label>
          {rules.wishes.enabled && (
            <div className="pl-7 flex flex-col gap-1">
              <label className="flex items-center gap-2 text-[13px]">{L('um', 'at')} <input type="time" className="input !w-auto" value={rules.wishes.time} onChange={(e) => setRules({ ...rules, wishes: { ...rules.wishes, time: e.target.value || '09:00' } })} data-testid="rule-wish-time" /></label>
              <label className="flex items-center gap-2.5 text-[13px] min-h-[40px]"><input type="checkbox" className="w-5 h-5" checked={rules.wishes.dayBefore} onChange={(e) => setRules({ ...rules, wishes: { ...rules.wishes, dayBefore: e.target.checked } })} />{L('auch am Tag davor (zur selben Uhrzeit)', 'also the day before (same time)')}</label>
            </div>
          )}
        </section>

        <section className={card} data-testid="rule-periods">
          <p className={h}>🏥 {L('Zeiträume, Aufenthalte, Urlaub', 'Periods, stays, holidays')}</p>
          <label className="flex items-center gap-2.5 text-[13.5px] min-h-[40px]"><input type="checkbox" className="w-5 h-5" checked={rules.periods.remindStart} onChange={(e) => setRules({ ...rules, periods: { ...rules.periods, remindStart: e.target.checked } })} />{L('Am Tag davor erinnern', 'Remind me the day before')}</label>
          <label className="flex items-center gap-2.5 text-[13.5px] min-h-[40px]"><input type="checkbox" className="w-5 h-5" checked={rules.periods.offerPdfAtEnd} onChange={(e) => setRules({ ...rules, periods: { ...rules.periods, offerPdfAtEnd: e.target.checked } })} />{L('Nach dem Ende das PDF anbieten', 'Offer the PDF afterwards')}</label>
          <button type="button" onClick={applyToPeriods} className={apply}>{L('Auf alle kommenden Zeiträume anwenden', 'Apply to all upcoming periods')}</button>
        </section>

        <section className={card} data-testid="rule-bookmarks">
          <p className={h}>🔖 {L('Lesezeichen', 'Bookmarks')}</p>
          <label className="flex items-center gap-2.5 text-[13.5px] min-h-[40px] mb-1"><input type="checkbox" className="w-5 h-5" checked={rules.bookmarks.enabled} onChange={(e) => setRules({ ...rules, bookmarks: { ...rules.bookmarks, enabled: e.target.checked } })} />{L('Neue Lesezeichen melden sich im Postfach', 'New bookmarks notify me in the mailbox')}</label>
          {rules.bookmarks.enabled && <OffsetChips value={rules.bookmarks.offsets} onChange={(v) => setRules({ ...rules, bookmarks: { ...rules.bookmarks, offsets: v.length ? [v[v.length - 1]] : [] } })} lang={lang} testId="rule-bm-offsets" />}
        </section>

        {applied && <p className="text-[13px] text-[var(--color-primary)]" role="status" data-testid="rule-applied">{applied}</p>}

        <p className="text-[14.5px] font-medium mt-1">{L('Einzeln ändern', 'Change individually')}</p>
        {upcoming.length === 0 && bookmarks.length === 0 && <p className="text-[13px] text-[var(--color-text-faint)]">{L('Gerade steht nichts an.', 'Nothing is coming up right now.')}</p>}
        {upcoming.map((a) => (
          <div key={a.id} className={card} data-testid="reminder-row">
            <p className="text-[12px] text-[var(--color-text-faint)] tabular-nums">{dateLabel(a.date)} · {a.time}</p>
            <p className="text-[14.5px] mb-2">{a.title}</p>
            {isManagedElsewhere(a)
              ? <p className="text-[12px] text-[var(--color-text-muted)]">{L('Diese Erinnerung stellst du dort ein, wo der Termin herkommt (Projekt / Budget).', 'Set this reminder where the entry comes from (project / budget).')}</p>
              : <OffsetChips value={reminderOffsets(a)} onChange={(v) => { appointmentsRepo.save(withReminders({ ...a }, v)); refresh(); }} lang={lang} testId="reminder-row-chips" />}
          </div>
        ))}
        {bookmarks.map((b) => (
          <div key={b.id} className={card} data-testid="reminder-row-bm">
            <p className="text-[12px] text-[var(--color-text-faint)] tabular-nums">{dateLabel(b.day)} · {b.time} · 🔖</p>
            <p className="text-[14.5px] mb-2">{b.title}</p>
            <OffsetChips value={b.remind == null ? [] : [b.remind]} onChange={(v) => { const last = v.filter((x) => x !== b.remind); calendarBookmarksRepo.save({ ...b, remind: last.length ? last[last.length - 1] : v.length === 0 ? null : b.remind, delivered: undefined }); refresh(); }} lang={lang} testId="reminder-row-bm-chips" />
          </div>
        ))}
      </div>
    </Modal>
  );
}
