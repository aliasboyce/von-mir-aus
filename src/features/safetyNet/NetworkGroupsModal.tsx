import { useEffect, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { createId } from '../../services/storage/repository';
import { useSettings } from '../../state/SettingsContext';
import type { NetworkEntry } from '../../data/types';
import { GROUP_COLORS, GROUP_SYMBOLS, groupsFor, networkGroupsRepo, type NetworkGroup } from './networkGroups';

/**
 * Gruppen im Netz: Menschen markieren, die ohnehin miteinander in Kontakt sind oder zusammenarbeiten.
 * Ein Symbol, ein Name, eine Farbe – kein Linien-Wirrwarr. Das Netz zeigt dann einen weichen Schimmer um die Gruppe.
 */
export function NetworkGroupsModal({
  open,
  onClose,
  entries,
  focusId,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  entries: NetworkEntry[];
  /** beim Öffnen gleich diese Gruppe bearbeiten */
  focusId?: string | null;
  onChanged: () => void;
}) {
  const en = useSettings().settings.language === 'en';
  const [groups, setGroups] = useState<NetworkGroup[]>([]);
  const [draft, setDraft] = useState<NetworkGroup | null>(null);

  const reload = () => setGroups(groupsFor(new Set(entries.map((e) => e.id))));
  useEffect(() => {
    if (!open) return;
    reload();
    const g = focusId ? networkGroupsRepo.getById(focusId) : null;
    setDraft(g ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, focusId]);

  const startNew = () => {
    const now = new Date().toISOString();
    setDraft({ id: createId('grp'), name: '', symbol: GROUP_SYMBOLS[0], color: GROUP_COLORS[groups.length % GROUP_COLORS.length], memberIds: [], createdAt: now, updatedAt: now });
  };
  const save = () => {
    if (!draft || !draft.name.trim() || draft.memberIds.length < 1) return;
    networkGroupsRepo.save({ ...draft, name: draft.name.trim(), updatedAt: new Date().toISOString() });
    setDraft(null);
    reload();
    onChanged();
  };
  const remove = () => {
    if (!draft) return;
    networkGroupsRepo.remove(draft.id);
    setDraft(null);
    reload();
    onChanged();
  };
  const toggleMember = (id: string) => draft && setDraft({ ...draft, memberIds: draft.memberIds.includes(id) ? draft.memberIds.filter((x) => x !== id) : [...draft.memberIds, id] });
  const people = [...entries].sort((a, b) => Number(b.category === 'person') - Number(a.category === 'person') || a.name.localeCompare(b.name));

  return (
    <Modal open={open} onClose={onClose} title={en ? 'Groups' : 'Gruppen'} subtitle={en ? 'People who are in contact with each other anyway – marked with one symbol instead of many lines.' : 'Menschen, die ohnehin miteinander in Kontakt sind – mit einem Symbol markiert statt mit vielen Linien.'}>
      {!draft ? (
        <div className="flex flex-col gap-3" data-testid="groups-list">
          {groups.length === 0 && <p className="text-[13.5px] text-[var(--color-text-muted)] leading-relaxed">{en ? 'No group yet. E.g. “Team at the clinic”, “Flat share”, “Siblings”.' : 'Noch keine Gruppe. Zum Beispiel „Team in der Klinik“, „WG“, „Geschwister“.'}</p>}
          {groups.map((g) => (
            <button key={g.id} type="button" onClick={() => setDraft(networkGroupsRepo.getById(g.id) ?? g)} className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] px-3.5 py-3 text-left min-h-[56px]" style={{ borderLeft: `6px solid ${g.color}` }} data-testid="group-row">
              <span className="text-[22px]">{g.symbol}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] text-[var(--color-text)]">{g.name}</span>
                <span className="block text-[12.5px] text-[var(--color-text-faint)] truncate">{g.memberIds.map((id) => entries.find((e) => e.id === id)?.name).filter(Boolean).join(', ')}</span>
              </span>
            </button>
          ))}
          <button type="button" onClick={startNew} className="h-12 rounded-full border border-[var(--color-border-strong)] flex items-center justify-center gap-2 text-[14.5px]" data-testid="group-new"><Plus size={17} />{en ? 'New group' : 'Neue Gruppe'}</button>
        </div>
      ) : (
        <div className="flex flex-col gap-4" data-testid="group-edit">
          <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={en ? 'Name, e.g. Team at the clinic' : 'Name, z. B. Team in der Klinik'} aria-label={en ? 'Group name' : 'Name der Gruppe'} data-testid="group-name" />
          <div>
            <p className="text-[13px] text-[var(--color-text-muted)] mb-1.5">{en ? 'Symbol' : 'Symbol'}</p>
            <div className="flex flex-wrap gap-1.5">
              {GROUP_SYMBOLS.map((s) => (
                <button key={s} type="button" onClick={() => setDraft({ ...draft, symbol: s })} aria-pressed={draft.symbol === s} className="w-11 h-11 rounded-full text-[20px] flex items-center justify-center" style={{ background: draft.symbol === s ? 'var(--color-primary-soft)' : 'var(--color-surface-muted)', outline: draft.symbol === s ? '2px solid var(--color-primary)' : 'none' }}>{s}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-[13px] text-[var(--color-text-muted)] mb-1.5">{en ? 'Colour' : 'Farbe'}</p>
            <div className="flex flex-wrap gap-1.5">
              {GROUP_COLORS.map((c) => (
                <button key={c} type="button" onClick={() => setDraft({ ...draft, color: c })} aria-label={c} aria-pressed={draft.color === c} className="w-11 h-11 rounded-full flex items-center justify-center">
                  <span className="block w-8 h-8 rounded-full" style={{ background: c, outline: draft.color === c ? '2.5px solid var(--color-primary)' : 'none', outlineOffset: 2 }} />
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-[13px] text-[var(--color-text-muted)] mb-1.5">{en ? 'Who belongs to it?' : 'Wer gehört dazu?'}</p>
            <div className="flex flex-col gap-1 max-h-[34vh] overflow-y-auto">
              {people.map((p) => (
                <label key={p.id} className="flex items-center gap-3 min-h-[44px] px-2 rounded-lg cursor-pointer">
                  <input type="checkbox" className="w-5 h-5" checked={draft.memberIds.includes(p.id)} onChange={() => toggleMember(p.id)} data-testid="group-member" />
                  <span className="text-[14.5px] text-[var(--color-text)]">{p.name}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={save} disabled={!draft.name.trim() || draft.memberIds.length < 1} className="flex-1 h-12 rounded-full text-white flex items-center justify-center gap-2 disabled:opacity-40" style={{ background: 'var(--color-primary)' }} data-testid="group-save"><Check size={17} />{en ? 'Save' : 'Speichern'}</button>
            <button type="button" onClick={() => setDraft(null)} className="h-12 px-4 text-[14px] text-[var(--color-text-muted)]">{en ? 'Back' : 'Zurück'}</button>
          </div>
          {networkGroupsRepo.getById(draft.id) && (
            <button type="button" onClick={remove} className="self-start min-h-[44px] inline-flex items-center gap-1.5 text-[13.5px] text-[var(--color-danger)] underline underline-offset-2" data-testid="group-delete"><Trash2 size={15} />{en ? 'Remove group (people stay)' : 'Gruppe entfernen (die Personen bleiben)'}</button>
          )}
        </div>
      )}
    </Modal>
  );
}
