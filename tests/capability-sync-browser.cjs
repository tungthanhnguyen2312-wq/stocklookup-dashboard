#!/usr/bin/env node
// Desktop (1440x900) and Mobile (390x844) CDP browser acceptance test for
// DASHBOARD_FULL_CAPABILITY_SYNCHRONIZATION_V1. Zero external dependencies.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".svg": "image/svg+xml",
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const clean = decodeURIComponent((req.url || "/").split("?")[0]);
      const rel = clean === "/" ? "dashboard.html" : clean.replace(/^\/+/, "");
      const filePath = path.join(ROOT, rel);
      if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function connectCDP(wsUrl) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    const listeners = new Map();
    socket.addEventListener("open", () => resolve({
      socket,
      send(method, params = {}, sessionId) {
        const id = nextId++;
        return new Promise((res, rej) => {
          pending.set(id, { res, rej, method });
          const msg = { id, method, params };
          if (sessionId) msg.sessionId = sessionId;
          socket.send(JSON.stringify(msg));
        });
      },
      on(event, fn) {
        if (!listeners.has(event)) listeners.set(event, []);
        listeners.get(event).push(fn);
      },
    }));
    socket.addEventListener("error", reject);
    socket.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { res, rej, method } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) rej(new Error(`${method}: ${msg.error.message}`));
        else res(msg.result);
      } else if (msg.method && listeners.has(msg.method)) {
        for (const fn of listeners.get(msg.method)) fn(msg.params, msg.sessionId);
      }
    });
  });
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  const { server, baseUrl } = await startServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sl-dash-cdp-"));
  const chromePath = process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  const chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });

  let cdp = null;
  try {
    const wsUrl = await new Promise((resolve, reject) => {
      let buf = "";
      const timer = setTimeout(() => reject(new Error("Chrome startup timeout")), 20000);
      chrome.stderr.on("data", (chunk) => {
        buf += chunk.toString("utf8");
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          clearTimeout(timer);
          resolve(m[1]);
        }
      });
      chrome.on("error", reject);
    });

    cdp = await connectCDP(wsUrl);
    const { targetId } = await cdp.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await cdp.send("Target.attachToTarget", { targetId, flatten: true });
    await cdp.send("Page.enable", {}, sessionId);
    await cdp.send("Runtime.enable", {}, sessionId);

    const exceptions = [];
    cdp.on("Runtime.exceptionThrown", (p) => exceptions.push(p.exceptionDetails?.text || "exception"));

    async function evalJs(expr) {
      const res = await cdp.send("Runtime.evaluate", {
        expression: expr,
        returnByValue: true,
        awaitPromise: true,
      }, sessionId);
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || "JS eval error");
      return res.result ? res.result.value : undefined;
    }

    async function openPage(relUrl, width, height) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 600,
      }, sessionId);
      await cdp.send("Page.navigate", { url: `${baseUrl}/${relUrl}` }, sessionId);
      await sleep(1600);
      for (let attempt = 0; attempt < 30; attempt++) {
        if (await evalJs(`document.readyState === "complete" && !!window.VSCapabilitySync`)) break;
        await sleep(500);
      }
    }

    const summary = JSON.parse(fs.readFileSync(path.join(ROOT, "data/capability_sync_summary.json"), "utf8"));
    const buildInfo = JSON.parse(fs.readFileSync(path.join(ROOT, "data/build_info.json"), "utf8"));
    const isSameSession = summary.as_of_session === buildInfo.market_session;

    const macroFactors = [];
    for (const [page, hostId] of [["dashboard.html", "cs-dashboard-macro-regime"], ["macro.html", "cs-macro-regime"]]) {
      for (const width of [1024, 375]) {
        await openPage(page, width, 844);
        const result = await evalJs(`(() => {
          const host = document.getElementById(${JSON.stringify(hostId)});
          const details = host?.querySelector(".cs-regime-missing");
          return {
            count: details?.querySelector("summary")?.textContent,
            closed: details?.open === false,
            cards: host?.querySelectorAll(".cs-regime-grid .cs-stat-card").length,
            overflow: document.documentElement.scrollWidth - window.innerWidth,
          };
        })()`);
        assert.ok(result.closed, `${page} ${width}: missing factors must start closed`);
        assert.match(result.count, /Chưa có dữ liệu: \d+ yếu tố/);
        assert.ok(result.overflow <= 4, `${page} ${width}: overflow ${result.overflow}px`);
        macroFactors.push({ page, width, ...result });
      }
    }
    console.log(JSON.stringify({ macroFactors }));

    // 1. Desktop Dashboard (1440x900)
    await openPage("dashboard.html", 1440, 900);
    const dashDesktop = await evalJs(`(() => ({
      title: document.title,
      hasSearchBtn: !!document.getElementById("cs-global-search-btn"),
      pulseLen: (document.getElementById("cs-technical-pulse")?.textContent || "").length,
      sectorLen: (document.getElementById("cs-sector-rotation")?.textContent || "").length,
      stratLen: (document.getElementById("cs-strategy-cards")?.textContent || "").length,
      regimeLen: (document.getElementById("cs-dashboard-macro-regime")?.textContent || "").length,
      overflowPx: document.documentElement.scrollWidth - window.innerWidth,
    }))()`);
    assert.ok(dashDesktop.hasSearchBtn, "Desktop dashboard should mount Global Search trigger");
    assert.ok(dashDesktop.pulseLen > 20, "Desktop technical pulse rendered");
    assert.ok(dashDesktop.sectorLen > 20, "Desktop sector rotation rendered");
    assert.ok(dashDesktop.stratLen > 20, "Desktop strategy cards rendered");
    assert.ok(dashDesktop.overflowPx <= 2, `Desktop dashboard overflow ${dashDesktop.overflowPx}px`);

    // 2. Mobile Dashboard (390x844)
    await openPage("dashboard.html", 390, 844);
    const dashMobile = await evalJs(`(() => ({
      overflowPx: document.documentElement.scrollWidth - window.innerWidth,
      hasSearchBtn: !!document.getElementById("cs-global-search-btn"),
    }))()`);
    assert.ok(dashMobile.hasSearchBtn, "Mobile dashboard should mount Global Search trigger");
    assert.ok(dashMobile.overflowPx <= 4, `Mobile dashboard overflow ${dashMobile.overflowPx}px`);

    // 3. Desktop Investment Workspace Technical Tab (1440x900)
    await openPage("investment-workspace.html?view=technical", 1440, 900);
    const techDesktop = await evalJs(`(() => ({
      rowCount: document.querySelectorAll("#cs-tech-tbody tr[data-cs-ticker]").length,
      hasWorkbench: !!document.getElementById("cs-technical-workbench"),
      overflowPx: document.documentElement.scrollWidth - window.innerWidth,
    }))()`);
    assert.ok(techDesktop.hasWorkbench, "Technical workbench container exists");
    if (isSameSession) {
      assert.ok(techDesktop.rowCount > 10, `Expected >10 technical rows when session coherent, got ${techDesktop.rowCount}`);
    }
    assert.ok(techDesktop.overflowPx <= 2, `Desktop workspace technical overflow ${techDesktop.overflowPx}px`);

    // 4. Mobile Macro Page (390x844)
    await openPage("macro.html", 390, 844);
    const macroMobile = await evalJs(`(() => ({
      regimeLen: (document.getElementById("cs-macro-regime")?.textContent || "").length,
      overflowPx: document.documentElement.scrollWidth - window.innerWidth,
    }))()`);
    assert.ok(macroMobile.regimeLen > 20, "Macro regime section rendered");
    assert.ok(macroMobile.overflowPx <= 4, `Mobile macro overflow ${macroMobile.overflowPx}px`);

    assert.equal(exceptions.length, 0, `Uncaught browser exceptions: ${exceptions.join("; ")}`);

    console.log(JSON.stringify({
      status: "PASS",
      session_coherent: isSameSession,
      dashDesktop,
      dashMobile,
      techDesktop,
      macroMobile,
      exceptions: exceptions.length,
    }));
  } finally {
    if (cdp) {
      await cdp.send("Browser.close").catch(() => {});
      cdp.socket.close();
    } else {
      chrome.kill();
    }
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch (_) {}
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
