/* Screenshot + console-error check via the DevTools protocol.
   Usage: node scripts/shoot.js [baseUrl]
   Writes PNGs to artifacts/ and prints any JS errors per route. */
const fs = require("fs");
const path = require("path");
const http = require("http");
const { spawn } = require("child_process");

const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const ROOT = path.join(__dirname, "..");
const PORT = 9333;
const SITE_PORT = 4400;
const BASE = `http://127.0.0.1:${SITE_PORT}/`;
const OUT = path.join(__dirname, "..", "artifacts");
const PROFILE = path.join(process.env.TEMP || ".", "paisa-cdp-" + Date.now());

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function startSite() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    const rel = url === "/" ? "index.html" : url.replace(/^\/+/, "");
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end("not found");
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(SITE_PORT, "127.0.0.1", () => resolve(server)));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SHOTS = [
  { name: "home-desktop", path: "", w: 1440, h: 1000, mobile: false },
  { name: "accounts-desktop", path: "#/accounts", w: 1440, h: 1000, mobile: false },
  { name: "statement-desktop", path: "#/statement", w: 1440, h: 1200, mobile: false },
  { name: "coach-desktop", path: "#/coach", w: 1440, h: 1400, mobile: false },
  { name: "plan-desktop", path: "#/plan", w: 1440, h: 1500, mobile: false },
  { name: "learn-desktop", path: "#/learn", w: 1440, h: 1200, mobile: false },
  { name: "settings-desktop", path: "#/settings", w: 1440, h: 1100, mobile: false },
  { name: "m-home", path: "", w: 390, h: 844, mobile: true },
  { name: "m-accounts", path: "#/accounts", w: 390, h: 844, mobile: true },
  { name: "m-statement", path: "#/statement", w: 390, h: 844, mobile: true },
  { name: "m-statement-table", path: "#/statement", w: 390, h: 844, mobile: true, scroll: 700 },
  { name: "m-coach", path: "#/coach", w: 390, h: 844, mobile: true },
  { name: "m-plan", path: "#/plan", w: 390, h: 844, mobile: true },
  { name: "m-sheet", path: "", w: 390, h: 844, mobile: true, click: '[data-action="tx-new"]',
    assert: "(() => { const f = document.querySelector('.sheet form'); if (!f) return 'no sheet form'; if (f.querySelector('[data-delete]')) return 'new entry shows Delete'; const s = f.querySelector('[type=submit]').textContent.trim(); return s === 'Add expense' ? '' : 'submit label is ' + s; })()" },
  { name: "m-sheet-edit", path: "", w: 390, h: 844, mobile: true, click: '.tx-button',
    assert: "(() => { const f = document.querySelector('.sheet form'); if (!f) return 'no sheet form'; if (!f.querySelector('[data-delete]')) return 'edit entry missing Delete'; const s = f.querySelector('[type=submit]').textContent.trim(); return s === 'Save changes' ? '' : 'submit label is ' + s; })()" },
  { name: "m-home-dark", path: "", w: 390, h: 844, mobile: true, dark: true },
];

async function json(port, pathname) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`);
  return res.json();
}

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const waiting = new Map();
  const events = [];
  const handlers = new Set();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      const { resolve, reject } = waiting.get(msg.id);
      waiting.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method) {
      events.push(msg);
      handlers.forEach((fn) => fn(msg));
    }
  });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener("open", () => resolve());
    ws.addEventListener("error", (e) => reject(e));
  });
  return {
    ready,
    events,
    on(fn) { handlers.add(fn); },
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
        }, 20000);
      });
    },
    close() { ws.close(); },
  };
}

(async () => {
  const site = await startSite();
  const chrome = spawn(CHROME, [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-proxy-server",
    "--no-first-run",
    "--remote-debugging-port=" + PORT,
    "--user-data-dir=" + PROFILE,
    "about:blank",
  ], { stdio: "ignore" });

  let version;
  for (let i = 0; i < 60; i++) {
    try { version = await json(PORT, "/json/version"); break; } catch (e) { await sleep(250); }
  }
  if (!version) throw new Error("Chrome did not start");

  const browser = cdp(version.webSocketDebuggerUrl);
  await browser.ready;

  fs.mkdirSync(OUT, { recursive: true });
  let errors = 0;

  // Seed the demo profile once so every route has realistic data.
  const seed = await browser.send("Target.createTarget", { url: BASE + "index.html" });
  const seedTarget = (await json(PORT, "/json/list")).find((t) => t.id === seed.targetId);
  const seedPage = cdp(seedTarget.webSocketDebuggerUrl);
  await seedPage.ready;
  await seedPage.send("Runtime.enable");
  await sleep(1200);
  await seedPage.send("Runtime.evaluate", { expression: "Store.loadDemo()" });
  await sleep(400);
  await seedPage.close();
  await browser.send("Target.closeTarget", { targetId: seed.targetId });

  for (const shot of SHOTS) {
    const { targetId } = await browser.send("Target.createTarget", { url: "about:blank" });
    const list = await json(PORT, "/json/list");
    const target = list.find((t) => t.id === targetId);
    const page = cdp(target.webSocketDebuggerUrl);
    await page.ready;

    const problems = [];
    page.on((msg) => {
      if (msg.method === "Runtime.exceptionThrown") {
        problems.push(msg.params.exceptionDetails.text + " " + (msg.params.exceptionDetails.exception || {}).description);
      }
      if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        problems.push(msg.params.args.map((a) => a.value || a.description || "").join(" "));
      }
      if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
        const url = msg.params.entry.url || "";
        // The app probes /api/health to tell server mode from static hosting.
        // On a static host a 404 is the expected "no server" answer.
        if (url.includes("/api/health")) return;
        problems.push(msg.params.entry.text + " " + url);
      }
    });

    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Log.enable");
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: shot.w,
      height: shot.h,
      deviceScaleFactor: shot.mobile ? 2 : 1,
      mobile: !!shot.mobile,
    });
    if (shot.dark) {
      await page.send("Page.navigate", { url: BASE + shot.path });
      await sleep(1200);
      await page.send("Runtime.evaluate", {
        expression: "document.documentElement.setAttribute('data-theme','dark')",
      });
      await sleep(400);
    } else {
      await page.send("Page.navigate", { url: BASE + shot.path });
      await sleep(1800);
    }

    if (shot.click) {
      await page.send("Runtime.evaluate", {
        expression: `document.querySelector('${shot.click}')?.click()`,
      });
      await sleep(700);
    }
    if (shot.scroll) {
      await page.send("Runtime.evaluate", { expression: `window.scrollTo(0, ${shot.scroll})` });
      await sleep(500);
    }

    if (shot.assert) {
      const res = await page.send("Runtime.evaluate", { expression: shot.assert, returnByValue: true });
      if (res.result.value) problems.push("ASSERT " + res.result.value);
    }

    const metrics = await page.send("Runtime.evaluate", {
      expression: "JSON.stringify({sw: document.documentElement.scrollWidth, iw: innerWidth, ready: !!document.querySelector('.view')})",
      returnByValue: true,
    });
    const m = JSON.parse(metrics.result.value);
    if (!m.ready) {
      console.log(`${shot.name}: LOAD FAILED (no app view rendered)`);
      errors++;
      await page.close();
      await browser.send("Target.closeTarget", { targetId });
      continue;
    }

    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    const file = path.join(OUT, shot.name + ".png");
    fs.writeFileSync(file, Buffer.from(data, "base64"));

    const overflow = m.sw > m.iw + 1 ? ` OVERFLOW ${m.sw}>${m.iw}` : "";
    if (overflow || problems.length) errors++;
    console.log(`${shot.name}: ${shot.w}x${shot.h}${overflow}${problems.length ? " ERR: " + problems.slice(0, 2).join(" | ") : ""}`);

    await page.close();
    await browser.send("Target.closeTarget", { targetId });
  }

  browser.close();
  chrome.kill();
  site.close();
  console.log(errors ? `\n${errors} shot(s) need attention` : "\nAll routes clean");
  process.exit(0);
})().catch((err) => {
  console.error("FAILED", err);
  process.exit(1);
});
