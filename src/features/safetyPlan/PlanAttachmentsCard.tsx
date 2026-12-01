import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronDown, ChevronUp, X } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import { DragList } from '../../components/shared/DragList';
import { deleteOwnMedia, ownMediaUrl } from '../../services/mediaStore';
import { useL } from '../projects/useL';
import { PLAN_ATTACHMENTS_CHANGED, addPlanAttachment, getPlanAttachments, setPlanAttachments, type PlanAttachment } from './attachmentsStore';

function Thumb({ mediaId, big }: { mediaId: string; big: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void ownMediaUrl(mediaId).then((u) => alive && setUrl(u));
    return () => { alive = false; };
  }, [mediaId]);
  if (!url) return <div className="w-14 h-14 rounded-lg bg-[var(--color-surface-muted)]" aria-hidden />;
  return <img src={url} alt="" className={big ? 'w-full max-h-[60vh] object-contain rounded-lg bg-white border border-[var(--color-border)]' : 'w-14 h-14 object-cover rounded-lg border border-[var(--color-border)]'} data-testid="att-img" />;
}

/** Dokumente & Fotos zum Sicherheitsplan: hinzufügen, benennen, ordnen, je Anhang „im PDF“ an/aus. */
export function PlanAttachmentsCard() {
  const { L } = useL();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PlanAttachment[]>(() => getPlanAttachments());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const f = () => setItems(getPlanAttachments());
    window.addEventListener(PLAN_ATTACHMENTS_CHANGED, f);
    return () => window.removeEventListener(PLAN_ATTACHMENTS_CHANGED, f);
  }, []);

  const patch = (id: string, p: Partial<PlanAttachment>) => setPlanAttachments(items.map((a) => (a.id === id ? { ...a, ...p } : a)));
  const inPdfCount = items.filter((a) => a.inPdf).length;

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setFailed(false);
    let bad = false;
    let n = items.length;
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('image/')) { bad = true; continue; }
      n += 1;
      const a = await addPlanAttachment(f, L(`Dokument ${n}`, `Document ${n}`));
      if (!a) bad = true;
    }
    setBusy(false);
    setFailed(bad);
  }

  return (
    <Card className="mb-5" data-testid="att-card">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center justify-between gap-2 text-left" data-testid="att-toggle">
        <span>
          <span className="block text-[15px] font-medium text-[var(--color-text)]">📎 {L('Dokumente & Fotos', 'Documents & photos')}</span>
          <span className="block text-[12.5px] text-[var(--color-text-faint)] mt-0.5">
            {items.length === 0 ? L('Freiwillig: z. B. Vollmacht, Medikamentenplan, Ausweis – kommen auf Wunsch ins PDF', 'Optional: e.g. power of attorney, medication plan, ID – can go into the PDF') : L(`${items.length} angehängt · ${inPdfCount} im PDF`, `${items.length} attached · ${inPdfCount} in the PDF`)}
          </span>
        </span>
        {open ? <ChevronUp size={18} className="shrink-0 text-[var(--color-text-faint)]" /> : <ChevronDown size={18} className="shrink-0 text-[var(--color-text-faint)]" />}
      </button>
      {open && (
        <div className="mt-4 flex flex-col gap-3 animate-in" data-testid="att-body">
          <p className="text-[13px] text-[var(--color-text-muted)] leading-relaxed">
            {L('Fotos von Dokumenten oder andere Bilder, die zu deinem Plan gehören. Sie bleiben nur auf diesem Gerät. Im PDF kommt jeder Anhang auf eine eigene Seite – du entscheidest bei jedem einzeln, ob er mit drauf soll (auch beim Teilen).', 'Photos of documents or other pictures that belong to your plan. They stay on this device only. In the PDF each attachment gets a page of its own – you decide for each one whether it goes on (also when sharing).')}
          </p>
          <input ref={input} type="file" accept="image/*" multiple className="hidden" data-testid="att-input" onChange={(e) => { const f = e.target.files; void onFiles(f).then(() => { if (input.current) input.current.value = ''; }); }} />
          <button type="button" onClick={() => input.current?.click()} disabled={busy} className="h-12 rounded-full border border-[var(--color-border-strong)] text-[14.5px] text-[var(--color-text)] flex items-center justify-center gap-2 disabled:opacity-50" data-testid="att-add">
            <Camera size={17} />{busy ? L('Wird gespeichert …', 'Saving …') : L('Foto oder Dokument hinzufügen', 'Add a photo or document')}
          </button>
          <p className="text-[12px] text-[var(--color-text-faint)] leading-relaxed">{L('Es gehen Bilder (Foto, Scan, Screenshot). Eine PDF-Datei kannst du als Screenshot oder Foto der Seite anhängen.', 'Pictures work (photo, scan, screenshot). Attach a PDF file as a screenshot or photo of its page.')}</p>
          {failed && <p className="text-[12.5px] text-[var(--color-danger)]" role="alert" data-testid="att-failed">{L('Das ging nicht bei allen – nur Bilder lassen sich anhängen.', 'That did not work for all of them – only pictures can be attached.')}</p>}
          {items.length > 0 && (
            <DragList
              items={items}
              testId="att-list"
              itemTestId="att-item"
              className="flex flex-col gap-2"
              itemClassName="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]"
              onReorder={(next) => setPlanAttachments(next)}
              renderItem={(a, { handle }) => (
                <div className="flex items-start">
                  {items.length > 1 ? handle : <span className="w-2 shrink-0" />}
                  <div className="flex-1 min-w-0 py-2 pr-1 flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setZoom(zoom === a.id ? null : a.id)} aria-label={L('Bild groß zeigen', 'Show picture large')} aria-expanded={zoom === a.id} className="shrink-0" data-testid="att-thumb">
                        {zoom === a.id ? <span className="block w-14 h-14 rounded-lg border border-[var(--color-border)] text-[11px] text-[var(--color-text-faint)] flex items-center justify-center text-center">{L('klein', 'small')}</span> : <Thumb mediaId={a.mediaId} big={false} />}
                      </button>
                      <input className="input flex-1 min-w-0" value={a.title} onChange={(e) => patch(a.id, { title: e.target.value })} placeholder={L('Name, z. B. Vollmacht', 'Name, e.g. power of attorney')} aria-label={L('Name des Anhangs', 'Attachment name')} data-testid="att-title" />
                    </div>
                    {zoom === a.id && <Thumb mediaId={a.mediaId} big />}
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 min-h-[44px] text-[14px] text-[var(--color-text)] cursor-pointer">
                        <input type="checkbox" className="w-5 h-5" checked={a.inPdf} onChange={(e) => patch(a.id, { inPdf: e.target.checked })} data-testid="att-inpdf" />
                        {L('Im PDF', 'In the PDF')}
                      </label>
                      {confirmId === a.id ? (
                        <span className="flex items-center gap-3 text-[13px]">
                          <button type="button" onClick={() => { setConfirmId(null); void deleteOwnMedia(a.mediaId); setPlanAttachments(items.filter((x) => x.id !== a.id)); }} className="min-h-[44px] px-1 text-[var(--color-danger)] underline underline-offset-2" data-testid="att-delete-yes">{L('Ja, entfernen', 'Yes, remove')}</button>
                          <button type="button" onClick={() => setConfirmId(null)} className="min-h-[44px] px-1 underline underline-offset-2">{L('Nein', 'No')}</button>
                        </span>
                      ) : (
                        <button type="button" onClick={() => setConfirmId(a.id)} className="min-h-[44px] px-2 inline-flex items-center gap-1 text-[13px] text-[var(--color-text-faint)] hover:text-[var(--color-danger)]" aria-label={L('Anhang entfernen', 'Remove attachment')} data-testid="att-delete"><X size={15} />{L('Entfernen', 'Remove')}</button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            />
          )}
        </div>
      )}
    </Card>
  );
}
