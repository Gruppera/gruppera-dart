import { dartLabel, type Segment } from "@core/board";
import { bullDistanceMm, finalOrder, lastDart, nextThrower, standings, type BullOff } from "@core/bulloff";
import { decimal } from "@core/format";
import type { GameDefinition } from "@core/games/types";
import { currentPlayer, definition, liveRuns, replayVisit, throwsOf, type Match } from "@core/match";
import { useState, type CSSProperties } from "react";
import { api } from "../api";
import { setPref, usePrefs } from "../prefs";
import { navigate } from "../router";
import { useStore } from "../store";
import type { Player } from "../types";
import { Dartboard } from "./Dartboard";
import { DartPicker } from "./DartPicker";
import { HeatmapViewer } from "./HeatmapViewer";
import { CloseIcon, HeatIcon, MuteIcon, NextIcon, ResetIcon, SoundIcon, UndoIcon } from "./icons";
import { Confirm, Overlay } from "./Modal";
import { PlayerPanel } from "./PlayerPanel";

function columns(players: number, boardShown: boolean): number {
  if (players <= 2) return players;
  if (!boardShown) return players <= 4 ? players : Math.ceil(players / 2);
  return players <= 4 ? 2 : players <= 6 ? 3 : 4;
}

export function MatchView({ match, players }: { match: Match; players: Map<string, Player> }) {
  const { send, snapshot } = useStore();
  const prefs = usePrefs();
  const def = definition(match);
  const runs = liveRuns(match);
  const bullOff = match.bullOff ?? null;
  const bullThrower = bullOff ? nextThrower(bullOff) : null;
  const thrower = currentPlayer(match);
  const settings = match.playerSettings[thrower];
  const visit = replayVisit(match);
  const solo = def.maxPlayers === 1;
  const mode = def.alwaysHeat ? "heat" : prefs.board;
  const boardShown = mode !== "off";

  const [picking, setPicking] = useState<{ index: number | null } | null>(null);
  const [confirm, setConfirm] = useState<"exit" | "reset" | null>(null);

  const name = (id: string) => players.get(id)?.name ?? "Player";
  const color = (id: string) => players.get(id)?.color ?? "#818285";
  const heat = mode === "heat" ? def.heat(throwsOf(runs[thrower].visits), settings) : undefined;
  const total = def.visitTotal(match.darts, match.visitStart, settings, match.ctx);
  const canThrow = bullOff ? bullThrower !== null : !match.ended && !match.visitOver;
  const hasDarts = match.players.some((p) => match.runs[p].visits.length > 0) || match.darts.length > 0;
  const board = snapshot?.state.board;

  const [resetting, setResetting] = useState(false);
  function resetBoard() {
    setResetting(true);
    api
      .boardCommand("reset")
      .catch(() => undefined)
      .finally(() => setResetting(false));
  }

  function exit() {
    send({ type: "match/exit" });
    navigate(def.persistent ? "setup" : "home");
  }

  // Above the board when it shows, otherwise on its own row above the players.
  // Solo, it always sits on top of the one player's panel, at its width.
  const visitAbovePlayers = !boardShown || solo;
  const visitBar = bullOff ? (
    <BullOffBar
      bullOff={bullOff}
      name={name}
      color={color}
      onEnter={() => setPicking({ index: null })}
      onUndo={() => send({ type: "match/undo" })}
      onStart={() => send({ type: "match/next" })}
    />
  ) : (
    <div className="visit card">
      <div className="slots">
        {[0, 1, 2].map((i) => {
          const dart = match.darts[i];
          if (dart) {
            return (
              <button key={i} className={`slot filled${visit.throws[i]?.hit ? " counted" : ""}`} onClick={() => !match.ended && setPicking({ index: i })} aria-label={`Change dart ${i + 1}`}>
                {dartLabel(dart)}
              </button>
            );
          }
          const next = i === match.darts.length && canThrow;
          return (
            <button key={i} className={`slot${next ? " next" : ""}`} disabled={!next} onClick={() => setPicking({ index: null })} aria-label="Enter a dart by hand">
              {next ? "+" : ""}
            </button>
          );
        })}
      </div>
      {total !== null || visit.bust ? (
        <div className={`visit-total${visit.bust ? " bust" : ""}${match.darts.length === 0 ? " idle" : ""}`}>
          <b className="num">{visit.bust ? "BUST" : def.formatTotal(total ?? 0)}</b>
        </div>
      ) : null}
      <div className="actions">
        <button className="btn" onClick={() => send({ type: "match/undo" })} disabled={match.darts.length === 0 && match.past.length === 0}>
          <UndoIcon width={20} /> Undo
        </button>
        <button className={`btn${match.visitOver ? " primary" : ""}`} onClick={() => send({ type: "match/next" })} disabled={match.ended || match.darts.length === 0}>
          {solo ? "Done" : "Next"} <NextIcon width={20} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="match">
      <div className="match-bar">
        <span className="title">{def.name}</span>
        <span className="chips">
          {def.chips(match.settings).map((c) => (
            <span key={c} className="chip">{c}</span>
          ))}
        </span>
        {def.liveOptions.map((o) => (
          <div key={o.key} className="segmented" role="group" aria-label={o.label}>
            {o.choices.map((c) => (
              <button key={String(c.value)} aria-pressed={settings[o.key] === c.value} onClick={() => send({ type: "match/liveOption", key: o.key, value: c.value })}>
                {c.label}
              </button>
            ))}
          </div>
        ))}
        <span className="spacer" />
        {board?.autoscore && snapshot?.boardUrl && (
          <>
            <BoardDot status={board.snapshot?.status ?? null} />
            <button className="btn small ghost" onClick={resetBoard} disabled={resetting} title="Clears what the board thinks is in it, e.g. when it's stuck waiting for darts to come out">
              {resetting ? "Resetting…" : "Reset board"}
            </button>
          </>
        )}
        {!def.alwaysHeat && (
          <div className="segmented" role="group" aria-label="Board">
            {(["off", "board", "heat"] as const).map((m) => (
              <button key={m} aria-pressed={prefs.board === m} onClick={() => setPref("board", m)}>
                {m === "off" ? "Off" : m === "board" ? "Board" : "Heatmap"}
              </button>
            ))}
          </div>
        )}
        <button className="icon-btn" onClick={() => setPref("sound", !prefs.sound)} aria-label={prefs.sound ? "Mute" : "Unmute"}>
          {prefs.sound ? <SoundIcon /> : <MuteIcon />}
        </button>
        {def.persistent && (
          <button className="icon-btn" onClick={() => setConfirm("reset")} aria-label="Reset progress">
            <ResetIcon />
          </button>
        )}
        <button className="icon-btn" onClick={() => (def.persistent || !hasDarts ? exit() : setConfirm("exit"))} aria-label="Leave match">
          <CloseIcon />
        </button>
      </div>

      <div className={`match-body${boardShown ? "" : " no-board"}${solo ? " solo" : ""}`}>
        <div className="match-main">
          {visitAbovePlayers && visitBar}
          <div className="panels" style={{ "--cols": columns(match.players.length, boardShown) } as CSSProperties}>
            {match.players.map((id) => (
              <PlayerPanel key={id} name={name(id)} color={color(id)} view={def.panel(runs[id], match.playerSettings[id])} active={!match.ended && id === (bullOff ? bullThrower : thrower)} done={runs[id].done} />
            ))}
          </div>
        </div>

        {boardShown && (
          <div className="board-col">
            {!visitAbovePlayers && visitBar}
            <Dartboard
              highlight={bullOff ? 25 : match.ended ? null : def.target(match.visitStart)}
              heat={bullOff ? undefined : heat}
              darts={bullOff ? bullOff.round.darts : match.darts}
              onTap={canThrow ? (seg: Segment) => send({ type: "match/dart", seg }) : undefined}
            />
          </div>
        )}
      </div>

      {picking && (
        <DartPicker
          title={picking.index === null ? "Enter dart" : `Change dart ${picking.index + 1}`}
          onPick={(seg) => send(picking.index === null ? { type: "match/dart", seg } : { type: "match/edit", index: picking.index, seg })}
          onClose={() => setPicking(null)}
        />
      )}

      {confirm === "exit" && (
        <Confirm
          title="Leave match?"
          body="It's saved to history as unfinished."
          confirm="Leave"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            exit();
          }}
        />
      )}
      {confirm === "reset" && (
        <Confirm
          title={`Reset ${def.name}?`}
          body={`Every visit ${match.players.map(name).join(", ")} has thrown here is removed, with its stats and heatmap. This can't be undone.`}
          confirm="Reset"
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            send({ type: "match/reset" });
          }}
        />
      )}

      {match.ended && <WinnerScreen match={match} def={def} name={name} color={color} onExit={exit} />}
    </div>
  );
}

/** Everyone throws one dart at the bull; the closest starts, and ties throw again. */
function BullOffBar({ bullOff, name, color, onEnter, onUndo, onStart }: {
  bullOff: BullOff;
  name: (id: string) => string;
  color: (id: string) => string;
  onEnter: () => void;
  onUndo: () => void;
  onStart: () => void;
}) {
  const next = nextThrower(bullOff);
  const settled = finalOrder(bullOff) !== null;
  // A tie is being thrown off once the first round is full, or a later round has begun.
  const tieBreak = next !== null && (bullOff.past.length > 0 || bullOff.round.darts.length === bullOff.round.throwers.length);
  const anyThrown = bullOff.round.darts.length > 0 || bullOff.past.length > 0;
  return (
    <div className="bulloff card">
      <div className="bulloff-head">
        <strong>Throw for bull</strong>
        <span className="note">
          {next
            ? `${name(next)} to throw${tieBreak ? ", tie-break" : ""}`
            : "Closest starts. Pull the darts out or press Start."}
        </span>
      </div>
      <ol className="bulloff-list">
        {standings(bullOff).map(({ id, place, tied }) => {
          const dart = place === null ? null : lastDart(bullOff, id);
          const mm = dart ? bullDistanceMm(dart) : null;
          return (
            <li key={id} className={id === next ? "next" : undefined}>
              <span className="place num">{place ?? ""}</span>
              <span className="swatch" style={{ background: color(id) }} />
              <span className="name">{name(id)}</span>
              {tied && place !== null && <span className="chip">Tie</span>}
              <span className="dart num">{dart ? dartLabel(dart) : ""}</span>
              <span className="distance num">{dart ? (mm === null ? "–" : `${decimal(mm / 10)} cm`) : ""}</span>
            </li>
          );
        })}
      </ol>
      <div className="actions">
        <button className="btn" onClick={onUndo} disabled={!anyThrown}>
          <UndoIcon width={20} /> Undo
        </button>
        {next ? (
          <button className="btn" onClick={onEnter}>Enter dart</button>
        ) : (
          <button className={`btn${settled ? " primary" : ""}`} onClick={onStart} disabled={!settled}>
            Start <NextIcon width={20} />
          </button>
        )}
      </div>
    </div>
  );
}

function BoardDot({ status }: { status: string | null }) {
  const tone = status === null ? "bad" : status === "Throw" || status === "Running" ? "ok" : status.startsWith("Takeout") ? "warn" : "bad";
  return <span className={`status-dot ${tone}`} title={status ? `Board: ${status}` : "Board unreachable"} />;
}

function WinnerScreen({ match, def, name, color, onExit }: { match: Match; def: GameDefinition; name: (id: string) => string; color: (id: string) => string; onExit: () => void }) {
  const { send } = useStore();
  const [heatFor, setHeatFor] = useState<string | null>(null);

  return (
    <Overlay>
      <div className="winner card" role="dialog" aria-modal="true" aria-label="Match over">
        <div className="kicker">{def.name} · game over</div>
        <h2 style={{ color: match.winner ? color(match.winner) : undefined }}>{match.winner ? `${name(match.winner)} wins` : "It's a draw"}</h2>
        <ul className="results" style={{ listStyle: "none", padding: 0 }}>
          {match.players.map((id) => (
            <li key={id}>
              <span className="swatch" style={{ background: color(id) }} />
              <span className="name">{name(id)}</span>
              <span className="line">{def.summaryLine(def.stats(match.runs[id], match.playerSettings[id]))}</span>
              {def.heatmap && (
                <button className="btn small" onClick={() => setHeatFor(id)}>
                  <HeatIcon width={18} /> Heatmap
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="button-row" style={{ justifyContent: "center" }}>
          <button className="btn ghost" onClick={() => send({ type: "match/undo" })}>
            <UndoIcon width={20} /> Undo last dart
          </button>
          <button
            className="btn"
            onClick={() => void send({ type: "match/exit" }).then(() => send({ type: "match/start" }))}
          >
            Rematch
          </button>
          <button className="btn primary" onClick={onExit}>
            Back to menu
          </button>
        </div>
      </div>
      {heatFor && (
        <HeatmapViewer
          title={`${def.name} heatmap`}
          gameId={match.game}
          settings={match.playerSettings[heatFor]}
          initial={heatFor}
          tabs={match.players.map((id) => ({ key: id, label: name(id), darts: match.runs[id].visits.flat().map((t) => ({ seg: t.seg })) }))}
          onClose={() => setHeatFor(null)}
        />
      )}
    </Overlay>
  );
}
