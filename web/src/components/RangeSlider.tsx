/** Two thumbs on one track, for picking a span. Values are indexes into a list. */
export function RangeSlider({ count, from, to, onChange }: { count: number; from: number; to: number; onChange: (from: number, to: number) => void }) {
  const max = Math.max(0, count - 1);
  const pct = (v: number) => (max === 0 ? 0 : (v / max) * 100);
  return (
    <div className="range">
      <div className="track">
        <div className="fill" style={{ left: `${pct(from)}%`, right: `${100 - pct(to)}%` }} />
      </div>
      <input type="range" min={0} max={max} value={from} aria-label="From" onChange={(e) => onChange(Math.min(Number(e.target.value), to), to)} />
      <input type="range" min={0} max={max} value={to} aria-label="To" onChange={(e) => onChange(from, Math.max(Number(e.target.value), from))} />
    </div>
  );
}
