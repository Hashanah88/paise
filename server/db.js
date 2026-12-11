/* ==========================================================================
   Paisa server — database layer
   SQLite via node:sqlite (no npm dependencies). Money is stored as integer
   minor units (paise/cents) so arithmetic never drifts.
   ========================================================================== */

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const log = require("./log");

const DATA_DIR = process.env.PAISA_DATA_DIR || path.join(__dirname, "data");
const DEFAULT_DB_FILE = process.env.PAISA_DB || path.join(DATA_DIR, "paisa.db");

/* ---------- small helpers ---------- */

const nowIso = () => new Date().toISOString();
const newId = (prefix) => `${prefix}_${crypto.randomBytes(9).toString("base64url")}`;

/** Rupees (or any major unit) → integer minor units. */
function toMinor(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

/** Integer minor units → major units for the existing UI. */
function toMajor(minor) {
  return Math.round(Number(minor) || 0) / 100;
}

function todayISO() {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/* ---------- schema ---------- */

const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS users (
  id              TEXT PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL DEFAULT '',
  password_hash   TEXT NOT NULL,
  password_salt   TEXT NOT NULL,
  rev             INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL,
  seen_at     TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  user_agent  TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS settings (
  user_id              TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  income_minor         INTEGER NOT NULL DEFAULT 0,
  pay_day              INTEGER NOT NULL DEFAULT 1,
  split_needs          INTEGER NOT NULL DEFAULT 50,
  split_wants          INTEGER NOT NULL DEFAULT 30,
  split_savings        INTEGER NOT NULL DEFAULT 20,
  currency             TEXT NOT NULL DEFAULT 'INR',
  locale               TEXT NOT NULL DEFAULT 'en-IN',
  theme                TEXT NOT NULL DEFAULT 'light',
  wait_hours           INTEGER NOT NULL DEFAULT 24,
  big_purchase_minor   INTEGER NOT NULL DEFAULT 300000,
  treat_minor          INTEGER NOT NULL DEFAULT 30000,
  onboarded            INTEGER NOT NULL DEFAULT 0,
  rev                  INTEGER NOT NULL DEFAULT 1,
  updated_at           TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  type          TEXT NOT NULL DEFAULT 'bank',
  institution   TEXT NOT NULL DEFAULT '',
  last4         TEXT NOT NULL DEFAULT '',
  opening_minor INTEGER NOT NULL DEFAULT 0,
  color         TEXT NOT NULL DEFAULT '',
  sort          INTEGER NOT NULL DEFAULT 0,
  rev           INTEGER NOT NULL DEFAULT 1,
  deleted_at    TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id, deleted_at);

CREATE TABLE IF NOT EXISTS categories (
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id           TEXT NOT NULL,
  name         TEXT NOT NULL,
  group_name   TEXT NOT NULL,
  icon         TEXT NOT NULL DEFAULT '',
  weight       INTEGER NOT NULL DEFAULT 0,
  budget_minor INTEGER,
  sort         INTEGER NOT NULL DEFAULT 0,
  rev          INTEGER NOT NULL DEFAULT 1,
  deleted_at   TEXT,
  PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS transactions (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type           TEXT NOT NULL CHECK (type IN ('expense','income','transfer')),
  amount_minor   INTEGER NOT NULL CHECK (amount_minor > 0),
  account_id     TEXT NOT NULL,
  to_account_id  TEXT,
  category_id    TEXT,
  date           TEXT NOT NULL,
  note           TEXT NOT NULL DEFAULT '',
  bill_id        TEXT,
  client_id      TEXT,
  rev            INTEGER NOT NULL DEFAULT 1,
  deleted_at     TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tx_user_date ON transactions(user_id, date);
CREATE INDEX IF NOT EXISTS idx_tx_user_rev ON transactions(user_id, rev);
CREATE INDEX IF NOT EXISTS idx_tx_user_account ON transactions(user_id, account_id);

CREATE TABLE IF NOT EXISTS bills (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  amount_minor INTEGER NOT NULL DEFAULT 0,
  due_day      INTEGER NOT NULL DEFAULT 1,
  category_id  TEXT,
  account_id   TEXT,
  active       INTEGER NOT NULL DEFAULT 1,
  rev          INTEGER NOT NULL DEFAULT 1,
  deleted_at   TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bills_user ON bills(user_id, deleted_at);

CREATE TABLE IF NOT EXISTS goals (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  emoji         TEXT NOT NULL DEFAULT '',
  target_minor  INTEGER NOT NULL DEFAULT 0,
  saved_minor   INTEGER NOT NULL DEFAULT 0,
  category_id   TEXT,
  rev           INTEGER NOT NULL DEFAULT 1,
  deleted_at    TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_goals_user ON goals(user_id, deleted_at);

CREATE TABLE IF NOT EXISTS changes (
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rev      INTEGER NOT NULL,
  kind     TEXT NOT NULL,
  entity   TEXT NOT NULL,
  at       TEXT NOT NULL,
  PRIMARY KEY (user_id, rev, entity)
);
`;

/** Migration list. Append new entries; never edit a shipped one. */
const MIGRATIONS = [{ version: 1, sql: SCHEMA_V1 }];

function migrate(db) {
  db.exec("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const row = db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
  let current = row ? Number(row.value) : 0;

  for (const m of MIGRATIONS) {
    if (m.version <= current) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(m.sql);
      db.prepare("INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
        String(m.version)
      );
      db.exec("COMMIT");
      current = m.version;
      log.info("migration_applied", { version: m.version });
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
  return current;
}

function open(file = DEFAULT_DB_FILE) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA busy_timeout = 5000");
  migrate(db);
  return db;
}

/** Run fn inside a transaction; rolls back on throw. */
function tx(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch (e) {
      /* already rolled back */
    }
    throw err;
  }
}

module.exports = {
  open,
  tx,
  migrate,
  toMinor,
  toMajor,
  nowIso,
  newId,
  todayISO,
  DEFAULT_DB_FILE,
  SCHEMA_V1,
};
