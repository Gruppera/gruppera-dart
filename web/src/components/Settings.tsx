import { useEffect, useState } from "react";
import { api } from "../api";
import { setPref, usePrefs, type Prefs } from "../prefs";
import { useStore } from "../store";

function Toggle({ label, on, onChange, disabled, sub }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean; sub?: boolean }) {
  return (
    <div className={`toggle-row${sub ? " sub" : ""}${disabled ? " disabled" : ""}`}>
      <span>{label}</span>
      <button className="switch" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />
    </div>
  );
}

export function Settings() {
  const { snapshot, send } = useStore();
  const prefs = usePrefs();
  const [url, setUrl] = useState(snapshot?.boardUrl ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const board = snapshot?.state.board;

  useEffect(() => setUrl(snapshot?.boardUrl ?? ""), [snapshot?.boardUrl]);

  const run = (p: Promise<unknown>, done: string) => p.then(() => setMessage(done), (e: Error) => setMessage(e.message));

  return (
    <>
      <h1 className="page-title">Settings</h1>
      <div className="settings-grid">
        <section className="card">
          <h2>Board</h2>
          <label className="field">
            <span>Autodarts board manager</span>
            <div className="add-row">
              <input className="input" placeholder="http://192.168.1.50:3180" value={url} onChange={(e) => setUrl(e.target.value)} />
              <button className="btn primary" onClick={() => run(api.setBoardUrl(url), "Saved")}>Save</button>
            </div>
          </label>
          <p className="note">
            Status: <b>{snapshot?.boardUrl ? (board?.snapshot ? board.snapshot.status : "Unreachable") : "Not set"}</b>
          </p>
          <Toggle label="Score darts from the board" on={!!board?.autoscore} onChange={(on) => void send({ type: "board/autoscore", on })} />
          <div className="button-row">
            {(["start", "stop", "reset", "calibrate"] as const).map((c) => (
              <button key={c} className="btn small" disabled={!snapshot?.boardUrl} onClick={() => run(api.boardCommand(c), `Board: ${c} sent`)}>
                {c}
              </button>
            ))}
          </div>
          {message && <p className="note">{message}</p>}
        </section>

        <section className="card">
          <h2>This device</h2>
          <Toggle label="Sound" on={prefs.sound} onChange={(on) => setPref("sound", on)} />
          {/* Kept as it was while sound is off, so turning sound back on restores it. */}
          <Toggle label="Comment each throw" sub disabled={!prefs.sound} on={prefs.commentary} onChange={(on) => setPref("commentary", on)} />
          <label className="field" style={{ marginTop: 16 }}>
            <span>Board during play</span>
            <div className="segmented">
              {(["off", "board", "heat"] as const).map((m) => (
                <button key={m} aria-pressed={prefs.board === m} onClick={() => setPref("board", m)}>
                  {m === "off" ? "Off" : m === "board" ? "Board" : "Heatmap"}
                </button>
              ))}
            </div>
          </label>
          <label className="field">
            <span>Theme</span>
            <div className="segmented">
              {(["system", "dark", "light"] as Prefs["theme"][]).map((t) => (
                <button key={t} aria-pressed={prefs.theme === t} onClick={() => setPref("theme", t)}>
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </label>
        </section>

        <section className="card">
          <h2>About</h2>
          <p className="fine">
            GrupperaDart is free software under the MIT licence: use it, copy it, change it.
          </p>
          <p className="fine">
            Commentator voice generated with ElevenLabs (<a href="https://elevenlabs.io" target="_blank" rel="noreferrer">elevenlabs.io</a>). The voice clips may be used and shared for non-commercial purposes only.
          </p>
        </section>
      </div>
    </>
  );
}
