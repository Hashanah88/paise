/* Headless boot test for app.js with a minimal DOM stub. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const storage = { paisa: { theme: "light" } };

function el(name) {
  const node = {
    name,
    innerHTML: "",
    textContent: "",
    value: "",
    style: {},
    dataset: {},
    files: [],
    children: [],
    attrs: {},
    classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} },
    appendChild(child) { this.children.push(child); return child; },
    remove() {},
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] || null; },
    addEventListener(type, fn) { (this.listeners || (this.listeners = {}))[type] = fn; },
    querySelector() { return el(name + ":child"); },
    querySelectorAll() { return []; },
    closest() { return null; },
    matches() { return false; },
    focus() {},
    click() {},
    reportValidity() { return true; },
  };
  return node;
}

const byId = {
  main: el("main"),
  sidebar: el("sidebar"),
  bottomnav: el("bottomnav"),
  pageTitle: el("pageTitle"),
  toast: el("toast"),
  "modal-root": el("modal-root"),
  importFile: el("importFile"),
};

const docListeners = {};
const winListeners = {};

const sandbox = {
  console,
  setTimeout: (fn) => 0,
  clearTimeout() {},
  Intl, Date, Math, JSON, Number, String, Object, Array, Set, Map, isFinite, parseFloat, parseInt,
  CustomEvent: class CustomEvent { constructor(type, opts) { this.type = type; this.detail = opts && opts.detail; } },
  FileReader: class FileReader {},
  Blob: class Blob {},
  URL: { createObjectURL: () => "blob:x", revokeObjectURL() {} },
  FormData: class FormData { constructor() {} get() { return ""; } },
  localStorage: {
    getItem: (k) => (storage[k] !== undefined ? storage[k] : null),
    setItem: (k, v) => { storage[k] = String(v); },
    removeItem: (k) => { delete storage[k]; },
  },
  document: {
    documentElement: {
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = v; },
      getAttribute(k) { return this.attrs[k] || "light"; },
    },
    body: { classList: { add() {}, remove() {} } },
    getElementById: (id) => byId[id] || null,
    querySelector: (sel) => {
      if (sel === "#main") return byId.main;
      if (sel === "#sidebar") return byId.sidebar;
      if (sel === "#bottomnav") return byId.bottomnav;
      if (sel === "#pageTitle") return byId.pageTitle;
      if (sel === "#modal-root") return byId["modal-root"];
      if (sel === "#toast") return byId.toast;
      return null;
    },
    querySelectorAll: () => [],
    createElement: () => el("created"),
    addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
  },
  navigator: {},
  location: { hash: "" },
};
sandbox.window = {
  addEventListener(type, fn) { (winListeners[type] || (winListeners[type] = [])).push(fn); },
  dispatchEvent(e) {
    (winListeners[e.type] || []).forEach((fn) => fn(e));
    return true;
  },
  scrollTo() {},
  print() {},
};

const ctx = vm.createContext(sandbox);
for (const f of ["js/store.js", "js/coach.js", "js/ui.js", "js/views.js", "js/views2.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx, { filename: f });
}
const Store = vm.runInContext("Store", ctx);
Store.loadDemo();

let failures = 0;
function step(label, fn) {
  try {
    fn();
    console.log("  ok   " + label);
  } catch (err) {
    failures++;
    console.log("  FAIL " + label + " — " + err.message);
    console.log(String(err.stack).split("\n").slice(1, 5).join("\n"));
  }
}

step("app boots", () => {
  vm.runInContext(fs.readFileSync(path.join(root, "js/app.js"), "utf8"), ctx, { filename: "js/app.js" });
  if (!byId.main.innerHTML.toLowerCase().includes("net worth")) throw new Error("home did not render");
  if (!byId.sidebar.innerHTML.includes("Paisa")) throw new Error("sidebar missing");
  if (!byId.bottomnav.innerHTML.includes("bn-add")) throw new Error("bottom nav missing");
});

step("navigates to every page", () => {
  for (const view of ["accounts", "statement", "coach", "plan", "learn", "settings", "home"]) {
    sandbox.location.hash = "#/" + view;
    (winListeners.hashchange || []).forEach((fn) => fn());
    if (!byId.main.innerHTML || byId.main.innerHTML.length < 200) throw new Error(view + " empty");
    if (byId.pageTitle.textContent !== undefined) byId.pageTitle.textContent = byId.pageTitle.textContent;
  }
});

step("theme toggle updates document", () => {
  const fakeTarget = { closest: () => ({ dataset: { action: "theme-toggle" }, closest: () => null }) };
  // handlers use e.target.closest; supply element-like target
  const btn = el("theme");
  btn.dataset.action = "theme-toggle";
  (docListeners.click || []).forEach((fn) => fn({ target: { closest: () => btn } }));
  if (sandbox.document.documentElement.getAttribute("data-theme") !== "dark") throw new Error("theme not toggled");
});

step("navigates via action", () => {
  const btn = el("navbtn");
  btn.dataset.action = "nav";
  btn.dataset.view = "coach";
  (docListeners.click || []).forEach((fn) => fn({ target: { closest: () => btn } }));
  if (sandbox.location.hash !== "#/coach") throw new Error("hash " + sandbox.location.hash);
});

step("opens transaction sheet", () => {
  const btn = el("addbtn");
  btn.dataset.action = "tx-new";
  (docListeners.click || []).forEach((fn) => fn({ target: { closest: () => btn } }));
  const modalRoot = byId["modal-root"];
  if (!modalRoot.children.length) throw new Error("no modal appended");
  const backdrop = modalRoot.children[modalRoot.children.length - 1];
  if (!backdrop.innerHTML.includes("Add entry")) throw new Error("wrong sheet");
});

step("opens accounts sheet", () => {
  const btn = el("acctbtn");
  btn.dataset.action = "acct-new";
  (docListeners.click || []).forEach((fn) => fn({ target: { closest: () => btn } }));
});

step("statement filters re-render", () => {
  sandbox.location.hash = "#/statement";
  (winListeners.hashchange || []).forEach((fn) => fn());
  const select = { value: "last_3", dataset: { filter: "period" }, closest: () => select };
  (docListeners.change || []).forEach((fn) => fn({ target: select }));
  if (!byId.main.innerHTML.includes("3 months")) throw new Error("filter label missing");
});

console.log(failures ? `\n${failures} FAILURE(S)` : "\nApp boot checks passed");
process.exit(failures ? 1 : 0);
