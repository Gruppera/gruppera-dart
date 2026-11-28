import { GAMES, game } from "@core/games/registry";
import { settingsFor } from "@core/match";
import { navigate } from "../router";
import { useStore } from "../store";
import { Mark } from "./Logo";

export function Home() {
  const { snapshot, send } = useStore();
  if (!snapshot) return null;
  const { state, players } = snapshot;
  const match = state.match;
  const names = (ids: string[]) => ids.map((id) => players.find((p) => p.id === id)?.name ?? "?").join(", ");

  return (
    <>
      <div className="hero">
        <Mark />
        <div>
          <h1>
            Gruppera<b>Dart</b>
          </h1>
          <p>Pick a game. Darts score from the board, or tap them in.</p>
        </div>
      </div>

      {match && (
        <div className="resume card">
          <div>
            <strong>{game(match.game).name} in progress</strong>
            <span className="note">{names(match.players)}</span>
          </div>
          <button className="btn primary" onClick={() => navigate("match")}>
            Back to match
          </button>
        </div>
      )}

      <div className="games">
        {GAMES.map((g) => (
          <button
            key={g.id}
            className="game-card card"
            onClick={() => {
              void send({ type: "lobby/game", game: g.id });
              navigate("setup");
            }}
          >
            <span className="glyph">{g.icon}</span>
            <h2>{g.name}</h2>
            <p>{g.tagline}</p>
            <span className="chips">
              {g.chips(settingsFor(state, g.id)).map((c) => (
                <span key={c} className="chip">{c}</span>
              ))}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
