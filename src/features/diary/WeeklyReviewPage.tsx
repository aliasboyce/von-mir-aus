import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { DailyReview } from './DailyReview';
import { ReflectionNotesBlock } from '../reviews/ReflectionNotesBlock';
import { HelpButton } from '../../components/navigation/HelpButton';
import { deliverPdf, safeFilename } from '../../services/pdf/pdfShare';
import { buildReviewPdf } from '../reviews/reviewPdf';
import { gatherReviewDays, lastNDaysRange } from '../reviews/reviewData';
import { reviewSummaryLines } from '../reviews/reviewStats';
import { ReviewInsightsBlock, insightLines } from '../reviews/ReviewInsights';
import { computeInsights } from '../reviews/insights';
import { skillUsesInLastDays } from '../resources/skillUsesRepo';
import { networkRepo } from '../safetyNet/networkRepo';
import { PersonLine } from '../calendar/PersonAvatar';
import { FileDown, Sparkles } from 'lucide-react';
import { TopBar } from '../../components/navigation/TopBar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { InlineCompanionNote } from '../../components/companion/InlineCompanionNote';
import { useT } from '../../i18n';
import { useSettings } from '../../state/SettingsContext';
import { activityInLastDays } from '../../services/activityLog';
import { polyvagalRepo } from '../polyvagal/polyvagalRepo';
import { POLYVAGAL_ZONE_ORDER, POLYVAGAL_ZONE_META } from '../polyvagal/polyvagalMeta';
import { diaryRepo } from '../diary/diaryRepo';
import { diaryCategoriesStore } from '../diary/diaryCategories';
import { mediLogRepo } from '../mediLog/mediLogRepo';
import { savedMedicationsRepo, MEDICATION_COLOR_PALETTE } from '../mediLog/savedMedicationsRepo';
import { MediLogOverallChart } from '../mediLog/MediLogOverallChart';
import { zugangRepo } from '../zugang/zugangRepo';
import { accessGapRepo } from '../zugang/accessGapRepo';
import { gardenRepo } from '../garden/gardenRepo';
import { distinctCheckInDays } from '../garden/gardenGrowth';
import type { PolyvagalZone } from '../../data/types';
import { isBookLocked } from './bookLock';
import { richToPlain } from '../../services/richText';
import { weatherRepo } from '../innerWeather/weatherRepo';
import { NeedsInsightBlock } from '../needsInsight/NeedsInsightBlock';
import { personEntriesOf } from '../calendar/calendarRepo';

const PERIOD_DAYS = { week: 7, month: 30 } as const;

/**
 * Deliberately synthesizes existing data (activity log, check-ins, diary)
 * rather than introducing a new tracking system just for this view - the
 * person doesn't have to do anything differently to get a review, it's
 * built entirely from what they were already doing this week.
 *
 * Reworked per the shared brief: lead with a warm companion narrative
 * rather than a numbers dashboard, name *which* resources/bridges were
 * used instead of just counting them, include Zugang and Garten
 * (previously missing entirely), surface one "Moment der Woche" instead
 * of a flat achievement list, and close with an optional, low-pressure
 * forward-looking invitation rather than just stopping after the data.
 */
export function WeeklyReviewPage() {
  const t = useT();
  const { settings } = useSettings();
  const isEn = settings.language === 'en';
  const [period, setPeriod] = useState<'week' | 'month'>(() => (new URLSearchParams(window.location.search).get('monat') === '1' ? 'month' : 'week'));
  // „Tag“ ist der frühere Tagesrückblick aus dem Tagebuch – jetzt neben Woche und Monat
  const [dayMode, setDayMode] = useState<boolean>(() => new URLSearchParams(window.location.search).get('tab') === 'tag');
  const dayEntries = useMemo(
    () => diaryRepo.getAll().filter((d) => !isBookLocked(d.categoryId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [dayMode],
  );
  const en0 = useSettings().settings.language === 'en';
  const DAYS = PERIOD_DAYS[period];

  const stats = useMemo(() => {
    const cutoff = Date.now() - DAYS * 24 * 60 * 60 * 1000;

    const checkIns = polyvagalRepo.getAll().filter((c) => new Date(c.createdAt).getTime() >= cutoff);
    const zoneCounts: Record<PolyvagalZone, number> = { ventral: 0, sympathetic: 0, dorsal: 0 };
    checkIns.forEach((c) => {
      zoneCounts[c.zone] += 1;
    });

    const activity = activityInLastDays(DAYS);
    const resourceUses = activity.filter((a) => a.type === 'resource').length;
    const bridgeUses = activity.filter((a) => a.type === 'bridge').length;
    const helpfulYes = activity.filter((a) => a.helpfulness === 'ja').length;

    // "Which" instead of just "how many" — grouped by label so a
    // resource used three times shows once with a ×3, not three
    // separate anonymous units.
    function groupByLabel(type: 'resource' | 'bridge'): { label: string; count: number }[] {
      const counts = new Map<string, number>();
      activity
        .filter((a) => a.type === type)
        .forEach((a) => counts.set(a.label, (counts.get(a.label) ?? 0) + 1));
      return Array.from(counts.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count);
    }
    const resourceNames = groupByLabel('resource');
    const bridgeNames = groupByLabel('bridge');

    const diaryEntries = diaryRepo.getAll().filter((e) => !isBookLocked(e.categoryId) && new Date(e.createdAt).getTime() >= cutoff).map((e) => ({ ...e, content: richToPlain(e.content) }));
    const achievementCategoryId = diaryCategoriesStore.getAll().find((c) => c.label === 'Erfolge')?.id;
    const achievements = achievementCategoryId
      ? diaryEntries.filter((e) => e.categoryId === achievementCategoryId)
      : [];

    // Moment der Woche — prefer a genuine achievement (already a
    // deliberately marked positive moment); otherwise fall back to the
    // most recent diary entry with real content, so there's usually
    // something warm to highlight without inventing anything.
    const momentOfWeek =
      achievements.length > 0
        ? { content: achievements[achievements.length - 1].content, isAchievement: true }
        : diaryEntries.length > 0
          ? { content: diaryEntries[diaryEntries.length - 1].content, isAchievement: false }
          : null;

    const savedMeds = savedMedicationsRepo.getAll();
    const mediLogEntries = mediLogRepo.getAll().filter((e) => e.status !== 'skipped' && new Date(e.takenAt).getTime() >= cutoff);
    const byMedName = new Map<string, typeof mediLogEntries>();
    mediLogEntries.forEach((e) => {
      const key = e.name.trim().toLowerCase();
      if (!byMedName.has(key)) byMedName.set(key, []);
      byMedName.get(key)!.push(e);
    });
    const mediLogWeekly = Array.from(byMedName.entries()).map(([key, list], i) => ({
      key,
      displayName: list[0].name,
      color:
        savedMeds.find((sm) => sm.id === list.find((e) => e.medicationId)?.medicationId)?.color ??
        MEDICATION_COLOR_PALETTE[i % MEDICATION_COLOR_PALETTE.length],
      entries: list,
    }));

    // Zugang and Garten were entirely missing from the review before,
    // even though they're often where the more meaningful moments of a
    // week live.
    const zugangEntriesThisWeek = zugangRepo.getAll().filter((z) => new Date(z.createdAt).getTime() >= cutoff);
    const zugangCount = zugangEntriesThisWeek.length;
    // "Zugang-Abbruch-Fragen: Antworten sollen im Rueckblick gespeichert
    // werden"-Auftrag
    const accessGapEntriesThisWeek = accessGapRepo.getAll().filter((a) => new Date(a.createdAt).getTime() >= cutoff);
    const gardenActive = gardenRepo.getAll().filter((g) => g.status === 'active');
    const gardenThisWeek = gardenActive
      .map((g) => {
        const daysThisWeek = [...distinctCheckInDays(g)].filter((d) => new Date(d).getTime() >= cutoff).length;
        return { name: g.name, daysThisWeek };
      })
      .filter((g) => g.daysThisWeek > 0)
      .sort((a, b) => b.daysThisWeek - a.daysThisWeek);

    const weatherNeeds = weatherRepo.getAll().filter((w) => w.need && new Date(w.createdAt).getTime() >= cutoff).length;
    const totalActivity = weatherNeeds + checkIns.length + resourceUses + bridgeUses + diaryEntries.length + mediLogEntries.length + zugangCount + accessGapEntriesThisWeek.length + gardenThisWeek.length;

    return {
      checkIns, zoneCounts, resourceUses, bridgeUses, resourceNames, bridgeNames, helpfulYes,
      diaryEntries, achievements, momentOfWeek, mediLogWeekly, zugangCount, zugangEntriesThisWeek, accessGapEntriesThisWeek, gardenThisWeek, totalActivity,
    };
  }, [DAYS]);

  const maxZoneCount = Math.max(...POLYVAGAL_ZONE_ORDER.map((z) => stats.zoneCounts[z]), 1);
  // "In den letzten Tagen warst du am haeufigsten im Bereich ... ist
  // wertend"-Auftrag — the old narrative named the zone you were in most
  // often. Replaced by only-positive facts: how often you swung back into
  // your comfort range, how many skill runs moved you toward it.
  const skillUsesPeriod = useMemo(() => skillUsesInLastDays(DAYS), [DAYS]);
  // "Termine mit den Notizen der Reflexion im Wochenrueckblick"-Auftrag
  const periodAppointments = useMemo(() => {
    const { from, to } = lastNDaysRange(DAYS);
    return gatherReviewDays(from, to).flatMap((d) => d.appointments).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  }, [DAYS]);
  const summaryLines = useMemo(() => reviewSummaryLines(stats.checkIns, skillUsesPeriod, t), [stats.checkIns, skillUsesPeriod, t]);

  async function exportPdf() {
    const { from, to } = lastNDaysRange(DAYS);
    const extra: string[] = [];
    if (stats.resourceNames.length > 0) extra.push(`${t.weeklyReview.resourcesUsed}: ${stats.resourceNames.map((r) => (r.count > 1 ? `${r.label} x${r.count}` : r.label)).join(', ')}`);
    if (stats.bridgeNames.length > 0) extra.push(`${t.weeklyReview.bridgesUsed}: ${stats.bridgeNames.map((r) => (r.count > 1 ? `${r.label} x${r.count}` : r.label)).join(', ')}`);
    if (stats.zugangCount > 0) extra.push(`Zugang: ${stats.zugangCount}`);
    if (stats.gardenThisWeek.length > 0) extra.push(stats.gardenThisWeek.map((g) => `${g.name}: ${g.daysThisWeek}`).join(', '));
    if (stats.helpfulYes > 0) extra.push(t.weeklyReview.helpfulNote.replace('{count}', String(stats.helpfulYes)));
    insightLines(computeInsights(DAYS), isEn ? 'en' : 'de', isEn ? 'en-US' : 'de-DE').forEach((l) => extra.push(l));
    const title = period === 'month' ? t.weeklyReview.titleMonthly : t.weeklyReview.title;
    const bytes = buildReviewPdf({
      kind: period,
      title,
      fromDay: from,
      toDay: to,
      days: gatherReviewDays(from, to),
      t,
      locale: settings.language === 'de' ? 'de-DE' : 'en-US',
      extraLines: extra,
    });
    await deliverPdf(bytes, safeFilename(`${title}-${from}-bis-${to}`, 'rueckblick'), title);
  }

  return (
    <div className="animate-in">
      <div className="no-print">
      <TopBar
        action={
          <div className="flex items-center gap-1">
            <HelpButton helpKey="wochenrueckblick" />
            {!dayMode && stats.totalActivity > 0 && (
              <button
                onClick={exportPdf}
                aria-label={t.weeklyReview.exportPdf}
                className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)]"
              >
                <FileDown size={17} />
              </button>
            )}
          </div>
        }
      />
      <div className="px-5 pb-6">
        <h1 className="text-[24px] mb-1">{dayMode ? (en0 ? 'Daily review' : 'Tagesrückblick') : period === 'month' ? t.weeklyReview.titleMonthly : t.weeklyReview.title}</h1>
        <p className="text-[14px] text-[var(--color-text-muted)] mb-4">{dayMode ? (en0 ? 'Day by day: what was there, what helped.' : 'Tag für Tag: was da war, was geholfen hat.') : period === 'month' ? t.weeklyReview.subtitleMonthly : t.weeklyReview.subtitle}</p>

        <div className="flex gap-2 mb-6 no-print">
          <button
            onClick={() => setDayMode(true)}
            data-testid="review-tab-day"
            className="px-4 py-2 rounded-full text-[13px] hit44"
            style={{
              background: dayMode ? 'var(--color-primary)' : 'var(--color-surface-muted)',
              color: dayMode ? 'var(--color-surface)' : 'var(--color-text-muted)',
            }}
          >
            {en0 ? 'Day' : 'Tag'}
          </button>
          <button
            onClick={() => { setDayMode(false); setPeriod('week'); }}
            className="px-4 py-2 rounded-full text-[13px] hit44"
            style={{
              background: !dayMode && period === 'week' ? 'var(--color-primary)' : 'var(--color-surface-muted)',
              color: !dayMode && period === 'week' ? 'var(--color-surface)' : 'var(--color-text-muted)',
            }}
          >
            {t.weeklyReview.periodToggleWeek}
          </button>
          <button
            onClick={() => { setDayMode(false); setPeriod('month'); }}
            className="px-4 py-2 rounded-full text-[13px] hit44"
            style={{
              background: !dayMode && period === 'month' ? 'var(--color-primary)' : 'var(--color-surface-muted)',
              color: !dayMode && period === 'month' ? 'var(--color-surface)' : 'var(--color-text-muted)',
            }}
          >
            {t.weeklyReview.periodToggleMonth}
          </button>
        </div>

        {dayMode ? (
          <div className="flex flex-col gap-5">
            <ReflectionNotesBlock days={14} />
            <DailyReview diaryEntries={dayEntries} />
          </div>
        ) : stats.totalActivity === 0 ? (
          <div className="flex flex-col gap-5">
            <EmptyState title={t.weeklyReview.empty} />
            <ReflectionNotesBlock key={`refl0-${period}`} days={DAYS} />
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {/* 1 — Wesen-geführte Erzählung statt Zahlen zuerst */}
            <div className="flex items-start gap-3">
              <InlineCompanionNote />
              <div className="flex-1">
                {summaryLines.length > 0 ? (
                  summaryLines.map((l, i) => (
                    <p key={i} className="text-[15px] text-[var(--color-text)] leading-relaxed">
                      {l}
                    </p>
                  ))
                ) : (
                  <p className="text-[15px] text-[var(--color-text)] leading-relaxed">{isEn ? 'Every check-in is a point on your curve.' : 'Jeder Check-in ist ein Punkt auf deiner Kurve.'}</p>
                )}
              </div>
            </div>

            {/* Verlauf & Auffälligkeiten (7/30/90 Tage), automatisch berechnet */}
            <ReviewInsightsBlock key={period} initialDays={period === 'month' ? 30 : 7} />
            <NeedsInsightBlock key={`needs-${period}`} initialDays={period === 'month' ? 30 : 7} />
            <ReflectionNotesBlock key={`refl-${period}`} days={DAYS} />

            {/* 4 — Moment der Woche, statt einer flachen Liste */}
            {stats.momentOfWeek && (
              <Card style={{ borderColor: 'var(--color-accent-clay)', borderWidth: 1 }}>
                <p className="text-[11px] uppercase tracking-wide text-[var(--color-text-faint)] mb-2 flex items-center gap-1.5">
                  <Sparkles size={12} className="text-[var(--color-accent-clay)]" />
                  {t.weeklyReview.momentOfWeek}
                </p>
                <p className="text-[14px] text-[var(--color-text)] leading-relaxed">{stats.momentOfWeek.content}</p>
              </Card>
            )}

            {/* Termine der Woche mit Reflexion und Notizen */}
            {periodAppointments.length > 0 && (
              <Card>
                <p className="text-[13px] font-medium text-[var(--color-text)] mb-3">{t.calendar.reviewAppointments}</p>
                <div className="flex flex-col gap-2.5">
                  {periodAppointments.map((a) => {
                    const persons = personEntriesOf(a, networkRepo.getAll());
                    return (
                      <div key={a.id}>
                        <p className="text-[13px] text-[var(--color-text)]">
                          <span className="tabular-nums text-[var(--color-text-faint)]">{new Date(`${a.date}T12:00:00`).toLocaleDateString(isEn ? 'en-US' : 'de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })} · {a.time}</span> {a.title}
                        </p>
                        {persons.length > 0 && (
                          <div className="mt-1 flex flex-col gap-1">
                            {persons.map((person) => <PersonLine key={person.id} entry={person} size={24} />)}
                          </div>
                        )}
                        {a.reflection && <p className="text-[12.5px] text-[var(--color-text-muted)] italic mt-1 whitespace-pre-line">„{a.reflection}“</p>}
                        {a.noteForNext && <p className="text-[12px] text-[var(--color-text-muted)] mt-0.5 whitespace-pre-line">→ {a.noteForNext}</p>}
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* 2 — "was" statt nur "wie viel" */}
            {(stats.resourceNames.length > 0 || stats.bridgeNames.length > 0) && (
              <Card>
                <p className="text-[13px] font-medium text-[var(--color-text)] mb-3">{t.weeklyReview.whatYouUsed}</p>
                <div className="flex flex-wrap gap-2">
                  {stats.resourceNames.map((r) => (
                    <span key={r.label} className="px-3 py-1.5 rounded-full text-[12px] bg-[var(--color-surface-muted)] text-[var(--color-text)]">
                      {r.label}
                      {r.count > 1 && <span className="text-[var(--color-text-faint)]"> ×{r.count}</span>}
                    </span>
                  ))}
                  {stats.bridgeNames.map((b) => (
                    <span key={b.label} className="px-3 py-1.5 rounded-full text-[12px] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
                      🌉 {b.label}
                      {b.count > 1 && <span className="opacity-70"> ×{b.count}</span>}
                    </span>
                  ))}
                </div>
              </Card>
            )}

            {/* 3 — Zugang und Garten, vorher komplett gefehlt */}
            {(stats.zugangCount > 0 || stats.gardenThisWeek.length > 0) && (
              <Card>
                <p className="text-[13px] font-medium text-[var(--color-text)] mb-3">{t.weeklyReview.zugangGartenTitle}</p>
                <div className="flex flex-col gap-2">
                  {stats.zugangCount > 0 && (
                    <p className="text-[13px] text-[var(--color-text-muted)] mb-1">
                      {t.weeklyReview.zugangCount.replace('{count}', String(stats.zugangCount))}
                    </p>
                  )}
                  {/* "Wirklich ALLES soll im Rueckblick stehen"-Auftrag —
                   * every Zugang pass this week, completed or not, with
                   * its actual notes — not just a bare count. Collapsed
                   * per entry by default so a busy week doesn't turn
                   * into a wall of text. */}
                  {stats.zugangEntriesThisWeek.map((z) => (
                    <details key={z.id} className="rounded-[var(--radius-md)]" style={{ background: 'var(--color-surface-muted)' }}>
                      <summary className="px-3 py-2 text-[12.5px] cursor-pointer list-none flex items-center justify-between gap-2">
                        <span className="text-[var(--color-text-muted)]">
                          {new Date(z.createdAt).toLocaleDateString(settings.language === 'en' ? 'en-US' : 'de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
                          {z.ichJetzt ? ` — "${z.ichJetzt.slice(0, 40)}${z.ichJetzt.length > 40 ? '…' : ''}"` : ''}
                        </span>
                        <span
                          className="text-[11px] px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{
                            background: z.endedVia === 'abandoned' ? 'var(--color-danger-soft)' : 'var(--color-primary-soft)',
                            color: z.endedVia === 'abandoned' ? 'var(--color-danger)' : 'var(--color-primary)',
                          }}
                        >
                          {z.endedVia === 'abandoned'
                            ? t.weeklyReview.zugangAbandonedAt.replace('{step}', String(z.stoppedAtStep ?? '?'))
                            : z.endedVia === 'bridge'
                              ? t.weeklyReview.zugangEndedBridge
                              : z.endedVia === 'safetynet'
                                ? t.weeklyReview.zugangEndedSafetynet
                                : t.weeklyReview.zugangEndedComplete}
                        </span>
                      </summary>
                      <div className="px-3 pb-3 flex flex-col gap-1.5 text-[12.5px] text-[var(--color-text)]">
                        {z.ichJetzt && (
                          <p>
                            <span className="text-[var(--color-text-faint)]">{t.zugang.step0Question}</span> {z.ichJetzt}
                          </p>
                        )}
                        {z.body.length > 0 && (
                          <p>
                            <span className="text-[var(--color-text-faint)]">{t.zugang.step1Question}</span> {z.body.join(', ')}
                          </p>
                        )}
                        {z.feelings.length > 0 && (
                          <p>
                            <span className="text-[var(--color-text-faint)]">{t.zugang.step3Question}</span> {z.feelings.join(', ')}
                          </p>
                        )}
                        {z.protectionStrategy.length > 0 && (
                          <p>
                            <span className="text-[var(--color-text-faint)]">{t.zugang.step4Question}</span> {z.protectionStrategy.join(', ')}
                          </p>
                        )}
                        {z.need.length > 0 && (
                          <p>
                            <span className="text-[var(--color-text-faint)]">{t.zugang.step6Question}</span> {z.need.join(', ')}
                          </p>
                        )}
                        {z.obstacle.length > 0 && (
                          <p>
                            <span className="text-[var(--color-text-faint)]">{t.zugang.step7Question}</span> {z.obstacle.join(', ')}
                          </p>
                        )}
                        {z.reflection && (
                          <p>
                            <span className="text-[var(--color-text-faint)]">{t.zugang.step9Question}</span> {z.reflection}
                          </p>
                        )}
                        {z.whatMightHaveHelped && (
                          <p>
                            <span className="text-[var(--color-text-faint)]">{t.zugang.helpedLabel}</span> {z.whatMightHaveHelped}
                          </p>
                        )}
                      </div>
                    </details>
                  ))}
                  {stats.gardenThisWeek.map((g) => (
                    <p key={g.name} className="text-[13px] text-[var(--color-text-muted)]">
                      🌱 {g.name} — {t.weeklyReview.gardenDays.replace('{count}', String(g.daysThisWeek))}
                    </p>
                  ))}
                </div>
              </Card>
            )}

            {stats.checkIns.length > 0 && (
              <Card>
                <p className="text-[13px] font-medium text-[var(--color-text)] mb-3">
                  {(period === 'month' ? t.weeklyReview.checkInsCountMonthly : t.weeklyReview.checkInsCount).replace('{count}', String(stats.checkIns.length))}
                </p>
                <div className="flex flex-col gap-2">
                  {POLYVAGAL_ZONE_ORDER.map((zone) => {
                    const count = stats.zoneCounts[zone];
                    if (count === 0) return null;
                    return (
                      <div key={zone} className="flex items-center gap-2">
                        <span className="text-[12px] text-[var(--color-text-muted)] w-24 flex-shrink-0 truncate">
                          {POLYVAGAL_ZONE_META[zone].label(t)}
                        </span>
                        <div className="flex-1 h-2 rounded-full bg-[var(--color-surface-muted)] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${(count / maxZoneCount) * 100}%`, background: POLYVAGAL_ZONE_META[zone].color }}
                          />
                        </div>
                        <span className="text-[12px] text-[var(--color-text-faint)] w-5 text-right">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {stats.mediLogWeekly.length > 0 && (
              <Card>
                <p className="text-[13px] font-medium text-[var(--color-text)] mb-3">{t.weeklyReview.mediLogTitle}</p>
                <MediLogOverallChart medications={stats.mediLogWeekly} width={280} height={130} />
              </Card>
            )}

            {stats.helpfulYes > 0 && (
              <p className="text-[12px] text-[var(--color-text-faint)]">
                {t.weeklyReview.helpfulNote.replace('{count}', String(stats.helpfulYes))}
              </p>
            )}

            {/* "Zugang-Abbruch-Fragen im Rueckblick"-Auftrag — every
             * AccessGapModal pass this week (from Zugang's own flow or
             * from a bridge), showing exactly which answers were given,
             * not just that it happened. */}
            {stats.accessGapEntriesThisWeek.length > 0 && (
              <Card>
                <p className="text-[13px] font-medium text-[var(--color-text)] mb-3">{t.weeklyReview.accessGapTitle}</p>
                <div className="flex flex-col gap-2">
                  {stats.accessGapEntriesThisWeek.map((a) => (
                    <details key={a.id} className="rounded-[var(--radius-md)]" style={{ background: 'var(--color-surface-muted)' }}>
                      <summary className="px-3 py-2 text-[12.5px] cursor-pointer list-none text-[var(--color-text-muted)]">
                        {new Date(a.createdAt).toLocaleDateString(settings.language === 'en' ? 'en-US' : 'de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
                        {a.subject ? ` — ${a.subject}` : ''}
                      </summary>
                      <div className="px-3 pb-3 flex flex-col gap-1 text-[12.5px] text-[var(--color-text)]">
                        {(Object.entries(a.answers) as [keyof typeof t.accessGap.questions, 'ja' | 'teilweise' | 'nein'][]).map(([q, ans]) => (
                          <p key={q}>
                            <span className="text-[var(--color-text-faint)]">{t.accessGap.questions[q]}</span> {t.accessGap.answerLabels[ans]}
                          </p>
                        ))}
                      </div>
                    </details>
                  ))}
                </div>
              </Card>
            )}

            {/* 5 — sanfter, freiwilliger Ausblick statt einfach aufzuhören */}
            <Card className="no-print">
              <div className="flex items-start gap-3">
                <InlineCompanionNote />
                <div className="flex-1">
                  <p className="text-[14px] text-[var(--color-text)] leading-relaxed mb-3">{t.weeklyReview.lookAheadPrompt}</p>
                  <div className="flex gap-2 flex-wrap">
                    <Link to="/zugang">
                      <Button size="sm" variant="secondary">
                        {t.zugang.title}
                      </Button>
                    </Link>
                    <Link to="/entdecken/garten">
                      <Button size="sm" variant="secondary">
                        {t.garden.title}
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>
      </div>

    </div>
  );
}
