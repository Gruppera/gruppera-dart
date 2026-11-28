/**
 * One-off import from the previous app's JSON files: players, match history
 * (with throws where it kept them) and Practice progress.
 *
 *   npm run import-legacy -- ../gruppera-dart-legacy/data
 *
 * Safe to run more than once: rows are keyed by the old IDs and replaced.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Segment } from "../core/board";
import { game, isGameId } from "../core/games/registry";
import type { Run, Throw } from "../core/games/types";
import { openDatabase } from "../server/db";

interface OldSegment {
  name: string;
  number: number | null;
  bed: Segment["bed"];
  multiplier: number;
  coords?: { x: number; y: number };
  aim?: number | null;
}
interface OldThrow {
  segment: OldSegment;
  scoreValue: number;
  hit: boolean;
}

const dir = resolve(process.argv[2] ?? "");
if (!process.argv[2] || !existsSync(join(dir, "players.json"))) {
  console.error("Usage: npm run import-legacy -- <path to the old data/ folder>");
  process.exit(1);
}

const read = <T>(file: string, fallback: T): T => (existsSync(join(dir, file)) ? (JSON.parse(readFileSync(join(dir, file), "utf8")) as T) : fallback);
const db = openDatabase(resolve(process.env.DATA_DIR ?? "data"));

const toThrow = (t: OldThrow): Throw => ({
  seg: { name: t.segment.name, number: t.segment.number, bed: t.segment.bed, multiplier: t.segment.multiplier, at: t.segment.coords, aim: t.segment.aim ?? null },
  value: t.scoreValue,
  hit: t.hit,
});

const players = read<Array<{ id: string; name: string; color: string; createdAt: string }>>("players.json", []);
const history = read<
  Array<{
    id: string;
    kind: string;
    settings: Record<string, unknown>;
    startedAt: string;
    finishedAt: string;
    completed: boolean;
    winnerId: string | null;
    players: Array<{ playerId: string; name: string; color: string; stats: Record<string, number>; turns?: OldThrow[][] }>;
  }>
>("history.json", []);
const ongoing = read<Record<string, Record<string, { progress: { history: OldThrow[][]; game: unknown } }>>>("ongoing.json", {});

let matches = 0;
let skipped = 0;
let practice = 0;

db.transaction(() => {
  for (const p of players) db.savePlayer({ id: p.id, name: p.name, color: p.color, createdAt: p.createdAt });

  for (const m of history) {
    if (!isGameId(m.kind)) {
      skipped++;
      continue;
    }
    // Settings are kept as they were; old stats keep their old keys, and a
    // game's summary simply shows what it recognises.
    db.recordMatch(
      {
        id: m.id,
        game: m.kind,
        settings: m.settings ?? {},
        startedAt: m.startedAt,
        endedAt: m.finishedAt,
        completed: m.completed,
        winnerId: m.winnerId,
        players: m.players.map((p) => ({ playerId: p.playerId, name: p.name, color: p.color, stats: normaliseStats(p.stats) })),
      },
      Object.fromEntries(m.players.map((p) => [p.playerId, (p.turns ?? []).map((v) => v.map(toThrow))])),
    );
    matches++;
  }

  const def = game("practice");
  for (const [playerId, saved] of Object.entries(ongoing.practice ?? {})) {
    const visits = saved.progress.history.map((v) => v.map(toThrow));
    const run: Run<unknown> = { visits, state: def.adapt(saved.progress.game as never, def.defaults), done: false };
    db.saveOngoing("practice", playerId, run, 0, new Date().toISOString());
    practice++;
  }
});

console.info(`Imported ${players.length} players, ${matches} matches${skipped ? ` (${skipped} of unknown games skipped)` : ""}, ${practice} practice runs.`);

/** The old app called a few figures by other names. */
function normaliseStats(stats: Record<string, number>): Record<string, number> {
  const out = { ...stats };
  if (out.bestTurn !== undefined && out.bestVisit === undefined) out.bestVisit = out.bestTurn;
  return out;
}
