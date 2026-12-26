"use strict";
// Private LOCAL debt and operating cash flow screening (#analysis-table) & comparison (?view=compare).
// Uses ONLY invented synthetic tickers (SYN1..SYN8, BNK1, BNK2) — never real tickers or real data.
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

function rowSlice(html, rowId) {
  const m = html.match(new RegExp(`<tr data-local-compare-row="${rowId}"[\\s\\S]*?<\\/tr>`));
  return m ? m[0] : "";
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

function makeAnalysisRecs(tickers) {
  return tickers.map((t) => ws.analysisRecord({ ticker: t, sector: "Công nghiệp", research_action_posture: "WAIT_FOR_CONFIRMATION" }));
}

const SYNTHETIC_ROWS = [
  {
    // Cash-rich (negative net debt), positive OCF >= 50% PBT, 9 months.
    ticker: "SYN1",
    entity_class: "corporate",
    market_cap_vnd: 12000e9,
    reviewed_revenue: { ttm_vnd: 8000e9, ytd_growth: 0.25, ytd_gross_margin: 0.28, prior_ytd_gross_margin: 0.24 },
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 9,
      total_debt_vnd: 400e9,
      cash_vnd: 1500e9,
      net_debt_to_equity: -0.184,
      operating_cash_flow_vnd: 950.5e9,
      pbt_vnd: 1200e9,
    },
    metrics: {
      pe_ttm: { value: 10.5, screen_eligible: true, period_end: "2026-Q3" },
      pb: { value: 1.95, screen_eligible: true, period_end: "2026-Q3" },
      roe_ttm: { value: 0.21, screen_eligible: true, period_end: "2026-Q3" },
      roa_ttm: { value: 0.11, screen_eligible: true, period_end: "2026-Q3" },
      ev_sales: { value: 1.35, screen_eligible: true, period_end: "2026-Q3" },
    },
  },
  {
    // Moderate debt (35.0%), OCF exactly 50% PBT, 6 months fiscal year.
    ticker: "SYN2",
    entity_class: "corporate",
    market_cap_vnd: 7500e9,
    reviewed_revenue: { ttm_vnd: 5200e9, fiscal_months: 6, fiscal_growth: 0.14 },
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 6,
      total_debt_vnd: 2100e9,
      cash_vnd: 700e9,
      net_debt_to_equity: 0.35,
      operating_cash_flow_vnd: 300e9,
      pbt_vnd: 600e9,
    },
    metrics: {
      pe_ttm: { value: 13.2, screen_eligible: true, period_end: "2026-Q3" },
      pb: { value: 1.60, screen_eligible: true, period_end: "2026-Q3" },
      roe_ttm: { value: 0.16, screen_eligible: true, period_end: "2026-Q3" },
      ev_sales: { value: 1.80, screen_eligible: true, period_end: "2026-Q3" },
    },
  },
  {
    // High debt (125.0%), positive OCF but < 50% PBT, 12 months fiscal year.
    ticker: "SYN3",
    entity_class: "corporate",
    market_cap_vnd: 4800e9,
    reviewed_revenue: { ttm_vnd: 4100e9, ytd_growth: 0.12, ytd_gross_margin: 0.19, prior_ytd_gross_margin: 0.20 },
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 12,
      total_debt_vnd: 5000e9,
      cash_vnd: 500e9,
      net_debt_to_equity: 1.25,
      operating_cash_flow_vnd: 120e9,
      pbt_vnd: 500e9,
    },
    metrics: {
      pe_ttm: { value: 9.0, screen_eligible: false, period_end: "2026-Q3" },
      roe_ttm: { value: 0.18, screen_eligible: false, period_end: "2026-Q3" },
    },
  },
  {
    // Negative equity -> net_debt_to_equity is null; negative OCF, negative PBT, 3 months.
    ticker: "SYN4",
    entity_class: "corporate",
    market_cap_vnd: 1500e9,
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 3,
      total_debt_vnd: 1800e9,
      cash_vnd: 100e9,
      net_debt_to_equity: null,
      operating_cash_flow_vnd: -150e9,
      pbt_vnd: -400e9,
    },
    metrics: {
      pe_ttm: { value: null, screen_eligible: false, period_end: "2026-Q3" },
    },
  },
  {
    // Null operating_cash_flow_vnd, zero net debt (0.0%), 6 months (must NOT show "6 tháng" on missing OCF).
    ticker: "SYN5",
    entity_class: "corporate",
    market_cap_vnd: 3100e9,
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 6,
      total_debt_vnd: 300e9,
      cash_vnd: 300e9,
      net_debt_to_equity: 0,
      operating_cash_flow_vnd: null,
      pbt_vnd: 250e9,
    },
    metrics: {
      pe_ttm: { value: 14.0, screen_eligible: true, period_end: "2026-Q3" },
    },
  },
  {
    // Positive OCF, but PBT <= 0 (loss-making company): must pass positive OCF but FAIL OCF >= 50% PBT!
    ticker: "SYN6",
    entity_class: "corporate",
    market_cap_vnd: 2200e9,
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 9,
      total_debt_vnd: 0,
      cash_vnd: 200e9,
      net_debt_to_equity: -0.05,
      operating_cash_flow_vnd: 80e9,
      pbt_vnd: -50e9,
    },
    metrics: {
      pe_ttm: { value: 12.0, screen_eligible: true, period_end: "2026-Q3" },
    },
  },
  {
    // Bank: no reviewed_debt object at all.
    ticker: "BNK1",
    entity_class: "bank",
    market_cap_vnd: 45000e9,
    metrics: {
      pe_ttm: { value: 8.5, screen_eligible: true, period_end: "2026-Q3" },
      pb: { value: 1.45, screen_eligible: true, period_end: "2026-Q3" },
      roe_ttm: { value: 0.20, screen_eligible: true, period_end: "2026-Q3" },
    },
  },
  {
    // Second bank: no reviewed_debt object at all.
    ticker: "BNK2",
    entity_class: "bank",
    market_cap_vnd: 38000e9,
    metrics: {
      pe_ttm: { value: 7.9, screen_eligible: true, period_end: "2026-Q3" },
      pb: { value: 1.32, screen_eligible: true, period_end: "2026-Q3" },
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

const SYNTHETIC_INDEX_NO_DEBT = {
  contract_version: "private_local_valuation_index/v1",
  publication_surface: "LOCAL",
  session: SESSION,
  status: "AVAILABLE",
  rows: SYNTHETIC_ROWS.map(({ reviewed_debt, ...rest }) => rest),
};

test("debt and cash flow formatters handle values, negative net debt, zero, null equity, null OCF and other months", () => {
  // Net debt / equity
  const pos = ws.formatLocalNetDebtToEquity(0.425);
  assert.equal(pos.missing, false);
  assert.equal(pos.cashRich, false);
  assert.equal(pos.valueText, "42,5%");
  assert.equal(pos.note, "");

  const zero = ws.formatLocalNetDebtToEquity(0);
  assert.equal(zero.missing, false);
  assert.equal(zero.cashRich, false);
  assert.equal(zero.valueText, "0,0%");
  assert.equal(zero.note, "");

  const negZero = ws.formatLocalNetDebtToEquity(-0);
  assert.equal(negZero.cashRich, false);
  assert.equal(negZero.valueText, "0,0%");

  const cashRich = ws.formatLocalNetDebtToEquity(-0.184);
  assert.equal(cashRich.missing, false);
  assert.equal(cashRich.cashRich, true);
  assert.equal(cashRich.valueText, "Dư tiền");
  assert.equal(cashRich.note, "-18,4%");

  for (const bad of [null, undefined, Number.NaN, "0.2"]) {
    const m = ws.formatLocalNetDebtToEquity(bad);
    assert.equal(m.missing, true);
    assert.equal(m.valueText, "—");
    assert.equal(m.note, "");
  }

  // Operating cash flow + flow_months
  const ocf9 = ws.formatLocalOperatingCashFlow(950.5e9, 9);
  assert.equal(ocf9.missing, false);
  assert.equal(ocf9.valueText, "950,5 tỷ");
  assert.equal(ocf9.note, "");

  const ocf6 = ws.formatLocalOperatingCashFlow(300e9, 6);
  assert.equal(ocf6.valueText, "300 tỷ");
  assert.equal(ocf6.note, "6 tháng");

  const ocf3 = ws.formatLocalOperatingCashFlow(-150e9, 3);
  assert.equal(ocf3.valueText, "-150 tỷ");
  assert.equal(ocf3.note, "3 tháng");

  const ocf12 = ws.formatLocalOperatingCashFlow(120e9, 12);
  assert.equal(ocf12.valueText, "120 tỷ");
  assert.equal(ocf12.note, "12 tháng");

  const ocfNull = ws.formatLocalOperatingCashFlow(null, 6);
  assert.equal(ocfNull.missing, true);
  assert.equal(ocfNull.valueText, "—");
  assert.equal(ocfNull.note, "");

  const ocfHostileMonths = ws.formatLocalOperatingCashFlow(100e9, "<script>alert(1)</script>");
  assert.equal(ocfHostileMonths.valueText, "100 tỷ");
  assert.equal(ocfHostileMonths.note, "");

  // Billions formatter avoids -0
  assert.equal(ws.formatLocalBillionsVnd(-1e6), "0");
  assert.equal(ws.formatLocalBillionsVnd(null), "—");
});

test("screening cells render debt & cash flow accurately with neutral styling (no judging colours)", () => {
  const syn1Html = ws.analysisLocalCellsHtml(SYNTHETIC_ROWS[0]);
  assert.match(syn1Html, /data-local-col="net_debt_to_equity" data-cash-rich="true"><span class="">Dư tiền<\/span><div class="cockpit-note">-18,4%<\/div>/);
  assert.match(syn1Html, /data-local-col="operating_cash_flow_vnd" data-flow-months="9"><span class="">950,5 tỷ<\/span><\/td>/);

  // SYN2: 35,0% and 300 tỷ with "6 tháng"
  const syn2Html = ws.analysisLocalCellsHtml(SYNTHETIC_ROWS[1]);
  assert.match(syn2Html, /data-local-col="net_debt_to_equity"><span class="">35,0%<\/span><\/td>/);
  assert.match(syn2Html, /data-local-col="operating_cash_flow_vnd" data-flow-months="6"><span class="">300 tỷ<\/span><div class="cockpit-note">6 tháng<\/div>/);

  // SYN4: null equity -> "—", negative OCF -150 tỷ + "3 tháng"
  const syn4Html = ws.analysisLocalCellsHtml(SYNTHETIC_ROWS[3]);
  assert.match(syn4Html, /data-local-col="net_debt_to_equity"><span class="cockpit-note">—<\/span><\/td>/);
  assert.match(syn4Html, /data-local-col="operating_cash_flow_vnd" data-flow-months="3"><span class="">-150 tỷ<\/span><div class="cockpit-note">3 tháng<\/div>/);

  // SYN5: 0,0% and null OCF -> "—" without "6 tháng"
  const syn5Html = ws.analysisLocalCellsHtml(SYNTHETIC_ROWS[4]);
  assert.match(syn5Html, /data-local-col="net_debt_to_equity"><span class="">0,0%<\/span><\/td>/);
  assert.match(syn5Html, /data-local-col="operating_cash_flow_vnd"><span class="cockpit-note">—<\/span><\/td>/);
  assert.doesNotMatch(syn5Html, /6 tháng/);

  // BNK1: no reviewed_debt -> both cells "—"
  const bnk1Html = ws.analysisLocalCellsHtml(SYNTHETIC_ROWS[6]);
  assert.match(bnk1Html, /data-local-col="net_debt_to_equity"><span class="cockpit-note">—<\/span><\/td>/);
  assert.match(bnk1Html, /data-local-col="operating_cash_flow_vnd"><span class="cockpit-note">—<\/span><\/td>/);

  // No judging colours on the two new debt/cash-flow columns across all rows.
  for (const row of SYNTHETIC_ROWS) {
    const html = ws.analysisLocalCellsHtml(row);
    const debtCells = html.slice(html.indexOf('data-local-col="net_debt_to_equity"'));
    assert.doesNotMatch(debtCells, /\b(val-pos|val-neg|text-success|text-danger|bg-success|bg-danger|tone-positive|tone-adverse)\b/, row.ticker);
  }
});

test("filter area groups into 'Định giá', 'Tăng trưởng', 'Nợ và dòng tiền' with neutral plain Vietnamese wording", () => {
  const html = ws.analysisLocalControlsHtml(8);
  const text = stripTags(html);

  assert.match(html, /data-local-filter-group="valuation"[\s\S]*Định giá/);
  assert.match(html, /data-local-filter-group="growth"[\s\S]*Tăng trưởng/);
  assert.match(html, /data-local-filter-group="debt"[\s\S]*Nợ và dòng tiền/);
  assert.match(text, /Nợ ròng\/Vốn tối đa/);
  assert.match(text, /Dòng tiền kinh doanh dương/);
  assert.match(text, /Dòng tiền kinh doanh ≥ 50% lợi nhuận trước thuế/);
  assert.doesNotMatch(text, /\b(mua|bán|xếp hạng|chấm điểm|điểm số|tốt nhất|kém nhất|score|rank|buy|sell|best|worst)\b/i);

  const headHtml = ws.analysisHeadHtml(true, "net_debt_to_equity", "asc");
  assert.match(headHtml, /Nợ ròng\/Vốn/);
  assert.match(headHtml, /Dòng tiền KD/);
  assert.match(headHtml, /aria-sort="ascending" data-local-col-head="net_debt_to_equity"/);
});

test("debt and cash flow filters work alone and combined, and missing values never pass", () => {
  const byTicker = Object.fromEntries(SYNTHETIC_ROWS.map((r) => [r.ticker, r]));
  const passing = (filters) => SYNTHETIC_ROWS.filter((r) => ws.matchesLocalAnalysisFilters(r, filters)).map((r) => r.ticker);

  // Max net debt / equity <= 50%: cash-rich (SYN1 -18.4%, SYN6 -5.0%), zero (SYN5 0.0%), and 35.0% (SYN2) pass.
  // High debt (SYN3 125%), null equity (SYN4), and banks without reviewed_debt (BNK1, BNK2) fail.
  assert.deepEqual(passing({ maxNetDebtToEquityPct: "50" }), ["SYN1", "SYN2", "SYN5", "SYN6"]);

  // Max net debt / equity <= 0%: cash-rich and 0% pass.
  assert.deepEqual(passing({ maxNetDebtToEquityPct: "0" }), ["SYN1", "SYN5", "SYN6"]);

  // Negative threshold: only deeply cash-rich passes.
  assert.deepEqual(passing({ maxNetDebtToEquityPct: "-10" }), ["SYN1"]);

  // Positive operating cash flow: SYN1 (950.5), SYN2 (300), SYN3 (120), SYN6 (80) pass;
  // negative (SYN4), null (SYN5), missing (BNK1, BNK2) fail.
  assert.deepEqual(passing({ positiveOperatingCashFlow: true }), ["SYN1", "SYN2", "SYN3", "SYN6"]);

  // Zero OCF does NOT pass "dương".
  assert.equal(ws.matchesLocalAnalysisFilters({
    reviewed_debt: { operating_cash_flow_vnd: 0, pbt_vnd: 100e9 },
  }, { positiveOperatingCashFlow: true }), false);

  // OCF >= 50% PBT (needs PBT > 0):
  // SYN1 (950.5 / 1200 = 79.2%) and SYN2 (300 / 600 = 50.0% exact boundary) pass.
  // SYN3 (120 / 500 = 24%) fails; SYN4 (negative PBT) fails; SYN5 (null OCF) fails;
  // SYN6 (positive OCF 80 but negative PBT -50) FAILS; BNK1/BNK2 fail.
  assert.deepEqual(passing({ ocfAtLeastHalfPbt: true }), ["SYN1", "SYN2"]);

  // PBT === 0 fails OCF >= 50% PBT even when OCF > 0.
  assert.equal(ws.matchesLocalAnalysisFilters({
    reviewed_debt: { operating_cash_flow_vnd: 100e9, pbt_vnd: 0 },
  }, { ocfAtLeastHalfPbt: true }), false);

  // Null PBT fails OCF >= 50% PBT.
  assert.equal(ws.matchesLocalAnalysisFilters({
    reviewed_debt: { operating_cash_flow_vnd: 100e9, pbt_vnd: null },
  }, { ocfAtLeastHalfPbt: true }), false);

  // Combined debt filters: maxNetDebt <= 0% + positive OCF + OCF >= 50% PBT -> only SYN1.
  assert.deepEqual(passing({
    maxNetDebtToEquityPct: "0",
    positiveOperatingCashFlow: true,
    ocfAtLeastHalfPbt: true,
  }), ["SYN1"]);

  // Combined across all three groups (valuation + growth + debt):
  assert.deepEqual(passing({
    maxPe: "15",
    minRoePct: "15",
    minRevenueGrowthPct: "20",
    improvingGrossMargin: true,
    maxNetDebtToEquityPct: "50",
    positiveOperatingCashFlow: true,
    ocfAtLeastHalfPbt: true,
  }), ["SYN1"]);

  // Missing row (null) never passes any active debt filter, passes when no filter active.
  assert.equal(ws.matchesLocalAnalysisFilters(null, {}), true);
  assert.equal(ws.matchesLocalAnalysisFilters(null, { maxNetDebtToEquityPct: "1000" }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(null, { positiveOperatingCashFlow: true }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(null, { ocfAtLeastHalfPbt: true }), false);
  assert.equal(ws.matchesLocalAnalysisFilters(byTicker.BNK1, { maxNetDebtToEquityPct: "1000" }), false);
});

test("sorting by net_debt_to_equity and operating_cash_flow_vnd always puts missing values strictly last", () => {
  const validated = vc.validateLocalIndex(SYNTHETIC_LOCAL_INDEX, SESSION);
  assert.equal(validated.ok, true);
  // Include SYN7 which is absent from the local index altogether.
  const recs = makeAnalysisRecs(["SYN1", "SYN2", "SYN3", "SYN4", "SYN5", "SYN6", "SYN7", "BNK1"]);

  // net_debt_to_equity:
  // present: SYN1 (-0.184), SYN6 (-0.05), SYN5 (0), SYN2 (0.35), SYN3 (1.25)
  // missing (always last, alphabetical): BNK1, SYN4 (null equity), SYN7 (no row)
  assert.deepEqual(
    ws.sortAnalysisRows(recs, validated.rowsByTicker, "net_debt_to_equity", "asc").map((r) => r.ticker),
    ["SYN1", "SYN6", "SYN5", "SYN2", "SYN3", "BNK1", "SYN4", "SYN7"]
  );
  assert.deepEqual(
    ws.sortAnalysisRows(recs, validated.rowsByTicker, "net_debt_to_equity", "desc").map((r) => r.ticker),
    ["SYN3", "SYN2", "SYN5", "SYN6", "SYN1", "BNK1", "SYN4", "SYN7"]
  );

  // operating_cash_flow_vnd:
  // present: SYN1 (950.5), SYN2 (300), SYN3 (120), SYN6 (80), SYN4 (-150)
  // missing (always last, alphabetical): BNK1, SYN5 (null OCF), SYN7 (no row)
  assert.deepEqual(
    ws.sortAnalysisRows(recs, validated.rowsByTicker, "operating_cash_flow_vnd", "desc").map((r) => r.ticker),
    ["SYN1", "SYN2", "SYN3", "SYN6", "SYN4", "BNK1", "SYN5", "SYN7"]
  );
  assert.deepEqual(
    ws.sortAnalysisRows(recs, validated.rowsByTicker, "operating_cash_flow_vnd", "asc").map((r) => r.ticker),
    ["SYN4", "SYN6", "SYN3", "SYN2", "SYN1", "BNK1", "SYN5", "SYN7"]
  );

  // PUBLIC surface ignores debt filters and sorting.
  const pub = ws.filterAndSortAnalysisRows(recs, validated, {
    filters: { positiveOperatingCashFlow: true },
    sortKey: "operating_cash_flow_vnd",
    sortDir: "desc",
  }, { publicationSurface: "PUBLIC" });
  assert.deepEqual(pub.map((r) => r.ticker), ["SYN1", "SYN2", "SYN3", "SYN4", "SYN5", "SYN6", "SYN7", "BNK1"]);
});

test("comparison block shows 5 debt & cash flow rows and updated heading when any compared company has reviewed_debt", () => {
  // SYN1 (cash-rich, 9m), SYN2 (moderate debt, 6m), SYN4 (null equity, -150 OCF, 3m), SYN5 (null OCF, 6m), BNK1 (no object)
  const cmp = wb.buildComparison([
    makeEntry("SYN1"),
    makeEntry("SYN2"),
    makeEntry("SYN4"),
    makeEntry("SYN5"),
    makeEntry("BNK1", "bank"),
  ], { session: SESSION, localIndex: SYNTHETIC_LOCAL_INDEX });

  assert.equal(cmp.localValuation.ok, true);
  assert.equal(cmp.localValuation.hasDebt, true);

  const html = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
  const localPos = html.indexOf('data-compare-local-valuation="true"');
  const block = html.slice(localPos, html.indexOf("</section>", localPos));
  const text = stripTags(block);

  assert.match(text, /Định giá, tăng trưởng, nợ và dòng tiền/);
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
    "total_debt_vnd",
    "cash_vnd",
    "net_debt_to_equity",
    "operating_cash_flow_vnd",
    "pbt_vnd",
  ]);
  for (const label of [
    "Nợ vay (tỷ đồng)",
    "Tiền và tiền gửi (tỷ đồng)",
    "Nợ ròng/Vốn",
    "Dòng tiền kinh doanh (tỷ đồng)",
    "Lợi nhuận trước thuế (tỷ đồng)",
  ]) {
    assert.ok(text.includes(label), `missing comparison row label: ${label}`);
  }

  // Nợ vay: SYN1 400, SYN2 2.100, SYN4 1.800, SYN5 300, BNK1 —
  assert.match(stripTags(rowSlice(block, "total_debt_vnd")), /400.*2\.100.*1\.800.*300.*—/);
  // Tiền và tiền gửi: SYN1 1.500, SYN2 700, SYN4 100, SYN5 300, BNK1 —
  assert.match(stripTags(rowSlice(block, "cash_vnd")), /1\.500.*700.*100.*300.*—/);

  // Nợ ròng/Vốn: SYN1 Dư tiền -18,4%, SYN2 35,0%, SYN4 — (null equity), SYN5 0,0%, BNK1 —
  const ndeTds = [...rowSlice(block, "net_debt_to_equity").matchAll(/<td[\s\S]*?<\/td>/g)].map((m) => m[0]);
  assert.equal(ndeTds.length, 5);
  assert.match(ndeTds[0], /data-cash-rich="true"[^>]*><span>Dư tiền<\/span><div class="cockpit-note">-18,4%<\/div>/);
  assert.match(stripTags(ndeTds[1]), /^35,0%$/);
  assert.match(ndeTds[2], />—</);
  assert.match(stripTags(ndeTds[3]), /^0,0%$/);
  assert.match(ndeTds[4], />—</);

  // Dòng tiền kinh doanh: SYN1 950,5 (9m -> no note), SYN2 300 + 6 tháng, SYN4 -150 + 3 tháng, SYN5 — (null, no note), BNK1 —
  const ocfTds = [...rowSlice(block, "operating_cash_flow_vnd").matchAll(/<td[\s\S]*?<\/td>/g)].map((m) => m[0]);
  assert.equal(ocfTds.length, 5);
  assert.match(stripTags(ocfTds[0]), /^950,5$/);
  assert.doesNotMatch(ocfTds[0], /tháng/);
  assert.match(stripTags(ocfTds[1]), /300.*6 tháng/);
  assert.match(stripTags(ocfTds[2]), /-150.*3 tháng/);
  assert.match(ocfTds[3], />—</);
  assert.doesNotMatch(ocfTds[3], /tháng/);
  assert.match(ocfTds[4], />—</);

  // Lợi nhuận trước thuế: SYN1 1.200 (9m), SYN2 600 + 6 tháng, SYN4 -400 + 3 tháng, SYN5 250 + 6 tháng, BNK1 —
  const pbtTds = [...rowSlice(block, "pbt_vnd").matchAll(/<td[\s\S]*?<\/td>/g)].map((m) => m[0]);
  assert.equal(pbtTds.length, 5);
  assert.match(stripTags(pbtTds[0]), /^1\.200$/);
  assert.doesNotMatch(pbtTds[0], /tháng/);
  assert.match(stripTags(pbtTds[1]), /600.*6 tháng/);
  assert.match(stripTags(pbtTds[2]), /-400.*3 tháng/);
  assert.match(stripTags(pbtTds[3]), /250.*6 tháng/);
  assert.match(pbtTds[4], />—</);

  // Financial mix note mentions debt and cash flow too.
  assert.match(block, /data-compare-financial-mix="true"/);

  // No judging colours, no score/rank/buy/sell wording.
  assert.doesNotMatch(block, /\b(val-pos|val-neg|text-success|text-danger|bg-success|bg-danger|tone-positive|tone-adverse)\b/);
  assert.doesNotMatch(text, /\b(mua|bán|xếp hạng|chấm điểm|điểm số|tốt nhất|kém nhất|score|rank|buy|sell|best|worst)\b/i);
});

test("comparison block omits the 5 debt rows completely when no compared company has reviewed_debt", () => {
  // Case 1: Comparing two banks from an index that DOES have reviewed_debt on ordinary companies.
  const bankCmp = wb.buildComparison([makeEntry("BNK1", "bank"), makeEntry("BNK2", "bank")], {
    session: SESSION,
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  assert.equal(bankCmp.localValuation.hasDebt, false);
  const bankHtml = wb.comparisonHtml(bankCmp, { publicationSurface: "LOCAL" });
  assert.match(bankHtml, /Định giá và tăng trưởng/);
  assert.doesNotMatch(bankHtml, /Định giá, tăng trưởng, nợ và dòng tiền/);
  for (const id of ["total_debt_vnd", "cash_vnd", "net_debt_to_equity", "operating_cash_flow_vnd", "pbt_vnd"]) {
    assert.doesNotMatch(bankHtml, new RegExp(`data-local-compare-row="${id}"`));
  }

  // Case 2: Comparing ordinary companies with an index that has NO reviewed_debt at all.
  const noDebtCmp = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], {
    session: SESSION,
    localIndex: SYNTHETIC_INDEX_NO_DEBT,
  });
  assert.equal(noDebtCmp.localValuation.hasDebt, false);
  assert.equal(noDebtCmp.localValuation.rows.length, 9);
  const noDebtHtml = wb.comparisonHtml(noDebtCmp, { publicationSurface: "LOCAL" });
  assert.match(noDebtHtml, /Định giá và tăng trưởng/);
  assert.doesNotMatch(noDebtHtml, /Nợ vay \(tỷ đồng\)|Dòng tiền kinh doanh \(tỷ đồng\)/);

  // Case 3: Empty reviewed_debt object ({}) is treated as absent.
  const emptyObjIndex = {
    ...SYNTHETIC_INDEX_NO_DEBT,
    rows: SYNTHETIC_INDEX_NO_DEBT.rows.map((r) => ({ ...r, reviewed_debt: {} })),
  };
  const emptyCmp = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], {
    session: SESSION,
    localIndex: emptyObjIndex,
  });
  assert.equal(emptyCmp.localValuation.hasDebt, false);
  assert.equal(emptyCmp.localValuation.rows.length, 9);
});

test("PUBLIC comparison surface never renders debt or cash flow values even when supplied a valid LOCAL index", () => {
  const cmpWithLocal = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], {
    session: SESSION,
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  const cmpWithoutLocal = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN2")], { session: SESSION });
  const pubWith = wb.comparisonHtml(cmpWithLocal, { publicationSurface: "PUBLIC" });
  const pubWithout = wb.comparisonHtml(cmpWithoutLocal, { publicationSurface: "PUBLIC" });
  assert.equal(pubWith, pubWithout);
  assert.doesNotMatch(pubWith, /Dư tiền|Nợ vay|Dòng tiền kinh doanh|950,5|2\.100/);
});

function createWorkspaceBrowser({ surface, view, initialTickers, localIndex }) {
  const requests = [];
  const consoleErrors = [];
  const nodes = {};
  const makeEl = (id) => {
    const listeners = {};
    const el = {
      id,
      style: {},
      dataset: {},
      hidden: id === "analysis-local-controls",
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

  const cards = {};
  for (const row of SYNTHETIC_ROWS) {
    cards[row.ticker] = {
      ticker: row.ticker,
      as_of_session: SESSION,
      sector: "Công nghiệp",
      research_action_posture: "WAIT_FOR_CONFIRMATION",
      fundamental: { entity_type: row.entity_class },
    };
  }
  const urlStr = initialTickers
    ? `https://example.invalid/investment-workspace.html?view=${view}&tickers=${initialTickers}`
    : `https://example.invalid/investment-workspace.html?view=${view}`;
  const ctx = vm.createContext({
    document,
    URL,
    URLSearchParams,
    console: { log() {}, warn() {}, error: (...args) => consoleErrors.push(args.join(" ")) },
    BUILD_INFO: { publication_surface: surface, market_session: SESSION },
    location: new URL(urlStr),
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
  ctx.VSWorkspaceReadModel = {
    async getTickerDetail(t) {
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
  return { ctx, element, requests, consoleErrors };
}

async function flush() {
  for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r));
}

test("LOCAL screening page wires debt filters, combined filters, counter, reset, and sorting end-to-end", async () => {
  const { element, consoleErrors } = createWorkspaceBrowser({
    surface: "LOCAL",
    view: "explore",
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  await flush();

  assert.equal(element("analysis-local-controls").hidden, false);
  assert.match(element("analysis-head-row").innerHTML, /Nợ ròng\/Vốn/);
  assert.match(element("analysis-head-row").innerHTML, /Dòng tiền KD/);
  assert.equal(element("ws-local-screen-count").textContent, "8 công ty phù hợp");
  assert.match(element("analysis-rows").innerHTML, /Dư tiền/);
  assert.match(element("analysis-rows").innerHTML, /6 tháng/);
  assert.equal(consoleErrors.length, 0);

  // Filter 1: max net debt/equity <= 50% -> SYN1, SYN2, SYN5, SYN6 (4 companies)
  element("ws-local-max-net-debt-equity").value = "50";
  element("ws-local-max-net-debt-equity").dispatch("input");
  assert.equal(element("ws-local-screen-count").textContent, "4 công ty phù hợp");

  // Filter 2: + positive OCF -> SYN1, SYN2, SYN6 (3 companies; SYN5 has null OCF)
  element("ws-local-positive-ocf").checked = true;
  element("ws-local-positive-ocf").dispatch("change");
  assert.equal(element("ws-local-screen-count").textContent, "3 công ty phù hợp");

  // Filter 3: + OCF >= 50% PBT -> SYN1, SYN2 (2 companies; SYN6 has negative PBT)
  element("ws-local-ocf-half-pbt").checked = true;
  element("ws-local-ocf-half-pbt").dispatch("change");
  assert.equal(element("ws-local-screen-count").textContent, "2 công ty phù hợp");
  const matched = [...element("analysis-rows").innerHTML.matchAll(/data-ticker="([A-Z0-9]+)"/g)].map((m) => m[1]);
  assert.deepEqual(matched, ["SYN1", "SYN2"]);

  // Reset clears all debt inputs, checkboxes, sort and restores counter to 8.
  element("ws-local-screen-reset").dispatch("click");
  assert.equal(element("ws-local-max-net-debt-equity").value, "");
  assert.equal(element("ws-local-positive-ocf").checked, false);
  assert.equal(element("ws-local-ocf-half-pbt").checked, false);
  assert.equal(element("ws-local-screen-count").textContent, "8 công ty phù hợp");

  // Sort by net_debt_to_equity (default asc: cash-rich first, missing last).
  element("analysis-head-row").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-sort]" ? { dataset: { localSort: "net_debt_to_equity" } } : null) },
  });
  const sortedDebtAsc = [...element("analysis-rows").innerHTML.matchAll(/data-ticker="([A-Z0-9]+)"/g)].map((m) => m[1]);
  assert.deepEqual(sortedDebtAsc, ["SYN1", "SYN6", "SYN5", "SYN2", "SYN3", "BNK1", "BNK2", "SYN4"]);

  // Second click sorts desc; missing still strictly last.
  element("analysis-head-row").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-sort]" ? { dataset: { localSort: "net_debt_to_equity" } } : null) },
  });
  const sortedDebtDesc = [...element("analysis-rows").innerHTML.matchAll(/data-ticker="([A-Z0-9]+)"/g)].map((m) => m[1]);
  assert.deepEqual(sortedDebtDesc, ["SYN3", "SYN2", "SYN5", "SYN6", "SYN1", "BNK1", "BNK2", "SYN4"]);

  // Sort by operating_cash_flow_vnd (default desc: highest OCF first, missing last).
  element("analysis-head-row").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-sort]" ? { dataset: { localSort: "operating_cash_flow_vnd" } } : null) },
  });
  const sortedOcfDesc = [...element("analysis-rows").innerHTML.matchAll(/data-ticker="([A-Z0-9]+)"/g)].map((m) => m[1]);
  assert.deepEqual(sortedOcfDesc, ["SYN1", "SYN2", "SYN3", "SYN6", "SYN4", "BNK1", "BNK2", "SYN5"]);
  assert.equal(consoleErrors.length, 0);
});

test("LOCAL screening & comparison pages work cleanly when index has no reviewed_debt at all", async () => {
  // Screening view with no reviewed_debt on any row
  const screen = createWorkspaceBrowser({
    surface: "LOCAL",
    view: "explore",
    localIndex: SYNTHETIC_INDEX_NO_DEBT,
  });
  await flush();
  assert.equal(screen.element("ws-local-screen-count").textContent, "8 công ty phù hợp");
  screen.element("ws-local-positive-ocf").checked = true;
  screen.element("ws-local-positive-ocf").dispatch("change");
  assert.equal(screen.element("ws-local-screen-count").textContent, "0 công ty phù hợp");
  assert.match(screen.element("analysis-rows").innerHTML, /colspan="10"/);
  screen.element("ws-analysis-view-full").dispatch("click");
  assert.match(screen.element("analysis-rows").innerHTML, /colspan="14"/);
  screen.element("ws-local-screen-reset").dispatch("click");
  assert.equal(screen.element("ws-local-screen-count").textContent, "8 công ty phù hợp");
  assert.equal(screen.consoleErrors.length, 0);

  // Comparison view with no reviewed_debt on any row -> 9 rows, original heading
  const cmp = createWorkspaceBrowser({
    surface: "LOCAL",
    view: "compare",
    initialTickers: "SYN1,SYN2",
    localIndex: SYNTHETIC_INDEX_NO_DEBT,
  });
  await flush();
  const cmpHtml = cmp.element("wb-compare-result").innerHTML;
  assert.match(cmpHtml, /Định giá và tăng trưởng/);
  assert.doesNotMatch(cmpHtml, /Định giá, tăng trưởng, nợ và dòng tiền/);
  assert.doesNotMatch(cmpHtml, /Nợ vay \(tỷ đồng\)/);
  assert.equal(cmp.consoleErrors.length, 0);
});

test("PUBLIC screening and comparison pages stay completely unchanged with no private fetch or errors", async () => {
  const pubScreen = createWorkspaceBrowser({
    surface: "PUBLIC",
    view: "explore",
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  await flush();
  assert.equal(pubScreen.requests.includes("data/local_valuation_index.json"), false);
  assert.equal(pubScreen.element("analysis-local-controls").hidden, true);
  assert.doesNotMatch(pubScreen.element("analysis-rows").innerHTML, /data-local-col=/);
  assert.equal(pubScreen.consoleErrors.length, 0);

  const pubCompare = createWorkspaceBrowser({
    surface: "PUBLIC",
    view: "compare",
    initialTickers: "SYN1,SYN2",
    localIndex: SYNTHETIC_LOCAL_INDEX,
  });
  await flush();
  assert.equal(pubCompare.requests.includes("data/local_valuation_index.json"), false);
  assert.doesNotMatch(pubCompare.element("wb-compare-result").innerHTML, /data-compare-local-valuation|Nợ vay|Dư tiền/);
  assert.equal(pubCompare.consoleErrors.length, 0);
});

test("mobile 375px CSS prevents sideways overflow in grouped filters and keeps comparison table contained", () => {
  const wsCss = fs.readFileSync(path.join(root, "assets/css/investment-workspace.css"), "utf8");
  assert.match(wsCss, /\.ws-local-screen-groups\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%/);
  assert.match(wsCss, /\.ws-local-group\s*\{[^}]*min-width:\s*0;[^}]*min-inline-size:\s*0;[^}]*max-width:\s*100%/);
  assert.match(wsCss, /\.ws-local-group-title\s*\{[^}]*float:\s*none/);
  assert.match(wsCss, /\.ws-local-check span\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(wsCss, /@media \(max-width:\s*480px\)[\s\S]*\.ws-local-screen-groups\s*\{[^}]*minmax\(0,\s*1fr\)/);

  const wbCss = fs.readFileSync(path.join(root, "assets/css/investigation-workbench.css"), "utf8");
  assert.match(wbCss, /\.wb-local-scroll\s*\{[^}]*max-width:\s*100%;[^}]*overflow-x:\s*auto/);
  assert.match(wbCss, /@media \(max-width:\s*480px\)[\s\S]*\.wb-local-table th\.wb-sticky-col\s*\{[^}]*white-space:\s*normal/);
});

test("hostile string fields in reviewed_debt never inject HTML and degrade safely to missing", () => {
  const hostileRow = {
    ticker: "SYN8",
    entity_class: "corporate",
    reviewed_debt: {
      as_of: '<script>alert(1)</script>',
      flow_months: '<img src=x onerror=alert(1)>',
      total_debt_vnd: '<b>100</b>',
      cash_vnd: '<svg onload=alert(1)>',
      net_debt_to_equity: '<script>',
      operating_cash_flow_vnd: '<iframe src=x>',
      pbt_vnd: '"\'><script>',
    },
    metrics: {},
  };
  const cellsHtml = ws.analysisLocalCellsHtml(hostileRow);
  assert.doesNotMatch(cellsHtml, /<script|<img|<svg|<iframe|<b>/i);
  assert.match(cellsHtml, /data-local-col="net_debt_to_equity"><span class="cockpit-note">—<\/span><\/td>/);
  assert.match(cellsHtml, /data-local-col="operating_cash_flow_vnd"><span class="cockpit-note">—<\/span><\/td>/);

  const cmp = wb.buildComparison([makeEntry("SYN1"), makeEntry("SYN8")], {
    session: SESSION,
    localIndex: { ...SYNTHETIC_LOCAL_INDEX, rows: [...SYNTHETIC_ROWS, hostileRow] },
  });
  const cmpHtml = wb.comparisonHtml(cmp, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(cmpHtml, /<script|<img|<svg|<iframe/i);
});
