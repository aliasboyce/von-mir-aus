import { mediLogRepo } from './mediLogRepo';
import { savedMedicationsRepo } from './savedMedicationsRepo';
import type { MediLogEntry, SavedMedication } from '../../data/types';

/**
 * Zwei getrennte Dinge, die sich nie gegenseitig löschen:
 *  - das angelegte Medikament (Name, Farbe, Foto, Art) → savedMedicationsRepo
 *  - die Einträge, die man damit gemacht hat → mediLogRepo
 */
export const sameMedName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** alle Einträge zu einem angelegten Medikament (über die Verknüpfung oder den gleichen Namen) */
export function entriesOfSaved(med: SavedMedication, all: MediLogEntry[] = mediLogRepo.getAll()): MediLogEntry[] {
  return all.filter((e) => e.medicationId === med.id || sameMedName(e.name, med.name));
}

/** das angelegte Medikament, das zu einer Gruppe von Einträgen gehört (falls es noch existiert) */
export function savedOfEntries(entries: MediLogEntry[], saved: SavedMedication[] = savedMedicationsRepo.getAll()): SavedMedication | undefined {
  const byId = entries.find((e) => e.medicationId && saved.some((m) => m.id === e.medicationId))?.medicationId;
  if (byId) return saved.find((m) => m.id === byId);
  const name = entries[0]?.name;
  return name ? saved.find((m) => sameMedName(m.name, name)) : undefined;
}

/** alle Einträge auf einmal löschen – das Medikament selbst bleibt. Gibt die gelöschten zurück (für „Rückgängig“). */
export function deleteEntries(entries: MediLogEntry[]): MediLogEntry[] {
  entries.forEach((e) => mediLogRepo.remove(e.id));
  return entries;
}

export function restoreEntries(entries: MediLogEntry[]): void {
  entries.forEach((e) => mediLogRepo.save(e));
}

/** das angelegte Medikament löschen – die Einträge bleiben. Gibt es zurück (für „Rückgängig“). */
export function deleteSaved(med: SavedMedication): SavedMedication {
  savedMedicationsRepo.remove(med.id);
  return med;
}
