import { createKeyValueStore } from '../../services/storage/keyValueStore';
import { createId } from '../../services/storage/repository';
import { saveOwnMedia } from '../../services/mediaStore';

/**
 * Dokumente und Fotos zum Sicherheitsplan (Vollmacht, Medikamentenplan, Foto vom Ausweis …).
 * Sie gehören zur Person – wie die persönlichen Angaben – und liegen nur auf diesem Gerät (Gerätespeicher).
 * `inPdf` entscheidet je Anhang, ob er ins PDF kommt; neu = ja.
 */
export interface PlanAttachment {
  id: string;
  mediaId: string;
  title: string;
  inPdf: boolean;
  addedAt: string;
}

export const PLAN_ATTACHMENTS_CHANGED = 'innerpath:plan-attachments-changed';
const store = createKeyValueStore<{ items: PlanAttachment[] }>('safety-attachments', { items: [] });

export const getPlanAttachments = (): PlanAttachment[] => store.get().items ?? [];
export function setPlanAttachments(items: PlanAttachment[]): void {
  store.set({ items });
  window.dispatchEvent(new Event(PLAN_ATTACHMENTS_CHANGED));
}

/** Foto/Scan verkleinern (lesbar bleiben: 1800 px) und im Gerätespeicher ablegen. */
export async function addPlanAttachment(file: File, fallbackTitle: string): Promise<PlanAttachment | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('image'));
      i.src = url;
    });
    const k = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k));
    c.height = Math.max(1, Math.round(img.height * k));
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
    if (!blob) return null;
    const ref = await saveOwnMedia(blob, file.name || 'Foto');
    if (!ref) return null;
    const base = (file.name || '').replace(/\.[a-z0-9]+$/i, '').trim();
    const att: PlanAttachment = {
      id: createId('att'),
      mediaId: ref.id,
      title: base && base.length <= 40 && !/^(img|image|dsc|pxl|photo)[-_ ]?\d+/i.test(base) ? base : fallbackTitle,
      inPdf: true,
      addedAt: new Date().toISOString(),
    };
    setPlanAttachments([...getPlanAttachments(), att]);
    return att;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
