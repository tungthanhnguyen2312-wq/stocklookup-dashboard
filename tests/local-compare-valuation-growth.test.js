"use strict";
// Private LOCAL valuation & growth block in the company comparison view (?view=compare).
// Uses ONLY invented synthetic tickers (SYN1..SYN7, BNK1, BNK2, BRK1) — never real tickers with private values.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const wb = require(path.join(root, "assets/js/investigation-workbench.js"));
const vc = require(path.join(root, "assets/js/valuation-coverage.js"));

const SESSION = "2026-12-26";

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
}

function makeEntry(ticker, entityClass) {
  return {
    ticker,
    thin: {
      ticker,
      as_of_session: SESSION,
      sector: "Công nghiệp",
      research_action_posture: "WAIT_FOR_CONFIRMATION",
      fundamental: { entity_type: entityClass || "corporate" },
    },
    detail: {
      ticker,
      as_of_session: SESSION,
      sector: "Công nghiệp",
      research_action_posture: "WAIT_FOR_CONFIRMATION",
      fundamental: { entity_type: entityClass || "corporate" },
      valuation: { entity_class: entityClass || "corporate", method_diagnostics: {} },
    },
  };
}

const SYNTHETIC_ROWS = [
  {
    ticker: "SYN1",
    entity_class: "corporate",
    market_cap_vnd: 12000e9,
    reviewed_revenue: { ttm_vnd: 8000e9, ytd_growth: 0.28, ytd_gross_margin: 0.245, prior_ytd_gross_margin: 0.210 },
    metrics: {
      pe_ttm: { value: 11.4, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      pb: { value: 2.35, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      roe_ttm: { value: 0.195, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      roa_ttm: { value: 0.084, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
      ev_sales: { value: 1.65, screen_eligible: true, screen_ineligible_reasons: [], period_end: "2026-Q3" },
    },
  },
  {
    ticker: "SYN2",
    entity_class: "corporate",
    market_cap_vnd: 4500.5e9,
    reviewed_revenue: { ttm_vnd: 3200e9, ytd_growth: 2.5, ytd_gross_margin: 0.18, prior_ytd_gross_margin: 0.20 },
    metrics: {
      pe_ttm: { value: 8.2, screen_eligible: false, screen_ineligible_reasons: ["WARNING:non_recurring_research_candidate"], period_end: "2026-Q3" },
      pb: { value: 1.45, screen_eligible: false, screen_ineligible_reasons: ["BOOK_EQUITY_PERIOD_STALE"], period_end: "2026-Q3" },
      roe_ttm: { value: 0.26, screen_eligible: false, screen_ineligible_reasons: ["WARNING:non_recurring_research_candidate"], period_end: "2026-Q3" },
      roa_ttm: { value: 0.112, screen_eligible: false, screen_ineligible_reasons: ["WARNING:non_recurring_research_candidate"], period_end: "2026-Q3" },
      ev_sales: { value: 1.10, screen_eligible: false, screen_ineligible_reasons: ["EV_NCI_UNRESOLVED"], period_end: "2026-Q3" },
    },
  },
  {
    ticker: "SYN3",
    entity_class: "corporate",
    market_cap_vnd: null,
    reviewed_revenue: { ttm_vnd: null, ytd_growth: null, ytd_gross_margin: 0.22 },
    metrics: {
      pe_ttm: { value: null, screen_eligible: false, period_end: "2026-Q3" },
      pb: { value: 1.2, period_end: "2026-Q3" },
    },
  },
  {
    ticker: "SYN4",
    entity_class: "corporate",
    market_cap_vnd: 7500e9,
    reviewed_revenue: { ttm_vnd: 5100e9, ytd_growth: -0.085, ytd_gross_margin: 0.15, prior_ytd_gross_margin: 0.15 },
    metrics: {
      pe_ttm: { value: 14.2, screen_eligible: true, period_end: "2026-Q2" },
      pb: { value: 1.80, screen_eligible: true, period_end: "2026-Q2" },
      roe_ttm: { value: 0.132, screen_eligible: true, period_end: "2026-Q2" },
      roa_ttm: { value: 0.061, screen_eligible: true, period_end: "2026-Q2" },
      ev_sales: { value: 1.40, screen_eligible: true, period_end: "2026-Q2" },
    },
  },
  {
    ticker: "SYN5",
    entity_class: "corporate",
    market_cap_vnd: 6100e9,
    reviewed_revenue: { ttm_vnd: 4200e9, fiscal_months: 6, fiscal_growth: 0.145 },
    metrics: {
      pe_ttm: { value: 10.5, screen_eligible: true, period_end: "2026-Q3" },
      pb: { value: 1.90, screen_eligible: true, period_end: "2026-Q3" },
      roe_ttm: { value: 0.18, screen_eligible: true, period_end: "2026-Q3" },
      roa_ttm: { value: 0.075, screen_eligible: true, period_end: "2026-Q3" },
      ev_sales: { value: 1.50, screen_eligible: true, period_end: "2026-Q3" },
    },
  },
  {
    ticker: "SYN7",
    entity_class: "corporate",
    market_cap_vnd: 3300e9,
    reviewed_revenue: { ttm_vnd: 2100e9, fiscal_months: 3, fiscal_growth: 2.5 },
    metrics: {
      pe_ttm: { value: 9.8, screen_eligible: true, period_end: "2026-Q3" },
    },
  },
  {
    ticker: "BNK1",
    entity_class: "bank",
    market_cap_vnd: 50000e9,
    metrics: {
      pe_ttm: { value: 9.5, screen_eligible: true, period_end: "2026-Q3" },
      pb: { value: 1.62, screen_eligible: true, period_end: "2026-Q3" },
      roe_ttm: { value: 0.21, screen_eligible: true, period_end: "2026-Q3" },
      roa_ttm: { value: 0.021, screen_eligible: true, period_end: "2026-Q3" },
    },
  },
  {
    ticker: "BNK2",
    entity_class: "bank",
    market_cap_vnd: 42000e9,
    metrics: {
      pe_ttm: { value: 8.8, screen_eligible: true, period_end: "2026-Q3" },
      pb: { value: 1.48, screen_eligible: true, period_end: "2026-Q3" },
      roe_ttm: { value: 0.19, screen_eligible: true, period_end: "2026-Q3" },
      roa_ttm: { value: 0.019, screen_eligible: true, period_end: "2026-Q3" },
    },
  },
  {
    ticker: "BRK1",
    entity_class: "securities",
    market_cap_vnd: 18000e9,
    metrics: {
      pe_ttm: { value: 15.1, screen_eligible: true, period_end: "2026-Q3" },
      pb: { value: 1.95, screen_eligible: true, period_end: "2026-Q3" },
      roe_ttm: { value: 0.14, screen_eligible: true, period_end: "2026-Q3" },
      roa_ttm: { value: 0.052, screen_eligible: true, period_end: "2026-Q3" },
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

function rowSlice(html, rowId) {
  const m = html.match(new RegExp(`<tr data-local-compare-row="${rowId}"[\\s\\S]*?<\\/tr>`));
  return m ? m[0] : "";
}

test("normal comparison renders ONE valuation & growth block at the top with all 9 rows and neutral styling", () => {
  const cmp = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], {
    session: SESSION,
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  assert.equal(cmp.localValuation.ok, true);
  assert.equal(cmp.localValuation.mixedPeriods, false);
  assert.equal(cmp.localValuation.bankOrBrokerWithCompany, false);

  const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
  const localPos = html.indexOf('data-compare-local-valuation="true"');
  const producerPos = html.indexOf("Tư thế của Producer (đặt cạnh nhau)");
  assert.ok(localPos > 0, "expected local valuation block");
  assert.ok(localPos < producerPos, "block must appear at the top of the comparison result, before Producer state");
  assert.equal((html.match(/data-compare-local-valuation="true"/g) || []).length, 1, "exactly ONE block");

  const block = html.slice(localPos, html.indexOf("</section>", localPos));
  const text = stripTags(block);
  assert.match(text, /Định giá và tăng trưởng/);

  const rowIds = [...block.matchAll(/data-local-compare-row="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(rowIds, [
    "market_cap_vnd",
    "pe_ttm",
    "pb",
    "roe_ttm",
    "roa_ttm",
    "ev_sales",
    "ttm_revenue_vnd",
    "ytd_growth",
    "ytd_gross_margin",
  ]);
  for (const label of [
    "Vốn hóa (tỷ đồng)",
    "P/E",
    "P/B",
    "ROE",
    "ROA",
    "EV/Doanh thu",
    "Doanh thu 4 quý (tỷ đồng)",
    "Doanh thu 9 tháng so với cùng kỳ",
    "Biên lãi gộp 9 tháng",
  ]) {
    assert.ok(text.includes(label), `missing row label: ${label}`);
  }

  assert.match(stripTags(rowSlice(block, "market_cap_vnd")), /12\.000.*4\.500,5/);
  assert.match(stripTags(rowSlice(block, "pe_ttm")), /11,4.*8,2/);
  assert.match(stripTags(rowSlice(block, "pb")), /2,35.*1,45/);
  assert.match(stripTags(rowSlice(block, "roe_ttm")), /19,5%.*26,0%/);
  assert.match(stripTags(rowSlice(block, "roa_ttm")), /8,4%.*11,2%/);
  assert.match(stripTags(rowSlice(block, "ev_sales")), /1,65×.*1,10×/);
  assert.match(stripTags(rowSlice(block, "ttm_revenue_vnd")), /8\.000.*3\.200/);
  // Growth > 200% renders as "gấp X lần".
  assert.match(stripTags(rowSlice(block, "ytd_growth")), /\+28,0%.*gấp 3,5 lần/);
  assert.match(stripTags(rowSlice(block, "ytd_gross_margin")), /24,5%.*\+3,5 điểm %.*18,0%.*-2,0 điểm %/);

  // No mixed-period or financial-mix notes when not triggered.
  assert.doesNotMatch(block, /data-compare-mixed-periods/);
  assert.doesNotMatch(block, /data-compare-financial-mix/);
  // No best/worst colours, no score, no buy/sell wording.
  assert.doesNotMatch(block, /\b(val-pos|val-neg|text-success|text-danger|bg-success|bg-danger|tone-positive|tone-adverse)\b/);
  assert.doesNotMatch(text, /\b(mua|bán|xếp hạng|chấm điểm|điểm số|tốt nhất|kém nhất|score|rank|buy|sell|best|worst)\b/i);
});

test("ineligible metrics show 'Tham khảo' mark and eligible metrics do not", () => {
  const cmp = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], {
    session: SESSION,
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
  for (const rowId of ["pe_ttm", "pb", "roe_ttm", "roa_ttm", "ev_sales"]) {
    const rowHtml = rowSlice(html, rowId);
    const tds = [...rowHtml.matchAll(/<td[\s\S]*?<\/td>/g)].map((m) => m[0]);
    assert.equal(tds.length, 2, rowId);
    // SYN1 is eligible -> no Tham khảo.
    assert.match(tds[0], /data-screen-eligible="true"/, rowId);
    assert.doesNotMatch(tds[0], /Tham khảo/, rowId);
    // SYN2 has screen_eligible: false -> same Tham khảo mark as #analysis-table.
    assert.match(tds[1], /data-screen-eligible="false"/, rowId);
    assert.match(tds[1], /<div class="cockpit-note">Tham khảo<\/div>/, rowId);
  }
});

test("missing values render as '—', never 0, and missing metrics do not carry 'Tham khảo'", () => {
  // SYN3 has missing/partial fields; SYN6 is absent from local_valuation_index completely.
  const cmp = wb.buildComparison([makeEntry("SYN3"), makeEntry("SYN6")], {
    session: SESSION,
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
  const localPos = html.indexOf('data-compare-local-valuation="true"');
  const block = html.slice(localPos, html.indexOf("</section>", localPos));

  // SYN6 column: all 9 rows must be "—" and never 0.
  for (const row of cmp.localValuation.rows) {
    assert.equal(row.cells[1].valueText, "—", `SYN6 ${row.id}`);
    assert.equal(row.cells[1].note, "", `SYN6 ${row.id} note`);
  }
  // SYN3 pe_ttm has value: null and screen_eligible: false -> "—" without "Tham khảo".
  const peRow = rowSlice(block, "pe_ttm");
  assert.doesNotMatch(peRow, /Tham khảo/);
  assert.equal((peRow.match(/>—</g) || []).length, 2);
  // SYN3 pb has value: 1.2 without screen_eligible -> fails closed to "Tham khảo".
  const pbRow = rowSlice(block, "pb");
  assert.match(pbRow, /1,20<\/span><div class="cockpit-note">Tham khảo<\/div>/);
  // SYN3 gross margin has current 22.0% and missing prior -> value shown, no delta.
  const gmRow = rowSlice(block, "ytd_gross_margin");
  assert.match(stripTags(gmRow), /22,0%/);
  assert.doesNotMatch(gmRow, /điểm %/);
  // Missing cells never render as 0.
  assert.doesNotMatch(stripTags(rowSlice(block, "market_cap_vnd")), /\b0\b/);
  assert.doesNotMatch(stripTags(rowSlice(block, "ttm_revenue_vnd")), /\b0\b/);
  assert.doesNotMatch(stripTags(rowSlice(block, "ytd_growth")), /\b0\b|0,0%/);
});

test("mixed period_end shows one plain line under the table and escapes hostile period text", () => {
  const cmp = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN4")], {
    session: SESSION,
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  assert.equal(cmp.localValuation.mixedPeriods, true);
  const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
  const match = html.match(/<p[^>]*data-compare-mixed-periods="true"[^>]*>([\s\S]*?)<\/p>/);
  assert.ok(match, "expected mixed periods note under table");
  assert.match(stripTags(match[1]), /SYN1: 2026-Q3/);
  assert.match(stripTags(match[1]), /SYN4: 2026-Q2/);

  // Hostile period string is escaped.
  const hostileIndex = {
    ...SYNTHETIC_LOCAL_INDEX,
    rows: [
      SYNTHETIC_ROWS[0],
      {
        ...SYNTHETIC_ROWS[3],
        metrics: {
          pe_ttm: { value: 12.0, screen_eligible: true, period_end: '<img src=x onerror="alert(1)">' },
        },
      },
    ],
  };
  const xssHtml = wb.comparisonHtml(
    wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN4")], { session: SESSION, localIndex: hostileIndex }),
    { publicationSurface: "LOCAL" }
  );
  assert.doesNotMatch(xssHtml, /<img/);
  assert.match(xssHtml, /&lt;img/);
});

test("other fiscal year shows fiscal_growth as 'N tháng đầu năm tài chính', never as nine-month", () => {
  const cmp = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN5"), makeEntry("SYN7")], {
    session: SESSION,
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
  const growthRow = rowSlice(html, "ytd_growth");
  const tds = [...growthRow.matchAll(/<td[\s\S]*?<\/td>/g)].map((m) => m[0]);
  assert.equal(tds.length, 3);

  // SYN1: normal 9-month ytd_growth.
  assert.match(tds[0], /data-growth-basis="ytd"/);
  assert.match(stripTags(tds[0]), /\+28,0%/);
  assert.doesNotMatch(stripTags(tds[0]), /đầu năm tài chính/);

  // SYN5: fiscal_months 6, fiscal_growth 0.145 -> "+14,5%" + "6 tháng đầu năm tài chính".
  assert.match(tds[1], /data-growth-basis="fiscal"/);
  assert.match(tds[1], /data-fiscal-months="6"/);
  assert.match(stripTags(tds[1]), /\+14,5%.*6 tháng đầu năm tài chính/);

  // SYN7: fiscal_months 3, fiscal_growth 2.5 -> "gấp 3,5 lần" + "3 tháng đầu năm tài chính".
  assert.match(tds[2], /data-growth-basis="fiscal"/);
  assert.match(tds[2], /data-fiscal-months="3"/);
  assert.match(stripTags(tds[2]), /gấp 3,5 lần.*3 tháng đầu năm tài chính/);

  // Gross margin for non-calendar companies (absent) renders as "—".
  const gmRow = rowSlice(html, "ytd_gross_margin");
  const gmTds = [...gmRow.matchAll(/<td[\s\S]*?<\/td>/g)].map((m) => m[0]);
  assert.match(gmTds[1], />—</);
  assert.match(gmTds[2], />—</);
});

test("bank or broker next to ordinary company shows one line noting P/E, P/B comparable and revenue rows not", () => {
  for (const [finTicker, finClass] of [["BNK1", "bank"], ["BRK1", "securities"]]) {
    const cmp = wb.buildComparison([makeEntry(finTicker, finClass), makeEntry("SYN1", "corporate")], {
      session: SESSION,
      localIndex: SYNTHETIC_LOCAL_INDEX,
    });
    assert.equal(cmp.localValuation.bankOrBrokerWithCompany, true, finTicker);
    const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
    const match = html.match(/<p[^>]*data-compare-financial-mix="true"[^>]*>([\s\S]*?)<\/p>/);
    assert.ok(match, `${finTicker} vs SYN1 should render financial mix note`);
    const note = stripTags(match[1]);
    assert.match(note, /P\/E.*P\/B/);
    assert.match(note, /doanh thu.*không/i);
  }

  // Two banks or bank + broker (no ordinary company) do NOT trigger the line.
  for (const pair of [[["BNK1", "bank"], ["BNK2", "bank"]], [["BNK1", "bank"], ["BRK1", "securities"]]]) {
    const cmp = wb.buildComparison(pair.map(([t, cls]) => makeEntry(t, cls)), {
      session: SESSION,
      localIndex: SYNTHETIC_LOCAL_INDEX,
    });
    assert.equal(cmp.localValuation.bankOrBrokerWithCompany, false);
    const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
    assert.doesNotMatch(html, /data-compare-financial-mix/);
  }
});

test("wrong session or invalid local index never renders the private block", () => {
  const badIndices = [
    null,
    { ...SYNTHETIC_LOCAL_INDEX, session: "2026-12-25" },
    { ...SYNTHETIC_LOCAL_INDEX, status: "UNAVAILABLE" },
    { ...SYNTHETIC_LOCAL_INDEX, publication_surface: "PUBLIC" },
    { ...SYNTHETIC_LOCAL_INDEX, contract_version: "other/v0" },
    vc.validateLocalIndex(SYNTHETIC_LOCAL_INDEX, "2026-12-25"),
  ];
  const baseline = wb.comparisonHtml(
    wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], { session: SESSION }),
    { publicationSurface: "LOCAL" }
  );
  for (const bad of badIndices) {
    const cmp = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], {
      session: SESSION,
      localIndex: bad,
    });
    assert.equal(cmp.localValuation, null);
    const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
    assert.equal(html, baseline);
    assert.doesNotMatch(html, /Định giá và tăng trưởng/);
  }
});

test("PUBLIC surface never renders the private block even if a valid local index is supplied", () => {
  const cmpWithLocal = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], {
    session: SESSION,
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  const cmpWithoutLocal = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], {
    session: SESSION,
  });
  const pubWith = wb.comparisonHtml(cmpWithLocal, { publicationSurface: "PUBLIC" });
  const pubWithout = wb.comparisonHtml(cmpWithoutLocal, { publicationSurface: "PUBLIC" });
  assert.equal(pubWith, pubWithout);
  assert.doesNotMatch(pubWith, /Định giá và tăng trưởng/);
  assert.doesNotMatch(pubWith, /12\.000|11,4|19,5%|gấp 3,5 lần/);
});

function createCompareBrowser({ surface, initialTickers, localIndexResolver, localIndexOnWindow, detailResolver }) {
  const requests = [];
  const consoleErrors = [];
  const nodes = {};
  const makeEl = (id) => {
    const listeners = {};
    const el = {
      id,
      style: {},
      dataset: {},
      hidden: false,
      value: "",
      checked: false,
      innerHTML: "",
      textContent: "",
      childElementCount: 0,
      classList: { toggle() {}, add() {}, remove() {} },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      dispatch(type, event) { (listeners[type] || []).forEach((fn) => fn(event || { target: el })); },
      removeAttribute() {},
      setAttribute() {},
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

  const tickers = ["SYN1", "SYN2", "SYN3", "SYN4", "SYN5", "SYN6", "BNK1", "BRK1"];
  const cards = {};
  for (const ticker of tickers) {
    const entityClass = ticker === "BNK1" ? "bank" : ticker === "BRK1" ? "securities" : "corporate";
    cards[ticker] = {
      ticker,
      as_of_session: SESSION,
      sector: "Công nghiệp",
      research_action_posture: "WAIT_FOR_CONFIRMATION",
      fundamental: { entity_type: entityClass },
    };
  }

  let currentUrl = `https://example.invalid/investment-workspace.html?view=compare&tickers=${initialTickers}`;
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
    console: { log() {}, warn() {}, error: (...args) => consoleErrors.push(args.join(" ")) },
    BUILD_INFO: { publication_surface: surface, market_session: SESSION },
    LOCAL_VALUATION_INDEX: localIndexOnWindow || undefined,
    location: locationObj,
    history: {
      replaceState(_state, _title, nextUrl) {
        if (nextUrl) currentUrl = new URL(nextUrl, currentUrl).toString();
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
      if (url === "data/local_valuation_index.json") {
        const doc = typeof localIndexResolver === "function" ? await localIndexResolver() : localIndexResolver;
        return doc ? { ok: true, json: async () => doc } : { ok: false, status: 404 };
      }
      return { ok: false, status: 404 };
    },
  });
  ctx.window = ctx;
  ctx.VSWorkspaceReadModel = {
    async getTickerDetail(t) {
      if (typeof detailResolver === "function") return detailResolver(t, cards[t]);
      return { status: "ok", card: { ...cards[t], valuation: { entity_class: cards[t].fundamental.entity_type, method_diagnostics: {} } } };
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
  return {
    ctx,
    element,
    requests,
    consoleErrors,
    setCompareTickers(nextTickers) {
      currentUrl = `https://example.invalid/investment-workspace.html?view=compare&tickers=${nextTickers}`;
      ctx.VSInvestigationWorkbench.renderView("compare");
    },
  };
}

async function flush() {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
}

test("late loading: index arriving after comparison is drawn inserts the block once via shared loader", async () => {
  let resolveLocal;
  const deferredLocal = new Promise((resolve) => { resolveLocal = resolve; });
  const { element, requests, consoleErrors } = createCompareBrowser({
    surface: "LOCAL",
    initialTickers: "SYN1,SYN2",
    localIndexResolver: () => deferredLocal,
  });
  await flush();

  // Comparison is already drawn even while local index is still pending.
  const before = element("wb-compare-result").innerHTML;
  assert.match(before, /So sánh SYN1, SYN2/);
  assert.doesNotMatch(before, /Định giá và tăng trưởng/);
  assert.equal(requests.filter((u) => u === "data/local_valuation_index.json").length, 1);

  // Now the private index arrives late.
  resolveLocal(SYNTHETIC_LOCAL_INDEX);
  await flush();

  const after = element("wb-compare-result").innerHTML;
  assert.match(after, /Định giá và tăng trưởng/);
  assert.match(after, /12\.000/);
  assert.match(after, /gấp 3,5 lần/);
  assert.equal((after.match(/data-compare-local-valuation="true"/g) || []).length, 1);
  // Shared loader: still only one fetch of local_valuation_index.json.
  assert.equal(requests.filter((u) => u === "data/local_valuation_index.json").length, 1);
  assert.equal(consoleErrors.length, 0);
});

test("changing companies quickly never renders the previous companies' valuation block", async () => {
  let resolveLocal;
  const deferredLocal = new Promise((resolve) => { resolveLocal = resolve; });
  const detailResolvers = {};
  const browser = createCompareBrowser({
    surface: "LOCAL",
    initialTickers: "SYN1,SYN2",
    localIndexResolver: () => deferredLocal,
    detailResolver(t, thin) {
      if (t === "SYN1" || t === "SYN2") {
        return new Promise((resolve) => {
          detailResolvers[t] = () => resolve({
            status: "ok",
            card: { ...thin, valuation: { entity_class: "corporate", method_diagnostics: {} } },
          });
        });
      }
      return Promise.resolve({
        status: "ok",
        card: { ...thin, valuation: { entity_class: "corporate", method_diagnostics: {} } },
      });
    },
  });
  await flush();

  // Before SYN1/SYN2 details or local index finish, user quickly switches to SYN4,SYN5.
  browser.setCompareTickers("SYN4,SYN5");
  await flush();

  // SYN4,SYN5 is drawn first without local block; now resolve the stale SYN1,SYN2 details and late local index.
  assert.match(browser.element("wb-compare-result").innerHTML, /So sánh SYN4, SYN5/);
  if (detailResolvers.SYN1) detailResolvers.SYN1();
  if (detailResolvers.SYN2) detailResolvers.SYN2();
  resolveLocal(SYNTHETIC_LOCAL_INDEX);
  await flush();

  const html = browser.element("wb-compare-result").innerHTML;
  assert.match(html, /So sánh SYN4, SYN5/);
  assert.match(html, /Định giá và tăng trưởng/);
  assert.match(html, /7\.500/);
  assert.match(html, /6 tháng đầu năm tài chính/);
  assert.match(html, /data-compare-mixed-periods="true"/);
  // Must NOT contain the abandoned SYN1,SYN2 tickers or values.
  assert.doesNotMatch(html, /SYN1|SYN2|12\.000|gấp 3,5 lần/);
  assert.equal(browser.requests.filter((u) => u === "data/local_valuation_index.json").length, 1);
  assert.equal(browser.consoleErrors.length, 0);
});

test("PUBLIC comparison page stays unchanged: no private fetch, no block, no console errors", async () => {
  const { element, requests, consoleErrors } = createCompareBrowser({
    surface: "PUBLIC",
    initialTickers: "SYN1,SYN2",
    localIndexResolver: SYNTHETIC_LOCAL_INDEX,
    localIndexOnWindow: SYNTHETIC_LOCAL_INDEX,
  });
  await flush();

  assert.equal(requests.includes("data/local_valuation_index.json"), false);
  const html = element("wb-compare-result").innerHTML;
  assert.match(html, /So sánh SYN1, SYN2/);
  assert.doesNotMatch(html, /Định giá và tăng trưởng/);
  assert.doesNotMatch(html, /data-compare-local-valuation/);
  assert.equal(consoleErrors.length, 0);
});

test("LOCAL comparison page with missing or wrong-session private index stays unchanged without errors", async () => {
  for (const bad of [null, { ...SYNTHETIC_LOCAL_INDEX, session: "2026-12-25" }]) {
    const { element, consoleErrors } = createCompareBrowser({
      surface: "LOCAL",
      initialTickers: "SYN1,SYN2",
      localIndexResolver: bad,
    });
    await flush();
    const html = element("wb-compare-result").innerHTML;
    assert.match(html, /So sánh SYN1, SYN2/);
    assert.doesNotMatch(html, /Định giá và tăng trưởng/);
    assert.equal(consoleErrors.length, 0);
  }
});

test("LOCAL comparison page also accepts window.LOCAL_VALUATION_INDEX when JSON returns 404", async () => {
  const { element, consoleErrors } = createCompareBrowser({
    surface: "LOCAL",
    initialTickers: "SYN1,BNK1",
    localIndexResolver: null,
    localIndexOnWindow: SYNTHETIC_LOCAL_INDEX,
  });
  await flush();
  const html = element("wb-compare-result").innerHTML;
  assert.match(html, /Định giá và tăng trưởng/);
  assert.match(html, /data-compare-financial-mix="true"/);
  assert.equal(consoleErrors.length, 0);
});

test("mobile 375px layout keeps comparison table scrollable inside its own box with sticky first column", () => {
  const css = fs.readFileSync(path.join(root, "assets/css/investigation-workbench.css"), "utf8");
  assert.match(css, /#ws-view-compare[\s\S]*\.wb-local-valuation\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%/);
  assert.match(css, /\.wb-local-scroll\s*\{[^}]*max-width:\s*100%;[^}]*overflow-x:\s*auto/);
  assert.match(css, /\.wb-table\.wb-local-table\s*\{[^}]*min-width:\s*100%/);
  assert.match(css, /\.wb-local-table th\.wb-sticky-col\s*\{[^}]*position:\s*sticky;[^}]*left:\s*0/);
  assert.match(css, /\.wb-local-table tbody th\.wb-sticky-col\s*\{[^}]*top:\s*auto/);
  assert.match(css, /@media \(max-width:\s*480px\)[\s\S]*\.wb-local-table th\.wb-sticky-col\s*\{[^}]*white-space:\s*normal/);
});
