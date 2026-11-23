import { resourcesRepo } from '../../resources/resourcesRepo';
import { RESOURCE_CATEGORY_TO_GROUP } from '../../resources/resourceMeta';
import { networkRepo } from '../../safetyNet/networkRepo';
import { projectsRepo } from '../../projects/projectModel';
import { mindmapRepo } from '../../mindmap/mindmapModel';
import { routinesRepo } from '../../routines/routinesRepo';
import { buildWordDrafts } from '../../cards/wordCards';
import type { BuildCtx } from '../../cards/autoCards';
import { fundusRepo, type FundusItem, type FundusLink, type FundusLinkKind } from './fundusRepo';

export interface LinkCandidate extends FundusLink {
  emoji: string;
  group: string;
}

const GROUP_LABEL: Record<FundusLinkKind, { de: string; en: string; emoji: string }> = {
  resource: { de: 'Hilfsmittel & Skills', en: 'Tools & skills', emoji: '🧰' },
  person: { de: 'Personen & Netz', en: 'People & network', emoji: '🤝' },
  project: { de: 'Projekte', en: 'Projects', emoji: '🧩' },
  mindmap: { de: 'Mindmaps', en: 'Mind maps', emoji: '🗺️' },
  routine: { de: 'Routinen', en: 'Routines', emoji: '🌱' },
  word: { de: 'Wörter', en: 'Words', emoji: '🃏' },
};
export const LINK_KINDS = Object.keys(GROUP_LABEL) as FundusLinkKind[];
export const linkKindLabel = (k: FundusLinkKind, lang: 'de' | 'en') => GROUP_LABEL[k][lang];
export const linkKindEmoji = (k: FundusLinkKind) => GROUP_LABEL[k].emoji;

/** Alles, womit ein Fundstück verknüpft werden kann. */
export function linkCandidates(ctx: BuildCtx): LinkCandidate[] {
  const lang = ctx.lang === 'en' ? 'en' : 'de';
  const out: LinkCandidate[] = [];
  const add = (kind: FundusLinkKind, id: string, label: string, extra: Partial<FundusLink> = {}) => {
    if (!label.trim()) return;
    out.push({ kind, id, label: label.trim(), emoji: GROUP_LABEL[kind].emoji, group: GROUP_LABEL[kind][lang], ...extra });
  };
  try { resourcesRepo.getAll().forEach((r) => add('resource', r.id, r.title)); } catch { /* weiter */ }
  try { networkRepo.getAll().forEach((p) => add('person', p.id, p.name)); } catch { /* weiter */ }
  try { projectsRepo.getAll().forEach((p) => add('project', p.id, p.title)); } catch { /* weiter */ }
  try { mindmapRepo.getAll().forEach((m) => add('mindmap', m.id, m.title || (lang === 'en' ? 'Mind map' : 'Mindmap'))); } catch { /* weiter */ }
  try { routinesRepo.getAll().forEach((r) => add('routine', r.id, r.title)); } catch { /* weiter */ }
  try {
    buildWordDrafts(ctx)
      .filter((d) => !d.key.includes(':group-'))
      .forEach((d) => add('word', d.title, d.title, { chapter: d.kind }));
  } catch { /* weiter */ }
  return out;
}

/** Wohin ein Link führt – oder null, wenn die Sache nicht mehr existiert (dann bleibt nur die Beschriftung). */
export function linkTarget(l: FundusLink): string | null {
  switch (l.kind) {
    case 'resource': {
      const r = resourcesRepo.getById(l.id);
      if (!r) return null;
      const g = RESOURCE_CATEGORY_TO_GROUP[r.category];
      const type = g === 'faehigkeiten' ? 'skills' : g === 'orte_gruppe' ? 'orte' : g === 'aktivitaeten' ? 'aktivitaeten' : 'hilfsmittel';
      return `/entdecken/ressourcen/${type}?open=${encodeURIComponent(l.id)}`;
    }
    case 'person':
      return networkRepo.getById(l.id) ? `/sicherheit/netzwerk?open=${encodeURIComponent(l.id)}` : null;
    case 'project':
      return projectsRepo.getById(l.id) ? `/entdecken/projekte/${l.id}` : null;
    case 'mindmap':
      return mindmapRepo.getById(l.id) ? `/entdecken/mindmap/${l.id}` : null;
    case 'routine':
      return routinesRepo.getById(l.id) ? `/entdecken/routinen/${l.id}/bearbeiten` : null;
    case 'word':
      return `/sammelalbum?kapitel=${l.chapter ?? ''}&wort=${encodeURIComponent(l.id)}`;
  }
}

/** Aktuelle Beschriftung (falls umbenannt), sonst die gemerkte. */
export function linkLabel(l: FundusLink): string {
  try {
    if (l.kind === 'resource') return resourcesRepo.getById(l.id)?.title ?? l.label;
    if (l.kind === 'person') return networkRepo.getById(l.id)?.name ?? l.label;
    if (l.kind === 'project') return projectsRepo.getById(l.id)?.title ?? l.label;
    if (l.kind === 'mindmap') return mindmapRepo.getById(l.id)?.title || l.label;
    if (l.kind === 'routine') return routinesRepo.getById(l.id)?.title ?? l.label;
  } catch { /* gemerkte Beschriftung */ }
  return l.label;
}

export const sameLink = (a: FundusLink, b: FundusLink) => a.kind === b.kind && a.id === b.id;

/** Fundstücke, die mit einer Sache verknüpft sind (für „Im Fundus“ an Hilfsmitteln, Personen, Projekten …). */
export function fundusFor(kind: FundusLinkKind, id: string): FundusItem[] {
  return fundusRepo.getAll().filter((f) => f.links?.some((l) => l.kind === kind && l.id === id));
}
