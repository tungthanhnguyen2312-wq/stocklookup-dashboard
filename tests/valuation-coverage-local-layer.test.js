"use strict";
// PR #46 follow-up: LOCAL research layer, withheld-by-policy class and surface gating.
const test = require("node:test");
const assert = require("node:assert/strict");

const vc = require("../assets/js/valuation-coverage.js");
const wb = require("../assets/js/investigation-workbench.js");

const SESSION = "2026-12-18";

function stripTags(html) {
  return String(html || "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ").trim();
}
const RAW_CODE = /\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+){2,}\b/;

const LOCAL_ROW = {
  ticker: "HPG",
  metrics: {
    pe_ttm: { value: 9.8765, method: "P/E_TTM", tier: "PROVIDER_RESEARCH", provider: "VIETSTOCK_OWNER",
      reporting_period: "2026-Q3", screen_eligible: false,
      screen_ineligible_reasons: ["WARNING:non_recurring_research_candidate"] },
    pb: { value: 2.3456, method: "P/B", tier: "PROVIDER_RESEARCH", reporting_period: "2026-Q3", screen_eligible: true },
    roe_ttm: { value: 0.256, method: "ROE_TTM", tier: "PROVIDER_RESEARCH", reporting_period: "2026-Q3", screen_eligible: true },
  },
};
const LOCAL_INDEX = {
  contract_version: "private_local_valuation_index/v1", publication_surface: "LOCAL", session: SESSION,
  status: "AVAILABLE", rows: [LOCAL_ROW],
};

const HPG_METHODS = {
  "P/E_TTM": { value: null, distribution_status: "DENY", reason_codes: ["VIETSTOCK_AUTOMATED_COLLECTION_DISABLED_TERMS_OF_USE"] },
  "P/B": { status: "RESEARCH_USABLE", value: null, distribution_status: "STATUS_ONLY" },
  EBITDA: { status: "BLOCKED", value: null, blocker_reason_codes: ["PROVIDER_FIELD_NOT_AVAILABLE:ebitda"] },
};

test("DENY without status is withheld by source policy, never blocked or missing", () => {
  const cls = vc.classifyMethodRecord("P/E_TTM", HPG_METHODS["P/E_TTM"]);
  assert.equal(cls.authorityClass, "WITHHELD_BY_POLICY");
  const summary = vc.computeValuationCoverage({ HPG: { ticker: "HPG", valuation: { method_diagnostics: HPG_METHODS } } },
    { session: SESSION, denominator: 1 });
  const pe = summary.metrics.find((m) => m.method_id === "P/E_TTM");
  assert.equal(pe.usable, 0);
  assert.equal(pe.blocked, 0);
  assert.equal(pe.missing, 0);
  assert.equal(pe.withheld_by_policy, 1);
});

test("parameterised and real Producer reason codes map to Vietnamese labels", () => {
  for (const code of ["PROVIDER_FIELD_NOT_AVAILABLE:ebitda", "WARNING:non_recurring_research_candidate",
    "VIETSTOCK_AUTOMATED_COLLECTION_DISABLED_TERMS_OF_USE", "PROVIDER_FIELD_SEMANTIC_BLOCKED", "PROVIDER_REPORTED_LAGGED", "EARNINGS_QUALITY:EARNINGS_NOT_BACKED_BY_CASH"]) {
    const label = vc.mapCodeLabel(code, "reason");
    assert.equal(label.known, true, code);
    assert.doesNotMatch(label.label, RAW_CODE, code);
  }
});

test("codes used by values read from original filings have Vietnamese labels", () => {
  for (const tail of ["REVIEWED_TTM_BRIDGE_ONLY", "LAST_YEAR_Q4_OVER_HALF", "REVIEWED_ONE_OFF_ITEMS", "NOT_EVALUATED"]) {
    assert.match(vc.mapCodeLabel(`EARNINGS_QUALITY:${tail}`, "reason").label, /^Chất lượng lợi nhuận: ./, tail);
  }
  for (const tail of ["PRICE_LAST_TRADE_NOT_SESSION", "OFFICIAL_REGISTRATION_EXCLUDES_PENDING_RIGHTS",
    "PENDING_RIGHTS_SHARES_NOT_REGISTERED_OBSERVE_ONLY", "REGISTERED_SHARES_EXCEED_LISTED_VOLUME_UNLISTED_CLASS_OBSERVE_ONLY"]) {
    assert.equal(vc.mapCodeLabel(`WARNING:${tail}`, "reason").known, true, tail);
  }
  assert.equal(vc.mapCodeLabel("REVIEWED_ORIGINAL_FILING", "tier").known, true);
});

test("validateLocalIndex requires contract, LOCAL surface, AVAILABLE and the exact page session", () => {
  assert.equal(vc.validateLocalIndex(LOCAL_INDEX, SESSION).ok, true);
  assert.equal(vc.validateLocalIndex(LOCAL_INDEX, "").ok, false);
  assert.equal(vc.validateLocalIndex(LOCAL_INDEX, "2026-12-17").reason, "LOCAL_VALUATION_INDEX_SESSION_MISMATCH");
  assert.equal(vc.validateLocalIndex({ ...LOCAL_INDEX, publication_surface: "PUBLIC" }, SESSION).ok, false);
  assert.equal(vc.validateLocalIndex({ ...LOCAL_INDEX, contract_version: "x/v0" }, SESSION).ok, false);
  assert.equal(vc.validateLocalIndex({ ...LOCAL_INDEX, status: "UNAVAILABLE" }, SESSION).ok, false);
});

test("describeLocalRow keeps eligibility, tier, period and formats ROE as percent", () => {
  const rows = vc.describeLocalRow(LOCAL_ROW);
  const byKey = Object.fromEntries(rows.map((d) => [d.columnKey, d]));
  assert.equal(byKey.pe_ttm.eligible, false);
  assert.equal(byKey.pe_ttm.eligibilityText, "Chỉ để tham khảo");
  assert.ok(byKey.pe_ttm.reasons.length > 0);
  assert.equal(byKey.pb.eligibilityText, "Đủ điều kiện sàng lọc");
  assert.match(byKey.roe_ttm.valueText, /25,6\s*%/);
  assert.match(byKey.pb.periodText, /Quý 3\/2026/);
});

test("ticker panel shows LOCAL values only on LOCAL; PUBLIC ignores a supplied LOCAL row", () => {
  const local = vc.renderTickerValuationMethodsHtml("HPG", HPG_METHODS,
    { publicationSurface: "LOCAL", session: SESSION, localValuationRow: LOCAL_ROW });
  const localText = stripTags(local);
  assert.match(localText, /LOCAL: 9,88/);
  assert.match(localText, /Chỉ để tham khảo/);
  assert.match(localText, /Giữ lại theo chính sách nguồn dữ liệu/);
  // Every method with a value reads before the fold; only methods without one sit inside it.
  const [shown, folded, ...rest] = local.split("<details");
  assert.equal(rest.length, 0);
  assert.equal((shown.match(/data-vc-local-method=/g) || []).length, 3);
  assert.match(folded, /^ class="vc-empty-methods" data-vc-empty-methods="1"/);
  assert.match(stripTags(folded), /1 phương pháp chưa có số/);
  assert.match(folded, /data-vc-method="EBITDA"/);
  assert.doesNotMatch(folded, /data-vc-local-method=/);
  assert.doesNotMatch(localText, RAW_CODE);
  assert.doesNotMatch(localText, /chưa có nhãn tiếng Việt/);

  const pub = vc.renderTickerValuationMethodsHtml("HPG", HPG_METHODS,
    { publicationSurface: "PUBLIC", session: SESSION, localValuationRow: LOCAL_ROW });
  const pubText = stripTags(pub);
  assert.doesNotMatch(pubText, /chưa có nhãn tiếng Việt/);
  assert.doesNotMatch(pubText, /9,88|2,35|25,6/);
  assert.doesNotMatch(pub, /data-vc-local-method/);
});

test("market panel renders the LOCAL layer only when page and summary are both LOCAL", () => {
  const summary = vc.computeValuationCoverage({ HPG: { ticker: "HPG", valuation: { method_diagnostics: HPG_METHODS } } },
    { session: SESSION, denominator: 1 });
  const layer = {
    status: "AVAILABLE", session: SESSION, evaluated_ticker_count: 1, tickers_with_any_value: 1,
    tickers_with_any_screen_eligible_value: 1, tickers_without_any_value: 0,
    columns: [{ key: "pe_ttm", methods: ["P/E_TTM"], populated: 1, screen_eligible: 0, research_only: 1, not_populated: 0,
      tier_counts: { PROVIDER_RESEARCH: 1 }, top_ineligible_reasons: [{ code: "WARNING:non_recurring_research_candidate", count: 1 }] }],
    by_method: { "P/E_TTM": { populated: 1, screen_eligible: 0 } },
  };
  const localSummary = { ...summary, publication_surface: "LOCAL", local_research_layer: layer };
  const html = vc.renderMarketCoverageHtml(localSummary, SESSION, { publicationSurface: "LOCAL" });
  const text = stripTags(html);
  assert.match(text, /Chỉ số định giá LOCAL/);
  assert.match(text, /Có số \(LOCAL\)/);
  assert.match(html, /<details class="vc-workspace-details"/);
  assert.doesNotMatch(text, RAW_CODE);

  // A PUBLIC page never shows the layer, even if a summary carried one.
  const pub = vc.renderMarketCoverageHtml(localSummary, SESSION, { publicationSurface: "PUBLIC" });
  assert.doesNotMatch(stripTags(pub), /Chỉ số định giá LOCAL|Có số \(LOCAL\)/);
  // A PUBLIC summary on a LOCAL page does not show it either.
  const mixed = vc.renderMarketCoverageHtml({ ...localSummary, publication_surface: "PUBLIC" }, SESSION, { publicationSurface: "LOCAL" });
  assert.doesNotMatch(stripTags(mixed), /Có số \(LOCAL\)/);
});

test("loadLocalIndex never fetches on PUBLIC", async () => {
  let fetched = 0;
  const res = await vc.loadLocalIndex(SESSION, () => { fetched += 1; return Promise.resolve(LOCAL_INDEX); });
  // No BUILD_INFO in node: surface fails safe to PUBLIC.
  assert.equal(res.ok, false);
  assert.equal(fetched, 0);
});

test("dossier valuation: LOCAL figures on LOCAL, withheld methods are not gaps, nothing numeric on PUBLIC", () => {
  const card = { ticker: "HPG", as_of_session: SESSION, valuation: { method_diagnostics: HPG_METHODS } };
  const model = wb.buildDossier(card, { ticker: "HPG", session: SESSION, localValuation: { ok: true, row: LOCAL_ROW } });
  assert.equal(model.valuation.local.status, "LOADED");
  assert.deepEqual(model.valuation.withheld.length, 2);
  assert.ok(!model.valuation.unavailable.some((u) => /P\/E 4 quý|P\/B/.test(JSON.stringify(u))));

  const localHtml = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
  assert.match(stripTags(localHtml), /9,88/);
  assert.match(stripTags(localHtml), /Chỉ để tham khảo/);

  const pubHtml = wb.dossierHtml(model, { publicationSurface: "PUBLIC" });
  assert.doesNotMatch(stripTags(pubHtml), /9,88|2,35|25,6/);
});

test("dossier counts each method once: LOCAL-covered methods are not also counted as withheld or unavailable", () => {
  const methods = {
    "P/E_TTM": HPG_METHODS["P/E_TTM"],
    "P/B": HPG_METHODS["P/B"],
    "EV/EBITDA": { status: "RESEARCH_USABLE", value: null, distribution_status: "STATUS_ONLY" },
    EBITDA: HPG_METHODS.EBITDA,
  };
  const card = { ticker: "HPG", as_of_session: SESSION, valuation: { method_diagnostics: methods } };
  const model = wb.buildDossier(card, { ticker: "HPG", session: SESSION, localValuation: { ok: true, row: LOCAL_ROW } });
  assert.equal(model.valuation.withheld.length, 3);
  assert.deepEqual(model.valuation.withheldOutsideLocal.map((x) => x.raw), ["EV/EBITDA"]);
  const text = stripTags(wb.dossierHtml(model, { publicationSurface: "LOCAL" }));
  assert.match(text, /3 chỉ số LOCAL có số · 1 khác bị giữ lại · 1 khác chưa tính được/);
  assert.match(text, /1 phương pháp khác bị lớp dữ liệu chung giữ lại/);
  // PUBLIC keeps the workspace-layer partition unchanged and shows no LOCAL count.
  const pub = stripTags(wb.dossierHtml(model, { publicationSurface: "PUBLIC" }));
  assert.match(pub, /0 tính được · 3 bị giữ lại · 1 chưa tính được/);
  assert.doesNotMatch(pub, /chỉ số LOCAL có số/);
});

test("missing or stale LOCAL index degrades to an explicit note, never to numbers", () => {
  const card = { ticker: "HPG", as_of_session: SESSION, valuation: { method_diagnostics: HPG_METHODS } };
  for (const reason of ["LOCAL_VALUATION_INDEX_NOT_AVAILABLE", "LOCAL_VALUATION_INDEX_SESSION_MISMATCH"]) {
    const model = wb.buildDossier(card, { ticker: "HPG", session: SESSION, localValuation: { ok: false, reason } });
    assert.equal(model.valuation.local.status, "UNAVAILABLE");
    const html = wb.dossierHtml(model, { publicationSurface: "LOCAL" });
    const text = stripTags(html);
    assert.match(html, /data-local-valuation-unavailable="true"/);
    assert.doesNotMatch(text, /9,88|2,35|25,6/);
    assert.doesNotMatch(text, /chưa có nhãn tiếng Việt/);
  }
  const stale = vc.validateLocalIndex({ ...LOCAL_INDEX, session: "2026-12-17" }, SESSION);
  assert.equal(stale.ok, false);
  const panel = vc.renderTickerValuationMethodsHtml("HPG", HPG_METHODS, { publicationSurface: "LOCAL", session: SESSION, localValuationRow: null });
  assert.doesNotMatch(panel, /data-vc-local-method/);
});
