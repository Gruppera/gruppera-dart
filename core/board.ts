/**
 * The dartboard itself: what the Autodarts board manager reports, what a
 * segment is worth, and where on a regulation board it sits. Nothing here
 * knows about any game.
 */

export type Bed = "Single" | "SingleInner" | "SingleOuter" | "Double" | "Triple" | "Outside";

/** A position on the board: centred on the bull, 1.0 at the outer double wire, x right, y up. */
export interface Point {
  x: number;
  y: number;
}

export interface Segment {
  /** "S20", "D16", "T19", "25", "50", or the board's word for a miss. */
  name: string;
  /** 1–20, 25 for either bull, null for a miss. */
  number: number | null;
  bed: Bed;
  multiplier: number;
  /** Where the dart landed, when known: from the board, or from a tap on the on-screen board. */
  at?: Point;
  /** The number the game asked the thrower to aim at, when it asked for one. */
  aim?: number | null;
}

export type BoardStatus =
  | "Offline"
  | "Starting"
  | "Running"
  | "Stopping"
  | "Stopped"
  | "Throw"
  | "Takeout"
  | "Takeout in progress"
  | "Calibrating"
  | "Setup"
  | "Error";

/** `GET /api/state` from the board manager. */
export interface BoardSnapshot {
  connected: boolean;
  running: boolean;
  status: BoardStatus;
  event: string;
  numThrows: number;
  throws: Array<{ segment: Omit<Segment, "at" | "aim">; coords: Point }>;
}

// Regulation dimensions in millimetres from the centre.
export const RING_MM = {
  bull: 6.35,
  outerBull: 15.9,
  trebleIn: 99,
  trebleOut: 107,
  doubleIn: 162,
  doubleOut: 170,
} as const;

/** Clockwise from the top. */
export const NUMBER_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5] as const;
const WEDGE_DEG = 18;

export const MISS: Segment = { name: "Miss", number: null, bed: "Outside", multiplier: 0 };

export function isMiss(seg: Segment): boolean {
  return seg.bed === "Outside";
}

// The board's names for the bull aren't documented ("25"/"50", "Bull",
// "SB"/"DB" all turn up in the wild), so a bull is recognised by any of its
// signs rather than by one exact name.
const BULL_NAME = /^(25|50|s?bull|d-?bull|bullseye|sb|db)$/i;
const INNER_BULL_NAME = /^(50|d-?bull|bullseye|db)$/i;

export function isBull(seg: Segment): boolean {
  return !isMiss(seg) && (seg.number === 25 || BULL_NAME.test(seg.name.trim()));
}

export function isInnerBull(seg: Segment): boolean {
  return isBull(seg) && (INNER_BULL_NAME.test(seg.name.trim()) || seg.multiplier === 2 || seg.bed === "Double");
}

export function isSingle(seg: Segment): boolean {
  return seg.bed === "Single" || seg.bed === "SingleInner" || seg.bed === "SingleOuter";
}

/** Doubles, counting the inner bull, which is a double for checkouts. */
export function isDouble(seg: Segment): boolean {
  return seg.bed === "Double" || isInnerBull(seg);
}

export function isTreble(seg: Segment): boolean {
  return seg.bed === "Triple";
}

export function points(seg: Segment): number {
  if (isMiss(seg)) return 0;
  if (isBull(seg)) return isInnerBull(seg) ? 50 : 25;
  return (seg.number ?? 0) * seg.multiplier;
}

/** Whether a dart landed in the given number's wedge (or the bull, for 25). */
export function inNumber(seg: Segment, n: number): boolean {
  if (n === 25) return isBull(seg);
  return !isMiss(seg) && !isBull(seg) && seg.number === n;
}

/** Short name for showing a dart: "T20", "D8", "7", "25", "BULL", "–". */
export function dartLabel(seg: Segment): string {
  if (isMiss(seg)) return "–";
  if (isBull(seg)) return isInnerBull(seg) ? "BULL" : "25";
  const prefix = seg.bed === "Double" ? "D" : seg.bed === "Triple" ? "T" : "";
  return `${prefix}${seg.number}`;
}

export function makeSegment(number: number, multiplier: 1 | 2 | 3, bed?: Bed): Segment {
  if (number === 25) {
    return multiplier === 2
      ? { name: "50", number: 25, bed: "Double", multiplier: 2 }
      : { name: "25", number: 25, bed: "Single", multiplier: 1 };
  }
  const resolved: Bed = bed ?? (multiplier === 2 ? "Double" : multiplier === 3 ? "Triple" : "Single");
  const prefix = multiplier === 2 ? "D" : multiplier === 3 ? "T" : "S";
  return { name: `${prefix}${number}`, number, bed: resolved, multiplier };
}

/** Compass bearing in degrees (0 at the top, clockwise). */
function bearing(p: Point): number {
  return ((Math.atan2(p.x, p.y) * 180) / Math.PI + 360) % 360;
}

function wedgeIndex(p: Point): number {
  return Math.floor(((bearing(p) + WEDGE_DEG / 2) % 360) / WEDGE_DEG);
}

/** The segment at a point on the board, for darts placed by tapping the on-screen board. */
export function segmentAt(p: Point): Segment {
  const r = Math.hypot(p.x, p.y) * RING_MM.doubleOut;
  let seg: Segment;
  if (r <= RING_MM.bull) seg = makeSegment(25, 2);
  else if (r <= RING_MM.outerBull) seg = makeSegment(25, 1);
  else if (r > RING_MM.doubleOut) seg = { ...MISS };
  else {
    const n = NUMBER_ORDER[wedgeIndex(p)];
    if (r < RING_MM.trebleIn) seg = makeSegment(n, 1, "SingleInner");
    else if (r <= RING_MM.trebleOut) seg = makeSegment(n, 3);
    else if (r < RING_MM.doubleIn) seg = makeSegment(n, 1, "SingleOuter");
    else seg = makeSegment(n, 2);
  }
  return { ...seg, at: p };
}

/** Where a dart most likely landed when nothing says: the middle of its bed. */
export function bedCentre(seg: Segment): Point | null {
  if (isMiss(seg)) return null;
  if (isBull(seg)) return { x: 0, y: 0 };
  const index = NUMBER_ORDER.indexOf(seg.number as (typeof NUMBER_ORDER)[number]);
  if (index < 0) return null;
  const mm = {
    SingleInner: (RING_MM.outerBull + RING_MM.trebleIn) / 2,
    Single: (RING_MM.outerBull + RING_MM.trebleIn) / 2,
    Triple: (RING_MM.trebleIn + RING_MM.trebleOut) / 2,
    SingleOuter: (RING_MM.trebleOut + RING_MM.doubleIn) / 2,
    Double: (RING_MM.doubleIn + RING_MM.doubleOut) / 2,
  }[seg.bed as Exclude<Bed, "Outside">];
  const rad = (index * WEDGE_DEG * Math.PI) / 180;
  const r = mm / RING_MM.doubleOut;
  return { x: r * Math.sin(rad), y: r * Math.cos(rad) };
}

/** A dart's position: where it was seen, or else the middle of its bed. */
export function positionOf(seg: Segment): Point | null {
  return seg.at ?? bedCentre(seg);
}

/**
 * Shortest distance in millimetres from a dart to any part of a number's
 * scoring area (its wedge between the outer bull and the double wire).
 * 0 inside it; null for a miss with no known position.
 */
export function distanceToNumberMm(seg: Segment, n: number): number | null {
  if (inNumber(seg, n)) return 0;
  const p = positionOf(seg);
  if (!p) return null;
  const px = p.x * RING_MM.doubleOut;
  const py = p.y * RING_MM.doubleOut;
  const r = Math.hypot(px, py);
  const index = NUMBER_ORDER.indexOf(n as (typeof NUMBER_ORDER)[number]);
  if (index < 0) return Math.max(0, r - RING_MM.outerBull);

  const centre = index * WEDGE_DEG;
  const off = Math.abs(((bearing(p) - centre + 540) % 360) - 180);
  const half = WEDGE_DEG / 2;
  if (off <= half) {
    // Inside the wedge's angle: only the radial bounds matter.
    if (r < RING_MM.outerBull) return RING_MM.outerBull - r;
    if (r > RING_MM.doubleOut) return r - RING_MM.doubleOut;
    return 0;
  }
  // Outside it: the nearest point is on one of the wedge's straight edges,
  // clamped to the ring the number covers.
  const angle = ((off - half) * Math.PI) / 180;
  const along = Math.min(Math.max(r * Math.cos(angle), RING_MM.outerBull), RING_MM.doubleOut);
  return Math.sqrt(Math.max(0, along * along + r * r - 2 * along * r * Math.cos(angle)));
}

/**
 * The dart as if the number it aimed at were at the top of the board, so
 * darts thrown at different numbers can share one picture of how far off,
 * and which way, they land.
 */
export function rotateAimToTop(seg: Segment, aim: number): Segment {
  const index = NUMBER_ORDER.indexOf(aim as (typeof NUMBER_ORDER)[number]);
  if (index < 0) return seg;
  const p = positionOf(seg);
  if (!p) return seg;
  const rad = (index * WEDGE_DEG * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const at = { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos };
  return { ...segmentAt(at), aim: 20 };
}
