import { SafeBlock } from '../../components/SafeBlock';
import { useT } from '../../i18n';
import { carryNotesFor, type Appointment } from './calendarRepo';

/** Alles, was zu einem Termin notiert wurde – Notiz, Mitnehmen, Nachbesprechung, Notiz für den nächsten Termin.
 * Überall gleich: Tagesrückblick, Wochenrückblick, Verlauf bei der Person. */
function AppointmentDetailsInner({ appointment: a, lang }: { appointment: Appointment; lang: 'de' | 'en' }) {
  const t = useT();
  const en = lang === 'en';
  const take = a.takeAlong ?? [];
  return (
    <div className="mt-1 flex flex-col gap-1" data-testid="appointment-details">
      {carryNotesFor(a).map((n, i) => (
        <p key={i} className="text-[12px] text-[var(--color-text-muted)] whitespace-pre-line">↳ {en ? 'From the last time' : 'Vom letzten Mal'}: {n}</p>
      ))}
      {a.note && <p className="text-[12.5px] text-[var(--color-text)] whitespace-pre-line">{a.note}</p>}
      {take.length > 0 && (
        <p className="text-[12px] text-[var(--color-text-muted)]">{en ? 'Take along' : 'Mitnehmen'}: {take.map((x) => `${x.done ? '☑' : '☐'} ${x.text}`).join('  ')}</p>
      )}
      {a.reflection && <p className="text-[12.5px] text-[var(--color-text-muted)] italic whitespace-pre-line">„{a.reflection}“</p>}
      {a.noteForNext && <p className="text-[12px] text-[var(--color-text-muted)] whitespace-pre-line">→ {t.calendar.followUp2NoteLabel}: {a.noteForNext}</p>}
    </div>
  );
}

/** Fehler in den Zusatzdetails dürfen nie den Rückblick lahmlegen. */
export function AppointmentDetails(props: { appointment: Appointment; lang: 'de' | 'en' }) {
  return <SafeBlock><AppointmentDetailsInner {...props} /></SafeBlock>;
}
