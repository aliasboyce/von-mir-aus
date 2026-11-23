import { useMemo, useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { useL } from '../projects/useL';
import { createId } from '../../services/storage/repository';
import { calendarBookmarksRepo, getReminderRules, offsetLabel, type CalendarBookmark } from './calendarRepo';
import { getAppLinkGroups, type AppLinkOption } from './appLinks';

const REMIND_CHOICES: (number | null)[] = [null, 0, 15, 60, 1440];

/**
 * „Lesezeichen einfügen“: ein Tag + eine Uhrzeit, dazu ein Link zu irgendetwas in der App
 * (Ressource, Tagebuch, Projekt, Medikament, jede Seite …). Zur Uhrzeit liegt ein Hinweis mit „Öffnen“ im Postfach.
 * Alles ist jederzeit änderbar und löschbar.
 */
export function BookmarkSheet({ day, existing, onClose, onSaved }: { day: string; existing?: CalendarBookmark; onClose: () => void; onSaved: () => void }) {
  const { L, lang } = useL();
  const groups = useMemo(() => getAppLinkGroups(lang), [lang]);
  const [date, setDate] = useState(existing?.day ?? day);
  const [time, setTime] = useState(existing?.time ?? '10:00');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [remind, setRemind] = useState<number | null>(existing ? existing.remind : (() => { const r = getReminderRules().bookmarks; return r.enabled && r.offsets.length ? r.offsets[r.offsets.length - 1] : null; })());
  const [target, setTarget] = useState<{ path: string; label: string; emoji: string } | null>(existing ? { path: existing.path, label: existing.targetLabel, emoji: existing.emoji ?? '🔖' } : null);
  const [groupId, setGroupId] = useState(groups[0]?.id ?? '');
  const [q, setQ] = useState('');
  const group = groups.find((g) => g.id === groupId);
  const needle = q.trim().toLowerCase();
  const shown: AppLinkOption[] = needle
    ? groups.flatMap((g) => g.options).filter((o) => o.label.toLowerCase().includes(needle)).slice(0, 40)
    : group?.options ?? [];

  const save = () => {
    if (!target) return;
    const b: CalendarBookmark = {
      id: existing?.id ?? createId('calbm'),
      title: title.trim() || target.label,
      day: date,
      time,
      path: target.path,
      targetLabel: target.label,
      emoji: target.emoji,
      note: note.trim() || undefined,
      remind,
      delivered: existing && existing.day === date && existing.time === time && existing.remind === remind ? existing.delivered : undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    calendarBookmarksRepo.save(b);
    onSaved();
  };

  return (
    <Modal open onClose={onClose} title={existing ? L('Lesezeichen ändern', 'Edit bookmark') : L('Lesezeichen einfügen', 'Add a bookmark')}>
      <div className="flex flex-col gap-4 pb-2" data-testid="bm-sheet">
        <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed">{L('Du legst fest, wann dich etwas in der App wieder abholen soll – ein Tipp, und du bist dort.', 'You decide when something in the app should pick you up again – one tap and you are there.')}</p>

        <div>
          <span className="block text-[13px] font-medium text-[var(--color-text-muted)] mb-1.5">{L('Wohin soll es führen?', 'Where should it lead?')}</span>
          {target ? (
            <div className="flex items-center gap-2 rounded-[var(--radius-md)] px-3 py-2.5" style={{ background: 'var(--color-primary-soft)' }} data-testid="bm-target">
              <span aria-hidden>{target.emoji}</span>
              <span className="flex-1 min-w-0 truncate text-[14.5px]">{target.label}</span>
              <button type="button" onClick={() => setTarget(null)} className="text-[12.5px] underline text-[var(--color-primary)] min-h-[36px]">{L('ändern', 'change')}</button>
            </div>
          ) : (
            <div data-testid="bm-picker">
              <input className="input mb-2" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Suchen …', 'Search …')} data-testid="bm-search" />
              {!needle && (
                <div className="flex gap-1.5 overflow-x-auto pb-2 mb-1">
                  {groups.map((g) => (
                    <button key={g.id} type="button" onClick={() => setGroupId(g.id)} aria-pressed={g.id === groupId} className="rounded-full px-3 min-h-[36px] text-[12.5px] border whitespace-nowrap shrink-0" style={g.id === groupId ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' } : { borderColor: 'var(--color-border-strong)', color: 'var(--color-text-muted)' }}>{g.emoji} {g.title}</button>
                  ))}
                </div>
              )}
              <div className="flex flex-col gap-1.5 max-h-[260px] overflow-y-auto">
                {shown.length === 0 && <p className="text-[13px] text-[var(--color-text-faint)]">{L('Nichts gefunden.', 'Nothing found.')}</p>}
                {shown.map((o) => (
                  <button key={`${o.id}-${o.path}`} type="button" onClick={() => setTarget({ path: o.path, label: o.label, emoji: o.emoji })} className="flex items-center gap-2.5 text-left rounded-[var(--radius-md)] px-3 py-2 min-h-[44px] border border-[var(--color-border)] bg-[var(--color-surface)]" data-testid="bm-option">
                    <span aria-hidden>{o.emoji}</span><span className="text-[14px] min-w-0 truncate">{o.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Name (sonst der Name des Ziels)', 'Name (otherwise the name of the target)')}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={target?.label ?? ''} data-testid="bm-title" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5"><span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Tag', 'Day')}</span><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} data-testid="bm-date" /></label>
          <label className="flex flex-col gap-1.5"><span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Uhrzeit', 'Time')}</span><input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} data-testid="bm-time" /></label>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Notiz (freiwillig)', 'Note (optional)')}</span>
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Hinweis im Postfach', 'Note in the mailbox')}</span>
          <div className="flex flex-wrap gap-1.5">
            {REMIND_CHOICES.map((m) => (
              <button key={String(m)} type="button" aria-pressed={remind === m} onClick={() => setRemind(m)} className="rounded-full px-3 min-h-[36px] text-[12.5px] border" style={remind === m ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'var(--color-border-strong)', color: 'var(--color-text-muted)' }}>
                {m === null ? L('keiner', 'none') : offsetLabel(m, lang)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <Button fullWidth onClick={save} disabled={!target || !date} data-testid="bm-save">{L('Speichern', 'Save')}</Button>
          <Button variant="ghost" onClick={onClose}>{L('Abbrechen', 'Cancel')}</Button>
        </div>
        {existing && (
          <button type="button" onClick={() => { if (window.confirm(L('Dieses Lesezeichen löschen?', 'Delete this bookmark?'))) { calendarBookmarksRepo.remove(existing.id); onSaved(); } }} className="text-[13px] text-[var(--color-danger)] text-center py-1" data-testid="bm-delete">{L('Lesezeichen löschen', 'Delete bookmark')}</button>
        )}
      </div>
    </Modal>
  );
}
