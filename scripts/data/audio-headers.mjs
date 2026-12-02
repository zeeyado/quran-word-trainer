// Step 2 of the data pipeline: read the first bytes of every chapter audio file and record how it is encoded.
//
// Why: browsers only seek exactly in an MP3 that is constant bitrate AND says so in an "Info" header.
// Measured 2026-12-02 in three browser engines: variable bitrate files ("Xing" header) land up to 20 s away
// from the asked position, and a file with no header drifts in Firefox.
// tests/browser/seek-accuracy.mjs measures where a seek lands for any one file.
//
// Usage: node scripts/data/audio-headers.mjs [rawDir=data/raw] [reciter ids, comma separated; default all]
// Writes <rawDir>/audio-headers/<id>.json. Safe to re-run: existing results are kept.
import { mkdir, readFile, writeFile, readdir, access } from "node:fs/promises";
import path from "node:path";
import { firstFrame, id3Size } from "./mp3.ts";

const rawDir = process.argv[2] ?? "data/raw";
const UA = "data-snapshot-script";
const exists = (p) => access(p).then(() => true, () => false);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ids = process.argv[3]
  ? process.argv[3].split(",").map(Number)
  : (await readdir(path.join(rawDir, "recitations"))).map(Number).sort((a, b) => a - b);

async function range(url, from, to) {
  for (let i = 0; i < 5; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Range: `bytes=${from}-${to}` } });
      if (res.status === 429 || res.status >= 500) { await sleep(1500 * (i + 1)); continue; }
      if (res.status !== 206 && res.status !== 200) return { status: res.status };
      const total = res.headers.get("content-range")?.split("/")[1] ?? res.headers.get("content-length");
      return { status: res.status, total: Number(total), bytes: new Uint8Array(await res.arrayBuffer()) };
    } catch (e) {
      if (i === 4) return { status: 0, error: String(e) };
      await sleep(1000 * (i + 1));
    }
  }
  return { status: 0, error: "retries exhausted" };
}

async function inspect(url) {
  let r = await range(url, 0, 8191);
  if (!r.bytes) return { url, error: `status ${r.status} ${r.error ?? ""}`.trim() };
  const b = r.bytes;
  const id3 = id3Size(b);
  let frame = id3 + 512 <= b.length ? firstFrame(b.subarray(id3)) : null;
  if (!frame) {
    const r2 = await range(url, id3, id3 + 8191);
    if (!r2.bytes) return { url, error: `status ${r2.status} ${r2.error ?? ""}`.trim() };
    frame = firstFrame(r2.bytes);
  }
  if (!frame) return { url, bytes: r.total, id3, error: "no MPEG audio frame in the first 8 kB after the ID3 tag" };
  return { url, bytes: r.total, id3, kbps: frame.kbps, hz: frame.hz, mono: frame.mono, tag: frame.tag, frames: frame.frames, encoder: frame.encoder };
}

await mkdir(path.join(rawDir, "audio-headers"), { recursive: true });
for (const id of ids) {
  const outFile = path.join(rawDir, "audio-headers", `${id}.json`);
  if (await exists(outFile)) { console.log(`reciter ${id}: already done`); continue; }
  const out = {};
  const chapters = Array.from({ length: 114 }, (_, i) => i + 1);
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < chapters.length) {
      const ch = chapters[next++];
      const af = JSON.parse(await readFile(path.join(rawDir, "recitations", String(id), `${ch}.json`), "utf8"));
      out[ch] = await inspect(af.audio_url);
      await sleep(40);
    }
  }));
  const tally = {};
  for (const ch of chapters) { const k = out[ch].error ? "error" : out[ch].tag ?? "none"; (tally[k] ??= []).push(ch); }
  await writeFile(outFile, JSON.stringify(out, null, 1));
  console.log(`reciter ${id}: ` + Object.entries(tally).map(([k, v]) => `${k} ${v.length}${k !== "Info" ? " (surahs " + v.join(",") + ")" : ""}`).join("; "));
}
