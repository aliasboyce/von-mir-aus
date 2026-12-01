import { RecurringConfirmationPrompt } from '../mediLog/RecurringConfirmationPrompt';
import { answerRecurring, usePendingRecurring } from '../mediLog/recurringPending';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Play } from 'lucide-react';
import { TopBar } from '../../components/navigation/TopBar';
import { Card } from '../../components/ui/Card';
import { LichtCompanion } from '../../components/companion/LichtCompanion';
import { routinesRepo } from '../routines/routinesRepo';
import { useSettings } from '../../state/SettingsContext';
import { dayOptionsFor, doneOptions, EXTRA_DOORS, markOpened, markWent, toggleManual, wentOptions, type DayOptionId, type DayPhase } from './dayFlowRepo';
import { useDayFlowTexts } from './dayFlowTexts';

interface Option {
  id: DayOptionId;
  emoji: string;
  title: string;
  sub: string;
  to?: string;
}

/**
 * Hub behind "Den Tag beginnen" / "Tag abschließen": a few doors. Back from a door lands here again,
 * and whatever was really done (saved) since the hub was opened shows green.
 */
export function DayFlowPage({ phase }: { phase: DayPhase }) {
  const dx = useDayFlowTexts();
  const navigate = useNavigate();
  const [, bump] = useState(0);
  const [routinesOpen, setRoutinesOpen] = useState(false);
  useEffect(() => {
    markOpened(phase);
    bump((n) => n + 1);
  }, [phase]);
  const pendingMeds = usePendingRecurring();
  const done = doneOptions(phase);
  const went = wentOptions(phase);
  const routines = routinesRepo.getAll().sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const start = phase === 'start';

  const { settings, updateSettings } = useSettings();
  const en = settings.language === 'en';
  const extra: Record<string, Option> = {};
  Object.entries(EXTRA_DOORS).forEach(([id, d]) => {
    extra[id] = { id, emoji: d.emoji, title: en ? d.en[0] : d.de[0], sub: en ? d.en[1] : d.de[1], to: d.to };
  });
  (settings.dayCustomDoors ?? []).forEach((d) => {
    extra[`custom:${d.id}`] = { id: `custom:${d.id}`, emoji: d.emoji || '⭐', title: d.title, sub: d.to ? (en ? 'Opens a page' : 'Öffnet eine Seite') : (en ? 'Your own door' : 'Deine eigene Tür'), to: d.to || undefined };
  });
  const defs: Record<string, Option> = {
    ...extra,
    skill: { id: 'skill', emoji: '✨', title: dx.skill, sub: dx.skillSub, to: '/entdecken/ressourcen/skills' },
    medi: { id: 'medi', emoji: '💊', title: dx.medi, sub: dx.mediSub, to: '/entdecken/medi-log' },
    diary: start
      ? { id: 'diary', emoji: '📓', title: dx.diaryStart, sub: dx.diaryStartSub, to: '/sicherheit/tagebuch?template=builtin-tag-ausrichten' }
      : { id: 'diary', emoji: '📓', title: dx.diaryEnd, sub: dx.diaryEndSub, to: '/sicherheit/tagebuch?template=builtin-abendlicher-rueckblick' },
    routine: { id: 'routine', emoji: '🔁', title: dx.routine, sub: dx.routineSub },
    park: { id: 'park', emoji: '📦', title: dx.park, sub: dx.parkSub, to: '/parkbox' },
    letgo: { id: 'letgo', emoji: '🍃', title: dx.letgo, sub: dx.letgoSub, to: '/entdecken/loslassen' },
  };
  // the person decides in the settings which doors appear here
  const options: Option[] = dayOptionsFor(settings, phase).map((id) => defs[id]).filter(Boolean);
  const doneCount = options.filter((o) => done.has(o.id)).length;
  const allDone = options.length > 0 && doneCount === options.length;

  function open(o: Option) {
    markWent(phase, o.id);
    if (o.id === 'routine') {
      if (routines.length === 0) navigate('/entdecken/garten');
      else setRoutinesOpen((v) => !v);
      return;
    }
    if (o.to) navigate(o.to);
  }

  return (
    <div className="animate-in" data-testid={`day-flow-${phase}`}>
      <TopBar />
      <div className="px-5 pb-8">
        <h1 className="text-[24px] mb-1">{start ? dx.startTitle : dx.endTitle}</h1>
        <p className="text-[14px] text-[var(--color-text-muted)] mb-5">{start ? dx.startSub : dx.endSub}</p>
        {/* the time can be set right here – the same value as in the settings */}
        <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-3 mb-4 flex flex-col gap-2" data-testid="day-flow-time">
          <label className="flex items-center justify-between gap-3 text-[14px] text-[var(--color-text)]">
            <span>{start ? (en ? 'Invite me to start the day from' : 'Zum Tagesbeginn einladen ab') : (en ? 'Invite me to close the day from' : 'Zum Tagesabschluss einladen ab')}</span>
            <input
              type="time"
              className="input"
              style={{ width: 118 }}
              value={start ? settings.dayStartTime ?? '05:00' : settings.dayEndTime ?? '19:00'}
              disabled={(start ? settings.dayStartEnabled : settings.dayEndEnabled) === false}
              onChange={(e) => e.target.value && updateSettings(start ? { dayStartTime: e.target.value } : { dayEndTime: e.target.value })}
              data-testid="day-flow-time-input"
            />
          </label>
          <label className="flex items-center gap-2.5 text-[13px] text-[var(--color-text-muted)]">
            <input
              type="checkbox"
              className="w-5 h-5"
              checked={(start ? settings.dayStartEnabled : settings.dayEndEnabled) !== false}
              onChange={(e) => updateSettings(start ? { dayStartEnabled: e.target.checked } : { dayEndEnabled: e.target.checked })}
              data-testid="day-flow-time-on"
            />
            {en ? 'Show this invitation at all' : 'Diese Einladung überhaupt anzeigen'}
          </label>
        </div>
        {pendingMeds.length > 0 && <div data-testid="day-flow-meds"><RecurringConfirmationPrompt pending={pendingMeds} onAnswer={answerRecurring} /></div>}
        {doneCount > 0 && (
          <div className="flex items-center gap-3 rounded-[var(--radius-lg)] p-3" style={{ background: 'var(--color-primary-soft)' }} data-testid="day-flow-note">
            <LichtCompanion size="small" joyBurst={allDone ? 'dance' : 'hop'} />
            <p className="text-[13.5px] text-[var(--color-text)] leading-snug">{allDone ? dx.allDone : dx.someDone}</p>
          </div>
        )}
        {!start && !options.some((o) => o.id === 'tageskarte') && (
          <Link to="/sammelalbum/tageskarte" className="flex items-center gap-3 rounded-[var(--radius-lg)] p-3 mt-3 border border-dashed border-[var(--color-border-strong)]" data-testid="day-card-offer">
            <span className="text-[26px]" aria-hidden="true">🃏</span>
            <span className="min-w-0">
              <span className="block text-[14.5px] text-[var(--color-text)] leading-snug">{settings.language === 'en' ? 'Make a day card?' : 'Tageskarte machen?'}</span>
              <span className="block text-[12.5px] text-[var(--color-text-muted)]">{settings.language === 'en' ? 'Your day as a collection card – only if you like.' : 'Dein Tag als Sammelkarte – nur wenn du magst.'}</span>
            </span>
          </Link>
        )}
        <div className="flex flex-col gap-3 mt-3">
          {options.map((o) => {
            const isDone = done.has(o.id);
            return (
              <div key={o.id}>
                <Card
                  padding="md"
                  className="flex items-center gap-3"
                  style={isDone ? { background: 'color-mix(in srgb, #6fbf73 18%, var(--color-surface))', borderColor: '#6fbf73' } : undefined}
                  data-testid={`day-opt-${o.id}`}
                  data-done={isDone ? 'true' : 'false'}
                >
                  <button type="button" onClick={() => open(o)} className="flex-1 flex items-center gap-3 text-left min-w-0">
                    <span className="text-[26px] flex-shrink-0" aria-hidden="true">{o.emoji}</span>
                    <span className="min-w-0">
                      <span className="block text-[15.5px] text-[var(--color-text)] leading-snug">{o.title}</span>
                      <span className="block text-[12.5px] text-[var(--color-text-muted)]" data-hint>{o.sub}</span>
                    </span>
                    {o.id === 'routine' && routines.length > 0 && <ChevronDown size={16} className="ml-auto flex-shrink-0 text-[var(--color-text-muted)]" />}
                  </button>
                  {!isDone && !went.has(o.id) ? (
                    <button
                      type="button"
                      onClick={() => open(o)}
                      aria-label={dx.play}
                      className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
                      style={{ background: 'var(--color-primary)', color: 'var(--color-on-primary, #fff)' }}
                      data-testid={`day-play-${o.id}`}
                    >
                      <Play size={17} fill="currentColor" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        toggleManual(phase, o.id);
                        bump((n) => n + 1);
                      }}
                      aria-label={isDone ? dx.untick : dx.tick}
                      aria-pressed={isDone}
                      className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 border"
                      style={isDone ? { background: '#6fbf73', borderColor: '#6fbf73', color: '#fff' } : { borderColor: '#6fbf73', color: '#6fbf73' }}
                      data-testid={`day-tick-${o.id}`}
                    >
                      <Check size={18} />
                    </button>
                  )}
                </Card>
                {o.id === 'routine' && routinesOpen && (
                  <div className="flex flex-col gap-2 mt-2 pl-4 animate-in">
                    {routines.map((r) => (
                      <button key={r.id} type="button" onClick={() => navigate(`/entdecken/routinen/${r.id}/start`)} className="text-left rounded-[var(--radius-lg)] px-4 py-3 text-[14.5px] text-[var(--color-text)] bg-[var(--color-surface-muted)]" data-testid={`day-routine-${r.id}`}>
                        {r.emoji} {r.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button type="button" onClick={() => navigate('/')} className="mt-6 block mx-auto text-[13.5px] text-[var(--color-primary)] underline underline-offset-2 hit44" data-testid="day-flow-home">
          {dx.toHome}
        </button>
      </div>
    </div>
  );
}
