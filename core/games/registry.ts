import { atc } from "./atc";
import { bobs27 } from "./bobs27";
import { cricket } from "./cricket";
import { gotcha } from "./gotcha";
import { practice } from "./practice";
import { shanghai } from "./shanghai";
import type { GameDefinition, GameId } from "./types";
import { x01 } from "./x01";

/** In the order the home screen shows them. */
export const GAMES: GameDefinition[] = [x01, cricket, atc, shanghai, gotcha, bobs27, practice];

const BY_ID = Object.fromEntries(GAMES.map((g) => [g.id, g])) as Record<GameId, GameDefinition>;

export function game(id: GameId): GameDefinition {
  return BY_ID[id];
}

export function isGameId(value: unknown): value is GameId {
  return typeof value === "string" && value in BY_ID;
}
