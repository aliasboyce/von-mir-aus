import { useState } from 'react';
import { FileDown, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { useL } from '../projects/useL';
import { useT } from '../../i18n';
import { useSettings } from '../../state/SettingsContext';
import { createId } from '../../services/storage/repository';
import { deliverPdf, safeFilename } from '../../services/pdf/pdfShare';
import { calendarPeriodsRepo, getReminderRules, parseDay, type CalendarPeriod, type PeriodKind } from './calendarRepo';
import { ALL_PERIOD_SECTIONS, PERIOD_SECTIONS, buildPeriodPdf, type PeriodSection } from './periodPdf';

export const PERIOD_KINDS: { id: PeriodKind; emoji: string; de: string; en: string; color: string; ph: string; phEn: string }[] = [
  { id: 'aufenthalt', emoji: '🏥', de: 'Aufenthalt', en: 'Stay', color: '#4a6fa5', ph: 'z. B. Klinikaufenthalt', phEn: 'e.g. clinic stay' },
  { id: 'urlaub', emoji: '🏖️', de: 'Urlaub', en: 'Holiday', color: '#e8a83d', ph: 'z. B. Urlaub am Meer', phEn: 'e.g. holiday by the sea' },
  { id: 'zeitraum', emoji: '📌', de: 'Zeitraum', en: 'Period', color: '#7d5a95', ph: 'z. B. Prüfungswochen', phEn: 'e.g. exam weeks' },
];
export const periodMeta = (k: PeriodKind) => PERIOD_KINDS.find((x) => x.id === k) ?? PERIOD_KINDS[2];

/** Tag X von N (null, wenn der Tag nicht im Zeitraum liegt) */
export function periodDayInfo(p: Pick<CalendarPeriod, 'from' | 'to'>, day: string): { n: number; total: number } | null {
  if (day < p.from || day > p.to) return null;
  const ms = 24 * 3600 * 1000;
  const total = Math.round((parseDay(p.to).getTime() - parseDay(p.from).getTime()) / ms) + 1;
  const n = Math.round((parseDay(day).getTime() - parseDay(p.from).getTime()) / ms) + 1;
  return { n, total };
}

/**
 * Einen Zeitraum / Aufenthalt / Urlaub planen: von–bis, Notizen (auch später), und danach ein PDF-Rückblick
 * mit allem, was die Person auswählt – Tagebuch, Medikamente, Fotos, jede Funktion. Die App schreibt in dieser Zeit
 * ohnehin alles mit; das PDF holt es nur ab. Nichts davon ist Pflicht.
 */
export function PeriodSheet({ day, existing, startPdf, onClose, onSaved }: { day: string; existing?: CalendarPeriod; startPdf?: boolean; onClose: () => void; onSaved: () => void }) {
  const { L, lang } = useL();
  const t = useT();
  const { settings } = useSettings();
  const locale = settings.language === 'de' ? 'de-DE' : 'en-US';
  const rules = getReminderRules().periods;
  const [kind, setKind] = useState<PeriodKind>(existing?.kind ?? 'aufenthalt');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [from, setFrom] = useState(existing?.from ?? day);
  const [to, setTo] = useState(existing?.to ?? day);
  const [note, setNote] = useState(existing?.note ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? []);
  const [newNote, setNewNote] = useState('');
  const [remindStart, setRemindStart] = useState(existing?.remindStart ?? rules.remindStart);
  const [offerPdf, setOfferPdf] = useState(existing?.offerPdfAtEnd ?? rules.offerPdfAtEnd);
  const [pdfOpen, setPdfOpen] = useState(!!startPdf);
  const [sections, setSections] = useState<PeriodSection[]>(ALL_PERIOD_SECTIONS);
  const [busy, setBusy] = useState(false);
  const meta = periodMeta(kind);
  const effTitle = title.trim() || (lang === 'en' ? meta.en : meta.de);
  const bad = !from || !to || to < from;
  const info = existing ? periodDayInfo(existing, dayOf(new Date())) : null;

  function build(base?: CalendarPeriod): CalendarPeriod {
    const now = new Date().toISOString();
    return {
      id: base?.id ?? createId('period'),
      title: effTitle, kind, from, to,
      note: note.trim() || undefined,
      notes,
      color: meta.color,
      remindStart, offerPdfAtEnd: offerPdf,
      endMailSent: base && base.to === to ? base.endMailSent : false,
      createdAt: base?.createdAt ?? now,
      updatedAt: now,
    };
  }
  const save = () => {
    if (bad) return;
    calendarPeriodsRepo.save(build(existing));
    onSaved();
  };
  function addNote() {
    const text = newNote.trim();
    if (!text) return;
    const n = { id: createId('pnote'), at: new Date().toISOString(), text };
    const next = [...notes, n];
    setNotes(next);
    setNewNote('');
    const stored = existing ? calendarPeriodsRepo.getById(existing.id) : undefined;
    if (stored) calendarPeriodsRepo.save({ ...stored, notes: next, updatedAt: new Date().toISOString() });
  }
  function removeNote(id: string) {
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    const stored = existing ? calendarPeriodsRepo.getById(existing.id) : undefined;
    if (stored) calendarPeriodsRepo.save({ ...stored, notes: next, updatedAt: new Date().toISOString() });
  }
  async function makePdf() {
    if (bad) return;
    setBusy(true);
    try {
      const p = build(existing);
      const bytes = await buildPeriodPdf({ period: p, sections, t, locale });
      await deliverPdf(bytes, safeFilename(`${p.title}-${p.from}`, 'zeitraum'), p.title);
    } finally {
      setBusy(false);
    }
  }
  const toggleSection = (id: PeriodSection) => setSections((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <Modal open onClose={onClose} title={existing ? L('Zeitraum ändern', 'Edit period') : L('Zeitraum planen', 'Plan a period')}>
      <div className="flex flex-col gap-4 pb-2" data-testid="period-sheet">
        {info && <p className="rounded-[var(--radius-md)] px-3 py-2 text-[13.5px]" style={{ background: 'var(--color-primary-soft)' }} data-testid="period-today">{L(`Heute ist Tag ${info.n} von ${info.total}.`, `Today is day ${info.n} of ${info.total}.`)}</p>}
        <div className="flex gap-2" role="group" aria-label={L('Art', 'Kind')}>
          {PERIOD_KINDS.map((k) => (
            <button key={k.id} type="button" onClick={() => setKind(k.id)} aria-pressed={kind === k.id} className="flex-1 rounded-[var(--radius-md)] py-2.5 min-h-[56px] flex flex-col items-center justify-center text-[13px] border-2" style={kind === k.id ? { borderColor: k.color, background: `${k.color}22` } : { borderColor: 'var(--color-border)' }} data-testid={`period-kind-${k.id}`}>
              <span className="text-[20px]" aria-hidden>{k.emoji}</span>{lang === 'en' ? k.en : k.de}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Name', 'Name')}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={lang === 'en' ? meta.phEn : meta.ph} data-testid="period-title" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5"><span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Von', 'From')}</span><input type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} data-testid="period-from" /></label>
          <label className="flex flex-col gap-1.5"><span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Bis (einschließlich)', 'To (inclusive)')}</span><input type="date" className="input" value={to} min={from} onChange={(e) => setTo(e.target.value)} data-testid="period-to" /></label>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-[var(--color-text-muted)]">{L('Worum geht es? (freiwillig)', 'What is it about? (optional)')}</span>
          <textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} data-testid="period-note" />
        </label>

        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2.5 text-[13.5px] min-h-[40px]"><input type="checkbox" checked={remindStart} onChange={(e) => setRemindStart(e.target.checked)} className="w-5 h-5" />{L('Am Tag davor kurz im Postfach daran erinnern', 'Remind me in the mailbox the day before')}</label>
          <label className="flex items-center gap-2.5 text-[13.5px] min-h-[40px]"><input type="checkbox" checked={offerPdf} onChange={(e) => setOfferPdf(e.target.checked)} className="w-5 h-5" data-testid="period-offer-pdf" />{L('Nach dem Ende das PDF anbieten', 'Offer the PDF afterwards')}</label>
        </div>

        <div>
          <p className="text-[13px] font-medium text-[var(--color-text-muted)] mb-1.5">{L('Notizen zu dieser Zeit', 'Notes on this time')}</p>
          {notes.length === 0 && <p className="text-[12.5px] text-[var(--color-text-faint)] mb-2">{L('Hier kannst du jederzeit etwas festhalten – es kommt später mit ins PDF, wenn du magst.', 'You can jot things down any time – they can go into the PDF later if you like.')}</p>}
          <div className="flex flex-col gap-1.5 mb-2" data-testid="period-notes">
            {[...notes].sort((a, b) => a.at.localeCompare(b.at)).map((n) => (
              <div key={n.id} className="flex items-start gap-2 rounded-[var(--radius-md)] px-3 py-2" style={{ background: 'var(--color-surface-muted)' }}>
                <span className="flex-1 min-w-0">
                  <span className="block text-[11px] text-[var(--color-text-faint)]">{new Date(n.at).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                  <span className="block text-[13.5px] whitespace-pre-line">{n.text}</span>
                </span>
                <button type="button" onClick={() => removeNote(n.id)} aria-label={L('Notiz löschen', 'Delete note')} className="p-1.5 text-[var(--color-text-faint)] hit44"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input className="input flex-1" value={newNote} onChange={(e) => setNewNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addNote()} placeholder={L('Neue Notiz …', 'New note …')} data-testid="period-newnote" />
            <button type="button" onClick={addNote} disabled={!newNote.trim()} className="rounded-full px-4 text-[13px] text-white disabled:opacity-40" style={{ background: 'var(--color-primary)' }} data-testid="period-addnote">{L('Dazu', 'Add')}</button>
          </div>
        </div>

        <div className="rounded-[var(--radius-lg)] p-3.5 border border-[var(--color-border-strong)]" data-testid="period-pdf-box">
          <button type="button" onClick={() => setPdfOpen((v) => !v)} aria-expanded={pdfOpen} className="w-full flex items-center gap-2 text-left min-h-[44px]" data-testid="period-pdf-toggle">
            <FileDown size={18} className="text-[var(--color-primary)] shrink-0" />
            <span className="flex-1"><span className="block text-[14.5px]">{L('PDF-Rückblick für diese Zeit', 'PDF review for this time')}</span><span className="block text-[12px] text-[var(--color-text-muted)]">{L('Du wählst, was hineinkommt.', 'You choose what goes in.')}</span></span>
          </button>
          {pdfOpen && (
            <div className="mt-2" data-testid="period-pdf-options">
              <p className="text-[12px] text-[var(--color-text-faint)] mb-2">{L('Die App hat in dieser Zeit alles ganz von selbst mitgeschrieben. Hier holst du dir nur ab, was du willst.', 'The app has been keeping track of everything by itself. Here you only pick up what you want.')}</p>
              <div className="flex gap-2 mb-2">
                <button type="button" onClick={() => setSections(ALL_PERIOD_SECTIONS)} className="text-[12.5px] underline text-[var(--color-primary)] min-h-[36px]">{L('alles', 'all')}</button>
                <button type="button" onClick={() => setSections([])} className="text-[12.5px] underline text-[var(--color-primary)] min-h-[36px]">{L('nichts', 'none')}</button>
              </div>
              <div className="flex flex-col">
                {PERIOD_SECTIONS.map((s) => (
                  <label key={s.id} className="flex items-center gap-2.5 min-h-[40px] text-[13.5px]"><input type="checkbox" className="w-5 h-5" checked={sections.includes(s.id)} onChange={() => toggleSection(s.id)} data-testid={`period-sec-${s.id}`} /><span aria-hidden>{s.emoji}</span>{lang === 'en' ? s.en : s.de}</label>
                ))}
              </div>
              <Button fullWidth className="mt-3" onClick={makePdf} disabled={busy || bad || sections.length === 0} data-testid="period-pdf-go">{busy ? L('Einen Moment …', 'One moment …') : L('PDF erstellen', 'Create PDF')}</Button>
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <Button fullWidth onClick={save} disabled={bad} data-testid="period-save">{L('Speichern', 'Save')}</Button>
          <Button variant="ghost" onClick={onClose}>{L('Abbrechen', 'Cancel')}</Button>
        </div>
        {existing && (
          <button type="button" onClick={() => { if (window.confirm(L('Diesen Zeitraum löschen? Deine Einträge in der App bleiben erhalten.', 'Delete this period? Your entries in the app stay.'))) { calendarPeriodsRepo.remove(existing.id); onSaved(); } }} className="text-[13px] text-[var(--color-danger)] text-center py-1" data-testid="period-delete">{L('Zeitraum löschen', 'Delete period')}</button>
        )}
      </div>
    </Modal>
  );
}

function dayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
