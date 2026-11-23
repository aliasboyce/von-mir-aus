import { offsetLabel, reminderOffsets, type Appointment } from './calendarRepo';

/** Kleine Kennzeichnung am Termin: er hat eine Erinnerung (mit Vorlaufzeit). */
export function ReminderMark({ a, lang }: { a: Appointment; lang: 'de' | 'en' }) {
  const offs = reminderOffsets(a);
  if (offs.length === 0) return null;
  return <span className="text-[var(--color-text-faint)]" data-testid="reminder-mark" title={offs.map((o) => offsetLabel(o, lang)).join(', ')}> · 🔔 {offs.map((o) => offsetLabel(o, lang)).join(', ')}</span>;
}

