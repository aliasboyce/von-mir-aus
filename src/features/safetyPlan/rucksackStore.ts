import { createKeyValueStore } from '../../services/storage/keyValueStore';
import { groupByHeading, listsRepo, newHeading, newItem, newList, realItems, saveList, type UserList } from '../lists/listsModel';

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
export interface RucksackState { enabled: boolean; listId?: string; lastPacked?: RucksackPacked }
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

export function getRucksackList(): UserList | undefined {
  const st = rucksackStore.get();
  if (!st.enabled || !st.listId) return undefined;
  return listsRepo.getById(st.listId);
}

export function createRucksack(title: string): UserList {
  const l = saveList(newList({ title, emoji: '🎒', color: RUCKSACK_COLOR, kind: 'check', role: 'rucksack', pinned: false }));
  rucksackStore.set({ ...rucksackStore.get(), enabled: true, listId: l.id });
  return l;
}

/** aus dem Sicherheitsplan nehmen – die Liste selbst bleibt unter „Meine Listen“ (dann als normale Liste) */
export function detachRucksack(): void {
  const l = getRucksackList();
  if (l) saveList({ ...l, role: undefined });
  rucksackStore.set({ ...rucksackStore.get(), enabled: false });
}

export function addRucksackItem(text: string): void {
  const l = getRucksackList();
  if (!l || !text.trim()) return;
  if (realItems(l).some((i) => i.text.trim().toLowerCase() === text.trim().toLowerCase())) return;
  saveList({ ...l, items: [...l.items, newItem(text)] });
}

/** neue Überschrift (Kategorie) ans Ende – darunter kommen die nächsten Punkte */
export function addRucksackHeading(text: string): void {
  const l = getRucksackList();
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
export function finishPacking(): RucksackPacked | null {
  const l = getRucksackList();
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
  rucksackStore.set({ ...rucksackStore.get(), lastPacked: snap });
  return snap;
}
