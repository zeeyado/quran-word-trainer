import { useEffect } from "react";

/** Keeps the screen on while `active`, where the browser can. A phone would otherwise dim during a long verse. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    const take = () => {
      navigator.wakeLock.request("screen").then(
        (l) => { if (over) l.release().catch(() => {}); else lock = l; },
        () => { /* refused, for example on low battery: nothing to do */ }
      );
    };
    take();
    // the browser drops the lock when the page is hidden
    const onVisible = () => { if (document.visibilityState === "visible") take(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", onVisible);
      lock?.release().catch(() => {});
    };
  }, [active]);
}
