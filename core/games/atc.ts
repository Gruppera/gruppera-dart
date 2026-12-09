import { inNumber, isDouble, isSingle, isTreble, type Segment } from "../board";
import { best, decimal, total } from "../format";
import { options } from "./common";
import type { GameDefinition, Run, Throw, VisitResult } from "./types";

type Order = "up" | "down" | "random";
type Bed = "any" | "single" | "double" | "treble";

export interface AtcSettings {
  order: Order;
  bed: Bed;
  hits: 1 | 2 | 3;
  /** Doubles and trebles count as two and three hits. */
  multiplied: boolean;
  /** Move on after this many misses in a row at one target; 0 never. */
  mercy: 0 | 6 | 9 | 12;
}

export interface AtcState {
  order: number[];
  index: number;
  hits: number;
  misses: number;
}

const ORDER_LABEL: Record<Order, string> = { up: "1 → 20 → Bull", down: "20 → 1 → Bull", random: "Random → Bull" };
const BED_LABEL: Record<Bed, string> = { any: "Any bed", single: "Singles", double: "Doubles", treble: "Trebles" };

function sequence(order: Order): number[] {
  const numbers = Array.from({ length: 20 }, (_, i) => i + 1);
  if (order === "down") numbers.reverse();
  if (order === "random") {
    for (let i = numbers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
    }
  }
  return [...numbers, 25];
}

function counts(seg: Segment, target: number, bed: Bed): boolean {
  if (!inNumber(seg, target)) return false;
  // The bull has no trebles, and is small enough to count however it's hit.
  if (target === 25 || bed === "any") return true;
  if (bed === "single") return isSingle(seg);
  if (bed === "double") return isDouble(seg);
  return isTreble(seg);
}

function play(start: AtcState, darts: Segment[], s: AtcSettings): VisitResult<AtcState> {
  let { index, hits, misses } = start;
  const throws: Throw[] = [];
  for (const seg of darts) {
    const target = start.order[index];
    if (counts(seg, target, s.bed)) {
      const value = s.multiplied ? Math.max(1, Math.min(3, seg.multiplier)) : 1;
      throws.push({ seg, value, hit: true });
      hits += value;
      misses = 0;
    } else {
      throws.push({ seg, value: 0, hit: false });
      misses += 1;
    }
    if (hits >= s.hits || (s.mercy > 0 && misses >= s.mercy)) {
      index += 1;
      hits = 0;
      misses = 0;
      if (index >= start.order.length) {
        return { throws, state: { ...start, index, hits, misses }, over: true, won: true, advanced: true };
      }
    }
  }
  return { throws, state: { ...start, index, hits, misses }, over: darts.length >= 3, advanced: index > start.index };
}

function stats(run: Run<AtcState>) {
  const throws = run.visits.flat();
  return {
    darts: throws.length,
    hits: throws.filter((t) => t.hit).length,
    reached: run.state.index,
    finished: run.state.index >= run.state.order.length ? 1 : 0,
    finishDarts: run.state.index >= run.state.order.length ? throws.length : 0,
  };
}

const targetLabel = (n: number | undefined) => (n === undefined ? "Done" : n === 25 ? "Bull" : String(n));

export const atc: GameDefinition<AtcSettings, AtcState, number[]> = {
  id: "atc",
  name: "Around the Clock",
  tagline: "Hit every number in turn, then the bull",
  icon: "↻",
  minPlayers: 1,
  maxPlayers: 8,
  defaults: { order: "up", bed: "any", hits: 1, multiplied: false, mercy: 0 },
  options: [
    { key: "order", label: "Order", choices: options<Order>(["up", "down", "random"], (v) => ORDER_LABEL[v]) },
    { key: "bed", label: "Counts", choices: options<Bed>(["any", "single", "double", "treble"], (v) => BED_LABEL[v]) },
    { key: "hits", label: "Hits per number", choices: options<1 | 2 | 3>([1, 2, 3]) },
    { key: "multiplied", label: "Doubles & trebles", choices: options([false, true], (v) => (v ? "Count 2 / 3" : "Count 1")) },
    { key: "mercy", label: "Move on after misses", choices: options<0 | 6 | 9 | 12>([0, 6, 9, 12], (v) => (v === 0 ? "Never" : String(v))) },
  ],
  playerOptions: [],
  liveOptions: [],
  chips: (s) => [ORDER_LABEL[s.order], BED_LABEL[s.bed], `${s.hits} hit${s.hits > 1 ? "s" : ""}`],
  startOrder: () => "listed",
  // One random order for everyone, so nobody gets an easier run.
  setup: (s) => sequence(s.order),
  start: (_s, order) => ({ order, index: 0, hits: 0, misses: 0 }),
  adapt: (state) => state,
  settle: (state) => state,
  play,
  panel(run, s) {
    const throws = run.visits.flat();
    const hit = throws.filter((t) => t.hit).length;
    return {
      headline: targetLabel(run.state.order[run.state.index]),
      caption: s.hits > 1 ? `${run.state.hits}/${s.hits} hits` : undefined,
      figures: [
        { label: "Progress", value: `${run.state.index}/${run.state.order.length}` },
        { label: "Hit rate", value: throws.length > 0 ? `${decimal((hit / throws.length) * 100, 0)} %` : "–" },
      ],
    };
  },
  target: (state) => state.order[state.index] ?? null,
  visitTotal: () => null,
  formatTotal: String,
  callsTotal: () => false,
  callsTarget: () => false,
  heat: (visits) => visits.flat(),
  stats,
  summarize(records) {
    const darts = total(records, "darts");
    const finishes = records.filter((r) => r.finishDarts > 0).map((r) => r.finishDarts);
    return [
      { label: "Hit rate", value: darts > 0 ? `${decimal((total(records, "hits") / darts) * 100)} %` : "–" },
      { label: "Rounds finished", value: String(total(records, "finished")) },
      { label: "Fewest darts", value: finishes.length > 0 ? String(Math.min(...finishes)) : "–" },
      { label: "Furthest", value: `${best(records, "reached")}/21` },
      { label: "Darts thrown", value: String(darts) },
    ];
  },
  summaryLine: (s) => (s.finished ? `Finished in ${s.darts} darts` : `Reached ${s.reached}/21 in ${s.darts ?? 0} darts`),
  persistent: false,
  heatmap: true,
  alwaysHeat: false,
};
