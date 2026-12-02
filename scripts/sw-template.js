// Service worker of Quran Word Trainer. Written into dist/sw.js by the build (see vite.config.ts),
// which fills in the three values below.
//
// What it keeps, and when:
//   the app itself        at install, so the app opens without a connection
//   compiled data         when first loaded (the files of one data version never change)
//   page fonts            when first loaded
//   audio                 only when the learner saves a surah for offline use (the page stores it)
// An audio element asks for byte ranges, so saved audio is answered range by range.
// A new version waits until the old pages are closed, or until the page says "skipWaiting".

const BUILD = "__BUILD__";
const DATA_VERSION = "__DATA_VERSION__";
const SHELL = __SHELL__;

const SHELL_CACHE = `qwt-shell-${BUILD}`;
const DATA_CACHE = `qwt-data-${DATA_VERSION}`;
const FONT_CACHE = "qwt-fonts-1";
const AUDIO_CACHE = "qwt-audio-1";
const SCOPE = new URL(self.registration.scope);

self.addEventListener("install", (event) => {
  // Every file is asked for past the browser's own store ("reload"). The host lets a browser keep a file
  // for ten minutes, and a page kept from the deploy before names script files that are gone by now.
  const fresh = SHELL.map((p) => new Request(new URL(p, SCOPE).href, { cache: "reload" }));
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(fresh)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      const old = (name.startsWith("qwt-shell-") && name !== SHELL_CACHE) || (name.startsWith("qwt-data-") && name !== DATA_CACHE);
      if (old) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "skipWaiting") self.skipWaiting();
});

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request.url);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.status === 200) cache.put(request.url, res.clone()).catch(() => { /* storage full: still served */ });
  return res;
}

/** Saved audio, answered whole or as the byte range that was asked for; unsaved audio goes to the network. */
async function audio(request) {
  const cache = await caches.open(AUDIO_CACHE);
  const full = await cache.match(request.url);
  if (!full) return fetch(request);
  const range = /bytes=(\d*)-(\d*)/.exec(request.headers.get("range") ?? "");
  if (!range) return full;
  const blob = await full.blob();
  const size = blob.size;
  let start, end = size - 1;
  if (range[1] !== "") { start = Number(range[1]); if (range[2] !== "") end = Math.min(end, Number(range[2])); }
  else start = Math.max(0, size - Number(range[2]));
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      "Content-Type": full.headers.get("Content-Type") ?? "audio/mpeg",
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1),
      "Accept-Ranges": "bytes",
    },
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE.pathname)) {
    const rel = url.pathname.slice(SCOPE.pathname.length);
    if (request.mode === "navigate") {
      event.respondWith(caches.match(SCOPE.href, { cacheName: SHELL_CACHE }).then((hit) => hit ?? fetch(request)));
    } else if (rel.startsWith("data/")) {
      event.respondWith(cacheFirst(DATA_CACHE, request));
    } else if (rel.startsWith("audio/")) {
      event.respondWith(audio(request));
    } else {
      event.respondWith(caches.match(request.url, { cacheName: SHELL_CACHE }).then((hit) => hit ?? fetch(request)));
    }
    return;
  }
  if (url.hostname === "verses.quran.foundation") event.respondWith(cacheFirst(FONT_CACHE, request));
  else if (url.hostname === "download.quranicaudio.com") event.respondWith(audio(request));
});
