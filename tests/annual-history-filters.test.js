"use strict";
// Tests for private LOCAL multi-year history ("annual_history") screening, sorting, CSV export,
// ready-made question ("Bền qua nhiều năm"), comparison group ("Nhiều năm"), and "Đọc nhanh" sentence.
// Uses ONLY invented synthetic tickers (SYN1..SYN9) and synthetic numbers.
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
const IND_A = "Ngành mẫu Alpha";
const IND_B = "Ngành mẫu Beta";

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
}

function makeCard(ticker, sector = IND_A) {
  return {
    ticker,
    as_of_session: SESSION,
    sector,
    research_action_posture: "WAIT_FOR_CONFIRMATION",
    fundamental: { entity_type: "corporate" },
    valuation: { entity_class: "corporate", method_diagnostics: {} },
    lineage: { per_axis_freshness: { tactical: "CURRENT", fundamental: "CURRENT" } },
  };
}

function makeMetric(value, eligible = true, period = "2026-Q3") {
  return { value, screen_eligible: eligible, period_end: period, screen_ineligible_reasons: [] };
}

function makeSyntheticRows() {
  return [
    {
      // SYN1: steady 4y, CAGR +12.3%, ROE 18% -> passes hst=1 & steady_multi_year
      ticker: "SYN1",
      company_name: "Công ty Mẫu Một",
      industry: IND_A,
      entity_class: "corporate",
      market_cap_vnd: 12000e9,
      metrics: { pe_ttm: makeMetric(10.5), pb: makeMetric(1.8), roe_ttm: makeMetric(0.18), ev_sales: makeMetric(1.5) },
      annual_history: {
        first_year: 2021,
        last_year: 2024,
        years: 4,
        revenue_cagr: 0.123,
        revenue_up_years: 3,
        revenue_compared_years: 3,
        profit_years: 4,
        profit_known_years: 4,
        cash_flow_positive_years: 4,
        cash_flow_known_years: 4,
        debt_to_equity_first: 0.51,
        debt_to_equity_last: 0.42,
      },
    },
    {
      // SYN2: 4y, CAGR +20.0%, ROE 12%, profit 4/4, OCF 3/4 -> fails hst=1 (OCF not all years)
      ticker: "SYN2",
      company_name: "Công ty Mẫu Hai",
      industry: IND_A,
      entity_class: "corporate",
      market_cap_vnd: 9000e9,
      metrics: { pe_ttm: makeMetric(12.0), pb: makeMetric(1.6), roe_ttm: makeMetric(0.12), ev_sales: makeMetric(1.2) },
      annual_history: {
        first_year: 2021,
        last_year: 2024,
        years: 4,
        revenue_cagr: 0.2,
        revenue_up_years: 2,
        revenue_compared_years: 3,
        profit_years: 4,
        profit_known_years: 4,
        cash_flow_positive_years: 3,
        cash_flow_known_years: 4,
        debt_to_equity_first: 0.8,
        debt_to_equity_last: 0.65,
      },
    },
    {
      // SYN3: steady 3y, CAGR -4.5%, ROE 14% -> passes hst=1 & steady_multi_year
      ticker: "SYN3",
      company_name: "Công ty Mẫu Ba",
      industry: IND_B,
      entity_class: "corporate",
      market_cap_vnd: 6000e9,
      metrics: { pe_ttm: makeMetric(8.5), pb: makeMetric(1.1), roe_ttm: makeMetric(0.14), ev_sales: makeMetric(0.9) },
      annual_history: {
        first_year: 2022,
        last_year: 2024,
        years: 3,
        revenue_cagr: -0.045,
        revenue_up_years: 1,
        revenue_compared_years: 2,
        profit_years: 3,
        profit_known_years: 3,
        cash_flow_positive_years: 3,
        cash_flow_known_years: 3,
        debt_to_equity_first: 0.3,
        debt_to_equity_last: 0.35,
      },
    },
    {
      // SYN4: only 2 years (all positive) -> fails hst=1 because years < 3
      ticker: "SYN4",
      company_name: "Công ty Mẫu Bốn",
      industry: IND_A,
      entity_class: "corporate",
      market_cap_vnd: 5000e9,
      metrics: { pe_ttm: makeMetric(9.0), pb: makeMetric(1.2), roe_ttm: makeMetric(0.22), ev_sales: makeMetric(1.0) },
      annual_history: {
        first_year: 2023,
        last_year: 2024,
        years: 2,
        revenue_cagr: 0,
        revenue_up_years: 0,
        revenue_compared_years: 1,
        profit_years: 2,
        profit_known_years: 2,
        cash_flow_positive_years: 2,
        cash_flow_known_years: 2,
        debt_to_equity_first: 0,
        debt_to_equity_last: 0.1,
      },
    },
    {
      // SYN5: 4y, known profit_known_years=3 (< years) -> fails hst=1
      ticker: "SYN5",
      company_name: "Công ty Mẫu Năm",
      industry: IND_B,
      entity_class: "corporate",
      market_cap_vnd: 4000e9,
      metrics: { pe_ttm: makeMetric(14.0), pb: makeMetric(2.0), roe_ttm: makeMetric(0.15), ev_sales: makeMetric(1.8) },
      annual_history: {
        first_year: 2021,
        last_year: 2024,
        years: 4,
        revenue_cagr: null,
        revenue_up_years: 1,
        revenue_compared_years: 2,
        profit_years: 3,
        profit_known_years: 3,
        cash_flow_positive_years: 4,
        cash_flow_known_years: 4,
        debt_to_equity_first: null,
        debt_to_equity_last: 0.25,
      },
    },
    {
      // SYN6: steady 3y, ROE 8% (<10%) -> passes hst=1 alone, FAILS steady_multi_year preset
      ticker: "SYN6",
      company_name: "Công ty Mẫu Sáu",
      industry: IND_A,
      entity_class: "corporate",
      market_cap_vnd: 3000e9,
      metrics: { pe_ttm: makeMetric(11.0), pb: makeMetric(1.0), roe_ttm: makeMetric(0.08), ev_sales: makeMetric(0.7) },
      annual_history: {
        first_year: 2022,
        last_year: 2024,
        years: 3,
        revenue_cagr: 0.052,
        profit_years: 3,
        profit_known_years: 3,
        cash_flow_positive_years: 3,
        cash_flow_known_years: 3,
        debt_to_equity_first: 0.4,
        debt_to_equity_last: 0.2,
      },
    },
    {
      // SYN7: NO annual_history at all
      ticker: "SYN7",
      company_name: "Công ty Mẫu Bảy",
      industry: IND_A,
      entity_class: "corporate",
      market_cap_vnd: 2000e9,
      metrics: { pe_ttm: makeMetric(7.0), pb: makeMetric(0.9), roe_ttm: makeMetric(0.25), ev_sales: makeMetric(0.6) },
    },
  ];
}

function makeLocalIndex(rows) {
  return {
    contract_version: "private_local_valuation_index/v1",
    publication_surface: "LOCAL",
    session: SESSION,
    status: "AVAILABLE",
    rows,
  };
}

function makeCards(rows) {
  const cards = {};
  for (const r of rows) cards[r.ticker] = makeCard(r.ticker, r.industry || IND_A);
  return cards;
}

function createExploreBrowser({ surface, localIndex, search = "?view=explore" }) {
  const requests = [];
  const consoleErrors = [];
  const downloads = [];
  const blobs = [];
  const nodes = {};
  const makeEl = (id) => {
    const listeners = {};
    const classSet = new Set();
    return {
      id,
      style: {},
      dataset: {},
      hidden: id === "analysis-local-controls",
      value: "",
      checked: false,
      innerHTML: "",
      textContent: "",
      classList: {
        toggle(cls, force) {
          if (force === undefined) {
            if (classSet.has(cls)) { classSet.delete(cls); return false; }
            classSet.add(cls); return true;
          }
          if (force) classSet.add(cls);
          else classSet.delete(cls);
          return Boolean(force);
        },
        add(cls) { classSet.add(cls); },
        remove(cls) { classSet.delete(cls); },
        contains(cls) { return classSet.has(cls); },
      },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      dispatch(type, event) { (listeners[type] || []).forEach((fn) => fn(event || { target: this })); },
      removeAttribute() {},
      setAttribute(name, val) {
        if (name === "download") this.download = val;
        if (!this._attrs) this._attrs = {};
        this._attrs[name] = String(val);
      },
      querySelectorAll(sel) {
        if (sel === "[data-local-preset]") {
          return [...String(this.innerHTML || "").matchAll(/data-local-preset="([^"]+)"/g)].map((m) => {
            const b = element(`preset-btn-${m[1]}`);
            b.dataset.localPreset = m[1];
            return b;
          });
        }
        return [];
      },
      click() { if (this.download) downloads.push({ download: this.download, href: this.href }); },
      replaceChildren() {},
      appendChild() {},
    };
  };
  const element = (id) => (nodes[id] ||= makeEl(id));
  const document = {
    readyState: "complete",
    body: element("body"),
    getElementById: element,
    createElement: (tag) => makeEl(`created-${tag}-${Math.random().toString(36).slice(2, 6)}`),
    querySelector: element,
    querySelectorAll: () => [],
    addEventListener() {},
  };
  document.body.dataset.page = "investment-workspace";
  const rows = localIndex && Array.isArray(localIndex.rows) ? localIndex.rows : makeSyntheticRows();
  const cards = makeCards(rows);
  const location = new URL(`https://example.invalid/investment-workspace.html${search}`);
  const FakeURL = class extends URL {
    static createObjectURL(blob) { blobs.push(blob); return "blob:synthetic"; }
    static revokeObjectURL() {}
  };
  const FakeBlob = class {
    constructor(parts, opts) { this.text = parts.join(""); this.type = opts && opts.type; }
  };
  const ctx = vm.createContext({
    document,
    URL: FakeURL,
    URLSearchParams,
    Blob: FakeBlob,
    console: { log() {}, warn() {}, error: (...args) => consoleErrors.push(args.join(" ")) },
    BUILD_INFO: { publication_surface: surface, market_session: SESSION },
    location,
    history: {
      state: null,
      replaceState(_state, _title, nextUrl) {
        if (nextUrl) {
          const parsed = new URL(nextUrl, location.origin);
          location.href = parsed.href;
          location.pathname = parsed.pathname;
          location.search = parsed.search;
          location.hash = parsed.hash;
        }
      },
    },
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
  ctx.VSWorkspaceReadModel = { async getTickerDetail(t) { return { status: "ok", card: cards[t] || makeCard(t) }; } };
  for (const file of ["shell", "value-format", "product-scope-format", "session-coherence", "workspace-card-presentation", "valuation-coverage", "q3-research", "investigation-workbench", "investment-workspace"]) {
    vm.runInContext(fs.readFileSync(path.join(root, "assets/js", `${file}.js`), "utf8"), ctx, { filename: `${file}.js` });
  }
  return { ctx, element, location, requests, consoleErrors, downloads, blobs };
}

async function flush() {
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
}

test("1. annualHistoryOf validates contract strictly and rejects malformed objects", () => {
  const valid = ws.annualHistoryOf(makeSyntheticRows()[0]);
  assert.deepEqual(valid, {
    firstYear: 2021,
    lastYear: 2024,
    years: 4,
    revenueCagr: 0.123,
    revenueUpYears: 3,
    revenueComparedYears: 3,
    profitYears: 4,
    profitKnownYears: 4,
    cashFlowPositiveYears: 4,
    cashFlowKnownYears: 4,
    debtToEquityFirst: 0.51,
    debtToEquityLast: 0.42,
  });

  // Malformed whole objects behave identically to absent
  const malformedRows = [
    null,
    undefined,
    {},
    { annual_history: null },
    { annual_history: [] },
    { annual_history: "2021-2024" },
    { annual_history: 42 },
    { annual_history: { first_year: "2021", last_year: 2024, years: 4, revenue_cagr: 0.1 } },
    { annual_history: { first_year: 2024, last_year: 2021, years: 4, revenue_cagr: 0.1 } },
    { annual_history: { first_year: 2021, last_year: 2024, years: 0, revenue_cagr: 0.1 } },
    { annual_history: { first_year: 2021, last_year: 2024, years: 2.5, revenue_cagr: 0.1 } },
    { annual_history: { first_year: 2021, last_year: 2024, years: 5, revenue_cagr: 0.1 } },
    { annual_history: { first_year: 1800, last_year: 2024, years: 4, revenue_cagr: 0.1 } },
    // All informative fields invalid/null/XSS
    {
      annual_history: {
        first_year: 2021,
        last_year: 2024,
        years: 4,
        revenue_cagr: "<script>alert(1)</script>",
        revenue_up_years: 5,
        revenue_compared_years: 3,
        profit_years: 5,
        profit_known_years: 4,
        cash_flow_positive_years: -1,
        cash_flow_known_years: 4,
        debt_to_equity_first: -0.5,
        debt_to_equity_last: "bad",
      },
    },
  ];
  for (const r of malformedRows) {
    assert.equal(ws.annualHistoryOf(r), null);
    assert.equal(ws.matchesLocalAnalysisFilters(r, { minAnnualRevenueCagrPct: "-99" }), false);
    assert.equal(ws.matchesLocalAnalysisFilters(r, { steadyProfitAndOcf: true }), false);
  }
});

test("2. filters hcg and hst=1 enforce exact rules, reject missing history, and round-trip via URL", async () => {
  const rows = makeSyntheticRows();
  const byTicker = Object.fromEntries(rows.map((r) => [r.ticker, r]));

  // hcg >= 10 -> SYN1 (12.3%), SYN2 (20.0%)
  const hcg10 = rows.filter((r) => ws.matchesLocalAnalysisFilters(r, { minAnnualRevenueCagrPct: "10" })).map((r) => r.ticker);
  assert.deepEqual(hcg10, ["SYN1", "SYN2"]);

  // hcg >= -50 excludes SYN5 (null cagr) and SYN7 (no history)
  const hcgNeg = rows.filter((r) => ws.matchesLocalAnalysisFilters(r, { minAnnualRevenueCagrPct: "-50" })).map((r) => r.ticker);
  assert.deepEqual(hcgNeg, ["SYN1", "SYN2", "SYN3", "SYN4", "SYN6"]);

  // hst=1 requires profit_years === profit_known_years === years, cash_flow_positive_years === cash_flow_known_years === years, years >= 3
  const steady = rows.filter((r) => ws.matchesLocalAnalysisFilters(r, { steadyProfitAndOcf: true })).map((r) => r.ticker);
  assert.deepEqual(steady, ["SYN1", "SYN3", "SYN6"]);

  // URL round-trip
  assert.ok(ws.LOCAL_ANALYSIS_QUERY_KEYS.includes("hcg"));
  assert.ok(ws.LOCAL_ANALYSIS_QUERY_KEYS.includes("hst"));
  const parsed = ws.localAnalysisStateFromQuery("?hcg=12,5&hst=1&roe=10&sort=annual_revenue_cagr&dir=desc", []);
  assert.equal(parsed.filters.minAnnualRevenueCagrPct, "12.5");
  assert.equal(parsed.filters.steadyProfitAndOcf, true);
  assert.equal(parsed.filters.minRoePct, "10");
  assert.equal(parsed.sortKey, "annual_revenue_cagr");
  assert.equal(parsed.sortDir, "desc");

  const nextUrl = ws.applyLocalAnalysisParamsToUrl("https://example.invalid/investment-workspace.html?view=explore&keep=1", parsed);
  assert.equal(nextUrl.searchParams.get("keep"), "1");
  assert.equal(nextUrl.searchParams.get("hcg"), "12.5");
  assert.equal(nextUrl.searchParams.get("hst"), "1");
  assert.equal(nextUrl.searchParams.get("roe"), "10");
  assert.equal(nextUrl.searchParams.get("sort"), "annual_revenue_cagr");
  assert.equal(nextUrl.searchParams.get("dir"), "desc");

  // Bad query params ignored
  const badParsed = ws.localAnalysisStateFromQuery("?hcg=abc&hst=maybe", []);
  assert.equal(badParsed.filters.minAnnualRevenueCagrPct, "");
  assert.equal(badParsed.filters.steadyProfitAndOcf, false);

  // Empty-result hint reports how many companies have history data
  const emptyHtml = ws.analysisEmptyRowHtml(true, "compact", { key: "minAnnualRevenueCagrPct", label: "Tăng trưởng DT nhiều năm tối thiểu (%/năm)", count: 3 }, {
    active: true,
    withHistoryCount: ws.countCompaniesWithAnnualHistory(rows.map((r) => ({ ticker: r.ticker })), byTicker),
  });
  assert.match(emptyHtml, /data-empty-history-count="6"/);
  assert.match(stripTags(emptyHtml), /Hiện có 6 công ty có dữ liệu nhiều năm\./);

  // Without active history filter, history hint is omitted
  const plainEmpty = ws.analysisEmptyRowHtml(true, "compact", null, { active: false, withHistoryCount: 6 });
  assert.doesNotMatch(plainEmpty, /data-empty-history-count/);

  // End-to-end browser test with URL loading + empty hint + reset
  const browser = createExploreBrowser({
    surface: "LOCAL",
    localIndex: makeLocalIndex(rows),
    search: "?view=explore&hcg=50",
  });
  await flush();
  assert.equal(browser.element("ws-local-min-hist-cagr").value, "50");
  assert.equal(browser.element("ws-local-screen-count").textContent, "0 công ty phù hợp");
  assert.match(stripTags(browser.element("analysis-rows").innerHTML), /Hiện có 6 công ty có dữ liệu nhiều năm\./);
  browser.element("ws-local-screen-reset").dispatch("click");
  assert.equal(browser.element("ws-local-min-hist-cagr").value, "");
  assert.equal(browser.element("ws-local-hist-steady").checked, false);
  assert.equal(browser.element("ws-local-screen-count").textContent, "7 công ty phù hợp");
  assert.equal(browser.location.search.includes("hcg="), false);
  assert.equal(browser.location.search.includes("hst="), false);
  assert.equal(browser.consoleErrors.length, 0);
});

test("3. sortable column formats Vietnamese numbers, sorts unknown last in both directions, and has no judging colors", () => {
  const rows = makeSyntheticRows();
  const validated = vc.validateLocalIndex(makeLocalIndex(rows), SESSION);
  assert.equal(validated.ok, true);
  const recs = rows.map((r) => ws.analysisRecord(makeCard(r.ticker, r.industry)));

  const head = ws.analysisHeadHtml(true, "annual_revenue_cagr", "desc", "compact");
  assert.match(head, /Tăng trưởng nhiều năm/);
  assert.match(head, /data-local-sort="annual_revenue_cagr"/);
  assert.match(head, /aria-sort="descending"/);

  const c1 = ws.analysisLocalCellsHtml(rows[0]);
  assert.match(c1, /data-local-col="annual_revenue_cagr"><span class="">\+12,3%\/năm<\/span><div class="cockpit-note">2021–2024<\/div><\/td>/);
  assert.doesNotMatch(c1.slice(c1.indexOf('data-local-col="annual_revenue_cagr"')), /\b(val-pos|val-neg|text-success|text-danger|tone-positive|tone-adverse)\b/);

  const c3 = ws.analysisLocalCellsHtml(rows[2]);
  assert.match(c3, /data-local-col="annual_revenue_cagr"><span class="">-4,5%\/năm<\/span><div class="cockpit-note">2022–2024<\/div><\/td>/);

  const c4 = ws.analysisLocalCellsHtml(rows[3]);
  assert.match(c4, /data-local-col="annual_revenue_cagr"><span class="">0,0%\/năm<\/span><div class="cockpit-note">2023–2024<\/div><\/td>/);

  const c5 = ws.analysisLocalCellsHtml(rows[4]);
  assert.match(c5, /data-local-col="annual_revenue_cagr"><span class="cockpit-note">—<\/span><\/td>/);

  const desc = ws.sortAnalysisRows(recs, validated.rowsByTicker, "annual_revenue_cagr", "desc").map((r) => r.ticker);
  assert.deepEqual(desc, ["SYN2", "SYN1", "SYN6", "SYN4", "SYN3", "SYN5", "SYN7"]);

  const asc = ws.sortAnalysisRows(recs, validated.rowsByTicker, "annual_revenue_cagr", "asc").map((r) => r.ticker);
  assert.deepEqual(asc, ["SYN3", "SYN4", "SYN6", "SYN1", "SYN2", "SYN5", "SYN7"]);
});

test("4. CSV export includes annual history growth, first/last year, profitable years and positive cash flow years", () => {
  const rows = makeSyntheticRows();
  const cards = makeCards(rows);
  const validated = vc.validateLocalIndex(makeLocalIndex(rows), SESSION);
  const recs = [rows[1], rows[6]].map((r) => ws.analysisRecord(cards[r.ticker]));
  const csv = ws.buildLocalAnalysisCsv(recs, validated, { cards, session: SESSION });
  assert.equal(csv.startsWith("\uFEFF"), true);
  const lines = csv.slice(1).split("\r\n");
  assert.equal(
    lines[0],
    "Mã,Công ty,Ngành,P/E,ROE (%),Doanh thu 9T (%),Biên lãi gộp (%),EV/Doanh thu,Nợ ròng/Vốn (%),Dòng tiền KD (tỷ VND),Tăng trưởng nhiều năm (%/năm),Năm đầu,Năm cuối,Năm có lãi,Năm dòng tiền KD dương,Ngày dữ liệu,Ghi chú"
  );
  // SYN2: 20%, 2021, 2024, 4/4, 3/4
  assert.equal(
    lines[1],
    `SYN2,Công ty Mẫu Hai,${IND_A},12,12,,,1.2,,,20,2021,2024,4/4,3/4,${SESSION},`
  );
  // SYN7: absent annual_history -> empty cells
  assert.equal(
    lines[2],
    `SYN7,Công ty Mẫu Bảy,${IND_A},7,25,,,0.6,,,,,,,,${SESSION},`
  );
});

test("5. ready-made question 'Bền qua nhiều năm' applies hst=1 and ROE >= 10, toggles cleanly", async () => {
  const preset = ws.LOCAL_ANALYSIS_PRESETS.find((p) => p.id === "steady_multi_year");
  assert.ok(preset);
  assert.equal(preset.label, "Bền qua nhiều năm");
  assert.deepEqual(preset.filters, { steadyProfitAndOcf: true, minRoePct: "10" });
  assert.equal(preset.sortKey, "annual_revenue_cagr");
  assert.equal(preset.sortDir, "desc");
  assert.doesNotMatch(preset.description, /\b(mua|bán|xếp hạng|chấm điểm|điểm số|dự báo|khuyến nghị|score|rank|buy|sell|forecast)\b/i);

  const browser = createExploreBrowser({ surface: "LOCAL", localIndex: makeLocalIndex(makeSyntheticRows()) });
  await flush();

  browser.element("analysis-local-controls").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-preset]" ? { dataset: { localPreset: "steady_multi_year" } } : null) },
  });
  // Only SYN1 (12.3%, ROE 18%) and SYN3 (-4.5%, ROE 14%) match; SYN6 has ROE 8% so excluded.
  const shown = [...browser.element("analysis-rows").innerHTML.matchAll(/data-ticker="(SYN\d)"/g)].map((m) => m[1]);
  assert.deepEqual(shown, ["SYN1", "SYN3"]);
  assert.equal(browser.element("ws-local-hist-steady").checked, true);
  assert.equal(browser.element("ws-local-min-roe").value, "10");
  assert.ok(browser.location.search.includes("hst=1"));
  assert.ok(browser.location.search.includes("roe=10"));

  // Clicking again turns it off
  browser.element("analysis-local-controls").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-preset]" ? { dataset: { localPreset: "steady_multi_year" } } : null) },
  });
  assert.equal(browser.element("ws-local-screen-count").textContent, "7 công ty phù hợp");
  assert.equal(browser.consoleErrors.length, 0);
});

test("6. comparison renders neutral 'Nhiều năm' group when any company has data and hides it otherwise", () => {
  const rows = makeSyntheticRows();
  const makeEntry = (r) => ({ ticker: r.ticker, thin: makeCard(r.ticker, r.industry), detail: makeCard(r.ticker, r.industry) });

  // SYN2 (has full history) vs SYN7 (no history) vs SYN5 (partial: null cagr, null first D/E)
  const cmp = wb.buildComparison([makeEntry(rows[1]), makeEntry(rows[6]), makeEntry(rows[4])], {
    session: SESSION,
    localIndex: makeLocalIndex(rows),
  });
  assert.equal(cmp.localValuation.hasAnnualHistory, true);
  assert.equal(cmp.localValuation.annualHistoryRows.length, 4);

  const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
  const groupMatch = html.match(/<tbody data-local-compare-group="annual_history">[\s\S]*?<\/tbody>/);
  assert.ok(groupMatch, "'Nhiều năm' group rendered");
  const groupHtml = groupMatch[0];
  const groupText = stripTags(groupHtml);
  assert.match(groupText, /Nhiều năm/);
  assert.match(groupText, /\+20,0%\/năm/);
  assert.match(groupText, /4\/4/);
  assert.match(groupText, /3\/4/);
  assert.match(groupText, /80,0% → 65,0%/);
  assert.match(groupText, /— → 25,0%/);
  assert.doesNotMatch(groupHtml, /\b(val-pos|val-neg|text-success|text-danger|bg-success|bg-danger|tone-positive|tone-adverse|tone-constructive)\b/);

  // Hide group when NO compared company has valid annual_history
  const rowNoHistA = { ticker: "SYN8", entity_class: "corporate", market_cap_vnd: 1000e9, metrics: { pe_ttm: makeMetric(10) } };
  const rowNoHistB = { ticker: "SYN9", entity_class: "corporate", market_cap_vnd: 1500e9, metrics: { pe_ttm: makeMetric(11) }, annual_history: { first_year: 2024, last_year: 2021, years: 4 } };
  const cmpNone = wb.buildComparison([makeEntry(rowNoHistA), makeEntry(rowNoHistB)], {
    session: SESSION,
    localIndex: makeLocalIndex([rowNoHistA, rowNoHistB]),
  });
  assert.equal(cmpNone.localValuation.hasAnnualHistory, false);
  const htmlNone = wb.comparisonHtml(cmpNone, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(htmlNone, /data-local-compare-group="annual_history"/);
  assert.doesNotMatch(htmlNone, /Nhiều năm/);
});

test("7. Đọc nhanh adds at most one plain Vietnamese sentence for annual_history, handling falls and missing parts", () => {
  // Exact brief example: growth +12.3%, 4/4 profit, 3/4 OCF
  const exampleRow = {
    ticker: "SYN1",
    entity_class: "corporate",
    metrics: {},
    annual_history: {
      first_year: 2021,
      last_year: 2024,
      years: 4,
      revenue_cagr: 0.123,
      profit_years: 4,
      profit_known_years: 4,
      cash_flow_positive_years: 3,
      cash_flow_known_years: 4,
    },
  };
  const qr1 = wb.buildQuickRead("SYN1", makeCard("SYN1"), { localRow: exampleRow, session: SESSION });
  assert.equal(qr1.items.length, 1);
  assert.equal(qr1.items[0].id, "annual_history");
  assert.equal(qr1.items[0].text, "Từ 2021 đến 2024 doanh thu tăng bình quân 12,3%/năm; 4/4 năm có lãi, 3/4 năm dòng tiền kinh doanh dương.");

  // Fall wording
  const fallRow = { ...exampleRow, annual_history: { ...exampleRow.annual_history, revenue_cagr: -0.045, profit_years: 2, cash_flow_positive_years: 1 } };
  const qrFall = wb.buildQuickRead("SYN1", makeCard("SYN1"), { localRow: fallRow, session: SESSION });
  assert.equal(qrFall.items[0].text, "Từ 2021 đến 2024 doanh thu giảm bình quân 4,5%/năm; 2/4 năm có lãi, 1/4 năm dòng tiền kinh doanh dương.");

  // Zero wording + missing cash flow
  const flatNoOcf = {
    ticker: "SYN1",
    entity_class: "corporate",
    metrics: {},
    annual_history: { first_year: 2021, last_year: 2024, years: 4, revenue_cagr: 0, profit_years: 4, profit_known_years: 4 },
  };
  const qrFlat = wb.buildQuickRead("SYN1", makeCard("SYN1"), { localRow: flatNoOcf, session: SESSION });
  assert.equal(qrFlat.items[0].text, "Từ 2021 đến 2024 doanh thu đi ngang bình quân 0,0%/năm; 4/4 năm có lãi.");

  // Missing CAGR, only profit & OCF counts
  const noCagr = {
    ticker: "SYN1",
    entity_class: "corporate",
    metrics: {},
    annual_history: { first_year: 2021, last_year: 2024, years: 4, revenue_cagr: null, profit_years: 4, profit_known_years: 4, cash_flow_positive_years: 3, cash_flow_known_years: 4 },
  };
  const qrNoCagr = wb.buildQuickRead("SYN1", makeCard("SYN1"), { localRow: noCagr, session: SESSION });
  assert.equal(qrNoCagr.items[0].text, "Từ 2021 đến 2024: 4/4 năm có lãi, 3/4 năm dòng tiền kinh doanh dương.");

  // Only CAGR
  const onlyCagr = {
    ticker: "SYN1",
    entity_class: "corporate",
    metrics: {},
    annual_history: { first_year: 2022, last_year: 2024, years: 3, revenue_cagr: 0.08 },
  };
  const qrOnlyCagr = wb.buildQuickRead("SYN1", makeCard("SYN1"), { localRow: onlyCagr, session: SESSION });
  assert.equal(qrOnlyCagr.items[0].text, "Từ 2022 đến 2024 doanh thu tăng bình quân 8,0%/năm.");

  // Only debt_to_equity -> no extra awkward sentence
  const onlyDe = {
    ticker: "SYN1",
    entity_class: "corporate",
    metrics: {},
    annual_history: { first_year: 2021, last_year: 2024, years: 4, debt_to_equity_first: 0.5, debt_to_equity_last: 0.4 },
  };
  assert.equal(wb.buildQuickRead("SYN1", makeCard("SYN1"), { localRow: onlyDe, session: SESSION }), null);

  // Neutral wording & escaping check on full HTML
  const fullHtml = wb.quickReadHtml({ quickRead: qr1 }, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(fullHtml, /\b(val-pos|val-neg|text-success|text-danger|tone-positive|tone-adverse)\b/);
  assert.doesNotMatch(stripTags(fullHtml), /\b(mua|bán|dự báo|xếp hạng|chấm điểm|điểm số|khuyến nghị|score|rank|buy|sell|forecast)\b/i);
});

test("8. Đọc nhanh preserves all 6 existing sentences alongside the 1 annual_history sentence (7 total)", () => {
  const cards = {};
  const rows = [];
  const targetRow = {
    ticker: "SYN0",
    entity_class: "corporate",
    market_cap_vnd: 1000e9,
    metrics: { pe_ttm: makeMetric(12), pb: makeMetric(1.5), roe_ttm: makeMetric(0.18), ev_sales: makeMetric(1.2) },
    reviewed_revenue: { ytd_growth: 0.2, ytd_gross_margin: 0.22, prior_ytd_gross_margin: 0.2 },
    reviewed_debt: { as_of: "2026-09-30", flow_months: 9, total_debt_vnd: 400e9, cash_vnd: 900e9, net_debt_to_equity: -0.2, operating_cash_flow_vnd: 300e9, pbt_vnd: 400e9 },
    annual_history: { first_year: 2021, last_year: 2024, years: 4, revenue_cagr: 0.123, profit_years: 4, profit_known_years: 4, cash_flow_positive_years: 3, cash_flow_known_years: 4 },
    row_warnings: ["WARNING:PRICE_LAST_TRADE_NOT_SESSION"],
  };
  cards.SYN0 = makeCard("SYN0");
  cards.SYN0.valuation.method_diagnostics["P/B_CURRENT_RESEARCH"] = {
    value: 1.2,
    book_period: "2026-Q3",
    common_shareholder_comparison: {
      periods_comparable: true,
      proxy_pb: { value: 1.2, book_period: "2026-Q3" },
      common_shareholder_pb: { value: 1.6, period: "2026-Q3", status: "AVAILABLE" },
    },
  };
  rows.push(targetRow);
  for (let i = 1; i <= 5; i++) {
    const t = `SYN${i}`;
    cards[t] = makeCard(t);
    rows.push({
      ticker: t,
      entity_class: "corporate",
      market_cap_vnd: (800 + i * 100) * 1e9,
      metrics: { pe_ttm: makeMetric(10 + i * 2), pb: makeMetric(1.2 + i * 0.2), roe_ttm: makeMetric(0.1 + i * 0.02), ev_sales: makeMetric(1 + i * 0.2) },
    });
  }
  const model = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex: makeLocalIndex(rows) });
  assert.equal(model.quickRead.items.length, 7);
  assert.ok(model.quickRead.items.some((x) => x.id === "annual_history"));
  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  assert.equal((html.match(/data-quick-read-item="/g) || []).length, 7);
});

test("9. PUBLIC surface stays completely unchanged and 360px CSS contains history controls safely", async () => {
  const rows = makeSyntheticRows();
  const browser = createExploreBrowser({ surface: "PUBLIC", localIndex: makeLocalIndex(rows), search: "?view=explore&hcg=10&hst=1" });
  await flush();
  assert.equal(browser.requests.includes("data/local_valuation_index.json"), false);
  assert.equal(browser.element("analysis-local-controls").hidden, true);
  assert.doesNotMatch(browser.element("analysis-rows").innerHTML, /data-local-col="annual_revenue_cagr"/);
  assert.equal(browser.consoleErrors.length, 0);

  const recs = rows.map((r) => ws.analysisRecord(makeCard(r.ticker, r.industry)));
  const validated = vc.validateLocalIndex(makeLocalIndex(rows), SESSION);
  const pubFiltered = ws.filterAndSortAnalysisRows(recs, validated, { filters: { steadyProfitAndOcf: true, minAnnualRevenueCagrPct: "10" }, sortKey: "annual_revenue_cagr", sortDir: "desc" }, { publicationSurface: "PUBLIC" });
  assert.deepEqual(pubFiltered.map((r) => r.ticker), rows.map((r) => r.ticker));

  const cmp = wb.buildComparison([{ ticker: "SYN1", thin: makeCard("SYN1"), detail: makeCard("SYN1") }, { ticker: "SYN2", thin: makeCard("SYN2"), detail: makeCard("SYN2") }], { session: SESSION, localIndex: makeLocalIndex(rows) });
  assert.doesNotMatch(wb.comparisonHtml(cmp, { publicationSurface: "PUBLIC" }), /data-local-compare-group="annual_history"|Nhiều năm/);
  const qr = wb.buildQuickRead("SYN1", makeCard("SYN1"), { localRow: rows[0], session: SESSION });
  assert.equal(wb.quickReadHtml({ quickRead: qr }, { publicationSurface: "PUBLIC" }), "");

  // 360px CSS containment + neutral group header styling
  const wsCss = fs.readFileSync(path.join(root, "assets/css/investment-workspace.css"), "utf8");
  assert.match(wsCss, /\[data-local-filter-group="history"\] \.ws-local-field\s*\{[^}]*grid-column:\s*1 \/ -1/);
  assert.match(wsCss, /@media \(max-width:\s*480px\)[\s\S]*\.ws-local-screen-groups\s*\{[^}]*minmax\(0,\s*1fr\)/);

  const wbCss = fs.readFileSync(path.join(root, "assets/css/investigation-workbench.css"), "utf8");
  assert.match(wbCss, /\.wb-compare-group-row th\s*\{/);
  assert.match(wbCss, /\.wb-local-scroll\s*\{[^}]*max-width:\s*100%;[^}]*overflow-x:\s*auto/);
});

test("10. labels, accessibility, and HTML escaping on history controls and hostile inputs", () => {
  const html = ws.analysisLocalControlsHtml(4, "compact", { filters: { steadyProfitAndOcf: true, minRoePct: "10" }, sortKey: "annual_revenue_cagr", sortDir: "desc" });
  assert.match(html, /data-local-filter-group="history"/);
  assert.match(html, /<label[^>]*for="ws-local-min-hist-cagr"/);
  assert.match(html, /<label[^>]*for="ws-local-hist-steady"/);
  assert.match(html, /data-local-preset="steady_multi_year" aria-pressed="true"/);
  assert.match(html, /Bền qua nhiều năm/);
  assert.doesNotMatch(html, /\b(val-pos|val-neg|text-success|text-danger|tone-positive|tone-adverse|tone-constructive)\b/);
  assert.doesNotMatch(stripTags(html), /\b(mua|bán|dự báo|xếp hạng|chấm điểm|điểm số|score|rank|buy|sell|forecast)\b/i);

  const hostileRow = {
    ticker: "SYN9",
    entity_class: "corporate",
    metrics: {},
    annual_history: {
      first_year: 2021,
      last_year: 2024,
      years: 4,
      revenue_cagr: "<script>alert(1)</script>",
      profit_years: "<img src=x>",
      profit_known_years: 4,
      cash_flow_positive_years: 2,
      cash_flow_known_years: "4",
      debt_to_equity_first: "<b>bad</b>",
      debt_to_equity_last: 0.4,
    },
  };
  const cells = ws.analysisLocalCellsHtml(hostileRow);
  assert.doesNotMatch(cells, /<script|<img|<b>/i);
  assert.match(cells, /data-local-col="annual_revenue_cagr"><span class="cockpit-note">—<\/span><\/td>/);
});
