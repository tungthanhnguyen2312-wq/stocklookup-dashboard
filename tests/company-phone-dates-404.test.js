"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const vc = require(path.join(root, "assets/js/valuation-coverage.js"));
const wb = require(path.join(root, "assets/js/investigation-workbench.js"));
const q3 = require(path.join(root, "assets/js/q3-research.js"));

const stripTags = (html) => String(html || "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/&lt;/g, "<")
  .replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/&[a-z#0-9]+;/g, " ")
  .replace(/\s+/g, " ")
  .trim();

const SYNTH_SESSION = "2026-09-30";

const SYNTH_METHODS = {
  "P/E": {
    status: "INPUT_BLOCKED",
    value: null,
    as_of_session: SYNTH_SESSION,
    blocker_reason_codes: ["TTM_INPUT_UNAVAILABLE", "NEGATIVE_OR_NON_POSITIVE_EARNINGS"],
  },
  "P/E_TTM": {
    status: "RESEARCH_USABLE",
    value: 11.2,
    as_of_session: SYNTH_SESSION,
    reporting_period: "2026-Q3",
    tier: "RESEARCH",
    source: "PROVIDER_RESEARCH",
  },
  "P/B": {
    status: "RESEARCH_USABLE",
    value: 1.85,
    as_of_session: SYNTH_SESSION,
    reporting_period: "2026-Q3",
    tier: "RESEARCH",
    source: "PROVIDER_RESEARCH",
  },
  "EV/EBITDA": {
    status: "INPUT_BLOCKED",
    value: null,
    as_of_session: SYNTH_SESSION,
    blocker_reason_codes: ["EXACT_EBITDA_COMPARABILITY_NOT_RETAINED"],
  },
  "P/S": {
    applicability: "NOT_APPLICABLE",
    status: "NOT_APPLICABLE",
    value: null,
    as_of_session: SYNTH_SESSION,
    blocker_reason_codes: ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"],
  },
};

const SYNTH_LOCAL_ROW = {
  ticker: "SYN1",
  metrics: {
    pe_ttm: {
      value: 10.5,
      method: "P/E_TTM",
      tier: "PROVIDER_RESEARCH",
      provider: "VCI",
      reporting_period: "2026-Q3",
      share_basis_date: "2026-09-30",
      screen_eligible: false,
      screen_ineligible_reasons: ["WARNING:non_recurring_research_candidate"],
    },
    pb: {
      value: 1.6,
      method: "P/B",
      tier: "PROVIDER_RESEARCH",
      provider: "VCI",
      reporting_period: "2026-Q3",
      screen_eligible: true,
    },
  },
};

test("Point 1: private valuation table uses data-label, table ARIA roles, escaping, and <=760px block CSS", () => {
  const xssRow = {
    ticker: "SYN1",
    metrics: {
      pe_ttm: {
        value: 10.5,
        method: "P/E_TTM",
        tier: "PROVIDER_RESEARCH",
        provider: 'VCI',
        reporting_period: "2026-Q3",
        share_basis_date: "2026-09-30",
        screen_eligible: false,
        screen_ineligible_reasons: ["WARNING:non_recurring_research_candidate"],
      },
    },
  };
  const card = { ticker: "SYN1", as_of_session: SYNTH_SESSION, valuation: { method_diagnostics: SYNTH_METHODS } };
  const model = wb.buildDossier(card, { ticker: "SYN1", session: SYNTH_SESSION, localValuation: { ok: true, row: xssRow } });
  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });

  const tableMatch = html.match(/<table[^>]*data-local-valuation-table="true"[\s\S]*?<\/table>/);
  assert.ok(tableMatch, "private valuation table rendered once");
  const tableHtml = tableMatch[0];
  assert.match(tableHtml, /role="table"/);
  assert.match(tableHtml, /role="rowgroup"/);
  assert.match(tableHtml, /role="columnheader"/);
  assert.match(tableHtml, /role="cell"/);
  for (const label of ["Chỉ số", "Giá trị", "Mức dùng", "Kỳ, bậc &amp; nguồn", "Lý do chưa đủ điều kiện sàng lọc"]) {
    assert.ok(tableHtml.includes(`data-label="${label}"`), `missing data-label="${label}"`);
  }
  assert.equal((tableHtml.match(/data-local-method="P\/E_TTM"/g) || []).length, 1, "single copy of row data");
  assert.match(tableHtml, /30\/09\/2026/);

  const wbCss = fs.readFileSync(path.join(root, "assets/css/investigation-workbench.css"), "utf8");
  const idx = wbCss.indexOf("table[data-local-valuation-table=\"true\"]");
  assert.ok(idx > 0);
  const block = wbCss.slice(wbCss.lastIndexOf("@media (max-width: 760px)", idx));
  assert.match(block, /grid-template-columns:\s*minmax\(0,\s*1\.15fr\)\s*minmax\(0,\s*0\.85fr\)/);
  assert.match(block, /clip-path:\s*inset\(50%\)/, "thead visually hidden, not display:none");
  assert.doesNotMatch(block, /> thead\s*\{[^}]*display:\s*none/);
  assert.match(block, /attr\(data-label\)/);
  assert.match(block, /overflow-x:\s*visible/);
  assert.doesNotMatch(block, /--danger|--success|tone-adverse|tone-constructive|\bred\b|\bgreen\b/i);
});

test("Point 1: renderTickerValuationMethodsHtml uses data-label, roles, escaping, and capability-sync.css <=760px block CSS", () => {
  const html = vc.renderTickerValuationMethodsHtml('<SYN"1>', SYNTH_METHODS, {
    publicationSurface: "LOCAL",
    session: SYNTH_SESSION,
    localValuationRow: SYNTH_LOCAL_ROW,
  });
  assert.doesNotMatch(html, /<SYN"1>/);
  assert.match(html, /&lt;SYN&quot;1&gt;/);
  assert.match(html, /role="table"/);
  assert.match(html, /role="columnheader"/);
  assert.match(html, /role="cell"/);
  for (const label of [
    "Phương pháp &amp; bậc thẩm quyền",
    "Giá trị / Trạng thái",
    "Tình trạng &amp; mức sử dụng",
    "Ngày, kỳ báo cáo &amp; nguồn",
    "Lý do &amp; giới hạn từ nguồn phát hành",
  ]) {
    assert.ok(html.includes(`data-label="${label}"`), `missing data-label="${label}"`);
  }

  const csCss = fs.readFileSync(path.join(root, "assets/css/capability-sync.css"), "utf8");
  const mediaStart = csCss.indexOf("@media (max-width: 760px)");
  assert.ok(mediaStart > 0, "capability-sync.css has @media (max-width: 760px)");
  const block = csCss.slice(mediaStart);
  assert.match(block, /\.vc-panel\[data-vc-panel="ticker"\] \.vc-table \.vc-method-row\s*\{[^}]*display:\s*grid/);
  assert.match(block, /grid-template-columns:\s*minmax\(0,\s*1\.15fr\)\s*minmax\(0,\s*0\.85fr\)/);
  assert.match(block, /td:last-child\s*\{[^}]*min-width:\s*0/);
  assert.match(block, /clip-path:\s*inset\(50%\)/);
  assert.match(block, /border-radius:\s*999px/, "usage status displayed as chip");
  assert.doesNotMatch(block, /> thead\s*\{[^}]*display:\s*none/);
});

test("Point 2: rows with figures come first in original order; empty rows fold into closed <details> with zero lost rows or reasons", () => {
  const html = vc.renderTickerValuationMethodsHtml("SYN1", SYNTH_METHODS, {
    publicationSurface: "LOCAL",
    session: SYNTH_SESSION,
  });
  const parts = html.split("<details");
  assert.equal(parts.length, 2, "exactly one closed <details> block");
  const [shown, foldedRaw] = parts;

  // Main table: P/E_TTM before P/B (original CORE_METHOD_ORDER order)
  const shownMethods = [...shown.matchAll(/data-vc-method="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(shownMethods, ["P/E_TTM", "P/B"]);

  // Folded <details> is closed (no open attribute) and holds P/E, EV/EBITDA, P/S
  const openTag = foldedRaw.slice(0, foldedRaw.indexOf(">"));
  assert.doesNotMatch(openTag, /\bopen\b/);
  assert.match(openTag, /data-vc-empty-methods="3"/);
  const foldedMethods = [...foldedRaw.matchAll(/data-vc-method="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(foldedMethods, ["P/E", "P/S", "EV/EBITDA"]);

  // Total rows preserved
  assert.equal(shownMethods.length + foldedMethods.length, Object.keys(SYNTH_METHODS).length);

  // Every reason code & Vietnamese label from folded rows is intact
  const foldedText = stripTags(foldedRaw);
  for (const code of [
    "TTM_INPUT_UNAVAILABLE",
    "NEGATIVE_OR_NON_POSITIVE_EARNINGS",
    "EXACT_EBITDA_COMPARABILITY_NOT_RETAINED",
    "SECTOR_ENTITY_METHOD_NOT_SUPPORTED",
  ]) {
    assert.ok(foldedRaw.includes(`data-reason-code="${code}"`), `missing reason code ${code}`);
    const label = vc.mapCodeLabel(code, "reason").label;
    assert.ok(foldedText.includes(label), `missing Vietnamese reason "${label}"`);
  }

  // Case where NO method has a figure: no empty main table, all rows inside closed <details>
  const onlyEmpty = {
    "P/E": SYNTH_METHODS["P/E"],
    "EV/EBITDA": SYNTH_METHODS["EV/EBITDA"],
  };
  const allEmptyHtml = vc.renderTickerValuationMethodsHtml("SYN2", onlyEmpty, {
    publicationSurface: "LOCAL",
    session: SYNTH_SESSION,
  });
  const [before, foldedEmpty] = allEmptyHtml.split("<details");
  assert.doesNotMatch(before, /<table/);
  assert.equal(([...foldedEmpty.matchAll(/data-vc-method="/g)] || []).length, 2);
});

test("Point 3: shared date & period helpers format only complete ISO dates and quarters, never attributes/URLs/keys", () => {
  assert.equal(vc.formatDisplayDate("2026-09-30"), "30/09/2026");
  assert.equal(vc.formatDisplayDate("2026-09"), "2026-09");
  assert.equal(vc.formatDisplayDate("2026-02-30"), "2026-02-30");
  assert.equal(vc.formatDisplayDate("2026-13-01"), "2026-13-01");
  assert.equal(vc.formatDisplayDate("2026-09-30T10:30:00+07:00"), "2026-09-30T10:30:00+07:00");
  assert.equal(vc.formatDisplayDate("2026-Q3"), "2026-Q3");

  assert.equal(vc.formatDisplayPeriod("2026-Q3"), "quý 3/2026");
  assert.equal(vc.formatDisplayPeriod("2025-Q1"), "quý 1/2025");
  assert.equal(vc.formatDisplayPeriod("2026-Q5"), "2026-Q5");
  assert.equal(vc.formatDisplayPeriod("2026-09-30"), "30/09/2026");
  assert.equal(vc.formatDisplayPeriod("2026-9M"), "2026-9M");

  assert.equal(
    vc.formatDisplayText("Tại 2026-09-30, kỳ 2026-Q3. Xem report-2026-09-30.html và data/2026-09-30.json lúc 2026-09-30T09:00:00Z."),
    "Tại 30/09/2026, kỳ quý 3/2026. Xem report-2026-09-30.html và data/2026-09-30.json lúc 2026-09-30T09:00:00Z."
  );

  // Text-node walker skips CODE, PRE, wb-mono, wb-tech, URL links, and leaves attributes untouched
  const textNode = (v) => ({ nodeType: 3, nodeValue: v });
  const elem = (tag, cls, children, attrs = {}) => ({
    nodeType: 1,
    tagName: tag,
    classList: { contains: (c) => cls.includes(c) },
    childNodes: children,
    attributes: attrs,
    get textContent() { return children.map((ch) => ch.nodeValue || ch.textContent || "").join(""); },
  });
  const normal = textNode("Phiên 2026-09-30 · 2026-Q3");
  const codeText = textNode("2026-09-30 2026-Q3");
  const monoText = textNode("2026-09-30");
  const techText = textNode("2026-09-30 2026-Q3");
  const urlText = textNode("https://example.invalid/2026-09-30/doc.pdf");
  const rootEl = elem("DIV", [], [
    normal,
    elem("CODE", [], [codeText]),
    elem("SPAN", ["wb-mono"], [monoText]),
    elem("DETAILS", ["wb-tech"], [techText]),
    elem("A", [], [urlText], { href: "https://example.invalid/2026-09-30/doc.pdf" }),
  ], { "data-session": "2026-09-30" });

  vc.formatVisibleDatesInElement(rootEl);
  assert.equal(normal.nodeValue, "Phiên 30/09/2026 · quý 3/2026");
  assert.equal(codeText.nodeValue, "2026-09-30 2026-Q3");
  assert.equal(monoText.nodeValue, "2026-09-30");
  assert.equal(techText.nodeValue, "2026-09-30 2026-Q3");
  assert.equal(urlText.nodeValue, "https://example.invalid/2026-09-30/doc.pdf");
  assert.equal(rootEl.attributes["data-session"], "2026-09-30");

  // q3-research.js formats visible dates and quarters while keeping attributes & SHA untouched
  const q3Record = {
    official_fact_admitted: false,
    valuation_use: "CLOSED",
    session_binding: "NOT_A_SEALED_SESSION_FACT",
    common_shareholder_pb: "UNAVAILABLE",
    revenue_yoy_pct: 5.2,
    parent_profit_yoy_pct: 3.1,
    issuer_disclosure_date: "2026-10-30",
    sha256: "abc123",
    source_url: "https://staticfile.hsx.vn/Uploads/UploadDocuments/123/20261030_SYN1.pdf",
    book_sensitivity: {
      kind: "CROSS_DATE_ILLUSTRATION",
      illustrative_multiple: 1.1,
      reference_price_vnd: 10000,
      reference_price_session: "2026-10-29",
      quarter_end_shares: 1000,
      derived_equity_excluding_nci_vnd: 9000000,
      book_date: "2026-09-30",
    },
    observations: [
      { metric: "revenue", period: "2026-Q3", value: 1000000, unit: "VND", pdf_page: 2 },
    ],
  };
  const q3Html = q3.q3SuccessorHtml(q3Record, { publicationSurface: "LOCAL" });
  const q3Visible = stripTags(q3Html);
  assert.match(q3Visible, /quý 3\/2026/);
  assert.match(q3Visible, /29\/10\/2026/);
  assert.match(q3Visible, /30\/09\/2026/);
  assert.match(q3Visible, /30\/10\/2026/);
  assert.doesNotMatch(q3Visible, /2026-09-30|2026-10-29|2026-10-30|2026-Q3/);
  assert.match(q3Html, /href="https:\/\/staticfile\.hsx\.vn\/Uploads\/UploadDocuments\/123\/20261030_SYN1\.pdf"/);

  // investigation-workbench dossierHtml keeps ISO dates formatted in visible HTML
  const card = { ticker: "SYN1", as_of_session: "2026-09-30", valuation: { method_diagnostics: SYNTH_METHODS } };
  const model = wb.buildDossier(card, { ticker: "SYN1", session: "2026-09-30", localValuation: { ok: true, row: SYNTH_LOCAL_ROW } });
  const dHtml = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  assert.match(stripTags(dHtml), /phiên 30\/09\/2026/);
  assert.match(stripTags(dHtml), /Số cổ phiếu tính đến 30\/09\/2026/);
});

test("Point 4: q3-research.js skips fetch when BUILD_INFO.files omits file or global is loaded, fetches when listed or unknown, warns on real errors", async () => {
  const runQ3 = async ({ buildInfo, globalData, fetchImpl }) => {
    const requests = [];
    const warns = [];
    const ctx = vm.createContext({
      BUILD_INFO: buildInfo,
      Q3_SUCCESSOR_RESEARCH: globalData,
      VSValuationCoverage: vc,
      console: { warn: (...args) => warns.push(args.join(" ")) },
      fetch: async (url) => {
        requests.push(url);
        return fetchImpl ? fetchImpl(url) : { ok: true, status: 200, json: async () => ({ contract_version: "q3_2026_successor_research/v1" }) };
      },
    });
    ctx.window = ctx;
    vm.runInContext(fs.readFileSync(path.join(root, "assets/js/q3-research.js"), "utf8"), ctx);
    const result = await ctx.VSQ3Research.load();
    return { result, requests, warns };
  };

  // Populated manifest without q3_successor_research.json -> 0 requests
  const absent = await runQ3({ buildInfo: { files: { "screen_snapshot.csv": { size: 1 } } } });
  assert.equal(absent.result, null);
  assert.equal(absent.requests.length, 0);

  // Populated manifest with file -> 1 request
  const listed = await runQ3({ buildInfo: { files: { "q3_successor_research.json": { size: 1 } } } });
  assert.ok(listed.result);
  assert.deepEqual(listed.requests, ["data/q3_successor_research.json"]);

  // Global already loaded -> 0 requests
  const globalHit = await runQ3({
    buildInfo: { files: { "q3_successor_research.json": { size: 1 } } },
    globalData: { contract_version: "q3_2026_successor_research/v1", loaded: true },
  });
  assert.equal(globalHit.result.loaded, true);
  assert.equal(globalHit.requests.length, 0);

  // Unknown (empty manifest) -> preserves legacy 1-fetch behavior required by dashboard-usability.test.js
  const unknown = await runQ3({ buildInfo: { files: {} } });
  assert.deepEqual(unknown.requests, ["data/q3_successor_research.json"]);

  // Real HTTP 500 error -> logged via console.warn (not silently hidden)
  const serverErr = await runQ3({
    buildInfo: { files: { "q3_successor_research.json": { size: 1 } } },
    fetchImpl: async () => ({ ok: false, status: 500 }),
  });
  assert.equal(serverErr.result, null);
  assert.equal(serverErr.warns.length, 1);
  assert.match(serverErr.warns[0], /HTTP 500/);
});

test("Point 4: investment-workspace.js skips candle_signals.json fetch when BUILD_INFO.files omits it or global is loaded", async () => {
  const runWs = async ({ buildInfo, globalCandle, fetchImpl }) => {
    const requests = [];
    const warns = [];
    const nodes = {};
    const element = (id) => (nodes[id] ||= {
      id, style: {}, dataset: {}, hidden: true, innerHTML: "", textContent: "",
      addEventListener() {}, removeAttribute() {}, setAttribute() {}, replaceChildren() {},
      appendChild() {}, classList: { toggle() {}, add() {}, remove() {} },
    });
    const document = {
      body: Object.assign(element("body"), { dataset: { page: "investment-workspace" } }),
      getElementById: element,
      createElement: () => element("tmp"),
      querySelector: element,
      querySelectorAll: (sel) => (sel.includes("#workspace-technical-selected") ? [element("signal")] : []),
      addEventListener() {},
    };
    const ctx = vm.createContext({
      document, URL, URLSearchParams,
      console: { warn: (...args) => warns.push(args.join(" ")), error() {}, log() {} },
      BUILD_INFO: buildInfo,
      CANDLE_SIGNALS: globalCandle,
      location: new URL("https://example.invalid/investment-workspace.html?ticker=SYN1&view=dossier"),
      history: { replaceState() {} },
      addEventListener() {},
      VSWorkspaceReadModel: { async getTickerDetail(ticker) { return { status: "ok", card: { ticker } }; } },
      fetch: async (url) => {
        requests.push(url);
        if (url === "data/workspace_index.json") {
          return { ok: true, status: 200, json: async () => ({ schema_version: "1.0.0", contract_version: "workspace_index/v1", as_of_session: SYNTH_SESSION, cards: { SYN1: { ticker: "SYN1" } } }) };
        }
        return fetchImpl ? fetchImpl(url) : { ok: false, status: 404 };
      },
    });
    ctx.window = ctx;
    for (const file of ["shell", "valuation-coverage", "value-format", "session-coherence", "workspace-card-presentation", "q3-research", "investment-workspace"]) {
      vm.runInContext(fs.readFileSync(path.join(root, "assets/js", `${file}.js`), "utf8"), ctx, { filename: file });
    }
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    return { requests, warns, signalHtml: element("signal").innerHTML };
  };

  // Populated manifest without optional files -> 0 requests to either optional JSON
  const absent = await runWs({ buildInfo: { files: { "screen_snapshot.csv": { size: 1 } } } });
  assert.equal(absent.requests.filter((u) => u === "data/candle_signals.json").length, 0);
  assert.equal(absent.requests.filter((u) => u === "data/q3_successor_research.json").length, 0);
  assert.match(absent.signalHtml, /chưa có dữ liệu tín hiệu nến/);

  // Populated manifest with candle_signals.json -> 1 request, HTTP 500 logs warning
  const listedErr = await runWs({
    buildInfo: { files: { "candle_signals.json": { size: 1 } } },
    fetchImpl: async (url) => (url === "data/candle_signals.json" ? { ok: false, status: 500 } : { ok: false, status: 404 }),
  });
  assert.equal(listedErr.requests.filter((u) => u === "data/candle_signals.json").length, 1);
  assert.ok(listedErr.warns.some((w) => w.includes("candle_signals.json") && w.includes("HTTP 500")));

  // Global CANDLE_SIGNALS already loaded -> 0 requests
  const globalHit = await runWs({
    buildInfo: { files: { "candle_signals.json": { size: 1 } } },
    globalCandle: { scan_date: "2026-09-29", patterns: [] },
  });
  assert.equal(globalHit.requests.filter((u) => u === "data/candle_signals.json").length, 0);
});
