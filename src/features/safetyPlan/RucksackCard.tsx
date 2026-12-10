import { CommCardsShortcut } from '../nonverbal/CommCardsShortcut';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, Pencil, Plus } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { EditableTextList } from '../../components/shared/EditableTextList';
import { useL } from '../projects/useL';
import { LISTS_CHANGED, newItem, saveList, realItems } from '../lists/listsModel';
import { RucksackIcon } from './RucksackIcon';
import { RucksackPlayButton, RucksackPlayer } from './RucksackPlayer';
import { RUCKSACK_HEADING_SUGGESTIONS, RUCKSACK_SUGGESTIONS, addRucksackHeading, addRucksackItem, createExtraRucksack, createRucksack, deleteExtraRucksack, detachRucksack, extraRucksackLists, getRucksackList, lastPackedOf, renameRucksack, rucksackCounts, RUCKSACK_COLOR } from './rucksackStore';

/**
 * Freiwilliger Teil beim Sicherheitsplan: der Notfallrucksack – und, wenn man möchte, weitere Rucksäcke
 * (z. B. „Kliniktasche“), gleich aufgebaut. Nur sichtbar anlegen, wenn man möchte.
 */
export function RucksackCard() {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    window.addEventListener(LISTS_CHANGED, f);
    return () => window.removeEventListener(LISTS_CHANGED, f);
  }, []);
  const extras = extraRucksackLists();
  return (
    <>
      <RucksackPanel />
      {extras.map((l) => <RucksackPanel key={l.id} listId={l.id} />)}
    </>
  );
}

function RucksackPanel({ listId }: { listId?: string }) {
  const extra = !!listId;
  const sfx = extra ? `-x` : '';
  const { L, lang } = useL();
  const [open, setOpen] = useState(false);
  const [addingOther, setAddingOther] = useState(false);
  const [otherName, setOtherName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [, tick] = useState(0);
  const [fresh, setFresh] = useState('');
  const [mode, setMode] = useState<'item' | 'heading'>('item');
  const [playing, setPlaying] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    window.addEventListener(LISTS_CHANGED, f);
    return () => window.removeEventListener(LISTS_CHANGED, f);
  }, []);

  const list = getRucksackList(listId);
  const st = { lastPacked: lastPackedOf(listId) };
  const accent = list?.color ?? RUCKSACK_COLOR;
  const title = extra ? (list?.title ?? '') : L('Notfallrucksack', 'Emergency backpack');
  const counts = list ? rucksackCounts(list) : null;
  const packedAt = st.lastPacked ? new Date(st.lastPacked.at).toLocaleDateString(lang === 'en' ? 'en-US' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : null;
  const headingSuggestions = list ? RUCKSACK_HEADING_SUGGESTIONS.filter((s) => !list.items.some((i) => i.heading && i.text.toLowerCase() === L(s.de, s.en).toLowerCase())) : [];
  const suggestions = list ? RUCKSACK_SUGGESTIONS.filter((s) => !realItems(list).some((i) => i.text.toLowerCase() === L(s.de, s.en).toLowerCase())) : [];

  if (extra && !list) return null;

  return (
    <Card className="mb-5" data-testid={`rucksack-card${sfx}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-3 text-left" data-testid={`rucksack-toggle${sfx}`}>
        <span className="shrink-0 w-12 h-12 rounded-2xl flex items-center justify-center text-[var(--color-text)]" style={{ background: 'rgba(217,137,61,0.16)' }}><RucksackIcon size={32} /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-[15px] font-medium text-[var(--color-text)] break-words">{title}</span>
          <span className="block text-[12.5px] text-[var(--color-text-faint)] mt-0.5">
            {list && counts ? (counts.total === 0 ? L('Noch leer', 'Empty so far') : L(`${counts.total} Dinge${packedAt ? ` · zuletzt gepackt ${packedAt}` : ''}`, `${counts.total} things${packedAt ? ` · last packed ${packedAt}` : ''}`)) : L('Freiwillig: was du im Notfall einpackst – zum Durchgehen und fürs PDF', 'Optional: what you pack in an emergency – to go through and for the PDF')}
          </span>
        </span>
        {open ? <ChevronUp size={18} className="shrink-0 text-[var(--color-text-faint)]" /> : <ChevronDown size={18} className="shrink-0 text-[var(--color-text-faint)]" />}
      </button>

      {open && (
        <div className="mt-4 flex flex-col gap-3.5 animate-in" data-testid={`rucksack-body${sfx}`}>
          {!list ? (
            <>
              <p className="text-[13.5px] text-[var(--color-text-muted)] leading-relaxed">{L('Eine Liste mit allem, was in deinen Notfallrucksack soll. Du gehst sie mit „Durchgehen“ Punkt für Punkt durch, und wenn du fertig gepackt hast, steht der Stand im PDF des Sicherheitsplans. Danach ist sie wieder frei fürs nächste Mal. Es ist ganz freiwillig.', 'A list of everything that should go into your emergency backpack. You go through it point by point with “Go through”, and when you have finished packing, the state appears in the safety plan PDF. Afterwards it is clear again for next time. Entirely optional.')}</p>
              <button type="button" onClick={() => { createRucksack(L('Notfallrucksack', 'Emergency backpack')); }} className="h-12 rounded-full text-white text-[15px] flex items-center justify-center gap-2" style={{ background: 'var(--color-primary)' }} data-testid={`rucksack-create${sfx}`}>
                <Plus size={17} />{L('Notfallrucksack anlegen', 'Create emergency backpack')}
              </button>
            </>
          ) : (
            <>
              <div className="flex gap-1.5" role="group" aria-label={L('Was möchtest du hinzufügen?', 'What do you want to add?')}>
                {(['item', 'heading'] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className="px-3.5 py-1.5 rounded-full text-[13px] border hit44" style={mode === m ? { background: 'var(--color-primary)', color: '#fff', borderColor: 'var(--color-primary)' } : { borderColor: 'var(--color-border-strong)', color: 'var(--color-text-muted)' }} data-testid={`rucksack-mode-${m}`}>
                    {m === 'item' ? L('Punkt', 'Item') : L('Überschrift', 'Heading')}
                  </button>
                ))}
              </div>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (mode === 'heading') addRucksackHeading(fresh, listId); else addRucksackItem(fresh, listId); setFresh(''); }}>
                <input className="input flex-1" value={fresh} onChange={(e) => setFresh(e.target.value)} placeholder={mode === 'heading' ? L('Überschrift, z. B. Kleidung …', 'Heading, e.g. Clothes …') : L('Was kommt hinein? …', 'What goes in? …')} data-testid={`rucksack-add-input${sfx}`} />
                <button type="submit" disabled={!fresh.trim()} className="w-12 h-12 shrink-0 rounded-full flex items-center justify-center text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }} aria-label={L('Hinzufügen', 'Add')} data-testid={`rucksack-add${sfx}`}><Plus size={20} /></button>
              </form>
              {list.items.length > 0 && (
                <div>
                  <EditableTextList
                    items={list.items}
                    testId={`rucksack-items${sfx}`}
                    makeItem={(text) => newItem(text)}
                    accent={accent}
                    textClassName="text-[14px] text-[var(--color-text)]"
                    onChange={(next) => saveList({ ...list, items: next })}
                    renderText={(i) => i.heading
                      ? <span className="text-[12.5px] font-semibold uppercase tracking-wide" style={{ color: accent }} data-testid={`rucksack-heading${sfx}`}>{i.text}</span>
                      : (<><span aria-hidden className="text-[var(--color-text-faint)]">•</span><span className="break-words min-w-0">{i.text}</span></>)}
                  />
                  <p className="text-[12px] text-[var(--color-text-faint)] mt-1.5">{L('Antippen zum Bearbeiten · am Griff links festhalten und an die richtige Stelle ziehen.', 'Tap to edit · hold the handle on the left and drag to the right place.')}</p>
                </div>
              )}
              {headingSuggestions.length > 0 && (
                <details>
                  <summary className="text-[13px] text-[var(--color-primary)] cursor-pointer py-1">{L('Ideen für Überschriften', 'Ideas for headings')}</summary>
                  <div className="flex gap-1.5 flex-wrap mt-2">
                    {headingSuggestions.map((s) => <button key={s.de} type="button" onClick={() => addRucksackHeading(L(s.de, s.en), listId)} className="px-3 py-1.5 rounded-full text-[12.5px] border border-[var(--color-border-strong)] text-[var(--color-text-muted)] hit44" data-testid={`rucksack-heading-suggestion${sfx}`}>+ {L(s.de, s.en)}</button>)}
                  </div>
                </details>
              )}
              {suggestions.length > 0 && (
                <details>
                  <summary className="text-[13px] text-[var(--color-primary)] cursor-pointer py-1">{L('Ideen, was hineinkönnte', 'Ideas for what could go in')}</summary>
                  <div className="flex gap-1.5 flex-wrap mt-2">
                    {suggestions.map((s) => <button key={s.de} type="button" onClick={() => addRucksackItem(L(s.de, s.en), listId)} className="px-3 py-1.5 rounded-full text-[12.5px] border border-[var(--color-border-strong)] text-[var(--color-text-muted)] hit44" data-testid={`rucksack-suggestion${sfx}`}>+ {L(s.de, s.en)}</button>)}
                  </div>
                </details>
              )}
              <div className="flex gap-2 flex-wrap items-center">
                <RucksackPlayButton onClick={() => setPlaying(true)} />
                <Link to={`/listen/${list.id}`} className="h-12 px-5 rounded-full border border-[var(--color-border-strong)] inline-flex items-center text-[14.5px] text-[var(--color-text)]" data-testid={`rucksack-open-list${sfx}`}>{L('Als Liste öffnen', 'Open as list')}</Link>
              </div>
              <p className="text-[12.5px] text-[var(--color-text-muted)] leading-relaxed">{L('Auch deine Kommunikationskarten gehören in den Rucksack – du kannst sie beim Durchgehen zeigen.', 'Your communication cards belong in the backpack too – you can show them while going through.')}</p>
              <CommCardsShortcut />
              {st.lastPacked && (
                <p className="text-[12.5px] text-[var(--color-text-muted)] leading-relaxed" data-testid={`rucksack-lastpacked${sfx}`}>
                  {L(`Zuletzt gepackt am ${packedAt}: ${st.lastPacked.packed.length} eingepackt${st.lastPacked.notPacked.length ? `, ${st.lastPacked.notPacked.length} nicht dabei` : ''}. Das steht im PDF, wenn „${title}“ dort angehakt ist.`, `Last packed on ${packedAt}: ${st.lastPacked.packed.length} packed${st.lastPacked.notPacked.length ? `, ${st.lastPacked.notPacked.length} not with me` : ''}. It appears in the PDF when “${title}” is ticked there.`)}
                </p>
              )}
              {extra ? (
                <>
                  {renaming ? (
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (listId && newName.trim()) renameRucksack(listId, newName); setRenaming(false); }}>
                      <input className="input flex-1" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus aria-label={L('Neuer Name des Rucksacks', 'New name of the backpack')} data-testid="rucksack-rename-input" />
                      <button type="submit" disabled={!newName.trim()} className="h-12 px-5 shrink-0 rounded-full text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }} data-testid="rucksack-rename-save">{L('Speichern', 'Save')}</button>
                      <button type="button" onClick={() => setRenaming(false)} className="h-12 px-3 shrink-0 text-[14px] text-[var(--color-text-muted)] underline underline-offset-2">{L('Abbrechen', 'Cancel')}</button>
                    </form>
                  ) : (
                    <button type="button" onClick={() => { setNewName(list?.title ?? ''); setRenaming(true); }} className="self-start inline-flex items-center gap-1.5 text-[13px] text-[var(--color-primary)] underline underline-offset-2 hit44" data-testid="rucksack-rename"><Pencil size={14} />{L('Umbenennen', 'Rename')}</button>
                  )}
                  {confirmRemove ? (
                    <div className="text-[13px] flex flex-wrap gap-3 items-center">
                      <span className="text-[var(--color-text-muted)]">{L(`„${list?.title}“ ganz löschen? Die Liste wird mitgelöscht.`, `Delete “${list?.title}” completely? The list is deleted as well.`)}</span>
                      <button type="button" onClick={() => { if (listId) deleteExtraRucksack(listId); setConfirmRemove(false); }} className="text-[var(--color-danger)] underline underline-offset-2 hit44" data-testid="rucksack-delete-yes">{L('Ja, löschen', 'Yes, delete')}</button>
                      <button type="button" onClick={() => setConfirmRemove(false)} className="underline underline-offset-2 hit44">{L('Nein', 'No')}</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirmRemove(true)} className="self-start text-[12.5px] text-[var(--color-text-faint)] underline underline-offset-2 hit44" data-testid="rucksack-delete">{L('Diesen Rucksack löschen', 'Delete this backpack')}</button>
                  )}
                </>
              ) : (
                <>
                  {addingOther ? (
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (otherName.trim()) { createExtraRucksack(otherName); setOtherName(''); setAddingOther(false); } }}>
                      <input className="input flex-1" value={otherName} onChange={(e) => setOtherName(e.target.value)} autoFocus placeholder={L('Name, z. B. Kliniktasche …', 'Name, e.g. hospital bag …')} aria-label={L('Name des neuen Rucksacks', 'Name of the new backpack')} data-testid="rucksack-other-input" />
                      <button type="submit" disabled={!otherName.trim()} className="h-12 px-5 shrink-0 rounded-full text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }} data-testid="rucksack-other-create">{L('Anlegen', 'Create')}</button>
                      <button type="button" onClick={() => { setAddingOther(false); setOtherName(''); }} className="h-12 px-3 shrink-0 text-[14px] text-[var(--color-text-muted)] underline underline-offset-2">{L('Abbrechen', 'Cancel')}</button>
                    </form>
                  ) : (
                    <button type="button" onClick={() => setAddingOther(true)} className="self-start inline-flex items-center gap-1.5 text-[13px] text-[var(--color-primary)] underline underline-offset-2 hit44" data-testid="rucksack-other-add"><Plus size={14} />{L('Anderen Rucksack hinzufügen', 'Add another backpack')}</button>
                  )}
                  {confirmRemove ? (
                    <div className="text-[13px] flex flex-wrap gap-3 items-center">
                      <span className="text-[var(--color-text-muted)]">{L('Aus dem Sicherheitsplan nehmen? Die Liste bleibt unter „Meine Listen“.', 'Take it out of the safety plan? The list stays under “My lists”.')}</span>
                      <button type="button" onClick={() => { detachRucksack(); setConfirmRemove(false); }} className="text-[var(--color-danger)] underline underline-offset-2" data-testid="rucksack-detach">{L('Ja, herausnehmen', 'Yes, take out')}</button>
                      <button type="button" onClick={() => setConfirmRemove(false)} className="underline underline-offset-2">{L('Nein', 'No')}</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirmRemove(true)} className="self-start text-[12.5px] text-[var(--color-text-faint)] underline underline-offset-2 hit44">{L('Nicht mehr beim Sicherheitsplan', 'Not part of the safety plan any more')}</button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
      {playing && <RucksackPlayer listId={listId} onClose={() => setPlaying(false)} />}
    </Card>
  );
}
