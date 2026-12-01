import { PdfDoc, hexToRgb, type RGB } from './pdfBuilder';
import { deliverPdf, safeFilename } from './pdfShare';
import { toJpeg, type JpegImage } from './jpeg';
import { svgToPngBlob, blobToDataUrl } from '../snapshot';

/** pictures marked `data-pdf-image` (finished pictures like the net drawing) are carried into the PDF as real images */
const pdfImages = new Map<Element, JpegImage>();
/** charts drawn as inline SVG and marked `data-pdf-chart` are drawn into a picture first and then carried in like one */
const pdfCharts = new Map<Element, JpegImage>();

/**
 * "Das PDF funktioniert nicht, er sagt er braucht Safari" — fuer ALLE
 * Druckansichten der App. Every print view (Medi-Log, Bruecken,
 * Lesezeichen, Netzwerk, Quellen, Sicherheitsplan, Meine Entwicklung,
 * ...) is a `.print-only` block that already holds the document's text.
 * iOS blocks window.print() in home-screen mode, so instead of one PDF
 * builder per page this walks that block's DOM and writes the same
 * content as a real PDF: headings, paragraphs, list items, table rows
 * (cells joined with " | "), with the inline size / weight / color
 * where the view set them. Charts (SVG) are carried over only when marked
 * `data-pdf-chart` (drawn into a picture); images only if the view marks them with `data-pdf-image` — pages where the chart matters (the tension
 * curve) have their own chart PDF.
 */
const BLOCK = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'UL', 'OL', 'TABLE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'BLOCKQUOTE', 'PRE', 'LI', 'TR', 'THEAD', 'TBODY']);

function clean(s: string | null): string {
  return (s ?? '').replace(/\s+/g, ' ').trim();
}

/** text of a table cell where block parts (name / role / phone / mail on their own lines) stay apart */
function cellText(c: Element): string {
  const parts: string[] = [];
  c.childNodes.forEach((n) => parts.push(n.nodeType === Node.ELEMENT_NODE ? ` ${n.textContent ?? ''} ` : n.textContent ?? ''));
  return clean(parts.join(''));
}

function parseColor(value: string): RGB | undefined {
  const m = value.trim().match(/^#([0-9a-f]{6})$/i) || value.trim().match(/^#([0-9a-f]{3})$/i);
  if (!m) return undefined;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const n = parseInt(h, 16);
  const rgb: RGB = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  // pure white text would vanish on the white page
  return rgb[0] > 235 && rgb[1] > 235 && rgb[2] > 235 ? undefined : rgb;
}

function styleOf(el: HTMLElement, base: { size: number; bold: boolean; color?: RGB }) {
  const px = parseFloat(el.style.fontSize || '');
  const size = Number.isFinite(px) ? Math.max(8, Math.min(20, Math.round(px * 0.78 * 10) / 10)) : base.size;
  const weight = el.style.fontWeight;
  const bold = base.bold || el.tagName === 'B' || el.tagName === 'STRONG' || weight === 'bold' || Number(weight) >= 600;
  const color = el.style.color ? parseColor(el.style.color) ?? base.color : base.color;
  return { size, bold, color };
}

/** any CSS colour the browser hands back (rgb(...) or #hex) – white allowed (used for fills and header text) */
function cssColor(value: string | undefined | null): RGB | undefined {
  if (!value) return undefined;
  const v = value.trim();
  const m = v.match(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  const h = v.match(/^#([0-9a-f]{6})$/i);
  if (h) return hexToRgb(v);
  return undefined;
}

interface Seg { text: string; bold: boolean; color?: RGB; size: number }
function cellSegs(c: Element): Seg[] {
  const out: Seg[] = [];
  const push = (raw: string, bold: boolean, color: RGB | undefined, size: number) => {
    raw.split(/\n/).forEach((part) => {
      const text = clean(part.replace(/^\s*\u2605\s*/, ''));
      if (text && text !== '—') out.push({ text, bold, color, size });
    });
  };
  const baseBold = Number((c as HTMLElement).style?.fontWeight) >= 600;
  c.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) push(n.textContent ?? '', baseBold, undefined, 8.8);
    else if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as HTMLElement;
      const bold = el.tagName === 'STRONG' || el.tagName === 'B' || Number(el.style.fontWeight) >= 600 || el.style.fontWeight === 'bold';
      const px = parseFloat(el.style.fontSize || '');
      const size = Number.isFinite(px) ? Math.max(7.5, Math.min(11, px * 0.78)) : 8.8;
      push(cellText(el), bold, cssColor(el.style.color), size);
    }
  });
  return out;
}

/** a real table: coloured header, alternating rows, a colour stripe at the left edge, columns by percentage */
function drawGrid(doc: PdfDoc, table: HTMLElement) {
  const pct = (table.dataset.pdfGrid ?? '').split(',').map(Number).filter((n) => n > 0);
  const headRow = table.querySelector('thead tr');
  const heads = headRow ? [...headRow.children] : [];
  const cols = pct.length ? pct : heads.map(() => 100 / Math.max(1, heads.length));
  const total = cols.reduce((a, b) => a + b, 0) || 100;
  const widths = cols.map((p) => (p / total) * doc.contentWidth);
  const xs = widths.map((_, i) => doc.margin + widths.slice(0, i).reduce((a, b) => a + b, 0));
  const pad = 4;
  const headFill = cssColor((heads[0] as HTMLElement | undefined)?.style.background) ?? [90, 90, 90];
  const drawHead = () => {
    if (heads.length === 0) return;
    doc.ensure(40);
    doc.rect(doc.margin, doc.y, doc.contentWidth, 15, { fill: headFill });
    heads.forEach((h, i) => doc.text(xs[i] + pad, doc.y + 3.5, clean(h.textContent), { size: 8.5, bold: true, color: [255, 255, 255] }));
    doc.y += 15;
  };
  drawHead();
  [...table.querySelectorAll('tbody tr')].forEach((tr, ri) => {
    const cells = [...tr.children] as HTMLElement[];
    const prepared = cells.map((c, i) => {
      const lines: { t: string; bold: boolean; color?: RGB; size: number }[] = [];
      cellSegs(c).forEach((sg) => doc.wrap(sg.text, sg.size, sg.bold, widths[i] - pad * 2 - (i === 0 ? 5 : 0)).forEach((l) => lines.push({ t: l, bold: sg.bold, color: sg.color, size: sg.size })));
      return lines;
    });
    const rowH = Math.max(15, ...prepared.map((ls) => ls.reduce((h, l) => h + l.size * 1.32, 0) + 7));
    if (doc.y + rowH > doc.height - 60) { doc.addPage(); drawHead(); }
    const y0 = doc.y;
    const stripe = cssColor(cells[0]?.style.borderLeftColor);
    doc.rect(doc.margin, y0, doc.contentWidth, rowH, { fill: ri % 2 ? [251, 248, 242] : [255, 255, 255] });
    if (stripe) doc.rect(doc.margin, y0, 3.5, rowH, { fill: stripe });
    prepared.forEach((lines, i) => {
      let ty = y0 + 3.5;
      lines.forEach((l) => {
        doc.text(xs[i] + pad + (i === 0 ? 5 : 0), ty, l.t, { size: l.size, bold: l.bold, color: l.color ?? [30, 30, 30] });
        ty += l.size * 1.32;
      });
    });
    doc.line(doc.margin, y0 + rowH, doc.margin + doc.contentWidth, y0 + rowH, { color: [232, 227, 216], width: 0.6 });
    doc.y = y0 + rowH;
  });
  doc.space(6);
}

function hasBlockChild(el: HTMLElement): boolean {
  return [...el.children].some((c) => BLOCK.has(c.tagName) || c.tagName === 'SVG' || c.tagName === 'svg' || (c.tagName === 'IMG' && pdfImages.has(c)) || pdfCharts.has(c));
}

function walk(doc: PdfDoc, el: HTMLElement, base: { size: number; bold: boolean; color?: RGB }, indent: number) {
  const tag = el.tagName;
  if (tag === 'IMG') {
    const pic = pdfImages.get(el);
    if (pic) doc.imageFlow(pic.bytes, pic.w, pic.h, doc.contentWidth, el.getAttribute('data-pdf-image') === 'page' ? 640 : 480, true);
    return;
  }
  if (pdfCharts.has(el)) {
    const pic = pdfCharts.get(el)!;
    doc.imageFlow(pic.bytes, pic.w, pic.h, doc.contentWidth, 330, true);
    return;
  }
  if (tag === 'SVG' || tag === 'svg' || tag === 'IMG' || tag === 'SCRIPT' || tag === 'STYLE') return;
  const st = styleOf(el, base);

  // Colour carry-over for views that want it: `data-pdf-stripe="#a,#b,#c"`
  // draws a multi-colour stripe, `data-pdf-band="#hex"` draws a filled
  // coloured band with the block's first <h2> in white, then the rest.
  const stripe = el.dataset?.pdfStripe;
  if (stripe) {
    const colors = stripe.split(',').map((c) => hexToRgb(c.trim()));
    doc.ensure(14);
    const w = doc.contentWidth / colors.length;
    colors.forEach((c, i) => doc.rect(doc.margin + i * w, doc.y, w, 6, { fill: c }));
    doc.space(16);
    return;
  }
  // `data-pdf-pagebreak`: this block starts on a page of its own (e.g. the emergency backpack checklist)
  if (el.dataset?.pdfPagebreak !== undefined && doc.y > doc.margin + 4) doc.addPage();
  const band = el.dataset?.pdfBand;
  if (band) {
    const h2 = el.querySelector('h2');
    const title = clean(h2?.textContent ?? null);
    doc.ensure(60);
    doc.space(6);
    const color = hexToRgb(band);
    doc.rect(doc.margin, doc.y, doc.contentWidth, 20, { fill: color });
    doc.text(doc.margin + 8, doc.y + 4, title, { size: 12, bold: true, color: [255, 255, 255] });
    doc.space(26);
    el.childNodes.forEach((n) => {
      if (n.nodeType === Node.ELEMENT_NODE && n !== h2) walk(doc, n as HTMLElement, st, indent + 4);
    });
    return;
  }

  // a tick box: a real empty square to tick by hand, then the text
  if (el.dataset?.pdfCheck !== undefined) {
    const text = clean(el.textContent);
    if (text) {
      doc.ensure(20);
      const top = doc.y + 1.5;
      doc.rect(doc.margin + indent + 1, top, 10.5, 10.5, { stroke: [60, 60, 60], lineWidth: 1 });
      doc.paragraph(text, { size: Math.max(st.size, 11), bold: st.bold, color: st.color, indent: indent + 20, gap: 5 });
    }
    return;
  }
  // a coloured sub heading with a thin line below
  const sub = el.dataset?.pdfSub;
  if (sub) {
    const text = clean(el.textContent);
    if (text) {
      doc.ensure(34);
      doc.space(6);
      doc.paragraph(text.toUpperCase(), { size: 10.5, bold: true, color: hexToRgb(sub), gap: 1 });
      doc.line(doc.margin, doc.y, doc.margin + doc.contentWidth, doc.y, { color: [232, 201, 163], width: 0.8 });
      doc.space(6);
    }
    return;
  }
  // a legend entry: a coloured dot, then the text
  const dot = el.dataset?.pdfDot;
  if (dot) {
    const text = clean(el.textContent);
    if (text) {
      doc.ensure(14);
      doc.circle(doc.margin + indent + 4, doc.y + 5, 3.4, { fill: hexToRgb(dot) });
      doc.paragraph(text, { size: st.size, bold: st.bold, color: st.color, indent: indent + 12, gap: 2 });
    }
    return;
  }
  if (/^H[1-4]$/.test(tag)) {
    const text = clean(el.textContent);
    if (text) doc.heading(text, tag === 'H1' ? 1 : tag === 'H2' ? 2 : 3);
    return;
  }
  if (tag === 'TABLE' && el.dataset.pdfGrid) {
    drawGrid(doc, el);
    return;
  }
  if (tag === 'TABLE') {
    const labeled = el.hasAttribute('data-pdf-labeled');
    el.querySelectorAll('tr').forEach((tr) => {
      const isHead = tr.querySelector('th') !== null;
      // labelled tables (people / contacts): every cell says what it is, empty ones stay out, the header row is not repeated
      if (labeled && isHead) return;
      const cells = [...tr.children]
        .map((c, ci) => {
          const text = cellText(c);
          const lab = c.getAttribute('data-label');
          if (!text || text === '—') return '';
          return lab && ci > 0 ? `${lab}: ${text}` : text;
        })
        .filter(Boolean);
      if (cells.length === 0) return;
      doc.paragraph(cells.join('   |   '), { size: Math.min(st.size, 10), bold: isHead, color: isHead ? [110, 110, 110] : st.color, indent, gap: 2 });
    });
    doc.space(4);
    return;
  }
  if ((tag === 'UL' || tag === 'OL') && [...el.children].some((c) => (c as HTMLElement).dataset?.pdfCheck !== undefined)) {
    [...el.children].forEach((c) => walk(doc, c as HTMLElement, st, indent));
    return;
  }
  if (tag === 'UL' || tag === 'OL') {
    [...el.children].forEach((li, i) => {
      const text = clean(li.textContent);
      if (text) doc.paragraph(`${tag === 'OL' ? `${i + 1}.` : '-'}  ${text}`, { size: st.size, bold: st.bold, color: st.color, indent: indent + 8, gap: 2 });
    });
    doc.space(2);
    return;
  }
  if (!hasBlockChild(el)) {
    // a run of inline content: one paragraph
    const text = clean(el.textContent);
    if (text) doc.paragraph(text, { size: st.size, bold: st.bold, color: st.color, indent, gap: tag === 'LI' || tag === 'TR' ? 2 : 4 });
    return;
  }
  // mixed block: loose text nodes between block children count as paragraphs too
  el.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const text = clean(n.textContent);
      if (text) doc.paragraph(text, { size: st.size, bold: st.bold, color: st.color, indent, gap: 3 });
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      walk(doc, n as HTMLElement, st, indent);
    }
  });
}

/** Builds the PDF from every `.print-only` block currently in the
 * document. Returns false when there is nothing to print. */
export async function exportPrintBlocksToPdf(fallbackTitle = 'dokument', only?: string): Promise<boolean> {
  const roots = [...document.querySelectorAll<HTMLElement>('.print-only')].filter((e) => !only || e.dataset.printId === only);
  if (roots.length === 0) return false;
  // load the marked pictures first (reading a picture is asynchronous, writing the page is not)
  pdfImages.clear();
  for (const root of roots) {
    for (const img of root.querySelectorAll<HTMLImageElement>('img[data-pdf-image]')) {
      const j = await toJpeg(img.src, 2200, 0.9);
      if (j) pdfImages.set(img, j);
    }
  }
  pdfCharts.clear();
  for (const root of roots) {
    for (const svg of root.querySelectorAll<SVGElement>('svg[data-pdf-chart]')) {
      try {
        const blob = await svgToPngBlob(svg.outerHTML, { maxSide: 2200 });
        if (!blob) continue;
        const j = await toJpeg(await blobToDataUrl(blob), 2200, 0.92);
        if (j) pdfCharts.set(svg, j);
      } catch { /* the chart is left out, the table below still carries the numbers */ }
    }
  }
  const doc = new PdfDoc('von mir aus');
  roots.forEach((root, i) => {
    if (i > 0) doc.addPage();
    walk(doc, root, { size: 10.5, bold: false }, 0);
  });
  const title = clean(roots[0].querySelector('h1, h2')?.textContent ?? null) || fallbackTitle;
  const result = await deliverPdf(doc.toBytes(), safeFilename(title, fallbackTitle), title);
  return result !== 'failed';
}
