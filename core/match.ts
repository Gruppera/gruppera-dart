/**
 * The match engine: a pure state machine the server runs and every screen
 * renders. It drives turns, undo, the board and the caller for any game
 * through `GameDefinition`, and never asks which game is running.
 */
import { isMiss, type BoardSnapshot, type Segment } from "./board";
import { finalOrder, startBullOff, throwBullOff, undoBullOff, type BullOff } from "./bulloff";
import { game, isGameId } from "./games/registry";
import type { GameDefinition, GameId, Run, Throw, VisitResult } from "./games/types";

export const STATE_VERSION = 1;

/** Things the caller says or plays, in order. */
export type Cue =
  | { kind: "dart"; seg: Segment; counted: boolean; winning: boolean }
  | { kind: "total"; total: number }
  | { kind: "bust" }
  | { kind: "win" }
  | { kind: "turn" }
  | { kind: "advance" }
  | { kind: "target"; number: number };

export interface Match {
  id: string;
  game: GameId;
  settings: Record<string, unknown>;
  /** Each player's settings: the match's, with their own options over them. */
  playerSettings: Record<string, Record<string, unknown>>;
  ctx: unknown;
  players: string[];
  runs: Record<string, Run<unknown>>;
  /** Index into `players` of whoever is throwing. */
  turn: number;
  /** The thrower's state when this visit began; the visit is replayed from it. */
  visitStart: unknown;
  darts: Segment[];
  visitOver: boolean;
  winner: string | null;
  /** Over: someone won, or everyone ran out of visits. */
  ended: boolean;
  startedAt: string;
  endedAt: string | null;
  /** Saved to history; only the server sets it. */
  recorded: boolean;
  /** What undo restores, newest last: everything as it was before each committed visit. */
  past: Array<{ runs: Record<string, Run<unknown>>; turn: number; visitStart: unknown; darts: Segment[] }>;
  /** Throwing for the bull to decide the order; play starts once it's settled and confirmed. */
  bullOff?: BullOff | null;
}

export interface AppState {
  version: number;
  lobby: {
    game: GameId;
    /** Who's playing. Games that keep a player's progress have a line-up of their own. */
    lineups: Record<string, string[]>;
    settings: Partial<Record<GameId, Record<string, unknown>>>;
    playerSettings: Partial<Record<GameId, Record<string, Record<string, unknown>>>>;
  };
  match: Match | null;
  board: {
    /** Score darts from the board; when off, the board is only shown. */
    autoscore: boolean;
    snapshot: BoardSnapshot | null;
    /** Board darts already scored this visit. */
    seen: number;
    /** Darts from a finished visit are still in the board; nothing scores until it's empty. */
    waitingForClear: boolean;
    /** The board was reset by hand: its emptying is the reset, not darts being pulled out, so the visit stays. */
    quietClear?: boolean;
  };
  cues: Cue[];
  /** Goes up whenever `cues` holds something new, so each screen plays them once. */
  cueSeq: number;
}

/** Actions a client may send. */
export type ClientAction =
  | { type: "lobby/game"; game: GameId }
  | { type: "lobby/toggle"; playerId: string }
  | { type: "lobby/order"; playerIds: string[] }
  | { type: "lobby/option"; game: GameId; key: string; value: unknown }
  | { type: "lobby/playerOption"; game: GameId; playerId: string; key: string; value: unknown }
  | { type: "match/start" }
  | { type: "match/exit" }
  | { type: "match/dart"; seg: Segment }
  | { type: "match/edit"; index: number; seg: Segment }
  | { type: "match/undo" }
  | { type: "match/next" }
  | { type: "match/liveOption"; key: string; value: unknown }
  | { type: "match/reset" }
  | { type: "board/autoscore"; on: boolean };

/** Actions only the server sends. */
export type ServerAction =
  | { type: "match/start"; resume: Record<string, Run<unknown>> }
  | { type: "match/recorded" }
  | { type: "board/snapshot"; snapshot: BoardSnapshot }
  | { type: "board/lost" }
  /** Sent just before the server tells the board to reset. */
  | { type: "board/reset" }
  | { type: "player/deleted"; playerId: string };

export type Action = ClientAction | ServerAction;

/** What only the server knows: the time and fresh IDs. */
export interface Env {
  now: string;
  id: () => string;
}

const CLIENT_TYPES = new Set<string>([
  "lobby/game", "lobby/toggle", "lobby/order", "lobby/option", "lobby/playerOption",
  "match/start", "match/exit", "match/dart", "match/edit", "match/undo", "match/next", "match/liveOption", "match/reset",
  "board/autoscore",
]);
const UNDO_DEPTH = 30;

/** The boundary for client input: past here, actions can be trusted to have their shape. */
export function parseClientAction(body: unknown): ClientAction | null {
  if (typeof body !== "object" || body === null) return null;
  const action = body as Record<string, unknown>;
  if (typeof action.type !== "string" || !CLIENT_TYPES.has(action.type)) return null;
  if ("game" in action && !isGameId(action.game)) return null;
  if ("seg" in action && !isSegment(action.seg)) return null;
  if (action.type === "match/start") return { type: "match/start" } as ClientAction;
  return action as unknown as ClientAction;
}

function isSegment(value: unknown): value is Segment {
  if (typeof value !== "object" || value === null) return false;
  const s = value as Record<string, unknown>;
  return typeof s.name === "string" && typeof s.bed === "string" && typeof s.multiplier === "number" && (s.number === null || typeof s.number === "number");
}

export function initialState(): AppState {
  return {
    version: STATE_VERSION,
    lobby: { game: "x01", lineups: {}, settings: {}, playerSettings: {} },
    match: null,
    board: { autoscore: true, snapshot: null, seen: 0, waitingForClear: false },
    cues: [],
    cueSeq: 0,
  };
}

// --- Settings and line-ups ------------------------------------------------

export function settingsFor(state: AppState, id: GameId): Record<string, unknown> {
  return { ...game(id).defaults, ...(state.lobby.settings[id] ?? {}) };
}

export function lineupKey(id: GameId): string {
  return game(id).persistent ? id : "shared";
}

export function lineup(state: AppState, id: GameId = state.lobby.game): string[] {
  return state.lobby.lineups[lineupKey(id)] ?? [];
}

function withLineup(state: AppState, ids: string[]): AppState {
  const key = lineupKey(state.lobby.game);
  return { ...state, lobby: { ...state.lobby, lineups: { ...state.lobby.lineups, [key]: ids } } };
}

function resolvedSettings(state: AppState, id: GameId, playerId: string): Record<string, unknown> {
  return { ...settingsFor(state, id), ...(state.lobby.playerSettings[id]?.[playerId] ?? {}) };
}

// --- Reading a match --------------------------------------------------------

export function definition(match: Match): GameDefinition {
  return game(match.game);
}

export function currentPlayer(match: Match): string {
  return match.players[match.turn];
}

/** The visit in progress, replayed. */
export function replayVisit(match: Match, darts = match.darts): VisitResult<unknown> {
  const def = definition(match);
  const id = currentPlayer(match);
  const others = match.players.filter((p) => p !== id).map((p) => match.runs[p].state);
  return def.play(match.visitStart, darts, match.playerSettings[id], match.ctx, others);
}

/** Every run with the visit in progress included, which is what the screens show. */
export function liveRuns(match: Match): Record<string, Run<unknown>> {
  if (match.ended) return match.runs;
  const id = currentPlayer(match);
  const result = replayVisit(match);
  const run = match.runs[id];
  return { ...match.runs, [id]: { ...run, visits: [...run.visits, result.throws], state: result.state } };
}

// --- The reducer ------------------------------------------------------------

export function reduce(state: AppState, action: Action, env: Env): AppState {
  // Cues are for this action only.
  const next = step({ ...state, cues: [] }, action, env);
  return next.cues.length > 0 ? { ...next, cueSeq: state.cueSeq + 1 } : { ...next, cueSeq: state.cueSeq };
}

function step(state: AppState, action: Action, env: Env): AppState {
  switch (action.type) {
    case "lobby/game":
      return { ...state, lobby: { ...state.lobby, game: action.game } };

    case "lobby/toggle": {
      const ids = lineup(state);
      if (ids.includes(action.playerId)) return withLineup(state, ids.filter((id) => id !== action.playerId));
      const max = game(state.lobby.game).maxPlayers;
      // A solo game swaps the player rather than refusing the tap.
      if (max === 1) return withLineup(state, [action.playerId]);
      return ids.length >= max ? state : withLineup(state, [...ids, action.playerId]);
    }

    case "lobby/order": {
      const ids = lineup(state);
      const ordered = action.playerIds.filter((id) => ids.includes(id));
      return ordered.length === ids.length ? withLineup(state, ordered) : state;
    }

    case "lobby/option": {
      const current = state.lobby.settings[action.game] ?? {};
      return { ...state, lobby: { ...state.lobby, settings: { ...state.lobby.settings, [action.game]: { ...current, [action.key]: action.value } } } };
    }

    case "lobby/playerOption": {
      const forGame = state.lobby.playerSettings[action.game] ?? {};
      const forPlayer = { ...(forGame[action.playerId] ?? {}), [action.key]: action.value };
      return {
        ...state,
        lobby: { ...state.lobby, playerSettings: { ...state.lobby.playerSettings, [action.game]: { ...forGame, [action.playerId]: forPlayer } } },
      };
    }

    case "player/deleted": {
      const lineups = Object.fromEntries(Object.entries(state.lobby.lineups).map(([k, ids]) => [k, ids.filter((id) => id !== action.playerId)]));
      return { ...state, lobby: { ...state.lobby, lineups } };
    }

    case "match/start":
      return startMatch(state, "resume" in action ? action.resume : {}, env);

    case "match/exit": {
      if (!state.match) return state;
      const def = definition(state.match);
      // A game that keeps progress keeps a half-thrown visit too.
      const match = def.persistent && state.match.darts.length > 0 ? commitVisit(state.match).match : state.match;
      return { ...state, match: null, lobby: { ...state.lobby, game: match.game } };
    }

    case "match/recorded":
      return state.match ? { ...state, match: { ...state.match, recorded: true } } : state;

    case "match/reset": {
      const match = state.match;
      if (!match || !definition(match).persistent) return state;
      const def = definition(match);
      const runs = Object.fromEntries(match.players.map((id) => [id, freshRun(def, match.playerSettings[id], match.ctx)]));
      const fresh: Match = { ...match, runs, past: [], darts: [], visitOver: false, visitStart: runs[currentPlayer(match)].state };
      return withCues({ ...state, match: fresh }, targetCue(fresh));
    }

    case "match/liveOption": {
      const match = state.match;
      if (!match || match.ended) return state;
      const def = definition(match);
      if (!def.liveOptions.some((o) => o.key === action.key)) return state;
      const settings = { ...match.settings, [action.key]: action.value };
      const playerSettings = Object.fromEntries(match.players.map((id) => [id, { ...match.playerSettings[id], [action.key]: action.value }]));
      const runs = Object.fromEntries(
        Object.entries(match.runs).map(([id, run]) => [id, { ...run, state: def.adapt(run.state, playerSettings[id]) }]),
      );
      const id = currentPlayer(match);
      const before = def.target(match.visitStart);
      const updated: Match = { ...match, settings, playerSettings, runs, visitStart: def.adapt(match.visitStart, playerSettings[id]) };
      const resettled = resettle(updated);
      const lobby = { ...state.lobby, settings: { ...state.lobby.settings, [match.game]: { ...(state.lobby.settings[match.game] ?? {}), [action.key]: action.value } } };
      const after = def.target(resettled.visitStart);
      return withCues({ ...state, lobby, match: resettled }, after !== before ? targetCue(resettled) : []);
    }

    case "match/dart":
      return scoring(state) ? throwDarts(state, [action.seg], env) : state;

    case "match/edit": {
      const match = state.match;
      if (!match || match.ended || match.bullOff || action.index < 0 || action.index >= match.darts.length) return state;
      const darts = match.darts.map((d, i) => (i === action.index ? stampAim(match, action.seg) : d));
      const resettled = resettle({ ...match, darts });
      return withCues({ ...state, match: resettled }, [dartCue(resettled, action.index)]);
    }

    case "match/undo":
      return undo(state);

    case "match/next": {
      if (!scoring(state)) return state;
      return state.match.bullOff ? endBullOff(state) : nextVisit(state, env);
    }

    case "board/autoscore":
      return { ...state, board: { ...state.board, autoscore: action.on, seen: state.board.snapshot?.numThrows ?? 0, waitingForClear: (state.board.snapshot?.numThrows ?? 0) > 0 } };

    case "board/reset":
      // Whatever the board reports until it's empty is from before the reset.
      return { ...state, board: { ...state.board, seen: 0, waitingForClear: true, quietClear: true } };

    case "board/lost":
      return state.board.snapshot === null ? state : { ...state, board: { ...state.board, snapshot: null } };

    case "board/snapshot":
      return boardSnapshot(state, action.snapshot, env);
  }
}

function withCues(state: AppState, cues: Cue[]): AppState {
  return cues.length > 0 ? { ...state, cues: [...state.cues, ...cues] } : state;
}

function scoring(state: AppState): state is AppState & { match: Match } {
  return state.match !== null && !state.match.ended;
}

function freshRun(def: GameDefinition, settings: Record<string, unknown>, ctx: unknown): Run<unknown> {
  return { visits: [], state: def.start(settings, ctx), done: false };
}

function startMatch(state: AppState, resume: Record<string, Run<unknown>>, env: Env): AppState {
  // One match at a time; the one in progress has to be left first, so it isn't lost.
  if (state.match) return state;
  const id = state.lobby.game;
  const def = game(id);
  const listed = lineup(state, id);
  if (listed.length < def.minPlayers || listed.length > def.maxPlayers) return state;
  const settings = settingsFor(state, id);
  const order = def.startOrder(settings);
  const players = order === "random" ? shuffled(listed) : listed;
  const bullOff = order === "bull" && players.length > 1 ? startBullOff(players) : null;
  const playerSettings = Object.fromEntries(players.map((p) => [p, resolvedSettings(state, id, p)]));
  const ctx = def.setup(settings);
  const runs = Object.fromEntries(
    players.map((p) => {
      const saved = resume[p];
      return [p, saved ? { ...saved, state: def.adapt(saved.state, playerSettings[p]) } : freshRun(def, playerSettings[p], ctx)];
    }),
  );
  const match: Match = {
    id: env.id(),
    game: id,
    settings,
    playerSettings,
    ctx,
    players,
    runs,
    turn: 0,
    visitStart: runs[players[0]].state,
    darts: [],
    visitOver: false,
    winner: null,
    ended: false,
    startedAt: env.now,
    endedAt: null,
    recorded: false,
    past: [],
    bullOff,
  };
  const waiting = (state.board.snapshot?.numThrows ?? 0) > 0;
  return withCues({ ...state, match, board: { ...state.board, seen: state.board.snapshot?.numThrows ?? 0, waitingForClear: waiting } }, targetCue(match));
}

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Darts go to the bull-off while it runs, otherwise to the visit. */
function throwDarts(state: AppState & { match: Match }, segs: Segment[], env: Env): AppState {
  if (!state.match.bullOff) return addDarts(state, segs, env);
  let bullOff = state.match.bullOff;
  const cues: Cue[] = [];
  for (const seg of segs) {
    const next = throwBullOff(bullOff, seg);
    if (next === bullOff) break;
    bullOff = next;
    cues.push({ kind: "dart", seg, counted: !isMiss(seg), winning: false });
  }
  return withCues({ ...state, match: { ...state.match, bullOff } }, cues);
}

/** Starts play in the order the bull-off settled, closest first. */
function endBullOff(state: AppState & { match: Match }): AppState {
  const match = state.match;
  const order = match.bullOff ? finalOrder(match.bullOff) : null;
  if (!order) return state;
  const started: Match = { ...match, players: order, turn: 0, visitStart: match.runs[order[0]].state, bullOff: null };
  return withCues({ ...state, match: started }, [{ kind: "turn" }, ...targetCue(started)]);
}

function targetCue(match: Match): Cue[] {
  const def = definition(match);
  const id = currentPlayer(match);
  const n = def.target(match.visitStart);
  return def.callsTarget(match.playerSettings[id]) && n !== null ? [{ kind: "target", number: n }] : [];
}

/** Records what the thrower was asked to aim at, so the dart can later be measured against it. */
function stampAim(match: Match, seg: Segment): Segment {
  const aim = definition(match).target(match.visitStart);
  return { ...seg, aim };
}

/** Re-derives whether the visit is over after its darts changed. */
function resettle(match: Match): Match {
  const result = replayVisit(match);
  return { ...match, visitOver: result.over };
}

function dartCue(match: Match, index: number, winning = false): Cue {
  const result = replayVisit(match);
  const t = result.throws[index];
  return { kind: "dart", seg: t?.seg ?? match.darts[index], counted: t ? t.hit : false, winning };
}

function addDarts(state: AppState & { match: Match }, segs: Segment[], env: Env): AppState {
  let current: AppState = state;
  for (const seg of segs) {
    const match = current.match;
    if (!match || match.ended || match.visitOver) break;
    const before = replayVisit(match);
    const darts = [...match.darts, stampAim(match, seg)];
    const result = replayVisit(match, darts);
    const def = definition(match);
    const id = currentPlayer(match);
    const index = darts.length - 1;
    const dart: Cue = { kind: "dart", seg: darts[index], counted: result.throws[index]?.hit ?? false, winning: !!result.won };

    if (result.won) {
      const committed = commitVisit({ ...match, darts });
      const ended: Match = { ...committed.match, winner: id, ended: true, endedAt: env.now };
      current = withCues({ ...current, match: ended }, [dart, { kind: "win" }]);
      break;
    }

    const cues: Cue[] = [dart];
    if (result.over) {
      if (result.bust) cues.push({ kind: "bust" });
      else if (def.callsTotal(match.playerSettings[id])) {
        const total = def.visitTotal(darts, match.visitStart, match.playerSettings[id], match.ctx);
        if (total !== null) cues.push({ kind: "total", total });
      }
    } else if (result.advanced && !before.advanced) {
      cues.push({ kind: "advance" });
    }
    current = withCues({ ...current, match: { ...match, darts, visitOver: result.over } }, cues);
  }
  return current;
}

/** Folds the visit in progress into the thrower's run. */
function commitVisit(match: Match): { match: Match; result: VisitResult<unknown> } {
  const def = definition(match);
  const id = currentPlayer(match);
  const result = replayVisit(match);
  const snapshot = { runs: match.runs, turn: match.turn, visitStart: match.visitStart, darts: match.darts };
  const run = match.runs[id];
  let runs: Record<string, Run<unknown>> = {
    ...match.runs,
    [id]: { visits: [...run.visits, result.throws], state: def.settle(result.state, match.playerSettings[id]), done: !!result.done },
  };
  if (def.afterVisit) runs = def.afterVisit(runs, id, match.playerSettings[id], match.ctx);
  const past = [...match.past, snapshot].slice(-UNDO_DEPTH);
  return { match: { ...match, runs, past, darts: [], visitOver: false }, result };
}

/** Ends the visit in progress and hands over to the next player. */
function nextVisit(state: AppState & { match: Match }, env: Env): AppState {
  const { match: committed } = commitVisit(state.match);
  const def = definition(committed);
  const players = committed.players;

  if (players.every((p) => committed.runs[p].done)) {
    const winner = def.rank ? def.rank(committed.runs, committed.playerSettings as Record<string, never>) : null;
    const ended: Match = { ...committed, winner, ended: true, endedAt: env.now };
    return withCues({ ...state, match: ended }, winner ? [{ kind: "win" }] : []);
  }

  let turn = committed.turn;
  do turn = (turn + 1) % players.length;
  while (committed.runs[players[turn]].done);
  const match: Match = { ...committed, turn, visitStart: committed.runs[players[turn]].state };
  const cues: Cue[] = players.length > 1 ? [{ kind: "turn" }] : [];
  return withCues({ ...state, match }, [...cues, ...targetCue(match)]);
}

/** Takes back one dart: from the visit in progress, or else the last dart of the visit before. */
function undo(state: AppState): AppState {
  let match = state.match;
  if (!match) return state;
  if (match.bullOff) return { ...state, match: { ...match, bullOff: undoBullOff(match.bullOff) } };
  if (match.darts.length === 0) {
    const last = match.past[match.past.length - 1];
    if (!last) return state;
    match = { ...match, runs: last.runs, turn: last.turn, visitStart: last.visitStart, darts: last.darts, past: match.past.slice(0, -1), winner: null, ended: false, endedAt: null, recorded: false };
  }
  const darts = match.darts.slice(0, -1);
  return { ...state, match: resettle({ ...match, darts }) };
}

// --- The board --------------------------------------------------------------

function boardSnapshot(state: AppState, snapshot: BoardSnapshot, env: Env): AppState {
  const board = { ...state.board, snapshot };
  const seen = state.board.seen;
  if (!scoring(state) || !state.board.autoscore) {
    // Keep count anyway, so turning scoring on doesn't score darts already in the board.
    return { ...state, board: { ...board, seen: snapshot.numThrows, waitingForClear: snapshot.numThrows > 0, quietClear: false } };
  }

  const takingOut = snapshot.status === "Takeout" || snapshot.status === "Takeout in progress";
  const empty = snapshot.numThrows === 0 && snapshot.status === "Throw";
  if (empty && (state.board.waitingForClear || seen > 0)) {
    const ready: AppState = { ...state, board: { ...board, seen: 0, waitingForClear: false, quietClear: false } };
    if (state.board.quietClear) return ready;
    // Pulling the darts out after a settled bull-off starts play; one still undecided waits for more darts.
    if (state.match.bullOff) return endBullOff(ready as AppState & { match: Match });
    // Pulling the darts out ends the visit, unless a button already did.
    return state.match.darts.length > 0 ? nextVisit(ready as AppState & { match: Match }, env) : ready;
  }

  if (state.board.waitingForClear) return { ...state, board: { ...board, seen: Math.max(seen, snapshot.numThrows) } };

  let next: AppState = { ...state, board };
  if (snapshot.numThrows > seen) {
    const fresh = snapshot.throws.slice(seen, snapshot.numThrows).map((t) => fromBoard(t.segment, t.coords));
    next = throwDarts(next as AppState & { match: Match }, fresh, env);
  }
  return {
    ...next,
    // The count drops as darts come out; keep the visit on screen until the board is empty and ready.
    board: { ...next.board, seen: snapshot.numThrows, waitingForClear: takingOut || snapshot.numThrows < seen },
  };
}

function fromBoard(seg: Omit<Segment, "at" | "aim">, at: { x: number; y: number }): Segment {
  const base: Segment = { name: seg.name, number: seg.number, bed: seg.bed, multiplier: seg.multiplier };
  return isMiss(base) && !Number.isFinite(at.x) ? base : { ...base, at };
}

/** The darts of a visit, for anything that needs the throws rather than segments. */
export function throwsOf(visits: Throw[][]): Segment[][] {
  return visits.map((v) => v.map((t) => t.seg));
}
