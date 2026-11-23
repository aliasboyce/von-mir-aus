import type { TranslationDictionary } from '../../i18n/de';
import { gatherReviewDays, type ReviewDay } from '../reviews/reviewData';
import { buildReviewPdf } from '../reviews/reviewPdf';
import { setEmojiImages } from '../../services/pdf/pdfBuilder';
import { prepareEmojis } from '../../services/pdf/emojiImages';
import { toJpeg } from '../../services/pdf/jpeg';
import { diaryRepo } from '../diary/diaryRepo';
import { isBookLocked } from '../diary/bookLock';
import { scrapBooksRepo, scrapPagesRepo, firstPhoto, dayKey as scrapDayKey } from '../scrapbook/scrapModel';
import type { CalendarPeriod } from './calendarRepo';

/** Was in den PDF-Rückblick eines Zeitraums soll – die Person wählt, alles ist freiwillig. */
export type PeriodSection =
  | 'diary' | 'achievements' | 'checkins' | 'meds' | 'photos' | 'skills' | 'routines' | 'appointments'
  | 'wishes' | 'weather' | 'used' | 'garden' | 'letters' | 'changes' | 'zugang' | 'notes';

export const PERIOD_SECTIONS: { id: PeriodSection; emoji: string; de: string; en: string }[] = [
  { id: 'notes', emoji: '🗒️', de: 'Meine Notizen zum Zeitraum', en: 'My notes on this period' },
  { id: 'diary', emoji: '📓', de: 'Tagebuch (alle Einträge)', en: 'Diary (all entries)' },
  { id: 'achievements', emoji: '🏆', de: 'Erfolge', en: 'Achievements' },
  { id: 'checkins', emoji: '🌈', de: 'Check-ins und Kurve', en: 'Check-ins and curve' },
  { id: 'meds', emoji: '💊', de: 'Medikamente', en: 'Medication' },
  { id: 'photos', emoji: '📷', de: 'Fotos (Tagebuch & Scrapbook)', en: 'Photos (diary & scrapbook)' },
  { id: 'skills', emoji: '🧰', de: 'Skills', en: 'Skills' },
  { id: 'routines', emoji: '🌱', de: 'Routinen', en: 'Routines' },
  { id: 'appointments', emoji: '📅', de: 'Termine', en: 'Appointments' },
  { id: 'wishes', emoji: '♡', de: '„Ich will“-Dinge', en: '“I’d like to” things' },
  { id: 'weather', emoji: '⛅', de: 'Inneres Wetter', en: 'Inner weather' },
  { id: 'used', emoji: '🔎', de: 'Was ich genutzt habe (Ressourcen, Brücken …)', en: 'What I used (resources, bridges …)' },
  { id: 'garden', emoji: '🌿', de: 'Garten', en: 'Garden' },
  { id: 'letters', emoji: '✉️', de: 'Briefe an mich (die ich mitnehmen wollte)', en: 'Letters to myself (the ones I chose)' },
  { id: 'zugang', emoji: '🚪', de: 'Zugang', en: 'Zugang' },
  { id: 'changes', emoji: '🔧', de: 'Kleine Änderungen an der App', en: 'Small changes in the app' },
];
export const ALL_PERIOD_SECTIONS: PeriodSection[] = PERIOD_SECTIONS.map((s) => s.id);

export function filterDaysBySections(days: ReviewDay[], on: Set<PeriodSection>): ReviewDay[] {
  const keep = (sec: PeriodSection) => on.has(sec);
  return days
    .map((d) => ({
      ...d,
      checkIns: keep('checkins') ? d.checkIns : [],
      skillUses: keep('skills') ? d.skillUses : [],
      routineRuns: keep('routines') ? d.routineRuns : [],
      weather: keep('weather') ? d.weather : [],
      diary: keep('diary') ? d.diary : [],
      achievements: keep('achievements') ? d.achievements : [],
      mediLog: keep('meds') ? d.mediLog : [],
      appointments: keep('appointments') ? d.appointments : [],
      wishes: keep('wishes') ? d.wishes : [],
      activities: keep('used') ? d.activities : [],
      changes: keep('changes') ? d.changes : [],
      zugangCount: keep('zugang') ? d.zugangCount : 0,
      letters: keep('letters') ? d.letters : [],
      garden: keep('garden') ? d.garden : [],
    }))
    .filter((d) => d.checkIns.length + d.skillUses.length + d.routineRuns.length + d.weather.length + d.diary.length + d.achievements.length + d.mediLog.length + d.appointments.length + d.wishes.length + d.activities.length + d.changes.length + d.zugangCount + d.letters.length + d.garden.length > 0);
}

const localDay = (iso: string) => scrapDayKey(new Date(iso));

async function collectPhotos(from: string, to: string) {
  const out: { day: string; src: string; caption?: string }[] = [];
  diaryRepo.getAll().forEach((e) => {
    if (!e.photo || isBookLocked(e.categoryId)) return;
    const day = localDay(e.createdAt);
    if (day >= from && day <= to) out.push({ day, src: e.photo });
  });
  const books = new Map(scrapBooksRepo.getAll().map((b) => [b.id, b]));
  scrapPagesRepo.getAll().forEach((p) => {
    if (!p.bookId || !books.has(p.bookId)) return;
    const src = firstPhoto(p);
    const day = p.day ?? localDay(p.createdAt);
    if (src && day >= from && day <= to) out.push({ day, src, caption: p.title || books.get(p.bookId)!.title });
  });
  out.sort((a, b) => a.day.localeCompare(b.day));
  const photos: { day: string; jpeg: { bytes: Uint8Array; w: number; h: number }; caption?: string }[] = [];
  for (const o of out.slice(0, 40)) {
    const jpeg = await toJpeg(o.src, 900, 0.8);
    if (jpeg) photos.push({ day: o.day, jpeg, caption: o.caption });
  }
  return photos;
}

/** Baut den PDF-Rückblick eines Zeitraums aus allem, was in der App in diesen Tagen entstanden ist – nur die gewählten Teile. */
export async function buildPeriodPdf(opts: { period: CalendarPeriod; sections: PeriodSection[]; t: TranslationDictionary; locale: string }): Promise<Uint8Array> {
  const { period, sections, t, locale } = opts;
  const on = new Set(sections);
  const en = locale.startsWith('en');
  const days = filterDaysBySections(gatherReviewDays(period.from, period.to, { allDiary: on.has('diary') }), on);
  const extra: string[] = [];
  if (period.note) extra.push(period.note);
  if (on.has('notes') && period.notes.length > 0) {
    extra.push(en ? 'Notes:' : 'Notizen:');
    [...period.notes].sort((a, b) => a.at.localeCompare(b.at)).forEach((n) => extra.push(`${new Date(n.at).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}  ${n.text}`));
  }
  const photos = on.has('photos') ? await collectPhotos(period.from, period.to) : [];
  const texts = [period.title, ...extra, ...days.flatMap((d) => [...d.diary.map((x) => x.content), ...d.achievements.map((x) => x.content), ...d.wishes.map((x) => x.text), ...d.appointments.map((x) => x.title), ...d.activities.map((x) => x.label)])];
  try { setEmojiImages(await prepareEmojis(texts)); } catch { setEmojiImages(new Map()); }
  try {
    return buildReviewPdf({ kind: 'range', title: period.title, fromDay: period.from, toDay: period.to, days, t, locale, extraLines: extra, photos, photosTitle: en ? 'Photos' : 'Fotos' });
  } finally {
    setEmojiImages(new Map());
  }
}
