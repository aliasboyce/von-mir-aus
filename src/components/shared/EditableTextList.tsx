import { useState, type ReactNode } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { DragList } from './DragList';
import { useL } from '../../features/projects/useL';

export interface EditableText { id: string; text: string }

/**
 * Eigene Punkte (Sicherheitsplan, Notfallrucksack …): antippen = bearbeiten, Griff = an eine andere Stelle ziehen,
 * X = löschen. Alles wird sofort gemeldet; die Liste selbst hält keine Daten.
 */
export function EditableTextList<T extends EditableText>({
  items,
  onChange,
  renderExtra,
  textClassName = 'text-[13px] text-[var(--color-text-muted)]',
  testId,
  accent,
  renderText,
}: {
  items: T[];
  /** bekommt die komplette neue Liste (umsortiert / geändert / ohne gelöschten Punkt) */
  onChange: (next: T[], what: 'edit' | 'delete' | 'reorder') => void;
  renderExtra?: (item: T) => ReactNode;
  textClassName?: string;
  testId?: string;
  accent?: string;
  /** eigene Darstellung des Textes (z. B. Überschrift) */
  renderText?: (item: T) => ReactNode;
}) {
  const { L } = useL();
  const [editId, setEditId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const startEdit = (it: T) => { setEditId(it.id); setDraft(it.text); };
  const commit = () => {
    const text = draft.trim();
    const it = items.find((x) => x.id === editId);
    setEditId(null);
    if (!it || !text || text === it.text) return;
    onChange(items.map((x) => (x.id === it.id ? { ...x, text } : x)), 'edit');
  };

  return (
    <DragList
      items={items}
      testId={testId}
      itemTestId="editable-item"
      className="flex flex-col gap-1"
      itemClassName="rounded-xl bg-[var(--color-surface)]"
      onReorder={(next) => onChange(next, 'reorder')}
      renderItem={(it, { handle, dragging }) => (
        <div className="flex items-start" style={dragging ? { background: 'var(--color-surface)', borderRadius: 12 } : undefined}>
          {items.length > 1 ? handle : <span className="w-2 shrink-0" />}
          {editId === it.id ? (
            <form className="flex-1 min-w-0 flex items-center gap-1.5 py-1" onSubmit={(e) => { e.preventDefault(); commit(); }}>
              <input
                autoFocus
                className="input flex-1 min-w-0"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') setEditId(null); }}
                enterKeyHint="done"
                data-testid="editable-input"
              />
              <button type="submit" className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-white" style={{ background: accent ?? 'var(--color-primary)' }} aria-label={L('Speichern', 'Save')} data-testid="editable-save"><Check size={18} /></button>
              <button type="button" onClick={() => setEditId(null)} className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-[var(--color-text-muted)]" aria-label={L('Abbrechen', 'Cancel')} data-testid="editable-cancel"><X size={18} /></button>
            </form>
          ) : (
            <>
              <div className="flex-1 min-w-0 py-2.5">
                <button type="button" onClick={() => startEdit(it)} className={`w-full text-left flex items-start gap-1.5 ${textClassName}`} aria-label={L(`Bearbeiten: ${it.text}`, `Edit: ${it.text}`)} data-testid="editable-text">
                  {renderText ? renderText(it) : (
                    <>
                      <span aria-hidden className="text-[var(--color-text-faint)]">•</span>
                      <span className="break-words min-w-0">{it.text}</span>
                    </>
                  )}
                </button>
                {renderExtra?.(it)}
              </div>
              <button type="button" onClick={() => startEdit(it)} className="w-9 h-11 shrink-0 flex items-center justify-center text-[var(--color-text-faint)] no-print" aria-label={L('Bearbeiten', 'Edit')} data-testid="editable-edit"><Pencil size={14} /></button>
              <button type="button" onClick={() => onChange(items.filter((x) => x.id !== it.id), 'delete')} className="w-9 h-11 shrink-0 flex items-center justify-center text-[var(--color-text-faint)] hover:text-[var(--color-danger)] no-print" aria-label={L('Löschen', 'Delete')} data-testid="editable-delete"><X size={15} /></button>
            </>
          )}
        </div>
      )}
    />
  );
}
