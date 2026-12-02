// Step 3 of the data pipeline: turn the raw snapshot (data/raw, not in git) into compact source files (data/source, in git).
//
// Nothing is repaired here. Word timings are copied exactly as the API gave them, faults included,
// so that the compile step can be improved later without the API. Only the layout is made smaller.
//
// Usage: node scripts/data/make-source.mjs [rawDir=data/raw] [outDir=data/source]
import { mkdir, readFile, writeFile, readdir, rm } from "node:fs/promises";
import path from "node:path";

const rawDir = process.argv[2] ?? "data/raw";
const outDir = process.argv[3] ?? "data/source";
const readJson = async (p) => JSON.parse(await readFile(p, "utf8"));
const writeJson = async (p, v) => { await mkdir(path.dirname(p), { recursive: true }); await writeFile(p, JSON.stringify(v) + "\n"); };

const meta = await readJson(path.join(rawDir, "meta.json"));
const chapters = await readJson(path.join(rawDir, "chapters.json"));
if (chapters.length !== 114) throw new Error("expected 114 chapters");

await rm(outDir, { recursive: true, force: true });

// ---- chapters
await writeJson(path.join(outDir, "chapters.json"), chapters.map((c) => ({
  id: c.id,
  name_simple: c.name_simple,
  name_complex: c.name_complex,
  name_arabic: c.name_arabic,
  name_translated: c.translated_name?.name ?? null,
  verses_count: c.verses_count,
  revelation_place: c.revelation_place,
  revelation_order: c.revelation_order,
  bismillah_pre: c.bismillah_pre,
  pages: c.pages,
})));

// ---- words
// One array per word, in this order. "kind" is "w" for a word and "e" for the verse-end mark.
const WORD_FIELDS = ["kind", "text_uthmani", "text_qpc_hafs", "code_v2", "page_v2", "line_v2", "transliteration", "translation"];
let verseTotal = 0, wordTotal = 0;
for (const c of chapters) {
  const verses = await readJson(path.join(rawDir, "verses", `${c.id}.json`));
  if (verses.length !== c.verses_count) throw new Error(`surah ${c.id}: ${verses.length} verses in the snapshot, ${c.verses_count} in the chapter list`);
  const out = [];
  for (const v of verses) {
    verseTotal++;
    const words = [...v.words].sort((a, b) => a.position - b.position);
    words.forEach((w, i) => {
      if (w.position !== i + 1) throw new Error(`${v.verse_key}: word positions are not 1..n`);
      const last = i === words.length - 1;
      if ((w.char_type_name === "end") !== last) throw new Error(`${v.verse_key}: the verse-end mark is not exactly the last entry`);
      if (!last && w.char_type_name !== "word") throw new Error(`${v.verse_key}: unknown entry kind ${w.char_type_name}`);
      if (w.v2_page !== w.page_number || w.line_v2 !== w.line_number) throw new Error(`${v.verse_key}:${w.position}: page_number/line_number differ from v2_page/line_v2`);
      if (!last) wordTotal++;
    });
    out.push({
      n: v.verse_number,
      page: v.page_number,
      juz: v.juz_number,
      hizb: v.hizb_number,
      rub: v.rub_el_hizb_number,
      ruku: v.ruku_number,
      manzil: v.manzil_number,
      sajdah: v.sajdah_number,
      words: words.map((w) => [
        w.char_type_name === "end" ? "e" : "w",
        w.text_uthmani, w.text_qpc_hafs, w.code_v2, w.v2_page, w.line_v2,
        w.transliteration?.text ?? null, w.translation?.text ?? null,
      ]),
    });
  }
  await writeJson(path.join(outDir, "words", `${c.id}.json`), { chapter: c.id, word_fields: WORD_FIELDS, verses: out });
}

// ---- timings, exactly as given
const ids = (await readdir(path.join(rawDir, "recitations"))).map(Number).sort((a, b) => a - b);
const segmentTotals = {};
for (const id of ids) {
  let n = 0;
  for (const c of chapters) {
    const af = await readJson(path.join(rawDir, "recitations", String(id), `${c.id}.json`));
    for (const t of af.timestamps) n += t.segments?.length ?? 0;
    await writeJson(path.join(outDir, "timings", String(id), `${c.id}.json`), {
      reciter: id,
      chapter: c.id,
      audio_url: af.audio_url,
      file_size: af.file_size ?? null,
      format: af.format ?? null,
      // [verse_key, timestamp_from, timestamp_to, duration, segments]
      verses: af.timestamps.map((t) => [t.verse_key, t.timestamp_from, t.timestamp_to, t.duration, t.segments ?? []]),
    });
  }
  segmentTotals[id] = n;
}

// ---- how each audio file is encoded (from scripts/data/audio-headers.mjs)
const audio = {};
for (const id of ids) {
  const h = await readJson(path.join(rawDir, "audio-headers", `${id}.json`));
  audio[id] = {};
  for (const c of chapters) {
    const x = h[c.id];
    audio[id][c.id] = x.error ? { error: x.error } : { bytes: x.bytes, kbps: x.kbps, hz: x.hz, mono: x.mono, tag: x.tag, encoder: x.encoder };
  }
}
await writeJson(path.join(outDir, "audio-headers.json"), audio);

// ---- who the reciters are, as the API names them
const listA = (await readJson(path.join(rawDir, "recitations.json"))).recitations;
const listB = (await readJson(path.join(rawDir, "chapter_reciters.json"))).reciters;
const reciters = ids.map((id) => {
  const a = listA.find((r) => r.id === id), b = listB.find((r) => r.id === id);
  return {
    id,
    name: b?.name ?? a?.reciter_name ?? null,
    style: b?.style?.name ?? a?.style ?? null,
    in_recitations_list: Boolean(a),
    in_chapter_reciters_list: Boolean(b),
    segments: segmentTotals[id],
  };
});

await writeFile(path.join(outDir, "manifest.json"), JSON.stringify({
  format: 1,
  source: meta.api,
  fetched: meta.fetched,
  response_headers: meta.response_headers,
  counts: { chapters: chapters.length, verses: verseTotal, words: wordTotal },
  word_fields: WORD_FIELDS,
  reciters,
}, null, 1) + "\n");

console.log(`chapters ${chapters.length}, verses ${verseTotal}, words ${wordTotal}, reciters with timings ${ids.length}`);
