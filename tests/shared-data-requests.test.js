"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");

const SESSION_A = "2026-12-20";
const SESSION_B = "2026-12-21";

function readJs(name) {
  return fs.readFileSync(path.join(root, "assets", "js", name), "utf8");
}

function flush(rounds = 8) {
  let p = Promise.resolve();
  for (let i = 0; i < rounds; i += 1) {
    p = p.then(() => new Promise((resolve) => setImmediate(resolve)));
  }
  return p;
}

function makeFakeElement(id = "", tagName = "DIV") {
  const listeners = new Map();
  const attrs = new Map();
  const classes = new Set();
  const children = [];
  const el = {
    id,
    tagName,
    value: "",
    open: false,
    hidden: false,
    innerHTML: "",
    textContent: "",
    style: {},
    dataset: {},
    children,
    isConnected: true,
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      toggle: (name, force) => {
        const next = force === undefined ? !classes.has(name) : Boolean(force);
        if (next) classes.add(name); else classes.delete(name);
        return next;
      },
      contains: (name) => classes.has(name),
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const event = evt || { type: "" };
      event.target = event.target || el;
      const list = listeners.get(event.type) || [];
      list.slice().forEach((fn) => fn(event));
      return true;
    },
    setAttribute(name, value) {
      attrs.set(name, String(value));
      if (name === "hidden") el.hidden = value !== false && value !== null;
    },
    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
    },
    removeAttribute(name) {
      attrs.delete(name);
      if (name === "hidden") el.hidden = false;
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
    replaceChildren(...items) {
      children.length = 0;
      items.forEach((i) => children.push(i));
    },
    insertAdjacentElement(_pos, node) {
      children.push(node);
      return node;
    },
    closest() {
      return null;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    focus() {},
    click() {
      el.dispatchEvent({ type: "click", preventDefault() {} });
    },
    remove() {
      el.isConnected = false;
    },
    scrollIntoView() {},
  };
  return el;
}

function makeSyntheticIndex(session = SESSION_A) {
  return {
    schema_version: "1.0.0",
    contract_version: "workspace_index/v1",
    as_of_session: session,
    source_artifact_identity: `syn-id-${session}`,
    coverage: { entry_state_distribution: {}, stale_axis_present_count: 0 },
    cards: {
      SYN1: {
        ticker: "SYN1",
        as_of_session: session,
        sector: "SYNTHETIC_SECTOR",
        detail_shard: "S",
        entry_state: "WATCH",
        research_stance: "NEUTRAL",
        research_action_posture: "MONITOR",
      },
      SYN2: {
        ticker: "SYN2",
        as_of_session: session,
        sector: "SYNTHETIC_SECTOR",
        detail_shard: "S",
        entry_state: "WATCH",
        research_stance: "NEUTRAL",
        research_action_posture: "MONITOR",
      },
    },
  };
}

function makeSyntheticLocalIndex(session = SESSION_A) {
  return {
    contract_version: "private_local_valuation_index/v1",
    publication_surface: "LOCAL",
    session,
    status: "AVAILABLE",
    rows: [
      {
        ticker: "SYN1",
        company_name: "Synthetic One Corp",
        industry: "Synthetic Industry",
        pe_ttm: { method: "P/E_TTM", value: 10.5, screen_eligible: true, tier: "T1", provider: "VCI" },
      },
    ],
  };
}

function makeSyntheticCockpit(session = SESSION_A) {
  return {
    schema_version: "current_decision_cockpit_projection/v2",
    session,
    watchlist: { tickers: ["SYN1"] },
    owner_focus: { tickers: ["SYN1"] },
    market_overview: {},
    data_gaps: [],
    verify_next: [],
    lineage: {},
  };
}

function makeSyntheticSummary(session = SESSION_A) {
  return {
    contract_version: "dashboard_capability_sync_summary/v1",
    as_of_session: session,
    strategy_summary: { strategies: [] },
    technical_market_pulse: { status: "AVAILABLE", setup_tag_counts: {} },
  };
}

function makeSyntheticTechIndex(session = SESSION_A) {
  return {
    contract_version: "dashboard_technical_structure_index/v1",
    as_of_session: session,
    tickers: {
      SYN1: { close: 15.2, ret1d: 0.5, rsi14: 55, strategies: [] },
      SYN2: { close: 22.0, ret1d: -0.2, rsi14: 48, strategies: [] },
    },
  };
}

function makeSyntheticVcSummary(session = SESSION_A) {
  return {
    contract_version: "dashboard_valuation_coverage_summary/v1",
    as_of_session: session,
    publication_surface: "PUBLIC",
    total_universe: 2,
    methods: {},
  };
}

function loadVmModules(files, contextExtras) {
  const ctx = vm.createContext(Object.assign({
    URL,
    URLSearchParams,
    console: { warn() {}, error() {}, log() {}, debug() {} },
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (cb) => cb(),
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init && init.detail;
      }
    },
  }, contextExtras));
  ctx.window = ctx;
  ctx.globalThis = ctx;
  for (const name of files) {
    vm.runInContext(readJs(name), ctx, { filename: name });
  }
  return ctx;
}

test("shared loader deduplicates concurrent requests, uses no-cache, and deep-freezes result", async () => {
  const calls = [];
  let resolveFetch;
  const ctx = loadVmModules(["value-format.js"], {
    BUILD_INFO: { market_session: SESSION_A, publication_surface: "LOCAL" },
    fetch(url, init) {
      calls.push({ url, cache: init && init.cache });
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    },
  });

  const p1 = ctx.VSValueFormat.loadSharedJson("data/synthetic.json");
  const p2 = ctx.VSValueFormat.loadSharedJson("data/synthetic.json");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "data/synthetic.json");
  assert.equal(calls[0].cache, "no-cache");

  resolveFetch({
    ok: true,
    status: 200,
    json: async () => ({ nested: { value: 42 }, list: [1, 2] }),
  });

  const [a, b] = await Promise.all([p1, p2]);
  assert.equal(a, b, "concurrent callers must share one parsed object");
  assert.throws(() => { a.nested.value = 999; }, TypeError);
  assert.throws(() => { a.list.push(3); }, TypeError);
  assert.equal(b.nested.value, 42);
  assert.deepEqual(b.list, [1, 2]);
});

test("shared loader never caches failed HTTP, network, or JSON parse errors", async () => {
  const calls = [];
  let step = 0;
  const ctx = loadVmModules(["value-format.js"], {
    BUILD_INFO: { market_session: SESSION_A, publication_surface: "LOCAL" },
    async fetch(url, init) {
      calls.push({ url, cache: init && init.cache });
      step += 1;
      if (step === 1) return { ok: false, status: 500, json: async () => ({}) };
      if (step === 2) throw new Error("network down");
      if (step === 3) return { ok: true, status: 200, json: async () => { throw new SyntaxError("bad json"); } };
      return { ok: true, status: 200, json: async () => ({ ok: true, attempt: step }) };
    },
  });

  await assert.rejects(ctx.VSValueFormat.loadSharedJson("data/retry.json"), /HTTP_500/);
  await assert.rejects(ctx.VSValueFormat.loadSharedJson("data/retry.json"), /network down/);
  await assert.rejects(ctx.VSValueFormat.loadSharedJson("data/retry.json"), /bad json/);

  const good1 = await ctx.VSValueFormat.loadSharedJson("data/retry.json");
  const good2 = await ctx.VSValueFormat.loadSharedJson("data/retry.json");
  assert.equal(calls.length, 4);
  assert.equal(good1.attempt, 4);
  assert.equal(good2, good1);
});

test("shared loader isolates cache entries when release session changes", async () => {
  let fetches = 0;
  let resolveOld;
  const ctx = loadVmModules(["value-format.js"], {
    BUILD_INFO: { market_session: SESSION_A, publication_surface: "LOCAL" },
    fetch() {
      fetches += 1;
      const n = fetches;
      if (n === 1) {
        return new Promise((resolve) => { resolveOld = resolve; });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ session: SESSION_B, fetchNumber: n }),
      });
    },
  });

  const oldPromise = ctx.VSValueFormat.loadSharedJson("data/sessioned.json");
  assert.equal(fetches, 1);

  ctx.BUILD_INFO = { market_session: SESSION_B, publication_surface: "LOCAL" };
  const newPromise = ctx.VSValueFormat.loadSharedJson("data/sessioned.json");
  assert.equal(fetches, 2);

  resolveOld({ ok: true, status: 200, json: async () => ({ session: SESSION_A, fetchNumber: 1 }) });

  const [oldDoc, newDoc] = await Promise.all([oldPromise, newPromise]);
  assert.equal(oldDoc.session, SESSION_A);
  assert.equal(newDoc.session, SESSION_B);

  // Subsequent read under SESSION_B reuses SESSION_B entry, never SESSION_A.
  const again = await ctx.VSValueFormat.loadSharedJson("data/sessioned.json");
  assert.equal(fetches, 2);
  assert.equal(again.session, SESSION_B);
});

test("local_valuation_index shares one request, retries after failure, and refuses wrong session", async () => {
  const calls = [];
  let shouldFail = true;
  let sessionToReturn = SESSION_A;
  const ctx = loadVmModules(["value-format.js", "session-coherence.js", "valuation-coverage.js"], {
    BUILD_INFO: { market_session: SESSION_A, publication_surface: "LOCAL" },
    async fetch(url, init) {
      calls.push({ url, cache: init && init.cache });
      if (shouldFail) {
        shouldFail = false;
        return { ok: false, status: 503, json: async () => ({}) };
      }
      return { ok: true, status: 200, json: async () => makeSyntheticLocalIndex(sessionToReturn) };
    },
  });

  const failed = await ctx.VSValuationCoverage.loadLocalIndex(SESSION_A);
  assert.equal(failed.ok, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cache, "no-cache");

  // Retry succeeds and concurrent callers share 1 additional request (2 total).
  const [r1, r2] = await Promise.all([
    ctx.VSValuationCoverage.loadLocalIndex(SESSION_A),
    ctx.VSValuationCoverage.loadLocalIndex(SESSION_A),
  ]);
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(calls.length, 2);

  // Mismatched session request is still refused.
  const mismatch = await ctx.VSValuationCoverage.loadLocalIndex(SESSION_B);
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.reason, "LOCAL_VALUATION_INDEX_SESSION_MISMATCH");

  // Changing BUILD_INFO.market_session triggers a fresh fetch instead of serving SESSION_A data.
  sessionToReturn = SESSION_B;
  ctx.BUILD_INFO = { market_session: SESSION_B, publication_surface: "LOCAL" };
  const fresh = await ctx.VSValuationCoverage.loadLocalIndex(SESSION_B);
  assert.equal(fresh.ok, true);
  assert.equal(fresh.session, SESSION_B);
  assert.equal(calls.length, 3);
});

test("workspace_read_model shares index via shared loader, uses no-cache, and freezes cached cards", async () => {
  const calls = [];
  const shard = {
    contract_version: "workspace_detail_shard/v1",
    as_of_session: SESSION_A,
    source_artifact_identity: `syn-id-${SESSION_A}`,
    tickers: { SYN1: { ticker: "SYN1", as_of_session: SESSION_A, nested: { note: "ok" } } },
  };
  const ctx = loadVmModules(["value-format.js", "workspace-read-model.js"], {
    Response,
    BUILD_INFO: { market_session: SESSION_A, publication_surface: "LOCAL" },
    async fetch(url, init) {
      calls.push({ url, cache: init && init.cache });
      if (url === "data/workspace_index.json") {
        return { ok: true, status: 200, json: async () => makeSyntheticIndex(SESSION_A) };
      }
      if (url === "data/workspace_detail/S.json") {
        return new Response(JSON.stringify(shard), { headers: { "Content-Type": "application/json" } });
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
  });

  const [i1, i2] = await Promise.all([
    ctx.VSValueFormat.loadSharedJson("data/workspace_index.json"),
    ctx.VSWorkspaceReadModel.loadIndex(),
  ]);
  assert.equal(i1, i2);
  assert.equal(calls.filter((c) => c.url === "data/workspace_index.json").length, 1);

  const detail = await ctx.VSWorkspaceReadModel.getTickerDetail("SYN1", i1);
  assert.equal(detail.status, "ok");
  assert.throws(() => { detail.card.nested.note = "tampered"; }, TypeError);
  assert.equal(calls.filter((c) => c.url === "data/workspace_detail/S.json").length, 1);
  assert.ok(calls.every((c) => c.cache === "no-cache"));
});

function createWorkspaceHarness({ view = "", surface = "LOCAL", ticker = "", cockpitSession = SESSION_A, techSession = SESSION_A } = {}) {
  const calls = [];
  const elements = new Map();
  const docListeners = new Map();
  const getEl = (id) => {
    if (id === "cockpit" || id === "vc-market-coverage") return null;
    if (!elements.has(id)) {
      const el = makeFakeElement(id);
      if (id.startsWith("ws-view-")) {
        const panelView = id.slice("ws-view-".length);
        const eff = view === "analysis" ? "explore" : (view || "opportunities");
        el.hidden = panelView !== eff;
      }
      if (id === "section-data-methodology") el.open = false;
      elements.set(id, el);
    }
    return elements.get(id);
  };
  // Seed key view containers and topbar spacer so deferred loaders detect them.
  ["ws-view-opportunities", "ws-view-explore", "ws-view-technical", "ws-view-dossier", "ws-view-compare", "ws-view-watchlist", "ws-valuation-coverage", "section-data-methodology", "ws-tab-explore", "ws-tab-technical", "ws-tab-opportunities"].forEach(getEl);
  const spacer = makeFakeElement("topbar-spacer");
  const topbar = makeFakeElement("topbar");
  topbar.querySelector = (sel) => (sel === ".vs-topbar-spacer" ? spacer : null);

  const document = {
    readyState: "complete",
    activeElement: null,
    body: Object.assign(makeFakeElement("body"), {
      dataset: { page: "investment-workspace" },
      getAttribute: (name) => (name === "data-page" ? "investment-workspace" : null),
    }),
    getElementById: getEl,
    createElement: (tag) => makeFakeElement("", tag),
    querySelector: (sel) => (sel === ".vs-topbar" ? topbar : null),
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const list = docListeners.get(evt.type) || [];
      list.slice().forEach((fn) => fn(evt));
    },
  };

  const qs = new URLSearchParams();
  if (view) qs.set("view", view);
  if (ticker) qs.set("ticker", ticker);
  const search = qs.toString() ? `?${qs.toString()}` : "";
  const location = new URL(`https://example.invalid/investment-workspace.html${search}`);

  const ctx = loadVmModules([
    "value-format.js",
    "product-scope-format.js",
    "session-coherence.js",
    "shell.js",
    "decision-cockpit.js",
    "workspace-read-model.js",
    "workspace-card-presentation.js",
    "valuation-coverage.js",
    "q3-research.js",
    "investment-workspace.js",
    "capability-sync.js",
  ], {
    document,
    location,
    Response,
    history: { state: null, replaceState() {} },
    addEventListener() {},
    BUILD_INFO: {
      market_session: SESSION_A,
      publication_surface: surface,
      files: {},
    },
    async fetch(url, init) {
      const u = String(url);
      calls.push({ url: u, cache: init && init.cache });
      if (u === "data/workspace_index.json") {
        return { ok: true, status: 200, json: async () => makeSyntheticIndex(SESSION_A) };
      }
      if (u === "data/workspace_detail/S.json") {
        return new Response(JSON.stringify({
          contract_version: "workspace_detail_shard/v1",
          as_of_session: SESSION_A,
          source_artifact_identity: `syn-id-${SESSION_A}`,
          tickers: { SYN1: { ticker: "SYN1", as_of_session: SESSION_A, valuation: { method_diagnostics: { "P/E_TTM": { status: "RESEARCH_USABLE" } } } } },
        }), { headers: { "Content-Type": "application/json" } });
      }
      if (u === "data/current_decision_cockpit.json") {
        return { ok: true, status: 200, json: async () => makeSyntheticCockpit(cockpitSession) };
      }
      if (u === "data/local_valuation_index.json") {
        return { ok: true, status: 200, json: async () => makeSyntheticLocalIndex(SESSION_A) };
      }
      if (u === "data/capability_sync_summary.json") {
        return { ok: true, status: 200, json: async () => makeSyntheticSummary(SESSION_A) };
      }
      if (u === "data/technical_structure_index.json") {
        return { ok: true, status: 200, json: async () => makeSyntheticTechIndex(techSession) };
      }
      if (u === "data/valuation_coverage_summary.json") {
        return { ok: true, status: 200, json: async () => makeSyntheticVcSummary(SESSION_A) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    },
  });

  const count = (url) => calls.filter((c) => c.url === url).length;
  return { ctx, calls, count, getEl };
}

test("per-view request counts: dossier defers cockpit, coverage summary, and technical index; shares local index once", async () => {
  const h = createWorkspaceHarness({ view: "dossier", surface: "LOCAL", ticker: "SYN1" });
  await flush(12);

  assert.equal(h.count("data/workspace_index.json"), 1);
  assert.equal(h.count("data/local_valuation_index.json"), 1, "local_valuation_index must be requested only once");
  assert.equal(h.count("data/capability_sync_summary.json"), 1);
  assert.equal(h.count("data/current_decision_cockpit.json"), 0, "dossier must defer cockpit JSON until opened");
  assert.equal(h.count("data/valuation_coverage_summary.json"), 0, "dossier must defer explore coverage summary");
  assert.equal(h.count("data/technical_structure_index.json"), 0, "dossier must defer technical structure index");
  assert.ok(h.calls.every((c) => c.cache === "no-cache"), "all data fetches must use cache: no-cache");

  // Opening #section-data-methodology loads cockpit once.
  const methodology = h.getEl("section-data-methodology");
  methodology.open = true;
  methodology.dispatchEvent({ type: "toggle" });
  await flush(8);
  assert.equal(h.count("data/current_decision_cockpit.json"), 1);

  // Opening explore tab loads valuation_coverage_summary once.
  h.getEl("ws-view-explore").hidden = false;
  h.getEl("ws-tab-explore").click();
  await new Promise((resolve) => setTimeout(resolve, 10));
  await flush(6);
  assert.equal(h.count("data/valuation_coverage_summary.json"), 1);

  // Opening technical tab loads technical_structure_index once.
  h.getEl("ws-view-technical").hidden = false;
  h.getEl("ws-tab-technical").click();
  await new Promise((resolve) => setTimeout(resolve, 10));
  await flush(6);
  assert.equal(h.count("data/technical_structure_index.json"), 1);
});

test("per-view request counts: opportunities, watchlist, explore, technical, compare behave accurately", async () => {
  const oppPublic = createWorkspaceHarness({ view: "", surface: "PUBLIC" });
  await flush(10);
  assert.equal(oppPublic.count("data/workspace_index.json"), 1);
  assert.equal(oppPublic.count("data/current_decision_cockpit.json"), 1);
  assert.equal(oppPublic.count("data/local_valuation_index.json"), 0);
  assert.equal(oppPublic.count("data/valuation_coverage_summary.json"), 0);
  assert.equal(oppPublic.count("data/technical_structure_index.json"), 0);

  const oppLocal = createWorkspaceHarness({ view: "", surface: "LOCAL" });
  await flush(10);
  assert.equal(oppLocal.count("data/current_decision_cockpit.json"), 1);
  assert.equal(oppLocal.count("data/technical_structure_index.json"), 1, "LOCAL opportunities needs technical index for fillLocalCloses");
  assert.equal(oppLocal.count("data/valuation_coverage_summary.json"), 0);

  const watch = createWorkspaceHarness({ view: "watchlist", surface: "LOCAL" });
  await flush(10);
  assert.equal(watch.count("data/current_decision_cockpit.json"), 1);
  assert.equal(watch.count("data/valuation_coverage_summary.json"), 0);
  assert.equal(watch.count("data/technical_structure_index.json"), 0);

  const explore = createWorkspaceHarness({ view: "explore", surface: "LOCAL" });
  await flush(10);
  assert.equal(explore.count("data/local_valuation_index.json"), 1);
  assert.equal(explore.count("data/valuation_coverage_summary.json"), 1);
  assert.equal(explore.count("data/current_decision_cockpit.json"), 0);
  assert.equal(explore.count("data/technical_structure_index.json"), 0);

  const tech = createWorkspaceHarness({ view: "technical", surface: "LOCAL" });
  await flush(10);
  assert.equal(tech.count("data/technical_structure_index.json"), 1);
  assert.equal(tech.count("data/current_decision_cockpit.json"), 0);
  assert.equal(tech.count("data/valuation_coverage_summary.json"), 0);

  const compare = createWorkspaceHarness({ view: "compare", surface: "LOCAL" });
  await flush(10);
  assert.equal(compare.count("data/current_decision_cockpit.json"), 0);
  assert.equal(compare.count("data/valuation_coverage_summary.json"), 0);
  assert.equal(compare.count("data/technical_structure_index.json"), 0);
});

test("deferred cockpit load still refuses a mismatched session and clears all 7 containers", async () => {
  const h = createWorkspaceHarness({ view: "dossier", surface: "LOCAL", ticker: "SYN1", cockpitSession: SESSION_B });
  await flush(10);
  assert.equal(h.count("data/current_decision_cockpit.json"), 0);

  const methodology = h.getEl("section-data-methodology");
  methodology.open = true;
  methodology.dispatchEvent({ type: "toggle" });
  await flush(10);

  assert.equal(h.count("data/current_decision_cockpit.json"), 1);
  for (const id of [
    "cockpit-market-overview",
    "cockpit-market-warnings",
    "cockpit-watchlist",
    "cockpit-portfolio-risk",
    "cockpit-gaps",
    "cockpit-verify-next",
    "cockpit-lineage-content",
  ]) {
    assert.match(h.getEl(id).innerHTML, /chưa đồng bộ với phiên hiện tại/i, `${id} must clear on session mismatch`);
  }
  assert.equal(h.getEl("section-brief-market-context").hidden, true);
  assert.equal(h.getEl("cockpit-watch-count").textContent, "—");
});
