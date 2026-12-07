import { createRepository } from '../../services/storage/repository';
import { createKeyValueStore } from '../../services/storage/keyValueStore';

/**
 * "Neue Seite: Kalender"-Auftrag — data for the calendar: appointments,
 * the person-chosen appointment categories (with their own colors) and
 * the per-day "Ich muss gar nichts, aber ich will:" list.
 */
export interface CalendarCategory {
  id: string;
  label: string;
  color: string;
}

export interface TakeAlongItem { id: string; text: string; done: boolean }

export interface Appointment {
  id: string;
  title: string;
  /** Local calendar day, 'YYYY-MM-DD'. */
  date: string;
  /** Local time, 'HH:MM'. */
  time: string;
  /** Optional end of the period, 'HH:MM' (set when a Wartezimmer item gets a period). */
  endTime?: string;
  categoryId?: string;
  /** NetworkEntry.id of the person this appointment is with (the first one, when there are several). */
  personId?: string;
  /** All people (also two helpers, two friends …). `personId` always mirrors the first one. */
  personIds?: string[];
  /** Termine einer Wiederholung gehören zusammen (gleiche Serie). */
  seriesId?: string;
  note?: string;
  /** „Mitnehmen“: eine Liste zum Abhaken (wie im Rucksack), getrennt von der Notiz. */
  takeAlong?: TakeAlongItem[];
  /** Minutes before the start; 0 = at the time; null/undefined = no reminder. */
  reminderMinutes?: number | null;
  /** Mehrere Erinnerungen (Minuten vorher). Fehlt das Feld, gilt nur `reminderMinutes`. */
  reminders?: number[];
  /** Schon verschickte Erinnerungen: `${id}-${date}-${time}|${minuten}` */
  remindersDelivered?: string[];
  reminderDeliveredAt?: string;
  followUpDeliveredAt?: string;
  /** "Wie war dein Termin?" — written in the Postfach one hour after. */
  reflection?: string;
  reflectionAt?: string;
  /** Written in the second follow-up question: shown at the NEXT
   * appointment with the same person (or the explicitly linked one). */
  noteForNext?: string;
  /** Set when this appointment was created through the follow-up. */
  previousAppointmentId?: string;
  /** Eine Routine oder ein Projekt, das hier „eingeplant“ ist (sieht im Kalender anders aus als ein gewöhnlicher Termin). */
  plan?: { kind: 'routine' | 'project'; refId: string };
  /** Set when the date comes from a project ("Meine Projekte"): the date is then changed in the project. */
  projectId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Wish {
  id: string;
  day: string;
  text: string;
  done: boolean;
  /** "Will ich das, oder soll ich das?" — the person's own answer. Only 'soll' is kept
   * out of the positive counts in the reviews (an undecided or old entry counts as before). */
  intent?: 'will' | 'soll';
  /** Mehrere Einordnungen möglich (will ich / kann ich / soll ich / …). Hat Vorrang vor `intent`. */
  intents?: WishIntent[];
  createdAt: string;
  /** Der Tag, an dem der Punkt ursprünglich stand – wenn er offen geblieben und automatisch auf einen späteren Tag mitgenommen wurde. */
  carriedFrom?: string;
  /** Wie oft er schon automatisch mitgenommen wurde (nach {@link MAX_WISH_CARRIES} Mal bleibt er liegen und wird nur noch einmal sanft angeboten). */
  carryCount?: number;
}

/** Reihenfolge = Reihenfolge der Wichtigkeit, wie von der Person gewünscht. */
export type WishIntent = 'will' | 'kann' | 'soll' | 'kannnicht' | 'machnicht' | 'ueberlegung';
export const WISH_INTENT_ORDER: WishIntent[] = ['will', 'kann', 'soll', 'kannnicht', 'machnicht', 'ueberlegung'];

export function wishIntentsOf(w: Pick<Wish, 'intent' | 'intents'>): WishIntent[] {
  const list = w.intents ?? (w.intent ? [w.intent] : []);
  return WISH_INTENT_ORDER.filter((k) => list.includes(k));
}
/** Nur „soll ich“ (ohne „will ich“) zählt in den Rückblicken nicht als Positives. */
export function wishCountsAsWanted(w: Pick<Wish, 'intent' | 'intents'>): boolean {
  const list = wishIntentsOf(w);
  return !(list.includes('soll') && !list.includes('will'));
}

/** Ein Zeitraum / Aufenthalt / Urlaub – mit Notizen und (später) einem PDF-Rückblick. */
export type PeriodKind = 'aufenthalt' | 'urlaub' | 'zeitraum';
export interface PeriodNote { id: string; at: string; text: string }
export interface CalendarPeriod {
  id: string;
  title: string;
  kind: PeriodKind;
  /** 'YYYY-MM-DD' (beide Tage inklusive) */
  from: string;
  to: string;
  note?: string;
  notes: PeriodNote[];
  color?: string;
  /** Erinnerung am Tag vorher / zum Ende mit PDF-Angebot (individuell) */
  remindStart?: boolean;
  offerPdfAtEnd?: boolean;
  /** vom Ende-Hinweis schon verschickt */
  endMailSent?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** „Lesezeichen einfügen“: ein Tag + Uhrzeit mit einem Link zu irgendetwas in der App. */
export interface CalendarBookmark {
  id: string;
  title: string;
  day: string;
  time: string;
  /** Pfad in der App, z. B. /entdecken/projekte/abc */
  path: string;
  /** Anzeigename des Ziels */
  targetLabel: string;
  emoji?: string;
  note?: string;
  /** Minuten vorher; null = keine Erinnerung im Postfach */
  remind: number | null;
  delivered?: string;
  createdAt: string;
}

/** Allgemeine Erinnerungs-Regeln – gelten als Voreinstellung für Neues, jederzeit einzeln änderbar. */
export interface ReminderRule { enabled: boolean; offsets: number[] }
export interface ReminderRules {
  appointments: ReminderRule;
  /** To-dos / „Ich will“: eine Erinnerung am Tag selbst (Uhrzeit) und/oder am Tag davor */
  wishes: { enabled: boolean; time: string; dayBefore: boolean; /** offene Punkte automatisch auf heute mitnehmen (Standard: an) */ carryOver?: boolean };
  periods: { remindStart: boolean; offerPdfAtEnd: boolean };
  bookmarks: ReminderRule;
}
export const DEFAULT_REMINDER_RULES: ReminderRules = {
  appointments: { enabled: true, offsets: [15] },
  wishes: { enabled: false, time: '09:00', dayBefore: false, carryOver: true },
  periods: { remindStart: true, offerPdfAtEnd: true },
  bookmarks: { enabled: true, offsets: [0] },
};

/** Anzeigename einer Vorlaufzeit in Minuten */
export function offsetLabel(min: number, lang: 'de' | 'en'): string {
  const en = lang === 'en';
  if (min === 0) return en ? 'at the time' : 'zur Uhrzeit';
  if (min < 60) return en ? `${min} min before` : `${min} Min. vorher`;
  if (min < 1440) { const h = min / 60; return en ? `${h} h before` : `${h} Std. vorher`; }
  const d = min / 1440;
  if (d === 7) return en ? '1 week before' : '1 Woche vorher';
  return en ? `${d} day${d > 1 ? 's' : ''} before` : d === 1 ? '1 Tag vorher' : `${d} Tage vorher`;
}
export const OFFSET_CHOICES = [0, 15, 30, 60, 120, 1440, 2880, 10080];

/** Alle Vorlaufzeiten eines Termins (neu: `reminders`, alt: `reminderMinutes`). */
export function reminderOffsets(a: Pick<Appointment, 'reminders' | 'reminderMinutes'>): number[] {
  if (a.reminders) return [...a.reminders].sort((x, y) => y - x);
  return a.reminderMinutes != null ? [a.reminderMinutes] : [];
}
/** Setzt beide Felder gleichzeitig (reminderMinutes bleibt für Export & ältere Teile der App die „erste“). */
export function withReminders<T extends Partial<Appointment>>(a: T, offsets: number[]): T {
  const sorted = [...new Set(offsets)].sort((x, y) => y - x);
  return { ...a, reminders: sorted, reminderMinutes: sorted.length ? sorted[sorted.length - 1] : null };
}

export const appointmentsRepo = createRepository<Appointment>('calendar-appointments');
export const calendarCategoriesRepo = createRepository<CalendarCategory>('calendar-categories');
export const wishesRepo = createRepository<Wish>('calendar-wishes');
export const calendarPeriodsRepo = createRepository<CalendarPeriod>('calendar-periods');
export const calendarBookmarksRepo = createRepository<CalendarBookmark>('calendar-bookmarks');
export const reminderRulesStore = createKeyValueStore<ReminderRules>('calendar-reminder-rules', DEFAULT_REMINDER_RULES);
export const calendarViewStore = createKeyValueStore<'woche' | 'monat' | 'jahr'>('calendar-view', 'woche');
export function getReminderRules(): ReminderRules {
  const r = reminderRulesStore.get();
  return { ...DEFAULT_REMINDER_RULES, ...r, wishes: { ...DEFAULT_REMINDER_RULES.wishes, ...r.wishes }, periods: { ...DEFAULT_REMINDER_RULES.periods, ...r.periods } };
}
/** Zeiträume, die diesen Tag enthalten */
export function periodsOnDay(key: string): CalendarPeriod[] {
  return calendarPeriodsRepo.getAll().filter((p) => p.from <= key && key <= p.to).sort((a, b) => a.from.localeCompare(b.from));
}
export function bookmarksOnDay(key: string): CalendarBookmark[] {
  return calendarBookmarksRepo.getAll().filter((b) => b.day === key).sort((a, b) => a.time.localeCompare(b.time));
}

export const pushHintSeenStore = createKeyValueStore<boolean>('calendar-push-hint-seen', false);

/** Starting suggestions, fully editable/deletable by the person. */
const DEFAULT_CATEGORIES: CalendarCategory[] = [
  { id: 'cal_privat', label: 'Privat', color: '#7d5a95' },
  { id: 'cal_aerztlich', label: 'Ärztlich', color: '#c9522f' },
  { id: 'cal_freunde', label: 'Freunde', color: '#3d8b52' },
];

const categoriesSeededStore = createKeyValueStore<boolean>('calendar-categories-seeded', false);

/** Pre-fills the three suggestions exactly ONCE. (seedIfEmpty on its own
 * would bring them back whenever someone deleted all categories.) */
export function seedCalendarCategoriesIfEmpty() {
  if (categoriesSeededStore.get()) return;
  calendarCategoriesRepo.seedIfEmpty(DEFAULT_CATEGORIES);
  categoriesSeededStore.set(true);
}

export const CATEGORY_COLOR_CHOICES = ['#c9522f', '#e8a83d', '#8fae3d', '#3d8b52', '#4a6fa5', '#7d5a95', '#b4637a', '#5a6b5e'];

// ---------------------------------------------------------------- helpers

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseDay(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

/** The appointment's start as a local Date. */
export function startOf(a: Pick<Appointment, 'date' | 'time'>): Date {
  return new Date(`${a.date}T${a.time || '00:00'}:00`);
}

/** Today plus the next six days — the ONLY range the main view shows. */
export function nextSevenDays(from: Date = new Date()): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(from);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + i);
    return d;
  });
}

export function appointmentsOnDay(key: string): Appointment[] {
  return appointmentsRepo
    .getAll()
    .filter((a) => a.date === key)
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** Nicht abgehakt und nicht von der Person als „mag ich nicht / kann ich nicht“ markiert – nur solche werden mitgenommen und angeboten. */
export function isOpenCarryableWish(w: Wish): boolean {
  return !w.done && !wishIntentsOf(w).some((k) => k === 'machnicht' || k === 'kannnicht');
}

export const MAX_WISH_CARRIES = 7;

/**
 * Offene „Ich will“-Punkte vergangener Tage wandern von allein auf heute (max. {@link MAX_WISH_CARRIES} Mal),
 * damit sie dort stehen, wo man gerade hinschaut – ohne dass man sie jeden Tag selbst verschieben muss.
 * Liefert die Punkte, die jetzt mitgenommen wurden, und die, die schon lange liegen (werden nicht mehr verschoben).
 */
export function carryOverOpenWishes(todayKey: string): { moved: Wish[]; stale: Wish[] } {
  const moved: Wish[] = [];
  const stale: Wish[] = [];
  // sehr alte offene Punkte (z. B. aus der Zeit vor dieser Funktion) bleiben still auf ihrem Tag liegen –
  // sonst würde beim ersten Mal ein ganzer Stapel auf „heute“ landen
  const cutoff = dayKey(new Date(new Date(`${todayKey}T12:00:00`).getTime() - 14 * 24 * 3600 * 1000));
  wishesRepo.getAll().forEach((w) => {
    if (w.day >= todayKey || !isOpenCarryableWish(w)) return;
    if ((w.carriedFrom ?? w.day) < cutoff) return;
    if ((w.carryCount ?? 0) >= MAX_WISH_CARRIES) { stale.push(w); return; }
    const next: Wish = { ...w, day: todayKey, carriedFrom: w.carriedFrom ?? w.day, carryCount: (w.carryCount ?? 0) + 1 };
    wishesRepo.save(next);
    moved.push(next);
  });
  return { moved, stale };
}

export function wishesOnDay(key: string): Wish[] {
  return wishesRepo
    .getAll()
    .filter((w) => w.day === key)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Everybody this appointment is with — older appointments only have `personId`. */
export function personIdsOf(a: Pick<Appointment, 'personId' | 'personIds'>): string[] {
  if (a.personIds && a.personIds.length > 0) return a.personIds;
  return a.personId ? [a.personId] : [];
}

/** "A", "A und B", "A, B und C" */
export function joinNames(names: string[], lang: 'de' | 'en' = 'de'): string {
  if (names.length <= 1) return names[0] ?? '';
  const and = lang === 'en' ? 'and' : 'und';
  return `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;
}

/** Notes written for "next time" that belong in front of this
 * appointment: the explicitly linked previous one, plus the latest
 * earlier appointment with the same person. Never the same text twice. */
export function carryNotesFor(a: Appointment): string[] {
  const all = appointmentsRepo.getAll();
  const notes: string[] = [];
  const linked = a.previousAppointmentId ? all.find((x) => x.id === a.previousAppointmentId) : undefined;
  if (linked?.noteForNext) notes.push(linked.noteForNext);
  const mine = personIdsOf(a);
  if (mine.length > 0) {
    const start = startOf(a).getTime();
    const earlier = all
      .filter((x) => x.id !== a.id && personIdsOf(x).some((id) => mine.includes(id)) && x.noteForNext && startOf(x).getTime() < start)
      .sort((x, y) => startOf(y).getTime() - startOf(x).getTime())[0];
    if (earlier?.noteForNext && !notes.includes(earlier.noteForNext)) notes.push(earlier.noteForNext);
  }
  return notes;
}

/** Names of everyone in the appointment, from the given network entries. */
export function personLabelOf(a: Pick<Appointment, 'personId' | 'personIds'>, people: { id: string; name: string }[], lang: 'de' | 'en' = 'de'): { name: string } | undefined {
  const names = personIdsOf(a).map((id) => people.find((p) => p.id === id)?.name).filter((n): n is string => !!n);
  return names.length > 0 ? { name: joinNames(names, lang) } : undefined;
}

/** The network entries of everyone in the appointment (for avatars). */
export function personEntriesOf<T extends { id: string }>(a: Pick<Appointment, 'personId' | 'personIds'>, people: T[]): T[] {
  return personIdsOf(a).map((id) => people.find((p) => p.id === id)).filter((p): p is T => !!p);
}
