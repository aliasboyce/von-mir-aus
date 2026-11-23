import { OVERVIEW_GROUPS } from '../home/appOverviewData';
import { mindmapRepo } from '../mindmap/mindmapModel';
import { diaryCategoriesStore, DIARY_DEFAULT_CATEGORY_ID, DIARY_DEFAULT_CATEGORY_LABEL } from '../diary/diaryCategories';
import { routinesRepo } from '../routines/routinesRepo';
import { resourcesRepo } from '../resources/resourcesRepo';
import { networkRepo } from '../safetyNet/networkRepo';
import { projectsRepo, emojiOf } from '../projects/projectModel';
import { listsRepo } from '../lists/listsModel';
import { skillkettenRepo } from '../resources/skillkettenRepo';
import { savedMedicationsRepo } from '../mediLog/savedMedicationsRepo';

export interface AppLinkOption { id: string; emoji: string; label: string; path: string }
export interface AppLinkGroup { id: string; emoji: string; title: string; options: AppLinkOption[] }

/**
 * Alles, worauf ein Kalender-Lesezeichen zeigen kann: jede Seite / Funktion der App
 * und die eigenen Dinge (Projekte, Ressourcen, Medikamente, Tagebuch-Bücher, Mindmaps, Routinen, Listen, Menschen …).
 * Wird beim Öffnen frisch gelesen – umbenannte oder gelöschte Dinge stimmen also immer.
 */
export function getAppLinkGroups(lang: 'de' | 'en'): AppLinkGroup[] {
  const en = lang === 'en';
  const groups: AppLinkGroup[] = [];
  const add = (id: string, emoji: string, de: string, enT: string, options: AppLinkOption[]) => {
    if (options.length > 0) groups.push({ id, emoji, title: en ? enT : de, options });
  };

  const seen = new Set<string>();
  const pages: AppLinkOption[] = [];
  OVERVIEW_GROUPS.forEach((g) => g.entries.forEach((e) => {
    if (!e.to || seen.has(e.to)) return;
    seen.add(e.to);
    pages.push({ id: e.id, emoji: e.emoji, label: (en ? e.en : e.de).title, path: e.to });
  }));
  add('pages', '🧭', 'Seiten & Funktionen', 'Pages & functions', pages);

  add('diary', '📓', 'Tagebuch-Bücher', 'Diary books', [
    { id: DIARY_DEFAULT_CATEGORY_ID, emoji: '📓', label: DIARY_DEFAULT_CATEGORY_LABEL, path: `/sicherheit/tagebuch?cat=${DIARY_DEFAULT_CATEGORY_ID}` },
    ...diaryCategoriesStore.getAll().map((c) => ({ id: c.id, emoji: '📓', label: c.label, path: `/sicherheit/tagebuch?cat=${c.id}` })),
  ]);
  add('resources', '🧰', 'Ressourcen, Hilfsmittel, Orte', 'Resources, tools, places', resourcesRepo.getAll().map((r) => ({ id: r.id, emoji: '🧰', label: r.title, path: `/entdecken/ressourcen?open=${r.id}` })));
  add('ketten', '⛓️', 'Skillketten', 'Skill chains', skillkettenRepo.getAll().map((k) => ({ id: k.id, emoji: '⛓️', label: k.title, path: `/entdecken/ressourcen/skillketten/${k.id}` })));
  add('projects', '🗂️', 'Projekte', 'Projects', projectsRepo.getAll().filter((p) => !p.archived).map((p) => ({ id: p.id, emoji: emojiOf(p) || '🗂️', label: p.title, path: `/entdecken/projekte/${p.id}` })));
  add('mindmaps', '🕸️', 'Mindmaps', 'Mind maps', mindmapRepo.getAll().filter((m) => !m.archived).map((m) => ({ id: m.id, emoji: '🕸️', label: m.title || (en ? 'Mind map' : 'Mindmap'), path: `/entdecken/mindmap/${m.id}` })));
  add('routines', '🌱', 'Routinen', 'Routines', routinesRepo.getAll().map((r) => ({ id: r.id, emoji: r.emoji || '🌱', label: r.title, path: `/entdecken/routinen/${r.id}/start` })));
  add('lists', '📋', 'Listen', 'Lists', listsRepo.getAll().map((l) => ({ id: l.id, emoji: l.emoji || '📋', label: l.title || (en ? 'List' : 'Liste'), path: `/listen/${l.id}` })));
  add('meds', '💊', 'Medikamente', 'Medications', savedMedicationsRepo.getAll().map((m) => ({ id: m.id, emoji: '💊', label: m.name, path: '/entdecken/medi-log' })));
  add('people', '🤝', 'Menschen', 'People', networkRepo.getAll().filter((n) => n.category === 'person').map((n) => ({ id: n.id, emoji: '🤝', label: n.name, path: `/sicherheit/netzwerk?open=${n.id}` })));
  return groups;
}
