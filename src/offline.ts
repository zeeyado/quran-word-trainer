// Keeping the app and chosen surahs usable without a connection.
//
// The service worker (scripts/sw-template.js) keeps the app, and the data and fonts that pass through it.
// Audio is large, so it is only kept when the learner asks: this file downloads it and puts it in the
// cache the service worker answers audio requests from.
import { DATA_VERSION } from "./data/index";

// the same names as in scripts/sw-template.js
const AUDIO_CACHE = "qwt-audio-1";
const FONT_CACHE = "qwt-fonts-1";
const DATA_CACHE = `qwt-data-${DATA_VERSION}`;

export const offlineSupported = "serviceWorker" in navigator && "caches" in window;

let registration: ServiceWorkerRegistration | null = null;

/** Start the service worker. `onUpdateReady` is called when a new version of the app has been fetched and waits. */
export function registerServiceWorker(onUpdateReady: () => void): void {
  if (!offlineSupported || !import.meta.env.PROD) return;
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then((reg) => {
    if (!reg) return; // some settings answer without a registration
    registration = reg;
    const watch = (worker: ServiceWorker | null) => {
      worker?.addEventListener("statechange", () => {
        // "installed" while another version controls the page means: an update, waiting
        if (worker.state === "installed" && navigator.serviceWorker.controller) onUpdateReady();
      });
    };
    if (reg.waiting && navigator.serviceWorker.controller) onUpdateReady();
    watch(reg.installing);
    reg.addEventListener("updatefound", () => watch(reg.installing));
  }, () => { /* no service worker: the app works as before, online only */ });
}

/** Switch to the waiting version: it takes over, then the page reloads once. */
export function applyUpdate(): void {
  const waiting = registration?.waiting;
  if (!waiting) { location.reload(); return; }
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
  waiting.postMessage("skipWaiting");
}

const MOVED_KEY = "qwt-moved-on";

/**
 * The host no longer has the data files of this version of the app: a newer version has been deployed, and
 * this page was opened from what the device kept. Fetches the newer version and reloads into it.
 * Resolves true when the page is about to reload, false when there is nothing newer (the fault is then
 * something else and is shown). Tried once per tab and data version, so a broken deploy cannot make the
 * page reload for ever.
 */
export function moveToNewVersion(): Promise<boolean> {
  // several files can be found missing at once: they all wait for the one move
  moving ??= move();
  return moving;
}
let moving: Promise<boolean> | null = null;

async function move(): Promise<boolean> {
  try {
    if (sessionStorage.getItem(MOVED_KEY) === DATA_VERSION) return false;
    sessionStorage.setItem(MOVED_KEY, DATA_VERSION);
  } catch {
    return false; // nowhere to note that it was tried
  }
  const reload = () => { location.reload(); return true; };
  if (!offlineSupported || !import.meta.env.PROD) return reload();
  try {
    const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
    // no service worker in charge: the browser's own reload asks the host for the page again
    if (!reg || !navigator.serviceWorker.controller) return reload();
    const take = (worker: ServiceWorker) => {
      navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
      worker.postMessage("skipWaiting");
      return true;
    };
    if (reg.waiting) return take(reg.waiting);
    // ask the host for a newer service worker; once it has fetched the new app, switch to it
    return await new Promise<boolean>((resolve) => {
      const watch = (worker: ServiceWorker | null) => {
        if (!worker) return;
        const look = () => {
          if (worker.state === "installed") resolve(take(worker));
          else if (worker.state === "redundant") resolve(false);
        };
        worker.addEventListener("statechange", look);
        look();
      };
      reg.addEventListener("updatefound", () => watch(reg.installing));
      watch(reg.installing);
      reg.update().then(() => {
        if (reg.waiting) resolve(take(reg.waiting));
        else if (!reg.installing) resolve(false); // the host has nothing newer
      }, () => resolve(false));
    });
  } catch {
    return false;
  }
}

export interface SurahFiles {
  reciter: number;
  chapter: number;
  audioUrl: string;
  /** Size of the audio file, for the progress bar when the server does not say. */
  audioBytes: number;
  fontUrls: string[];
}

export async function isSaved(audioUrl: string): Promise<boolean> {
  if (!offlineSupported) return false;
  try {
    return (await (await caches.open(AUDIO_CACHE)).match(audioUrl)) !== undefined;
  } catch {
    return false;
  }
}

/**
 * Keep one surah of one reciter on the device: words, timings, page fonts and the sound.
 * `onProgress` gets the share of the sound that has arrived, 0 to 1.
 */
export async function saveSurah(files: SurahFiles, onProgress: (share: number) => void, signal: AbortSignal): Promise<void> {
  if (!offlineSupported) throw new Error("This browser cannot keep files for use without a connection.");
  // Ask the browser not to clear the saved files when space runs low. Firefox asks the person,
  // so the answer is not waited for: saving goes on either way.
  void navigator.storage?.persist?.().catch(() => false);

  // words, timings and fonts go into the caches the service worker reads from
  const keep = async (cacheName: string, url: string) => {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`A file could not be fetched (${res.status}).`);
    await (await caches.open(cacheName)).put(url, res);
  };
  const base = `${import.meta.env.BASE_URL}data/${DATA_VERSION}`;
  await Promise.all([
    keep(DATA_CACHE, `${base}/words/${files.chapter}.json`),
    keep(DATA_CACHE, `${base}/timings/${files.reciter}/${files.chapter}.json`),
    ...files.fontUrls.map((url) => keep(FONT_CACHE, url)),
  ]);

  const res = await fetch(files.audioUrl, { mode: "cors", signal });
  if (!res.ok || !res.body) throw new Error(`The sound could not be fetched (${res.status}).`);
  const total = Number(res.headers.get("content-length")) || files.audioBytes;
  const reader = res.body.getReader();
  const chunks: BlobPart[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (total > 0) onProgress(Math.min(1, got / total));
  }
  const blob = new Blob(chunks, { type: "audio/mpeg" });
  const cache = await caches.open(AUDIO_CACHE);
  await cache.put(files.audioUrl, new Response(blob, { headers: { "Content-Type": "audio/mpeg", "Content-Length": String(blob.size) } }));
  onProgress(1);
}

export async function removeSaved(audioUrl: string): Promise<void> {
  if (!offlineSupported) return;
  await (await caches.open(AUDIO_CACHE)).delete(audioUrl);
}

/** Remove the sound of every saved surah. Returns how many files were removed. */
export async function removeAllSaved(): Promise<number> {
  if (!offlineSupported) return 0;
  const cache = await caches.open(AUDIO_CACHE);
  const keys = await cache.keys();
  await Promise.all(keys.map((k) => cache.delete(k)));
  return keys.length;
}

/** Number of surahs whose sound is saved. */
export async function savedCount(): Promise<number> {
  if (!offlineSupported) return 0;
  try {
    return (await (await caches.open(AUDIO_CACHE)).keys()).length;
  } catch {
    return 0;
  }
}
