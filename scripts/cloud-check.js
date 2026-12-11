/* ==========================================================================
   Paisa cloud-mode check
   Boots the real server on a temp database, then drives headless Chrome through
   signup â†’ local edit â†’ sync â†’ reload â†’ second device â†’ second user.
   Also screenshots the gate and the signed-in Settings card.

   Usage: node scripts/cloud-check.js
   ========================================================================== */

"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const CHROME = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const ROOT = path.join(__dirname, "..");
const OUT = path.join(ROOT, "artifacts");
const CDP_PORT = 9334;
const SERVER_PORT = 8621;
const BASE = `http://127.0.0.1:${SERVER_PORT}/`;

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "paisa-cloud-"));
const DB_FILE = path.join(TMP, "cloud.db");
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), "paisa-cdp-"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
function ok(name, detail) {
  passed++;
  console.log(`  ok   ${name}${detail ? " â€” " + detail : ""}`);
}
function bad(name, err) {
  failed++;
  console.log(`  FAIL ${name} â€” ${err && err.message ? err.message : err}`);
}
async function step(name, fn) {
  try {
    const detail = await fn();
    ok(name, typeof detail === "string" ? detail : "");
  } catch (err) {
    bad(name, err);
  }
}
function assert(cond, message) {
  if (!cond) throw new Error(message);
}

/* ---------- minimal CDP client ---------- */

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const waiting = new Map();
  const handlers = new Set();

  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      const { resolve, reject } = waiting.get(msg.id);
      waiting.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method) {
      handlers.forEach((fn) => fn(msg));
    }
  });

  const ready = new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", reject);
  });

  return {
    ready,
    on(fn) {
      handlers.add(fn);
    },
    send(method, params = {}) {
      const msgId = ++id;
      return new Promise((resolve, reject) => {
        waiting.set(msgId, { resolve, reject });
        ws.send(JSON.stringify({ id: msgId, method, params }));
        setTimeout(() => {
          if (waiting.has(msgId)) {
            waiting.delete(msgId);
            reject(new Error("timeout: " + method));
          }
        }, 25000);
      });
    },
    close() {
      ws.close();
    },
  };
}

async function jsonPort(port, pathname) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`);
  return res.json();
}

/* ---------- page helpers ---------- */

async function evaluate(page, expression, { awaitPromise = false } = {}) {
  const res = await page.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise,
  });
  if (res.exceptionDetails) {
    throw new Error(
      res.exceptionDetails.text + " " + ((res.exceptionDetails.exception || {}).description || "")
    );
  }
  return res.result.value;
}

/** Evaluate an async expression and return the resolved value. */
async function evaluateAsync(page, expression) {
  return evaluate(page, `(async () => { return (${expression}); })()`, { awaitPromise: true });
}

async function waitFor(page, expression, { timeout = 10000, label = expression } = {}) {
  const start = Date.now();
  let lastErr = null;
  while (Date.now() - start < timeout) {
    try {
      const value = await evaluate(page, `(() => { try { return !!(${expression}); } catch (e) { return false; } })()`);
      if (value) return true;
    } catch (err) {
      lastErr = err;
    }
    await sleep(150);
  }
  throw new Error("timed out waiting for " + label + (lastErr ? " (" + lastErr.message + ")" : ""));
}

async function shot(page, name, width, height, mobile) {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile: !!mobile,
  });
  await sleep(500);
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(data, "base64"));
}

/** Open a page target, optionally in an isolated browser context (a "device"). */
async function openPage(browser, browserContextId) {
  const params = { url: "about:blank" };
  if (browserContextId) params.browserContextId = browserContextId;
  const { targetId } = await browser.send("Target.createTarget", params);
  const list = await jsonPort(CDP_PORT, "/json/list");
  const target = list.find((t) => t.id === targetId);
  if (!target) throw new Error("target not found after create");

  const page = cdp(target.webSocketDebuggerUrl);
  await page.ready;

  const problems = [];
  page.on((msg) => {
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      problems.push(d.text + " " + ((d.exception || {}).description || ""));
    }
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      problems.push(msg.params.args.map((a) => a.value || a.description || "").join(" "));
    }
  });

  await page.send("Page.enable");
  await page.send("Runtime.enable");
  page.problems = problems;
  page.targetId = targetId;
  return page;
}

async function navigate(page, url, settle = 1400) {
  await page.send("Page.navigate", { url });
  await sleep(settle);
}

const SIGNUP = (email, password, name) => `(async () => {
  document.querySelector('[data-gate-tab="signup"]').click();
  await new Promise((r) => setTimeout(r, 120));
  const f = document.querySelector('[data-gate-form]');
  if (!f) throw new Error('no gate form');
  f.email.value = ${JSON.stringify(email)};
  f.password.value = ${JSON.stringify(password)};
  f.name.value = ${JSON.stringify(name)};
  f.requestSubmit();
  return true;
})()`;

const SIGNIN = (email, password) => `(async () => {
  const f = document.querySelector('[data-gate-form]');
  if (!f) throw new Error('no gate form');
  f.email.value = ${JSON.stringify(email)};
  f.password.value = ${JSON.stringify(password)};
  f.requestSubmit();
  return true;
})()`;

/* ---------- run ---------- */

(async () => {
  fs.mkdirSync(OUT, { recursive: true });

  console.log("Starting serverâ€¦");
  const server = spawn(process.execPath, [path.join(ROOT, "server", "index.js")], {
    env: { ...process.env, PORT: String(SERVER_PORT), PAISA_DB: DB_FILE, PAISA_DATA_DIR: TMP },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const serverLog = [];
  server.stdout.on("data", (d) => serverLog.push(String(d)));
  server.stderr.on("data", (d) => serverLog.push("[err] " + String(d)));

  let up = false;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(BASE + "api/health");
      if (res.ok) {
        up = true;
        break;
      }
    } catch (e) {
      /* retry */
    }
    await sleep(150);
  }
  if (!up) {
    console.error("Server did not start:\n" + serverLog.join(""));
    server.kill();
    process.exit(1);
  }

  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-proxy-server",
      "--no-first-run",
      "--remote-debugging-port=" + CDP_PORT,
      "--user-data-dir=" + PROFILE,
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let version = null;
  for (let i = 0; i < 80; i++) {
    try {
      version = await jsonPort(CDP_PORT, "/json/version");
      break;
    } catch (e) {
      await sleep(200);
    }
  }
  if (!version) {
    console.error("Chrome did not start");
    server.kill();
    process.exit(1);
  }

  const browser = cdp(version.webSocketDebuggerUrl);
  await browser.ready;

  const email = "alice@paisa.test";
  const password = "correct horse battery";
  let deviceA = null;
  let contextB = null;
  let contextC = null;

  try {
    console.log("\nFirst visit");
    deviceA = await openPage(browser);
    await deviceA.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(deviceA, BASE, 2200);

    await step("gate appears when signed out", async () => {
      await waitFor(deviceA, "document.querySelector('.gate-card')", { label: "gate card" });
      const hidden = await evaluate(deviceA, "document.getElementById('authGate').hidden");
      assert(hidden === false, "gate is hidden");
      return "sign-in form shown";
    });

    await step("gate has no layout overflow at 390px", async () => {
      await shot(deviceA, "cloud-gate-1440", 1440, 1000, false);
      await shot(deviceA, "cloud-gate-390", 390, 844, true);
      const m = JSON.parse(
        await evaluate(deviceA, "JSON.stringify({sw: document.documentElement.scrollWidth, iw: innerWidth})")
      );
      assert(m.sw <= m.iw + 1, `overflow ${m.sw}>${m.iw}`);
      return `${m.iw}px wide, no overflow`;
    });

    await step("password field has a working show/hide toggle", async () => {
      const before = JSON.parse(
        await evaluate(
          deviceA,
          `(() => {
             const i = document.querySelector('#gatePassword');
             const b = document.querySelector('[data-pw-toggle]');
             return JSON.stringify({ type: i.type, label: b.getAttribute("aria-label"), inside: !!b.closest(".pw-field") });
           })()`
        )
      );
      assert(before.type === "password", "starts as " + before.type);
      assert(before.label === "Show password", "label is " + before.label);
      assert(before.inside, "toggle is not inside the password field");

      await evaluate(deviceA, `document.querySelector('[data-pw-toggle]').click()`);
      await sleep(150);
      const shown = JSON.parse(
        await evaluate(
          deviceA,
          `(() => {
             const i = document.querySelector('#gatePassword');
             const b = document.querySelector('[data-pw-toggle]');
             return JSON.stringify({ type: i.type, label: b.getAttribute("aria-label"), pressed: b.getAttribute("aria-pressed") });
           })()`
        )
      );
      assert(shown.type === "text", "did not reveal: " + shown.type);
      assert(shown.label === "Hide password", "label after reveal is " + shown.label);
      assert(shown.pressed === "true", "aria-pressed is " + shown.pressed);

      await shot(deviceA, "cloud-gate-revealed-390", 390, 844, true);

      await evaluate(deviceA, `document.querySelector('[data-pw-toggle]').click()`);
      await sleep(150);
      const again = await evaluate(deviceA, "document.querySelector('#gatePassword').type");
      assert(again === "password", "did not hide again: " + again);
      return "toggles both ways, label updates";
    });

    await step("signup creates an account and boots the app", async () => {
      await evaluateAsync(deviceA, SIGNUP(email, password, "Alice"));
      await waitFor(deviceA, "document.querySelector('.view')", { timeout: 15000, label: "app view" });
      const gateHidden = await evaluate(deviceA, "document.getElementById('authGate').hidden");
      assert(gateHidden === true, "gate still visible after signup");
      const mode = await evaluate(deviceA, "AuthGate.mode");
      assert(mode === "cloud", "mode is " + mode);
      return "cloud mode";
    });

    await step("sync engine starts", async () => {
      await waitFor(deviceA, "typeof Cloud !== 'undefined' && Cloud.active === true", { label: "Cloud.active" });
      const status = await evaluate(deviceA, "Cloud.status");
      return "status: " + status;
    });

    await step("local edit reaches the server", async () => {
      await evaluate(deviceA, "UI.closeModals(); Store.markOnboarded();");
      await evaluateAsync(
        deviceA,
        `(async () => {
           Store.state.accounts.push({
             id: "acc_cloudcheck1",
             name: "HDFC Bank",
             type: "bank",
             institution: "HDFC",
             last4: "4821",
             opening: 42000,
             color: "",
           });
           Store.commit();
           return true;
         })()`
      );
      await waitFor(deviceA, "Cloud.pending === 0", { timeout: 12000, label: "queue drained" });

      const serverCount = await evaluateAsync(
        deviceA,
        `Api.get("api/state").then((r) => r.data.accounts.length)`
      );
      assert(serverCount === 1, "server has " + serverCount + " accounts");

      const flags = await evaluateAsync(
        deviceA,
        `Api.get("api/state").then((r) => JSON.stringify({ o: r.data.onboarded, t: r.data.theme, rev: r.data.rev }))`
      );
      return "1 account on the server, flags " + flags;
    });

    await step("reload keeps the session and the data", async () => {
      await navigate(deviceA, BASE + "#/accounts", 2600);
      await waitFor(deviceA, "document.querySelector('.view')", { timeout: 15000, label: "app view after reload" });
      const hidden = await evaluate(deviceA, "document.getElementById('authGate').hidden");
      assert(hidden === true, "gate appeared after reload (session lost)");
      const name = await evaluate(
        deviceA,
        "JSON.stringify((Store.state.accounts[0] || {}).name || '')"
      );
      assert(JSON.parse(name) === "HDFC Bank", "account missing after reload: " + name);
      return "still signed in, account intact";
    });

    await step("signed-in Settings card renders at both widths", async () => {
      await navigate(deviceA, BASE + "#/settings", 1600);
      await evaluate(deviceA, "UI.closeModals()");
      await sleep(300);
      await waitFor(deviceA, "document.querySelector('[data-action=\"cloud-sync\"]')", { timeout: 8000, label: "sync button" });
      const signedIn = await evaluate(deviceA, "!!document.querySelector('[data-action=\"sign-out\"]')");
      assert(signedIn, "no sign-out control");
      await shot(deviceA, "cloud-settings-1440", 1440, 1100, false);
      await shot(deviceA, "cloud-settings-390", 390, 844, true);
      const m = JSON.parse(
        await evaluate(deviceA, "JSON.stringify({sw: document.documentElement.scrollWidth, iw: innerWidth})")
      );
      assert(m.sw <= m.iw + 1, `overflow ${m.sw}>${m.iw}`);
      return "sync + sign out visible";
    });

    console.log("\nSecond device");

    const b = await browser.send("Target.createBrowserContext");
    contextB = b.browserContextId;
    const deviceB = await openPage(browser, contextB);
    await navigate(deviceB, BASE, 2200);

    await step("second device starts signed out", async () => {
      await waitFor(deviceB, "document.querySelector('.gate-card')", { timeout: 12000, label: "gate on device B" });
      const hidden = await evaluate(deviceB, "document.getElementById('authGate').hidden");
      assert(hidden === false, "gate hidden on a fresh device");
      return "gate shown";
    });

    await step("sign in on second device and pull the same data", async () => {
      await evaluateAsync(deviceB, SIGNIN(email, password));
      await waitFor(deviceB, "document.querySelector('.view')", { timeout: 20000, label: "app view on device B" });
      await waitFor(deviceB, "Store.state.accounts.length === 1", { timeout: 20000, label: "hydrated account" });
      const name = await evaluate(deviceB, "Store.state.accounts[0].name");
      assert(name === "HDFC Bank", "wrong account: " + name);
      return "same account on both devices";
    });

    await step("an edit on the second device reaches the first", async () => {
      await evaluateAsync(
        deviceB,
        `(async () => {
           Store.state.transactions.push({
             id: "tx_cloudcheck1",
             type: "expense",
             amount: 250,
             accountId: "acc_cloudcheck1",
             categoryId: "groceries",
             date: Store.todayISO(),
             note: "From the phone",
           });
           Store.commit();
           return true;
         })()`
      );
      await waitFor(deviceB, "Cloud.pending === 0", { timeout: 12000, label: "device B queue drained" });

      await evaluateAsync(deviceA, "Cloud.syncNow()");
      await waitFor(
        deviceA,
        "Store.state.transactions.some((t) => t.note === 'From the phone')",
        { timeout: 12000, label: "entry synced back to device A" }
      );
      return "round trip complete";
    });

    await step("offline edits queue, survive a reload, and flush later", async () => {
      await deviceA.send("Network.enable");
      const setOffline = async (offline) => {
        const params = {
          offline,
          latency: 0,
          downloadThroughput: offline ? 0 : -1,
          uploadThroughput: offline ? 0 : -1,
        };
        try {
          await deviceA.send("Network.emulateNetworkConditions", params);
        } catch (e) {
          await deviceA.send("Network.overrideNetworkState", params);
        }
      };

      await setOffline(true);

      await evaluateAsync(
        deviceA,
        `(async () => {
           Store.state.transactions.push({
             id: "tx_offline1",
             type: "expense",
             amount: 111,
             accountId: "acc_cloudcheck1",
             categoryId: "dining",
             date: Store.todayISO(),
             note: "Offline chai",
           });
           Store.commit();
           return true;
         })()`
      );
      await waitFor(deviceA, "Cloud.pending >= 1", { timeout: 8000, label: "queued while offline" });

      // Reload with no network: the cached shell must boot and keep the queue.
      await navigate(deviceA, BASE + "#/home", 3200);
      await waitFor(deviceA, "document.querySelector('.view')", { timeout: 15000, label: "offline shell" });
      const gateHidden = await evaluate(deviceA, "document.getElementById('authGate').hidden");
      assert(gateHidden === true, "offline reload showed the sign-in gate");
      const queued = await evaluate(deviceA, "Cloud.pending");
      assert(queued >= 1, "queue lost on offline reload: " + queued);

      await setOffline(false);
      await evaluateAsync(deviceA, "Cloud.syncNow()");
      await waitFor(deviceA, "Cloud.pending === 0", { timeout: 15000, label: "offline queue flushed" });
      const onServer = await evaluateAsync(
        deviceA,
        `Api.get("api/state").then((r) => r.data.transactions.some((t) => t.note === "Offline chai"))`
      );
      assert(onServer === true, "the queued entry never reached the server");
      return "queued, reloaded, flushed";
    });

    await step("password change signs the other device out", async () => {
      await navigate(deviceB, BASE + "#/settings", 1800);
      await evaluate(deviceB, "UI.closeModals()");
      await evaluate(deviceB, "document.querySelector('[data-action=\\'change-password\\']')?.click()");
      await sleep(600);
      await shot(deviceB, "cloud-change-password-390", 390, 900, true);

      const opened = await evaluateAsync(
        deviceB,
        `(async () => {
           const f = document.querySelector('[data-form="generic"]');
           if (!f) return 'no password form';
           f.current.value = ${JSON.stringify(password)};
           f.next.value = "an even better passphrase";
           f.requestSubmit();
           return "ok";
         })()`
      );
      assert(opened === "ok", opened);

      await waitFor(deviceB, "!document.querySelector('[data-form=\"generic\"]')", {
        timeout: 8000,
        label: "password modal closed",
      });

      const me = await evaluateAsync(
        deviceB,
        `Api.get("api/auth/me").then((r) => (r.data.user ? r.data.user.email : null))`
      );
      assert(me === email, "the changing device lost its session");

      await navigate(deviceA, BASE, 2600);
      await waitFor(deviceA, "document.querySelector('.gate-card')", {
        timeout: 12000,
        label: "gate on the revoked device",
      });
      return "other device signed out";
    });

    console.log("\nSecond user");

    const c = await browser.send("Target.createBrowserContext");
    contextC = c.browserContextId;
    const deviceC = await openPage(browser, contextC);
    await navigate(deviceC, BASE, 2200);

    await step("a different user sees no data from the first", async () => {
      await waitFor(deviceC, "document.querySelector('.gate-card')", { timeout: 12000, label: "gate on device C" });
      await evaluateAsync(deviceC, SIGNUP("bob@paisa.test", "another good password", "Bob"));
      await waitFor(deviceC, "document.querySelector('.view')", { timeout: 20000, label: "app view on device C" });
      const counts = JSON.parse(
        await evaluate(deviceC, "JSON.stringify({a: Store.state.accounts.length, t: Store.state.transactions.length})")
      );
      assert(counts.a === 0 && counts.t === 0, `leaked ${counts.a} accounts / ${counts.t} entries`);
      return "clean slate";
    });

    await step("no console errors across all pages", async () => {
      const all = [...deviceA.problems, ...deviceB.problems, ...deviceC.problems];
      if (all.length) throw new Error(all.slice(0, 3).join(" | "));
      return "none";
    });
  } finally {
    try {
      if (contextB) await browser.send("Target.disposeBrowserContext", { browserContextId: contextB });
      if (contextC) await browser.send("Target.disposeBrowserContext", { browserContextId: contextC });
      browser.close();
    } catch (e) {}
    chrome.kill();
    server.kill();
    await sleep(300);
    try {
      fs.rmSync(TMP, { recursive: true, force: true });
      fs.rmSync(PROFILE, { recursive: true, force: true });
    } catch (e) {}
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error("Cloud check crashed:", err);
  process.exit(1);
});
