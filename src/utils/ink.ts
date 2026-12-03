// How far the ink of a word reaches sideways beyond its own box.
//
// A glyph of the page fonts has a box (its width in the line) and ink that may leave it: the tail of a letter
// drawn under the next word, a mark over the one before. In a line that is how the script is written. A word
// shown alone looks off its place, and on a narrow screen its ink is cut: in 1:1 the third word reaches 1.6
// times the font size past the left edge of its box.
//
// The fonts' own figures for the ink cannot be used as they are. A few glyphs carry dust, outlines too thin to
// see, far from the letters: at 11:110 word 14 a dash 0.002 of the font size thick lies 1.6 to the right, and
// at 17:69 word 14 a speck 0.006 thick lies 4.8 to the right. And one browser engine reports less ink than it
// draws for a word with a pause mark. So the word is drawn on a canvas and looked at. The canvas reaches twice
// the font size past each edge of the box (no word's ink goes further than 1.8), and a column counts as ink
// when it holds at least a fiftieth of the font size of it: the dust is drawn one pixel thick, about a
// hundredth, and what else is thinner is the last tip of a tapering stroke.
//
// Checked against the outlines in the font files for all 77,429 words, in three browser engines and both
// drawings (2026-12-03): the two agree to within 0.05 of the font size for 99.9% of the word sides, half of
// them to within 0.004. Where they differ by more than 0.1 (ten sides at most per engine and drawing), a pause
// mark is drawn further left than its box says, or the thin end of a stroke is not counted.

/**
 * Where the ink ends against the box, as shares of the font size: how far the ink goes past the left edge of
 * the box and past the right edge. Negative when the ink ends inside the box.
 */
export interface SideInk { left: number; right: number }

const NONE: SideInk = { left: 0, right: 0 };
/** Font size the word is drawn at to be looked at, px. */
const SIZE = 96;
/** Least ink in a column for it to count, px of height: a fiftieth of the font size. */
const LEAST = SIZE / 50;
/** How far the canvas reaches past the box: to each side, above the baseline and below it, in font sizes. */
const SIDE = 2, ABOVE = 1.8, BELOW = 1.2;

/**
 * First and last column that hold ink, or null when none does.
 * `columns[i]` is the ink in column i, as px of height (full cover of one pixel is 1).
 */
export function inkSpan(columns: ArrayLike<number>, least: number): [first: number, last: number] | null {
  let first = 0, last = columns.length - 1;
  while (first <= last && columns[first] < least) first++;
  while (last >= first && columns[last] < least) last--;
  return first <= last ? [first, last] : null;
}

const known = new Map<string, SideInk>();
let canvas: HTMLCanvasElement | null = null;

/**
 * The side ink of `text` set in the font `family` (a CSS font-family value). The font must be loaded.
 * Measured once per text and font. A browser that will not let a page read a canvas gets zeros: the word
 * is then placed by its box, as text usually is.
 */
export function sideInk(family: string, text: string): SideInk {
  const key = `${family}\n${text}`;
  const hit = known.get(key);
  if (hit) return hit;
  let out = NONE;
  try {
    canvas ??= document.createElement("canvas");
    let c = canvas.getContext("2d", { willReadFrequently: true });
    const font = `${SIZE}px ${family}`;
    if (c) {
      c.font = font;
      const width = c.measureText(text).width; // the box runs from 0 to width
      const left = Math.round(SIDE * SIZE), up = Math.round(ABOVE * SIZE);
      const w = Math.ceil(width) + 2 * left, h = up + Math.round(BELOW * SIZE);
      if (width > 0 && w * h <= 4_000_000) {
        canvas.width = w;
        canvas.height = h; // a new size clears the canvas and its settings
        c = canvas.getContext("2d", { willReadFrequently: true });
        if (c) {
          c.font = font;
          c.textAlign = "left";
          c.textBaseline = "alphabetic";
          c.fillStyle = "#000";
          c.fillText(text, left, up);
          const px = c.getImageData(0, 0, w, h).data;
          const columns = new Float32Array(w);
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) columns[x] += px[(y * w + x) * 4 + 3] / 255;
          const span = inkSpan(columns, LEAST);
          if (span) out = { left: (left - span[0]) / SIZE, right: (span[1] + 1 - left - width) / SIZE };
        }
      }
    }
  } catch { /* no canvas, or it may not be read: placed by the box */ }
  known.set(key, out);
  return out;
}
