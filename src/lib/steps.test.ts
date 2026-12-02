import { describe, expect, it } from "vitest";
import { findStep, lastStepOfVerse, rangeOf, stepAt, stepAtInVerse } from "./steps";
import type { Step, Timings } from "../data/types";

// two verses: verse 1 has words 1, 2, then 2 again and 3; verse 2 has one step for words 1 to 3
const rows: [number, number, number, number, number][] = [
  [1, 1, 1, 0, 500], [1, 2, 2, 500, 900], [1, 2, 2, 1200, 1500], [1, 3, 3, 1500, 2000], [2, 1, 3, 2300, 4000],
];
const steps: Step[] = rows.map(([verse, first, last, start, end], index) => ({ index, verse, first, last, start, end, again: index === 2 }));
const timings: Timings = { reciter: 7, chapter: 1, audioUrl: "x", audioBytes: 0, exact: true, steps, verses: [{ firstStep: 0, stepCount: 4 }, { firstStep: 4, stepCount: 1 }] };

describe("stepAt", () => {
  it("is the last step that has started", () => {
    expect(stepAt(steps, -5)).toBe(0);
    expect(stepAt(steps, 0)).toBe(0);
    expect(stepAt(steps, 499)).toBe(0);
    expect(stepAt(steps, 500)).toBe(1);
    expect(stepAt(steps, 1000)).toBe(1); // in the gap after word 2: word 2 stays
    expect(stepAt(steps, 99999)).toBe(4);
  });
});

describe("stepAtInVerse", () => {
  it("stays inside the verse", () => {
    expect(stepAtInVerse(steps, 0, 4, 1300)).toBe(2);
    expect(stepAtInVerse(steps, 0, 4, 99999)).toBe(3);
  });
});

describe("rangeOf", () => {
  it("gives the steps of the chosen verses and keeps them inside the surah", () => {
    expect(rangeOf(timings, 1, 1)).toEqual({ first: 0, last: 3 });
    expect(rangeOf(timings, 2, 2)).toEqual({ first: 4, last: 4 });
    expect(rangeOf(timings, 1, 9999)).toEqual({ first: 0, last: 4 });
    expect(rangeOf(timings, 5, 1)).toEqual({ first: 4, last: 4 });
  });
});

describe("findStep", () => {
  it("finds the first step that shows a word, or falls back to the verse start", () => {
    expect(findStep(timings, 1, 2)).toBe(1);
    expect(findStep(timings, 2, 2)).toBe(4);
    expect(findStep(timings, 1, 9)).toBe(0);
    expect(findStep(timings, 7, 1)).toBe(0);
  });
});

describe("lastStepOfVerse", () => {
  it("is the verse's last step", () => {
    expect(lastStepOfVerse(timings, 1)).toBe(3);
    expect(lastStepOfVerse(timings, 4)).toBe(4);
  });
});
