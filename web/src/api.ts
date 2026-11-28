import type { GameId } from "@core/games/types";
import type { ClientAction } from "@core/match";
import type { AppSnapshot, MatchRecord, Player, PlayerStats, StoredThrow } from "./types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: init?.body ? { "Content-Type": "application/json" } : undefined });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `${res.status}`);
  return body as T;
}

const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const api = {
  send: (action: ClientAction) => request<{ ok: true }>("/api/action", json("POST", action)),
  createPlayer: (name: string, color: string) => request<Player>("/api/players", json("POST", { name, color })),
  updatePlayer: (id: string, patch: Partial<Pick<Player, "name" | "color">>) => request<Player>(`/api/players/${id}`, json("PATCH", patch)),
  deletePlayer: (id: string) => request<{ ok: true }>(`/api/players/${id}`, json("DELETE")),
  stats: (id: string) => request<PlayerStats[]>(`/api/players/${id}/stats`),
  throws: (id: string, filter: { game?: GameId; match?: string }) => {
    const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v) as Array<[string, string]>);
    return request<StoredThrow[]>(`/api/players/${id}/throws?${query}`);
  },
  history: () => request<MatchRecord[]>("/api/history"),
  deleteMatch: (id: string) => request<{ ok: true }>(`/api/history/${id}`, json("DELETE")),
  setBoardUrl: (url: string) => request<{ ok: true }>("/api/board", json("PUT", { url })),
  boardCommand: (command: "start" | "stop" | "reset" | "calibrate") => request<{ ok: true }>(`/api/board/${command}`, json("POST")),
};

/**
 * The server's live state. EventSource reconnects by itself and the server
 * sends everything on connect, so a dropped line heals without losing anything.
 */
export function subscribe(onSnapshot: (s: AppSnapshot) => void, onConnection: (connected: boolean) => void): () => void {
  const source = new EventSource("/api/stream");
  // Brief drops are common (a tablet waking up) and recover on their own;
  // only report one that lasts.
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  source.onopen = () => {
    clear();
    onConnection(true);
  };
  source.onmessage = (event) => {
    clear();
    onConnection(true);
    onSnapshot(JSON.parse(event.data) as AppSnapshot);
  };
  source.onerror = () => {
    if (!timer) timer = setTimeout(() => onConnection(false), 6000);
  };
  return () => {
    clear();
    source.close();
  };
}
