import { useEffect, useMemo, useRef } from "react";
import { History } from "./components/History";
import { Home } from "./components/Home";
import { ClockIcon, GearIcon, PeopleIcon, PlayIcon } from "./components/icons";
import { Mark } from "./components/Logo";
import { MatchView } from "./components/MatchView";
import { Players } from "./components/Players";
import { Settings } from "./components/Settings";
import { Setup } from "./components/Setup";
import { usePrefs } from "./prefs";
import { navigate, useRoute, type Route } from "./router";
import { caller } from "./sound";
import { useStore } from "./store";

const NAV: Array<{ route: Route; label: string; Icon: typeof PlayIcon }> = [
  { route: "home", label: "Play", Icon: PlayIcon },
  { route: "players", label: "Players", Icon: PeopleIcon },
  { route: "history", label: "History", Icon: ClockIcon },
  { route: "settings", label: "Settings", Icon: GearIcon },
];

export function App() {
  const { snapshot, connected, error } = useStore();
  const route = useRoute();
  const prefs = usePrefs();
  const match = snapshot?.state.match ?? null;
  const players = useMemo(() => new Map((snapshot?.players ?? []).map((p) => [p.id, p])), [snapshot?.players]);

  useEffect(() => {
    if (prefs.theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = prefs.theme;
  }, [prefs.theme]);

  // Sound needs a tap before it may play; take the first one anywhere.
  useEffect(() => {
    const unlock = () => caller.unlock();
    addEventListener("pointerdown", unlock);
    return () => removeEventListener("pointerdown", unlock);
  }, []);

  // Keep the tablet's screen on while it's showing the app.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = () => {
      if (document.visibilityState === "visible" && "wakeLock" in navigator) {
        navigator.wakeLock.request("screen").then((l) => (lock = l), () => undefined);
      }
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);

  // Every screen follows a match as it starts, and leaves it when it's over.
  const matchId = match?.id ?? null;
  const lastMatch = useRef<string | null | undefined>(undefined);
  const loaded = snapshot !== null;
  useEffect(() => {
    // Nothing to compare with until the first snapshot: a match already
    // running then is one this screen joined, not one that just started.
    if (!loaded) return;
    if (lastMatch.current !== undefined && matchId && matchId !== lastMatch.current) navigate("match");
    if (!matchId && route === "match") navigate("home");
    lastMatch.current = matchId;
  }, [loaded, matchId, route]);

  if (!snapshot) {
    return (
      <div className="shell" style={{ display: "grid", placeItems: "center" }}>
        <Mark className="loading-mark" />
      </div>
    );
  }

  if (route === "match" && match) {
    return (
      <>
        <MatchView match={match} players={players} />
        {!connected && <div className="banner">Lost the server – reconnecting…</div>}
        {error && <div className="banner">{error}</div>}
      </>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <button className="brand" onClick={() => navigate("home")}>
          <Mark className="brand-mark" />
          <span>
            Gruppera<b>Dart</b>
          </span>
        </button>
        <nav className="nav">
          {NAV.map(({ route: r, label, Icon }) => (
            <button key={r} aria-current={route === r || (r === "home" && route === "setup") ? "page" : undefined} onClick={() => navigate(r)} aria-label={label}>
              <span className="icon-only"><Icon width={22} height={22} /></span>
              <span className="label">{label}</span>
            </button>
          ))}
        </nav>
      </header>
      <main className="page">
        <div className="page-inner">
          {route === "setup" ? <Setup /> : route === "players" ? <Players /> : route === "history" ? <History /> : route === "settings" ? <Settings /> : <Home />}
        </div>
      </main>
      {!connected && <div className="banner">Lost the server – reconnecting…</div>}
      {error && <div className="banner">{error}</div>}
    </div>
  );
}
