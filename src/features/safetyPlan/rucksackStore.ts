import { createKeyValueStore } from '../../services/storage/keyValueStore';
import { groupByHeading, listsRepo, newHeading, newItem, newList, realItems, removeList, saveList, type UserList } from '../lists/listsModel';

/**
 * Notfallrucksack: eine ganz normale Liste (siehe „Meine Listen“), die zusätzlich beim Sicherheitsplan hängt,
 * zum Durchgehen gedacht ist und beim „Fertig gepackt“ ins PDF übernommen und danach zurückgesetzt wird.
 */
export interface RucksackPacked {
  at: string;
  packed: string[];
  notPacked: string[];
  /** wie gepackt wurde, nach Überschriften geordnet (für das PDF); ältere Stände haben das nicht */
  groups?: { heading?: string; packed: string[]; notPacked: string[] }[];
}
/** weitere Rucksäcke neben dem Notfallrucksack (z. B. „Kliniktasche“) – jeder ist eine eigene Liste */
export interface ExtraRucksack { listId: string; lastPacked?: RucksackPacked }
export interface RucksackState { enabled: boolean; listId?: string; lastPacked?: RucksackPacked; extras?: ExtraRucksack[] }
export const rucksackStore = createKeyValueStore<RucksackState>('rucksack', { enabled: false });

export const RUCKSACK_COLOR = '#d9893d';

export const RUCKSACK_SUGGESTIONS: { de: string; en: string }[] = [
  { de: 'Ausweis / Versichertenkarte', en: 'ID / insurance card' },
  { de: 'Medikamente', en: 'Medication' },
  { de: 'Handy + Ladekabel', en: 'Phone + charger' },
  { de: 'Wechselkleidung', en: 'Change of clothes' },
  { de: 'Zahnbürste / Kulturbeutel', en: 'Toothbrush / wash bag' },
  { de: 'Etwas Beruhigendes (Kuscheltier, Stein, Tuch)', en: 'Something calming (soft toy, stone, cloth)' },
  { de: 'Kopfhörer + Musik', en: 'Headphones + music' },
  { de: 'Buch oder Heft zum Schreiben', en: 'Book or notebook' },
  { de: 'Etwas zu trinken / ein kleiner Snack', en: 'Something to drink / a small snack' },
  { de: 'Dieser Sicherheitsplan (ausgedruckt)', en: 'This safety plan (printed)' },
];

export const RUCKSACK_HEADING_SUGGESTIONS: { de: string; en: string }[] = [
  { de: 'Für Sicherheit', en: 'For safety' },
  { de: 'Kleidung', en: 'Clothes' },
  { de: 'Hygiene', en: 'Hygiene' },
  { de: 'Dokumente & Medikamente', en: 'Documents & medication' },
  { de: 'Zum Beruhigen', en: 'To calm down' },
  { de: 'Essen & Trinken', en: 'Food & drink' },
];

const EXTRA_COLORS = ['#6aa8c9', '#7fb069', '#9a7bc4', '#d9778a', '#e8a83d', '#4a8f9e'];

/** ohne Angabe: der Notfallrucksack; sonst der weitere Rucksack mit dieser Liste */
export function getRucksackList(listId?: string): UserList | undefined {
  const st = rucksackStore.get();
  if (listId && listId !== st.listId) {
    if (!(st.extras ?? []).some((x) => x.listId === listId)) return undefined;
    return listsRepo.getById(listId);
  }
  if (!st.enabled || !st.listId) return undefined;
  return listsRepo.getById(st.listId);
}

export function isMainRucksack(listId: string): boolean {
  const st = rucksackStore.get();
  return st.enabled && st.listId === listId;
}

export function extraRucksackLists(): UserList[] {
  return (rucksackStore.get().extras ?? []).map((x) => listsRepo.getById(x.listId)).filter((l): l is UserList => !!l && !l.archived);
}

/** der gespeicherte Stand „zuletzt gepackt“ – für den Notfallrucksack oder einen weiteren Rucksack */
export function lastPackedOf(listId?: string): RucksackPacked | undefined {
  const st = rucksackStore.get();
  if (!listId || listId === st.listId) return st.lastPacked;
  return (st.extras ?? []).find((x) => x.listId === listId)?.lastPacked;
}

export function createRucksack(title: string): UserList {
  const l = saveList(newList({ title, emoji: '🎒', color: RUCKSACK_COLOR, kind: 'check', role: 'rucksack', pinned: false }));
  rucksackStore.set({ ...rucksackStore.get(), enabled: true, listId: l.id });
  return l;
}

/** „anderen Rucksack hinzufügen“: ein zweiter, dritter … – gleich aufgebaut, anders benannt */
export function createExtraRucksack(title: string): UserList {
  const st = rucksackStore.get();
  const n = (st.extras ?? []).length;
  const l = saveList(newList({ title: title.trim() || '🎒', emoji: '🎒', color: EXTRA_COLORS[n % EXTRA_COLORS.length], kind: 'check', role: 'rucksack', pinned: false }));
  rucksackStore.set({ ...st, extras: [...(st.extras ?? []), { listId: l.id }] });
  return l;
}

export function renameRucksack(listId: string, title: string): void {
  const l = listsRepo.getById(listId);
  if (l && title.trim()) saveList({ ...l, title: title.trim() });
}

/** einen weiteren Rucksack ganz löschen (der Notfallrucksack lässt sich nicht löschen) */
export function deleteExtraRucksack(listId: string): void {
  const st = rucksackStore.get();
  if (!(st.extras ?? []).some((x) => x.listId === listId)) return;
  const l = listsRepo.getById(listId);
  if (l) removeList(l);
  forgetExtraRucksack(listId);
}

/** nur den Eintrag vergessen (die Liste wurde schon woanders gelöscht) */
export function forgetExtraRucksack(listId: string): void {
  const st = rucksackStore.get();
  if (!(st.extras ?? []).some((x) => x.listId === listId)) return;
  rucksackStore.set({ ...st, extras: (st.extras ?? []).filter((x) => x.listId !== listId) });
}

/** aus dem Sicherheitsplan nehmen – die Liste selbst bleibt unter „Meine Listen“ (dann als normale Liste) */
export function detachRucksack(): void {
  const l = getRucksackList();
  if (l) saveList({ ...l, role: undefined });
  rucksackStore.set({ ...rucksackStore.get(), enabled: false });
}

export function addRucksackItem(text: string, listId?: string): void {
  const l = getRucksackList(listId);
  if (!l || !text.trim()) return;
  if (realItems(l).some((i) => i.text.trim().toLowerCase() === text.trim().toLowerCase())) return;
  saveList({ ...l, items: [...l.items, newItem(text)] });
}

/** neue Überschrift (Kategorie) ans Ende – darunter kommen die nächsten Punkte */
export function addRucksackHeading(text: string, listId?: string): void {
  const l = getRucksackList(listId);
  if (!l || !text.trim()) return;
  if (l.items.some((i) => i.heading && i.text.trim().toLowerCase() === text.trim().toLowerCase())) return;
  saveList({ ...l, items: [...l.items, newHeading(text)] });
}

/** Punkte (ohne Überschriften) gruppiert, so wie sie im Rucksack stehen */
export function rucksackGroups(l: UserList): { heading?: string; items: string[] }[] {
  return groupByHeading(l.items).map((g) => ({ heading: g.heading?.text, items: g.items.map((i) => i.text) })).filter((g) => g.items.length > 0);
}

export function rucksackCounts(l: UserList): { packed: number; skipped: number; open: number; total: number } {
  const items = realItems(l);
  const packed = items.filter((i) => i.done && !i.skipped).length;
  const skipped = items.filter((i) => i.skipped).length;
  return { packed, skipped, open: items.length - packed - skipped, total: items.length };
}

/** „Fertig gepackt“: Stand für das PDF merken, Haken und Durchgestrichenes zurücksetzen */
export function finishPacking(listId?: string): RucksackPacked | null {
  const l = getRucksackList(listId);
  if (!l) return null;
  const snap: RucksackPacked = {
    at: new Date().toISOString(),
    packed: realItems(l).filter((i) => i.done && !i.skipped).map((i) => i.text),
    notPacked: realItems(l).filter((i) => !i.done || i.skipped).map((i) => i.text),
    groups: groupByHeading(l.items)
      .map((g) => ({
        heading: g.heading?.text,
        packed: g.items.filter((i) => i.done && !i.skipped).map((i) => i.text),
        notPacked: g.items.filter((i) => !i.done || i.skipped).map((i) => i.text),
      }))
      .filter((g) => g.packed.length + g.notPacked.length > 0),
  };
  saveList({ ...l, items: l.items.map((i) => ({ ...i, done: false, skipped: false, sub: i.sub.map((s) => ({ ...s, done: false })) })) });
  const st = rucksackStore.get();
  if (!listId || listId === st.listId) rucksackStore.set({ ...st, lastPacked: snap });
  else rucksackStore.set({ ...st, extras: (st.extras ?? []).map((x) => (x.listId === listId ? { ...x, lastPacked: snap } : x)) });
  return snap;
}
