import { networkRepo } from './networkRepo';
import { networkCategoriesStore, centerNodeStore, DEFAULT_CENTER_NODE } from './networkCategories';
import { networkSnapshotPng } from './networkSnapshot';
import { blobToDataUrl } from '../../services/snapshot';

/** true if the person has put at least one real element (not just a marked example) into the net */
export const hasOwnNetwork = () => networkRepo.getAll().some((e) => !e.isExample);

/** The safety net as a finished picture (data URL) for the safety plan PDF – only the person's own elements. */
export async function networkImageForPlan(lang: 'de' | 'en'): Promise<string | undefined> {
  try {
    const entries = networkRepo.getAll().filter((e) => !e.isExample);
    if (entries.length === 0) return undefined;
    const raw = centerNodeStore.get() ?? DEFAULT_CENTER_NODE;
    const centerNode = raw.label === DEFAULT_CENTER_NODE.label && lang === 'en' ? { ...raw, label: 'ME' } : raw;
    const blob = await networkSnapshotPng({
      entries,
      categories: networkCategoriesStore.get(),
      centerNode,
      labels: { title: '', subtitle: '', legendTitle: '', exportedOn: '' },
      lang,
      formatDate: (iso: string) => iso,
    });
    if (!blob) return undefined;
    const url = await blobToDataUrl(blob);
    const probe = new Image();
    probe.src = url;
    await probe.decode().catch(() => {});
    return url;
  } catch {
    return undefined;
  }
}
