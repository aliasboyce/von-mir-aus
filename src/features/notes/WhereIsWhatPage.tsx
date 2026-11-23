import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { TopBar } from '../../components/navigation/TopBar';
import { useSettings } from '../../state/SettingsContext';
import { storageAdapter } from '../../services/storage/StorageAdapter';

/**
 * „Wo kommt was hin? Wo liegt was?“ – eine einzige, ruhige Übersicht über alle Orte, an denen etwas liegen kann.
 * Sie fragt nicht „Wie heißt das?“, sondern „Was hast du da?“ – und zeigt, was dort schon liegt.
 * Die Regel dahinter: Nichts muss richtig liegen. Die Lupe findet alles überall, und Dinge werden verknüpft statt kopiert.
 */
const count = (key: string): number => {
  try {
    const v = storageAdapter.getItem<unknown[]>(key);
    return Array.isArray(v) ? v.length : 0;
  } catch {
    return 0;
  }
};

interface Place {
  id: string;
  emoji: string;
  /** „Was hast du da?“ */
  q: { de: string; en: string };
  name: { de: string; en: string };
  /** was dort liegt (Einzahl/Mehrzahl gemeinsam, kurz) */
  unit?: { de: string; en: string };
  key?: string;
  to: string;
}

const PLACES: Place[] = [
  { id: 'park', emoji: '📦', q: { de: 'Ein kurzer Gedanke, den ich nicht verlieren will', en: 'A short thought I do not want to lose' }, name: { de: 'Parkbox', en: 'Park box' }, unit: { de: 'Zettel', en: 'slips' }, key: 'park-notes', to: '/parkbox' },
  { id: 'fundus', emoji: '🧺', q: { de: 'Ein Screenshot, Foto oder Text, den ich mir merken will', en: 'A screenshot, photo or text I want to remember' }, name: { de: 'Fundus', en: 'Fundus' }, unit: { de: 'Fundstücke', en: 'finds' }, key: 'fundus-items', to: '/parkbox?ort=fundus' },
  { id: 'wait', emoji: '🪑', q: { de: 'Etwas, das irgendwann passieren darf, wenn Zeit ist', en: 'Something that may happen some day, when there is time' }, name: { de: 'Wartezimmer', en: 'Waiting room' }, unit: { de: 'Vorhaben', en: 'plans' }, key: 'waiting-room', to: '/parkbox?ort=wartezimmer' },
  { id: 'diary', emoji: '📔', q: { de: 'Etwas, das ich erlebt oder gefühlt habe und festhalten will', en: 'Something I lived through or felt and want to keep' }, name: { de: 'Tagebuch', en: 'Diary' }, to: '/sicherheit/tagebuch' },
  { id: 'mindmap', emoji: '🗺️', q: { de: 'Dinge, die zusammenhängen und die ich sehen will', en: 'Things that are connected and that I want to see' }, name: { de: 'Mindmap', en: 'Mind map' }, unit: { de: 'Mindmaps', en: 'mind maps' }, key: 'mindmaps', to: '/entdecken/mindmap' },
  { id: 'project', emoji: '🧩', q: { de: 'Etwas, woran ich Schritt für Schritt über längere Zeit arbeite', en: 'Something I work on step by step over a longer time' }, name: { de: 'Projekt', en: 'Project' }, unit: { de: 'Projekte', en: 'projects' }, key: 'projects', to: '/entdecken/projekte' },
  { id: 'tool', emoji: '🧰', q: { de: 'Etwas, das mir hilft – ein Ding, ein Ort, eine Aktivität oder eine Fähigkeit', en: 'Something that helps me – a thing, a place, an activity or a skill' }, name: { de: 'Hilfsmittel & Skills', en: 'Tools & skills' }, unit: { de: 'Einträge', en: 'entries' }, key: 'resources', to: '/entdecken/ressourcen' },
  { id: 'routine', emoji: '🌱', q: { de: 'Ein Ablauf, den ich immer wieder gehen will', en: 'A sequence I want to go through again and again' }, name: { de: 'Routine', en: 'Routine' }, unit: { de: 'Routinen', en: 'routines' }, key: 'routines', to: '/entdecken/garten' },
  { id: 'person', emoji: '🤝', q: { de: 'Ein Mensch, ein Tier oder ein Ort, der mich trägt', en: 'A person, animal or place that carries me' }, name: { de: 'Sicherheitsnetz', en: 'Safety net' }, unit: { de: 'Einträge', en: 'entries' }, key: 'network-entries', to: '/sicherheit/netzwerk' },
  { id: 'scrap', emoji: '📖', q: { de: 'Erinnerungen und Seiten, die ich schön gestalten will', en: 'Memories and pages I want to arrange beautifully' }, name: { de: 'Scrapbook', en: 'Scrapbook' }, unit: { de: 'Bücher', en: 'books' }, key: 'scrapbooks', to: '/scrapbook' },
  { id: 'cards', emoji: '🃏', q: { de: 'Ein Wort, ein Gefühl, ein Bedürfnis, das ich besser verstehen will', en: 'A word, a feeling, a need I want to understand better' }, name: { de: 'Sammelalbum', en: 'Collection album' }, to: '/sammelalbum' },
  { id: 'list', emoji: '📝', q: { de: 'Eine Liste zum Abhaken', en: 'A list to tick off' }, name: { de: 'Listen', en: 'Lists' }, unit: { de: 'Listen', en: 'lists' }, key: 'user-lists', to: '/listen' },
  { id: 'cal', emoji: '📅', q: { de: 'Etwas, das an einem Tag oder zu einer Uhrzeit passieren soll', en: 'Something that should happen on a day or at a time' }, name: { de: 'Kalender', en: 'Calendar' }, unit: { de: 'Termine', en: 'appointments' }, key: 'calendar-appointments', to: '/kalender' },
];

export function WhereIsWhatPage() {
  const { settings } = useSettings();
  const lang: 'de' | 'en' = settings.language === 'en' ? 'en' : 'de';
  const L = (de: string, en: string) => (lang === 'en' ? en : de);
  return (
    <div className="animate-in" data-testid="where-page">
      <TopBar />
      <div className="px-5 pb-12">
        <h1 className="text-[24px] mb-2 leading-tight">{L('Wo kommt was hin?', 'Where does what go?')}</h1>
        <p className="text-[14px] text-[var(--color-text-muted)] leading-relaxed mb-4">
          {L('Such dir aus, was du gerade da hast – die Antwort steht daneben. Du musst es nicht richtig machen: Die Lupe findet alles überall, und was nicht gleich passt, kannst du später verknüpfen oder woanders hinlegen.', 'Pick what you have right now – the answer is next to it. You do not have to get it right: the magnifier finds everything everywhere, and what does not fit yet can be linked or moved later.')}
        </p>

        <Link to="/parkbox?ort=fundus" className="block rounded-[14px] p-4 mb-5 border border-[var(--color-border)]" style={{ background: 'var(--color-surface-muted)' }} data-testid="where-unsure">
          <p className="text-[15px] text-[var(--color-text)] leading-snug"><span aria-hidden="true">🧺 </span>{L('Ich weiß nicht, wohin.', 'I do not know where.')}</p>
          <p className="text-[13px] text-[var(--color-text-muted)] mt-1 leading-relaxed">{L('Dann leg es einfach in den Fundus (Bild oder Text) oder in die Parkbox (kurzer Zettel). Dort geht nichts verloren, und du kannst es später einsortieren – oder gar nicht.', 'Then simply put it in the Fundus (picture or text) or the park box (short slip). Nothing gets lost there, and you can sort it later – or not at all.')}</p>
        </Link>

        <h2 className="text-[13px] uppercase tracking-wide text-[var(--color-text-faint)] mb-2">{L('Was hast du da?', 'What do you have?')}</h2>
        <ul className="flex flex-col gap-2" data-testid="where-list">
          {PLACES.map((p) => {
            const n = p.key ? count(p.key) : 0;
            return (
              <li key={p.id}>
                <Link to={p.to} className="flex items-center gap-3 rounded-[12px] border border-[var(--color-border)] bg-[var(--color-surface)] px-3.5 py-3 min-h-[56px]" data-testid="where-place" data-place={p.id}>
                  <span className="text-[22px]" aria-hidden="true">{p.emoji}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14px] text-[var(--color-text)] leading-snug">{p.q[lang]}</span>
                    <span className="block text-[12.5px] text-[var(--color-text-muted)] mt-0.5">→ {p.name[lang]}{p.unit && n > 0 ? ` · ${n} ${p.unit[lang]}` : ''}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>

        <h2 className="text-[13px] uppercase tracking-wide text-[var(--color-text-faint)] mt-7 mb-2">{L('Wiederfinden', 'Finding it again')}</h2>
        <div className="rounded-[12px] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3.5 text-[13.5px] leading-relaxed text-[var(--color-text-muted)]">
          <p>{L('Die Lupe sucht an allen Orten gleichzeitig – auch den Text in deinen Screenshots im Fundus. Ein Wortteil reicht.', 'The magnifier searches all places at once – including the text in your screenshots in the Fundus. A word part is enough.')}</p>
          <p className="mt-2">{L('Verknüpfen statt kopieren: Ein Fundstück oder Zettel kann zu einem Hilfsmittel, einer Person, einem Projekt oder einem Wort „gehören“. Es liegt dann nur einmal da, ist aber an mehreren Stellen zu sehen.', 'Link instead of copy: a find or slip can “belong” to a tool, a person, a project or a word. It then lies in one place only but shows up in several.')}</p>
          <Link to="/suche" className="inline-flex items-center gap-1.5 mt-3 min-h-[44px] text-[var(--color-primary)] underline underline-offset-2" data-testid="where-search"><Search size={15} /> {L('Zur Lupe', 'To the magnifier')}</Link>
        </div>
      </div>
    </div>
  );
}
