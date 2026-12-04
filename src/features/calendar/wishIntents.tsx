import { WISH_INTENT_META, intentLabel } from './wishIntentMeta';
import { inkOn, readableInk } from '../../services/contrast';
import { WISH_INTENT_ORDER, wishIntentsOf, type Wish, type WishIntent } from './calendarRepo';

export { WISH_INTENT_META, intentLabel };

/** Die gewählten Einordnungen eines Eintrags als deutlich lesbare Plaketten (in der Reihenfolge der Wichtigkeit). */
export function IntentBadges({ wish, lang, size = 12 }: { wish: Pick<Wish, 'intent' | 'intents'>; lang: 'de' | 'en'; size?: number }) {
  const list = wishIntentsOf(wish);
  if (list.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1.5" data-testid="wish-badges">
      {list.map((k) => (
        <span key={k} className="rounded-full px-2.5 py-0.5 font-medium" style={{ fontSize: size, background: WISH_INTENT_META[k].bg, color: WISH_INTENT_META[k].color, border: `1.5px solid ${WISH_INTENT_META[k].color}` }}>
          {intentLabel(k, lang)}
        </span>
      ))}
    </span>
  );
}

/** Mehrfachauswahl der sechs Einordnungen. */
export function IntentPicker({ value, onChange, lang, size = 12.5 }: { value: WishIntent[]; onChange: (v: WishIntent[]) => void; lang: 'de' | 'en'; size?: number }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" data-testid="intent-picker">
      {WISH_INTENT_ORDER.map((k) => {
        const on = value.includes(k);
        const m = WISH_INTENT_META[k];
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== k) : WISH_INTENT_ORDER.filter((x) => x === k || value.includes(x)))}
            className="rounded-full px-3 min-h-[34px] border-2"
            style={{ fontSize: size, borderColor: m.color, color: on ? inkOn(m.color) : readableInk(m.color), background: on ? m.color : 'transparent', borderStyle: on ? 'solid' : 'dashed' }}
            data-testid={`intent-${k}`}
          >
            {on ? '✓ ' : ''}{m[lang]}
          </button>
        );
      })}
    </div>
  );
}
