import { createRepository } from '../../../services/storage/repository';

/**
 * Der Fundus: Dinge, die du dir merken willst (Screenshots, Fotos, Texte) – einfach hineinwerfen, ohne
 * Titel, ohne Ordnung. Alles Weitere (Verknüpfen, Sortieren) ist freiwillig und kann später kommen.
 * Bilder liegen verkleinert im Gerätespeicher (mediaStore); die Texterkennung läuft auf dem Gerät.
 */
export type FundusLinkKind = 'resource' | 'person' | 'project' | 'mindmap' | 'routine' | 'word';

export interface FundusLink {
  kind: FundusLinkKind;
  /** id der Sache (bei „word“: der Begriff selbst) */
  id: string;
  /** Beschriftung zum Zeitpunkt des Verknüpfens (falls die Sache später gelöscht wird) */
  label: string;
  /** nur bei „word“: Kapitel im Sammelalbum */
  chapter?: string;
}

export interface FundusItem {
  id: string;
  /** Bild (Gerätespeicher) und/oder eigener Text */
  mediaId?: string;
  text?: string;
  /** Text aus dem Bild (automatisch erkannt, von dir änderbar) */
  ocrText?: string;
  ocrState?: 'wartet' | 'laeuft' | 'fertig' | 'nichts' | 'fehler';
  /** deine Notiz dazu – freiwillig */
  note?: string;
  links?: FundusLink[];
  /** Größe des gespeicherten Bildes in Bytes (für die Speicheranzeige) */
  bytes?: number;
  /** zuletzt als „Fundstück“ gezeigt */
  shownAt?: string;
  createdAt: string;
  updatedAt: string;
}

export const fundusRepo = createRepository<FundusItem>('fundus-items');

export function fundusTitle(it: FundusItem, lang: 'de' | 'en' = 'de'): string {
  const firstLine = (s?: string) => (s ?? '').replace(/\s+/g, ' ').trim();
  const t = firstLine(it.note) || firstLine(it.text) || firstLine(it.ocrText);
  if (t) return t.length > 64 ? `${t.slice(0, 63).trimEnd()}…` : t;
  const d = new Date(it.createdAt).toLocaleDateString(lang === 'en' ? 'en-GB' : 'de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  return lang === 'en' ? `Picture from ${d}` : `Bild vom ${d}`;
}
