import { HintCard } from '../../components/hints/HintCard';
import { HomeWays } from './HomeWays';
import { nextTip } from '../../services/hintCards';
import { StillnessMode } from '../nurJetzt/StillnessMode';
import { dueSchedule, markHandled } from '../routines/routineSchedule';
import { routinesRepo } from '../routines/routinesRepo';
import { scopeOf } from '../../services/scope';
import { ScopePicker } from '../scope/ScopePicker';
import { Modal } from '../../components/ui/Modal';
import { useEffect, useState, type ReactNode } from 'react';
import { TodaySoFar } from './TodaySoFar';
import { ImportantContactsStrip } from './ImportantContactsStrip';
import { ResourceNudgeCard } from './ResourceNudgeCard';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { GroundingOverlay } from '../../components/companion/GroundingOverlay';
import { IntentPickerModal } from './IntentPickerModal';
import { Search, Settings2, X, Info, LifeBuoy, Mail, Compass } from 'lucide-react';
import { dueUnopenedLetters, markLetterOpened, pendingLetterStore } from '../briefAnMich/lettersRepo';
import type { LetterToSelf } from '../briefAnMich/lettersRepo';
import { LetterEnvelope } from '../briefAnMich/LetterEnvelope';
import { CompanionDock } from '../../components/companion/CompanionDock';
import { HomeShelf } from './HomeShelf';
import { AboutVonMirAusModal } from '../../components/shared/AboutVonMirAusModal';
import { ABOUT_VON_MIR_AUS_TEXT } from '../../content/aboutContent';
import { AchievementSection } from './AchievementSection';
import { GardenRewardCard } from '../garden/GardenRewardCard';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { downloadBackup } from '../../services/backup';
import { backupReminderDue, snoozeBackupReminder } from '../../services/testSupport';
import { useT } from '../../i18n';
import { useRegisterModalOpen } from '../../state/ModalStackContext';
import { useSettings } from '../../state/SettingsContext';
import { weatherRepo } from '../innerWeather/weatherRepo';
import { getDueCustomReminders, dismissCustomReminder, type CustomReminder } from '../../services/customReminders';
import { useCompanionSay } from '../../state/CompanionSpeechContext';
import { TEST_PHASE } from '../../services/testSupport';
import { createKeyValueStore } from '../../services/storage/keyValueStore';
import { getHomeContext, getBestEffortWeather } from './homeContext';
import { pickHomeContextLine, pickCustomHomeLine } from './homeCompanionLines';
import { WeatherExplainerModal } from '../innerWeather/WeatherExplainerModal';
import { SkyAmbiance } from '../../components/shared/SkyAmbiance';
import { PostfachButton, PostfachPanel, type LiveEntry } from './PostfachPanel';
import { RecurringConfirmationPrompt } from '../mediLog/RecurringConfirmationPrompt';
import { answerRecurring, usePendingRecurring } from '../mediLog/recurringPending';
import { SafeBlock } from '../../components/SafeBlock';
import { useRegularWithoutTime } from '../mediLog/regularWithoutTime';
import { RegularNoTimeNotice } from '../mediLog/RegularNoTimeNotice';
import { useMailbox, markMailRead } from '../../services/mailbox';
import { useDueSlips } from '../parkbox/slipDelivery';
import { SlipNotice } from '../parkbox/SlipNotice';
import { pickFundstueck, markFundstueckShown } from '../parkbox/fundus/fundusNotice';
import { fundusTitle } from '../parkbox/fundus/fundusRepo';
import { FundusThumb } from '../parkbox/fundus/FundusThumb';
import { FollowUpBody, isFollowUpMail } from '../calendar/FollowUpBody';
import { ReviewMailBody, isReviewMail } from '../reviews/ReviewMailBody';

function hasCheckedInToday(): boolean {
  const today = new Date().toDateString();
  return weatherRepo.getAll().some((c) => new Date(c.createdAt).toDateString() === today);
}

function reminderIsDue(times: string[] | undefined): boolean {
  if (!times || times.length === 0) return false;
  const now = new Date();
  return times.some((time) => {
    const [h, m] = time.split(':').map(Number);
    const target = new Date();
    target.setHours(h, m, 0, 0);
    return now >= target;
  });
}

/** "Erinnerung immer an, mehrere Uhrzeiten"-Auftrag — reads the new
 * array field, falling back to the old single-time field for anyone
 * who saved a reminder time before this change, and finally to a
 * sensible 09:00 default so the reminder is genuinely always on
 * rather than needing an explicit opt-in. */
function reminderTimesFor(settings: { weatherReminderTimes?: string[]; weatherReminderTime?: string }): string[] {
  if (settings.weatherReminderTimes && settings.weatherReminderTimes.length > 0) return settings.weatherReminderTimes;
  if (settings.weatherReminderTime) return [settings.weatherReminderTime];
  return ['09:00'];
}

const testerThanksSaid = createKeyValueStore<boolean>('tester-thanks-said', false);

export function HomePage() {
  const t = useT();
  const say = useCompanionSay();
  const { settings, updateSettings } = useSettings();
  const scope = scopeOf(settings);
  const lean = scope === 'core' || !!settings.simple;
  // no hidden "More" any more: garden, today, nudges are simply there (they can be dismissed)
  const showMore = true;
  const [showScopeModal, setShowScopeModal] = useState(false);
  const [reminderDismissed, setReminderDismissed] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [showWeatherExplainer, setShowWeatherExplainer] = useState(false);
  const [showNurJetztExplainer, setShowNurJetztExplainer] = useState(false);
  useRegisterModalOpen(showNurJetztExplainer);
  const [showIntentPicker, setShowIntentPicker] = useState(false);
  const [groundingOpen, setGroundingOpen] = useState(false);
  // die Lupe kann die Orientierungsübung direkt öffnen
  const homeLoc = useLocation();
  const homeNav = useNavigate();
  useEffect(() => {
    if ((homeLoc.state as { openGrounding?: boolean } | null)?.openGrounding) {
      setGroundingOpen(true);
      homeNav('/', { replace: true, state: null });
    }
  }, [homeLoc.state, homeNav]);
  const [openLetter, setOpenLetter] = useState<LetterToSelf | null>(null);
  const [postfachOpen, setPostfachOpen] = useState(false);
  const { unread: unreadMail, prominent: prominentMail } = useMailbox();
  const dueSlips = useDueSlips();
  const dueLetters = dueUnopenedLetters();
  const pendingToken = pendingLetterStore.get();
  const isEn = settings.language === 'en';
  const [backupDue, setBackupDue] = useState(() => backupReminderDue(Date.now(), settings.backupReminder !== false));
  // Routine zur eingeplanten Uhrzeit: eine ruhige Karte, kein Druck („Heute nicht“ geht immer)
  const [dueRoutine, setDueRoutine] = useState(() => dueSchedule());
  const [fundstueck, setFundstueck] = useState(() => (settings.fundusResurface === false ? null : pickFundstueck()));
  useEffect(() => {
    const id = window.setInterval(() => setDueRoutine(dueSchedule()), 30000);
    return () => window.clearInterval(id);
  }, []);
  const [dueCustomReminders, setDueCustomReminders] = useState<CustomReminder[]>(() => getDueCustomReminders());

  // Test phase: the companion thanks the testers once (after the intro/tour, never in the middle of it).
  useEffect(() => {
    if (!TEST_PHASE || !settings.introSeen || settings.tourActive || testerThanksSaid.get()) return;
    const timer = window.setTimeout(() => {
      testerThanksSaid.set(true);
      say(
        settings.language === 'en'
          ? 'Thank you for testing “von mir aus”. If something stands out, you can report it any time: Settings → Help & about → Test version → “Report something”.'
          : 'Danke, dass du „von mir aus“ testest. Wenn dir etwas auffällt, kannst du es jederzeit melden: Einstellungen → Hilfe & Über → Test-Version → „Etwas melden“.',
      );
    }, 3500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.introSeen, settings.tourActive]);

  // Contextual companion aside: time-of-day / weekend / (best-effort,
  // permission-gated) weather. Only ~45% of Home visits so it stays a
  // pleasant surprise rather than a fixed greeting that gets stale fast.
  useEffect(() => {
    // the person's own Home sentences get their own chance first
    const own = pickCustomHomeLine();
    if (own) {
      say(own);
      return;
    }
    if (Math.random() > 0.45) return;
    let cancelled = false;
    getBestEffortWeather().then(() => {
      if (cancelled) return;
      const ctx = getHomeContext();
      say(pickHomeContextLine(ctx.timeOfDay, ctx.isWeekend, ctx.weather, settings.userName));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showReminder =
    !reminderDismissed &&
    reminderIsDue(reminderTimesFor(settings)) &&
    !hasCheckedInToday();

  // "Wesen soll auf Erinnerung/Brief hinweisen"-Auftrag — a separate,
  // one-shot effect (not folded into the greeting effect above, which
  // already has its own 55% random skip and shouldn't compete for the
  // same speech-bubble slot) that points the companion's own voice at
  // whichever of these is showing, once per page load. Deliberately
  // simple priority: a letter feels the most personally significant if
  // several are due at once, then the daily reminder, then a custom one.
  useEffect(() => {
    if (dueLetters.length > 0) {
      say(t.home.pointOutLetter);
    } else if (showReminder) {
      say(t.home.pointOutReminder);
    } else if (dueCustomReminders.length > 0) {
      say(t.home.pointOutCustomReminder.replace('{label}', dueCustomReminders[0].label));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const pendingMeds = usePendingRecurring();
  const regularNoTime = useRegularWithoutTime();
  const hour = new Date().getHours();
  const greeting = t.home.hourlyGreetings[hour] ?? t.home.subtitle;

  // Live entries for the Postfach panel: the same due letter / daily
  // reminder / custom reminders that also show as cards below.
  const liveEntries: LiveEntry[] = [
    ...(!settings.nurJetztMode && dueLetters.length > 0
      ? [{ key: 'letter', kind: 'letter' as const, title: t.postfach.letterTitle, text: dueLetters[0].fromName ? t.briefAnMich.arrivedFromBanner.replace('{name}', dueLetters[0].fromName) : t.briefAnMich.arrivedBanner, actionLabel: t.briefAnMich.tapToOpen, onAction: () => setOpenLetter(dueLetters[0]) }]
      : []),
    ...(showReminder
      ? [{ key: 'checkin', kind: 'checkin' as const, title: t.postfach.checkInTitle, text: t.home.reminderBanner, actionLabel: t.home.checkInCta, actionTo: '/inneres-wetter', onDismiss: () => setReminderDismissed(true) }]
      : []),
    ...dueCustomReminders.map((r) => ({
      key: `custom-${r.id}`,
      kind: 'reminder' as const,
      title: t.postfach.reminderTitle,
      text: r.label,
      onDismiss: () => {
        dismissCustomReminder(r.id);
        setDueCustomReminders((prev) => prev.filter((x) => x.id !== r.id));
      },
    })),
  ];
  const postfachCount = liveEntries.length + unreadMail.length + (pendingMeds.length > 0 ? 1 : 0) + (regularNoTime.length > 0 ? 1 : 0);

  // "Nur jetzt": the whole start page shrinks to a few large doors
  if (settings.nurJetztMode) return <StillnessMode />;

  // One calm notice at a time (the rest waits in the Postfach) — a start page that shows
  // five pulsing cards at once overwhelms exactly the people it is for.
  const notices: { key: string; node: ReactNode }[] = [];
  if (dueSlips.length > 0) {
    notices.push({ key: 'slip', node: <SlipNotice key={dueSlips[0].id} note={dueSlips[0]} lang={isEn ? 'en' : 'de'} count={dueSlips.length} /> });
  }
  if (pendingMeds.length > 0) {
    notices.push({ key: 'recurring-meds', node: <div className="-mb-5" data-testid="home-meds-prompt"><RecurringConfirmationPrompt pending={pendingMeds} onAnswer={answerRecurring} /></div> });
  }
  if (regularNoTime.length > 0) {
    notices.push({ key: 'regular-no-time', node: <RegularNoTimeNotice meds={regularNoTime} /> });
  }
  if (dueLetters.length > 0) {
    notices.push({
      key: 'letter',
      node: (
        <Card padding="md" className="flex items-center gap-3 animate-in pulse-glow" style={{ borderColor: 'var(--color-notice)', borderWidth: 1.5 }} data-testid="due-letter">
          <Mail size={20} className="text-[var(--color-notice)] flex-shrink-0" />
          <div className="flex-1">
            <p className="text-[13px] text-[var(--color-text)]">{dueLetters[0].fromName ? t.briefAnMich.arrivedFromBanner.replace('{name}', dueLetters[0].fromName) : t.briefAnMich.arrivedBanner}</p>
          </div>
          <button onClick={() => setOpenLetter(dueLetters[0])} className="text-[13px] text-[var(--color-primary)] flex-shrink-0 hit44">
            {t.briefAnMich.tapToOpen}
          </button>
        </Card>
      ),
    });
  }
  if (dueRoutine) {
    const r = routinesRepo.getById(dueRoutine.routineId);
    if (r) {
      const todayKey = (() => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; })();
      notices.push({
        key: 'routine',
        node: (
          <Card padding="md" className="animate-in" style={{ borderColor: r.color, borderWidth: 1.5 }} data-testid="due-routine">
            <p className="text-[14px] text-[var(--color-text)] leading-relaxed">
              <span aria-hidden="true">{r.emoji} </span>
              {isEn ? `It is ${dueRoutine.time} – time for your routine “${r.title}”.` : `Jetzt ist es ${dueRoutine.time} Uhr – Zeit für deine Routine „${r.title}“.`}
            </p>
            <div className="flex gap-2 mt-3">
              <Button size="sm" onClick={() => { markHandled(dueRoutine.id, todayKey); setDueRoutine(null); homeNav(`/entdecken/routinen/${r.id}/start`); }} data-testid="due-routine-start">{isEn ? 'Start' : 'Starten'}</Button>
              <Button size="sm" variant="ghost" onClick={() => { markHandled(dueRoutine.id, todayKey); setDueRoutine(null); }} data-testid="due-routine-not-today">{isEn ? 'Not today' : 'Heute nicht'}</Button>
            </div>
          </Card>
        ),
      });
    }
  }
  if (fundstueck) {
    const f = fundstueck;
    notices.push({
      key: 'fundus',
      node: (
        <Card padding="md" className="animate-in" data-testid="due-fundus">
          <p className="text-[13px] text-[var(--color-text-muted)]">{isEn ? 'You wanted to remember this:' : 'Das hattest du dir mal gemerkt:'}</p>
          <div className="flex items-center gap-3 mt-2">
            {f.mediaId && <FundusThumb mediaId={f.mediaId} className="w-16 h-16 rounded-[8px] object-cover border border-[var(--color-border)] flex-shrink-0" />}
            <p className="text-[14.5px] text-[var(--color-text)] leading-snug">{fundusTitle(f, isEn ? 'en' : 'de')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <Button size="sm" onClick={() => { markFundstueckShown(f.id); setFundstueck(null); homeNav(`/parkbox?ort=fundus&id=${f.id}`); }} data-testid="due-fundus-open">{isEn ? 'Look' : 'Ansehen'}</Button>
            <Button size="sm" variant="ghost" onClick={() => { markFundstueckShown(f.id); setFundstueck(null); }} data-testid="due-fundus-later">{isEn ? 'Not now' : 'Nicht jetzt'}</Button>
            <button type="button" className="text-[12px] text-[var(--color-text-faint)] underline underline-offset-2 min-h-[44px] px-1" onClick={() => { updateSettings({ fundusResurface: false }); setFundstueck(null); }} data-testid="due-fundus-off">{isEn ? 'Stop showing these' : 'Nicht mehr zeigen'}</button>
          </div>
        </Card>
      ),
    });
  }
  if (pendingToken) {
    notices.push({
      key: 'pending',
      node: (
        <Card padding="md" className="flex items-center gap-3 animate-in" data-testid="pending-letter" style={{ borderColor: 'var(--color-primary)', borderWidth: 1.5 }}>
          <Mail size={20} className="text-[var(--color-primary)] flex-shrink-0" />
          <div className="flex-1">
            <p className="text-[13px] text-[var(--color-text)]">{t.briefAnMich.pendingLetterTitle}</p>
          </div>
          <Link to={`/brief/importieren?d=${pendingToken}`} className="text-[13px] text-[var(--color-primary)] flex-shrink-0 hit44">
            {t.briefAnMich.pendingLetterCta}
          </Link>
        </Card>
      ),
    });
  }
  prominentMail.forEach((m) =>
    notices.push({
      key: `mail-${m.id}`,
      node: (
        <Card padding="md" className="flex items-start gap-3 animate-in pulse-glow" style={{ borderColor: 'var(--color-notice)', borderWidth: 1.5 }}>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-medium text-[var(--color-text)] mb-0.5">{m.title}</p>
            {m.text && <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed whitespace-pre-line">{m.text}</p>}
            {isFollowUpMail(m) && <FollowUpBody mail={m} />}
            {isReviewMail(m) && <ReviewMailBody mail={m} />}
            {m.actionKind === 'reload' && m.actionLabel && (
              <button onClick={() => window.location.reload()} className="text-[13px] text-[var(--color-primary)] mt-1.5">
                {m.actionLabel} →
              </button>
            )}
            {m.actionKind === 'link' && m.actionTo && m.actionLabel && (
              <Link to={m.actionTo} onClick={() => markMailRead(m.id)} className="text-[13px] text-[var(--color-primary)] inline-block mt-1.5 hit44">
                {m.actionLabel} →
              </Link>
            )}
          </div>
          <button onClick={() => markMailRead(m.id)} data-sound="close" aria-label={t.postfach.markRead} className="p-1 text-[var(--color-text-faint)] hover:text-[var(--color-text)] flex-shrink-0 hit44">
            <X size={16} />
          </button>
        </Card>
      ),
    }),
  );
  dueCustomReminders.forEach((r) =>
    notices.push({
      key: `custom-${r.id}`,
      node: (
        <Card padding="md" className="flex items-start gap-3 animate-in pulse-glow" style={{ borderColor: 'var(--color-notice)', borderWidth: 1.5 }}>
          <div className="flex-1">
            <p className="text-[13px] text-[var(--color-text)]">{r.label}</p>
          </div>
          <button
            onClick={() => {
              dismissCustomReminder(r.id);
              setDueCustomReminders((prev) => prev.filter((x) => x.id !== r.id));
            }}
            aria-label={t.home.reminderDismiss}
            className="p-1 text-[var(--color-text-faint)] hover:text-[var(--color-text)] flex-shrink-0 hit44"
          >
            <X size={16} />
          </button>
        </Card>
      ),
    }),
  );
  if (backupDue) {
    notices.push({
      key: 'backup',
      node: (
        <Card padding="md" className="animate-in" data-testid="backup-reminder">
          <p className="text-[13.5px] text-[var(--color-text)] leading-relaxed">{isEn ? 'Would you like to make a backup? Everything you entered lives only on this device – a copy keeps it safe if the phone or browser is reset.' : 'Magst du eine Sicherung machen? Alles, was du eingetragen hast, liegt nur auf diesem Gerät – eine Kopie hält es sicher, falls Handy oder Browser mal zurückgesetzt werden.'}</p>
          <div className="flex gap-2 mt-3">
            <Button size="sm" onClick={() => { void downloadBackup(); setBackupDue(false); }} data-testid="backup-reminder-do">{isEn ? 'Create backup' : 'Sicherung erstellen'}</Button>
            <Button size="sm" variant="ghost" onClick={() => { snoozeBackupReminder(7); setBackupDue(false); }} data-testid="backup-reminder-later">{isEn ? 'Later' : 'Später'}</Button>
          </div>
        </Card>
      ),
    });
  }
  // letters first, then the rare backup reminder, then everything else
  const rank = (k: string) => (k === 'slip' ? -1 : k === 'recurring-meds' ? -0.5 : k === 'regular-no-time' ? 2.5 : k === 'letter' ? 0 : k === 'routine' ? 0.5 : k === 'pending' ? 1 : k === 'backup' ? 2 : k === 'fundus' ? 4 : 3);
  const shownNotices = settings.tourActive ? [] : [...notices].sort((x, y) => rank(x.key) - rank(y.key));

  const chip = 'flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] rounded-[var(--radius-lg)] text-[13px] text-[var(--color-text-muted)] border border-[var(--color-border)]';

  return (
    <div className="px-5 pt-8 pb-6 animate-in relative" data-testid="home-page">
      <SkyAmbiance />
      <div className="flex items-start justify-between mb-4">
        <div>
          <p className="text-[15px] text-[var(--color-text-muted)]">{greeting}</p>
          <h1 className="text-[26px] mt-1 text-[var(--color-text)] whitespace-nowrap" onClick={() => setAboutOpen(true)} role="button" tabIndex={0}>
            {t.common.appName}
          </h1>
        </div>
        <div className="flex items-center gap-1">
          <Link
            to="/suche"
            aria-label={t.common.search}
            data-testid="home-search"
            className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)]"
          >
            <Search size={20} />
          </Link>
          <PostfachButton count={postfachCount} open={postfachOpen} onToggle={() => setPostfachOpen((v) => !v)} />
          <Link
            to="/einstellungen"
            aria-label={t.settings.title}
            className="w-11 h-11 rounded-full flex items-center justify-center text-[var(--color-text-muted)] hover:bg-[var(--color-surface-muted)]"
          >
            <Settings2 size={20} />
          </Link>
        </div>
      </div>

      {/* always within reach, small and calm */}
      <div className="flex gap-2 mb-4">
        <Link to="/krisenmodus" className={`${chip} flex-1`}>
          <LifeBuoy size={15} />
          {t.crisisMode.homeCta}
        </Link>
        <button type="button" onClick={() => updateSettings({ nurJetztMode: true })} className={`${chip} flex-1`} data-testid="home-nurjetzt">
          <Compass size={15} />
          {isEn ? 'Only now' : 'Nur jetzt'}
        </button>
      </div>

      {postfachOpen && <PostfachPanel live={liveEntries} />}

      {/* at most one notice at a time; the rest waits in the Postfach */}
      {!postfachOpen && shownNotices.length > 0 && (
        <div className="mb-5" data-testid="home-notices">
          <div key={shownNotices[0].key}><SafeBlock>{shownNotices[0].node}</SafeBlock></div>
          {shownNotices.length > 1 && (
            <button type="button" onClick={() => setPostfachOpen(true)} className="block mx-auto mt-2 text-[12.5px] text-[var(--color-text-faint)] underline underline-offset-2 hit44" data-testid="home-more-notices">
              {isEn ? `${shownNotices.length - 1} more in the Postfach` : `${shownNotices.length - 1} weitere im Postfach`}
            </button>
          )}
        </div>
      )}

      <div className="flex flex-col items-center mb-5 relative">
        <CompanionDock variant="hero" />
        {!lean && settings.homeShelf !== false && <HomeShelf isEn={isEn} />}
      </div>

      {/* Check-In: the single clear "start here" */}
      <div className="relative mb-4">
        <Link to="/inneres-wetter" className="block">
          <Card
            interactive
            padding="lg"
            className={`text-center${!settings.reduceMotion ? ' checkin-pulse' : ''}`}
          >
            <p className="text-[20px] text-[var(--color-text)] text-center">{t.home.checkInCta}</p>
            {hasCheckedInToday() && (
              <p className="text-[12px] text-[var(--color-text-faint)] text-center mt-1">{t.home.checkInDoneToday}</p>
            )}
          </Card>
        </Link>
        <Link to="/zugang" className="block mt-2" data-testid="home-zugang">
          <Card interactive padding="md" className="flex items-center gap-3">
            <span className="text-[22px]" aria-hidden="true">🧭</span>
            <span className="min-w-0 flex-1">
              <span className="block text-[16px] text-[var(--color-text)]">{isEn ? 'State & access' : 'Zustand & Zugang'}</span>
              <span className="block text-[12.5px] text-[var(--color-text-faint)] mt-0.5">{isEn ? 'The longer check-in: what works right now?' : 'Das ausführlichere Einchecken: was geht gerade?'}</span>
            </span>
          </Card>
        </Link>
        <Link to="/entdecken/tageskurve" data-testid="home-to-curve" className="flex items-center justify-center gap-1.5 mt-1 mx-auto w-fit px-3 min-h-[44px] text-[13.5px] text-[var(--color-primary)]">
          {isEn ? 'To the curve' : 'Zur Kurve'} <span aria-hidden="true">→</span>
        </Link>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setShowWeatherExplainer(true);
          }}
          aria-label={t.weather.explainerCta}
          className="absolute top-2.5 right-2.5 hit44 w-7 h-7 rounded-full bg-[var(--color-surface)] border border-[var(--color-border)] flex items-center justify-center text-[var(--color-text-faint)] shadow-[var(--shadow-sm)]"
        >
          <Info size={13} />
        </button>
      </div>

      {scope === 'core' ? (
        <Link to="/sicherheit/plan" className="block mb-4" data-testid="home-core-plan">
          <Card interactive padding="md" className="text-center">
            <p className="text-[16px] text-[var(--color-text)]">{t.crisisMode.safetyPlanCta}</p>
          </Card>
        </Link>
      ) : (
        <>
      <HomeWays isEn={isEn} onIntent={() => setShowIntentPicker(true)} />
        </>
      )}

      {showMore && !lean && <GardenRewardCard />}

      {showMore && !lean && <ResourceNudgeCard />}

      <ImportantContactsStrip />

      {showMore && !lean && <TodaySoFar />}

      {scope === 'core' && (
        <Link to="/entdecken/medi-log" className={`${chip} mb-6`} data-testid="home-core-medi">
          {t.home.mediLogCta}
        </Link>
      )}

      {!lean && <AchievementSection />}



      {scope !== 'all' && (
        <button type="button" onClick={() => setShowScopeModal(true)} className="block mx-auto mt-5 text-[13px] text-[var(--color-primary)] underline underline-offset-2 hit44" data-testid="home-show-more">
          {isEn ? 'Show more of the app' : 'Mehr von der App zeigen'}
        </button>
      )}
      <Modal open={showScopeModal} onClose={() => setShowScopeModal(false)} title={isEn ? 'How much of the app is shown' : 'Wie viel von der App zu sehen ist'}>
        <ScopePicker simple={!!settings.simple} onChange={(sc) => { updateSettings({ scope: sc, scopeChosen: true }); if (sc === 'all') setShowScopeModal(false); }} onSimple={(v) => updateSettings({ simple: v })} />
      </Modal>

      {showNurJetztExplainer && createPortal(
        <div className="fixed inset-0 z-[230] bg-[rgba(44,42,34,0.35)] flex items-end sm:items-center justify-center" onClick={() => setShowNurJetztExplainer(false)}>
          <div
            className="bg-[var(--color-surface)] rounded-t-[24px] sm:rounded-[24px] w-full sm:max-w-[420px] p-5 overflow-y-auto"
            style={{ maxHeight: '85vh', paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-[18px] text-[var(--color-text)] mb-3">{t.home.nurJetztExplainerTitle}</p>
            <p className="text-[13px] text-[var(--color-text)] leading-relaxed mb-3">{t.home.nurJetztExplainerText1}</p>
            <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed mb-5">{t.home.nurJetztExplainerText2}</p>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  updateSettings({ nurJetztMode: true });
                  setShowNurJetztExplainer(false);
                }}
                className="flex-1 py-2.5 rounded-[var(--radius-md)] text-[14px] bg-[var(--color-primary)] text-[var(--color-surface)] hit44"
              >
                {t.home.nurJetztStartCta}
              </button>
              <button onClick={() => setShowNurJetztExplainer(false)} className="px-4 py-2.5 text-[13px] text-[var(--color-text-faint)]">
                {t.common.cancel}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <WeatherExplainerModal open={showWeatherExplainer} onClose={() => setShowWeatherExplainer(false)} />
      {groundingOpen && <GroundingOverlay onClose={() => setGroundingOpen(false)} />}
      {showIntentPicker && (
        <IntentPickerModal onClose={() => setShowIntentPicker(false)} onOpenGrounding={() => setGroundingOpen(true)} />
      )}
      {openLetter && (
        <LetterEnvelope
          letter={openLetter}
          alreadyOpen={false}
          onClose={() => setOpenLetter(null)}
          onOpened={() => {
            markLetterOpened(openLetter.id);
          }}
        />
      )}

      {aboutOpen && <AboutVonMirAusModal text={ABOUT_VON_MIR_AUS_TEXT} onClose={() => setAboutOpen(false)} />}
      <HomeTip />
    </div>
  );
}

/** At most one occasional hint card per day, only after the start page has been calm for a moment */
function HomeTip() {
  const { settings } = useSettings();
  const [id] = useState(() => nextTip(settings.hintsOnce !== false)?.id ?? null);
  // never while the first introduction or the guided tour is still running
  if (!settings.introSeen || settings.tourActive || !settings.companionChosen) return null;
  return id ? <HintCard hintId={id} delayMs={4000} /> : null;
}
