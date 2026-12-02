// Turn a surah's raw word timings into the steps the app shows.
//
// Pure code with no imports: the app, the data compile script and the tests all use this one file.
//
// A raw timing is, per verse, a list of [word position, start ms, end ms] in the order the reciter
// said the words. The lists have faults (measured on the 2026-12-02 snapshot):
//   - entries that cannot be used: fewer than three numbers, a position outside the verse, end not after start
//   - entries out of time order: a start time earlier than the entries before it ("[1, 0, 6673]" in mid-surah)
//   - stray labels: one entry points far away from its neighbours ("34, 118, 36")
//   - words with no entry at all
// And they have things that look like faults but are real: a reciter who takes a breath goes back
// a few words and says them again ("10, 11, 12, 10, 11, 12, 13").
//
// Whole verses can be wrong too:
//   a. Labels that count from 0 (a 0 is present and the highest label is one short) are moved up by one.
//
// Where a verse's entries and the verse's own span (its start and end) disagree, the span is believed.
// This was checked against the sound on 2026-12-02. In the al-Afasy files the verses are joined by a
// moment of digital silence; at 13:30 to 13:32, 35:1 to 35:3 and 60:10 to 60:13 the joins sit exactly
// at the span starts, while entries placed before a span start fall in the middle of the previous
// verse's speech. In the teaching recitation (surah 4, 400 to 660 s) the pauses sit at the span ends,
// while the entries of 4:9 to 4:11 are stretched to about twice the verse's length.
//   b. Entries that lie wholly outside the span are not used. (Seen at 35:1 and 35:2, and at 69:17 and
//      69:18: the first verse has no entries for its last words, and the entries labelled as the next
//      verse sit exactly there, inside the first verse's span. They are not relabelled, because their
//      number does not always match the number of missing words.)
//   c. If, besides that, the verse's entries are interleaved in time with a neighbouring verse's
//      entries, which cannot happen in a recitation, none of its entries are used.
//   d. Entries are cut to the span.
// A verse left without entries becomes one step: all its words, for the verse span.
//
// Then, within each verse, the reading with the fewest corrections wins. A correction is either
// setting one entry aside or accepting that one word has no entry. Start times must rise from one
// kept entry to the next, because time runs forward. Going back to an earlier word costs almost
// nothing, because reciters do it. No rule looks at durations, so there is no tuned number.
//
// A word with no entry is never guessed a time. It is shown together with the timed words on both
// sides of it, for the whole span from the start of the one before to the end of the one after.
// That is the only statement the data supports: the word is said somewhere in that span.

/** [start ms, end ms, first word position, last word position]. Positions are 1-based and inclusive. */
export type StepTuple = [start: number, end: number, first: number, last: number];

export interface RawVerseTiming {
  /** Number of words in the verse. */
  wordCount: number;
  /** Verse start and end in the audio, ms. */
  from: number;
  to: number;
  /** Entries as given by the source. Each should be [position, start ms, end ms]. */
  segments: readonly unknown[];
}

export interface ChapterReading {
  /** Steps per verse, in verse order. A verse with no steps cannot be shown. */
  verses: StepTuple[][];
  /** Entries that could not be used at all. */
  unusable: number;
  /** Usable entries set aside: a stray label, or a start time that is out of order. */
  stray: number;
  /** Words that had no entry of their own in some pass and are shown inside a wider step. */
  untimedWords: number;
  /** Steps whose end was cut back because the next step starts before it. */
  overlapsCut: number;
  /** Set when the steps cannot be put in time order. The surah is then not usable. */
  problem: string | null;
  /** Verses repaired or given up as a whole, with the verse's index (0-based). */
  notes: VerseNote[];
}

export interface VerseNote {
  verse: number;
  kind: "labels counted from 0" | "word times not used" | "entries outside the verse not used";
  /** For "entries outside the verse not used": how many. */
  count?: number;
}

interface Seg { pos: number; start: number; end: number }

/** Cost of going back to an earlier word. Only breaks ties between readings with equal corrections. */
const RESTART = 0.001;

type Note = Omit<VerseNote, "verse">;

/** Well-formed entries of one verse, with rule a applied. */
function parseVerse(v: RawVerseTiming): { segs: Seg[]; note: Note | null } {
  let segs: Seg[] = [];
  for (const s of v.segments) {
    if (!Array.isArray(s) || s.length < 3) continue;
    const [pos, start, end] = s as unknown[];
    if (typeof pos !== "number" || typeof start !== "number" || typeof end !== "number") continue;
    if (!Number.isInteger(pos) || !Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (end <= start) continue;
    segs.push({ pos, start, end });
  }
  let note: Note | null = null;
  if (segs.length > 0 && segs.some((s) => s.pos === 0) && segs.every((s) => s.pos >= 0 && s.pos <= v.wordCount - 1)) {
    segs = segs.map((s) => ({ ...s, pos: s.pos + 1 }));
    note = { kind: "labels counted from 0" };
  }
  return { segs: segs.filter((s) => s.pos >= 1 && s.pos <= v.wordCount), note };
}

/** Rules b, c and d: make a verse's entries agree with the verse's span. */
function settleBySpan(v: RawVerseTiming, segs: Seg[], inConflict: boolean): { segs: Seg[]; note: Note | null } {
  if (segs.length === 0 || v.to <= v.from) return { segs, note: null };
  const outside = (s: Seg) => s.end <= v.from || s.start >= v.to;
  const clip = (s: Seg): Seg => ({ pos: s.pos, start: Math.max(s.start, v.from), end: Math.min(s.end, v.to) });
  const out = segs.filter(outside).length;
  if (out === 0) return { segs: segs.map(clip), note: null };
  if (out === segs.length || inConflict) return { segs: [], note: { kind: "word times not used" } };
  return { segs: segs.filter((s) => !outside(s)).map(clip), note: { kind: "entries outside the verse not used", count: out } };
}

/** Which entries belong to the reading with the fewest corrections. */
function chooseReading(segs: readonly Seg[], wordCount: number): boolean[] {
  const k = segs.length;
  const pos = segs.map((s) => s.pos);
  const best = new Array<number>(k).fill(Infinity);
  const from = new Array<number>(k).fill(-1);
  for (let b = 0; b < k; b++) {
    // b is the first entry kept: everything before it is set aside, and words before pos[b] have no entry
    best[b] = b + (pos[b] - 1);
    for (let a = 0; a < b; a++) {
      if (segs[a].start >= segs[b].start) continue; // time runs forward
      const p = pos[a], r = pos[b];
      const move = r === p || r === p + 1 ? 0 : r > p + 1 ? r - p - 1 : RESTART;
      const cost = best[a] + (b - a - 1) + move;
      if (cost < best[b] - 1e-9) { best[b] = cost; from[b] = a; }
    }
  }
  let end = -1, endCost = Infinity;
  for (let b = 0; b < k; b++) {
    // b is the last entry kept: everything after it is set aside, and words after pos[b] have no entry
    const cost = best[b] + (k - 1 - b) + (wordCount - pos[b]);
    if (cost < endCost - 1e-9) { endCost = cost; end = b; }
  }
  const keep = new Array<boolean>(k).fill(false);
  for (let i = end; i >= 0; i = from[i]) keep[i] = true;
  return keep;
}

/** Steps for one verse from entries already known to be usable and in time order. */
function verseSteps(verse: RawVerseTiming, usable: readonly Seg[]): { steps: StepTuple[]; stray: number; untimedWords: number } {
  const wordCount = verse.wordCount;
  if (usable.length === 0) {
    // No word has a time. If the verse itself has a span, show the whole verse for that span.
    if (wordCount > 0 && verse.to > verse.from) return { steps: [[verse.from, verse.to, 1, wordCount]], stray: 0, untimedWords: wordCount };
    return { steps: [], stray: 0, untimedWords: wordCount };
  }
  const keep = chooseReading(usable, wordCount);
  const kept = usable.filter((_, i) => keep[i]);
  const steps: StepTuple[] = [];
  let untimedWords = 0;

  kept.forEach((seg, i) => {
    if (i === 0) {
      if (seg.pos > 1) {
        untimedWords += seg.pos - 1;
        steps.push([Math.min(verse.from, seg.start), seg.end, 1, seg.pos]);
      } else {
        steps.push([seg.start, seg.end, seg.pos, seg.pos]);
      }
      return;
    }
    const prev = kept[i - 1];
    const last = steps[steps.length - 1];
    if (seg.pos > prev.pos + 1) {
      // words between prev and seg have no entry: one step from the start of prev's step to the end of seg
      untimedWords += seg.pos - prev.pos - 1;
      last[1] = Math.max(last[1], seg.end);
      last[3] = seg.pos;
    } else if (seg.pos === prev.pos && last[2] === last[3]) {
      // the same single word again straight away: one visit
      last[1] = Math.max(last[1], seg.end);
    } else {
      steps.push([seg.start, seg.end, seg.pos, seg.pos]);
    }
  });

  const lastSeg = kept[kept.length - 1];
  if (lastSeg.pos < wordCount) {
    untimedWords += wordCount - lastSeg.pos;
    const last = steps[steps.length - 1];
    last[1] = Math.max(verse.to, last[1]);
    last[3] = wordCount;
  }
  return { steps, stray: usable.length - kept.length, untimedWords };
}

export function readChapter(verses: readonly RawVerseTiming[]): ChapterReading {
  // 1. usable entries, in the order given, after the whole-verse rules
  const notes: VerseNote[] = [];
  const perVerse = verses.map((v, i) => {
    const r = parseVerse(v);
    if (r.note) notes.push({ verse: i, ...r.note });
    return r.segs;
  });
  // verses whose entries are interleaved in time with a neighbour's entries are in conflict
  const firstStart = perVerse.map((segs) => (segs.length ? Math.min(...segs.map((s) => s.start)) : null));
  const lastStart = perVerse.map((segs) => (segs.length ? Math.max(...segs.map((s) => s.start)) : null));
  const inConflict = new Array<boolean>(verses.length).fill(false);
  let earlier = -1; // nearest verse before i that has entries
  for (let i = 0; i < verses.length; i++) {
    const f = firstStart[i];
    if (f === null) continue;
    const l = earlier >= 0 ? lastStart[earlier] : null;
    if (l !== null && l > f) { inConflict[earlier] = true; inConflict[i] = true; }
    earlier = i;
  }
  for (let i = 0; i < verses.length; i++) {
    const r = settleBySpan(verses[i], perVerse[i], inConflict[i]);
    perVerse[i] = r.segs;
    if (r.note) notes.push({ verse: i, ...r.note });
  }
  notes.sort((x, y) => x.verse - y.verse);
  const unusable = verses.reduce((n, v, i) => n + v.segments.length - perVerse[i].length, 0);

  // 2. the reading of each verse
  let stray = 0, untimedWords = 0;
  const out = verses.map((v, i) => {
    const r = verseSteps(v, perVerse[i]);
    stray += r.stray; untimedWords += r.untimedWords;
    return r.steps;
  });

  // 3. steps must run forward through the surah and must not overlap
  let overlapsCut = 0;
  let problem: string | null = null;
  let prev: StepTuple | null = null;
  for (const steps of out) {
    for (const cur of steps) {
      if (prev) {
        if (cur[0] <= prev[0]) {
          // cannot start before the step before it: start where that one ends, if anything is left
          if (cur[1] > prev[1]) cur[0] = prev[1];
          else if (problem === null) problem = `a step at ${cur[0]} ms does not come after the step before it (${prev[0]} ms)`;
        } else if (cur[0] < prev[1]) {
          prev[1] = cur[0];
          overlapsCut++;
        }
      }
      prev = cur;
    }
  }
  return { verses: out, unusable, stray, untimedWords, overlapsCut, problem, notes };
}

/** True when every word 1..wordCount is inside at least one step. */
export function coversAllWords(wordCount: number, steps: readonly StepTuple[]): boolean {
  const seen = new Array<boolean>(wordCount + 1).fill(false);
  for (const [, , first, last] of steps) for (let p = first; p <= last; p++) seen[p] = true;
  for (let p = 1; p <= wordCount; p++) if (!seen[p]) return false;
  return true;
}
