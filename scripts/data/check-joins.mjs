// Checks the verse spans of one reciter against the sound.
//
// Some recordings are put together from one clip per verse, with a moment of digital silence at every
// join (seen in the al-Afasy files, reciter 7). Where that holds, every verse start in the timing data
// should sit on or just after such a join. This script downloads the audio, finds the joins, and for
// every verse start says how far the nearest join is. It sets no pass mark: it counts the distances
// and lists every verse start that is more than 200 ms from a join, for a person to look at.
//
// Usage: node scripts/data/check-joins.mjs <reciter id> [surahs, comma separated or a-b; default 1-114]
// Needs ffmpeg. Audio goes to data/raw/audio/<reciter>/ (not in git).
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

const reciter = Number(process.argv[2]);
if (!reciter) { console.error("usage: node scripts/data/check-joins.mjs <reciter id> [surahs]"); process.exit(2); }
const arg = process.argv[3] ?? "1-114";
const surahs = arg.includes("-") ? Array.from({ length: Number(arg.split("-")[1]) - Number(arg.split("-")[0]) + 1 }, (_, i) => Number(arg.split("-")[0]) + i) : arg.split(",").map(Number);
const exists = (p) => access(p).then(() => true, () => false);
const dir = `data/raw/audio/${reciter}`;
await mkdir(dir, { recursive: true });

const FRAME = 80;       // 10 ms at 8 kHz
const SILENT_DB = 20;   // digital silence is 0 dB on this scale; the quietest speech seen was above 40

function decode(file) {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { stdio: ["ignore", "pipe", "inherit"] });
    const joins = [];
    let rest = Buffer.alloc(0), frame = 0, open = -1;
    ff.stdout.on("data", (chunk) => {
      const buf = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      const n = Math.floor(buf.length / (FRAME * 2));
      for (let f = 0; f < n; f++) {
        let e = 0;
        for (let j = 0; j < FRAME; j++) { const v = buf.readInt16LE((f * FRAME + j) * 2); e += v * v; }
        const quiet = 10 * Math.log10(e / FRAME + 1) < SILENT_DB;
        if (quiet && open < 0) open = frame;
        if (!quiet && open >= 0) { joins.push([open * 10, frame * 10]); open = -1; }
        frame++;
      }
      rest = buf.subarray(n * FRAME * 2);
    });
    ff.on("error", reject);
    ff.on("close", () => { if (open >= 0) joins.push([open * 10, frame * 10]); resolve({ joins, ms: frame * 10 }); });
  });
}

const BUCKETS = [0, 50, 200, 1000];
const counts = [0, 0, 0, 0, 0]; // on a join, up to 50 ms, up to 200 ms, up to 1 s, more
let verses = 0, checked = 0;
const noJoins = [], far = [], failed = [];
for (const ch of surahs) {
  const src = JSON.parse(await readFile(`data/source/timings/${reciter}/${ch}.json`, "utf8"));
  const file = path.join(dir, `${ch}.mp3`);
  if (!(await exists(file))) {
    const res = await fetch(src.audio_url, { headers: { "User-Agent": "data-snapshot-script" } });
    if (!res.ok) { failed.push(`surah ${ch}: download failed (${res.status})`); continue; }
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
  }
  const { joins, ms } = await decode(file);
  // silence at the very start and end of the file is not a verse join
  const inner = joins.filter(([s, e]) => s > 0 && e < ms);
  const starts = src.verses.slice(1).map((v) => ({ key: v[0], at: v[1] }));
  verses += starts.length;
  const nearest = (at) => { let best = null; for (const [s, e] of inner) { const d = at < s ? s - at : at > e ? at - e : 0; if (best === null || d < best.d) best = { d, s, e }; } return best; };
  // a recording made in one piece has no joins at verse starts (a silence may still sit at its end)
  if (!starts.some((v) => { const n = nearest(v.at); return n !== null && n.d <= BUCKETS[2]; })) { if (starts.length) noJoins.push(ch); continue; }
  for (const v of starts) {
    const best = nearest(v.at);
    checked++;
    counts[best.d === 0 ? 0 : best.d <= BUCKETS[1] ? 1 : best.d <= BUCKETS[2] ? 2 : best.d <= BUCKETS[3] ? 3 : 4]++;
    if (best.d > BUCKETS[2]) far.push(`${v.key}: the span starts at ${v.at} ms, the nearest join is ${best.s} to ${best.e} ms (${best.d} ms away)`);
  }
  process.stderr.write(`surah ${ch} done\n`);
}
console.log(`reciter ${reciter}, surahs ${arg}: ${verses} verse starts (every verse but the first of each surah)`);
console.log(`surahs with no join of digital silence at any verse start, where this check says nothing: ${noJoins.length ? noJoins.join(", ") : "none"}`);
console.log(`verse starts checked: ${checked}. Distance from the span start to the nearest join:`);
console.log(`  on the join: ${counts[0]}`);
console.log(`  up to 50 ms: ${counts[1]}`);
console.log(`  51 to 200 ms: ${counts[2]}`);
console.log(`  201 ms to 1 s: ${counts[3]}`);
console.log(`  more than 1 s: ${counts[4]}`);
for (const l of failed) console.log(l);
if (far.length) { console.log("verse starts more than 200 ms from a join:"); for (const l of far) console.log("  " + l); }
