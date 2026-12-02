// QCF per-page font loader.
//
// Every mushaf page has its own font; a word is one glyph in it (its `code`, in the Arabic
// Presentation Forms block, U+FC41 and up).
//   V4: tajweed colours as COLR version 0 layers with 6 CPAL palettes:
//       0 light, 1 dark, 2 sepia, 3 to 5 the same without colours.
//       The palettes carry no light/dark flags, so `font-palette: dark` does nothing; each family
//       needs its own @font-palette-values rule with a base-palette index.
//   V2: the same glyphs without colours, for tajweed off.
//   Firefox in dark mode gets an OT-SVG copy of V4 with the dark colours baked in. This was added
//   because Firefox did not draw the switched palette. Firefox 161 does (one word checked on
//   2026-12-02); the copy is kept because older versions were not checked.
// Mean file sizes over 31 sampled pages (2026-12-02): V4 78 kB, V2 157 kB, OT-SVG dark 308 kB.

const V4_CDN = "https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/woff2";
const V4_OTSVG_DARK_CDN = "https://verses.quran.foundation/fonts/quran/hafs/v4/ot-svg/dark/woff2";
const V2_CDN = "https://verses.quran.foundation/fonts/quran/hafs/v2/woff2";

export type FontVariant = "v4" | "v2";
export type ResolvedTheme = "light" | "dark";

const isFirefox = /Firefox/.test(navigator.userAgent);

const loadedFonts = new Set<string>();
const pendingLoads = new Map<string, Promise<void>>();
const injectedPalettes = new Set<string>();

// Components that show glyphs re-render when a font arrives.
let version = 0;
const listeners = new Set<() => void>();
export function subscribeFonts(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export function fontsVersion(): number {
  return version;
}

// One <style> in <head> collects the @font-palette-values rules.
let paletteStyleEl: HTMLStyleElement | null = null;
const paletteRules: string[] = [];

function injectPaletteValues(family: string): void {
  if (injectedPalettes.has(family)) return;
  injectedPalettes.add(family);
  paletteRules.push(
    `@font-palette-values --Light { font-family: "${family}"; base-palette: 0; }`,
    `@font-palette-values --Dark { font-family: "${family}"; base-palette: 1; }`
  );
  if (!paletteStyleEl) {
    paletteStyleEl = document.createElement("style");
    paletteStyleEl.id = "qcf-palettes";
    document.head.appendChild(paletteStyleEl);
  }
  paletteStyleEl.textContent = paletteRules.join("\n");
}

function fontKey(pageNumber: number, variant: FontVariant, theme: ResolvedTheme): string {
  return isFirefox && variant === "v4" && theme === "dark" ? `v4svg_P${pageNumber}` : `${variant}_P${pageNumber}`;
}

/** CSS font-family name for a page, variant and theme. */
export function qcfFontFamily(pageNumber: number, variant: FontVariant, theme?: ResolvedTheme): string {
  if (variant === "v2") return `QCF2_P${pageNumber}`;
  // Firefox dark: the OT-SVG copy has its own family name so both can be loaded
  if (isFirefox && theme === "dark") return `QCF4D_P${pageNumber}`;
  return `QCF4_P${pageNumber}`;
}

/** Where the font file of a page lives. */
export function qcfFontUrl(pageNumber: number, variant: FontVariant, theme: ResolvedTheme): string {
  const cdn = fontKey(pageNumber, variant, theme).startsWith("v4svg") ? V4_OTSVG_DARK_CDN : variant === "v4" ? V4_CDN : V2_CDN;
  return `${cdn}/p${pageNumber}.woff2`;
}

export function isQcfFontLoaded(pageNumber: number, variant: FontVariant, theme: ResolvedTheme): boolean {
  return loadedFonts.has(fontKey(pageNumber, variant, theme));
}

/** Load the font for a page. A failed load is forgotten, so asking again tries again. */
export function loadQcfFont(pageNumber: number, variant: FontVariant = "v4", theme: ResolvedTheme = "light"): Promise<void> {
  const key = fontKey(pageNumber, variant, theme);
  if (loadedFonts.has(key)) return Promise.resolve();
  const pending = pendingLoads.get(key);
  if (pending) return pending;

  const useOtSvg = key.startsWith("v4svg");
  const url = qcfFontUrl(pageNumber, variant, theme);
  const family = qcfFontFamily(pageNumber, variant, theme);

  const promise = (async () => {
    try {
      const font = new FontFace(family, `url(${url})`, { display: "swap" });
      document.fonts.add(await font.load());
      if (variant === "v4" && !useOtSvg) injectPaletteValues(family);
      loadedFonts.add(key);
      version++;
      for (const fn of listeners) fn();
    } finally {
      pendingLoads.delete(key);
    }
  })();
  pendingLoads.set(key, promise);
  return promise;
}

/** Load a font in the background and ignore the outcome. */
export function preloadQcfFont(pageNumber: number, variant: FontVariant = "v4", theme: ResolvedTheme = "light"): void {
  if (pageNumber >= 1 && pageNumber <= 604) loadQcfFont(pageNumber, variant, theme).catch(() => {});
}
