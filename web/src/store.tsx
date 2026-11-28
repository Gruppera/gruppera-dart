import type { ClientAction } from "@core/match";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, subscribe } from "./api";
import { caller } from "./sound";
import type { AppSnapshot } from "./types";

interface Store {
  snapshot: AppSnapshot | null;
  connected: boolean;
  send: (action: ClientAction) => Promise<void>;
  error: string | null;
}

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null);
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Cues are played here, per message, rather than from a render: React
    // may merge messages that arrive together into one render, and the cues
    // of all but the last would be lost (a win is followed at once by the
    // match being marked as recorded).
    let lastCue: number | null = null;
    return subscribe((next) => {
      const { cueSeq, cues } = next.state;
      // Nothing on connect, and start over if the server's count went back (its data was reset).
      if (lastCue !== null && cueSeq > lastCue) caller.play(cues);
      lastCue = cueSeq;
      setSnapshot(next);
    }, setConnected);
  }, []);

  const send = useCallback((action: ClientAction) => {
    return api.send(action).then(
      () => undefined,
      (e: Error) => {
        setError(e.message);
        setTimeout(() => setError(null), 4000);
      },
    );
  }, []);

  return <StoreContext.Provider value={{ snapshot, connected, send, error }}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore outside StoreProvider");
  return store;
}
