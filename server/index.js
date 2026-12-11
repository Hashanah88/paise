/* ==========================================================================
   Paisa server — entry point
   Zero dependencies: node:http, node:sqlite, node:crypto.
   Run:  node server/index.js        (PORT=8787 by default)
   ========================================================================== */

"use strict";

const http = require("node:http");
const path = require("node:path");

const DB = require("./db");
const log = require("./log");
const { sendJson, sendError, unauthorized, notFound, forbidden, assertSameOrigin, clientIp, rateLimit, SECURITY_HEADERS } = require("./http");
const A = require("./auth");
const authRoutes = require("./routes/auth");
const data = require("./routes/data");
const statements = require("./routes/statement");
const { sync } = require("./routes/sync");
const { serveStatic } = require("./static");

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || "127.0.0.1";

const db = DB.open(process.env.PAISA_DB || undefined);
const globalLimiter = rateLimit({ windowMs: 60_000, max: 600 });

const CSP = [
  "default-src 'self'",
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "form-action 'self'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join("; ");

/* ---------- router ---------- */

function route(pathname) {
  const parts = pathname.replace(/^\/+|\/+$/g, "").split("/");
  if (parts[0] !== "api") return null;

  const [, a, b, c] = parts;
  const key = [a, b, c].filter(Boolean).join("/");

  const table = {
    "health": { GET: async (ctx) => sendJson(ctx.res, 200, { ok: true, service: "paisa", schema: 2, time: new Date().toISOString() }), public: true },

    "auth/signup": { POST: authRoutes.signup, public: true },
    "auth/login": { POST: authRoutes.login, public: true },
    "auth/logout": { POST: authRoutes.logout, public: true },
    "auth/logout-all": { POST: authRoutes.logoutAll },
    "auth/password": { POST: authRoutes.changePassword },
    "auth/me": { GET: authRoutes.me, public: true },

    "state": { GET: authRoutes.bootstrap },

    "profile": { PATCH: data.updateProfile, PUT: data.updateProfile },
    "settings": { PATCH: data.updatePreferences, PUT: data.updatePreferences },
    "rules": { PUT: data.updateRules, PATCH: data.updateRules },

    "accounts": { POST: data.createAccount },
    "transactions": { GET: data.listTransactions, POST: data.createTransaction },
    "bills": { POST: data.createBill },
    "goals": { POST: data.createGoal },
    "budgets": { PUT: data.setBudgets, PATCH: data.setBudgets },

    "statement": { GET: statements.statement },
    "export.json": { GET: statements.exportJson },
    "export.csv": { GET: statements.exportCsv },
    "import": { POST: statements.importJson },
    "sync": { GET: sync },
  };

  if (table[key]) return { match: table[key], params: [], name: key };

  // Paths with an id: /api/<resource>/<id>[/action]
  const withId = {
    accounts: { PATCH: data.updateAccount, PUT: data.updateAccount, DELETE: data.deleteAccount },
    transactions: { PATCH: data.updateTransaction, PUT: data.updateTransaction, DELETE: data.deleteTransaction },
    bills: { PATCH: data.updateBill, PUT: data.updateBill, DELETE: data.deleteBill },
    goals: { PATCH: data.updateGoal, PUT: data.updateGoal, DELETE: data.deleteGoal, actions: { contribute: { POST: data.contributeGoal } } },
  };

  const res = withId[a];
  if (res && b) {
    if (c && res.actions && res.actions[c]) return { match: res.actions[c], params: [b], name: `${a}/${b}/${c}` };
    if (!c) return { match: res, params: [b], name: `${a}/${b}` };
  }

  return null;
}

/* ---------- request handling ---------- */

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  globalLimiter(clientIp(req));

  if (!url.pathname.startsWith("/api/")) {
    if (url.pathname !== "/" && !path.extname(url.pathname)) {
      // Hash routing means only "/" needs the shell; anything else 404s.
      return sendJson(res, 404, { error: "Not found." });
    }
    if (serveStatic(req, res, url.pathname)) return;
    return sendJson(res, 404, { error: "Not found." });
  }

  if (!["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE"].includes(req.method)) {
    throw forbidden("Method not allowed.");
  }
  assertSameOrigin(req);

  const found = route(url.pathname);
  if (!found) throw notFound("No such endpoint.");
  const handler = found.match[req.method];
  if (!handler) {
    res.setHeader("Allow", Object.keys(found.match).join(", "));
    throw notFound(`${req.method} is not supported here.`);
  }

  // Resolve the session for every route: public ones tolerate a missing user,
  // protected ones reject. /api/auth/me relies on this.
  const user = A.userFromRequest(db, req);
  if (!found.match.public && !user) throw unauthorized();
  if (user) res.paisaUserId = user.id;

  return handler({ req, res, db, user, params: found.params }, ...found.params);
}

const server = http.createServer((req, res) => {
  const isHtml = !req.url.startsWith("/api/") && (req.url === "/" || req.url.startsWith("/index"));
  if (isHtml) res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Paisa-Server", "1");

  const started = Date.now();
  const pathname = String(req.url || "").split("?")[0];
  const isApi = pathname.startsWith("/api/");

  res.on("finish", () => {
    if (!isApi) return;
    log.info("request", {
      method: req.method,
      path: pathname,
      status: res.statusCode,
      ms: Date.now() - started,
      ip: clientIp(req),
      ...(res.paisaUserId ? { userId: res.paisaUserId } : {}),
    });
  });

  handle(req, res).catch((err) => {
    if (res.headersSent) {
      try { res.end(); } catch (e) {}
      log.warn("response_aborted", { path: pathname, ...log.err(err) });
      return;
    }
    if (!(err && err.status && err.status < 500)) {
      log.error("request_failed", { method: req.method, path: pathname, ...log.err(err) });
    }
    sendError(res, err);
  });
});

server.requestTimeout = 30_000;
server.headersTimeout = 35_000;

function shutdown(signal) {
  log.info("shutdown", { signal });
  server.close(() => {
    try { db.close(); } catch (e) {}
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("unhandledRejection", (err) => log.error("unhandled_rejection", log.err(err)));

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    log.info("started", {
      url: `http://${HOST}:${PORT}`,
      database: process.env.PAISA_DB || DB.DEFAULT_DB_FILE,
      secureCookies: process.env.PAISA_SECURE_COOKIES === "1",
      node: process.version,
    });
  });
}

module.exports = { server, handle, db };
