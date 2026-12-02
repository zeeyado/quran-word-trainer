// Shapes of the compiled data (written by scripts/data/compile.ts) as the app uses them.

export interface ChapterInfo {
  id: number;
  name: string;
  arabic: string;
  verses: number;
  words: number;
}

export interface ReciterInfo {
  id: number;
  name: string;
  arabic: string;
  /** Short note that tells two sets of one reciter apart, such as "teaching (Muallim)". */
  label: string | null;
  /** "pause": the recording leaves silence after each verse. "children": children repeat each phrase. */
  echo: "pause" | "children" | null;
  /** Surahs this reciter can be used for. */
  chapters: number[];
  /** Surahs whose audio file cannot be started exactly in the middle. */
  inexact: number[];
}

export interface DataIndex {
  version: string;
  snapshot: string;
  chapters: ChapterInfo[];
  reciters: ReciterInfo[];
}

export interface Word {
  /** Uthmani text, used while the page font loads and for copying. */
  text: string;
  /** Glyph code in the page font. */
  code: string;
  /** Mushaf page, which decides the font. */
  page: number;
  translit: string;
  meaning: string;
}

export interface Verse {
  number: number;
  words: Word[];
  /** The verse-end mark as a glyph. */
  end: { code: string; page: number } | null;
}

/** One thing shown at one time: usually one word, sometimes a few words whose times are not known apart. */
export interface Step {
  index: number;
  /** Verse number, 1-based. */
  verse: number;
  /** Word positions in the verse, 1-based and inclusive. */
  first: number;
  last: number;
  /** Position in the audio, ms. */
  start: number;
  end: number;
  /** True when these words were already shown earlier in the same verse (the reciter went back). */
  again: boolean;
}

export interface VerseSpan {
  /** Index of the verse's first step and how many steps it has. */
  firstStep: number;
  stepCount: number;
}

export interface Timings {
  reciter: number;
  chapter: number;
  audioUrl: string;
  /** Size of the audio file in bytes, 0 when not known. */
  audioBytes: number;
  /** False when the audio file cannot be started exactly in the middle. */
  exact: boolean;
  steps: Step[];
  /** Index = verse number - 1. */
  verses: VerseSpan[];
}
