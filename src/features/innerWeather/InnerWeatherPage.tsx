import { useMemo, useState, useEffect, useRef } from 'react';
import { PageStar } from '../../components/ui/PageStar';
import { bandForValue } from '../polyvagal/arousalBands';
import { HelpButton } from '../../components/navigation/HelpButton';
import { useNavigate, Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { InlineCompanionNote } from '../../components/companion/InlineCompanionNote';
import { useT } from '../../i18n';
import { useCompanionSay } from '../../state/CompanionSpeechContext';
import { pickLine } from '../../components/companion/companionRegistry';
import { weatherRepo } from './weatherRepo';
import { WEATHER_META, NEED_META, NEED_ORDER } from './weatherMeta';
import { polyvagalRepo, todaysCheckIns, setCheckInNote } from '../polyvagal/polyvagalRepo';
import { CheckInNote } from '../polyvagal/CheckInNote';
import { NervousSystemLadderSlider } from '../polyvagal/NervousSystemLadderSlider';
import { ArousalModelExplainer } from '../polyvagal/ArousalModelExplainer';
import { tensionRepo } from '../polyvagal/tensionRepo';
import { MiniCurve } from '../polyvagal/MiniCurve';
import { WeatherWheel } from './WeatherWheel';
import { CheckInFollowUp } from './CheckInFollowUp';
import { CurveLink } from '../polyvagal/CurveLink';
import { HintCard } from '../../components/hints/HintCard';
import { WeatherAnimation } from './WeatherAnimation';
import { useSettings } from '../../state/SettingsContext';
import { createId } from '../../services/storage/repository';
import type { NeedDirection, WeatherCondition, PolyvagalZone, ZugangSurvivalState } from '../../data/types';
import { saveInnerWeatherDraft, loadRecentInnerWeatherDraft, clearInnerWeatherDraft } from './innerWeatherDraft';

type Step = 'select' | 'reflect' | 'zone' | 'tension' | 'need' | 'go' | 'path' | 'done';

/** A soft, non-diagnostic reflection line per condition, connecting the
 * weather metaphor the person just picked to what it might mean for their
 * nervous system right now — this is the actual content of the new,
 * separate "Wo bist du gerade?" step, distinct from the initial weather
 * pick itself. */
function reflectionFor(t: ReturnType<typeof useT>, condition: WeatherCondition): string {
  const map: Record<WeatherCondition, string> = {
    klar: t.weather.reflect.klar,
    sonnig: t.weather.reflect.sonnig,
    bewoelkt: t.weather.reflect.bewoelkt,
    windig: t.weather.reflect.windig,
    regnerisch: t.weather.reflect.regnerisch,
    gewitter: t.weather.reflect.gewitter,
    nebel: t.weather.reflect.nebel,
    sonne_wolken: t.weather.reflect.sonne_wolken,
    sonne_wind: t.weather.reflect.sonne_wind,
    sonnenschauer: t.weather.reflect.sonnenschauer,
    schwuel: t.weather.reflect.schwuel,
    aufklaren: t.weather.reflect.aufklaren,
    brise: t.weather.reflect.brise,
    sturm: t.weather.reflect.sturm,
    schnee: t.weather.reflect.schnee,
    hagel: t.weather.reflect.hagel,
    tornado: t.weather.reflect.tornado,
    hurrikan: t.weather.reflect.hurrikan,
    hitze: t.weather.reflect.hitze,
    frost: t.weather.reflect.frost,
  };
  return map[condition];
}

export function InnerWeatherPage() {
  const t = useT();
  const say = useCompanionSay();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const en = settings.language === 'en';
  const [recentDraft] = useState(() => loadRecentInnerWeatherDraft());
  const [step, setStep] = useState<Step>(recentDraft?.step ?? 'select');
  const [condition, setCondition] = useState<WeatherCondition | null>(recentDraft?.condition ?? null);
  const [need, setNeed] = useState<NeedDirection | null>(recentDraft?.need ?? null);
  const [checkInId, setCheckInId] = useState<string | null>(recentDraft?.checkInId ?? null);
  const [tensionValue, setTensionValue] = useState(recentDraft?.tensionValue ?? 50);
  const [justPickedState, setJustPickedState] = useState<PolyvagalZone | ZugangSurvivalState | null>(null);
  // Persist on every relevant change so navigating away mid-flow (e.g.
  // via "Mehr zu den drei Zuständen") and back doesn't lose progress —
  // the concrete bug this addresses. Cleared once the flow genuinely
  // finishes ('done'), so a completed check-in never gets mistaken for
  // an in-progress one later.
  useEffect(() => {
    if (step === 'done') {
      clearInnerWeatherDraft();
    } else if (step !== 'select' || condition || need) {
      saveInnerWeatherDraft({ step, condition, need, checkInId, tensionValue });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, condition, need, checkInId, tensionValue]);
  // Recomputed fresh whenever the reflect step is entered, so it
  // includes the check-in that was just saved a moment before landing
  // here — not a stale snapshot from before this weather pick.
  const todaysPolyvagalCheckIns = useMemo(() => todaysCheckIns(), [step]);

  // The order this whole flow now follows end to end — see Schritt 1-4
  // in the brief: Wetter → Wo bist du gerade? → Spannung → Bedürfnisse.
  // Kept as one linear array so the back button and "weiter" always
  // agree on what's next/previous, rather than hand-writing the
  // adjacency in two separate places that could drift out of sync.
  const STEP_ORDER: Step[] = ['select', 'reflect', 'zone', 'need', 'path', 'done'];

  function goBack() {
    if (step === 'go' || step === 'path') {
      setStep('need');
      return;
    }
    // ohne Wetter (übersprungen) führt „zurück“ zur Wetterauswahl
    if (step === 'zone' && !condition) {
      setStep('select');
      return;
    }
    const idx = STEP_ORDER.indexOf(step);
    if (idx > 0) setStep(STEP_ORDER[idx - 1]);
  }

  // wer die Auswahl innerhalb von 90 Sekunden ändert, ändert den Wert – es entsteht kein zweiter Eintrag
  const lastSaved = useRef<{ pv: string; tension: string; at: number } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteFor, setNoteFor] = useState<string | null>(null);

  function changeNote(v: string) {
    setNoteDraft(v);
    if (noteFor) setCheckInNote(noteFor, v);
  }

  function chooseZone(zone: PolyvagalZone, survivalState?: ZugangSurvivalState) {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const prev = lastSaved.current;
    if (prev && nowMs - prev.at < 90_000 && polyvagalRepo.getById(prev.pv)) {
      const old = polyvagalRepo.getById(prev.pv)!;
      polyvagalRepo.save({ ...old, zone, survivalState, tensionValue });
      const tr = tensionRepo.getById(prev.tension);
      if (tr) tensionRepo.save({ ...tr, value: tensionValue, survivalState });
      lastSaved.current = { ...prev, at: nowMs };
    } else {
      const pvId = createId('pv');
      const tId = createId('tension');
      polyvagalRepo.save({ id: pvId, createdAt: nowIso, zone, survivalState, tensionValue });
      tensionRepo.save({ id: tId, createdAt: nowIso, value: tensionValue, survivalState });
      lastSaved.current = { pv: pvId, tension: tId, at: nowMs };
      setNoteFor(pvId);
      setNoteDraft('');
    }
    // "Nicht sofort weiterspringen"-Auftrag — this used to auto-advance
    // to the 'need' step 450ms after tapping an F-tag, with no way to
    // stay and look around. Now it only marks the pick (for the visible
    // selected/highlighted state) — moving on is a deliberate "Weiter"
    // tap below, matching how Zugang's equivalent step already works.
    setJustPickedState(survivalState ?? zone);
  }

  function advanceFromZone() {
    setStep('need');
    setJustPickedState(null);
    say(pickLine({ page: '/inneres-wetter', trigger: 'checkin_zu_beduerfnis' }));
  }

  function chooseCondition(c: WeatherCondition) {
    setCondition(c);
    const id = createId('weather');
    setCheckInId(id);
    weatherRepo.save({
      id,
      createdAt: new Date().toISOString(),
      condition: c,
    });
    // No longer auto-derives a polyvagal zone from the weather pick
    // (WEATHER_TO_ZONE in weatherMeta.ts is now unused, kept only for
    // reference) — the new flow asks "Wo bist du gerade?" as its own
    // explicit step right after this one, and mixing an inferred zone
    // with a person's own stated one would be exactly the blending the
    // brief asked to stop.
    setStep('reflect');
  }

  function chooseNeed(n: NeedDirection) {
    setNeed(n);
    if (checkInId && condition) {
      weatherRepo.save({
        id: checkInId,
        createdAt: new Date().toISOString(),
        condition,
        need: n,
      });
    }
    say(pickLine({ page: '/inneres-wetter', trigger: 'speichern' }), { joy: true });
    // "Nach dem Check-in soll nach Auswahl des Beduerfnisses an die passenden
    // Ressourcen weitergeleitet werden (im Toleranzfenster); im Warnbereich
    // erst die Frage: erst Skills anwenden oder trotzdem gleich zu den
    // Ressourcen?" — warning = Fruehwarnbereich and above (60%+) or the
    // Hypoarousal range (under 15%).
    if (tensionValue >= 60 || tensionValue < 15) {
      setStep('path');
    } else {
      // saved either way – first a calm question: go straight on, or back to the start page?
      setStep('go');
    }
  }

  function leaveToSkills() {
    clearInnerWeatherDraft();
    navigate(`/entdecken/ressourcen/skills?zone=${bandForValue(tensionValue).id}&v=${Math.round(tensionValue)}`);
  }

  function leaveToResources() {
    clearInnerWeatherDraft();
    navigate(`/entdecken/ressourcen${need ? `?need=${need}` : ''}`);
  }

  function skipToDone() {
    setStep('done');
    say(pickLine({ page: '/inneres-wetter', trigger: 'speichern' }));
  }

  return (
    <div className="min-h-screen flex flex-col px-5 pt-6 pb-10">
      <div className="flex items-center justify-between mb-6">
        {step !== 'select' ? (
          <button
            onClick={goBack}
            aria-label={t.common.back}
            className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center hover:bg-[var(--color-surface-muted)]"
          >
            <ChevronLeft size={22} />
          </button>
        ) : (
          <button
            onClick={() => navigate('/')}
            aria-label={t.common.close}
            className="w-11 h-11 -ml-2 rounded-full flex items-center justify-center hover:bg-[var(--color-surface-muted)]"
          >
            <ChevronLeft size={22} />
          </button>
        )}
        {step !== 'done' && (
          <div className="flex items-center gap-1">
            <PageStar />
            <HelpButton helpKey="checkin" />
            <button
              onClick={() => (step === 'select' ? setStep('zone') : navigate('/'))}
              className="text-[14px] text-[var(--color-text-faint)] min-h-[44px] px-1"
              data-testid="checkin-skip"
            >
              {step === 'select' ? (en ? 'Skip weather' : 'Wetter überspringen') : t.common.skip}
            </button>
          </div>
        )}
      </div>

      {step === 'select' && (
        <div className="animate-in flex-1">
          <h1 className="text-[24px] mb-1 text-center">{t.weather.title}</h1>
          <p className="text-[14px] text-[var(--color-text-muted)] mb-6 text-center">{t.weather.subtitle}</p>
          <WeatherWheel onSelect={chooseCondition} />
          <button type="button" onClick={() => setStep('zone')} className="block mx-auto mt-4 min-h-[44px] px-4 text-[14px] text-[var(--color-primary)]" data-testid="checkin-skip-weather">
            {en ? 'Skip the weather – straight to the curve →' : 'Wetter überspringen – weiter zur Kurve →'}
          </button>
        </div>
      )}

      {step === 'reflect' && condition && (
        <div className="animate-in flex-1">
          <div className="relative flex flex-col items-center mb-6 pt-2 pb-1">
            {!settings.reduceMotion && <WeatherAnimation condition={condition} />}
            <div
              className="w-20 h-20 rounded-full flex items-center justify-center bg-[var(--color-primary-soft)] text-[32px] mb-3"
              aria-hidden="true"
            >
              {WEATHER_META[condition].emoji}
            </div>
            <h1 className="text-[22px] text-center">{t.weather.reflectTitle}</h1>
          </div>

          <div className="flex items-start gap-3 mb-6">
            <InlineCompanionNote />
            <p className="text-[14px] text-[var(--color-text)] leading-relaxed flex-1">
              {reflectionFor(t, condition)}
            </p>
          </div>

          <button
            onClick={() => navigate('/entdecken/tageskurve?bereich=muster')}
            className="w-full text-left rounded-[var(--radius-lg)] border border-[var(--color-border)] px-4 py-3 mb-6"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[13px] text-[var(--color-text-muted)]">{t.weather.seeDevelopment}</span>
              <ChevronLeft size={15} className="rotate-180 flex-shrink-0 text-[var(--color-text-faint)]" />
            </div>
            {todaysPolyvagalCheckIns.length > 0 ? (
              <div className="flex items-center gap-2 mt-1.5">
                <MiniCurve points={todaysPolyvagalCheckIns} width={140} height={36} />
                <span className="text-[11px] text-[var(--color-text-faint)]">
                  {t.weather.todaysCheckInsCount.replace('{n}', String(todaysPolyvagalCheckIns.length))}
                </span>
              </div>
            ) : (
              <p className="text-[12px] text-[var(--color-text-faint)] mt-1">{t.weather.firstCheckInOfDay}</p>
            )}
          </button>

          <Button fullWidth onClick={() => setStep('zone')}>
            {t.companion.pickerContinue}
          </Button>
        </div>
      )}

      {step === 'zone' && (
        <div className="animate-in flex-1">
          <div className="flex flex-col items-center mb-4">
            <h1 className="text-[20px] text-center">{t.polyvagal.quickPrompt}</h1>
            <p data-hint className="text-[14px] text-[var(--color-text-muted)] text-center mt-1 max-w-[280px]">
              {t.home.zoneStepHint}
            </p>
          </div>

          <ArousalModelExplainer />
          <NervousSystemLadderSlider
            onSelect={(zone, state) => chooseZone(zone, state)}
            onNone={(zone) => chooseZone(zone, undefined)}
            noneSelected={justPickedState === 'ventral' || justPickedState === 'sympathetic' || justPickedState === 'dorsal'}
            selectedState={justPickedState && justPickedState !== 'ventral' && justPickedState !== 'sympathetic' && justPickedState !== 'dorsal' ? (justPickedState as ZugangSurvivalState) : null}
            value={tensionValue}
            onValueChange={setTensionValue}
          />
          {justPickedState && <CheckInNote key={noteFor ?? 'n'} value={noteDraft} onChange={changeNote} />}
          {justPickedState && (
            <button
              onClick={advanceFromZone}
              className="w-full text-center text-[15px] mt-4 py-3 rounded-full animate-in"
              style={{ background: 'var(--color-primary)', color: 'var(--color-surface)' }}
            >
              {t.common.next} →
            </button>
          )}
          <Link to="/entdecken/tageskurve" className="block text-[13px] text-[var(--color-primary)] text-center mt-4 hit44">
            {t.home.zoneMoreDetail}
          </Link>
        </div>
      )}

      {step === 'need' && (
        <div className="animate-in flex-1">
          <div className="flex flex-col items-center mb-6">
            <div
              className="w-24 h-24 rounded-full flex items-center justify-center bg-[var(--color-primary)] text-[var(--color-surface)] text-[36px] mb-3"
              aria-hidden="true"
            >
              {condition ? WEATHER_META[condition].emoji : '🧭'}
            </div>
            <h1 className="text-[22px] text-center">{t.weather.needTitle}</h1>
            <p className="text-[14px] text-[var(--color-text-muted)] text-center mt-1 max-w-[280px]">
              {t.weather.needSubtitle}
            </p>
          </div>
          <div className="flex flex-col gap-3">
            {NEED_ORDER.map((n) => (
              <Card
                key={n}
                interactive
                onClick={() => chooseNeed(n)}
                className="flex items-center gap-4"
              >
                <span className="text-[24px]" aria-hidden="true">
                  {NEED_META[n].icon}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[16px] text-[var(--color-text)]">{NEED_META[n].label(t)}</p>
                  <p className="text-[13px] text-[var(--color-text-muted)]">{NEED_META[n].hint(t)}</p>
                </div>
              </Card>
            ))}
          </div>
          <button
            onClick={skipToDone}
            className="w-full text-center text-[14px] text-[var(--color-text-faint)] mt-2 py-2"
          >
            {t.common.skip}
          </button>
        </div>
      )}

      {step === 'go' && (
        <div className="animate-in flex-1 flex flex-col items-center justify-center text-center gap-5 py-10" data-testid="checkin-go">
          <span className="text-[44px]" aria-hidden="true">
            {need ? NEED_META[need].icon : '🧭'}
          </span>
          <div>
            <h1 className="text-[22px] mb-2">{en ? 'Saved. How do you want to go on?' : 'Gespeichert. Wie möchtest du weitermachen?'}</h1>
            <p className="text-[14px] text-[var(--color-text-muted)] max-w-[300px]">
              {en ? 'Your check-in is kept either way. You decide.' : 'Dein Check-in ist so oder so gespeichert. Du entscheidest.'}
            </p>
          </div>
          <div className="w-full flex flex-col gap-3 mt-2">
            <Button fullWidth onClick={leaveToResources} data-testid="checkin-go-resources">
              {en ? 'Straight to matching resources' : 'Direkt zu passenden Ressourcen'}
            </Button>
            <Button fullWidth variant="secondary" onClick={() => { clearInnerWeatherDraft(); navigate('/'); }} data-testid="checkin-go-home">
              {en ? 'Back to the start page' : 'Zurück zur Startseite'}
            </Button>
          </div>
        </div>
      )}

      {step === 'path' && (
        <div className="animate-in flex-1 flex flex-col items-center justify-center text-center gap-5 py-10">
          <span className="text-[44px]" aria-hidden="true">
            {need ? NEED_META[need].icon : '🧭'}
          </span>
          <div>
            <h1 className="text-[22px] mb-2">{t.weather.pathTitle}</h1>
            <p className="text-[14px] text-[var(--color-text-muted)] max-w-[300px]">{t.weather.pathText}</p>
          </div>
          <div className="w-full flex flex-col gap-3 mt-2">
            <Button fullWidth onClick={leaveToSkills}>
              {t.weather.pathSkills}
            </Button>
            <Button fullWidth variant="secondary" onClick={leaveToResources}>
              {t.weather.pathResources}
            </Button>
            <Button fullWidth variant="secondary" onClick={() => { clearInnerWeatherDraft(); navigate('/'); }} data-testid="checkin-path-home">
              {en ? 'Back to the start page' : 'Zurück zur Startseite'}
            </Button>
            <Button fullWidth variant="ghost" onClick={() => setStep('done')}>
              {t.weather.pathLater}
            </Button>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="animate-in flex-1 flex flex-col items-center justify-center text-center gap-6 py-10">
          <span className="text-[56px]" aria-hidden="true">
            {condition ? WEATHER_META[condition].emoji : '🧭'}
          </span>
          <div>
            <h1 className="text-[22px] mb-2">{t.weather.doneTitle}</h1>
            <p className="text-[14px] text-[var(--color-text-muted)] text-center">
              {t.weather.doneSubtitle}
            </p>
          </div>
          {need && (
            <div className="text-[14px] text-[var(--color-primary)] bg-[var(--color-primary-soft)] rounded-full px-4 py-2">
              {NEED_META[need].icon} {NEED_META[need].label(t)}
            </div>
          )}
          <CurveLink />
          <CheckInFollowUp />
          <HintCard hintId="after-checkin" delayMs={2500} />
          <div className="w-full flex flex-col gap-3 mt-4">
            <Button
              fullWidth
              onClick={() => navigate(need ? `/entdecken/beduerfnis-kompass?need=${need}` : '/entdecken/ressourcen')}
            >
              {t.weather.exploreBridges}
            </Button>
            <Button fullWidth variant="ghost" onClick={() => navigate('/')}>
              {t.weather.backHome}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
