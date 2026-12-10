import { PdfDoc, hexToRgb, measureText, setEmojiImages, type RGB } from '../../services/pdf/pdfBuilder';
import { prepareEmojis } from '../../services/pdf/emojiImages';
import { toJpeg, type JpegImage } from '../../services/pdf/jpeg';
import { svgToPngBlob } from '../../services/snapshot';
import { ownMediaUrl } from '../../services/mediaStore';
import { parseBlocks, parseInline } from '../../services/richText';
import { appointmentsRepo, parseDay } from '../calendar/calendarRepo';
import { projectsRepo } from '../projects/projectModel';
import { mindmapRepo } from '../mindmap/mindmapModel';
import { diaryRepo } from '../diary/diaryRepo';
import { isBookLocked } from '../diary/bookLock';
import { DIARY_DEFAULT_CATEGORY_ID, DIARY_DEFAULT_CATEGORY_LABEL, diaryCategoriesStore, effectiveDiaryCategory } from '../diary/diaryCategories';
import { getCategoryStyle } from '../diary/diaryCategoryStyles';
import { POLYVAGAL_ZONE_META } from '../polyvagal/polyvagalMeta';
import { boxArtSvg } from './BoxArt';
import { fundusRepo, fundusTitle, type FundusItem } from './fundus/fundusRepo';
import { linkLabel } from './fundus/fundusLinks';
import { levelInfo, levelRank, parkNotesRepo, slipColor, slipLevel, waitItemsRepo, SLIP_LEVELS, type ParkNote, type WaitItem, type WaitKind } from './parkboxRepo';
import { slipPlace } from './slipAttach';
import type { TranslationDictionary } from '../../i18n/de';
import type { DiaryEntry } from '../../data/types';

/**
 * Parkbox, Wartezimmer, Fundus und Tagebuch als PDF – einzeln oder in beliebiger Kombination.
 * Jede Seite trägt oben das Datum; jeder Bereich hat seine Farbe, die Parkbox ihr Bild, der Fundus
 * alle Bilder in voller Größe.
 */
export interface NotesPdfOptions {
  lang: 'de' | 'en';
  t: TranslationDictionary;
  parkbox?: { extras: boolean };
  wait?: boolean;
  fundus?: boolean;
  diary?: { fromDay: string; toDay: string; categoryId?: string | 'all' };
}

type Row = { h: number; draw: (x: number, y: number, w: number) => void };

const GAP = 7;
const PAD = 9;
const INK: RGB = [45, 45, 42];
const MUTED: RGB = [110, 110, 105];

const pageBottom = (doc: PdfDoc) => doc.height - doc.margin - 14;
const lineH = (size: number) => size * 1.38;
const tint = (c: RGB, k: number): RGB => [Math.round(255 - (255 - c[0]) * k), Math.round(255 - (255 - c[1]) * k), Math.round(255 - (255 - c[2]) * k)];

function dateLong(d: Date, lang: 'de' | 'en'): string {
  return d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
function dateShort(iso: string, lang: 'de' | 'en'): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
function timeShort(iso: string, lang: 'de' | 'en'): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(lang === 'en' ? 'en-GB' : 'de-DE', { hour: '2-digit', minute: '2-digit' });
}

/** text rows (wrapped) */
function textRows(doc: PdfDoc, text: string, w: number, o: { size?: number; bold?: boolean; italic?: boolean; color?: RGB; indent?: number } = {}): Row[] {
  const size = o.size ?? 10.5;
  const indent = o.indent ?? 0;
  const lines = doc.wrap(text, size, !!o.bold, w - indent);
  return lines.map((ln) => ({
    h: lineH(size),
    draw: (x, y) => { if (ln) doc.text(x + indent, y, ln, { size, bold: o.bold, italic: o.italic, color: o.color ?? INK }); },
  }));
}
const spacer = (h: number): Row => ({ h, draw: () => undefined });
function imageRow(doc: PdfDoc, img: JpegImage, maxW: number, maxH: number): Row {
  const k = Math.min(maxW / img.w, maxH / img.h, 1.5);
  const dw = img.w * k;
  const dh = img.h * k;
  return { h: dh + 4, draw: (x, y, ww) => doc.image(img.bytes, img.w, img.h, x + Math.max(0, (ww - dw) / 2), y, dw, dh) };
}

/**
 * A card made of rows. Small cards stay in one piece (they move to the next page if needed),
 * very long ones continue on the next page with the card colour carried along.
 */
function card(doc: PdfDoc, rows: Row[], o: { fill: RGB; stroke?: RGB; bar?: RGB; x?: number; w?: number; gap?: number }) {
  const x = o.x ?? doc.margin;
  const w = o.w ?? doc.contentWidth;
  const total = rows.reduce((s, r) => s + r.h, 0) + PAD * 2;
  const body = pageBottom(doc) - doc.margin;
  if (total <= body && doc.y + total > pageBottom(doc)) doc.addPage();
  let i = 0;
  while (i < rows.length) {
    if (doc.y + PAD * 2 + rows[i].h > pageBottom(doc)) doc.addPage();
    const avail = pageBottom(doc) - doc.y - PAD * 2;
    let j = i;
    let h = 0;
    while (j < rows.length && (h + rows[j].h <= avail || j === i)) { h += rows[j].h; j++; }
    doc.rect(x, doc.y, w, h + PAD * 2, { fill: o.fill, stroke: o.stroke ?? tint([0, 0, 0], 0.18), lineWidth: 0.6 });
    if (o.bar) doc.rect(x, doc.y, 4, h + PAD * 2, { fill: o.bar });
    let yy = doc.y + PAD;
    for (let k = i; k < j; k++) { rows[k].draw(x + PAD + (o.bar ? 4 : 0), yy, w - PAD * 2); yy += rows[k].h; }
    doc.y += h + PAD * 2 + (j >= rows.length ? (o.gap ?? GAP) : 0);
    i = j;
    if (i < rows.length) doc.addPage();
  }
}

/** coloured title band of a section */
function band(doc: PdfDoc, title: string, right: string, fill: RGB, ink: RGB) {
  doc.ensure(60);
  const h = 34;
  doc.rect(doc.margin, doc.y, doc.contentWidth, h, { fill });
  doc.text(doc.margin + 14, doc.y + 9, title, { size: 15, bold: true, color: ink });
  if (right) {
    const rw = measureText(right, 9.5);
    doc.text(doc.margin + doc.contentWidth - 14 - rw, doc.y + 12, right, { size: 9.5, color: ink });
  }
  doc.y += h + 10;
}

function subHeading(doc: PdfDoc, text: string, dot?: RGB) {
  doc.ensure(95);
  doc.space(4);
  if (dot) doc.circle(doc.margin + 5, doc.y + 6.5, 4.4, { fill: dot, stroke: [90, 90, 90], lineWidth: 0.5 });
  doc.text(doc.margin + (dot ? 15 : 0), doc.y, text, { size: 11, bold: true, color: [70, 70, 66] });
  doc.y += 19;
}

async function mediaJpeg(mediaId: string | undefined, maxSide: number): Promise<JpegImage | null> {
  if (!mediaId) return null;
  try {
    const url = await ownMediaUrl(mediaId);
    if (!url) return null;
    const blob = await (await fetch(url)).blob();
    return await toJpeg(blob, maxSide, 0.82);
  } catch {
    return null;
  }
}

/* ───────────────────────── Parkbox ───────────────────────── */

async function parkboxSection(doc: PdfDoc, o: NotesPdfOptions, first: boolean) {
  const L = (de: string, en: string) => (o.lang === 'en' ? en : de);
  const all = parkNotesRepo.getAll();
  const loose = all.filter((n) => !n.projectId && !n.attach);
  const open = loose.filter((n) => !n.archived && !n.done).sort((a, b) => levelRank(a) - levelRank(b) || b.createdAt.localeCompare(a.createdAt));
  const pinned = all.filter((n) => n.attach).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const done = loose.filter((n) => n.done).sort((a, b) => (b.doneAt ?? b.updatedAt).localeCompare(a.doneAt ?? a.updatedAt));
  const archived = loose.filter((n) => n.archived && !n.done).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  if (!first) doc.addPage();
  band(doc, `📦 ${L('Parkbox', 'Park box')}`, L(`${open.length} Zettel in der Box`, `${open.length} slips in the box`), [243, 227, 168], [61, 58, 46]);

  // the box as a picture on a soft panel
  const panelH = 168;
  doc.ensure(panelH + 10);
  doc.rect(doc.margin, doc.y, doc.contentWidth, panelH, { fill: [253, 247, 222], stroke: [235, 222, 170], lineWidth: 0.6 });
  try {
    const png = await svgToPngBlob(boxArtSvg(open.map((n) => levelInfo(slipLevel(n)).bg), L('Parkbox', 'Park box')), { maxSide: 900, background: '#fdf7de' });
    const jpg = png ? await toJpeg(png, 900, 0.9) : null;
    if (jpg) {
      const dh = 128;
      const dw = (jpg.w / jpg.h) * dh;
      doc.image(jpg.bytes, jpg.w, jpg.h, doc.margin + (doc.contentWidth - dw) / 2, doc.y + 8, dw, dh);
    }
  } catch { /* the list below is complete without the picture */ }
  const count = open.length === 0 ? L('Die Box ist leer – und bereit.', 'The box is empty – and ready.') : open.length === 1 ? L('1 Zettel liegt sicher hier.', '1 slip is safe here.') : L(`${open.length} Zettel liegen sicher hier.`, `${open.length} slips are safe here.`);
  const cw = measureText(count, 10.5);
  doc.text(doc.margin + (doc.contentWidth - cw) / 2, doc.y + 142, count, { size: 10.5, color: [107, 74, 34] });
  doc.y += panelH + 12;

  const slipCard = async (n: ParkNote, fill: RGB, ink: RGB, state: 'open' | 'pinned' | 'done' | 'archive') => {
    const w = doc.contentWidth - PAD * 2;
    const rows: Row[] = [];
    if (state === 'done') rows.push(...textRows(doc, `✅ ${n.text}`, w, { size: 10.5, color: ink }));
    else rows.push(...textRows(doc, n.text, w, { size: 11, color: ink }));
    const meta: string[] = [];
    if (state === 'open' || state === 'pinned' || state === 'archive') meta.push(levelInfo(slipLevel(n))[o.lang]);
    meta.push(`${L('angelegt', 'created')} ${dateShort(n.createdAt, o.lang)}`);
    if (n.deliverAt && !n.deliveredAt) meta.push(`${L('fliegt auf die Startseite am', 'flies to the start page on')} ${dateShort(n.deliverAt, o.lang)} ${timeShort(n.deliverAt, o.lang)}`);
    else if (n.deliveredAt) meta.push(`${L('war auf der Startseite am', 'was on the start page on')} ${dateShort(n.deliveredAt, o.lang)}`);
    if (n.done && n.doneAt) meta.push(`${L('erledigt am', 'done on')} ${dateShort(n.doneAt, o.lang)}`);
    if (n.origin === 'wait') meta.push(L('aus dem Wartezimmer', 'from the waiting room'));
    const place = slipPlace(n, o.lang);
    if (place) meta.push(`${L('hängt bei', 'pinned to')}: ${place.icon} ${place.label}`);
    if (n.support) meta.push(`🤝 ${L('Dabei brauche ich Unterstützung', 'I need support with this')}`);
    rows.push(spacer(2), ...textRows(doc, meta.join('  ·  '), w, { size: 8.5, color: ink.map((v) => Math.min(255, v + 40)) as RGB }));
    const img = await mediaJpeg(n.mediaId, 1100);
    if (img) rows.push(spacer(4), imageRow(doc, img, 210, 170));
    else if (n.mediaId) rows.push(...textRows(doc, L('(Foto konnte nicht gelesen werden)', '(photo could not be read)'), w, { size: 8.5, italic: true, color: ink }));
    card(doc, rows, { fill, stroke: [190, 190, 190] });
  };

  // open slips, grouped by how urgent they are
  for (const lv of SLIP_LEVELS) {
    const group = open.filter((n) => slipLevel(n) === lv.id);
    if (group.length === 0) continue;
    subHeading(doc, `${lv[o.lang]} · ${group.length}`, hexToRgb(lv.bg));
    for (const n of group) await slipCard(n, hexToRgb(lv.bg), hexToRgb(lv.ink), 'open');
  }
  if (open.length === 0) doc.paragraph(L('Im Moment liegt kein Zettel in der Box.', 'There is no slip in the box right now.'), { size: 10.5, color: MUTED });

  if (pinned.length > 0) {
    subHeading(doc, `${L('Angeheftete Zettel', 'Pinned slips')} · ${pinned.length}`);
    for (const n of pinned) { const c = slipColor(n); await slipCard(n, hexToRgb(c.bg), hexToRgb(c.ink), 'pinned'); }
  }
  if (o.parkbox?.extras) {
    if (done.length > 0) {
      subHeading(doc, `${L('Erledigt', 'Done')} · ${done.length}`);
      for (const n of done) await slipCard(n, [238, 242, 236], [90, 100, 90], 'done');
    }
    if (archived.length > 0) {
      subHeading(doc, `${L('Archiv', 'Archive')} · ${archived.length}`);
      for (const n of archived) await slipCard(n, [236, 236, 232], [90, 90, 86], 'archive');
    }
  }
}

/* ───────────────────────── Wartezimmer ───────────────────────── */

const KIND_LABEL: Record<WaitKind, { de: string; en: string }> = {
  idee: { de: '💡 Idee', en: '💡 Idea' },
  projekt: { de: '🧩 Vorhaben', en: '🧩 Undertaking' },
  aktivitaet: { de: '🌿 Aktivität', en: '🌿 Activity' },
};

function waitSection(doc: PdfDoc, o: NotesPdfOptions, first: boolean) {
  const L = (de: string, en: string) => (o.lang === 'en' ? en : de);
  const items = waitItemsRepo.getAll();
  const apptOf = (w: WaitItem) => (w.appointmentId ? appointmentsRepo.getById(w.appointmentId) : undefined);
  const waiting = items.filter((w) => !apptOf(w));
  const scheduled = items.filter((w) => apptOf(w));
  const BLUE: RGB = [74, 119, 148];

  if (!first) doc.addPage();
  band(doc, `🪑 ${L('Wartezimmer', 'Waiting room')}`, L(`${waiting.length} warten · ${scheduled.length} mit Zeitraum`, `${waiting.length} waiting · ${scheduled.length} with a slot`), [53, 86, 110], [255, 255, 255]);
  doc.paragraph(L('Ideen, Vorhaben und Wünsche – sie haben hier einen festen Platz und warten, bis ihre Zeit kommt.', 'Ideas, plans and wishes – each has a fixed seat and waits until its time comes.'), { size: 9.5, italic: true, color: MUTED, gap: 8 });

  const waitCard = (w: WaitItem, place: number | null) => {
    const a = apptOf(w);
    const textW = doc.contentWidth - PAD * 2;
    const ind = 34;
    const rows: Row[] = [];
    rows.push(...textRows(doc, KIND_LABEL[w.kind][o.lang].toUpperCase(), textW, { size: 8.5, bold: true, color: BLUE, indent: ind }));
    rows.push(...textRows(doc, w.title, textW, { size: 12, bold: true, color: INK, indent: ind }));
    if (w.need) rows.push(...textRows(doc, `💛 ${L('Bedürfnis dahinter', 'Need behind it')}: ${w.need}`, textW, { size: 10, color: [80, 80, 76], indent: ind }));
    if (w.note) rows.push(...textRows(doc, w.note, textW, { size: 10, color: [70, 70, 66], indent: ind }));
    if (a) {
      const when = `${parseDay(a.date).toLocaleDateString(o.lang === 'en' ? 'en-GB' : 'de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })}, ${a.time}${a.endTime ? `–${a.endTime}` : ''}`;
      rows.push(...textRows(doc, `📅 ${when} · ${L('im Kalender', 'in the calendar')}`, textW, { size: 10, bold: true, color: [63, 111, 144], indent: ind }));
    }
    if (w.projectId) {
      const p = projectsRepo.getById(w.projectId);
      rows.push(...textRows(doc, `🧩 ${L('im Projekt', 'in project')}: ${p?.title ?? L('(gelöscht)', '(deleted)')}`, textW, { size: 9.5, color: [80, 80, 76], indent: ind }));
    }
    rows.push(...textRows(doc, `${L('aufgenommen am', 'added on')} ${dateShort(w.createdAt, o.lang)}`, textW, { size: 8.5, color: MUTED, indent: ind }));
    // numbered seat, drawn with the first row at the card's left edge
    if (place !== null) {
      const firstRow = rows[0];
      const origDraw = firstRow.draw;
      firstRow.draw = (x, y, ww) => {
        doc.circle(x + 13, y + 11, 12, { fill: BLUE });
        const s = String(place);
        doc.text(x + 13 - measureText(s, 11, true) / 2, y + 6, s, { size: 11, bold: true, color: [255, 255, 255] });
        origDraw(x, y, ww);
      };
    }
    card(doc, rows, { fill: [244, 249, 253], stroke: [170, 197, 216] });
  };

  if (items.length === 0) doc.paragraph(L('Im Wartezimmer sitzt gerade nichts.', 'Nothing is waiting right now.'), { size: 10.5, color: MUTED });
  if (waiting.length > 0) {
    subHeading(doc, `${L('Wartet noch', 'Still waiting')} · ${waiting.length}`, BLUE);
    waiting.forEach((w, i) => waitCard(w, i + 1));
  }
  if (scheduled.length > 0) {
    subHeading(doc, `${L('Hat schon einen Zeitraum', 'Already has a slot')} · ${scheduled.length}`, BLUE);
    scheduled.forEach((w) => waitCard(w, null));
  }
}

/* ───────────────────────── Fundus ───────────────────────── */

async function fundusSection(doc: PdfDoc, o: NotesPdfOptions, first: boolean) {
  const L = (de: string, en: string) => (o.lang === 'en' ? en : de);
  const items = fundusRepo.getAll().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const withPic = items.filter((i) => i.mediaId).length;
  const PURPLE: RGB = [201, 182, 232];

  if (!first) doc.addPage();
  band(doc, `🧺 ${L('Fundus', 'Finds box')}`, L(`${items.length} Fundstücke · ${withPic} mit Bild`, `${items.length} finds · ${withPic} with a picture`), PURPLE, [46, 37, 64]);
  doc.paragraph(L('Bilder und Texte, die du dir merken wolltest – jedes Bild ist hier in voller Größe dabei.', 'Pictures and texts you wanted to remember – every picture is included here at full size.'), { size: 9.5, italic: true, color: MUTED, gap: 8 });
  if (items.length === 0) doc.paragraph(L('Im Fundus liegt noch nichts.', 'Nothing in the finds box yet.'), { size: 10.5, color: MUTED });

  for (const it of items as FundusItem[]) {
    const img = await mediaJpeg(it.mediaId, 1500);
    const fullW = doc.contentWidth - PAD * 2;
    const rows: Row[] = [];
    const dateLabel = new Date(it.createdAt).toLocaleDateString(o.lang === 'en' ? 'en-GB' : 'de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
    const heading = it.mediaId ? L(`Bild vom ${dateLabel}`, `Picture from ${dateLabel}`) : L(`Text vom ${dateLabel}`, `Text from ${dateLabel}`);
    rows.push(...textRows(doc, heading, fullW, { size: 12.5, bold: true, color: [46, 37, 64] }));
    if (it.links && it.links.length > 0) rows.push(...textRows(doc, `${L('verknüpft mit', 'linked to')}: ${it.links.map((l) => linkLabel(l)).join(', ')}`, fullW, { size: 8.5, color: MUTED }));
    if (img) rows.push(spacer(5), imageRow(doc, img, fullW, 400));
    else if (it.mediaId) rows.push(spacer(3), ...textRows(doc, L('(Das Bild konnte nicht gelesen werden.)', '(The picture could not be read.)'), fullW, { size: 9, italic: true, color: [150, 60, 60] }));
    if (it.note?.trim()) rows.push(spacer(4), ...textRows(doc, `${L('Meine Notiz', 'My note')}: ${it.note.trim()}`, fullW, { size: 10.5, bold: true, color: INK }));
    if (it.text?.trim()) rows.push(spacer(3), ...textRows(doc, it.text.trim(), fullW, { size: 10.5, color: INK }));
    if (it.ocrText?.trim()) {
      rows.push(spacer(4), ...textRows(doc, L('Text im Bild', 'Text in the picture'), fullW, { size: 8.5, bold: true, color: MUTED }));
      rows.push(...textRows(doc, it.ocrText.trim(), fullW, { size: 9.5, color: [70, 70, 66] }));
    }
    card(doc, rows, { fill: tint(PURPLE, 0.16), stroke: tint(PURPLE, 0.8), gap: 10 });
  }
}

/* ───────────────────────── Tagebuch ───────────────────────── */

const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function diaryEntries(d: NonNullable<NotesPdfOptions['diary']>): DiaryEntry[] {
  return diaryRepo.getAll().filter((e) => {
    const day = localDay(e.createdAt);
    if (day < d.fromDay || day > d.toDay) return false;
    if (isBookLocked(e.categoryId)) return false;
    if (!d.categoryId || d.categoryId === 'all') return true;
    return effectiveDiaryCategory(e.categoryId) === d.categoryId;
  }).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function diaryCategoryLabel(id: string): string {
  if (id === DIARY_DEFAULT_CATEGORY_ID) return DIARY_DEFAULT_CATEGORY_LABEL;
  return diaryCategoriesStore.getAll().find((c) => c.id === id)?.label ?? id;
}

const ZONE_RGB: Record<string, RGB> = { ventral: [74, 140, 110], sympathetic: [212, 160, 60], dorsal: [100, 140, 190] };

async function diarySection(doc: PdfDoc, o: NotesPdfOptions, first: boolean) {
  const L = (de: string, en: string) => (o.lang === 'en' ? en : de);
  const d = o.diary as NonNullable<NotesPdfOptions['diary']>;
  const list = diaryEntries(d);
  const GREEN: RGB = [95, 125, 105];

  if (!first) doc.addPage();
  band(doc, `📔 ${L('Tagebuch', 'Diary')}`, `${list.length} ${list.length === 1 ? L('Eintrag', 'entry') : L('Einträge', 'entries')}`, [214, 228, 217], [40, 62, 48]);
  const rangeTxt = `${dateShort(`${d.fromDay}T12:00:00`, o.lang)} – ${dateShort(`${d.toDay}T12:00:00`, o.lang)}`;
  doc.paragraph(`${L('Zeitraum', 'Period')}: ${rangeTxt}${d.categoryId && d.categoryId !== 'all' ? `  ·  ${diaryCategoryLabel(d.categoryId)}` : ''}`, { size: 9.5, italic: true, color: MUTED, gap: 8 });
  if (list.length === 0) doc.paragraph(L('In diesem Zeitraum gibt es keine Einträge.', 'There are no entries in this period.'), { size: 10.5, color: MUTED });

  let lastDay = '';
  for (const e of list) {
    const day = localDay(e.createdAt);
    if (day !== lastDay) {
      lastDay = day;
      doc.ensure(70);
      doc.space(4);
      doc.rect(doc.margin, doc.y, doc.contentWidth, 20, { fill: [233, 240, 234] });
      doc.text(doc.margin + 10, doc.y + 4.5, dateLong(new Date(e.createdAt), o.lang), { size: 11, bold: true, color: [40, 62, 48] });
      doc.y += 26;
    }
    const catId = effectiveDiaryCategory(e.categoryId);
    const style = getCategoryStyle(catId);
    const accent = style.color && /^#[0-9a-f]{6}$/i.test(style.color) ? hexToRgb(style.color) : GREEN;
    const w = doc.contentWidth - PAD * 2 - 4;
    const rows: Row[] = [];
    const meta = [timeShort(e.createdAt, o.lang), diaryCategoryLabel(catId)];
    if (e.inReview) meta.push(L('im Rückblick', 'in the review'));
    rows.push(...textRows(doc, meta.join('  ·  '), w, { size: 9, bold: true, color: accent.map((v) => Math.min(150, v)) as RGB }));
    rows.push(spacer(2));
    parseBlocks(e.content).forEach((b) => {
      const txt = parseInline(b.text).map((p) => p.text).join('');
      if (b.kind === 'h') rows.push(spacer(2), ...textRows(doc, txt, w, { size: 12, bold: true, color: INK }));
      else if (b.kind === 'li') rows.push(...textRows(doc, `${b.mark === 'heart' ? '♥' : b.mark === 'star' ? '*' : '-'} ${txt}`.replace(/^- /, '• '), w, { size: 10.5, indent: 6 + b.level * 12 }));
      else if (txt.trim() === '') rows.push(spacer(5));
      else rows.push(...textRows(doc, txt, w, { size: 10.5 }));
    });
    if (e.mindmapIds && e.mindmapIds.length > 0) {
      const names = e.mindmapIds.map((id) => mindmapRepo.getById(id)?.title || L('Mindmap', 'Mind map')).join(', ');
      rows.push(spacer(3), ...textRows(doc, `🗺️ ${L('Verbunden mit Mindmap', 'Linked mind map')}: ${names}`, w, { size: 9, color: MUTED }));
    }
    if (e.polyvagalSnapshot && e.polyvagalSnapshot.length > 0) {
      const pts = [...e.polyvagalSnapshot].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      rows.push(spacer(3), ...textRows(doc, `${L('Tageskurve', 'Day curve')}: ${pts.map((p) => `${timeShort(p.createdAt, o.lang)} ${POLYVAGAL_ZONE_META[p.zone].label(o.t)}`).join('  ·  ')}`, w, { size: 8.5, color: MUTED }));
      // small coloured strip: one dot per check-in
      rows.push({ h: 12, draw: (x, y) => pts.slice(0, 40).forEach((p, i) => doc.circle(x + 5 + i * 11, y + 6, 3.6, { fill: ZONE_RGB[p.zone] ?? GREEN })) });
    }
    if (e.photo) {
      const img = await toJpeg(e.photo, 1400, 0.82);
      if (img) rows.push(spacer(5), imageRow(doc, img, 300, 260));
    }
    card(doc, rows, { fill: [252, 251, 247], stroke: [222, 218, 206], bar: accent });
  }
}

/* ───────────────────────── all together ───────────────────────── */

function gatherTexts(o: NotesPdfOptions): string[] {
  const out: string[] = ['📦', '🪑', '🧺', '📔', '🤝', '💛', '📅', '🗺️', '🧩', '💡', '🌿', '✅'];
  if (o.parkbox) parkNotesRepo.getAll().forEach((n) => { out.push(n.text); const p = slipPlace(n, o.lang); if (p) out.push(p.label); });
  if (o.wait) waitItemsRepo.getAll().forEach((w) => out.push(w.title, w.need ?? '', w.note ?? '', projectsRepo.getById(w.projectId ?? '')?.title ?? ''));
  if (o.fundus) fundusRepo.getAll().forEach((i) => out.push(fundusTitle(i, o.lang), i.note ?? '', i.text ?? '', i.ocrText ?? '', ...(i.links ?? []).map((l) => linkLabel(l))));
  if (o.diary) diaryEntries(o.diary).forEach((e) => out.push(e.content, ...(e.mindmapIds ?? []).map((id) => mindmapRepo.getById(id)?.title ?? '')));
  return out;
}

export interface NotesCounts { park: number; wait: number; fundus: number; fundusPictures: number; diary: number }
export function notesCounts(): NotesCounts {
  const fundus = fundusRepo.getAll();
  return {
    park: parkNotesRepo.getAll().filter((n) => !n.projectId && !n.archived && !n.done).length,
    wait: waitItemsRepo.getAll().length,
    fundus: fundus.length,
    fundusPictures: fundus.filter((f) => f.mediaId).length,
    diary: diaryRepo.getAll().filter((e) => !isBookLocked(e.categoryId)).length,
  };
}

export function notesPdfTitle(o: NotesPdfOptions): string {
  const L = (de: string, en: string) => (o.lang === 'en' ? en : de);
  const names = [o.parkbox && L('Parkbox', 'Park box'), o.wait && L('Wartezimmer', 'Waiting room'), o.fundus && L('Fundus', 'Finds box'), o.diary && L('Tagebuch', 'Diary')].filter(Boolean) as string[];
  return names.join(' · ') || L('Notizen', 'Notes');
}

/** the finished PDF – every page carries the date of creation at the top */
export async function buildNotesPdf(o: NotesPdfOptions): Promise<Uint8Array> {
  try { setEmojiImages(await prepareEmojis(gatherTexts(o))); } catch { setEmojiImages(new Map()); }
  try {
    const doc = new PdfDoc('von mir aus');
    const today = new Date();
    doc.setHeader(`${o.lang === 'en' ? 'As of' : 'Stand'}: ${dateLong(today, o.lang)}  ·  ${notesPdfTitle(o)}`);
    const parts = [o.parkbox, o.wait, o.fundus, o.diary].filter(Boolean).length;
    if (parts > 1) doc.heading(notesPdfTitle(o), 1, [40, 60, 45]);
    doc.paragraph(`${o.lang === 'en' ? 'Created on' : 'Erstellt am'} ${dateLong(today, o.lang)}`, { size: 10.5, color: MUTED, gap: 10 });
    let first = true;
    if (o.parkbox) { await parkboxSection(doc, o, first); first = false; }
    if (o.wait) { waitSection(doc, o, first); first = false; }
    if (o.fundus) { await fundusSection(doc, o, first); first = false; }
    if (o.diary) { await diarySection(doc, o, first); first = false; }
    return doc.toBytes();
  } finally {
    setEmojiImages(new Map());
  }
}

