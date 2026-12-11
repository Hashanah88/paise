/* ==========================================================================
   Paisa server — static file serving
   Serves the app shell and assets, with ETag revalidation and a strict
   allow-list so database files and server code are never exposed.
   ========================================================================== */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { SECURITY_HEADERS } = require("./http");

const ROOT = path.join(__dirname, "..");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
};

/** Directories and files that must never be served. */
const BLOCKED = [/^server[\\/]/i, /^scripts[\\/]/i, /^node_modules[\\/]/i, /\.db(-wal|-shm)?$/i, /^\./];

function resolve(urlPath) {
  let rel = decodeURIComponent(urlPath.split("?")[0]);
  if (rel === "/" || rel === "") rel = "/index.html";
  rel = rel.replace(/^\/+/, "");
  if (rel.includes("\0")) return null;
  if (BLOCKED.some((re) => re.test(rel))) return null;

  const file = path.resolve(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep) || file === ROOT) return null;
  return file;
}

function serveStatic(req, res, urlPath) {
  const file = resolve(urlPath);
  if (!file) return false;

  let stat;
  try {
    stat = fs.statSync(file);
  } catch (err) {
    return false;
  }
  if (!stat.isFile()) return false;

  const ext = path.extname(file).toLowerCase();
  const type = TYPES[ext];
  if (!type) return false;

  const etag = '"' + crypto.createHash("sha1").update(`${stat.size}:${stat.mtimeMs}`).digest("hex").slice(0, 16) + '"';
  const headers = {
    "Content-Type": type,
    "Content-Length": stat.size,
    ETag: etag,
    ...SECURITY_HEADERS,
  };

  // The shell and the service worker must always revalidate so updates land.
  const noCache = ext === ".html" || path.basename(file) === "sw.js";
  headers["Cache-Control"] = noCache ? "no-cache" : "public, max-age=60, must-revalidate";

  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, { ETag: etag, "Cache-Control": headers["Cache-Control"] });
    return res.end(), true;
  }

  res.writeHead(200, headers);
  if (req.method === "HEAD") return res.end(), true;
  fs.createReadStream(file).pipe(res);
  return true;
}

module.exports = { serveStatic, ROOT };
