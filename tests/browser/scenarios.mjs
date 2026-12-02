// Drives the built app in a real browser and checks what a visitor would see and hear.
//
// Usage: npm run build, then
//   node tests/browser/scenarios.mjs [chromium|webkit|firefox] [comma list of scenario names]
// Needs the browsers of this playwright-core version (npx playwright-core install chromium webkit);
// firefox uses the Firefox installed on the machine.
//
// Surah 1 with reciter 7 plays from a local file, so most scenarios need no network.
// Page fonts and the other audio files come from their own hosts and need the network.
import { chromium, webkit, firefox } from "playwright-core";
import { readdir, readFile } from "node:fs/promises";
import { serve } from "./serve.mjs";

const engineName = process.argv[2] ?? "chromium";
const only = process.argv[3] ? process.argv[3].split(",") : null;
const PORT = 4174; // not 4190: WebKit and Firefox refuse that port
const URL_ = `http://127.0.0.1:${PORT}/quran-word-trainer/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let server = await serve(PORT, "dist");
const version = (await readdir("dist/data"))[0];
const readData = async (p) => JSON.parse(await readFile(`dist/data/${version}/${p}`, "utf8"));
const words1 = await readData("words/1.json");
const timings1 = await readData("timings/7/1.json");
// flat list for surah 1, reciter 7: [start, end, text of the words shown]
const steps1 = [];
timings1.verses.forEach(([, , list], v) => {
  for (const [start, end, first, last = first] of list) {
    steps1.push({ start, end, verse: v + 1, first, last, text: words1.verses[v].w.slice(first - 1, last).map((w) => w[0]).join(" ") });
  }
});
const expectedAt = (ms) => { let f = steps1[0]; for (const s of steps1) if (s.start <= ms) f = s; return f; };

const browser = engineName === "webkit" ? await webkit.launch()
  : engineName === "firefox" ? await firefox.launch({ channel: "moz-firefox" })
  : await chromium.launch({ args: ["--autoplay-policy=document-user-activation-required"] });

const results = [];
async function scenario(name, fn, opts = {}) {
  if (only && !only.includes(name)) return;
  const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 1100, height: 800 }, serviceWorkers: opts.serviceWorker ? "allow" : "block" });
  const page = await ctx.newPage();
  const errors = [], requests = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", (r) => requests.push(r.url()));
  // keep hold of every audio element the app makes, so the test can read its clock
  await page.addInitScript(() => {
    const Real = window.Audio;
    window.__audios = [];
    window.__seeks = 0;
    window.Audio = function (...a) { const el = new Real(...a); el.addEventListener("seeking", () => { window.__seeks++; }); window.__audios.push(el); return el; };
    window.Audio.prototype = Real.prototype;
    // note the moment the "Your turn" badge comes and goes, with the audio clock at that moment
    // (asking from outside is too slow: the driver looks only every half second after a while)
    window.__turns = [];
    const look = () => {
      const on = !!document.querySelector(".badge--turn");
      if (on === (window.__turns.at(-1)?.on ?? false)) return;
      const a = window.__audios.at(-1);
      window.__turns.push({ on, at: performance.now(), audioMs: a ? a.currentTime * 1000 : null, paused: a ? a.paused : null });
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true });
  });
  page.setDefaultTimeout(15000);
  process.stderr.write(`${name} ... `);
  try {
    const detail = await fn({ page, ctx, errors, requests });
    results.push(["PASS", name, detail ?? ""]);
  } catch (e) {
    results.push(["FAIL", name, String(e?.message ?? e).split("\n")[0]]);
  }
  process.stderr.write(`${results.at(-1)[0]}\n`);
  await ctx.close();
}

// ---- what is on the page
const ui = (page) => ({
  current: () => page.evaluate(() => [...document.querySelectorAll(".stage .w--current")].map((e) => e.dataset.text).join(" ")),
  shown: () => page.evaluate(() => [...document.querySelectorAll(".stage .w")].length),
  ref: () => page.evaluate(() => document.querySelector(".stage__ref")?.textContent ?? ""),
  mainLabel: () => page.evaluate(() => document.querySelector(".app .round--main")?.getAttribute("aria-label") ?? ""),
  audio: () => page.evaluate(() => { const a = window.__audios.at(-1); return a ? { t: a.currentTime * 1000, paused: a.paused, src: a.src, n: window.__audios.length } : null; }),
  ready: () => page.waitForSelector(".stage .w--current", { timeout: 15000 }),
  main: () => page.click(".app .round--main"),
  byLabel: (label) => page.click(`[aria-label="${label}"]`),
});
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
async function until(fn, what, ms = 8000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for: ${what}`);
    await sleep(40);
  }
}
async function openSettings(page) { await page.click('.app [aria-label="Settings"]'); await page.waitForSelector("dialog.sheet[open]"); }
async function closeSettings(page) { await page.click('[aria-label="Close settings"]'); await page.waitForSelector("dialog.sheet:not([open])", { state: "attached" }); }
async function setMode(page, label) { await page.click(`.app .segmented button:has-text("${label}")`); }
const VIEW = { verse: "The whole verse, the word marked", context: "The word with its neighbours", word: "One word at a time" };
async function setView(page, view) { await page.click(`.app [aria-label="${VIEW[view]}"]`); }

// ---------------------------------------------------------------- scenarios

await scenario("load", async ({ page, errors, requests }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  assert((await u.current()) === steps1[0].text, `first word is "${await u.current()}", expected "${steps1[0].text}"`);
  const counts = await page.evaluate(() => [document.querySelectorAll(".surah-selector option").length, document.querySelectorAll(".reciter-selector option").length]);
  assert(counts[0] === 114, `surah list has ${counts[0]} entries`);
  const api = requests.filter((r) => r.includes("api.quran.com"));
  assert(api.length === 0, `${api.length} requests went to the Quran.com API`);
  assert(errors.length === 0, `page errors: ${errors.join(" | ")}`);
  return `first word shown, ${counts[0]} surahs, ${counts[1]} reciters, 0 requests to the API, 0 page errors`;
});

await scenario("listen-in-step", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  const t0 = Date.now();
  await u.main();
  await until(async () => { const a = await u.audio(); return a && !a.paused && a.t > 0; }, "sound to start");
  const startedMs = Date.now() - t0;
  let samples = 0, wrong = 0; const bad = [];
  const end = Date.now() + 14000;
  while (Date.now() < end) {
    const [a, cur] = await Promise.all([u.audio(), u.current()]);
    if (!a || a.paused) break;
    // the page is read a moment after the clock, so a word that began within the last 120 ms may not be up yet
    const want = new Set([expectedAt(a.t).text, expectedAt(a.t - 120).text, expectedAt(a.t + 60).text]);
    samples++;
    if (!want.has(cur)) { wrong++; if (bad.length < 3) bad.push(`at ${Math.round(a.t)} ms showed "${cur}"`); }
    await sleep(150);
  }
  assert(samples > 40, `only ${samples} samples`);
  assert(wrong === 0, `${wrong} of ${samples} samples showed a word other than the one being said: ${bad.join("; ")}`);
  return `sound started ${startedMs} ms after the press; ${samples} samples over 14 s, 0 out of step`;
});

await scenario("pause-resume", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await u.main();
  await until(async () => (await u.audio())?.t > 7000, "ayah 2 to be reached", 12000);
  await u.main();
  const a1 = await u.audio(), w1 = await u.current();
  await sleep(500);
  const a2 = await u.audio();
  assert(a2.paused && Math.abs(a2.t - a1.t) < 60, "the sound did not stop on pause");
  assert((await u.mainLabel()) === "Play", `main button says "${await u.mainLabel()}" while paused`);
  await u.main();
  await sleep(300);
  const a3 = await u.audio();
  const st = expectedAt(a1.t);
  assert(!a3.paused, "the sound did not resume");
  assert(a3.t >= st.start - 5 && a3.t < st.start + 1200, `resumed at ${Math.round(a3.t)} ms, the word shown began at ${st.start} ms`);
  return `paused on "${w1}", resumed from the start of that word (${st.start} ms)`;
});

await scenario("focus-while-loading", async ({ page, errors }) => {
  // the old version went blank when focus mode was opened before the data had arrived
  await page.route("**/data/**/words/1.json", async (route) => { await sleep(1500); await route.continue(); });
  await page.goto(URL_);
  // the key handler is attached just after the first paint; wait one frame so the press is not lost
  await page.waitForSelector(".stage__status");
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))));
  await page.keyboard.press("f");
  await page.waitForSelector(".focus");
  const during = await page.evaluate(() => document.querySelector(".focus")?.textContent ?? "");
  await page.waitForSelector(".focus .w--current", { timeout: 15000 });
  assert(!(await page.$(".crash")), "the page crashed");
  assert(errors.length === 0, `page errors: ${errors.join(" | ")}`);
  await page.keyboard.press("Escape");
  await page.waitForSelector(".focus", { state: "detached" });
  return `focus mode opened while loading showed "${during.trim().slice(0, 40)}", then the word; Escape closed it`;
});

await scenario("load-failure-and-retry", async ({ page }) => {
  let block = true;
  await page.route("**/data/**/words/2.json", (route) => (block ? route.abort() : route.continue()));
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await page.selectOption(".surah-selector", "2");
  await page.waitForSelector(".notice--problem");
  const msg = await page.evaluate(() => document.querySelector(".notice--problem span")?.textContent ?? "");
  assert((await u.shown()) === 0, "words of the previous surah are still shown under the new surah");
  block = false;
  await page.click(".notice--problem button");
  await u.ready();
  const w = await u.current(), ref = await u.ref();
  assert(ref === "2:1", `after retry the reference is ${ref}`);
  return `failure shown as "${msg}", no old words left on screen; after "Try again" surah 2 opens at ${ref} (${w})`;
});

await scenario("audio-failure", async ({ page }) => {
  await page.route("**/*.mp3", (route) => route.abort());
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await u.main();
  await page.waitForSelector(".notice--problem", { timeout: 10000 });
  const msg = await page.evaluate(() => document.querySelector(".notice--problem span")?.textContent ?? "");
  assert((await u.mainLabel()) === "Play", `main button says "${await u.mainLabel()}" after the sound failed`);
  return `message "${msg}", button back to Play`;
});

await scenario("settings-kept", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await openSettings(page);
  await page.click('dialog .check:has-text("Transliteration") input');
  await page.selectOption('dialog select:near(:text("Play them"))', "3");
  await closeSettings(page);
  await setView(page, "word");
  await page.fill(".app .speed input", "0.75");
  await setMode(page, "My pace");
  await page.reload();
  await u.ready();
  const got = await page.evaluate(() => ({
    view: document.querySelector(".stage")?.dataset.view,
    speed: document.querySelector(".app .speed input")?.value,
    mode: document.querySelector(".app .segmented .active")?.textContent,
    stored: JSON.parse(localStorage.getItem("qwt-settings")),
  }));
  assert(got.view === "word" && got.speed === "0.75" && got.mode === "My pace" && got.stored.showTransliteration === true && got.stored.repeat === 3, `after reload: ${JSON.stringify(got)}`);
  return "view, speed, way of practising, transliteration and repeat count all kept over a reload";
});

await scenario("place-kept", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await page.selectOption('[aria-label="Go to ayah"]', "5");
  await until(async () => (await u.ref()) === "1:5", "ayah 5");
  await u.byLabel("Next word");
  const w = await u.current();
  await page.reload();
  await u.ready();
  assert((await u.ref()) === "1:5" && (await u.current()) === w, `after reload: ${await u.ref()} "${await u.current()}"`);
  return `reload came back to 1:5, word "${w}"`;
});

await scenario("reciter-change-keeps-place", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await u.main();
  await until(async () => (await u.ref()) === "1:3", "ayah 3", 15000);
  const before = await u.current();
  await page.selectOption(".reciter-selector", "12");
  await sleep(150);
  const old = await page.evaluate(() => window.__audios[0].paused);
  await u.ready();
  const ref = await u.ref(), after = await u.current();
  assert(old, "the first reciter kept playing after the change");
  assert(ref === "1:3" && after === before, `after the change: ${ref} "${after}", before: "${before}"`);
  assert((await u.mainLabel()) === "Play", "the page still says it is playing");
  return `changed reciter at 1:3 "${before}": old sound stopped, same word shown, ready to play`;
});

await scenario("range-and-repeat", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await openSettings(page);
  await page.selectOption('[aria-label="First ayah to practise"]', "2");
  await page.selectOption('[aria-label="Last ayah to practise"]', "2");
  await page.selectOption('dialog select:near(:text("Play them"))', "2");
  await closeSettings(page);
  await page.fill(".app .speed input", "2");
  const v2 = steps1.filter((s) => s.verse === 2);
  const t0 = Date.now();
  await u.main();
  const refs = new Set(); let rounds = new Set();
  await until(async () => {
    refs.add(await u.ref());
    const p = await page.evaluate(() => document.querySelector(".app .progress")?.textContent ?? "");
    const m = /round (\d+)/.exec(p); if (m) rounds.add(m[1]);
    return (await u.mainLabel()) === "Play";
  }, "playback to end", 20000);
  const took = Date.now() - t0;
  const a = await u.audio();
  const span = (v2.at(-1).end - v2[0].start) / 2; // at speed 2
  assert([...refs].every((r) => r === "1:2"), `words outside the range were shown: ${[...refs].join(", ")}`);
  assert(rounds.has("1") && rounds.has("2"), `rounds seen: ${[...rounds].join(", ")}`);
  assert(took > 2 * span - 300 && took < 2 * span + 2500, `two rounds of ${Math.round(span)} ms took ${took} ms`);
  assert(a.paused && Math.abs(a.t - v2.at(-1).end) < 350, `sound stopped at ${Math.round(a.t)} ms, the ayah ends at ${v2.at(-1).end} ms`);
  // pressing play after the end starts the range again
  await u.main();
  await until(async () => !(await u.audio()).paused, "play again");
  const b = await u.audio();
  assert(Math.abs(b.t - v2[0].start) < 800, `play after the end began at ${Math.round(b.t)} ms, the range begins at ${v2[0].start} ms`);
  return `ayah 2 twice at 2x: only 1:2 shown, rounds 1 and 2, took ${took} ms for 2 x ${Math.round(span)} ms, stopped ${Math.round(a.t - v2.at(-1).end)} ms after the ayah's end; play again starts at the range start`;
});

await scenario("read-first", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await openSettings(page);
  await page.click('dialog .check:has-text("Transliteration") input');
  await page.fill('dialog .field:has-text("Wait before the sound") input', "1");
  await closeSettings(page);
  await setMode(page, "Read first");
  await u.main();
  // during the wait: word 1 shown, no sound, no transliteration
  await sleep(400);
  const a0 = await u.audio();
  const translitDuringWait = await page.evaluate(() => document.querySelector(".stage__transliteration")?.textContent ?? null);
  assert(a0 && a0.paused, "sound was playing during the wait");
  assert((await u.current()) === steps1[0].text, "first word not shown during the wait");
  assert(translitDuringWait === null, `transliteration was shown before the sound: "${translitDuringWait}"`);
  // the wait shows as a ring that fills around the big button in the time of the wait
  const ring = await page.evaluate(() => { const c = document.querySelector(".app .round--main .ring circle"); return c ? { name: getComputedStyle(c).animationName, time: getComputedStyle(c).animationDuration } : null; });
  assert(ring && ring.name === "ring-fill" && ring.time === "1s", `the ring during the wait: ${JSON.stringify(ring)}`);
  // then the sound of that word, with the transliteration
  await until(async () => !(await u.audio()).paused, "the word's sound");
  const translitWithSound = await page.evaluate(() => document.querySelector(".stage__transliteration")?.textContent ?? null);
  assert(translitWithSound, "transliteration did not appear with the sound");
  assert(!(await page.$(".app .round--main .ring")), "the ring stayed while the sound played");
  // then word 2 in silence, the sound resting at the end of word 1
  await until(async () => (await u.current()) === steps1[1].text, "second word");
  const a1 = await u.audio();
  assert(a1.paused, "sound kept playing into the second word's wait");
  assert(a1.t >= steps1[0].end - 5 && a1.t < steps1[0].end + 250, `sound rests at ${Math.round(a1.t)} ms, word 1 ends at ${steps1[0].end} ms`);
  await until(async () => (await u.current()) === steps1[2].text, "third word", 10000);
  await u.main();
  assert((await u.mainLabel()).startsWith("Start"), "pause did not stop read-first");
  return `word shown in silence for 1 s with no transliteration and a ring filling in 1 s, then its sound with "${translitWithSound}", sound stopped ${Math.round(a1.t - steps1[0].end)} ms after the word's end, went on to words 2 and 3`;
});

await scenario("my-pace", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await openSettings(page);
  await page.click('dialog .check:has-text("Transliteration") input');
  await closeSettings(page);
  await setMode(page, "My pace");
  const translit = () => page.evaluate(() => document.querySelector(".stage__transliteration")?.textContent ?? null);
  await u.byLabel("Next word");
  await u.byLabel("Next word");
  assert((await u.current()) === steps1[2].text, "next did not move two words");
  assert((await u.audio()) === null || (await u.audio()).paused, "stepping made a sound");
  assert((await u.mainLabel()) === "Hear this word" && (await translit()) === null, `before the sound the big button says "${await u.mainLabel()}" and the transliteration is "${await translit()}"`);
  // first press of the big button: the sound of this word, and the word stays, with its transliteration
  await u.main();
  await until(async () => { const a = await u.audio(); return a && !a.paused; }, "the word's sound");
  const a0 = await u.audio();
  await until(async () => (await u.audio()).paused, "the sound to stop");
  const a1 = await u.audio();
  assert(a0.t >= steps1[2].start - 5 && a0.t < steps1[2].end, `sound began at ${Math.round(a0.t)} ms, the word is ${steps1[2].start} to ${steps1[2].end} ms`);
  assert(a1.t >= steps1[2].end - 5 && a1.t < steps1[2].end + 250, `sound stopped at ${Math.round(a1.t)} ms, the word ends at ${steps1[2].end} ms`);
  await sleep(1200);
  const shown = await translit();
  assert((await u.current()) === steps1[2].text, "the word changed by itself after its sound");
  assert(shown, "the transliteration went away after the sound, before the learner went on");
  assert((await u.mainLabel()) === "Go on to the next word", `after the sound the big button says "${await u.mainLabel()}"`);
  // second press of the same button: the next word, in silence, without the transliteration
  await u.main();
  await sleep(300);
  assert((await u.current()) === steps1[3].text && (await u.audio()).paused, "the second press did not go on to the next word in silence");
  assert((await u.mainLabel()) === "Hear this word" && (await translit()) === null, "the next word did not start as unheard");
  // a press while the sound still runs goes on at once
  await u.main();
  await until(async () => !(await u.audio()).paused, "the sound of word 4");
  await openSettings(page);
  await page.selectOption('[aria-label="Last ayah to practise"]', "1");
  await closeSettings(page);
  await until(async () => (await u.audio()).paused, "the sound of word 4 to stop");
  // word 4 is the last word of the chosen ayah: going on from it leads back to its first word
  assert((await u.mainLabel()) === "Go on: back to the first word", `on the last word of the range the big button says "${await u.mainLabel()}"`);
  await u.main();
  await sleep(300);
  assert((await u.current()) === steps1[0].text && (await u.audio()).paused, `going on from the last word shows "${await u.current()}"`);
  await u.main();
  await until(async () => !(await u.audio()).paused, "the sound of word 1");
  await u.main();
  await sleep(200);
  assert((await u.current()) === steps1[1].text && (await u.audio()).paused, "a press during the sound did not stop it and go on");
  // the speaker button plays a word and stays on it
  await u.byLabel("Hear this word once");
  await until(async () => !(await u.audio()).paused, "the speaker button's sound");
  await until(async () => (await u.audio()).paused, "that sound to stop");
  await sleep(300);
  assert((await u.current()) === steps1[1].text, "the speaker button moved on to another word");
  return `first press: the sound of word 3 (${steps1[2].start} ms to ${Math.round(a1.t - steps1[2].end)} ms after its end), the word and its transliteration "${shown}" stay; second press: word 4 in silence; from the last word of the range the button leads back to the first; a press during the sound goes on at once; the speaker button plays and stays`;
});

await scenario("tap-a-word", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  const v2 = steps1.filter((s) => s.verse === 2);
  assert(v2.length === 4 && v2.every((s, i) => s.first === i + 1 && s.last === i + 1), "ayah 2 of this recitation is no longer four steps of one word each; pick another ayah for this scenario");
  const tap = (n) => page.click(`.stage .w[data-word="2:${n}"]`);
  const played = async (what) => {
    await until(async () => { const a = await u.audio(); return a && !a.paused; }, `${what}: the sound`);
    const from = (await u.audio()).t;
    await until(async () => (await u.audio()).paused, `${what}: the sound to stop`);
    return { from, to: (await u.audio()).t };
  };
  // one word on screen: a tap on it plays it once
  await setView(page, "word");
  await page.selectOption('[aria-label="Go to ayah"]', "2");
  await until(async () => (await u.ref()) === "1:2", "ayah 2");
  await tap(1);
  const one = await played("one word on screen");
  assert(one.from >= v2[0].start - 5 && one.from < v2[0].end && one.to >= v2[0].end - 5 && one.to < v2[0].end + 250, `the tapped word played ${Math.round(one.from)} to ${Math.round(one.to)} ms; it is ${v2[0].start} to ${v2[0].end} ms`);
  // the whole verse on screen, nothing running: a tap on another word shows it and plays it once
  await setView(page, "verse");
  await tap(3);
  const third = await played("a tap in the verse");
  await sleep(300);
  assert(third.from >= v2[2].start - 5 && third.from < v2[2].end && third.to >= v2[2].end - 5 && third.to < v2[2].end + 250, `word 3 played ${Math.round(third.from)} to ${Math.round(third.to)} ms; it is ${v2[2].start} to ${v2[2].end} ms`);
  assert((await u.current()) === v2[2].text && (await u.mainLabel()) === "Play", `after the tapped word the page shows "${await u.current()}" and the big button says "${await u.mainLabel()}"`);
  // while the recitation runs, a tap goes on from that word
  await page.selectOption('[aria-label="Go to ayah"]', "2");
  await u.main();
  await until(async () => { const a = await u.audio(); return !a.paused && a.t > v2[0].start + 150 && a.t < v2[1].end; }, "the recitation in ayah 2");
  await tap(4);
  await until(async () => { const a = await u.audio(); return !a.paused && a.t >= v2[3].start - 5 && a.t < v2[3].end && (await u.current()) === v2[3].text; }, "the recitation to go on from the tapped word");
  await u.main();
  // the verse-end mark is not a word
  const before = await u.current(), seeks = await page.evaluate(() => window.__seeks);
  await page.click(".stage .w--end");
  await sleep(300);
  assert((await u.current()) === before && (await u.audio()).paused && (await page.evaluate(() => window.__seeks)) === seeks, "a tap on the verse-end mark did something");
  return `a tap plays that word once and stays (word 3: ${v2[2].start} ms to ${Math.round(third.to - v2[2].end)} ms after its end); while the recitation runs it goes on from the tapped word; the verse-end mark does nothing`;
});

await scenario("your-turn", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await openSettings(page);
  await page.click('dialog .check:has-text("Your turn") input');
  await closeSettings(page);
  const v1 = steps1.filter((s) => s.verse === 1), v2 = steps1.filter((s) => s.verse === 2);
  await u.main();
  await page.waitForSelector(".badge--turn", { timeout: 15000 });
  const seen = new Set();
  let heldAt = null;
  await until(async () => {
    seen.add(await u.current());
    const a = await u.audio();
    if (a.paused && heldAt === null) heldAt = a.t;
    return !(await page.$(".badge--turn"));
  }, "the turn to end", 15000);
  const [began, ended] = await page.evaluate(() => window.__turns.slice(0, 2));
  const turnMs = Math.round(ended.at - began.at);
  const verseMs = v1.at(-1).end - v1[0].start;
  assert(v1.every((s) => seen.has(s.text)), `not every word of the verse was shown again: ${[...seen].join(" | ")}`);
  assert(began.audioMs >= v1.at(-1).end - 5 && began.audioMs < v1.at(-1).end + 150, `the turn began with the sound at ${Math.round(began.audioMs)} ms; ayah 1 ends at ${v1.at(-1).end} ms`);
  assert(heldAt !== null && heldAt >= v1.at(-1).end - 5 && heldAt <= v2[0].start + 250, `the sound was held at ${heldAt} ms; ayah 1 ends ${v1.at(-1).end}, ayah 2 starts ${v2[0].start}`);
  assert(Math.abs(turnMs - verseMs) < 150, `the turn took ${turnMs} ms, the verse takes ${verseMs} ms`);
  await until(async () => !(await u.audio()).paused && (await u.ref()) === "1:2", "ayah 2 to go on");
  return `after ayah 1 the sound was held at ${Math.round(heldAt)} ms, all ${v1.length} words were shown again over ${turnMs} ms (the verse takes ${verseMs} ms), then ayah 2 went on`;
});

await scenario("your-turn-teaching", async ({ page }) => {
  // the teaching recitation leaves its own silence after a verse: the sound runs on through it and is only
  // held at the start of the next verse, for the time the silence was too short
  const t12 = await readData("timings/12/1.json");
  const v1 = t12.verses[0][2], v2 = t12.verses[1][2];
  const v1End = v1.at(-1)[1], v2Start = v2[0][0], verseMs = v1End - v1[0][0];
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await page.selectOption(".reciter-selector", "12");
  await until(async () => (await u.ref()) === "1:1" && (await u.mainLabel()) === "Play" && (await u.shown()) > 0, "the teaching recitation");
  await openSettings(page);
  await page.click('dialog .check:has-text("Your turn") input');
  await closeSettings(page);
  await u.main();
  await page.waitForSelector(".badge--turn", { timeout: 30000 });
  let heldAt = null;
  await until(async () => {
    const a = await u.audio();
    if (a.paused && heldAt === null) heldAt = a.t;
    return !(await page.$(".badge--turn"));
  }, "the turn to end", 30000);
  const [began, ended] = await page.evaluate(() => window.__turns.slice(0, 2));
  const turnMs = Math.round(ended.at - began.at);
  assert(began.audioMs >= v1End - 5 && began.audioMs < v1End + 150, `the turn began with the sound at ${Math.round(began.audioMs)} ms; the verse's last word ends at ${v1End} ms`);
  assert(began.paused === false, "the sound was stopped at once, though the recording has its own silence here");
  assert(Math.abs(turnMs - verseMs) < 150, `the turn took ${turnMs} ms, the verse takes ${verseMs} ms`);
  if (verseMs > v2Start - v1End) assert(heldAt !== null && Math.abs(heldAt - v2Start) < 300, `the sound was held at ${heldAt} ms; the next verse starts at ${v2Start} ms`);
  return `recorded silence after ayah 1: ${v2Start - v1End} ms; the verse takes ${verseMs} ms; the sound ran on to ${heldAt === null ? "the next verse without a hold" : Math.round(heldAt) + " ms"} (next verse starts ${v2Start} ms); the turn lasted ${turnMs} ms`;
});

await scenario("old-saved-place", async ({ page }) => {
  // before 2026-12 the place was saved as a position in a list; a returning visitor must still land near it
  await page.addInitScript(() => { if (!localStorage.getItem("qwt-settings")) localStorage.setItem("qwt-state", JSON.stringify({ chapter: 1, reciter: 12, wordIndex: 15 })); });
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  const got = { ref: await u.ref(), reciter: await page.evaluate(() => document.querySelector(".reciter-selector").value), word: await u.current() };
  assert(got.reciter === "12" && got.ref === "1:5", JSON.stringify(got));
  return `old format {chapter 1, reciter 12, wordIndex 15} opens at ${got.ref} "${got.word}" with reciter ${got.reciter}`;
});

await scenario("keyboard", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await page.keyboard.press("ArrowRight");
  assert((await u.current()) === steps1[1].text, "Right arrow did not go to the next word");
  await page.keyboard.press("ArrowLeft");
  assert((await u.current()) === steps1[0].text, "Left arrow did not go back");
  await page.keyboard.press(" ");
  await until(async () => { const a = await u.audio(); return a && !a.paused; }, "Space to start the sound");
  await page.keyboard.press(" ");
  await until(async () => (await u.audio()).paused, "Space to pause");
  await page.keyboard.press("r");
  await until(async () => !(await u.audio()).paused, "R to play the word");
  await until(async () => (await u.audio()).paused, "the word to end");
  await page.keyboard.press("f");
  await page.waitForSelector(".focus");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".focus", { state: "detached" });
  return "Right, Left, Space (start and pause), R (hear the word), F and Escape all act";
});

for (const [w, h] of [[667, 375], [844, 390], [375, 667], [360, 640]]) {
  await scenario(`fits-${w}x${h}`, async ({ page }) => {
    await page.goto(URL_);
    const u = ui(page);
    await u.ready();
    const out = await page.evaluate(() => {
      const bad = [];
      for (const el of document.querySelectorAll(".app button, .app select, .app input, .stage .w--current")) {
        const r = el.getBoundingClientRect();
        if (r.width === 0) continue;
        if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) bad.push(`${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 12) ?? el.className} ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`);
      }
      const small = [...document.querySelectorAll(".app button, .app select, .app input[type=range]")].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.height < 43.5 || r.width < 43.5); }).map((el) => `${el.getAttribute("aria-label") ?? el.textContent?.trim()} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
      return { bad, small, scroll: document.documentElement.scrollHeight > innerHeight + 1, word: Math.round(document.querySelector(".stage .w--current").getBoundingClientRect().height) };
    });
    assert(out.bad.length === 0, `outside the screen: ${out.bad.join("; ")}`);
    assert(!out.scroll, "the page is taller than the screen");
    assert(out.small.length === 0, `smaller than 44 px: ${out.small.join("; ")}`);
    return `every control and the word are on screen, nothing under 44 px, word ${out.word} px tall`;
  }, { viewport: { width: w, height: h } });
}

await scenario("names-for-controls", async ({ page }) => {
  await page.goto(URL_);
  await ui(page).ready();
  await openSettings(page);
  const out = await page.evaluate(() => {
    const nameless = [];
    for (const el of document.querySelectorAll("button, select, input")) {
      const name = el.getAttribute("aria-label") || el.textContent?.trim() || el.closest("label")?.textContent?.trim() || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent);
      if (!name) nameless.push(el.outerHTML.slice(0, 80));
    }
    return { nameless, total: document.querySelectorAll("button, select, input").length };
  });
  assert(out.nameless.length === 0, `no name: ${out.nameless.join(" ; ")}`);
  return `${out.total} buttons, lists and sliders, each with a name`;
});

await scenario("says-what-it-does", async ({ page }) => {
  // a phone shows no tooltips, so the chosen way is explained by a line on the page
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  const line = () => page.evaluate(() => { const e = document.querySelector(".app .hint--mode"); return e && e.getBoundingClientRect().height > 0 ? e.textContent : null; });
  const seen = {};
  for (const m of ["Read first", "My pace", "Listen"]) { await setMode(page, m); seen[m] = await line(); }
  assert(seen["Listen"]?.includes("Tap a word") && seen["Read first"]?.includes("silence") && seen["My pace"]?.includes("Press again to go on"), JSON.stringify(seen));
  return `the line under the switch: Listen "${seen["Listen"]}"; Read first "${seen["Read first"]}"; My pace "${seen["My pace"]}"`;
}, { viewport: { width: 390, height: 844 } });

await scenario("font-failure-heals", async ({ page }) => {
  let block = true;
  await page.route("**/*.woff2", (route) => (block ? route.abort() : route.continue()));
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await sleep(600);
  const plain = await page.evaluate(() => document.querySelector(".stage .w--current").classList.contains("w--plain"));
  assert(plain, "with the font blocked the word was not shown as plain text");
  block = false;
  await u.byLabel("Next word");
  await until(() => page.evaluate(() => !document.querySelector(".stage .w--current").classList.contains("w--plain")), "the page font after the block was lifted");
  return "font blocked: word shown as plain Arabic text; block lifted: the next word got its page font without a reload";
});

await scenario("views", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  const first = await page.evaluate(() => ({ view: document.querySelector(".stage")?.dataset.view, pressed: document.querySelector('.app [aria-label="Words shown"] [aria-pressed="true"]')?.getAttribute("aria-label") }));
  assert(first.view === "verse" && first.pressed === VIEW.verse, `a first visit shows the "${first.view}" view, and the switch says "${first.pressed}"`);
  await page.selectOption('[aria-label="Go to ayah"]', "7");
  await u.byLabel("Next word"); await u.byLabel("Next word");
  await setView(page, "word");
  const one = await u.shown();
  await setView(page, "context");
  const ctx = await page.evaluate(() => ({ all: document.querySelectorAll(".stage .w").length, cur: document.querySelectorAll(".stage .w--current").length, order: [...document.querySelectorAll(".stage .w")].map((e) => Math.round(e.getBoundingClientRect().right)) }));
  await setView(page, "verse");
  const verse = await page.evaluate(() => ({ all: document.querySelectorAll(".stage .w").length, cur: document.querySelectorAll(".stage .w--current").length }));
  const want = words1.verses[6].w.length + 1;
  assert(one === 1, `one-word view shows ${one}`);
  assert(ctx.all === 5 && ctx.cur === 1, `neighbours view shows ${ctx.all} with ${ctx.cur} current`);
  assert(ctx.order.every((x, i) => i === 0 || x < ctx.order[i - 1]), `neighbours are not laid out right to left: ${ctx.order.join(",")}`);
  assert(verse.all === want && verse.cur === 1, `verse view shows ${verse.all}, the verse has ${want - 1} words and an end mark`);
  return `a first visit shows the whole verse; one word: 1 shown; with neighbours: 5 shown right to left, 1 marked; whole verse: ${verse.all} shown (${want - 1} words and the end mark), 1 marked`;
});

await scenario("end-mark-with-last-word", async ({ page }) => {
  // at whatever width the verse wraps, its end mark is on the line of its last word
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await until(() => page.evaluate(() => !document.querySelector(".stage .w--plain")), "the page font");
  let checked = 0, wrapped = 0; const apart = [];
  for (const ayah of [2, 7]) {
    await page.selectOption('[aria-label="Go to ayah"]', String(ayah));
    await until(async () => (await u.ref()) === `1:${ayah}`, `ayah ${ayah}`);
    for (let w = 300; w <= 440; w += 10) {
      await page.setViewportSize({ width: w, height: 844 });
      await sleep(60);
      const got = await page.evaluate(() => {
        const ws = [...document.querySelectorAll(".stage .w")];
        const mid = (e) => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
        return { isEnd: ws.at(-1).classList.contains("w--end"), end: mid(ws.at(-1)), last: mid(ws.at(-2)), first: mid(ws[0]), h: ws.at(-2).getBoundingClientRect().height };
      });
      assert(got.isEnd, "the last thing shown is not the verse-end mark");
      checked++;
      if (Math.abs(got.first - got.last) > got.h / 2) wrapped++;
      if (Math.abs(got.end - got.last) > got.h / 2) apart.push(`ayah ${ayah} at ${w} px`);
    }
  }
  assert(apart.length === 0, `the end mark is on another line than the last word: ${apart.join(", ")}`);
  assert(wrapped > 0, "the verses never wrapped, so nothing was tried");
  return `ayahs 2 and 7 at ${checked} widths from 300 to 440 px (the verse wrapped at ${wrapped}): the end mark is always on the line of the last word`;
}, { viewport: { width: 390, height: 844 } });

await scenario("several-words-step", async ({ page }) => {
  // surah 35 verse 1, reciter 7: twelve words have no times of their own and are shown together
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await page.selectOption(".surah-selector", "35");
  await until(async () => (await u.ref()) === "35:1", "surah 35");
  let most = 0, size = "";
  for (let i = 0; i < 30; i++) {
    const n = await page.evaluate(() => document.querySelectorAll(".stage .w--current").length);
    if (n > most) { most = n; size = await page.evaluate(() => document.querySelector(".stage").dataset.size); }
    await u.byLabel("Next word");
    if ((await u.ref()) !== "35:1") break;
  }
  const fits = await page.evaluate(() => { const r = document.querySelector(".stage__arabic").getBoundingClientRect(); return r.right <= innerWidth && r.bottom <= innerHeight; });
  assert(most === 12, `largest step in 35:1 shows ${most} words`);
  assert(fits, "the words do not fit on screen");
  return `the step with ${most} words is shown as one block (size "${size}") inside the screen`;
});

await scenario("inexact-note", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  const before = await page.evaluate(() => document.querySelectorAll(".notice--note").length);
  await page.selectOption(".surah-selector", "78");
  await until(async () => (await u.ref()) === "78:1", "surah 78");
  const note = await page.evaluate(() => document.querySelector(".notice--note")?.textContent ?? "");
  assert(before === 0, "a note was shown for surah 1");
  assert(note.includes("cannot be started exactly"), `note for surah 78: "${note}"`);
  await page.selectOption(".reciter-selector", "173");
  await until(async () => (await page.evaluate(() => document.querySelectorAll(".notice--note").length)) === 0, "the note to go with the second recording");
  return "no note for surah 1; surah 78 with the first al-Afasy set shows the note; with the second recording it is gone";
});

await scenario("inexact-file-avoids-seeks", async ({ page }) => {
  // surah 82 with the first al-Afasy set is a variable bitrate file: every seek in it lands in the wrong place,
  // so the player must get through Read first, and on into Listen, without one
  const t82 = await readData("timings/7/82.json");
  const s82 = t82.verses.flatMap(([, , list]) => list);
  assert(t82.exact === false, "surah 82 of reciter 7 is no longer marked as inexact; pick another file for this scenario");
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await page.selectOption(".surah-selector", "82");
  await until(async () => (await u.ref()) === "82:1", "surah 82");
  await openSettings(page);
  await page.fill('dialog .field:has-text("Wait before the sound") input', "0.5");
  await closeSettings(page);
  await setMode(page, "Read first");
  const w = await readData("words/82.json");
  const third = w.verses[0].w[2][0];
  await u.main();
  await until(async () => (await u.current()) === third, "the third word", 20000);
  await u.main();
  const afterReadFirst = await page.evaluate(() => window.__seeks);
  const rest = await u.audio();
  await setMode(page, "Listen");
  await u.main();
  await until(async () => !(await u.audio()).paused, "listen to go on");
  await sleep(600);
  const afterListen = await page.evaluate(() => window.__seeks);
  const now = await u.audio();
  await u.main();
  assert(afterReadFirst === 0, `${afterReadFirst} seeks during Read first`);
  assert(afterListen === 0, `${afterListen} seeks after going on in Listen`);
  assert(rest.t >= s82[1][1] - 5 && rest.t < s82[1][1] + 250, `after two words the sound rests at ${Math.round(rest.t)} ms; word 2 ends at ${s82[1][1]} ms`);
  assert(now.t > rest.t && now.t < rest.t + 1500, `Listen went on at ${Math.round(now.t)} ms from ${Math.round(rest.t)} ms`);
  return `two words in Read first, then Listen from the third: 0 seeks; the sound rested ${Math.round(rest.t - s82[1][1])} ms after word 2 and went on from there`;
});

await scenario("reciter-without-surah", async ({ page }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await page.selectOption(".surah-selector", "112");
  await until(async () => (await u.ref()) === "112:1", "surah 112");
  await page.selectOption(".reciter-selector", "173");
  await until(async () => (await u.ref()) === "112:1" && (await u.shown()) > 0, "second recording");
  await page.selectOption(".surah-selector", "1");
  await until(async () => (await u.ref()) === "1:1", "surah 1");
  const got = await page.evaluate(() => ({ sel: document.querySelector(".reciter-selector").value, note: document.querySelector(".notice--note")?.textContent ?? "", disabled: document.querySelector('.reciter-selector option[value="173"]').disabled }));
  assert(got.sel === "7" && got.disabled && got.note.includes("has no timings for this surah"), JSON.stringify(got));
  await page.selectOption(".surah-selector", "112");
  await until(async () => (await u.ref()) === "112:1", "back to 112");
  const back = await page.evaluate(() => document.querySelector(".reciter-selector").value);
  assert(back === "173", `back on surah 112 the reciter is ${back}`);
  return "the second recording has no al-Fatiha: the app says so, plays the first reciter there, and returns to the chosen one on the next surah";
});

await scenario("offline", async ({ page, ctx }) => {
  await page.goto(URL_);
  const u = ui(page);
  await u.ready();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await openSettings(page);
  await page.click('dialog button:has-text("Save this surah")');
  await page.waitForSelector('dialog :text("Saved on this device.")', { timeout: 30000 });
  await closeSettings(page);
  // a second surah whose sound comes from the audio host, not from this site
  await page.selectOption(".surah-selector", "112");
  await until(async () => (await u.ref()) === "112:1", "surah 112");
  await openSettings(page);
  await page.click('dialog button:has-text("Save this surah")');
  await page.waitForSelector('dialog :text("2 surahs are saved in all.")', { timeout: 60000 });
  await closeSettings(page);
  await page.selectOption(".surah-selector", "1");
  await until(async () => (await u.ref()) === "1:1", "surah 1");
  // No connection from here on: the app, the words, the font and the sound must all come from the device.
  // The test server is stopped as well, because one of the browsers still reaches a local server when "offline".
  await ctx.setOffline(true);
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
  await page.reload();
  await u.ready();
  await until(() => page.evaluate(() => !document.querySelector(".stage .w--current").classList.contains("w--plain")), "the page font without a connection");
  await u.main();
  await until(async () => { const a = await u.audio(); return a && !a.paused && a.t > 300; }, "the sound without a connection", 15000);
  const v5 = steps1.find((s) => s.verse === 5);
  await page.selectOption('[aria-label="Go to ayah"]', "5");
  await until(async () => { const a = await u.audio(); return !a.paused && a.t >= v5.start && a.t < v5.start + 1500 && (await u.ref()) === "1:5"; }, "a jump to ayah 5 without a connection", 10000);
  await u.main();
  await page.selectOption(".surah-selector", "112");
  await until(async () => (await u.ref()) === "112:1", "saved surah 112 without a connection");
  await u.main();
  await until(async () => { const a = await u.audio(); return a && !a.paused && a.t > 300 && a.src.includes("quranicaudio"); }, "the saved sound of surah 112 without a connection", 15000);
  await u.main();
  // a surah that was not saved says so, and does not break the page
  await page.selectOption(".surah-selector", "2");
  await page.waitForSelector(".notice--problem");
  await page.selectOption(".surah-selector", "1");
  await u.ready();
  await ctx.setOffline(false);
  server = await serve(PORT, "dist");
  return "saved al-Fatiha (sound from this site) and surah 112 (sound from the audio host); with the connection cut and the server stopped the app reloads, shows the word in its page font, plays, jumps to ayah 5, and plays surah 112; an unsaved surah shows the load message";
}, { serviceWorker: true });

await browser.close();
server.close();
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(`# ${engineName} ${browser.version?.() ?? ""}  data ${version}`);
for (const [s, n, d] of results) console.log(`${s}  ${n}${d ? "  : " + d : ""}`);
console.log(`${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
