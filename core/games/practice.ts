import { dartLabel, distanceToNumberMm, isBull, isDouble, isMiss, isTreble, points, rotateAimToTop, type Segment } from "../board";
import { decimal, percent, sum, threeDartAverage, total } from "../format";
import { recentLog, visitPoints } from "./common";
import type { GameDefinition, Run, Throw, VisitResult } from "./types";

type Variant = "free" | "random";

export interface PracticeSettings {
  /** "free" scores each visit in points; "random" sets a number each visit and measures how close each dart lands. */
  variant: Variant;
}

export interface PracticeState {
  /** The number to throw at this visit in the random variant; null in free practice. */
  target: number | null;
  /** Drives the next random number, so replaying a visit always lands on the same one. */
  seed: number;
}

// More than any screen shows: the panel keeps the newest that fit its height.
const LOG_LINES = 60;
// A miss entered by hand has no position; count it as the width of the board.
const UNPLACED_MISS_MM = 340;

/** The next number from 1 to 20, never the same twice running. */
function nextTarget(seed: number, previous: number | null): PracticeState {
  let s = seed;
  let target: number;
  do {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 3266489917) >>> 0;
    target = 1 + (s % 20);
  } while (target === previous);
  return { target, seed: s };
}

function adapt(state: PracticeState, s: PracticeSettings): PracticeState {
  if (s.variant === "free") return state.target === null ? state : { target: null, seed: state.seed };
  return state.target !== null ? state : nextTarget(state.seed, null);
}

/** Centimetres from a dart to the number it aimed at, to a tenth. */
function cm(seg: Segment): number | null {
  if (seg.aim == null) return null;
  return Math.round(distanceToNumberMm(seg, seg.aim) ?? UNPLACED_MISS_MM) / 10;
}

const visitCm = (darts: Segment[]) => Math.round(sum(darts.map((d) => cm(d) ?? 0)) * 10) / 10;

/** Thrown at a random number rather than in free practice. */
const aimed = (visit: Throw[]) => visit[0]?.seg.aim != null;

function play(start: PracticeState, darts: Segment[], s: PracticeSettings): VisitResult<PracticeState> {
  const state = adapt(start, s);
  const throws: Throw[] = darts.map((seg) => ({
    seg,
    value: points(seg),
    hit: state.target === null ? !isMiss(seg) : seg.number === state.target && !isBull(seg) && !isMiss(seg),
  }));
  // The next number is drawn in `settle`, once the darts are out, so it
  // changes together with the caller announcing it.
  return { throws, state, over: darts.length >= 3 };
}

function stats(run: Run<PracticeState>) {
  const free = run.visits.filter((v) => !aimed(v));
  const darts = free.flat();
  const full = free.filter((v) => v.length === 3).map(visitPoints);
  const random = run.visits.filter((v) => aimed(v) && v.length === 3).map((v) => visitCm(v.map((t) => t.seg)));
  return {
    darts: darts.length,
    points: sum(darts.map((t) => t.value)),
    bestVisit: Math.max(0, ...full),
    ton: full.filter((v) => v >= 100).length,
    max: full.filter((v) => v === 180).length,
    trebles: darts.filter((t) => isTreble(t.seg)).length,
    doubles: darts.filter((t) => isDouble(t.seg) && !isBull(t.seg)).length,
    bulls: darts.filter((t) => isBull(t.seg)).length,
    misses: darts.filter((t) => isMiss(t.seg)).length,
    randomVisits: random.length,
    randomCm: sum(random),
    randomBestCm: random.length > 0 ? Math.min(...random) : 0,
  };
}

export const practice: GameDefinition<PracticeSettings, PracticeState, undefined> = {
  id: "practice",
  name: "Practice",
  tagline: "Throw at whatever you like, or at a random number each visit. Picks up where you left off",
  icon: "◎",
  minPlayers: 1,
  maxPlayers: 1,
  defaults: { variant: "free" },
  options: [],
  playerOptions: [],
  liveOptions: [{ key: "variant", label: "Practice", choices: [{ value: "free", label: "Free" }, { value: "random", label: "Random number" }] }],
  chips: () => ["Solo", "Resumes per player"],
  startOrder: () => "listed",
  setup: () => undefined,
  start: (s) => adapt({ target: null, seed: Math.floor(Math.random() * 2 ** 32) }, s),
  adapt,
  settle: (state) => (state.target === null ? state : nextTarget(state.seed, state.target)),
  play,
  panel(run, s) {
    const random = s.variant === "random";
    // Each variant has its own log; the visit being thrown is always shown.
    const visits = run.visits.filter((v, i) => v.length === 0 || i === run.visits.length - 1 || aimed(v) === random);
    const full = visits.filter((v) => v.length === 3);
    const lines = visits.map((v) =>
      random
        ? {
            label: String(v[0]?.seg.aim ?? run.state.target ?? ""),
            value: v.length ? decimal(visitCm(v.map((t) => t.seg))) : "",
            darts: v.map((t) => decimal(cm(t.seg) ?? 0)),
          }
        : { value: v.length ? String(visitPoints(v)) : "", darts: v.map((t) => dartLabel(t.seg)) },
    );
    let figures;
    if (random) {
      const totals = full.map((v) => visitCm(v.map((t) => t.seg)));
      figures = [
        { label: "Avg cm", value: totals.length ? decimal(sum(totals) / totals.length) : "–" },
        { label: "Best cm", value: totals.length ? decimal(Math.min(...totals)) : "–" },
      ];
    } else {
      const thrown = visits.flat();
      figures = [
        { label: "Avg", value: threeDartAverage(sum(thrown.map((t) => t.value)), thrown.length) },
        { label: "Best", value: full.length ? String(Math.max(...full.map(visitPoints))) : "–" },
      ];
    }
    return {
      figures,
      badge: random ? { label: "Target", value: String(run.state.target ?? "–") } : undefined,
      ...recentLog(lines, LOG_LINES),
    };
  },
  target: (state) => state.target,
  visitTotal: (darts, _start, s) => (s.variant === "free" ? sum(darts.map(points)) : visitCm(darts)),
  formatTotal: (n) => (Number.isInteger(n) ? String(n) : decimal(n)),
  // A distance isn't a score to call out; the number to aim at is.
  callsTotal: (s) => s.variant === "free",
  callsTarget: (s) => s.variant === "random",
  heat(visits, s) {
    const darts = visits.flat();
    if (s.variant === "free") return darts.filter((d) => d.aim == null);
    return darts.flatMap((d) => (d.aim == null ? [] : [rotateAimToTop(d, d.aim)]));
  },
  stats,
  summarize(records) {
    const darts = total(records, "darts");
    const lines = [
      { label: "3-dart avg", value: threeDartAverage(total(records, "points"), darts) },
      { label: "Best visit", value: String(Math.max(0, ...records.map((r) => r.bestVisit ?? 0))) },
      { label: "100+", value: String(total(records, "ton")) },
      { label: "180s", value: String(total(records, "max")) },
      { label: "Trebles", value: percent(total(records, "trebles"), darts) },
      { label: "Doubles", value: percent(total(records, "doubles"), darts) },
      { label: "Bulls", value: percent(total(records, "bulls"), darts) },
      { label: "Misses", value: percent(total(records, "misses"), darts) },
      { label: "Darts thrown", value: String(darts) },
    ];
    const randomVisits = total(records, "randomVisits");
    if (randomVisits > 0) {
      const bests = records.filter((r) => r.randomVisits > 0).map((r) => r.randomBestCm);
      lines.push(
        { label: "Random number avg", value: `${decimal(total(records, "randomCm") / randomVisits)} cm` },
        { label: "Random number best", value: `${decimal(Math.min(...bests))} cm` },
        { label: "Random number visits", value: String(randomVisits) },
      );
    }
    return lines;
  },
  summaryLine: (s) => `${s.darts ?? 0} darts · avg ${threeDartAverage(s.points ?? 0, s.darts ?? 0)}`,
  persistent: true,
  heatmap: true,
  alwaysHeat: true,
};
