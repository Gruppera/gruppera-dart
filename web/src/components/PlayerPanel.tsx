import type { PanelView } from "@core/games/types";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

const MARK = ["", "/", "✕", "Ⓧ"];

/**
 * How many log rows fit in the space the panel leaves for them. The newest
 * visits always show; the oldest drop off the top once there's no room.
 */
function useRowsThatFit(count: number) {
  const ref = useRef<HTMLDivElement>(null);
  // Everything until a row exists to measure.
  const [fit, setFit] = useState(Number.POSITIVE_INFINITY);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      // Unrounded heights: rows are fractional pixels tall, and rounding down lets one too many in.
      const row = el.querySelector<HTMLElement>(".log-row");
      const height = row?.getBoundingClientRect().height ?? 0;
      if (height > 0) setFit(Math.max(1, Math.floor((el.getBoundingClientRect().height + 0.5) / height)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // Rows change height when the webfonts arrive.
    void document.fonts.ready.then(measure);
    return () => observer.disconnect();
  }, [count]);
  return { ref, fit };
}

export function PlayerPanel({ name, color, view, active, done }: { name: string; color: string; view: PanelView; active: boolean; done: boolean }) {
  // Blank lines pad a log to a fixed length; filled ones are what's shown, newest kept.
  const filled = (view.log ?? []).filter((line) => line.value !== "" || (line.darts?.length ?? 0) > 0);
  const { ref: logRef, fit } = useRowsThatFit(filled.length);
  const shown = filled.slice(-fit);
  const first = (view.logSkipped ?? 0) + filled.length - shown.length + 1;
  return (
    <section className={`panel${active ? " active" : ""}${done ? " done" : ""}`} style={{ "--player": color } as CSSProperties}>
      {/* The badge sits beside everything above the log, so it can be as tall as all of it. */}
      <div className="panel-top">
        <div className="panel-main">
          <div className="panel-head">
            <span className="panel-name">{name}</span>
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
        </div>
        {view.badge && (
          <span className="badge">
            <span>{view.badge.label}</span>
            <b>{view.badge.value}</b>
          </span>
        )}
      </div>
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
        <div className="log" ref={logRef}>
          {shown.map((line, i) => (
            <div key={first + i} className="log-row">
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
