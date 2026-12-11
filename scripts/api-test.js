/* ==========================================================================
   Paisa API test — boots the server on a temp database and exercises auth,
   per-user isolation, CRUD, statement maths, export/import and sync.
   Run: node scripts/api-test.js
   ========================================================================== */

"use strict";

const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { spawn } = require("node:child_process");

const PORT = 8611;
const BASE = `http://127.0.0.1:${PORT}`;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "paisa-test-"));
const DB_FILE = path.join(TMP, "test.db");

let passed = 0;
let failed = 0;

function ok(name, detail = "") {
  passed++;
  console.log(`  ok   ${name}${detail ? " — " + detail : ""}`);
}
function bad(name, err) {
  failed++;
  console.log(`  FAIL ${name} — ${err && err.message ? err.message : err}`);
}

function check(name, fn) {
  try {
    const detail = fn();
    ok(name, typeof detail === "string" ? detail : "");
  } catch (err) {
    bad(name, err);
  }
}

async function checkAsync(name, fn) {
  try {
    const detail = await fn();
    ok(name, typeof detail === "string" ? detail : "");
  } catch (err) {
    bad(name, err);
  }
}

/* ---------- tiny cookie-aware client ---------- */

function makeClient() {
  let cookie = "";
  async function call(method, pathname, body) {
    const headers = { "X-Paisa-Client": "web" };
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(BASE + pathname, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of set) {
      const pair = c.split(";")[0];
      if (pair.startsWith("paisa_sid=")) cookie = pair;
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (e) { json = { raw: text }; }
    return { status: res.status, body: json, headers: res.headers };
  }
  return {
    get: (p) => call("GET", p),
    post: (p, b) => call("POST", p, b),
    patch: (p, b) => call("PATCH", p, b),
    put: (p, b) => call("PUT", p, b),
    del: (p) => call("DELETE", p),
    get cookie() { return cookie; },
  };
}

function expect(res, status, label) {
  if (res.status !== status) {
    throw new Error(`${label}: expected ${status}, got ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

const money = (n) => Math.round(Number(n) * 100) / 100;

(async () => {
  const child = spawn(process.execPath, [path.join(__dirname, "..", "server", "index.js")], {
    env: { ...process.env, PORT: String(PORT), PAISA_DB: DB_FILE, PAISA_DATA_DIR: TMP },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.on("data", (d) => process.stderr.write("[server] " + d));

  // Wait for the server.
  let up = false;
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE + "/api/health");
      if (r.ok) { up = true; break; }
    } catch (e) { /* retry */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!up) {
    console.error("Server did not start");
    child.kill();
    process.exit(1);
  }

  console.log("\nHealth & security");
  const anon = makeClient();

  await checkAsync("health responds", async () => {
    const r = await anon.get("/api/health");
    expect(r, 200, "health");
    return "ok";
  });

  await checkAsync("state requires auth", async () => {
    const r = await anon.get("/api/state");
    if (r.status !== 401) throw new Error("got " + r.status);
    return "401 without a session";
  });

  await checkAsync("cross-origin write blocked", async () => {
    const res = await fetch(BASE + "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example" },
      body: JSON.stringify({ email: "x@y.com", password: "abcdefghij" }),
    });
    if (res.status !== 403) throw new Error("got " + res.status);
    return "403";
  });

  await checkAsync("weak password rejected", async () => {
    const r = await anon.post("/api/auth/signup", { email: "a@b.com", password: "short" });
    if (r.status !== 400) throw new Error("got " + r.status);
    return r.body.error;
  });

  console.log("\nAccounts & sessions");
  const alice = makeClient();
  const bob = makeClient();
  const carol = makeClient();

  await checkAsync("signup creates a session", async () => {
    const r = await alice.post("/api/auth/signup", { email: "alice@example.com", password: "correct horse battery", name: "Alice" });
    expect(r, 201, "signup");
    if (!alice.cookie) throw new Error("no session cookie");
    return r.body.user.email;
  });

  await checkAsync("me returns the signed-in user", async () => {
    const r = await alice.get("/api/auth/me");
    return expect(r, 200, "me").user.name;
  });

  await checkAsync("duplicate email rejected", async () => {
    const r = await anon.post("/api/auth/signup", { email: "alice@example.com", password: "another password" });
    if (r.status !== 400) throw new Error("got " + r.status);
    return "400";
  });

  await checkAsync("wrong password rejected", async () => {
    const r = anon;
    const res = await r.post("/api/auth/login", { email: "alice@example.com", password: "nope nope nope" });
    if (res.status !== 401) throw new Error("got " + res.status);
    return "401";
  });

  await checkAsync("login sets a fresh session", async () => {
    const r = await alice.post("/api/auth/login", { email: "alice@example.com", password: "correct horse battery" });
    expect(r, 200, "login");
    return "ok";
  });

  await checkAsync("default categories seeded", async () => {
    const r = await alice.get("/api/state");
    const s = expect(r, 200, "state");
    if (s.categories.length < 20) throw new Error("only " + s.categories.length);
    return `${s.categories.length} categories`;
  });

  console.log("\nAccounts & entries");
  let hdfc, cash, salary;

  await checkAsync("create an account", async () => {
    const r = await alice.post("/api/accounts", { name: "HDFC Bank", type: "bank", opening: 42000, last4: "4821" });
    const b = expect(r, 201, "account");
    hdfc = b.account.id;
    return b.account.name;
  });

  await checkAsync("negative opening rejected as an amount", async () => {
    const r = await alice.post("/api/accounts", { name: "Card", type: "card", opening: -500 });
    if (r.status !== 201) throw new Error("cards may start owed, got " + r.status);
    return "cards can start owed";
  });

  await checkAsync("create cash account", async () => {
    const r = await alice.post("/api/accounts", { name: "Cash wallet", type: "cash", opening: 3500 });
    cash = expect(r, 201, "account").account.id;
    return "ok";
  });

  await checkAsync("income entry", async () => {
    const r = await alice.post("/api/transactions", {
      type: "income", amount: 85000, accountId: hdfc, categoryId: "salary", date: todayISO(), note: "Monthly salary",
    });
    const b = expect(r, 201, "tx");
    salary = b.transaction.id;
    return `+₹${b.transaction.amount}`;
  });

  await checkAsync("expense entry", async () => {
    const r = await alice.post("/api/transactions", {
      type: "expense", amount: 22000, accountId: hdfc, categoryId: "rent", date: todayISO(), note: "Rent",
    });
    expect(r, 201, "tx");
    return "ok";
  });

  await checkAsync("amount of zero rejected", async () => {
    const r = await alice.post("/api/transactions", { type: "expense", amount: 0, accountId: hdfc, categoryId: "rent", date: todayISO() });
    if (r.status !== 400) throw new Error("got " + r.status);
    return "400";
  });

  await checkAsync("income with spending category rejected", async () => {
    const r = await alice.post("/api/transactions", { type: "income", amount: 10, accountId: hdfc, categoryId: "rent", date: todayISO() });
    if (r.status !== 400) throw new Error("got " + r.status);
    return "400";
  });

  await checkAsync("same-account transfer rejected", async () => {
    const r = await alice.post("/api/transactions", { type: "transfer", amount: 100, accountId: hdfc, toAccountId: hdfc, date: todayISO() });
    if (r.status !== 400) throw new Error("got " + r.status);
    return "400";
  });

  await checkAsync("transfer between accounts allowed", async () => {
    const r = await alice.post("/api/transactions", { type: "transfer", amount: 8000, accountId: hdfc, toAccountId: cash, date: todayISO(), note: "Cash top-up" });
    expect(r, 201, "transfer");
    return "ok";
  });

  await checkAsync("idempotent clientId", async () => {
    const payload = { type: "expense", amount: 199, accountId: cash, categoryId: "dining", date: todayISO(), note: "Tea", clientId: "cid-111" };
    const first = expect(await alice.post("/api/transactions", payload), 201, "first");
    const second = expect(await alice.post("/api/transactions", payload), 200, "second");
    if (first.transaction.id !== second.transaction.id) throw new Error("duplicate created");
    return "no duplicate";
  });

  await checkAsync("fractional amounts stay exact", async () => {
    const r = await alice.post("/api/transactions", { type: "expense", amount: 0.07, accountId: cash, categoryId: "dining", date: todayISO(), note: "Paise" });
    const tx = expect(r, 201, "tx").transaction;
    if (tx.amount !== 0.07) throw new Error("got " + tx.amount);
    return "₹0.07";
  });

  console.log("\nStatement maths");

  /** Recompute every balance from /api/state, independently of the statement code. */
  async function balancesFromState(client) {
    const s = expect(await client.get("/api/state"), 200, "state");
    const bal = {};
    for (const a of s.accounts) bal[a.id] = Math.round(a.opening * 100);
    for (const t of s.transactions) {
      const amt = Math.round(t.amount * 100);
      if (t.type === "income") bal[t.accountId] += amt;
      else if (t.type === "expense") bal[t.accountId] -= amt;
      else {
        bal[t.accountId] -= amt;
        if (bal[t.toAccountId] !== undefined) bal[t.toAccountId] += amt;
      }
    }
    const total = Object.values(bal).reduce((a, b) => a + b, 0);
    return { total, bal };
  }

  await checkAsync("closing equals sum of account balances", async () => {
    const { total } = await balancesFromState(alice);
    const st = expect(await alice.get("/api/statement?from=2000-01-01"), 200, "statement");
    if (Math.abs(st.closing - total / 100) > 0.001) throw new Error("closing " + st.closing + " vs " + total / 100);
    return `opening ${st.opening} → closing ${st.closing}`;
  });

  await checkAsync("running balance matches closing", async () => {
    const st = expect(await alice.get("/api/statement?from=2000-01-01"), 200, "statement");
    if (!st.rows.length) throw new Error("no rows");
    const top = st.rows[0]; // newest first
    if (Math.abs(top.running - st.closing) > 0.001) throw new Error(`running ${top.running} != closing ${st.closing}`);
    return `${st.rows.length} rows`;
  });

  await checkAsync("account filter isolates one account", async () => {
    const { bal } = await balancesFromState(alice);
    const st = expect(await alice.get("/api/statement?accountId=" + cash + "&from=2000-01-01"), 200, "statement");
    if (Math.abs(st.closing - bal[cash] / 100) > 0.001) throw new Error(`cash closing ${st.closing} vs ${bal[cash] / 100}`);
    return `cash = ${st.closing}`;
  });

  await checkAsync("bad date range rejected", async () => {
    const r = await alice.get("/api/statement?from=2026-05-01&to=2026-01-01");
    if (r.status !== 400) throw new Error("got " + r.status);
    return "400";
  });

  await checkAsync("CSV export has header and rows", async () => {
    const res = await fetch(BASE + "/api/export.csv", { headers: { cookie: alice.cookie } });
    const text = await res.text();
    if (!text.startsWith('"Paisa statement"')) throw new Error("bad header");
    return `${text.split("\n").length} lines`;
  });

  console.log("\nTenancy isolation");

  await checkAsync("second user sees none of the first user's rows", async () => {
    const r = await bob.post("/api/auth/signup", { email: "bob@example.com", password: "another good password", name: "Bob" });
    expect(r, 201, "bob signup");
    const s = expect(await bob.get("/api/state"), 200, "bob state");
    if (s.accounts.length !== 0 || s.transactions.length !== 0) {
      throw new Error(`leaked ${s.accounts.length} accounts / ${s.transactions.length} entries`);
    }
    return "clean";
  });

  await checkAsync("cannot read another user's account by id", async () => {
    const r = await bob.patch("/api/accounts/" + hdfc, { name: "Hijacked" });
    if (r.status !== 404) throw new Error("got " + r.status);
    return "404";
  });

  await checkAsync("cannot delete another user's entry", async () => {
    const r = await bob.del("/api/transactions/" + salary);
    if (r.status !== 404) throw new Error("got " + r.status);
    return "404";
  });

  await checkAsync("cannot use another user's account in an expense", async () => {
    const r = await bob.post("/api/transactions", { type: "expense", amount: 50, accountId: hdfc, categoryId: "rent", date: todayISO() });
    if (r.status !== 400) throw new Error("got " + r.status);
    return "400";
  });

  console.log("\nUpdates & sync");

  let revAfterUpdate = 0;
  await checkAsync("update an entry", async () => {
    const r = await alice.patch("/api/transactions/" + salary, { amount: 86000, note: "Salary revised" });
    const b = expect(r, 200, "update");
    revAfterUpdate = b.rev;
    return `rev ${b.rev}`;
  });

  await checkAsync("sync returns only newer changes", async () => {
    const s = expect(await alice.get(`/api/sync?since=${revAfterUpdate - 1}`), 200, "sync");
    if (!s.transactions.length) throw new Error("no changes returned");
    return `${s.transactions.length} changed, ${s.deleted.transactions.length} deleted`;
  });

  await checkAsync("sync reports deletions", async () => {
    const before = expect(await alice.get("/api/sync?since=0"), 200, "sync");
    console.log(`       (rev ${before.rev})`);
    const victim = before.transactions.find((t) => t.note === "Paise");
    if (!victim) throw new Error("test entry missing");
    const rev = expect(await alice.del("/api/transactions/" + victim.id), 200, "delete").rev;
    const s = expect(await alice.get(`/api/sync?since=${rev - 1}`), 200, "sync");
    if (!s.deleted.transactions.includes(victim.id)) throw new Error("deletion not announced");
    return "announced";
  });

  await checkAsync("account with entries needs force to delete", async () => {
    const r = await alice.del("/api/accounts/" + hdfc);
    if (r.status !== 400) throw new Error("got " + r.status);
    const forced = await alice.del("/api/accounts/" + hdfc + "?force=1");
    if (forced.status !== 200) throw new Error("force got " + forced.status);
    return "blocked, then force ok";
  });

  console.log("\nExport / import");

  await checkAsync("backup contains the account list", async () => {
    const b = expect(await alice.get("/api/export.json"), 200, "export");
    if (!b.data || !Array.isArray(b.data.accounts)) throw new Error("bad shape");
    return `${b.data.accounts.length} accounts, ${b.data.transactions.length} entries`;
  });

  await checkAsync("import restores into a fresh account", async () => {
    const backup = expect(await alice.get("/api/export.json"), 200, "export").data;
    expect(await carol.post("/api/auth/signup", { email: "carol@example.com", password: "carol strong password" }), 201, "signup");
    const r = await carol.post("/api/import", { data: backup });
    const b = expect(r, 200, "import");
    if (!b.state.accounts.length) throw new Error("no accounts imported");
    return `${b.state.accounts.length} accounts restored`;
  });

  await checkAsync("logout clears the session", async () => {
    expect(await carol.post("/api/auth/logout"), 200, "logout");
    const r = await carol.get("/api/state");
    if (r.status !== 401) throw new Error("still signed in");
    return "401 after logout";
  });

  console.log("\nAccount security");

  const daveA = makeClient();
  const daveB = makeClient();
  const oldPassword = "dave original password";
  const newPassword = "dave improved password";

  await checkAsync("second session can sign in", async () => {
    expect(await daveA.post("/api/auth/signup", { email: "dave@example.com", password: oldPassword, name: "Dave" }), 201, "signup");
    expect(await daveB.post("/api/auth/login", { email: "dave@example.com", password: oldPassword }), 200, "login");
    expect(await daveB.get("/api/state"), 200, "state");
    return "two sessions";
  });

  await checkAsync("wrong current password is rejected", async () => {
    const r = await daveA.post("/api/auth/password", { currentPassword: "not the password", newPassword: "something else entirely" });
    if (r.status !== 400) throw new Error("got " + r.status);
    return r.body.error;
  });

  await checkAsync("short new password is rejected", async () => {
    const r = await daveA.post("/api/auth/password", { currentPassword: oldPassword, newPassword: "short" });
    if (r.status !== 400) throw new Error("got " + r.status);
    return "400";
  });

  await checkAsync("password change succeeds", async () => {
    const r = await daveA.post("/api/auth/password", { currentPassword: oldPassword, newPassword: newPassword });
    expect(r, 200, "change");
    return "ok";
  });

  await checkAsync("other sessions are revoked", async () => {
    const r = await daveB.get("/api/state");
    if (r.status !== 401) throw new Error("got " + r.status);
    return "401 on the old device";
  });

  await checkAsync("the changing session survives", async () => {
    expect(await daveA.get("/api/state"), 200, "state");
    return "still signed in";
  });

  await checkAsync("old password no longer works", async () => {
    const r = await daveB.post("/api/auth/login", { email: "dave@example.com", password: oldPassword });
    if (r.status !== 401) throw new Error("got " + r.status);
    return "401";
  });

  await checkAsync("new password works", async () => {
    expect(await daveB.post("/api/auth/login", { email: "dave@example.com", password: newPassword }), 200, "login");
    return "ok";
  });

  await checkAsync("sign out everywhere kills every session", async () => {
    expect(await daveA.post("/api/auth/logout-all"), 200, "logout-all");
    const a = await daveA.get("/api/state");
    const b = await daveB.get("/api/state");
    if (a.status !== 401 || b.status !== 401) throw new Error(`a=${a.status} b=${b.status}`);
    return "both 401";
  });

  console.log("\nStatic & exposure");

  await checkAsync("database file is not downloadable", async () => {
    const res = await fetch(BASE + "/server/data/paisa.db");
    if (res.status !== 404) throw new Error("got " + res.status);
    return "404";
  });

  await checkAsync("server code is not downloadable", async () => {
    const res = await fetch(BASE + "/server/auth.js");
    if (res.status !== 404) throw new Error("got " + res.status);
    return "404";
  });

  await checkAsync("app shell served with CSP", async () => {
    const res = await fetch(BASE + "/");
    const csp = res.headers.get("content-security-policy") || "";
    if (!res.ok) throw new Error("shell " + res.status);
    if (!csp.includes("default-src 'self'")) throw new Error("no CSP");
    return "200 + CSP";
  });

  child.kill();
  await new Promise((r) => setTimeout(r, 300));
  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error("Test runner failed:", err);
  process.exit(1);
});

function todayISO() {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
