import type { Segment } from "../board";

export type GameId = "x01" | "cricket" | "atc" | "shanghai" | "gotcha" | "bobs27" | "practice";

/** One dart as a game scored it. */
export interface Throw {
  seg: Segment;
  /** What the game counted for it: points, marks, hits, or a penalty. */
  value: number;
  /** Whether the game counted it as a success, which decides how it's called out. */
  hit: boolean;
}

/** Bookkeeping every game shares around its own per-player state `P`. */
export interface Run<P> {
  /** Every committed visit, oldest first. */
  visits: Throw[][];
  state: P;
  /** A finished player is skipped until the match ends, e.g. out of rounds or eliminated. */
  done: boolean;
}

/** The outcome of replaying the darts thrown so far in a visit. */
export interface VisitResult<P> {
  throws: Throw[];
  /** The player's state as if the visit ended with exactly these darts. */
  state: P;
  /** No more darts this visit: three thrown, a bust, a finish. */
  over: boolean;
  /** This visit wins the match outright. */
  won?: boolean;
  /** The player has no visits left after this one. */
  done?: boolean;
  bust?: boolean;
  /** The visit moved the player on to a new target. */
  advanced?: boolean;
}

export interface Option<S> {
  key: keyof S & string;
  label: string;
  choices: Array<{ value: S[keyof S & string]; label: string }>;
}

export interface StatLine {
  label: string;
  value: string;
}

/** A visit in a player's log. */
export interface LogLine {
  /** Shown instead of the visit's number, e.g. the number thrown at. */
  label?: string;
  value: string;
  /** A note after the value, e.g. the score left. */
  note?: string;
  darts?: string[];
}

/** What a player's panel shows. The panel draws whichever parts are set. */
export interface PanelView {
  /** The figure that matters most, e.g. the score left. */
  headline?: string;
  /** A short line under the headline. */
  caption?: string;
  figures?: StatLine[];
  /** A figure beside the name, e.g. the number to aim at now. */
  badge?: StatLine;
  /** Cricket-style marks: 0–3 per target. */
  marks?: Array<{ label: string; count: number }>;
  /** Recent visits, oldest first. */
  log?: LogLine[];
  /** How many visits came before `log`. */
  logSkipped?: number;
}

export type Stats = Record<string, number>;

/** Who throws first: as lined up, shuffled, or decided by throwing for the bull. */
export type StartOrder = "listed" | "random" | "bull";

/**
 * Everything one game's rules decide. The match engine, the server and the
 * screens are written against this and never ask which game is running, so
 * a new game is a new file here and an entry in the registry.
 */
export interface GameDefinition<S = any, P = any, C = any> {
  id: GameId;
  name: string;
  tagline: string;
  /** Glyph for the home screen card. */
  icon: string;
  minPlayers: number;
  maxPlayers: number;
  defaults: S;
  options: Option<S>[];
  /** Options a player can set for themselves, e.g. a handicap. */
  playerOptions: Option<S>[];
  /** Options that can be switched during play. */
  liveOptions: Option<S>[];
  chips(settings: S): string[];
  /** How the line-up's order is decided when a match starts. */
  startOrder(settings: S): StartOrder;

  /** Shared, match-wide setup such as a random order. */
  setup(settings: S): C;
  start(settings: S, ctx: C): P;
  /** A player's state brought in line with settings changed mid-play, or saved under other settings. */
  adapt(state: P, settings: S): P;
  /**
   * A player's state once a visit is over and committed (the darts are out
   * of the board), for changes that should only show then, e.g. drawing the
   * next number to aim at. Most games return the state as it is.
   */
  settle(state: P, settings: S): P;
  /**
   * Replays a visit from its start. Always from scratch over every dart so
   * far, which is what makes editing or removing any dart of the visit free.
   * `others` is every other player's state, for games where they matter.
   */
  play(start: P, darts: Segment[], settings: S, ctx: C, others: P[]): VisitResult<P>;
  /** Effects on other players after a visit, e.g. knocking someone back. */
  afterVisit?(runs: Record<string, Run<P>>, playerId: string, settings: S, ctx: C): Record<string, Run<P>>;
  /** Who wins once every player is done, when no visit won outright. Null for a tie. */
  rank?(runs: Record<string, Run<P>>, settings: Record<string, S>): string | null;

  panel(run: Run<P>, settings: S): PanelView;
  /** The number the thrower should aim at now, highlighted on the board. */
  target(state: P): number | null;
  /** Live total for the visit in progress; null when there's nothing to add up. */
  visitTotal(darts: Segment[], start: P, settings: S, ctx: C): number | null;
  /** Format for `visitTotal`, e.g. with a decimal comma. */
  formatTotal(total: number): string;
  /** Whether the caller reads out the visit total. */
  callsTotal(settings: S): boolean;
  /** Whether the caller announces `target` as each visit starts. */
  callsTarget(settings: S): boolean;
  /** The darts the in-play heatmap shows, and where. */
  heat(visits: Segment[][], settings: S): Segment[];

  stats(run: Run<P>, settings: S): Stats;
  summarize(records: Stats[]): StatLine[];
  /** One line for a history row. */
  summaryLine(stats: Stats): string;

  /** Never ends: each player's run is kept and resumed instead of recorded as a match. */
  persistent: boolean;
  /** Shows where darts landed in the match summary and history. */
  heatmap: boolean;
  /** The in-play board always shows the heatmap, whatever the device's board mode. */
  alwaysHeat: boolean;
}
