import type { Segment } from "@core/board";
import { game } from "@core/games/registry";
import type { GameId } from "@core/games/types";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { date } from "../format";
import { Dartboard } from "./Dartboard";
import { CloseIcon } from "./icons";
import { RangeSlider } from "./RangeSlider";

export interface HeatDart {
  seg: Segment;
  /** When it was thrown; darts with times get a slider to narrow the span. */
  at?: string;
}

export interface HeatTab {
  key: string;
  label: string;
  darts: HeatDart[];
}

/** The number every dart aimed at, when they all aimed at the same one (e.g. darts turned to face one target). */
function sharedAim(darts: Segment[]): number | null {
  const aim = darts[0]?.aim ?? null;
  return aim !== null && darts.every((d) => d.aim === aim) ? aim : null;
}

/**
 * A nearly full-screen board with where darts landed. Each game decides
 * which darts show and where (`heat`); a game with switchable variants gets
 * a switch for them, since each variant maps differently.
 */
export function HeatmapViewer(props: { title: string; gameId: GameId; tabs: HeatTab[]; initial?: string; settings?: Record<string, unknown>; onClose: () => void }) {
  const { title, gameId, tabs, initial, onClose } = props;
  const def = game(gameId);
  const [tabKey, setTabKey] = useState(initial ?? tabs[0]?.key);
  const tab = tabs.find((t) => t.key === tabKey) ?? tabs[0];
  const variant = def.liveOptions[0];
  const [variantValue, setVariantValue] = useState<unknown>(variant ? (props.settings ?? def.defaults)[variant.key] : undefined);

  const days = useMemo(() => [...new Set((tab?.darts ?? []).flatMap((d) => (d.at ? [date(d.at)] : [])))].sort(), [tab]);
  const [span, setSpan] = useState<[number, number] | null>(null);
  const [from, to] = span ?? [0, Math.max(0, days.length - 1)];

  const shown = useMemo(() => {
    const inSpan = (tab?.darts ?? []).filter((d) => !d.at || days.length < 2 || (date(d.at) >= days[from] && date(d.at) <= days[to]));
    const settings = variant ? { ...def.defaults, [variant.key]: variantValue } : def.defaults;
    return def.heat([inSpan.map((d) => d.seg)], settings);
  }, [tab, days, from, to, def, variant, variantValue]);

  return createPortal(
    <div className="heat-view" role="dialog" aria-modal="true" aria-label={title}>
      <header>
        <h2>{title}</h2>
        {tabs.length > 1 && (
          <div className="segmented">
            {tabs.map((t) => (
              <button
                key={t.key}
                aria-pressed={t.key === tab?.key}
                onClick={() => {
                  setTabKey(t.key);
                  setSpan(null);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
        {variant && (
          <div className="segmented">
            {variant.choices.map((c) => (
              <button key={String(c.value)} aria-pressed={c.value === variantValue} onClick={() => setVariantValue(c.value)}>
                {c.label}
              </button>
            ))}
          </div>
        )}
        <span className="note">{shown.length} darts</span>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
      </header>
      <div className="board-wrap">
        <Dartboard heat={shown} highlight={sharedAim(shown)} />
      </div>
      {days.length > 1 && (
        <footer>
          <RangeSlider count={days.length} from={from} to={to} onChange={(a, b) => setSpan([a, b])} />
          <div className="range-labels">
            <span>{days[from]}</span>
            <span>{from === 0 && to === days.length - 1 ? "All time" : `${to - from + 1} days`}</span>
            <span>{days[to]}</span>
          </div>
        </footer>
      )}
    </div>,
    document.body,
  );
}
