/* ==========================================================================
   Paisa server â€” data routes (accounts, entries, bills, goals, budgets)
   Every query is scoped by user_id. Deletes are soft so other devices can
   learn about them during sync.
   ========================================================================== */

"use strict";

const { sendJson, readJson, badRequest, notFound } = require("../http");
const D = require("./../db");
const S = require("../shape");

const ACCOUNT_TYPES = ["bank", "cash", "card", "wallet", "savings"];
const TX_TYPES = ["expense", "income", "transfer"];

const signedMinor = (value, field) => {
  const n = Number(value);
  if (!Number.isFinite(n)) throw badRequest(`${field} must be a number.`);
  if (Math.abs(n) > 1e11) throw badRequest(`${field} is unrealistically large.`);
  return D.toMinor(n);
};

const getAccount = (db, userId, id) =>
  db.prepare("SELECT * FROM accounts WHERE id = ? AND user_id = ? AND deleted_at IS NULL").get(id, userId);

const getCategory = (db, userId, id) =>
  db.prepare("SELECT * FROM categories WHERE id = ? AND user_id = ? AND deleted_at IS NULL").get(id, userId);

function writeHeaders(res, rev) {
  res.setHeader("X-Paisa-Rev", String(rev));
}

/* ---------- profile & settings ---------- */

async function updateProfile(ctx) {
  const { req, res, db, user } = ctx;
  const body = await readJson(req);
  const row = S.getSettings(db, user.id);
  if (!row) throw notFound("Settings missing.");

  const name = body.name == null ? row.name ?? "" : S.str(body.name, "Name", { max: 80 });

  let income = row.income_minor;
  if (body.income !== undefined) income = S.amountMinor(body.income, "Income", { allowZero: true });

  let payDay = row.pay_day;
  if (body.payDay !== undefined) payDay = S.int(body.payDay, "Payday", { min: 1, max: 28, fallback: 1 });

  let split = {
    needs: row.split_needs,
    wants: row.split_wants,
    savings: row.split_savings,
  };
  if (body.split) {
    const needs = S.int(body.split.needs, "Needs %", { min: 0, max: 100, fallback: split.needs });
    const wants = S.int(body.split.wants, "Wants %", { min: 0, max: 100, fallback: split.wants });
    const savings = S.int(body.split.savings, "Savings %", { min: 0, max: 100, fallback: split.savings });
    if (needs + wants + savings !== 100) throw badRequest("Needs, wants and savings must add up to 100%.");
    split = { needs, wants, savings };
  }

  const currency = body.currency === undefined ? row.currency : S.oneOf(body.currency, ["INR", "USD", "EUR", "GBP", "AED", "AUD", "CAD", "SGD", "JPY"], "Currency", row.currency);
  const locale = body.locale === undefined ? row.locale : S.str(body.locale, "Locale", { max: 20 }) || row.locale;

  db.prepare("UPDATE users SET name = ? WHERE id = ?").run(name, user.id);
  db.prepare(
    `UPDATE settings SET income_minor = ?, pay_day = ?, split_needs = ?, split_wants = ?,
       split_savings = ?, currency = ?, locale = ?, rev = ?, updated_at = ? WHERE user_id = ?`
  ).run(income, payDay, split.needs, split.wants, split.savings, currency, locale, 0, D.nowIso(), user.id);

  const rev = S.bumpRev(db, user.id);
  db.prepare("UPDATE settings SET rev = ? WHERE user_id = ?").run(rev, user.id);
  S.logChange(db, user.id, rev, "update", "profile");

  const fresh = S.getSettings(db, user.id);
  writeHeaders(res, rev);
  sendJson(res, 200, { profile: S.settingsOut(fresh).profile, rev });
}

async function updateRules(ctx) {
  const { req, res, db, user } = ctx;
  const body = await readJson(req);
  const row = S.getSettings(db, user.id);

  const waitHours = body.waitHours === undefined ? row.wait_hours : S.int(body.waitHours, "Cooling-off hours", { min: 1, max: 168, fallback: row.wait_hours });
  const bigPurchase = body.bigPurchase === undefined ? row.big_purchase_minor : S.amountMinor(body.bigPurchase, "Big purchase threshold", { allowZero: true });
  const treat = body.treat === undefined ? row.treat_minor : S.amountMinor(body.treat, "Small-treat threshold", { allowZero: true });

  const rev = S.bumpRev(db, user.id);
  db.prepare("UPDATE settings SET wait_hours = ?, big_purchase_minor = ?, treat_minor = ?, rev = ?, updated_at = ? WHERE user_id = ?").run(
    waitHours, bigPurchase, treat, rev, D.nowIso(), user.id
  );
  S.logChange(db, user.id, rev, "update", "rules");

  const fresh = S.getSettings(db, user.id);
  writeHeaders(res, rev);
  sendJson(res, 200, { rules: S.settingsOut(fresh).rules, rev });
}

async function updatePreferences(ctx) {
  const { req, res, db, user } = ctx;
  const body = await readJson(req);
  const row = S.getSettings(db, user.id);

  const theme = body.theme === undefined ? row.theme : S.oneOf(body.theme, ["light", "dark"], "Theme", row.theme);
  const onboarded = body.onboarded === undefined ? row.onboarded : S.bool(body.onboarded, !!row.onboarded) ? 1 : 0;

  const rev = S.bumpRev(db, user.id);
  db.prepare("UPDATE settings SET theme = ?, onboarded = ?, rev = ?, updated_at = ? WHERE user_id = ?").run(
    theme, onboarded, rev, D.nowIso(), user.id
  );
  S.logChange(db, user.id, rev, "update", "preferences");

  writeHeaders(res, rev);
  sendJson(res, 200, { theme, onboarded: !!onboarded, rev });
}

/* ---------- accounts ---------- */

async function createAccount(ctx) {
  const { req, res, db, user } = ctx;
  const body = await readJson(req);

  const name = S.str(body.name, "Account name", { max: 60, required: true });
  const type = S.oneOf(body.type, ACCOUNT_TYPES, "Account type", "bank");
  const opening = body.opening === undefined ? 0 : signedMinor(body.opening, "Opening balance");

  const id = S.str(body.id, "Id", { max: 40 }) || D.newId("acc");
  if (db.prepare("SELECT id FROM accounts WHERE id = ?").get(id)) throw badRequest("That account id is already used.");

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();
  const sort = Number((db.prepare("SELECT MAX(sort) AS m FROM accounts WHERE user_id = ?").get(user.id) || {}).m || 0) + 1;

  db.prepare(
    `INSERT INTO accounts (id, user_id, name, type, institution, last4, opening_minor, color, sort, rev, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id, user.id, name, type,
    S.str(body.institution, "Institution", { max: 40 }),
    S.str(body.last4, "Last 4 digits", { max: 8 }),
    opening,
    S.str(body.color, "Colour", { max: 20 }),
    sort, rev, now, now
  );
  S.logChange(db, user.id, rev, "create", "account:" + id);

  writeHeaders(res, rev);
  sendJson(res, 201, { account: S.accountOut(getAccount(db, user.id, id)), rev });
}

async function updateAccount(ctx, id) {
  const { req, res, db, user } = ctx;
  const row = getAccount(db, user.id, id);
  if (!row) throw notFound("Account not found.");
  const body = await readJson(req);

  const name = body.name === undefined ? row.name : S.str(body.name, "Account name", { max: 60, required: true });
  const type = body.type === undefined ? row.type : S.oneOf(body.type, ACCOUNT_TYPES, "Account type", row.type);
  const opening = body.opening === undefined ? row.opening_minor : signedMinor(body.opening, "Opening balance");

  const rev = S.bumpRev(db, user.id);
  db.prepare(
    "UPDATE accounts SET name = ?, type = ?, institution = ?, last4 = ?, opening_minor = ?, color = ?, rev = ?, updated_at = ? WHERE id = ? AND user_id = ?"
  ).run(
    name, type,
    body.institution === undefined ? row.institution : S.str(body.institution, "Institution", { max: 40 }),
    body.last4 === undefined ? row.last4 : S.str(body.last4, "Last 4 digits", { max: 8 }),
    opening,
    body.color === undefined ? row.color : S.str(body.color, "Colour", { max: 20 }),
    rev, D.nowIso(), id, user.id
  );
  S.logChange(db, user.id, rev, "update", "account:" + id);

  writeHeaders(res, rev);
  sendJson(res, 200, { account: S.accountOut(getAccount(db, user.id, id)), rev });
}

async function deleteAccount(ctx, id) {
  const { req, res, db, user } = ctx;
  const row = getAccount(db, user.id, id);
  if (!row) throw notFound("Account not found.");

  const url = new URL(req.url, "http://localhost");
  const force = url.searchParams.get("force") === "1";
  const used = db
    .prepare("SELECT COUNT(*) AS n FROM transactions WHERE user_id = ? AND deleted_at IS NULL AND (account_id = ? OR to_account_id = ?)")
    .get(user.id, id, id);

  if (used.n > 0 && !force) {
    throw badRequest("This account has entries. Remove them first, or confirm deleting the account and its entries.");
  }

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();
  D.tx(db, () => {
    db.prepare("UPDATE accounts SET deleted_at = ?, rev = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(now, rev, now, id, user.id);
    if (force) {
      db.prepare(
        "UPDATE transactions SET deleted_at = ?, rev = ?, updated_at = ? WHERE user_id = ? AND deleted_at IS NULL AND (account_id = ? OR to_account_id = ?)"
      ).run(now, rev, now, user.id, id, id);
    }
  });
  S.logChange(db, user.id, rev, "delete", "account:" + id);

  writeHeaders(res, rev);
  sendJson(res, 200, { ok: true, deletedEntries: force ? used.n : 0, rev });
}

/* ---------- transactions ---------- */

async function listTransactions(ctx) {
  const { req, res, db, user } = ctx;
  const url = new URL(req.url, "http://localhost");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const accountId = url.searchParams.get("accountId");
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit")) || 200));

  let sql = "SELECT * FROM transactions WHERE user_id = ? AND deleted_at IS NULL";
  const params = [user.id];
  if (from) { sql += " AND date >= ?"; params.push(from); }
  if (to) { sql += " AND date <= ?"; params.push(to); }
  if (accountId && accountId !== "all") { sql += " AND (account_id = ? OR to_account_id = ?)"; params.push(accountId, accountId); }
  sql += " ORDER BY date DESC, created_at DESC LIMIT ?";
  params.push(limit);

  sendJson(res, 200, { transactions: db.prepare(sql).all(...params).map(S.txOut) });
}

function validateTransaction(db, userId, body, existing) {
  const type = S.oneOf(body.type, TX_TYPES, "Type", existing ? existing.type : "expense");
  const amount = body.amount === undefined && existing ? existing.amount_minor : S.amountMinor(body.amount, "Amount");
  const accountId = body.accountId === undefined && existing ? existing.account_id : S.str(body.accountId, "Account", { max: 40, required: true });
  if (!getAccount(db, userId, accountId)) throw badRequest("Choose one of your own accounts.");

  let toAccountId = body.toAccountId === undefined ? (existing ? existing.to_account_id : null) : body.toAccountId || null;
  let categoryId = body.categoryId === undefined ? (existing ? existing.category_id : null) : body.categoryId || null;

  if (type === "transfer") {
    if (!toAccountId) throw badRequest("Choose the account money is moving to.");
    if (!getAccount(db, userId, toAccountId)) throw badRequest("Destination must be one of your own accounts.");
    if (toAccountId === accountId) throw badRequest("Pick two different accounts.");
    categoryId = null;
  } else {
    toAccountId = null;
    if (!categoryId) throw badRequest("Choose a category.");
    const cat = getCategory(db, userId, categoryId);
    if (!cat) throw badRequest("That category does not exist.");
    if (type === "income" && cat.group_name !== "income") throw badRequest("Pick an income category for money coming in.");
    if (type === "expense" && cat.group_name === "income") throw badRequest("Pick a spending category for money going out.");
  }

  const date = body.date === undefined && existing ? existing.date : S.dateISO(body.date, "Date");
  const note = body.note === undefined ? (existing ? existing.note : "") : S.str(body.note, "Note", { max: 200 });

  return { type, amount, accountId, toAccountId, categoryId, date, note };
}

async function createTransaction(ctx) {
  const { req, res, db, user } = ctx;
  const body = await readJson(req);
  const v = validateTransaction(db, user.id, body, null);

  // Idempotency: a retried offline entry with the same clientId is not duplicated.
  if (body.clientId) {
    const existing = db
      .prepare("SELECT * FROM transactions WHERE user_id = ? AND client_id = ?")
      .get(user.id, S.str(body.clientId, "clientId", { max: 64 }));
    if (existing) {
      writeHeaders(res, user.rev);
      return sendJson(res, 200, { transaction: S.txOut(existing), rev: user.rev, duplicate: true });
    }
  }

  const id = S.str(body.id, "Id", { max: 48 }) || D.newId("tx");
  if (db.prepare("SELECT id FROM transactions WHERE id = ?").get(id)) throw badRequest("That entry id is already used.");

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();
  db.prepare(
    `INSERT INTO transactions (id, user_id, type, amount_minor, account_id, to_account_id, category_id, date, note, bill_id, client_id, rev, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id, user.id, v.type, v.amount, v.accountId, v.toAccountId, v.categoryId, v.date, v.note,
    body.billId ? S.str(body.billId, "Bill", { max: 48 }) : null,
    body.clientId ? S.str(body.clientId, "clientId", { max: 64 }) : null,
    rev, now, now
  );
  S.logChange(db, user.id, rev, "create", "transaction:" + id);

  const row = db.prepare("SELECT * FROM transactions WHERE id = ?").get(id);
  writeHeaders(res, rev);
  sendJson(res, 201, { transaction: S.txOut(row), rev });
}

async function updateTransaction(ctx, id) {
  const { req, res, db, user } = ctx;
  const row = db.prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ? AND deleted_at IS NULL").get(id, user.id);
  if (!row) throw notFound("Entry not found.");
  const body = await readJson(req);
  const v = validateTransaction(db, user.id, body, row);

  const rev = S.bumpRev(db, user.id);
  db.prepare(
    `UPDATE transactions SET type = ?, amount_minor = ?, account_id = ?, to_account_id = ?, category_id = ?,
       date = ?, note = ?, rev = ?, updated_at = ? WHERE id = ? AND user_id = ?`
  ).run(v.type, v.amount, v.accountId, v.toAccountId, v.categoryId, v.date, v.note, rev, D.nowIso(), id, user.id);
  S.logChange(db, user.id, rev, "update", "transaction:" + id);

  const fresh = db.prepare("SELECT * FROM transactions WHERE id = ?").get(id);
  writeHeaders(res, rev);
  sendJson(res, 200, { transaction: S.txOut(fresh), rev });
}

async function deleteTransaction(ctx, id) {
  const { res, db, user } = ctx;
  const row = db.prepare("SELECT * FROM transactions WHERE id = ? AND user_id = ? AND deleted_at IS NULL").get(id, user.id);
  if (!row) throw notFound("Entry not found.");

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();
  db.prepare("UPDATE transactions SET deleted_at = ?, rev = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(now, rev, now, id, user.id);
  S.logChange(db, user.id, rev, "delete", "transaction:" + id);

  writeHeaders(res, rev);
  sendJson(res, 200, { ok: true, rev });
}

/* ---------- bills ---------- */

async function createBill(ctx) {
  const { req, res, db, user } = ctx;
  const body = await readJson(req);
  const id = S.str(body.id, "Id", { max: 48 }) || D.newId("bill");
  const accountId = body.accountId ? S.str(body.accountId, "Account", { max: 40 }) : null;
  if (accountId && !getAccount(db, user.id, accountId)) throw badRequest("Choose one of your own accounts.");

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();
  db.prepare(
    `INSERT INTO bills (id, user_id, name, amount_minor, due_day, category_id, account_id, active, rev, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id, user.id,
    S.str(body.name, "Bill name", { max: 60, required: true }),
    S.amountMinor(body.amount, "Bill amount", { allowZero: true }),
    S.int(body.dueDay, "Due day", { min: 1, max: 31, fallback: 1 }),
    body.categoryId ? S.str(body.categoryId, "Category", { max: 40 }) : null,
    accountId,
    S.bool(body.active, true) ? 1 : 0,
    rev, now, now
  );
  S.logChange(db, user.id, rev, "create", "bill:" + id);

  const row = db.prepare("SELECT * FROM bills WHERE id = ?").get(id);
  writeHeaders(res, rev);
  sendJson(res, 201, { bill: S.billOut(row), rev });
}

async function updateBill(ctx, id) {
  const { req, res, db, user } = ctx;
  const row = db.prepare("SELECT * FROM bills WHERE id = ? AND user_id = ? AND deleted_at IS NULL").get(id, user.id);
  if (!row) throw notFound("Bill not found.");
  const body = await readJson(req);

  const rev = S.bumpRev(db, user.id);
  db.prepare(
    "UPDATE bills SET name = ?, amount_minor = ?, due_day = ?, category_id = ?, account_id = ?, active = ?, rev = ?, updated_at = ? WHERE id = ? AND user_id = ?"
  ).run(
    body.name === undefined ? row.name : S.str(body.name, "Bill name", { max: 60, required: true }),
    body.amount === undefined ? row.amount_minor : S.amountMinor(body.amount, "Bill amount", { allowZero: true }),
    body.dueDay === undefined ? row.due_day : S.int(body.dueDay, "Due day", { min: 1, max: 31, fallback: row.due_day }),
    body.categoryId === undefined ? row.category_id : body.categoryId || null,
    body.accountId === undefined ? row.account_id : body.accountId || null,
    body.active === undefined ? row.active : S.bool(body.active, !!row.active) ? 1 : 0,
    rev, D.nowIso(), id, user.id
  );
  S.logChange(db, user.id, rev, "update", "bill:" + id);

  const fresh = db.prepare("SELECT * FROM bills WHERE id = ?").get(id);
  writeHeaders(res, rev);
  sendJson(res, 200, { bill: S.billOut(fresh), rev });
}

async function deleteBill(ctx, id) {
  const { res, db, user } = ctx;
  const row = db.prepare("SELECT * FROM bills WHERE id = ? AND user_id = ? AND deleted_at IS NULL").get(id, user.id);
  if (!row) throw notFound("Bill not found.");

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();
  db.prepare("UPDATE bills SET deleted_at = ?, rev = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(now, rev, now, id, user.id);
  S.logChange(db, user.id, rev, "delete", "bill:" + id);
  writeHeaders(res, rev);
  sendJson(res, 200, { ok: true, rev });
}

/* ---------- goals ---------- */

async function createGoal(ctx) {
  const { req, res, db, user } = ctx;
  const body = await readJson(req);
  const id = S.str(body.id, "Id", { max: 48 }) || D.newId("goal");

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();
  db.prepare(
    `INSERT INTO goals (id, user_id, name, emoji, target_minor, saved_minor, category_id, rev, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id, user.id,
    S.str(body.name, "Goal name", { max: 60, required: true }),
    S.str(body.emoji, "Emoji", { max: 8 }),
    S.amountMinor(body.target, "Target", { allowZero: true }),
    body.saved === undefined ? 0 : S.amountMinor(body.saved, "Saved so far", { allowZero: true }),
    body.categoryId ? S.str(body.categoryId, "Category", { max: 40 }) : null,
    rev, now, now
  );
  S.logChange(db, user.id, rev, "create", "goal:" + id);

  const row = db.prepare("SELECT * FROM goals WHERE id = ?").get(id);
  writeHeaders(res, rev);
  sendJson(res, 201, { goal: S.goalOut(row), rev });
}

async function updateGoal(ctx, id) {
  const { req, res, db, user } = ctx;
  const row = db.prepare("SELECT * FROM goals WHERE id = ? AND user_id = ? AND deleted_at IS NULL").get(id, user.id);
  if (!row) throw notFound("Goal not found.");
  const body = await readJson(req);

  const rev = S.bumpRev(db, user.id);
  db.prepare(
    "UPDATE goals SET name = ?, emoji = ?, target_minor = ?, saved_minor = ?, category_id = ?, rev = ?, updated_at = ? WHERE id = ? AND user_id = ?"
  ).run(
    body.name === undefined ? row.name : S.str(body.name, "Goal name", { max: 60, required: true }),
    body.emoji === undefined ? row.emoji : S.str(body.emoji, "Emoji", { max: 8 }),
    body.target === undefined ? row.target_minor : S.amountMinor(body.target, "Target", { allowZero: true }),
    body.saved === undefined ? row.saved_minor : S.amountMinor(body.saved, "Saved so far", { allowZero: true }),
    body.categoryId === undefined ? row.category_id : body.categoryId || null,
    rev, D.nowIso(), id, user.id
  );
  S.logChange(db, user.id, rev, "update", "goal:" + id);

  const fresh = db.prepare("SELECT * FROM goals WHERE id = ?").get(id);
  writeHeaders(res, rev);
  sendJson(res, 200, { goal: S.goalOut(fresh), rev });
}

async function contributeGoal(ctx, id) {
  const { req, res, db, user } = ctx;
  const row = db.prepare("SELECT * FROM goals WHERE id = ? AND user_id = ? AND deleted_at IS NULL").get(id, user.id);
  if (!row) throw notFound("Goal not found.");
  const body = await readJson(req);
  const amount = S.amountMinor(body.amount, "Amount");

  const rev = S.bumpRev(db, user.id);
  db.prepare("UPDATE goals SET saved_minor = saved_minor + ?, rev = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(
    amount, rev, D.nowIso(), id, user.id
  );
  S.logChange(db, user.id, rev, "update", "goal:" + id);

  const fresh = db.prepare("SELECT * FROM goals WHERE id = ?").get(id);
  writeHeaders(res, rev);
  sendJson(res, 200, { goal: S.goalOut(fresh), rev });
}

async function deleteGoal(ctx, id) {
  const { res, db, user } = ctx;
  const row = db.prepare("SELECT * FROM goals WHERE id = ? AND user_id = ? AND deleted_at IS NULL").get(id, user.id);
  if (!row) throw notFound("Goal not found.");

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();
  db.prepare("UPDATE goals SET deleted_at = ?, rev = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(now, rev, now, id, user.id);
  S.logChange(db, user.id, rev, "delete", "goal:" + id);
  writeHeaders(res, rev);
  sendJson(res, 200, { ok: true, rev });
}

/* ---------- budgets ---------- */

async function setBudgets(ctx) {
  const { req, res, db, user } = ctx;
  const body = await readJson(req);
  if (!body.budgets || typeof body.budgets !== "object" || Array.isArray(body.budgets)) {
    throw badRequest("Send budgets as an object of categoryId â†’ amount.");
  }

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();
  const update = db.prepare("UPDATE categories SET budget_minor = ?, rev = ? WHERE user_id = ? AND id = ?");

  D.tx(db, () => {
    for (const [catId, value] of Object.entries(body.budgets)) {
      if (!getCategory(db, user.id, catId)) throw badRequest(`Unknown category: ${catId}`);
      const minor = value === null || value === "" ? null : S.amountMinor(value, `Budget for ${catId}`, { allowZero: true });
      update.run(minor, rev, user.id, catId);
    }
  });
  S.logChange(db, user.id, rev, "update", "budgets");

  const categories = db.prepare("SELECT * FROM categories WHERE user_id = ? AND deleted_at IS NULL ORDER BY sort, name").all(user.id);
  writeHeaders(res, rev);
  sendJson(res, 200, { categories: categories.map(S.categoryOut), rev, at: now });
}

module.exports = {
  updateProfile,
  updateRules,
  updatePreferences,
  createAccount,
  updateAccount,
  deleteAccount,
  listTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  createBill,
  updateBill,
  deleteBill,
  createGoal,
  updateGoal,
  contributeGoal,
  deleteGoal,
  setBudgets,
  ACCOUNT_TYPES,
  TX_TYPES,
  getAccount,
  getCategory,
};
