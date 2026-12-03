// Does a visitor who has the app from an earlier deploy get the next one?
//
// Serves an old build, lets the page install its service worker, swaps the served files for a new
// build, and follows what the visitor sees on the next visit, until the page runs the new build with no
// file missing.
// The server answers the way the site's host does: every file may be kept by the browser for ten
// minutes (cache-control: max-age=600). That is what makes the update go wrong when the service
// worker stores what the browser still has, and not what the host now serves.
//
// The visitor comes back "soon" (within those ten minutes, the default) or "later" (after them: then the
// browser's own store is of no help, and only what the service worker kept is there). For "later" the
// server lets files be kept for one second and the test waits two.
// The two builds may differ in their data version. The old app then asks for data files the host no
// longer has, unless the device kept them. It must end up on the new build: by itself, without first saying
// that its data could not be loaded (a build from before that was built in says so, and waits for a press on
// Reload), or, while the old app still works, by the notice "A new version of the app is ready" and its
// Reload button.
//
// Usage: node tests/browser/update.mjs <chromium|webkit|firefox> <old dist folder> <new dist folder> [soon|later]
// The two builds must differ in the app's own files. To make them: npm run build, copy dist/ aside,
// change a word of text in src/, npm run build again.
import { chromium, webkit, firefox } from "playwright-core";
import http from "node:http";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const [engineName = "chromium", oldDir, newDir, when = "soon"] = process.argv.slice(2);
if (!oldDir || !newDir || !["soon", "later"].includes(when)) { console.error("usage: node tests/browser/update.mjs <chromium|webkit|firefox> <old dist folder> <new dist folder> [soon|later]"); process.exit(2); }
const PORT = 4178;
const BASE = "/quran-word-trainer/";
const URL_ = `http://127.0.0.1:${PORT}${BASE}`;
const KEEP = when === "later" ? 1 : 600; // seconds the browser may keep a file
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
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "content-length": body.length, "cache-control": `max-age=${KEEP}` });
    res.end(body);
  } catch {
    missing.push(url.pathname);
    res.writeHead(404, { "cache-control": `max-age=${KEEP}` });
    res.end("not found");
  }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const script = async (dir) => /assets\/index-[\w-]+\.js/.exec(await readFile(path.join(dir, "index.html"), "utf8"))?.[0];
const dataOf = async (dir) => (await readdir(path.join(dir, "data")))[0];
const oldScript = await script(oldDir), newScript = await script(newDir);
const oldData = await dataOf(oldDir), newData = await dataOf(newDir);
// does the old build know how to move on by itself when its data is gone from the host? (the key it notes that under)
const oldMovesOn = (await readFile(path.join(oldDir, oldScript), "utf8")).includes("qwt-moved-on");
if (!oldScript || !newScript || oldScript === newScript) { console.error(`the two builds must differ in the app's own files (old ${oldScript}, new ${newScript})`); process.exit(2); }

const browser = engineName === "webkit" ? await webkit.launch() : engineName === "firefox" ? await firefox.launch({ channel: "moz-firefox" }) : await chromium.launch();
const ctx = await browser.newContext({ serviceWorkers: "allow" });
const page = await ctx.newPage();
const errors = [];
// Firefox reports a page font whose download a reload cut off (status 2152398850, "aborted"). The reloads
// here do that; it says nothing about the update. Fonts that fail for real have a scenario of their own.
page.on("pageerror", (e) => { const m = String(e); if (!/downloadable font: download failed.*status=2152398850/.test(m)) errors.push(m); });
page.setDefaultTimeout(20000);
const running = () => page.evaluate(() => /assets\/index-[\w-]+\.js/.exec(document.querySelector('script[type="module"]')?.src ?? "")?.[0] ?? null).catch(() => null);
const NOTICE = '.notice:has-text("A new version of the app is ready")';
const seen = async (sel) => !!(await page.$(sel).catch(() => null));

let failed = null;
const steps = [];
try {
  // a first visit to the old build; its service worker takes the page
  await page.goto(URL_);
  await page.waitForSelector(".stage .w--current");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise((r) => { if (navigator.serviceWorker.controller) r(); else navigator.serviceWorker.addEventListener("controllerchange", () => r(), { once: true }); })));
  steps.push(`first visit runs ${await running()} (data ${oldData}) with its service worker in charge`);

  // the new build is deployed
  root = path.resolve(newDir);
  missing.length = 0;
  if (when === "later") await sleep(2000);

  // The visitor comes back: the old app opens from the device. What is seen from here on is noted, every
  // tenth of a second, until the page runs the new build: a word of the old build, its message that the data
  // could not be loaded, the notice. A visitor presses Reload on the notice when the old build shows a word
  // (it works, so nothing else will move it on), or when it shows the message.
  await page.reload();
  const sawOld = new Set();
  let pressed = false;
  const t0 = Date.now();
  for (;;) {
    const now = await running();
    if (now === newScript && (await seen(".stage .w--current"))) break;
    if (now === oldScript) {
      const word = await seen(".stage .w--current"), problem = await seen('.notice--problem:has-text("could not be loaded")');
      if (word) sawOld.add("a word");
      if (problem) sawOld.add("the message that the data could not be loaded");
      if ((word || problem) && !pressed && (await seen(NOTICE))) {
        pressed = await page.click('.notice button:has-text("Reload")', { timeout: 2000 }).then(() => true, () => false); // gone again: the page is moving on by itself
      }
    }
    if (Date.now() - t0 > 40000) throw new Error("timed out waiting for the new build");
    await sleep(100);
  }
  const gone = [...new Set(missing)].filter((p) => p.includes(`/data/${oldData}/`));
  steps.push(`the next visit (${when}) opens the old build from the device${gone.length ? `, which asks for ${gone.length} data files of its version that the host no longer has` : ""}; it shows ${sawOld.size ? [...sawOld].join(", then ") : "Loading"}`);
  steps.push(pressed ? "the notice comes and the visitor presses Reload" : "the page moves on to the new build by itself");
  // an old build that knows how to move on must do so without a message and without a press, when its data is gone
  if (oldMovesOn && gone.length && !sawOld.has("a word")) {
    if (sawOld.has("the message that the data could not be loaded")) throw new Error("the old build said its data could not be loaded, though a newer version was there to move on to");
    if (pressed) throw new Error("the old build waited for a press on Reload, though its data was gone");
  }
  missing.length = 0;
  await sleep(1500);
  const now = await running();
  if (now !== newScript) throw new Error(`the page runs ${now}, the new build is ${newScript}`);
  if (missing.length) throw new Error(`the new build asked for files the host does not have: ${[...new Set(missing)].join(", ")}`);
  if (errors.length) throw new Error(`page errors: ${errors.join(" | ")}`);
  steps.push(`the page runs the new build (${now}, data ${newData}), shows a word, asked for no missing file${(await seen(NOTICE)) ? "" : ", and shows no notice"}`);

  // and once more, as a visit on another day: still the new build, no notice
  await page.reload();
  await page.waitForSelector(".stage .w--current");
  await sleep(1500);
  if ((await running()) !== newScript) throw new Error("a later visit fell back to the old build");
  if (await seen(NOTICE)) throw new Error("a later visit shows the notice again though nothing changed");
  steps.push("a later visit still runs the new build, with no notice");
} catch (e) {
  failed = String(e?.message ?? e).split("\n")[0];
  const text = await page.evaluate(() => document.querySelector(".main")?.innerText.replace(/\s+/g, " ").slice(0, 200) ?? "").catch(() => "");
  failed += `; the page runs ${await running()} and says: "${text}"`;
  if (missing.length) failed += `; files asked for that the host does not have: ${[...new Set(missing)].join(", ")}`;
}

await browser.close();
server.close();
console.log(`# ${engineName} ${browser.version?.() ?? ""}  old ${oldScript}  new ${newScript}  the visitor comes back ${when}`);
for (const s of steps) console.log(`  ${s}`);
console.log(failed ? `FAIL  update  : ${failed}` : "PASS  update");
process.exit(failed ? 1 : 0);
