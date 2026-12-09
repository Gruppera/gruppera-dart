import { inNumber, isDouble, isSingle, isTreble, points, type Segment } from "../board";
import { best, total } from "../format";
import { options, recentLog, visitPoints } from "./common";
import type { GameDefinition, Run, Throw, VisitResult } from "./types";

export interface ShanghaiSettings {
  rounds: 7 | 10 | 20;
}

export interface ShanghaiState {
  /** The number this visit is thrown at; one past the last round once done. */
  round: number;
  score: number;
}

/** A single, a double and a treble of the round's number in one visit. */
function isShanghai(darts: Segment[], n: number): boolean {
  const on = darts.filter((d) => inNumber(d, n));
  return on.some(isSingle) && on.some(isDouble) && on.some(isTreble);
}

function play(start: ShanghaiState, darts: Segment[], s: ShanghaiSettings): VisitResult<ShanghaiState> {
  const n = start.round;
  const throws: Throw[] = darts.map((seg) => (inNumber(seg, n) ? { seg, value: points(seg), hit: true } : { seg, value: 0, hit: false }));
  const score = start.score + visitPoints(throws);
  if (isShanghai(darts, n)) return { throws, state: { round: n, score }, over: true, won: true };
  if (darts.length < 3) return { throws, state: { round: n, score }, over: false };
  return { throws, state: { round: n + 1, score }, over: true, done: n >= s.rounds, advanced: true };
}

function stats(run: Run<ShanghaiState>) {
  const visits = run.visits.map(visitPoints);
  const throws = run.visits.flat();
  return {
    darts: throws.length,
    points: run.state.score,
    hits: throws.filter((t) => t.hit).length,
    bestVisit: Math.max(0, ...visits),
    shanghais: run.visits.filter((v, i) => isShanghai(v.map((t) => t.seg), i + 1)).length,
  };
}

export const shanghai: GameDefinition<ShanghaiSettings, ShanghaiState, undefined> = {
  id: "shanghai",
  name: "Shanghai",
  tagline: "One number per round. Single, double and treble in one visit wins on the spot",
  icon: "上",
  minPlayers: 1,
  maxPlayers: 8,
  defaults: { rounds: 7 },
  options: [{ key: "rounds", label: "Rounds", choices: options<7 | 10 | 20>([7, 10, 20], (v) => `1–${v}`) }],
  playerOptions: [],
  liveOptions: [],
  chips: (s) => [`Rounds 1–${s.rounds}`],
  startOrder: () => "listed",
  setup: () => undefined,
  start: () => ({ round: 1, score: 0 }),
  adapt: (state) => state,
  settle: (state) => state,
  play,
  rank(runs) {
    const ranked = Object.entries(runs).sort(([, a], [, b]) => b.state.score - a.state.score);
    if (ranked.length > 1 && ranked[0][1].state.score === ranked[1][1].state.score) return null;
    return ranked[0]?.[0] ?? null;
  },
  panel(run, s) {
    const lines = run.visits.map((v, i) => ({ label: String(i + 1), value: v.length ? String(visitPoints(v)) : "" }));
    return {
      headline: String(run.state.score),
      badge: run.done ? undefined : { label: "Round", value: String(Math.min(run.state.round, s.rounds)) },
      ...recentLog(lines, 5),
    };
  },
  target: (state) => state.round,
  visitTotal: (darts, start) => darts.reduce((acc, d) => acc + (inNumber(d, start.round) ? points(d) : 0), 0),
  formatTotal: String,
  callsTotal: () => true,
  callsTarget: () => false,
  heat: (visits) => visits.flat(),
  stats,
  summarize(records) {
    const darts = total(records, "darts");
    return [
      { label: "Best score", value: String(best(records, "points")) },
      { label: "Best visit", value: String(best(records, "bestVisit")) },
      { label: "Shanghais", value: String(total(records, "shanghais")) },
      { label: "Hit rate", value: darts > 0 ? `${Math.round((total(records, "hits") / darts) * 100)} %` : "–" },
      { label: "Darts thrown", value: String(darts) },
    ];
  },
  summaryLine: (s) => `${s.points ?? 0} pts${s.shanghais ? " · Shanghai!" : ""}`,
  persistent: false,
  heatmap: true,
  alwaysHeat: false,
};
