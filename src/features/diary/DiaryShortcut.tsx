import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useSettings } from '../../state/SettingsContext';

/** Das Tagebuch gleich oben – in Alltag und Entdecken, nicht erst in einer Gruppe weiter unten. */
export function DiaryShortcut({ className = '' }: { className?: string }) {
  const en = useSettings().settings.language === 'en';
  return (
    <Link
      to="/sicherheit/tagebuch"
      data-testid="diary-shortcut"
      className={`flex items-center gap-3 rounded-[var(--radius-lg)] px-4 py-3.5 text-[var(--color-text)] ${className}`}
      style={{ background: 'var(--color-primary-soft)', border: '1px solid var(--color-border)' }}
    >
      <span className="text-[26px] leading-none" aria-hidden>📔</span>
      <span className="flex-1 min-w-0">
        <span className="block text-[16px] font-medium">{en ? 'Diary' : 'Tagebuch'}</span>
        <span className="block text-[13px] text-[var(--color-text-muted)] leading-snug">{en ? 'Write down how things are – free or with a template' : 'Aufschreiben, wie es gerade ist – frei oder mit Vorlage'}</span>
      </span>
      <ChevronRight size={18} className="text-[var(--color-text-faint)] shrink-0" />
    </Link>
  );
}
