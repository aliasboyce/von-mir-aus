import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getUiLanguage } from '../../services/uiLanguage';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { useT } from '../../i18n';
import { createId } from '../../services/storage/repository';
import { networkRepo } from '../safetyNet/networkRepo';
import { PersonAvatar } from './PersonAvatar';
import { appointmentsRepo, calendarCategoriesRepo, dayKey, getReminderRules, joinNames, personIdsOf, pushHintSeenStore, reminderOffsets, withReminders, type Appointment } from './calendarRepo';
import { OffsetChips } from './OffsetChips';
import { TakeAlongEditor } from './TakeAlong';
import { PushHintModal } from './PushHintModal';
import { applyCalendarChange } from '../projects/projectCalendar';

interface Props {
  open: boolean;
  /** An existing appointment to edit, or null for a new one. */
  appointment: Appointment | null;
  /** Prefill for a new appointment. */
  defaults?: Partial<Pick<Appointment, 'date' | 'time' | 'personId' | 'personIds' | 'categoryId' | 'title' | 'previousAppointmentId' | 'note'>>;
  onClose: () => void;
  onSaved: (a: Appointment) => void;
  onDeleted?: (id: string) => void;
}

const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const WD_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WDLONG_EN = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WDLONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{label}</span>
      {children}
    </label>
  );
}

/**
 * "Termine mit Uhrzeit und Datum eintragen, gleich Erinnerungen
 * erstellen, Termin mit ... (Person aus dem Netzwerk)"-Auftrag.
 * Mounted with key={appointment?.id ?? 'new'} by its callers (same
 * remount-instead-of-reset pattern as SkillFormModal.tsx), so every
 * field is a plain useState initialised from the props.
 */
export function AppointmentFormModal({ open, appointment, defaults, onClose, onSaved, onDeleted }: Props) {
  const t = useT();
  const navigate = useNavigate();
  const uiLang = getUiLanguage();
  const people = networkRepo.getAll().filter((e) => e.category === 'person');
  const categories = calendarCategoriesRepo.getAll();
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const [title, setTitle] = useState(appointment?.title ?? defaults?.title ?? '');
  const [date, setDate] = useState(appointment?.date ?? defaults?.date ?? todayKey);
  const [time, setTime] = useState(appointment?.time ?? defaults?.time ?? '10:00');
  const [categoryId, setCategoryId] = useState<string | undefined>(appointment?.categoryId ?? defaults?.categoryId);
  const [personIds, setPersonIds] = useState<string[]>(() => (appointment ? personIdsOf(appointment) : defaults ? personIdsOf(defaults) : []));
  const togglePerson = (id: string) => setPersonIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  // Wiederholung (nur beim Neuanlegen): einzelne Wochentage mit eigener Uhrzeit, Woche für Woche
  const isEn = uiLang === 'en';
  const [repeatOn, setRepeatOn] = useState(false);
  const [repeatDays, setRepeatDays] = useState<Record<number, string>>({});
  const [repeatWeeks, setRepeatWeeks] = useState(8);
  const [note, setNote] = useState(appointment?.note ?? defaults?.note ?? '');
  const [takeAlong, setTakeAlong] = useState(appointment?.takeAlong ?? []);
  const [reminders, setReminders] = useState<number[]>(() => {
    if (appointment) return reminderOffsets(appointment);
    const rule = getReminderRules().appointments;
    return rule.enabled ? rule.offsets : [];
  });
  const [hintOpen, setHintOpen] = useState(false);
  const [pending, setPending] = useState<Appointment | null>(null);

  const chosenNames = personIds.map((id) => people.find((p) => p.id === id)?.name).filter((n): n is string => !!n);
  const personTitle = chosenNames.length > 0 ? t.calendar.withPerson.replace('{name}', joinNames(chosenNames, isEn ? 'en' : 'de')) : '';
  const effectiveTitle = title.trim() || personTitle;
  const primaryPersonId = personIds[0];
  const seriesMates = appointment?.seriesId ? appointmentsRepo.getAll().filter((x) => x.seriesId === appointment.seriesId && x.id !== appointment.id) : [];
  const seriesLater = seriesMates.filter((x) => `${x.date}T${x.time}` > `${appointment?.date}T${appointment?.time}`);

  /** Alle Termine einer Wiederholung: ab dem gewählten Datum, Woche für Woche, je Wochentag mit eigener Uhrzeit. */
  function occurrences(): { date: string; time: string }[] {
    const start = new Date(`${date}T12:00:00`);
    if (Number.isNaN(start.getTime())) return [];
    const monday = new Date(start);
    monday.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const out: { date: string; time: string }[] = [];
    for (let w = 0; w < repeatWeeks; w++) {
      Object.keys(repeatDays).map(Number).sort((a, b) => a - b).forEach((d) => {
        const day = new Date(monday);
        day.setDate(monday.getDate() + w * 7 + d);
        if (day.getTime() < start.getTime() - 12 * 3600 * 1000) return;
        out.push({ date: dayKey(day), time: repeatDays[d] || time });
      });
    }
    return out;
  }
  const repeating = !appointment && repeatOn && Object.keys(repeatDays).length > 0;
  const occ = repeating ? occurrences() : [];
  function toggleRepeatDay(d: number) {
    setRepeatDays((cur) => {
      const n = { ...cur };
      if (d in n) delete n[d]; else n[d] = time;
      return n;
    });
  }
  function turnRepeatOn() {
    setRepeatOn(true);
    setRepeatDays((cur) => {
      if (Object.keys(cur).length > 0) return cur;
      const wd = (new Date(`${date}T12:00:00`).getDay() + 6) % 7;
      return { [wd]: time };
    });
  }

  function persist(a: Appointment, more: Appointment[] = []) {
    more.forEach((m) => appointmentsRepo.save(m));
    appointmentsRepo.save(a);
    onSaved(a);
  }
  const [pendingMore, setPendingMore] = useState<Appointment[]>([]);

  /** Projekt-Termin: nur Datum/Uhrzeit (oder „erledigt“) – das wird ins Projekt zurückgeschrieben */
  function saveProjectAppt(done: boolean) {
    if (!appointment?.projectId) return;
    const ok = applyCalendarChange(appointment, done ? { done: true } : { date, time }, uiLang);
    if (!ok) return;
    const fresh = appointmentsRepo.getById(appointment.id);
    // abgehakt: der Termin verschwindet aus dem Kalender (er ist im Projekt erledigt)
    onSaved(fresh ?? { ...appointment, date, time });
  }

  function handleSave() {
    if (appointment?.projectId) { saveProjectAppt(false); return; }
    if (!effectiveTitle || !date) return;
    const now = new Date().toISOString();
    const base = appointment;
    const timeChanged = base && (base.date !== date || base.time !== time);
    const saved: Appointment = withReminders({
      id: base?.id ?? createId('appt'),
      title: effectiveTitle,
      date,
      time,
      categoryId,
      personId: primaryPersonId,
      personIds: personIds.length > 1 ? personIds : undefined,
      seriesId: base?.seriesId,
      note: note.trim() || undefined,
      takeAlong: takeAlong.length > 0 ? takeAlong : undefined,
      reminderMinutes: null,
      remindersDelivered: base?.remindersDelivered,
      // A moved appointment gets its reminder / follow-up again.
      reminderDeliveredAt: timeChanged ? undefined : base?.reminderDeliveredAt,
      followUpDeliveredAt: timeChanged ? undefined : base?.followUpDeliveredAt,
      reflection: base?.reflection,
      reflectionAt: base?.reflectionAt,
      noteForNext: base?.noteForNext,
      previousAppointmentId: base?.previousAppointmentId ?? defaults?.previousAppointmentId,
      createdAt: base?.createdAt ?? now,
      updatedAt: now,
    }, reminders);
    // First appointment with a reminder: say once, clearly, that reminders
    // only show inside the app.
    // Wiederholung: jeder Termin der Serie bekommt dieselben Angaben, nur Datum/Uhrzeit sind anders
    let more: Appointment[] = [];
    if (repeating && occ.length > 0) {
      const sid = createId('series');
      const all = occ.map((o, i): Appointment => ({ ...saved, id: i === 0 ? saved.id : createId('appt'), date: o.date, time: o.time, seriesId: sid, remindersDelivered: undefined }));
      saved.date = all[0].date;
      saved.time = all[0].time;
      saved.seriesId = sid;
      more = all.slice(1);
    }
    if (!pushHintSeenStore.get()) {
      setPending(saved);
      setPendingMore(more);
      setHintOpen(true);
      return;
    }
    persist(saved, more);
  }

  function confirmHint() {
    pushHintSeenStore.set(true);
    setHintOpen(false);
    if (pending) persist(pending, pendingMore);
    setPending(null);
    setPendingMore([]);
  }

  return (
    <>
      <Modal open={open && !hintOpen} onClose={onClose} title={appointment ? t.calendar.formTitleEdit : t.calendar.formTitleNew}>
        <div className="flex flex-col gap-4 pb-2">
          {appointment?.projectId && (
            <div className="rounded-[var(--radius-md)] bg-[var(--color-primary-soft)] px-3 py-2.5 text-[13.5px] text-[var(--color-text)]" data-testid="appt-project-hint">
              {uiLang === 'en' ? 'This date belongs to a project. You can move it or tick it off here – it is updated in the project, too.' : 'Dieser Termin gehört zu einem Projekt. Du kannst ihn hier verschieben oder abhaken – im Projekt ändert er sich mit.'}
              <button type="button" onClick={() => { onClose(); navigate(`/entdecken/projekte/${appointment.projectId}`); }} className="block mt-1.5 underline underline-offset-2 text-[var(--color-primary)]" data-testid="appt-open-project">{uiLang === 'en' ? 'Open project' : 'Projekt öffnen'}</button>
            </div>
          )}
          <Field label={t.calendar.titleLabel}>
            <input autoFocus disabled={!!appointment?.projectId} className="input" placeholder={personTitle || t.calendar.titlePlaceholder} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t.calendar.dateLabel}>
              <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label={t.calendar.timeLabel}>
              <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>

          {appointment?.projectId && (
            <button type="button" onClick={() => saveProjectAppt(true)} className="w-full rounded-full py-3 text-[15px] border-2 border-[var(--color-primary)] text-[var(--color-primary)]" data-testid="appt-project-done">
              ✓ {uiLang === 'en' ? 'Tick off (done)' : 'Abhaken (erledigt)'}
            </button>
          )}
          {!appointment?.projectId && (<>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{t.calendar.categoryLabel}</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setCategoryId(undefined)} className="rounded-full px-3 py-1.5 text-[13px] border hit44" style={!categoryId ? { background: 'var(--color-text-muted)', color: 'var(--color-surface)', borderColor: 'var(--color-text-muted)' } : { borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>
                {t.calendar.noCategory}
              </button>
              {categories.map((c) => (
                <button key={c.id} type="button" onClick={() => setCategoryId(c.id)} className="rounded-full px-3 py-1.5 text-[13px] border hit44" style={categoryId === c.id ? { background: c.color, borderColor: c.color, color: '#fff' } : { borderColor: c.color, color: c.color }}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {people.length > 0 && (
            <div className="flex flex-col gap-1.5" data-testid="appt-persons">
              <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{t.calendar.personLabel}</span>
              <span className="text-[11.5px] text-[var(--color-text-faint)] -mt-1">{isEn ? 'You can pick several.' : 'Du kannst auch mehrere wählen.'}</span>
              <div className="flex flex-col gap-1.5">
                <button type="button" onClick={() => setPersonIds([])} className="text-left rounded-[var(--radius-md)] px-3 py-2 text-[13px] border hit44" style={personIds.length === 0 ? { borderColor: 'var(--color-primary)', background: 'var(--color-primary-soft)' } : { borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>
                  {t.calendar.noPerson}
                </button>
                {people.map((p) => {
                  const on = personIds.includes(p.id);
                  return (
                    <button key={p.id} type="button" onClick={() => togglePerson(p.id)} aria-pressed={on} data-testid="appt-person" className="text-left rounded-[var(--radius-md)] px-3 py-2 border flex items-center gap-2 hit44" style={on ? { borderColor: 'var(--color-primary)', background: 'var(--color-primary-soft)' } : { borderColor: 'var(--color-border)' }}>
                      <PersonAvatar entry={p} size={30} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] text-[var(--color-text)] truncate">{p.name}</span>
                        {p.role && <span className="block text-[11.5px] text-[var(--color-text-muted)] truncate">{p.role}</span>}
                      </span>
                      {on && <span aria-hidden className="text-[var(--color-primary)] text-[16px]">✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!appointment && (
            <div className="flex flex-col gap-2" data-testid="appt-repeat">
              {!repeatOn ? (
                <button type="button" onClick={turnRepeatOn} className="text-left rounded-[var(--radius-md)] px-3 py-2.5 text-[13.5px] border border-dashed hit44 text-[var(--color-text-muted)]" data-testid="appt-repeat-on">
                  🔁 {isEn ? 'Repeat weekly …' : 'Jede Woche wiederholen …'}
                </button>
              ) : (
                <div className="rounded-[var(--radius-lg)] p-3 flex flex-col gap-2.5" style={{ background: 'var(--color-surface-muted)' }}>
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-medium text-[var(--color-text)]">🔁 {isEn ? 'Repeats week by week' : 'Woche für Woche'}</span>
                    <button type="button" onClick={() => setRepeatOn(false)} className="text-[12.5px] text-[var(--color-text-muted)] underline underline-offset-2 hit44" data-testid="appt-repeat-off">{isEn ? 'No repeat' : 'Nicht wiederholen'}</button>
                  </div>
                  <span className="text-[12px] text-[var(--color-text-muted)]">{isEn ? 'Which days? Each day can have its own time.' : 'An welchen Tagen? Jeder Tag kann eine eigene Uhrzeit haben.'}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(isEn ? WD_EN : WD).map((w, d) => (
                      <button key={d} type="button" onClick={() => toggleRepeatDay(d)} aria-pressed={d in repeatDays} data-testid={`appt-wd-${d}`} className="rounded-full px-3 py-1.5 text-[13px] border hit44" style={d in repeatDays ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>{w}</button>
                    ))}
                  </div>
                  {Object.keys(repeatDays).map(Number).sort((a, b) => a - b).map((d) => (
                    <label key={d} className="flex items-center gap-3">
                      <span className="w-24 text-[13.5px] text-[var(--color-text)]">{(isEn ? WDLONG_EN : WDLONG)[d]}</span>
                      <input type="time" className="input" value={repeatDays[d]} onChange={(e) => setRepeatDays((cur) => ({ ...cur, [d]: e.target.value }))} data-testid={`appt-wd-time-${d}`} />
                    </label>
                  ))}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[13px] text-[var(--color-text)]">{isEn ? 'For how many weeks?' : 'Für wie viele Wochen?'}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {[4, 8, 12, 26].map((n) => (
                        <button key={n} type="button" onClick={() => setRepeatWeeks(n)} aria-pressed={repeatWeeks === n} className="rounded-full px-3 py-1.5 text-[13px] border hit44" style={repeatWeeks === n ? { background: 'var(--color-primary-soft)', borderColor: 'var(--color-primary)' } : { borderColor: 'var(--color-border)', color: 'var(--color-text-muted)' }}>{n}</button>
                      ))}
                      <input type="number" min={1} max={52} className="input !w-20" value={repeatWeeks} onChange={(e) => setRepeatWeeks(Math.max(1, Math.min(52, Number(e.target.value) || 1)))} aria-label={isEn ? 'Number of weeks' : 'Anzahl Wochen'} data-testid="appt-weeks" />
                    </div>
                  </div>
                  {occ.length > 0 && (
                    <p className="text-[12.5px] text-[var(--color-text-muted)]" data-testid="appt-repeat-summary">
                      {isEn ? `${occ.length} appointments, until ${new Date(`${occ[occ.length - 1].date}T12:00:00`).toLocaleDateString('en-US', { day: '2-digit', month: '2-digit', year: 'numeric' })}. You can delete the whole series later.` : `${occ.length} Termine, bis ${new Date(`${occ[occ.length - 1].date}T12:00:00`).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}. Du kannst die ganze Serie später wieder löschen.`}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <Field label={t.calendar.noteLabel}>
            <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>

          <TakeAlongEditor value={takeAlong} onChange={setTakeAlong} />

          <div className="flex flex-col gap-1.5" data-testid="appt-reminders">
            <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{t.calendar.reminderLabel}</span>
            <OffsetChips value={reminders} onChange={setReminders} lang={uiLang === 'en' ? 'en' : 'de'} />
            <span className="text-[11.5px] text-[var(--color-text-faint)]">{reminders.length === 0 ? t.calendar.reminderNone : ''} {t.calendar.pushHintInline}</span>
          </div>
          </>)}

          <div className="flex gap-2 mt-1">
            <Button fullWidth onClick={handleSave} disabled={!effectiveTitle || !date}>
              {t.common.save}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              {t.common.cancel}
            </Button>
          </div>
          {appointment && onDeleted && !appointment.projectId && (
            <div className="flex flex-col items-center gap-0.5">
              {seriesMates.length > 0 && (
                <span className="text-[12px] text-[var(--color-text-faint)]" data-testid="appt-series-hint">🔁 {isEn ? `Part of a repeating series (${seriesMates.length + 1} appointments)` : `Teil einer Wiederholung (${seriesMates.length + 1} Termine)`}</span>
              )}
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(t.calendar.confirmDelete)) {
                    appointmentsRepo.remove(appointment.id);
                    onDeleted(appointment.id);
                  }
                }}
                className="text-[13px] text-[var(--color-danger)] text-center py-1"
              >
                {seriesMates.length > 0 ? (isEn ? 'Delete only this one' : 'Nur diesen löschen') : t.calendar.deleteAppointment}
              </button>
              {seriesMates.length > 0 && (
                <>
                  {seriesLater.length > 0 && (
                    <button type="button" data-testid="appt-del-following" onClick={() => {
                      if (window.confirm(isEn ? `Delete this and the ${seriesLater.length} following appointments?` : `Diesen und die ${seriesLater.length} folgenden Termine löschen?`)) {
                        [appointment, ...seriesLater].forEach((x) => appointmentsRepo.remove(x.id));
                        onDeleted(appointment.id);
                      }
                    }} className="text-[13px] text-[var(--color-danger)] text-center py-1">{isEn ? 'Delete this and all following' : 'Diesen und alle folgenden löschen'}</button>
                  )}
                  <button type="button" data-testid="appt-del-series" onClick={() => {
                    if (window.confirm(isEn ? `Delete the whole series (${seriesMates.length + 1} appointments)?` : `Die ganze Serie löschen (${seriesMates.length + 1} Termine)?`)) {
                      [appointment, ...seriesMates].forEach((x) => appointmentsRepo.remove(x.id));
                      onDeleted(appointment.id);
                    }
                  }} className="text-[13px] text-[var(--color-danger)] text-center py-1">{isEn ? 'Delete the whole series' : 'Die ganze Serie löschen'}</button>
                </>
              )}
            </div>
          )}
        </div>
      </Modal>
      <PushHintModal open={hintOpen} onConfirm={confirmHint} />
    </>
  );
}
