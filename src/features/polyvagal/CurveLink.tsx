import { Link } from 'react-router-dom';
import { LineChart } from 'lucide-react';
import { useSettings } from '../../state/SettingsContext';

/**
 * Kleiner, leiser Knopf nach einem Check-in: „Meine Kurve ansehen“. Nur ein Angebot – nichts muss.
 * Führt zur Tageskurve-Seite (oben die Kurve, darunter die genauen Werte mit Notizen).
 */
export function CurveLink({ className = '' }: { className?: string }) {
  const { settings } = useSettings();
  const en = settings.language === 'en';
  return (
    <Link
      to="/entdecken/tageskurve"
      className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-full text-[13.5px] text-[var(--color-primary)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] ${className}`}
      data-testid="curve-link-after-checkin"
    >
      <LineChart size={15} aria-hidden="true" />
      {en ? 'See my curve' : 'Meine Kurve ansehen'}
    </Link>
  );
}
