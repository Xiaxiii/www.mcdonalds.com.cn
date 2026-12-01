import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".cjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8"
};

function safeResolve(baseDir, relPath) {
  const full = path.resolve(baseDir, relPath.replace(/^\/+/, ""));
  if (!full.startsWith(baseDir)) return null;
  return full;
}

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname.startsWith("/api/")) {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (pathname === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (pathname === "/thumbnail") {
    res.writeHead(200, { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "no-store" });
    res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="20" fill="#d9cfc9"/><circle cx="20" cy="15" r="7" fill="#8f7e77"/><path d="M8 36c2-7 8-10 12-10s10 3 12 10" fill="#8f7e77"/></svg>');
    return;
  }

  // Map SillyTavern host module requests (/scripts/*) to test/site/scripts/*
  if (pathname.startsWith("/scripts/")) {
    const mockFile = safeResolve(path.join(ROOT, "test", "site"), pathname);
    if (mockFile && fs.existsSync(mockFile) && fs.statSync(mockFile).isFile()) {
      sendFile(res, mockFile);
      return;
    }
  }

  const targetRel = pathname === "/" ? "index.html" : pathname;
  let filePath = safeResolve(ROOT, targetRel);
  if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }
  if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    sendFile(res, filePath);
    return;
  }

  // Also check /public for static assets
  const pubFile = safeResolve(path.join(ROOT, "public"), targetRel);
  if (pubFile && fs.existsSync(pubFile) && fs.statSync(pubFile).isFile()) {
    sendFile(res, pubFile);
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Preview server running at http://localhost:${PORT}`);
});
