import { isDouble, isInnerBull, isTreble, points, type Segment } from "../board";
import { best, decimal, threeDartAverage, total } from "../format";
import { options, recentLog, segmentPoints, visitPoints } from "./common";
import type { GameDefinition, Run, StartOrder, Throw, VisitResult } from "./types";

type Start = 121 | 170 | 301 | 501 | 701 | 901;
type Out = "straight" | "double" | "master";

export interface X01Settings {
  start: Start;
  out: Out;
  order: StartOrder;
}

export interface X01State {
  left: number;
}

const OUT_LABEL: Record<Out, string> = { straight: "Straight out", double: "Double out", master: "Master out" };
const ORDER_LABEL: Record<StartOrder, string> = { listed: "As listed", random: "Random", bull: "Throw for bull" };

function finishes(seg: Segment, out: Out): boolean {
  if (out === "straight") return true;
  if (out === "double") return isDouble(seg);
  return isDouble(seg) || isTreble(seg) || isInnerBull(seg);
}

/** The least a finishing dart can be worth; any less left can't be checked out. */
function lowestFinish(out: Out): number {
  return out === "straight" ? 1 : 2;
}

function play(start: X01State, darts: Segment[], settings: X01Settings): VisitResult<X01State> {
  let left = start.left;
  const throws: Throw[] = [];
  for (const seg of darts) {
    const value = points(seg);
    const after = left - value;
    const bust = after < 0 || (after === 0 && !finishes(seg, settings.out)) || (after > 0 && after < lowestFinish(settings.out));
    if (bust) {
      // A bust voids the whole visit, so its earlier darts count for nothing either.
      const voided = throws.map((t) => ({ ...t, value: 0, hit: false }));
      return { throws: [...voided, { seg, value: 0, hit: false }], state: start, over: true, bust: true };
    }
    throws.push({ seg, value, hit: true });
    left = after;
    if (left === 0) return { throws, state: { left }, over: true, won: true };
  }
  return { throws, state: { left }, over: darts.length >= 3 };
}

function stats(run: Run<X01State>, settings: X01Settings) {
  const darts = run.visits.flat().length;
  const visits = run.visits.map(visitPoints);
  const checkout = run.state.left === 0 ? visits[visits.length - 1] ?? 0 : 0;
  return {
    darts,
    points: settings.start - run.state.left,
    bestVisit: Math.max(0, ...visits),
    ton: visits.filter((v) => v >= 100).length,
    max: visits.filter((v) => v === 180).length,
    checkouts: checkout > 0 ? 1 : 0,
    bestCheckout: checkout,
    // Darts used to win a leg; 0 when it wasn't won.
    legDarts: run.state.left === 0 ? darts : 0,
  };
}

export const x01: GameDefinition<X01Settings, X01State, undefined> = {
  id: "x01",
  name: "X01",
  tagline: "Race from a starting score down to exactly zero",
  icon: "501",
  minPlayers: 1,
  maxPlayers: 8,
  defaults: { start: 501, out: "double", order: "listed" },
  options: [
    { key: "start", label: "Starting score", choices: options<Start>([121, 170, 301, 501, 701, 901]) },
    { key: "out", label: "Out", choices: options<Out>(["straight", "double", "master"], (v) => OUT_LABEL[v]) },
    { key: "order", label: "Who starts", choices: options<StartOrder>(["listed", "random", "bull"], (v) => ORDER_LABEL[v]) },
  ],
  playerOptions: [],
  liveOptions: [],
  chips: (s) => [String(s.start), OUT_LABEL[s.out]],
  startOrder: (s) => s.order,
  setup: () => undefined,
  start: (s) => ({ left: s.start }),
  adapt: (state) => state,
  settle: (state) => state,
  play,
  panel(run, settings) {
    const darts = run.visits.flat().length;
    const scored = settings.start - run.state.left;
    let left = settings.start;
    const lines = run.visits.map((visit) => {
      const value = visitPoints(visit);
      left -= value;
      return { value: visit.length === 0 ? "" : String(value), note: String(left) };
    });
    return {
      headline: String(run.state.left),
      caption: `Avg ${threeDartAverage(scored, darts)}`,
      ...recentLog(lines, 6),
    };
  },
  target: () => null,
  visitTotal: (darts) => segmentPoints(darts),
  formatTotal: String,
  callsTotal: () => true,
  callsTarget: () => false,
  heat: (visits) => visits.flat(),
  stats,
  summarize(records) {
    const darts = total(records, "darts");
    const won = records.filter((r) => r.legDarts > 0).map((r) => r.legDarts);
    return [
      { label: "3-dart avg", value: threeDartAverage(total(records, "points"), darts) },
      { label: "Best visit", value: String(best(records, "bestVisit")) },
      { label: "100+", value: String(total(records, "ton")) },
      { label: "180s", value: String(total(records, "max")) },
      { label: "Checkouts", value: String(total(records, "checkouts")) },
      { label: "Highest checkout", value: String(best(records, "bestCheckout")) },
      { label: "Fewest darts", value: won.length > 0 ? String(Math.min(...won)) : "–" },
      { label: "Darts thrown", value: String(darts) },
    ];
  },
  summaryLine: (s) => `${s.points ?? 0} pts in ${s.darts ?? 0} darts · avg ${s.darts ? decimal(((s.points ?? 0) / s.darts) * 3) : "–"}`,
  persistent: false,
  heatmap: true,
  alwaysHeat: false,
};

