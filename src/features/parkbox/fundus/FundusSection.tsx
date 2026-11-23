import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ImagePlus, Search, Shuffle, Type, Link2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Chip } from '../../../components/ui/Chip';
import { useSettings } from '../../../state/SettingsContext';
import { createId } from '../../../services/storage/repository';
import { ownMediaUrl, saveOwnMedia } from '../../../services/mediaStore';
import { normalizeText } from '../../../services/duplicates';
import { fundusRepo, fundusTitle, type FundusItem } from './fundusRepo';
import { shrinkForFundus } from './fundusImage';
import { recognizeText } from './ocr';
import { linkLabel } from './fundusLinks';
import { FundusDetail } from './FundusDetail';
import { FundusThumb } from './FundusThumb';
export { FundusThumb };

export function fmtBytes(b: number, lang: 'de' | 'en'): string {
  const n = b / (1024 * 1024);
  const s = n < 0.1 ? '< 0,1' : n < 10 ? n.toFixed(1) : String(Math.round(n));
  return `${lang === 'en' ? s.replace(',', '.') : s.replace('.', ',')} MB`;
}

/** Erkennt den Text eines Fundstücks und trägt ihn ein (mit Zwischenständen, falls die App währenddessen geschlossen wird). */
export async function ocrFundusItem(id: string): Promise<void> {
  const it = fundusRepo.getById(id);
  if (!it?.mediaId) return;
  fundusRepo.save({ ...it, ocrState: 'laeuft' });
  try {
    const url = await ownMediaUrl(it.mediaId);
    if (!url) throw new Error('gone');
    const blob = await (await fetch(url)).blob();
    const text = await recognizeText(blob);
    const cur = fundusRepo.getById(id);
    if (!cur) return;
    // einen von dir geänderten Text nie überschreiben
    fundusRepo.save({ ...cur, ocrText: cur.ocrText?.trim() ? cur.ocrText : text || undefined, ocrState: text ? 'fertig' : 'nichts', updatedAt: new Date().toISOString() });
  } catch {
    const cur = fundusRepo.getById(id);
    if (cur) fundusRepo.save({ ...cur, ocrState: 'fehler' });
  }
  window.dispatchEvent(new Event('fundus-changed'));
}

export function FundusSection() {
  const { settings, updateSettings } = useSettings();
  const lang: 'de' | 'en' = settings.language === 'en' ? 'en' : 'de';
  const L = (de: string, en: string) => (lang === 'en' ? en : de);
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<FundusItem[]>(() => fundusRepo.getAll());
  const [query, setQuery] = useState('');
  const [onlyLoose, setOnlyLoose] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [working, setWorking] = useState(0);
  const [drag, setDrag] = useState(false);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const openId = params.get('id');

  const reload = useCallback(() => setItems(fundusRepo.getAll()), []);
  useEffect(() => {
    window.addEventListener('fundus-changed', reload);
    return () => window.removeEventListener('fundus-changed', reload);
  }, [reload]);

  // Bilder, deren Erkennung beim letzten Mal unterbrochen wurde (App geschlossen), werden fortgesetzt
  useEffect(() => {
    if (settings.fundusAutoOcr === false) return;
    const pending = fundusRepo.getAll().filter((f) => f.mediaId && (f.ocrState === 'wartet' || f.ocrState === 'laeuft'));
    pending.forEach((f) => { void ocrFundusItem(f.id).then(reload); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const say = (m: string) => { setMsg(m); window.setTimeout(() => setMsg(''), 3500); };

  const addFiles = useCallback(async (files: File[] | Blob[]) => {
    const imgs = (files as Array<File | Blob>).filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) return;
    setWorking((n) => n + imgs.length);
    let ok = 0;
    for (const f of imgs) {
      const small = await shrinkForFundus(f);
      const ref = small ? await saveOwnMedia(small, 'fundus.jpg') : null;
      if (ref && small) {
        const now = new Date().toISOString();
        const auto = settings.fundusAutoOcr !== false;
        const item: FundusItem = { id: createId('fund'), mediaId: ref.id, bytes: small.size, ocrState: auto ? 'wartet' : undefined, createdAt: now, updatedAt: now };
        fundusRepo.save(item);
        ok += 1;
        reload();
        if (auto) void ocrFundusItem(item.id).then(reload);
      }
      setWorking((n) => n - 1);
    }
    if (ok) say(ok === 1 ? L('Liegt jetzt im Fundus.', 'It is in the Fundus now.') : L(`${ok} Bilder liegen jetzt im Fundus.`, `${ok} pictures are in the Fundus now.`));
    else say(L('Das Bild konnte nicht abgelegt werden.', 'The picture could not be stored.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.fundusAutoOcr, reload]);

  // Einfügen (Strg+V / langes Tippen → Einfügen) und Hineinziehen
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
      if (files.length) { e.preventDefault(); void addFiles(files); }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles]);

  function addText() {
    const t = draft.trim();
    if (!t) return;
    const now = new Date().toISOString();
    fundusRepo.save({ id: createId('fund'), text: t, createdAt: now, updatedAt: now });
    setDraft('');
    setTextOpen(false);
    reload();
    say(L('Liegt jetzt im Fundus.', 'It is in the Fundus now.'));
  }

  const sorted = useMemo(() => [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [items]);
  const shown = useMemo(() => {
    const q = normalizeText(query);
    return sorted.filter((f) => {
      if (onlyLoose && (f.links?.length ?? 0) > 0) return false;
      if (!q) return true;
      const hay = normalizeText([f.text, f.ocrText, f.note, ...(f.links ?? []).map((l) => linkLabel(l))].filter(Boolean).join(' '));
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [sorted, query, onlyLoose]);

  const totalBytes = items.reduce((s, f) => s + (f.bytes ?? 0), 0);
  const looseCount = items.filter((f) => (f.links?.length ?? 0) === 0).length;
  const current = openId ? items.find((f) => f.id === openId) : undefined;
  const openItem = (id: string | null) => {
    const p = new URLSearchParams(params);
    if (id) p.set('id', id); else p.delete('id');
    setParams(p, { replace: true });
  };
  function surprise() {
    if (!items.length) return;
    const pick = items[Math.floor(Math.random() * items.length)];
    openItem(pick.id);
  }
  function nextLoose(fromId: string): string | null {
    const loose = sorted.filter((f) => (f.links?.length ?? 0) === 0);
    if (!loose.length) return null;
    const i = loose.findIndex((f) => f.id === fromId);
    return loose[(i + 1) % loose.length]?.id ?? null;
  }

  return (
    <section
      data-testid="fundus-section"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); void addFiles(Array.from(e.dataTransfer.files)); }}
    >
      <p className="text-[13.5px] text-[var(--color-text-muted)] leading-relaxed mb-3" data-testid="fundus-intro">
        {L('Hier darf alles einfach hineinfallen: Screenshots, Fotos, Gedanken. Ohne Titel, ohne Ordner. Der Text in Bildern wird auf deinem Gerät gelesen, damit du alles über die Lupe wiederfindest. Sortieren ist freiwillig – jetzt, später oder nie.', 'Anything may simply drop in here: screenshots, photos, thoughts. No title, no folder. Text in pictures is read on your device so you can find everything with the magnifier. Sorting is optional – now, later or never.')}
      </p>

      <div className={`rounded-[14px] p-4 text-center border-2 border-dashed transition ${drag ? 'border-[var(--color-primary)] bg-[var(--color-surface-muted)]' : 'border-[var(--color-border-strong,var(--color-border))]'}`} data-testid="fundus-drop">
        <div className="flex flex-wrap gap-2 justify-center">
          <Button onClick={() => fileRef.current?.click()} data-testid="fundus-add-image"><ImagePlus size={16} /> {L('Bild / Screenshot', 'Picture / screenshot')}</Button>
          <Button variant="secondary" onClick={() => setTextOpen((v) => !v)} data-testid="fundus-add-text-btn"><Type size={16} /> {L('Text', 'Text')}</Button>
        </div>
        <p className="text-[12px] text-[var(--color-text-faint)] mt-2">{L('Du kannst auch Bilder hierher ziehen oder einfügen.', 'You can also drag or paste pictures here.')}</p>
        {working > 0 && <p className="text-[12.5px] text-[var(--color-text-muted)] mt-2" role="status" data-testid="fundus-working">{L('Wird abgelegt …', 'Storing …')}</p>}
        <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" data-testid="fundus-file" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; void addFiles(f); }} />
      </div>

      {textOpen && (
        <div className="mt-3 flex flex-col gap-2" data-testid="fundus-text-form">
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} placeholder={L('Was willst du dir merken?', 'What do you want to remember?')} className="w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-[15px]" data-testid="fundus-text-input" />
          <div className="flex gap-2">
            <Button size="sm" onClick={addText} disabled={!draft.trim()} data-testid="fundus-text-save">{L('Hineinlegen', 'Put in')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setTextOpen(false)}>{L('Abbrechen', 'Cancel')}</Button>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <>
          <div className="relative mt-5">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-faint)]" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={L('Im Fundus suchen …', 'Search the Fundus …')} aria-label={L('Im Fundus suchen', 'Search the Fundus')} className="w-full rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] pl-9 pr-4 py-2.5 text-[14.5px]" data-testid="fundus-search" />
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <Chip selected={onlyLoose} onClick={() => setOnlyLoose((v) => !v)} data-testid="fundus-filter-loose"><Link2 size={14} /> {L(`Noch lose (${looseCount})`, `Not linked yet (${looseCount})`)}</Chip>
            <Chip onClick={surprise} data-testid="fundus-surprise"><Shuffle size={14} /> {L('Überrasch mich', 'Surprise me')}</Chip>
          </div>
          <p className="text-[12.5px] text-[var(--color-text-muted)] mt-3" data-testid="fundus-count">
            {L(`${items.length} im Fundus`, `${items.length} in the Fundus`)}{totalBytes > 0 ? ` · ${L('braucht', 'uses')} ${fmtBytes(totalBytes, lang)}` : ''}
          </p>
          {shown.length === 0 ? (
            <p className="text-[13.5px] text-[var(--color-text-faint)] mt-3">{L('Dazu liegt gerade nichts im Fundus. Vielleicht hilft ein anderes Wort – oder die Lupe oben sucht in der ganzen App.', 'Nothing here matches. Maybe another word helps – or the magnifier searches the whole app.')} <Link to="/suche" className="underline text-[var(--color-primary)]">{L('Lupe', 'Magnifier')}</Link></p>
          ) : (
            <ul className="grid grid-cols-3 gap-2 mt-3" data-testid="fundus-grid">
              {shown.map((f) => {
                const n = f.links?.length ?? 0;
                return (
                  <li key={f.id}>
                    <button type="button" onClick={() => openItem(f.id)} className="relative block w-full aspect-square rounded-[10px] overflow-hidden border border-[var(--color-border)] bg-[var(--color-surface)] text-left" data-testid="fundus-tile" aria-label={fundusTitle(f, lang)}>
                      {f.mediaId ? <FundusThumb mediaId={f.mediaId} className="w-full h-full object-cover" /> : <span className="block p-2 text-[12px] leading-snug text-[var(--color-text)] overflow-hidden h-full">{f.text}</span>}
                      <span className="absolute left-1 bottom-1 flex gap-1">
                        {n > 0 && <span className="rounded-full bg-black/60 text-white text-[10.5px] px-1.5 py-0.5">🔗 {n}</span>}
                        {f.ocrState === 'laeuft' || f.ocrState === 'wartet' ? <span className="rounded-full bg-black/60 text-white text-[10.5px] px-1.5 py-0.5">…</span> : f.ocrText ? <span className="rounded-full bg-black/60 text-white text-[10.5px] px-1.5 py-0.5">Aa</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <label className="flex items-start gap-2 mt-6 text-[12.5px] text-[var(--color-text-muted)]">
            <input type="checkbox" className="mt-0.5" checked={settings.fundusAutoOcr !== false} onChange={(e) => updateSettings({ fundusAutoOcr: e.target.checked })} data-testid="fundus-auto-ocr" />
            <span>{L('Text in neuen Bildern automatisch lesen (läuft nur auf diesem Gerät)', 'Read text in new pictures automatically (runs on this device only)')}</span>
          </label>
          <label className="flex items-start gap-2 mt-2 text-[12.5px] text-[var(--color-text-muted)]">
            <input type="checkbox" className="mt-0.5" checked={settings.fundusResurface !== false} onChange={(e) => updateSettings({ fundusResurface: e.target.checked })} data-testid="fundus-resurface" />
            <span>{L('Ab und zu ein Fundstück auf der Startseite zeigen („Das hattest du dir gemerkt“) – höchstens alle 3 Tage, immer wegklickbar', 'Now and then show a find on the start page (“You wanted to remember this”) – at most every 3 days, always dismissible')}</span>
          </label>
          <p className="text-[12px] text-[var(--color-text-faint)] mt-3 leading-relaxed">{L('Bilder werden beim Ablegen verkleinert und bleiben nur auf diesem Gerät. In die Sicherung (Einstellungen) kommen sie mit. Wer sehr viele Screenshots hat, lässt sie am besten in der Foto-App und legt nur die wichtigen hier ab.', 'Pictures are shrunk when stored and stay on this device only. They are part of the backup (Settings). If you have very many screenshots, keep them in your photo app and store only the important ones here.')}</p>
        </>
      )}
      {items.length === 0 && working === 0 && <p className="text-[13px] text-[var(--color-text-faint)] mt-4" data-testid="fundus-empty">{L('Noch nichts im Fundus. Das erste Stück darf ganz klein sein.', 'Nothing in the Fundus yet. The first piece may be tiny.')}</p>}

      {current && (
        <FundusDetail
          key={current.id}
          item={current}
          onClose={() => openItem(null)}
          onChanged={reload}
          onNextLoose={() => { const n = nextLoose(current.id); if (n && n !== current.id) openItem(n); else openItem(null); }}
          onDeleted={() => { reload(); openItem(null); }}
        />
      )}
      {msg && <div className="fixed left-1/2 -translate-x-1/2 bottom-28 z-40 rounded-full px-4 py-2 text-[13.5px] shadow-lg pointer-events-none" style={{ background: 'var(--color-text)', color: 'var(--color-surface)' }} role="status" data-testid="fundus-toast">{msg}</div>}
    </section>
  );
}

