"use strict";
// Private LOCAL screening table ("Gọn" default vs "Đầy đủ") contract and end-to-end tests.
// Synthetic tickers and numbers only.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const ws = require(path.join(root, "assets/js/investment-workspace.js"));

const SESSION = "2026-12-26";

const SYNTHETIC_LOCAL_ROWS = [
  {
    ticker: "SYN1",
    entity_class: "corporate",
    metrics: {
      pe_ttm: { value: 11.4, screen_eligible: true },
      roe_ttm: { value: 0.182, screen_eligible: true },
      ev_sales: { value: 1.65, screen_eligible: true },
    },
    reviewed_revenue: {
      ytd_growth: 0.28,
      ytd_gross_margin: 0.245,
      prior_ytd_gross_margin: 0.22,
    },
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 9,
      total_debt_vnd: 400e9,
      cash_vnd: 1320e9,
      net_debt_to_equity: -0.184,
      operating_cash_flow_vnd: 950.5e9,
      pbt_vnd: 1200e9,
    },
  },
  {
    ticker: "SYN2",
    entity_class: "corporate",
    metrics: {
      pe_ttm: { value: 8.2, screen_eligible: false },
      roe_ttm: { value: 0.215, screen_eligible: false },
      ev_sales: { value: 1.1, screen_eligible: false },
    },
    reviewed_revenue: {
      ytd_growth: 2.5,
      ytd_gross_margin: 0.312,
      prior_ytd_gross_margin: 0.287,
    },
    reviewed_debt: {
      as_of: "2026-12-31",
      flow_months: 12,
      total_debt_vnd: 800e9,
      cash_vnd: 200e9,
      net_debt_to_equity: 0.35,
      operating_cash_flow_vnd: 420e9,
      pbt_vnd: 600e9,
    },
  },
  {
    ticker: "SYN3",
    entity_class: "corporate",
    metrics: {
      pe_ttm: { value: 19.5, screen_eligible: true },
      roe_ttm: { value: 0.12, screen_eligible: true },
      ev_sales: { value: 2.4, screen_eligible: true },
    },
    reviewed_revenue: {
      ytd_growth: -0.04,
      ytd_gross_margin: 0.18,
      prior_ytd_gross_margin: 0.195,
    },
    reviewed_debt: {
      as_of: "2026-06-30",
      flow_months: 6,
      total_debt_vnd: 2100e9,
      cash_vnd: 100e9,
      net_debt_to_equity: 1.25,
      operating_cash_flow_vnd: -120e9,
      pbt_vnd: 300e9,
    },
  },
];

const SYNTHETIC_LOCAL_INDEX = {
  contract_version: "private_local_valuation_index/v1",
  publication_surface: "LOCAL",
  session: SESSION,
  status: "AVAILABLE",
  rows: SYNTHETIC_LOCAL_ROWS,
};

function makeSyntheticCards() {
  return {
    SYN1: {
      ticker: "SYN1",
      as_of_session: SESSION,
      sector: "Hàng và Dịch vụ Công nghiệp Dài",
      research_action_posture: "INITIATE_ON_BREAKOUT",
      evidence_currency: "CURRENT_SESSION",
      research_stance: "INITIATE_RESEARCH_CANDIDATE",
      entry_state: "BREAKOUT_READY",
      fundamental: { state: "PROFITABLE", entity_type: "corporate" },
      valuation: { relative_research_state: "ATTRACTIVE_RELATIVE_RESEARCH" },
      why: { deterministic_reasons: ["BREAKOUT_CONFIRMED"] },
      counter_thesis: { key_counter_thesis: ["VALUATION_STRETCHED"] },
    },
    SYN2: {
      ticker: "SYN2",
      as_of_session: SESSION,
      sector: "Công nghệ thông tin",
      research_action_posture: "HOLD",
      position_context: { position_state: "UNKNOWN_POSITION_NOT_SUPPLIED" },
      evidence_currency: "LAST_TRADE_AS_OF:2026-12-20",
      research_stance: "ACCUMULATE_RESEARCH_CANDIDATE",
      entry_state: "BASE_BUILDING",
      fundamental: { state: "PROFITABLE", entity_type: "corporate" },
      valuation: { relative_research_state: "UNAVAILABLE" },
      why: { deterministic_reasons: [] },
      counter_thesis: { key_counter_thesis: [] },
    },
    SYN3: {
      ticker: "SYN3",
      as_of_session: SESSION,
      sector: "Vật liệu cơ bản",
      research_action_posture: "WAIT_FOR_CONFIRMATION",
      evidence_currency: "CURRENT_SESSION",
      research_stance: "AVOID_NEW_ENTRY",
      entry_state: "EARLY_REVERSAL_CANDIDATE",
      fundamental: { state: "PROFITABLE", entity_type: "corporate" },
      valuation: { relative_research_state: "EXPENSIVE_RELATIVE_RESEARCH" },
      why: { deterministic_reasons: [] },
      counter_thesis: { key_counter_thesis: [] },
    },
  };
}

function createMemoryStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(k); },
    dump() { return Object.fromEntries(map.entries()); },
  };
}

function createExploreBrowser({ surface, localIndex, storage, throwStorageGetter = false, initialScrollY = 0 }) {
  const requests = [];
  const consoleErrors = [];
  const scrollCalls = [];
  const nodes = {};

  const makeEl = (id) => {
    const listeners = {};
    const classes = new Set();
    const attrs = {};
    const el = {
      id,
      style: {},
      dataset: {},
      hidden: id === "analysis-local-controls",
      value: "",
      checked: false,
      innerHTML: "",
      textContent: "",
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        contains(c) { return classes.has(c); },
        toggle(c, force) {
          const on = force === undefined ? !classes.has(c) : Boolean(force);
          if (on) classes.add(c); else classes.delete(c);
          return on;
        },
      },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      dispatch(type, event) { (listeners[type] || []).forEach((fn) => fn(event || { target: el })); },
      setAttribute(name, value) { attrs[name] = String(value); },
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
      removeAttribute(name) { delete attrs[name]; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      focus() {},
      replaceChildren() {},
      appendChild() {},
    };
    return el;
  };
  const element = (id) => (nodes[id] ||= makeEl(id));
  const document = {
    readyState: "complete",
    body: element("body"),
    getElementById: element,
    createElement: () => makeEl("created"),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
  };
  document.body.dataset.page = "investment-workspace";

  const cards = makeSyntheticCards();
  const ctxObj = {
    document,
    URL,
    URLSearchParams,
    Blob,
    console: { log() {}, warn() {}, error: (...args) => consoleErrors.push(args.join(" ")) },
    BUILD_INFO: { publication_surface: surface, market_session: SESSION },
    location: new URL("https://example.invalid/investment-workspace.html?view=explore"),
    history: { replaceState() {} },
    addEventListener() {},
    requestAnimationFrame: (cb) => cb(),
    setTimeout,
    clearTimeout,
    scrollX: 0,
    scrollY: initialScrollY,
    scrollTo(x, y) {
      this.scrollX = x;
      this.scrollY = y;
      scrollCalls.push([x, y]);
    },
    async fetch(url) {
      requests.push(url);
      if (url === "data/workspace_index.json") {
        return {
          ok: true,
          json: async () => ({
            schema_version: "1.0.0",
            contract_version: "workspace_index/v1",
            as_of_session: SESSION,
            cards,
          }),
        };
      }
      if (url === "data/local_valuation_index.json" && localIndex) {
        return { ok: true, json: async () => localIndex };
      }
      return { ok: false, status: 404 };
    },
  };

  if (throwStorageGetter) {
    Object.defineProperty(ctxObj, "localStorage", {
      enumerable: true,
      get() { throw new Error("SecurityError: storage blocked"); },
    });
  } else if (storage !== undefined) {
    ctxObj.localStorage = storage;
  }

  const ctx = vm.createContext(ctxObj);
  ctx.window = ctx;
  ctx.VSWorkspaceReadModel = {
    async getTickerDetail(t) {
      return { status: "ok", card: { ...cards[t], valuation: { entity_class: "corporate", method_diagnostics: {} } } };
    },
  };
  for (const file of [
    "shell",
    "value-format",
    "product-scope-format",
    "session-coherence",
    "workspace-card-presentation",
    "valuation-coverage",
    "investigation-workbench",
    "q3-research",
    "investment-workspace",
  ]) {
    vm.runInContext(fs.readFileSync(path.join(root, "assets/js", `${file}.js`), "utf8"), ctx, { filename: `${file}.js` });
  }
  return { ctx, element, requests, consoleErrors, scrollCalls };
}

async function flush() {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
}

function countTags(html, tagName) {
  return (html.match(new RegExp(`<${tagName}\\b`, "g")) || []).length;
}

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

test("default view on LOCAL surface is 'Gọn' with labelled switch, 10 columns, single-line industry & decision with full title", async () => {
  const storage = createMemoryStorage();
  const { element, consoleErrors } = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    storage,
  });
  await flush();

  assert.equal(consoleErrors.length, 0);
  assert.equal(element("analysis-local-controls").hidden, false);

  // Labelled switch rendered above the table with Gọn active and Đầy đủ inactive.
  const controlsHtml = element("analysis-local-controls").innerHTML;
  assert.match(controlsHtml, /data-analysis-view-switch="true"/);
  assert.match(controlsHtml, /id="ws-local-view-label"[^>]*>Hiển thị</);
  assert.match(controlsHtml, /id="ws-analysis-view-compact"[^>]*>Gọn</);
  assert.match(controlsHtml, /id="ws-analysis-view-full"[^>]*>Đầy đủ</);
  assert.equal(element("ws-analysis-view-compact").getAttribute("aria-pressed"), "true");
  assert.equal(element("ws-analysis-view-full").getAttribute("aria-pressed"), "false");
  assert.equal(element("ws-analysis-view-compact").classList.contains("is-active"), true);
  assert.equal(element("ws-analysis-view-full").classList.contains("is-active"), false);

  // Table carries compact class and view attribute.
  assert.equal(element("analysis-table").classList.contains("is-compact"), true);
  assert.equal(element("analysis-table").dataset.analysisView, "compact");

  // Header has 10 columns: Mã + 8 numeric + Quyết định; 4 heavy text columns hidden.
  const headHtml = element("analysis-head-row").innerHTML;
  assert.equal(countTags(headHtml, "th"), 10);
  assert.match(headHtml, />Mã</);
  assert.match(headHtml, />Quyết định</);
  assert.doesNotMatch(headHtml, />Cơ bản<|>Định giá<|>Kỹ thuật<|>Bằng chứng</);

  // Each row has 10 cells, single-line industry under ticker with title, and single-line decision with full title.
  const rowsHtml = element("analysis-rows").innerHTML;
  const rows = rowsHtml.match(/<tr[\s\S]*?<\/tr>/g) || [];
  assert.equal(rows.length, 3);
  for (const row of rows) {
    assert.equal(countTags(row, "td"), 10);
    assert.match(row, /class="cockpit-note ws-ticker-sector" title="[^"]+"/);
    assert.match(row, /class="ws-compact-decision-cell" data-analysis-col="decision" title="[^"]+"/);
    assert.match(row, /ws-compact-decision-pill/);
  }

  // SYN1 decision title includes posture + evidence currency + secondary screen text.
  const syn1Row = rows[0];
  assert.match(syn1Row, /title="Hàng và Dịch vụ Công nghiệp Dài"/);
  assert.match(syn1Row, /ws-compact-decision-cell[^>]*title="Mở vị thế khi bứt phá · Bằng chứng phiên hiện tại · Sàng lọc nghiên cứu \(phụ\):/);
  // SYN2 decision title carries full conditional posture text.
  const syn2Row = rows[1];
  assert.match(syn2Row, /ws-compact-decision-cell[^>]*title="Nắm giữ — nếu đang nắm giữ/);
});

test("all small notes ('Tham khảo', '+2,5 điểm %', '12 tháng', percentage next to 'Dư tiền') stay visible in 'Gọn'", async () => {
  const storage = createMemoryStorage();
  const { element } = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    storage,
  });
  await flush();

  const rowsHtml = element("analysis-rows").innerHTML;
  assert.match(rowsHtml, /Tham khảo/);
  assert.match(rowsHtml, /\+2,5 điểm %/);
  assert.match(rowsHtml, /12 tháng/);
  assert.match(rowsHtml, /Dư tiền<\/span><div class="cockpit-note">-18,4%<\/div>/);

  // Also verify via pure analysisRowHtml in compact mode directly.
  const cards = makeSyntheticCards();
  const row1 = ws.analysisRowHtml(ws.analysisRecord(cards.SYN1), {
    localActive: true,
    localRow: SYNTHETIC_LOCAL_ROWS[0],
    viewMode: "compact",
  });
  const row2 = ws.analysisRowHtml(ws.analysisRecord(cards.SYN2), {
    localActive: true,
    localRow: SYNTHETIC_LOCAL_ROWS[1],
    viewMode: "compact",
  });
  assert.match(row1, /\+2,5 điểm %/);
  assert.match(row1, /Dư tiền<\/span><div class="cockpit-note">-18,4%<\/div>/);
  assert.match(row2, /Tham khảo/);
  assert.match(row2, /12 tháng/);
});

test("switching between 'Gọn' and 'Đầy đủ' updates columns without losing filters, sorting, or page scroll position", async () => {
  const storage = createMemoryStorage();
  const { ctx, element, consoleErrors } = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    storage,
    initialScrollY: 420,
  });
  await flush();

  // Apply filter (positive OCF -> SYN1, SYN2) and sort by net_debt_to_equity desc -> SYN2, SYN1.
  element("ws-local-positive-ocf").checked = true;
  element("ws-local-positive-ocf").dispatch("change");
  element("analysis-head-row").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-sort]" ? { dataset: { localSort: "net_debt_to_equity" } } : null) },
  });
  element("analysis-head-row").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-sort]" ? { dataset: { localSort: "net_debt_to_equity" } } : null) },
  });
  assert.equal(element("ws-local-screen-count").textContent, "2 công ty phù hợp");
  assert.equal(element("analysis-row-count").textContent, "2 / 3");
  const tickersBefore = [...element("analysis-rows").innerHTML.matchAll(/data-ticker="(SYN\d)"/g)].map((m) => m[1]);
  assert.deepEqual(tickersBefore, ["SYN2", "SYN1"]);

  // Switch to "Đầy đủ".
  ctx.scrollY = 420;
  element("ws-analysis-view-full").dispatch("click");

  assert.equal(element("analysis-table").classList.contains("is-compact"), false);
  assert.equal(element("analysis-table").dataset.analysisView, "full");
  assert.equal(element("ws-analysis-view-full").getAttribute("aria-pressed"), "true");
  assert.equal(element("ws-analysis-view-compact").getAttribute("aria-pressed"), "false");

  // Full view has 14 columns and all 5 text columns reachable.
  const fullHead = element("analysis-head-row").innerHTML;
  assert.equal(countTags(fullHead, "th"), 14);
  assert.match(fullHead, />Cơ bản</);
  assert.match(fullHead, />Định giá</);
  assert.match(fullHead, />Kỹ thuật</);
  assert.match(fullHead, />Bằng chứng</);
  assert.match(fullHead, /aria-sort="descending" data-local-col-head="net_debt_to_equity"/);

  const fullRows = element("analysis-rows").innerHTML.match(/<tr[\s\S]*?<\/tr>/g) || [];
  assert.equal(fullRows.length, 2);
  for (const row of fullRows) assert.equal(countTags(row, "td"), 14);

  // Filter, sort order, counter, and scroll position preserved.
  const tickersAfterFull = [...element("analysis-rows").innerHTML.matchAll(/data-ticker="(SYN\d)"/g)].map((m) => m[1]);
  assert.deepEqual(tickersAfterFull, ["SYN2", "SYN1"]);
  assert.equal(element("ws-local-screen-count").textContent, "2 công ty phù hợp");
  assert.equal(element("analysis-row-count").textContent, "2 / 3");
  assert.equal(ctx.scrollY, 420);

  // Keyboard ArrowLeft on "Đầy đủ" button switches back to "Gọn" without losing filter/sort.
  element("ws-analysis-view-full").dispatch("keydown", { key: "ArrowLeft", preventDefault() {} });
  assert.equal(element("analysis-table").dataset.analysisView, "compact");
  assert.equal(countTags(element("analysis-head-row").innerHTML, "th"), 10);
  const tickersAfterBack = [...element("analysis-rows").innerHTML.matchAll(/data-ticker="(SYN\d)"/g)].map((m) => m[1]);
  assert.deepEqual(tickersAfterBack, ["SYN2", "SYN1"]);
  assert.equal(element("ws-local-screen-count").textContent, "2 công ty phù hợp");

  // Selecting a ticker row opens detail and wires dossier link in both views.
  element("analysis-rows").dispatch("click", {
    target: { closest: (sel) => (sel === "tr[data-ticker]" ? { dataset: { ticker: "SYN1" } } : null) },
  });
  assert.equal(element("decision-drawer-ticker").textContent, "SYN1");
  assert.match(element("drawer-dossier-link").href, /view=dossier&ticker=SYN1/);

  // Reset restores all 3 rows & counter while keeping current view mode.
  element("ws-local-screen-reset").dispatch("click");
  assert.equal(element("ws-local-screen-count").textContent, "3 công ty phù hợp");
  assert.equal(element("analysis-row-count").textContent, "3 / 3");
  assert.equal(element("analysis-table").dataset.analysisView, "compact");
  assert.equal(consoleErrors.length, 0);
});

test("remembered choice persists in localStorage and is restored on next load", async () => {
  const storage = createMemoryStorage();

  // First visit: switch to "Đầy đủ" -> persisted.
  const first = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    storage,
  });
  await flush();
  assert.equal(first.element("analysis-table").dataset.analysisView, "compact");
  first.element("ws-analysis-view-full").dispatch("click");
  assert.equal(storage.getItem(ws.LOCAL_ANALYSIS_VIEW_STORAGE_KEY), "full");

  // Second visit: starts directly in "Đầy đủ" with 14 columns.
  const second = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    storage,
  });
  await flush();
  assert.equal(second.element("analysis-table").dataset.analysisView, "full");
  assert.equal(second.element("analysis-table").classList.contains("is-compact"), false);
  assert.equal(second.element("ws-analysis-view-full").getAttribute("aria-pressed"), "true");
  assert.equal(second.element("ws-analysis-view-compact").getAttribute("aria-pressed"), "false");
  assert.equal(countTags(second.element("analysis-head-row").innerHTML, "th"), 14);

  // Switch back to "Gọn" -> persisted and restored on third visit.
  second.element("ws-analysis-view-compact").dispatch("click");
  assert.equal(storage.getItem(ws.LOCAL_ANALYSIS_VIEW_STORAGE_KEY), "compact");

  const third = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    storage,
  });
  await flush();
  assert.equal(third.element("analysis-table").dataset.analysisView, "compact");
  assert.equal(countTags(third.element("analysis-head-row").innerHTML, "th"), 10);

  // Corrupt storage value falls back cleanly to "compact".
  const corrupt = createMemoryStorage({ [ws.LOCAL_ANALYSIS_VIEW_STORAGE_KEY]: "unexpected-mode" });
  assert.equal(ws.readLocalAnalysisView(corrupt), "compact");
});

test("blocked localStorage (throwing methods or throwing getter) never breaks page load or view switching", async () => {
  const throwingStore = {
    getItem() { throw new Error("SecurityError: getItem blocked"); },
    setItem() { throw new Error("QuotaExceededError: setItem blocked"); },
  };
  assert.equal(ws.readLocalAnalysisView(throwingStore), "compact");
  assert.equal(ws.writeLocalAnalysisView("full", throwingStore), false);

  // Case 1: localStorage methods throw.
  const b1 = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    storage: throwingStore,
  });
  await flush();
  assert.equal(b1.consoleErrors.length, 0);
  assert.equal(b1.element("analysis-table").dataset.analysisView, "compact");
  b1.element("ws-analysis-view-full").dispatch("click");
  assert.equal(b1.element("analysis-table").dataset.analysisView, "full");
  assert.equal(countTags(b1.element("analysis-head-row").innerHTML, "th"), 14);
  b1.element("ws-analysis-view-compact").dispatch("click");
  assert.equal(b1.element("analysis-table").dataset.analysisView, "compact");
  assert.equal(b1.consoleErrors.length, 0);

  // Case 2: accessing window.localStorage getter itself throws SecurityError.
  const b2 = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    throwStorageGetter: true,
  });
  await flush();
  assert.equal(b2.consoleErrors.length, 0);
  assert.equal(b2.element("analysis-table").dataset.analysisView, "compact");
  b2.element("ws-analysis-view-full").dispatch("click");
  assert.equal(b2.element("analysis-table").dataset.analysisView, "full");
  assert.equal(b2.consoleErrors.length, 0);
});

test("PUBLIC table stays completely unchanged: no switch, no compact class, 6 original columns", async () => {
  const storage = createMemoryStorage({ [ws.LOCAL_ANALYSIS_VIEW_STORAGE_KEY]: "compact" });
  const pub = createExploreBrowser({
    surface: "PUBLIC",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    storage,
  });
  await flush();

  assert.equal(pub.requests.includes("data/local_valuation_index.json"), false);
  assert.equal(pub.element("analysis-local-controls").hidden, true);
  assert.equal(pub.element("analysis-local-controls").innerHTML, "");
  assert.equal(pub.element("analysis-table").classList.contains("is-compact"), false);
  assert.equal(pub.element("analysis-table").dataset.analysisView, undefined);
  assert.equal(pub.element("analysis-head-row").innerHTML, "");

  const rows = pub.element("analysis-rows").innerHTML.match(/<tr[\s\S]*?<\/tr>/g) || [];
  assert.equal(rows.length, 3);
  for (const row of rows) {
    assert.equal(countTags(row, "td"), 6);
    assert.doesNotMatch(row, /data-local-col=|ws-compact-decision-pill|ws-ticker-sector/);
  }
  assert.equal(pub.consoleErrors.length, 0);

  // LOCAL surface without valid private index also keeps public 6-column table unchanged.
  const noIdx = createExploreBrowser({
    surface: "LOCAL",
    localIndex: null,
    storage,
  });
  await flush();
  assert.equal(noIdx.element("analysis-local-controls").hidden, true);
  assert.equal(noIdx.element("analysis-table").classList.contains("is-compact"), false);
  assert.equal(noIdx.element("analysis-table").dataset.analysisView, undefined);
  assert.equal(noIdx.consoleErrors.length, 0);
});

test("colspan of the empty row matches visible column count in both views (10 in 'Gọn', 14 in 'Đầy đủ')", async () => {
  assert.equal(ws.analysisColumnCount(false), 6);
  assert.equal(ws.analysisColumnCount(true, "compact"), 10);
  assert.equal(ws.analysisColumnCount(true, "full"), 14);
  assert.match(ws.analysisEmptyRowHtml(true, "compact"), /colspan="10"/);
  assert.match(ws.analysisEmptyRowHtml(true, "full"), /colspan="14"/);

  const storage = createMemoryStorage();
  const { element, consoleErrors } = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
    storage,
  });
  await flush();

  // Filter to 0 matches (max P/E = 1).
  element("ws-local-max-pe").value = "1";
  element("ws-local-max-pe").dispatch("input");
  assert.equal(element("ws-local-screen-count").textContent, "0 công ty phù hợp");
  assert.equal(element("analysis-row-count").textContent, "0 / 3");
  assert.match(element("analysis-rows").innerHTML, /colspan="10"/);

  // Switch to "Đầy đủ" while empty -> colspan updates to 14, counter stays 0.
  element("ws-analysis-view-full").dispatch("click");
  assert.equal(element("ws-local-screen-count").textContent, "0 công ty phù hợp");
  assert.match(element("analysis-rows").innerHTML, /colspan="14"/);

  // Switch back to "Gọn" -> colspan updates back to 10.
  element("ws-analysis-view-compact").dispatch("click");
  assert.match(element("analysis-rows").innerHTML, /colspan="10"/);

  // Reset restores all rows and counter.
  element("ws-local-screen-reset").dispatch("click");
  assert.equal(element("ws-local-screen-count").textContent, "3 công ty phù hợp");
  assert.equal(element("analysis-row-count").textContent, "3 / 3");
  assert.equal(consoleErrors.length, 0);
});

test("compact mode CSS enforces sticky header/ticker, single-line ellipsis, mobile 40px touch targets, and no XSS/forbidden words", () => {
  const css = fs.readFileSync(path.join(root, "assets/css/investment-workspace.css"), "utf8");

  // Sticky header and sticky ticker column.
  assert.match(css, /#analysis-table thead th\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0/);
  assert.match(css, /#analysis-table thead th\.sticky-col\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*left:\s*0/);
  assert.match(css, /#analysis-table tbody td\.sticky-col\s*\{[^}]*position:\s*sticky;[^}]*left:\s*0/);

  // Single-line truncation for industry under ticker and compact decision pill.
  assert.match(css, /#analysis-table\.is-compact \.ws-ticker-sector\s*\{[^}]*white-space:\s*nowrap;[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis/);
  assert.match(css, /#analysis-table\.is-compact \.ws-compact-decision-pill\s*\{[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap/);

  // Mobile touch targets >= 40px and contained horizontal table scroll.
  assert.match(css, /#ws-view-explore \.ws-list-scroll\s*\{[^}]*max-width:\s*100%;[^}]*overflow:\s*auto/);
  assert.match(css, /@media \(max-width:\s*768px\)[\s\S]*\.ws-local-view-btn\s*\{[^}]*min-height:\s*40px/);
  assert.match(css, /@media \(max-width:\s*768px\)[\s\S]*#analysis-table \.ws-sort-btn\s*\{[^}]*min-height:\s*40px/);
  assert.match(css, /@media \(max-width:\s*768px\)[\s\S]*#analysis-table \.ws-ticker-link\s*\{[^}]*min-height:\s*40px/);

  // Neutral Vietnamese wording on controls.
  const controlsText = stripTags(ws.analysisLocalControlsHtml(5, "compact"));
  assert.match(controlsText, /Hiển thị/);
  assert.match(controlsText, /Gọn/);
  assert.match(controlsText, /Đầy đủ/);
  assert.doesNotMatch(controlsText, /\b(mua|bán|xếp hạng|chấm điểm|điểm số|tốt nhất|kém nhất|score|rank|buy|sell|best|worst)\b/i);

  // Hostile strings in compact row are escaped cleanly.
  const hostile = ws.analysisRecord({
    ticker: '"><script>',
    sector: '<img src=x onerror=alert(1)>',
    research_action_posture: '"><svg onload=alert(1)>',
  });
  const html = ws.analysisRowHtml(hostile, { localActive: true, localRow: null, viewMode: "compact" });
  assert.doesNotMatch(html, /<script|<img|<svg/i);
});
