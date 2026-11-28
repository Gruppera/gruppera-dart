import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { BoardSnapshot } from "../core/board";
import { game, isGameId } from "../core/games/registry";
import type { GameId, Run } from "../core/games/types";
import { initialState, parseClientAction, reduce, STATE_VERSION, type Action, type AppState, type Match } from "../core/match";
import { openDatabase, type Player } from "./db";

const PORT = Number(process.env.PORT ?? 3001);
const DATA_DIR = resolve(process.env.DATA_DIR ?? "data");
const DIST = resolve("dist");
const BOARD_POLL_MS = 350;

const db = openDatabase(DATA_DIR);
const newId = () => randomBytes(6).toString("base64url");

// --- Live state ---------------------------------------------------------------

function loadState(): AppState {
  const saved = db.getValue<AppState>("state");
  if (!saved || saved.version !== STATE_VERSION) return initialState();
  // A saved board reading is stale by definition; the poller brings a fresh one.
  return { ...initialState(), ...saved, board: { ...saved.board, snapshot: null }, cues: [] };
}

let state = loadState();
let boardUrl = db.getValue<string>("boardUrl") ?? (process.env.BOARD_URL ?? "").trim().replace(/\/$/, "");

type Listener = (payload: string) => void;
const listeners = new Set<Listener>();

function snapshot() {
  return JSON.stringify({ state, players: db.players(), boardUrl });
}

function broadcast() {
  const payload = snapshot();
  for (const send of listeners) send(payload);
}

let saveTimer: NodeJS.Timeout | null = null;
function saveSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    db.setValue("state", { ...state, cues: [] });
  }, 300);
}

function apply(action: Action) {
  // Leaving an ongoing game keeps a half-thrown visit: commit it first, so it's saved like any other.
  if (action.type === "match/exit" && state.match && game(state.match.game).persistent && state.match.darts.length > 0) {
    apply({ type: "match/next" });
  }
  const before = state;
  const env = { now: new Date().toISOString(), id: newId };
  // Ongoing games pick up where each player left off.
  const withResume: Action =
    action.type === "match/start" && !("resume" in action) && game(state.lobby.game).persistent
      ? { type: "match/start", resume: resumeFor(state.lobby.game, state.lobby.lineups[state.lobby.game] ?? []) }
      : action;
  state = reduce(state, withResume, env);
  if (state === before) return;

  if (before.match && before.match !== state.match) keepOngoing(before.match, state.match, action, env.now);
  const recorded = recordIfFinished(before, action, env.now);
  readyBoardForMatch(before, action);
  saveSoon();
  broadcast();
  // Only after the screens have the finished match, with its win cues:
  // marking it recorded is a step of its own, and every step clears the cues.
  if (recorded) apply({ type: "match/recorded" });
}

function resumeFor(id: GameId, players: string[]): Record<string, Run<unknown>> {
  return Object.fromEntries(players.flatMap((p) => {
    const run = db.ongoing(id, p);
    return run ? [[p, run]] : [];
  }));
}

/** Saves each changed run of an ongoing game, and its throws. */
function keepOngoing(before: Match, after: Match | null, action: Action, now: string) {
  if (!game(before.game).persistent) return;
  if (action.type === "match/reset") {
    for (const p of before.players) db.resetOngoing(before.game, p);
  }
  const target = after ?? null;
  if (!target || target.id !== before.id) return;
  db.transaction(() => {
    for (const p of target.players) {
      const old = before.runs[p];
      const run = target.runs[p];
      if (old === run && action.type !== "match/reset") continue;
      // Unchanged visits keep their identity, so the first that differs is where to rewrite from.
      let from = 0;
      while (from < run.visits.length && from < old.visits.length && run.visits[from] === old.visits[from]) from++;
      db.saveOngoing(target.game, p, run, action.type === "match/reset" ? 0 : from, now);
    }
  });
}

/**
 * Saves a finished match, or one abandoned after some darts, to history.
 * True when a finished match still in play was saved, so it can be marked.
 */
function recordIfFinished(before: AppState, action: Action, now: string): boolean {
  const finished = state.match && state.match.ended && !state.match.recorded ? state.match : null;
  const abandoned = action.type === "match/exit" && before.match && !before.match.recorded ? before.match : null;
  const match = finished ?? abandoned;
  if (!match || game(match.game).persistent) return false;
  if (!match.players.some((p) => match.runs[p].visits.some((v) => v.length > 0))) return false;

  const def = game(match.game);
  const roster = new Map(db.players().map((p) => [p.id, p]));
  db.transaction(() =>
    db.recordMatch(
      {
        id: match.id,
        game: match.game,
        settings: match.settings,
        startedAt: match.startedAt,
        endedAt: match.endedAt ?? now,
        completed: match.ended,
        winnerId: match.winner,
        players: match.players.map((p) => ({
          playerId: p,
          name: roster.get(p)?.name ?? "Deleted player",
          color: roster.get(p)?.color ?? "#818285",
          stats: def.stats(match.runs[p], match.playerSettings[p]),
        })),
      },
      Object.fromEntries(match.players.map((p) => [p, match.runs[p].visits])),
    ),
  );
  return finished !== null;
}

// --- The board ------------------------------------------------------------------
// Only the server talks to the board, so a dart is scored once however many
// screens are watching.

async function callBoard(method: "PUT" | "POST", path: string) {
  if (!boardUrl) throw new Error("No board address set");
  const res = await fetch(`${boardUrl}${path}`, { method, signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}`);
}

/** Starts and clears the board when a match begins, so play doesn't open on old darts. */
function readyBoardForMatch(before: AppState, action: Action) {
  if (action.type !== "match/start" || before.match || !state.match || !state.board.autoscore || !boardUrl) return;
  callBoard("PUT", "/api/start")
    .then(() => callBoard("POST", "/api/reset"))
    .catch((error) => console.warn("Couldn't ready the board:", (error as Error).message));
}

const BOARD_COMMANDS: Record<string, ["PUT" | "POST", string]> = {
  start: ["PUT", "/api/start"],
  stop: ["PUT", "/api/stop"],
  reset: ["POST", "/api/reset"],
  calibrate: ["POST", "/api/config/calibration/auto?distortion=true"],
};

let lastBoard = "";
const seenNames = new Set<string>();

async function pollBoard() {
  const url = boardUrl;
  if (!url) return;
  try {
    const res = await fetch(`${url}/api/state`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(2000) });
    if (!res.ok) throw new Error(String(res.status));
    const board = (await res.json()) as BoardSnapshot;
    if (url !== boardUrl) return;
    for (const t of board.throws ?? []) {
      // The board's segment names aren't documented; log each new one so odd ones can be spotted.
      const key = `${t.segment.name}|${t.segment.number}|${t.segment.bed}|${t.segment.multiplier}`;
      if (!seenNames.has(key)) {
        seenNames.add(key);
        console.info(`[board] segment ${key}`);
      }
    }
    const text = JSON.stringify(board);
    if (text !== lastBoard) {
      lastBoard = text;
      apply({ type: "board/snapshot", snapshot: board });
    }
  } catch {
    if (url !== boardUrl) return;
    lastBoard = "";
    apply({ type: "board/lost" });
  }
}

let polling = false;
setInterval(async () => {
  if (polling) return;
  polling = true;
  await pollBoard();
  polling = false;
}, BOARD_POLL_MS);

// --- HTTP -------------------------------------------------------------------------

const app = new Hono();

app.get("/api/stream", (c) =>
  streamSSE(c, async (stream) => {
    let resolveClosed: () => void = () => {};
    const closed = new Promise<void>((r) => (resolveClosed = r));
    const send: Listener = (payload) => void stream.writeSSE({ data: payload }).catch(() => resolveClosed());
    listeners.add(send);
    stream.onAbort(() => resolveClosed());
    send(snapshot());
    // A comment every so often keeps proxies and sleeping tablets from dropping the line.
    const ping = setInterval(() => void stream.write(": ping\n\n").catch(() => resolveClosed()), 20000);
    await closed;
    clearInterval(ping);
    listeners.delete(send);
  }),
);

app.post("/api/action", async (c) => {
  const action = parseClientAction(await c.req.json().catch(() => null));
  if (!action) return c.json({ error: "Unknown action" }, 400);
  apply(action);
  return c.json({ ok: true });
});

// Players
const COLOR = /^#[0-9a-f]{6}$/i;

app.get("/api/players", (c) => c.json(db.players()));

app.post("/api/players", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Partial<Player>;
  const name = String(body.name ?? "").trim().slice(0, 24);
  if (!name) return c.json({ error: "A name is needed" }, 400);
  const player: Player = { id: newId(), name, color: COLOR.test(String(body.color)) ? String(body.color) : "#8ab80a", createdAt: new Date().toISOString() };
  db.savePlayer(player);
  broadcast();
  return c.json(player);
});

app.patch("/api/players/:id", async (c) => {
  const existing = db.player(c.req.param("id"));
  if (!existing) return c.json({ error: "No such player" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as Partial<Player>;
  const name = body.name === undefined ? existing.name : String(body.name).trim().slice(0, 24);
  if (!name) return c.json({ error: "A name is needed" }, 400);
  const player = { ...existing, name, color: COLOR.test(String(body.color)) ? String(body.color) : existing.color };
  db.savePlayer(player);
  broadcast();
  return c.json(player);
});

app.delete("/api/players/:id", (c) => {
  const id = c.req.param("id");
  if (state.match?.players.includes(id)) return c.json({ error: "They're in the match being played" }, 409);
  db.deletePlayer(id);
  apply({ type: "player/deleted", playerId: id });
  broadcast();
  return c.json({ ok: true });
});

/** Every dart a player has thrown, optionally in one game or one match, for heatmaps. */
app.get("/api/players/:id/throws", (c) => {
  const gameId = c.req.query("game");
  return c.json(db.throws(c.req.param("id"), { game: isGameId(gameId) ? gameId : undefined, source: c.req.query("match") || undefined }));
});

/** Lifetime figures per game, from history and from ongoing games. */
app.get("/api/players/:id/stats", (c) => {
  const id = c.req.param("id");
  const records = new Map<GameId, Array<Record<string, number>>>();
  for (const m of db.matches()) {
    const line = m.players.find((p) => p.playerId === id);
    if (line) records.set(m.game, [...(records.get(m.game) ?? []), line.stats]);
  }
  const result: Array<{ game: GameId; played: number; won: number; lines: Array<{ label: string; value: string }> }> = [];
  for (const def of [...records.keys()].map(game)) {
    const list = records.get(def.id) ?? [];
    const matches = db.matches().filter((m) => m.game === def.id && m.players.some((p) => p.playerId === id));
    result.push({ game: def.id, played: matches.length, won: matches.filter((m) => m.winnerId === id).length, lines: def.summarize(list) });
  }
  for (const def of [game("practice")]) {
    const run = db.ongoing(def.id, id);
    if (run && run.visits.length > 0) {
      const settings = { ...def.defaults };
      result.push({ game: def.id, played: run.visits.length, won: 0, lines: def.summarize([def.stats(run, settings)]) });
    }
  }
  return c.json(result);
});

app.get("/api/history", (c) => c.json(db.matches()));

app.delete("/api/history/:id", (c) => {
  db.deleteMatch(c.req.param("id"));
  return c.json({ ok: true });
});

// Board address and controls
app.put("/api/board", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { url?: string };
  const raw = String(body.url ?? "").trim().replace(/\/$/, "");
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
    } catch {
      return c.json({ error: "The address should look like http://192.168.1.50:3180" }, 400);
    }
  }
  boardUrl = raw;
  db.setValue("boardUrl", boardUrl);
  lastBoard = "";
  apply({ type: "board/lost" });
  broadcast();
  return c.json({ ok: true });
});

app.post("/api/board/:command", async (c) => {
  const command = BOARD_COMMANDS[c.req.param("command")];
  if (!command) return c.json({ error: "Unknown command" }, 400);
  // A reset empties the board; without this the match would take that for
  // the darts coming out and end the visit.
  if (c.req.param("command") === "reset") apply({ type: "board/reset" });
  try {
    await callBoard(...command);
    return c.json({ ok: true });
  } catch (error) {
    return c.json({ error: (error as Error).message }, 502);
  }
});

// The built app, with every unknown path sent to it so client routes survive a reload.
if (existsSync(DIST)) {
  const index = readFileSync(join(DIST, "index.html"), "utf8");
  app.use("/*", serveStatic({ root: "./dist" }));
  app.get("*", (c) => (c.req.path.startsWith("/api/") ? c.notFound() : c.html(index)));
}

serve({ fetch: app.fetch, port: PORT }, () => {
  console.info(`GrupperaDart on http://localhost:${PORT}${boardUrl ? ` · board ${boardUrl}` : ""}`);
});
