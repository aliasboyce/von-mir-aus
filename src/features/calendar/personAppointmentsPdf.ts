import { PdfDoc } from '../../services/pdf/pdfBuilder';
import { calendarCategoriesRepo, carryNotesFor, personEntriesOf, startOf, type Appointment } from './calendarRepo';
import { networkRepo } from '../safetyNet/networkRepo';

/** Alle Termine mit einer Person aus dem Netz – mit allen Notizen, neueste zuerst – als PDF. */
export function buildPersonAppointmentsPdf(opts: { personName: string; role?: string; appointments: Appointment[]; lang: 'de' | 'en'; locale: string }): Uint8Array {
  const en = opts.lang === 'en';
  const doc = new PdfDoc('von mir aus');
  const cats = calendarCategoriesRepo.getAll();
  const people = networkRepo.getAll();
  doc.heading(en ? `Appointments with ${opts.personName}` : `Termine mit ${opts.personName}`, 1);
  doc.paragraph(`${opts.role ? `${opts.role}  ·  ` : ''}${opts.appointments.length} ${en ? 'appointments' : 'Termine'}  ·  ${new Date().toLocaleDateString(opts.locale)}`, { size: 9.5, color: [120, 120, 120], gap: 8 });
  const now = Date.now();
  [...opts.appointments]
    .sort((a, b) => startOf(b).getTime() - startOf(a).getTime())
    .forEach((a) => {
      doc.ensure(46);
      const when = startOf(a).toLocaleDateString(opts.locale, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
      const cat = cats.find((c) => c.id === a.categoryId);
      const others = personEntriesOf(a, people).filter((p) => p.name !== opts.personName).map((p) => p.name);
      const upcoming = startOf(a).getTime() > now;
      doc.paragraph(`${when}  ${a.time}  ·  ${a.title}${upcoming ? (en ? '  (upcoming)' : '  (kommt noch)') : ''}`, { size: 10.5, bold: true, gap: 1 });
      const meta = [cat?.label, others.length ? `${en ? 'with' : 'auch mit'} ${others.join(', ')}` : ''].filter(Boolean).join('  ·  ');
      if (meta) doc.paragraph(meta, { size: 9, color: [120, 120, 120], indent: 8, gap: 1 });
      carryNotesFor(a).forEach((n) => doc.paragraph(`${en ? 'From the last time' : 'Vom letzten Mal'}: ${n}`, { size: 9.5, indent: 8, color: [90, 90, 90], gap: 1 }));
      if (a.note) doc.paragraph(a.note, { size: 10, indent: 8, gap: 1 });
      const take = a.takeAlong ?? [];
      if (take.length) doc.paragraph(`${en ? 'Take along' : 'Mitnehmen'}: ${take.map((x) => `${x.done ? '[x]' : '[ ]'} ${x.text}`).join('   ')}`, { size: 9.5, indent: 8, color: [90, 90, 90], gap: 1 });
      if (a.reflection) doc.paragraph(`${en ? 'Reflection' : 'Nachbesprechung'}: ${a.reflection}`, { size: 9.5, italic: true, indent: 8, color: [80, 80, 80], gap: 1 });
      if (a.noteForNext) doc.paragraph(`${en ? 'Note for the next appointment' : 'Notiz für den nächsten Termin'}: ${a.noteForNext}`, { size: 9.5, indent: 8, color: [80, 80, 80], gap: 1 });
      doc.space(6);
    });
  return doc.toBytes();
}
