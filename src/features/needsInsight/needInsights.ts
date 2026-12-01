import type { NeedDirection, WeatherCondition } from '../../data/types';
import { weatherRepo } from '../innerWeather/weatherRepo';
import { zugangRepo } from '../zugang/zugangRepo';
import { waitItemsRepo } from '../parkbox/parkboxRepo';
import { skillUsesRepo } from '../resources/skillUsesRepo';
import { polyvagalRepo } from '../polyvagal/polyvagalRepo';
import { appointmentsRepo, personIdsOf, startOf } from '../calendar/calendarRepo';
import { networkRepo } from '../safetyNet/networkRepo';
import { valueOf } from '../reviews/reviewChartLayout';
import { createKeyValueStore } from '../../services/storage/keyValueStore';

/**
 * "Bedürfnisse sichtbar machen und Zusammenhänge erkennen" — reads what the person
 * already entered (check-in need step, Zugang "Was brauche ich?", Parkbox/Wartezimmer
 * need) and looks for things that keep showing up together: a time of day, a weekday,
 * a weather, after a skill, on days with a certain person, with another need.
 * Reads only, never writes (except the "passt nicht" list). Everything is phrased by the
 * UI as an observation to check against one's own feeling — never as a diagnosis.
 */

export type NeedSource = 'checkin' | 'zugang' | 'park';

export interface NeedEvent {
  at: number;
  /** normalized text, the identity of a need (direction label or the person's own word) */
  key: string;
  direction?: NeedDirection;
  /** shown text as stored (a direction is labelled by the UI in the app language) */
  text: string;
  source: NeedSource;
  condition?: WeatherCondition;
}

export interface NeedCount {
  key: string;
  direction?: NeedDirection;
  text: string;
  count: number;
  /** distinct days */
  days: number;
}

export type TimeBand = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';

export type NeedPattern = {
  id: string;
  needKey: string;
  n: number;
  total: number;
} & (
  | { kind: 'time'; band: TimeBand }
  | { kind: 'weekday'; weekday: number }
  | { kind: 'weather'; condition: WeatherCondition }
  | { kind: 'afterSkill'; skill: string }
  | { kind: 'withPerson'; personName: string }
  | { kind: 'tension'; level: 'high' | 'low' }
  | { kind: 'withNeed'; otherKey: string }
);

export const hiddenNeedPatternsStore = createKeyValueStore<string[]>('needs-patterns-hidden', []);

export const norm = (s: string) => s.trim().toLowerCase();

export function timeBandOf(d: Date): TimeBand {
  const h = d.getHours();
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 15) return 'noon';
  if (h >= 15 && h < 19) return 'afternoon';
  if (h >= 19 && h < 23) return 'evening';
  return 'night';
}

const dayOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** Every need the person named since `since` (ms), oldest first. `dirLabel` names a direction in the app language. */
export function collectNeedEvents(since: number, dirLabel: (d: NeedDirection) => string, zl: (s: string) => string = (s) => s): NeedEvent[] {
  const out: NeedEvent[] = [];
  weatherRepo.getAll().forEach((w) => {
    const at = new Date(w.createdAt).getTime();
    if (!w.need || at < since) return;
    const text = dirLabel(w.need);
    out.push({ at, key: norm(text), direction: w.need, text, source: 'checkin', condition: w.condition });
  });
  zugangRepo.getAll().forEach((z) => {
    const at = new Date(z.createdAt).getTime();
    if (at < since) return;
    (z.need ?? []).forEach((n) => {
      const text = zl(n);
      if (text.trim()) out.push({ at, key: norm(text), text, source: 'zugang' });
    });
  });
  waitItemsRepo.getAll().forEach((w) => {
    const at = new Date(w.createdAt).getTime();
    if (!w.need?.trim() || at < since) return;
    out.push({ at, key: norm(w.need), text: w.need.trim(), source: 'park' });
  });
  return out.sort((a, b) => a.at - b.at);
}

export function countNeeds(events: NeedEvent[]): NeedCount[] {
  const map = new Map<string, NeedCount & { dset: Set<string> }>();
  events.forEach((e) => {
    const cur = map.get(e.key) ?? { key: e.key, direction: e.direction, text: e.text, count: 0, days: 0, dset: new Set<string>() };
    cur.count += 1;
    cur.dset.add(dayOf(e.at));
    if (e.direction && !cur.direction) cur.direction = e.direction;
    map.set(e.key, cur);
  });
  return [...map.values()]
    .map(({ dset, ...rest }) => ({ ...rest, days: dset.size }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
}

const MIN_N = 3;

/** Things that keep appearing together with a need. Only what happened at least 3 times, and clearly more often than "by chance". */
export function findNeedPatterns(events: NeedEvent[], opts: { minN?: number } = {}): NeedPattern[] {
  const minN = opts.minN ?? MIN_N;
  const byKey = new Map<string, NeedEvent[]>();
  events.forEach((e) => byKey.set(e.key, [...(byKey.get(e.key) ?? []), e]));
  const out: NeedPattern[] = [];
  if (events.length === 0) return out;

  const since = events[0].at - 3 * 3600 * 1000;
  const skills = skillUsesRepo.getAll().map((u) => ({ end: new Date(u.endedAt).getTime(), title: u.skillTitle.replace(/^[^:]+: /, '') })).filter((u) => u.end >= since);
  const tension = polyvagalRepo.getAll().map((c) => ({ at: new Date(c.createdAt).getTime(), v: valueOf(c) })).filter((c) => c.at >= since);
  const people = networkRepo.getAll();
  const apptsByDay = new Map<string, Set<string>>();
  appointmentsRepo.getAll().forEach((a) => {
    const st = startOf(a).getTime();
    if (Number.isNaN(st) || st < since - 24 * 3600 * 1000) return;
    const k = dayOf(st);
    const set = apptsByDay.get(k) ?? new Set<string>();
    personIdsOf(a).forEach((id) => set.add(id));
    apptsByDay.set(k, set);
  });
  const needsByDay = new Map<string, Set<string>>();
  events.forEach((e) => {
    const k = dayOf(e.at);
    needsByDay.set(k, (needsByDay.get(k) ?? new Set()).add(e.key));
  });

  byKey.forEach((list, key) => {
    const total = list.length;
    if (total < minN) return;
    const share = (n: number) => n / total;

    // time of day
    const bands = new Map<TimeBand, number>();
    list.forEach((e) => bands.set(timeBandOf(new Date(e.at)), (bands.get(timeBandOf(new Date(e.at))) ?? 0) + 1));
    const topBand = [...bands.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topBand && topBand[1] >= minN && share(topBand[1]) >= 0.6) out.push({ id: `${key}|time|${topBand[0]}`, needKey: key, n: topBand[1], total, kind: 'time', band: topBand[0] });

    // weekday
    if (total >= 5) {
      const wd = new Map<number, number>();
      list.forEach((e) => wd.set(new Date(e.at).getDay(), (wd.get(new Date(e.at).getDay()) ?? 0) + 1));
      const topWd = [...wd.entries()].sort((a, b) => b[1] - a[1])[0];
      if (topWd && topWd[1] >= minN && share(topWd[1]) >= 0.5) out.push({ id: `${key}|weekday|${topWd[0]}`, needKey: key, n: topWd[1], total, kind: 'weekday', weekday: topWd[0] });
    }

    // weather (only check-in needs know their weather)
    const withW = list.filter((e) => e.condition);
    if (withW.length >= minN) {
      const wc = new Map<WeatherCondition, number>();
      withW.forEach((e) => wc.set(e.condition!, (wc.get(e.condition!) ?? 0) + 1));
      const topW = [...wc.entries()].sort((a, b) => b[1] - a[1])[0];
      if (topW && topW[1] >= minN && topW[1] / withW.length >= 0.5) out.push({ id: `${key}|weather|${topW[0]}`, needKey: key, n: topW[1], total: withW.length, kind: 'weather', condition: topW[0] });
    }

    // after a skill (within 3 h before the need was named)
    const sk = new Map<string, number>();
    list.forEach((e) => {
      const prev = skills.filter((s) => s.end <= e.at && e.at - s.end <= 3 * 3600 * 1000).sort((a, b) => b.end - a.end)[0];
      if (prev) sk.set(prev.title, (sk.get(prev.title) ?? 0) + 1);
    });
    const topSk = [...sk.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topSk && topSk[1] >= minN && share(topSk[1]) >= 0.4) out.push({ id: `${key}|skill|${norm(topSk[0])}`, needKey: key, n: topSk[1], total, kind: 'afterSkill', skill: topSk[0] });

    // tension around the time (check-in within 60 min before/after)
    const lvl = { high: 0, low: 0, known: 0 };
    list.forEach((e) => {
      const near = tension.filter((c) => Math.abs(c.at - e.at) <= 60 * 60 * 1000).sort((a, b) => Math.abs(a.at - e.at) - Math.abs(b.at - e.at))[0];
      if (!near) return;
      lvl.known += 1;
      if (near.v >= 70) lvl.high += 1;
      else if (near.v < 15) lvl.low += 1;
    });
    (['high', 'low'] as const).forEach((l) => {
      if (lvl[l] >= minN && lvl.known > 0 && lvl[l] / lvl.known >= 0.6) out.push({ id: `${key}|tension|${l}`, needKey: key, n: lvl[l], total: lvl.known, kind: 'tension', level: l });
    });

    // days with a certain person
    const pc = new Map<string, number>();
    const seenDays = new Set<string>();
    list.forEach((e) => {
      const k = dayOf(e.at);
      if (seenDays.has(k)) return;
      seenDays.add(k);
      (apptsByDay.get(k) ?? new Set()).forEach((pid) => pc.set(pid, (pc.get(pid) ?? 0) + 1));
    });
    const topP = [...pc.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topP && topP[1] >= minN && topP[1] / seenDays.size >= 0.5) {
      const p = people.find((x) => x.id === topP[0]);
      if (p) out.push({ id: `${key}|person|${p.id}`, needKey: key, n: topP[1], total: seenDays.size, kind: 'withPerson', personName: p.name });
    }

    // with another need on the same day
    const co = new Map<string, number>();
    const dd = new Set<string>();
    list.forEach((e) => {
      const k = dayOf(e.at);
      if (dd.has(k)) return;
      dd.add(k);
      (needsByDay.get(k) ?? new Set()).forEach((o) => { if (o !== key) co.set(o, (co.get(o) ?? 0) + 1); });
    });
    const topC = [...co.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topC && topC[1] >= minN && topC[1] / dd.size >= 0.5 && key < topC[0]) out.push({ id: `${key}|with|${topC[0]}`, needKey: key, n: topC[1], total: dd.size, kind: 'withNeed', otherKey: topC[0] });
  });

  return out.sort((a, b) => b.n / b.total - a.n / a.total || b.n - a.n).slice(0, 8);
}
