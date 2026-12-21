"use strict";
// HNX→HOSE scheduled venue transfer (2026-12-28): display-only label for a transferred
// security whose session HOSE master does not list it yet. The exchange value, filters and
// counts keep using `exchange`; only the shown text changes.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const vf = require(path.join(__dirname, "..", "assets", "js", "value-format.js"));
const PENDING = "SCHEDULED_VENUE_TRANSFER_PENDING_DESTINATION_CONFIRMATION";

test("transferred security without a confirming HOSE master row shows the scheduled label", () => {
  const row = { ticker: "PVS", exchange: "HSX", live_universe_reason: PENDING };
  assert.equal(vf.displayRowExchange(row), "HOSE theo lịch · chưa có dữ liệu HOSE xác nhận mã");
  assert.equal(vf.normalizeExchange(row.exchange), "HSX"); // filters/counts are unchanged
});

test("transferred security confirmed by the session HOSE master shows plain HOSE", () => {
  assert.equal(vf.displayRowExchange({ ticker: "PVS", exchange: "HSX", live_universe_reason: "" }), "HOSE");
});

test("UPCoM, HNX and rows without the field are unchanged", () => {
  assert.equal(vf.displayRowExchange({ ticker: "BSR", exchange: "UPCOM", live_universe_reason: "" }), "UPCOM");
  assert.equal(vf.displayRowExchange({ ticker: "BSR", exchange: "UPCOM", live_universe_reason: PENDING }), "UPCOM");
  assert.equal(vf.displayRowExchange({ ticker: "PVS", exchange: "HNX" }), "HNX");
  assert.equal(vf.displayRowExchange({ ticker: "HPG", exchange: "HSX" }), "HOSE");
  assert.equal(vf.displayRowExchange(null), "");
});

// Desktop DataTable exchange cell (app.js formatCell): same label as cards/company panel,
// raw value untouched for filter/sort types.
test("desktop table exchange cell shows the pending label only for display", () => {
  const fs = require("node:fs");
  const vm = require("node:vm");
  const src = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8").replace(/\r\n/g, "\n"); // Windows checkouts use CRLF
  const escSrc = src.match(/const esc = \(s\) =>[\s\S]*?;\n/)[0];
  const fmtSrc = src.match(/function formatCell\(field, value, row\) \{[\s\S]*?\n\}\n/)[0];
  const ctx = vm.createContext({ displayExchange: vf.displayExchange, displayRowExchange: vf.displayRowExchange, num: Number });
  vm.runInContext(`${escSrc}\n${fmtSrc}\nthis.formatCell = formatCell;`, ctx);
  const pending = { ticker: "PVS", exchange: "HSX", live_universe_reason: PENDING };
  assert.equal(ctx.formatCell("exchange", "HSX", pending), "HOSE theo lịch · chưa có dữ liệu HOSE xác nhận mã");
  assert.equal(ctx.formatCell("exchange", "HSX", { ticker: "SHS", exchange: "HSX", live_universe_reason: "" }), "HOSE");
  assert.equal(ctx.formatCell("exchange", "UPCOM", { ticker: "BSR", exchange: "UPCOM", live_universe_reason: PENDING }), "UPCOM");
  assert.equal(ctx.formatCell("exchange", "HSX"), "HOSE"); // callers without a row keep the old text
  const renderSrc = src.match(/render: function \(value, type, row\) \{[\s\S]*?\n    \}/)[0];
  assert.match(renderSrc, /if \(type !== "display"\) return value;/); // filters/sort see the raw value
});

// Candlestick patterns table: the exchange cell uses the same display helper (HSX → HOSE and the
// scheduled venue-transfer label) while the filter keeps the raw exchange value.
test("candlestick pattern rows show the shared exchange label", () => {
  const cp = require(path.join(__dirname, "..", "assets", "js", "candlestick-patterns.js"));
  const saved = globalThis.displayRowExchange;
  globalThis.displayRowExchange = vf.displayRowExchange;
  try {
    const base = { ticker: "PVS", pattern_key: "hammer", pattern_name_vi: "Búa", pattern_name: "Hammer", direction: "bullish", industry: "Dầu khí" };
    assert.match(cp.rowHtml({ ...base, exchange: "HSX" }), /<td class="optional-md">HOSE<br>/);
    assert.match(cp.rowHtml({ ...base, exchange: "HSX", live_universe_reason: PENDING }), /HOSE theo lịch · chưa có dữ liệu HOSE xác nhận mã<br>/);
    assert.match(cp.rowHtml({ ...base, exchange: "HNX" }), /<td class="optional-md">HNX<br>/);
  } finally {
    if (saved === undefined) delete globalThis.displayRowExchange; else globalThis.displayRowExchange = saved;
  }
});
