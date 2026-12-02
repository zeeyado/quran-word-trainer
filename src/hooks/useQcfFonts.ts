import { useEffect, useSyncExternalStore } from "react";
import { fontsVersion, isQcfFontLoaded, loadQcfFont, preloadQcfFont, subscribeFonts } from "../utils/qcfFont";
import type { FontVariant, ResolvedTheme } from "../utils/qcfFont";

/**
 * Asks for the page fonts of the words on screen and says which pages are ready.
 * `nudge` should change whenever the words on screen change: a font that failed is asked for
 * again then, so a dropped connection heals without a reload.
 */
export function useQcfFonts(pages: readonly number[], variant: FontVariant, theme: ResolvedTheme, nudge: unknown): (page: number) => boolean {
  useSyncExternalStore(subscribeFonts, fontsVersion);
  const key = pages.join(",");

  useEffect(() => {
    const list = key ? key.split(",").map(Number) : [];
    for (const p of list) loadQcfFont(p, variant, theme).catch(() => { /* shown in the fallback font until a later try works */ });
    if (list.length) preloadQcfFont(Math.max(...list) + 1, variant, theme);
  }, [key, variant, theme, nudge]);

  return (page: number) => isQcfFontLoaded(page, variant, theme);
}
