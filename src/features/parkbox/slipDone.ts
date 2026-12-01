import { diaryRepo } from '../diary/diaryRepo';
import { getOrCreateAchievementCategoryId } from '../home/AchievementSection';
import { createId } from '../../services/storage/repository';
import { parkNotesRepo } from './parkboxRepo';

/**
 * Zettel erledigt: er ist abgehakt, verschwindet aus der Box und liegt im Erledigt-Ordner –
 * und taucht unter „Das habe ich geschafft“ auf (ein Eintrag in der Erfolge-Kategorie des Tagebuchs, damit
 * Startseite, Tagesrückblick und Wochenrückblick ihn ohne Doppelung kennen).
 */
export function markSlipDone(id: string, lang: 'de' | 'en' = 'de'): void {
  const n = parkNotesRepo.getById(id);
  if (!n || n.done) return;
  const now = new Date().toISOString();
  let achievementId = n.achievementId;
  if (!achievementId || !diaryRepo.getById(achievementId)) {
    achievementId = createId('diary');
    diaryRepo.save({ id: achievementId, createdAt: now, updatedAt: now, categoryId: getOrCreateAchievementCategoryId(), content: `${lang === 'en' ? 'Slip done' : 'Zettel erledigt'}: ${n.text.trim().replace(/\s+/g, ' ')}` });
  }
  parkNotesRepo.save({ ...n, done: true, doneAt: now, achievementId, updatedAt: now });
}

/** Wieder öffnen: der Zettel liegt wieder in der Box, der „geschafft“-Eintrag geht mit. */
export function reopenSlip(id: string): void {
  const n = parkNotesRepo.getById(id);
  if (!n) return;
  if (n.achievementId) diaryRepo.remove(n.achievementId);
  parkNotesRepo.save({ ...n, done: false, doneAt: undefined, achievementId: undefined, updatedAt: new Date().toISOString() });
}
