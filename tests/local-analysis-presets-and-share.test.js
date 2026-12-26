"use strict";
// Ready-made questions ("Câu hỏi có sẵn"), URL sharing/reload, CSV export, and
// empty-match filter-removal suggestion for the private LOCAL screening table.
// Synthetic tickers and numbers only — never real tickers or real private data.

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
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function makeMetric(value, { eligible = true } = {}) {
  return { value, screen_eligible: eligible, period_end: "2026-Q3" };
}

function makeCard(ticker, { sector = "Công nghiệp mẫu", company_name, fundamentalState = "PROFITABLE" } = {}) {
  const card = {
    ticker,
    as_of_session: SESSION,
    sector,
    research_action_posture: "WAIT_FOR_CONFIRMATION",
    evidence_currency: "CURRENT_SESSION",
    research_stance: "WAIT_FOR_CONFIRMATION",
    entry_state: "BASE_BUILDING",
    fundamental: { state: fundamentalState, entity_type: "corporate" },
    valuation: { entity_class: "corporate", relative_research_state: "UNAVAILABLE", method_diagnostics: {} },
  };
  if (company_name !== undefined) card.company_name = company_name;
  return card;
}

function makeRow(ticker, {
  company_name,
  industry,
  pe,
  roe,
  evSales,
  ytdGrowth,
  ytdGrossMargin,
  priorYtdGrossMargin,
  netDebtToEquity,
  ocfVnd,
  pbtVnd,
  flowMonths = 9,
} = {}) {
  const row = { ticker, entity_class: "corporate", metrics: {} };
  if (company_name !== undefined) row.company_name = company_name;
  if (industry !== undefined) row.industry = industry;
  if (pe !== undefined) row.metrics.pe_ttm = pe;
  if (roe !== undefined) row.metrics.roe_ttm = roe;
  if (evSales !== undefined) row.metrics.ev_sales = evSales;
  const rev = {};
  if (ytdGrowth !== undefined) rev.ytd_growth = ytdGrowth;
  if (ytdGrossMargin !== undefined) rev.ytd_gross_margin = ytdGrossMargin;
  if (priorYtdGrossMargin !== undefined) rev.prior_ytd_gross_margin = priorYtdGrossMargin;
  if (Object.keys(rev).length) row.reviewed_revenue = rev;
  const debt = {};
  if (netDebtToEquity !== undefined) debt.net_debt_to_equity = netDebtToEquity;
  if (ocfVnd !== undefined) debt.operating_cash_flow_vnd = ocfVnd;
  if (pbtVnd !== undefined) debt.pbt_vnd = pbtVnd;
  if (flowMonths !== undefined) debt.flow_months = flowMonths;
  if (Object.keys(debt).length) row.reviewed_debt = debt;
  return row;
}

function buildSyntheticUniverse() {
  const IND_TECH = "Công nghệ mẫu";
  const IND_MFG = "Sản xuất mẫu";
  const cards = {
    // Cheap & real profit (pe 8 <= 10, ocf/pbt 0.8 >= 0.5, nde 0.2 <= 0.5), cash-rich? No (0.2).
    SYN1: makeCard("SYN1", { company_name: "Công ty Mẫu Một" }),
    // Cheap & real profit AND cash-rich low debt (pe 6.5, ocf/pbt 0.6, nde -0.15, roe 0.14) AND growth 0.20!
    SYN2: makeCard("SYN2", { company_name: "Công ty Mẫu Hai" }),
    // Growth with cash (growth 0.35, ocf/pbt 0.9), pe 18 (fails cheap), nde 0.4.
    SYN3: makeCard("SYN3", { company_name: "Công ty Mẫu Ba" }),
    // Cash-rich zero debt (nde 0, roe 0.10 boundary), pe 12, growth 0.05, low ocf/pbt (0.2).
    SYN4: makeCard("SYN4", { company_name: "Công ty Mẫu Bốn" }),
    // Shrinking revenue (-0.12 <= -0.10), pe 9 (reference-only!), roe 0.12, nde 0.3, ocf/pbt 0.7.
    SYN5: makeCard("SYN5", { company_name: "=Formula, \"Co\"" }),
    // Deeply shrinking revenue (-0.28 <= -0.10), missing ratios.
    SYN6: makeCard("SYN6", { company_name: "-Leading Dash" }),
    // High debt (nde 1.2), negative growth (-0.10 exact boundary), pe 7 (eligible), ocf 0.
    SYN7: makeCard("SYN7", { company_name: "+Plus Name" }),
    // Reference-only ROE (0.25, eligible: false), nde -0.25, pe 20, growth 2.5 (gấp 3,5 lần).
    SYN8: makeCard("SYN8", { company_name: "@At Name" }),
  };

  const rows = [
    makeRow("SYN1", {
      company_name: "Công ty Mẫu Một",
      industry: IND_MFG,
      pe: makeMetric(8.0),
      roe: makeMetric(0.16),
      evSales: makeMetric(1.1),
      ytdGrowth: 0.08,
      ytdGrossMargin: 0.22,
      priorYtdGrossMargin: 0.20,
      netDebtToEquity: 0.20,
      ocfVnd: 400e9,
      pbtVnd: 500e9,
    }),
    makeRow("SYN2", {
      company_name: "Công ty Mẫu Hai",
      industry: IND_TECH,
      pe: makeMetric(6.5),
      roe: makeMetric(0.14),
      evSales: makeMetric(0.95),
      ytdGrowth: 0.20,
      ytdGrossMargin: 0.30,
      priorYtdGrossMargin: 0.27,
      netDebtToEquity: -0.15,
      ocfVnd: 300e9,
      pbtVnd: 500e9,
    }),
    makeRow("SYN3", {
      company_name: "Công ty Mẫu Ba",
      industry: IND_TECH,
      pe: makeMetric(18.0),
      roe: makeMetric(0.22),
      evSales: makeMetric(2.5),
      ytdGrowth: 0.35,
      ytdGrossMargin: 0.25,
      priorYtdGrossMargin: 0.25,
      netDebtToEquity: 0.40,
      ocfVnd: 900e9,
      pbtVnd: 1000e9,
    }),
    makeRow("SYN4", {
      company_name: "Công ty Mẫu Bốn",
      industry: IND_MFG,
      pe: makeMetric(12.0),
      roe: makeMetric(0.10),
      evSales: makeMetric(1.4),
      ytdGrowth: 0.05,
      ytdGrossMargin: 0.18,
      priorYtdGrossMargin: 0.19,
      netDebtToEquity: 0,
      ocfVnd: 100e9,
      pbtVnd: 500e9,
    }),
    makeRow("SYN5", {
      company_name: "=Formula, \"Co\"",
      industry: IND_MFG,
      pe: makeMetric(9.0, { eligible: false }),
      roe: makeMetric(0.12, { eligible: true }),
      evSales: makeMetric(0.8, { eligible: false }),
      ytdGrowth: -0.12,
      ytdGrossMargin: 0.15,
      priorYtdGrossMargin: 0.18,
      netDebtToEquity: 0.30,
      ocfVnd: 350e9,
      pbtVnd: 500e9,
    }),
    makeRow("SYN6", {
      company_name: "-Leading Dash",
      industry: IND_TECH,
      ytdGrowth: -0.28,
      netDebtToEquity: null,
      ocfVnd: null,
      pbtVnd: null,
    }),
    makeRow("SYN7", {
      company_name: "+Plus Name",
      industry: IND_MFG,
      pe: makeMetric(7.0),
      roe: makeMetric(0.08),
      evSales: makeMetric(1.2),
      ytdGrowth: -0.10,
      ytdGrossMargin: 0.14,
      priorYtdGrossMargin: 0.15,
      netDebtToEquity: 1.20,
      ocfVnd: 0,
      pbtVnd: 200e9,
    }),
    makeRow("SYN8", {
      company_name: "@At Name",
      industry: IND_TECH,
      pe: makeMetric(20.0),
      roe: makeMetric(0.25, { eligible: false }),
      evSales: makeMetric(3.1),
      ytdGrowth: 2.5,
      ytdGrossMargin: 0.40,
      priorYtdGrossMargin: 0.35,
      netDebtToEquity: -0.25,
      ocfVnd: -50e9,
      pbtVnd: 300e9,
    }),
  ];

  const localIndex = {
    contract_version: "private_local_valuation_index/v1",
    publication_surface: "LOCAL",
    session: SESSION,
    status: "AVAILABLE",
    rows,
  };

  return { cards, rows, localIndex, IND_TECH, IND_MFG };
}

function createExploreBrowser({ surface = "LOCAL", url = "https://example.invalid/investment-workspace.html?view=explore", cards, localIndex }) {
  const requests = [];
  const consoleErrors = [];
  const downloads = [];
  const blobs = [];
  const nodes = {};
  let currentUrl = url;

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
      href: "",
      download: "",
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
      querySelectorAll(sel) {
        if (sel === "[data-local-preset]") {
          return [...el.innerHTML.matchAll(/data-local-preset="([^"]+)"/g)].map((m) => {
            const btnId = `preset-btn-${m[1]}`;
            const b = element(btnId);
            b.dataset.localPreset = m[1];
            return b;
          });
        }
        return [];
      },
      focus() {},
      scrollIntoView() {},
      replaceChildren() {},
      appendChild() {},
      click() {
        downloads.push({ href: el.href, download: el.download });
      },
    };
    return el;
  };
  const element = (id) => (nodes[id] ||= makeEl(id));
  const document = {
    readyState: "complete",
    body: element("body"),
    getElementById: element,
    createElement: (tag) => makeEl(`created-${tag}-${downloads.length}`),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
  };
  document.body.dataset.page = "investment-workspace";

  class MockBlob {
    constructor(parts, opts) {
      this.parts = parts;
      this.type = (opts && opts.type) || "";
      this.text = parts.map((p) => String(p)).join("");
      blobs.push(this);
    }
  }

  function MockURL(input, base) {
    return new URL(input, base);
  }
  MockURL.createObjectURL = (blob) => {
    const idx = blobs.indexOf(blob);
    return `blob:mock/${idx}`;
  };
  MockURL.revokeObjectURL = () => {};

  const locationObj = {
    get href() { return currentUrl; },
    get search() { return new URL(currentUrl).search; },
    get pathname() { return new URL(currentUrl).pathname; },
    get hash() { return new URL(currentUrl).hash; },
    get protocol() { return new URL(currentUrl).protocol; },
  };

  const ctx = vm.createContext({
    document,
    URL: MockURL,
    URLSearchParams,
    Blob: MockBlob,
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
    downloads,
    blobs,
    getUrl: () => currentUrl,
  };
}

async function flush() {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
}

function renderedTickers(html) {
  return [...String(html || "").matchAll(/data-ticker="([A-Z0-9]+)"/g)].map((m) => m[1]);
}

// ---------------------------------------------------------------------------
// 1. Ready-made questions ("Câu hỏi có sẵn") + max revenue growth field
// ---------------------------------------------------------------------------
test("1. Presets sit at top of private filters with neutral plain Vietnamese wording and no judging colours", () => {
  const { IND_TECH, IND_MFG } = buildSyntheticUniverse();
  const industries = [
    { key: IND_TECH.toLowerCase(), label: IND_TECH, count: 4 },
    { key: IND_MFG.toLowerCase(), label: IND_MFG, count: 4 },
  ];
  const html = ws.analysisLocalControlsHtml(8, "compact", {
    industries,
    filters: { maxRevenueGrowthPct: "-10" },
    sortKey: "ytd_growth",
    sortDir: "asc",
  });

  const overviewPos = html.indexOf('id="ws-local-industry-overview"');
  const presetsPos = html.indexOf('data-local-presets="true"');
  const industryPos = html.indexOf('data-local-filter-group="industry"');
  const valPos = html.indexOf('data-local-filter-group="valuation"');
  assert.ok(overviewPos > 0 && overviewPos < presetsPos && presetsPos < industryPos && industryPos < valPos);

  const text = stripTags(html);
  assert.match(text, /Câu hỏi có sẵn/);
  assert.match(text, /Rẻ và có lãi thật/);
  assert.match(text, /Tăng trưởng có dòng tiền/);
  assert.match(text, /Nhiều tiền, ít nợ/);
  assert.match(text, /Doanh thu đang giảm/);
  assert.match(text, /Doanh thu tăng tối đa \(%\)/);
  assert.match(text, /Tải danh sách \(CSV\)/);
  assert.match(html, /id="ws-local-max-growth"/);
  assert.doesNotMatch(html, /id="ws-local-max-growth"[^>]*min="0"/);
  assert.match(html, /data-local-preset="shrinking_revenue" aria-pressed="true"/);
  assert.match(html, /id="ws-local-preset-desc"[^>]*>Doanh thu tăng tối đa -10%/);

  assert.doesNotMatch(html, /\b(val-pos|val-neg|text-success|text-danger|bg-success|bg-danger|tone-positive|tone-adverse|tone-constructive)\b/);
  assert.doesNotMatch(text, /\b(mua|bán|xếp hạng|chấm điểm|điểm số|tốt nhất|kém nhất|score|rank|buy|sell|best|worst)\b/i);
});

test("1. Pure preset transitions fill exact fields, preserve industry, toggle off when active, and deactivate on edit", () => {
  const startFilters = { ...ws.defaultLocalAnalysisFilters("Công nghệ mẫu"), maxEvSales: "2", includeReference: true };

  // Activate "Rẻ và có lãi thật"
  const p1 = ws.applyLocalPresetToState("cheap_real_profit", startFilters, "ev_sales", "asc");
  assert.equal(p1.activePresetId, "cheap_real_profit");
  assert.equal(p1.filters.industry, "Công nghệ mẫu");
  assert.equal(p1.filters.maxPe, "10");
  assert.equal(p1.filters.ocfAtLeastHalfPbt, true);
  assert.equal(p1.filters.maxNetDebtToEquityPct, "50");
  assert.equal(p1.filters.maxEvSales, "");
  assert.equal(p1.filters.includeReference, false);
  assert.equal(p1.sortKey, "pe_ttm");
  assert.equal(p1.sortDir, "asc");

  // Editing any field deactivates preset match
  assert.equal(ws.matchingLocalPresetId({ ...p1.filters, maxPe: "12" }, p1.sortKey, p1.sortDir), "");
  assert.equal(ws.matchingLocalPresetId(p1.filters, "roe_ttm", "desc"), "");

  // Pressing active preset again clears non-industry filters and sort while preserving industry
  const cleared = ws.applyLocalPresetToState("cheap_real_profit", p1.filters, p1.sortKey, p1.sortDir);
  assert.equal(cleared.activePresetId, "");
  assert.equal(cleared.filters.industry, "Công nghệ mẫu");
  assert.equal(cleared.filters.maxPe, "");
  assert.equal(cleared.filters.ocfAtLeastHalfPbt, false);
  assert.equal(cleared.filters.maxNetDebtToEquityPct, "");
  assert.equal(cleared.sortKey, "");
  assert.equal(cleared.sortDir, "");

  // Switching to "Doanh thu đang giảm" replaces prior fields and sets maxRevenueGrowthPct = "-10"
  const p4 = ws.applyLocalPresetToState("shrinking_revenue", p1.filters, p1.sortKey, p1.sortDir);
  assert.equal(p4.activePresetId, "shrinking_revenue");
  assert.equal(p4.filters.industry, "Công nghệ mẫu");
  assert.equal(p4.filters.maxPe, "");
  assert.equal(p4.filters.ocfAtLeastHalfPbt, false);
  assert.equal(p4.filters.maxRevenueGrowthPct, "-10");
  assert.equal(p4.sortKey, "ytd_growth");
  assert.equal(p4.sortDir, "asc");
});

test("1. All 4 presets filter and sort synthetic universe accurately and combine with industry", async () => {
  const { cards, localIndex, IND_TECH } = buildSyntheticUniverse();
  const browser = createExploreBrowser({ surface: "LOCAL", cards, localIndex });
  await flush();

  const clickPreset = (id) => {
    browser.element("analysis-local-controls").dispatch("click", {
      target: { closest: (sel) => (sel === "[data-local-preset]" ? { dataset: { localPreset: id } } : null) },
    });
  };

  // Preset 1: "Rẻ và có lãi thật" -> SYN2 (pe 6.5), SYN1 (pe 8.0); SYN5 excluded (pe reference-only), SYN7 excluded (nde 120%, ocf 0)
  clickPreset("cheap_real_profit");
  assert.equal(browser.element("ws-local-max-pe").value, "10");
  assert.equal(browser.element("ws-local-ocf-half-pbt").checked, true);
  assert.equal(browser.element("ws-local-max-net-debt-equity").value, "50");
  assert.equal(browser.element("ws-local-preset-desc").hidden, false);
  assert.match(browser.element("ws-local-preset-desc").textContent, /P\/E tối đa 10/);
  assert.deepEqual(renderedTickers(browser.element("analysis-rows").innerHTML), ["SYN2", "SYN1"]);

  // Clicking active preset again clears it
  clickPreset("cheap_real_profit");
  assert.equal(browser.element("ws-local-max-pe").value, "");
  assert.equal(browser.element("ws-local-ocf-half-pbt").checked, false);
  assert.equal(browser.element("ws-local-max-net-debt-equity").value, "");
  assert.equal(browser.element("ws-local-preset-desc").hidden, true);
  assert.equal(browser.element("ws-local-screen-count").textContent, "8 công ty phù hợp");

  // Preset 2: "Tăng trưởng có dòng tiền" -> SYN3 (35%), SYN2 (20%) (SYN8 has negative OCF)
  clickPreset("growth_with_cash");
  assert.equal(browser.element("ws-local-min-growth").value, "15");
  assert.equal(browser.element("ws-local-ocf-half-pbt").checked, true);
  assert.deepEqual(renderedTickers(browser.element("analysis-rows").innerHTML), ["SYN3", "SYN2"]);

  // Preset 3: "Nhiều tiền, ít nợ" -> SYN2 (-15%, roe 14%), SYN4 (0%, roe 10%) (SYN8 ROE is reference-only)
  clickPreset("cash_rich_low_debt");
  assert.equal(browser.element("ws-local-max-net-debt-equity").value, "0");
  assert.equal(browser.element("ws-local-min-roe").value, "10");
  assert.deepEqual(renderedTickers(browser.element("analysis-rows").innerHTML), ["SYN2", "SYN4"]);

  // Preset 4: "Doanh thu đang giảm" -> SYN6 (-28%), SYN5 (-12%), SYN7 (-10% boundary)
  clickPreset("shrinking_revenue");
  assert.equal(browser.element("ws-local-max-growth").value, "-10");
  assert.deepEqual(renderedTickers(browser.element("analysis-rows").innerHTML), ["SYN6", "SYN5", "SYN7"]);

  // Combine active preset with industry filter ("Công nghệ mẫu" -> only SYN6)
  browser.element("ws-local-industry").value = IND_TECH;
  browser.element("ws-local-industry").dispatch("change");
  assert.deepEqual(renderedTickers(browser.element("analysis-rows").innerHTML), ["SYN6"]);
  assert.equal(browser.element("ws-local-preset-desc").hidden, false);

  // Manual edit deactivates preset while keeping industry and other values
  browser.element("ws-local-max-growth").value = "-20";
  browser.element("ws-local-max-growth").dispatch("input");
  assert.equal(browser.element("ws-local-preset-desc").hidden, true);
  assert.equal(browser.element("ws-local-industry").value, IND_TECH);
  assert.equal(browser.consoleErrors.length, 0);
});

// ---------------------------------------------------------------------------
// 2. URL state persistence for every private filter and sort
// ---------------------------------------------------------------------------
test("2. URL round-trip serializes all private filters and sort, ignores bad values, preserves unrelated params", () => {
  const { IND_TECH, IND_MFG } = buildSyntheticUniverse();
  const industries = [
    { key: IND_TECH.toLowerCase(), label: IND_TECH, count: 4 },
    { key: IND_MFG.toLowerCase(), label: IND_MFG, count: 4 },
  ];

  const fullState = {
    filters: {
      industry: IND_TECH,
      maxPe: "10,5",
      minRoePct: "-5",
      maxEvSales: "2.5",
      includeReference: true,
      minRevenueGrowthPct: "-15",
      maxRevenueGrowthPct: "-10",
      improvingGrossMargin: true,
      maxNetDebtToEquityPct: "-20",
      positiveOperatingCashFlow: true,
      ocfAtLeastHalfPbt: true,
      minAnnualRevenueCagrPct: "",
      steadyProfitAndOcf: false,
    },
    sortKey: "ytd_growth",
    sortDir: "desc",
  };
  const nextUrl = ws.applyLocalAnalysisParamsToUrl(
    "https://example.invalid/investment-workspace.html?view=explore&filter=profitable&ticker=SYN1&keep=yes#top",
    fullState
  );
  assert.equal(nextUrl.searchParams.get("view"), "explore");
  assert.equal(nextUrl.searchParams.get("filter"), "profitable");
  assert.equal(nextUrl.searchParams.get("ticker"), "SYN1");
  assert.equal(nextUrl.searchParams.get("keep"), "yes");
  assert.equal(nextUrl.hash, "#top");
  assert.equal(nextUrl.searchParams.get("industry"), IND_TECH);
  assert.equal(nextUrl.searchParams.get("pe"), "10.5");
  assert.equal(nextUrl.searchParams.get("roe"), "-5");
  assert.equal(nextUrl.searchParams.get("evs"), "2.5");
  assert.equal(nextUrl.searchParams.get("ref"), "1");
  assert.equal(nextUrl.searchParams.get("gmin"), "-15");
  assert.equal(nextUrl.searchParams.get("gmax"), "-10");
  assert.equal(nextUrl.searchParams.get("gm"), "1");
  assert.equal(nextUrl.searchParams.get("nde"), "-20");
  assert.equal(nextUrl.searchParams.get("ocf"), "1");
  assert.equal(nextUrl.searchParams.get("ocfp"), "1");
  assert.equal(nextUrl.searchParams.get("sort"), "ytd_growth");
  assert.equal(nextUrl.searchParams.get("dir"), "desc");

  const restored = ws.localAnalysisStateFromQuery(nextUrl.search, industries);
  assert.deepEqual(restored, {
    filters: {
      industry: IND_TECH,
      maxPe: "10.5",
      minRoePct: "-5",
      maxEvSales: "2.5",
      includeReference: true,
      minRevenueGrowthPct: "-15",
      maxRevenueGrowthPct: "-10",
      improvingGrossMargin: true,
      maxNetDebtToEquityPct: "-20",
      positiveOperatingCashFlow: true,
      ocfAtLeastHalfPbt: true,
      minAnnualRevenueCagrPct: "",
      steadyProfitAndOcf: false,
    },
    sortKey: "ytd_growth",
    sortDir: "desc",
  });

  // Bad values are ignored completely
  const bad = ws.localAnalysisStateFromQuery(
    "?industry=KhongCo&pe=-5&roe=Infinity&evs=abc&ref=2&gmin=NaN&gmax=12x&gm=no&nde=1e999&ocf=0&ocfp=maybe&sort=pe_ttm&dir=sideways",
    industries
  );
  assert.deepEqual(bad, {
    filters: ws.defaultLocalAnalysisFilters(""),
    sortKey: "",
    sortDir: "",
  });

  const missingDir = ws.localAnalysisStateFromQuery("?sort=pe_ttm", industries);
  assert.equal(missingDir.sortKey, "");
  assert.equal(missingDir.sortDir, "");

  const badSort = ws.localAnalysisStateFromQuery("?sort=nonexistent&dir=asc", industries);
  assert.equal(badSort.sortKey, "");
  assert.equal(badSort.sortDir, "");

  // Clearing removes all private params while preserving unrelated params
  const clearedUrl = ws.applyLocalAnalysisParamsToUrl(nextUrl, {
    filters: ws.defaultLocalAnalysisFilters(""),
    sortKey: "",
    sortDir: "",
  });
  for (const key of ws.LOCAL_ANALYSIS_QUERY_KEYS) {
    assert.equal(clearedUrl.searchParams.has(key), false, `expected ${key} to be deleted`);
  }
  assert.equal(clearedUrl.searchParams.get("view"), "explore");
  assert.equal(clearedUrl.searchParams.get("filter"), "profitable");
  assert.equal(clearedUrl.searchParams.get("keep"), "yes");
  assert.equal(clearedUrl.hash, "#top");
});

test("2. End-to-end reload restores exact same filtered/sorted table and reset cleans all private URL params", async () => {
  const { cards, localIndex, IND_MFG } = buildSyntheticUniverse();
  const b1 = createExploreBrowser({
    surface: "LOCAL",
    url: "https://example.invalid/investment-workspace.html?view=explore&filter=profitable&keep=1#sec",
    cards,
    localIndex,
  });
  await flush();

  b1.element("ws-local-industry").value = IND_MFG;
  b1.element("ws-local-industry").dispatch("change");
  b1.element("analysis-local-controls").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-preset]" ? { dataset: { localPreset: "cheap_real_profit" } } : null) },
  });
  const sharedUrl = b1.getUrl();
  const expectedTickers = renderedTickers(b1.element("analysis-rows").innerHTML);
  assert.deepEqual(expectedTickers, ["SYN1"]);

  // Reloading that exact shared URL produces identical inputs, preset state, and rows
  const b2 = createExploreBrowser({ surface: "LOCAL", url: sharedUrl, cards, localIndex });
  await flush();
  assert.equal(b2.element("ws-local-industry").value, IND_MFG);
  assert.equal(b2.element("ws-local-max-pe").value, "10");
  assert.equal(b2.element("ws-local-max-net-debt-equity").value, "50");
  assert.equal(b2.element("ws-local-ocf-half-pbt").checked, true);
  assert.equal(b2.element("ws-local-preset-desc").hidden, false);
  assert.deepEqual(renderedTickers(b2.element("analysis-rows").innerHTML), expectedTickers);

  // Reset removes every private filter/sort param and keeps unrelated params and hash
  b2.element("ws-local-screen-reset").dispatch("click");
  const afterReset = new URL(b2.getUrl());
  for (const key of ws.LOCAL_ANALYSIS_QUERY_KEYS) {
    assert.equal(afterReset.searchParams.has(key), false, `${key} should be removed on reset`);
  }
  assert.equal(afterReset.searchParams.get("view"), "explore");
  assert.equal(afterReset.searchParams.get("filter"), "profitable");
  assert.equal(afterReset.searchParams.get("keep"), "1");
  assert.equal(afterReset.hash, "#sec");
  assert.equal(b2.element("ws-local-screen-count").textContent, "8 công ty phù hợp");
  assert.equal(b2.consoleErrors.length, 0);
});

// ---------------------------------------------------------------------------
// 3. Browser-only CSV export
// ---------------------------------------------------------------------------
test("3. CSV export produces UTF-8 BOM, plain numbers, reference notes, and neutralized formula text", () => {
  const { cards, localIndex } = buildSyntheticUniverse();
  const validated = vc.validateLocalIndex(localIndex, SESSION);
  assert.equal(validated.ok, true);

  // Pure cell neutralization checks
  assert.equal(ws.csvSafeCell("=1+1"), "'=1+1");
  assert.equal(ws.csvSafeCell("+cmd"), "'+cmd");
  assert.equal(ws.csvSafeCell("-text"), "'-text");
  assert.equal(ws.csvSafeCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(ws.csvSafeCell(-18.4), "-18.4");
  assert.equal(ws.csvSafeCell(0), "0");
  assert.equal(ws.csvSafeCell(null), "");
  assert.equal(ws.csvSafeCell('=Formula, "Co"'), `"'=Formula, ""Co"""`);

  const ordered = ["SYN5", "SYN2", "SYN6", "SYN7", "SYN8"].map((t) => ws.analysisRecord(cards[t]));
  const csv = ws.buildLocalAnalysisCsv(ordered, validated, { cards, session: SESSION });

  assert.equal(csv.startsWith("\uFEFF"), true, "CSV must start with UTF-8 BOM");
  const lines = csv.slice(1).split("\r\n");
  assert.equal(lines.length, 6);
  assert.equal(
    lines[0],
    "Mã,Công ty,Ngành,P/E,ROE (%),Doanh thu 9T (%),Biên lãi gộp (%),EV/Doanh thu,Nợ ròng/Vốn (%),Dòng tiền KD (tỷ VND),Tăng trưởng nhiều năm (%/năm),Năm đầu,Năm cuối,Năm có lãi,Năm dòng tiền KD dương,Ngày dữ liệu,Ghi chú"
  );
  // SYN5: formula company quoted & neutralized; P/E & EV/Doanh thu marked Tham khảo; negative growth -12 plain number
  assert.equal(
    lines[1],
    `SYN5,"'=Formula, ""Co""",Sản xuất mẫu,9,12,-12,15,0.8,30,350,,,,,,${SESSION},"Tham khảo: P/E, EV/Doanh thu"`
  );
  // SYN2: clean eligible row, negative net debt -15 is a plain number (NOT prefixed with ')
  assert.equal(
    lines[2],
    `SYN2,Công ty Mẫu Hai,Công nghệ mẫu,6.5,14,20,30,0.95,-15,300,,,,,,${SESSION},`
  );
  // SYN6: leading dash company neutralized; missing metrics are empty (never 0 or —)
  assert.equal(
    lines[3],
    `SYN6,'-Leading Dash,Công nghệ mẫu,,,-28,,,,,,,,,,${SESSION},`
  );
  // SYN7: leading plus company neutralized; genuine 0 cash flow stays 0
  assert.equal(
    lines[4],
    `SYN7,'+Plus Name,Sản xuất mẫu,7,8,-10,14,1.2,120,0,,,,,,${SESSION},`
  );
  // SYN8: leading @ company neutralized; ROE marked Tham khảo; 2.5 growth exported as plain 250; negative OCF -50 plain
  assert.equal(
    lines[5],
    `SYN8,'@At Name,Công nghệ mẫu,20,25,250,40,3.1,-25,-50,,,,,,${SESSION},Tham khảo: ROE`
  );
  assert.equal(ws.localAnalysisCsvFilename(SESSION), `danh-sach-loc-${SESSION}.csv`);
});

test("3. Clicking 'Tải danh sách (CSV)' downloads currently shown rows in current order", async () => {
  const { cards, localIndex } = buildSyntheticUniverse();
  const browser = createExploreBrowser({ surface: "LOCAL", cards, localIndex });
  await flush();

  browser.element("analysis-local-controls").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-local-preset]" ? { dataset: { localPreset: "cheap_real_profit" } } : null) },
  });
  browser.element("ws-local-export-csv").dispatch("click");

  assert.equal(browser.downloads.length, 1);
  assert.equal(browser.downloads[0].download, `danh-sach-loc-${SESSION}.csv`);
  assert.equal(browser.blobs.length, 1);
  assert.equal(browser.blobs[0].type, "text/csv;charset=utf-8;");
  const lines = browser.blobs[0].text.slice(1).split("\r\n");
  assert.equal(lines.length, 3);
  assert.ok(lines[1].startsWith("SYN2,"));
  assert.ok(lines[2].startsWith("SYN1,"));
  assert.equal(browser.consoleErrors.length, 0);
});

// ---------------------------------------------------------------------------
// 4. Empty-match suggestion + remove single filter button
// ---------------------------------------------------------------------------
test("4. When no company matches, suggests removing the single filter giving the most companies and button removes it", async () => {
  const { cards, localIndex, IND_TECH } = buildSyntheticUniverse();
  const validated = vc.validateLocalIndex(localIndex, SESSION);
  const baseRows = ws.analysisRows({ cards });

  // industry = "Công nghệ mẫu" (4 companies: SYN2, SYN3, SYN6, SYN8) + maxPe = "5" (0 pass!) + includeReference (must NOT be suggested)
  // Removing maxPe gives 4 companies; removing industry gives 0 companies.
  const suggestion = ws.suggestLocalFilterRemoval(baseRows, validated.rowsByTicker, {
    industry: IND_TECH,
    maxPe: "5",
    includeReference: true,
  });
  assert.deepEqual(suggestion, { key: "maxPe", label: "P/E tối đa", count: 4 });

  // When removing any single filter still yields 0 companies, returns null
  assert.equal(ws.suggestLocalFilterRemoval(baseRows, validated.rowsByTicker, {
    maxPe: "1",
    minRoePct: "99",
  }), null);

  // Escapes hostile suggestion labels safely and preserves colspan
  const hostileHtml = ws.analysisEmptyRowHtml(true, "compact", { key: 'x"y', label: "<img src=x>", count: 3 });
  assert.match(hostileHtml, /colspan="10"/);
  assert.doesNotMatch(hostileHtml, /<img/);
  assert.match(hostileHtml, /&lt;img src=x&gt;/);
  assert.doesNotMatch(hostileHtml, /\b(val-pos|val-neg|text-success|text-danger|tone-positive|tone-adverse)\b/);

  // End-to-end click on button removes only maxPe, updates URL & input, and renders all 4 tech companies
  const browser = createExploreBrowser({ surface: "LOCAL", cards, localIndex });
  await flush();
  browser.element("ws-local-industry").value = IND_TECH;
  browser.element("ws-local-industry").dispatch("change");
  browser.element("ws-local-max-pe").value = "5";
  browser.element("ws-local-max-pe").dispatch("input");

  assert.equal(browser.element("ws-local-screen-count").textContent, "0 công ty phù hợp");
  const emptyHtml = browser.element("analysis-rows").innerHTML;
  assert.match(emptyHtml, /data-remove-local-filter="maxPe"/);
  assert.match(emptyHtml, /Bỏ bộ lọc P\/E tối đa/);
  assert.match(emptyHtml, /4 công ty phù hợp/);

  browser.element("analysis-rows").dispatch("click", {
    target: { closest: (sel) => (sel === "[data-remove-local-filter]" ? { dataset: { removeLocalFilter: "maxPe" } } : null) },
  });
  assert.equal(browser.element("ws-local-max-pe").value, "");
  assert.equal(browser.element("ws-local-industry").value, IND_TECH);
  assert.equal(new URL(browser.getUrl()).searchParams.has("pe"), false);
  assert.equal(new URL(browser.getUrl()).searchParams.get("industry"), IND_TECH);
  assert.equal(browser.element("ws-local-screen-count").textContent, "4 công ty phù hợp");
  assert.equal(browser.consoleErrors.length, 0);
});

// ---------------------------------------------------------------------------
// 5. Fallback without private index / PUBLIC surface
// ---------------------------------------------------------------------------
test("5. PUBLIC surface and LOCAL without private index work identically to today", async () => {
  const { cards, localIndex } = buildSyntheticUniverse();

  const pub = createExploreBrowser({
    surface: "PUBLIC",
    url: "https://example.invalid/investment-workspace.html?view=explore&pe=10&sort=pe_ttm&dir=asc",
    cards,
    localIndex,
  });
  await flush();
  assert.equal(pub.requests.includes("data/local_valuation_index.json"), false);
  assert.equal(pub.element("analysis-local-controls").hidden, true);
  assert.equal(pub.element("analysis-local-controls").innerHTML, "");
  assert.equal(pub.element("analysis-row-count").textContent, "8 / 8");
  assert.equal(pub.consoleErrors.length, 0);

  const missing = createExploreBrowser({
    surface: "LOCAL",
    url: "https://example.invalid/investment-workspace.html?view=explore&pe=10&sort=pe_ttm&dir=asc",
    cards,
    localIndex: null,
  });
  await flush();
  assert.equal(missing.element("analysis-local-controls").hidden, true);
  assert.equal(missing.element("analysis-row-count").textContent, "8 / 8");
  assert.equal(missing.consoleErrors.length, 0);
});
