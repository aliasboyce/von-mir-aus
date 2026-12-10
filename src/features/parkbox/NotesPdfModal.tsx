import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { useSettings } from '../../state/SettingsContext';
import { useT } from '../../i18n';
import { deliverPdf, safeFilename } from '../../services/pdf/pdfShare';
import { diaryRepo } from '../diary/diaryRepo';
import { buildNotesPdf, notesCounts, notesPdfTitle, type NotesPdfOptions } from './notesPdf';

export type NotesPart = 'park' | 'wait' | 'fundus' | 'diary';

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** „Als PDF“ for Parkbox, Wartezimmer, Fundus and Tagebuch – pick one or several, they go into one PDF. */
export function NotesPdfModal({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: NotesPart }) {
  const { settings } = useSettings();
  const t = useT();
  const lang: 'de' | 'en' = settings.language === 'en' ? 'en' : 'de';
  const L = (de: string, en: string) => (lang === 'en' ? en : de);
  const [sel, setSel] = useState<Record<NotesPart, boolean>>({ park: initial === 'park', wait: initial === 'wait', fundus: initial === 'fundus', diary: initial === 'diary' });
  const [extras, setExtras] = useState(true);
  // every time the sheet opens, the area you are on is ticked (and nothing else)
  useEffect(() => {
    if (open) setSel({ park: initial === 'park', wait: initial === 'wait', fundus: initial === 'fundus', diary: initial === 'diary' });
  }, [open, initial]);
  const counts = useMemo(() => (open ? notesCounts() : { park: 0, wait: 0, fundus: 0, fundusPictures: 0, diary: 0 }), [open]);
  const range = useMemo(() => {
    const days = diaryRepo.getAll().map((e) => localDay(e.createdAt)).sort();
    const today = localDay(new Date().toISOString());
    return { from: days[0] ?? today, to: days[days.length - 1] ?? today };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const any = sel.park || sel.wait || sel.fundus || sel.diary;

  const rows: { id: NotesPart; icon: string; label: string; sub: string }[] = [
    { id: 'park', icon: '📦', label: L('Parkbox', 'Park box'), sub: L(`${counts.park} Zettel in der Box, mit Bild der Box`, `${counts.park} slips in the box, with a picture of the box`) },
    { id: 'wait', icon: '🪑', label: L('Wartezimmer', 'Waiting room'), sub: L(`${counts.wait} Vorhaben, in ihrer Reihenfolge`, `${counts.wait} items, in their order`) },
    { id: 'fundus', icon: '🧺', label: L('Fundus', 'Finds box'), sub: L(`${counts.fundus} Fundstücke, alle ${counts.fundusPictures} Bilder in voller Größe`, `${counts.fundus} finds, all ${counts.fundusPictures} pictures at full size`) },
    { id: 'diary', icon: '📔', label: L('Tagebuch', 'Diary'), sub: L(`${counts.diary} Einträge (gesperrte Tagebücher bleiben draußen)`, `${counts.diary} entries (locked diaries stay out)`) },
  ];

  async function make() {
    setBusy(true);
    setMsg('');
    try {
      const o: NotesPdfOptions = {
        lang, t,
        parkbox: sel.park ? { extras } : undefined,
        wait: sel.wait || undefined,
        fundus: sel.fundus || undefined,
        diary: sel.diary ? { fromDay: from ?? range.from, toDay: to ?? range.to, categoryId: 'all' } : undefined,
      };
      const bytes = await buildNotesPdf(o);
      const stamp = localDay(new Date().toISOString());
      const r = await deliverPdf(bytes, safeFilename(`${notesPdfTitle(o)}-${stamp}`, 'notizen'), notesPdfTitle(o));
      if (r === 'failed') setMsg(L('Das PDF konnte nicht erstellt werden.', 'The PDF could not be made.'));
      else if (r !== 'cancelled') onClose();
    } catch {
      setMsg(L('Das PDF konnte nicht erstellt werden.', 'The PDF could not be made.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={L('Als PDF', 'As a PDF')} subtitle={L('Such aus, was ins PDF soll. Oben auf jeder Seite steht das Datum.', 'Pick what goes into the PDF. The date is at the top of every page.')}>
      <div className="flex flex-col gap-3" data-testid="notes-pdf-modal">
        {rows.map((r) => (
          <label key={r.id} className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-3 min-h-[52px] cursor-pointer">
            <input type="checkbox" className="mt-1 w-5 h-5" checked={sel[r.id]} onChange={(e) => setSel({ ...sel, [r.id]: e.target.checked })} data-testid={`notes-pdf-${r.id}`} />
            <span className="flex-1">
              <span className="block text-[15px] text-[var(--color-text)]"><span aria-hidden="true">{r.icon}</span> {r.label}</span>
              <span className="block text-[12.5px] text-[var(--color-text-muted)]">{r.sub}</span>
            </span>
          </label>
        ))}
        {sel.park && (
          <label className="flex items-center gap-2.5 px-1 text-[13px] text-[var(--color-text-muted)] min-h-[44px] cursor-pointer">
            <input type="checkbox" className="w-5 h-5" checked={extras} onChange={(e) => setExtras(e.target.checked)} data-testid="notes-pdf-extras" />
            {L('Auch Erledigtes und das Archiv der Parkbox', 'Also the done slips and the archive')}
          </label>
        )}
        {sel.diary && (
          <div>
            <p className="text-[13px] font-medium text-[var(--color-text-muted)] mb-2">{L('Zeitraum des Tagebuchs', 'Diary period')}</p>
            <div className="flex items-center gap-2">
              <input type="date" className="input flex-1" value={from ?? range.from} onChange={(e) => setFrom(e.target.value)} max={to ?? range.to} data-testid="notes-pdf-from" />
              <span className="text-[13px] text-[var(--color-text-faint)]">–</span>
              <input type="date" className="input flex-1" value={to ?? range.to} onChange={(e) => setTo(e.target.value)} min={from ?? range.from} data-testid="notes-pdf-to" />
            </div>
          </div>
        )}
        {msg && <p className="text-[12.5px] text-[var(--color-danger)]" role="alert">{msg}</p>}
        <Button fullWidth onClick={make} disabled={!any || busy} data-testid="notes-pdf-make">
          {busy ? L('PDF wird gebaut …', 'Making the PDF …') : L('PDF erstellen', 'Make the PDF')}
        </Button>
        {!any && <p className="text-[12px] text-[var(--color-text-faint)] text-center">{L('Kreuz mindestens einen Bereich an.', 'Tick at least one area.')}</p>}
      </div>
    </Modal>
  );
}
