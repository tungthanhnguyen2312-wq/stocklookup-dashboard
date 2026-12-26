"use strict";
// Private LOCAL industry label under ticker, "Ngành" filter + URL sync,
// foldable "Các ngành đang ở mức nào" median table, and <480px "So với cùng ngành" layout.
// Uses ONLY invented synthetic tickers and numbers — never real tickers or real private data.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const ws = require(path.join(root, "assets/js/investment-workspace.js"));
const wb = require(path.join(root, "assets/js/investigation-workbench.js"));
const vc = require(path.join(root, "assets/js/valuation-coverage.js"));

const SESSION = "2026-12-26";

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
}

function makeMetric(value, { eligible = true, reasons = [], period = "2026-Q3" } = {}) {
  return { value, screen_eligible: eligible, screen_ineligible_reasons: reasons, period_end: period };
}

function makeCard(ticker, { sector = "Doanh nghiệp", entityClass = "corporate", fundamentalState = "PROFITABLE" } = {}) {
  return {
    ticker,
    as_of_session: SESSION,
    sector,
    research_action_posture: "WAIT_FOR_CONFIRMATION",
    evidence_currency: "CURRENT_SESSION",
    research_stance: "WAIT_FOR_CONFIRMATION",
    entry_state: "BASE_BUILDING",
    fundamental: { state: fundamentalState, entity_type: entityClass },
    valuation: { entity_class: entityClass, relative_research_state: "UNAVAILABLE", method_diagnostics: {} },
  };
}

function makeRow(ticker, {
  industry,
  entityClass = "corporate",
  marketCap = 1000e9,
  pe = makeMetric(12.0),
  pb = makeMetric(1.5),
  roe = makeMetric(0.15),
  evSales = makeMetric(1.4),
  ytdGrowth = 0.12,
  ytdGrossMargin = 0.22,
  netDebtToEquity = 0.25,
  ocfVnd = 200e9,
  pbtVnd = 300e9,
} = {}) {
  const row = {
    ticker,
    entity_class: entityClass,
    market_cap_vnd: marketCap,
    metrics: {},
  };
  if (industry !== undefined) row.industry = industry;
  if (pe) row.metrics.pe_ttm = pe;
  if (pb) row.metrics.pb = pb;
  if (roe) row.metrics.roe_ttm = roe;
  if (evSales) row.metrics.ev_sales = evSales;
  const rev = {};
  if (ytdGrowth !== null && ytdGrowth !== undefined) rev.ytd_growth = ytdGrowth;
  if (ytdGrossMargin !== null && ytdGrossMargin !== undefined) rev.ytd_gross_margin = ytdGrossMargin;
  if (Object.keys(rev).length) row.reviewed_revenue = rev;
  const debt = {};
  if (netDebtToEquity !== null && netDebtToEquity !== undefined) debt.net_debt_to_equity = netDebtToEquity;
  if (ocfVnd !== null && ocfVnd !== undefined) debt.operating_cash_flow_vnd = ocfVnd;
  if (pbtVnd !== null && pbtVnd !== undefined) debt.pbt_vnd = pbtVnd;
  if (Object.keys(debt).length) row.reviewed_debt = debt;
  return row;
}

// Synthetic dataset with:
// - "Dầu khí" (6 ordinary): all 5 metrics >= 5 usable values; tests harmless reasons, negative P/E exclusion, one-off exclusion.
// - 'Điện & "Năng lượng"' (5 ordinary): tests Vietnamese collation (Dầu khí < Điện), hostile &/" escaping, cash-rich median net debt, and <5 usable values on P/B & net debt -> "—".
// - "Bảo hiểm" (4 ordinary + 2 bank): only 4 ordinary -> excluded from foldable table, still appears in "Ngành" dropdown with (6).
// - "Ngân hàng" (5 bank): 0 ordinary -> excluded from foldable table, still appears in "Ngành" dropdown with (5).
// - "Đồ uống" (1 ordinary with NO row.industry, card sector = "Doanh nghiệp"): falls back to card sector in table, no industry in dropdown.
function buildSyntheticUniverse() {
  const IND_OIL = "Dầu khí";
  const IND_POWER = 'Điện & "Năng lượng"';
  const IND_INS = "Bảo hiểm";
  const IND_BANK = "Ngân hàng";

  const cards = {};
  const rows = [];

  // 6 ordinary companies in "Dầu khí"
  // Usable P/E: OIL1(10, eligible), OIL2(12, bridge-only harmless), OIL3(14, last-trade harmless),
  //             OIL4(16, both harmless), OIL5(20, eligible), OIL6(999, one-off -> EXCLUDED)
  //             -> 5 usable values [10, 12, 14, 16, 20] -> median 14.0
  // Usable P/B: 1.0, 1.2, 1.4, 1.8, 2.2, 3.0 -> 6 values -> median 1.60
  // Usable ROE: 0.10, 0.12, 0.14, 0.18, 0.22, (OIL6 ineligible empty reasons -> EXCLUDED) -> 5 values -> median 0.14 (14,0%)
  // 9M growth:  -0.05, 0.05, 0.10, 0.20, 0.30, null -> 5 values -> median 0.10 (+10,0%)
  // Net debt:   0.10, 0.20, 0.30, 0.40, 0.50, null -> 5 values -> median 0.30 (30,0%)
  const oilSpecs = [
    { t: "OIL1", pe: makeMetric(10), pb: makeMetric(1.0), roe: makeMetric(0.10), g: -0.05, nd: 0.10, fund: "PROFITABLE" },
    { t: "OIL2", pe: makeMetric(12, { eligible: false, reasons: ["EARNINGS_QUALITY:REVIEWED_TTM_BRIDGE_ONLY"] }), pb: makeMetric(1.2), roe: makeMetric(0.12), g: 0.05, nd: 0.20, fund: "PROFITABLE" },
    { t: "OIL3", pe: makeMetric(14, { eligible: false, reasons: ["WARNING:PRICE_LAST_TRADE_NOT_SESSION"] }), pb: makeMetric(1.4), roe: makeMetric(0.14), g: 0.10, nd: 0.30, fund: "LOSS_MAKING" },
    { t: "OIL4", pe: makeMetric(16, { eligible: false, reasons: ["EARNINGS_QUALITY:REVIEWED_TTM_BRIDGE_ONLY", "WARNING:PRICE_LAST_TRADE_NOT_SESSION"] }), pb: makeMetric(1.8), roe: makeMetric(0.18), g: 0.20, nd: 0.40, fund: "PROFITABLE" },
    { t: "OIL5", pe: makeMetric(20), pb: makeMetric(2.2), roe: makeMetric(0.22), g: 0.30, nd: 0.50, fund: "PROFITABLE" },
    { t: "OIL6", pe: makeMetric(999, { eligible: false, reasons: ["EARNINGS_QUALITY:REVIEWED_ONE_OFF_ITEMS"] }), pb: makeMetric(3.0), roe: makeMetric(0.95, { eligible: false, reasons: [] }), g: null, nd: null, fund: "PROFITABLE" },
  ];
  for (const s of oilSpecs) {
    cards[s.t] = makeCard(s.t, { sector: "Doanh nghiệp", fundamentalState: s.fund });
    rows.push(makeRow(s.t, {
      industry: IND_OIL,
      pe: s.pe,
      pb: s.pb,
      roe: s.roe,
      ytdGrowth: s.g,
      netDebtToEquity: s.nd,
    }));
  }

  // 5 ordinary companies in 'Điện & "Năng lượng"'
  // P/E: PWR1(-5 -> excluded!), PWR2(8), PWR3(9), PWR4(11), PWR5(15) -> only 4 usable -> median null ("—")!
  // P/B: 0.8, 1.0, 1.2, 1.4, null -> only 4 usable -> median null ("—")!
  // ROE: 0.11, 0.13, 0.15, 0.17, 0.19 -> 5 usable -> median 0.15 (15,0%)
  // 9M growth: 0.02, 0.04, 0.08, 0.16, 2.50 -> 5 values -> median 0.08 (+8,0%)
  // Net debt: -0.30, -0.20, -0.15, -0.10, -0.05 -> 5 values -> median -0.15 ("Dư tiền" / "-15,0%")
  const pwrSpecs = [
    { t: "PWR1", pe: makeMetric(-5), pb: makeMetric(0.8), roe: makeMetric(0.11), g: 0.02, nd: -0.30 },
    { t: "PWR2", pe: makeMetric(8), pb: makeMetric(1.0), roe: makeMetric(0.13), g: 0.04, nd: -0.20 },
    { t: "PWR3", pe: makeMetric(9), pb: makeMetric(1.2), roe: makeMetric(0.15), g: 0.08, nd: -0.15 },
    { t: "PWR4", pe: makeMetric(11), pb: makeMetric(1.4), roe: makeMetric(0.17), g: 0.16, nd: -0.10 },
    { t: "PWR5", pe: makeMetric(15), pb: makeMetric(null), roe: makeMetric(0.19), g: 2.50, nd: -0.05 },
  ];
  for (const s of pwrSpecs) {
    cards[s.t] = makeCard(s.t, { sector: "Doanh nghiệp" });
    rows.push(makeRow(s.t, {
      industry: IND_POWER,
      pe: s.pe,
      pb: s.pb,
      roe: s.roe,
      ytdGrowth: s.g,
      netDebtToEquity: s.nd,
    }));
  }

  // "Bảo hiểm": 4 ordinary + 2 bank = 6 total, but only 4 ordinary -> excluded from foldable table!
  for (let i = 1; i <= 4; i++) {
    const t = `INS${i}`;
    cards[t] = makeCard(t, { sector: "Doanh nghiệp", entityClass: "corporate" });
    rows.push(makeRow(t, { industry: IND_INS, entityClass: "corporate", pe: makeMetric(10 + i) }));
  }
  for (let i = 5; i <= 6; i++) {
    const t = `INS${i}`;
    cards[t] = makeCard(t, { sector: "Doanh nghiệp", entityClass: "bank" });
    rows.push(makeRow(t, { industry: IND_INS, entityClass: "bank", pe: makeMetric(10 + i), netDebtToEquity: null, ocfVnd: null, pbtVnd: null }));
  }

  // "Ngân hàng": 5 banks (0 ordinary) -> excluded from foldable table, included in "Ngành" select.
  for (let i = 1; i <= 5; i++) {
    const t = `BNK${i}`;
    cards[t] = makeCard(t, { sector: "Doanh nghiệp", entityClass: "bank" });
    rows.push(makeRow(t, { industry: IND_BANK, entityClass: "bank", pe: makeMetric(7 + i), netDebtToEquity: null, ocfVnd: null, pbtVnd: null }));
  }

  // Company with NO index industry -> falls back to card sector ("Vật liệu mẫu") under ticker.
  cards.RAW1 = makeCard("RAW1", { sector: "Vật liệu mẫu", entityClass: "corporate" });
  rows.push(makeRow("RAW1", { industry: undefined, entityClass: "corporate", pe: makeMetric(13.5) }));

  // Company with NO index industry and generic card sector ("Doanh nghiệp") -> shows "Doanh nghiệp" under ticker, no industry group.
  cards.GEN1 = makeCard("GEN1", { sector: "Doanh nghiệp", entityClass: "corporate" });
  rows.push(makeRow("GEN1", { industry: undefined, entityClass: "corporate", pe: makeMetric(11.0) }));

  const localIndex = {
    contract_version: "private_local_valuation_index/v1",
    publication_surface: "LOCAL",
    session: SESSION,
    status: "AVAILABLE",
    rows,
  };
  return { cards, rows, localIndex, IND_OIL, IND_POWER, IND_INS, IND_BANK };
}

function createExploreBrowser({ surface = "LOCAL", url = "https://example.invalid/investment-workspace.html?view=explore", cards, localIndex }) {
  const requests = [];
  const consoleErrors = [];
  const scrollIntoViewCalls = [];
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
      open: false,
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
      scrollIntoView(opts) { scrollIntoViewCalls.push({ id, opts }); },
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

  let currentUrl = url;
  const locationObj = {
    get href() { return currentUrl; },
    get search() { return new URL(currentUrl).search; },
    get pathname() { return new URL(currentUrl).pathname; },
    get hash() { return new URL(currentUrl).hash; },
    get protocol() { return new URL(currentUrl).protocol; },
  };

  const ctx = vm.createContext({
    document,
    URL,
    URLSearchParams,
    Blob,
    console: { log() {}, warn() {}, error: (...args) => consoleErrors.push(args.join(" ")) },
    BUILD_INFO: { publication_surface: surface, market_session: SESSION },
    location: locationObj,
    history: {
      state: null,
      replaceState(_state, _title, nextUrl) {
        if (nextUrl) currentUrl = new URL(nextUrl, currentUrl).toString();
      },
    },
    addEventListener() {},
    requestAnimationFrame: (cb) => cb(),
    setTimeout,
    clearTimeout,
    async fetch(u) {
      requests.push(u);
      if (u === "data/workspace_index.json") {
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
      if (u === "data/local_valuation_index.json" && localIndex) {
        return { ok: true, json: async () => localIndex };
      }
      return { ok: false, status: 404 };
    },
  });
  ctx.window = ctx;
  ctx.VSWorkspaceReadModel = {
    async getTickerDetail(t) { return { status: "ok", card: cards[t] }; },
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

  return {
    ctx,
    element,
    requests,
    consoleErrors,
    scrollIntoViewCalls,
    getUrl: () => currentUrl,
  };
}

async function flush() {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
}

// ---------------------------------------------------------------------------
// 1. Screening table #analysis-table shows index industry under ticker
// ---------------------------------------------------------------------------
test("Step 1: #analysis-table shows index industry when present, falls back to card sector, escapes strings, keeps search/sort unchanged", () => {
  const recGeneric = ws.analysisRecord(makeCard("PWR1", { sector: "Doanh nghiệp" }));
  const recNamed = ws.analysisRecord(makeCard("RAW1", { sector: "Vật liệu mẫu" }));
  const rowWithHostileInd = makeRow("PWR1", { industry: 'Điện & "Năng lượng" <script>' });
  const rowWithoutInd = makeRow("RAW1", { industry: undefined });

  // Compact view: shows escaped index industry + title when present.
  const compactWith = ws.analysisRowHtml(recGeneric, { localActive: true, localRow: rowWithHostileInd, viewMode: "compact" });
  assert.doesNotMatch(compactWith, /<script>/);
  assert.match(compactWith, /title="Điện &amp; &quot;Năng lượng&quot; &lt;script&gt;"/);
  assert.match(compactWith, /data-local-industry="Điện &amp; &quot;Năng lượng&quot; &lt;script&gt;">Điện &amp; &quot;Năng lượng&quot; &lt;script&gt;<\/span>/);

  // Full view: shows escaped index industry when present.
  const fullWith = ws.analysisRowHtml(recGeneric, { localActive: true, localRow: rowWithHostileInd, viewMode: "full" });
  assert.doesNotMatch(fullWith, /<script>/);
  assert.match(fullWith, /data-local-industry="Điện &amp; &quot;Năng lượng&quot; &lt;script&gt;"/);

  // Fallback when row has no industry (both views): shows card sector as today.
  const compactFallback = ws.analysisRowHtml(recNamed, { localActive: true, localRow: rowWithoutInd, viewMode: "compact" });
  assert.match(compactFallback, /title="Vật liệu mẫu"/);
  assert.match(compactFallback, /data-sector="Vật liệu mẫu">Vật liệu mẫu<\/span>/);
  assert.doesNotMatch(compactFallback, /data-local-industry=/);

  const fullFallback = ws.analysisRowHtml(recNamed, { localActive: true, localRow: null, viewMode: "full" });
  assert.match(fullFallback, /data-sector="Vật liệu mẫu">Vật liệu mẫu<\/span>/);

  // PUBLIC / !localActive ignores localRow completely.
  const pubRow = ws.analysisRowHtml(recGeneric, { localActive: false, localRow: rowWithHostileInd, viewMode: "compact" });
  assert.doesNotMatch(pubRow, /data-local-industry=|Điện/);
  assert.match(pubRow, /data-sector="Doanh nghiệp"/);

  // Search still matches ticker/card.sector unchanged.
  assert.equal(ws.matchesSearch("RAW1", makeCard("RAW1", { sector: "Vật liệu mẫu" }), "vật liệu"), true);
  assert.equal(ws.matchesSearch("PWR1", makeCard("PWR1", { sector: "Doanh nghiệp" }), "PWR1"), true);
});

// ---------------------------------------------------------------------------
// 2. "Ngành" filter: Vietnamese sort, counts, combination, URL sync, reload, unknown, reset
// ---------------------------------------------------------------------------
test("Step 2: 'Ngành' select lists industries in Vietnamese alphabetical order with counts, escapes strings, and filters cleanly", () => {
  const { cards, localIndex, IND_OIL, IND_POWER, IND_INS, IND_BANK } = buildSyntheticUniverse();
  const validated = vc.validateLocalIndex(localIndex, SESSION);
  assert.equal(validated.ok, true);

  const industries = ws.collectLocalIndustries(Object.values(cards), validated.rowsByTicker);
  // Vietnamese alphabetical order: Bảo hiểm < Dầu khí < Điện & "Năng lượng" < Ngân hàng < Vật liệu mẫu
  assert.deepEqual(
    industries.map((x) => `${x.label} (${x.count})`),
    [
      `${IND_INS} (6)`,
      `${IND_OIL} (6)`,
      `${IND_POWER} (5)`,
      `${IND_BANK} (5)`,
      "Vật liệu mẫu (1)",
    ]
  );

  // Controls HTML puts "Ngành" at top of filters with "Tất cả ngành" first and escapes & and quotes.
  const html = ws.analysisLocalControlsHtml(24, "compact", { industries, selectedIndustry: IND_POWER });
  const indPos = html.indexOf('data-local-filter-group="industry"');
  const valPos = html.indexOf('data-local-filter-group="valuation"');
  assert.ok(indPos > 0 && indPos < valPos, "Ngành filter must sit at the top of the private filters");
  assert.match(html, /<option value="">Tất cả ngành<\/option>/);
  assert.match(html, /<option value="Điện &amp; &quot;Năng lượng&quot;" selected>Điện &amp; &quot;Năng lượng&quot; \(5\)<\/option>/);

  // Unknown industry resolves to "" (ignored); case-insensitive match resolves to canonical label.
  assert.equal(ws.resolveIndustryFromQuery("Ngành Không Tồn Tại", industries), "");
  assert.equal(ws.resolveIndustryFromQuery("dầu khí", industries), IND_OIL);
  assert.equal(ws.resolveIndustryFromQuery(IND_POWER, industries), IND_POWER);

  // Combining industry filter with other filters (maxPe).
  const recs = ws.analysisRows({ cards });
  const oilAll = ws.filterAndSortAnalysisRows(recs, validated, { filters: { industry: IND_OIL } }, { publicationSurface: "LOCAL" });
  assert.deepEqual(oilAll.map((r) => r.ticker), ["OIL1", "OIL2", "OIL3", "OIL4", "OIL5", "OIL6"]);
  const oilLowPe = ws.filterAndSortAnalysisRows(recs, validated, { filters: { industry: IND_OIL, maxPe: "15" } }, { publicationSurface: "LOCAL" });
  // Only OIL1 (pe 10, screen_eligible: true) passes strict maxPe <= 15 (OIL2/OIL3 are reference-only).
  assert.deepEqual(oilLowPe.map((r) => r.ticker), ["OIL1"]);
});

test("Step 2 end-to-end: URL keeps industry= with other params, reload restores it, unknown is ignored, reset clears it", async () => {
  const { cards, localIndex, IND_OIL, IND_POWER } = buildSyntheticUniverse();

  // Case A: Open with industry= containing & and quotes PLUS filter=profitable & ticker=OIL1 & hash
  const startUrl = `https://example.invalid/investment-workspace.html?view=explore&filter=profitable&ticker=OIL1&industry=${encodeURIComponent(IND_POWER)}#sec`;
  const b1 = createExploreBrowser({ surface: "LOCAL", url: startUrl, cards, localIndex });
  await flush();

  assert.equal(b1.consoleErrors.length, 0);
  assert.equal(b1.element("ws-local-industry").value, IND_POWER);
  assert.equal(b1.element("ws-local-screen-count").textContent, "5 công ty phù hợp");
  assert.equal(b1.element("analysis-row-count").textContent, "5 / 24");
  const pwrTickers = [...b1.element("analysis-rows").innerHTML.matchAll(/data-ticker="([A-Z0-9]+)"/g)].map((m) => m[1]);
  assert.deepEqual(pwrTickers, ["PWR1", "PWR2", "PWR3", "PWR4", "PWR5"]);

  // Change select to "Dầu khí" -> combines with active shared filter=profitable (OIL3 is LOSS_MAKING so 5 of 6 pass).
  b1.element("ws-local-industry").value = IND_OIL;
  b1.element("ws-local-industry").dispatch("change");
  assert.equal(b1.element("ws-local-screen-count").textContent, "5 công ty phù hợp");
  const oilTickers = [...b1.element("analysis-rows").innerHTML.matchAll(/data-ticker="([A-Z0-9]+)"/g)].map((m) => m[1]);
  assert.deepEqual(oilTickers, ["OIL1", "OIL2", "OIL4", "OIL5", "OIL6"]);

  // URL keeps industry=Dầu khí AND keeps view, filter, ticker, hash!
  const urlAfterSelect = new URL(b1.getUrl());
  assert.equal(urlAfterSelect.searchParams.get("industry"), IND_OIL);
  assert.equal(urlAfterSelect.searchParams.get("view"), "explore");
  assert.equal(urlAfterSelect.searchParams.get("filter"), "profitable");
  assert.equal(urlAfterSelect.searchParams.get("ticker"), "OIL1");
  assert.equal(urlAfterSelect.hash, "#sec");

  // Reloading that exact URL opens the same industry and count.
  const bReload = createExploreBrowser({ surface: "LOCAL", url: b1.getUrl(), cards, localIndex });
  await flush();
  assert.equal(bReload.element("ws-local-industry").value, IND_OIL);
  assert.equal(bReload.element("ws-local-screen-count").textContent, "5 công ty phù hợp");

  // Combine with private filter maxPe = 15 -> only OIL1 passes.
  b1.element("ws-local-max-pe").value = "15";
  b1.element("ws-local-max-pe").dispatch("input");
  assert.equal(b1.element("ws-local-screen-count").textContent, "1 công ty phù hợp");

  // Reset clears industry + maxPe, removes industry= from URL while keeping other params.
  b1.element("ws-local-screen-reset").dispatch("click");
  assert.equal(b1.element("ws-local-industry").value, "");
  assert.equal(b1.element("ws-local-max-pe").value, "");
  // Shared filter=profitable is still on (23 of 24 cards are PROFITABLE).
  assert.equal(b1.element("ws-local-screen-count").textContent, "23 công ty phù hợp");
  const urlAfterReset = new URL(b1.getUrl());
  assert.equal(urlAfterReset.searchParams.has("industry"), false);
  assert.equal(urlAfterReset.searchParams.get("view"), "explore");
  assert.equal(urlAfterReset.searchParams.get("filter"), "profitable");
  assert.equal(urlAfterReset.hash, "#sec");

  // Case B: Unknown industry in URL is ignored (all 24 companies shown, select is "").
  const bUnknown = createExploreBrowser({
    surface: "LOCAL",
    url: "https://example.invalid/investment-workspace.html?view=explore&industry=KhongTonTai123",
    cards,
    localIndex,
  });
  await flush();
  assert.equal(bUnknown.consoleErrors.length, 0);
  assert.equal(bUnknown.element("ws-local-industry").value, "");
  assert.equal(bUnknown.element("ws-local-screen-count").textContent, "24 công ty phù hợp");
});

// ---------------------------------------------------------------------------
// 3. Foldable table "Các ngành đang ở mức nào"
// ---------------------------------------------------------------------------
test("Step 3: foldable industry overview computes exact medians, excludes <5 ordinary/banks/ineligible, shows '—' for <5 values, sorts, and uses neutral wording", () => {
  const { cards, localIndex, IND_OIL, IND_POWER } = buildSyntheticUniverse();
  const validated = vc.validateLocalIndex(localIndex, SESSION);
  const overview = ws.buildLocalIndustryOverview(validated.rowsByTicker, cards);

  // Only "Dầu khí" (6 ordinary) and 'Điện & "Năng lượng"' (5 ordinary) qualify.
  // "Bảo hiểm" (4 ordinary + 2 bank) and "Ngân hàng" (5 bank) are excluded!
  assert.deepEqual(overview.map((r) => r.industry), [IND_OIL, IND_POWER]);

  const oil = overview[0];
  assert.equal(oil.count, 6);
  assert.equal(oil.pe_ttm, 14.0);
  assert.ok(Math.abs(oil.pb - 1.60) < 1e-12);
  assert.ok(Math.abs(oil.roe_ttm - 0.14) < 1e-12);
  assert.ok(Math.abs(oil.ytd_growth - 0.10) < 1e-12);
  assert.ok(Math.abs(oil.net_debt_to_equity - 0.30) < 1e-12);

  const pwr = overview[1];
  assert.equal(pwr.count, 5);
  // Only 4 usable P/E (PWR1 was negative -> excluded) and 4 usable P/B -> null ("—")!
  assert.equal(pwr.pe_ttm, null);
  assert.equal(pwr.pb, null);
  assert.ok(Math.abs(pwr.roe_ttm - 0.15) < 1e-12);
  assert.ok(Math.abs(pwr.ytd_growth - 0.08) < 1e-12);
  assert.ok(Math.abs(pwr.net_debt_to_equity - (-0.15)) < 1e-12);

  // Sorting: missing medians strictly last in both asc and desc!
  assert.deepEqual(ws.sortLocalIndustryOverview(overview, "pe_ttm", "asc").map((r) => r.industry), [IND_OIL, IND_POWER]);
  assert.deepEqual(ws.sortLocalIndustryOverview(overview, "pe_ttm", "desc").map((r) => r.industry), [IND_OIL, IND_POWER]);
  assert.deepEqual(ws.sortLocalIndustryOverview(overview, "roe_ttm", "desc").map((r) => r.industry), [IND_POWER, IND_OIL]);
  assert.deepEqual(ws.sortLocalIndustryOverview(overview, "roe_ttm", "asc").map((r) => r.industry), [IND_OIL, IND_POWER]);
  assert.deepEqual(ws.sortLocalIndustryOverview(overview, "net_debt_to_equity", "asc").map((r) => r.industry), [IND_POWER, IND_OIL]);
  assert.deepEqual(ws.sortLocalIndustryOverview(overview, "net_debt_to_equity", "desc").map((r) => r.industry), [IND_OIL, IND_POWER]);

  // HTML formatting, escaping, neutral styling (no judging colours, no score, no buy/sell wording).
  const html = ws.localIndustryOverviewHtml(overview, "roe_ttm", "desc");
  assert.match(html, /aria-sort="descending" data-industry-col-head="roe_ttm"/);
  assert.match(html, /data-pick-industry="Điện &amp; &quot;Năng lượng&quot;">Điện &amp; &quot;Năng lượng&quot;<\/button>/);
  assert.match(html, /data-industry-col="pe_ttm"><span class="cockpit-note">—<\/span><\/td>/);
  assert.match(html, /data-industry-col="pb"><span class="cockpit-note">—<\/span><\/td>/);
  assert.match(html, /data-industry-col="net_debt_to_equity" data-cash-rich="true"><span class="">Dư tiền<\/span><div class="cockpit-note">-15,0%<\/div><\/td>/);
  assert.match(html, /14,0/);
  assert.match(html, /1,60/);
  assert.match(html, /\+10,0%/);
  assert.doesNotMatch(html, /\b(val-pos|val-neg|text-success|text-danger|bg-success|bg-danger|tone-positive|tone-adverse|tone-constructive)\b/);
  assert.doesNotMatch(stripTags(html), /\b(mua|bán|xếp hạng|chấm điểm|điểm số|tốt nhất|kém nhất|score|rank|buy|sell|best|worst)\b/i);
});

test("Step 3 end-to-end: closed by default, built ONLY when opened and ONCE per index, sortable, clicking industry sets filter and scrolls to table", async () => {
  const { cards, localIndex, IND_OIL, IND_POWER } = buildSyntheticUniverse();

  // Spy on metrics reads on OIL1 to verify overview medians are NOT built before opening,
  // built ONCE when opened, and NOT rebuilt on close/reopen or sort!
  let oil1MetricsReads = 0;
  const origMetrics = localIndex.rows[0].metrics;
  const spiedRows = localIndex.rows.map((r, idx) => {
    if (idx !== 0) return r;
    const clone = { ...r };
    Object.defineProperty(clone, "metrics", {
      enumerable: true,
      get() {
        oil1MetricsReads++;
        return origMetrics;
      },
    });
    return clone;
  });
  const spiedIndex = { ...localIndex, rows: spiedRows };

  const browser = createExploreBrowser({ surface: "LOCAL", cards, localIndex: spiedIndex });
  await flush();

  const controlsHtml = browser.element("analysis-local-controls").innerHTML;
  const overviewPos = controlsHtml.indexOf('id="ws-local-industry-overview"');
  const industryFilterPos = controlsHtml.indexOf('data-local-filter-group="industry"');
  assert.ok(overviewPos > 0 && overviewPos < industryFilterPos, "foldable table must sit above the filters");
  assert.match(controlsHtml, /<details class="ws-industry-overview" id="ws-local-industry-overview" data-industry-overview="true"><summary[^>]*>Các ngành đang ở mức nào<\/summary>/);
  assert.doesNotMatch(controlsHtml, /<details[^>]*\bopen\b/);

  // Before opening: body is empty!
  assert.equal(browser.element("ws-local-industry-overview").open, false);
  assert.equal(browser.element("ws-local-industry-overview-body").innerHTML, "");
  const readsBeforeOpen = oil1MetricsReads;

  // Open <details> for the first time -> builds ONCE and renders table!
  browser.element("ws-local-industry-overview").open = true;
  browser.element("ws-local-industry-overview").dispatch("toggle");
  const readsAfterFirstOpen = oil1MetricsReads;
  assert.ok(readsAfterFirstOpen > readsBeforeOpen, "opening must read metrics to compute medians");
  const body1 = browser.element("ws-local-industry-overview-body").innerHTML;
  assert.match(body1, /data-industry-overview-table="true"/);
  assert.match(body1, /Dầu khí/);
  assert.match(body1, /Điện &amp; &quot;Năng lượng&quot;/);

  // Close and reopen -> MUST NOT recompute from index!
  browser.element("ws-local-industry-overview").open = false;
  browser.element("ws-local-industry-overview").dispatch("toggle");
  browser.element("ws-local-industry-overview").open = true;
  browser.element("ws-local-industry-overview").dispatch("toggle");
  assert.equal(oil1MetricsReads, readsAfterFirstOpen, "reopening same index must reuse cached overview without rebuilding");

  // Click heading to sort by ROE desc -> puts Điện & "Năng lượng" (15,0%) before Dầu khí (14,0%), without rebuilding!
  browser.element("ws-local-industry-overview-body").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-industry-sort]" ? { dataset: { industrySort: "roe_ttm" } } : null) },
  });
  assert.equal(oil1MetricsReads, readsAfterFirstOpen, "sorting must reuse cached overview without rebuilding");
  const sortedRows = [...browser.element("ws-local-industry-overview-body").innerHTML.matchAll(/data-industry-row="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(sortedRows, ["Điện &amp; &quot;Năng lượng&quot;", "Dầu khí"]);

  // Click an industry row -> sets Step 2 filter, updates URL, filters #analysis-table, and scrolls to #analysis-table!
  browser.element("ws-local-industry-overview-body").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-pick-industry]" ? { dataset: { pickIndustry: IND_OIL } } : null) },
  });
  assert.equal(browser.element("ws-local-industry").value, IND_OIL);
  assert.equal(new URL(browser.getUrl()).searchParams.get("industry"), IND_OIL);
  assert.equal(browser.element("ws-local-screen-count").textContent, "6 công ty phù hợp");
  assert.equal(browser.scrollIntoViewCalls.length, 1);
  assert.equal(browser.scrollIntoViewCalls[0].id, "analysis-table");
  assert.equal(browser.consoleErrors.length, 0);
});

// ---------------------------------------------------------------------------
// 4. Phone (< 480 px) layout for "So với cùng ngành"
// ---------------------------------------------------------------------------
test("Step 4: below 480 px 'So với cùng ngành' renders two-line grid without horizontal scroll while desktop table stays", () => {
  const css = fs.readFileSync(path.join(root, "assets/css/investigation-workbench.css"), "utf8");
  const peerIdx = css.indexOf("/* LOCAL private \"So với cùng ngành\"");
  assert.ok(peerIdx > 0);
  const peerCss = css.slice(peerIdx);

  // Desktop rules remain intact before the @media (max-width: 480px) block.
  const mediaStart = peerCss.indexOf("@media (max-width: 480px)");
  assert.ok(mediaStart > 0);
  const desktopCss = peerCss.slice(0, mediaStart);
  const mobileCss = peerCss.slice(mediaStart);

  assert.match(desktopCss, /\.wb-table\.wb-peer-table\s*\{[^}]*width:\s*max-content;[^}]*min-width:\s*100%/);
  assert.match(desktopCss, /\.wb-peer-table th\.wb-sticky-col\s*\{[^}]*position:\s*sticky;[^}]*left:\s*0/);

  // Mobile (<480px): no sideways scroll, full-width block table, 2-line grid per ratio.
  assert.match(mobileCss, /\.wb-brief-peer \.wb-local-scroll\s*\{[^}]*overflow-x:\s*visible/);
  assert.match(mobileCss, /\.wb-peer-table\s*\{[^}]*display:\s*block;[^}]*width:\s*100%;[^}]*min-width:\s*0/);
  assert.match(mobileCss, /\.wb-table\.wb-peer-table tbody tr\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:/);
  // Line 1: name + own value + median side by side on grid-row: 1.
  assert.match(mobileCss, /\.wb-table\.wb-peer-table th\.wb-sticky-col\s*\{[^}]*position:\s*static;[^}]*grid-row:\s*1/);
  assert.match(mobileCss, /\.wb-table\.wb-peer-table td\[data-peer-own="true"\]\s*\{[^}]*grid-row:\s*1/);
  assert.match(mobileCss, /\.wb-table\.wb-peer-table td\[data-peer-median="true"\]\s*\{[^}]*grid-row:\s*1/);
  // Line 2: count + position in small muted text on grid-row: 2; insufficient spans row 2.
  assert.match(mobileCss, /\.wb-table\.wb-peer-table td\[data-peer-count="true"\]\s*\{[^}]*grid-row:\s*2;[^}]*font-size:\s*\.74rem/);
  assert.match(mobileCss, /\.wb-table\.wb-peer-table td\[data-peer-count="true"\]::after\s*\{\s*content:\s*" công ty ·"/);
  assert.match(mobileCss, /\.wb-table\.wb-peer-table td\[data-peer-position="true"\]\s*\{[^}]*grid-row:\s*2;[^}]*font-size:\s*\.74rem/);
  assert.match(mobileCss, /\.wb-table\.wb-peer-table td\[data-peer-insufficient="true"\]\s*\{[^}]*grid-column:\s*1\s*\/\s*-1;[^}]*grid-row:\s*2/);
  // Columns 4 & 5 hidden in mobile thead.
  assert.match(mobileCss, /\.wb-table\.wb-peer-table thead th:nth-child\(4\),\s*\.wb-table\.wb-peer-table thead th:nth-child\(5\)\s*\{\s*display:\s*none;/);

  // Rendered peer HTML still carries all hooks and neutral styling with escaped industry.
  const { cards, localIndex } = buildSyntheticUniverse();
  const model = wb.buildDossier(cards.OIL1, { ticker: "OIL1", session: SESSION, cards, localIndex });
  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  assert.match(html, /data-dossier-local-peer="true"/);
  assert.match(html, /data-peer-own="true"/);
  assert.match(html, /data-peer-median="true"/);
  assert.match(html, /data-peer-count="true"/);
  assert.match(html, /data-peer-position="true"/);
});

// ---------------------------------------------------------------------------
// 5. Fallback (index without industry, missing index) and PUBLIC unchanged
// ---------------------------------------------------------------------------
test("PUBLIC surface and LOCAL index without industry leave pages unchanged", async () => {
  const { cards, localIndex, IND_OIL } = buildSyntheticUniverse();

  // PUBLIC surface with industry= in URL and valid local index present -> completely unchanged!
  const pub = createExploreBrowser({
    surface: "PUBLIC",
    url: `https://example.invalid/investment-workspace.html?view=explore&industry=${encodeURIComponent(IND_OIL)}`,
    cards,
    localIndex,
  });
  await flush();
  assert.equal(pub.requests.includes("data/local_valuation_index.json"), false);
  assert.equal(pub.element("analysis-local-controls").hidden, true);
  assert.equal(pub.element("analysis-local-controls").innerHTML, "");
  assert.doesNotMatch(pub.element("analysis-rows").innerHTML, /data-local-industry=|data-local-col=/);
  assert.equal(pub.element("analysis-row-count").textContent, "24 / 24");
  assert.equal(pub.consoleErrors.length, 0);

  // LOCAL surface with a valid index WITHOUT industry on any row -> works as today!
  const noIndustryIndex = {
    ...localIndex,
    rows: localIndex.rows.map(({ industry, ...rest }) => rest),
  };
  const noInd = createExploreBrowser({
    surface: "LOCAL",
    url: `https://example.invalid/investment-workspace.html?view=explore&industry=${encodeURIComponent(IND_OIL)}`,
    cards,
    localIndex: noIndustryIndex,
  });
  await flush();
  assert.equal(noInd.element("analysis-local-controls").hidden, false);
  const ctrl = noInd.element("analysis-local-controls").innerHTML;
  assert.doesNotMatch(ctrl, /ws-local-industry-overview|ws-local-industry|Tất cả ngành|Các ngành đang ở mức nào/);
  assert.doesNotMatch(noInd.element("analysis-rows").innerHTML, /data-local-industry=/);
  assert.equal(noInd.element("ws-local-screen-count").textContent, "24 công ty phù hợp");
  assert.equal(noInd.consoleErrors.length, 0);

  // LOCAL surface with missing index (404) -> works as today!
  const missing = createExploreBrowser({
    surface: "LOCAL",
    url: `https://example.invalid/investment-workspace.html?view=explore&industry=${encodeURIComponent(IND_OIL)}`,
    cards,
    localIndex: null,
  });
  await flush();
  assert.equal(missing.element("analysis-local-controls").hidden, true);
  assert.doesNotMatch(missing.element("analysis-rows").innerHTML, /data-local-industry=|data-local-col=/);
  assert.equal(missing.consoleErrors.length, 0);
});

test("investment-workspace reuses investigation-workbench peer helpers without copying them", () => {
  assert.equal(typeof wb.peerIndustryFor, "function");
  assert.equal(typeof wb.usableForPeers, "function");
  assert.equal(typeof wb.computeMedian, "function");
  const wsSrc = fs.readFileSync(path.join(root, "assets/js/investment-workspace.js"), "utf8");
  assert.doesNotMatch(wsSrc, /function\s+(peerIndustryFor|usableForPeers|computeMedian)\b/);
  assert.match(wsSrc, /wb\.peerIndustryFor/);
  assert.match(wsSrc, /wb\.usableForPeers/);
  assert.match(wsSrc, /wb\.computeMedian/);
});
