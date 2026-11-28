import { game } from "@core/games/registry";
import { useEffect, useState } from "react";
import { api } from "../api";
import { dateTime } from "../format";
import { toSegment, type MatchRecord } from "../types";
import { HeatmapViewer, type HeatTab } from "./HeatmapViewer";
import { HeatIcon } from "./icons";
import { Confirm } from "./Modal";

export function History() {
  const [records, setRecords] = useState<MatchRecord[] | null>(null);
  const [heat, setHeat] = useState<{ record: MatchRecord; tabs: HeatTab[] } | null>(null);
  const [deleting, setDeleting] = useState<MatchRecord | null>(null);

  useEffect(() => {
    api.history().then(setRecords, () => setRecords([]));
  }, []);

  async function showHeat(record: MatchRecord) {
    const tabs = await Promise.all(
      record.players.map(async (p) => ({ key: p.playerId, label: p.name, darts: (await api.throws(p.playerId, { match: record.id })).map((t) => ({ seg: toSegment(t) })) })),
    );
    setHeat({ record, tabs });
  }

  return (
    <>
      <h1 className="page-title">History</h1>
      {records === null && <p className="note">Loading…</p>}
      {records?.length === 0 && <p className="empty">No matches yet.</p>}
      <div className="list">
        {records?.map((r) => {
          const def = game(r.game);
          return (
            <div key={r.id} className="card row">
              <div className="grow">
                <h3>
                  {def.name} <span className="chip">{dateTime(r.endedAt)}</span> {!r.completed && <span className="chip">Unfinished</span>}
                </h3>
                <div className="history-players">
                  {r.players.map((p) => (
                    <span key={p.playerId} className={p.playerId === r.winnerId ? "won" : undefined}>
                      <span className="swatch" style={{ background: p.color }} />
                      {p.name}
                      {p.playerId === r.winnerId ? " ★" : ""} · {def.summaryLine(p.stats)}
                    </span>
                  ))}
                </div>
              </div>
              {def.heatmap && (
                <button className="btn small" onClick={() => void showHeat(r)}>
                  <HeatIcon width={18} /> Heatmap
                </button>
              )}
              <button className="btn ghost small" onClick={() => setDeleting(r)}>Delete</button>
            </div>
          );
        })}
      </div>
      {heat && <HeatmapViewer title={`${game(heat.record.game).name} · ${dateTime(heat.record.endedAt)}`} gameId={heat.record.game} settings={heat.record.settings} tabs={heat.tabs} onClose={() => setHeat(null)} />}
      {deleting && (
        <Confirm
          title="Delete match?"
          body="It's removed from history, stats and heatmaps. This can't be undone."
          confirm="Delete"
          danger
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const id = deleting.id;
            setDeleting(null);
            void api.deleteMatch(id).then(() => setRecords((list) => list?.filter((r) => r.id !== id) ?? null));
          }}
        />
      )}
    </>
  );
}
