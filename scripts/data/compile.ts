// Step 4 of the data pipeline: compile data/source into the files the app loads, and check them.
//
// Runs before every `npm run dev` and `npm run build`. Needs no network.
// Reads:  data/source/**, data/reciters.json, public/audio/** (only files named in data/reciters.json)
// Writes: public/data/<version>/**     the compiled files (not in git)
//         src/generated/data-index.json  what the app bundles: surah list, reciters, data version (not in git)
//         data/REPORT.md               what the checks counted (in git, so a change shows up in a diff)
// A file whose content would not change is left untouched, and so is a compiled folder that is already
// complete: a page that is open in the dev server keeps its data and does not reload.
// Exits with code 1 when a check fails.
//
// Usage: node scripts/data/compile.ts
import { mkdir, readFile, writeFile, rm, readdir, rename, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { readChapter, coversAllWords } from "../../src/lib/timeline.ts";
import type { StepTuple, RawVerseTiming } from "../../src/lib/timeline.ts";
import { firstFrame, id3Size } from "./mp3.ts";

const SOURCE = "data/source";
const PUBLIC = "public";
const OUT_ROOT = path.join(PUBLIC, "data");
const INDEX_FILE = "src/generated/data-index.json";
const REPORT_FILE = "data/REPORT.md";

interface ReciterConfig {
  id: number;
  name: string;
  arabic: string;
  label: string | null;
  echo: "pause" | "children" | null;
  /** Surah number -> path under public/ of a local copy of the audio. */
  audio?: Record<string, string>;
  /** Surah number -> why this surah is left out for this reciter. */
  skip?: Record<string, string>;
}
type SourceWord = [kind: "w" | "e", uthmani: string, qpc: string, code: string, page: number, line: number, translit: string | null, meaning: string | null];
interface SourceVerse { n: number; words: SourceWord[] }
type SourceTiming = [key: string, from: number, to: number, duration: number, segments: unknown[]];
interface AudioFacts { bytes?: number; kbps?: number; hz?: number; mono?: boolean; tag?: string | null; encoder?: string | null; error?: string }

const readJson = async <T>(p: string): Promise<T> => JSON.parse(await readFile(p, "utf8")) as T;
/** Writes a file only when its content differs, so that an unchanged file keeps its time stamp. */
const writeIfChanged = async (p: string, content: string): Promise<void> => {
  if ((await readFile(p, "utf8").catch(() => null)) === content) return;
  await mkdir(path.dirname(p), { recursive: true });
  await writeFile(p, content);
};
const failures: string[] = [];
const fail = (msg: string) => { failures.push(msg); };

const manifest = await readJson<{ fetched: string; source: string; counts: { chapters: number; verses: number; words: number }; reciters: { id: number; name: string; style: string | null }[] }>(path.join(SOURCE, "manifest.json"));
const chapters = await readJson<{ id: number; name_simple: string; name_arabic: string; verses_count: number }[]>(path.join(SOURCE, "chapters.json"));
const audioFacts = await readJson<Record<string, Record<string, AudioFacts>>>(path.join(SOURCE, "audio-headers.json"));
const config = await readJson<{ reciters: ReciterConfig[] }>("data/reciters.json");
interface GlyphMove { verse: string; from_word: number; to_word: number; glyph: string; why: string }
const correctionsFile = await readJson<{ corrections: { reciter: number; verse: string; move: "span and entries" | "entries"; move_ms: number; why: string }[]; glyphs?: GlyphMove[] }>("data/corrections.json");
const corrections = correctionsFile.corrections;
const correctionsUsed = new Set<number>();
const glyphMoves = correctionsFile.glyphs ?? [];
const glyphMovesUsed = new Set<number>();
const glyphNotes: string[] = [];
const hex = (text: string) => [...text].map((ch) => "U+" + (ch.codePointAt(0) ?? 0).toString(16).toUpperCase()).join(" ");

const files = new Map<string, string>(); // compiled path -> content

// ---------------------------------------------------------------- words
const wordCounts = new Map<number, number[]>(); // surah -> words per verse
let verseTotal = 0, wordTotal = 0;
{
  if (chapters.length !== 114 || chapters.some((c, i) => c.id !== i + 1)) fail("chapter list is not 1..114");
  let prevPage = 0, prevCode = -1, pageChanges = 0, restarts = 0;
  for (const c of chapters) {
    const src = await readJson<{ chapter: number; verses: SourceVerse[] }>(path.join(SOURCE, "words", `${c.id}.json`));
    if (src.verses.length !== c.verses_count) fail(`surah ${c.id}: ${src.verses.length} verses, chapter list says ${c.verses_count}`);
    const counts: number[] = [];
    const out = [];
    for (const [i, v] of src.verses.entries()) {
      const key = `${c.id}:${v.n}`;
      if (v.n !== i + 1) fail(`${key}: verse numbers are not 1..n`);
      const words = v.words.filter((w) => w[0] === "w");
      const end = v.words[v.words.length - 1];
      if (words.length === 0) fail(`${key}: no words`);
      if (words.length !== v.words.length - 1 || !end || end[0] !== "e") fail(`${key}: the verse-end mark is not exactly the last entry`);
      // a glyph that the source gave to the wrong one of two neighbouring words (data/corrections.json)
      glyphMoves.forEach((m, mi) => {
        if (m.verse !== key) return;
        const from = words[m.from_word - 1], to = words[m.to_word - 1];
        if (!from || !to || m.to_word !== m.from_word + 1 || !m.glyph || !from[3].endsWith(m.glyph) || from[3] === m.glyph) {
          fail(`data/corrections.json: the glyph move in ${key} does not fit the source (word ${m.from_word} has ${from ? hex(from[3]) : "nothing"})`);
          return;
        }
        from[3] = from[3].slice(0, -m.glyph.length);
        to[3] = m.glyph + to[3];
        glyphMovesUsed.add(mi);
        glyphNotes.push(`${key}: glyph ${hex(m.glyph)} taken from the end of word ${m.from_word} to the front of word ${m.to_word}, which now have ${hex(from[3])} and ${hex(to[3])} (data/corrections.json)`);
      });
      for (const w of v.words) {
        const [, uthmani, , code, page] = w;
        if (!uthmani) fail(`${key}: a word has no text`);
        if (!code) fail(`${key}: a word has no glyph code`);
        if (!Number.isInteger(page) || page < 1 || page > 604) fail(`${key}: page ${page} is outside 1..604`);
        // The page fonts number their glyphs upward along a page and start again on the next page.
        // A word with a pause mark has two glyphs, so every character of the code is walked.
        let firstChar = true;
        for (const ch of code) {
          if (ch === " ") continue; // a quarter mark and its word are two glyphs with a space between
          const cp = ch.codePointAt(0) ?? -1;
          const pageChanged = firstChar && page !== prevPage;
          if (prevPage !== 0) {
            if (pageChanged) { pageChanges++; if (page !== prevPage + 1) fail(`${key}: page jumps from ${prevPage} to ${page}`); }
            if (cp <= prevCode) { restarts++; if (!pageChanged) fail(`${key}: glyph code restarts inside page ${page}`); }
            else if (pageChanged) fail(`${key}: page changes to ${page} but the glyph codes do not restart`);
          }
          prevPage = page; prevCode = cp; firstChar = false;
        }
      }
      counts.push(words.length);
      verseTotal++; wordTotal += words.length;
      out.push({ w: words.map((w) => [w[1], w[3], w[4], w[6] ?? "", w[7] ?? ""]), e: end ? [end[3], end[4]] : null });
    }
    wordCounts.set(c.id, counts);
    files.set(`words/${c.id}.json`, JSON.stringify({ chapter: c.id, verses: out }));
  }
  if (verseTotal !== manifest.counts.verses) fail(`verses: ${verseTotal}, snapshot manifest says ${manifest.counts.verses}`);
  if (wordTotal !== manifest.counts.words) fail(`words: ${wordTotal}, snapshot manifest says ${manifest.counts.words}`);
  if (prevPage !== 604) fail(`last page is ${prevPage}, not 604`);
  if (pageChanges !== restarts) fail(`page changes ${pageChanges}, glyph code restarts ${restarts}`);
  glyphMoves.forEach((m, mi) => { if (!glyphMovesUsed.has(mi)) fail(`data/corrections.json names a glyph move in ${m.verse}, which was not found`); });
}

// ---------------------------------------------------------------- timings
interface ReciterReport {
  /** False for a reciter that is in the snapshot but not in data/reciters.json: counted, not written. */
  offered: boolean;
  /** Folder of the reciter's audio files on the audio host, to tell unnamed reciters apart. */
  audioFolder: string;
  cfg: ReciterConfig;
  apiName: string;
  available: number[];
  unavailable: { chapter: number; why: string }[];
  inexact: { chapter: number; why: string }[];
  local: number[];
  steps: number; windows: number; biggestWindow: number; biggestWindowAt: string;
  untimedWords: number; stray: number; unusable: number; overlapsCut: number;
  /** Words that no step shows alone: the words with no time of their own, and the timed words shown with them. */
  neverAlone: number;
  notes: string[];
}
const reports: ReciterReport[] = [];

/** Checks a local copy; returns its size in bytes, or 0 when it cannot be used. */
async function localAudio(rel: string, lastEndMs: number, where: string): Promise<number> {
  let bytes: Uint8Array;
  try { bytes = await readFile(path.join(PUBLIC, rel)); } catch { fail(`${where}: local audio ${rel} is named in data/reciters.json but is not in public/`); return 0; }
  const id3 = id3Size(bytes);
  const f = firstFrame(bytes.subarray(id3, id3 + 8192));
  if (!f || f.tag !== "Info" || f.frames === null) { fail(`${where}: local audio ${rel} has no "Info" header, so browsers cannot seek exactly in it`); return 0; }
  const durationMs = (f.frames * f.samplesPerFrame * 1000) / f.hz;
  if (durationMs < lastEndMs) { fail(`${where}: local audio ${rel} lasts ${Math.round(durationMs)} ms but the timings run to ${lastEndMs} ms`); return 0; }
  return bytes.length;
}

const offeredIds = new Set(config.reciters.map((r) => r.id));
const everyReciter: { cfg: ReciterConfig; offered: boolean }[] = [
  ...config.reciters.map((cfg) => ({ cfg, offered: true })),
  ...manifest.reciters.filter((r) => !offeredIds.has(r.id)).map((r) => ({ cfg: { id: r.id, name: r.name, arabic: "", label: r.style, echo: null }, offered: false })),
];
for (const { cfg, offered } of everyReciter) {
  const api = manifest.reciters.find((r) => r.id === cfg.id);
  if (!api) { fail(`reciter ${cfg.id} is in data/reciters.json but has no timings in data/source`); continue; }
  const rep: ReciterReport = {
    // three ids answer with timings but are in neither of the API's reciter lists, so they have no name there
    offered, audioFolder: "", cfg, apiName: api.name ? `${api.name}${api.style ? ` (${api.style})` : ""}` : "not named by the source",
    available: [], unavailable: [], inexact: [], local: [],
    steps: 0, windows: 0, biggestWindow: 0, biggestWindowAt: "", untimedWords: 0, stray: 0, unusable: 0, overlapsCut: 0, neverAlone: 0, notes: [],
  };
  for (const c of chapters) {
    const src = await readJson<{ audio_url: string; verses: SourceTiming[] }>(path.join(SOURCE, "timings", String(cfg.id), `${c.id}.json`));
    if (!rep.audioFolder) rep.audioFolder = new URL(src.audio_url).pathname.split("/").slice(2, -1).filter((p) => p && p !== "mp3").join("/");
    const counts = wordCounts.get(c.id) ?? [];
    const byVerse = new Map<number, SourceTiming>();
    for (const t of src.verses) {
      const [s, n] = t[0].split(":").map(Number);
      if (s === c.id && Number.isInteger(n) && !byVerse.has(n)) byVerse.set(n, t);
    }
    let why = cfg.skip?.[String(c.id)] ? `left out in data/reciters.json: ${cfg.skip[String(c.id)]}` : "";
    const raw: RawVerseTiming[] = [];
    for (let n = 1; n <= counts.length && !why; n++) {
      const t = byVerse.get(n);
      if (!t) { why = `verse ${n} has no timing`; break; }
      const fix = corrections.findIndex((x) => x.reciter === cfg.id && x.verse === `${c.id}:${n}`);
      if (fix >= 0) {
        // a hand-made correction: move every entry, and with "span and entries" the verse span too, by the same amount
        const d = corrections[fix].move_ms, ds = corrections[fix].move === "span and entries" ? d : 0;
        correctionsUsed.add(fix);
        rep.notes.push(`${c.id}:${n} (${counts[n - 1]} words): ${corrections[fix].move} moved by ${d} ms (data/corrections.json)`);
        raw.push({ wordCount: counts[n - 1], from: t[1] + ds, to: t[2] + ds, segments: t[4].map((s) => (Array.isArray(s) && s.length >= 3 ? [s[0], s[1] + d, s[2] + d] : s)) });
        continue;
      }
      raw.push({ wordCount: counts[n - 1], from: t[1], to: t[2], segments: t[4] });
    }
    const reading = why ? null : readChapter(raw);
    if (reading) {
      const bad = reading.verses.findIndex((steps, i) => steps.length === 0 || !coversAllWords(counts[i], steps));
      if (bad >= 0) why = `verse ${bad + 1} has no usable timing`;
      else if (reading.problem) why = reading.problem;
    }
    if (why || !reading) { rep.unavailable.push({ chapter: c.id, why }); continue; }

    const flat = reading.verses.flat();
    const verses = reading.verses.map((steps, i): [number, number, StepTuple[]] => [raw[i].from, raw[i].to, steps]);
    reading.verses.forEach((steps, i) => {
      const alone = new Set<number>();
      for (const st of steps) {
        if (st[3] === st[2]) { alone.add(st[2]); continue; }
        rep.windows++;
        if (st[3] - st[2] + 1 > rep.biggestWindow) { rep.biggestWindow = st[3] - st[2] + 1; rep.biggestWindowAt = `${c.id}:${i + 1}`; }
      }
      rep.neverAlone += counts[i] - alone.size;
    });

    const lastEnd = flat[flat.length - 1][1];
    let audio = src.audio_url, exact: boolean, audioBytes: number;
    const local = cfg.audio?.[String(c.id)];
    if (local) {
      audioBytes = await localAudio(local, lastEnd, `reciter ${cfg.id} surah ${c.id}`);
      exact = audioBytes > 0;
      audio = local;
      rep.local.push(c.id);
    } else {
      const facts = audioFacts[String(cfg.id)]?.[String(c.id)];
      exact = facts?.tag === "Info";
      audioBytes = facts?.bytes ?? 0;
      if (!exact) rep.inexact.push({ chapter: c.id, why: facts?.error ? `file not reachable (${facts.error})` : facts?.tag ? `variable bitrate (${facts.tag} header)` : "no bitrate header" });
    }
    rep.available.push(c.id);
    rep.steps += flat.length; rep.untimedWords += reading.untimedWords; rep.stray += reading.stray; rep.unusable += reading.unusable;
    rep.overlapsCut += reading.overlapsCut;
    for (const n of reading.notes) rep.notes.push(`${c.id}:${n.verse + 1} (${counts[n.verse]} words): ${n.count !== undefined ? `${n.count} ` : ""}${n.kind}`);
    if (offered) files.set(`timings/${cfg.id}/${c.id}.json`, JSON.stringify({
      reciter: cfg.id, chapter: c.id, audio, bytes: audioBytes, exact,
      verses: verses.map(([from, to, steps]) => [from, to, steps.map((s) => (s[2] === s[3] ? [s[0], s[1], s[2]] : s))]),
    }));
  }
  reports.push(rep);
}

corrections.forEach((x, i) => {
  if (config.reciters.some((r) => r.id === x.reciter) && !correctionsUsed.has(i)) fail(`data/corrections.json names reciter ${x.reciter} verse ${x.verse}, which was not found`);
});

const others = reports.filter((r) => !r.offered);
reports.splice(0, reports.length, ...reports.filter((r) => r.offered));

const first = reports[0];
if (!first) fail("data/reciters.json offers no reciter");
else if (first.available.length !== 114) fail(`the first reciter (${first.cfg.id}) must be usable for all 114 surahs, but is not for ${first.unavailable.map((u) => u.chapter).join(", ")}`);
for (const r of reports) if (r.available.length === 0) fail(`reciter ${r.cfg.id} is usable for no surah`);

// ---------------------------------------------------------------- report
const ranges = (xs: number[]): string => {
  const out: string[] = [];
  for (let i = 0; i < xs.length; i++) {
    let j = i; while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
    out.push(i === j ? `${xs[i]}` : `${xs[i]}-${xs[j]}`);
    i = j;
  }
  return out.join(", ") || "none";
};
const lines: string[] = [];
lines.push("# Data report", "", "Written by `scripts/data/compile.ts`. Do not edit by hand.", "");
lines.push(`Source: ${manifest.source}, snapshot of ${manifest.fetched.slice(0, 10)}.`, "");
lines.push("## Text", "", `- Surahs: ${chapters.length}`, `- Verses: ${verseTotal}`, `- Words: ${wordTotal}`);
lines.push(`- Glyph codes moved between two neighbouring words: ${glyphNotes.length === 0 ? "none" : glyphNotes.length}`);
for (const n of glyphNotes) lines.push(`  - ${n}`);
lines.push("");
lines.push("## Reciters offered", "");
lines.push("| Id | Name in the app | Name in the source | Surahs usable | Steps | Steps with several words | Largest such step | Words with no time of their own | Words never shown alone | Entries set aside | Unusable entries | Overlaps cut |");
lines.push("|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const r of reports) {
  lines.push(`| ${r.cfg.id} | ${r.cfg.name}${r.cfg.label ? `, ${r.cfg.label}` : ""} | ${r.apiName} | ${r.available.length} | ${r.steps} | ${r.windows} | ${r.biggestWindow ? `${r.biggestWindow} words at ${r.biggestWindowAt}` : "none"} | ${r.untimedWords} | ${r.neverAlone} | ${r.stray} | ${r.unusable} | ${r.overlapsCut} |`);
}
lines.push("");
for (const r of reports) {
  lines.push(`### ${r.cfg.id}: ${r.cfg.name}${r.cfg.label ? `, ${r.cfg.label}` : ""}`, "");
  lines.push(`- Surahs not offered: ${r.unavailable.length === 0 ? "none" : ""}`);
  for (const u of r.unavailable) lines.push(`  - ${u.chapter}: ${u.why}`);
  lines.push(`- Surahs where the audio cannot be started exactly in the middle: ${r.inexact.length === 0 ? "none" : ""}`);
  for (const u of r.inexact) lines.push(`  - ${u.chapter}: ${u.why}`);
  lines.push(`- Surahs played from a local copy in public/audio: ${ranges(r.local)}`);
  lines.push(`- Verses repaired or given up as a whole: ${r.notes.length === 0 ? "none" : r.notes.length}`);
  for (const n of r.notes) lines.push(`  - ${n}`);
  lines.push("");
}
lines.push("## Reciters in the snapshot that are not offered", "");
lines.push("The same rules, run over their timings. Nothing here has been checked against the sound.", "");
lines.push("| Id | Name in the source | Surahs usable | Steps with several words | Largest such step | Words with no time of their own | Words never shown alone | Entries set aside | Unusable entries | Verses repaired or given up | Surahs whose audio cannot be started exactly |");
lines.push("|---|---|---|---|---|---|---|---|---|---|---|");
for (const r of others) {
  lines.push(`| ${r.cfg.id} | ${r.apiName}${r.audioFolder ? ` (audio folder ${r.audioFolder})` : ""} | ${r.available.length} | ${r.windows} | ${r.biggestWindow ? `${r.biggestWindow} words at ${r.biggestWindowAt}` : "none"} | ${r.untimedWords} | ${r.neverAlone} | ${r.stray} | ${r.unusable} | ${r.notes.length} | ${r.inexact.length === 0 ? "none" : r.inexact.length === 114 ? "all 114" : ranges(r.inexact.map((u) => u.chapter))} |`);
}
lines.push("");
if (failures.length) { lines.push("## Failed checks", ""); for (const f of failures) lines.push(`- ${f}`); lines.push(""); }
await writeIfChanged(REPORT_FILE, lines.join("\n"));

if (failures.length) {
  console.error(`data compile: ${failures.length} check(s) failed`);
  for (const f of failures.slice(0, 40)) console.error("  - " + f);
  process.exit(1);
}

// ---------------------------------------------------------------- write
const hash = createHash("sha256");
for (const p of [...files.keys()].sort()) { hash.update(p); hash.update("\0"); hash.update(files.get(p) ?? ""); hash.update("\0"); }
const version = hash.digest("hex").slice(0, 12);

// The folder is named after its content. One that is already there with every file at its size is
// left alone. Otherwise the files are written next to it and moved into place in one step.
const finalDir = path.join(OUT_ROOT, version);
const complete = async (): Promise<boolean> => {
  try {
    for (const [p, content] of files) if ((await stat(path.join(finalDir, p))).size !== Buffer.byteLength(content)) return false;
    return true;
  } catch { return false; }
};
if (!(await complete())) {
  const tmpDir = path.join(OUT_ROOT, `.tmp-${process.pid}`);
  await rm(tmpDir, { recursive: true, force: true });
  for (const [p, content] of files) {
    const full = path.join(tmpDir, p);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content);
  }
  await rm(finalDir, { recursive: true, force: true });
  await rename(tmpDir, finalDir);
}
// other versions and leftovers go last, when this version is in place
for (const name of await readdir(OUT_ROOT)) if (name !== version) await rm(path.join(OUT_ROOT, name), { recursive: true, force: true });

const index = {
  version,
  snapshot: manifest.fetched.slice(0, 10),
  chapters: chapters.map((c) => ({ id: c.id, name: c.name_simple, arabic: c.name_arabic, verses: c.verses_count, words: (wordCounts.get(c.id) ?? []).reduce((a, b) => a + b, 0) })),
  reciters: reports.map((r) => ({
    id: r.cfg.id, name: r.cfg.name, arabic: r.cfg.arabic, label: r.cfg.label, echo: r.cfg.echo,
    chapters: r.available,
    inexact: r.inexact.map((u) => u.chapter),
  })),
};
await writeIfChanged(INDEX_FILE, JSON.stringify(index) + "\n");

const bytes = [...files.values()].reduce((n, s) => n + Buffer.byteLength(s), 0);
console.log(`data compile: version ${version}, ${files.size} files, ${(bytes / 1e6).toFixed(1)} MB; ` + reports.map((r) => `reciter ${r.cfg.id}: ${r.available.length} surahs`).join(", "));
