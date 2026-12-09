import { inNumber, isDouble, type Segment } from "../board";
import { best, total } from "../format";
import { options, recentLog, visitPoints } from "./common";
import type { GameDefinition, Run, Throw, VisitResult } from "./types";

export interface Bobs27Settings {
  bull: boolean;
  /** Keep playing below zero instead of being knocked out. */
  negative: boolean;
}

export interface Bobs27State {
  /** Index into the targets; past the end once done. */
  round: number;
  score: number;
}

const targets = (s: Bobs27Settings) => [...Array.from({ length: 20 }, (_, i) => i + 1), ...(s.bull ? [25] : [])];

/** What a double of the number is worth: the bull's double is the inner bull. */
const doubleOf = (n: number) => (n === 25 ? 50 : n * 2);

function play(start: Bobs27State, darts: Segment[], s: Bobs27Settings): VisitResult<Bobs27State> {
  const list = targets(s);
  const n = list[start.round];
  const throws: Throw[] = darts.map((seg) => (inNumber(seg, n) && isDouble(seg) ? { seg, value: doubleOf(n), hit: true } : { seg, value: 0, hit: false }));
  const gained = visitPoints(throws);
  if (darts.length < 3) return { throws, state: { ...start, score: start.score + gained }, over: false };
  // A visit with no double loses what one would have been worth.
  const score = gained > 0 ? start.score + gained : start.score - doubleOf(n);
  if (gained === 0 && throws.length > 0) throws[throws.length - 1] = { ...throws[throws.length - 1], value: -doubleOf(n) };
  const out = !s.negative && score <= 0;
  const round = start.round + 1;
  return { throws, state: { round, score }, over: true, done: out || round >= list.length, bust: out, advanced: true };
}

function stats(run: Run<Bobs27State>, s: Bobs27Settings) {
  const throws = run.visits.flat();
  return {
    darts: throws.length,
    hits: throws.filter((t) => t.hit).length,
    points: run.state.score,
    completed: run.state.round >= targets(s).length && (s.negative || run.state.score > 0) ? 1 : 0,
  };
}

export const bobs27: GameDefinition<Bobs27Settings, Bobs27State, undefined> = {
  id: "bobs27",
  name: "Bob's 27",
  tagline: "Start on 27 and work through the doubles. Miss them all and you pay",
  icon: "27",
  minPlayers: 1,
  maxPlayers: 8,
  defaults: { bull: true, negative: false },
  options: [{ key: "bull", label: "Finish on", choices: options([true, false], (v) => (v ? "Double bull" : "Double 20")) }],
  playerOptions: [{ key: "negative", label: "Below zero", choices: options([false, true], (v) => (v ? "Play on" : "Out")) }],
  liveOptions: [],
  chips: (s) => [s.bull ? "D1 → Bull" : "D1 → D20"],
  startOrder: () => "listed",
  setup: () => undefined,
  start: () => ({ round: 0, score: 27 }),
  adapt: (state) => state,
  settle: (state) => state,
  play,
  rank(runs) {
    const ranked = Object.entries(runs).sort(([, a], [, b]) => b.state.score - a.state.score);
    if (ranked.length > 1 && ranked[0][1].state.score === ranked[1][1].state.score) return null;
    return ranked[0]?.[0] ?? null;
  },
  panel(run, s) {
    const list = targets(s);
    const n = list[run.state.round];
    const lines = run.visits.map((v, i) => ({ label: list[i] === 25 ? "B" : `D${list[i]}`, value: v.length ? String(visitPoints(v)) : "" }));
    return {
      headline: String(run.state.score),
      caption: run.done ? (!s.negative && run.state.score <= 0 ? "Knocked out" : "Finished") : undefined,
      badge: n === undefined || run.done ? undefined : { label: "Target", value: n === 25 ? "Bull" : `D${n}` },
      ...recentLog(lines, 5),
    };
  },
  target: (state) => (state.round < 21 ? (state.round === 20 ? 25 : state.round + 1) : null),
  visitTotal: (darts, start) => {
    const n = start.round === 20 ? 25 : start.round + 1;
    return darts.reduce((acc, d) => acc + (inNumber(d, n) && isDouble(d) ? doubleOf(n) : 0), 0);
  },
  formatTotal: String,
  callsTotal: () => false,
  callsTarget: () => false,
  heat: (visits) => visits.flat(),
  stats,
  summarize(records) {
    const darts = total(records, "darts");
    return [
      { label: "Best score", value: String(best(records, "points")) },
      { label: "Doubles hit", value: darts > 0 ? `${Math.round((total(records, "hits") / darts) * 100)} %` : "–" },
      { label: "Completed", value: String(total(records, "completed")) },
      { label: "Darts thrown", value: String(darts) },
    ];
  },
  summaryLine: (s) => `${s.points ?? 0} pts · ${s.hits ?? 0} doubles`,
  persistent: false,
  heatmap: true,
  alwaysHeat: false,
};
