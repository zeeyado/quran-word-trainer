import { useCallback, useEffect, useRef, useState } from "react";
import { isSaved, offlineSupported, removeAllSaved, removeSaved, saveSurah, savedCount } from "../offline";
import type { SurahFiles } from "../offline";

export type SavedState =
  | { status: "unsupported" }
  | { status: "checking" }
  | { status: "absent" }
  | { status: "saving"; share: number }
  | { status: "saved" }
  | { status: "failed"; message: string };

export interface Offline {
  state: SavedState;
  /** Surahs whose sound is saved on this device, over all reciters. */
  count: number;
  save: () => void;
  cancel: () => void;
  remove: () => void;
  removeAll: () => void;
}

/** Whether the surah now open is saved for use without a connection, and the actions on it. */
export function useOffline(files: SurahFiles | null): Offline {
  const key = files?.audioUrl ?? "";
  // what is known is kept per audio file, so a change of surah never shows the last surah's answer
  const [known, setKnown] = useState<{ key: string; state: SavedState } | null>(null);
  const [count, setCount] = useState(0);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!offlineSupported || !key) return;
    let over = false;
    isSaved(key).then((yes) => { if (!over) setKnown({ key, state: { status: yes ? "saved" : "absent" } }); });
    savedCount().then((n) => { if (!over) setCount(n); });
    return () => {
      over = true;
      ctrl.current?.abort();
    };
  }, [key]);

  const save = useCallback(() => {
    if (!files) return;
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    const k = files.audioUrl;
    setKnown({ key: k, state: { status: "saving", share: 0 } });
    saveSurah(files, (share) => { if (!c.signal.aborted) setKnown({ key: k, state: { status: "saving", share } }); }, c.signal).then(
      () => { setKnown({ key: k, state: { status: "saved" } }); savedCount().then(setCount); },
      (e: unknown) => {
        if (c.signal.aborted) return;
        setKnown({ key: k, state: { status: "failed", message: e instanceof Error ? e.message : "Saving failed." } });
      }
    );
  }, [files]);

  const cancel = useCallback(() => {
    ctrl.current?.abort();
    if (key) setKnown({ key, state: { status: "absent" } });
  }, [key]);

  const remove = useCallback(() => {
    if (!key) return;
    removeSaved(key).then(() => { setKnown({ key, state: { status: "absent" } }); savedCount().then(setCount); });
  }, [key]);

  const removeAll = useCallback(() => {
    removeAllSaved().then(() => { if (key) setKnown({ key, state: { status: "absent" } }); setCount(0); });
  }, [key]);

  const state: SavedState = !offlineSupported ? { status: "unsupported" } : known && known.key === key ? known.state : { status: "checking" };
  return { state, count, save, cancel, remove, removeAll };
}
