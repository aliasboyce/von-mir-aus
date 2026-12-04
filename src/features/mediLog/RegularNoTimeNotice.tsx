import { useNavigate } from 'react-router-dom';
import { Pill } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useSettings } from '../../state/SettingsContext';
import { dismissRegularWithoutTime } from './regularWithoutTime';
import type { SavedMedication } from '../../data/types';

/** Sanfter Hinweis: Als „Regelmedikation“ gespeichert, aber ohne Uhrzeit kann die App nicht daran erinnern. */
export function RegularNoTimeNotice({ meds }: { meds: SavedMedication[] }) {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const isEn = settings.language === 'en';
  const m = meds[0];
  if (!m) return null;
  return (
    <Card padding="md" className="animate-in" data-testid="regular-no-time">
      <div className="flex items-start gap-2.5">
        <Pill size={18} className="text-[var(--color-primary)] mt-0.5 shrink-0" />
        <p className="text-[13.5px] text-[var(--color-text)] leading-relaxed">
          {isEn
            ? `“${m.name}” is saved as regular medication, but has no time yet – so I can't ask you about it. Would you like to set a time?`
            : `„${m.name}“ ist als Regelmedikation gespeichert, hat aber noch keine Uhrzeit – deshalb kann ich dich nicht danach fragen. Magst du eine Uhrzeit festlegen?`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <Button size="sm" onClick={() => navigate(`/entdecken/medi-log?regelmed=${encodeURIComponent(m.id)}`)} data-testid="regular-no-time-set">{isEn ? 'Set a time' : 'Uhrzeit festlegen'}</Button>
        <Button size="sm" variant="ghost" onClick={() => dismissRegularWithoutTime(m.id)} data-testid="regular-no-time-skip">{isEn ? 'Not for this one' : 'Bei dieser nicht'}</Button>
      </div>
    </Card>
  );
}
