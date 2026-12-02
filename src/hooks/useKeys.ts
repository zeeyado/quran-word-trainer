import { useEffect, useEffectEvent } from "react";

export interface KeyActions {
  toggle: () => void;
  next: () => void;
  prev: () => void;
  hear: () => void;
  focus: () => void;
  escape: () => void;
}

/**
 * Keyboard control: Space play or pause, Right next word, Left previous word,
 * R or Enter hear the word, F focus mode, Escape close.
 * Keys are left alone while a form control has the focus, so its own keys keep working.
 */
export function useKeys(actions: KeyActions): void {
  const act = useEffectEvent((name: keyof KeyActions) => actions[name]());

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") { act("escape"); return; }
      const el = e.target instanceof HTMLElement ? e.target : null;
      const tag = el?.tagName ?? "";
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const onButton = tag === "BUTTON" || tag === "A";
      if (el?.closest("dialog")) return;
      switch (e.key) {
        case " ": if (!onButton) { e.preventDefault(); act("toggle"); } break;
        case "Enter": if (!onButton) { e.preventDefault(); act("hear"); } break;
        case "r": case "R": act("hear"); break;
        case "ArrowRight": e.preventDefault(); act("next"); break;
        case "ArrowLeft": e.preventDefault(); act("prev"); break;
        case "f": case "F": act("focus"); break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
