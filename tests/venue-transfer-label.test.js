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
