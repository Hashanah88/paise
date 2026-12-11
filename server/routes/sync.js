/* ==========================================================================
   Paisa server â€” change feed for multi-device sync
   Every write bumps the user's revision. A device asks "what changed since
   revision N?" and receives upserts plus deletion ids.
   ========================================================================== */

"use strict";

const { sendJson } = require("../http");
const S = require("../shape");

async function sync(ctx) {
  const { req, res, db, user } = ctx;
  const url = new URL(req.url, "http://localhost");
  const since = Math.max(0, Number(url.searchParams.get("since")) || 0);

  const settings = S.getSettings(db, user.id);
  const profileChanged = Number(settings.rev) > since;

  const pull = (table, mapper) => {
    const rows = db
      .prepare(`SELECT * FROM ${table} WHERE user_id = ? AND rev > ? ORDER BY rev`)
      .all(user.id, since);
    const deleted = [];
    const changed = [];
    for (const r of rows) {
      if (r.deleted_at) deleted.push(r.id);
      else changed.push(mapper(r));
    }
    return { changed, deleted };
  };

  const accounts = pull("accounts", S.accountOut);
  const categories = pull("categories", S.categoryOut);
  const transactions = pull("transactions", S.txOut);
  const bills = pull("bills", S.billOut);
  const goals = pull("goals", S.goalOut);

  sendJson(res, 200, {
    since,
    rev: Number(user.rev) || 1,
    full: since === 0,
    profileChanged,
    profile: profileChanged ? S.settingsOut(settings).profile : null,
    rules: profileChanged ? S.settingsOut(settings).rules : null,
    onboarded: profileChanged ? !!settings.onboarded : null,
    theme: settings.theme,
    accounts: accounts.changed,
    transactions: transactions.changed,
    bills: bills.changed,
    goals: goals.changed,
    categories: categories.changed,
    deleted: {
      accounts: accounts.deleted,
      transactions: transactions.deleted,
      bills: bills.deleted,
      goals: goals.deleted,
      categories: categories.deleted,
    },
  });
}

module.exports = { sync };
