import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { EditableTextList } from '../../components/shared/EditableTextList';
import { useL } from '../projects/useL';
import { appointmentsRepo, type Appointment, type TakeAlongItem } from './calendarRepo';
import { createId } from '../../services/storage/repository';

const newTake = (text: string): TakeAlongItem => ({ id: createId('take'), text, done: false });

/** Im Termin-Formular: aufschreiben, was mitgenommen werden soll – unter jedem Punkt ein „+“, Antippen = bearbeiten, Haken = eingepackt. */
export function TakeAlongEditor({ value, onChange }: { value: TakeAlongItem[]; onChange: (v: TakeAlongItem[]) => void }) {
  const { L } = useL();
  const [text, setText] = useState('');
  const add = () => {
    const tx = text.trim();
    if (!tx) return;
    onChange([...value, newTake(tx)]);
    setText('');
  };
  return (
    <div className="flex flex-col gap-1.5" data-testid="appt-take-along">
      <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Mitnehmen', 'Take along')}</span>
      {value.length > 0 && (
        <EditableTextList
          items={value}
          onChange={(next) => onChange(next)}
          makeItem={newTake}
          testId="appt-take-list"
          renderText={(it) => (
            <>
              <span aria-hidden className="text-[var(--color-text-faint)]">{it.done ? '☑' : '☐'}</span>
              <span className="break-words min-w-0" style={{ textDecoration: it.done ? 'line-through' : 'none', opacity: it.done ? 0.7 : 1 }}>{it.text}</span>
            </>
          )}
          renderExtra={(it) => (
            <button type="button" onClick={() => onChange(value.map((x) => (x.id === it.id ? { ...x, done: !x.done } : x)))} aria-pressed={it.done} className="mt-1 ml-5 inline-flex items-center gap-1 rounded-full px-2.5 min-h-[30px] text-[11.5px] border border-[var(--color-border-strong)] text-[var(--color-text-muted)]" data-testid="appt-take-tick">
              <Check size={12} />{it.done ? L('eingepackt', 'packed') : L('eingepackt?', 'packed?')}
            </button>
          )}
        />
      )}
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input className="input flex-1 min-w-0" value={text} onChange={(e) => setText(e.target.value)} placeholder={L('Was soll mit? z. B. Versichertenkarte …', 'What to take? e.g. insurance card …')} enterKeyHint="next" data-testid="appt-take-input" />
        <button type="submit" disabled={!text.trim()} className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }} aria-label={L('Hinzufügen', 'Add')} data-testid="appt-take-add"><Plus size={18} /></button>
      </form>
    </div>
  );
}

/** Auf der Terminkarte: nur abhaken – ein Tipp, rückgängig durch erneutes Tippen. */
export function TakeAlongTicks({ appointment, onChanged }: { appointment: Appointment; onChanged: () => void }) {
  const { L } = useL();
  const items = appointment.takeAlong ?? [];
  if (items.length === 0) return null;
  const toggle = (id: string) => {
    appointmentsRepo.save({ ...appointment, takeAlong: items.map((x) => (x.id === id ? { ...x, done: !x.done } : x)), updatedAt: new Date().toISOString() });
    onChanged();
  };
  const left = items.filter((x) => !x.done).length;
  return (
    <div className="mt-1.5 rounded-[var(--radius-md)] px-3 py-2" style={{ background: 'var(--color-surface-muted)' }} data-testid="appt-take-card">
      <p className="text-[11.5px] text-[var(--color-text-faint)] mb-1">{L('Mitnehmen', 'Take along')}{left === 0 ? ` · ${L('alles eingepackt', 'all packed')}` : ''}</p>
      <div className="flex flex-col">
        {items.map((it) => (
          <button key={it.id} type="button" onClick={() => toggle(it.id)} aria-pressed={it.done} className="flex items-center gap-2 text-left min-h-[40px] text-[13.5px] text-[var(--color-text)]" data-testid="appt-take-row">
            <span aria-hidden className="w-5 h-5 shrink-0 rounded-md border flex items-center justify-center" style={it.done ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'var(--color-border-strong)' }}>{it.done && <Check size={13} />}</span>
            <span style={{ textDecoration: it.done ? 'line-through' : 'none', opacity: it.done ? 0.65 : 1 }}>{it.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
