// Small pure helpers over a surah's step list. No imports besides types, so they are easy to test.
import type { Step, Timings } from "../data/types";

/** Index of the step on screen at audio time `ms`: the last step that has started. 0 before the first. */
export function stepAt(steps: readonly Step[], ms: number): number {
  let lo = 0, hi = steps.length - 1, found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (steps[mid].start <= ms) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found;
}

/** Same search inside one verse's steps (indices first..first+count-1). */
export function stepAtInVerse(steps: readonly Step[], first: number, count: number, ms: number): number {
  let found = first;
  for (let i = first; i < first + count; i++) if (steps[i].start <= ms) found = i;
  return found;
}

export interface StepRange { first: number; last: number }

/** Steps that belong to verses fromVerse..toVerse (1-based, inclusive). Verse numbers are clamped to the surah. */
export function rangeOf(t: Timings, fromVerse: number, toVerse: number): StepRange {
  const n = t.verses.length;
  const a = Math.min(Math.max(1, fromVerse), n);
  const b = Math.min(Math.max(a, toVerse), n);
  const va = t.verses[a - 1], vb = t.verses[b - 1];
  return { first: va.firstStep, last: vb.firstStep + vb.stepCount - 1 };
}

/** The first step that shows word `word` of verse `verse`; if there is none, the first step of that verse; else 0. */
export function findStep(t: Timings, verse: number, word: number): number {
  const v = t.verses[verse - 1];
  if (!v) return 0;
  for (let i = v.firstStep; i < v.firstStep + v.stepCount; i++) {
    const s = t.steps[i];
    if (word >= s.first && word <= s.last) return i;
  }
  return v.firstStep;
}

/** Index of the last step of the verse that step `i` belongs to. */
export function lastStepOfVerse(t: Timings, i: number): number {
  const v = t.verses[t.steps[i].verse - 1];
  return v.firstStep + v.stepCount - 1;
}
