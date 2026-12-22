const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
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

test("home sectors replaces 'chưa có cơ sở xác định ngành dẫn dắt' with a pointer only when same-session leadership exists", () => {
  const summary = {
    as_of_session: "2026-09-10",
    sector: {
      available: true,
      labeled: 120,
      rows: [
        { label: "Bất động sản", count: 50 },
        { label: "Xây dựng", count: 40 },
      ],
    },
  };

  // Absent, unavailable, or different-session leadership keeps the old disclaimer
  for (const ctx of [
    null,
    undefined,
    { as_of_session: "2026-09-10", sector_leadership: { status: "UNAVAILABLE", groups: [] } },
    { as_of_session: "2026-09-09", sector_leadership: { status: "AVAILABLE", groups: [{ sector_name: "Bất động sản", leadership_state: "LEADING" }] } },
  ]) {
    const html = home.homeSectorsHtml(summary, ctx);
    assert.match(html, /chưa có cơ sở xác định ngành dẫn dắt/);
    assert.doesNotMatch(html, /#cs-sector-rot-heading/);
  }

  // Same-session leadership replaces the sentence with a pointer to the leadership table
  const sameSessionCtx = {
    as_of_session: "2026-09-10",
    sector_leadership: {
      status: "AVAILABLE",
      groups: [{ sector_name: "Bất động sản", leadership_state: "LEADING" }],
    },
  };
  const linkedHtml = home.homeSectorsHtml(summary, sameSessionCtx);
  assert.doesNotMatch(linkedHtml, /chưa có cơ sở xác định ngành dẫn dắt/);
  assert.match(linkedHtml, /href="#cs-sector-rot-heading"/);
  assert.match(linkedHtml, /Luân chuyển &amp; Dẫn dắt nhóm ngành/);
});

test("empty market-close and current-research blocks stay hidden and skip 404 fetches when undeclared; same-session data displays normally", async () => {
  assert.equal(home.shouldFetchCurrentResearch({ market_session: "2026-09-10", publication_surface: "LOCAL" }), false);
  assert.equal(home.shouldFetchCurrentResearch({ market_session: "2026-09-10", files: { "screen_snapshot.csv": {} } }), false);
  assert.equal(home.shouldFetchCurrentResearch({ market_session: "2026-09-10", files: { "data/market_close_current_research.json": { sha256: "abc" } } }), true);
  assert.equal(home.shouldFetchCurrentResearch({ market_session: "2026-09-10", market_close_current_research: { status: "CURRENT", source_session: "2026-09-10" } }), true);
  assert.equal(home.shouldFetchCurrentResearch({ market_session: "2026-09-10", market_close_current_research: { status: "CURRENT", source_session: "2026-09-09" } }), false);

  function loadHomeVm({ buildInfo, fetchMap }) {
    const requests = [];
    const sections = {};
    const nodes = {};
    const makeSection = (name) => {
      const sec = { hidden: true };
      sections[name] = sec;
      return sec;
    };
    const makeNode = (id, sectionName) => {
      const sec = sectionName ? makeSection(sectionName) : null;
      const el = {
        id,
        innerHTML: "",
        textContent: "",
        className: "",
        dataset: {},
        closest: (sel) => (sel === "section" ? sec : null),
        parentElement: sec,
      };
      nodes[id] = el;
      return el;
    };
    makeNode("current-product-summary");
    makeNode("dashboard-hero-banner");
    makeNode("home-market-close", "marketClose");
    makeNode("home-current-research", "currentResearch");
    makeNode("home-sectors", "sectors");
    makeNode("home-opportunities");
    makeNode("home-risks");
    makeNode("home-coverage");
    makeNode("market-last-updated");

    const listeners = {};
    const document = {
      readyState: "loading",
      body: { dataset: { page: "dashboard" } },
      getElementById: (id) => nodes[id] || null,
      addEventListener: (name, cb) => {
        (listeners[name] ||= []).push(cb);
      },
    };
    const ctx = vm.createContext({
      document,
      console,
      BUILD_INFO: buildInfo,
      async fetch(url) {
        requests.push(url);
        if (Object.prototype.hasOwnProperty.call(fetchMap, url)) {
          return { ok: true, json: async () => fetchMap[url] };
        }
        return { ok: false, status: 404 };
      },
    });
    ctx.window = ctx;
    const src = fs.readFileSync(path.join(__dirname, "../assets/js/dashboard-product-summary.js"), "utf8");
    vm.runInContext(src, ctx, { filename: "dashboard-product-summary.js" });
    return { ctx, requests, sections, nodes, listeners };
  }

  const baseSummary = {
    contract_version: "dashboard_home_summary/v1",
    as_of_session: "2026-09-10",
    denominator: 100,
    reference_ticker_count: 100,
    price_available_count: 90,
    price_unavailable_count: 10,
    tactical_available_count: 85,
    tactical_unavailable_count: 15,
    session_breadth: { available: true, priced: 90, price_available: 90, up: 45, down: 35, flat: 10, unpriced: 10 },
    research_stance: { available: true, counts: {} },
    research_action_posture: { available: true, coverage: 100, counts: { WAIT_FOR_CONFIRMATION: 100 } },
    tactical: { available: true, coverage: 85, counts: {} },
    liquidity: { proxy_available: true, proxy_count: 80, execution_exact_ready: 0, execution_exact_established: false },
    sector: { available: true, labeled: 90, rows: [{ label: "Bất động sản", count: 50 }] },
  };

  // Case A: Private build without market_close and without declared market_close_current_research
  const envPrivate = loadHomeVm({
    buildInfo: { schema_version: 1, build_id: "2026-09-10-local-abc", market_session: "2026-09-10", publication_surface: "LOCAL" },
    fetchMap: { "data/dashboard_home_summary.json": baseSummary },
  });
  envPrivate.listeners.DOMContentLoaded.forEach((cb) => cb());
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(envPrivate.requests.includes("data/market_close_current_research.json"), false, "must not fetch undeclared current research file");
  assert.equal(envPrivate.sections.marketClose.hidden, true, "empty market-close section must stay hidden");
  assert.equal(envPrivate.sections.currentResearch.hidden, true, "empty current-research section must stay hidden");

  // Trigger late capability-sync leadership event -> #home-sectors switches to pointer
  assert.match(envPrivate.nodes["home-sectors"].innerHTML, /chưa có cơ sở xác định ngành dẫn dắt/);
  envPrivate.ctx.VSDashboardOverview.syncHomeSectorsLeadership({
    as_of_session: "2026-09-10",
    sector_leadership: { status: "AVAILABLE", groups: [{ sector_name: "Bất động sản", leadership_state: "LEADING" }] },
  });
  assert.doesNotMatch(envPrivate.nodes["home-sectors"].innerHTML, /chưa có cơ sở xác định ngành dẫn dắt/);
  assert.match(envPrivate.nodes["home-sectors"].innerHTML, /#cs-sector-rot-heading/);

  // Case B: Build declaring market_close_current_research AND summary containing same-session market_close
  const matchedSummary = {
    ...baseSummary,
    market_close: {
      contract_version: "market_close_intelligence/v1",
      session: "2026-09-10",
      benchmark_index: { status: "AVAILABLE", close: 1300.5, change_points: 10.25, change_percent: 0.79, authority: "SYNTHETIC_REPUBLISHED" },
      breadth: { status: "AVAILABLE", denominator: 90, advancing: 45, declining: 35, unchanged: 10 },
      sectors: { status: "AVAILABLE", groups_with_more_decliners_than_advancers: 4, weakening: [] },
      liquidity_status: "UNAVAILABLE",
      foreign_flow_status: "UNAVAILABLE",
      macro_usable_axes: [],
    },
  };
  const matchedResearch = {
    ...payload,
    posthoc_benchmark: { ...payload.posthoc_benchmark, session: "2026-09-10" },
  };
  const envPresent = loadHomeVm({
    buildInfo: {
      schema_version: 1,
      build_id: "2026-09-10-local-def",
      market_session: "2026-09-10",
      publication_surface: "LOCAL",
      files: { "data/market_close_current_research.json": { sha256: "synthetic" } },
    },
    fetchMap: {
      "data/dashboard_home_summary.json": matchedSummary,
      "data/market_close_current_research.json": matchedResearch,
    },
  });
  envPresent.listeners.DOMContentLoaded.forEach((cb) => cb());
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(envPresent.requests.includes("data/market_close_current_research.json"), true, "declared current research file must be fetched");
  assert.equal(envPresent.sections.marketClose.hidden, false, "same-session market-close section must be visible");
  assert.match(envPresent.nodes["home-market-close"].innerHTML, /1\.300,5/);
  assert.equal(envPresent.sections.currentResearch.hidden, false, "same-session current-research section must be visible");
  assert.match(envPresent.nodes["home-current-research"].innerHTML, /1\.725,36/);
});
