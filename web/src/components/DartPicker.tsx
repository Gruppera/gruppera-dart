import { makeSegment, MISS, type Segment } from "@core/board";
import { useState } from "react";
import { Overlay } from "./Modal";

/** Enter or correct a dart by hand: pick single/double/treble, then the number. */
export function DartPicker({ title, onPick, onClose }: { title: string; onPick: (seg: Segment) => void; onClose: () => void }) {
  const [mult, setMult] = useState<1 | 2 | 3>(1);
  const pick = (seg: Segment) => {
    onPick(seg);
    onClose();
  };
  return (
    <Overlay onClose={onClose}>
      <div className="modal card picker" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        <div className="mults">
          {([1, 2, 3] as const).map((m) => (
            <button key={m} aria-pressed={mult === m} onClick={() => setMult(m)}>
              {m === 1 ? "Single" : m === 2 ? "Double" : "Treble"}
            </button>
          ))}
        </div>
        <div className="numbers">
          {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
            <button key={n} onClick={() => pick(makeSegment(n, mult))}>
              {mult === 2 ? "D" : mult === 3 ? "T" : ""}
              {n}
            </button>
          ))}
        </div>
        <div className="specials">
          <button onClick={() => pick(makeSegment(25, 1))}>25</button>
          <button onClick={() => pick(makeSegment(25, 2))}>Bull</button>
          <button onClick={() => pick({ ...MISS })}>Miss</button>
        </div>
        <div className="buttons">
          <button className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Overlay>
  );
}
