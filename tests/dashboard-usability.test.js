const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function browser(info, query = "", offline = false) {
  const requests = [], nodes = {}, ready = [];
  const element = id => nodes[id] ||= {
    id, style: {}, dataset: {}, hidden: true, innerHTML: "", textContent: "",
    addEventListener() {}, removeAttribute() {}, setAttribute() {}, replaceChildren() {},
    appendChild() {}, classList: { toggle() {}, add() {}, remove() {} },
  };
  const document = {
    body: element("body"), getElementById: element, createElement: () => element("button"),
    querySelector: element, querySelectorAll: selector => selector.includes("#workspace-technical-selected")
      ? [element("signal")] : [],
    addEventListener(name, cb) {
      if (name === "DOMContentLoaded") ready.push(cb);
      if (name === "vs:technical-index") this.onIndex = cb;
    },
  };
  const ctx = vm.createContext({
    document, URL, URLSearchParams, console, BUILD_INFO: info,
    location: new URL("https://example.invalid/investment-workspace.html" + query),
    history: { replaceState() {} }, addEventListener() {},
    async fetch(url) {
      requests.push(url);
      if (url === "data/workspace_index.json") return { ok: true, json: () => ({
        schema_version: "1.0.0", contract_version: "workspace_index/v1", as_of_session: "2026-12-11",
        cards: { AAA: {ticker:"AAA"}, HPG: {ticker:"HPG"} },
      }) };
      if (offline && /market_close_current_research|q3_successor_research|candle_signals/.test(url)) {
        throw new TypeError("offline");
      }
      return { ok: false, status: 404 };
    },
  });
  ctx.window = ctx;
  function load(file) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../assets/js", file + ".js"), "utf8"), ctx, {filename:file});
  }
  load("shell");
  return { ctx, load, requests, element, ready };
}

async function workspace(query, info, offline) {
  const b = browser(info, query, offline);
  const {ctx, load, element} = b;
  ctx.document.body.dataset.page = "investment-workspace";
  ctx.VSWorkspaceReadModel = { async getTickerDetail(ticker) {
    await ctx.fetch("detail/" + ticker);
    return { status:"ok", card:{ticker} };
  }};
  load("valuation-coverage");
  load("value-format");
  load("session-coherence");
  load("workspace-card-presentation");
  load("q3-research");
  load("investment-workspace");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(element("workspace-error").textContent, "");
  return b;
}

test("direct dossier entry renders the requested valuation without opening a drawer", async () => {
  const {element, requests} = await workspace("?ticker=HPG&view=dossier", {publication_surface:"LOCAL"});
  assert.match(element("ws-ticker-valuation-coverage").innerHTML, /HPG/);
  assert.equal(element("decision-drawer").hidden, true);
  assert.deepEqual(requests.filter(x => x.startsWith("detail/")), ["detail/HPG"]);
  assert.match(element("signal").innerHTML, /chưa có dữ liệu tín hiệu nến/);
  assert.match(element("decision-card").innerHTML, /Chưa có dữ liệu nghiên cứu bổ sung/);
  assert.match(element("session-line").innerHTML, /Phiên 11\/12\/2026/);
});

test("plain workspace entry still defers detail", async () => {
  const {requests} = await workspace("", {});
  assert.ok(!requests.some(x => x.startsWith("detail/")));
});

test("404 and network failures show quiet optional states and never retry", async () => {
  for (const offline of [false, true]) {
    const {requests,ctx,load,element} = await workspace("?ticker=HPG&view=dossier", {files:{}}, offline);
    load("dashboard-product-summary");
    await ctx.VSQ3Research.load();
    await Promise.all([1,2].map(() => ctx.VSDashboardOverview.renderCurrentResearch({})));
    for (const name of ["market_close_current_research", "q3_successor_research", "candle_signals"]) {
      assert.equal(requests.filter(url => url === "data/" + name + ".json").length, 1, name);
    }
    assert.match(element("home-current-research").textContent, /chưa có dữ liệu/);
    assert.match(element("signal").innerHTML, /chưa có dữ liệu tín hiệu nến/);
    assert.match(element("decision-card").innerHTML, /Chưa có dữ liệu nghiên cứu bổ sung/);
  }
});

test("archive discovers new reports, probes legacy files once and stops after ten older misses", async () => {
  const {ctx,load,ready,requests,element} = browser({market_session:"2026-12-11", files:{}});
  const hits = ["report-2026-12-10.html", "report-2026-12-08.html", "playbook-2026-04-09.html"];
  let active = 0, peak = 0;
  ctx.fetch = async (file, options) => {
    requests.push([file, options.method]);
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    if (file === "report-2026-12-11.html") throw new TypeError("offline");
    return {ok: hits.includes(file)};
  };
  load("archive");
  await ready.at(-1)();
  const links = Array.from(element("archive-list").innerHTML.matchAll(/href="([^"]+)"/g), m => m[1]);
  assert.deepEqual(links, hits);
  assert.ok(peak <= 4);
  assert.ok(requests.every(([,method]) => method === "HEAD"));
  const files = requests.map(([file]) => file);
  assert.equal(new Set(files).size, files.length);
  assert.equal(files.length, 4 + 10 + 8);
  assert.ok(files.includes("report-2026-11-24.html"));
  assert.ok(!files.includes("report-2026-11-23.html"));
  for (const item of vm.runInContext("LEGACY_ITEMS", ctx)) assert.ok(files.includes(item.file));
});

test("only LOCAL fills missing prices from positive same-session technical closes", async () => {
  for (const surface of ["PUBLIC", "LOCAL"]) {
    const {ctx,element} = await workspace("", {publication_surface:surface, market_session:"2026-12-11"});
    assert.equal(element("opportunity-rows").innerHTML.includes('data-missing-price="HPG"'), surface === "LOCAL");
    const cell = {dataset:{missingPrice:"HPG"}, textContent:"—"};
    ctx.document.querySelectorAll = () => [cell];
    const send = (as_of_session, close) => ctx.document.onIndex({detail:{
      contract_version:"dashboard_technical_structure_index/v1", as_of_session, tickers:{HPG:{close}},
    }});
    send("2026-12-10", 20);
    send("2026-12-11", null);
    assert.equal(cell.textContent, "—");
    send("2026-12-11", 19.9);
    assert.equal(cell.textContent, surface === "LOCAL" ? "19,9" : "—");
  }
});

test("archive searches to the floor before any hit and hides missing legacy links", async () => {
  const {load,ready,requests,element} = browser({market_session:"2026-09-15"});
  load("archive");
  await ready.at(-1)();
  assert.ok(requests.includes("report-2026-08-26.html"));
  assert.equal(requests.filter(file => file === "report-2026-08-25.html").length, 1);
  assert.ok(!requests.includes("report-2026-08-24.html"));
  assert.equal(element("archive-list").innerHTML, "");
  assert.match(element("archive-discovery-status").textContent, /chưa có báo cáo/);
});

test("the session stamp preserves stale warnings and both dates", () => {
  const {ctx} = browser({});
  assert.equal(ctx.VSShellNav.sessionDate("2026-12-10 (CHƯA CẬP NHẬT — hệ thống 2026-12-11)"),
    "10/12/2026 (CHƯA CẬP NHẬT — hệ thống 11/12/2026)");
});
