/* ==========================================================================
   Paisa server — row shaping and input validation
   Converts database rows (minor units) into the JSON shape the existing UI
   expects (major units), and validates all incoming values.
   ========================================================================== */

"use strict";

const { toMinor, toMajor } = require("./db");
const { badRequest } = require("./http");

/* ---------- validation ---------- */

function str(value, field, { max = 200, required = false, trim = true } = {}) {
  if (value == null) {
    if (required) throw badRequest(`${field} is required.`);
    return "";
  }
  if (typeof value !== "string") throw badRequest(`${field} must be text.`);
  const out = trim ? value.trim() : value;
  if (required && !out) throw badRequest(`${field} is required.`);
  if (out.length > max) throw badRequest(`${field} is too long (max ${max}).`);
  return out;
}

function amountMinor(value, field = "Amount", { required = true, allowZero = false } = {}) {
  if (value == null || value === "") {
    if (!required) return 0;
    throw badRequest(`${field} is required.`);
  }
  const n = Number(value);
  if (!Number.isFinite(n)) throw badRequest(`${field} must be a number.`);
  if (n < 0 || (!allowZero && n === 0)) throw badRequest(`${field} must be greater than zero.`);
  if (n > 1e11) throw badRequest(`${field} is unrealistically large.`);
  return toMinor(n);
}

function dateISO(value, field = "Date") {
  const out = str(value, field, { max: 10, required: true });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out)) throw badRequest(`${field} must be YYYY-MM-DD.`);
  const d = new Date(out + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) throw badRequest(`${field} is not a real date.`);
  if (d.getTime() > Date.now() + 86400_000 * 2) throw badRequest(`${field} is in the future.`);
  return out;
}

function oneOf(value, allowed, field, fallback) {
  if (value == null || value === "") return fallback;
  if (!allowed.includes(value)) throw badRequest(`${field} must be one of: ${allowed.join(", ")}.`);
  return value;
}

function int(value, field, { min = 0, max = 100000, fallback = 0 } = {}) {
  if (value == null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${field} must be a whole number between ${min} and ${max}.`);
  return n;
}

function bool(value, fallback = false) {
  if (value == null) return fallback;
  return value === true || value === 1 || value === "1" || value === "true";
}

/* ---------- revision tracking ---------- */

function bumpRev(db, userId) {
  db.prepare("UPDATE users SET rev = rev + 1 WHERE id = ?").run(userId);
  const row = db.prepare("SELECT rev FROM users WHERE id = ?").get(userId);
  return row ? Number(row.rev) : 1;
}

function logChange(db, userId, rev, kind, entity) {
  try {
    db.prepare("INSERT OR IGNORE INTO changes (user_id, rev, kind, entity, at) VALUES (?,?,?,?,?)").run(
      userId,
      rev,
      kind,
      entity,
      new Date().toISOString()
    );
  } catch (err) {
    /* audit log must never break a write */
  }
}

/* ---------- mappers (DB row → API shape) ---------- */

const accountOut = (r) => ({
  id: r.id,
  name: r.name,
  type: r.type,
  institution: r.institution || "",
  last4: r.last4 || "",
  opening: toMajor(r.opening_minor),
  color: r.color || "",
});

const categoryOut = (r) => ({
  id: r.id,
  name: r.name,
  group: r.group_name,
  icon: r.icon || "",
  weight: Number(r.weight) || 0,
  budget: r.budget_minor == null ? null : toMajor(r.budget_minor),
});

const txOut = (r) => ({
  id: r.id,
  type: r.type,
  amount: toMajor(r.amount_minor),
  accountId: r.account_id,
  toAccountId: r.to_account_id || null,
  categoryId: r.category_id || null,
  date: r.date,
  note: r.note || "",
  billId: r.bill_id || null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const billOut = (r) => ({
  id: r.id,
  name: r.name,
  amount: toMajor(r.amount_minor),
  dueDay: Number(r.due_day) || 1,
  categoryId: r.category_id || null,
  accountId: r.account_id || null,
  active: !!r.active,
});

const goalOut = (r) => ({
  id: r.id,
  name: r.name,
  emoji: r.emoji || "",
  target: toMajor(r.target_minor),
  saved: toMajor(r.saved_minor),
  categoryId: r.category_id || null,
});

const settingsOut = (r) => ({
  onboarded: !!r.onboarded,
  theme: r.theme,
  rules: {
    waitHours: Number(r.wait_hours) || 24,
    bigPurchase: toMajor(r.big_purchase_minor),
    treat: toMajor(r.treat_minor),
  },
  profile: {
    name: r.name || "",
    income: toMajor(r.income_minor),
    payDay: Number(r.pay_day) || 1,
    split: {
      needs: Number(r.split_needs),
      wants: Number(r.split_wants),
      savings: Number(r.split_savings),
    },
    currency: r.currency,
    locale: r.locale,
  },
});

/* ---------- full state ---------- */

/** Settings joined with the user's display name (name lives on `users`). */
function getSettings(db, userId) {
  return (
    db
      .prepare(
        `SELECT s.*, u.name AS name
           FROM settings s JOIN users u ON u.id = s.user_id
          WHERE s.user_id = ?`
      )
      .get(userId) || null
  );
}

function loadState(db, user) {
  const settings = getSettings(db, user.id);
  if (!settings) throw new Error("Account settings missing.");

  const accounts = db
    .prepare("SELECT * FROM accounts WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort, created_at")
    .all(user.id);
  const categories = db
    .prepare("SELECT * FROM categories WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort, name")
    .all(user.id);
  const transactions = db
    .prepare("SELECT * FROM transactions WHERE user_id = ? AND deleted_at IS NULL ORDER BY date, created_at")
    .all(user.id);
  const bills = db.prepare("SELECT * FROM bills WHERE user_id = ? AND deleted_at IS NULL ORDER BY due_day").all(user.id);
  const goals = db.prepare("SELECT * FROM goals WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at").all(user.id);

  return {
    version: 2,
    rev: Number(user.rev) || 1,
    onboarded: !!settings.onboarded,
    profile: settingsOut(settings).profile,
    rules: settingsOut(settings).rules,
    theme: settings.theme,
    accounts: accounts.map(accountOut),
    categories: categories.map(categoryOut),
    transactions: transactions.map(txOut),
    bills: bills.map(billOut),
    goals: goals.map(goalOut),
  };
}

module.exports = {
  str,
  amountMinor,
  dateISO,
  oneOf,
  int,
  bool,
  bumpRev,
  logChange,
  accountOut,
  categoryOut,
  txOut,
  billOut,
  goalOut,
  settingsOut,
  getSettings,
  loadState,
};
