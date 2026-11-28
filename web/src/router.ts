import { useSyncExternalStore } from "react";

export type Route = "home" | "setup" | "match" | "players" | "history" | "settings";
const ROUTES: Route[] = ["home", "setup", "match", "players", "history", "settings"];

function parse(): Route {
  const name = location.hash.replace(/^#\/?/, "");
  return (ROUTES as string[]).includes(name) ? (name as Route) : "home";
}

export function navigate(route: Route) {
  const hash = route === "home" ? "#/" : `#/${route}`;
  if (location.hash !== hash) location.hash = hash;
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      addEventListener("hashchange", l);
      return () => removeEventListener("hashchange", l);
    },
    parse,
  );
}
