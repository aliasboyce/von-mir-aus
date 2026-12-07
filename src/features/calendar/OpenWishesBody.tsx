import { useState } from 'react';
import { Check, Trash2, CalendarDays, Package, Undo2 } from 'lucide-react';
import { markMailRead, type MailItem } from '../../services/mailbox';
import { useL } from '../projects/useL';
import { dayKey, wishesRepo, wishIntentsOf, type Wish } from './calendarRepo';
import { parkNotesRepo } from '../parkbox/parkboxRepo';
import { newSlip } from '../parkbox/slipAttach';
import { notifySlipsChanged } from '../parkbox/slipDelivery';

/** Wishes ("Ich will …") that stayed open on earlier days — offered gently the next morning. */
export function isOpenWishesMail(m: MailItem): boolean {
  return m.kind === 'reminder' && (!!m.payload?.wishDays || !!m.payload?.wishIds);
}

/** Open wishes of the given days: not ticked, and not the ones the person marked "mag ich nicht / kann ich nicht". */
export function openWishesOn(days: string[]): Wish[] {
  return wishesRepo
    .getAll()
    .filter((w) => days.includes(w.day) && !w.done && !wishIntentsOf(w).some((k) => k === 'machnicht' || k === 'kannnicht'))
    .sort((a, b) => a.day.localeCompare(b.day) || a.createdAt.localeCompare(b.createdAt));
}

type Handled = { label: string; undo: () => void };

/**
 * The inline body of the "von gestern" message: every open wish with four calm choices —
 * done, delete, give it another day in the calendar, or park it in the Parkbox. Nothing is forced:
 * each choice can be taken back, and just leaving the message changes nothing.
 */
export function OpenWishesBody({ mail }: { mail: MailItem }) {
  const { L, lang } = useL();
  const days = (mail.payload?.wishDays ?? '').split(',').filter(Boolean);
  const wishIds = (mail.payload?.wishIds ?? '').split(',').filter(Boolean);
  // wishes that were open when the message was read; handled ones stay visible with an "undo"
  const [ids] = useState(() => (wishIds.length > 0
    ? wishIds.map((id) => wishesRepo.getById(id)).filter((w): w is Wish => !!w && !w.done).map((w) => w.id)
    : openWishesOn(days).map((w) => w.id)));
  const [handled, setHandled] = useState<Record<string, Handled>>({});
  const [moving, setMoving] = useState<string | null>(null);
  const [date, setDate] = useState('');
  const locale = lang === 'en' ? 'en-US' : 'de-DE';
  const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit' });
  const today = dayKey(new Date());
  const tomorrow = dayKey(new Date(Date.now() + 24 * 3600 * 1000));

  const mark = (id: string, h: Handled) => setHandled((cur) => ({ ...cur, [id]: h }));
  const unmark = (id: string) => setHandled((cur) => { const n = { ...cur }; delete n[id]; return n; });

  function done(w: Wish) {
    wishesRepo.save({ ...w, done: true });
    mark(w.id, { label: L('✓ Hab ich erledigt', '✓ Done'), undo: () => { wishesRepo.save(w); unmark(w.id); } });
  }
  function del(w: Wish) {
    wishesRepo.remove(w.id);
    mark(w.id, { label: L('Gelöscht', 'Deleted'), undo: () => { wishesRepo.save(w); unmark(w.id); } });
  }
  function moveTo(w: Wish, d: string) {
    if (!d) return;
    wishesRepo.save({ ...w, day: d, carryCount: 0 });
    setMoving(null);
    mark(w.id, { label: L(`Neuer Tag: ${fmt(d)}`, `New day: ${fmt(d)}`), undo: () => { wishesRepo.save(w); unmark(w.id); } });
  }
  function park(w: Wish) {
    const slip = newSlip(w.text, 'park');
    parkNotesRepo.save(slip);
    wishesRepo.remove(w.id);
    notifySlipsChanged();
    mark(w.id, { label: L('In der Parkbox', 'In the Parkbox'), undo: () => { parkNotesRepo.remove(slip.id); notifySlipsChanged(); wishesRepo.save(w); unmark(w.id); } });
  }

  const pill = 'inline-flex items-center gap-1 rounded-full border border-[var(--color-border-strong)] px-3 py-1.5 text-[12.5px] text-[var(--color-text)] hit44';

  if (ids.length === 0) return <p className="text-[12.5px] text-[var(--color-text-faint)] mt-2">{L('Hier ist nichts mehr offen.', 'Nothing is open here any more.')}</p>;
  const snapshot = (id: string) => wishesRepo.getById(id);

  return (
    <div className="flex flex-col gap-2 mt-2.5" data-testid="open-wishes">
      {ids.map((id) => {
        const h = handled[id];
        const w = snapshot(id);
        if (h) {
          return (
            <div key={id} className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-2 text-[12.5px] text-[var(--color-text-muted)]" style={{ background: 'var(--color-surface)' }} data-testid="open-wish-handled">
              <span>{h.label}</span>
              <button type="button" onClick={h.undo} className="inline-flex items-center gap-1 text-[var(--color-primary)] hit44" data-testid="open-wish-undo"><Undo2 size={13} />{L('Zurück', 'Undo')}</button>
            </div>
          );
        }
        if (!w) return null;
        return (
          <div key={id} className="rounded-[var(--radius-md)] p-3" style={{ background: 'var(--color-surface)' }} data-testid="open-wish">
            <p className="text-[11px] text-[var(--color-text-faint)]">{(() => {
              const from = w.carriedFrom ?? w.day;
              if (from === today) return L('heute', 'today');
              return from === dayKey(new Date(Date.now() - 24 * 3600 * 1000)) ? L('seit gestern', 'since yesterday') : `${L('seit', 'since')} ${fmt(from)}`;
            })()}</p>
            <p className="text-[14px] text-[var(--color-text)] leading-snug mb-2">{w.text}</p>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => done(w)} className={pill} data-testid="open-wish-done"><Check size={13} />{L('Hab ich erledigt', 'Done already')}</button>
              <button type="button" onClick={() => { setMoving(moving === w.id ? null : w.id); setDate(''); }} className={pill} aria-expanded={moving === w.id} data-testid="open-wish-move"><CalendarDays size={13} />{L('Anderer Tag', 'Another day')}</button>
              <button type="button" onClick={() => park(w)} className={pill} data-testid="open-wish-park"><Package size={13} />{L('In die Parkbox', 'To the Parkbox')}</button>
              <button type="button" onClick={() => del(w)} className={`${pill} !text-[var(--color-text-muted)]`} data-testid="open-wish-delete"><Trash2 size={13} />{L('Löschen', 'Delete')}</button>
            </div>
            {moving === w.id && (
              <div className="flex flex-wrap items-center gap-2 mt-2" data-testid="open-wish-moving">
                <button type="button" onClick={() => moveTo(w, today)} className={pill}>{L('Heute', 'Today')}</button>
                <button type="button" onClick={() => moveTo(w, tomorrow)} className={pill}>{L('Morgen', 'Tomorrow')}</button>
                <input type="date" className="input !w-auto" min={today} value={date} onChange={(e) => setDate(e.target.value)} aria-label={L('Neuer Tag', 'New day')} data-testid="open-wish-date" />
                <button type="button" disabled={!date} onClick={() => moveTo(w, date)} className={`${pill} disabled:opacity-40`} data-testid="open-wish-date-ok">{L('Dorthin', 'Move there')}</button>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" onClick={() => markMailRead(mail.id)} className="self-start text-[12.5px] text-[var(--color-text-muted)] underline underline-offset-2 hit44" data-testid="open-wishes-later">{L('Das hilft gerade nicht – lass es so', 'Not helpful right now – leave it as it is')}</button>
    </div>
  );
}
