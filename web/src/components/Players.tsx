import { game } from "@core/games/registry";
import type { GameId } from "@core/games/types";
import { useEffect, useState } from "react";
import { api } from "../api";
import { PLAYER_COLORS } from "../colors";
import { useStore } from "../store";
import { toSegment, type Player, type PlayerStats } from "../types";
import { HeatmapViewer, type HeatTab } from "./HeatmapViewer";
import { HeatIcon } from "./icons";
import { Confirm } from "./Modal";

export function Players() {
  const { snapshot } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState("");
  const players = snapshot?.players ?? [];

  async function add() {
    if (!name.trim()) return;
    const p = await api.createPlayer(name.trim(), PLAYER_COLORS[players.length % PLAYER_COLORS.length]);
    setName("");
    setOpen(p.id);
  }

  return (
    <>
      <h1 className="page-title">Players</h1>
      <div className="add-row" style={{ marginBottom: 16, maxWidth: 520 }}>
        <input className="input" placeholder="New player" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} />
        <button className="btn primary" onClick={() => void add()} disabled={!name.trim()}>Add</button>
      </div>
      {players.length === 0 && <p className="empty">No players yet.</p>}
      <div className="list">
        {players.map((p) => (
          <PlayerRow key={p.id} player={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} />
        ))}
      </div>
    </>
  );
}

function PlayerRow({ player, open, onToggle }: { player: Player; open: boolean; onToggle: () => void }) {
  const [stats, setStats] = useState<PlayerStats[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(player.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [heat, setHeat] = useState<{ game: GameId; tabs: HeatTab[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) api.stats(player.id).then(setStats, () => setStats([]));
  }, [open, player.id]);

  async function showHeat(gameId: GameId) {
    const throws = await api.throws(player.id, { game: gameId });
    setHeat({ game: gameId, tabs: [{ key: player.id, label: player.name, darts: throws.map((t) => ({ seg: toSegment(t), at: t.at })) }] });
  }

  return (
    <div className="card row">
      <span className="swatch" style={{ background: player.color, width: 22, height: 22 }} />
      <div className="grow">
        <h3>{player.name}</h3>
      </div>
      <button className="btn small" onClick={onToggle}>{open ? "Close" : "Stats"}</button>

      {open && (
        <>
          <div style={{ width: "100%" }}>
            {editing ? (
              <div style={{ marginTop: 8 }}>
                <label className="field">
                  <span>Name</span>
                  <input className="input" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
                </label>
                <div className="field">
                  <span>Colour</span>
                  <div className="colors">
                    {PLAYER_COLORS.map((c) => (
                      <button key={c} style={{ background: c }} aria-label={c} aria-pressed={c === player.color} onClick={() => void api.updatePlayer(player.id, { color: c })} />
                    ))}
                  </div>
                </div>
                <div className="button-row">
                  <button className="btn primary small" onClick={() => void api.updatePlayer(player.id, { name }).then(() => setEditing(false), (e: Error) => setError(e.message))}>Save</button>
                  <button className="btn ghost small" onClick={() => setEditing(false)}>Cancel</button>
                  <button className="btn danger small" style={{ marginLeft: "auto" }} onClick={() => setConfirmDelete(true)}>Delete player</button>
                </div>
                {error && <p className="note" style={{ color: "var(--red)" }}>{error}</p>}
              </div>
            ) : (
              <div className="button-row">
                <button className="btn ghost small" onClick={() => setEditing(true)}>Edit</button>
              </div>
            )}
          </div>

          {stats === null && <p className="note">Loading…</p>}
          {stats?.length === 0 && <p className="empty">Nothing played yet.</p>}
          {stats?.map((s) => {
            const def = game(s.game);
            return (
              <div key={s.game} className="game-stats">
                <h4>
                  {def.name}
                  <span className="note">{def.persistent ? `${s.played} visits` : `${s.played} played · ${s.won} won`}</span>
                  {def.heatmap && (
                    <button className="btn small" onClick={() => void showHeat(s.game)}>
                      <HeatIcon width={18} /> Heatmap
                    </button>
                  )}
                </h4>
                <div className="stat-grid">
                  {s.lines.map((l) => (
                    <div key={l.label}>
                      <span>{l.label}</span>
                      <b>{l.value}</b>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}

      {heat && <HeatmapViewer title={`${player.name} · ${game(heat.game).name}`} gameId={heat.game} tabs={heat.tabs} onClose={() => setHeat(null)} />}
      {confirmDelete && (
        <Confirm
          title={`Delete ${player.name}?`}
          body="Their practice progress and heatmaps go too. Past matches keep their name."
          confirm="Delete"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            api.deletePlayer(player.id).catch((e: Error) => setError(e.message));
          }}
        />
      )}
    </div>
  );
}
