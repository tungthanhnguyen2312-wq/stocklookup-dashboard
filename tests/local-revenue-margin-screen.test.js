"use strict";
// Private LOCAL revenue growth, gross margin and EV/Sales screening on Khám phá (#analysis-table).
// Uses ONLY invented synthetic tickers (SYN1..SYN6) — never real tickers with private values.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const ws = require(path.join(root, "assets/js/investment-workspace.js"));
const vc = require(path.join(root, "assets/js/valuation-coverage.js"));

const SESSION = "2026-12-26";

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
}

const SYNTHETIC_ROWS = [
  {
    ticker: "SYN1",
    entity_class: "corporate",
    market_cap_vnd: 12000e9,
    reviewed_revenue: { ttm_vnd: 8000e9, ytd_growth: 0.28, ytd_gross_margin: 0.245, prior_ytd_gross_margin: 0.210 },
    metrics: {
      pe_ttm: { value: 11.4, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      roe_ttm: { value: 0.195, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      ev_sales: { value: 1.65, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
    },
  },
  {
    ticker: "SYN2",
    entity_class: "corporate",
    market_cap_vnd: 9000e9,
    reviewed_revenue: { ttm_vnd: 5000e9, ytd_growth: 2.5, ytd_gross_margin: 0.312, prior_ytd_gross_margin: 0.280 },
    metrics: {
      pe_ttm: { value: 8.2, screen_eligible: false, screen_ineligible_reasons: ["WARNING:non_recurring_research_candidate"], period_end: "2026-Q3" },
      roe_ttm: { value: 0.26, screen_eligible: false, screen_ineligible_reasons: ["WARNING:non_recurring_research_candidate"], period_end: "2026-Q3" },
      ev_sales: { value: 1.10, screen_eligible: false, screen_ineligible_reasons: ["EV_NCI_UNRESOLVED"], period_end: "2026-Q3" },
    },
  },
  {
    ticker: "SYN3",
    entity_class: "corporate",
    market_cap_vnd: 4000e9,
    reviewed_revenue: { ttm_vnd: 3000e9, ytd_growth: 0, ytd_gross_margin: 0.18, prior_ytd_gross_margin: 0.20 },
    metrics: {
      pe_ttm: { value: 14.8, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      roe_ttm: { value: 0.15, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      ev_sales: { value: 2.40, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
    },
  },
  {
    ticker: "SYN4",
    entity_class: "bank",
    market_cap_vnd: 50000e9,
    reviewed_revenue: { ttm_vnd: 25000e9, ytd_growth: -0.064 },
    metrics: {
      pe_ttm: { value: 9.5, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      roe_ttm: { value: 0.21, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
    },
  },
  {
    ticker: "SYN5",
    entity_class: "corporate",
    market_cap_vnd: 2500e9,
    reviewed_revenue: { ttm_vnd: 1200e9, ytd_growth: 0.15, ytd_gross_margin: 0.22 },
    metrics: {
      pe_ttm: { value: 18.0, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      roe_ttm: { value: 0.11, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      ev_sales: { value: 0.90, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
    },
  },
];

const SYNTHETIC_LOCAL_INDEX = {
  contract_version: "private_local_valuation_index/v1",
  publication_surface: "LOCAL",
  session: SESSION,
  status: "AVAILABLE",
  rows: SYNTHETIC_ROWS,
};

function makeAnalysisRecs(tickers) {
  return tickers.map((t) => ws.analysisRecord({ ticker: t, sector: "Công nghiệp", research_action_posture: "WAIT_FOR_CONFIRMATION" }));
}

test("growth wording formats decimals as percent and growth above 200% as 'gấp X lần'", () => {
  assert.equal(ws.formatLocalRevenueGrowth(0.12), "+12,0%");
  assert.equal(ws.formatLocalRevenueGrowth(-0.085), "-8,5%");
  assert.equal(ws.formatLocalRevenueGrowth(0), "0,0%");
  assert.equal(ws.formatLocalRevenueGrowth(-0), "0,0%");
  assert.equal(ws.formatLocalRevenueGrowth(2.0), "+200,0%");
  assert.equal(ws.formatLocalRevenueGrowth(2.5), "gấp 3,5 lần");
  assert.equal(ws.formatLocalRevenueGrowth(3.0), "gấp 4 lần");
  assert.equal(ws.formatLocalRevenueGrowth(null), "—");
  assert.equal(ws.formatLocalRevenueGrowth(undefined), "—");
  assert.equal(ws.formatLocalRevenueGrowth(Number.NaN), "—");
  assert.equal(ws.formatLocalRevenueGrowth("0.12"), "—");
});

test("gross margin shows value and percentage-point change vs prior year, or '—' when missing", () => {
  const up = ws.formatLocalGrossMargin(0.245, 0.210);
  assert.equal(up.missing, false);
  assert.equal(up.valueText, "24,5%");
  assert.equal(up.deltaText, "+3,5 điểm %");

  const down = ws.formatLocalGrossMargin(0.18, 0.20);
  assert.equal(down.valueText, "18,0%");
  assert.equal(down.deltaText, "-2,0 điểm %");

  const flat = ws.formatLocalGrossMargin(0.20, 0.20);
  assert.equal(flat.deltaText, "0,0 điểm %");

  const noPrior = ws.formatLocalGrossMargin(0.22, undefined);
  assert.equal(noPrior.missing, false);
  assert.equal(noPrior.valueText, "22,0%");
  assert.equal(noPrior.deltaText, "");

  const missingCur = ws.formatLocalGrossMargin(null, 0.20);
  assert.equal(missingCur.missing, true);
  assert.equal(missingCur.valueText, "—");
  assert.equal(missingCur.deltaText, "");
});

test("ratio filters only accept metrics with screen_eligible === true", () => {
  const eligibleRow = SYNTHETIC_ROWS[0]; // SYN1: pe 11.4 (eligible), roe 19.5% (eligible), ev_sales 1.65 (eligible)
  const ineligibleRow = SYNTHETIC_ROWS[1]; // SYN2: pe 8.2, roe 26%, ev_sales 1.10 — all screen_eligible: false
  const unspecifiedEligibility = {
    ticker: "SYN9",
    metrics: {
      pe_ttm: { value: 5.0 },
      roe_ttm: { value: 0.30 },
      ev_sales: { value: 0.5 },
    },
  };

  assert.equal(ws.matchesLocalAnalysisFilters(eligibleRow, { maxPe: "15" }), true);
  assert.equal(ws.matchesLocalAnalysisFilters(eligibleRow, { minRoePct: "15" }), true);
  assert.equal(ws.matchesLocalAnalysisFilters(eligibleRow, { maxEvSales: "2" }), true);
  assert.equal(ws.matchesLocalAnalysisFilters(eligibleRow, {
    minRevenueGrowthPct: "20", improvingGrossMargin: true, maxPe: "15", minRoePct: "15", maxEvSales: "2",
  }), true);

  // Even though SYN2's raw values look attractive, screen_eligible is false so every ratio filter rejects it.
  assert.equal(ws.matchesLocalAnalysisFilters(ineligibleRow, { maxPe: "20" }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(ineligibleRow, { minRoePct: "10" }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(ineligibleRow, { maxEvSales: "5" }), false);
  // Missing screen_eligible flag fails closed as well.
  assert.equal(ws.matchesLocalAnalysisFilters(unspecifiedEligibility, { maxPe: "20" }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(unspecifiedEligibility, { minRoePct: "10" }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(unspecifiedEligibility, { maxEvSales: "5" }), false);
  // Non-ratio reviewed_revenue filters still evaluate SYN2 normally.
  assert.equal(ws.matchesLocalAnalysisFilters(ineligibleRow, { minRevenueGrowthPct: "200", improvingGrossMargin: true }), true);
});

test("missing values never pass any active filter and render as '—', never as 0", () => {
  const noPriorMargin = SYNTHETIC_ROWS[4]; // SYN5: ytd_gross_margin present, prior absent
  const noMargins = SYNTHETIC_ROWS[3]; // SYN4: margins absent, ev_sales absent
  const completelyMissing = null;

  assert.equal(ws.matchesLocalAnalysisFilters(completelyMissing, {}), true);
  assert.equal(ws.matchesLocalAnalysisFilters(completelyMissing, { minRevenueGrowthPct: "0" }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(completelyMissing, { minRevenueGrowthPct: "-90" }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(completelyMissing, { improvingGrossMargin: true }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(completelyMissing, { maxPe: "100" }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(completelyMissing, { minRoePct: "-50" }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(completelyMissing, { maxEvSales: "100" }), false);

  assert.equal(ws.matchesLocalAnalysisFilters(noPriorMargin, { improvingGrossMargin: true }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(noMargins, { improvingGrossMargin: true }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(noMargins, { maxEvSales: "10" }), false);

  // Flat margin (cur === prior) is not improving.
  assert.equal(ws.matchesLocalAnalysisFilters({
    reviewed_revenue: { ytd_gross_margin: 0.20, prior_ytd_gross_margin: 0.20 },
  }, { improvingGrossMargin: true }), false);

  // Genuine numeric 0 passes >= 0, while missing does not.
  assert.equal(ws.matchesLocalAnalysisFilters(SYNTHETIC_ROWS[2], { minRevenueGrowthPct: "0" }), true);

  // Display of missing cells shows "—" and never "0".
  const cellsHtml = ws.analysisLocalCellsHtml(null);
  assert.equal((cellsHtml.match(/>—</g) || []).length, 7);
  assert.doesNotMatch(stripTags(cellsHtml), /\b0\b|0,0%|0,00/);

  // Ineligible EV/Sales still renders with "Tham khảo".
  const syn2Cells = ws.analysisLocalCellsHtml(SYNTHETIC_ROWS[1]);
  assert.match(stripTags(syn2Cells), /gấp 3,5 lần/);
  assert.match(stripTags(syn2Cells), /31,2%/);
  assert.match(stripTags(syn2Cells), /\+3,2 điểm %/);
  assert.match(stripTags(syn2Cells), /1,10×/);
  assert.match(stripTags(syn2Cells), /Tham khảo/);
});

test("sorting by each new column puts missing values strictly last in both asc and desc", () => {
  const validated = vc.validateLocalIndex(SYNTHETIC_LOCAL_INDEX, SESSION);
  assert.equal(validated.ok, true);
  // SYN6 has no row in local index -> missing for all 3 columns.
  const recs = makeAnalysisRecs(["SYN1", "SYN2", "SYN3", "SYN4", "SYN5", "SYN6"]);

  // ytd_growth: SYN2 (2.5), SYN1 (0.28), SYN5 (0.15), SYN3 (0), SYN4 (-0.064), SYN6 (missing)
  const gDesc = ws.sortAnalysisRows(recs, validated.rowsByTicker, "ytd_growth", "desc").map((r) => r.ticker);
  assert.deepEqual(gDesc, ["SYN2", "SYN1", "SYN5", "SYN3", "SYN4", "SYN6"]);
  const gAsc = ws.sortAnalysisRows(recs, validated.rowsByTicker, "ytd_growth", "asc").map((r) => r.ticker);
  assert.deepEqual(gAsc, ["SYN4", "SYN3", "SYN5", "SYN1", "SYN2", "SYN6"]);

  // ytd_gross_margin: SYN2 (0.312), SYN1 (0.245), SYN5 (0.22), SYN3 (0.18), missing: SYN4, SYN6
  const mDesc = ws.sortAnalysisRows(recs, validated.rowsByTicker, "ytd_gross_margin", "desc").map((r) => r.ticker);
  assert.deepEqual(mDesc, ["SYN2", "SYN1", "SYN5", "SYN3", "SYN4", "SYN6"]);
  const mAsc = ws.sortAnalysisRows(recs, validated.rowsByTicker, "ytd_gross_margin", "asc").map((r) => r.ticker);
  assert.deepEqual(mAsc, ["SYN3", "SYN5", "SYN1", "SYN2", "SYN4", "SYN6"]);

  // ev_sales: SYN5 (0.90), SYN2 (1.10), SYN1 (1.65), SYN3 (2.40), missing: SYN4, SYN6
  const eAsc = ws.sortAnalysisRows(recs, validated.rowsByTicker, "ev_sales", "asc").map((r) => r.ticker);
  assert.deepEqual(eAsc, ["SYN5", "SYN2", "SYN1", "SYN3", "SYN4", "SYN6"]);
  const eDesc = ws.sortAnalysisRows(recs, validated.rowsByTicker, "ev_sales", "desc").map((r) => r.ticker);
  assert.deepEqual(eDesc, ["SYN3", "SYN1", "SYN2", "SYN5", "SYN4", "SYN6"]);

  // Public surface ignores private filter/sort even if a validated index object is supplied.
  const pubFiltered = ws.filterAndSortAnalysisRows(recs, validated, {
    filters: { minRevenueGrowthPct: "200" }, sortKey: "ytd_growth", sortDir: "desc",
  }, { publicationSurface: "PUBLIC" });
  assert.deepEqual(pubFiltered.map((r) => r.ticker), ["SYN1", "SYN2", "SYN3", "SYN4", "SYN5", "SYN6"]);
});

test("controls wording has no score/rank/buy/sell language and escapes strings", () => {
  const html = ws.analysisLocalControlsHtml(3);
  const text = stripTags(html);
  assert.match(text, /Doanh thu tăng ít nhất/);
  assert.match(text, /Biên lãi gộp cải thiện/);
  assert.match(text, /P\/E tối đa/);
  assert.match(text, /ROE tối thiểu/);
  assert.match(text, /EV\/Doanh thu tối đa/);
  assert.match(text, /3 công ty phù hợp/);
  assert.match(text, /Đặt lại/);
  assert.match(text, /giúp đọc số liệu, không phải lời khuyên/i);
  assert.doesNotMatch(text, /\b(mua|bán|xếp hạng|chấm điểm|điểm số|score|rank|buy|sell)\b/i);

  const headHtml = ws.analysisHeadHtml(true, "ytd_growth", "desc");
  assert.match(headHtml, /Doanh thu 9T/);
  assert.match(headHtml, /Biên lãi gộp/);
  assert.match(headHtml, /EV\/Doanh thu/);
  assert.match(headHtml, /aria-sort="descending"/);

  const xssRec = ws.analysisRecord({ ticker: "<SYN>", sector: "\"<script>alert(1)</script>\"" });
  const rowHtml = ws.analysisRowHtml(xssRec, { localActive: true, localRow: null });
  assert.doesNotMatch(rowHtml, /<script>/);
  assert.match(rowHtml, /&lt;SYN&gt;/);
});

function createExploreBrowser({ surface, localIndex, localIndexOnWindow }) {
  const requests = [];
  const consoleErrors = [];
  const nodes = {};
  const makeEl = (id) => {
    const listeners = {};
    return {
      id,
      style: {},
      dataset: {},
      hidden: id === "analysis-local-controls",
      value: "",
      checked: false,
      innerHTML: "",
      textContent: "",
      classList: { toggle() {}, add() {}, remove() {} },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      dispatch(type, event) { (listeners[type] || []).forEach((fn) => fn(event || { target: this })); },
      removeAttribute() {},
      setAttribute() {},
      replaceChildren() {},
      appendChild() {},
    };
  };
  const element = (id) => (nodes[id] ||= makeEl(id));
  const document = {
    readyState: "complete",
    body: element("body"),
    getElementById: element,
    createElement: () => makeEl("created"),
    querySelector: element,
    querySelectorAll: () => [],
    addEventListener() {},
  };
  document.body.dataset.page = "investment-workspace";
  const cards = {};
  for (const ticker of ["SYN1", "SYN2", "SYN3", "SYN4", "SYN5", "SYN6"]) {
    cards[ticker] = { ticker, sector: "Công nghiệp", research_action_posture: "WAIT_FOR_CONFIRMATION" };
  }
  const ctx = vm.createContext({
    document,
    URL,
    URLSearchParams,
    console: { log() {}, warn() {}, error: (...args) => consoleErrors.push(args.join(" ")) },
    BUILD_INFO: { publication_surface: surface, market_session: SESSION },
    LOCAL_VALUATION_INDEX: localIndexOnWindow || undefined,
    location: new URL("https://example.invalid/investment-workspace.html?view=explore"),
    history: { replaceState() {} },
    addEventListener() {},
    requestAnimationFrame: (cb) => cb(),
    setTimeout,
    clearTimeout,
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
  });
  ctx.window = ctx;
  ctx.VSWorkspaceReadModel = { async getTickerDetail(t) { return { status: "ok", card: { ticker: t } }; } };
  for (const file of ["shell", "value-format", "product-scope-format", "session-coherence", "workspace-card-presentation", "valuation-coverage", "q3-research", "investment-workspace"]) {
    vm.runInContext(fs.readFileSync(path.join(root, "assets/js", `${file}.js`), "utf8"), ctx, { filename: `${file}.js` });
  }
  return { ctx, element, requests, consoleErrors };
}

async function flush() {
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
}

test("PUBLIC page stays unchanged: no private fetch, no extra columns, no controls, no console errors", async () => {
  const { element, requests, consoleErrors } = createExploreBrowser({
    surface: "PUBLIC",
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  await flush();
  assert.equal(requests.includes("data/local_valuation_index.json"), false);
  assert.equal(element("analysis-local-controls").hidden, true);
  assert.equal(element("analysis-local-controls").innerHTML, "");
  assert.equal(element("analysis-head-row").innerHTML, "");
  assert.doesNotMatch(element("analysis-rows").innerHTML, /data-local-col=/);
  assert.equal(consoleErrors.length, 0);
});

test("LOCAL page with missing or invalid private index stays unchanged without console errors", async () => {
  for (const badIndex of [null, { ...SYNTHETIC_LOCAL_INDEX, session: "2026-12-25" }, { ...SYNTHETIC_LOCAL_INDEX, status: "UNAVAILABLE" }]) {
    const { element, consoleErrors } = createExploreBrowser({ surface: "LOCAL", localIndex: badIndex });
    await flush();
    assert.equal(element("analysis-local-controls").hidden, true);
    assert.doesNotMatch(element("analysis-rows").innerHTML, /data-local-col=/);
    assert.equal(consoleErrors.length, 0);
  }
});

test("LOCAL page with valid private index renders columns, filters, sorting, counter and reset", async () => {
  const { element, consoleErrors } = createExploreBrowser({
    surface: "LOCAL",
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  await flush();

  assert.equal(element("analysis-local-controls").hidden, false);
  assert.match(element("analysis-head-row").innerHTML, /Doanh thu 9T/);
  assert.match(element("analysis-head-row").innerHTML, /Biên lãi gộp/);
  assert.match(element("analysis-head-row").innerHTML, /EV\/Doanh thu/);
  assert.equal(element("ws-local-screen-count").textContent, "6 công ty phù hợp");
  assert.match(element("analysis-rows").innerHTML, /gấp 3,5 lần/);
  assert.equal(consoleErrors.length, 0);

  // Filter: max P/E = 12 -> SYN1 (11.4, eligible) and SYN4 (9.5, eligible) pass; SYN2 (8.2, ineligible) does NOT pass.
  element("ws-local-max-pe").value = "12";
  element("ws-local-max-pe").dispatch("input");
  assert.equal(element("ws-local-screen-count").textContent, "2 công ty phù hợp");
  const peTickers = [...element("analysis-rows").innerHTML.matchAll(/data-ticker="(SYN\d)"/g)].map((m) => m[1]);
  assert.deepEqual(peTickers, ["SYN1", "SYN4"]);

  // Add improving gross margin -> SYN4 has missing margins so only SYN1 passes.
  element("ws-local-improving-margin").checked = true;
  element("ws-local-improving-margin").dispatch("change");
  assert.equal(element("ws-local-screen-count").textContent, "1 công ty phù hợp");
  assert.match(element("analysis-rows").innerHTML, /data-ticker="SYN1"/);

  // Reset restores all 6 rows and clears inputs.
  element("ws-local-screen-reset").dispatch("click");
  assert.equal(element("ws-local-max-pe").value, "");
  assert.equal(element("ws-local-improving-margin").checked, false);
  assert.equal(element("ws-local-screen-count").textContent, "6 công ty phù hợp");

  // Click sortable column header for ytd_growth -> desc, missing SYN6 last.
  element("analysis-head-row").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-sort]" ? { dataset: { localSort: "ytd_growth" } } : null) },
  });
  const sortedTickers = [...element("analysis-rows").innerHTML.matchAll(/data-ticker="(SYN\d)"/g)].map((m) => m[1]);
  assert.deepEqual(sortedTickers, ["SYN2", "SYN1", "SYN5", "SYN3", "SYN4", "SYN6"]);
});

test("LOCAL page also accepts window.LOCAL_VALUATION_INDEX when JSON fetch returns 404", async () => {
  const { element, consoleErrors } = createExploreBrowser({
    surface: "LOCAL",
    localIndex: null,
    localIndexOnWindow: SYNTHETIC_LOCAL_INDEX,
  });
  await flush();
  assert.equal(element("analysis-local-controls").hidden, false);
  assert.equal(element("ws-local-screen-count").textContent, "6 công ty phù hợp");
  assert.equal(consoleErrors.length, 0);
});

test("mobile 375px layout constrains explore card, filter grid and table scroll wrapper", () => {
  const css = fs.readFileSync(path.join(root, "assets/css/investment-workspace.css"), "utf8");
  assert.match(css, /\.ws-list-scroll\s*\{[^}]*max-width:\s*100%/);
  assert.match(css, /#ws-view-explore \.card,\s*#ws-view-explore \.card-body\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%/);
  assert.match(css, /\.ws-local-screen-fields\s*\{[^}]*grid-template-columns:/);
  assert.match(css, /@media \(max-width:\s*480px\)[\s\S]*\.ws-local-screen-fields\s*\{[^}]*minmax\(0,\s*1fr\)/);
});

test("reference-only ratios take part in a filter only when the reader asks for it", () => {
  const row = { metrics: { pe_ttm: { value: 8, screen_eligible: false } } };
  const workspace = require("../assets/js/investment-workspace.js");
  assert.equal(workspace.matchesLocalAnalysisFilters(row, { maxPe: "10" }), false);
  assert.equal(workspace.matchesLocalAnalysisFilters(row, { maxPe: "10", includeReference: true }), true);
  assert.equal(workspace.matchesLocalAnalysisFilters(row, { maxPe: "7", includeReference: true }), false);
  assert.equal(workspace.matchesLocalAnalysisFilters({ metrics: {} }, { maxPe: "10", includeReference: true }), false);
  assert.match(workspace.analysisLocalCellsHtml(row), /8,0<\/span><div class="cockpit-note">Tham khảo/);
});
