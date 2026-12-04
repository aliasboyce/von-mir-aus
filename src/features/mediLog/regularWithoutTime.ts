import { useCallback, useEffect, useState } from 'react';
import { savedMedicationsRepo } from './savedMedicationsRepo';
import { recurringMedicationsRepo } from './recurringMedicationsRepo';
import type { SavedMedication } from '../../data/types';

const KEY = 'innerpath:regular-no-time-dismissed';
const EVENT = 'innerpath:regular-no-time-changed';

function dismissed(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** Regelmedikation, für die noch keine Uhrzeit eingestellt ist – ohne Uhrzeit kann die App nicht fragen. */
export function regularWithoutTime(): SavedMedication[] {
  try {
    const rec = recurringMedicationsRepo.getAll();
    const hidden = dismissed();
    const norm = (x: unknown) => (typeof x === 'string' ? x.trim().toLowerCase() : '');
    return savedMedicationsRepo
      .getAll()
      .filter((m) => m && m.kind === 'regular' && !hidden.includes(m.id) && !rec.some((r) => r && (r.medicationId === m.id || (norm(r.name) !== '' && norm(r.name) === norm(m.name)))));
  } catch {
    return [];
  }
}

export function dismissRegularWithoutTime(id: string): void {
  try { localStorage.setItem(KEY, JSON.stringify([...dismissed(), id])); } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVENT));
}

export function useRegularWithoutTime(): SavedMedication[] {
  const compute = useCallback(() => regularWithoutTime(), []);
  const [list, setList] = useState<SavedMedication[]>(compute);
  useEffect(() => {
    const f = () => setList(compute());
    f();
    window.addEventListener(EVENT, f);
    const id = window.setInterval(f, 60_000);
    return () => { window.removeEventListener(EVENT, f); window.clearInterval(id); };
  }, [compute]);
  return list;
}
