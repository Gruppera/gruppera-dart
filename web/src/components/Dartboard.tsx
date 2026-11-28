import { NUMBER_ORDER, positionOf, RING_MM, segmentAt, type Point, type Segment } from "@core/board";
import { memo, useId, useRef, type PointerEvent } from "react";

const R = Object.fromEntries(Object.entries(RING_MM).map(([k, v]) => [k, v / RING_MM.doubleOut])) as Record<keyof typeof RING_MM, number>;
const NUMBER_RING = 1.13;
const VIEW = 1.3;

/** SVG point for a bearing (degrees clockwise from the top) and a radius. SVG's y runs down. */
function polar(deg: number, r: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [r * Math.sin(rad), -r * Math.cos(rad)];
}

function wedge(r1: number, r2: number, from: number, to: number): string {
  const [x1, y1] = polar(from, r2);
  const [x2, y2] = polar(to, r2);
  const [x3, y3] = polar(to, r1);
  const [x4, y4] = polar(from, r1);
  return `M${x1} ${y1}A${r2} ${r2} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r1} ${r1} 0 0 0 ${x4} ${y4}Z`;
}

const Face = memo(function Face() {
  return (
    <g>
      <circle r={NUMBER_RING + 0.13} fill="var(--board-wire)" />
      {NUMBER_ORDER.map((n, i) => {
        const from = i * 18 - 9;
        const to = from + 18;
        const dark = i % 2 === 0;
        const single = dark ? "var(--board-dark)" : "var(--board-light)";
        const ring = dark ? "var(--board-a)" : "var(--board-b)";
        const [tx, ty] = polar(i * 18, NUMBER_RING);
        return (
          <g key={n}>
            <path d={wedge(R.outerBull, R.trebleIn, from, to)} fill={single} />
            <path d={wedge(R.trebleIn, R.trebleOut, from, to)} fill={ring} />
            <path d={wedge(R.trebleOut, R.doubleIn, from, to)} fill={single} />
            <path d={wedge(R.doubleIn, R.doubleOut, from, to)} fill={ring} />
            <text x={tx} y={ty} className="board-number" textAnchor="middle" dominantBaseline="central">
              {n}
            </text>
          </g>
        );
      })}
      <circle r={R.outerBull} fill="var(--board-b)" />
      <circle r={R.bull} fill="var(--board-a)" />
      <g fill="none" stroke="var(--board-wire)" strokeWidth={0.006}>
        {[R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut].map((r) => (
          <circle key={r} r={r} />
        ))}
      </g>
    </g>
  );
});

export interface BoardProps {
  /** Number to draw attention to, e.g. the current target. */
  highlight?: number | null;
  /** Darts drawn as a heatmap. */
  heat?: Segment[];
  /** Darts of the visit in progress, marked and numbered. */
  darts?: Segment[];
  /** Tapping the board places a dart there. */
  onTap?: (seg: Segment) => void;
  className?: string;
}

export function Dartboard({ highlight, heat, darts, onTap, className }: BoardProps) {
  const ref = useRef<SVGSVGElement>(null);
  const blur = useId();

  function tap(e: PointerEvent<SVGSVGElement>) {
    if (!onTap || !ref.current) return;
    const matrix = ref.current.getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    // Board coordinates have y up.
    const at: Point = { x: p.x, y: -p.y };
    onTap(segmentAt(at));
  }

  const highlightIndex = highlight != null ? NUMBER_ORDER.indexOf(highlight as (typeof NUMBER_ORDER)[number]) : -1;
  const heatPoints = (heat ?? []).map(positionOf).filter((p): p is Point => p !== null);

  return (
    <svg
      ref={ref}
      className={className}
      viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`}
      onPointerUp={tap}
      style={{ cursor: onTap ? "crosshair" : undefined, touchAction: "manipulation" }}
      role="img"
      aria-label="Dartboard"
    >
      <defs>
        <filter id={blur} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={0.035} />
        </filter>
      </defs>
      <Face />
      {highlightIndex >= 0 && (
        <g pointerEvents="none">
          <path d={wedge(R.outerBull, R.doubleOut, highlightIndex * 18 - 9, highlightIndex * 18 + 9)} fill="var(--lime)" fillOpacity={0.28} stroke="var(--lime)" strokeWidth={0.014} />
          <circle cx={polar(highlightIndex * 18, NUMBER_RING)[0]} cy={polar(highlightIndex * 18, NUMBER_RING)[1]} r={0.1} fill="var(--lime)" />
          <text x={polar(highlightIndex * 18, NUMBER_RING)[0]} y={polar(highlightIndex * 18, NUMBER_RING)[1]} className="board-number on-lime" textAnchor="middle" dominantBaseline="central">
            {highlight}
          </text>
        </g>
      )}
      {highlight === 25 && <circle r={R.outerBull + 0.02} fill="none" stroke="var(--lime)" strokeWidth={0.02} pointerEvents="none" />}
      {heatPoints.length > 0 && (
        <g pointerEvents="none">
          <g filter={`url(#${blur})`} style={{ mixBlendMode: "screen" }}>
            {heatPoints.map((p, i) => (
              <circle key={i} cx={p.x} cy={-p.y} r={0.055} fill="#ff7a1a" fillOpacity={Math.max(0.12, Math.min(0.5, 6 / heatPoints.length))} />
            ))}
          </g>
          {heatPoints.map((p, i) => (
            <circle key={i} cx={p.x} cy={-p.y} r={0.012} fill="#ffe15a" stroke="#1b1d1f" strokeWidth={0.004} />
          ))}
        </g>
      )}
      {(darts ?? []).map((d, i) => {
        const p = positionOf(d);
        if (!p) return null;
        return (
          <g key={i} pointerEvents="none" transform={`translate(${p.x} ${-p.y})`}>
            <circle r={0.045} fill="var(--lime)" stroke="#0e0f10" strokeWidth={0.01} />
            <text className="board-dart" textAnchor="middle" dominantBaseline="central">
              {i + 1}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
