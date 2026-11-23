import { OFFSET_CHOICES, offsetLabel } from './calendarRepo';

/** Mehrfachauswahl: wann erinnert werden soll (Minuten vorher). Nichts gewählt = keine Erinnerung. */
export function OffsetChips({ value, onChange, lang, testId = 'offset-chips' }: { value: number[]; onChange: (v: number[]) => void; lang: 'de' | 'en'; testId?: string }) {
  const choices = [...new Set([...OFFSET_CHOICES, ...value])].sort((a, b) => a - b);
  return (
    <div className="flex flex-wrap gap-1.5" role="group" data-testid={testId}>
      {choices.map((m) => {
        const on = value.includes(m);
        return (
          <button
            key={m}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== m) : [...value, m])}
            className="rounded-full px-3 min-h-[36px] text-[12.5px] border"
            style={on ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'var(--color-border-strong)', color: 'var(--color-text-muted)' }}
            data-testid={`offset-${m}`}
          >
            {on ? '🔔 ' : ''}{offsetLabel(m, lang)}
          </button>
        );
      })}
    </div>
  );
}
