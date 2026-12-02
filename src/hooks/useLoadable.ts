import { useCallback, useEffect, useEffectEvent, useState } from "react";

export type Loadable<T> =
  | { status: "loading" }
  | { status: "ready"; data: T }
  | { status: "error"; message: string };

/**
 * Loads something identified by `key`, and loads again when `key` changes or `retry` is called.
 * While a new key loads, the old data is not shown: the caller sees "loading", never stale data.
 */
export function useLoadable<T>(key: string, load: (signal: AbortSignal) => Promise<T>): { value: Loadable<T>; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [slot, setSlot] = useState<{ id: string; value: Loadable<T> } | null>(null);
  const id = `${key}#${attempt}`;
  const run = useEffectEvent(load);

  useEffect(() => {
    const ctrl = new AbortController();
    run(ctrl.signal).then(
      (data) => { if (!ctrl.signal.aborted) setSlot({ id, value: { status: "ready", data } }); },
      (e: unknown) => {
        if (ctrl.signal.aborted) return;
        setSlot({ id, value: { status: "error", message: e instanceof Error ? e.message : "The data could not be loaded." } });
      }
    );
    return () => ctrl.abort();
  }, [id]);

  const value: Loadable<T> = slot && slot.id === id ? slot.value : { status: "loading" };
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { value, retry };
}
