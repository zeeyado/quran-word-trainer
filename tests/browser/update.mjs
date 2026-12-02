// Does a visitor who has the app from an earlier deploy get the next one?
//
// Serves an old build, lets the page install its service worker, swaps the served files for a new
// build, and follows what the visitor sees: the notice "A new version of the app is ready", the
// Reload button, and then a page that runs the new build with no file missing.
// The server answers the way the site's host does: every file may be kept by the browser for ten
// minutes (cache-control: max-age=600). That is what makes the update go wrong when the service
// worker stores what the browser still has, and not what the host now serves.
//
// Usage: node tests/browser/update.mjs <chromium|webkit|firefox> <old dist folder> <new dist folder>
// The two builds must differ in the app's own files. To make them: npm run build, copy dist/ aside,
// change a word of text in src/, npm run build again.
import { chromium, webkit, firefox } from "playwright-core";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";

const [engineName = "chromium", oldDir, newDir] = process.argv.slice(2);
if (!oldDir || !newDir) { console.error("usage: node tests/browser/update.mjs <chromium|webkit|firefox> <old dist folder> <new dist folder>"); process.exit(2); }
const PORT = 4178;
const BASE = "/quran-word-trainer/";
const URL_ = `http://127.0.0.1:${PORT}${BASE}`;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".mp3": "audio/mpeg" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let root = path.resolve(oldDir);
const missing = [];
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const rel = url.pathname.startsWith(BASE) ? decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html" : null;
  const file = rel === null ? null : path.join(root, path.normalize(rel));
  try {
    if (!file || !file.startsWith(root)) throw new Error("outside");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "content-length": body.length, "cache-control": "max-age=600" });
    res.end(body);
  } catch {
    missing.push(url.pathname);
    res.writeHead(404, { "cache-control": "max-age=600" });
    res.end("not found");
  }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const script = async (dir) => /assets\/index-[\w-]+\.js/.exec(await readFile(path.join(dir, "index.html"), "utf8"))?.[0];
const oldScript = await script(oldDir), newScript = await script(newDir);
if (!oldScript || !newScript || oldScript === newScript) { console.error(`the two builds must differ in the app's own files (old ${oldScript}, new ${newScript})`); process.exit(2); }

const browser = engineName === "webkit" ? await webkit.launch() : engineName === "firefox" ? await firefox.launch({ channel: "moz-firefox" }) : await chromium.launch();
const ctx = await browser.newContext({ serviceWorkers: "allow" });
const page = await ctx.newPage();
const errors = [];
// Firefox reports a page font whose download a reload cut off (status 2152398850, "aborted"). The reloads
// here do that; it says nothing about the update. Fonts that fail for real have a scenario of their own.
page.on("pageerror", (e) => { const m = String(e); if (!/downloadable font: download failed.*status=2152398850/.test(m)) errors.push(m); });
page.setDefaultTimeout(20000);
const running = () => page.evaluate(() => /assets\/index-[\w-]+\.js/.exec(document.querySelector('script[type="module"]')?.src ?? "")?.[0] ?? null);

let failed = null;
const steps = [];
try {
  // a first visit to the old build; its service worker takes the page
  await page.goto(URL_);
  await page.waitForSelector(".stage .w--current");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise((r) => { if (navigator.serviceWorker.controller) r(); else navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }); })));
  steps.push(`first visit runs ${await running()} with its service worker in charge`);

  // the new build is deployed
  root = path.resolve(newDir);
  missing.length = 0;

  // the visitor comes back: the old app opens from the device, and the notice comes
  await page.reload();
  await page.waitForSelector(".stage .w--current");
  const stillOld = await running();
  await page.waitForSelector('.notice:has-text("A new version of the app is ready")', { timeout: 30000 });
  steps.push(`the next visit opens ${stillOld === oldScript ? "the old build" : stillOld} and shows the notice`);

  // Reload: the new service worker takes over and the page loads again
  await Promise.all([page.waitForEvent("load", { timeout: 30000 }), page.click('.notice button:has-text("Reload")')]);
  await sleep(1500);
  const word = await page.$(".stage .w--current");
  const now = await running();
  if (now !== newScript) throw new Error(`after Reload the page runs ${now}, the new build is ${newScript}`);
  if (!word) throw new Error("after Reload no word is shown");
  if (missing.length) throw new Error(`after the update the page asked for files the new build does not have: ${[...new Set(missing)].join(", ")}`);
  if (errors.length) throw new Error(`page errors: ${errors.join(" | ")}`);
  const noticeGone = !(await page.$('.notice:has-text("A new version of the app is ready")'));
  steps.push(`after Reload the page runs the new build (${now}), shows a word, asked for no missing file${noticeGone ? ", and the notice is gone" : ""}`);

  // and once more, as a visit on another day: still the new build, no notice
  await page.reload();
  await page.waitForSelector(".stage .w--current");
  await sleep(1500);
  if ((await running()) !== newScript) throw new Error("a later visit fell back to the old build");
  if (await page.$('.notice:has-text("A new version of the app is ready")')) throw new Error("a later visit shows the notice again though nothing changed");
  steps.push("a later visit still runs the new build, with no notice");
} catch (e) {
  failed = String(e?.message ?? e).split("\n")[0];
  if (missing.length && !failed.includes("missing") && !failed.includes("does not have")) failed += `; files asked for that the new build does not have: ${[...new Set(missing)].join(", ")}`;
}

await browser.close();
server.close();
console.log(`# ${engineName} ${browser.version?.() ?? ""}  old ${oldScript}  new ${newScript}`);
for (const s of steps) console.log(`  ${s}`);
console.log(failed ? `FAIL  update  : ${failed}` : "PASS  update");
process.exit(failed ? 1 : 0);
