import { createKeyValueStore } from '../../../services/storage/keyValueStore';
import { fundusRepo, type FundusItem } from './fundusRepo';

const MIN_DAYS = 3;
const lastShown = createKeyValueStore<string | null>('fundus-last-shown', null);

/** Ein Fundstück für die Startseite – oder null (zu früh, Fundus leer, …). Es kommt das, was am längsten nicht gezeigt wurde. */
export function pickFundstueck(): FundusItem | null {
  try {
    const last = lastShown.get();
    if (last && Date.now() - new Date(last).getTime() < MIN_DAYS * 86_400_000) return null;
    const all = fundusRepo.getAll();
    if (!all.length) return null;
    // nichts, was gerade erst abgelegt wurde (das kennst du ja noch): mindestens 1 Tag alt
    const old = all.filter((f) => Date.now() - new Date(f.createdAt).getTime() > 86_400_000);
    const pool = old.length ? old : [];
    if (!pool.length) return null;
    const sorted = [...pool].sort((a, b) => (a.shownAt ?? '').localeCompare(b.shownAt ?? ''));
    const best = sorted.filter((f) => (f.shownAt ?? '') === (sorted[0].shownAt ?? ''));
    return best[Math.floor(Math.random() * best.length)];
  } catch {
    return null;
  }
}

/** Das Fundstück wurde gesehen oder weggeschickt: erst in 3 Tagen kommt das nächste. */
export function markFundstueckShown(id: string): void {
  const now = new Date().toISOString();
  lastShown.set(now);
  const it = fundusRepo.getById(id);
  if (it) fundusRepo.save({ ...it, shownAt: now });
}
