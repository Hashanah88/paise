/* ==========================================================================
   Paisa server — authentication
   scrypt password hashing, opaque session tokens stored as SHA-256 hashes,
   and per-user seeding of default categories.
   ========================================================================== */

"use strict";

const crypto = require("node:crypto");
const { nowIso, newId, tx } = require("./db");

const SESSION_COOKIE = "paisa_sid";
const SESSION_DAYS = 30;
const SCRYPT_KEYLEN = 64;

const DEFAULT_CATEGORIES = [
  { id: "rent", name: "Rent & housing", group: "needs", icon: "🏠", weight: 28 },
  { id: "groceries", name: "Groceries", group: "needs", icon: "🛒", weight: 16 },
  { id: "utilities", name: "Utilities", group: "needs", icon: "💡", weight: 6 },
  { id: "transport", name: "Transport", group: "needs", icon: "🚌", weight: 8 },
  { id: "health", name: "Health", group: "needs", icon: "💊", weight: 6 },
  { id: "insurance", name: "Insurance", group: "needs", icon: "🛡️", weight: 5 },
  { id: "education", name: "Education", group: "needs", icon: "🎓", weight: 4 },
  { id: "loans", name: "Loan EMI", group: "needs", icon: "🏦", weight: 5 },
  { id: "dining", name: "Dining out", group: "wants", icon: "🍽️", weight: 9 },
  { id: "shopping", name: "Shopping", group: "wants", icon: "🛍️", weight: 7 },
  { id: "entertainment", name: "Entertainment", group: "wants", icon: "🎬", weight: 4 },
  { id: "subscriptions", name: "Subscriptions", group: "wants", icon: "🔁", weight: 3 },
  { id: "travel", name: "Travel", group: "wants", icon: "✈️", weight: 4 },
  { id: "personal", name: "Personal care", group: "wants", icon: "💅", weight: 3 },
  { id: "gifts", name: "Gifts & giving", group: "wants", icon: "🎁", weight: 3 },
  { id: "fitness", name: "Fitness", group: "wants", icon: "🏋️", weight: 3 },
  { id: "emergency", name: "Emergency fund", group: "savings", icon: "🛟", weight: 10 },
  { id: "invest", name: "Investments", group: "savings", icon: "📈", weight: 8 },
  { id: "retirement", name: "Retirement", group: "savings", icon: "🌱", weight: 2 },
  { id: "salary", name: "Salary", group: "income", icon: "💼" },
  { id: "freelance", name: "Freelance", group: "income", icon: "💻" },
  { id: "interest", name: "Interest", group: "income", icon: "🪙" },
  { id: "other-income", name: "Other income", group: "income", icon: "➕" },
];

/* ---------- passwords ---------- */

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(String(password), salt, SCRYPT_KEYLEN).toString("hex");
  return { hash, salt };
}

function verifyPassword(password, salt, expectedHash) {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(String(expectedHash), "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/* ---------- sessions ---------- */

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

function createSession(db, userId, userAgent = "") {
  const token = crypto.randomBytes(32).toString("base64url");
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400_000);
  db.prepare(
    "INSERT INTO sessions (token_hash, user_id, created_at, seen_at, expires_at, user_agent) VALUES (?,?,?,?,?,?)"
  ).run(hashToken(token), userId, now.toISOString(), now.toISOString(), expires.toISOString(), String(userAgent).slice(0, 255));
  return { token, expiresAt: expires.toISOString() };
}

function userFromRequest(db, req) {
  const { parseCookies } = require("./http");
  const cookies = parseCookies(req.headers.cookie || "");
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;

  const row = db
    .prepare(
      `SELECT s.user_id, s.expires_at, u.id, u.email, u.name, u.rev, u.created_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?`
    )
    .get(hashToken(token));

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
    return null;
  }

  db.prepare("UPDATE sessions SET seen_at = ? WHERE token_hash = ?").run(nowIso(), hashToken(token));
  return { id: row.id, email: row.email, name: row.name, rev: row.rev, createdAt: row.created_at };
}

function destroySession(db, req) {
  const { parseCookies } = require("./http");
  const token = parseCookies(req.headers.cookie || "")[SESSION_COOKIE];
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}

function cleanupSessions(db) {
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(nowIso());
}

/* ---------- users ---------- */

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}

function createUser(db, { email, password, name = "" }) {
  const clean = normalizeEmail(email);
  if (!validEmail(clean)) throw new Error("Enter a valid email address.");
  if (typeof password !== "string" || password.length < 8) {
    throw new Error("Use at least 8 characters for your password.");
  }
  if (password.length > 200) throw new Error("That password is too long.");

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(clean);
  if (existing) throw new Error("An account with that email already exists.");

  const { hash, salt } = hashPassword(password);
  const id = newId("usr");
  const now = nowIso();

  tx(db, () => {
    db.prepare("INSERT INTO users (id, email, name, password_hash, password_salt, rev, created_at) VALUES (?,?,?,?,?,?,?)").run(
      id,
      clean,
      String(name || "").trim().slice(0, 80),
      hash,
      salt,
      1,
      now
    );
    db.prepare(
      "INSERT INTO settings (user_id, updated_at) VALUES (?, ?)"
    ).run(id, now);
    const insertCat = db.prepare(
      "INSERT INTO categories (user_id, id, name, group_name, icon, weight, budget_minor, sort) VALUES (?,?,?,?,?,?,NULL,?)"
    );
    DEFAULT_CATEGORIES.forEach((c, i) => {
      insertCat.run(id, c.id, c.name, c.group, c.icon, c.weight == null ? 0 : c.weight, i);
    });
  });

  return { id, email: clean, name, rev: 1 };
}

function findUserByEmail(db, email) {
  return db.prepare("SELECT * FROM users WHERE email = ?").get(normalizeEmail(email)) || null;
}

module.exports = {
  SESSION_COOKIE,
  SESSION_DAYS,
  DEFAULT_CATEGORIES,
  hashPassword,
  verifyPassword,
  createSession,
  userFromRequest,
  destroySession,
  cleanupSessions,
  createUser,
  findUserByEmail,
  normalizeEmail,
  validEmail,
  hashToken,
};
