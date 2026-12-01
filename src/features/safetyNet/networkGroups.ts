import { createRepository } from '../../services/storage/repository';

/**
 * Eine Gruppe im Netz: Menschen, die ohnehin miteinander in Kontakt sind oder zusammenarbeiten
 * (ein Team, die WG, Geschwister …). Statt zwischen allen Leuten Telefon-Linien zu ziehen, bekommt die Gruppe
 * einen weichen Schimmer in ihrer Farbe und ein kleines Symbol mit Namen.
 */
export interface NetworkGroup {
  id: string;
  name: string;
  /** ein Emoji als Symbol */
  symbol: string;
  color: string;
  memberIds: string[];
  createdAt: string;
  updatedAt: string;
}

export const networkGroupsRepo = createRepository<NetworkGroup>('network-groups');

export const GROUP_SYMBOLS = ['👥', '🤝', '🏠', '👨‍👩‍👧', '💼', '🩺', '🎓', '⛪', '🎨', '🌱', '☎️', '⭐'];
export const GROUP_COLORS = ['#7f9c8d', '#d98c5f', '#6b8cc7', '#b27ac2', '#d4a64a', '#c76b7e', '#5ea8a8', '#8a8a8a'];

/** nur Mitglieder, die es noch gibt */
export function groupsFor(entryIds: Set<string>): NetworkGroup[] {
  return networkGroupsRepo
    .getAll()
    .map((g) => ({ ...g, memberIds: g.memberIds.filter((id) => entryIds.has(id)) }))
    .filter((g) => g.memberIds.length > 0);
}

type P = { x: number; y: number };

function cross(o: P, a: P, b: P) {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}
/** convex hull (monotone chain) */
export function hull(points: P[]): P[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (pts.length <= 2) return pts;
  const lower: P[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: P[] = [];
  for (const p of [...pts].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/**
 * Form des Schimmers: eine runde, dicke Linie um die äußeren Mitglieder (stroke-linejoin round).
 * Gibt den Pfad und die Mitte/Oberkante für das Namensschild zurück.
 */
export function groupShape(points: P[], scale = 1): { d: string; cx: number; top: number } {
  const hp = hull(points);
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const top = Math.min(...points.map((p) => p.y));
  const f = (p: P) => `${p.x * scale} ${p.y * scale}`;
  if (hp.length === 1) return { d: `M ${f(hp[0])} L ${f({ x: hp[0].x + 0.0001, y: hp[0].y })}`, cx, top };
  return { d: `M ${hp.map(f).join(' L ')} Z`, cx, top };
}
