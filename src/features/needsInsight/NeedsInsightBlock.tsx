import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { useSettings } from '../../state/SettingsContext';
import { useT } from '../../i18n';
import { NEED_META, WEATHER_META } from '../innerWeather/weatherMeta';
import { zl } from '../zugang/zugangEn';
import { collectNeedEvents, countNeeds, findNeedPatterns, hiddenNeedPatternsStore, type NeedPattern, type TimeBand } from './needInsights';

const TX = {
  de: {
    title: 'Was du gebraucht hast',
    sub: 'Aus dem, was du bei Check-in, Zugang und im Wartezimmer als Bedürfnis benannt hast. Nur Beobachtungen – du weißt es besser.',
    tab: (n: number) => `${n} Tage`,
    empty: 'Noch nichts in diesem Zeitraum. Wenn du beim Einchecken ein Bedürfnis antippst, erscheint es hier.',
    countLine: (n: number, d: number) => (d === n ? `${n}×` : `${n}× an ${d} Tagen`),
    openCompass: 'Im Kompass ansehen',
    patTitle: 'Mir fällt auf …',
    patSub: 'Aus den letzten 90 Tagen. Ob das für dich stimmt, entscheidest du.',
    patNone: 'Muster brauchen ein paar Wochen. Noch zeigt sich nichts Eindeutiges – das ist völlig okay.',
    of: (n: number, t: number) => `${n} von ${t}×`,
    notFit: 'Passt nicht',
    find: 'Was hilft dann?',
    hiddenN: (n: number) => `${n} ausgeblendet – wieder einblenden`,
    bands: { morning: 'morgens', noon: 'mittags', afternoon: 'nachmittags', evening: 'abends', night: 'nachts' } as Record<TimeBand, string>,
    weekdays: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
    sentence: (p: NeedPattern, need: string, other: string, w: (c: string) => string, bands: Record<TimeBand, string>, wd: string[]) => {
      switch (p.kind) {
        case 'time': return `${need} meldet sich oft ${bands[p.band]}.`;
        case 'weekday': return `${need} taucht oft am ${wd[p.weekday]} auf.`;
        case 'weather': return `Bei „${w(p.condition)}“ meldet sich oft ${need}.`;
        case 'afterSkill': return `Nach „${p.skill}“ meldet sich oft ${need}.`;
        case 'tension': return p.level === 'high' ? `${need} zeigt sich oft, wenn die Anspannung hoch ist.` : `${need} zeigt sich oft, wenn du eher abgeschaltet bist.`;
        case 'withPerson': return `An Tagen mit ${p.personName} taucht oft ${need} auf.`;
        case 'withNeed': return `${need} und ${other} kommen oft am selben Tag vor.`;
      }
    },
  },
  en: {
    title: 'What you needed',
    sub: 'From the needs you named in check-ins, Zugang and the waiting room. Only observations – you know better.',
    tab: (n: number) => `${n} days`,
    empty: 'Nothing in this period yet. When you tap a need while checking in, it shows up here.',
    countLine: (n: number, d: number) => (d === n ? `${n}×` : `${n}× on ${d} days`),
    openCompass: 'See in the compass',
    patTitle: 'I notice …',
    patSub: 'From the last 90 days. Whether it fits is up to you.',
    patNone: 'Patterns need a few weeks. Nothing clear shows yet – that is completely okay.',
    of: (n: number, t: number) => `${n} of ${t}×`,
    notFit: 'Doesn’t fit',
    find: 'What helps then?',
    hiddenN: (n: number) => `${n} hidden – show again`,
    bands: { morning: 'in the morning', noon: 'around noon', afternoon: 'in the afternoon', evening: 'in the evening', night: 'at night' } as Record<TimeBand, string>,
    weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    sentence: (p: NeedPattern, need: string, other: string, w: (c: string) => string, bands: Record<TimeBand, string>, wd: string[]) => {
      switch (p.kind) {
        case 'time': return `${need} often comes up ${bands[p.band]}.`;
        case 'weekday': return `${need} often shows up on ${wd[p.weekday]}s.`;
        case 'weather': return `With “${w(p.condition)}”, ${need} often comes up.`;
        case 'afterSkill': return `After “${p.skill}”, ${need} often comes up.`;
        case 'tension': return p.level === 'high' ? `${need} often shows up when tension is high.` : `${need} often shows up when you are rather shut down.`;
        case 'withPerson': return `On days with ${p.personName}, ${need} often comes up.`;
        case 'withNeed': return `${need} and ${other} often come up on the same day.`;
      }
    },
  },
};

/** "Was du gebraucht hast" + the connections between needs and everything else — for the reviews. */
export function NeedsInsightBlock({ initialDays = 7 }: { initialDays?: 7 | 30 | 90 }) {
  const { settings } = useSettings();
  const t = useT();
  const lang = settings.language === 'en' ? 'en' : 'de';
  const x = TX[lang];
  const [days, setDays] = useState<7 | 30 | 90>(initialDays);
  const [hidden, setHidden] = useState<string[]>(() => hiddenNeedPatternsStore.get());
  const [showHidden, setShowHidden] = useState(false);

  const dirLabel = (d: keyof typeof NEED_META) => NEED_META[d].label(t);
  const data = useMemo(() => {
    const now = Date.now();
    const all = collectNeedEvents(now - 90 * 24 * 3600 * 1000, dirLabel, zl);
    const inRange = all.filter((e) => e.at >= now - days * 24 * 3600 * 1000);
    const counts = countNeeds(inRange);
    const patterns = findNeedPatterns(all);
    const names = new Map(countNeeds(all).map((c) => [c.key, c.text]));
    return { counts, patterns, names };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, lang]);

  const visible = data.patterns.filter((p) => showHidden || !hidden.includes(p.id));
  const hiddenCount = data.patterns.filter((p) => hidden.includes(p.id)).length;
  const max = Math.max(1, ...data.counts.map((c) => c.count));
  const dirFor = (key: string) => data.counts.find((c) => c.key === key)?.direction;

  function hide(id: string) {
    const next = [...hidden, id];
    setHidden(next);
    hiddenNeedPatternsStore.set(next);
  }
  function unhideAll() {
    setHidden([]);
    hiddenNeedPatternsStore.set([]);
    setShowHidden(false);
  }

  return (
    <Card data-testid="needs-insight" data-print-block="needs">
      <p className="text-[14px] font-medium text-[var(--color-text)] mb-1">💛 {x.title}</p>
      <p className="text-[12px] text-[var(--color-text-faint)] mb-3">{x.sub}</p>
      <div className="flex gap-2 mb-4 no-print" role="tablist">
        {([7, 30, 90] as const).map((n) => (
          <button key={n} role="tab" aria-selected={days === n} data-testid={`needs-tab-${n}`} onClick={() => setDays(n)} className="px-3.5 py-1.5 rounded-full text-[13px] hit44" style={{ background: days === n ? 'var(--color-primary)' : 'var(--color-surface-muted)', color: days === n ? 'var(--color-surface)' : 'var(--color-text-muted)' }}>
            {x.tab(n)}
          </button>
        ))}
      </div>

      {data.counts.length === 0 ? (
        <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed" data-testid="needs-empty">{x.empty}</p>
      ) : (
        <div className="flex flex-col gap-2" data-testid="needs-counts">
          {data.counts.slice(0, 8).map((c) => (
            <div key={c.key} data-testid="needs-row">
              <div className="flex items-baseline justify-between gap-2 text-[13.5px] text-[var(--color-text)]">
                <span className="min-w-0 truncate">{c.direction ? `${NEED_META[c.direction].icon} ` : ''}{c.text}</span>
                <span className="text-[12px] text-[var(--color-text-muted)] shrink-0">{x.countLine(c.count, c.days)}</span>
              </div>
              <div className="h-1.5 rounded-full mt-1" style={{ background: 'var(--color-surface-muted)' }}>
                <div className="h-1.5 rounded-full" style={{ width: `${Math.max(6, (c.count / max) * 100)}%`, background: 'var(--color-primary)', opacity: 0.8 }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-5 pt-4 border-t border-[var(--color-border)]" data-testid="needs-patterns">
        <p className="text-[13px] font-medium text-[var(--color-text)]">{x.patTitle}</p>
        <p className="text-[11.5px] text-[var(--color-text-faint)] mb-2.5">{x.patSub}</p>
        {visible.length === 0 ? (
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed">{x.patNone}</p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {visible.map((p) => {
              const need = data.names.get(p.needKey) ?? p.needKey;
              const other = p.kind === 'withNeed' ? data.names.get(p.otherKey) ?? p.otherKey : '';
              const dir = dirFor(p.needKey);
              return (
                <div key={p.id} className="rounded-[var(--radius-md)] p-3" style={{ background: 'var(--color-primary-soft)', opacity: hidden.includes(p.id) ? 0.6 : 1 }} data-testid="needs-pattern">
                  <p className="text-[13.5px] text-[var(--color-text)] leading-snug">{x.sentence(p, need, other, (c) => WEATHER_META[c as keyof typeof WEATHER_META]?.label(t) ?? c, x.bands, x.weekdays)}</p>
                  <p className="text-[11.5px] text-[var(--color-text-faint)] mt-0.5">{x.of(p.n, p.total)}</p>
                  <div className="flex flex-wrap gap-x-4 no-print">
                    {dir && <Link to={`/entdecken/beduerfnis-kompass?need=${dir}`} className="text-[12.5px] text-[var(--color-primary)] underline underline-offset-2 hit44 inline-flex items-center">{x.find}</Link>}
                    {!hidden.includes(p.id) && <button type="button" onClick={() => hide(p.id)} className="text-[12.5px] text-[var(--color-text-muted)] hit44" data-testid="needs-pattern-hide">{x.notFit}</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {hiddenCount > 0 && !showHidden && (
          <button type="button" onClick={unhideAll} className="text-[12px] text-[var(--color-text-muted)] underline underline-offset-2 mt-2 hit44 no-print" data-testid="needs-unhide">{x.hiddenN(hiddenCount)}</button>
        )}
      </div>
    </Card>
  );
}

/** The needs named on one day — one calm line for the day review. */
export function DayNeedsLine({ day }: { day: string }) {
  const { settings } = useSettings();
  const t = useT();
  const lang = settings.language === 'en' ? 'en' : 'de';
  const list = useMemo(() => {
    const start = new Date(`${day}T00:00:00`).getTime();
    const evs = collectNeedEvents(start, (d) => NEED_META[d].label(t), zl).filter((e) => e.at < start + 24 * 3600 * 1000);
    return countNeeds(evs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, lang]);
  if (list.length === 0) return null;
  return (
    <div className="mb-3" data-testid="day-needs">
      <p className="text-[11px] uppercase tracking-wide text-[var(--color-text-faint)] mb-1.5">💛 {lang === 'en' ? 'What I needed' : 'Was ich gebraucht habe'}</p>
      <div className="flex flex-wrap gap-2">
        {list.map((c) => (
          <span key={c.key} className="inline-flex items-center gap-1.5 text-[13px] rounded-full px-3 py-1" style={{ background: 'var(--color-primary-soft)', color: 'var(--color-text)' }}>
            {c.direction ? <span aria-hidden>{NEED_META[c.direction].icon}</span> : null}
            {c.text}
            {c.count > 1 ? <span className="text-[var(--color-text-faint)]">×{c.count}</span> : null}
          </span>
        ))}
      </div>
    </div>
  );
}
