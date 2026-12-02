// Static server for the built app: serves dist/ under /quran-word-trainer/, with byte ranges (audio needs them).
// Usage: node tests/browser/serve.mjs [port=4173] [dir=dist]
import http from "node:http";
import { stat, open } from "node:fs/promises";
import path from "node:path";

const BASE = "/quran-word-trainer/";
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".mp3": "audio/mpeg",
};

export function serve(port = 4173, dir = "dist") {
  const root = path.resolve(dir);
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if (!url.pathname.startsWith(BASE)) { res.writeHead(404); res.end("not found"); return; }
    const rel = decodeURIComponent(url.pathname.slice(BASE.length)) || "index.html";
    const file = path.join(root, path.normalize(rel));
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    try {
      const size = (await stat(file)).size;
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
      let start = 0, end = size - 1, code = 200;
      if (m) {
        if (m[1] !== "") { start = Number(m[1]); if (m[2] !== "") end = Math.min(size - 1, Number(m[2])); }
        else if (m[2] !== "") start = size - Number(m[2]);
        code = 206;
      }
      const headers = { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "accept-ranges": "bytes", "content-length": end - start + 1, "cache-control": "no-store" };
      if (code === 206) headers["content-range"] = `bytes ${start}-${end}/${size}`;
      res.writeHead(code, headers);
      if (req.method === "HEAD") { res.end(); return; }
      const fh = await open(file, "r");
      const stream = fh.createReadStream({ start, end });
      stream.pipe(res);
      stream.on("close", () => fh.close());
    } catch { res.writeHead(404); res.end("not found"); }
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] ?? 4173);
  await serve(port, process.argv[3] ?? "dist");
  console.log(`serving at http://127.0.0.1:${port}${BASE}`);
}
