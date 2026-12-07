import { useEffect } from 'react';
import { useT } from '../../i18n';
import { useSettings } from '../../state/SettingsContext';
import { addMail, mailboxRepo, markMailRead } from '../../services/mailbox';
import { notifyHint } from '../../services/hintFeedback';
import { networkRepo } from '../safetyNet/networkRepo';
import { carryOverOpenWishes, appointmentsRepo, calendarBookmarksRepo, calendarPeriodsRepo, carryNotesFor, dayKey, getReminderRules, personLabelOf, reminderOffsets, startOf, wishesOnDay, wishIntentsOf, type Appointment } from './calendarRepo';
import { waitItemsRepo } from '../parkbox/parkboxRepo';
import { openWishesOn } from './OpenWishesBody';

const MIN = 60 * 1000;
const CHECK_EVERY_MS = 30 * 1000;

/**
 * "Erinnerungen landen zur Zeit auf dem Startbildschirm; eine Stunde
 * nach dem Termin automatisch im Postfach: 1 'Wie war dein Termin?',
 * 2 'Willst du den naechsten Termin eintragen oder dir etwas
 * notieren?'"-Auftrag. Mounted once in AppShell, renders nothing.
 * Every message has a fixed id per appointment+time, so a check that
 * runs twice (or the app being reopened) never produces a duplicate;
 * moving an appointment gives it a new time and therefore new mails.
 *
 * Without a server there are no real push notifications: this only
 * runs while the app is open, and catches up the moment it is opened
 * again (a missed reminder is skipped silently if its time is long
 * past, a missed follow-up still comes for up to a week). The follow-up
 * is ONE message (step 'all') — older installs may still hold the former
 * two-message pair (steps '1' and '2'), which FollowUpBody keeps rendering.
 */
export function CalendarSync() {
  const t = useT();
  const { settings } = useSettings();
  const locale = settings.language === 'de' ? 'de-DE' : 'en-US';

  useEffect(() => {
    function run() {
      const now = Date.now();
      const todayKey = dayKey(new Date(now));
      const tomorrowKey = dayKey(new Date(now + 24 * 60 * MIN));
      const people = networkRepo.getAll();

      appointmentsRepo.getAll().forEach((a: Appointment) => {
        const start = startOf(a).getTime();
        if (Number.isNaN(start)) return;
        const tag = `${a.id}-${a.date}-${a.time}`;
        const person = personLabelOf(a, people, settings.language === 'en' ? 'en' : 'de');
        let changed: Partial<Appointment> = {};

        // --- reminders (one or several, "x vorher") ----------------------
        const offs = reminderOffsets(a);
        const legacy = a.reminders === undefined;
        const deliveredSet = new Set(a.remindersDelivered ?? []);
        let deliveredChanged = false;
        offs.forEach((off) => {
          const dk = `${tag}|${off}`;
          if (legacy ? !!a.reminderDeliveredAt : deliveredSet.has(dk)) return;
          const due = start - off * MIN;
          if (now < due) return;
          if (now < start + 3 * 60 * MIN) {
            const when =
              a.date === todayKey
                ? t.calendar.todayAt.replace('{time}', a.time)
                : a.date === tomorrowKey
                  ? t.calendar.tomorrowAt.replace('{time}', a.time)
                  : t.calendar.onDateAt.replace('{date}', new Date(`${a.date}T12:00:00`).toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit' })).replace('{time}', a.time);
            const lines = [when + (person ? ` · ${person.name}` : '')];
            if (a.note) lines.push(a.note);
            const takeLeft = (a.takeAlong ?? []).filter((x) => !x.done);
            if (takeLeft.length > 0) lines.push(`${en ? 'Take along' : 'Mitnehmen'}: ${takeLeft.map((x) => x.text).join(', ')}`);
            carryNotesFor(a).forEach((n) => lines.push(`${t.calendar.carryNoteTitle}: ${n}`));
            const rem = addMail({
              id: legacy ? `appt-reminder-${tag}` : `appt-reminder-${tag}-${off}`,
              kind: 'reminder',
              title: t.calendar.reminderMailTitle.replace('{title}', a.title),
              text: lines.join('\n'),
              prominent: true,
              payload: { appointmentId: a.id },
            });
            if (rem) notifyHint(settings.hintMode);
          }
          if (legacy) changed = { ...changed, reminderDeliveredAt: new Date(now).toISOString() };
          else { deliveredSet.add(dk); deliveredChanged = true; }
        });
        if (deliveredChanged) changed = { ...changed, remindersDelivered: [...deliveredSet].slice(-60) };

        // --- follow-up: one hour after the start ------------------------
        // a period from the waiting room is followed up when it ends; everything else one hour after the start
        const endMs = a.endTime ? new Date(`${a.date}T${a.endTime}:00`).getTime() : NaN;
        const followAt = !Number.isNaN(endMs) && endMs > start ? endMs : start + 60 * MIN;
        if (!a.followUpDeliveredAt && now >= followAt) {
          if (now < followAt + 7 * 24 * 60 * MIN) {
            const waitItem = waitItemsRepo.getAll().find((w) => w.appointmentId === a.id);
            const who = person ? ` ${settings.language === 'de' ? 'mit' : 'with'} ${person.name}` : '';
            const base = new Date(now).getTime();
            // ONE message with everything in it (reflection, optional next
            // appointment, note for next time, then "Fertig") — it used to be
            // two separate cards.
            const fu = addMail({
              id: `appt-fu-${tag}`,
              kind: 'followup',
              title: waitItem ? (settings.language === 'de' ? 'Wie war es?' : 'How was it?') : t.calendar.followUp1Title,
              text: waitItem
                ? settings.language === 'de'
                  ? `„${a.title}" aus dem Wartezimmer hatte seine Zeit. Magst du kurz festhalten, wie es war – und entscheiden, wie es weitergeht?`
                  : `"${a.title}" from the waiting room has had its time. Would you like to note how it went – and decide what happens next?`
                : t.calendar.followUp1Text.replace('{title}', a.title).replace('{person}', who),
              prominent: true,
              createdAt: new Date(base).toISOString(),
              payload: { appointmentId: a.id, step: 'all' },
            });
            if (fu) notifyHint(settings.hintMode);
          }
          changed = { ...changed, followUpDeliveredAt: new Date(now).toISOString() };
        }

        if (Object.keys(changed).length > 0) appointmentsRepo.save({ ...a, ...changed });
      });

      const en = settings.language === 'en';

      // --- offene „Ich will“-Punkte: wandern von allein auf heute, EINE leise Nachricht im Postfach ---
      const carryOn = getReminderRules().wishes.carryOver !== false;
      if (carryOn) {
        const { moved, stale } = carryOverOpenWishes(todayKey);
        if (moved.length > 0) {
          const mailId = `wishes-open-${todayKey}`;
          const existing = mailboxRepo.getById(mailId);
          const ids = [...new Set([...(existing?.payload?.wishIds ?? '').split(',').filter(Boolean), ...moved.map((w) => w.id)])];
          if (existing) {
            if (ids.length !== (existing.payload?.wishIds ?? '').split(',').filter(Boolean).length) mailboxRepo.save({ ...existing, payload: { ...existing.payload, wishIds: ids.join(',') } });
          } else {
            // ältere, noch ungelesene Wunsch-Nachrichten sind damit überholt (dieselben Punkte stehen jetzt in der neuen)
            mailboxRepo.getAll().filter((m) => !m.readAt && (m.payload?.wishDays || m.payload?.wishIds)).forEach((m) => markMailRead(m.id));
            addMail({
              id: mailId,
              kind: 'reminder',
              title: en ? "I don't have to do anything, but I wanted to …" : 'Ich muss gar nichts, aber ich wollte …',
              text: en
                ? 'These stayed open and have moved along to today. Nothing has to happen. If you like, say what should become of them – or just leave them.'
                : 'Das ist offen geblieben und steht jetzt bei heute. Nichts muss. Wenn du magst, sag, was daraus werden soll – oder lass es einfach so.',
              payload: { wishIds: ids.join(',') },
            });
          }
        }
        // was schon lange liegt: einmal ganz sanft fragen, danach in Ruhe lassen
        stale.forEach((w) => {
          addMail({
            id: `wishes-stale-${w.id}`,
            kind: 'reminder',
            title: en ? 'This has been waiting a while' : 'Das wartet schon eine Weile',
            text: en
              ? 'No pressure. Maybe it fits better in the Parkbox, or it is done, or it can go.'
              : 'Kein Druck. Vielleicht passt es besser in die Parkbox, ist schon erledigt – oder darf gehen.',
            payload: { wishIds: w.id },
          });
        });
      }

      // --- „Ich will“-Erinnerung (Regel der Person): ein leiser Hinweis am Tag selbst / am Tag davor ---
      const wr = getReminderRules().wishes;
      if (wr.enabled) {
        const [hh, mm] = wr.time.split(':').map(Number);
        const dueToday = new Date(`${todayKey}T12:00:00`);
        dueToday.setHours(hh || 0, mm || 0, 0, 0);
        const targets = [{ day: todayKey, before: false }, ...(wr.dayBefore ? [{ day: tomorrowKey, before: true }] : [])];
        if (now >= dueToday.getTime()) {
          targets.forEach(({ day, before }) => {
            const open = wishesOnDay(day).filter((w) => !w.done && !wishIntentsOf(w).some((k) => k === 'machnicht' || k === 'kannnicht'));
            if (open.length === 0) return;
            addMail({
              id: `wishes-${day}-${before ? 'vor' : 'tag'}`,
              kind: 'reminder',
              title: before ? (en ? 'Tomorrow, if you like' : 'Morgen, wenn du magst') : (en ? 'Today, if you like' : 'Heute, wenn du magst'),
              text: (en ? 'Nothing has to happen. Your ideas:\n' : 'Nichts muss. Deine Ideen:\n') + open.map((w) => `· ${w.text}`).join('\n'),
              actionKind: 'link',
              actionTo: '/kalender',
              actionLabel: en ? 'Open calendar' : 'Kalender öffnen',
            });
          });
        }
      }

      // --- (nur wenn das automatische Mitnehmen aus ist) offene Punkte der letzten Tage: am nächsten Tag ganz leise im Postfach ---
      if (!carryOn) {
        const back = [1, 2, 3].map((n) => dayKey(new Date(now - n * 24 * 60 * MIN)));
        const open = openWishesOn(back);
        if (open.length > 0) {
          addMail({
            id: `wishes-open-${todayKey}`,
            kind: 'reminder',
            title: en ? "I don't have to do anything, but I wanted to …" : 'Ich muss gar nichts, aber ich wollte …',
            text: en
              ? 'From yesterday – these stayed open. Nothing has to happen. If you like, you can say what should become of them – or just leave them.'
              : 'Von gestern – das ist offen geblieben. Nichts muss. Wenn du magst, sag, was daraus werden soll – oder lass sie einfach so.',
            payload: { wishDays: back.join(',') },
          });
        }
      }

      // --- Lesezeichen mit Uhrzeit ---
      calendarBookmarksRepo.getAll().forEach((b) => {
        if (b.remind == null) return;
        const key = `${b.day}-${b.time}-${b.remind}`;
        if (b.delivered === key) return;
        const start = new Date(`${b.day}T${b.time || '00:00'}:00`).getTime();
        if (Number.isNaN(start) || now < start - b.remind * MIN) return;
        if (now < start + 3 * 60 * MIN) {
          addMail({
            id: `cal-bm-${b.id}-${key}`,
            kind: 'reminder',
            title: `🔖 ${b.title}`,
            text: `${b.time} · ${b.targetLabel}${b.note ? `\n${b.note}` : ''}`,
            prominent: true,
            actionKind: 'link',
            actionTo: b.path,
            actionLabel: en ? 'Open' : 'Öffnen',
          });
        }
        calendarBookmarksRepo.save({ ...b, delivered: key });
      });

      // --- Zeiträume: Hinweis am Vortag, und nach dem Ende das Angebot für den PDF-Rückblick ---
      calendarPeriodsRepo.getAll().forEach((p) => {
        if (p.remindStart !== false && tomorrowKey === p.from && new Date(now).getHours() >= 12) {
          addMail({
            id: `period-start-${p.id}-${p.from}`,
            kind: 'reminder',
            title: en ? `Tomorrow: ${p.title}` : `Morgen: ${p.title}`,
            text: p.note || (en ? 'Your period begins tomorrow.' : 'Dein Zeitraum beginnt morgen.'),
            actionKind: 'link',
            actionTo: `/kalender?zeitraum=${p.id}`,
            actionLabel: en ? 'Open' : 'Öffnen',
          });
        }
        if (p.offerPdfAtEnd !== false && !p.endMailSent && todayKey > p.to) {
          const daysAfter = (now - new Date(`${p.to}T23:59:00`).getTime()) / (24 * 60 * MIN);
          if (daysAfter < 21) {
            addMail({
              id: `period-end-${p.id}-${p.to}`,
              kind: 'reminder',
              title: en ? `${p.title} is over` : `${p.title} ist vorbei`,
              text: en ? 'If you like, you can get a PDF of this time – everything you chose, in one place. No hurry.' : 'Wenn du magst, kannst du dir diese Zeit als PDF holen – alles, was du auswählst, an einem Ort. Kein Stress.',
              actionKind: 'link',
              actionTo: `/kalender?zeitraum=${p.id}`,
              actionLabel: en ? 'Get the PDF' : 'PDF ansehen',
            });
          }
          calendarPeriodsRepo.save({ ...p, endMailSent: true });
        }
      });
    }

    run();
    const iv = window.setInterval(run, CHECK_EVERY_MS);
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(iv);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.language, settings.hintMode]);

  return null;
}
