import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Link2, RefreshCw, Trash2, X, ArrowRight } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { useSettings } from '../../../state/SettingsContext';
import { useT } from '../../../i18n';
import { deleteOwnMedia } from '../../../services/mediaStore';
import { normalizeText } from '../../../services/duplicates';
import { fundusRepo, fundusTitle, type FundusItem, type FundusLink, type FundusLinkKind } from './fundusRepo';
import { LINK_KINDS, linkCandidates, linkKindEmoji, linkKindLabel, linkLabel, linkTarget, sameLink, type LinkCandidate } from './fundusLinks';
import { ocrFundusItem } from './FundusSection';
import { FundusThumb } from './FundusThumb';

interface Props {
  item: FundusItem;
  onClose: () => void;
  onChanged: () => void;
  onNextLoose: () => void;
  onDeleted: () => void;
}

export function FundusDetail({ item, onClose, onChanged, onNextLoose, onDeleted }: Props) {
  const { settings } = useSettings();
  const t = useT();
  const navigate = useNavigate();
  const lang: 'de' | 'en' = settings.language === 'en' ? 'en' : 'de';
  const L = (de: string, en: string) => (lang === 'en' ? en : de);
  const [cur, setCur] = useState<FundusItem>(item);
  const [pickOpen, setPickOpen] = useState(false);
  const [pickQuery, setPickQuery] = useState('');
  const [pickKind, setPickKind] = useState<FundusLinkKind | 'all'>('all');
  const [sure, setSure] = useState(false);
  const candidates = useMemo<LinkCandidate[]>(() => (pickOpen ? linkCandidates({ t, lang, settings }) : []), [pickOpen, t, lang, settings]);

  function patch(p: Partial<FundusItem>) {
    const next = { ...cur, ...p, updatedAt: new Date().toISOString() };
    fundusRepo.save(next);
    setCur(next);
    onChanged();
  }
  const links = cur.links ?? [];
  function toggleLink(c: FundusLink) {
    const has = links.some((l) => sameLink(l, c));
    const clean: FundusLink = { kind: c.kind, id: c.id, label: c.label, ...(c.chapter ? { chapter: c.chapter } : {}) };
    patch({ links: has ? links.filter((l) => !sameLink(l, c)) : [...links, clean] });
  }
  async function reOcr() {
    patch({ ocrState: 'wartet' });
    await ocrFundusItem(cur.id);
    const fresh = fundusRepo.getById(cur.id);
    if (fresh) setCur(fresh);
    onChanged();
  }
  function remove() {
    if (cur.mediaId) void deleteOwnMedia(cur.mediaId);
    fundusRepo.remove(cur.id);
    onDeleted();
  }

  const shownCands = useMemo(() => {
    const q = normalizeText(pickQuery);
    return candidates
      .filter((c) => (pickKind === 'all' || c.kind === pickKind) && (!q || normalizeText(c.label).includes(q)))
      .slice(0, 40);
  }, [candidates, pickQuery, pickKind]);

  const busy = cur.ocrState === 'wartet' || cur.ocrState === 'laeuft';

  return (
    <Modal open onClose={onClose} title={fundusTitle(cur, lang)}>
      <div className="flex flex-col gap-4" data-testid="fundus-detail">
        {cur.mediaId && <FundusThumb mediaId={cur.mediaId} className="w-full max-h-[60vh] object-contain rounded-[10px] border border-[var(--color-border)] bg-black/5" />}
        {cur.text !== undefined && (
          <textarea value={cur.text} onChange={(e) => patch({ text: e.target.value })} rows={5} className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-[15px]" aria-label={L('Dein Text', 'Your text')} data-testid="fundus-text-edit" />
        )}

        {cur.mediaId && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <h3 className="text-[13px] uppercase tracking-wide text-[var(--color-text-faint)]">{L('Text im Bild', 'Text in the picture')}</h3>
              <button type="button" onClick={() => void reOcr()} disabled={busy} className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--color-primary)] min-h-[44px] disabled:opacity-50" data-testid="fundus-ocr">
                <RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> {busy ? L('Wird gelesen …', 'Reading …') : cur.ocrText ? L('Noch einmal lesen', 'Read again') : L('Text lesen', 'Read text')}
              </button>
            </div>
            {cur.ocrText || cur.ocrState === 'fertig' ? (
              <textarea value={cur.ocrText ?? ''} onChange={(e) => patch({ ocrText: e.target.value })} rows={6} className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-[14px] leading-relaxed" aria-label={L('Erkannter Text', 'Recognised text')} data-testid="fundus-ocr-text" />
            ) : (
              <p className="text-[13px] text-[var(--color-text-faint)]" data-testid="fundus-ocr-state">
                {busy ? L('Der Text wird gerade auf deinem Gerät gelesen. Du kannst weitermachen.', 'The text is being read on your device. You can carry on.')
                  : cur.ocrState === 'nichts' ? L('Im Bild war kein Text zu lesen – das ist in Ordnung.', 'No text could be read in the picture – that is fine.')
                  : cur.ocrState === 'fehler' ? L('Das Lesen hat gerade nicht geklappt (vielleicht fehlt beim ersten Mal das Netz). Du kannst es später noch einmal versuchen.', 'Reading did not work just now (the first time it may need a connection). You can try again later.')
                  : L('Noch nicht gelesen.', 'Not read yet.')}
              </p>
            )}
            {cur.ocrText && <p className="text-[11.5px] text-[var(--color-text-faint)] mt-1">{L('Automatisch erkannt – kleine Fehler sind normal. Du kannst den Text ändern; die Lupe findet ihn dann so.', 'Recognised automatically – small mistakes are normal. You can edit it; the magnifier finds it as you wrote it.')}</p>}
          </div>
        )}

        <div>
          <h3 className="text-[13px] uppercase tracking-wide text-[var(--color-text-faint)] mb-1.5">{L('Deine Notiz (freiwillig)', 'Your note (optional)')}</h3>
          <textarea value={cur.note ?? ''} onChange={(e) => patch({ note: e.target.value || undefined })} rows={2} placeholder={L('Wofür ist das wichtig? Woran erinnert es dich?', 'Why does it matter? What does it remind you of?')} className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-[14.5px]" data-testid="fundus-note" />
        </div>

        <div>
          <h3 className="text-[13px] uppercase tracking-wide text-[var(--color-text-faint)] mb-1.5">{L('Gehört zu …', 'Belongs to …')}</h3>
          {links.length === 0 && <p className="text-[12.5px] text-[var(--color-text-faint)] mb-2">{L('Noch zu nichts verknüpft. Muss auch nicht – die Lupe findet es trotzdem.', 'Not linked yet. It does not have to be – the magnifier finds it anyway.')}</p>}
          <ul className="flex flex-wrap gap-2 mb-2" data-testid="fundus-links">
            {links.map((l) => {
              const to = linkTarget(l);
              return (
                <li key={`${l.kind}:${l.id}`} className="inline-flex items-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] text-[13px] overflow-hidden" data-testid="fundus-link">
                  <button type="button" disabled={!to} onClick={() => to && navigate(to)} className="pl-3 pr-2 py-2 min-h-[44px] text-left disabled:opacity-60" aria-label={L(`Öffnen: ${linkLabel(l)}`, `Open: ${linkLabel(l)}`)}>
                    <span aria-hidden="true">{linkKindEmoji(l.kind)} </span>{linkLabel(l)}{!to && <span className="text-[var(--color-text-faint)]"> {L('(gelöscht)', '(deleted)')}</span>}
                  </button>
                  <button type="button" onClick={() => toggleLink(l)} className="px-2.5 min-h-[44px] text-[var(--color-text-faint)]" aria-label={L(`Verknüpfung lösen: ${linkLabel(l)}`, `Remove link: ${linkLabel(l)}`)}><X size={14} /></button>
                </li>
              );
            })}
          </ul>
          <Button size="sm" variant="secondary" onClick={() => setPickOpen((v) => !v)} data-testid="fundus-link-add"><Link2 size={14} /> {pickOpen ? L('Fertig', 'Done') : L('Verknüpfen', 'Link')}</Button>
          {pickOpen && (
            <div className="mt-3 rounded-[var(--radius-md)] p-3 flex flex-col gap-2" style={{ background: 'var(--color-surface-muted)' }} data-testid="fundus-picker">
              <input value={pickQuery} onChange={(e) => setPickQuery(e.target.value)} placeholder={L('Wohin gehört es? (Hilfsmittel, Person, Projekt, Wort …)', 'Where does it belong? (tool, person, project, word …)')} className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-[14px]" data-testid="fundus-picker-search" />
              <div className="flex flex-wrap gap-1.5">
                {(['all', ...LINK_KINDS] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={pickKind === k} onClick={() => setPickKind(k)} className={`px-3 py-1.5 rounded-full text-[12.5px] border min-h-[36px] ${pickKind === k ? 'bg-[var(--color-primary)] text-[var(--color-surface)] border-transparent' : 'bg-[var(--color-surface)] text-[var(--color-text-muted)] border-[var(--color-border)]'}`}>
                    {k === 'all' ? L('Alles', 'All') : linkKindLabel(k, lang)}
                  </button>
                ))}
              </div>
              <ul className="flex flex-col max-h-[40vh] overflow-y-auto" data-testid="fundus-picker-list">
                {shownCands.length === 0 && <li className="text-[13px] text-[var(--color-text-faint)] py-2">{L('Nichts gefunden.', 'Nothing found.')}</li>}
                {shownCands.map((c) => {
                  const on = links.some((l) => sameLink(l, c));
                  return (
                    <li key={`${c.kind}:${c.id}:${c.chapter ?? ''}`}>
                      <button type="button" onClick={() => toggleLink(c)} aria-pressed={on} className="w-full flex items-center gap-2 text-left px-2 py-2.5 min-h-[44px] rounded-[8px] text-[14px] hover:bg-[var(--color-surface)]" data-testid="fundus-picker-item">
                        <span aria-hidden="true">{c.emoji}</span>
                        <span className="flex-1">{c.label}<span className="block text-[11.5px] text-[var(--color-text-faint)]">{c.group}</span></span>
                        <span className={`w-5 h-5 rounded-full border flex items-center justify-center text-[12px] ${on ? 'bg-[var(--color-primary)] text-[var(--color-surface)] border-transparent' : 'border-[var(--color-border-strong,var(--color-border))]'}`} aria-hidden="true">{on ? '✓' : ''}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {links.length === 0 && <Button size="sm" variant="ghost" onClick={onNextLoose} data-testid="fundus-next-loose">{L('Nächstes ohne Verknüpfung', 'Next not linked yet')} <ArrowRight size={14} /></Button>}
          {sure ? (
            <>
              <Button size="sm" variant="ghost" onClick={remove} data-testid="fundus-del-sure"><Trash2 size={14} /> {L('Wirklich löschen', 'Really delete')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setSure(false)}>{L('Abbrechen', 'Cancel')}</Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setSure(true)} data-testid="fundus-del"><Trash2 size={14} /> {L('Löschen', 'Delete')}</Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
