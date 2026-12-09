import { isDouble, isInnerBull, isTreble, points, type Segment } from "../board";
import { best, total } from "../format";
import { options, recentLog, segmentPoints, visitPoints } from "./common";
import type { GameDefinition, Run, Throw, VisitResult } from "./types";

type Goal = 301 | 401 | 501 | 601 | 701;
type Out = "straight" | "double" | "master";

export interface GotchaSettings {
  /** Each player can set their own, as a handicap. */
  goal: Goal;
  out: Out;
  rounds: 15 | 20 | 30 | 50;
}

export interface GotchaState {
  score: number;
  visits: number;
}

const OUT_LABEL: Record<Out, string> = { straight: "Straight out", double: "Double out", master: "Master out" };

function finishes(seg: Segment, out: Out): boolean {
  if (out === "straight") return true;
  if (out === "double") return isDouble(seg);
  return isDouble(seg) || isTreble(seg) || isInnerBull(seg);
}

function play(start: GotchaState, darts: Segment[], s: GotchaSettings): VisitResult<GotchaState> {
  let score = start.score;
  const throws: Throw[] = [];
  for (const seg of darts) {
    const after = score + points(seg);
    const tooFar = after > s.goal || (after === s.goal && !finishes(seg, s.out)) || (s.out !== "straight" && after === s.goal - 1);
    if (tooFar) {
      const voided = throws.map((t) => ({ ...t, value: 0, hit: false }));
      const visits = start.visits + 1;
      return { throws: [...voided, { seg, value: 0, hit: false }], state: { score: start.score, visits }, over: true, bust: true, done: visits >= s.rounds };
    }
    throws.push({ seg, value: points(seg), hit: true });
    score = after;
    if (score === s.goal) return { throws, state: { score, visits: start.visits + 1 }, over: true, won: true };
  }
  const over = darts.length >= 3;
  const visits = start.visits + (over ? 1 : 0);
  return { throws, state: { score, visits }, over, done: over && visits >= s.rounds };
}

export const gotcha: GameDefinition<GotchaSettings, GotchaState, undefined> = {
  id: "gotcha",
  name: "Gotcha",
  tagline: "Count up to your goal. Land on someone's score and they go back to zero",
  icon: "!",
  minPlayers: 2,
  maxPlayers: 8,
  defaults: { goal: 301, out: "straight", rounds: 30 },
  options: [{ key: "rounds", label: "Max rounds", choices: options<15 | 20 | 30 | 50>([15, 20, 30, 50]) }],
  playerOptions: [
    { key: "goal", label: "Goal", choices: options<Goal>([301, 401, 501, 601, 701]) },
    { key: "out", label: "Out", choices: options<Out>(["straight", "double", "master"], (v) => OUT_LABEL[v]) },
  ],
  liveOptions: [],
  chips: (s) => [`Max ${s.rounds} rounds`],
  startOrder: () => "listed",
  setup: () => undefined,
  start: () => ({ score: 0, visits: 0 }),
  adapt: (state) => state,
  settle: (state) => state,
  play,
  afterVisit(runs, playerId) {
    const mine = runs[playerId].state.score;
    if (mine === 0) return runs;
    const next = { ...runs };
    for (const [id, run] of Object.entries(runs)) {
      if (id !== playerId && run.state.score === mine) next[id] = { ...run, state: { ...run.state, score: 0 } };
    }
    return next;
  },
  rank(runs, settings) {
    // Nearest to their own goal wins when the rounds run out.
    const gap = (id: string) => settings[id].goal - runs[id].state.score;
    const ranked = Object.keys(runs).sort((a, b) => gap(a) - gap(b));
    if (ranked.length > 1 && gap(ranked[0]) === gap(ranked[1])) return null;
    return ranked[0] ?? null;
  },
  panel(run, s) {
    const lines = run.visits.map((v) => ({ value: v.length ? String(visitPoints(v)) : "" }));
    return {
      headline: String(run.state.score),
      caption: `Needs ${s.goal - run.state.score} · ${OUT_LABEL[s.out]}`,
      badge: { label: "Round", value: `${Math.min(run.state.visits + 1, s.rounds)}/${s.rounds}` },
      ...recentLog(lines, 4),
    };
  },
  target: () => null,
  visitTotal: (darts) => segmentPoints(darts),
  formatTotal: String,
  callsTotal: () => true,
  callsTarget: () => false,
  heat: (visits) => visits.flat(),
  stats(run: Run<GotchaState>, s) {
    return {
      darts: run.visits.flat().length,
      points: run.state.score,
      reached: run.state.score === s.goal ? 1 : 0,
      bestVisit: Math.max(0, ...run.visits.map(visitPoints)),
    };
  },
  summarize(records) {
    return [
      { label: "Goals reached", value: String(total(records, "reached")) },
      { label: "Best visit", value: String(best(records, "bestVisit")) },
      { label: "Darts thrown", value: String(total(records, "darts")) },
    ];
  },
  summaryLine: (s) => `${s.points ?? 0} pts in ${s.darts ?? 0} darts`,
  persistent: false,
  heatmap: true,
  alwaysHeat: false,
};
