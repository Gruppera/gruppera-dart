import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Segment } from "../core/board";
import type { GameId, Run, Stats, Throw } from "../core/games/types";

/**
 * Everything kept between restarts. SQLite rather than JSON files because
 * heatmaps and lifetime stats read every throw a player has made, and that
 * should be a query, not a full read of the history.
 */

export interface Player {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface MatchRecord {
  id: string;
  game: GameId;
  settings: Record<string, unknown>;
  startedAt: string;
  endedAt: string;
  completed: boolean;
  winnerId: string | null;
  players: Array<{ playerId: string; name: string; color: string; stats: Stats }>;
}

export interface StoredThrow {
  game: GameId;
  name: string;
  number: number | null;
  bed: Segment["bed"];
  multiplier: number;
  x: number | null;
  y: number | null;
  aim: number | null;
  at: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  game TEXT NOT NULL,
  settings TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  completed INTEGER NOT NULL,
  winner_id TEXT
);
CREATE TABLE IF NOT EXISTS match_players (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  stats TEXT NOT NULL,
  PRIMARY KEY (match_id, player_id)
);
-- Every dart, from matches and from ongoing games alike. A match's darts
-- are keyed by its id; an ongoing game's by "ongoing:<game>".
CREATE TABLE IF NOT EXISTS throws (
  source TEXT NOT NULL,
  player_id TEXT NOT NULL,
  game TEXT NOT NULL,
  visit INTEGER NOT NULL,
  dart INTEGER NOT NULL,
  name TEXT NOT NULL,
  number INTEGER,
  bed TEXT NOT NULL,
  multiplier INTEGER NOT NULL,
  x REAL,
  y REAL,
  aim INTEGER,
  at TEXT NOT NULL,
  PRIMARY KEY (source, player_id, visit, dart)
);
CREATE INDEX IF NOT EXISTS throws_by_player ON throws (player_id, game, at);
-- A player's progress in a game that never ends, resumed next time.
CREATE TABLE IF NOT EXISTS ongoing (
  game TEXT NOT NULL,
  player_id TEXT NOT NULL,
  run TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (game, player_id)
);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export function openDatabase(dir: string) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, "gruppera-dart.sqlite"));
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);

  const json = <T>(text: unknown): T => JSON.parse(String(text)) as T;

  function insertThrows(source: string, playerId: string, game: GameId, firstVisit: number, visits: Throw[][], at: string) {
    const stmt = db.prepare(
      `INSERT OR REPLACE INTO throws (source, player_id, game, visit, dart, name, number, bed, multiplier, x, y, aim, at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    visits.forEach((visit, v) =>
      visit.forEach((t, d) => {
        const s = t.seg;
        stmt.run(source, playerId, game, firstVisit + v, d, s.name, s.number, s.bed, s.multiplier, s.at?.x ?? null, s.at?.y ?? null, s.aim ?? null, at);
      }),
    );
  }

  return {
    transaction<T>(fn: () => T): T {
      db.exec("BEGIN");
      try {
        const result = fn();
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },

    // --- Key/value: the live app state and the board address -------------
    getValue<T>(key: string): T | null {
      const row = db.prepare("SELECT value FROM kv WHERE key = ?").get(key);
      return row ? json<T>(row.value) : null;
    },
    setValue(key: string, value: unknown) {
      db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
    },

    // --- Players ---------------------------------------------------------
    players(): Player[] {
      return db.prepare("SELECT id, name, color, created_at AS createdAt FROM players ORDER BY created_at").all() as unknown as Player[];
    },
    player(id: string): Player | null {
      return (db.prepare("SELECT id, name, color, created_at AS createdAt FROM players WHERE id = ?").get(id) as unknown as Player) ?? null;
    },
    savePlayer(p: Player) {
      db.prepare(
        "INSERT INTO players (id, name, color, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, color = excluded.color",
      ).run(p.id, p.name, p.color, p.createdAt);
    },
    /** History keeps its snapshot of the player's name; their throws and ongoing progress go. */
    deletePlayer(id: string) {
      db.prepare("DELETE FROM players WHERE id = ?").run(id);
      db.prepare("DELETE FROM ongoing WHERE player_id = ?").run(id);
      db.prepare("DELETE FROM throws WHERE player_id = ? AND source LIKE 'ongoing:%'").run(id);
    },

    // --- Matches ---------------------------------------------------------
    recordMatch(record: MatchRecord, visits: Record<string, Throw[][]>) {
      db.prepare("INSERT OR REPLACE INTO matches (id, game, settings, started_at, ended_at, completed, winner_id) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
        record.id, record.game, JSON.stringify(record.settings), record.startedAt, record.endedAt, record.completed ? 1 : 0, record.winnerId,
      );
      const stmt = db.prepare("INSERT OR REPLACE INTO match_players (match_id, player_id, position, name, color, stats) VALUES (?, ?, ?, ?, ?, ?)");
      record.players.forEach((p, i) => {
        stmt.run(record.id, p.playerId, i, p.name, p.color, JSON.stringify(p.stats));
        insertThrows(record.id, p.playerId, record.game, 0, visits[p.playerId] ?? [], record.endedAt);
      });
    },
    matches(): MatchRecord[] {
      const rows = db.prepare("SELECT * FROM matches ORDER BY ended_at DESC").all();
      const players = db.prepare("SELECT * FROM match_players ORDER BY position").all();
      const byMatch = new Map<string, MatchRecord["players"]>();
      for (const p of players) {
        const list = byMatch.get(String(p.match_id)) ?? [];
        list.push({ playerId: String(p.player_id), name: String(p.name), color: String(p.color), stats: json<Stats>(p.stats) });
        byMatch.set(String(p.match_id), list);
      }
      return rows.map((r) => ({
        id: String(r.id),
        game: r.game as GameId,
        settings: json(r.settings),
        startedAt: String(r.started_at),
        endedAt: String(r.ended_at),
        completed: r.completed === 1,
        winnerId: (r.winner_id as string | null) ?? null,
        players: byMatch.get(String(r.id)) ?? [],
      }));
    },
    deleteMatch(id: string) {
      db.prepare("DELETE FROM throws WHERE source = ?").run(id);
      db.prepare("DELETE FROM matches WHERE id = ?").run(id);
    },

    // --- Throws ----------------------------------------------------------
    throws(playerId: string, filter: { game?: GameId; source?: string }): StoredThrow[] {
      const where = ["player_id = ?"];
      const args: string[] = [playerId];
      if (filter.game) (where.push("game = ?"), args.push(filter.game));
      if (filter.source) (where.push("source = ?"), args.push(filter.source));
      return db
        .prepare(`SELECT game, name, number, bed, multiplier, x, y, aim, at FROM throws WHERE ${where.join(" AND ")} ORDER BY at, visit, dart`)
        .all(...args) as unknown as StoredThrow[];
    },

    // --- Ongoing games ---------------------------------------------------
    ongoing(game: GameId, playerId: string): Run<unknown> | null {
      const row = db.prepare("SELECT run FROM ongoing WHERE game = ? AND player_id = ?").get(game, playerId);
      return row ? json<Run<unknown>>(row.run) : null;
    },
    allOngoing(game: GameId): Array<{ playerId: string; run: Run<unknown> }> {
      return db
        .prepare("SELECT player_id, run FROM ongoing WHERE game = ?")
        .all(game)
        .map((r) => ({ playerId: String(r.player_id), run: json<Run<unknown>>(r.run) }));
    },
    /**
     * Saves a player's ongoing run and keeps its throws in step: visits
     * past the run's end are gone (undone), and visits from `from` on are
     * written again in case they changed.
     */
    saveOngoing(game: GameId, playerId: string, run: Run<unknown>, from: number, at: string) {
      const source = `ongoing:${game}`;
      db.prepare("INSERT INTO ongoing (game, player_id, run, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(game, player_id) DO UPDATE SET run = excluded.run, updated_at = excluded.updated_at").run(
        game, playerId, JSON.stringify(run), at,
      );
      db.prepare("DELETE FROM throws WHERE source = ? AND player_id = ? AND visit >= ?").run(source, playerId, from);
      insertThrows(source, playerId, game, from, run.visits.slice(from), at);
    },
    resetOngoing(game: GameId, playerId: string) {
      db.prepare("DELETE FROM ongoing WHERE game = ? AND player_id = ?").run(game, playerId);
      db.prepare("DELETE FROM throws WHERE source = ? AND player_id = ?").run(`ongoing:${game}`, playerId);
    },
  };
}

export type Database = ReturnType<typeof openDatabase>;
