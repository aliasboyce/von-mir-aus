import { scopeAllows, scopeOf } from '../services/scope';
import { QuickExit } from '../features/lock/QuickExit';
import { WorldAmbiance } from '../features/worlds/WorldAmbiance';
import { markFirstUse, requestPersistentStorage } from '../services/testSupport';
import { pendingLetterStore } from '../features/briefAnMich/lettersRepo';
import { recordUsedCompanion } from '../services/usedCompanions';
import { useEffect, useRef, useState } from 'react';
import { useTapPulse } from '../hooks/useTapPulse';
import { runStartupMigrations } from '../services/migrations';
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { ErrorBoundary } from './ErrorBoundary';
import { BottomNav } from '../components/navigation/BottomNav';
import { CompanionDock } from '../components/companion/CompanionDock';
import { FirstNameStep } from '../components/companion/FirstNameStep';
import { IntroFlow } from '../components/companion/IntroFlow';
import { AboutVonMirAusModal } from '../components/shared/AboutVonMirAusModal';
import { ABOUT_VON_MIR_AUS_TEXT } from '../content/aboutContent';
import { createKeyValueStore } from '../services/storage/keyValueStore';

/** "Die Idee hinter 'Von mir aus' einmalig nach der Wesen-Vorstellung
 * zeigen"-Auftrag — a small store of its own rather than reusing
 * settings.introSeen directly, since that flag flips the instant
 * IntroFlow's last step completes (also starting the guided tour) —
 * this needs to fire exactly once, right after that transition, not
 * be tangled into the same flag the tour itself watches. */
const aboutSeenStore = createKeyValueStore<boolean>('about-vmA-seen', false);
import { beingsInviteDone } from '../features/onboarding/BeingsInvitePage';
import { AppTourOverlay } from '../components/companion/AppTourOverlay';
import { tourExtrasModeStore, tourIndexStore } from '../components/companion/tourData';
import { useSettings } from '../state/SettingsContext';
import { useResolvedTheme } from '../state/ThemeEffect';
import { useModalStack } from '../state/ModalStackContext';
import { useHeroCompanion } from '../state/HeroCompanionContext';
import { customPalettesRepo, derivePaletteVars } from '../services/customPalettes';
import { BUILT_IN_PALETTE_IDS } from '../data/types';
import { StorageErrorBanner } from './StorageErrorBanner';
import { UndoToast } from './UndoToast';
import { onRestored } from '../services/undoDelete';
import { IOSPrintFallbackModal } from '../components/shared/IOSPrintFallbackModal';
import { MailboxSync } from '../components/shared/MailboxSync';
import { CalendarSync } from '../features/calendar/CalendarSync';
import { recordVisit } from '../services/recentPages';
import { BudgetSync } from '../features/budget/budgetCalendar';
import { ReviewMailSync } from '../features/reviews/ReviewMailSync';
import { GentleRemindersSync } from '../components/shared/GentleRemindersSync';
import { registerIOSPrintFallbackListener } from '../services/iosPrintFallbackBus';
import { playSound, warmUpAudio, setSoundsActive } from '../services/sounds';
import { markActiveToday } from '../services/companionGrowth';
import { UsageCheckInPrompt } from '../components/companion/UsageCheckInPrompt';
import { SchmuggelPopup } from '../components/companion/SchmuggelPopup';
import { triggerHaptic } from '../services/haptics';
import { DayGate } from '../features/dayFlow/DayGate';

/** Top-level section key used for per-page palette overrides — everything
 * under e.g. /sicherheit/* shares one override, not each sub-route separately. */
function sectionKeyFor(pathname: string): string {
  const segment = pathname.split('/')[1] ?? '';
  return segment ? `/${segment}` : '/';
}

export function AppShell() {
  const location = useLocation();
  // „Weiterbearbeiten“: eine Seite zählt, wenn man kurz bleibt
  useEffect(() => {
    const path = `${location.pathname}${location.search}`;
    const id = window.setTimeout(() => recordVisit(path), 1200);
    return () => window.clearTimeout(id);
  }, [location.pathname, location.search]);
  // Feinschliff F10: Seitentitel = erste Überschrift der Seite (Tab-Liste, Verlauf, Screenreader)
  useEffect(() => {
    const base = 'von mir aus';
    const id = window.setTimeout(() => {
      const h = document.querySelector('main h1, main h2');
      const txt = (h?.textContent ?? '').replace(/\s+/g, ' ').trim();
      document.title = location.pathname === '/' || !txt ? `${base} — Dein ruhiger Ort` : `${txt.slice(0, 60)} — ${base}`;
    }, 350);
    return () => window.clearTimeout(id);
  }, [location.pathname]);
  const navType = useNavigationType();
  // Feinschliff F6: nach „Rückgängig“ die Seite neu aufbauen, damit sie den zurückgeholten Eintrag zeigt
  const [restoreTick, setRestoreTick] = useState(0);
  useEffect(() => onRestored(() => setRestoreTick((n) => n + 1)), []);
  // Strg/⌘ + K öffnet die Lupe (Suche in der ganzen App)
  const searchNav = useNavigate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchNav('/suche');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchNav]);
  // a new page always starts at its top (going back keeps the browser's own scroll position)
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);
  const navigate = useNavigate();
  const { settings, updateSettings } = useSettings();
  useTapPulse(!settings.reduceMotion);
  // Runs once, synchronously, before any page below reads saved data.
  useState(() => {
    runStartupMigrations();
    return true;
  });

  // Das gewählte Wesen merken – daraus entstehen Begleiter-Sammelkarten im Album.
  useEffect(() => {
    if (settings.companionChosen) recordUsedCompanion(settings.selectedBrainId);
  }, [settings.companionChosen, settings.selectedBrainId]);

  // longer real-life use: keep the data safe in the browser and remember since when the app is in use
  useEffect(() => {
    markFirstUse();
    void requestPersistentStorage();
  }, []);

  // A letter link opened by someone who is still in the first-launch screens: remember it, the home page offers it afterwards.
  useEffect(() => {
    if (location.pathname !== '/brief/importieren') return;
    const d = new URLSearchParams(location.search).get('d');
    if (d) pendingLetterStore.set(d);
  }, [location.pathname, location.search]);

  // "Bei jedem Tippen von Buttons ein Sound"-Auftrag — one listener
  // here covers every button in the app (including ones added later),
  // instead of wiring playSound/triggerHaptic into hundreds of
  // individual button components by hand. Uses capture-phase + a ref
  // to settings so the listener never needs re-attaching when the
  // person toggles sounds/haptics in Settings. Ignores clicks already
  // marked as handled elsewhere (data-no-tap-feedback) for the rare
  // case a button already has its own distinct sound (e.g. the bridge
  // "settle" tone) and would otherwise double up.
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  // sounds off → the app never touches the device's audio (the person's music keeps playing)
  useEffect(() => { setSoundsActive(settings.soundsEnabled !== false); }, [settings.soundsEnabled]);
  useEffect(() => {
    // "Sound kommt bei jeder Beruehrung statt nur bei Auswahl"-Auftrag —
    // pointerdown fires the instant a finger touches the screen,
    // before it's known whether that touch will actually land on and
    // activate something (an accidental brush, then dragging the
    // finger away, still fired the sound). Warming up the audio
    // system stays on pointerdown (see below) since that's purely
    // preparation with no audible effect — but the sound/haptic
    // itself now only fires on 'click', which only ever fires after a
    // genuine press-and-release on the same element, so a mere touch
    // that doesn't result in an actual activation stays silent.
    function onPointerDown() {
      warmUpAudio();
    }
    /** What counts as "something that was tapped": real buttons and links,
     * plus (the part that used to be missing, so those taps stayed silent)
     * switches, tabs, checkboxes/radios/selects and any clickable card or
     * div — recognised by its pointer cursor. Labels are left out on
     * purpose: a click on a label re-fires as a click on its input, which
     * would play the sound twice. */
    function tappable(target: HTMLElement | null): HTMLElement | null {
      if (!target) return null;
      const direct = target.closest<HTMLElement>('button, [role="button"], [role="slider"], [role="switch"], [role="tab"], a[href], summary, select, input[type="checkbox"], input[type="radio"]');
      if (direct) return direct;
      let el: HTMLElement | null = target;
      for (let i = 0; i < 5 && el && el !== document.body; i++, el = el.parentElement) {
        if (getComputedStyle(el).cursor === 'pointer') return el;
      }
      return null;
    }
    function onClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      const btn = tappable(target);
      if (!btn || btn.hasAttribute('data-no-tap-feedback')) return;
      if ((btn as HTMLButtonElement).disabled) return;
      // "Extra Toene fuer Kreuz/Beenden/Zurueck"-Auftrag — any button
      // can opt into one of these distinct sounds via data-sound,
      // instead of hardcoding a huge list of selectors here. Falls
      // through to the nav-vs-everyday-click distinction otherwise.
      const explicitSound = btn.getAttribute('data-sound') as 'close' | 'complete' | 'cancelFlow' | null;
      if (explicitSound) {
        playSound(explicitSound, settingsRef.current);
        triggerHaptic('tap', settingsRef.current);
        return;
      }
      // "Anderer Ton fuer die Hauptmenue-Punkte"-Auftrag — the bottom
      // navigation gets its own distinct, warmer tone instead of the
      // everyday click, so switching between Home/Zugang/Entdecken/etc
      // feels like its own kind of action.
      const isMainNav = !!btn.closest('nav');
      playSound(isMainNav ? 'menu' : 'click', settingsRef.current);
      triggerHaptic('tap', settingsRef.current);
    }
    // Also warm up on touchstart / keydown and whenever the app comes back to
    // the foreground (an interrupted audio context is revived right there).
    function onVisible() {
      if (document.visibilityState === 'visible') warmUpAudio();
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('touchstart', onPointerDown, { capture: true, passive: true });
    document.addEventListener('keydown', onPointerDown, true);
    document.addEventListener('visibilitychange', onVisible);
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('touchstart', onPointerDown, true);
      document.removeEventListener('keydown', onPointerDown, true);
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('click', onClick, true);
    };
  }, []);
  // animals grow up with the days the app is really used (any tap or key counts, once per day)
  useEffect(() => {
    const mark = () => {
      markActiveToday();
    };
    document.addEventListener('pointerdown', mark, { capture: true, passive: true });
    document.addEventListener('keydown', mark, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', mark, true);
      document.removeEventListener('keydown', mark, true);
    };
  }, []);
  const { anyModalOpen, externalModalOpen } = useModalStack();
  const { heroMounted } = useHeroCompanion();
  const resolvedTheme = useResolvedTheme();
  const [showPrintFallback, setShowPrintFallback] = useState(false);
  useEffect(() => registerIOSPrintFallbackListener(() => setShowPrintFallback(true)), []);

  // "Nach 15 Min in der App dieselbe Erinnerung"-Auftrag — counts once
  // from when the app shell first mounts this session (not reset by
  // navigating between pages within the app).
  const [appCheckInOpen, setAppCheckInOpen] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setAppCheckInOpen(true), 15 * 60 * 1000);
    return () => clearTimeout(timer);
  }, []);

  const [aboutOpen, setAboutOpen] = useState(false);
  useEffect(() => {
    // not in the middle of the guided tour – the essay follows once the tour is done (or paused)
    if (settings.introSeen && !settings.tourActive && !aboutSeenStore.get()) {
      aboutSeenStore.set(true);
      setAboutOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.introSeen, settings.tourActive]);

  // "Nur jetzt"-Modus overhaul — the nav itself only offering a reduced
  // set of destinations (see BottomNav) is the primary UX signal, but a
  // typed URL, an old bookmark, or a stale Link component elsewhere in
  // the app could still land someone outside the allowed set. This is
  // the backstop: while active, anything outside the explicit allowlist
  // redirects home rather than silently letting the "reduced" promise
  // be broken.
  const NUR_JETZT_ALLOWED_PREFIXES = ['/', '/inneres-wetter', '/zugang', '/krisenmodus', '/nur-jetzt', '/entdecken/ressourcen/skill-start', '/entdecken/tageskurve'];
  useEffect(() => {
    if (!settings.nurJetztMode) return;
    const path = location.pathname;
    const isZugangReview = path.startsWith('/zugang/rueckblick');
    const allowed = !isZugangReview && NUR_JETZT_ALLOWED_PREFIXES.some((p) => (p === '/' ? path === '/' : path.startsWith(p)));
    if (!allowed) navigate('/', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, settings.nurJetztMode]);

  // "Gestufter Einstieg": what a lower level hides is also not reachable by a typed address or an old link
  const scope = scopeOf(settings);
  useEffect(() => {
    if (!settings.tourActive && !scopeAllows(scope, location.pathname)) navigate('/', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, scope]);

  // Full-bleed flows (like the Inner Weather check-in) hide the bottom nav
  // so the moment feels contained rather than like "one more app screen".
  // A modal being open also hides it — this, not z-index tuning, is what
  // guarantees a modal's Save button can never end up visually covered by
  // the nav bar. During the guided tour, the tour's own bottom card is a
  // taller fixed element than BottomNav and already provides its own
  // "Weiter"/"Zurück" navigation — showing BottomNav underneath it at the
  // same time was redundant AND meant page content didn't get enough
  // bottom padding to clear the taller combined stack, which could leave
  // the bottom portion of a shorter page hidden behind the tour card
  // entirely (reported as "nothing shows after clicking Weiter").
  // Zugang's guided pass gets the same "contained moment" treatment as
  // Inner Weather — its own review list (/zugang/rueckblick) is a normal
  // browsable page and keeps the regular nav.
  const hideNav =
    location.pathname.startsWith('/inneres-wetter') ||
    (location.pathname === '/zugang') ||
    (location.pathname === '/krisenmodus') ||
    (location.pathname === '/erste-hilfe') ||
    anyModalOpen ||
    settings.tourActive;
  // A hero (large, embedded) companion registers its own presence — see
  // HeroCompanionContext — so the floating one hides itself structurally
  // instead of via a hardcoded "is this the home route" check, which would
  // need to be remembered and updated for every future page that adds a
  // hero companion.
  // Hidden during the tour too — the tour overlay already shows its own
  // companion note, so leaving the floating dock visible at the same
  // time risked exactly the "doppeltes Wesen" (duplicate companion)
  // problem this app has been specifically fixed for elsewhere, and the
  // two bottom-fixed elements competed for the same screen space.
  // "Wesen doppelt beim Timer"-Auftrag — externalModalOpen covers the
  // same problem for BridgeTimerView (its own companion already does
  // something contextual — meditating pose, tap-to-interact — during
  // the exercise, so the generic floating one peeking through in the
  // corner was pure redundancy). Deliberately NOT anyModalOpen here —
  // see ModalStackContext's doc comment for why that would unmount
  // CompanionDock's own child overlays (DistractionOverlay etc.) the
  // instant they open.
  const hideCompanionDock = heroMounted || settings.tourActive || externalModalOpen || location.pathname === '/erste-hilfe' || location.pathname === '/krisenmodus';

  // First launch, step 1: no choice yet — always "Verlässlich", just ask the
  // person's name. Changing to a different companion is still possible any
  // time afterward via Settings (CompanionPicker there, unchanged).
  if (!settings.companionChosen) {
    return (
      <div className="app-frame">
        <FirstNameStep onDone={() => {}} />
      </div>
    );
  }

  // First launch, step 2: the companion briefly explains the app, then
  // leads straight into the first Inner Weather check-in. Shown once ever.
  if (!settings.introSeen) {
    return (
      <div className="app-frame">
        <IntroFlow />
      </div>
    );
  }

  const pageOverride = settings.pagePalettes?.[sectionKeyFor(location.pathname)];
  const overrideIsBuiltIn = pageOverride && BUILT_IN_PALETTE_IDS.includes(pageOverride);
  const overrideCustomPalette = pageOverride && !overrideIsBuiltIn ? customPalettesRepo.getById(pageOverride) : undefined;

  // A per-page palette override needs both data-palette AND data-theme on
  // the same element for the dark-mode palette CSS rules (which target
  // both attributes together) to match — the outer <html> already carries
  // the app-wide versions of both. A custom (user-picked-colors) override
  // instead applies its derived variables directly as inline style, the
  // same mechanism ThemeEffect uses app-wide (see state/ThemeEffect.tsx).
  const overrideProps: Record<string, string> = {};
  if (overrideIsBuiltIn) {
    overrideProps['data-palette'] = pageOverride!;
    overrideProps['data-theme'] = resolvedTheme;
  }
  const overrideStyle = overrideCustomPalette ? derivePaletteVars(overrideCustomPalette) : undefined;

  return (
    <div className="app-frame">
      <WorldAmbiance />
      <main
        key={settings.reduceMotion ? undefined : location.pathname}
        className={settings.reduceMotion ? undefined : (['/', '/sicherheit', '/alltag', '/entdecken'].includes(location.pathname) ? 'page-transition page-transition--tab' : 'page-transition')}
        style={{
          paddingBottom: settings.tourActive
            ? 'calc(var(--tour-card-h, 220px) + env(safe-area-inset-bottom))'
            : hideNav
              ? 0
              : 'calc(var(--nav-height) + env(safe-area-inset-bottom))',
          ...overrideStyle,
        }}
        {...overrideProps}
      >
        <ErrorBoundary key={`${location.pathname}|${restoreTick}`}>
          <Outlet />
        </ErrorBoundary>
      </main>
      {/*
       * "Lenk mich ab funktioniert nicht auf anderen Seiten"-Auftrag —
       * this used to also require !anyModalOpen. But DistractionOverlay
       * and GroundingOverlay are rendered AS CHILDREN of CompanionDock
       * itself and register themselves via useRegisterModalOpen the
       * moment they open. That flipped anyModalOpen to true, which
       * immediately unmounted CompanionDock (their own parent) right
       * here — destroying the overlay the instant it opened, before a
       * person could ever see it. Dropped that condition: CompanionDock
       * only needs to hide for the hero/tour cases, not for its own
       * child overlays opening.
       */}
      {!hideCompanionDock && !(settings.nurJetztMode && location.pathname === "/") && (
        <div className="no-print">
          <CompanionDock bottomOffset={hideNav ? 16 : 92} />
        </div>
      )}
      <SchmuggelPopup />
      <QuickExit above={!hideNav} />
      <DayGate pathname={location.pathname} />
      {!hideNav && <BottomNav />}
      {settings.tourActive && (
        <AppTourOverlay
          onFinish={() => {
            tourIndexStore.set(0);
            tourExtrasModeStore.set(null);
            updateSettings({ tourActive: false });
            const pending = pendingLetterStore.get();
            navigate(pending ? `/brief/importieren?d=${pending}` : beingsInviteDone.get() ? '/' : '/willkommen/wesen');
          }}
          onPause={() => {
            updateSettings({ tourActive: false });
            navigate(beingsInviteDone.get() ? '/' : '/willkommen/wesen');
          }}
        />
      )}
      <StorageErrorBanner />
      <UndoToast />
      <MailboxSync />
      <CalendarSync />
      <BudgetSync />
      <ReviewMailSync />
      <GentleRemindersSync />
      {showPrintFallback && <IOSPrintFallbackModal onClose={() => setShowPrintFallback(false)} />}

      {appCheckInOpen && (
        <UsageCheckInPrompt
          context="app"
          onContinue={() => setAppCheckInOpen(false)}
          onExit={() => {
            setAppCheckInOpen(false);
            navigate('/');
          }}
        />
      )}

      {aboutOpen && <AboutVonMirAusModal text={ABOUT_VON_MIR_AUS_TEXT} onClose={() => setAboutOpen(false)} />}
    </div>
  );
}
