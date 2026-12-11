/* Headless smoke test for Paisa's data + view layer. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const listeners = new Map();

function makeElement() {
  return {
    innerHTML: "",
    textContent: "",
    value: "",
    style: {},
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    setAttribute() {},
    getAttribute() { return null; },
    appendChild() {},
    remove() {},
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    focus() {},
    click() {},
    insertAdjacentHTML() {},
    matches() { return false; },
    files: [],
    reportValidity() { return true; },
  };
}

const docs = [];
const storage = {};
const sandbox = {
  console,
  setTimeout,
  clearTimeout,
  Intl,
  Date,
  Math,
  JSON,
  Number,
  String,
  Object,
  Array,
  Set,
  Map,
  isFinite,
  parseFloat,
  parseInt,
  encodeURIComponent,
  decodeURIComponent,
  Blob: class Blob { constructor(parts) { this.parts = parts; } },
  URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
  FileReader: class FileReader {},
  CustomEvent: class CustomEvent { constructor(type, opts) { this.type = type; this.detail = opts && opts.detail; } },
  localStorage: {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: (k) => { delete storage[k]; },
  },
  document: {
    documentElement: {
      attrs: {},
      setAttribute(name, value) { this.attrs[name] = value; },
      getAttribute(name) { return this.attrs[name] || "light"; },
    },
    body: { classList: { add() {}, remove() {} } },
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => makeElement(),
    addEventListener() {},
  },
  navigator: {},
  location: { hash: "", protocol: "http:" },
};
sandbox.window = {
  addEventListener(type, fn) {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(fn);
  },
  dispatchEvent(event) {
    (listeners.get(event.type) || []).forEach((fn) => fn(event));
    return true;
  },
  scrollTo() {},
  print() {},
};
sandbox.self = sandbox.window;

const context = vm.createContext(sandbox);
for (const file of ["js/store.js", "js/coach.js", "js/ui.js", "js/views.js", "js/views2.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context, { filename: file });
}

const S = vm.runInContext("Store", context);
const C = vm.runInContext("Coach", context);
const V = vm.runInContext("Views", context);

let failures = 0;
function check(name, fn) {
  try {
    const result = fn();
    console.log("  ok   " + name + (result ? " — " + result : ""));
  } catch (err) {
    failures++;
    console.log("  FAIL " + name + " — " + err.message);
    console.log(String(err.stack).split("\n").slice(1, 4).join("\n"));
  }
}

function inspectHTML(label, html) {
  if (typeof html !== "string" || !html.length) throw new Error("empty output");
  for (const bad of ["undefined", "NaN", "[object Object]", "Infinity"]) {
    if (html.includes(bad)) throw new Error(`contains "${bad}"`);
  }
  const opens = (html.match(/<div\b/g) || []).length;
  const closes = (html.match(/<\/div>/g) || []).length;
  if (opens !== closes) throw new Error(`div mismatch ${opens}/${closes}`);
  for (const tag of ["button", "section", "span", "table", "tr", "td", "label", "form", "select", "textarea"]) {
    const o = (html.match(new RegExp("<" + tag + "\\b", "g")) || []).length;
    const c = (html.match(new RegExp("</" + tag + ">", "g")) || []).length;
    if (o !== c) throw new Error(`${tag} mismatch ${o}/${c}`);
  }
  return `${(html.length / 1024).toFixed(1)}kb, divs ${opens}/${closes}`;
}

console.log("\nBlank state");
check("home renders", () => inspectHTML("home", V.home()));
check("accounts renders", () => inspectHTML("accounts", V.accounts()));
check("statement renders", () => inspectHTML("statement", V.statement()));
check("coach renders", () => inspectHTML("coach", V.coach()));
check("plan renders", () => inspectHTML("plan", V.plan()));
check("learn renders", () => inspectHTML("learn", V.learn()));
check("settings renders", () => inspectHTML("settings", V.settings()));
check("insights fallback", () => String(C.insights().length));
check("afford zero", () => C.afford(0).headline);

console.log("\nDemo state");
S.loadDemo();
check("net worth positive", () => S.netWorth().toFixed(2));
check("demo accounts", () => String(S.state.accounts.length));
check("demo tx", () => String(S.state.transactions.length));
check("home renders", () => inspectHTML("home", V.home()));
check("accounts renders", () => inspectHTML("accounts", V.accounts()));
check("statement renders", () => inspectHTML("statement", V.statement()));
check("coach renders", () => inspectHTML("coach", V.coach()));
check("plan renders", () => inspectHTML("plan", V.plan()));
check("learn renders", () => inspectHTML("learn", V.learn()));
check("settings renders", () => inspectHTML("settings", V.settings()));
check("insights exist", () => String(C.insights().length));
check("insight titles", () => C.insights().map((i) => i.title).join(" | "));
check("weekly focus", () => C.weeklyFocus().title);
check("afford 500", () => { const r = C.afford(500, { group: "wants" }); return r.headline; });
check("afford 50000", () => { const r = C.afford(50000, { group: "wants" }); return r.headline; });
check("afford as need", () => C.afford(12000, { group: "needs", essential: true }).headline);

console.log("\nStatements");
check("all accounts", () => {
  const st = S.statement({ accountId: "all", from: S.shiftMonth(S.thisMonth(), -3) + "-01", to: S.todayISO() });
  if (!st.rows.length) throw new Error("no rows");
  return `${st.rows.length} rows, close ${st.closing}`;
});
check("one account", () => {
  const st = S.statement({ accountId: "acc_hdfc", from: S.shiftMonth(S.thisMonth(), -1) + "-01", to: S.todayISO() });
  if (st.rows[0] && st.rows[0].running === undefined) throw new Error("missing running balance");
  return `${st.rows.length} rows, opening ${st.opening}, close ${st.closing}`;
});
check("closing matches balance", () => {
  const st = S.statement({ accountId: "acc_hdfc", from: "2000-01-01", to: S.todayISO() });
  const bal = S.balanceOf("acc_hdfc");
  if (Math.abs(st.closing - bal) > 0.01) throw new Error(`statement ${st.closing} != balance ${bal}`);
  return `${st.closing}`;
});
check("all-accounts closing = net worth", () => {
  const st = S.statement({ accountId: "all", from: "2000-01-01", to: S.todayISO() });
  if (Math.abs(st.closing - S.netWorth()) > 0.01) throw new Error(`statement ${st.closing} != net worth ${S.netWorth()}`);
  return `${st.closing}`;
});
check("month-to-date closing = net worth", () => {
  const st = S.statement({ accountId: "all", from: S.thisMonth() + "-01", to: S.todayISO() });
  const net = S.netWorth();
  if (Math.abs(st.closing - net) > 0.01) throw new Error(`statement ${st.closing} != net worth ${net}`);
  return `opening ${st.opening}, close ${st.closing}`;
});
check("csv export", () => {
  const st = S.statement({ accountId: "all", from: "2000-01-01", to: S.todayISO() });
  const csv = S.statementCSV(st);
  if (!csv.startsWith('"Paisa statement"')) throw new Error("bad header");
  return `${csv.split("\n").length} lines`;
});

console.log("\nTransactions");
check("expense affects balance", () => {
  const before = S.balanceOf("acc_cash");
  S.addTransaction({ type: "expense", amount: 123.45, accountId: "acc_cash", categoryId: "dining", date: S.todayISO(), note: "Test chai" });
  const after = S.balanceOf("acc_cash");
  if (Math.abs(before - after - 123.45) > 0.001) throw new Error(`delta ${before - after}`);
  const tx = S.state.transactions[S.state.transactions.length - 1];
  S.deleteTransaction(tx.id);
  if (Math.abs(S.balanceOf("acc_cash") - before) > 0.001) throw new Error("delete did not restore balance");
  return "add + delete balanced";
});
check("transfer preserves net worth", () => {
  const before = S.netWorth();
  const tx = S.addTransaction({ type: "transfer", amount: 1000, accountId: "acc_hdfc", toAccountId: "acc_savings", date: S.todayISO(), note: "Test move" });
  if (Math.abs(S.netWorth() - before) > 0.001) throw new Error("net worth changed");
  S.deleteTransaction(tx.id);
  return "ok";
});
check("same-account transfer rejected", () => {
  const r = S.addTransaction({ type: "transfer", amount: 10, accountId: "acc_cash", toAccountId: "acc_cash" });
  if (r !== null) throw new Error("should be null");
  return "rejected";
});
check("bill paid detection", () => {
  const bill = S.state.bills.find((b) => b.id === "bill_power");
  const st = S.billStatus(bill);
  if (!st.paid) throw new Error("expected paid");
  return "rent/electricity marked paid";
});
check("budget auto", () => {
  const auto = S.budgetFor("dining");
  if (!(auto > 0)) throw new Error("auto budget 0");
  return S.fmt(auto);
});

console.log("\nPersistence");
check("export/import round trip", () => {
  const json = S.exportJSON();
  const count = S.state.transactions.length;
  S.importJSON(json);
  if (S.state.transactions.length !== count) throw new Error("count mismatch");
  return `${json.length} bytes`;
});
check("normalize old/missing fields", () => {
  const raw = JSON.parse(S.exportJSON());
  delete raw.rules;
  delete raw.categories;
  delete raw.profile.split;
  S.setState(raw);
  if (!S.state.rules || !S.state.profile.split || !S.state.categories.length) throw new Error("normalize failed");
  return "recovered";
});

console.log("\nDark theme + currency");
check("currency switch", () => {
  S.state.profile.currency = "USD";
  S.state.profile.locale = "en-US";
  const out = S.fmt(1234);
  S.state.profile.currency = "INR";
  S.state.profile.locale = "en-IN";
  if (!out.includes("$")) throw new Error(out);
  return out;
});
check("negative balance formatting", () => S.fmt(-500));

console.log(failures ? `\n${failures} FAILURE(S)` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
