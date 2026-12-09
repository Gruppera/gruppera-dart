import { isBull, isInnerBull, isMiss, type Segment } from "../board";
import { best, decimal, total } from "../format";
import { options } from "./common";
import type { GameDefinition, Run, Throw, VisitResult } from "./types";

type Scoring = "standard" | "none";

export interface CricketSettings {
  scoring: Scoring;
}

export interface CricketState {
  marks: Record<number, number>;
  score: number;
}

const TARGETS = [20, 19, 18, 17, 16, 15, 25];

function numberOf(seg: Segment): number | null {
  if (isMiss(seg)) return null;
  if (isBull(seg)) return 25;
  return seg.number !== null && TARGETS.includes(seg.number) ? seg.number : null;
}

function marksFor(seg: Segment): number {
  if (isBull(seg)) return isInnerBull(seg) ? 2 : 1;
  return seg.multiplier;
}

const closedAll = (state: CricketState) => TARGETS.every((t) => state.marks[t] >= 3);

function play(start: CricketState, darts: Segment[], settings: CricketSettings, _ctx: undefined, others: CricketState[]): VisitResult<CricketState> {
  const marks = { ...start.marks };
  let score = start.score;
  const throws: Throw[] = [];
  for (const seg of darts) {
    const n = numberOf(seg);
    if (n === null) {
      throws.push({ seg, value: 0, hit: false });
      continue;
    }
    const before = marks[n];
    const added = marksFor(seg);
    marks[n] = Math.min(3, before + added);
    // Marks past three score, but only while someone still has the number open.
    const extra = Math.max(0, before + added - 3);
    const open = others.some((o) => o.marks[n] < 3);
    const gained = settings.scoring === "standard" && open ? extra * n : 0;
    score += gained;
    throws.push({ seg, value: gained, hit: marks[n] > before || gained > 0 });
    const state = { marks, score };
    if (closedAll(state) && others.every((o) => score >= o.score)) {
      return { throws, state, over: true, won: true };
    }
  }
  return { throws, state: { marks, score }, over: darts.length >= 3 };
}

function stats(run: Run<CricketState>) {
  const throws = run.visits.flat();
  const marks = throws.reduce((acc, t) => acc + (numberOf(t.seg) !== null ? marksFor(t.seg) : 0), 0);
  return {
    darts: throws.length,
    marks,
    points: run.state.score,
    bestVisitMarks: Math.max(0, ...run.visits.map((v) => v.reduce((acc, t) => acc + (numberOf(t.seg) !== null ? marksFor(t.seg) : 0), 0))),
  };
}

export const cricket: GameDefinition<CricketSettings, CricketState, undefined> = {
  id: "cricket",
  name: "Cricket",
  tagline: "Close 15–20 and the bull, and score on what's still open for the others",
  icon: "✕",
  minPlayers: 1,
  maxPlayers: 6,
  defaults: { scoring: "standard" },
  options: [{ key: "scoring", label: "Scoring", choices: options<Scoring>(["standard", "none"], (v) => (v === "standard" ? "Standard" : "No score")) }],
  playerOptions: [],
  liveOptions: [],
  chips: (s) => [s.scoring === "standard" ? "Standard" : "No score"],
  startOrder: () => "listed",
  setup: () => undefined,
  start: () => ({ marks: Object.fromEntries(TARGETS.map((t) => [t, 0])), score: 0 }),
  adapt: (state) => state,
  settle: (state) => state,
  play,
  panel(run, settings) {
    const throws = run.visits.flat();
    const marks = stats(run).marks;
    return {
      headline: settings.scoring === "standard" ? String(run.state.score) : undefined,
      caption: `${throws.length > 0 ? decimal((marks / throws.length) * 3) : "–"} marks per visit`,
      marks: TARGETS.map((t) => ({ label: t === 25 ? "B" : String(t), count: run.state.marks[t] })),
    };
  },
  target: () => null,
  visitTotal: () => null,
  formatTotal: String,
  callsTotal: () => false,
  callsTarget: () => false,
  heat: (visits) => visits.flat(),
  stats,
  summarize(records) {
    const darts = total(records, "darts");
    return [
      { label: "Marks per visit", value: darts > 0 ? decimal((total(records, "marks") / darts) * 3, 2) : "–" },
      { label: "Best visit", value: `${best(records, "bestVisitMarks")} marks` },
      { label: "Points", value: String(total(records, "points")) },
      { label: "Darts thrown", value: String(darts) },
    ];
  },
  summaryLine: (s) => `${s.marks ?? 0} marks in ${s.darts ?? 0} darts · ${s.points ?? 0} pts`,
  persistent: false,
  heatmap: true,
  alwaysHeat: false,
};
