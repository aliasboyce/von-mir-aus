import { useMemo } from 'react';
import { readableInk } from '../../services/contrast';
import { useNavigate } from 'react-router-dom';
import { LichtCompanion } from '../../components/companion/LichtCompanion';
import { animalAsBeing, getAnyLichtwesen } from '../../components/companion/customLichtwesen';
import { LICHTWESEN } from '../../components/companion/lichtwesen';
import { ANIMALS } from '../../components/companion/animals/animalRegistry';
import { Button } from '../../components/ui/Button';
import { useSettings } from '../../state/SettingsContext';
import { createKeyValueStore } from '../../services/storage/keyValueStore';

/** Wurde der Wesen-Hinweis zum Abschluss der ersten Einrichtung schon gezeigt? (nur einmal, nie wieder aufdrängen) */
export const beingsInviteDone = createKeyValueStore<boolean>('beings-invite-done', false);

/**
 * Letzter Schritt der ersten Einrichtung: einmal zeigen, dass es noch viele Wesen und Tiere gibt und dass
 * man das jederzeit in den Einstellungen ändern kann — mit einem Knopf, der direkt dorthin führt.
 */
export function BeingsInvitePage() {
  const { settings } = useSettings();
  const navigate = useNavigate();
  const en = settings.language === 'en';
  const current = getAnyLichtwesen(settings.selectedBrainId);

  const beings = useMemo(() => {
    const lights = LICHTWESEN.filter((b) => b.id !== current.id).slice(0, 3);
    const animals = ANIMALS.slice(0, 9)
      .map((a) => animalAsBeing(a.id, undefined, { grown: true }))
      .filter((b): b is NonNullable<typeof b> => !!b && b.id !== current.id)
      .slice(0, 6);
    return [...lights, ...animals];
  }, [current.id]);

  function leave(to: string) {
    beingsInviteDone.set(true);
    navigate(to, { replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col px-6 pt-10 pb-10 animate-in" data-testid="beings-invite">
      <div className="flex flex-col items-center text-center gap-2 mb-5">
        <LichtCompanion size="small" />
        <h1 className="text-[22px] leading-tight">{en ? 'There are more companions' : 'Es gibt noch mehr Begleiter'}</h1>
        <p className="text-[13.5px] text-[var(--color-text-muted)] leading-relaxed max-w-[330px]">
          {en
            ? 'Besides light beings there are animals – they move in as babies and grow up with you. You can swap, rename and adjust your companion any time in the settings. Nothing is lost when you change.'
            : 'Neben den Lichtwesen gibt es Tiere – sie ziehen als Baby ein und wachsen mit dir. Du kannst deinen Begleiter jederzeit in den Einstellungen wechseln, umbenennen und anpassen. Beim Wechseln geht nichts verloren.'}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-x-2 gap-y-3 mb-6 justify-items-center" data-testid="beings-invite-grid">
        {beings.map((b) => (
          <div key={b.id} className="flex flex-col items-center" style={{ minHeight: 84 }}>
            <div style={{ transform: `scale(${b.animal ? 0.78 : 0.9})`, transformOrigin: 'top center' }}>
              <LichtCompanion size="small" beingOverride={b} />
            </div>
            <span className="text-[11px] -mt-1" style={{ color: readableInk(b.color), fontFamily: 'var(--font-companion)' }}>{b.name}</span>
          </div>
        ))}
      </div>

      <div className="mt-auto flex flex-col gap-2">
        <Button fullWidth onClick={() => leave('/einstellungen?bereich=wesen#wesen-auswahl')} data-testid="beings-invite-open">
          {en ? 'Show me the companions' : 'Wesen und Tiere ansehen'}
        </Button>
        <button type="button" onClick={() => leave('/')} className="text-[13px] text-[var(--color-text-faint)] underline underline-offset-2 py-2" data-testid="beings-invite-later">
          {en ? 'Later – I stay with mine (find it in Settings → Companion)' : 'Später – ich bleibe erstmal bei meinem (zu finden unter Einstellungen → Wesen)'}
        </button>
      </div>
    </div>
  );
}
