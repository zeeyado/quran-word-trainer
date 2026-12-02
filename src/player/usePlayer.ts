import { useEffect, useState, useSyncExternalStore } from "react";
import type { Timings } from "../data/types";
import { Player } from "./player";
import type { PlayerOptions, PlayerState } from "./player";

/**
 * One Player for the life of the page.
 * `startFor` says which step to show when new timings arrive (for example the place that was saved).
 */
export function usePlayer(
  timings: Timings | null,
  startFor: (t: Timings) => number,
  options: PlayerOptions
): { player: Player; state: PlayerState } {
  const [player] = useState(() => new Player());
  const state = useSyncExternalStore(player.subscribe, player.getState);

  useEffect(() => {
    player.load(timings, timings ? startFor(timings) : 0);
  }, [player, timings, startFor]);

  useEffect(() => {
    player.setOptions(options);
  }, [player, options]);

  useEffect(() => () => { player.destroy(); }, [player]);

  return { player, state };
}
