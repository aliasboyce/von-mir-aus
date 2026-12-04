import { useEffect, useMemo, useRef, useState } from 'react';
import { HelpButton } from '../../components/navigation/HelpButton';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { Maximize2, X, ChevronDown, NotebookPen, Check, Printer, History, FileDown, LineChart as LineChartIcon } from 'lucide-react';
import { TopBar } from '../../components/navigation/TopBar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ReminderControl } from '../../components/shared/ReminderControl';
import { useT } from '../../i18n';
import { useSettings } from '../../state/SettingsContext';
import { ChartPrintView } from './ChartPrintView';
import { exportCurvePdf } from '../reviews/curvePdf';
import { useCompanionSay } from '../../state/CompanionSpeechContext';
import { pickLine } from '../../components/companion/companionRegistry';
import { polyvagalRepo, todaysCheckIns, checkInsInLastDays, setCheckInNote } from './polyvagalRepo';
import { NervousSystemLadder } from './NervousSystemLadder';
import { NervousSystemLadderSlider } from './NervousSystemLadderSlider';
import { ArousalModelExplainer } from './ArousalModelExplainer';
import { ReflectionModal } from './ReflectionModal';
import { PolyvagalDayChart } from './PolyvagalDayChart';
import { CheckInNote } from './CheckInNote';
import { CheckInRows } from './CheckInRows';
import { describeDay } from './describeDay';
import { BackfillValueModal } from './BackfillValueModal';
import { MiniCurve } from './MiniCurve';
import { DailyReviewsPrintView } from './DailyReviewsPrintView';
import { POLYVAGAL_ZONE_META, POLYVAGAL_ZONE_ORDER } from './polyvagalMeta';
import { getDailyNote, saveDailyNote } from './dailyNotesRepo';
import { bandForValueCalibrated, FALLBACK_TENSION_BY_ZONE } from './arousalBands';
import { ReviewInsightsBlock } from '../reviews/ReviewInsights';
import { NeedsInsightBlock } from '../needsInsight/NeedsInsightBlock';
import { EmptyState } from '../../components/ui/EmptyState';
import { triggerPrint } from '../../services/printSupport';
import { groupByDay } from '../../services/groupByDay';
import { tensionRepo } from './tensionRepo';
import { diaryRepo } from '../diary/diaryRepo';
import { createId } from '../../services/storage/repository';
import type { PolyvagalCheckIn, PolyvagalZone, ZugangSurvivalState } from '../../data/types';

type ExplainerSection =
  | 'nervousSystem'
  | 'what'
  | 'colors'
  | 'neuroception'
  | 'notChoice'
  | 'coRegulation'
  | 'notGoodBad'
  | 'swings'
  | 'framework'
  | 'practical';

const EXPLAINER_SECTIONS: ExplainerSection[] = [
  'nervousSystem',
  'what',
  'colors',
  'neuroception',
  'notChoice',
  'coRegulation',
  'notGoodBad',
  'swings',
  'framework',
  'practical',
];

type ExplainerTitleKey =
  | 'explainerNervousSystemTitle'
  | 'explainerWhatTitle'
  | 'explainerColorsTitle'
  | 'explainerNeuroceptionTitle'
  | 'explainerNotChoiceTitle'
  | 'explainerCoRegulationTitle'
  | 'explainerNotGoodBadTitle'
  | 'explainerSwingsTitle'
  | 'explainerFrameworkTitle'
  | 'explainerPracticalTitle';
type ExplainerBodyKey =
  | 'explainerNervousSystem'
  | 'explainerWhat'
  | 'explainerColors'
  | 'explainerNeuroception'
  | 'explainerNotChoice'
  | 'explainerCoRegulation'
  | 'explainerNotGoodBad'
  | 'explainerSwings'
  | 'explainerFramework'
  | 'explainerPractical';

const EXPLAINER_TITLE_KEY: Record<ExplainerSection, ExplainerTitleKey> = {
  nervousSystem: 'explainerNervousSystemTitle',
  what: 'explainerWhatTitle',
  colors: 'explainerColorsTitle',
  neuroception: 'explainerNeuroceptionTitle',
  notChoice: 'explainerNotChoiceTitle',
  coRegulation: 'explainerCoRegulationTitle',
  notGoodBad: 'explainerNotGoodBadTitle',
  swings: 'explainerSwingsTitle',
  framework: 'explainerFrameworkTitle',
  practical: 'explainerPracticalTitle',
};
const EXPLAINER_BODY_KEY: Record<ExplainerSection, ExplainerBodyKey> = {
  nervousSystem: 'explainerNervousSystem',
  what: 'explainerWhat',
  colors: 'explainerColors',
  neuroception: 'explainerNeuroception',
  notChoice: 'explainerNotChoice',
  coRegulation: 'explainerCoRegulation',
  notGoodBad: 'explainerNotGoodBad',
  swings: 'explainerSwings',
  framework: 'explainerFramework',
  practical: 'explainerPractical',
};

/**
 * „Nicht wie oft man in einer Zone war, sondern wie oft man zurückgeschwungen ist“ – zählt jeden Wechsel von einem Wert
 * außerhalb des eigenen Fensters zurück in das Fenster (chronologisch). Kein Zählen, welche Zone am häufigsten war.
 */
function countRegulationReturns(entries: PolyvagalCheckIn[], boundaries?: [number, number, number, number, number]) {
  const sorted = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  let returns = 0;
  let sawDysregulated = false;
  let everDysregulated = false;
  for (const e of sorted) {
    const raw = e.tensionValue ?? FALLBACK_TENSION_BY_ZONE[e.zone];
    const inWindow = bandForValueCalibrated(raw, boundaries).inWindow;
    if (!inWindow) {
      sawDysregulated = true;
      everDysregulated = true;
    } else if (sawDysregulated) {
      returns += 1;
      sawDysregulated = false;
    }
  }
  return { returns, everDysregulated };
}

const SECTION_IDS = ['kurve', 'werte', 'eintragen', 'muster', 'verlauf'] as const;
type SectionId = (typeof SECTION_IDS)[number];

export function PolyvagalPage() {
  const t = useT();
  const { settings } = useSettings();
  const say = useCompanionSay();
  const [searchParams, setSearchParams] = useSearchParams();
  const expandedZoneParam = (searchParams.get('zone') as PolyvagalZone | null) ?? null;
  const setExpandedZoneParam = (zone: PolyvagalZone | null) => {
    const next = new URLSearchParams(searchParams);
    if (zone) next.set('zone', zone);
    else next.delete('zone');
    setSearchParams(next, { replace: true });
  };
  const [checkIns, setCheckIns] = useState<PolyvagalCheckIn[]>(() => todaysCheckIns());
  const [chartPeriod, setChartPeriod] = useState<'day' | 'week' | 'month'>('day');
  const [reflectingOn, setReflectingOn] = useState<PolyvagalCheckIn | null>(null);
  const chartCheckIns = chartPeriod === 'day' ? checkIns : chartPeriod === 'week' ? checkInsInLastDays(7) : checkInsInLastDays(30);
  const [tensionValue, setTensionValue] = useState(50);
  const [showLadderDetail, setShowLadderDetail] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [savedToDiary, setSavedToDiary] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const [openSection, setOpenSection] = useState<ExplainerSection | null>(null);
  // „Tageskurve – meine Entwicklung“: alle Tage (für „Tag für Tag“ und die Muster)
  const [all, setAll] = useState<PolyvagalCheckIn[]>(() => polyvagalRepo.getAll());
  const [openDays, setOpenDays] = useState<Set<string>>(new Set());
  const [notesVersion, setNotesVersion] = useState(0);
  const [shownDays, setShownDays] = useState(14);
  const [backfillOpen, setBackfillOpen] = useState(false);
  const [backfilledMsg, setBackfilledMsg] = useState<string | null>(null);
  const en = settings.language === 'en';
  const locale = en ? 'en-US' : 'de-DE';

  const dayDescription = describeDay(checkIns, t);

  // wer innerhalb von 90 Sekunden die Auswahl ändert, ändert den Wert – es entsteht kein zweiter Eintrag
  const lastSaved = useRef<{ pv: string; tension: string; at: number } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [lastId, setLastId] = useState<string | null>(null);

  function refresh() {
    setCheckIns(todaysCheckIns());
    setAll(polyvagalRepo.getAll());
  }

  const grouped = useMemo(() => groupByDay(all, (e) => e.createdAt), [all]);
  const sortedDays = useMemo(() => [...grouped.keys()].sort().reverse(), [grouped]);
  const last7Days = useMemo(() => sortedDays.slice(0, 7).flatMap((d) => grouped.get(d) ?? []), [sortedDays, grouped]);
  const { returns: regulationReturns, everDysregulated } = useMemo(
    () => countRegulationReturns(last7Days, settings.arousalZoneBoundaries),
    [last7Days, settings.arousalZoneBoundaries],
  );

  function jumpTo(id: SectionId) {
    document.getElementById(id)?.scrollIntoView({ behavior: settings.reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  // alte Links („Meine Entwicklung“) führen mit ?bereich=… an die passende Stelle dieser Seite
  const bereich = searchParams.get('bereich');
  useEffect(() => {
    if (!bereich) return;
    const id = (SECTION_IDS as readonly string[]).includes(bereich) ? bereich : 'muster';
    const timer = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }), 350);
    return () => window.clearTimeout(timer);
  }, [bereich]);

  /** Nach dem Nachtragen: den Zeitraum so wählen, dass der neue Wert gleich in der Kurve zu sehen ist */
  function afterBackfill(iso: string) {
    refresh();
    const d = new Date(iso);
    const ageDays = Math.floor((Date.now() - d.getTime()) / 86_400_000);
    if (d.toDateString() !== new Date().toDateString()) setChartPeriod(ageDays < 7 ? 'week' : 'month');
    setBackfilledMsg(
      en
        ? `Added for ${d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })}, ${d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}.`
        : `Nachgetragen für ${d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })}, ${d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} Uhr.`,
    );
    window.setTimeout(() => setBackfilledMsg(null), 4000);
  }

  function updateNote(dateKey: string, value: string) {
    saveDailyNote(dateKey, value);
    setNotesVersion((v) => v + 1);
  }

  function logZone(zone: PolyvagalZone, survivalState?: ZugangSurvivalState) {
    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const prev = lastSaved.current;
    const reuse = prev && nowMs - prev.at < 90_000 && polyvagalRepo.getById(prev.pv);
    if (reuse && prev) {
      const old = polyvagalRepo.getById(prev.pv)!;
      polyvagalRepo.save({ ...old, zone, survivalState, tensionValue });
      const t = tensionRepo.getById(prev.tension);
      if (t) tensionRepo.save({ ...t, value: tensionValue, survivalState });
      lastSaved.current = { ...prev, at: nowMs };
    } else {
      const pvId = createId('pv');
      const tId = createId('tension');
      polyvagalRepo.save({ id: pvId, createdAt: now, zone, survivalState, tensionValue });
      // „Status-Niveau/Anspannung vereinen“: DailyReview liest weiterhin tensionRepo – gespeist aus dem einen Regler
      tensionRepo.save({ id: tId, createdAt: now, value: tensionValue, survivalState });
      lastSaved.current = { pv: pvId, tension: tId, at: nowMs };
      setLastId(pvId);
      setNoteDraft('');
    }
    refresh();
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1800);
    say(pickLine({ page: '/entdecken/tageskurve', trigger: 'tageskurve' }), { joy: true });
  }

  function changeNote(v: string) {
    setNoteDraft(v);
    if (lastId) setCheckInNote(lastId, v);
    refresh();
  }

  function saveCurveToDiary() {
    const now = new Date().toISOString();
    diaryRepo.save({
      id: createId('diary'),
      createdAt: now,
      updatedAt: now,
      content: `${t.polyvagal.todayChart}\n${dayDescription}`,
      polyvagalSnapshot: checkIns.map((c) => ({ zone: c.zone, createdAt: c.createdAt })),
    });
    setSavedToDiary(true);
    setTimeout(() => setSavedToDiary(false), 1800);
  }
return (
    <div className="animate-in">
      <div className="no-print">
      <TopBar action={<HelpButton helpKey="tageskurve" />} />
      <div className="px-5 pb-6">
        <h1 className="text-[24px] mb-1">{t.polyvagal.developmentTitle}</h1>
        <p className="text-[14px] text-[var(--color-text-muted)] mb-5">{t.polyvagal.subtitle}</p>

        <div className="flex flex-col gap-2 mb-4">
          <Button fullWidth onClick={() => jumpTo('eintragen')} data-testid="curve-enter-btn">
            {en ? 'Enter a value now ↓' : 'Jetzt einen Wert eintragen ↓'}
          </Button>
          <Button fullWidth variant="secondary" icon={<History size={16} />} onClick={() => setBackfillOpen(true)} data-testid="curve-backfill-btn">
            {en ? 'Add a value for an earlier time' : 'Wert für eine Uhrzeit nachtragen'}
          </Button>
          {backfilledMsg && (
            <p className="text-[13px] text-[var(--color-primary)] text-center animate-in" role="status" data-testid="curve-backfilled">{backfilledMsg}</p>
          )}
        </div>

        {/* kleine Sprungleiste: die Seite ist lang, so kommt man schnell dorthin, wo man hinwill */}
        <nav aria-label={en ? 'Sections' : 'Bereiche'} className="flex flex-wrap gap-1.5 mb-5" data-testid="curve-jumpnav">
          {([
            ['kurve', en ? 'Curve' : 'Kurve'],
            ['werte', en ? 'Values & notes' : 'Werte & Notizen'],
            ['muster', en ? 'Patterns' : 'Muster'],
            ['verlauf', en ? 'Day by day' : 'Tag für Tag'],
          ] as [SectionId, string][]).map(([id, label]) => (
            <button key={id} type="button" onClick={() => jumpTo(id)} className="px-3 min-h-[44px] rounded-full text-[13px] bg-[var(--color-surface-muted)] text-[var(--color-text)]">
              {label}
            </button>
          ))}
        </nav>

        {/* ================= 1 · Die Kurve ================= */}
        <section id="kurve" className="scroll-mt-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex gap-1.5">
            {(['day', 'week', 'month'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setChartPeriod(p)}
                className="px-3 py-1 rounded-full text-[13px] hit44"
                style={{
                  background: chartPeriod === p ? 'var(--color-primary)' : 'var(--color-surface-muted)',
                  color: chartPeriod === p ? 'var(--color-surface)' : 'var(--color-text)',
                }}
                aria-pressed={chartPeriod === p}
              >
                {p === 'day' ? t.polyvagal.periodDay : p === 'week' ? t.polyvagal.periodWeek : t.polyvagal.periodMonth}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setFullscreen(true)}
              aria-label={t.polyvagal.expandChart}
              className="p-1.5 rounded-full text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] hit44"
            >
              <Maximize2 size={15} />
            </button>
            <button
              onClick={() => void exportCurvePdf(chartPeriod, t, locale)}
              aria-label={t.polyvagal.printChartCta}
              className="p-1.5 rounded-full text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)] hit44"
              data-testid="curve-pdf-icon"
            >
              <Printer size={15} />
            </button>
          </div>
        </div>
        <Card padding="md" className="mb-4" data-testid="curve-chart">
          <PolyvagalDayChart checkIns={chartCheckIns} period={chartPeriod} large />
        </Card>
        </section>

        {/* ================= 2 · Genaue Werte mit Notizen + PDF ================= */}
        <section id="werte" className="scroll-mt-4">
        {chartCheckIns.length > 0 && (
          <div className="mb-4" data-testid="curve-values">
            <p className="text-[14px] text-[var(--color-text)] mb-2">{en ? 'Your values, with time and notes' : 'Deine Werte – mit Uhrzeit und Notiz'}</p>
            <CheckInRows checkIns={chartPeriod === 'day' ? chartCheckIns : [...chartCheckIns].sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, showAllRows ? 500 : 8)} showDate={chartPeriod !== 'day'} onChanged={refresh} />
            {chartPeriod !== 'day' && chartCheckIns.length > 8 && (
              <button type="button" onClick={() => setShowAllRows((v) => !v)} className="block mx-auto mt-2 min-h-[44px] px-3 text-[13px] text-[var(--color-primary)]">
                {showAllRows ? (en ? 'Show fewer' : 'Weniger zeigen') : (en ? `Show all ${chartCheckIns.length}` : `Alle ${chartCheckIns.length} zeigen`)}
              </button>
            )}
          </div>
        )}
        {chartCheckIns.length === 0 && (
          <p className="text-[13.5px] text-[var(--color-text-muted)] text-center mb-4">{en ? 'No value yet in this period – the first one is just below.' : 'In diesem Zeitraum ist noch kein Wert – der erste lässt sich gleich unten eintragen.'}</p>
        )}
        <div className="flex flex-col sm:flex-row gap-2 mb-5">
          <Button fullWidth variant="secondary" icon={<FileDown size={16} />} onClick={() => void exportCurvePdf(chartPeriod, t, locale)} data-testid="curve-pdf-btn">
            {chartPeriod === 'day' ? (en ? 'Save today as PDF (curve, values, notes)' : 'Heute als PDF (Kurve, Werte, Notizen)') : chartPeriod === 'week' ? (en ? 'Save the week as PDF (curve, values, notes)' : 'Woche als PDF (Kurve, Werte, Notizen)') : (en ? 'Save the month as PDF (curve, values, notes)' : 'Monat als PDF (Kurve, Werte, Notizen)')}
          </Button>
          <Button fullWidth variant="secondary" icon={<History size={16} />} onClick={() => setBackfillOpen(true)}>
            {en ? 'Add a value' : 'Wert nachtragen'}
          </Button>
        </div>

        <Card className="mb-6">
          <p className="text-[14px] text-[var(--color-text)] leading-relaxed">{dayDescription}</p>
        </Card>
        </section>

        {/* ================= 3 · Eintragen: Zustandsleiter + Check-in ================= */}
        <Card padding="lg" className="mb-6 scroll-mt-4" id="eintragen" data-testid="curve-enter">
          <p className="text-[14px] text-[var(--color-text)] mt-1 mb-4 text-center">{t.polyvagal.quickPrompt}</p>

          {/* "Status-Niveau/Anspannung vereinen"-Auftrag — the ladder's
           * own raw 0-100 value now IS tensionValue directly (passed
           * in/out below), instead of asking a separate "how tense are
           * you" question with its own independent number right above
           * this. One slider, one number, everywhere it's asked. */}
          <ArousalModelExplainer />
          <NervousSystemLadderSlider
            onSelect={logZone}
            selectedState={checkIns[checkIns.length - 1]?.survivalState}
            value={tensionValue}
            onValueChange={setTensionValue}
          />

          {justSaved && (
            <p className="text-[12px] text-[var(--color-primary)] text-center mt-4 animate-in">{t.polyvagal.saved}</p>
          )}
          {lastId && polyvagalRepo.getById(lastId) && (
            <button type="button" onClick={() => jumpTo('kurve')} className="flex items-center justify-center gap-1.5 mx-auto mt-3 min-h-[44px] px-4 rounded-full text-[13.5px] text-[var(--color-primary)] border border-[var(--color-border-strong)] bg-[var(--color-surface)]" data-testid="curve-jump-after-save">
              <LineChartIcon size={15} aria-hidden="true" /> {en ? 'See my curve ↑' : 'Meine Kurve ansehen ↑'}
            </button>
          )}
          {lastId && polyvagalRepo.getById(lastId) && <CheckInNote key={lastId} value={noteDraft} onChange={changeNote} autoOpen />}

          <button
            onClick={() => setShowLadderDetail((v) => !v)}
            className="text-[12px] text-[var(--color-primary)] mt-4 mx-auto block hit44"
          >
            {showLadderDetail ? t.polyvagal.hideLadderDetailCta : t.polyvagal.showLadderDetailCta}
          </button>
          {showLadderDetail && (
            <div className="mt-3 animate-in">
              <NervousSystemLadder selected={checkIns[checkIns.length - 1]?.zone} expanded={expandedZoneParam} onExpandedChange={setExpandedZoneParam} />
            </div>
          )}
        </Card>

        {/* ================= 4 · Muster ================= */}
        <section id="muster" className="scroll-mt-4" data-testid="curve-patterns">
        <h2 className="text-[18px] mb-1">{en ? 'Patterns' : 'Muster, die sich zeigen'}</h2>
        <p className="text-[13px] text-[var(--color-text-muted)] mb-3">{en ? 'Worked out automatically from what you did anyway – no judgement, just a mirror.' : 'Wird automatisch aus dem berechnet, was du ohnehin getan hast – ohne Bewertung, nur als Spiegel.'}</p>
        {last7Days.length > 0 && (
          <Card className="mb-4 flex items-center gap-3">
            <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: everDysregulated ? (regulationReturns > 0 ? '#4a8f6e' : '#c98a3f') : '#4a8f6e' }} />
            <p className="text-[13px] text-[var(--color-text)]">
              {!everDysregulated
                ? t.polyvagal.patternSteady
                : regulationReturns > 0
                  ? t.polyvagal.patternReturns.replace('{n}', String(regulationReturns))
                  : t.polyvagal.patternNoReturnsYet}
            </p>
          </Card>
        )}
        <div className="mb-6">
          <ReviewInsightsBlock />
        </div>
        <div className="mb-6">
          <NeedsInsightBlock initialDays={30} />
        </div>
        </section>

        {/* ================= 5 · Tag für Tag (mit eigener Notiz zum Tag) ================= */}
        <section id="verlauf" className="scroll-mt-4" data-testid="curve-days">
        {sortedDays.length === 0 ? (
          <EmptyState title={t.polyvagal.developmentEmpty} hint={en ? 'One check-in above is the first point – after that your development appears here.' : 'Ein Check-in oben ist der erste Punkt – danach erscheint hier dein Verlauf.'} />
        ) : (
          <>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[18px]">{t.polyvagal.dailyReviewsTitle}</h2>
              <button
                onClick={() => window.setTimeout(() => triggerPrint(t.common.printStandaloneExplanation, 'daily-reviews'), 50)}
                aria-label={t.polyvagal.printDailyReviewsCta}
                className="hit44 w-8 h-8 rounded-full bg-[var(--color-surface-muted)] flex items-center justify-center flex-shrink-0"
              >
                <Printer size={14} />
              </button>
            </div>
            <p className="text-[13px] text-[var(--color-text-muted)] mb-3">{t.polyvagal.developmentSubtitle}</p>
            <div className="flex flex-col gap-4">
            {sortedDays.slice(0, shownDays).map((day) => {
              const entries = [...(grouped.get(day) ?? [])].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
              const counts = POLYVAGAL_ZONE_ORDER.map((zone) => ({ zone, count: entries.filter((e) => e.zone === zone).length }));
              const dateLabel = new Date(`${day}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit' });
              return (
                <Card key={`${day}-${notesVersion}`}>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-[14px] text-[var(--color-text)]">{dateLabel}</p>
                    <p className="text-[12px] text-[var(--color-text-muted)]">{entries.length} {t.polyvagal.entriesSuffix}</p>
                  </div>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="flex-shrink-0 bg-[var(--color-surface-muted)] rounded-[var(--radius-md)] p-1.5">
                      <MiniCurve points={entries} width={110} height={36} />
                    </div>
                    <div className="flex flex-col gap-1">
                      {counts.filter((c) => c.count > 0).map(({ zone, count }) => (
                        <div key={zone} className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full" style={{ background: POLYVAGAL_ZONE_META[zone].color }} />
                          <span className="text-[11.5px] text-[var(--color-text-muted)]">{POLYVAGAL_ZONE_META[zone].label(t)} × {count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="text-[13px] text-[var(--color-text)] leading-relaxed mb-3">{describeDay(entries, t)}</p>
                  <button type="button" onClick={() => setOpenDays((o) => { const n = new Set(o); if (n.has(day)) n.delete(day); else n.add(day); return n; })} aria-expanded={openDays.has(day)} className="min-h-[44px] text-[13px] text-[var(--color-primary)] mb-1" data-testid="dev-day-values">
                    {openDays.has(day) ? (en ? 'Hide values' : 'Werte ausblenden') : (en ? `Show values with notes (${entries.length})` : `Werte mit Uhrzeit und Notiz (${entries.length})`)}
                  </button>
                  {openDays.has(day) && <div className="mb-3"><CheckInRows checkIns={entries} onChanged={refresh} /></div>}
                  <textarea
                    className="input"
                    rows={2}
                    placeholder={t.polyvagal.notePlaceholder}
                    defaultValue={getDailyNote(day)}
                    onBlur={(e) => updateNote(day, e.target.value)}
                    aria-label={en ? 'Your note on this day' : 'Deine Notiz zu diesem Tag'}
                  />
                </Card>
              );
            })}
            </div>
            {sortedDays.length > shownDays && (
              <button type="button" onClick={() => setShownDays((n) => n + 14)} className="block mx-auto mt-3 min-h-[44px] px-3 text-[13px] text-[var(--color-primary)]" data-testid="curve-days-more">
                {en ? 'Show earlier days' : 'Frühere Tage zeigen'}
              </button>
            )}
          </>
        )}
        </section>

        {/* ================= Rund ums Eintragen ================= */}
        <Link to="/entdecken/nervensystem" className="flex items-center gap-1.5 text-[13px] text-[var(--color-primary)] mt-6 mb-6 hit44">
          🧠 {t.polyvagal.nervensystemPageLink}
        </Link>

        <Card padding="md" className="mb-6">
          <ReminderControl compact />
        </Card>

        <Button
          fullWidth
          variant="secondary"
          icon={savedToDiary ? <Check size={16} /> : <NotebookPen size={16} />}
          onClick={saveCurveToDiary}
          className="mb-6"
        >
          {savedToDiary ? t.polyvagal.savedCurveToDiary : t.polyvagal.saveToDiary}
        </Button>

        <p className="text-[12px] text-[var(--color-text-muted)] mb-6 text-center">{t.polyvagal.sensitiveNote}</p>

        <div className="flex justify-center mb-6">
          <Link to="/wochenrueckblick" className="text-[13px] text-[var(--color-primary)] underline underline-offset-2 min-h-[44px] flex items-center">
            {t.weeklyReview.title}
          </Link>
        </div>

      </div>
      </div>

      {fullscreen &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] bg-[var(--color-bg)] flex flex-col animate-in"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between p-5" style={{ paddingTop: 'max(20px, env(safe-area-inset-top))' }}>
              <button
                onClick={() => setFullscreen(false)}
                aria-label={t.common.close}
                className="w-11 h-11 rounded-full bg-[var(--color-surface)] shadow-[var(--shadow-sm)] flex items-center justify-center"
              >
                <X size={20} />
              </button>
              <p className="text-[14px] text-[var(--color-text-muted)]">
                {chartPeriod === 'week' ? t.polyvagal.weekChart : chartPeriod === 'month' ? t.polyvagal.monthChart : t.polyvagal.todayChart}
              </p>
              <button
                onClick={() => void exportCurvePdf(chartPeriod, t, locale)}
                aria-label={t.polyvagal.printChartCta}
                className="w-11 h-11 rounded-full bg-[var(--color-surface)] shadow-[var(--shadow-sm)] flex items-center justify-center"
              >
                <Printer size={18} />
              </button>
            </div>
            <div className="flex-1 flex items-center justify-center px-4">
              <PolyvagalDayChart checkIns={chartCheckIns} expanded period={chartPeriod} onPointClick={(c) => setReflectingOn(c)} />
            </div>
          </div>,
          document.body,
        )}

      <ChartPrintView
        checkIns={chartCheckIns}
        boundaries={settings.arousalZoneBoundaries}
        periodLabel={chartPeriod === 'week' ? t.polyvagal.weekChart : chartPeriod === 'month' ? t.polyvagal.monthChart : t.polyvagal.todayChart}
        formatDateTime={(iso) => new Date(iso).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
      />
      <DailyReviewsPrintView sortedDays={sortedDays} grouped={grouped} locale={locale} notesVersion={notesVersion} />

        {/* ================= Tiefere Erklärung, Akkordeon – bewusst ganz am Ende ================= */}
        <div className="px-5">
        <Card className="mb-6 no-print" padding="md">
          <p className="text-[13px] font-medium text-[var(--color-text)] mb-1">{t.polyvagal.explainerTitle}</p>
          <p className="text-[12px] text-[var(--color-text-muted)] mb-3">{t.polyvagal.explainerIntro}</p>
          <div className="flex flex-col">
            {EXPLAINER_SECTIONS.map((section) => {
              const isOpen = openSection === section;
              return (
                <div key={section} className="border-t border-[var(--color-border)] first:border-t-0">
                  <button
                    onClick={() => setOpenSection(isOpen ? null : section)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between py-2.5 min-h-[44px] text-left"
                  >
                    <span className="text-[13px] text-[var(--color-text)]">{t.polyvagal[EXPLAINER_TITLE_KEY[section]]}</span>
                    <ChevronDown
                      size={15}
                      className="text-[var(--color-text-muted)] flex-shrink-0 transition-transform"
                      style={{ transform: isOpen ? 'rotate(180deg)' : 'none' }}
                    />
                  </button>
                  {isOpen && (
                    <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed pb-3 animate-in">
                      {t.polyvagal[EXPLAINER_BODY_KEY[section]]}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
        </div>
      {reflectingOn && (
        <ReflectionModal checkIn={reflectingOn} onClose={() => setReflectingOn(null)} onSaved={refresh} />
      )}
      <BackfillValueModal open={backfillOpen} onClose={() => setBackfillOpen(false)} onSaved={afterBackfill} />
    </div>
  );
}
