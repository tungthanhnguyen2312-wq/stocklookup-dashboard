const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const vf = require(path.join(root, "assets/js/value-format.js"));
const vc = require(path.join(root, "assets/js/valuation-coverage.js"));
const ws = require(path.join(root, "assets/js/investment-workspace.js"));
const wb = require(path.join(root, "assets/js/investigation-workbench.js"));
const cs = require(path.join(root, "assets/js/capability-sync.js"));

const SESSION = "2026-12-26";

function makeCard(ticker, extra) {
  return Object.assign({
    ticker,
    as_of_session: SESSION,
    sector: "Doanh nghiệp",
    entity_class: "corporate",
    research_action_posture: "WAIT_FOR_CONFIRMATION",
    evidence_currency: "CURRENT_SESSION",
    entry_state: "BASE_BUILDING",
    fundamental: { state: "PROFITABLE" },
    valuation: { relative_research_state: "UNAVAILABLE", method_diagnostics: {} },
    lineage: { per_axis_freshness: { technical: "CURRENT" } },
    why: { deterministic_reasons: [], financial_analysis: { compact: { feature_fitness: {} } } },
    counter_thesis: { key_counter_thesis: [] },
  }, extra || {});
}

function makeLocalRow(ticker, extra) {
  return Object.assign({
    ticker,
    entity_class: "corporate",
    period_end: "2026-09-30",
    metrics: {
      pe_ttm: { value: 10.5, method: "P/E_TTM", screen_eligible: true, reporting_period: "2026-Q3", period_end: "2026-09-30" },
      roe_ttm: { value: 0.16, method: "ROE_TTM", screen_eligible: true, reporting_period: "2026-Q3", period_end: "2026-09-30" },
      ev_sales: { value: 1.2, method: "EV/SALES", screen_eligible: true, reporting_period: "2026-Q3", period_end: "2026-09-30" },
    },
    reviewed_revenue: {
      ytd_growth: 0.12,
      ytd_gross_margin: 0.24,
      prior_ytd_gross_margin: 0.21,
    },
    reviewed_debt: {
      net_debt_to_equity: 0.25,
      operating_cash_flow_vnd: 120e9,
      pbt_vnd: 150e9,
      flow_months: 9,
    },
  }, extra || {});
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

// ---------------------------------------------------------------------------
// 1. Shared shortCompanyName helper
// ---------------------------------------------------------------------------
test("1. shortCompanyName strips Vietnamese legal forms properly and never returns empty", () => {
  assert.equal(vf.shortCompanyName("Công ty Cổ phần Ví dụ"), "Ví dụ");
  assert.equal(vf.shortCompanyName("Công ty cổ phần Mẫu Một"), "Mẫu Một");
  assert.equal(vf.shortCompanyName("CTCP Nhựa Mẫu"), "Nhựa Mẫu");
  assert.equal(vf.shortCompanyName("Tổng Công ty Thiết bị Mẫu - CTCP"), "Tổng Công ty Thiết bị Mẫu");
  assert.equal(vf.shortCompanyName("Tổng Công ty Hàng hải Mẫu - Công ty Cổ phần"), "Tổng Công ty Hàng hải Mẫu");
  assert.equal(vf.shortCompanyName("Tổng Công ty Mẫu"), "Tổng Công ty Mẫu");
  assert.equal(vf.shortCompanyName("Ngân hàng Thương mại Cổ phần Á Mẫu"), "Ngân hàng Á Mẫu");
  assert.equal(vf.shortCompanyName("Ngân hàng Thương mại Cổ phần Đầu tư Mẫu - CTCP"), "Ngân hàng Đầu tư Mẫu");
  assert.equal(vf.shortCompanyName("Ngân hàng TMCP Kỹ thuật Mẫu"), "Ngân hàng Kỹ thuật Mẫu");
  assert.equal(vf.shortCompanyName("Tập đoàn Mẫu - CTCP"), "Tập đoàn Mẫu");
  assert.equal(vf.shortCompanyName("Tập đoàn Mẫu - Công ty Cổ phần"), "Tập đoàn Mẫu");
  assert.equal(vf.shortCompanyName("Công ty Cổ phần   Nhiều   Khoảng trắng  -  CTCP."), "Nhiều Khoảng trắng");

  // Decomposed NFD Vietnamese input
  const nfd = "Công ty Cổ phần Đại Dương Mẫu".normalize("NFD");
  assert.equal(vf.shortCompanyName(nfd), "Đại Dương Mẫu");

  // Never returns empty for non-empty names
  for (const edge of ["CTCP", "Công ty Cổ phần", "Ngân hàng Thương mại Cổ phần", "- CTCP", "Công ty Cổ phần - CTCP"]) {
    const out = vf.shortCompanyName(edge);
    assert.ok(out.length > 0, `Expected non-empty for "${edge}"`);
  }
  assert.equal(vf.shortCompanyName("Ngân hàng Thương mại Cổ phần"), "Ngân hàng");

  // Optional missing names stay empty
  assert.equal(vf.shortCompanyName(""), "");
  assert.equal(vf.shortCompanyName("   "), "");
  assert.equal(vf.shortCompanyName(null), "");
  assert.equal(vf.shortCompanyName(undefined), "");
});

// ---------------------------------------------------------------------------
// 2. Accent-free search normalization & match ranking
// ---------------------------------------------------------------------------
test("2. normalizeSearchText and companyNameMatchRank handle accents, đ=d, and exact ranking tiers", () => {
  assert.equal(vf.normalizeSearchText("Tập đoàn Hòa Mẫu"), "tap doan hoa mau");
  assert.equal(vf.normalizeSearchText("Đại Dương Đen"), "dai duong den");
  assert.equal(vf.normalizeSearchText("ĐẦU TƯ".normalize("NFD")), "dau tu");

  assert.equal(vf.companyNameMatchRank("AB", "Công ty Cổ phần Ví dụ", "ab"), 0); // exact ticker
  assert.equal(vf.companyNameMatchRank("ABC", "Công ty Cổ phần Ví dụ", "ab"), 1); // ticker prefix
  assert.equal(vf.companyNameMatchRank("SYN1", "Tập đoàn Hòa Mẫu", "hoa mau"), 2); // name word prefix
  assert.equal(vf.companyNameMatchRank("SYN2", "Công ty Cổ phần Đại Dương Mẫu", "dai duong"), 2); // đ = d
  assert.equal(vf.companyNameMatchRank("SYN2", "Công ty Cổ phần Đại Dương Mẫu", "ĐẠI"), 2); // uppercase Đ
  assert.equal(vf.companyNameMatchRank("SYN2", "Công ty Cổ phần Đại Dương Mẫu", "uong"), 3); // name contains
  assert.equal(vf.companyNameMatchRank("XABZ", "Công ty Cổ phần Ví dụ", "ab"), 4); // ticker contains
  assert.equal(vf.companyNameMatchRank("SYN1", "Tập đoàn Hòa Mẫu", "khong khop"), -1);
  assert.equal(vf.companyNameMatchRank("SYN1", "Tập đoàn Hòa Mẫu", "   "), -1);
  assert.equal(vf.companyNameMatchRank("SYN1", "", "hoa"), -1);
  assert.equal(vf.companyNameMatchRank("SYN1", "Tập đoàn Hòa Mẫu".normalize("NFD"), "hoa mau"), 2);
});

// ---------------------------------------------------------------------------
// 3. Company page heading (dossier)
// ---------------------------------------------------------------------------
test("3. dossier heading shows short name under ticker on LOCAL with title, escapes XSS, leaves PUBLIC unchanged", () => {
  const card = makeCard("SYN1");
  const fullName = 'Công ty Cổ phần Thép & "Mẫu" <script>';
  const rowWithName = makeLocalRow("SYN1", { company_name: fullName, industry: "Thép mẫu" });
  const rowWithoutName = makeLocalRow("SYN1", { industry: "Thép mẫu" });

  const modelWith = wb.buildDossier(card, { ticker: "SYN1", session: SESSION, localValuation: { ok: true, row: rowWithName } });
  const modelWithout = wb.buildDossier(card, { ticker: "SYN1", session: SESSION, localValuation: { ok: true, row: rowWithoutName } });

  const localHtmlWith = wb.dossierHtml(modelWith, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(localHtmlWith, /<script>/);
  assert.match(localHtmlWith, /class="wb-dossier-company"[^>]*title="Công ty Cổ phần Thép &amp; &quot;Mẫu&quot; &lt;script&gt;">Thép &amp; &quot;Mẫu&quot; &lt;script&gt;<\/div>/);
  assert.ok(localHtmlWith.indexOf('id="wb-dossier-heading"') < localHtmlWith.indexOf('class="wb-dossier-company"'));

  const localHtmlWithout = wb.dossierHtml(modelWithout, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(localHtmlWithout, /wb-dossier-company|data-local-company-name/);

  // PUBLIC output is byte-for-byte identical with or without company_name
  const pubWith = wb.dossierHtml(modelWith, { publicationSurface: "PUBLIC" });
  const pubWithout = wb.dossierHtml(modelWithout, { publicationSurface: "PUBLIC" });
  assert.equal(pubWith, pubWithout);
  assert.doesNotMatch(pubWith, /wb-dossier-company|data-local-company-name|Thép &amp;/);
});

// ---------------------------------------------------------------------------
// 4. Private analysis table + text filter + CSS
// ---------------------------------------------------------------------------
test("4. analysis table shows short name under ticker keeping industry, escapes XSS, PUBLIC unchanged, and filters by name", () => {
  const card = makeCard("SYN1", { sector: "Doanh nghiệp" });
  const rec = ws.analysisRecord(card);
  const fullName = 'Công ty Cổ phần Đại Dương & "Mẫu" <img src=x>';
  const rowWithName = makeLocalRow("SYN1", { company_name: fullName, industry: "Vật liệu mẫu" });
  const rowWithoutName = makeLocalRow("SYN1", { industry: "Vật liệu mẫu" });

  // Compact & full LOCAL views
  for (const viewMode of ["compact", "full"]) {
    const html = ws.analysisRowHtml(rec, { localActive: true, localRow: rowWithName, viewMode });
    assert.doesNotMatch(html, /<img src=x>/);
    assert.match(html, /class="cockpit-note ws-ticker-company"[^>]*title="Công ty Cổ phần Đại Dương &amp; &quot;Mẫu&quot; &lt;img src=x&gt;">Đại Dương &amp; &quot;Mẫu&quot; &lt;img src=x&gt;<\/div>/);
    assert.match(html, /data-local-industry="Vật liệu mẫu"/);
    assert.ok(html.indexOf('data-select-ticker="SYN1"') < html.indexOf("ws-ticker-company"));
    assert.ok(html.indexOf("ws-ticker-company") < html.indexOf('data-local-industry="Vật liệu mẫu"'));

    const htmlNoName = ws.analysisRowHtml(rec, { localActive: true, localRow: rowWithoutName, viewMode });
    assert.doesNotMatch(htmlNoName, /ws-ticker-company|data-local-company-name/);
    assert.match(htmlNoName, /data-local-industry="Vật liệu mẫu"/);
  }

  // PUBLIC ignores localRow completely (byte-for-byte identical)
  const pubWith = ws.analysisRowHtml(rec, { localActive: false, localRow: rowWithName, viewMode: "compact" });
  const pubWithout = ws.analysisRowHtml(rec, { localActive: false, localRow: null, viewMode: "compact" });
  assert.equal(pubWith, pubWithout);
  assert.doesNotMatch(pubWith, /ws-ticker-company|Đại Dương/);

  // CSS rules for ellipsis on one line including phones
  const css = fs.readFileSync(path.join(root, "assets/css/investment-workspace.css"), "utf8");
  assert.match(css, /\.ws-ticker-company\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(css, /\.ws-ticker-company\s*\{[^}]*overflow:\s*hidden/);
  assert.match(css, /\.ws-ticker-company\s*\{[^}]*text-overflow:\s*ellipsis/);
  assert.match(css, /@media\s*\(max-width:\s*768px\)[\s\S]*#analysis-table\.is-compact\s+\.ws-ticker-company/);

  // matchesSearch supports accent-insensitive company_name on LOCAL row, ignores missing localRow
  assert.equal(ws.matchesSearch("SYN1", card, "dai duong", rowWithName), true);
  assert.equal(ws.matchesSearch("SYN1", card, "ĐẠI", rowWithName), true);
  assert.equal(ws.matchesSearch("SYN1", card, "dai duong", null), false);
  assert.equal(ws.matchesSearch("SYN1", card, "syn1", null), true);

  // filterAndSortAnalysisRows ranks by exact ticker > ticker prefix > name word prefix > name contains when sortKey unset
  const idx = vc.validateLocalIndex(makeLocalIndex([
    makeLocalRow("XMA", { company_name: "Công ty Cổ phần Ví dụ Khác" }),
    makeLocalRow("ZZ1", { company_name: "Công ty Cổ phần Mẫu An" }),
    makeLocalRow("ZZ2", { company_name: "Công ty Cổ phần Bìnhmẫu" }),
    makeLocalRow("MAB", { company_name: "Công ty Cổ phần Ví dụ" }),
    makeLocalRow("MA", { company_name: "Công ty Cổ phần Ví dụ" }),
  ]), SESSION);
  const base = ["XMA", "ZZ1", "ZZ2", "MAB", "MA"].map((t) => ws.analysisRecord(makeCard(t)));
  const origWindow = global.window;
  global.window = { BUILD_INFO: { publication_surface: "LOCAL", market_session: SESSION } };
  try {
    const ranked = ws.filterAndSortAnalysisRows(base, idx, { filters: ws.defaultLocalAnalysisFilters(""), sortKey: "", sortDir: "", query: "ma" });
    assert.deepEqual(ranked.map((r) => r.ticker), ["MA", "MAB", "ZZ1", "ZZ2", "XMA"]);
  } finally {
    if (origWindow === undefined) delete global.window;
    else global.window = origWindow;
  }
});

// ---------------------------------------------------------------------------
// 5. Private comparison header
// ---------------------------------------------------------------------------
test("5. private comparison header shows short name under ticker on LOCAL, leaves PUBLIC and no-name unchanged", () => {
  const rowsWith = [
    makeLocalRow("SYN1", { company_name: 'Tổng Công ty Mẫu Một - CTCP' }),
    makeLocalRow("SYN2", { company_name: 'Ngân hàng Thương mại Cổ phần Mẫu <Hai>', entity_class: "bank" }),
  ];
  const rowsWithout = [
    makeLocalRow("SYN1"),
    makeLocalRow("SYN2", { entity_class: "bank" }),
  ];
  const entries = [
    { ticker: "SYN1", thin: makeCard("SYN1"), detail: makeCard("SYN1") },
    { ticker: "SYN2", thin: makeCard("SYN2", { entity_class: "bank" }), detail: makeCard("SYN2", { entity_class: "bank" }) },
  ];

  const cmpWith = wb.buildComparison(entries, { session: SESSION, localIndex: makeLocalIndex(rowsWith) });
  const cmpWithout = wb.buildComparison(entries, { session: SESSION, localIndex: makeLocalIndex(rowsWithout) });

  const localHtml = wb.comparisonHtml(cmpWith, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(localHtml, /<Hai>/);
  assert.match(localHtml, /class="wb-compare-company"[^>]*title="Tổng Công ty Mẫu Một - CTCP">Tổng Công ty Mẫu Một<\/div>/);
  assert.match(localHtml, /class="wb-compare-company"[^>]*title="Ngân hàng Thương mại Cổ phần Mẫu &lt;Hai&gt;">Ngân hàng Mẫu &lt;Hai&gt;<\/div>/);

  const localWithoutHtml = wb.comparisonHtml(cmpWithout, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(localWithoutHtml, /wb-compare-company|data-local-company-name/);

  // PUBLIC output byte-for-byte identical
  const pubWith = wb.comparisonHtml(cmpWith, { publicationSurface: "PUBLIC" });
  const pubWithout = wb.comparisonHtml(cmpWithout, { publicationSurface: "PUBLIC" });
  assert.equal(pubWith, pubWithout);
  assert.doesNotMatch(pubWith, /wb-compare-company|Tổng Công ty Mẫu Một/);
});

// ---------------------------------------------------------------------------
// 6. CSV export keeps full company name
// ---------------------------------------------------------------------------
test("6. CSV export Công ty column keeps the full legal company name", () => {
  const fullName = "Công ty Cổ phần Tập đoàn Ví dụ Mẫu";
  const rows = [
    makeLocalRow("SYN1", { company_name: fullName, industry: "Sản xuất mẫu" }),
    makeLocalRow("SYN2", { company_name: "=Formula Co", industry: "Công nghệ mẫu" }),
  ];
  const validated = vc.validateLocalIndex(makeLocalIndex(rows), SESSION);
  const recs = [ws.analysisRecord(makeCard("SYN1")), ws.analysisRecord(makeCard("SYN2"))];
  const csv = ws.buildLocalAnalysisCsv(recs, validated, { session: SESSION });
  const lines = csv.slice(1).split("\r\n");
  assert.match(lines[0], /^Mã,Công ty,Ngành,/);
  assert.ok(lines[1].startsWith(`SYN1,${fullName},Sản xuất mẫu,`), `Unexpected CSV line: ${lines[1]}`);
  assert.ok(lines[2].startsWith(`SYN2,'=Formula Co,Công nghệ mẫu,`), `Unexpected CSV line: ${lines[2]}`);
});

// ---------------------------------------------------------------------------
// 7. Ctrl+K global search: ranking, limits, accents, empty state, PUBLIC unchanged, lazy load
// ---------------------------------------------------------------------------
test("7. global search ranks accurately, caps results at 25/15, shows short name + industry, escapes XSS, handles empty state", () => {
  const tickersMap = {
    HO: { close: 10, strategies: ["S1"] },
    HOA: { close: 20, strategies: ["S1"] },
    XHO: { close: 30 },
    ZZ1: { close: 40 },
    ZZ2: { close: 50 },
    DD1: { close: 60 },
  };
  const localRowsByTicker = {
    HO: { ticker: "HO", company_name: "Công ty Cổ phần Ví dụ", industry: "Ngành Một" },
    HOA: { ticker: "HOA", company_name: "Công ty Cổ phần Ví dụ Hai", industry: "Ngành Hai" },
    XHO: { ticker: "XHO", company_name: "Công ty Cổ phần Khác", industry: "Ngành Ba" },
    ZZ1: { ticker: "ZZ1", company_name: "Tập đoàn Hòa Mẫu", industry: "Thép mẫu" },
    ZZ2: { ticker: "ZZ2", company_name: 'Công ty Cổ phần Nhohoàng <script>', industry: 'Vật liệu & "Mẫu"' },
    DD1: { ticker: "DD1", company_name: "Công ty Cổ phần Đại Dương Mẫu", industry: "Cảng mẫu" },
  };

  // Exact ticker -> ticker prefix -> name word prefix -> name contains -> ticker contains
  const ranked = cs.searchTickers(tickersMap, "ho", { publicationSurface: "LOCAL", localRowsByTicker });
  assert.deepEqual(ranked, ["HO", "HOA", "ZZ1", "ZZ2", "XHO"]);

  // Accent-insensitive & đ = d
  assert.deepEqual(cs.searchTickers(tickersMap, "hoa mau", { publicationSurface: "LOCAL", localRowsByTicker }), ["ZZ1"]);
  assert.deepEqual(cs.searchTickers(tickersMap, "dai duong", { publicationSurface: "LOCAL", localRowsByTicker }), ["DD1"]);

  // Result line shows ticker, short name (title=full), industry, and escapes XSS
  const html = cs.renderGlobalSearchResultsHtml(tickersMap, "hoa mau", { strategy_summary: { strategies: [] } }, { publicationSurface: "LOCAL", localRowsByTicker });
  assert.match(html, /<strong>ZZ1<\/strong>/);
  assert.match(html, /class="cs-modal-company"[^>]*title="Tập đoàn Hòa Mẫu">Tập đoàn Hòa Mẫu<\/span>/);
  assert.match(html, /data-local-industry="Thép mẫu">Thép mẫu<\/span>/);

  const xssHtml = cs.renderGlobalSearchResultsHtml(tickersMap, "nhohoang", { strategy_summary: { strategies: [] } }, { publicationSurface: "LOCAL", localRowsByTicker });
  assert.doesNotMatch(xssHtml, /<script>/);
  assert.match(xssHtml, /title="Công ty Cổ phần Nhohoàng &lt;script&gt;">Nhohoàng &lt;script&gt;<\/span>/);
  assert.match(xssHtml, /data-local-industry="Vật liệu &amp; &quot;Mẫu&quot;"/);

  // Row without company_name behaves identically to today
  const noNameMap = { AAA: { close: 12.5, ret1d: 0.01, rsi14: 55 } };
  const noNameHtml = cs.renderGlobalSearchResultsHtml(noNameMap, "aaa", {}, { publicationSurface: "LOCAL", localRowsByTicker: {} });
  assert.doesNotMatch(noNameHtml, /cs-modal-company|cs-modal-industry/);
  assert.match(noNameHtml, /<strong>AAA<\/strong>/);

  // PUBLIC output unchanged even if localRowsByTicker is passed
  const pubWith = cs.renderGlobalSearchResultsHtml(tickersMap, "ho", {}, { publicationSurface: "PUBLIC", localRowsByTicker });
  const pubWithout = cs.renderGlobalSearchResultsHtml(tickersMap, "ho", {}, { publicationSurface: "PUBLIC" });
  assert.equal(pubWith, pubWithout);
  assert.doesNotMatch(pubWith, /ZZ1|ZZ2|Tập đoàn|Thép mẫu/);

  // Empty state: plain Vietnamese, suggests checking spelling, no invented matches
  const emptyHtml = cs.renderGlobalSearchResultsHtml(tickersMap, "khongtontai", {}, { publicationSurface: "LOCAL", localRowsByTicker });
  assert.match(emptyHtml, /data-search-empty="true"/);
  assert.match(emptyHtml, /role="status"/);
  assert.match(emptyHtml, /aria-live="polite"/);
  assert.match(emptyHtml, /kiểm tra lại chính tả/i);
  assert.doesNotMatch(emptyHtml, /cs-modal-row/);

  // Cap limits: 25 with query, 15 empty
  const bigMap = {};
  const bigLocal = {};
  for (let i = 0; i < 40; i++) {
    const tk = `M${String(i).padStart(2, "0")}`;
    bigMap[tk] = { strategies: ["S1"] };
    bigLocal[tk] = { ticker: tk, company_name: `Công ty Cổ phần Mẫu ${i}`, industry: "Mẫu" };
  }
  assert.equal(cs.searchTickers(bigMap, "mau", { publicationSurface: "LOCAL", localRowsByTicker: bigLocal }).length, 25);
  assert.equal(cs.searchTickers(bigMap, "", { publicationSurface: "LOCAL", localRowsByTicker: bigLocal }).length, 15);

  // Technical table filter also matches company_name when localRowsByTicker is supplied
  const techFiltered = cs.filterTechnicalTickers(tickersMap, { query: "dai duong" }, localRowsByTicker);
  assert.deepEqual(techFiltered.map((r) => r.ticker), ["DD1"]);
  assert.deepEqual(cs.filterTechnicalTickers(tickersMap, { query: "dai duong" }, null), []);
});

test("7b. mountGlobalSearch loads private index lazily only on LOCAL and only when opened, with keyboard + aria-live", async () => {
  function runHarness(surface) {
    let loadCalls = 0;
    const listeners = {};
    const elementsById = {};
    const makeEl = (id, tag = "div") => {
      const elListeners = {};
      const el = {
        id,
        tagName: tag.toUpperCase(),
        hidden: false,
        value: "",
        className: "",
        textContent: "",
        _innerHTML: "",
        attrs: {},
        style: {},
        setAttribute(k, v) { this.attrs[k] = String(v); },
        getAttribute(k) { return this.attrs[k] ?? null; },
        addEventListener(type, fn) { (elListeners[type] = elListeners[type] || []).push(fn); },
        dispatch(type, ev = {}) {
          const event = Object.assign({ target: this, preventDefault() {} }, ev);
          (elListeners[type] || []).forEach((fn) => fn(event));
        },
        focus() { doc.activeElement = this; },
        insertAdjacentElement(_pos, node) { elementsById[node.id] = node; },
        querySelector(sel) {
          if (sel === "a.cs-modal-row" && this._innerHTML.includes("cs-modal-row")) {
            return { getAttribute: () => "investment-workspace.html?ticker=ZZ1&view=dossier" };
          }
          return null;
        },
        querySelectorAll(sel) {
          if (sel === "a.cs-modal-row") return this._rows || [];
          return [];
        },
      };
      Object.defineProperty(el, "innerHTML", {
        get() { return this._innerHTML; },
        set(val) {
          this._innerHTML = String(val);
          // Register key modal nodes when backdrop HTML is written
          if (this.id === "cs-search-modal") {
            elementsById["cs-search-input"] = makeEl("cs-search-input", "input");
            elementsById["cs-search-close"] = makeEl("cs-search-close", "button");
            elementsById["cs-search-status"] = makeEl("cs-search-status", "div");
            elementsById["cs-search-results"] = makeEl("cs-search-results", "div");
          }
          if (this.id === "cs-search-results") {
            const count = (this._innerHTML.match(/class="cs-modal-row"/g) || []).length;
            this._rows = Array.from({ length: count }, (_, i) => makeEl(`row-${i}`, "a"));
          }
        },
      });
      return el;
    };

    const spacer = makeEl("spacer", "div");
    const topbar = { querySelector: (sel) => (sel === ".vs-topbar-spacer" ? spacer : null) };
    const doc = {
      activeElement: null,
      body: {
        appendChild(node) { elementsById[node.id] = node; },
      },
      querySelector(sel) { return sel === ".vs-topbar" ? topbar : null; },
      getElementById(id) { return elementsById[id] || null; },
      createElement(tag) { return makeEl("", tag); },
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    };

    const origWindow = global.window;
    const origDocument = global.document;
    global.document = doc;
    global.window = {
      BUILD_INFO: { publication_surface: surface, market_session: SESSION },
      VSValueFormat: vf,
      VSValuationCoverage: {
        loadLocalIndex(session) {
          loadCalls++;
          assert.equal(session, SESSION);
          return Promise.resolve({
            ok: true,
            session,
            rowsByTicker: {
              ZZ1: { ticker: "ZZ1", company_name: "Tập đoàn Hòa Mẫu", industry: "Thép mẫu" },
            },
          });
        },
      },
      location: { href: "" },
    };

    try {
      const indexPayload = {
        as_of_session: SESSION,
        tickers: {
          ZZ1: { close: 20, strategies: ["S1"] },
        },
      };
      const summary = { as_of_session: SESSION, strategy_summary: { strategies: [] } };
      cs.mountGlobalSearch(indexPayload, summary);
      const callsAfterMount = loadCalls;

      const btn = elementsById["cs-global-search-btn"];
      doc.activeElement = btn;
      btn.dispatch("click");
      const callsAfterOpen = loadCalls;

      return {
        callsAfterMount,
        callsAfterOpen,
        elementsById,
        doc,
        restore() {
          if (origWindow === undefined) delete global.window; else global.window = origWindow;
          if (origDocument === undefined) delete global.document; else global.document = origDocument;
        },
      };
    } catch (err) {
      if (origWindow === undefined) delete global.window; else global.window = origWindow;
      if (origDocument === undefined) delete global.document; else global.document = origDocument;
      throw err;
    }
  }

  // PUBLIC never calls loadLocalIndex
  const pub = runHarness("PUBLIC");
  try {
    assert.equal(pub.callsAfterMount, 0);
    assert.equal(pub.callsAfterOpen, 0);
  } finally {
    pub.restore();
  }

  // LOCAL does NOT call at mount; calls ONCE on open and re-renders results + aria-live status
  const loc = runHarness("LOCAL");
  try {
    assert.equal(loc.callsAfterMount, 0);
    assert.equal(loc.callsAfterOpen, 1);
    const input = loc.elementsById["cs-search-input"];
    const results = loc.elementsById["cs-search-results"];
    const status = loc.elementsById["cs-search-status"];
    const backdrop = loc.elementsById["cs-search-modal"];
    input.value = "hoa mau";
    await new Promise((r) => setTimeout(r, 20));
    assert.match(results.innerHTML, /<strong>ZZ1<\/strong>/);
    assert.match(results.innerHTML, /Tập đoàn Hòa Mẫu/);
    assert.match(results.innerHTML, /Thép mẫu/);
    assert.match(status.textContent, /1 kết quả phù hợp/);

    // ArrowDown focuses first row, ArrowUp returns to input, Escape closes & restores focus
    input.dispatch("keydown", { key: "ArrowDown" });
    assert.equal(loc.doc.activeElement, results._rows[0]);
    results.dispatch("keydown", { key: "ArrowUp" });
    assert.equal(loc.doc.activeElement, input);
    input.dispatch("keydown", { key: "Escape" });
    assert.equal(backdrop.hidden, true);
    assert.equal(loc.doc.activeElement, loc.elementsById["cs-global-search-btn"]);
  } finally {
    loc.restore();
  }
});
