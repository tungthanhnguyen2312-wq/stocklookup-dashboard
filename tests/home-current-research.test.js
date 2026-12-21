const test = require("node:test");
const assert = require("node:assert/strict");
const home = require("../assets/js/dashboard-product-summary.js");

const payload = {
  contract_version: "market_close_current_research/v1",
  session_binding: "NOT_WRITTEN_INTO_SEALED_DAILY",
  posthoc_benchmark: {
    status: "POSTHOC_CURRENT_RESEARCH",
    session: "2026-11-06",
    close: 1725.36,
    change_points: -15.37,
    change_percent: -0.88,
    knowledge_available_at: "2026-11-07T09:49:56+07:00",
    authority: "DNSE_CURRENT_STATE_REPUBLISHED_INDEX_NOT_HOSE_ADMINISTRATOR",
    seal_time_knowledge: "NOT_CLAIMED",
  },
  source_closures: [{ source: "NSO_CPI_OCTOBER_2026", reason: "OCTOBER_2026_CPI_NOT_ON_ADMITTED_NSO_ENGLISH_ROUTE" }],
  compatibility: { reason: "BENCHMARK_KNOWLEDGE_TIME_IS_AFTER_THE_SEALED_SESSION" },
};

test("post-hoc market research renders byte-identically on the same session and preserves PUBLIC redaction", () => {
  const expectedPublic =
    '<p class="mb-1" data-posthoc-session="2026-11-06" data-knowledge-at="2026-11-07T09:49:56+07:00" data-publication-surface="PUBLIC">'
    + '<strong>VN-Index phiên 2026-11-06: đã ghi nhận sau niêm phong (chỉ hiện trạng thái).</strong></p>'
    + `<p class="cockpit-note" data-public-status-note="true">${home.PUBLIC_STATUS_ONLY_NOTE}.</p>`
    + '<p class="cockpit-note">Số liệu được đọc lúc 2026-11-07T09:49:56+07:00, sau Daily đã niêm phong, từ một nguồn tái công bố (không phải HOSE). Vì biết sau thời điểm chốt báo cáo phiên, con số này không được ghép với độ rộng thị trường ở trên để rút ra một kết luận chung.</p>'
    + '<p class="cockpit-note">Chưa có số liệu chính thức cho: chỉ số giá tiêu dùng (CPI) tháng 10/2026 của Cục Thống kê.</p>'
    + '<details class="ws-tech home-tech"><summary>Chi tiết kỹ thuật về nguồn</summary>'
    + '<p class="cockpit-note">Nguồn chỉ số: DNSE_CURRENT_STATE_REPUBLISHED_INDEX_NOT_HOSE_ADMINISTRATOR.</p>'
    + '<p class="cockpit-note">NSO_CPI_OCTOBER_2026: đóng vì OCTOBER_2026_CPI_NOT_ON_ADMITTED_NSO_ENGLISH_ROUTE</p>'
    + '<p class="cockpit-note">Lý do không ghép: BENCHMARK_KNOWLEDGE_TIME_IS_AFTER_THE_SEALED_SESSION.</p></details>';
  const expectedLocal =
    '<p class="mb-1" data-posthoc-session="2026-11-06" data-knowledge-at="2026-11-07T09:49:56+07:00" data-publication-surface="LOCAL">'
    + '<strong>VN-Index phiên 2026-11-06: 1.725,36 điểm (-15,37 điểm, -0,88%).</strong></p>'
    + '<p class="cockpit-note">Số liệu được đọc lúc 2026-11-07T09:49:56+07:00, sau Daily đã niêm phong, từ một nguồn tái công bố (không phải HOSE). Vì biết sau thời điểm chốt báo cáo phiên, con số này không được ghép với độ rộng thị trường ở trên để rút ra một kết luận chung.</p>'
    + '<p class="cockpit-note">Chưa có số liệu chính thức cho: chỉ số giá tiêu dùng (CPI) tháng 10/2026 của Cục Thống kê.</p>'
    + '<details class="ws-tech home-tech"><summary>Chi tiết kỹ thuật về nguồn</summary>'
    + '<p class="cockpit-note">Nguồn chỉ số: DNSE_CURRENT_STATE_REPUBLISHED_INDEX_NOT_HOSE_ADMINISTRATOR.</p>'
    + '<p class="cockpit-note">NSO_CPI_OCTOBER_2026: đóng vì OCTOBER_2026_CPI_NOT_ON_ADMITTED_NSO_ENGLISH_ROUTE</p>'
    + '<p class="cockpit-note">Lý do không ghép: BENCHMARK_KNOWLEDGE_TIME_IS_AFTER_THE_SEALED_SESSION.</p></details>';

  // Default / PUBLIC hides republished VN-Index numbers and shows status-only + note (ca05610)
  const htmlPublic = home.currentResearchHtml(payload, { market_session: "2026-11-06" });
  assert.equal(htmlPublic, expectedPublic);
  assert.equal(home.currentResearchHtml(payload, { market_session: "2026-11-06", publicationSurface: "PUBLIC" }), expectedPublic);
  assert.match(htmlPublic, /sau Daily đã niêm phong/);
  assert.doesNotMatch(htmlPublic, /1\.725,36/);
  assert.match(htmlPublic, /chỉ hiện trạng thái/);
  assert.match(htmlPublic, new RegExp(home.PUBLIC_STATUS_ONLY_NOTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(htmlPublic, /OCTOBER_2026_CPI_NOT_ON_ADMITTED_NSO_ENGLISH_ROUTE/);
  assert.match(htmlPublic, /BENCHMARK_KNOWLEDGE_TIME_IS_AFTER_THE_SEALED_SESSION/);
  assert.doesNotMatch(htmlPublic, /market_close_intelligence/);

  // LOCAL displays full post-hoc VN-Index numbers on the same session
  const htmlLocal = home.currentResearchHtml(payload, { market_session: "2026-11-06", publicationSurface: "LOCAL" });
  assert.equal(htmlLocal, expectedLocal);
  assert.match(htmlLocal, /sau Daily đã niêm phong/);
  assert.match(htmlLocal, /1\.725,36/);
  assert.match(htmlLocal, /OCTOBER_2026_CPI_NOT_ON_ADMITTED_NSO_ENGLISH_ROUTE/);
  assert.match(htmlLocal, /BENCHMARK_KNOWLEDGE_TIME_IS_AFTER_THE_SEALED_SESSION/);
  assert.doesNotMatch(htmlLocal, /market_close_intelligence/);
});

test("a different release session shows a short stale note with DD/MM/YYYY and no benchmark numbers", () => {
  for (const options of [
    { market_session: "2026-12-21" },
    { market_session: "2026-12-21", publicationSurface: "LOCAL" },
  ]) {
    const html = home.currentResearchHtml(payload, options);
    assert.match(html, /data-session-status="STALE_EXPLICIT"/);
    assert.match(html, /Dữ liệu nghiên cứu sau phiên hiện có thuộc phiên 06\/11\/2026, không phải phiên hiện tại — không hiển thị\./);
    assert.doesNotMatch(html, /1\.725,36|1725|15,37|0,88|VN-Index|09:49:56|<details/);
  }
});

test("a missing release session or missing benchmark session shows the stale note and no benchmark numbers", () => {
  // Missing release session (no options or no market_session)
  for (const options of [undefined, {}, { publicationSurface: "LOCAL" }, { market_session: "" }, { market_session: null }]) {
    const html = home.currentResearchHtml(payload, options);
    assert.match(html, /data-session-status="UNAVAILABLE"/);
    assert.match(html, /06\/11\/2026/);
    assert.match(html, /không hiển thị/);
    assert.doesNotMatch(html, /1\.725,36|1725|15,37|0,88|VN-Index|09:49:56|<details/);
  }

  // Missing posthoc_benchmark.session
  const missingBenchSession = {
    ...payload,
    posthoc_benchmark: { ...payload.posthoc_benchmark, session: "" },
  };
  const htmlMissingBench = home.currentResearchHtml(missingBenchSession, {
    market_session: "2026-12-21",
    publicationSurface: "LOCAL",
  });
  assert.match(htmlMissingBench, /data-session-status="UNAVAILABLE"/);
  assert.match(htmlMissingBench, /thiếu thông tin phiên/);
  assert.match(htmlMissingBench, /không hiển thị/);
  assert.doesNotMatch(htmlMissingBench, /\d/);
  assert.doesNotMatch(htmlMissingBench, /VN-Index|<details/);
});

test("a sealed binding or invalid guard is still rejected", () => {
  assert.equal(home.currentResearchHtml({ ...payload, session_binding: "SEALED_DAILY" }, { market_session: "2026-11-06" }), "");
  assert.equal(home.currentResearchHtml({ ...payload, contract_version: "other/v1" }, { market_session: "2026-11-06" }), "");
  const claimed = {
    ...payload,
    posthoc_benchmark: { ...payload.posthoc_benchmark, seal_time_knowledge: "CLAIMED" },
  };
  assert.match(
    home.currentResearchHtml(claimed, { market_session: "2026-11-06", publicationSurface: "LOCAL" }),
    /Chưa có quan sát sau niêm phong đủ điều kiện/
  );
});
