import { game } from "@core/games/registry";
import type { Option } from "@core/games/types";
import { lineup, settingsFor } from "@core/match";
import { useState } from "react";
import { api } from "../api";
import { PLAYER_COLORS } from "../colors";
import { navigate } from "../router";
import { useStore } from "../store";

function Choices({ option, value, onChange }: { option: Option<Record<string, unknown>>; value: unknown; onChange: (v: unknown) => void }) {
  return (
    <label className="field">
      <span>{option.label}</span>
      <div className="segmented" role="group" aria-label={option.label}>
        {option.choices.map((c) => (
          <button key={String(c.value)} aria-pressed={c.value === value} onClick={() => onChange(c.value)}>
            {c.label}
          </button>
        ))}
      </div>
    </label>
  );
}

export function Setup() {
  const { snapshot, send } = useStore();
  const [newName, setNewName] = useState("");
  if (!snapshot) return null;
  const { state, players } = snapshot;
  const def = game(state.lobby.game);
  const settings = settingsFor(state, def.id);
  const ids = lineup(state);
  const byId = new Map(players.map((p) => [p.id, p]));
  const playerSettings = state.lobby.playerSettings[def.id] ?? {};
  const full = ids.length >= def.maxPlayers;
  const tooFew = ids.length < def.minPlayers;

  async function addPlayer() {
    const name = newName.trim();
    if (!name) return;
    const player = await api.createPlayer(name, PLAYER_COLORS[players.length % PLAYER_COLORS.length]);
    setNewName("");
    if (!full || def.maxPlayers === 1) void send({ type: "lobby/toggle", playerId: player.id });
  }

  function move(index: number, by: number) {
    const next = [...ids];
    const [id] = next.splice(index, 1);
    next.splice(index + by, 0, id);
    void send({ type: "lobby/order", playerIds: next });
  }

  return (
    <>
      <h1 className="page-title">{def.name}</h1>
      <p className="note" style={{ marginTop: -8, marginBottom: 18 }}>{def.tagline}</p>

      {state.match && (
        <div className="resume card">
          <div>
            <strong>{game(state.match.game).name} in progress</strong>
            <span className="note">Leave it before starting another.</span>
          </div>
          <button className="btn primary" onClick={() => navigate("match")}>Back to match</button>
        </div>
      )}

      <div className="setup">
        <section className="card">
          <h2>{def.maxPlayers === 1 ? "Who's practising?" : "Players"}</h2>
          <div className="roster">
            {players.map((p) => {
              const order = ids.indexOf(p.id);
              const disabled = order < 0 && full && def.maxPlayers !== 1;
              return (
                <button key={p.id} aria-pressed={order >= 0} disabled={disabled} onClick={() => void send({ type: "lobby/toggle", playerId: p.id })}>
                  <span className="swatch" style={{ background: p.color }} />
                  {p.name}
                  {order >= 0 && def.maxPlayers > 1 && <span className="order">{order + 1}</span>}
                </button>
              );
            })}
          </div>
          <div className="add-row">
            <input className="input" placeholder="New player" value={newName} maxLength={24} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void addPlayer()} />
            <button className="btn" onClick={() => void addPlayer()} disabled={!newName.trim()}>Add</button>
          </div>
          {def.maxPlayers === 1 ? (
            <p className="note">Solo: picking someone else switches to them. Their progress is picked up where they left off.</p>
          ) : (
            full && <p className="note">{def.name} takes at most {def.maxPlayers} players.</p>
          )}
        </section>

        <section className="card">
          {def.maxPlayers > 1 && ids.length > 0 && (
            <>
              <h2>Order</h2>
              <ol className="lineup">
                {ids.map((id, i) => (
                  <li key={id}>
                    <span className="swatch" style={{ background: byId.get(id)?.color }} />
                    <span className="name">{byId.get(id)?.name ?? "?"}</span>
                    <span className="player-options">
                      {def.playerOptions.map((o) => (
                        <select
                          key={o.key}
                          aria-label={`${o.label} for ${byId.get(id)?.name}`}
                          value={String(playerSettings[id]?.[o.key] ?? settings[o.key])}
                          onChange={(e) => {
                            const choice = o.choices.find((c) => String(c.value) === e.target.value);
                            if (choice) void send({ type: "lobby/playerOption", game: def.id, playerId: id, key: o.key, value: choice.value });
                          }}
                        >
                          {o.choices.map((c) => (
                            <option key={String(c.value)} value={String(c.value)}>
                              {o.label}: {c.label}
                            </option>
                          ))}
                        </select>
                      ))}
                    </span>
                    <button className="icon-btn" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">↑</button>
                    <button className="icon-btn" onClick={() => move(i, 1)} disabled={i === ids.length - 1} aria-label="Move down">↓</button>
                  </li>
                ))}
              </ol>
            </>
          )}

          {def.options.length > 0 && <h2>Settings</h2>}
          {def.options.map((o) => (
            <Choices key={o.key} option={o as Option<Record<string, unknown>>} value={settings[o.key]} onChange={(value) => void send({ type: "lobby/option", game: def.id, key: o.key, value })} />
          ))}

          <div className="start-bar">
            <button className="btn primary" disabled={tooFew || !!state.match} onClick={() => void send({ type: "match/start" })}>
              {def.persistent ? "Start practice" : "Start game"}
            </button>
            {tooFew && <span className="note">{def.minPlayers === 1 ? "Pick a player." : `Pick at least ${def.minPlayers} players.`}</span>}
          </div>
        </section>
      </div>
    </>
  );
}
