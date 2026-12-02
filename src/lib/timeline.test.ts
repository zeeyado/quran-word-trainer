import { describe, expect, it } from "vitest";
import { coversAllWords, readChapter } from "./timeline";
import type { RawVerseTiming } from "./timeline";

/** One verse of `n` words whose span is 0 to `to`, with entries [position, start, end]. */
const verse = (n: number, to: number, segments: unknown[], from = 0): RawVerseTiming => ({ wordCount: n, from, to, segments });
/** Entries for positions, 100 ms each, one after the other from `t0`. */
const run = (positions: number[], t0 = 0): number[][] => positions.map((p, i) => [p, t0 + i * 100, t0 + (i + 1) * 100]);

describe("readChapter", () => {
  it("gives one step per word when the entries are clean", () => {
    const r = readChapter([verse(4, 6090, [[1, 0, 580], [2, 580, 1409], [3, 1409, 2502], [4, 2502, 5840]])]);
    expect(r.verses[0]).toEqual([[0, 580, 1, 1], [580, 1409, 2, 2], [1409, 2502, 3, 3], [2502, 5840, 4, 4]]);
    expect(r).toMatchObject({ unusable: 0, stray: 0, untimedWords: 0, problem: null, notes: [] });
  });

  it("keeps the words a reciter says again after a breath", () => {
    const r = readChapter([verse(13, 800, run([10, 11, 12, 10, 11, 12, 13]).map(([p, a, b]) => [p, a, b]), 0)]);
    // words 1 to 9 have no entry here, so the first step is a window; what matters is that nothing is set aside
    expect(r.stray).toBe(0);
    expect(r.verses[0].map((s) => s[3])).toEqual([10, 11, 12, 10, 11, 12, 13]);
  });

  it("sets a stray label aside and shows the missing word with its neighbours (2:282: 34, 118, 36)", () => {
    const r = readChapter([verse(128, 12800, run([33, 34, 118, 36, 37], 3300))]);
    expect(r.stray).toBe(1);
    const steps = r.verses[0];
    expect(steps).toContainEqual([3400, 3700, 34, 36]); // from the start of 34 to the end of 36, covering the stray entry's time
  });

  it("sets aside a label that jumps back once and returns (12, 13, 5, 14)", () => {
    const r = readChapter([verse(14, 1500, run([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 5, 14]))]);
    expect(r.stray).toBe(1);
    expect(r.untimedWords).toBe(0);
    expect(r.verses[0].map((s) => s[2])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });

  it("shows a word with no entry at the start together with the next word, from the verse start", () => {
    const r = readChapter([verse(3, 900, [[2, 300, 600], [3, 600, 900]])]);
    expect(r.verses[0]).toEqual([[0, 600, 1, 2], [600, 900, 3, 3]]);
    expect(r.untimedWords).toBe(1);
  });

  it("shows words with no entry at the end together with the last timed word, to the verse end", () => {
    const r = readChapter([verse(4, 2000, [[1, 0, 300], [2, 300, 700]])]);
    expect(r.verses[0]).toEqual([[0, 300, 1, 1], [300, 2000, 2, 4]]);
    expect(r.untimedWords).toBe(2);
  });

  it("joins two entries in a row for the same word into one visit", () => {
    const r = readChapter([verse(2, 500, [[1, 0, 100], [1, 120, 300], [2, 300, 500]])]);
    expect(r.verses[0]).toEqual([[0, 300, 1, 1], [300, 500, 2, 2]]);
  });

  it("drops entries it cannot use", () => {
    const r = readChapter([verse(2, 500, [[1, 0, 200], [2, 200], [5, 200, 300], [2, 300, 300], "x", [2, 300, 500]])]);
    expect(r.unusable).toBe(4);
    expect(r.verses[0]).toEqual([[0, 200, 1, 1], [300, 500, 2, 2]]);
  });

  it("moves labels that count from 0 up by one (60:12)", () => {
    const r = readChapter([verse(3, 300, run([0, 1, 2]))]);
    expect(r.verses[0]).toEqual([[0, 100, 1, 1], [100, 200, 2, 2], [200, 300, 3, 3]]);
    expect(r.notes).toEqual([{ verse: 0, kind: "labels counted from 0" }]);
  });

  it("does not use entries that lie before the verse's own start (13:31, 35:2)", () => {
    const first = verse(2, 1000, [[1, 0, 400], [2, 400, 700]]);
    // the second verse's span starts at 1000, but two of its entries sit at 700 to 1000, inside the first verse
    const second = verse(4, 2000, [[1, 700, 850], [2, 850, 1000], [3, 1000, 1500], [4, 1500, 2000]], 1000);
    const r = readChapter([first, second]);
    expect(r.notes).toEqual([{ verse: 1, kind: "entries outside the verse not used", count: 2 }]);
    expect(r.verses[1]).toEqual([[1000, 1500, 1, 3], [1500, 2000, 4, 4]]);
  });

  it("cuts an entry that starts a little before its verse to the verse start", () => {
    const r = readChapter([verse(1, 1000, [[1, 0, 900]]), verse(2, 2000, [[1, 935, 1500], [2, 1500, 1900]], 1000)]);
    expect(r.verses[1][0]).toEqual([1000, 1500, 1, 1]);
    expect(r.notes).toEqual([]);
  });

  it("gives up a verse's word times when they run into the next verse's (teaching recitation 4:9)", () => {
    // verse 1's span ends at 1000, but its entries are stretched to 1800 and overlap verse 2's entries
    const first = verse(4, 1000, [[1, 0, 450], [2, 450, 900], [3, 900, 1350], [4, 1350, 1800]]);
    const second = verse(2, 2000, [[1, 1000, 1500], [2, 1500, 2000]], 1000);
    const r = readChapter([first, second]);
    expect(r.notes).toEqual([{ verse: 0, kind: "word times not used" }]);
    expect(r.verses[0]).toEqual([[0, 1000, 1, 4]]);
    expect(r.verses[1]).toEqual([[1000, 1500, 1, 1], [1500, 2000, 2, 2]]);
  });

  it("cuts a first entry that claims to start long before its verse (6:93, and '[1, 0, 6673]' in mid-surah)", () => {
    const first = verse(2, 5000, [[1, 4000, 4500], [2, 4500, 5000]], 4000);
    const second = verse(3, 7000, [[1, 0, 5600], [2, 5600, 6300], [3, 6300, 7000]], 5000);
    const r = readChapter([first, second]);
    expect(r.verses[1]).toEqual([[5000, 5600, 1, 1], [5600, 6300, 2, 2], [6300, 7000, 3, 3]]);
  });

  it("sets aside an entry whose start time is out of order inside its verse", () => {
    const r = readChapter([verse(3, 1000, [[1, 0, 300], [2, 300, 600], [3, 100, 200]])]);
    expect(r.stray).toBe(1);
    expect(r.verses[0]).toEqual([[0, 300, 1, 1], [300, 1000, 2, 3]]);
  });

  it("shows a verse with no usable entry as one step for its span, and cannot show it without a span", () => {
    const r = readChapter([verse(1, 9860, [[1, 4865, 4865]], 220), verse(4, 80, [[1, 80, 80]], 80)]);
    expect(r.verses[0]).toEqual([[220, 9860, 1, 1]]);
    expect(r.verses[1]).toEqual([]);
  });

  it("cuts a step short when the next one starts before it ends", () => {
    const r = readChapter([verse(2, 1000, [[1, 0, 600], [2, 500, 1000]])]);
    expect(r.verses[0]).toEqual([[0, 500, 1, 1], [500, 1000, 2, 2]]);
    expect(r.overlapsCut).toBe(1);
  });
});

describe("coversAllWords", () => {
  it("is true only when every word is inside a step", () => {
    expect(coversAllWords(3, [[0, 1, 1, 2], [1, 2, 3, 3]])).toBe(true);
    expect(coversAllWords(3, [[0, 1, 1, 1], [1, 2, 3, 3]])).toBe(false);
  });
});
