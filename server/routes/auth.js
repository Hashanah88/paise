/* ==========================================================================
   Paisa server — auth routes
   ========================================================================== */

"use strict";

const { sendJson, readJson, badRequest, unauthorized, rateLimit, clientIp, cookie } = require("../http");
const log = require("../log");
const A = require("../auth");
const { loadState } = require("../shape");

const loginLimiter = rateLimit({ windowMs: 60_000, max: 10 });
const signupLimiter = rateLimit({ windowMs: 60 * 60_000, max: 8 });
const passwordLimiter = rateLimit({ windowMs: 60 * 60_000, max: 10 });

const secureCookies = () => process.env.PAISA_SECURE_COOKIES === "1";

function setSession(res, token, maxAgeSeconds) {
  res.setHeader(
    "Set-Cookie",
    cookie(A.SESSION_COOKIE, token, { maxAge: maxAgeSeconds, secure: secureCookies() })
  );
}

async function signup(ctx) {
  const { req, res, db } = ctx;
  signupLimiter("signup:" + clientIp(req));
  const body = await readJson(req);

  let user;
  try {
    user = A.createUser(db, { email: body.email, password: body.password, name: body.name });
  } catch (err) {
    throw badRequest(err.message);
  }

  const session = A.createSession(db, user.id, req.headers["user-agent"]);
  setSession(res, session.token, A.SESSION_DAYS * 86400);
  log.info("signup", { userId: user.id, ip: clientIp(req) });
  sendJson(res, 201, { user: { id: user.id, email: user.email, name: user.name }, expiresAt: session.expiresAt });
}

async function login(ctx) {
  const { req, res, db } = ctx;
  const body = await readJson(req);
  const email = A.normalizeEmail(body.email);
  loginLimiter("login:" + clientIp(req) + ":" + email);

  const row = A.findUserByEmail(db, email);
  const ok = row && A.verifyPassword(String(body.password || ""), row.password_salt, row.password_hash);
  if (!ok) {
    log.warn("login_failed", { ip: clientIp(req) });
    throw unauthorized("Email or password is incorrect.");
  }

  // Rehash if the stored parameters ever change; keeps old accounts working.
  const session = A.createSession(db, row.id, req.headers["user-agent"]);
  A.cleanupSessions(db);
  setSession(res, session.token, A.SESSION_DAYS * 86400);
  log.info("login", { userId: row.id, ip: clientIp(req) });
  sendJson(res, 200, {
    user: { id: row.id, email: row.email, name: row.name },
    expiresAt: session.expiresAt,
  });
}

async function logout(ctx) {
  const { req, res, db } = ctx;
  A.destroySession(db, req);
  res.setHeader("Set-Cookie", cookie(A.SESSION_COOKIE, "", { maxAge: 0, secure: secureCookies() }));
  sendJson(res, 200, { ok: true });
}

async function me(ctx) {
  const { res, db, user } = ctx;
  if (!user) return sendJson(res, 200, { user: null });
  sendJson(res, 200, {
    user: { id: user.id, email: user.email, name: user.name },
    rev: user.rev,
  });
}

/** Full state after sign-in so the client can hydrate in one request. */
async function bootstrap(ctx) {
  const { res, db, user } = ctx;
  if (!user) throw unauthorized();
  sendJson(res, 200, loadState(db, user));
}

/* ---------- account security ---------- */

/** Change the password from inside the app. Signs other devices out. */
async function changePassword(ctx) {
  const { req, res, db, user } = ctx;
  passwordLimiter("password:" + user.id);
  const body = await readJson(req);

  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
  if (!row) throw unauthorized();

  if (!A.verifyPassword(String(body.currentPassword || ""), row.password_salt, row.password_hash)) {
    throw badRequest("Your current password is not correct.");
  }

  const next = String(body.newPassword || "");
  if (next.length < 8) throw badRequest("Use at least 8 characters for your new password.");
  if (next.length > 200) throw badRequest("That password is too long.");
  if (next === String(body.currentPassword || "")) {
    throw badRequest("Choose a password different from your current one.");
  }

  const { hash, salt } = A.hashPassword(next);
  db.prepare("UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?").run(hash, salt, user.id);

  // Other sessions must not keep working with the old password.
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
  const session = A.createSession(db, user.id, req.headers["user-agent"]);
  setSession(res, session.token, A.SESSION_DAYS * 86400);

  log.info("password_changed", { userId: user.id });
  sendJson(res, 200, { ok: true, expiresAt: session.expiresAt });
}

/** Sign out of every device, including this one. */
async function logoutAll(ctx) {
  const { res, db, user } = ctx;
  db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
  res.setHeader("Set-Cookie", cookie(A.SESSION_COOKIE, "", { maxAge: 0, secure: secureCookies() }));
  sendJson(res, 200, { ok: true });
}

module.exports = { signup, login, logout, logoutAll, me, bootstrap, changePassword };
