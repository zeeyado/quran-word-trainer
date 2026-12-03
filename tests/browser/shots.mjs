// Takes pictures of the built app in its main states, to look at by eye.
// Usage: npm run build, then node tests/browser/shots.mjs <outDir> [chromium|webkit|firefox]
import { chromium, webkit, firefox } from "playwright-core";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { serve } from "./serve.mjs";

const outDir = process.argv[2] ?? "shots";
const engine = process.argv[3] ?? "chromium";
const PORT = 4175;
const URL_ = `http://127.0.0.1:${PORT}/quran-word-trainer/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await mkdir(outDir, { recursive: true });
const server = await serve(PORT, "dist");
const browser = engine === "webkit" ? await webkit.launch() : engine === "firefox" ? await firefox.launch({ channel: "moz-firefox" }) : await chromium.launch();

async function shot(name, viewport, theme, steps) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, serviceWorkers: "block" });
  const page = await ctx.newPage();
  await page.addInitScript((t) => { try { localStorage.setItem("qwt-theme", t); } catch { /* no storage */ } }, theme);
  await page.goto(URL_);
  await page.waitForSelector(".stage .w--current");
  await steps(page);
  await sleep(700); // fonts
  await page.screenshot({ path: path.join(outDir, `${engine}-${name}.png`) });
  await ctx.close();
}
const settings = async (page, fn) => { await page.click('.app [aria-label="Settings"]'); await page.waitForSelector("dialog.sheet[open]"); await fn(); await page.click('[aria-label="Close settings"]'); };
const goAyah = (page, n) => page.selectOption('[aria-label="Go to ayah"]', String(n));
const VIEW = { verse: "The whole verse, the word marked", context: "The word with its neighbours", word: "One word at a time" };
const view = (page, v) => page.click(`.app [aria-label="${VIEW[v]}"]`);
const desktop = { width: 1100, height: 800 }, phone = { width: 390, height: 844 }, sideways = { width: 844, height: 390 };

// a first visit, as it comes: the whole verse, Listen
await shot("phone-first-visit", phone, "dark", async () => {});
await shot("desktop-first-visit", desktop, "light", async () => {});
await shot("desktop-verse", desktop, "dark", async (p) => { await goAyah(p, 7); await p.click('[aria-label="Next word"]'); await p.click('[aria-label="Next word"]'); });
await shot("phone-verse-long", phone, "light", async (p) => { await p.selectOption(".surah-selector", "2"); await p.waitForFunction(() => document.querySelector(".stage__ref")?.textContent === "2:1"); await goAyah(p, 282); for (let i = 0; i < 40; i++) await p.click('[aria-label="Next word"]'); });
await shot("sideways-verse", sideways, "dark", async (p) => { await goAyah(p, 7); });
// the other two views
await shot("phone-word", phone, "dark", async (p) => { await view(p, "word"); await goAyah(p, 5); });
await shot("desktop-word", desktop, "light", async (p) => { await view(p, "word"); await goAyah(p, 2); });
await shot("sideways-word", sideways, "dark", async (p) => { await view(p, "word"); await goAyah(p, 5); });
// a word whose ink leaves its box (a long tail), and the widest word of the Quran
await shot("phone-word-tail", phone, "light", async (p) => { await view(p, "word"); await p.click('[aria-label="Next word"]'); await p.click('[aria-label="Next word"]'); });
await shot("phone-word-widest", phone, "dark", async (p) => { await view(p, "word"); await p.selectOption(".surah-selector", "5"); await p.waitForFunction(() => document.querySelector(".stage__ref")?.textContent === "5:1"); await goAyah(p, 82); for (let i = 0; i < 25; i++) await p.click('[aria-label="Next word"]'); });
await shot("phone-neighbours", phone, "light", async (p) => { await view(p, "context"); await goAyah(p, 7); await p.click('[aria-label="Next word"]'); await p.click('[aria-label="Next word"]'); });
await shot("desktop-neighbours", desktop, "dark", async (p) => { await view(p, "context"); await goAyah(p, 7); await p.click('[aria-label="Next word"]'); await p.click('[aria-label="Next word"]'); });
await shot("sideways-neighbours", sideways, "light", async (p) => { await view(p, "context"); await goAyah(p, 2); await p.click('[aria-label="Next word"]'); });
await shot("phone-neighbours-focus", phone, "dark", async (p) => { await view(p, "context"); await goAyah(p, 6); await p.keyboard.press("f"); await p.waitForSelector(".focus"); });
await shot("desktop-several-words", desktop, "dark", async (p) => { await view(p, "word"); await p.selectOption(".surah-selector", "35"); await p.waitForFunction(() => document.querySelector(".stage__ref")?.textContent === "35:1"); for (let i = 0; i < 12; i++) await p.click('[aria-label="Next word"]'); });
// the three ways
await shot("phone-read-first", phone, "light", async (p) => { await settings(p, async () => { await p.click('dialog .check:has-text("Transliteration") input'); await p.click('dialog .check:has-text("Meaning") input'); }); await p.click('.app .segmented button:has-text("Read first")'); await p.click(".app .round--main"); await p.waitForSelector(".stage__transliteration", { timeout: 15000 }); });
await shot("phone-read-first-wait", phone, "dark", async (p) => { await settings(p, () => p.fill('dialog .field:has-text("Wait before the sound") input', "4")); await p.click('.app .segmented button:has-text("Read first")'); await p.click(".app .round--main"); await p.waitForSelector(".round--main .ring"); await sleep(1300); });
await shot("phone-my-pace", phone, "dark", async (p) => { await p.click('.app .segmented button:has-text("My pace")'); await goAyah(p, 2); });
await shot("phone-my-pace-heard", phone, "light", async (p) => { await settings(p, async () => { await p.click('dialog .check:has-text("Transliteration") input'); await p.click('dialog .check:has-text("Meaning") input'); }); await p.click('.app .segmented button:has-text("My pace")'); await goAyah(p, 2); await p.click(".app .round--main"); await p.waitForSelector('.app [aria-label="Go on to the next word"]'); await sleep(1500); });
await shot("phone-your-turn", phone, "dark", async (p) => { await settings(p, () => p.click('dialog .check:has-text("Your turn") input')); await p.click(".app .round--main"); await p.waitForSelector(".badge--turn", { timeout: 20000 }); });
// the rest
await shot("phone-settings", phone, "dark", async (p) => { await p.click('.app [aria-label="Settings"]'); await p.waitForSelector("dialog.sheet[open]"); });
await shot("desktop-settings", desktop, "light", async (p) => { await p.click('.app [aria-label="Settings"]'); await p.waitForSelector("dialog.sheet[open]"); });
await shot("phone-focus", phone, "dark", async (p) => { await goAyah(p, 3); await p.keyboard.press("f"); await p.waitForSelector(".focus"); await p.click(".focus"); });
await shot("phone-notes", phone, "dark", async (p) => { await p.selectOption(".surah-selector", "78"); await p.waitForFunction(() => document.querySelector(".stage__ref")?.textContent === "78:1"); });

await browser.close();
server.close();
console.log(`pictures written to ${outDir}`);
