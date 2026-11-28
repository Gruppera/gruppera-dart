import type { Segment } from "@core/board";
import type { GameId, StatLine } from "@core/games/types";
import type { AppState } from "@core/match";

export interface Player {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface AppSnapshot {
  state: AppState;
  players: Player[];
  boardUrl: string;
}

export interface MatchRecord {
  id: string;
  game: GameId;
  settings: Record<string, unknown>;
  startedAt: string;
  endedAt: string;
  completed: boolean;
  winnerId: string | null;
  players: Array<{ playerId: string; name: string; color: string; stats: Record<string, number> }>;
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

export interface PlayerStats {
  game: GameId;
  played: number;
  won: number;
  lines: StatLine[];
}

export function toSegment(t: StoredThrow): Segment {
  return { name: t.name, number: t.number, bed: t.bed, multiplier: t.multiplier, aim: t.aim, at: t.x === null || t.y === null ? undefined : { x: t.x, y: t.y } };
}
