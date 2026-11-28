import type { Segment } from "../board";
import { dartLabel, points } from "../board";
import { sum } from "../format";
import type { LogLine, Run, Throw } from "./types";

export const visitPoints = (visit: Throw[]): number => sum(visit.map((t) => t.value));

export const segmentPoints = (darts: Segment[]): number => sum(darts.map(points));

/**
 * The last `count` visits as log lines, padded with blanks so a panel keeps
 * one height all match and nothing shifts as visits are added.
 */
export function recentLog(lines: LogLine[], count: number): { log: LogLine[]; logSkipped: number } {
  const recent = lines.slice(-count);
  const blanks = Array.from({ length: count - recent.length }, () => ({ value: "" }));
  return { log: [...recent, ...blanks], logSkipped: lines.length - recent.length };
}

export const dartLabels = (visit: Throw[]): string[] => visit.map((t) => dartLabel(t.seg));

export function allThrows<P>(run: Run<P>): Throw[] {
  return run.visits.flat();
}

/** Every dart's segment, per visit, for heatmaps. */
export const segments = (visits: Throw[][]): Segment[][] => visits.map((v) => v.map((t) => t.seg));

export function options<T extends string | number | boolean>(values: T[], label: (v: T) => string = String) {
  return values.map((value) => ({ value, label: label(value) }));
}
