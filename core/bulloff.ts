/**
 * Throwing for the middle before a match: everyone throws one dart, and the
 * closest to the bull starts. Players who tie throw again among themselves,
 * so the whole order is settled, not only who goes first. Nothing here knows
 * about any game.
 */
import { positionOf, RING_MM, type Segment } from "./board";

export interface BullOff {
  /** The order so far, closest first; a group of more than one is still tied. */
  groups: string[][];
  /** Who throws this round, in order, and the darts thrown so far. */
  round: { throwers: string[]; darts: Segment[] };
  /** Earlier rounds, for undo. */
  past: Array<{ groups: string[][]; round: { throwers: string[]; darts: Segment[] } }>;
}

export function startBullOff(players: string[]): BullOff {
  return { groups: [players], round: { throwers: players, darts: [] }, past: [] };
}

/** Distance from the centre of the bull in millimetres; null for a miss that wasn't seen land. */
export function bullDistanceMm(seg: Segment): number | null {
  const p = positionOf(seg);
  return p ? Math.hypot(p.x, p.y) * RING_MM.doubleOut : null;
}

/**
 * Compared at the tenth of a millimetre shown, so two darts that read the
 * same are a tie, not a win on a difference nobody can see.
 */
function rank(seg: Segment): number {
  const mm = bullDistanceMm(seg);
  return mm === null ? Number.POSITIVE_INFINITY : Math.round(mm * 10);
}

/** Players grouped by how close their darts are, closest first; equal darts share a group. */
function byDistance(ids: string[], darts: Segment[]): string[][] {
  const ranks = new Map(ids.map((id, i) => [id, rank(darts[i])]));
  return [...new Set(ranks.values())].sort((a, b) => a - b).map((r) => ids.filter((id) => ranks.get(id) === r));
}

/** The order with this round's darts counted, once everyone in it has thrown. */
export function settledGroups(b: BullOff): string[][] {
  const { throwers, darts } = b.round;
  if (darts.length < throwers.length) return b.groups;
  return b.groups.flatMap((g) => (sameGroup(g, throwers) ? byDistance(throwers, darts) : [g]));
}

/**
 * Where everyone stands right now, counting the darts of a round still being
 * thrown. Shared places are ties; null is someone yet to throw in this round.
 */
export function standings(b: BullOff): Array<{ id: string; place: number | null; tied: boolean }> {
  const { throwers, darts } = b.round;
  const thrown = throwers.slice(0, darts.length);
  const waiting = throwers.slice(darts.length);
  const groups = settledGroups(b).flatMap((g) =>
    sameGroup(g, throwers) && waiting.length > 0 ? [...byDistance(thrown, darts), ...waiting.map((id) => [id])] : [g],
  );
  let place = 1;
  return groups.flatMap((g) => {
    const here = place;
    place += g.length;
    return g.map((id) => ({ id, place: waiting.includes(id) ? null : here, tied: g.length > 1 }));
  });
}

function sameGroup(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** Who throws next; null once the order is settled. */
export function nextThrower(b: BullOff): string | null {
  const { throwers, darts } = b.round;
  if (darts.length < throwers.length) return throwers[darts.length];
  return settledGroups(b).find((g) => g.length > 1)?.[0] ?? null;
}

/** The starting order, closest first, once nobody is tied. */
export function finalOrder(b: BullOff): string[] | null {
  return nextThrower(b) === null ? settledGroups(b).flat() : null;
}

export function throwBullOff(b: BullOff, seg: Segment): BullOff {
  const { throwers, darts } = b.round;
  if (darts.length < throwers.length) return { ...b, round: { throwers, darts: [...darts, seg] } };
  const groups = settledGroups(b);
  const tied = groups.find((g) => g.length > 1);
  if (!tied) return b;
  return { groups, round: { throwers: tied, darts: [seg] }, past: [...b.past, { groups: b.groups, round: b.round }] };
}

/** Takes back the last dart, back into the round before if this one is emptied. */
export function undoBullOff(b: BullOff): BullOff {
  const darts = b.round.darts.slice(0, -1);
  const last = b.past[b.past.length - 1];
  if (darts.length === 0 && last) return { ...last, past: b.past.slice(0, -1) };
  return { ...b, round: { ...b.round, darts } };
}

/** The dart a player threw most recently in the bull-off, if any. */
export function lastDart(b: BullOff, id: string): Segment | null {
  for (const r of [b.round, ...[...b.past].reverse().map((p) => p.round)]) {
    const i = r.throwers.indexOf(id);
    if (i >= 0 && r.darts[i]) return r.darts[i];
  }
  return null;
}
