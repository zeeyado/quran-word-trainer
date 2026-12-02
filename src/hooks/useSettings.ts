import { useCallback, useEffect, useState } from "react";
import type { Mode } from "../player/player";

export type View = "word" | "context" | "verse";

export interface Settings {
  mode: Mode;
  view: View;
  speed: number;
  /** Read first: seconds a word is shown before its sound. */
  holdSeconds: number;
  yourTurn: boolean;
  /** Times the chosen ayahs are played. 0 means until stopped. */
  repeat: number;
  showVerseRef: boolean;
  showTransliteration: boolean;
  showTranslation: boolean;
  tajweed: boolean;
}

export const SPEED = { min: 0.25, max: 2, step: 0.25 };
export const HOLD = { min: 0.5, max: 8, step: 0.5 };
export const REPEATS = [1, 2, 3, 5, 10, 0];

const KEY = "qwt-settings";
const DEFAULTS: Settings = {
  mode: "listen",
  // In Listen a word is on screen only while it is said (about a second), so a slow reader needs to see
  // the words before their turn: the whole verse is the view to start with.
  view: "verse",
  speed: 1,
  holdSeconds: 2,
  yourTurn: false,
  repeat: 1,
  showVerseRef: true,
  showTransliteration: false,
  showTranslation: false,
  tajweed: true,
};

function read(): Settings {
  const s: Settings = { ...DEFAULTS };
  try {
    // before settings were kept together, only the tajweed switch was remembered
    if (localStorage.getItem("qwt-tajweed") === "false") s.tajweed = false;
    const raw = localStorage.getItem(KEY);
    if (!raw) return s;
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (o.mode === "listen" || o.mode === "readFirst" || o.mode === "step") s.mode = o.mode;
    if (o.view === "word" || o.view === "context" || o.view === "verse") s.view = o.view;
    if (typeof o.speed === "number" && o.speed >= SPEED.min && o.speed <= SPEED.max) s.speed = o.speed;
    if (typeof o.holdSeconds === "number" && o.holdSeconds >= HOLD.min && o.holdSeconds <= HOLD.max) s.holdSeconds = o.holdSeconds;
    if (typeof o.repeat === "number" && REPEATS.includes(o.repeat)) s.repeat = o.repeat;
    for (const k of ["yourTurn", "showVerseRef", "showTransliteration", "showTranslation", "tajweed"] as const) {
      if (typeof o[k] === "boolean") s[k] = o[k];
    }
  } catch { /* storage refused or unreadable: defaults */ }
  return s;
}

/** All settings in one place, remembered between visits. */
export function useSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [settings, setSettings] = useState<Settings>(read);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* not remembered, still works */ }
  }, [settings]);

  const update = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);
  return [settings, update];
}
