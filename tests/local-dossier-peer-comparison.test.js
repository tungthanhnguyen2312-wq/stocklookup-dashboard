"use strict";
// Private LOCAL "So với cùng ngành" peer comparison block on the company dossier page (?view=dossier).
// Uses ONLY invented synthetic tickers (SYN0..SYN9, OTH1..OTH3, BNK1..BNK6, SEC1..SEC6) — never real tickers.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const wb = require(path.join(root, "assets/js/investigation-workbench.js"));
const vc = require(path.join(root, "assets/js/valuation-coverage.js"));

const SESSION = "2026-12-26";
const IND_A = "PROVIDER_DESCRIPTIVE_CLASSIFICATION|SYN.industries/v1|ngành mẫu alpha";
const IND_B = "PROVIDER_DESCRIPTIVE_CLASSIFICATION|SYN.industries/v1|ngành mẫu beta";
const DISCLAIMER_TEXT = "Thấp hơn không có nghĩa là rẻ, cao hơn không có nghĩa là tốt; cần đọc cùng chất lượng lợi nhuận.";

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
}

function makeCard(ticker, { sector = IND_A, entityClass = "corporate", session = SESSION } = {}) {
  return {
    ticker,
    as_of_session: session,
    sector,
    research_action_posture: "WAIT_FOR_CONFIRMATION",
    fundamental: { entity_type: entityClass },
    valuation: { entity_class: entityClass, method_diagnostics: {} },
  };
}

function makeMetric(value, { eligible = true, period = "2026-Q3" } = {}) {
  return { value, screen_eligible: eligible, period_end: period };
}

function makeLocalRow(ticker, {
  entityClass = "corporate",
  marketCap = 1000e9,
  pe = makeMetric(12.0),
  pb = makeMetric(1.8),
  roe = makeMetric(0.18),
  evSales = makeMetric(1.5),
  ytdGrowth = 0.15,
  ytdGrossMargin = 0.22,
} = {}) {
  const metrics = {};
  if (pe) metrics.pe_ttm = pe;
  if (pb) metrics.pb = pb;
  if (roe) metrics.roe_ttm = roe;
  if (evSales) metrics.ev_sales = evSales;
  const rev = {};
  if (ytdGrowth !== undefined && ytdGrowth !== null) rev.ytd_growth = ytdGrowth;
  if (ytdGrossMargin !== undefined && ytdGrossMargin !== null) rev.ytd_gross_margin = ytdGrossMargin;
  return {
    ticker,
    entity_class: entityClass,
    market_cap_vnd: marketCap,
    metrics,
    reviewed_revenue: Object.keys(rev).length ? rev : undefined,
  };
}

function makeLocalIndex(rows, overrides = {}) {
  return {
    contract_version: "private_local_valuation_index/v1",
    publication_surface: "LOCAL",
    session: SESSION,
    status: "AVAILABLE",
    rows,
    ...overrides,
  };
}

function peerBlockSlice(html) {
  const start = html.indexOf('data-dossier-local-peer="true"');
  if (start < 0) return "";
  const openTag = html.lastIndexOf("<div", start);
  const nextCard = html.indexOf("wb-brief-trend", start);
  return html.slice(openTag, nextCard > 0 ? nextCard : html.length);
}

function peerRowSlice(html, rowId) {
  const m = html.match(new RegExp(`<tr data-peer-row="${rowId}"[\\s\\S]*?<\\/tr>`));
  return m ? m[0] : "";
}

test("odd and even peer counts compute exact median, plain position rounded to 5%, placement after valuation card, and neutral styling", () => {
  // Target SYN0 + 5 eligible peers for P/E (odd = 5) and 6 eligible peers for P/B (even = 6).
  // P/E peers (5): 8, 10, 14, 16, 20 -> median = 14.0. Target = 12.0 -> 3/5 = 60% higher -> "thấp hơn 60% số công ty".
  // P/B peers (6): 1.00, 1.20, 1.40, 1.80, 2.20, 3.00 -> median = (1.40 + 1.80) / 2 = 1.60. Target = 1.30 -> 4/6 = 66.67% -> rounds to 65%.
  // ROE peers (5): 0.10, 0.12, 0.14, 0.20, 0.24 -> median = 14.0%. Target = 0.16 -> 2/5 = 40%.
  // EV/Sales peers (6): 0.80, 1.00, 1.20, 1.60, 2.00, 2.40 -> median = 1.40×. Target = 0.90 -> 5/6 = 83.33% -> rounds to 85%.
  // 9M growth peers (5): -0.10, 0.05, 0.12, 0.25, 2.50 -> median = +12,0%. Target = 0.10 -> 3/5 = 60%.
  // 9M gross margin peers (6): 0.10, 0.15, 0.20, 0.24, 0.30, 0.35 -> median = 22,0%. Target = 0.25 -> 2/6 = 33.33% -> rounds to 35%.
  const cards = {};
  for (const t of ["SYN0", "SYN1", "SYN2", "SYN3", "SYN4", "SYN5", "SYN6"]) {
    cards[t] = makeCard(t);
  }
  const rows = [
    makeLocalRow("SYN0", {
      marketCap: 1000e9,
      pe: makeMetric(12.0),
      pb: makeMetric(1.30),
      roe: makeMetric(0.16),
      evSales: makeMetric(0.90),
      ytdGrowth: 0.10,
      ytdGrossMargin: 0.25,
    }),
    makeLocalRow("SYN1", { marketCap: 900e9, pe: makeMetric(8.0), pb: makeMetric(1.00), roe: makeMetric(0.10), evSales: makeMetric(0.80), ytdGrowth: -0.10, ytdGrossMargin: 0.10 }),
    makeLocalRow("SYN2", { marketCap: 1100e9, pe: makeMetric(10.0), pb: makeMetric(1.20), roe: makeMetric(0.12), evSales: makeMetric(1.00), ytdGrowth: 0.05, ytdGrossMargin: 0.15 }),
    makeLocalRow("SYN3", { marketCap: 800e9, pe: makeMetric(14.0), pb: makeMetric(1.40), roe: makeMetric(0.14), evSales: makeMetric(1.20), ytdGrowth: 0.12, ytdGrossMargin: 0.20 }),
    makeLocalRow("SYN4", { marketCap: 1200e9, pe: makeMetric(16.0), pb: makeMetric(1.80), roe: makeMetric(0.20), evSales: makeMetric(1.60), ytdGrowth: 0.25, ytdGrossMargin: 0.24 }),
    makeLocalRow("SYN5", { marketCap: 700e9, pe: makeMetric(20.0), pb: makeMetric(2.20), roe: makeMetric(0.24), evSales: makeMetric(2.00), ytdGrowth: 2.50, ytdGrossMargin: 0.30 }),
    // 6th peer: contributes to pb, ev_sales, ytd_gross_margin (even = 6), but has null pe, roe, ytd_growth (so those stay odd = 5).
    makeLocalRow("SYN6", { marketCap: 1500e9, pe: makeMetric(null), pb: makeMetric(3.00), roe: makeMetric(null), evSales: makeMetric(2.40), ytdGrowth: null, ytdGrossMargin: 0.35 }),
  ];

  const model = wb.buildDossier(cards.SYN0, {
    ticker: "SYN0",
    session: SESSION,
    indexDoc: { as_of_session: SESSION, cards },
    localIndex: makeLocalIndex(rows),
  });
  const pc = model.localPeerComparison;
  assert.ok(pc && pc.ok === true);
  assert.equal(pc.groupSize, 6);
  assert.equal(pc.filledRows, 6);

  const byId = Object.fromEntries(pc.rows.map((r) => [r.id, r]));
  // Odd (5)
  assert.equal(byId.pe_ttm.peerCount, 5);
  assert.equal(byId.pe_ttm.median, 14.0);
  assert.equal(byId.pe_ttm.medianText, "14,0");
  assert.equal(byId.pe_ttm.higherPct, 60);
  assert.equal(byId.pe_ttm.positionText, "thấp hơn 60% số công ty");
  // Even (6)
  assert.equal(byId.pb.peerCount, 6);
  assert.ok(Math.abs(byId.pb.median - 1.60) < 1e-12);
  assert.equal(byId.pb.medianText, "1,60");
  assert.equal(byId.pb.higherPct, 65);
  assert.equal(byId.pb.positionText, "thấp hơn 65% số công ty");
  // ROE (5)
  assert.equal(byId.roe_ttm.peerCount, 5);
  assert.equal(byId.roe_ttm.medianText, "14,0%");
  assert.equal(byId.roe_ttm.higherPct, 40);
  // EV/Sales (6)
  assert.equal(byId.ev_sales.peerCount, 6);
  assert.equal(byId.ev_sales.medianText, "1,40×");
  assert.equal(byId.ev_sales.higherPct, 85);
  // 9M growth (5)
  assert.equal(byId.ytd_growth.peerCount, 5);
  assert.equal(byId.ytd_growth.medianText, "+12,0%");
  assert.equal(byId.ytd_growth.higherPct, 60);
  // 9M gross margin (6)
  assert.equal(byId.ytd_gross_margin.peerCount, 6);
  assert.equal(byId.ytd_gross_margin.medianText, "22,0%");
  assert.equal(byId.ytd_gross_margin.higherPct, 35);

  // HTML placement: ONE block, immediately after the valuation card, before the trend card.
  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  const valPos = html.indexOf("wb-brief-valuation");
  const peerPos = html.indexOf('data-dossier-local-peer="true"');
  const trendPos = html.indexOf("wb-brief-trend");
  assert.ok(valPos > 0 && peerPos > valPos && peerPos < trendPos, "block must be placed right after valuation card");
  assert.equal((html.match(/data-dossier-local-peer="true"/g) || []).length, 1, "exactly ONE block");

  const block = peerBlockSlice(html);
  const text = stripTags(block);
  assert.match(text, /So với cùng ngành/);
  assert.ok(text.includes(DISCLAIMER_TEXT), "must include exact disclaimer line");

  const rowIds = [...block.matchAll(/data-peer-row="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(rowIds, ["pe_ttm", "pb", "roe_ttm", "ev_sales", "ytd_growth", "ytd_gross_margin"]);
  for (const label of ["P/E", "P/B", "ROE", "EV/Doanh thu", "Doanh thu 9 tháng", "Biên lãi gộp 9 tháng"]) {
    assert.ok(text.includes(label), `missing row label ${label}`);
  }
  // Neutral styling: no judgemental colours, no score, no buy/sell wording.
  assert.doesNotMatch(block, /\b(val-pos|val-neg|text-success|text-danger|bg-success|bg-danger|tone-positive|tone-adverse|tone-constructive)\b/);
  assert.doesNotMatch(text, /\b(mua|bán|xếp hạng|chấm điểm|điểm số|tốt nhất|kém nhất|score|rank|buy|sell)\b/i);
});

test("ties count half and round to nearest 5%", () => {
  const cards = {};
  for (const t of ["SYN0", "SYN1", "SYN2", "SYN3", "SYN4", "SYN5"]) cards[t] = makeCard(t);
  // Target P/E = 10.0; peers = [8, 10, 10, 12, 14] -> higher=2, equal=2 -> (2 + 1)/5 = 60%.
  // Target P/B = 2.0; peers = [2, 2, 2, 2, 2] -> higher=0, equal=5 -> 2.5/5 = 50%.
  // Target ROE = 0.20; peers = [0.10, 0.12, 0.14, 0.16, 0.20] -> higher=0, equal=1 -> 0.5/5 = 10%.
  // Target EV/Sales = 1.0; peers = [1.0, 2.0, 3.0, 4.0, 5.0] -> higher=4, equal=1 -> 4.5/5 = 90%.
  // Target growth = 0.50; peers = [0.1, 0.2, 0.3, 0.4, 0.45] -> higher=0, equal=0 -> 0%.
  // Target margin = 0.05; peers = [0.1, 0.2, 0.3, 0.4, 0.5] -> higher=5, equal=0 -> 100%.
  const rows = [
    makeLocalRow("SYN0", { pe: makeMetric(10), pb: makeMetric(2.0), roe: makeMetric(0.20), evSales: makeMetric(1.0), ytdGrowth: 0.50, ytdGrossMargin: 0.05 }),
    makeLocalRow("SYN1", { pe: makeMetric(8), pb: makeMetric(2.0), roe: makeMetric(0.10), evSales: makeMetric(1.0), ytdGrowth: 0.10, ytdGrossMargin: 0.10 }),
    makeLocalRow("SYN2", { pe: makeMetric(10), pb: makeMetric(2.0), roe: makeMetric(0.12), evSales: makeMetric(2.0), ytdGrowth: 0.20, ytdGrossMargin: 0.20 }),
    makeLocalRow("SYN3", { pe: makeMetric(10), pb: makeMetric(2.0), roe: makeMetric(0.14), evSales: makeMetric(3.0), ytdGrowth: 0.30, ytdGrossMargin: 0.30 }),
    makeLocalRow("SYN4", { pe: makeMetric(12), pb: makeMetric(2.0), roe: makeMetric(0.16), evSales: makeMetric(4.0), ytdGrowth: 0.40, ytdGrossMargin: 0.40 }),
    makeLocalRow("SYN5", { pe: makeMetric(14), pb: makeMetric(2.0), roe: makeMetric(0.20), evSales: makeMetric(5.0), ytdGrowth: 0.45, ytdGrossMargin: 0.50 }),
  ];
  const pc = wb.buildLocalPeerComparison("SYN0", cards.SYN0, { session: SESSION, cards, localIndex: makeLocalIndex(rows) });
  const byId = Object.fromEntries(pc.rows.map((r) => [r.id, r]));
  assert.equal(byId.pe_ttm.positionText, "thấp hơn 60% số công ty");
  assert.equal(byId.pb.positionText, "thấp hơn 50% số công ty");
  assert.equal(byId.roe_ttm.positionText, "thấp hơn 10% số công ty");
  assert.equal(byId.ev_sales.positionText, "thấp hơn 90% số công ty");
  assert.equal(byId.ytd_growth.positionText, "cao hơn hầu hết");
  assert.equal(byId.ytd_gross_margin.positionText, "thấp hơn hầu hết");
});

test("fewer than 5 other companies: row shows 'Chưa đủ công ty để so sánh'; when NO row can be filled, block is left out", () => {
  // Case 1: Only 4 other companies overall -> NO row has >= 5 -> block left out completely.
  const cards4 = {};
  const rows4 = [];
  for (let i = 0; i <= 4; i++) {
    const t = `SYN${i}`;
    cards4[t] = makeCard(t);
    rows4.push(makeLocalRow(t, { pe: makeMetric(10 + i) }));
  }
  const model4 = wb.buildDossier(cards4.SYN0, {
    ticker: "SYN0",
    session: SESSION,
    cards: cards4,
    localIndex: makeLocalIndex(rows4),
  });
  assert.equal(model4.localPeerComparison, null);
  const html4 = wb.dossierHtml(model4, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(html4, /data-dossier-local-peer/);
  assert.doesNotMatch(stripTags(html4), /So với cùng ngành/);

  // Case 2: 5 peers for P/E and P/B, but only 4 peers for EV/Sales and 0 for 9M revenue ->
  // block renders, filled rows show stats, under-5 rows show "Chưa đủ công ty để so sánh".
  const cards5 = {};
  const rows5 = [];
  for (let i = 0; i <= 5; i++) {
    const t = `SYN${i}`;
    cards5[t] = makeCard(t);
    rows5.push(makeLocalRow(t, {
      pe: makeMetric(10 + i),
      pb: makeMetric(1.0 + i * 0.2),
      roe: i <= 4 ? makeMetric(0.10 + i * 0.02) : makeMetric(null),
      evSales: i <= 4 ? makeMetric(1.0 + i * 0.1) : makeMetric(null),
      ytdGrowth: i === 0 ? 0.12 : null,
      ytdGrossMargin: i === 0 ? 0.20 : null,
    }));
  }
  const model5 = wb.buildDossier(cards5.SYN0, {
    ticker: "SYN0",
    session: SESSION,
    cards: cards5,
    localIndex: makeLocalIndex(rows5),
  });
  assert.equal(model5.localPeerComparison.filledRows, 2);
  const html5 = wb.dossierHtml(model5, { publicationSurface: "LOCAL" });
  assert.match(peerRowSlice(html5, "pe_ttm"), /data-peer-enough="true"/);
  assert.match(peerRowSlice(html5, "pb"), /data-peer-enough="true"/);
  for (const id of ["roe_ttm", "ev_sales", "ytd_growth", "ytd_gross_margin"]) {
    const rowHtml = peerRowSlice(html5, id);
    assert.match(rowHtml, /data-peer-enough="false"/, id);
    assert.match(rowHtml, /data-peer-insufficient="true"/, id);
    assert.match(stripTags(rowHtml), /Chưa đủ công ty để so sánh/, id);
  }
});

test("excludes ineligible peers, negative P/E, different period_end, different entity_class, and different industry; own ineligible value keeps 'Tham khảo'", () => {
  const cards = {
    SYN0: makeCard("SYN0", { sector: IND_A, entityClass: "corporate" }),
    // 5 valid same-industry, same-class, same-period eligible peers (P/E: 10, 12, 14, 16, 18 -> median 14.0)
    SYN1: makeCard("SYN1", { sector: IND_A, entityClass: "corporate" }),
    SYN2: makeCard("SYN2", { sector: IND_A, entityClass: "corporate" }),
    SYN3: makeCard("SYN3", { sector: IND_A, entityClass: "corporate" }),
    SYN4: makeCard("SYN4", { sector: IND_A, entityClass: "corporate" }),
    SYN5: makeCard("SYN5", { sector: IND_A, entityClass: "corporate" }),
    // Distractors that MUST be excluded from the four ratio peer counts (extreme values would skew median if included):
    INEL: makeCard("INEL", { sector: IND_A, entityClass: "corporate" }), // screen_eligible: false
    DIFFP: makeCard("DIFFP", { sector: IND_A, entityClass: "corporate" }), // period_end: 2026-Q2
    NEGPE: makeCard("NEGPE", { sector: IND_A, entityClass: "corporate" }), // negative P/E (must not be counted/invented)
    BNK1: makeCard("BNK1", { sector: IND_A, entityClass: "bank" }), // same industry string, DIFFERENT entity_class
    SEC1: makeCard("SEC1", { sector: IND_A, entityClass: "securities" }), // same industry string, DIFFERENT entity_class
    OTH1: makeCard("OTH1", { sector: IND_B, entityClass: "corporate" }), // DIFFERENT industry
  };
  const rows = [
    // Own SYN0 has ineligible P/E (9.5) and eligible P/B (1.50)
    makeLocalRow("SYN0", {
      pe: makeMetric(9.5, { eligible: false, period: "2026-Q3" }),
      pb: makeMetric(1.50, { eligible: true, period: "2026-Q3" }),
      roe: makeMetric(0.15, { eligible: false, period: "2026-Q3" }),
      evSales: makeMetric(1.20, { eligible: true, period: "2026-Q3" }),
    }),
    makeLocalRow("SYN1", { pe: makeMetric(10), pb: makeMetric(1.0), roe: makeMetric(0.10), evSales: makeMetric(1.0) }),
    makeLocalRow("SYN2", { pe: makeMetric(12), pb: makeMetric(1.2), roe: makeMetric(0.12), evSales: makeMetric(1.2) }),
    makeLocalRow("SYN3", { pe: makeMetric(14), pb: makeMetric(1.4), roe: makeMetric(0.14), evSales: makeMetric(1.4) }),
    makeLocalRow("SYN4", { pe: makeMetric(16), pb: makeMetric(1.6), roe: makeMetric(0.16), evSales: makeMetric(1.6) }),
    makeLocalRow("SYN5", { pe: makeMetric(18), pb: makeMetric(1.8), roe: makeMetric(0.18), evSales: makeMetric(1.8) }),
    // Distractors
    makeLocalRow("INEL", { pe: makeMetric(999, { eligible: false }), pb: makeMetric(99, { eligible: false }), roe: makeMetric(9.9, { eligible: false }), evSales: makeMetric(99, { eligible: false }) }),
    makeLocalRow("DIFFP", { pe: makeMetric(888, { eligible: true, period: "2026-Q2" }), pb: makeMetric(88, { eligible: true, period: "2026-Q2" }), roe: makeMetric(8.8, { eligible: true, period: "2026-Q2" }), evSales: makeMetric(88, { eligible: true, period: "2026-Q2" }) }),
    makeLocalRow("NEGPE", { pe: makeMetric(-5.0, { eligible: true, period: "2026-Q3" }), pb: makeMetric(null), roe: makeMetric(null), evSales: makeMetric(null) }),
    makeLocalRow("BNK1", { entityClass: "bank", pe: makeMetric(777), pb: makeMetric(77), roe: makeMetric(7.7), evSales: makeMetric(77), ytdGrowth: 9.9, ytdGrossMargin: 0.99 }),
    makeLocalRow("SEC1", { entityClass: "securities", pe: makeMetric(666), pb: makeMetric(66), roe: makeMetric(6.6), evSales: makeMetric(66), ytdGrowth: 9.9, ytdGrossMargin: 0.99 }),
    makeLocalRow("OTH1", { entityClass: "corporate", pe: makeMetric(555), pb: makeMetric(55), roe: makeMetric(5.5), evSales: makeMetric(55), ytdGrowth: 9.9, ytdGrossMargin: 0.99 }),
  ];

  const model = wb.buildDossier(cards.SYN0, {
    ticker: "SYN0",
    session: SESSION,
    cards,
    localIndex: makeLocalIndex(rows),
  });
  const pc = model.localPeerComparison;
  const byId = Object.fromEntries(pc.rows.map((r) => [r.id, r]));

  // Only SYN1..SYN5 (5 peers) count for all four ratios; INEL, DIFFP, NEGPE, BNK1, SEC1, OTH1 are excluded.
  assert.equal(byId.pe_ttm.peerCount, 5);
  assert.equal(byId.pe_ttm.median, 14);
  assert.equal(byId.pe_ttm.higherPct, 100);
  assert.equal(byId.pe_ttm.ownReferenceMark, true);
  assert.equal(byId.pb.peerCount, 5);
  assert.equal(byId.pb.median, 1.4);
  assert.equal(byId.pb.ownReferenceMark, false);
  assert.equal(byId.roe_ttm.peerCount, 5);
  assert.equal(byId.roe_ttm.ownReferenceMark, true);
  assert.equal(byId.ev_sales.peerCount, 5);
  assert.equal(byId.ev_sales.ownReferenceMark, false);

  // BNK1, SEC1, OTH1 are NOT in the peer group at all (only SYN1..SYN5 + INEL + DIFFP + NEGPE = 8).
  assert.equal(pc.groupSize, 8);
  assert.ok(!pc.compareTickers.includes("BNK1"));
  assert.ok(!pc.compareTickers.includes("SEC1"));
  assert.ok(!pc.compareTickers.includes("OTH1"));

  // Check HTML "Tham khảo" mark on own ineligible values, absent on eligible values.
  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  const peOwn = peerRowSlice(html, "pe_ttm").match(/<td[^>]*data-peer-own="true"[\s\S]*?<\/td>/)[0];
  assert.match(peOwn, /data-screen-eligible="false"/);
  assert.match(peOwn, /<div class="cockpit-note">Tham khảo<\/div>/);
  const pbOwn = peerRowSlice(html, "pb").match(/<td[^>]*data-peer-own="true"[\s\S]*?<\/td>/)[0];
  assert.match(pbOwn, /data-screen-eligible="true"/);
  assert.doesNotMatch(pbOwn, /Tham khảo/);
});

test("own value missing renders '—' for own and position, never 0 or 'Tham khảo', while still showing industry median and count", () => {
  const cards = {};
  for (const t of ["SYN0", "SYN1", "SYN2", "SYN3", "SYN4", "SYN5"]) cards[t] = makeCard(t);
  const rows = [
    // SYN0 has missing P/E (null), negative P/E must also behave as missing, missing ytd_growth, valid P/B.
    makeLocalRow("SYN0", {
      pe: makeMetric(null, { eligible: false, period: "2026-Q3" }),
      pb: makeMetric(1.50, { eligible: true, period: "2026-Q3" }),
      roe: null, // completely absent; falls back to row's single unambiguous period "2026-Q3"
      evSales: makeMetric(1.50, { eligible: true, period: "2026-Q3" }),
      ytdGrowth: null,
      ytdGrossMargin: null,
    }),
    makeLocalRow("SYN1", { pe: makeMetric(10), pb: makeMetric(1.1), roe: makeMetric(0.10), evSales: makeMetric(1.1), ytdGrowth: 0.05, ytdGrossMargin: 0.15 }),
    makeLocalRow("SYN2", { pe: makeMetric(12), pb: makeMetric(1.3), roe: makeMetric(0.12), evSales: makeMetric(1.3), ytdGrowth: 0.10, ytdGrossMargin: 0.18 }),
    makeLocalRow("SYN3", { pe: makeMetric(14), pb: makeMetric(1.5), roe: makeMetric(0.14), evSales: makeMetric(1.5), ytdGrowth: 0.15, ytdGrossMargin: 0.21 }),
    makeLocalRow("SYN4", { pe: makeMetric(16), pb: makeMetric(1.7), roe: makeMetric(0.16), evSales: makeMetric(1.7), ytdGrowth: 0.20, ytdGrossMargin: 0.24 }),
    makeLocalRow("SYN5", { pe: makeMetric(18), pb: makeMetric(1.9), roe: makeMetric(0.18), evSales: makeMetric(1.9), ytdGrowth: 0.25, ytdGrossMargin: 0.27 }),
  ];
  const model = wb.buildDossier(cards.SYN0, {
    ticker: "SYN0",
    session: SESSION,
    cards,
    localIndex: makeLocalIndex(rows),
  });
  const pc = model.localPeerComparison;
  const byId = Object.fromEntries(pc.rows.map((r) => [r.id, r]));

  for (const id of ["pe_ttm", "roe_ttm", "ytd_growth", "ytd_gross_margin"]) {
    assert.equal(byId[id].ownMissing, true, id);
    assert.equal(byId[id].ownText, "—", id);
    assert.equal(byId[id].ownReferenceMark, false, id);
    assert.equal(byId[id].enoughPeers, true, id);
    assert.equal(byId[id].peerCount, 5, id);
    assert.equal(byId[id].higherPct, null, id);
    assert.equal(byId[id].positionText, "—", id);
  }
  assert.equal(byId.pe_ttm.medianText, "14,0");
  assert.equal(byId.roe_ttm.medianText, "14,0%");

  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  const peRow = peerRowSlice(html, "pe_ttm");
  assert.doesNotMatch(peRow, /Tham khảo/);
  assert.doesNotMatch(peRow, /thấp hơn/);
  assert.match(peRow, /data-peer-median="true">14,0</);
  assert.match(peRow, /data-peer-position="true"><span class="cockpit-note">—<\/span><\/td>/);

  // Negative own P/E is also treated as missing, never rendered as negative.
  const negRows = rows.slice();
  negRows[0] = makeLocalRow("SYN0", { pe: makeMetric(-8.5, { eligible: true, period: "2026-Q3" }) });
  const negPc = wb.buildLocalPeerComparison("SYN0", cards.SYN0, { session: SESSION, cards, localIndex: makeLocalIndex(negRows) });
  const negPe = negPc.rows.find((r) => r.id === "pe_ttm");
  assert.equal(negPe.ownMissing, true);
  assert.equal(negPe.ownText, "—");
  assert.equal(negPe.positionText, "—");
});

test("closest-4 market cap link uses ratio (not difference), preserves closest-first order, shrinks when fewer, hides when none, and escapes hostile strings", () => {
  // Own market cap = 100.
  // Ratio vs difference check:
  //   CAP1 = 110 -> ratio 1.10 (diff 10) -> #1
  //   CAP2 = 80  -> ratio 1.25 (diff 20) -> #2
  //   CAP3 = 180 -> ratio 1.80 (diff 80) -> #3  <-- ratio beats CAP4 (50, diff 50, ratio 2.00)!
  //   CAP4 = 50  -> ratio 2.00 (diff 50) -> #4  (ties CAP5=200 at ratio 2.00; CAP4 < CAP5 alphabetically)
  //   CAP5 = 200 -> ratio 2.00 (diff 100)-> #5  (excluded, only 4 closest)
  //   CAP6 = 40  -> ratio 2.50 (diff 60) -> #6  (diff 60 < 80, but ratio 2.50 > 1.80 -> excluded!)
  const tickers = ["SYN0", "CAP1", "CAP2", "CAP3", "CAP4", "CAP5", "CAP6"];
  const cards = {};
  for (const t of tickers) cards[t] = makeCard(t);
  const rows = [
    makeLocalRow("SYN0", { marketCap: 100e9 }),
    makeLocalRow("CAP1", { marketCap: 110e9 }),
    makeLocalRow("CAP2", { marketCap: 80e9 }),
    makeLocalRow("CAP3", { marketCap: 180e9 }),
    makeLocalRow("CAP4", { marketCap: 50e9 }),
    makeLocalRow("CAP5", { marketCap: 200e9 }),
    makeLocalRow("CAP6", { marketCap: 40e9 }),
  ];
  const model = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex: makeLocalIndex(rows) });
  const pc = model.localPeerComparison;
  assert.deepEqual(pc.compareTickers, ["SYN0", "CAP1", "CAP2", "CAP3", "CAP4"]);
  assert.equal(
    pc.compareHref,
    `investment-workspace.html?view=compare&tickers=SYN0,CAP1,CAP2,CAP3,CAP4&session=${SESSION}`
  );
  const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  const linkMatch = html.match(/<a[^>]*data-wb-open-compare="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
  assert.ok(linkMatch, "expected closest-4 compare link");
  assert.equal(linkMatch[1], "SYN0,CAP1,CAP2,CAP3,CAP4");
  assert.equal(stripTags(linkMatch[2]), "So sánh với 4 công ty gần nhất về vốn hóa");

  // Fewer than 4 with positive market cap (only 2 peers have marketCap, others have null):
  const rowsFew = [
    makeLocalRow("SYN0", { marketCap: 100e9 }),
    makeLocalRow("CAP1", { marketCap: 150e9 }),
    makeLocalRow("CAP2", { marketCap: 90e9 }),
    makeLocalRow("CAP3", { marketCap: null }),
    makeLocalRow("CAP4", { marketCap: null }),
    makeLocalRow("CAP5", { marketCap: 0 }),
  ];
  const modelFew = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex: makeLocalIndex(rowsFew) });
  assert.deepEqual(modelFew.localPeerComparison.compareTickers, ["SYN0", "CAP2", "CAP1"]);
  const htmlFew = wb.dossierHtml(modelFew, { publicationSurface: "LOCAL" });
  assert.match(stripTags(peerBlockSlice(htmlFew)), /So sánh với 2 công ty gần nhất về vốn hóa/);

  // Hidden when NO peer has market cap, OR when own market cap is missing:
  const rowsNoPeerCap = rowsFew.map((r, idx) => (idx === 0 ? r : { ...r, market_cap_vnd: null }));
  const modelNoPeerCap = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex: makeLocalIndex(rowsNoPeerCap) });
  assert.equal(modelNoPeerCap.localPeerComparison.compareHref, "");
  assert.doesNotMatch(wb.dossierHtml(modelNoPeerCap, { publicationSurface: "LOCAL" }), /data-wb-open-compare/);

  const rowsNoOwnCap = rows.map((r, idx) => (idx === 0 ? { ...r, market_cap_vnd: null } : r));
  const modelNoOwnCap = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex: makeLocalIndex(rowsNoOwnCap) });
  assert.equal(modelNoOwnCap.localPeerComparison.compareHref, "");
  assert.doesNotMatch(wb.dossierHtml(modelNoOwnCap, { publicationSurface: "LOCAL" }), /data-wb-open-compare/);

  // Escaping: hostile industry name and hostile peer ticker are escaped in HTML and URL-encoded in href.
  const hostileInd = 'PROVIDER_DESCRIPTIVE_CLASSIFICATION|SYN/v1|<img src=x onerror="alert(1)">';
  const hostileTicker = 'BAD"<>';
  const hCards = {
    SYN0: makeCard("SYN0", { sector: hostileInd }),
    [hostileTicker]: makeCard(hostileTicker, { sector: hostileInd }),
    SYN2: makeCard("SYN2", { sector: hostileInd }),
    SYN3: makeCard("SYN3", { sector: hostileInd }),
    SYN4: makeCard("SYN4", { sector: hostileInd }),
    SYN5: makeCard("SYN5", { sector: hostileInd }),
  };
  const hRows = [
    makeLocalRow("SYN0", { marketCap: 100e9 }),
    makeLocalRow(hostileTicker, { marketCap: 101e9 }),
    makeLocalRow("SYN2", { marketCap: 120e9 }),
    makeLocalRow("SYN3", { marketCap: 130e9 }),
    makeLocalRow("SYN4", { marketCap: 140e9 }),
    makeLocalRow("SYN5", { marketCap: 150e9 }),
  ];
  const hModel = wb.buildDossier(hCards.SYN0, { ticker: "SYN0", session: SESSION, cards: hCards, localIndex: makeLocalIndex(hRows) });
  const hHtml = wb.dossierHtml(hModel, { publicationSurface: "LOCAL" });
  const hBlock = peerBlockSlice(hHtml);
  assert.doesNotMatch(hBlock, /<img/);
  assert.match(hBlock, /&lt;img/);
  assert.doesNotMatch(hBlock, /BAD"<>/);
  assert.match(hBlock, /BAD%22%3C%3E/);
});

test("group is computed ONCE per page, not once per row", () => {
  let sectorReads = 0;
  const cards = { SYN0: makeCard("SYN0") };
  const rows = [makeLocalRow("SYN0")];
  for (let i = 1; i <= 10; i++) {
    const t = `SYN${i}`;
    const base = makeCard(t);
    Object.defineProperty(base, "sector", {
      enumerable: true,
      get() {
        sectorReads++;
        return IND_A;
      },
    });
    cards[t] = base;
    rows.push(makeLocalRow(t, { pe: makeMetric(10 + i), marketCap: (100 + i * 10) * 1e9 }));
  }
  const pc = wb.buildLocalPeerComparison("SYN0", cards.SYN0, {
    session: SESSION,
    cards,
    localIndex: makeLocalIndex(rows),
  });
  assert.equal(pc.groupSize, 10);
  // Exactly 1 sector read per peer company (10 total), NOT 6x or 7x per peer!
  assert.equal(sectorReads, 10, `expected 10 sector reads (1 per peer), got ${sectorReads}`);
});

test("wrong session, invalid index, or PUBLIC surface leaves dossier HTML completely unchanged", () => {
  const cards = {};
  const rows = [];
  for (let i = 0; i <= 6; i++) {
    const t = `SYN${i}`;
    cards[t] = makeCard(t);
    rows.push(makeLocalRow(t, { pe: makeMetric(10 + i) }));
  }
  const validIndex = makeLocalIndex(rows);
  const baselinePub = wb.dossierHtml(wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards }), { publicationSurface: "PUBLIC" });
  const baselineLocal = wb.dossierHtml(wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards }), { publicationSurface: "LOCAL" });

  // PUBLIC ignores even a valid local index.
  const pubWithLocal = wb.dossierHtml(
    wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex: validIndex }),
    { publicationSurface: "PUBLIC" }
  );
  assert.equal(pubWithLocal, baselinePub);
  assert.doesNotMatch(pubWithLocal, /So với cùng ngành/);

  // Invalid / wrong-session indices leave LOCAL unchanged.
  const badIndices = [
    null,
    makeLocalIndex(rows, { session: "2026-12-25" }),
    makeLocalIndex(rows, { status: "UNAVAILABLE" }),
    makeLocalIndex(rows, { publication_surface: "PUBLIC" }),
    makeLocalIndex(rows, { contract_version: "other/v0" }),
    vc.validateLocalIndex(validIndex, "2026-12-25"),
  ];
  for (const bad of badIndices) {
    const m = wb.buildDossier(cards.SYN0, { ticker: "SYN0", session: SESSION, cards, localIndex: bad });
    assert.equal(m.localPeerComparison, null);
    assert.equal(wb.dossierHtml(m, { publicationSurface: "LOCAL" }), baselineLocal);
  }
});

// ---------------------------------------------------------------------------
// Browser VM integration: late index loading, fast company switch, public unchanged
// ---------------------------------------------------------------------------
function createDossierBrowser({ surface, initialTicker, localIndexResolver, localIndexOnWindow, detailResolver }) {
  const requests = [];
  const consoleErrors = [];
  const nodes = {};
  const docListeners = {};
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
      isConnected: true,
      classList: { toggle() {}, add() {}, remove() {} },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      dispatch(type, event) { (listeners[type] || []).forEach((fn) => fn(event || { target: el })); },
      removeAttribute() {},
      setAttribute(k, v) { if (k.startsWith("data-")) el.dataset[k.slice(5)] = v; },
      getAttribute(k) { return k.startsWith("data-") ? el.dataset[k.slice(5)] : null; },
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
    addEventListener(type, fn) { (docListeners[type] ||= []).push(fn); },
    dispatch(type, event) { (docListeners[type] || []).forEach((fn) => fn(event)); },
  };
  document.body.dataset.page = "investment-workspace";

  // Two distinct industries so switching from SYN0 (IND_A) to BET0 (IND_B) produces distinct numbers and peers.
  const cards = {};
  const rows = [];
  for (let i = 0; i <= 5; i++) {
    const tA = `SYN${i}`;
    cards[tA] = makeCard(tA, { sector: IND_A });
    rows.push(makeLocalRow(tA, {
      marketCap: (1000 + i * 100) * 1e9,
      pe: makeMetric(10 + i * 2),
      pb: makeMetric(1.2 + i * 0.2),
      roe: makeMetric(0.12 + i * 0.02),
      evSales: makeMetric(1.0 + i * 0.2),
      ytdGrowth: 0.05 + i * 0.05,
      ytdGrossMargin: 0.15 + i * 0.02,
    }));

    const tB = `BET${i}`;
    cards[tB] = makeCard(tB, { sector: IND_B });
    rows.push(makeLocalRow(tB, {
      marketCap: (5000 + i * 500) * 1e9,
      pe: makeMetric(25 + i * 3),
      pb: makeMetric(3.1 + i * 0.3),
      roe: makeMetric(0.25 + i * 0.03),
      evSales: makeMetric(3.5 + i * 0.5),
      ytdGrowth: 0.30 + i * 0.10,
      ytdGrossMargin: 0.40 + i * 0.03,
    }));
  }
  const indexDoc = makeLocalIndex(rows);

  let currentUrl = `https://example.invalid/investment-workspace.html?view=dossier&ticker=${initialTicker}`;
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
        const doc = typeof localIndexResolver === "function" ? await localIndexResolver(indexDoc) : (localIndexResolver === undefined ? indexDoc : localIndexResolver);
        return doc ? { ok: true, json: async () => doc } : { ok: false, status: 404 };
      }
      return { ok: false, status: 404 };
    },
  });
  ctx.window = ctx;
  ctx.VSWorkspaceReadModel = {
    async getTickerDetail(t) {
      if (typeof detailResolver === "function") return detailResolver(t, cards[t]);
      return { status: "ok", card: cards[t] };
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
    document,
    requests,
    consoleErrors,
    indexDoc,
    switchDossierTicker(nextTicker) {
      const sel = element("ticker-select");
      sel.value = nextTicker;
      sel.dispatch("change", { target: sel });
    },
  };
}

async function flush() {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
}

test("late index loading: dossier draws immediately, then inserts 'So với cùng ngành' once when index arrives", async () => {
  let resolveLocal;
  const deferredLocal = new Promise((resolve) => { resolveLocal = resolve; });
  const browser = createDossierBrowser({
    surface: "LOCAL",
    initialTicker: "SYN0",
    localIndexResolver: () => deferredLocal,
  });
  await flush();

  const before = browser.element("wb-dossier").innerHTML;
  assert.match(before, /data-dossier-ticker="SYN0"/);
  assert.doesNotMatch(before, /data-dossier-local-peer/);
  assert.equal(browser.requests.filter((u) => u === "data/local_valuation_index.json").length, 1);

  resolveLocal(browser.indexDoc);
  await flush();

  const after = browser.element("wb-dossier").innerHTML;
  assert.match(after, /data-dossier-ticker="SYN0"/);
  assert.equal((after.match(/data-dossier-local-peer="true"/g) || []).length, 1);
  assert.match(stripTags(peerBlockSlice(after)), /ngành mẫu alpha/);
  assert.match(stripTags(peerRowSlice(after, "pe_ttm")), /16,0/); // median of [12, 14, 16, 18, 20]
  assert.match(after, /data-wb-open-compare="SYN0,SYN1,SYN2,SYN3,SYN4"/);
  // Shared loader: still only ONE fetch of local_valuation_index.json.
  assert.equal(browser.requests.filter((u) => u === "data/local_valuation_index.json").length, 1);
  assert.equal(browser.consoleErrors.length, 0);
});

test("fast switch between companies never shows the previous company's peer block", async () => {
  let resolveLocal;
  const deferredLocal = new Promise((resolve) => { resolveLocal = resolve; });
  const detailResolvers = {};
  const browser = createDossierBrowser({
    surface: "LOCAL",
    initialTicker: "SYN0",
    localIndexResolver: () => deferredLocal,
    detailResolver(t, thin) {
      if (t === "SYN0") {
        return new Promise((resolve) => {
          detailResolvers.SYN0 = () => resolve({ status: "ok", card: thin });
        });
      }
      return Promise.resolve({ status: "ok", card: thin });
    },
  });
  await flush();

  // Switch quickly to BET0 before SYN0's detail OR the private index resolves.
  browser.switchDossierTicker("BET0");
  await flush();
  assert.match(browser.element("wb-dossier").innerHTML, /data-dossier-ticker="BET0"/);
  assert.doesNotMatch(browser.element("wb-dossier").innerHTML, /data-dossier-local-peer/);

  // Now resolve stale SYN0 detail AND the late private index.
  if (detailResolvers.SYN0) detailResolvers.SYN0();
  resolveLocal(browser.indexDoc);
  await flush();

  const html = browser.element("wb-dossier").innerHTML;
  assert.match(html, /data-dossier-ticker="BET0"/);
  assert.equal((html.match(/data-dossier-local-peer="true"/g) || []).length, 1);
  const block = peerBlockSlice(html);
  assert.match(stripTags(block), /ngành mẫu beta/);
  assert.match(stripTags(peerRowSlice(block, "pe_ttm")), /34,0/); // median of [28, 31, 34, 37, 40]
  assert.match(block, /data-wb-open-compare="BET0,BET1,BET2,BET3,BET4"/);
  // Must NOT show SYN0's industry or tickers anywhere.
  assert.doesNotMatch(html, /SYN0|SYN1|ngành mẫu alpha/);
  assert.equal(browser.requests.filter((u) => u === "data/local_valuation_index.json").length, 1);
  assert.equal(browser.consoleErrors.length, 0);
});

test("fast switch after first company already painted also never overwrites second company with first company's late peer block", async () => {
  let resolveLocal;
  const deferredLocal = new Promise((resolve) => { resolveLocal = resolve; });
  const browser = createDossierBrowser({
    surface: "LOCAL",
    initialTicker: "SYN0",
    localIndexResolver: () => deferredLocal,
  });
  await flush();
  // SYN0 already painted while local index is pending.
  assert.match(browser.element("wb-dossier").innerHTML, /data-dossier-ticker="SYN0"/);

  // Switch to BET0 before local index resolves.
  browser.switchDossierTicker("BET0");
  await flush();
  assert.match(browser.element("wb-dossier").innerHTML, /data-dossier-ticker="BET0"/);

  // Local index arrives: SYN0's armed callback must be ignored, BET0's callback paints BET0's block.
  resolveLocal(browser.indexDoc);
  await flush();

  const html = browser.element("wb-dossier").innerHTML;
  assert.match(html, /data-dossier-ticker="BET0"/);
  assert.match(stripTags(peerBlockSlice(html)), /ngành mẫu beta/);
  assert.doesNotMatch(html, /SYN0|ngành mẫu alpha/);
  assert.equal(browser.consoleErrors.length, 0);
});

test("PUBLIC dossier page is completely unchanged: no private fetch, no peer block, no console errors", async () => {
  const browser = createDossierBrowser({
    surface: "PUBLIC",
    initialTicker: "SYN0",
    localIndexOnWindow: makeLocalIndex([]),
  });
  await flush();

  assert.equal(browser.requests.includes("data/local_valuation_index.json"), false);
  const html = browser.element("wb-dossier").innerHTML;
  assert.match(html, /data-dossier-ticker="SYN0"/);
  assert.doesNotMatch(html, /data-dossier-local-peer/);
  assert.doesNotMatch(stripTags(html), /So với cùng ngành/);
  assert.equal(browser.consoleErrors.length, 0);
});

test("LOCAL dossier page without private index (404) or wrong session stays unchanged without errors", async () => {
  for (const bad of [null, (valid) => ({ ...valid, session: "2026-12-25" })]) {
    const browser = createDossierBrowser({
      surface: "LOCAL",
      initialTicker: "SYN0",
      localIndexResolver: bad,
    });
    await flush();
    const html = browser.element("wb-dossier").innerHTML;
    assert.match(html, /data-dossier-ticker="SYN0"/);
    assert.doesNotMatch(html, /data-dossier-local-peer/);
    assert.doesNotMatch(stripTags(html), /So với cùng ngành/);
    assert.equal(browser.consoleErrors.length, 0);
  }
});

test("LOCAL dossier page also accepts window.LOCAL_VALUATION_INDEX when JSON returns 404, and clicking the closest-4 link opens compare", async () => {
  const sampleCards = {};
  const sampleRows = [];
  for (let i = 0; i <= 5; i++) {
    const t = `SYN${i}`;
    sampleCards[t] = makeCard(t, { sector: IND_A });
    sampleRows.push(makeLocalRow(t, { marketCap: (1000 + i * 100) * 1e9, pe: makeMetric(10 + i * 2) }));
  }
  const browser = createDossierBrowser({
    surface: "LOCAL",
    initialTicker: "SYN0",
    localIndexResolver: null,
    localIndexOnWindow: makeLocalIndex(sampleRows),
  });
  await flush();

  const html = browser.element("wb-dossier").innerHTML;
  assert.match(html, /data-dossier-local-peer="true"/);
  assert.match(html, /data-wb-open-compare="SYN0,SYN1,SYN2,SYN3,SYN4"/);

  // Simulate clicking the closest-4 compare link inside the workspace SPA.
  let prevented = false;
  const linkEl = {
    dataset: { wbOpenCompare: "SYN0,SYN1,SYN2,SYN3,SYN4", wbCompareSession: SESSION },
    closest(sel) { return sel === "[data-wb-open-compare]" ? linkEl : null; },
  };
  browser.document.dispatch("click", {
    target: linkEl,
    button: 0,
    preventDefault() { prevented = true; },
  });
  await flush();

  assert.equal(prevented, true);
  assert.match(browser.element("wb-compare-result").innerHTML, /So sánh SYN0, SYN1, SYN2, SYN3, SYN4/);
  assert.equal(browser.consoleErrors.length, 0);
});

test("mobile 375px CSS keeps dossier peer block contained with inner horizontal scroll and sticky first column", () => {
  const css = fs.readFileSync(path.join(root, "assets/css/investigation-workbench.css"), "utf8");
  assert.match(css, /#ws-view-dossier[\s\S]*\.wb-brief-peer\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%/);
  assert.match(css, /\.wb-brief-peer\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  assert.match(css, /\.wb-table\.wb-peer-table\s*\{[^}]*min-width:\s*100%/);
  assert.match(css, /\.wb-peer-table th\.wb-sticky-col\s*\{[^}]*position:\s*sticky;[^}]*left:\s*0/);
  assert.match(css, /@media \(max-width:\s*480px\)[\s\S]*\.wb-peer-table th\.wb-sticky-col\s*\{[^}]*white-space:\s*normal/);
});

test("industry named by the private index wins, and harmless reading marks still count for the median", () => {
  const cards = {}, rows = {};
  const own = makeLocalRow("SYN0"); own.industry = "Ngành Mẫu Gamma"; rows.SYN0 = own;
  cards.SYN0 = makeCard("SYN0", { sector: "UNKNOWN" });
  const marks = [
    ["EARNINGS_QUALITY:REVIEWED_TTM_BRIDGE_ONLY"], ["WARNING:PRICE_LAST_TRADE_NOT_SESSION"],
    ["EARNINGS_QUALITY:REVIEWED_TTM_BRIDGE_ONLY", "WARNING:PRICE_LAST_TRADE_NOT_SESSION"], null, null,
    ["EARNINGS_QUALITY:REVIEWED_ONE_OFF_ITEMS", "EARNINGS_QUALITY:REVIEWED_TTM_BRIDGE_ONLY"], [],
  ];
  marks.forEach((reasons, i) => {
    const t = `SYN${i + 1}`;
    const pe = makeMetric(i < 5 ? 10 + i : 900, { eligible: !reasons });
    if (reasons) pe.screen_ineligible_reasons = reasons;
    rows[t] = Object.assign(makeLocalRow(t, { pe }), { industry: "Ngành Mẫu Gamma" });
    cards[t] = makeCard(t, { sector: "UNKNOWN" });
  });
  rows.OTH1 = Object.assign(makeLocalRow("OTH1"), { industry: "Khác" }); cards.OTH1 = makeCard("OTH1", { sector: "UNKNOWN" });
  const res = wb.buildLocalPeerComparison("SYN0", cards.SYN0, { cards, session: SESSION, localIndex: { ok: true, session: SESSION, rowsByTicker: rows } });
  assert.equal(res.industry, "Ngành Mẫu Gamma");
  assert.equal(res.groupSize, 7);
  const pe = res.rows.find((r) => r.id === "pe_ttm");
  assert.equal(pe.peerCount, 5);
  assert.equal(pe.median, 12);
});
