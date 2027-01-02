import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const files: Record<string, string> = {
  "/full.mp4": "full.mp4", "/video.mp4": "video.mp4", "/video-backup.mp4": "video.mp4",
  "/audio-delayed.m4a": "audio.m4a",
};
const server = await createServer({ configFile: false, root,
  server: { port: 4179, host: "127.0.0.1", strictPort: true },
  plugins: [react(), { name: "reader-video-fixtures", configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url || "/", "http://127.0.0.1").pathname;
      if (["/reader-video-test", "/zh/reader-video-test", "/zh/reader-episodes-test", "/zh/study-player-dock-test"].includes(path)) {
        const fixture = path.endsWith("study-player-dock-test") ? "study-player-dock" : path.endsWith("reader-episodes-test") ? "reader-episodes" : "reader-video";
        res.setHeader("Content-Type", "text/html");
        res.end(await server.transformIndexHtml(path, `<!doctype html><html lang="zh"><head><style>
          body{margin:0}#root{width:800px}.reader-video-frame{width:800px;height:450px}
          .reader-video-element{width:100%;height:100%}.reader-video-audio-track{display:none}
          .reader-episode-players{position:relative}.reader-episode-preparing{position:absolute;inset:0;opacity:0;pointer-events:none}
        </style></head><body><div id="root"></div><script type="module" src="/e2e/fixtures/${fixture}.tsx"></script></body></html>`));
        return;
      }
      if (path === "/blocked.mp4" || path === "/blocked-backup.mp4") {
        res.statusCode = 403; res.setHeader("Content-Type", "text/html"); res.end("Forbidden"); return;
      }
      const file = files[path];
      if (!file) { next(); return; }
      const buffer = await readFile(resolve(root, "e2e/fixtures", file));
      const match = req.headers.range?.match(/bytes=(\d+)-(\d*)/);
      const start = match ? Number(match[1]) : 0;
      const end = match?.[2] ? Math.min(Number(match[2]), buffer.length - 1) : buffer.length - 1;
      if (path === "/audio-delayed.m4a") await new Promise(resolve => setTimeout(resolve, 300));
      res.setHeader("Content-Type", file.endsWith("m4a") ? "audio/mp4" : "video/mp4");
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Length", end - start + 1);
      if (match) { res.statusCode = 206; res.setHeader("Content-Range", `bytes ${start}-${end}/${buffer.length}`); }
      res.end(buffer.subarray(start, end + 1));
    });
  } }],
});
await server.listen();
console.log("Reader video test server ready");
