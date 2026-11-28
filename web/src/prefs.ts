import { useSyncExternalStore } from "react";

/**
 * Choices that belong to this device rather than the match: a phone can
 * hide the board while the tablet shows it, or stay quiet while the
 * tablet calls the darts.
 */
export interface Prefs {
  board: "off" | "board" | "heat";
  sound: boolean;
  /** Call out each dart as it lands. Only applies while `sound` is on, but is kept when sound goes off. */
  commentary: boolean;
  theme: "system" | "dark" | "light";
}

const KEY = "gruppera-dart:prefs";
const DEFAULTS: Prefs = { board: "board", sound: true, commentary: true, theme: "system" };

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>) };
  } catch {
    return DEFAULTS;
  }
}

let current = read();
const listeners = new Set<() => void>();

export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) {
  current = { ...current, [key]: value };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Private mode or blocked storage: the choice lasts for this visit only.
  }
  listeners.forEach((l) => l());
}

export function getPrefs(): Prefs {
  return current;
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
