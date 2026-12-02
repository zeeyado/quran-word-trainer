// Make a copy of one chapter audio file in which browsers can seek exactly, and prove it lines up with the original.
//
// A file with no bitrate header is copied without re-encoding (the copy only gains the header).
// A variable bitrate file is re-encoded at a constant bitrate, the next standard rate at or above its average.
//
// Usage: node scripts/data/make-audio-copy.mjs <reciter id> <surah> [output folder, default public/audio]
// Needs ffmpeg and ffprobe. Downloads into data/raw/audio (not in git), writes <output folder>/<reciter>/<surah>.mp3.
// To use a copy, put it under public/audio and name it under "audio" for that reciter in data/reciters.json.
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { firstFrame, id3Size } from "./mp3.ts";

const [reciter, surah] = process.argv.slice(2, 4).map(Number);
const outRoot = process.argv[4] ?? "public/audio";
if (!reciter || !surah) { console.error("usage: node scripts/data/make-audio-copy.mjs <reciter id> <surah> [output folder]"); process.exit(2); }
const exists = (p) => access(p).then(() => true, () => false);
const src = JSON.parse(await readFile(`data/source/timings/${reciter}/${surah}.json`, "utf8"));
const rawDir = `data/raw/audio/${reciter}`;
const original = path.join(rawDir, `${surah}.mp3`);
const out = path.join(outRoot, String(reciter), `${surah}.mp3`);
await mkdir(rawDir, { recursive: true });
await mkdir(path.dirname(out), { recursive: true });

if (!(await exists(original))) {
  const res = await fetch(src.audio_url, { headers: { "User-Agent": "data-snapshot-script" } });
  if (!res.ok) { console.error(`download failed: ${res.status}`); process.exit(1); }
  await writeFile(original, Buffer.from(await res.arrayBuffer()));
}

const facts = async (file) => {
  const b = await readFile(file);
  const id3 = id3Size(b);
  const f = firstFrame(b.subarray(id3, id3 + 8192));
  const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration,bit_rate", "-of", "csv=p=0", file], { encoding: "utf8" }).trim().split(",");
  return { bytes: b.length, tag: f?.tag ?? null, kbps: f?.kbps, hz: f?.hz, mono: f?.mono, seconds: Number(probe[0]), avgKbps: Number(probe[1]) / 1000 };
};
const before = await facts(original);
console.log(`original: ${before.bytes} bytes, header ${before.tag ?? "none"}, ${before.seconds.toFixed(3)} s, average ${before.avgKbps.toFixed(1)} kbit/s, ${before.hz} Hz ${before.mono ? "mono" : "stereo"}`);

const ff = (args) => execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: ["ignore", "inherit", "inherit"] });
let how;
if (before.tag === null) {
  ff(["-i", original, "-c:a", "copy", "-map_metadata", "-1", out]);
  how = "copied without re-encoding";
  if ((await facts(out)).tag !== "Info") how = null; // not constant bitrate after all
}
if (before.tag !== null || how === null) {
  const RATES = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const rate = RATES.find((r) => r >= Math.floor(before.avgKbps)) ?? 320;
  ff(["-i", original, "-c:a", "libmp3lame", "-b:a", `${rate}k`, "-ar", String(before.hz), "-ac", before.mono ? "1" : "2", "-map_metadata", "-1", out]);
  how = `re-encoded at a constant ${rate} kbit/s`;
}
const after = await facts(out);
console.log(`copy:     ${after.bytes} bytes, header ${after.tag ?? "none"}, ${after.seconds.toFixed(3)} s, ${how}`);
if (after.tag !== "Info") { console.error("the copy has no Info header"); process.exit(1); }

// Does the copy play the same sound at the same time? Decode both and compare ten windows along the file.
const decode = (file) => {
  const b = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { maxBuffer: 1 << 30 });
  return new Int16Array(b.buffer, b.byteOffset, b.byteLength >> 1);
};
const A = decode(original), B = decode(out);
const W = 16000, SEARCH = 4000; // 2 s windows, search half a second either way
let worst = 0, weakest = 1, measured = 0;
for (let k = 0; k < 10; k++) {
  const a0 = Math.round((0.04 + 0.92 * k / 9) * (A.length - W));
  let ea = 0; for (let i = 0; i < W; i++) ea += A[a0 + i] * A[a0 + i];
  if (ea / W < 2000) continue; // silence
  let best = -2, lag = 0;
  for (let d = -SEARCH; d <= SEARCH; d++) {
    const b0 = a0 + d; if (b0 < 0 || b0 + W > B.length) continue;
    let dot = 0, eb = 0;
    for (let i = 0; i < W; i += 2) { dot += A[a0 + i] * B[b0 + i]; eb += B[b0 + i] * B[b0 + i]; }
    const c = dot / Math.sqrt((ea / 2) * eb + 1e-9);
    if (c > best) { best = c; lag = d; }
  }
  measured++;
  worst = Math.max(worst, Math.abs(lag) / 8);
  weakest = Math.min(weakest, best);
}
console.log(`alignment: ${measured} windows compared; largest shift between original and copy ${worst.toFixed(1)} ms; weakest match ${weakest.toFixed(3)} (1 = identical)`);
console.log(`wrote ${out}`);
