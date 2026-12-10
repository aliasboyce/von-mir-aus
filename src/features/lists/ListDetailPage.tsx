import { DragList } from '../../components/shared/DragList';
import { readableInk } from '../../services/contrast';
import { DuplicateHint } from '../../components/shared/DuplicateHint';
import { findSimilar } from '../../services/duplicates';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { X, Archive, ArchiveRestore, Check, Copy, Eye, EyeOff, Pencil, Pin, PinOff, Plus, RotateCcw, StickyNote } from 'lucide-react';
import { TopBar } from '../../components/navigation/TopBar';
import { HelpButton } from '../../components/navigation/HelpButton';
import { MoreMenu } from '../../components/ui/MoreMenu';
import { deleteOwnMedia } from '../../services/mediaStore';
import { bridgesRepo } from '../bridges/bridgesRepo';
import { resourcesRepo } from '../resources/resourcesRepo';
import { routinesRepo } from '../routines/routinesRepo';
import { projectsRepo } from '../projects/projectModel';
import { networkRepo } from '../safetyNet/networkRepo';
import { useToast } from '../budget/budgetUi';
import { useL } from '../projects/useL';
import { CopySheet, ItemSheet, ListEditSheet } from './ListSheets';
import { ListPhoto } from './ListPhoto';
import { Link } from 'react-router-dom';
import { RucksackIcon } from '../safetyPlan/RucksackIcon';
import { RucksackPlayButton, RucksackPlayer } from '../safetyPlan/RucksackPlayer';
import { finishPacking, forgetExtraRucksack, isMainRucksack, lastPackedOf } from '../safetyPlan/rucksackStore';
import { LINK_KIND_LABEL, LISTS_CHANGED, copyItemTo, listCategoriesStore, linksOfList, listsRepo, newHeading, newItem, newList, progress, removeList, saveList, type ListItem, type UserList } from './listsModel';

export function ListDetailPage() {
  const { id = '' } = useParams();
  const { L } = useL();
  const navigate = useNavigate();
  const [list, setList] = useState<UserList | undefined>(() => listsRepo.getById(id));
  const [fresh, setFresh] = useState('');
  const [addMode, setAddMode] = useState<'item' | 'heading'>('item');
  const [edit, setEdit] = useState(false);
  const [itemId, setItemId] = useState<string | null>(null);
  // „+“ unter einem Punkt: nach welchem Punkt eingefügt wird (bleibt offen für den nächsten)
  const [insertAfter, setInsertAfter] = useState<string | null>(null);
  const [insertText, setInsertText] = useState('');
  const [copyId, setCopyId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [toast, say] = useToast();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const f = () => setList(listsRepo.getById(id));
    window.addEventListener(LISTS_CHANGED, f);
    return () => window.removeEventListener(LISTS_CHANGED, f);
  }, [id]);

  if (!list) {
    return (
      <div className="animate-in">
        <TopBar />
        <div className="px-5 py-10 text-center text-[var(--color-text-muted)]" data-testid="list-missing">
          <p className="mb-4">{L('Diese Liste gibt es nicht (mehr).', 'This list does not exist (any more).')}</p>
          <button type="button" onClick={() => navigate('/listen')} className="h-11 px-5 rounded-full border border-[var(--color-border-strong)]">{L('Zu meinen Listen', 'To my lists')}</button>
        </div>
      </div>
    );
  }

  const check = list.kind === 'check';
  const put = (next: UserList) => setList(saveList(next));
  const setItems = (items: ListItem[]) => put({ ...list, items });
  const patch = (iid: string, f: (i: ListItem) => ListItem) => setItems(list.items.map((i) => (i.id === iid ? f(i) : i)));
  const add = () => {
    if (!fresh.trim()) return;
    setItems([...list.items, addMode === 'heading' ? newHeading(fresh) : newItem(fresh)]);
    setFresh('');
    input.current?.focus();
  };
  const insertHere = () => {
    const text = insertText.trim();
    if (!insertAfter) return;
    if (!text) { setInsertAfter(null); return; }
    const at = list.items.findIndex((x) => x.id === insertAfter);
    if (at < 0) { setInsertAfter(null); return; }
    const created = newItem(text);
    const arr = [...list.items];
    arr.splice(at + 1, 0, created);
    setItems(arr);
    setInsertAfter(created.id);
    setInsertText('');
  };
  const plusBtn = (i: ListItem) => (
    <button type="button" onClick={() => { setInsertAfter(insertAfter === i.id ? null : i.id); setInsertText(''); }} className="w-10 h-12 shrink-0 flex items-center justify-center text-[var(--color-primary)]" aria-label={L('Darunter einen neuen Punkt einfügen', 'Insert a new item below')} aria-expanded={insertAfter === i.id} data-testid="list-item-insert">
      <Plus size={18} />
    </button>
  );
  const insertForm = (i: ListItem) => insertAfter === i.id ? (
    <form className="flex items-center gap-1.5 px-3 pb-2.5" onSubmit={(e) => { e.preventDefault(); insertHere(); }} data-testid="list-insert-form">
      <input autoFocus className="input flex-1 min-w-0" value={insertText} onChange={(e) => setInsertText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setInsertAfter(null); }} placeholder={L('Neuer Punkt hier …', 'New item here …')} enterKeyHint="next" data-testid="list-insert-input" />
      <button type="submit" disabled={!insertText.trim()} className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }} aria-label={L('Einfügen', 'Insert')} data-testid="list-insert-save"><Check size={18} /></button>
      <button type="button" onClick={() => setInsertAfter(null)} className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-[var(--color-text-muted)]" aria-label={L('Fertig', 'Done')} data-testid="list-insert-close"><X size={18} /></button>
    </form>
  ) : null;
  const isRucksack = list.role === 'rucksack';
  const isMain = isRucksack && isMainRucksack(list.id);
  const packedLast = isRucksack ? lastPackedOf(list.id) : undefined;
  // Rucksack: offen → eingepackt → durchgestrichen → offen
  const toggle = (i: ListItem) => patch(i.id, (x) => (isRucksack ? (x.done && !x.skipped ? { ...x, done: false, skipped: true } : x.skipped ? { ...x, done: false, skipped: false } : { ...x, done: true, skipped: false }) : { ...x, done: !x.done }));
  const toggleSub = (i: ListItem, sid: string) => patch(i.id, (x) => ({ ...x, sub: x.sub.map((s) => (s.id === sid ? { ...s, done: !s.done } : s)) }));

  const p = progress(list);
  // „Erledigtes ausblenden“: Überschriften bleiben nur, wenn darunter noch etwas zu sehen ist
  const shown = list.hideDone
    ? list.items.filter((i, idx) => {
        if (!i.heading) return !i.done;
        for (let k = idx + 1; k < list.items.length && !list.items[k].heading; k++) if (!list.items[k].done) return true;
        return false;
      })
    : list.items;
  const hidden = list.items.filter((i) => !i.heading).length - shown.filter((i) => !i.heading).length;
  const itemOpen = list.items.find((i) => i.id === itemId);
  const itemCopy = list.items.find((i) => i.id === copyId);

  const doCopy = (target: UserList, move: boolean, it: ListItem) => {
    const { list: next, result } = copyItemTo(it, target);
    if (result !== 'exists') listsRepo.save({ ...next, updatedAt: new Date().toISOString() });
    if (move && result !== 'exists') put({ ...list, items: list.items.filter((x) => x.id !== it.id) });
    else window.dispatchEvent(new Event(LISTS_CHANGED));
    setCopyId(null);
    say(
      result === 'exists' ? L(`„${it.text}“ steht auf „${target.title}“ schon.`, `“${it.text}” is already on “${target.title}”.`)
        : result === 'reopened' ? L(`„${it.text}“ ist auf „${target.title}“ wieder offen.`, `“${it.text}” is open again on “${target.title}”.`)
          : move ? L(`„${it.text}“ ist jetzt auf „${target.title}“.`, `“${it.text}” is now on “${target.title}”.`)
            : L(`„${it.text}“ ist jetzt auch auf „${target.title}“.`, `“${it.text}” is now also on “${target.title}”.`),
    );
  };

  return (
    <div className="animate-in" data-testid="list-detail">
      <TopBar action={
        <div className="flex items-center gap-1">
          <HelpButton helpKey="listen" />
          <MoreMenu testId="list-menu" items={[
            { id: 'edit', label: L('Titel, Farbe, Symbol, Foto …', 'Title, colour, symbol, photo …'), icon: <Pencil size={17} />, onClick: () => setEdit(true) },
            { id: 'pin', label: list.pinned ? L('Nicht mehr oben anheften', 'Unpin') : L('Oben anheften', 'Pin to top'), icon: list.pinned ? <PinOff size={17} /> : <Pin size={17} />, onClick: () => put({ ...list, pinned: !list.pinned }) },
            ...(check ? [
              { id: 'hide', label: L('Erledigtes ausblenden', 'Hide done items'), icon: list.hideDone ? <Eye size={17} /> : <EyeOff size={17} />, checked: !!list.hideDone, onClick: () => put({ ...list, hideDone: !list.hideDone }) },
              { id: 'reset', label: L('Alle Haken entfernen', 'Clear all ticks'), hint: L('Die Liste bleibt, nur die Haken gehen – gut für Wiederkehrendes', 'The list stays, only the ticks go – good for repeating things'), icon: <RotateCcw size={17} />, onClick: () => { const before = list; put({ ...list, items: list.items.map((i) => ({ ...i, done: false, skipped: false, sub: i.sub.map((s) => ({ ...s, done: false })) })) }); say(L('Alle Haken entfernt.', 'All ticks cleared.'), { label: L('Zurück', 'Undo'), run: () => put(before) }); } },
            ] : []),
            { id: 'dup', label: L('Liste doppeln', 'Duplicate list'), icon: <Copy size={17} />, onClick: () => { const c = newList({ ...list, title: `${list.title} ${L('(Kopie)', '(copy)')}`, role: undefined, pinned: false, archived: false, photo: undefined, items: list.items.map((i) => newItem(i.text, { note: i.note, sub: i.sub.map((s) => ({ ...s, id: `${s.id}_c${Math.random().toString(36).slice(2, 5)}`, done: false })) })) }); saveList(c); say(L('Kopie angelegt.', 'Copy created.'), { label: L('Öffnen', 'Open'), run: () => navigate(`/listen/${c.id}`) }); } },
            { id: 'archive', label: list.archived ? L('Aus dem Archiv holen', 'Restore from archive') : L('Archivieren', 'Archive'), hint: list.archived ? undefined : L('Verschwindet von der Übersicht, nichts geht verloren', 'Leaves the overview, nothing is lost'), icon: list.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />, divider: true, onClick: () => { put({ ...list, archived: !list.archived, pinned: list.archived ? list.pinned : false }); if (!list.archived) navigate('/listen'); } },
          ]} />
        </div>
      } />
      <div className="px-5 pb-28">
        {list.photo && <ListPhoto id={list.photo} className="w-full h-32 rounded-2xl mb-3" />}
        <div className="flex items-center gap-3 mb-1">
          <span className="w-11 h-11 rounded-xl flex items-center justify-center text-[24px] shrink-0" style={{ background: `${list.color}40`, border: `1.5px solid ${list.color}` }} aria-hidden>{isRucksack ? <RucksackIcon size={30} accent={list.color} /> : list.emoji}</span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[22px] leading-tight break-words" data-testid="list-heading">{list.title}</h1>
            <p className="text-[12.5px] text-[var(--color-text-muted)]" data-testid="list-progress">
              {list.archived ? L('Archiviert · ', 'Archived · ') : ''}
              {list.items.length === 0 ? L('Noch leer', 'Empty so far') : check ? L(`${p.done} von ${p.total} erledigt`, `${p.done} of ${p.total} done`) : L(`${p.total} Punkte`, `${p.total} items`)}
            </p>
          </div>
        </div>
        <ListBelongsTo list={list} />
        {list.note && <p className="text-[13.5px] text-[var(--color-text-muted)] leading-relaxed whitespace-pre-wrap my-3 flex gap-2"><StickyNote size={15} className="shrink-0 mt-1" />{list.note}</p>}

        {isRucksack && (
          <div className="rounded-2xl border p-3 my-3 flex flex-col gap-2" style={{ borderColor: list.color, background: `${list.color}14` }} data-testid="rucksack-bar">
            <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed">{isMain ? L('Notfallrucksack beim Sicherheitsplan. Ein Tipp auf den Haken: eingepackt → durchgestrichen (nicht dabei) → offen.', 'Emergency backpack in the safety plan. Tap the box: packed → crossed out (not with me) → open.') : L('Rucksack beim Sicherheitsplan. Ein Tipp auf den Haken: eingepackt → durchgestrichen (nicht dabei) → offen.', 'Backpack in the safety plan. Tap the box: packed → crossed out (not with me) → open.')}</p>
            <div className="flex flex-wrap gap-2 items-center">
              <RucksackPlayButton onClick={() => setPlaying(true)} />
              <button type="button" onClick={() => { finishPacking(list.id); say(L('Gepackt – der Stand steht jetzt im PDF, die Liste ist wieder frei.', 'Packed – the state is now in the PDF, the list is clear again.')); }} className="h-12 px-5 rounded-full border text-[14.5px]" style={{ borderColor: list.color }} data-testid="rucksack-finish-bar">{L('Fertig gepackt', 'Finished packing')}</button>
              <Link to="/sicherheit/plan" className="text-[13.5px] text-[var(--color-primary)] underline underline-offset-2 py-2" data-testid="rucksack-to-plan">{L('Zum Sicherheitsplan', 'To the safety plan')}</Link>
            </div>
            {packedLast && <p className="text-[12px] text-[var(--color-text-faint)]">{L('Zuletzt gepackt: ', 'Last packed: ')}{new Date(packedLast.at).toLocaleDateString('de-DE')}</p>}
          </div>
        )}

        <div className="flex gap-1.5 mt-4" role="group" aria-label={L('Was möchtest du hinzufügen?', 'What do you want to add?')}>
          {(['item', 'heading'] as const).map((m) => (
            <button key={m} type="button" onClick={() => setAddMode(m)} aria-pressed={addMode === m} className="px-3.5 py-1.5 rounded-full text-[13px] border hit44" style={addMode === m ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' } : { borderColor: 'var(--color-border-strong)', color: 'var(--color-text-muted)' }} data-testid={`list-mode-${m}`}>
              {m === 'item' ? L('Punkt', 'Item') : L('Überschrift', 'Heading')}
            </button>
          ))}
        </div>
        <form className="flex gap-2 mt-2 mb-4" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input ref={input} className="input flex-1" value={fresh} onChange={(e) => setFresh(e.target.value)} placeholder={addMode === 'heading' ? L('Überschrift, z. B. Kleidung …', 'Heading, e.g. Clothes …') : L('Neuer Punkt …', 'New item …')} enterKeyHint="done" data-testid="list-add-input" />
          <button type="submit" disabled={!fresh.trim()} className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }} aria-label={L('Hinzufügen', 'Add')} data-testid="list-add">
            <Plus size={22} />
          </button>
        </form>
        <div className="-mt-2 mb-3"><DuplicateHint found={addMode === 'item' ? findSimilar(fresh, list.items.filter((i) => !i.heading))?.text : undefined} where={L('in dieser Liste', 'in this list')} /></div>

        <DragList
          items={shown}
          testId="list-items"
          className="flex flex-col gap-1.5"
          itemClassName="rounded-2xl bg-[var(--color-surface)] border border-[var(--color-border)]"
          itemTestId="list-item"
          itemProps={(i) => ({ 'data-done': i.done ? '1' : '0', ...(i.heading ? { 'data-heading': '1' } : {}) })}
          onReorder={(next) => setItems(next)}
          renderItem={(i, { handle }) => i.heading ? (
            <>
              <div className="flex items-center">
                {!list.hideDone && shown.length > 1 ? handle : <span className="w-3 shrink-0" />}
                <button type="button" onClick={() => setItemId(i.id)} className="flex-1 min-w-0 text-left py-3 pr-3" data-testid="list-heading-open">
                  <span className="block text-[13px] font-semibold uppercase tracking-wide break-words" style={{ color: readableInk(list.color) }}>{i.text}</span>
                </button>
                {plusBtn(i)}
                <button type="button" onClick={() => setItemId(i.id)} className="w-10 h-12 shrink-0 flex items-center justify-center text-[var(--color-text-faint)]" aria-label={L('Überschrift bearbeiten', 'Edit heading')}><Pencil size={15} /></button>
              </div>
              {insertForm(i)}
            </>
          ) : (
            <>
              <div className="flex items-start">
                {!list.hideDone && shown.length > 1 ? handle : <span className="w-2 shrink-0" />}
                {check ? (
                  <button type="button" onClick={() => toggle(i)} className="w-11 min-h-[48px] shrink-0 flex items-center justify-center" aria-label={i.done ? L('Wieder öffnen', 'Reopen') : L('Abhaken', 'Tick off')} aria-pressed={i.done} data-testid="list-check">
                    <span className="w-[26px] h-[26px] rounded-lg border-2 flex items-center justify-center transition-colors" style={{ borderColor: i.done || i.skipped ? list.color : 'var(--color-border-strong)', background: i.done && !i.skipped ? list.color : 'transparent' }}>{i.skipped ? <X size={16} color={list.color} strokeWidth={3} /> : i.done && <Check size={16} color="#fff" strokeWidth={3} />}</span>
                  </button>
                ) : (
                  <span className="w-7 min-h-[48px] shrink-0 flex items-center justify-end pr-1 text-[22px] leading-none" style={{ color: readableInk(list.color) }} aria-hidden>•</span>
                )}
                <button type="button" onClick={() => setItemId(i.id)} className="flex-1 min-w-0 text-left py-3 pr-1" data-testid="list-item-open">
                  <span className="block text-[15.5px] leading-snug break-words" style={{ color: i.done || i.skipped ? 'var(--color-text-faint)' : 'var(--color-text)', textDecoration: i.done || i.skipped ? 'line-through' : 'none' }}>{i.text}</span>
                  {i.note && <span className="block text-[12.5px] text-[var(--color-text-muted)] mt-0.5 whitespace-pre-wrap" style={i.done ? { opacity: 0.6 } : undefined}>{i.note}</span>}
                </button>
                {plusBtn(i)}
                <button type="button" onClick={() => setCopyId(i.id)} className="w-10 h-12 shrink-0 flex items-center justify-center text-[var(--color-text-muted)]" aria-label={L('In eine andere Liste legen', 'Put on another list')} title={L('Auch auf eine andere Liste', 'Also on another list')} data-testid="list-item-to-other">
                  <Copy size={17} />
                </button>
              </div>
              {i.sub.length > 0 && (
                <ul className="pb-2 pl-14 pr-3 flex flex-col">
                  {i.sub.map((s) => (
                    <li key={s.id} className="flex items-center" data-testid="list-sub" data-done={s.done ? '1' : '0'}>
                      {check ? (
                        <button type="button" onClick={() => toggleSub(i, s.id)} className="w-11 h-11 shrink-0 flex items-center justify-center -ml-2" aria-label={s.done ? L('Wieder öffnen', 'Reopen') : L('Abhaken', 'Tick off')} aria-pressed={s.done} data-testid="list-sub-check">
                          <span className="w-[20px] h-[20px] rounded-md border-2 flex items-center justify-center" style={{ borderColor: s.done ? list.color : 'var(--color-border-strong)', background: s.done ? list.color : 'transparent' }}>{s.done && <Check size={13} color="#fff" strokeWidth={3} />}</span>
                        </button>
                      ) : <span className="w-4 shrink-0" style={{ color: readableInk(list.color) }} aria-hidden>–</span>}
                      <span className="text-[14px] leading-snug py-1.5" style={{ color: s.done ? 'var(--color-text-faint)' : 'var(--color-text-muted)', textDecoration: s.done ? 'line-through' : 'none' }}>{s.text}</span>
                    </li>
                  ))}
                </ul>
              )}
              {insertForm(i)}
            </>
          )}
        />
        {hidden > 0 && (
          <button type="button" onClick={() => put({ ...list, hideDone: false })} className="mt-3 text-[13px] text-[var(--color-text-muted)] underline underline-offset-2" data-testid="list-hidden-info">
            {L(`${hidden} erledigte ausgeblendet – zeigen`, `${hidden} done hidden – show`)}
          </button>
        )}
        {list.items.length === 0 && <p className="text-center text-[14px] text-[var(--color-text-muted)] py-8" data-testid="list-empty">{L('Noch nichts drauf. Schreib oben den ersten Punkt hin.', 'Nothing on it yet. Write the first item above.')}</p>}
      </div>

      {edit && (
        <ListEditSheet
          initial={list}
          onClose={() => setEdit(false)}
          onSave={(l) => { if (list.photo && list.photo !== l.photo) void deleteOwnMedia(list.photo); put(l); setEdit(false); }}
          onDelete={isMain ? undefined : () => { if (list.photo) void deleteOwnMedia(list.photo); removeList(list); forgetExtraRucksack(list.id); navigate('/listen', { replace: true }); }}
          lockedNote={isMain ? L('Der Notfallrucksack lässt sich nicht löschen – er gehört zum Sicherheitsplan. Weitere Rucksäcke kannst du löschen.', 'The emergency backpack cannot be deleted – it belongs to the safety plan. Other backpacks can be deleted.') : undefined}
        />
      )}
      {itemOpen && (
        <ItemSheet
          key={itemOpen.id}
          item={itemOpen}
          kind={list.kind}
          canUp={list.items[0]?.id !== itemOpen.id}
          canDown={list.items[list.items.length - 1]?.id !== itemOpen.id}
          onSave={(n) => { patch(n.id, () => n); setItemId(null); }}
          onDelete={() => { const gone = itemOpen; const before = list; setItems(list.items.filter((x) => x.id !== gone.id)); setItemId(null); say(L('Punkt gelöscht.', 'Item deleted.'), { label: L('Zurück', 'Undo'), run: () => put(before) }); }}
          onMove={(d) => {
            const idx = list.items.findIndex((x) => x.id === itemOpen.id);
            const to = idx + d;
            if (to < 0 || to >= list.items.length) return;
            const arr = [...list.items];
            [arr[idx], arr[to]] = [arr[to], arr[idx]];
            setItems(arr);
          }}
          onCopy={() => { setCopyId(itemOpen.id); setItemId(null); }}
        />
      )}
      {itemCopy && (
        <CopySheet
          item={itemCopy}
          lists={listsRepo.getAll()}
          fromId={list.id}
          onClose={() => setCopyId(null)}
          onPick={(t, move) => doCopy(t, move, itemCopy)}
          onNew={(title, move) => { const t = saveList(newList({ title, kind: list.kind, color: list.color })); doCopy(t, move, itemCopy); }}
        />
      )}
      {playing && <RucksackPlayer listId={list.id} onClose={() => setPlaying(false)} />}
      {toast}
    </div>
  );
}

function targetOf(kind: string, id: string): { label: string; to: string } | null {
  if (kind === 'bridge') { const b = bridgesRepo.getById(id); return b ? { label: b.title, to: `/bruecken/${id}` } : null; }
  if (kind === 'resource') { const r = resourcesRepo.getById(id); return r ? { label: r.title, to: `/entdecken/ressourcen?open=${id}` } : null; }
  if (kind === 'routine') { const r = routinesRepo.getById(id); return r ? { label: r.title, to: '/entdecken/garten' } : null; }
  if (kind === 'project') { const p = projectsRepo.getById(id); return p ? { label: p.title, to: `/entdecken/projekte/${id}` } : null; }
  if (kind === 'contact') { const c = networkRepo.getById(id); return c ? { label: c.name, to: '/sicherheit/netzwerk' } : null; }
  return null;
}

/** Kategorie + „hängt dran“: wo diese Liste verknüpft ist, mit Sprung dorthin */
function ListBelongsTo({ list }: { list: UserList }) {
  const { lang } = useL();
  const cat = list.categoryId ? listCategoriesStore.get().find((c) => c.id === list.categoryId) : undefined;
  const targets = linksOfList(list.id)
    .map((x) => ({ x, t: targetOf(x.kind, x.refId) }))
    .filter((r): r is { x: typeof r.x; t: { label: string; to: string } } => !!r.t);
  if (!cat && targets.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 my-2" data-testid="list-belongs">
      {cat && <span className="text-[12.5px] px-2.5 py-1 rounded-full border border-[var(--color-border-strong)] text-[var(--color-text-muted)]">{cat.emoji} {cat.name}</span>}
      {targets.map(({ x, t }) => (
        <Link key={`${x.kind}${x.refId}`} to={t.to} className="text-[12.5px] px-2.5 py-1 rounded-full text-[var(--color-primary)] border border-[var(--color-primary)] hit44" data-testid="list-belongs-link">
          {lang === 'en' ? LINK_KIND_LABEL[x.kind][1] : LINK_KIND_LABEL[x.kind][0]}: {t.label} →
        </Link>
      ))}
    </div>
  );
}
