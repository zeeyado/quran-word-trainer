import { DATA_VERSION } from "./index";
import { moveToNewVersion } from "../offline";
import type { Step, Timings, Verse, VerseSpan } from "./types";

const base = `${import.meta.env.BASE_URL}data/${DATA_VERSION}`;

type CompiledWord = [text: string, code: string, page: number, translit: string, meaning: string];
interface CompiledWords { chapter: number; verses: { w: CompiledWord[]; e: [string, number] | null }[] }
type CompiledStep = [start: number, end: number, first: number, last?: number];
interface CompiledTimings { reciter: number; chapter: number; audio: string; bytes: number; exact: boolean; verses: [number, number, CompiledStep[]][] }

async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}/${path}`, { signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new Error("The data could not be loaded. Check the connection.");
  }
  // Not found: the host has dropped this data version, so a newer app has been deployed and this one was
  // opened from what the device kept. The page moves on to the newer one; until it reloads, this stays "loading".
  if (res.status === 404 && (await moveToNewVersion())) return new Promise<T>(() => { /* never: the page reloads */ });
  if (!res.ok) throw new Error(`The data could not be loaded (${res.status}).`);
  return (await res.json()) as T;
}

export async function loadWords(chapter: number, signal: AbortSignal): Promise<Verse[]> {
  const data = await getJson<CompiledWords>(`words/${chapter}.json`, signal);
  return data.verses.map((v, i) => ({
    number: i + 1,
    words: v.w.map(([text, code, page, translit, meaning]) => ({ text, code, page, translit, meaning })),
    end: v.e ? { code: v.e[0], page: v.e[1] } : null,
  }));
}

export async function loadTimings(reciter: number, chapter: number, signal: AbortSignal): Promise<Timings> {
  const data = await getJson<CompiledTimings>(`timings/${reciter}/${chapter}.json`, signal);
  const steps: Step[] = [];
  const verses: VerseSpan[] = [];
  data.verses.forEach(([, , list], v) => {
    verses.push({ firstStep: steps.length, stepCount: list.length });
    let reached = 0; // highest word position shown so far in this verse
    for (const [start, end, first, last = first] of list) {
      steps.push({ index: steps.length, verse: v + 1, first, last, start, end, again: last <= reached });
      reached = Math.max(reached, last);
    }
  });
  const audioUrl = /^https?:/.test(data.audio) ? data.audio : `${import.meta.env.BASE_URL}${data.audio}`;
  return { reciter: data.reciter, chapter: data.chapter, audioUrl, audioBytes: data.bytes, exact: data.exact, steps, verses };
}
