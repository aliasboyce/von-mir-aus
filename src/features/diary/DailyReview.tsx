import { ItemTile, ResourceTile, BridgeTile } from '../../components/shared/ItemTile';
import { resourcesRepo } from '../resources/resourcesRepo';
import { bridgesRepo } from '../bridges/bridgesRepo';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { useT } from '../../i18n';
import { useSettings } from '../../state/SettingsContext';
import { weatherRepo } from '../innerWeather/weatherRepo';
import { WEATHER_META, NEED_META } from '../innerWeather/weatherMeta';
import { polyvagalRepo } from '../polyvagal/polyvagalRepo';
import { DayCurveBlock } from '../reviews/DayCurveBlock';
import { buildReviewPdf } from '../reviews/reviewPdf';
import { gatherReviewDays } from '../reviews/reviewData';
import { deliverPdf, safeFilename } from '../../services/pdf/pdfShare';
import { tensionRepo } from '../polyvagal/tensionRepo';
import { TensionDayChart } from '../polyvagal/TensionDayChart';
import { describeTensionDay } from '../polyvagal/describeTensionDay';
import { mediLogRepo } from '../mediLog/mediLogRepo';
import { MediLogChart } from '../mediLog/MediLogChart';
import { diaryCategoriesStore } from './diaryCategories';
import { groupByDay, localDayKey } from '../../services/groupByDay';
import { skillUsesRepo } from '../resources/skillUsesRepo';
import { routineRunsRepo } from '../routines/routinesRepo';
import { routineRunLine, routineRunTime } from '../routines/routineRunText';
import { DayNeedsLine } from '../needsInsight/NeedsInsightBlock';
import { appointmentsRepo, personEntriesOf, wishesRepo, wishCountsAsWanted, wishIntentsOf, type Appointment, type Wish } from '../calendar/calendarRepo';
import { intentLabel } from '../calendar/wishIntentMeta';
import { activityRepo } from '../../services/activityLog';
import { zugangRepo } from '../zugang/zugangRepo';
import { gardenRepo } from '../garden/gardenRepo';
import { distinctCheckInDays } from '../garden/gardenGrowth';
import { lettersRepo } from '../briefAnMich/lettersRepo';
import { networkRepo } from '../safetyNet/networkRepo';
import { PersonLine } from '../calendar/PersonAvatar';
import { skillUseLine, skillUseTime, skillUseIsSuccess } from '../resources/skillUseText';
import type { DiaryEntry } from '../../data/types';
import { richToPlain } from '../../services/richText';

interface DailyReviewProps {
  diaryEntries: DiaryEntry[];
}

const ACHIEVEMENT_CATEGORY_LABEL = 'Erfolge';

/**
 * Deliberately reads several existing repositories (weather, polyvagal,
 * medi-log, diary) without writing anything — this is a lens over data
 * that already exists elsewhere, not a fourth place to enter it. Each
 * section (weather/check-ins, Tageskurve, Medi-Log, Erfolge) respects
 * its own independent settings toggle — see Settings and each source
 * feature's own inline toggle, both reading the same stored value.
 */
export function DailyReview({ diaryEntries }: DailyReviewProps) {
  const t = useT();
  // „Alles ansehen“ aus dem Postfach: ?tag=JJJJ-MM-TT scrollt sanft zu diesem Tag
  useEffect(() => {
    const day = new URLSearchParams(window.location.search).get('tag');
    if (!day) return;
    const timer = window.setTimeout(() => document.getElementById(`rueckblick-${day}`)?.scrollIntoView({ block: 'start' }), 250);
    return () => window.clearTimeout(timer);
  }, []);
  const { settings } = useSettings();
  const locale = settings.language === 'de' ? 'de-DE' : 'en-US';

  async function exportDayPdf(day: string) {
    const title = t.reviewSummary.pdfDayHeading;
    const bytes = buildReviewPdf({ kind: 'day', title, fromDay: day, toDay: day, days: gatherReviewDays(day, day), t, locale });
    await deliverPdf(bytes, safeFilename(`rueckblick-${day}`, 'rueckblick'), title);
  }
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const achievementCategoryId = useMemo(
    () => diaryCategoriesStore.getAll().find((c) => c.label === ACHIEVEMENT_CATEGORY_LABEL)?.id,
    [],
  );

  // Only "Allgemeines" entries (plain diary writing) feed the "diary"
  // section below — a custom category like "Poesie" is meant to stay a
  // separate space. "Erfolge" is handled as its own dedicated section
  // instead, with heart bullets matching the Home page, not folded in
  // here as plain text.
  const generalEntries = useMemo(
    () => diaryEntries.filter((d) => d.inReview === true),
    [diaryEntries],
  );
  const achievementEntries = useMemo(
    () => (achievementCategoryId ? diaryEntries.filter((d) => d.categoryId === achievementCategoryId) : []),
    [diaryEntries, achievementCategoryId],
  );

  const days = useMemo(() => {
    const weather = weatherRepo.getAll();
    const polyvagal = polyvagalRepo.getAll();
    const tension = tensionRepo.getAll();
    const mediLog = mediLogRepo.getAll().filter((e) => e.status !== 'skipped');
    const achievements = achievementEntries;

    // Priority: long-term usage — the previous version filtered every
    // one of the six full arrays once per displayed day (up to 30
    // times each), so cost grew as (days shown) × (total entries ever
    // recorded), getting slower the longer someone had used the app.
    // Grouping each array by day once, up front, makes this a single
    // pass over each array (O(n)) plus a cheap key lookup per day,
    // regardless of how many months or years of history exist.
    const weatherByDay = groupByDay(weather, (w) => w.createdAt);
    const polyvagalByDay = groupByDay(polyvagal, (p) => p.createdAt);
    const tensionByDay = groupByDay(tension, (e) => e.createdAt);
    const diaryByDay = groupByDay(generalEntries, (d) => d.createdAt);
    const mediLogByDay = groupByDay(mediLog, (m) => m.takenAt);
    const achievementsByDay = groupByDay(achievements, (a) => a.createdAt);
    const skillUsesByDay = groupByDay(skillUsesRepo.getAll(), (u) => u.endedAt);
    const routinesByDay = groupByDay(routineRunsRepo.getAll(), (r) => r.endedAt);
    // Der Tagesrückblick zeigt nur den Tag selbst: Termine/Ich-will-Punkte der kommenden Tage tauchen
    // nicht schon heute auf. Ein Termin in der Zukunft erscheint nur als „Termin notiert“ an dem Tag,
    // an dem er eingetragen wurde.
    const today = localDayKey(new Date().toISOString());
    const apByDay = new Map<string, Appointment[]>();
    const notedByDay = new Map<string, Appointment[]>();
    appointmentsRepo.getAll().forEach((a) => {
      if (a.date <= today) {
        apByDay.set(a.date, [...(apByDay.get(a.date) ?? []), a]);
      } else if (a.createdAt) {
        const nd = localDayKey(a.createdAt);
        notedByDay.set(nd, [...(notedByDay.get(nd) ?? []), a]);
      }
    });
    const actByDay = groupByDay(activityRepo.getAll().filter((e) => e.type !== 'checkin' && e.type !== 'setting'), (e) => e.createdAt);
    const chgByDay = groupByDay(activityRepo.getAll().filter((e) => e.type === 'setting'), (e) => e.createdAt);
    const zugByDay = groupByDay(zugangRepo.getAll(), (z) => z.createdAt);
    const letByDay = groupByDay(lettersRepo.getAll().filter((l) => l.inReview === true), (l) => l.createdAt);
    const gardenByDay = new Map<string, string[]>();
    gardenRepo.getAll().forEach((g) => distinctCheckInDays(g).forEach((d) => gardenByDay.set(d, [...(gardenByDay.get(d) ?? []), g.name])));
    const wiByDay = new Map<string, Wish[]>();
    wishesRepo.getAll().filter((w) => w.day <= today).forEach((w) => wiByDay.set(w.day, [...(wiByDay.get(w.day) ?? []), w]));

    const dayKeys = new Set<string>([
      ...weatherByDay.keys(), ...polyvagalByDay.keys(), ...tensionByDay.keys(),
      ...diaryByDay.keys(), ...mediLogByDay.keys(), ...achievementsByDay.keys(), ...skillUsesByDay.keys(), ...routinesByDay.keys(),
      ...apByDay.keys(), ...notedByDay.keys(), ...wiByDay.keys(), ...actByDay.keys(), ...chgByDay.keys(), ...zugByDay.keys(), ...letByDay.keys(), ...gardenByDay.keys(),
    ]);

    return Array.from(dayKeys)
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 30)
      .map((day) => ({
        day,
        weather: weatherByDay.get(day) ?? [],
        polyvagal: polyvagalByDay.get(day) ?? [],
        tension: tensionByDay.get(day) ?? [],
        diary: diaryByDay.get(day) ?? [],
        mediLog: mediLogByDay.get(day) ?? [],
        achievements: achievementsByDay.get(day) ?? [],
        skillUses: skillUsesByDay.get(day) ?? [],
        routineRuns: (routinesByDay.get(day) ?? []).sort((a, b) => a.endedAt.localeCompare(b.endedAt)),
        appointments: (apByDay.get(day) ?? []).sort((a, b) => a.time.localeCompare(b.time)),
        notedAppointments: (notedByDay.get(day) ?? []).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)),
        wishes: wiByDay.get(day) ?? [],
        activities: actByDay.get(day) ?? [],
        changes: (chgByDay.get(day) ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        zugangCount: (zugByDay.get(day) ?? []).length,
        letters: letByDay.get(day) ?? [],
        garden: gardenByDay.get(day) ?? [],
      }));
  }, [generalEntries, achievementEntries]);

  if (days.length === 0) {
    return <EmptyState title={t.diary.reviewEmpty} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {days.map(({ day, weather, polyvagal, tension, diary, mediLog, achievements, skillUses, routineRuns, appointments, notedAppointments, wishes, activities, changes, zugangCount, letters, garden }) => (
        <div key={day} id={`rueckblick-${day}`} style={{ scrollMarginTop: 80 }}>
        <Card>
          <p className="text-[13px] font-medium text-[var(--color-text)] mb-3">
            {new Date(`${day}T12:00:00`).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>

          {weather.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {weather.map((w) => (
                <span
                  key={w.id}
                  className="inline-flex items-center gap-1.5 text-[12px] bg-[var(--color-surface-muted)] rounded-full px-2.5 py-1"
                >
                  <span>{WEATHER_META[w.condition].emoji}</span>
                  {WEATHER_META[w.condition].label(t)}
                  {w.need && (
                    <span className="text-[var(--color-text-faint)]">· {NEED_META[w.need].label(t)}</span>
                  )}
                </span>
              ))}
            </div>
          )}

          <DayNeedsLine day={day} />

          {/* "Im Tagesrueckblick soll die klare Kurve der Anspannung mit den
           * Farbbereichen angezeigt werden — jeder Wert, jede Farbe, jede
           * Uhrzeit, vergroesserbar, als PDF" — replaces the tiny sketch
           * curve and the evaluative one-sentence day description. */}
          {polyvagal.length > 0 && <DayCurveBlock checkIns={polyvagal} skillUses={skillUses} onPdf={() => exportDayPdf(day)} />}

          {tension.length > 0 && polyvagal.length === 0 && (
            <div className="flex items-center gap-3 mb-3">
              <div className="flex-shrink-0 bg-[var(--color-surface-muted)] rounded-[var(--radius-md)] p-1.5" style={{ width: 100 }}>
                <TensionDayChart entries={tension} />
              </div>
              <p className="text-[12px] text-[var(--color-text-muted)] flex-1">{describeTensionDay(tension, t)}</p>
            </div>
          )}

          {mediLog.length > 0 && (
            <div className="mb-3">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{t.diary.reviewMediLogLabel}</p>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {mediLog.map((m) => (
                  <span key={m.id} className="text-[12px] bg-[var(--color-surface-muted)] rounded-full px-2.5 py-1">
                    {m.name}
                    {m.doseValue != null && ` · ${m.doseValue} ${m.doseUnit ?? ''}`}
                  </span>
                ))}
              </div>
              <MediLogChart entries={mediLog} height={70} />
            </div>
          )}

          {/* "Skill genutzt bei der und der Anspannung — im Rueckblick
           * gespeichert"-Auftrag: every finished Skill run of the day. */}
          {skillUses.length > 0 && (
            <div className="mb-3">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{t.skillRun.usedIn}</p>
              <div className="flex flex-col gap-1">
                {skillUses.map((u) => (
                  <p key={u.id} className="text-[13px] text-[var(--color-text)] flex items-start gap-1.5">
                    <span className="text-[var(--color-text-faint)] flex-shrink-0 tabular-nums">{skillUseTime(u, locale)}</span>
                    <span>
                      {skillUseLine(u, t)}
                      {skillUseIsSuccess(u) && <span className="text-[var(--color-primary)]"> ✓</span>}
                      {u.note && <span className="block text-[12px] text-[var(--color-text-muted)] italic">„{u.note}“</span>}
                    </span>
                  </p>
                ))}
              </div>
            </div>
          )}

          {routineRuns.length > 0 && (
            <div className="mb-3" data-testid="review-routines">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{locale.startsWith('en') ? 'Routines' : 'Routinen'}</p>
              <div className="flex flex-col gap-1">
                {routineRuns.map((r) => (
                  <p key={r.id} className="text-[13px] text-[var(--color-text)] flex items-start gap-1.5">
                    <span className="text-[var(--color-text-faint)] flex-shrink-0 tabular-nums">{routineRunTime(r, locale)}</span>
                    <span>🔁 {routineRunLine(r, t, locale.startsWith('en') ? 'en' : 'de')}</span>
                  </p>
                ))}
              </div>
            </div>
          )}

          {/* "Jede Funktion, die man in der App anwendet, soll in den Rueckblick" —
           * used resources/bridges/contacts, Zugang, garden and chosen letters */}
          {(activities.length > 0 || zugangCount > 0 || garden.length > 0) && (
            <div className="mb-3">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{t.reviewSummary.pdfUsedTitle}</p>
              <div className="flex flex-col gap-1.5 mb-1">
                {activities.map((a) => {
                  const res = a.type === 'resource' && a.refId ? resourcesRepo.getById(a.refId) : undefined;
                  const br = a.type === 'bridge' && a.refId ? bridgesRepo.getById(a.refId) : undefined;
                  if (res) return <ResourceTile key={a.id} resource={res} compact />;
                  if (br) return <BridgeTile key={a.id} bridge={br} compact />;
                  if (a.type === 'grounding') return <ItemTile key={a.id} color="#6fbf73" emoji="🧭" title={a.label} compact />;
                  if (a.type === 'routine') return <ItemTile key={a.id} color="#e8a83d" emoji="🔁" title={a.label} compact />;
                  if (a.type === 'project') return <ItemTile key={a.id} color="#4a8f9e" emoji="🗂️" title={a.label} compact />;
                  const meta = a.type === 'contact' ? { c: '#4a6fa5', e: '🤝' } : { c: '#9a948a', e: '✨' };
                  return <ItemTile key={a.id} color={meta.c} emoji={meta.e} title={a.label} compact />;
                })}
              </div>
              {zugangCount > 0 && <p className="text-[13px] text-[var(--color-text)]">• {t.reviewSummary.pdfZugangTitle}: {t.reviewSummary.pdfZugangCount.replace('{n}', String(zugangCount))}</p>}
              {garden.map((g) => (
                <p key={g} className="text-[13px] text-[var(--color-text)]">• {t.reviewSummary.pdfGardenTitle}: {g}</p>
              ))}
            </div>
          )}

          {changes.length > 0 && (
            <div className="mb-3" data-testid="review-changes">
              <p className="text-[11.5px] text-[var(--color-text-faint)] mb-1">{t.reviewSummary.pdfChangesTitle}</p>
              {changes.map((c) => (
                <p key={c.id} className="text-[11.5px] text-[var(--color-text-faint)] leading-snug">
                  {new Date(c.createdAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} · {c.label}
                </p>
              ))}
            </div>
          )}

          {letters.length > 0 && (
            <div className="mb-3">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{t.reviewSummary.pdfLettersTitle}</p>
              {letters.map((l) => (
                <p key={l.id} className="text-[13px] text-[var(--color-text-muted)] italic whitespace-pre-line">„{l.text}“</p>
              ))}
            </div>
          )}

          {appointments.length > 0 && (
            <div className="mb-3">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{t.calendar.reviewAppointments}</p>
              <div className="flex flex-col gap-2">
                {appointments.map((a) => {
                  const persons = personEntriesOf(a, networkRepo.getAll());
                  return (
                    <div key={a.id} className="rounded-[var(--radius-md)] p-2.5" style={{ background: 'var(--color-surface-muted)' }}>
                      <p className="text-[13px] text-[var(--color-text)]">
                        <span className="tabular-nums text-[var(--color-text-faint)]">{a.time}</span> {a.title}
                      </p>
                      {persons.length > 0 && (
                        <div className="mt-1 flex flex-col gap-1">
                          {persons.map((person) => <PersonLine key={person.id} entry={person} size={24} />)}
                        </div>
                      )}
                      {a.reflection && <p className="text-[12.5px] text-[var(--color-text-muted)] italic mt-1.5 whitespace-pre-line">„{a.reflection}“</p>}
                      {a.noteForNext && <p className="text-[12px] text-[var(--color-text-muted)] mt-1 whitespace-pre-line">→ {a.noteForNext}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {notedAppointments.length > 0 && (
            <div className="mb-3" data-testid="review-noted-appointments">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{t.calendar.reviewAppointmentsNoted}</p>
              <div className="flex flex-col gap-1">
                {notedAppointments.map((a) => (
                  <p key={a.id} className="text-[13px] text-[var(--color-text-muted)]">
                    {t.calendar.reviewAppointmentNotedLine
                      .replace('{date}', new Date(`${a.date}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'numeric' }))
                      .replace('{time}', a.time)
                      .replace('{title}', a.title)}
                  </p>
                ))}
              </div>
            </div>
          )}

          {wishes.some((w) => !w.done) && (
            <div className="mb-3" data-testid="review-wishes-open">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{t.calendar.reviewWishes}</p>
              {wishes.filter((w) => !w.done).map((w) => (
                <p key={w.id} className="text-[13px] flex items-start gap-1.5" style={{ color: w.done ? 'var(--color-text-faint)' : 'var(--color-text)' }}>
                  <span aria-hidden="true">{w.done ? (wishCountsAsWanted(w) ? '✓' : '·') : '○'}</span>
                  <span style={{ textDecoration: w.done ? 'line-through' : 'none' }}>{w.text}{wishIntentsOf(w).length > 0 && <span className="text-[11px] text-[var(--color-text-faint)]"> · {wishIntentsOf(w).map((k) => intentLabel(k, settings.language === 'en' ? 'en' : 'de')).join(', ')}</span>}</span>
                </p>
              ))}
            </div>
          )}

          {wishes.some((w) => w.done) && (
            <div className="mb-3" data-testid="review-wishes-done">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-1.5">{t.calendar.reviewWishesDone}</p>
              {wishes.filter((w) => w.done).map((w) => (
                <p key={w.id} className="text-[13px] flex items-start gap-1.5 text-[var(--color-text)]">
                  <span aria-hidden="true">{wishCountsAsWanted(w) ? '✓' : '·'}</span>
                  <span>{w.text}{wishIntentsOf(w).length > 0 && <span className="text-[11px] text-[var(--color-text-faint)]"> · {wishIntentsOf(w).map((k) => intentLabel(k, settings.language === 'en' ? 'en' : 'de')).join(', ')}</span>}</span>
                </p>
              ))}
            </div>
          )}

          {achievements.length > 0 && (
            <div className="flex flex-col gap-1 mb-3">
              {achievements.map((a) => (
                <p key={a.id} className="text-[13px] text-[var(--color-text)] flex items-start gap-1.5">
                  <span className="text-[var(--color-accent-clay)] flex-shrink-0" aria-hidden="true">
                    ♡
                  </span>
                  {a.content}
                </p>
              ))}
            </div>
          )}

          {diary.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {diary.map((entry) => (
                <div key={entry.id}>
                  <p
                    className={expandedIds.has(entry.id) ? 'text-[13px] text-[var(--color-text)]' : 'text-[13px] text-[var(--color-text)] line-clamp-2'}
                  >
                    „{richToPlain(entry.content)}"
                  </p>
                  {entry.content.length > 90 && (
                    <button
                      onClick={() =>
                        setExpandedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(entry.id)) next.delete(entry.id);
                          else next.add(entry.id);
                          return next;
                        })
                      }
                      className="text-[11px] text-[var(--color-primary)]"
                    >
                      {expandedIds.has(entry.id) ? t.diary.showLess : t.diary.showMore}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {weather.length === 0 &&
            polyvagal.length === 0 &&
            tension.length === 0 &&
            diary.length === 0 &&
            mediLog.length === 0 &&
            achievements.length === 0 &&
            skillUses.length === 0 &&
            routineRuns.length === 0 &&
            appointments.length === 0 &&
            notedAppointments.length === 0 &&
            wishes.length === 0 &&
            activities.length === 0 &&
            changes.length === 0 &&
            zugangCount === 0 &&
            letters.length === 0 &&
            garden.length === 0 && (
              <p className="text-[13px] text-[var(--color-text-faint)]">{t.diary.reviewNothingThisDay}</p>
            )}
        </Card>
        </div>
      ))}
      <Link
        to="/entdecken/tageskurve/entwicklung"
        className="text-[13px] text-[var(--color-primary)] text-center underline underline-offset-2"
      >
        {t.diary.reviewSeeMore}
      </Link>
      <Link
        to="/wochenrueckblick"
        className="text-[13px] text-[var(--color-primary)] text-center underline underline-offset-2"
      >
        {t.weeklyReview.title}
      </Link>
    </div>
  );
}
