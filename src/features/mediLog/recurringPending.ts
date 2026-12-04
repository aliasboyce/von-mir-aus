import { useCallback, useEffect, useState } from 'react';
import { createId } from '../../services/storage/repository';
import { doseForDate, recurringMedicationsRepo, todayDayKey } from './recurringMedicationsRepo';
import { mediLogRepo } from './mediLogRepo';
import type { MediLogEntry, RecurringMedication } from '../../data/types';

export interface PendingInstance {
  recurring: RecurringMedication;
  time: string;
}

function currentTimeStr(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/** Datum in der Ortszeit (nicht UTC – sonst stimmt „heute“ kurz nach Mitternacht nicht) */
function dayKeyLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function todayKey(): string {
  return dayKeyLocal(new Date());
}

/**
 * A scheduled time only counts as "pending" once it's actually due (its
 * time has passed for today) and hasn't already been answered - either
 * confirmed taken or explicitly marked skipped - for today specifically.
 * Deliberately does not resurface anything from previous days: a missed
 * confirmation from yesterday isn't retroactively asked about, since
 * that would feel like nagging rather than gentle documentation.
 */
export function pendingRecurringInstances(
  recurring: RecurringMedication[],
  entries: MediLogEntry[],
): PendingInstance[] {
  const today = todayKey();
  const weekday = todayDayKey();
  const nowStr = currentTimeStr();
  const pending: PendingInstance[] = [];

  for (const r of recurring) {
    if (!r.active) continue;
    if (!(r.days ?? []).includes(weekday)) continue;
    for (const time of r.times ?? []) {
      if (time > nowStr) continue;
      const alreadyHandled = entries.some(
        (e) =>
          e.recurringMedicationId === r.id &&
          e.recurringTimeSlot === time &&
          dayKeyLocal(new Date(e.takenAt)) === today,
      );
      if (!alreadyHandled) pending.push({ recurring: r, time });
    }
  }

  return pending;
}

export const RECURRING_ANSWERED = 'innerpath:recurring-answered';

/** „Genommen?“ beantworten – überall gleich (Medi-Seite, Postfach, Tag beginnen). „now“ trägt die Uhrzeit von jetzt ein. */
export function answerRecurring(instance: PendingInstance, answer: 'taken' | 'skipped' | 'now'): void {
  const now = new Date();
  const [hh, mm] = instance.time.split(':').map(Number);
  const planned = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh || 0, mm || 0, 0);
  const takenAt = answer === 'now' ? now.toISOString() : planned.toISOString();
  const dose = doseForDate(instance.recurring, dayKeyLocal(new Date(takenAt)));
  const entry: MediLogEntry = {
    id: createId('medi'),
    name: instance.recurring.name,
    medicationId: instance.recurring.medicationId,
    doseValue: dose.doseValue,
    doseUnit: dose.doseUnit,
    takenAt,
    status: answer === 'skipped' ? 'skipped' : 'taken',
    recurringMedicationId: instance.recurring.id,
    recurringTimeSlot: instance.time,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  mediLogRepo.save(entry);
  window.dispatchEvent(new Event(RECURRING_ANSWERED));
}

/** Was jetzt fällig und noch unbeantwortet ist – wächst von selbst mit der Uhrzeit, überall gleich. */
export function usePendingRecurring(): PendingInstance[] {
  const compute = useCallback(() => pendingRecurringInstances(recurringMedicationsRepo.getAll(), mediLogRepo.getAll()), []);
  const [pending, setPending] = useState<PendingInstance[]>(compute);
  useEffect(() => {
    const f = () => setPending(compute());
    f();
    window.addEventListener(RECURRING_ANSWERED, f);
    const id = window.setInterval(f, 60_000);
    return () => { window.removeEventListener(RECURRING_ANSWERED, f); window.clearInterval(id); };
  }, [compute]);
  return pending;
}
