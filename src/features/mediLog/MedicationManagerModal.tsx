import { useRef, useState } from 'react';
import { FavStar } from '../../components/ui/FavStar';
import { Plus, Pencil, Trash2, Check, Pipette, Camera } from 'lucide-react';
import { resizeImageFile } from '../../services/imageResize';
import { useSettings } from '../../state/SettingsContext';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { useT } from '../../i18n';
import { recurringMedicationsRepo } from './recurringMedicationsRepo';
import { savedMedicationsRepo, MEDICATION_COLOR_PALETTE, nextSuggestedColor } from './savedMedicationsRepo';
import { createId } from '../../services/storage/repository';
import { deleteEntries, deleteSaved, entriesOfSaved, restoreEntries } from './mediDelete';
import type { MediLogEntry } from '../../data/types';
import type { SavedMedication } from '../../data/types';

interface MedicationManagerModalProps {
  open: boolean;
  onClose: () => void;
  onChange: () => void;
  onAddAsRecurring?: (medication: SavedMedication) => void;
}

export function MedicationManagerModal({ open, onClose, onChange, onAddAsRecurring }: MedicationManagerModalProps) {
  const t = useT();
  const [medications, setMedications] = useState<SavedMedication[]>(() => savedMedicationsRepo.getAll());
  const [editing, setEditing] = useState<SavedMedication | null>(null);
  const { settings } = useSettings();
  const en = settings.language === 'en';
  const photoInput = useRef<HTMLInputElement>(null);
  function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    resizeImageFile(file, 700)
      .then((url) => setEditing((cur) => (cur ? { ...cur, photoDataUrl: url } : cur)))
      .catch(() => undefined);
  }

  const isNewMed = !!editing && !medications.some((m) => m.id === editing.id);
  const needsKind = !!editing && isNewMed && !editing.kind;

  function refresh() {
    const list = savedMedicationsRepo.getAll();
    setMedications(list);
    onChange();
  }

  function openNew() {
    setEditing({
      id: createId('med'),
      name: '',
      typicalDoseValue: undefined,
      typicalDoseUnit: 'mg',
      color: nextSuggestedColor(),
      createdAt: new Date().toISOString(),
    });
  }

  function save() {
    if (!editing || !editing.name.trim() || (!editing.kind && !medications.some((m) => m.id === editing.id))) return;
    savedMedicationsRepo.save(editing);
    const saved = editing;
    setEditing(null);
    refresh();
    // „Regelmedikation“ allein erinnert nicht – ohne Uhrzeit gibt es nichts, worauf die App fragen kann.
    // Deshalb geht es gleich weiter zur Uhrzeit (schließen = später).
    if (saved.kind === 'regular' && onAddAsRecurring && !recurringMedicationsRepo.getAll().some((r) => r.medicationId === saved.id)) {
      onAddAsRecurring(saved);
    }
  }

  /** what was just deleted – offered back for a moment ("Rückgängig") */
  const [undo, setUndo] = useState<{ label: string; run: () => void } | null>(null);
  const [armed, setArmed] = useState<{ id: string; what: 'med' | 'entries' } | null>(null);
  const [, bump] = useState(0);

  function removeMedication(m: SavedMedication) {
    const n = entriesOfSaved(m).length;
    const gone = deleteSaved(m);
    setArmed(null);
    refresh();
    setUndo({
      label: en ? `“${gone.name}” deleted${n ? ` – its ${n} entries are still there` : ''}.` : `„${gone.name}“ gelöscht${n ? ` – die ${n} Einträge dazu bleiben erhalten` : ''}.`,
      run: () => { savedMedicationsRepo.save(gone); setUndo(null); refresh(); },
    });
  }

  function removeAllEntries(m: SavedMedication) {
    const gone: MediLogEntry[] = deleteEntries(entriesOfSaved(m));
    setArmed(null);
    bump((x) => x + 1);
    onChange();
    setUndo({
      label: en ? `${gone.length} entries of “${m.name}” deleted – the medication itself stays.` : `${gone.length} Einträge von „${m.name}“ gelöscht – das Medikament selbst bleibt.`,
      run: () => { restoreEntries(gone); setUndo(null); bump((x) => x + 1); onChange(); },
    });
  }

  return (
    <Modal open={open} onClose={onClose} title={t.mediLog.manageMedications}>
      {editing ? (
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{t.mediLog.nameLabel}</span>
            <input
              autoFocus
              className="input"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
          </label>
          <div data-testid="med-kind">
            <span className="text-[13px] font-medium text-[var(--color-text-muted)] mb-1.5 block">{en ? 'Kind of medication' : 'Art der Medikation'}</span>
            <div className="grid grid-cols-2 gap-2" role="group">
              {([
                ['regular', en ? 'Regular medication' : 'Regelmedikation', en ? 'taken fixed, regularly' : 'fest, regelmäßig'],
                ['asNeeded', en ? 'As-needed medication' : 'Bedarfsmedikation', en ? 'only when needed' : 'nur bei Bedarf'],
              ] as const).map(([k, label, sub]) => {
                const on = editing.kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setEditing({ ...editing, kind: k })}
                    aria-pressed={on}
                    data-testid={`med-kind-${k}`}
                    className="rounded-[var(--radius-md)] border px-3 py-2.5 text-left min-h-[52px]"
                    style={{ borderColor: on ? 'var(--color-primary)' : 'var(--color-border-strong)', background: on ? 'var(--color-primary-soft)' : 'var(--color-surface)', borderWidth: on ? 2 : 1 }}
                  >
                    <span className="block text-[14px] text-[var(--color-text)]" style={{ fontWeight: on ? 600 : 400 }}>{label}</span>
                    <span className="block text-[11.5px] text-[var(--color-text-muted)]">{sub}</span>
                  </button>
                );
              })}
            </div>
            {needsKind && <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5" data-testid="med-kind-hint">{en ? 'Please choose one of the two.' : 'Bitte wähle eins von beiden.'}</p>}
          </div>
          <div className="flex gap-2">
            <label className="flex flex-col gap-1.5 flex-1">
              <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{t.mediLog.typicalDoseLabel}</span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min={0}
                className="input"
                value={editing.typicalDoseValue ?? ''}
                onChange={(e) =>
                  setEditing({ ...editing, typicalDoseValue: e.target.value === '' ? undefined : Number(e.target.value) })
                }
                placeholder="2"
              />
            </label>
            <label className="flex flex-col gap-1.5" style={{ width: 110 }}>
              <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{t.mediLog.unitLabel}</span>
              <input
                className="input"
                list="medi-log-units"
                value={editing.typicalDoseUnit ?? ''}
                onChange={(e) => setEditing({ ...editing, typicalDoseUnit: e.target.value })}
                placeholder="mg"
              />
            </label>
          </div>
          <div>
            <span className="text-[13px] font-medium text-[var(--color-text-muted)] mb-1.5 block">{t.mediLog.colorLabel}</span>
            <div className="flex flex-wrap gap-2 items-center">
              {MEDICATION_COLOR_PALETTE.map((c) => (
                <button
                  key={c}
                  onClick={() => setEditing({ ...editing, color: c })}
                  aria-label={c}
                  className="w-11 h-11 rounded-full flex items-center justify-center"
                  style={{ background: c, outline: editing.color === c ? '2.5px solid var(--color-text)' : 'none', outlineOffset: 2 }}
                >
                  {editing.color === c && <Check size={15} color="#fff" />}
                </button>
              ))}
              <label
                className="w-9 h-9 rounded-full flex items-center justify-center relative overflow-hidden cursor-pointer"
                style={{
                  background: MEDICATION_COLOR_PALETTE.includes(editing.color) ? 'var(--color-surface-muted)' : editing.color,
                  outline: !MEDICATION_COLOR_PALETTE.includes(editing.color) ? '2.5px solid var(--color-text)' : '1.5px dashed var(--color-border-strong)',
                  outlineOffset: 2,
                }}
                aria-label={t.mediLog.customColorLabel}
              >
                {!MEDICATION_COLOR_PALETTE.includes(editing.color) ? (
                  <Check size={15} color="#fff" />
                ) : (
                  <Pipette size={15} className="text-[var(--color-text-muted)]" />
                )}
                <input
                  type="color"
                  value={editing.color}
                  onChange={(e) => setEditing({ ...editing, color: e.target.value })}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  aria-hidden="true"
                />
              </label>
            </div>
            <p className="text-[11px] text-[var(--color-text-faint)] mt-1.5">{t.mediLog.customColorHint}</p>
          </div>
          {/* Foto der Verpackung (freiwillig) */}
          <div data-testid="med-photo-block">
            <span className="text-[13px] font-medium text-[var(--color-text-muted)] mb-1.5 block">{en ? 'Photo of the package (optional)' : 'Foto der Verpackung (freiwillig)'}</span>
            <div className="flex items-center gap-3">
              {editing.photoDataUrl && <img src={editing.photoDataUrl} alt="" className="w-20 h-20 rounded-[var(--radius-md)] object-cover" data-testid="med-photo-preview" />}
              <div className="flex flex-col gap-1">
                <button type="button" onClick={() => photoInput.current?.click()} data-testid="med-photo-add" className="flex items-center gap-1.5 text-[13px] text-[var(--color-primary)] self-start hit44">
                  <Camera size={14} /> {editing.photoDataUrl ? (en ? 'Choose another photo' : 'Anderes Foto') : (en ? 'Add a photo' : 'Foto hinzufügen')}
                </button>
                {editing.photoDataUrl && (
                  <button type="button" onClick={() => setEditing({ ...editing, photoDataUrl: undefined })} className="flex items-center gap-1.5 text-[13px] text-[var(--color-text-muted)] self-start hit44">
                    <Trash2 size={13} /> {en ? 'Remove photo' : 'Foto entfernen'}
                  </button>
                )}
              </div>
            </div>
            <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={pickPhoto} data-testid="med-photo-input" />
          </div>
          {onAddAsRecurring && medications.some((m) => m.id === editing.id) && (
            <button
              onClick={() => onAddAsRecurring(editing)}
              className="text-[13px] text-[var(--color-primary)] text-left"
            >
              {t.mediLog.addAsRecurring}
            </button>
          )}
          <div className="flex gap-2">
            <Button fullWidth onClick={save} disabled={!editing.name.trim() || needsKind}>
              {t.common.save}
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              {t.common.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <Button fullWidth icon={<Plus size={16} />} onClick={openNew}>
            {t.mediLog.addMedication}
          </Button>
          {undo && (
            <div className="rounded-[var(--radius-md)] p-3 text-[13px] flex items-center gap-3" style={{ background: 'var(--color-primary-soft)' }} role="status" data-testid="med-undo">
              <span className="flex-1">{undo.label}</span>
              <button type="button" onClick={undo.run} className="underline underline-offset-2 text-[var(--color-primary)] min-h-[44px] inline-flex items-center shrink-0" data-testid="med-undo-run">{en ? 'Undo' : 'Rückgängig'}</button>
            </div>
          )}
          {medications.length === 0 ? (
            <p className="text-[13px] text-[var(--color-text-faint)]">{t.mediLog.noMedicationsSaved}</p>
          ) : (
            <div className="flex flex-col gap-2">
              {medications.map((m) => (
                <div key={m.id} className="rounded-[var(--radius-lg)] border border-[var(--color-border)]" data-testid="med-row">
                <div className="flex items-center gap-3 p-3">
                  {m.photoDataUrl ? (
                    <img src={m.photoDataUrl} alt="" className="w-10 h-10 rounded-[var(--radius-md)] object-cover flex-shrink-0" style={{ outline: `2px solid ${m.color}`, outlineOffset: 1 }} />
                  ) : (
                    <span className="w-3.5 h-3.5 rounded-full flex-shrink-0" style={{ background: m.color }} />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] text-[var(--color-text)]">
                      {m.name}
                      {m.kind && (
                        <span className="ml-2 align-middle text-[10.5px] uppercase tracking-wide rounded-full px-2 py-0.5" style={{ background: m.kind === 'asNeeded' ? 'color-mix(in srgb, var(--color-accent-clay, #C1683F) 18%, transparent)' : 'var(--color-primary-soft)', color: 'var(--color-text)' }} data-testid={`med-kind-badge-${m.kind}`}>
                          {m.kind === 'asNeeded' ? (en ? 'As needed' : 'Bei Bedarf') : en ? 'Regular' : 'Regel'}
                        </span>
                      )}
                    </p>
                    {m.typicalDoseValue != null && (
                      <p className="text-[12px] text-[var(--color-text-faint)]">
                        {t.mediLog.typicalDoseHint.replace('{value}', String(m.typicalDoseValue)).replace('{unit}', m.typicalDoseUnit ?? '')}
                      </p>
                    )}
                  </div>
                  <FavStar kind="medication" id={m.id} size={16} className="!w-8 !h-8 hit44" testId="med-fav" />
                  <button onClick={() => setEditing(m)} aria-label={t.common.edit} className="p-1.5 text-[var(--color-text-muted)] hit44">
                    <Pencil size={14} />
                  </button>
                </div>
                {(() => {
                  const count = entriesOfSaved(m).length;
                  const isArmed = armed?.id === m.id ? armed.what : null;
                  return (
                    <div className="-mt-1 mb-1 px-3 pb-2 flex flex-col gap-1.5" data-testid="med-delete-area">
                      {isArmed === 'entries' ? (
                        <div className="rounded-[var(--radius-md)] p-3 text-[13px] flex flex-col gap-2" style={{ background: 'var(--color-surface-muted)' }}>
                          <p>{en ? `Delete all ${count} entries of “${m.name}”? The medication itself stays (and so does its photo and colour).` : `Alle ${count} Einträge von „${m.name}“ löschen? Das Medikament selbst bleibt erhalten (mit Foto und Farbe).`}</p>
                          <div className="flex gap-3 flex-wrap">
                            <button type="button" onClick={() => removeAllEntries(m)} className="text-[var(--color-danger)] underline underline-offset-2 min-h-[44px] inline-flex items-center" data-testid="med-delete-entries-yes">{en ? 'Yes, delete the entries' : 'Ja, Einträge löschen'}</button>
                            <button type="button" onClick={() => setArmed(null)} className="underline underline-offset-2 min-h-[44px] inline-flex items-center">{en ? 'No' : 'Nein'}</button>
                          </div>
                        </div>
                      ) : isArmed === 'med' ? (
                        <div className="rounded-[var(--radius-md)] p-3 text-[13px] flex flex-col gap-2" style={{ background: 'var(--color-surface-muted)' }}>
                          <p>{en ? `Delete the medication “${m.name}”? Its ${count} entries stay as they are.` : `Das Medikament „${m.name}“ löschen? Die ${count} Einträge dazu bleiben erhalten.`}</p>
                          <div className="flex gap-3 flex-wrap">
                            <button type="button" onClick={() => removeMedication(m)} className="text-[var(--color-danger)] underline underline-offset-2 min-h-[44px] inline-flex items-center" data-testid="med-delete-yes">{en ? 'Yes, delete the medication' : 'Ja, Medikament löschen'}</button>
                            <button type="button" onClick={() => setArmed(null)} className="underline underline-offset-2 min-h-[44px] inline-flex items-center">{en ? 'No' : 'Nein'}</button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col items-start gap-1 text-[13px]">
                          <button type="button" onClick={() => setArmed({ id: m.id, what: 'med' })} className="flex items-center gap-1.5 text-[var(--color-danger)] min-h-[44px] inline-flex items-center" data-testid="med-delete">
                            <Trash2 size={13} /> {en ? 'Delete medication' : 'Medikament löschen'}
                          </button>
                          <button type="button" disabled={count === 0} onClick={() => setArmed({ id: m.id, what: 'entries' })} className="flex items-center gap-1.5 text-[var(--color-text-muted)] min-h-[44px] inline-flex items-center disabled:opacity-40" data-testid="med-delete-entries">
                            <Trash2 size={13} /> {en ? `Delete all entries (${count})` : `Alle Einträge löschen (${count})`}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
