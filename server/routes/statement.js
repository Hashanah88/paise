/* ==========================================================================
   Paisa server â€” statements, export and import
   Statement maths runs in integer minor units, so a closing balance always
   equals the sum of account balances at the same date.
   ========================================================================== */

"use strict";

const { sendJson, readJson, badRequest, notFound } = require("../http");
const D = require("./../db");
const S = require("../shape");

const round2 = (n) => Math.round(n * 100) / 100;

function resolveRange(params) {
  const today = D.todayISO();
  const to = params.get("to") || today;
  const from = params.get("from") || today.slice(0, 7) + "-01";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw badRequest("Dates must be YYYY-MM-DD.");
  }
  if (from > to) throw badRequest("The start date is after the end date.");
  return { from, to };
}

function buildStatement(db, userId, { accountId = "all", from, to }) {
  const all = accountId === "all";
  const accounts = db.prepare("SELECT * FROM accounts WHERE user_id = ? AND deleted_at IS NULL").all(userId);
  const byId = new Map(accounts.map((a) => [a.id, a]));

  if (!all && !byId.has(accountId)) throw notFound("Account not found.");

  // Opening balance in minor units.
  let opening = 0;
  if (all) {
    opening = accounts.reduce((sum, a) => sum + Number(a.opening_minor || 0), 0);
  } else {
    opening = Number(byId.get(accountId).opening_minor || 0);
  }

  const before = db
    .prepare("SELECT * FROM transactions WHERE user_id = ? AND deleted_at IS NULL AND date < ?")
    .all(userId, from);

  for (const t of before) {
    const amt = Number(t.amount_minor) || 0;
    if (all) {
      if (t.type === "income") opening += amt;
      else if (t.type === "expense") opening -= amt;
      // Transfers net to zero across all accounts.
    } else if (t.type === "income" && t.account_id === accountId) opening += amt;
    else if (t.type === "expense" && t.account_id === accountId) opening -= amt;
    else if (t.type === "transfer") {
      if (t.account_id === accountId) opening -= amt;
      if (t.to_account_id === accountId) opening += amt;
    }
  }

  const cats = new Map(
    db.prepare("SELECT * FROM categories WHERE user_id = ?").all(userId).map((c) => [c.id, c])
  );

  const inRange = db
    .prepare("SELECT * FROM transactions WHERE user_id = ? AND deleted_at IS NULL AND date >= ? AND date <= ? ORDER BY date, created_at")
    .all(userId, from, to);

  const rows = [];
  for (const t of inRange) {
    const amt = Number(t.amount_minor) || 0;
    const catName = t.category_id && cats.get(t.category_id) ? cats.get(t.category_id).name : "Uncategorised";

    if (t.type === "transfer") {
      if (all) continue; // hidden so totals aren't double-counted
      if (t.account_id === accountId) {
        rows.push({ t, signed: -amt, label: "Transfer to " + (byId.get(t.to_account_id) || { name: "another account" }).name, accountLabel: (byId.get(t.account_id) || {}).name || "" });
      } else if (t.to_account_id === accountId) {
        rows.push({ t, signed: amt, label: "Transfer from " + (byId.get(t.account_id) || { name: "another account" }).name, accountLabel: (byId.get(t.account_id) || {}).name || "" });
      }
    } else if (all || t.account_id === accountId) {
      rows.push({
        t,
        signed: t.type === "income" ? amt : -amt,
        label: catName,
        accountLabel: (byId.get(t.account_id) || { name: "Unknown account" }).name,
      });
    }
  }

  let running = opening;
  for (const r of rows) {
    running += r.signed;
    r.running = running;
  }

  const totalIn = rows.filter((r) => r.signed > 0).reduce((s, r) => s + r.signed, 0);
  const totalOut = rows.filter((r) => r.signed < 0).reduce((s, r) => s + Math.abs(r.signed), 0);

  return {
    accountId,
    from,
    to,
    opening: D.toMajor(opening),
    closing: D.toMajor(running),
    totalIn: D.toMajor(totalIn),
    totalOut: D.toMajor(totalOut),
    openingMinor: opening,
    closingMinor: running,
    rows: rows
      .slice()
      .reverse()
      .map((r) => ({
        id: r.t.id,
        date: r.t.date,
        type: r.t.type,
        amount: D.toMajor(r.t.amount_minor),
        signed: D.toMajor(r.signed),
        running: D.toMajor(r.running),
        label: r.label,
        note: r.t.note || "",
        accountId: r.t.account_id,
        accountLabel: r.accountLabel,
        categoryId: r.t.category_id || null,
        billId: r.t.bill_id || null,
      })),
  };
}

async function statement(ctx) {
  const { req, res, db, user } = ctx;
  const url = new URL(req.url, "http://localhost");
  const { from, to } = resolveRange(url.searchParams);
  const accountId = url.searchParams.get("accountId") || "all";
  sendJson(res, 200, buildStatement(db, user.id, { accountId, from, to }));
}

/* ---------- export ---------- */

const csvCell = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';

async function exportJson(ctx) {
  const { res, db, user } = ctx;
  const state = S.loadState(db, user);
  res.setHeader("Content-Disposition", `attachment; filename="paisa-backup-${D.todayISO()}.json"`);
  sendJson(res, 200, { app: "paisa", schema: 2, exportedAt: D.nowIso(), data: state });
}

async function exportCsv(ctx) {
  const { req, res, db, user } = ctx;
  const url = new URL(req.url, "http://localhost");
  const { from, to } = resolveRange(url.searchParams);
  const accountId = url.searchParams.get("accountId") || "all";
  const st = buildStatement(db, user.id, { accountId, from, to });

  const head = ["Date", "Description", "Type", "Account", "Amount", "Balance"];
  const lines = st.rows
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((r) =>
      [r.date, r.note ? `${r.label} â€” ${r.note}` : r.label, r.type, r.accountLabel, r.signed.toFixed(2), r.running.toFixed(2)]
        .map(csvCell)
        .join(",")
    );

  const meta = [
    ["Paisa statement"],
    ["Period", st.from, st.to],
    ["Opening", st.opening.toFixed(2)],
    ["Money in", st.totalIn.toFixed(2)],
    ["Money out", st.totalOut.toFixed(2)],
    ["Closing", st.closing.toFixed(2)],
    [],
  ]
    .map((r) => r.map(csvCell).join(","))
    .join("\n");

  const body = meta + "\n" + [head.map(csvCell).join(","), ...lines].join("\n");
  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="paisa-statement-${st.from}-to-${st.to}.csv"`,
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

/* ---------- import ---------- */

async function importJson(ctx) {
  const { req, res, db, user } = ctx;
  const body = await readJson(req);
  const data = body.data && body.data.profile ? body.data : body.state && body.state.profile ? body.state : body;
  if (!data || typeof data !== "object" || !data.profile) throw badRequest("That file is not a Paisa backup.");

  const profile = data.profile || {};
  const rules = data.rules || {};
  const accounts = Array.isArray(data.accounts) ? data.accounts : [];
  const transactions = Array.isArray(data.transactions) ? data.transactions : [];
  const bills = Array.isArray(data.bills) ? data.bills : [];
  const goals = Array.isArray(data.goals) ? data.goals : [];
  const categories = Array.isArray(data.categories) ? data.categories : [];

  const rev = S.bumpRev(db, user.id);
  const now = D.nowIso();

  D.tx(db, () => {
    db.prepare("UPDATE transactions SET deleted_at = ? WHERE user_id = ? AND deleted_at IS NULL").run(now, user.id);
    db.prepare("UPDATE accounts SET deleted_at = ? WHERE user_id = ? AND deleted_at IS NULL").run(now, user.id);
    db.prepare("UPDATE bills SET deleted_at = ? WHERE user_id = ? AND deleted_at IS NULL").run(now, user.id);
    db.prepare("UPDATE goals SET deleted_at = ? WHERE user_id = ? AND deleted_at IS NULL").run(now, user.id);

    db.prepare("UPDATE users SET name = ? WHERE id = ?").run(S.str(profile.name, "Name", { max: 80 }), user.id);
    db.prepare(
      `UPDATE settings SET income_minor = ?, pay_day = ?, split_needs = ?, split_wants = ?, split_savings = ?,
        currency = ?, locale = ?, wait_hours = ?, big_purchase_minor = ?, treat_minor = ?, onboarded = 1, rev = ?, updated_at = ?
       WHERE user_id = ?`
    ).run(
      S.amountMinor(profile.income, "Income", { allowZero: true }),
      S.int(profile.payDay, "Payday", { min: 1, max: 28, fallback: 1 }),
      S.int(profile.split && profile.split.needs, "Needs %", { min: 0, max: 100, fallback: 50 }),
      S.int(profile.split && profile.split.wants, "Wants %", { min: 0, max: 100, fallback: 30 }),
      S.int(profile.split && profile.split.savings, "Savings %", { min: 0, max: 100, fallback: 20 }),
      S.oneOf(profile.currency, ["INR", "USD", "EUR", "GBP", "AED", "AUD", "CAD", "SGD", "JPY"], "Currency", "INR"),
      S.str(profile.locale, "Locale", { max: 20 }) || "en-IN",
      S.int(rules.waitHours, "Cooling-off hours", { min: 1, max: 168, fallback: 24 }),
      S.amountMinor(rules.bigPurchase, "Big purchase threshold", { allowZero: true }),
      S.amountMinor(rules.treat, "Small-treat threshold", { allowZero: true }),
      rev, now, user.id
    );

    const insertAccount = db.prepare(
      `INSERT INTO accounts (id, user_id, name, type, institution, last4, opening_minor, color, sort, rev, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    );
    // Ids are client-generated and global, so a backup restored into a second
    // account would collide. Allocate fresh ids and remap references.
    const accountMap = new Map();
    accounts.forEach((a, i) => {
      const oldId = S.str(a.id, "Account id", { max: 40 });
      const id = D.newId("acc");
      if (oldId) accountMap.set(oldId, id);
      insertAccount.run(
        id,
        user.id,
        S.str(a.name, "Account name", { max: 60, required: true }),
        S.oneOf(a.type, ["bank", "cash", "card", "wallet", "savings"], "Account type", "bank"),
        S.str(a.institution, "Institution", { max: 40 }),
        S.str(a.last4, "Last 4 digits", { max: 8 }),
        a.opening == null ? 0 : Math.round(Number(a.opening) * 100),
        S.str(a.color, "Colour", { max: 20 }),
        i, rev, now, now
      );
    });
    const remap = (oldId) => (oldId ? accountMap.get(oldId) || null : null);

    if (categories.length) {
      const insertCat = db.prepare(
        "INSERT INTO categories (user_id, id, name, group_name, icon, weight, budget_minor, sort, rev) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id, id) DO UPDATE SET name = excluded.name, group_name = excluded.group_name, icon = excluded.icon, weight = excluded.weight, budget_minor = excluded.budget_minor, rev = excluded.rev"
      );
      categories.forEach((c, i) => {
        insertCat.run(
          user.id,
          S.str(c.id, "Category id", { max: 40 }),
          S.str(c.name, "Category name", { max: 60, required: true }),
          S.oneOf(c.group, ["needs", "wants", "savings", "income"], "Category group", "needs"),
          S.str(c.icon, "Icon", { max: 8 }),
          S.int(c.weight, "Weight", { min: 0, max: 1000, fallback: 0 }),
          c.budget == null ? null : Math.round(Number(c.budget) * 100),
          i, rev
        );
      });
    }

    const insertTx = db.prepare(
      `INSERT INTO transactions (id, user_id, type, amount_minor, account_id, to_account_id, category_id, date, note, bill_id, rev, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
    );
    transactions.forEach((t) => {
      const accountId = remap(t.accountId);
      if (!accountId) return; // orphaned entry from a broken backup
      insertTx.run(
        D.newId("tx"),
        user.id,
        S.oneOf(t.type, ["expense", "income", "transfer"], "Type", "expense"),
        Math.round(Number(t.amount) * 100),
        accountId,
        remap(t.toAccountId),
        t.categoryId || null,
        S.str(t.date, "Date", { max: 10, required: true }),
        S.str(t.note, "Note", { max: 200 }),
        t.billId || null,
        rev,
        S.str(t.createdAt, "Created", { max: 40 }) || now,
        now
      );
    });

    const insertBill = db.prepare(
      "INSERT INTO bills (id, user_id, name, amount_minor, due_day, category_id, account_id, active, rev, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
    );
    bills.forEach((b) => {
      insertBill.run(
        D.newId("bill"),
        user.id,
        S.str(b.name, "Bill name", { max: 60, required: true }),
        Math.round(Number(b.amount || 0) * 100),
        S.int(b.dueDay, "Due day", { min: 1, max: 31, fallback: 1 }),
        b.categoryId || null,
        remap(b.accountId),
        b.active === false ? 0 : 1,
        rev, now, now
      );
    });

    const insertGoal = db.prepare(
      "INSERT INTO goals (id, user_id, name, emoji, target_minor, saved_minor, category_id, rev, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)"
    );
    goals.forEach((g) => {
      insertGoal.run(
        D.newId("goal"),
        user.id,
        S.str(g.name, "Goal name", { max: 60, required: true }),
        S.str(g.emoji, "Emoji", { max: 8 }),
        Math.round(Number(g.target || 0) * 100),
        Math.round(Number(g.saved || 0) * 100),
        g.categoryId || null,
        rev, now, now
      );
    });
  });

  const fresh = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
  sendJson(res, 200, { ok: true, rev: Number(fresh.rev), state: S.loadState(db, Object.assign({}, user, { rev: fresh.rev })) });
}

module.exports = { statement, buildStatement, exportJson, exportCsv, importJson, resolveRange };
