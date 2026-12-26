"use strict";
// Synthetic tests for dossier sticky section nav, "Đọc nhanh" summary block,
// mobile (<480px) foldable sections with guarded sessionStorage persistence, and CSS contracts.
// Uses ONLY invented synthetic tickers (SYN0..SYN9) and synthetic numbers.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const wb = require(path.join(root, "assets/js/investigation-workbench.js"));

const SESSION = "2026-12-26";
const IND_A = "PROVIDER_DESCRIPTIVE_CLASSIFICATION|SYN.industries/v1|ngành mẫu alpha";

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
}

function makeCard(ticker, overrides = {}) {
  return {
    ticker,
    as_of_session: SESSION,
    sector: IND_A,
    research_action_posture: "WAIT_FOR_CONFIRMATION",
    fundamental: { entity_type: "corporate" },
    valuation: { entity_class: "corporate", method_diagnostics: {} },
    lineage: { per_axis_freshness: { tactical: "CURRENT", fundamental: "CURRENT" } },
    ...overrides,
  };
}

function makeMetric(value, { eligible = true, period = "2026-Q3", reasons = [] } = {}) {
  return { value, screen_eligible: eligible, period_end: period, screen_ineligible_reasons: reasons };
}

function makeLocalRow(ticker, overrides = {}) {
  return {
    ticker,
    entity_class: "corporate",
    market_cap_vnd: 1000e9,
    metrics: {
      pe_ttm: makeMetric(12.0),
      pb: makeMetric(1.8),
      roe_ttm: makeMetric(0.18),
      ev_sales: makeMetric(1.5),
    },
    reviewed_revenue: {
      ytd_growth: 0.15,
      ytd_gross_margin: 0.22,
      prior_ytd_gross_margin: 0.20,
    },
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 9,
      total_debt_vnd: 500e9,
      cash_vnd: 900e9,
      net_debt_to_equity: -0.15,
      operating_cash_flow_vnd: 400e9,
      pbt_vnd: 500e9,
    },
    ...overrides,
  };
}

function makePeerSet(targetRow) {
  const cards = {};
  const rows = [targetRow];
  cards[targetRow.ticker] = makeCard(targetRow.ticker);
  for (let i = 1; i <= 5; i++) {
    const t = `SYN${i}`;
    cards[t] = makeCard(t);
    rows.push(makeLocalRow(t, {
      market_cap_vnd: (800 + i * 100) * 1e9,
      metrics: {
        pe_ttm: makeMetric(10 + i * 2), // 12, 14, 16, 18, 20 -> median 16,0
        pb: makeMetric(1.2 + i * 0.2),  // 1.4..2.2 -> median 1,80
        roe_ttm: makeMetric(0.10 + i * 0.02),
        ev_sales: makeMetric(1.0 + i * 0.3),
      },
    }));
  }
  return {
    cards,
    localIndex: {
      contract_version: "private_local_valuation_index/v1",
      publication_surface: "LOCAL",
      session: SESSION,
      status: "AVAILABLE",
      rows,
    },
  };
}

function quickReadSlice(html) {
  const m = html.match(/<section[^>]*data-quick-read="true"[\s\S]*?<\/section>/);
  return m ? m[0] : "";
}

function secnavSlice(html) {
  const m = html.match(/<nav class="wb-secnav"[\s\S]*?<\/nav>/);
  return m ? m[0] : "";
}

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)); },
    removeItem: (k) => { map.delete(k); },
    _map: map,
  };
}

test("Đọc nhanh: builds up to 6 plain Vietnamese sentences with figures, periods, links, and neutral wording", () => {
  const targetRow = makeLocalRow("SYN0", {
    metrics: {
      pe_ttm: makeMetric(12.0, { eligible: true, period: "2026-Q3" }),
      pb: makeMetric(1.5, { eligible: true, period: "2026-Q3" }),
      roe_ttm: makeMetric(0.18, { eligible: true, period: "2026-Q3" }),
      ev_sales: makeMetric(1.2, { eligible: true, period: "2026-Q3" }),
    },
    reviewed_revenue: {
      ytd_growth: 0.25,
      ytd_gross_margin: 0.185,
      prior_ytd_gross_margin: 0.20, // opposite: revenue up, margin down -> "nhưng"
    },
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 9,
      total_debt_vnd: 400e9,
      cash_vnd: 1200e9,
      net_debt_to_equity: -0.225, // cash rich
      operating_cash_flow_vnd: -150e9, // opposite: PBT positive, OCF negative -> "nhưng"
      pbt_vnd: 600e9,
    },
    row_warnings: ["WARNING:PRICE_LAST_TRADE_NOT_SESSION"],
    price_basis_review: "PENDING_REVIEW",
  });
  const { cards, localIndex } = makePeerSet(targetRow);
  // Add large minority interest (P/B total 1.20 vs P/B common 1.60 -> NCI share = 25.0%)
  cards.SYN0.valuation.method_diagnostics["P/B_CURRENT_RESEARCH"] = {
    value: 1.2,
    book_period: "2026-Q3",
    equity_definition: "TOTAL_OWNERS_EQUITY_AS_REPORTED_INCLUDES_NCI_WHERE_PRESENT",
    common_shareholder_comparison: {
      periods_comparable: true,
      proxy_pb: { value: 1.2, book_period: "2026-Q3", status: "VERIFIED_DISPLAYED_MULTIPLE" },
      common_shareholder_pb: { value: 1.6, period: "2026-Q3", status: "AVAILABLE" },
    },
  };
  const cardBefore = JSON.stringify(cards.SYN0);
  const indexBefore = JSON.stringify(localIndex);

  const model = wb.buildDossier(cards.SYN0, {
    ticker: "SYN0",
    session: SESSION,
    cards,
    localIndex,
    localValuation: { ok: true, row: targetRow },
  });
  assert.equal(JSON.stringify(cards.SYN0), cardBefore, "card must not be mutated");
  assert.equal(JSON.stringify(localIndex), indexBefore, "localIndex must not be mutated");

  assert.ok(model.quickRead && model.quickRead.ok);
  assert.equal(model.quickRead.items.length, 6, "all 6 sentences present");
  assert.deepEqual(
    model.quickRead.items.map((x) => x.id),
    ["peer_multiple", "revenue_margin", "cash_profit", "debt_equity", "minority_interest", "warnings"]
  );

  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  const qr = quickReadSlice(html);
  assert.ok(qr, "Đọc nhanh section rendered");
  assert.ok(html.indexOf('id="wb-quick-read"') < html.indexOf('data-brief="situation"'), "Đọc nhanh is the first block");

  const text = stripTags(qr);
  assert.match(text, /Đọc nhanh/);
  assert.match(text, /P\/E kỳ 2026-Q3 là 12,0, thấp hơn trung vị ngành 16,0 \(5 công ty cùng ngành\)/);
  assert.match(text, /Doanh thu 9 tháng \(ngày 30\/09\/2026\) tăng 25,0% so với cùng kỳ nhưng biên lãi gộp giảm 1,5 điểm % xuống 18,5%/);
  assert.match(text, /Lợi nhuận trước thuế 9 tháng đến 30\/09\/2026 là 600 tỷ đồng nhưng dòng tiền kinh doanh âm 150 tỷ đồng/);
  assert.match(text, /Tại ngày 30\/09\/2026, công ty dư tiền.*nợ ròng\/vốn chủ sở hữu là -22,5%/);
  assert.match(text, /Lợi ích cổ đông không kiểm soát kỳ 2026-Q3 chiếm khoảng 25,0%/);
  assert.match(text, /Cảnh báo đã ghi nhận \(phiên 26\/12\/2026\)/);

  // Links exist and point to real ids in the dossier
  const linkTargets = [...qr.matchAll(/data-wb-open-section="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(linkTargets.length, 6);
  for (const id of linkTargets) {
    assert.ok(html.includes(`id="${id}"`), `target #${id} must exist`);
  }

  // Neutrality: no judging colours, no raw codes, no buy/sell wording, no scores
  assert.doesNotMatch(qr, /\b(val-pos|val-neg|text-success|text-danger|bg-success|bg-danger|tone-positive|tone-adverse|tone-constructive|wb-adverse)\b/);
  assert.doesNotMatch(text, /\b(mua|bán|rẻ|đắt|xếp hạng|chấm điểm|điểm số|tốt nhất|kém nhất|khuyến nghị|nên|score|rank|buy|sell)\b/i);
  assert.doesNotMatch(text, /\b[A-Z][A-Z0-9]+_[A-Z0-9_]{2,}\b/, "no raw code in visible text");
});

test("Đọc nhanh: omits missing or unusable sentences, falls back across multiples, handles opposite cash/profit & debt", () => {
  // P/E is ineligible -> falls back to eligible P/B.
  // Revenue & margin both down -> uses "và", not "nhưng".
  // Loss but positive OCF -> uses "nhưng".
  // Net debt positive -> reports % of equity.
  // NCI share < 10% (1.20 vs 1.25 -> 4%) -> omitted.
  // No warnings -> omitted.
  const targetRow = makeLocalRow("SYN0", {
    metrics: {
      pe_ttm: makeMetric(9.5, { eligible: false, period: "2026-Q3", reasons: ["EARNINGS_QUALITY:REVIEWED_TTM_BRIDGE_ONLY"] }),
      pb: makeMetric(2.4, { eligible: true, period: "2026-Q3" }),
      roe_ttm: makeMetric(0.15, { eligible: true, period: "2026-Q3" }),
      ev_sales: makeMetric(1.5, { eligible: true, period: "2026-Q3" }),
    },
    reviewed_revenue: {
      fiscal_growth: -0.08,
      fiscal_months: 6,
      ytd_gross_margin: 0.14,
      prior_ytd_gross_margin: 0.16,
    },
    reviewed_debt: {
      as_of: "2026-09-30",
      flow_months: 6,
      total_debt_vnd: 2000e9,
      cash_vnd: 500e9,
      net_debt_to_equity: 0.625,
      operating_cash_flow_vnd: 220e9,
      pbt_vnd: -100e9,
    },
  });
  const { cards, localIndex } = makePeerSet(targetRow);
  cards.SYN0.valuation.method_diagnostics["P/B_CURRENT_RESEARCH"] = {
    value: 1.2,
    book_period: "2026-Q3",
    common_shareholder_comparison: {
      periods_comparable: true,
      proxy_pb: { value: 1.2, book_period: "2026-Q3" },
      common_shareholder_pb: { value: 1.25, period: "2026-Q3", status: "AVAILABLE" },
    },
  };
  const model = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex });
  const byId = Object.fromEntries(model.quickRead.items.map((x) => [x.id, x]));
  assert.match(byId.peer_multiple.text, /^P\/B kỳ 2026-Q3 là 2,40, cao hơn trung vị ngành 1,80/);
  assert.match(byId.revenue_margin.text, /6 tháng đầu năm tài chính.*giảm 8,0% so với cùng kỳ và biên lãi gộp giảm 2,0 điểm %/);
  assert.match(byId.cash_profit.text, /âm 100 tỷ đồng nhưng dòng tiền kinh doanh dương 220 tỷ đồng/);
  assert.match(byId.debt_equity.text, /nợ ròng bằng 62,5% vốn chủ sở hữu/);
  assert.equal(byId.minority_interest, undefined, "small NCI (<10%) omitted");
  assert.equal(byId.warnings, undefined, "no warnings omitted");

  // Unusable sections (usable: false) and non-comparable NCI must be omitted
  const badRow = makeLocalRow("SYN0", {
    metrics: {
      pe_ttm: makeMetric(10, { eligible: false }),
      pb: makeMetric(1.5, { eligible: false }),
      ev_sales: makeMetric(1.2, { eligible: false }),
    },
    reviewed_revenue: { usable: false, ytd_growth: 0.2 },
    reviewed_debt: { as_of: "2026-09-30", net_debt_to_equity: null, operating_cash_flow_vnd: 100e9, pbt_vnd: null },
  });
  const set2 = makePeerSet(badRow);
  set2.cards.SYN0.valuation.method_diagnostics["P/B_CURRENT_RESEARCH"] = {
    value: 1.0,
    book_period: "2026-Q3",
    common_shareholder_comparison: {
      periods_comparable: false,
      proxy_pb: { value: 1.0, book_period: "2026-Q3" },
      common_shareholder_pb: { value: 2.0, period: "2026-Q2", status: "AVAILABLE" },
    },
  };
  const model2 = wb.buildDossier(set2.cards.SYN0, { ticker: "SYN0", session: SESSION, cards: set2.cards, localIndex: set2.localIndex });
  assert.equal(model2.quickRead, null, "no usable items -> quickRead is null");
});

test("PUBLIC surface / missing private index: Đọc nhanh and Cùng ngành are never rendered", () => {
  const targetRow = makeLocalRow("SYN0", { row_warnings: ["WARNING:PRICE_LAST_TRADE_NOT_SESSION"] });
  const { cards, localIndex } = makePeerSet(targetRow);
  const withLocal = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex });
  const publicHtml = wb.dossierHtml(withLocal, { publicationSurface: "PUBLIC" });
  assert.doesNotMatch(publicHtml, /data-quick-read="true"/);
  assert.doesNotMatch(publicHtml, /Đọc nhanh/);
  assert.doesNotMatch(publicHtml, /data-dossier-local-peer="true"/);
  assert.doesNotMatch(publicHtml, /600 tỷ đồng|22,5%|400 tỷ đồng|500 tỷ đồng/);

  // Without private index at all
  const withoutLocal = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION });
  assert.equal(withoutLocal.quickRead, null);
  const plainHtml = wb.dossierHtml(withoutLocal);
  assert.doesNotMatch(plainHtml, /data-quick-read="true"/);
  const nav = secnavSlice(plainHtml);
  assert.ok(nav, "section nav still works cleanly");
  assert.doesNotMatch(nav, /data-wb-secnav-link="wb-quick-read"/);
  assert.doesNotMatch(nav, /data-wb-secnav-link="wb-dossier-peer"/);
});

test("Đọc nhanh & section nav escape hostile text", () => {
  const hostileRow = makeLocalRow("SYN0", {
    industry: '<img src=x onerror="alert(1)">',
  });
  const cards = { SYN0: makeCard("SYN0", { sector: '<script>alert(2)</script>' }) };
  const rows = [hostileRow];
  for (let i = 1; i <= 5; i++) {
    const t = `SYN${i}`;
    cards[t] = makeCard(t, { sector: '<script>alert(2)</script>' });
    rows.push(makeLocalRow(t, { industry: '<img src=x onerror="alert(1)">' }));
  }
  const localIndex = {
    contract_version: "private_local_valuation_index/v1",
    publication_surface: "LOCAL",
    session: SESSION,
    status: "AVAILABLE",
    rows,
  };
  const model = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex });
  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(html, /<img\b|<script\b/i);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
});

test("Sticky section nav includes only sections with content, uses nav + aria-current, and links resolve", () => {
  const targetRow = makeLocalRow("SYN0");
  const { cards, localIndex } = makePeerSet(targetRow);
  const model = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex });
  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  const nav = secnavSlice(html);
  assert.match(nav, /aria-label="Mục trong hồ sơ"/);
  assert.match(nav, /aria-current="location"/);
  // Exactly one active chip initially
  assert.equal((nav.match(/aria-current=/g) || []).length, 1);

  const ids = [...nav.matchAll(/data-wb-secnav-link="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.includes("wb-quick-read"));
  assert.ok(ids.includes("wb-overview"));
  assert.ok(ids.includes("wb-dossier-peer"));
  // Empty sections must be excluded (no journal entry, no loaded history, no evidence)
  assert.ok(!ids.includes("wb-sec-notes"), "unsaved notes omitted");
  assert.ok(!ids.includes("wb-sec-history"), "unloaded history omitted");
  assert.ok(!ids.includes("wb-sec-evidence"), "empty evidence omitted");
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `nav link #${id} must exist in HTML`);
  }

  // When journal entry & historyHtml are supplied, those chips appear
  const htmlWith = wb.dossierHtml(model, {
    publicationSurface: "LOCAL",
    journalEntry: wb.upsertEntry(wb.emptyJournal(), "dossier", ["SYN0"], SESSION).entry,
    historyHtml: "<p>Lịch sử mẫu</p>",
  });
  const navWith = secnavSlice(htmlWith);
  assert.match(navWith, /data-wb-secnav-link="wb-sec-notes"/);
  assert.match(navWith, /data-wb-secnav-link="wb-sec-history"/);
});

test("Mobile (<480px) folds peer table and long-table sections with one-line summary; desktop stays open; sessionStorage guarded", () => {
  const targetRow = makeLocalRow("SYN0");
  const { cards, localIndex } = makePeerSet(targetRow);
  const model = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex });

  // Desktop default: peer table stays open
  const desktopHtml = wb.dossierHtml(model, { publicationSurface: "LOCAL", compactPhone: false });
  assert.match(desktopHtml, /id="wb-dossier-peer"[^>]*data-wb-folded="false"/);
  assert.match(desktopHtml, /data-wb-fold-toggle="wb-dossier-peer"[^>]*aria-expanded="true"/);
  assert.doesNotMatch(desktopHtml, /id="wb-dossier-peer-body" hidden/);

  // Phone default: peer table starts folded with heading + one-line summary
  const phoneHtml = wb.dossierHtml(model, { publicationSurface: "LOCAL", compactPhone: true });
  assert.match(phoneHtml, /id="wb-dossier-peer"[^>]*data-wb-folded="true"/);
  assert.match(phoneHtml, /data-wb-fold-toggle="wb-dossier-peer"[^>]*aria-expanded="false"/);
  assert.match(phoneHtml, /class="wb-fold-summary">6 chỉ tiêu · 5 công ty cùng ngành</);
  assert.match(phoneHtml, /id="wb-dossier-peer-body" hidden/);

  // User preference overrides phone default across companies
  const store = makeMemoryStorage();
  assert.equal(wb.saveFoldState("wb-dossier-peer", true, store), true);
  assert.equal(wb.saveFoldState("wb-sec-valuation", true, store), true);
  const saved = wb.loadFoldState(store);
  assert.deepEqual(saved, { "wb-dossier-peer": true, "wb-sec-valuation": true });

  const phoneRestored = wb.dossierHtml(model, { publicationSurface: "LOCAL", compactPhone: true, foldState: saved });
  assert.match(phoneRestored, /id="wb-dossier-peer"[^>]*data-wb-folded="false"/);
  assert.match(phoneRestored, /id="wb-sec-valuation" open/);

  // Corrupt or throwing sessionStorage never crashes
  const corrupt = { getItem: () => "{not-json", setItem: () => { throw new Error("quota"); } };
  assert.deepEqual(wb.loadFoldState(corrupt), {});
  assert.equal(wb.saveFoldState("wb-sec-valuation", true, corrupt), false);
  const throwing = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
  assert.deepEqual(wb.loadFoldState(throwing), {});
  assert.equal(wb.saveFoldState("wb-dossier-peer", false, throwing), false);

  // Every layer-2 foldable section has a non-empty summary line
  for (const id of ["wb-sec-conditions", "wb-sec-posture", "wb-sec-fundamentals", "wb-sec-valuation", "wb-sec-freshness", "wb-sec-history"]) {
    const m = phoneHtml.match(new RegExp(`id="${id}"[^>]*><summary><span class="wb-section-title">[^<]+<\\/span><span class="wb-section-count">([^<]+)<\\/span>`));
    assert.ok(m && m[1].trim().length > 0, `section ${id} must have a one-line summary`);
  }
});

test("CSS defines sticky horizontal chip nav, scroll-margin-top, focus-visible, print rules, and neutral colors", () => {
  const css = fs.readFileSync(path.join(root, "assets/css/investigation-workbench.css"), "utf8");
  const start = css.indexOf(".wb-overview,\n.wb-quick-read");
  const startAlt = css.indexOf(".wb-overview,\r\n.wb-quick-read");
  const idx = start >= 0 ? start : startAlt;
  assert.ok(idx >= 0, "new dossier CSS block exists");
  const block = css.slice(idx);

  assert.match(block, /scroll-margin-top:\s*calc\(var\(--wb-topbar-offset/);
  assert.match(block, /\.wb-secnav\s*\{[^}]*position:\s*sticky/);
  assert.match(block, /\.wb-secnav-list\s*\{[^}]*overflow-x:\s*auto/);
  assert.match(block, /\.wb-secnav-chip\[aria-current="location"\]/);
  assert.match(block, /\.wb-secnav-chip:focus-visible/);
  assert.match(block, /@media\s*\(max-width:\s*480px\)/);
  assert.match(block, /@media\s+print[\s\S]*\.wb-secnav\s*\{\s*display:\s*none/);
  assert.doesNotMatch(block, /--danger|--success|tone-adverse|tone-constructive|\bred\b|\bgreen\b/i, "no judging colours in new CSS block");
});

test("investigation-workbench.js never fetches q3_successor_research.json or candle_signals.json directly", () => {
  const src = fs.readFileSync(path.join(root, "assets/js/investigation-workbench.js"), "utf8");
  assert.doesNotMatch(src, /data\/q3_successor_research\.json/);
  assert.doesNotMatch(src, /data\/candle_signals\.json/);
});

test("Interactive DOM: scroll-spy updates aria-current, chip click opens section, and fold choice persists across companies", async () => {
  const vm = require("node:vm");
  const src = fs.readFileSync(path.join(root, "assets/js/investigation-workbench.js"), "utf8");
  const targetRow = makeLocalRow("SYN0");
  const { cards, localIndex } = makePeerSet(targetRow);
  const store = makeMemoryStorage();
  const listeners = new Map();
  let observerCb = null;

  function makeChip(id) {
    const attrs = new Map([["data-wb-secnav-link", id], ["data-wb-open-section", id]]);
    return {
      offsetLeft: 0,
      offsetWidth: 60,
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
      hasAttribute: (k) => attrs.has(k),
      closest: () => null,
    };
  }

  const chips = [makeChip("wb-quick-read"), makeChip("wb-overview"), makeChip("wb-sec-valuation")];
  const sectionEls = {
    "wb-quick-read": { id: "wb-quick-read", tagName: "SECTION", top: -200, getBoundingClientRect() { return { top: this.top, height: 100 }; }, scrollIntoView() {}, getAttribute: () => null, querySelector: () => null },
    "wb-overview": { id: "wb-overview", tagName: "SECTION", top: 80, getBoundingClientRect() { return { top: this.top, height: 300 }; }, scrollIntoView() {}, getAttribute: () => null, querySelector: () => null },
    "wb-sec-valuation": { id: "wb-sec-valuation", tagName: "DETAILS", open: false, top: 600, getBoundingClientRect() { return { top: this.top, height: 200 }; }, scrollIntoView() {}, getAttribute: () => null, querySelector: () => ({ focus() {} }) },
    "wb-dossier-peer": {
      id: "wb-dossier-peer",
      tagName: "DIV",
      folded: "true",
      expanded: "false",
      bodyHidden: true,
      getAttribute(k) { return k === "data-wb-foldable" ? "peer" : (k === "data-wb-folded" ? this.folded : null); },
      setAttribute(k, v) { if (k === "data-wb-folded") this.folded = String(v); },
      querySelector(sel) {
        if (sel === "[data-wb-fold-toggle]") return { setAttribute: (k, v) => { if (k === "aria-expanded") this.expanded = String(v); }, focus() {} };
        if (sel === ".wb-fold-body") return { set hidden(v) { sectionEls["wb-dossier-peer"].bodyHidden = v; }, get hidden() { return sectionEls["wb-dossier-peer"].bodyHidden; } };
        return null;
      },
      scrollIntoView() {},
    },
  };

  const dossierRoot = {
    innerHTML: "",
    querySelector: (sel) => (sel === "#wb-dossier-peer" ? sectionEls["wb-dossier-peer"] : null),
    querySelectorAll: (sel) => (sel === "[data-wb-secnav-link]" ? chips : []),
  };
  const docMock = {
    documentElement: { style: { map: new Map(), setProperty(k, v) { this.map.set(k, v); }, getPropertyValue(k) { return this.map.get(k) || ""; } } },
    getElementById: (id) => (id === "wb-dossier" ? dossierRoot : sectionEls[id] || null),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, fn) => { listeners.set(type, fn); },
    removeEventListener: () => {},
  };
  let selectedTicker = "SYN0";
  const vcMod = require(path.join(root, "assets/js/valuation-coverage.js"));
  const wsDocObj = { as_of_session: SESSION, source_artifact_identity: "syn-id", cards, decision_authority: {} };
  const winMock = {
    BUILD_INFO: { publication_surface: "LOCAL" },
    VSValuationCoverage: vcMod,
    sessionStorage: store,
    location: { search: "?view=dossier&ticker=SYN0", href: "http://localhost/investment-workspace.html?view=dossier&ticker=SYN0" },
    matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
    IntersectionObserver: class {
      constructor(cb) { observerCb = cb; }
      observe() {}
      disconnect() {}
    },
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame: (fn) => fn(),
    getComputedStyle: () => ({ top: "8px" }),
  };
  const sandbox = {
    window: winMock,
    document: docMock,
    IntersectionObserver: winMock.IntersectionObserver,
    URLSearchParams,
    URL,
    console,
    setTimeout,
    clearTimeout,
    Promise,
  };
  vm.runInNewContext(src, sandbox);
  const loadedWb = winMock.VSInvestigationWorkbench;
  loadedWb.attach({
    getWorkspace: () => wsDocObj,
    getView: () => "dossier",
    getSelectedTicker: () => selectedTicker,
    getLocalIndex: () => localIndex,
    loadLocalIndex: () => Promise.resolve(localIndex),
    readModel: { getTickerDetail: (t) => Promise.resolve({ status: "ok", card: cards[t] }) },
  });
  loadedWb.renderView("dossier");
  await new Promise((r) => setTimeout(r, 10));

  // Initial phone render starts folded
  assert.match(dossierRoot.innerHTML, /id="wb-dossier-peer"[^>]*data-wb-folded="true"/);

  // Scroll-spy marks wb-overview when it crosses threshold
  assert.ok(typeof observerCb === "function", "IntersectionObserver initialized");
  observerCb();
  assert.equal(chips[1].getAttribute("aria-current"), "location");
  assert.equal(chips[0].getAttribute("aria-current"), null);

  // Click fold toggle on #wb-dossier-peer -> opens & persists in sessionStorage
  const clickHandler = listeners.get("click");
  clickHandler({
    target: {
      closest: (sel) => (sel === "[data-wb-fold-toggle]" ? { getAttribute: (k) => (k === "data-wb-fold-toggle" ? "wb-dossier-peer" : "false") } : null),
    },
    preventDefault() {},
  });
  assert.equal(sectionEls["wb-dossier-peer"].folded, "false");
  assert.equal(JSON.parse(store.getItem(wb.FOLD_STORAGE_KEY))["wb-dossier-peer"], true);

  // Move to another company (SYN1) on phone -> keeps wb-dossier-peer open
  selectedTicker = "SYN1";
  loadedWb.renderView("dossier");
  await new Promise((r) => setTimeout(r, 10));
  assert.match(dossierRoot.innerHTML, /id="wb-dossier-peer"[^>]*data-wb-folded="false"/);
  assert.match(dossierRoot.innerHTML, /data-dossier-ticker="SYN1"/);

  // Clicking a nav chip for a <details> section opens it and marks aria-current
  clickHandler({
    target: {
      closest: (sel) => (sel === "[data-wb-open-section]" ? { getAttribute: () => "wb-sec-valuation", hasAttribute: (a) => a === "data-wb-secnav-link" } : null),
    },
    preventDefault() {},
  });
  assert.equal(sectionEls["wb-sec-valuation"].open, true);
  assert.equal(chips[2].getAttribute("aria-current"), "location");
  assert.equal(JSON.parse(store.getItem(wb.FOLD_STORAGE_KEY))["wb-sec-valuation"], true);
});
