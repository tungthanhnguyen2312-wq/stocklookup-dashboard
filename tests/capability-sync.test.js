const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const cs = require("../assets/js/capability-sync.js");

const summary = JSON.parse(fs.readFileSync(path.join(root, "data/capability_sync_summary.json"), "utf8"));
const index = JSON.parse(fs.readFileSync(path.join(root, "data/technical_structure_index.json"), "utf8"));

test("macro factors with states precede a closed, counted list of missing factors", () => {
  const axes = [
    { axis: "MARKET_BREADTH", state: "UNKNOWN", authority: "ABSENT" },
    { axis: "EXACT_SESSION_BREADTH", state: "MIXED_BREADTH", authority: "CURRENT_SESSION_DESCRIPTIVE" },
    { axis: "USD_PRESSURE", state: "UNKNOWN", authority: "OFFICIAL_SOURCE_ROUTE_ATTEMPTED", freshness_status: "stale" },
    { axis: "FOREIGN_FLOW", state: "UNAVAILABLE", authority: "PRESENTATION_ONLY_NOT_ANALYTICAL", reason: "OBSERVATION_UNAVAILABLE" },
    { axis: "NEW_AXIS", state: "NEW_STATE", authority: "NEW_AUTHORITY" },
  ];
  const fixture = { as_of_session: "2026-01-02", market_breadth_and_regime: {
    macro_regime: { status: "AVAILABLE", overall_state: "INSUFFICIENT_EVIDENCE", axes },
  } };
  const html = cs.renderMacroRegimeHtml(fixture);
  const [visible, collapsed] = html.split('<details class="cs-provenance-details cs-regime-missing">');
  assert.match(visible, /Độ rộng thị trường \(mô tả đúng phiên\)/);
  assert.match(visible, /title="CURRENT_SESSION_DESCRIPTIVE">Dữ liệu mô tả phiên hiện tại/);
  assert.match(visible, /2026-01-02/);
  assert.match(visible, /title="NEW_STATE">Trạng thái chưa có bản dịch/);
  assert.match(visible, /title="NEW_AUTHORITY">Thông tin chưa có bản dịch/);
  assert.match(collapsed, /Chưa có dữ liệu: 3 yếu tố/);
  assert.equal((collapsed.match(/<li>/g) || []).length, 3);
  assert.match(collapsed, /title="ABSENT">Chưa có dữ liệu đầu vào/);
  assert.match(collapsed, /title="stale">Dữ liệu đã cũ/);
  assert.match(collapsed, /title="OBSERVATION_UNAVAILABLE">Chưa có số liệu quan sát/);
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ""), /ABSENT|NEW_STATE|NEW_AUTHORITY|thiếu nguồn chính thức/);
  fixture.market_breadth_and_regime.macro_regime.axes = [axes[1]];
  assert.match(cs.renderMacroRegimeHtml(fixture), /Chưa có dữ liệu: 0 yếu tố/);
});

test("capability-sync: session coherence fails closed when BUILD_INFO or session is missing", () => {
  assert.equal(summary.contract_version, "dashboard_capability_sync_summary/v1");
  assert.equal(index.contract_version, "dashboard_technical_structure_index/v1");
  assert.equal(cs.isSessionCoherent(summary, { market_session: summary.as_of_session }), true);
  assert.equal(cs.isSessionCoherent(summary, { market_session: "2026-01-01" }), false);
  assert.equal(cs.isSessionCoherent(summary, null), false);
  assert.equal(cs.isSessionCoherent(summary, undefined), false);
  assert.equal(cs.isSessionCoherent(summary, {}), false);
  assert.equal(cs.isSessionCoherent(summary, { market_session: "" }), false);
  assert.equal(cs.isSessionCoherent({ as_of_session: "" }, { market_session: summary.as_of_session }), false);
});

test("capability-sync: global search checks technical-index session coherence and mismatch list is complete", () => {
  const validBuild = { market_session: summary.as_of_session };
  assert.equal(cs.canMountGlobalSearch(summary, index, validBuild), true);
  assert.equal(cs.canMountGlobalSearch(summary, index, null), false);
  assert.equal(cs.canMountGlobalSearch(summary, { ...index, as_of_session: "2026-11-06" }, validBuild), false);
  assert.equal(cs.canMountGlobalSearch({ ...summary, as_of_session: "2026-11-06" }, index, validBuild), false);
  assert.equal(cs.canMountGlobalSearch(summary, null, validBuild), false);

  for (const requiredId of [
    "cs-technical-pulse",
    "cs-sector-rotation",
    "cs-strategy-cards",
    "cs-dashboard-macro-regime",
    "cs-capability-matrix",
    "cs-macro-regime",
    "cs-technical-workbench",
    "cs-selected-technical-dossier",
  ]) {
    assert.ok(cs.MISMATCH_CONTAINER_IDS.includes(requiredId), `MISMATCH_CONTAINER_IDS must include ${requiredId}`);
  }
});

test("capability-sync: missing values format as em-dash or Chưa có dữ liệu, never zero", () => {
  assert.equal(cs.fmtNum(null, 2), "—");
  assert.equal(cs.fmtNum(undefined, 2), "—");
  assert.equal(cs.fmtPct(null, 2), "—");
  assert.equal(cs.fmtSharePct(undefined), "—");
  assert.equal(cs.fmtCount(null), "Chưa có dữ liệu");
  assert.equal(cs.fmtCount(undefined), "Chưa có dữ liệu");
  assert.equal(cs.fmtCount(0), "0");
  assert.equal(cs.fmtPairCount(null, 100), "Chưa có dữ liệu");

  const unavailableSummary = {
    as_of_session: "2026-11-27",
    generated_at: "2026-11-28T00:00:00+00:00",
    contract_version: "dashboard_capability_sync_summary/v1",
    technical_market_pulse: {
      status: "PARTIAL",
      momentum_status: "UNAVAILABLE",
      structure_status: "UNAVAILABLE",
      setups_status: "UNAVAILABLE",
      eligible_count: null,
      total_universe: null,
      ma_breadth: null,
      rsi_zones_status: "UNAVAILABLE",
      rsi_zones: null,
      bos_state: null,
      macd_state: null,
      setup_tag_counts: null,
      boundary_readiness: {
        status: "UNAVAILABLE",
        reason: "FILE_NOT_FOUND",
        confirmation_ready: null,
        confirmation_conditional: null,
        invalidation_ready: null,
        invalidation_conditional: null,
      },
      provenance: {
        as_of_session: null,
        source_artifact_identity: null,
        generated_at: "2026-11-28T00:00:00+00:00",
        method: "tactical_momentum_context",
        usability: "UNAVAILABLE",
      },
    },
    sector_leadership: { status: "UNAVAILABLE", group_count: null, groups: [] },
    strategy_summary: { status: "UNAVAILABLE", any_strategy_eligible: null, total_universe: null, strategies: [] },
    market_breadth_and_regime: { macro_regime: { status: "UNAVAILABLE", axes: [] } },
  };

  const pulseHtml = cs.renderTechnicalPulseHtml(unavailableSummary);
  assert.ok(pulseHtml.includes("Chưa có dữ liệu"));
  assert.ok(!pulseHtml.includes("0/0"));
  assert.ok(!pulseHtml.includes("Tích cực (50–70)"));
  assert.ok(!pulseHtml.includes("Trung tính / Yếu (30–50)"));

  const sectorHtml = cs.renderSectorRotationHtml(unavailableSummary, "all");
  assert.ok(sectorHtml.includes("Chưa có dữ liệu"));

  const stratHtml = cs.renderStrategyCardsHtml(unavailableSummary);
  assert.ok(stratHtml.includes("Chưa có dữ liệu"));
  assert.ok(!stratHtml.includes("0 mã"));

  const macroHtml = cs.renderMacroRegimeHtml(unavailableSummary);
  assert.ok(macroHtml.includes("Chưa có dữ liệu"));
});

test("capability-sync: filterTechnicalTickers uses Producer rsi_zone verbatim (no BULLISH/WEAK split)", () => {
  const sample = {
    AAA: { rsi14: 30.0, rsi_zone: "OVERSOLD" },
    BBB: { rsi14: 55.0, rsi_zone: "NEUTRAL" },
    CCC: { rsi14: 70.0, rsi_zone: "OVERBOUGHT" },
    DDD: { rsi14: 45.0 },
  };
  assert.deepEqual(cs.filterTechnicalTickers(sample, { rsi: "OVERSOLD" }).map((r) => r.ticker), ["AAA"]);
  assert.deepEqual(cs.filterTechnicalTickers(sample, { rsi: "NEUTRAL" }).map((r) => r.ticker), ["BBB"]);
  assert.deepEqual(cs.filterTechnicalTickers(sample, { rsi: "OVERBOUGHT" }).map((r) => r.ticker), ["CCC"]);
  assert.deepEqual(cs.filterTechnicalTickers(sample, { rsi: "BULLISH" }), []);
  assert.deepEqual(cs.filterTechnicalTickers(sample, { rsi: "WEAK" }), []);

  const all = cs.filterTechnicalTickers(index.tickers, {});
  assert.ok(all.length > 500, "should index > 500 tickers");

  const breakouts = cs.filterTechnicalTickers(index.tickers, { strategy: "BREAKOUT" });
  assert.ok(breakouts.length > 0, "should find BREAKOUT strategy tickers");
  for (const row of breakouts) {
    assert.ok(row.strategies.includes("BREAKOUT"));
  }

  const oversold = cs.filterTechnicalTickers(index.tickers, { rsi: "OVERSOLD" });
  assert.ok(oversold.length > 0);
  for (const row of oversold) {
    assert.equal(row.rsi_zone, "OVERSOLD");
  }

  const neutral = cs.filterTechnicalTickers(index.tickers, { rsi: "NEUTRAL" });
  assert.ok(neutral.length > 0);
  for (const row of neutral) {
    assert.equal(row.rsi_zone, "NEUTRAL");
  }

  const aboveMa200 = cs.filterTechnicalTickers(index.tickers, { ma: "ABOVE_MA200" });
  for (const row of aboveMa200) {
    assert.equal(row.above_ma200, true);
  }
});

test("capability-sync: dashboard.html does not hardcode 24 nhóm ngành and heading uses group_count", () => {
  const dashHtml = fs.readFileSync(path.join(root, "dashboard.html"), "utf8");
  assert.ok(!dashHtml.includes("24 nhóm ngành"), "dashboard.html must not hardcode '24 nhóm ngành'");
  assert.equal(
    cs.sectorHeadingText({ sector_leadership: { status: "AVAILABLE", group_count: 19 } }),
    "Luân chuyển & Dẫn dắt 19 nhóm ngành"
  );
  assert.equal(
    cs.sectorHeadingText({ sector_leadership: { status: "UNAVAILABLE", group_count: null } }),
    "Luân chuyển & Dẫn dắt nhóm ngành"
  );
});

test("capability-sync: HTML renderers include provenance, Producer RSI zones, and static matrix labels", () => {
  const pulse = cs.renderTechnicalPulseHtml(summary);
  const sectors = cs.renderSectorRotationHtml(summary, "all");
  const strats = cs.renderStrategyCardsHtml(summary);
  const macro = cs.renderMacroRegimeHtml(summary);
  const matrix = cs.renderCapabilityMatrixHtml(summary);
  const dossier = cs.renderTickerTechnicalDossierHtml("HPG", index.tickers.HPG, summary, index);

  for (const html of [pulse, sectors, strats, macro, matrix, dossier]) {
    assert.ok(html.length > 100);
    assert.ok(!html.includes("undefined"), "must not contain literal undefined");
    assert.ok(!html.includes("NaN"), "must not contain literal NaN");
    assert.ok(html.includes('data-cs-provenance="true"'), "panel must render provenance bar");
    assert.ok(html.includes("Nguồn Producer:"), "panel must show source artifact identity");
    assert.ok(html.includes("Thời điểm tạo:"), "panel must show generated_at");
    assert.ok(html.includes("Phương pháp:"), "panel must show method");
    assert.ok(html.includes("Mức sử dụng:"), "panel must show usability");
  }

  assert.ok(pulse.includes("Quá mua (≥70)"));
  assert.ok(pulse.includes("Trung tính (30–70)"));
  assert.ok(pulse.includes("Quá bán (≤30)"));
  assert.ok(!pulse.includes("Tích cực (50–70)"));
  assert.ok(!pulse.includes("Trung tính / Yếu (30–50)"));

  assert.ok(matrix.includes("Mô tả tĩnh (không phải số liệu Producer)"));
  assert.ok(dossier.includes("HPG"));
  assert.ok(pulse.includes("MA20"));
  assert.ok(sectors.includes("Nhóm ngành"));
  assert.ok(strats.includes("Ngắn hạn"));
  assert.ok(macro.includes("Trạng thái tổng hợp"));

  // PUBLIC (default) hides provider technical price/indicator numbers and shows data-rights status note; LOCAL displays them
  const sampleRec = {
    close: 27.5, ret1d: 0.0185, mom20d: 0.062, vol20d: 0.21,
    ma20: 26.8, above_ma20: true, ma50: 25.9, above_ma50: true, ma100: 25.0, above_ma100: true, ma200: 24.1, above_ma200: true,
    ma_order: "BULLISH_STACK", rsi14: 61.4, rsi_zone: "NEUTRAL", rsi_dir: "RISING",
    macd: 0.451, macd_sig: 0.312, macd_hist: 0.139, macd_cross: "BULLISH_CROSS",
    rel_vol: 1.45, mkt_rel_mom: 0.72, sec_rel_mom: 0.68,
    bos_state: "BULLISH_BOS_DETECTED_BY_RULE", bos_dist_pct: 0.032, choch_state: "NO_CHOCH",
    base_status: "IN_BASE", breakout_v3: "NEAR_PIVOT", pivot: 28.2, confirm_val: 28.5, inval_val: 25.4,
    strategies: ["BREAKOUT"], setups: ["NEAR_RESISTANCE"],
  };
  const pubDossier = cs.renderTickerTechnicalDossierHtml("HPG", sampleRec, summary, index);
  assert.match(pubDossier, /data-publication-surface="PUBLIC"/);
  assert.match(pubDossier, new RegExp(cs.PUBLIC_STATUS_ONLY_NOTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.doesNotMatch(pubDossier, /27,50|61,4|28,50|25,40/);
  assert.match(pubDossier, /BOS Tăng/);
  assert.match(pubDossier, /Trung tính \(30–70\)/);
  const localDossier = cs.renderTickerTechnicalDossierHtml("HPG", sampleRec, summary, index, { publicationSurface: "LOCAL" });
  assert.match(localDossier, /data-publication-surface="LOCAL"/);
  assert.match(localDossier, /27,50/);
  assert.match(localDossier, /61,4/);
  assert.match(localDossier, /28,50/);
});

test("capability-sync: splits entity classes from real sectors into a translated second table with raw-code tooltips", () => {
  const synthetic = {
    as_of_session: "2026-09-10",
    contract_version: "dashboard_capability_sync_summary/v1",
    sector_leadership: {
      status: "AVAILABLE",
      group_count: 8,
      groups: [
        { sector_name: "bank", leadership_state: "LEADING", observed_count: 6, universe_member_count: 6, advancing: 4, declining: 2, advance_ratio: 0.6667, above_ma20_ratio: 0.5, positive_momentum_ratio: 0.5, median_momentum_20d: 0.025 },
        { sector_name: "Bất động sản", leadership_state: "LEADING", observed_count: 50, universe_member_count: 80, advancing: 30, declining: 12, advance_ratio: 0.6, above_ma20_ratio: 0.52, positive_momentum_ratio: 0.48, median_momentum_20d: 0.031 },
        { sector_name: "corporate", leadership_state: "MIXED", observed_count: 20, universe_member_count: 25, advancing: 10, declining: 8, advance_ratio: 0.5, above_ma20_ratio: 0.45, positive_momentum_ratio: 0.4, median_momentum_20d: -0.012 },
        { sector_name: "Xây dựng", leadership_state: "MIXED", observed_count: 40, universe_member_count: 60, advancing: 15, declining: 18, advance_ratio: 0.375, above_ma20_ratio: 0.3, positive_momentum_ratio: 0.25, median_momentum_20d: -0.02 },
        { sector_name: "Dầu khí", leadership_state: "WEAKENING", observed_count: 8, universe_member_count: 10, advancing: 1, declining: 7, advance_ratio: 0.125, above_ma20_ratio: 0.125, positive_momentum_ratio: 0.125, median_momentum_20d: -0.055 },
        { sector_name: "securities", leadership_state: "DATA_LIMITED", observed_count: 3, universe_member_count: 3, advancing: null, declining: null, advance_ratio: null, above_ma20_ratio: null, positive_momentum_ratio: null, median_momentum_20d: null },
        { sector_name: "insurance", leadership_state: "DATA_LIMITED", observed_count: 2, universe_member_count: 2, advancing: null, declining: null, advance_ratio: null, above_ma20_ratio: null, positive_momentum_ratio: null, median_momentum_20d: null },
        { sector_name: "finance_company", leadership_state: "DATA_LIMITED", observed_count: 1, universe_member_count: 1, advancing: null, declining: null, advance_ratio: null, above_ma20_ratio: null, positive_momentum_ratio: null, median_momentum_20d: null },
      ],
      provenance: {
        as_of_session: "2026-09-10",
        source_artifact_identity: "synthetic_sector_leadership:1234",
        generated_at: "2026-09-10T15:00:00+07:00",
        method: "current_market_sector_leadership_context/v1",
        usability: "SCOPED_RESEARCH_DESCRIPTIVE_SECTOR_BREADTH",
      },
    },
  };

  assert.equal(cs.sectorHeadingText(synthetic), "Luân chuyển & Dẫn dắt 3 nhóm ngành");

  const localHtml = cs.renderSectorRotationHtml(synthetic, "all", { publicationSurface: "LOCAL" });
  assert.match(localHtml, /trên 3 nhóm ngành/);
  assert.match(localHtml, /Tất cả \(3\)/);

  const sectorTableMatch = localHtml.match(/<table class="cs-table" data-cs-sector-table="true">[\s\S]*?<\/table>/);
  assert.ok(sectorTableMatch, "main sector table must render");
  const sectorTable = sectorTableMatch[0];
  assert.ok(sectorTable.includes("Bất động sản"));
  assert.ok(sectorTable.includes("Xây dựng"));
  assert.ok(sectorTable.includes("Dầu khí"));
  for (const rawCode of ["bank", "corporate", "securities", "insurance", "finance_company"]) {
    assert.ok(!sectorTable.includes(`>${rawCode}<`), `main sector table must not list raw entity class ${rawCode}`);
  }

  const entitySectionMatch = localHtml.match(/<div class="cs-entity-section[^>]*data-cs-entity-classes="true">[\s\S]*?<\/div>\s*<details/);
  assert.ok(entitySectionMatch, "second table for entity classes must render");
  const entitySection = entitySectionMatch[0];
  assert.ok(entitySection.includes("Theo loại hình doanh nghiệp đã thẩm định"));
  const expectedEntities = [
    ["bank", "Ngân hàng"],
    ["corporate", "Doanh nghiệp phi tài chính"],
    ["securities", "Công ty chứng khoán"],
    ["insurance", "Bảo hiểm"],
    ["finance_company", "Công ty tài chính"],
  ];
  for (const [code, viName] of expectedEntities) {
    assert.match(entitySection, new RegExp(`title="${code}"[^>]*>${viName}<`), `entity class ${code} must show Vietnamese name with raw code tooltip`);
  }

  // PUBLIC redacts momentum numbers in both tables
  const pubHtml = cs.renderSectorRotationHtml(synthetic, "all");
  assert.doesNotMatch(pubHtml, /\+3,10%|\+2,50%/);
  assert.match(pubHtml, /Chỉ hiện trạng thái/);
});

test("capability-sync: reuses value-format.js setup tag labels as single source without a second dictionary", () => {
  const src = fs.readFileSync(path.join(root, "assets/js/capability-sync.js"), "utf8");
  assert.ok(!src.includes("SETUP_LABELS_VI"), "capability-sync.js must not maintain a second setup-tag dictionary");

  const vf = require("../assets/js/value-format.js");
  const synthetic = {
    as_of_session: "2026-09-10",
    contract_version: "dashboard_capability_sync_summary/v1",
    technical_market_pulse: {
      status: "AVAILABLE",
      momentum_status: "AVAILABLE",
      structure_status: "AVAILABLE",
      setups_status: "AVAILABLE",
      eligible_count: 1000,
      momentum_record_count: 1500,
      ma_breadth: {
        ma20: { above: 335, total: 1000, status: "AVAILABLE" },
      },
      rsi_zones_status: "AVAILABLE",
      rsi_zones: { OVERBOUGHT: 10, NEUTRAL: 900, OVERSOLD: 90 },
      bos_state: { BULLISH_BOS_DETECTED_BY_RULE: 20, BEARISH_BOS_DETECTED_BY_RULE: 30 },
      macd_state: { POSITIVE: 200, NEGATIVE: 800 },
      boundary_readiness: { status: "AVAILABLE", confirmation_ready: 100, confirmation_conditional: 200, invalidation_ready: 150, invalidation_conditional: 50 },
      setup_tag_counts: {
        BREAKOUT_FAILURE: 4,
        PRICE_VOLUME_DISTRIBUTION_RISK: 120,
        PULLBACK_TO_SUPPORT_IN_UPTREND: 2,
        RANGE_COMPRESSION: 80,
        RANGE_EXPANSION: 95,
        RELATIVE_STRENGTH_LAGGARD: 100,
        SECTOR_LEADING: 45,
        SECTOR_WEAKENING: 9,
      },
      provenance: {
        as_of_session: "2026-09-10",
        source_artifact_identity: "tactical_momentum_context:abcdef1234567890",
        generated_at: "2026-09-10T15:00:00+07:00",
        method: "tactical_momentum_context/v1",
        usability: "NON_VOTING_DESCRIPTIVE_RESEARCH",
      },
    },
  };

  const pulseHtml = cs.renderTechnicalPulseHtml(synthetic);
  for (const tag of Object.keys(synthetic.technical_market_pulse.setup_tag_counts)) {
    const expectedLabel = vf.formatDomainState(tag, "setup_tag").label;
    assert.ok(pulseHtml.includes(`>${expectedLabel}<`), `expected Vietnamese label "${expectedLabel}" for ${tag}`);
    assert.ok(!pulseHtml.includes(tag.replace(/_/g, " ")), `raw English label must not appear for ${tag}`);
  }

  // Item 5: vi-VN decimal separator in displayed percentages (comma, not dot)
  assert.ok(pulseHtml.includes("335/1.000 (33,5%)"), "MA breadth percentage must use vi-VN decimal comma");
  assert.ok(!pulseHtml.includes("(33.5%)"), "English decimal point must not appear in displayed percentage");

  // Item 6: long provenance id sits inside a closed <details> "Nguồn & phương pháp"
  assert.match(pulseHtml, /<details class="cs-provenance-details" data-cs-provenance="true">\s*<summary class="cs-provenance-summary">Nguồn &amp; phương pháp<\/summary>/);
  assert.ok(!pulseHtml.includes("<details class=\"cs-provenance-details\" open"), "provenance details must be closed by default");
});

test("axis states the engine emits are labelled in Vietnamese", () => {
  const states = ["DETERIORATING_BREADTH", "BROAD_PARTICIPATION", "NO_LEADING_GROUP", "EASING", "STABLE", "TIGHTENING", "ACCELERATING", "RISING"];
  const html = cs.renderMacroRegimeHtml({ as_of_session: "2026-01-02", market_breadth_and_regime: {
    macro_regime: { status: "AVAILABLE", overall_state: "INSUFFICIENT_EVIDENCE",
      axes: states.map((state, i) => ({ axis: `AXIS_${i}`, state, authority: "CURRENT_SESSION_DESCRIPTIVE" })) },
  } });
  for (const state of states) assert.match(html, new RegExp(`title="${state}"`));
  assert.doesNotMatch(html, /Trạng thái chưa có bản dịch/);
});
