/* ==========================================================================
   Paisa server — HTTP helpers
   Small, dependency-free utilities: JSON responses, cookies, body parsing,
   security headers and CORS-free origin checking.
   ========================================================================== */

"use strict";

const MAX_BODY = 1024 * 1024; // 1 MB is plenty for one user's request

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details || null;
  }
}

const badRequest = (msg, details) => new HttpError(400, msg, details);
const unauthorized = (msg = "Sign in required.") => new HttpError(401, msg);
const forbidden = (msg = "Not allowed.") => new HttpError(403, msg);
const notFound = (msg = "Not found.") => new HttpError(404, msg);
const tooMany = (msg = "Too many attempts. Wait a moment and try again.") => new HttpError(429, msg);

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Cross-Origin-Opener-Policy": "same-origin",
};

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    ...SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(body);
}

function sendError(res, err) {
  const status = err instanceof HttpError ? err.status : 500;
  sendJson(res, status, {
    error: status >= 500 ? "Something went wrong on the server." : err.message,
    ...(err.details && status < 500 ? { details: err.details } : {}),
  });
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (req.method === "GET" || req.method === "HEAD") return resolve({});
    const type = String(req.headers["content-type"] || "");
    if (!type.includes("application/json")) {
      return reject(new HttpError(415, "Send JSON with Content-Type: application/json."));
    }
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, "Request body too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return reject(badRequest("Expected a JSON object."));
        }
        resolve(parsed);
      } catch (err) {
        reject(badRequest("Malformed JSON body."));
      }
    });
    req.on("error", reject);
  });
}

/* ---------- cookies ---------- */

function parseCookies(header = "") {
  const out = {};
  for (const part of String(header).split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    if (!key) continue;
    out[key] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function cookie(name, value, { maxAge, secure = false, path = "/" } = {}) {
  const bits = [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, "HttpOnly", "SameSite=Lax"];
  if (maxAge !== undefined) bits.push(`Max-Age=${maxAge}`);
  if (secure) bits.push("Secure");
  return bits.join("; ");
}

/* ---------- request context ---------- */

function clientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (fwd) return String(fwd).split(",")[0].trim();
  return (req.socket && req.socket.remoteAddress) || "unknown";
}

/**
 * Reject cross-site state-changing requests. SameSite=Lax already blocks most
 * cases; this closes the gap for clients that omit Origin.
 */
function assertSameOrigin(req) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin) {
    try {
      if (new URL(origin).host !== host) throw forbidden("Cross-origin request blocked.");
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw forbidden("Cross-origin request blocked.");
    }
    return;
  }
  // No Origin header: require the app's own marker header (set by js/api.js).
  if (req.headers["x-paisa-client"] !== "web") throw forbidden("Missing request origin.");
}

/** Fixed-window rate limiter held in memory. Good enough for one process. */
function rateLimit({ windowMs = 60_000, max = 10 } = {}) {
  const hits = new Map();
  return function check(key) {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }
    entry.count++;
    if (entry.count > max) throw tooMany();
    if (hits.size > 10_000) {
      for (const [k, v] of hits) if (now > v.resetAt) hits.delete(k);
    }
  };
}

module.exports = {
  HttpError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  tooMany,
  sendJson,
  sendError,
  readJson,
  parseCookies,
  cookie,
  clientIp,
  assertSameOrigin,
  rateLimit,
  SECURITY_HEADERS,
};
