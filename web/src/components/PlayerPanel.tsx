import type { PanelView } from "@core/games/types";
import type { CSSProperties } from "react";

const MARK = ["", "/", "✕", "Ⓧ"];

export function PlayerPanel({ name, color, view, active, done }: { name: string; color: string; view: PanelView; active: boolean; done: boolean }) {
  const first = (view.logSkipped ?? 0) + 1;
  return (
    <section className={`panel${active ? " active" : ""}${done ? " done" : ""}`} style={{ "--player": color } as CSSProperties}>
      <div className="panel-head">
        <span className="panel-name">{name}</span>
        {view.badge && (
          <span className="badge">
            <span>{view.badge.label}</span>
            <b>{view.badge.value}</b>
          </span>
        )}
      </div>
      {view.headline !== undefined && (
        // The length sets the size, so a long figure in a narrow panel shrinks to fit instead of overflowing.
        <div className="panel-headline" style={{ "--chars": Math.max(2, view.headline.length) } as CSSProperties}>
          {view.headline}
        </div>
      )}
      {view.caption && <div className="panel-caption">{view.caption}</div>}
      {view.figures && (
        <div className="figures">
          {view.figures.map((f) => (
            <div key={f.label}>
              <span>{f.label}</span>
              <b>{f.value}</b>
            </div>
          ))}
        </div>
      )}
      {view.marks && (
        <div className="marks">
          {view.marks.map((m) => (
            <div key={m.label}>
              <span>{m.label}</span>
              <b>{MARK[Math.min(3, m.count)] || "·"}</b>
            </div>
          ))}
        </div>
      )}
      {view.log && (
        <div className="log">
          {view.log.map((line, i) => (
            <div key={i} className={`log-row${line.value === "" && !line.darts?.length ? " blank" : ""}`}>
              <span className="idx">{line.label ?? first + i}</span>
              {line.darts ? (
                <span className="darts">
                  {[0, 1, 2].map((d) => (
                    <span key={d}>{line.darts?.[d] ?? ""}</span>
                  ))}
                </span>
              ) : (
                <span className="note">{line.note ?? ""}</span>
              )}
              <span className="val">{line.value}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
