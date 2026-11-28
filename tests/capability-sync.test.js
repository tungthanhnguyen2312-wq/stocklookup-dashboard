const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const cs = require("../assets/js/capability-sync.js");

const summary = JSON.parse(fs.readFileSync(path.join(root, "data/capability_sync_summary.json"), "utf8"));
const index = JSON.parse(fs.readFileSync(path.join(root, "data/technical_structure_index.json"), "utf8"));

test("capability-sync: real 2026-11-27 summary and index load and verify session coherence", () => {
  assert.equal(summary.contract_version, "dashboard_capability_sync_summary/v1");
  assert.equal(index.contract_version, "dashboard_technical_structure_index/v1");
  assert.equal(cs.isSessionCoherent(summary, { market_session: summary.as_of_session }), true);
  assert.equal(cs.isSessionCoherent(summary, { market_session: "2026-01-01" }), false);
});

test("capability-sync: missing values format as em-dash, never zero", () => {
  assert.equal(cs.fmtNum(null, 2), "—");
  assert.equal(cs.fmtNum(undefined, 2), "—");
  assert.equal(cs.fmtPct(null, 2), "—");
  assert.equal(cs.fmtSharePct(undefined), "—");
});

test("capability-sync: filterTechnicalTickers filters by strategy, setup, RSI, MA, BOS", () => {
  const all = cs.filterTechnicalTickers(index.tickers, {});
  assert.ok(all.length > 500, "should index > 500 tickers");

  const breakouts = cs.filterTechnicalTickers(index.tickers, { strategy: "BREAKOUT" });
  assert.ok(breakouts.length > 0, "should find BREAKOUT strategy tickers");
  for (const row of breakouts) {
    assert.ok(row.strategies.includes("BREAKOUT"));
  }

  const oversold = cs.filterTechnicalTickers(index.tickers, { rsi: "OVERSOLD" });
  for (const row of oversold) {
    assert.ok(row.rsi14 < 30);
  }

  const aboveMa200 = cs.filterTechnicalTickers(index.tickers, { ma: "ABOVE_MA200" });
  for (const row of aboveMa200) {
    assert.equal(row.above_ma200, true);
  }
});

test("capability-sync: HTML renderers produce Vietnamese output without undefined/NaN", () => {
  const pulse = cs.renderTechnicalPulseHtml(summary);
  const sectors = cs.renderSectorRotationHtml(summary, "all");
  const strats = cs.renderStrategyCardsHtml(summary);
  const macro = cs.renderMacroRegimeHtml(summary);
  const matrix = cs.renderCapabilityMatrixHtml(summary);
  const dossier = cs.renderTickerTechnicalDossierHtml("HPG", index.tickers.HPG, summary);

  for (const html of [pulse, sectors, strats, macro, matrix, dossier]) {
    assert.ok(html.length > 100);
    assert.ok(!html.includes("undefined"), "must not contain literal undefined");
    assert.ok(!html.includes("NaN"), "must not contain literal NaN");
  }
  assert.ok(dossier.includes("HPG"));
  assert.ok(pulse.includes("MA20"));
  assert.ok(sectors.includes("Nhóm ngành"));
  assert.ok(strats.includes("Ngắn hạn"));
  assert.ok(macro.includes("Trạng thái tổng hợp"));
});
