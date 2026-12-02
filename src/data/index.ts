import raw from "../generated/data-index.json";
import type { ChapterInfo, DataIndex, ReciterInfo } from "./types";

const index = raw as DataIndex;

export const DATA_VERSION = index.version;
export const CHAPTERS: readonly ChapterInfo[] = index.chapters;
export const RECITERS: readonly ReciterInfo[] = index.reciters;

export function chapterInfo(id: number): ChapterInfo | undefined {
  return CHAPTERS[id - 1];
}

export function reciterInfo(id: number): ReciterInfo | undefined {
  return RECITERS.find((r) => r.id === id);
}

/** The reciter to use for a surah: the wanted one if it has that surah, else the first that does. */
export function reciterFor(wanted: number, chapter: number): ReciterInfo {
  const want = reciterInfo(wanted);
  if (want && want.chapters.includes(chapter)) return want;
  return RECITERS.find((r) => r.chapters.includes(chapter)) ?? RECITERS[0];
}

export function reciterLabel(r: ReciterInfo): string {
  return r.label ? `${r.name}, ${r.label}` : r.name;
}
