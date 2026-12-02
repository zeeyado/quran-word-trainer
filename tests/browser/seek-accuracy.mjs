// Measures where a browser really lands when it is asked to seek in an audio file.
//
// For each asked position a fresh <audio> element is made, set to that position and played, the way the
// app does it. What comes out of the element is recorded and matched against a reference decode of the
// same file (ffmpeg), which says what part of the file was really heard. "Heard minus reported" is how
// far the sound is from where the element's clock says it is. A file that can be started exactly
// anywhere gives the same small number at every position; a variable bitrate file gives numbers that
// change with the position, up to seconds.
//
// Usage: node tests/browser/seek-accuracy.mjs <chromium|webkit|firefox> <file.mp3> [positions in seconds, comma separated]
// Needs ffmpeg. Without positions, five are taken along the file.
import { chromium, webkit, firefox } from "playwright-core";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { stat, open } from "node:fs/promises";

const [engine = "chromium", file, positions] = process.argv.slice(2);
if (!file) { console.error("usage: node tests/browser/seek-accuracy.mjs <chromium|webkit|firefox> <file.mp3> [seconds,...]"); process.exit(2); }
const PORT = 4176;
const CAPTURE_SECONDS = 4.2;
const WINDOWS = [0.8, 1.4, 2.0, 2.6, 3.2]; // where in the recording the 0.75 s matching windows start

const PAGE = `<!doctype html><meta charset="utf-8"><body><button id="go">go</button><script>
let ctx = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function runOne({ T, seconds }) {
  ctx = ctx || new AudioContext({ sampleRate: 48000 });
  ctx.resume();
  const a = new Audio(); a.preload = "auto"; a.src = "/a.mp3";
  const src = ctx.createMediaElementSource(a);
  const proc = ctx.createScriptProcessor(2048, 1, 1);
  const rec = { t: [], buf: [] };
  proc.onaudioprocess = (e) => { rec.t.push(a.currentTime); rec.buf.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  src.connect(proc); proc.connect(ctx.destination);
  if (T !== null) a.currentTime = T;
  return a.play().then(async () => {
    await new Promise((r) => { const chk = () => (!a.paused && a.readyState >= 3 && a.currentTime > (T ?? 0) + 0.05 ? r() : setTimeout(chk, 20)); chk(); });
    rec.t.length = 0; rec.buf.length = 0;
    await sleep(seconds * 1000);
    a.pause();
    const n = rec.buf.length * 2048; const flat = new Float32Array(n); let o = 0; for (const b of rec.buf) { flat.set(b, o); o += b.length; }
    const m = Math.floor(n / 6); const i16 = new Int16Array(m);
    for (let i = 0; i < m; i++) { let s = 0; for (let k = 0; k < 6; k++) s += flat[i * 6 + k]; i16[i] = Math.max(-32768, Math.min(32767, Math.round((s / 6) * 32767))); }
    const u8 = new Uint8Array(i16.buffer); let bin = ""; for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 8192));
    const res = { T, times: rec.t.slice(), b64: btoa(bin), duration: a.duration };
    src.disconnect(); proc.disconnect(); a.removeAttribute("src"); a.load();
    return res;
  });
}
document.getElementById("go").addEventListener("click", () => { window.__result = null; runOne(window.__job).then((r) => (window.__result = r), (e) => (window.__result = { error: String(e) })); });
</script></body>`;

const size = (await stat(file)).size;
const server = http.createServer(async (req, res) => {
  if (!req.url.startsWith("/a.mp3")) { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(PAGE); return; }
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
  let start = 0, end = size - 1, code = 200;
  if (m) { if (m[1] !== "") { start = Number(m[1]); if (m[2] !== "") end = Math.min(size - 1, Number(m[2])); } else if (m[2] !== "") start = size - Number(m[2]); code = 206; }
  const headers = { "content-type": "audio/mpeg", "accept-ranges": "bytes", "content-length": end - start + 1, "cache-control": "no-store" };
  if (code === 206) headers["content-range"] = `bytes ${start}-${end}/${size}`;
  res.writeHead(code, headers);
  const fh = await open(file, "r"); const stream = fh.createReadStream({ start, end }); stream.pipe(res); stream.on("close", () => fh.close());
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], { maxBuffer: 1 << 30 });
const ref = new Int16Array(raw.buffer, raw.byteOffset, raw.byteLength >> 1);
const seconds = ref.length / 8000;
const asked = positions ? positions.split(",").map(Number) : [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => Math.round(f * seconds * 10) / 10);

function scan(cap, centre, half, lagStep, inner) {
  const W = 6000; let e = 0; for (let i = 0; i < W; i += inner) e += cap[i] * cap[i];
  const best = { corr: -1, at: 0 };
  for (let lag = Math.max(0, centre - half); lag <= Math.min(ref.length - W, centre + half); lag += lagStep) {
    let s = 0, er = 0;
    for (let i = 0; i < W; i += inner) { const r = ref[lag + i]; s += cap[i] * r; er += r * r; }
    const c = s / Math.sqrt(e * er + 1);
    if (c > best.corr) { best.corr = c; best.at = lag; }
  }
  return best;
}
function heardAt(cap, reportedSec) {
  let e = 0; for (let i = 0; i < 6000; i++) e += cap[i] * cap[i];
  if (e < 6000 * 2500) return null; // too quiet to match
  const centre = Math.round(reportedSec * 8000);
  let b = scan(cap, centre, 24000, 2, 2); // 3 s either way
  if (b.corr < 0.5) b = scan(cap, scan(cap, centre, 720000, 3, 5).at, 400, 1, 2); // else 90 s either way, coarse, then fine
  return b.corr > 0.5 ? b.at / 8000 : null;
}

const browser = engine === "webkit" ? await webkit.launch()
  : engine === "firefox" ? await firefox.launch({ channel: "moz-firefox", firefoxUserPrefs: { "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0 } })
  : await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await (await browser.newContext()).newPage();
await page.goto(`http://127.0.0.1:${PORT}/`);
console.log(`# ${engine} ${browser.version()}  ${file}  (${seconds.toFixed(1)} s)`);
let base = null, worst = 0;
for (const T of [null, ...asked]) {
  await page.evaluate((job) => { window.__job = job; window.__result = null; }, { T, seconds: CAPTURE_SECONDS });
  await page.click("#go");
  await page.waitForFunction(() => window.__result !== null, null, { timeout: 90000 });
  const r = await page.evaluate(() => window.__result);
  if (r.error) { console.log(`  ${T === null ? "from the start" : "seek to " + T + " s"}: FAILED ${r.error}`); continue; }
  const buf = Buffer.from(r.b64, "base64");
  const cap = new Int16Array(buf.buffer, buf.byteOffset, buf.length >> 1);
  const errs = [];
  for (const w of WINDOWS) {
    const i0 = Math.round(w * 8000);
    if (i0 + 6000 > cap.length) continue;
    const block = Math.min(r.times.length - 1, Math.floor((i0 * 6) / 2048));
    const reported = r.times[block] + ((i0 * 6) % 2048) / 48000;
    const at = heardAt(cap.subarray(i0, i0 + 6000), reported);
    if (at !== null) errs.push((at - reported) * 1000);
  }
  errs.sort((a, b) => a - b);
  const med = errs.length ? errs[Math.floor(errs.length / 2)] : null;
  if (T === null) base = med;
  const vsStart = T !== null && med !== null && base !== null ? med - base : null;
  if (vsStart !== null) worst = Math.max(worst, Math.abs(vsStart));
  console.log(`  ${T === null ? "from the start      " : ("seek to " + T + " s").padEnd(20)} heard minus reported: ${med === null ? "no match" : med.toFixed(0) + " ms"}${vsStart !== null ? `   against playing from the start: ${vsStart.toFixed(0)} ms` : ""}`);
}
console.log(`  largest seek error against playing from the start: ${worst.toFixed(0)} ms`);
await browser.close();
server.close();
