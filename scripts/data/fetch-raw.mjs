// Step 1 of the data pipeline: take a raw snapshot of what the Quran.com API v4 serves.
//
// The API carries a Deprecation header (seen 2026-12-01). Once it is switched off this
// snapshot is the only copy of the word data and the word timings, so it is taken wide:
// more word fields than the app uses today, and every reciter that has timing segments.
//
// Usage: node scripts/data/fetch-raw.mjs [outDir=data/raw]
// Safe to re-run: files that already exist are not fetched again.
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";

const outDir = process.argv[2] ?? "data/raw";
const API = "https://api.quran.com/api/v4";
const WORD_FIELDS = [
  "text_uthmani", "text_uthmani_simple", "text_qpc_hafs", "text_imlaei", "text_indopak",
  "code_v2", "v2_page", "line_v2", "code_v1", "v1_page", "line_v1",
  "page_number", "line_number", "location", "audio_url",
];
const PROBE_MAX = 250; // reciter ids are probed from 1 to this number
const UA = "data-snapshot-script";

const exists = (p) => access(p).then(() => true, () => false);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = async (p) => JSON.parse(await readFile(p, "utf8"));
const writeJson = async (p, v) => { await mkdir(path.dirname(p), { recursive: true }); await writeFile(p, JSON.stringify(v)); };

let requests = 0;
let seenHeaders = null;
async function get(url, tries = 5) {
  for (let i = 0; i < tries; i++) {
    try {
      requests++;
      const res = await fetch(url, { headers: { "User-Agent": UA } });
      if (!seenHeaders) {
        seenHeaders = {};
        for (const h of ["deprecation", "sunset", "link"]) seenHeaders[h] = res.headers.get(h);
      }
      if (res.status === 429 || res.status >= 500) { await sleep(1500 * (i + 1)); continue; }
      if (!res.ok) return { status: res.status, body: null };
      return { status: res.status, body: await res.json() };
    } catch (e) {
      if (i === tries - 1) return { status: 0, body: null, error: String(e) };
      await sleep(1000 * (i + 1));
    }
  }
  return { status: 0, body: null, error: "retries exhausted" };
}

async function pool(jobs, width = 4) {
  let next = 0;
  await Promise.all(Array.from({ length: width }, async () => {
    while (next < jobs.length) { await jobs[next++](); await sleep(50); }
  }));
}

const failures = [];
async function once(file, url, pick = (b) => b) {
  const p = path.join(outDir, file);
  if (await exists(p)) return readJson(p);
  const r = await get(url);
  if (!r.body) { failures.push(`${file}: status ${r.status} ${r.error ?? ""}`); return null; }
  const v = pick(r.body);
  await writeJson(p, v);
  return v;
}

await mkdir(outDir, { recursive: true });
const t0 = Date.now();

const chapters = await once("chapters.json", `${API}/chapters?language=en`, (b) => b.chapters);
await once("recitations.json", `${API}/resources/recitations?language=en`);
await once("chapter_reciters.json", `${API}/resources/chapter_reciters?language=en`);
if (!chapters || chapters.length !== 114) throw new Error("chapter list missing or not 114 long");

// Which reciter ids have timing segments? The two lists above disagree, so every id is asked.
const probeFile = path.join(outDir, "probe.json");
let probe = (await exists(probeFile)) ? await readJson(probeFile) : null;
if (!probe) {
  probe = {};
  const jobs = [];
  for (let id = 1; id <= PROBE_MAX; id++) jobs.push(async () => {
    const r = await get(`${API}/chapter_recitations/${id}/1?segments=true`);
    const af = r.body?.audio_file;
    const segs = af?.timestamps?.reduce((n, t) => n + (t.segments?.length ?? 0), 0) ?? 0;
    probe[id] = { status: r.status, audio_url: af?.audio_url ?? null, segments: segs };
  });
  await pool(jobs);
  await writeJson(probeFile, probe);
}
const reciters = Object.keys(probe).map(Number).filter((id) => probe[id].segments > 0).sort((a, b) => a - b);
console.log(`reciter ids with segments for surah 1: ${reciters.join(", ")}`);

const jobs = [];
for (const ch of chapters) {
  jobs.push(async () => {
    const p = path.join(outDir, "verses", `${ch.id}.json`);
    if (await exists(p)) return;
    const all = [];
    let page = 1, total = 1;
    while (page <= total) {
      const r = await get(`${API}/verses/by_chapter/${ch.id}?language=en&words=true&word_fields=${WORD_FIELDS.join(",")}&per_page=50&page=${page}`);
      if (!r.body) { failures.push(`verses/${ch.id} page ${page}: status ${r.status} ${r.error ?? ""}`); return; }
      all.push(...r.body.verses);
      total = r.body.pagination.total_pages;
      page++;
    }
    if (all.length !== ch.verses_count) { failures.push(`verses/${ch.id}: got ${all.length} verses, chapter list says ${ch.verses_count}`); return; }
    await writeJson(p, all);
  });
  for (const id of reciters) jobs.push(() =>
    once(path.join("recitations", String(id), `${ch.id}.json`), `${API}/chapter_recitations/${id}/${ch.id}?segments=true`, (b) => b.audio_file));
}
await pool(jobs);

await writeJson(path.join(outDir, "meta.json"), {
  fetched: new Date().toISOString(),
  api: API,
  word_fields: WORD_FIELDS,
  response_headers: seenHeaders,
  reciters_with_segments: reciters,
  failures,
});
console.log(`requests made this run: ${requests}; seconds: ${((Date.now() - t0) / 1000).toFixed(0)}; failures: ${failures.length}`);
for (const f of failures) console.log("  FAILED " + f);
process.exit(failures.length ? 1 : 0);
