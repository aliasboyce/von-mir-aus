import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp, FileDown, History } from 'lucide-react';
import { useSettings } from '../../state/SettingsContext';
import { deliverPdf, safeFilename } from '../../services/pdf/pdfShare';
import { appointmentsRepo, calendarCategoriesRepo, personIdsOf, startOf } from './calendarRepo';
import { AppointmentDetails } from './AppointmentDetails';
import { buildPersonAppointmentsPdf } from './personAppointmentsPdf';

/**
 * Bei der Person im Netz: alle Termine mit ihr (vergangene und kommende), mit allen Notizen –
 * neueste zuerst, aufklappbar, als PDF ausdruckbar. Liest direkt den Kalender, nichts wird doppelt gespeichert.
 */
export function PersonAppointmentHistory({ personId, personName, role }: { personId: string; personName: string; role?: string }) {
  const navigate = useNavigate();
  const { settings } = useSettings();
  const en = settings.language === 'en';
  const locale = en ? 'en-US' : 'de-DE';
  const [open, setOpen] = useState(false);
  const mine = appointmentsRepo.getAll().filter((a) => personIdsOf(a).includes(personId)).sort((a, b) => startOf(b).getTime() - startOf(a).getTime());
  const cats = calendarCategoriesRepo.getAll();
  if (mine.length === 0) return null;
  const now = Date.now();
  const past = mine.filter((a) => startOf(a).getTime() <= now).length;

  async function pdf() {
    const bytes = buildPersonAppointmentsPdf({ personName, role, appointments: mine, lang: en ? 'en' : 'de', locale });
    await deliverPdf(bytes, safeFilename(`${en ? 'appointments' : 'termine'}-${personName}`, 'termine'), en ? `Appointments with ${personName}` : `Termine mit ${personName}`);
  }

  return (
    <div className="rounded-[var(--radius-lg)] p-3.5" style={{ background: 'var(--color-surface-muted)' }} data-testid="person-history">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center gap-2 text-left min-h-[44px]" data-testid="person-history-toggle">
        <History size={14} className="text-[var(--color-text-faint)]" />
        <span className="flex-1 text-[13.5px] text-[var(--color-text)]">
          {en ? `All appointments with ${personName}` : `Alle Termine mit ${personName}`}
          <span className="text-[var(--color-text-faint)]"> · {past > 0 ? (en ? `${past} past` : `${past} vergangen`) : ''}{past > 0 && mine.length > past ? ', ' : ''}{mine.length > past ? (en ? `${mine.length - past} upcoming` : `${mine.length - past} kommend`) : ''}</span>
        </span>
        {open ? <ChevronUp size={16} className="text-[var(--color-text-faint)]" /> : <ChevronDown size={16} className="text-[var(--color-text-faint)]" />}
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-2" data-testid="person-history-list">
          {mine.map((a) => {
            const cat = cats.find((c) => c.id === a.categoryId);
            const upcoming = startOf(a).getTime() > now;
            return (
              <div key={a.id} className="rounded-[var(--radius-md)] p-3" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderLeft: `5px solid ${cat?.color ?? 'var(--color-text-faint)'}`, opacity: upcoming ? 1 : 0.96 }} data-testid="person-history-item">
                <button type="button" onClick={() => navigate(`/kalender/uebersicht?open=${a.id}`)} className="w-full text-left min-h-[36px]">
                  <p className="text-[12px] text-[var(--color-text-faint)] tabular-nums">
                    {startOf(a).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' })} · {a.time}
                    {cat && <span style={{ color: cat.color }}> · {cat.label}</span>}
                    {upcoming && <span> · {en ? 'upcoming' : 'kommt noch'}</span>}
                  </p>
                  <p className="text-[14px] text-[var(--color-text)]">{a.title}</p>
                </button>
                <AppointmentDetails appointment={a} lang={en ? 'en' : 'de'} />
              </div>
            );
          })}
          <button type="button" onClick={pdf} className="flex items-center gap-1.5 text-[13px] text-[var(--color-primary)] min-h-[44px]" data-testid="person-history-pdf">
            <FileDown size={14} /> {en ? 'Save all as PDF' : 'Alle als PDF speichern'}
          </button>
        </div>
      )}
    </div>
  );
}
