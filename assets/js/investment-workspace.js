(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.VSInvestmentWorkspace = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  // DASHBOARD_PAYLOAD_COMPACTION_AND_INVESTOR_FIRST_IA_V1: DATA_URL now points at the compact
  // workspace_index/v1 document (list/filter/search fields for every ticker); a selected
  // ticker's full detail is fetched lazily, one shard at a time, via workspace-read-model.js.
  // WORKSPACE.cards therefore holds "thin cards" everywhere in this module EXCEPT inside an
  // already-resolved detail render (decisionCardHtml is always called with a full shard card).
  const DATA_URL = "data/workspace_index.json";
  const SCHEMA_VERSION = "1.0.0";
  const CONTRACT_VERSION = "workspace_index/v1";
  const PORTFOLIO_STORAGE_KEY = "stocklookup.portfolio-research.v1";
  const RELATIVE_VALUATION_LABELS = ["ATTRACTIVE_RELATIVE_RESEARCH", "EXPENSIVE_RELATIVE_RESEARCH"];

  function getProductScopeFormat() {
    if (typeof window !== "undefined" && window.VSProductScopeFormat) return window.VSProductScopeFormat;
    if (typeof require === "function") {
      try { return require("./product-scope-format.js"); } catch (err) { return null; }
    }
    return null;
  }

  function getWorkspaceReadModel() {
    if (typeof window !== "undefined" && window.VSWorkspaceReadModel) return window.VSWorkspaceReadModel;
    if (typeof require === "function") {
      try { return require("./workspace-read-model.js"); } catch (err) { return null; }
    }
    return null;
  }

  function getInvestigationWorkbench() {
    if (typeof window !== "undefined" && window.VSInvestigationWorkbench) return window.VSInvestigationWorkbench;
    if (typeof require === "function") {
      try { return require("./investigation-workbench.js"); } catch (err) { return null; }
    }
    return null;
  }

  function getCaseDeskReview() {
    if (typeof window !== "undefined" && window.VSCaseDeskReview) return window.VSCaseDeskReview;
    return null;
  }

  function getWorkspaceCardPresentation() {
    if (typeof window !== "undefined" && window.VSWorkspaceCardPresentation) return window.VSWorkspaceCardPresentation;
    if (typeof require === "function") {
      try { return require("./workspace-card-presentation.js"); } catch (err) { return null; }
    }
    return null;
  }

  function getValuationCoverage() {
    if (typeof window !== "undefined" && window.VSValuationCoverage) return window.VSValuationCoverage;
    if (typeof require === "function") {
      try { return require("./valuation-coverage.js"); } catch (err) { return null; }
    }
    return null;
  }

  function getSessionCoherence() {
    if (typeof window !== "undefined" && window.VSSessionCoherence) return window.VSSessionCoherence;
    if (typeof require === "function") {
      try { return require("./session-coherence.js"); } catch (err) { return null; }
    }
    return null;
  }

  const PUBLIC_STATUS_ONLY_NOTE = "Số liệu chi tiết chỉ hiển thị trong bản nghiên cứu riêng (giới hạn quyền dữ liệu nguồn)";

  function resolvePublicationSurface(explicitOrBuildInfo) {
    const sc = getSessionCoherence();
    if (sc && typeof sc.resolvePublicationSurface === "function") {
      return sc.resolvePublicationSurface(explicitOrBuildInfo);
    }
    const pick = (candidate) => {
      if (typeof candidate === "string") {
        const upper = candidate.trim().toUpperCase();
        if (upper === "LOCAL" || upper === "PUBLIC") return upper;
        return null;
      }
      if (candidate && typeof candidate === "object") {
        const nested = candidate.publicationSurface ?? candidate.publication_surface ?? candidate.surface;
        const found = pick(nested);
        if (found) return found;
        if (candidate.buildInfo && typeof candidate.buildInfo === "object") return pick(candidate.buildInfo);
      }
      return null;
    };
    const direct = pick(explicitOrBuildInfo);
    if (direct) return direct;
    const scope = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null);
    const fromGlobal = scope ? pick(scope.BUILD_INFO || scope.STOCK_LOOKUP_BUILD_INFO) : null;
    return fromGlobal || "PUBLIC";
  }

  function isLocalSurface(options) {
    return resolvePublicationSurface(options) === "LOCAL";
  }

  const PUBLIC_REDACTED_NUMERIC_KEYS = new Set([
    "value", "trigger_level", "invalidation_level", "current_price", "price", "close",
    "change_points", "change_percent", "change_pct", "current_session_volume", "volume",
    "peer_median", "percentile", "premium_or_discount_to_peer_median",
    "momentum_percentile_descriptive", "peer_median_momentum_20d", "ratio", "numerator",
    "denominator", "eps", "bvps", "book_equity", "market_cap", "enterprise_value",
    "ebitda", "revenue", "net_income", "cash", "debt", "shares", "outstanding_shares",
    "turnover", "level", "threshold", "score", "reference_price_vnd", "illustrative_multiple",
  ]);

  function sanitizePayloadForSurface(payload, surface) {
    if (surface === "LOCAL" || payload === null || payload === undefined || typeof payload !== "object") return payload;
    if (Array.isArray(payload)) return payload.map((item) => sanitizePayloadForSurface(item, surface));
    const out = {};
    Object.keys(payload).forEach((key) => {
      const val = payload[key];
      if (PUBLIC_REDACTED_NUMERIC_KEYS.has(key) && typeof val === "number" && Number.isFinite(val)) {
        out[key] = null;
        out.value_redacted_for_public = true;
      } else if (val && typeof val === "object") {
        out[key] = sanitizePayloadForSurface(val, surface);
      } else {
        out[key] = val;
      }
    });
    return out;
  }

  const {
    POSITION_CONDITIONAL_POSTURES,
    CONSTRUCTIVE_POSTURES,
    POSTURE_UNAVAILABLE_TEXT,
    escHtml,
    formatWorkspaceState,
    evidenceCurrencyClass,
    evidenceCurrencyLabel,
    evidenceCurrencyHtml,
    actionPostureLabel,
    actionPostureHtml,
    notableTickers,
    compactReasons,
  } = getWorkspaceCardPresentation();

  function validateWorkspaceContract(workspace) {
    return Boolean(
      workspace &&
      workspace.schema_version === SCHEMA_VERSION &&
      workspace.contract_version === CONTRACT_VERSION &&
      workspace.cards &&
      typeof workspace.cards === "object" &&
      !Array.isArray(workspace.cards) &&
      Object.keys(workspace.cards).length
    );
  }

  // ---------------------------------------------------------------------
  // Pure logic -- no DOM, unit-tested directly by tests/investment-workspace.test.js
  // ---------------------------------------------------------------------

  // CURRENT_DECISION_SURFACE_CONVERGENCE_V1: the primary decision filters read the Producer's
  // research_action_posture (Integrated Decision). research_stance is kept only as a clearly
  // secondary research-screen/candidate filter group. Opportunity priority is its own inspection
  // axis and never changes the posture label or color.
  const FILTER_GROUP_LABELS = {
    posture: "Quyết định hành động",
    evidence: "Độ mới bằng chứng",
    priority: "Ưu tiên xem xét",
    stance: "Sàng lọc nghiên cứu (phụ)",
    tactical: "Trạng thái kỹ thuật",
    fundamental: "Nền tảng doanh nghiệp",
    valuation: "Định giá",
    liquidity: "Thanh khoản",
    catalyst: "Chất xúc tác",
    freshness: "Độ mới dữ liệu",
  };
  function filtersFromQuery(value) {
    const known = new Set(FILTERS.map((f) => f.id));
    return [...new Set(String(value || "").split(",").map((id) => id.trim()).filter((id) => known.has(id)))];
  }

  const FILTERS = [
    { id: "initiate", label: "Mở vị thế khi bứt phá", group: "posture", test: (c) => c.research_action_posture === "INITIATE_ON_BREAKOUT" },
    { id: "accumulate", label: "Tích lũy khi kiểm định lại", group: "posture", test: (c) => c.research_action_posture === "ACCUMULATE_ON_RETEST" },
    { id: "early_watch", label: "Theo dõi sớm", group: "posture", test: (c) => c.research_action_posture === "EARLY_WATCH" },
    { id: "wait", label: "Chờ xác nhận", group: "posture", test: (c) => c.research_action_posture === "WAIT_FOR_CONFIRMATION" },
    { id: "hold", label: "Nắm giữ (nếu đang nắm giữ)", group: "posture", test: (c) => c.research_action_posture === "HOLD" || c.research_action_posture === "HOLD_DO_NOT_ADD" },
    { id: "avoid", label: "Tránh / giảm tỷ trọng", group: "posture", test: (c) => c.research_action_posture === "AVOID" || c.research_action_posture === "REDUCE" },
    { id: "insufficient", label: "Chưa đủ bằng chứng hiện tại", group: "posture", test: (c) => c.research_action_posture === "INSUFFICIENT_CURRENT_RESEARCH" },
    { id: "evidence_current", label: "Dữ liệu phiên hiện tại", group: "evidence", test: (c) => evidenceCurrencyClass(c.evidence_currency) === "CURRENT_SESSION" },
    { id: "evidence_stale", label: "Dữ liệu đã cũ", group: "evidence", test: (c) => evidenceCurrencyClass(c.evidence_currency) === "LAST_TRADE_AS_OF" },
    { id: "evidence_none", label: "Không có bằng chứng hiện tại", group: "evidence", test: (c) => evidenceCurrencyClass(c.evidence_currency) === "NO_CURRENT_EVIDENCE" },
    { id: "priority_now", label: "Ưu tiên xem ngay", group: "priority", test: (c) => ((c.opportunity_priority || {}).research_priority_tier) === "PRIORITY_NOW" },
    { id: "screen_initiate", label: "Sàng lọc: ứng viên mở vị thế", group: "stance", test: (c) => c.research_stance === "INITIATE_RESEARCH_CANDIDATE" },
    { id: "screen_accumulate", label: "Sàng lọc: ứng viên tích lũy", group: "stance", test: (c) => c.research_stance === "ACCUMULATE_RESEARCH_CANDIDATE" },
    { id: "screen_avoid", label: "Sàng lọc: tránh mở vị thế mới", group: "stance", test: (c) => c.research_stance === "AVOID_NEW_ENTRY" },
    { id: "breakout_ready", label: "Sẵn sàng bứt phá", group: "tactical", test: (c) => c.entry_state === "BREAKOUT_READY" },
    { id: "base_building", label: "Đang tạo nền", group: "tactical", test: (c) => c.entry_state === "BASE_BUILDING" },
    { id: "early_reversal", label: "Ứng viên đảo chiều sớm", group: "tactical", test: (c) => c.entry_state === "EARLY_REVERSAL_CANDIDATE" },
    { id: "profitable", label: "Có lợi nhuận", group: "fundamental", test: (c) => (c.fundamental || {}).state === "PROFITABLE" },
    { id: "turnaround", label: "Chuyển biến lợi nhuận", group: "fundamental", test: (c) => (c.fundamental || {}).trajectory === "TURNED_TO_LOSS" || (c.valuation || {}).earnings_state === "TURNAROUND_CONTEXT" },
    { id: "valuation_available", label: "Có dữ liệu định giá", group: "valuation", test: (c) => !!(c.valuation || {}).relative_research_state && (c.valuation || {}).relative_research_state !== "UNAVAILABLE" },
    { id: "attractive", label: "Hấp dẫn tương đối", group: "valuation", test: (c) => (c.valuation || {}).relative_research_state === "ATTRACTIVE_RELATIVE_RESEARCH" },
    { id: "expensive", label: "Đắt tương đối", group: "valuation", test: (c) => (c.valuation || {}).relative_research_state === "EXPENSIVE_RELATIVE_RESEARCH" },
    { id: "liquidity_available", label: "Có dữ liệu thanh khoản nghiên cứu", group: "liquidity", test: (c) => (c.liquidity || {}).readiness === "LIQUIDITY_RESEARCH_PROXY" },
    { id: "catalyst_available", label: "Có chất xúc tác", group: "catalyst", test: (c) => !!(c.catalyst || {}).status && (c.catalyst || {}).status !== "UNAVAILABLE" },
    { id: "stale_evidence", label: "Có bằng chứng đã cũ", group: "freshness", test: (c) => hasStaleAxis(c) },
  ];

  function hasStaleAxis(card) {
    const freshness = ((card || {}).lineage || {}).per_axis_freshness || {};
    return Object.values(freshness).some((v) => v && v !== "CURRENT");
  }

  function matchesFilters(card, activeIds) {
    if (!activeIds || !activeIds.length) return true;
    const byId = {};
    FILTERS.forEach((f) => { byId[f.id] = f; });
    return activeIds.every((id) => byId[id] && byId[id].test(card));
  }

  function shortCompanyName(fullName) {
    const vf = getValueFormat();
    if (vf && typeof vf.shortCompanyName === "function") return vf.shortCompanyName(fullName);
    return String(fullName ?? "").replace(/\s+/g, " ").trim();
  }
  function normalizeSearchText(value) {
    const vf = getValueFormat();
    if (vf && typeof vf.normalizeSearchText === "function") return vf.normalizeSearchText(value);
    const raw = String(value ?? "");
    if (!raw) return "";
    return (typeof raw.normalize === "function" ? raw.normalize("NFD") : raw)
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }
  function companyNameMatchRank(ticker, companyName, query) {
    const vf = getValueFormat();
    if (vf && typeof vf.companyNameMatchRank === "function") return vf.companyNameMatchRank(ticker, companyName, query);
    const q = normalizeSearchText(query);
    if (!q) return -1;
    const tk = normalizeSearchText(ticker);
    if (tk === q) return 0;
    if (tk.startsWith(q)) return 1;
    const nm = normalizeSearchText(companyName);
    if (nm) {
      const qWords = q.replace(/[^a-z0-9]+/g, " ").trim();
      const nWords = nm.replace(/[^a-z0-9]+/g, " ").trim();
      if (qWords && (" " + nWords).includes(" " + qWords)) return 2;
      if (nm.includes(q)) return 3;
    }
    if (tk.includes(q)) return 4;
    return -1;
  }

  function matchesSearch(ticker, card, query, localRow) {
    if (!query) return true;
    const q = normalizeSearchText(query);
    if (!q) return true;
    if (normalizeSearchText(ticker).includes(q)) return true;
    if (normalizeSearchText(card && card.sector).includes(q)) return true;
    const localName = localRow && typeof localRow === "object" && typeof localRow.company_name === "string"
      ? localRow.company_name
      : "";
    if (localName && normalizeSearchText(localName).includes(q)) return true;
    return false;
  }

  // No ticker requested -> deterministic default (HPG if present, else the first ticker).
  // Ticker requested and known -> that ticker.
  // Ticker requested but unknown -> null. Never silently substitutes another ticker: the caller
  // is responsible for surfacing an explicit not-found state instead of opening a different card.
  function selectedTickerForDeepLink(tickers, requestedTicker) {
    const normalized = String(requestedTicker || "").trim().toUpperCase();
    if (!normalized) return tickers.includes("HPG") ? "HPG" : (tickers[0] || null);
    if (tickers.includes(normalized)) return normalized;
    return null;
  }

  // CURRENT_DECISION_SURFACE_CONVERGENCE_V1: research_action_posture (Producer Integrated
  // Decision) is the single action decision. research_stance is a secondary research-screen /
  // candidate dimension only and may legitimately disagree with the posture; entry_action
  // (Tactical Entry Readiness) is underlying tactical context only. Every value stays verbatim
  // from the Producer -- nothing here re-derives or overrides a decision.
  const VETO_RESEARCH_STANCES = new Set(["HIGH_RISK_SPECULATION_ONLY", "AVOID_NEW_ENTRY"]);
  const TACTICAL_ACTIONABLE_ENTRY_READINESS = new Set(["EARLY_ENTRY", "BUY_ON_CONFIRMATION", "ACCUMULATE_IN_BASE"]);
  // Rolling-deploy compatibility: a pre-M1 Workspace card has no research_action_posture. The
  // primary decision then reads as explicitly unavailable -- never the legacy research_stance.
  // Posture, evidence-currency, and notable-ticker presentation live in
  // workspace-card-presentation.js so Home does not parse this module.

  function stanceEntryGuidance(researchStance, entryAction) {
    if (VETO_RESEARCH_STANCES.has(researchStance)) {
      return "Sàng lọc nghiên cứu (phụ) xếp mã này vào nhóm tránh mở vị thế mới. Đây chỉ là bối cảnh sàng lọc; quyết định hành động là mục Quyết định hành động ở trên. Mức sẵn sàng kỹ thuật chỉ là bối cảnh kỹ thuật — không phải tín hiệu mua.";
    }
    if ((researchStance === "ACCUMULATE_RESEARCH_CANDIDATE" || researchStance === "INITIATE_RESEARCH_CANDIDATE")
        && entryAction && !TACTICAL_ACTIONABLE_ENTRY_READINESS.has(entryAction)) {
      const kind = researchStance === "ACCUMULATE_RESEARCH_CANDIDATE" ? "tích lũy" : "mở vị thế";
      const actionLabel = formatWorkspaceState(entryAction, "entry_action");
      return `Sàng lọc nghiên cứu (phụ): ứng viên nghiên cứu ${kind}. Đây không phải quyết định hành động; mức sẵn sàng kỹ thuật (${actionLabel}) chỉ phản ánh trạng thái xác nhận kỹ thuật hiện tại, không phải quyền được mở vị thế.`;
    }
    return "";
  }

  // Two lenses, one decision. The tactical queue (entry_state / entry_action) and the Integrated
  // Decision (research_action_posture) are separate lenses that may legitimately disagree; when a
  // constructive tactical label sits under a non-constructive posture the reader must be told
  // which one is the decision, that the trigger is not yet met, and what would change it.
  const LENS_CONSTRUCTIVE_POSTURES = new Set(["INITIATE_ON_BREAKOUT", "ACCUMULATE_ON_RETEST"]);
  const LENS_TRIGGER_STATE_LABELS = Object.freeze({ TRIGGERED: "Đã kích hoạt", APPROACHING: "Đang tiến gần mức kích hoạt", BELOW_TRIGGER: "Dưới mức kích hoạt" });
  const LENS_CONDITION_LABELS = Object.freeze({ BEARISH_STRUCTURE_ADVERSE: "Cấu trúc giá giảm, bất lợi" });
  function lensReconciliationHtml(card, options) {
    const c = card || {};
    const posture = c.research_action_posture;
    if (!posture || !TACTICAL_ACTIONABLE_ENTRY_READINESS.has(c.entry_action) || LENS_CONSTRUCTIVE_POSTURES.has(posture)) return "";
    const local = isLocalSurface(options);
    const trig = c.reference_trigger || (c.tactical || {}).reference_trigger || {};
    const confirm = conditionHeadline(c.confirmation || {}).label;
    const invalid = conditionHeadline(((c.invalidation || {}).technical) || {}).label;
    const hasTrig = hasRetainedValue(trig.trigger_level) || trig.value_redacted_for_public === true || trig.trigger_level_redacted_for_public === true;
    const trigStateText = `${LENS_TRIGGER_STATE_LABELS[trig.trigger_state] || formatWorkspaceState(trig.trigger_state || trig.status, "confirmation_state")}${trig.trigger_condition_satisfied === true ? "" : " (chưa thỏa điều kiện)"}`;
    const trigText = hasTrig
      ? (local && hasRetainedValue(trig.trigger_level)
        ? `Mức kích hoạt tham chiếu ${formatDiagnosticNumber(trig.trigger_level)} — ${trigStateText}.`
        : `Mức kích hoạt tham chiếu: có dữ liệu nghiên cứu (chỉ hiện trạng thái) — ${trigStateText}. ${PUBLIC_STATUS_ONLY_NOTE}.`)
      : "Chưa có mức kích hoạt tham chiếu.";
    return `<div class="ws-lens-reconciliation cockpit-note mt-2" data-lens-conflict="${escHtml(posture)}|${escHtml(c.entry_action)}">
      <b>Hai lăng kính khác nhau — không phải tín hiệu mua.</b>
      <ul class="cockpit-list">
        <li>Thiết lập kỹ thuật: ${escHtml(formatWorkspaceState(c.entry_state, "tactical_state"))} → ${escHtml(formatWorkspaceState(c.entry_action, "entry_action"))} (nhãn hàng đợi kỹ thuật, không có quyền mở vị thế).</li>
        <li>Quyết định tích hợp (quyết định chính): ${escHtml(actionPostureLabel(c))}${c.posture_condition_class ? ` · ${escHtml(LENS_CONDITION_LABELS[c.posture_condition_class] || formatWorkspaceState(c.posture_condition_class, "rule_condition"))}` : ""}.</li>
        <li>${escHtml(trigText)}</li>
        <li>Điều cần xảy ra để thay đổi nhận định: ${escHtml(confirm || "điều kiện xác nhận")} và Quyết định tích hợp được nâng ở phiên sau. Vô hiệu: ${escHtml(invalid || "chưa có")}.</li>
      </ul>
    </div>`;
  }

  // Financial recency. OFFICIAL_QUALIFIED describes source authority, not recency: always show the
  // statement period the analysis uses and whether any later official period was admitted.
  function financialPeriodHtml(card) {
    const c = card || {};
    const compact = (((c.why || {}).financial_analysis || {}).compact) || {};
    const period = compact.as_of_financial_period;
    const official = ((c.valuation || {}).official_financial_context) || [];
    const current = Array.isArray(official) ? official.filter((f) => f && f.temporal_status === "CURRENT_OFFICIAL_FACT") : [];
    const periods = Array.from(new Set(current.map((f) => f.reporting_period).filter(Boolean))).sort();
    const later = periods.length
      ? `Kỳ chính thức mới hơn đã được chấp nhận (chỉ là bối cảnh, không dùng cho định giá/TTM): ${periods.join(", ")} — ${current.length} chỉ tiêu.`
      : "Chưa có kỳ BCTC chính thức mới hơn được chấp nhận. BCTC đã công bố nhưng chưa qua kiểm chứng nguồn sẽ không xuất hiện ở đây.";
    return `<div class="ws-financial-period cockpit-note mt-1" data-financial-period="${escHtml(period || "UNAVAILABLE")}">
      <b>Kỳ BCTC dùng trong phân tích:</b> ${escHtml(period || "chưa xác định")}. “Đạt chuẩn chính thức” nói về thẩm quyền nguồn, không có nghĩa là dữ liệu quý mới nhất. ${escHtml(later)}
    </div>`;
  }

  // Orthogonal inspection-order axis, rendered separately; never alters the posture label/color.
  function opportunityPriorityHtml(card) {
    const tier = ((card || {}).opportunity_priority || {}).research_priority_tier || "UNAVAILABLE";
    return `<span class="ws-priority-note cockpit-note" data-opportunity-priority="${escHtml(tier)}">Ưu tiên xem xét: ${escHtml(formatWorkspaceState(tier, "opportunity_priority"))}</span>`;
  }
  // Secondary screen label. With NO_CURRENT_EVIDENCE a legacy WAIT screen is never worded as
  // "Chờ xác nhận" anywhere on the card; the raw value stays in the data attribute.
  function researchScreenLabel(card) {
    const c = card || {};
    if (c.research_stance === "WAIT_FOR_CONFIRMATION" && evidenceCurrencyClass(c.evidence_currency) === "NO_CURRENT_EVIDENCE") {
      return "không áp dụng khi không có bằng chứng hiện tại";
    }
    return formatWorkspaceState(c.research_stance, "research_stance");
  }
  function researchScreenHtml(card) {
    return `<span class="ws-research-screen cockpit-note" data-research-stance="${escHtml((card || {}).research_stance || "")}">Sàng lọc nghiên cứu (phụ): ${escHtml(researchScreenLabel(card))}</span>`;
  }

  // Client-side portfolio-fit join -- mirrors investment_decision_workspace_projection.py's
  // _portfolio_view() exactly (ticker lookup, breach match, sector-concentration lookup). No
  // covariance/volatility/correlation is computed here; every number it displays was already
  // computed by the Producer and simply re-labelled per candidate ticker.
  function joinPortfolioResearch(ticker, sector, portfolioResearch) {
    if (!portfolioResearch || !portfolioResearch.portfolio_id) {
      return { evaluated: false, status: "NOT_EVALUATED", reason: "NO_PORTFOLIO_RESEARCH_CONTEXT_SUPPLIED" };
    }
    const positions = {};
    (portfolioResearch.normalized_positions || []).forEach((p) => { if (p && p.ticker) positions[p.ticker] = p; });
    const holding = positions[ticker];
    const breaches = (portfolioResearch.user_limit_breaches || []).filter(
      (b) => b && (b.ticker === ticker || b.sector === sector)
    );
    const sectorConcentration = portfolioResearch.sector_concentration || {};
    const sectorWeight = sectorConcentration[sector];
    const addsSectorConcentration = !holding && typeof sectorWeight === "number" && sectorWeight > 0;
    let status;
    if (breaches.length) status = "EXCEEDS_USER_POLICY_LIMIT";
    else if (holding) status = "ALREADY_HELD";
    else if (addsSectorConcentration) status = "ADDS_SECTOR_CONCENTRATION";
    else status = "NO_CONCENTRATION_FLAGGED";
    return {
      evaluated: true, status,
      portfolio_id: portfolioResearch.portfolio_id, as_of_session: portfolioResearch.as_of_session,
      holding_status: holding ? "HELD" : "NOT_HELD", weight: holding ? holding.weight : null,
      sector: (holding && holding.sector) || sector, existing_sector_concentration_weight: sectorWeight,
      sector_concentration: sectorConcentration, tactical_concentration: portfolioResearch.tactical_concentration || {},
      selected_joint_risk_horizon: portfolioResearch.selected_joint_risk_horizon,
      joint_risk_status: portfolioResearch.joint_risk_status,
      pairwise_correlation_status: portfolioResearch.pairwise_correlation_status,
      user_limit_breaches: breaches,
      liquidity_research_context: holding ? holding.liquidity_research_context : null,
      exact_execution_capacity_status: holding ? holding.exact_execution_capacity_status : null,
      volatility: holding ? holding.volatility : null, cash_weight: portfolioResearch.cash_weight,
      warnings: portfolioResearch.warnings || [],
    };
  }

  function readLocalPortfolioHoldings(storage) {
    try {
      const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
      if (!store) return null;
      const raw = store.getItem(PORTFOLIO_STORAGE_KEY);
      if (!raw) return null;
      const model = JSON.parse(raw);
      if (!model || !Array.isArray(model.positions)) return null;
      return model;
    } catch (err) {
      return null;
    }
  }

  function localHoldingFor(ticker, model) {
    if (!model || !Array.isArray(model.positions)) return null;
    return model.positions.find((p) => p && String(p.ticker || "").toUpperCase() === ticker.toUpperCase()) || null;
  }

  // Bounded, client-side T0 capture (section 11): a small versioned candidate export the Producer
  // can later validate through durable_prospective_research_case_store.py's own persist_case()
  // contract. This is NOT a retained prospective case -- no DB write, no authority claimed here.
  function buildT0Export(ticker, card, sourceArtifactIdentity) {
    return {
      schema_version: "t0_candidate_export/v1",
      ticker, as_of_session: card.as_of_session,
      // Canonical action decision + its evidence currency (Producer Integrated Decision, verbatim).
      research_action_posture: card.research_action_posture || null,
      evidence_currency: card.evidence_currency || null,
      position_context: (card.position_context || {}).position_state || null,
      decision_authority: "research_action_posture",
      // Secondary research-screen context only.
      research_stance: card.research_stance,
      research_stance_role: "SECONDARY_RESEARCH_SCREEN_CONTEXT",
      research_stance_readiness: card.research_stance_readiness, entry_state: card.entry_state,
      entry_action: card.entry_action, setup_tags: card.setup_tags || [],
      confirmation: card.confirmation, technical_invalidation: (card.invalidation || {}).technical,
      fundamental_invalidation: (card.invalidation || {}).fundamental,
      source_workspace_artifact_identity: sourceArtifactIdentity || null,
      exported_at: new Date().toISOString(),
      note: "Not yet a retained prospective case. Must be validated through the Producer's durable_prospective_research_case_store contract before retention. No production/runtime database write occurred.",
      authority_boundary: { is_actionable: false, retained_case_authority: "NOT_ESTABLISHED_BY_THIS_EXPORT" },
    };
  }

  // Phân tích (analysis) view row shaping -- pure, no DOM. Mirrors the retired
  // assets/js/analysis-product.js record() shape. Support/counter fields are genuine Producer
  // evidence (why.deterministic_reasons / counter_thesis.key_counter_thesis) passed through
  // verbatim -- never a client-synthesized combined-conflict category.
  function analysisRecord(card) {
    return {
      ticker: card.ticker, sector: card.sector || "UNKNOWN",
      posture: card.research_action_posture || "UNAVAILABLE",
      evidence_currency: card.evidence_currency || null,
      position_context: card.position_context || null,
      stance: card.research_stance || "UNAVAILABLE",
      tactical: card.entry_state || (card.tactical || {}).primary_entry_state || "UNAVAILABLE",
      fundamental: (card.fundamental || {}).state || "UNAVAILABLE",
      valuation: (card.valuation || {}).relative_research_state || "UNAVAILABLE",
      support: (card.why || {}).deterministic_reasons || [],
      counter: (card.counter_thesis || {}).key_counter_thesis || [],
    };
  }
  function analysisRows(workspace) {
    const cards = (workspace || {}).cards || {};
    return Object.keys(cards).sort().map((t) => analysisRecord(cards[t]));
  }
  function analysisEvidenceHtml(rec) {
    const support = (rec.support || []).slice(0, 1).map((r) => formatWorkspaceState(r, "rule_condition"));
    const counter = (rec.counter || []).slice(0, 1).map((r) => formatWorkspaceState(r, "rule_condition"));
    if (!support.length && !counter.length) return '<span class="cockpit-note">Chưa có bằng chứng được ghi nhận</span>';
    return [
      support.length ? `<div>${escHtml(support.join(", "))}</div>` : "",
      counter.length ? `<div class="cockpit-note">Phản luận: ${escHtml(counter.join(", "))}</div>` : "",
    ].join("");
  }
  const LOCAL_ANALYSIS_SORT_KEYS = Object.freeze([
    "pe_ttm", "roe_ttm", "ytd_growth", "ytd_gross_margin", "ev_sales",
    "net_debt_to_equity", "operating_cash_flow_vnd", "annual_revenue_cagr",
  ]);
  const LOCAL_ANALYSIS_READING_NOTE = "Số ghi “Tham khảo” còn điểm cần xem lại, ví dụ lợi nhuận có khoản một lần; mở hồ sơ của mã để biết lý do. Bộ lọc giúp đọc số liệu, không phải lời khuyên đầu tư.";
  const LOCAL_ANALYSIS_COLUMNS = Object.freeze([
    { key: "pe_ttm", label: "P/E", defaultDir: "asc" },
    { key: "roe_ttm", label: "ROE", defaultDir: "desc" },
    { key: "ytd_growth", label: "Doanh thu 9T", defaultDir: "desc" },
    { key: "ytd_gross_margin", label: "Biên lãi gộp", defaultDir: "desc" },
    { key: "ev_sales", label: "EV/Doanh thu", defaultDir: "asc" },
    { key: "net_debt_to_equity", label: "Nợ ròng/Vốn", defaultDir: "asc" },
    { key: "operating_cash_flow_vnd", label: "Dòng tiền KD", defaultDir: "desc" },
    { key: "annual_revenue_cagr", label: "Tăng trưởng nhiều năm", defaultDir: "desc" },
  ]);

  function isFiniteNum(value) {
    return typeof value === "number" && Number.isFinite(value);
  }
  function parseOptionalNumber(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
    const trimmed = String(raw).trim().replace(",", ".");
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  function reviewedDebtOf(localRow) {
    const d = localRow && localRow.reviewed_debt;
    return d && typeof d === "object" && !Array.isArray(d) ? d : null;
  }
  function validYearCountPair(good, known, maxKnown) {
    if (typeof good !== "number" || typeof known !== "number") return null;
    if (!Number.isInteger(good) || !Number.isInteger(known)) return null;
    if (known < 1 || good < 0 || good > known || known > maxKnown) return null;
    return { good, known };
  }
  function annualHistoryOf(localRow) {
    const raw = localRow && localRow.annual_history;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const firstYear = raw.first_year;
    const lastYear = raw.last_year;
    const years = raw.years;
    if (
      typeof firstYear !== "number" || !Number.isInteger(firstYear) ||
      typeof lastYear !== "number" || !Number.isInteger(lastYear) ||
      typeof years !== "number" || !Number.isInteger(years)
    ) {
      return null;
    }
    if (firstYear < 1900 || lastYear > 2200 || lastYear < firstYear) return null;
    if (years < 1 || years > (lastYear - firstYear + 1)) return null;
    const revenueCagr = isFiniteNum(raw.revenue_cagr) ? raw.revenue_cagr : null;
    const revenueUp = validYearCountPair(raw.revenue_up_years, raw.revenue_compared_years, Math.max(0, years - 1));
    const profit = validYearCountPair(raw.profit_years, raw.profit_known_years, years);
    const cashFlow = validYearCountPair(raw.cash_flow_positive_years, raw.cash_flow_known_years, years);
    const debtToEquityFirst = isFiniteNum(raw.debt_to_equity_first) && raw.debt_to_equity_first >= 0
      ? raw.debt_to_equity_first : null;
    const debtToEquityLast = isFiniteNum(raw.debt_to_equity_last) && raw.debt_to_equity_last >= 0
      ? raw.debt_to_equity_last : null;
    if (
      revenueCagr === null && !revenueUp && !profit && !cashFlow &&
      debtToEquityFirst === null && debtToEquityLast === null
    ) {
      return null;
    }
    return {
      firstYear,
      lastYear,
      years,
      revenueCagr,
      revenueUpYears: revenueUp ? revenueUp.good : null,
      revenueComparedYears: revenueUp ? revenueUp.known : null,
      profitYears: profit ? profit.good : null,
      profitKnownYears: profit ? profit.known : null,
      cashFlowPositiveYears: cashFlow ? cashFlow.good : null,
      cashFlowKnownYears: cashFlow ? cashFlow.known : null,
      debtToEquityFirst,
      debtToEquityLast,
    };
  }
  function isAnnualHistorySteady(hist) {
    if (!hist || hist.years < 3) return false;
    if (hist.profitKnownYears !== hist.years || hist.profitYears !== hist.profitKnownYears) return false;
    if (hist.cashFlowKnownYears !== hist.years || hist.cashFlowPositiveYears !== hist.cashFlowKnownYears) return false;
    return true;
  }
  function formatLocalYearRange(firstYear, lastYear) {
    if (!Number.isInteger(firstYear) || !Number.isInteger(lastYear)) return "";
    return firstYear === lastYear ? String(firstYear) : `${firstYear}–${lastYear}`;
  }
  function formatLocalAnnualCagr(cagr, firstYear, lastYear) {
    if (!isFiniteNum(cagr)) {
      return { valueText: "—", rangeText: "", missing: true, value: null };
    }
    const pct = cagr * 100;
    const rounded = Math.round(pct * 10) / 10;
    const normalized = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
    const sign = normalized > 0 ? "+" : "";
    return {
      valueText: `${sign}${normalized.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%/năm`,
      rangeText: formatLocalYearRange(firstYear, lastYear),
      missing: false,
      value: cagr,
    };
  }
  function formatLocalYearRatio(good, known) {
    if (typeof good !== "number" || typeof known !== "number") return "—";
    if (!Number.isInteger(good) || !Number.isInteger(known) || known < 1 || good < 0 || good > known) return "—";
    return `${good}/${known}`;
  }
  function formatLocalDebtEquityPct(ratio) {
    if (!isFiniteNum(ratio) || ratio < 0) return null;
    const pct = ratio * 100;
    const rounded = Math.round(pct * 10) / 10;
    const safe = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
    return `${safe.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }
  function countCompaniesWithAnnualHistory(baseRows, rowsByTicker) {
    const list = Array.isArray(baseRows) ? baseRows : [];
    let count = 0;
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== "object") continue;
      if (annualHistoryOf(localRowForTicker(rowsByTicker, rec.ticker))) count++;
    }
    return count;
  }
  function formatLocalBillionsVnd(vnd) {
    if (!isFiniteNum(vnd)) return "—";
    const bn = vnd / 1e9;
    const rounded = Math.round(bn * 10) / 10;
    const normalized = Object.is(rounded, -0) || rounded === 0 ? 0 : bn;
    return normalized.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  }
  function formatLocalNetDebtToEquity(ratio) {
    if (!isFiniteNum(ratio)) {
      return { valueText: "—", note: "", missing: true, cashRich: false, value: null };
    }
    const pct = ratio * 100;
    const normalized = Object.is(pct, -0) || Math.abs(pct) < 1e-12 ? 0 : pct;
    const rounded = Math.round(normalized * 10) / 10;
    const displayPct = Object.is(rounded, -0) || rounded === 0 ? 0 : normalized;
    const pctText = `${displayPct.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    if (ratio < 0) {
      return { valueText: "Dư tiền", note: pctText, missing: false, cashRich: true, value: ratio };
    }
    return { valueText: pctText, note: "", missing: false, cashRich: false, value: ratio };
  }
  function formatLocalOperatingCashFlow(ocfVnd, flowMonths) {
    if (!isFiniteNum(ocfVnd)) {
      return { valueText: "—", billionsText: "—", note: "", flowMonths: null, missing: true, value: null };
    }
    const billionsText = formatLocalBillionsVnd(ocfVnd);
    const months = isFiniteNum(flowMonths) && flowMonths > 0 ? Math.round(flowMonths) : null;
    const note = months && months !== 9 ? `${months} tháng` : "";
    return {
      valueText: `${billionsText} tỷ`,
      billionsText,
      note,
      flowMonths: months,
      missing: false,
      value: ocfVnd,
    };
  }
  function formatLocalRevenueGrowth(ytdGrowth) {
    if (!isFiniteNum(ytdGrowth)) return "—";
    if (ytdGrowth > 2) {
      const multiple = 1 + ytdGrowth;
      return `gấp ${multiple.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} lần`;
    }
    const pct = ytdGrowth * 100;
    const normalized = Object.is(pct, -0) || Math.abs(pct) < 1e-12 ? 0 : pct;
    const sign = normalized > 0 ? "+" : "";
    return `${sign}${normalized.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }
  function formatLocalGrossMargin(ytdGrossMargin, priorYtdGrossMargin) {
    if (!isFiniteNum(ytdGrossMargin)) {
      return { valueText: "—", deltaText: "", deltaPp: null, missing: true };
    }
    const pct = ytdGrossMargin * 100;
    const normalized = Object.is(pct, -0) || Math.abs(pct) < 1e-12 ? 0 : pct;
    const valueText = `${normalized.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    let deltaPp = null;
    let deltaText = "";
    if (isFiniteNum(priorYtdGrossMargin)) {
      deltaPp = (ytdGrossMargin - priorYtdGrossMargin) * 100;
      const rounded = Math.round(deltaPp * 10) / 10;
      const safeDelta = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
      const sign = safeDelta > 0 ? "+" : "";
      deltaText = `${sign}${safeDelta.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} điểm %`;
    }
    return { valueText, deltaText, deltaPp, missing: false };
  }
  function formatLocalMetric(metric, digits, factor, unit) {
    if (!metric || typeof metric !== "object" || !isFiniteNum(metric.value)) {
      return { valueText: "—", eligible: false, missing: true, value: null };
    }
    return {
      valueText: `${(metric.value * factor).toLocaleString("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`,
      eligible: metric.screen_eligible === true,
      missing: false,
      value: metric.value,
    };
  }
  function formatLocalEvSales(evSalesMetric) {
    return formatLocalMetric(evSalesMetric, 2, 1, "×");
  }
  function localMetricCellHtml(metricKey, shown) {
    const note = !shown.missing && !shown.eligible ? '<div class="cockpit-note">Tham khảo</div>' : "";
    return `<td class="text-end ws-num-cell" data-local-col="${escHtml(metricKey)}" data-screen-eligible="${shown.eligible ? "true" : "false"}"><span class="${shown.missing ? "cockpit-note" : ""}">${escHtml(shown.valueText)}</span>${note}</td>`;
  }
  function eligibleLocalMetricValue(localRow, metricKey, includeReference) {
    const m = localRow && localRow.metrics && localRow.metrics[metricKey];
    if (!m || typeof m !== "object" || (m.screen_eligible !== true && !includeReference) || !isFiniteNum(m.value)) return null;
    return m.value;
  }
  function compareVietnamese(a, b) {
    const sa = String(a ?? "");
    const sb = String(b ?? "");
    return sa.localeCompare(sb, "vi", { sensitivity: "base" }) || sa.localeCompare(sb, "vi");
  }
  function indexHasIndustry(rowsByTicker) {
    if (!rowsByTicker || typeof rowsByTicker !== "object") return false;
    const keys = Object.keys(rowsByTicker);
    for (let i = 0; i < keys.length; i++) {
      const row = rowsByTicker[keys[i]];
      if (row && typeof row.industry === "string" && row.industry.trim()) return true;
    }
    return false;
  }
  function localIndexIndustryLabel(localRow) {
    if (!localRow || typeof localRow !== "object") return "";
    const wb = getInvestigationWorkbench();
    if (wb && typeof wb.peerIndustryFor === "function") {
      const ind = wb.peerIndustryFor(localRow, {});
      return ind ? ind.label : "";
    }
    return typeof localRow.industry === "string" ? localRow.industry.trim() : "";
  }
  function localCompanyIndustry(localRow, card) {
    const wb = getInvestigationWorkbench();
    if (wb && typeof wb.peerIndustryFor === "function") {
      return wb.peerIndustryFor(localRow, card || {});
    }
    const own = typeof (localRow && localRow.industry) === "string" ? localRow.industry.trim() : "";
    return own ? { key: own.toLowerCase(), label: own } : null;
  }
  function collectLocalIndustries(recordsOrCards, rowsByTicker) {
    if (!indexHasIndustry(rowsByTicker)) return [];
    const list = Array.isArray(recordsOrCards)
      ? recordsOrCards
      : (recordsOrCards && typeof recordsOrCards === "object" ? Object.values(recordsOrCards) : []);
    const seen = new Set();
    const groups = new Map();
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || typeof item !== "object") continue;
      const ticker = String(item.ticker || "").trim().toUpperCase();
      if (!ticker || seen.has(ticker)) continue;
      seen.add(ticker);
      const localRow = localRowForTicker(rowsByTicker, ticker);
      const ind = localCompanyIndustry(localRow, item);
      if (!ind) continue;
      const existing = groups.get(ind.key);
      if (existing) existing.count++;
      else groups.set(ind.key, { key: ind.key, label: ind.label, count: 1 });
    }
    return Array.from(groups.values()).sort((a, b) => compareVietnamese(a.label, b.label));
  }
  function resolveIndustryFromQuery(rawValue, industries) {
    const trimmed = typeof rawValue === "string" ? rawValue.trim() : "";
    if (!trimmed || !Array.isArray(industries) || !industries.length) return "";
    const key = trimmed.toLowerCase();
    const match = industries.find((ind) => ind && (ind.key === key || String(ind.label || "").trim().toLowerCase() === key));
    return match ? match.label : "";
  }
  const LOCAL_INDUSTRY_OVERVIEW_COLUMNS = Object.freeze([
    { key: "industry", label: "Ngành", defaultDir: "asc", align: "start" },
    { key: "count", label: "Số công ty", defaultDir: "desc", align: "end" },
    { key: "pe_ttm", label: "P/E", defaultDir: "asc", align: "end" },
    { key: "pb", label: "P/B", defaultDir: "asc", align: "end" },
    { key: "roe_ttm", label: "ROE", defaultDir: "desc", align: "end" },
    { key: "ytd_growth", label: "Doanh thu 9T", defaultDir: "desc", align: "end" },
    { key: "net_debt_to_equity", label: "Nợ ròng/Vốn", defaultDir: "asc", align: "end" },
  ]);
  function buildLocalIndustryOverview(rowsByTicker, cards) {
    const wb = getInvestigationWorkbench();
    if (!wb || !rowsByTicker || typeof rowsByTicker !== "object" || !indexHasIndustry(rowsByTicker)) return [];
    const minCount = isFiniteNum(wb.LOCAL_PEER_MIN_PEERS) ? wb.LOCAL_PEER_MIN_PEERS : 5;
    const hasCards = Boolean(cards && typeof cards === "object" && Object.keys(cards).length);
    const seen = new Set();
    const groups = new Map();
    const rowKeys = Object.keys(rowsByTicker);
    for (let i = 0; i < rowKeys.length; i++) {
      const rawKey = rowKeys[i];
      const row = rowsByTicker[rawKey];
      if (!row || typeof row !== "object") continue;
      const ticker = String(row.ticker || rawKey || "").trim().toUpperCase();
      if (!ticker || seen.has(ticker)) continue;
      seen.add(ticker);
      const card = hasCards ? (cards[ticker] || cards[rawKey]) : null;
      if (hasCards && (!card || typeof card !== "object")) continue;
      const cls = typeof wb.peerEntityClassOf === "function" ? wb.peerEntityClassOf(row, card || {}) : "";
      if (typeof wb.isOrdinaryEntityClass !== "function" || !wb.isOrdinaryEntityClass(cls)) continue;
      const ind = typeof wb.peerIndustryFor === "function" ? wb.peerIndustryFor(row, card || {}) : null;
      if (!ind) continue;
      let g = groups.get(ind.key);
      if (!g) {
        g = {
          key: ind.key,
          industry: ind.label,
          count: 0,
          pe_ttm: [],
          pb: [],
          roe_ttm: [],
          ytd_growth: [],
          net_debt_to_equity: [],
        };
        groups.set(ind.key, g);
      }
      g.count++;
      const metrics = row.metrics && typeof row.metrics === "object" ? row.metrics : null;
      if (metrics && typeof wb.usableForPeers === "function") {
        const pe = metrics.pe_ttm;
        if (pe && typeof pe === "object" && wb.usableForPeers(pe) && isFiniteNum(pe.value) && pe.value > 0) g.pe_ttm.push(pe.value);
        const pb = metrics.pb;
        if (pb && typeof pb === "object" && wb.usableForPeers(pb) && isFiniteNum(pb.value)) g.pb.push(pb.value);
        const roe = metrics.roe_ttm;
        if (roe && typeof roe === "object" && wb.usableForPeers(roe) && isFiniteNum(roe.value)) g.roe_ttm.push(roe.value);
      }
      const rev = row.reviewed_revenue && typeof row.reviewed_revenue === "object" ? row.reviewed_revenue : null;
      if (rev && isFiniteNum(rev.ytd_growth)) g.ytd_growth.push(rev.ytd_growth);
      const debt = reviewedDebtOf(row);
      if (debt && isFiniteNum(debt.net_debt_to_equity)) g.net_debt_to_equity.push(debt.net_debt_to_equity);
    }
    const medianOf = (vals) => (vals.length >= minCount && typeof wb.computeMedian === "function" ? wb.computeMedian(vals) : null);
    const out = [];
    groups.forEach((g) => {
      if (g.count < minCount) return;
      out.push({
        key: g.key,
        industry: g.industry,
        count: g.count,
        pe_ttm: medianOf(g.pe_ttm),
        pb: medianOf(g.pb),
        roe_ttm: medianOf(g.roe_ttm),
        ytd_growth: medianOf(g.ytd_growth),
        net_debt_to_equity: medianOf(g.net_debt_to_equity),
      });
    });
    return out.sort((a, b) => compareVietnamese(a.industry, b.industry));
  }
  function sortLocalIndustryOverview(rows, sortKey, sortDir) {
    const list = Array.isArray(rows) ? rows.slice() : [];
    const col = LOCAL_INDUSTRY_OVERVIEW_COLUMNS.find((c) => c.key === sortKey);
    if (!col || (sortDir !== "asc" && sortDir !== "desc")) {
      return list.sort((a, b) => compareVietnamese(a.industry, b.industry));
    }
    if (sortKey === "industry") {
      return list.sort((a, b) => (sortDir === "asc" ? compareVietnamese(a.industry, b.industry) : compareVietnamese(b.industry, a.industry)));
    }
    return list.sort((a, b) => {
      const av = isFiniteNum(a[sortKey]) ? a[sortKey] : null;
      const bv = isFiniteNum(b[sortKey]) ? b[sortKey] : null;
      if (av === null && bv === null) return compareVietnamese(a.industry, b.industry);
      if (av === null) return 1;
      if (bv === null) return -1;
      if (av !== bv) return sortDir === "asc" ? av - bv : bv - av;
      return compareVietnamese(a.industry, b.industry);
    });
  }
  function localIndustryOverviewHtml(rows, sortKey, sortDir) {
    const list = sortLocalIndustryOverview(rows, sortKey, sortDir);
    if (!list.length) {
      return '<p class="cockpit-note mb-0" data-industry-overview-empty="true">Chưa có ngành nào có ít nhất 5 doanh nghiệp thường để tổng hợp.</p>';
    }
    const headCells = LOCAL_INDUSTRY_OVERVIEW_COLUMNS.map((col) => {
      const isActive = sortKey === col.key && (sortDir === "asc" || sortDir === "desc");
      const ariaSort = isActive ? (sortDir === "asc" ? "ascending" : "descending") : "none";
      const arrow = isActive ? (sortDir === "asc" ? "▲" : "▼") : "⇅";
      const cls = col.key === "industry" ? "sticky-col" : "text-end";
      return `<th class="${cls}" scope="col" aria-sort="${escHtml(ariaSort)}" data-industry-col-head="${escHtml(col.key)}"><button type="button" class="ws-sort-btn${isActive ? " is-active" : ""}" data-industry-sort="${escHtml(col.key)}" aria-label="${escHtml(`Sắp xếp theo ${col.label}`)}">${escHtml(col.label)} <span class="ws-sort-arrow" aria-hidden="true">${escHtml(arrow)}</span></button></th>`;
    }).join("");
    const bodyRows = list.map((r) => {
      const pe = r.pe_ttm !== null ? formatLocalMetric({ value: r.pe_ttm, screen_eligible: true }, 1, 1, "").valueText : "—";
      const pb = r.pb !== null ? formatLocalMetric({ value: r.pb, screen_eligible: true }, 2, 1, "").valueText : "—";
      const roe = r.roe_ttm !== null ? formatLocalMetric({ value: r.roe_ttm, screen_eligible: true }, 1, 100, "%").valueText : "—";
      const growth = r.ytd_growth !== null ? formatLocalRevenueGrowth(r.ytd_growth) : "—";
      const nde = formatLocalNetDebtToEquity(r.net_debt_to_equity);
      const ndeNote = nde.note ? `<div class="cockpit-note">${escHtml(nde.note)}</div>` : "";
      return `<tr data-industry-row="${escHtml(r.industry)}">`
        + `<th scope="row" class="sticky-col"><button type="button" class="btn btn-link p-0 ws-industry-pick text-start" data-pick-industry="${escHtml(r.industry)}">${escHtml(r.industry)}</button></th>`
        + `<td class="text-end ws-num-cell" data-industry-col="count">${escHtml(r.count.toLocaleString("vi-VN"))}</td>`
        + `<td class="text-end ws-num-cell" data-industry-col="pe_ttm"><span class="${r.pe_ttm === null ? "cockpit-note" : ""}">${escHtml(pe)}</span></td>`
        + `<td class="text-end ws-num-cell" data-industry-col="pb"><span class="${r.pb === null ? "cockpit-note" : ""}">${escHtml(pb)}</span></td>`
        + `<td class="text-end ws-num-cell" data-industry-col="roe_ttm"><span class="${r.roe_ttm === null ? "cockpit-note" : ""}">${escHtml(roe)}</span></td>`
        + `<td class="text-end ws-num-cell" data-industry-col="ytd_growth"><span class="${r.ytd_growth === null ? "cockpit-note" : ""}">${escHtml(growth)}</span></td>`
        + `<td class="text-end ws-num-cell" data-industry-col="net_debt_to_equity"${nde.cashRich ? ' data-cash-rich="true"' : ""}><span class="${nde.missing ? "cockpit-note" : ""}">${escHtml(nde.valueText)}</span>${ndeNote}</td>`
        + `</tr>`;
    }).join("");
    return `<p class="cockpit-note ws-industry-overview-note">Trung vị của doanh nghiệp thường ở các ngành có từ 5 công ty trở lên; mỗi trung vị chỉ hiện khi có ít nhất 5 số liệu phù hợp. Bấm tên ngành để lọc bảng bên dưới.</p>`
      + `<div class="ws-industry-table-scroll"><table class="ws-industry-table" data-industry-overview-table="true"><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
  }
  function matchesLocalAnalysisFilters(localRow, filters, card) {
    const f = filters || {};
    const industryFilter = typeof f.industry === "string" ? f.industry.trim() : "";
    const minRevPct = parseOptionalNumber(f.minRevenueGrowthPct);
    const maxRevPct = parseOptionalNumber(f.maxRevenueGrowthPct);
    const improvingMargin = Boolean(f.improvingGrossMargin);
    const withReference = Boolean(f.includeReference);
    const maxPe = parseOptionalNumber(f.maxPe);
    const minRoePct = parseOptionalNumber(f.minRoePct);
    const maxEvSales = parseOptionalNumber(f.maxEvSales);
    const maxNetDebtPct = parseOptionalNumber(f.maxNetDebtToEquityPct);
    const positiveOcf = Boolean(f.positiveOperatingCashFlow);
    const ocfHalfPbt = Boolean(f.ocfAtLeastHalfPbt);
    const minHistCagrPct = parseOptionalNumber(f.minAnnualRevenueCagrPct);
    const steadyHist = Boolean(f.steadyProfitAndOcf);
    if (
      !industryFilter &&
      minRevPct === null && maxRevPct === null && !improvingMargin && maxPe === null && minRoePct === null && maxEvSales === null &&
      maxNetDebtPct === null && !positiveOcf && !ocfHalfPbt &&
      minHistCagrPct === null && !steadyHist
    ) {
      return true;
    }
    if (industryFilter) {
      const ind = localCompanyIndustry(localRow, card);
      if (!ind || ind.key !== industryFilter.toLowerCase()) return false;
    }
    const rev = localRow && localRow.reviewed_revenue && typeof localRow.reviewed_revenue === "object"
      ? localRow.reviewed_revenue : null;
    if (minRevPct !== null) {
      const growth = rev && isFiniteNum(rev.ytd_growth) ? rev.ytd_growth : null;
      if (growth === null || growth * 100 < minRevPct - 1e-9) return false;
    }
    if (maxRevPct !== null) {
      const growth = rev && isFiniteNum(rev.ytd_growth) ? rev.ytd_growth : null;
      if (growth === null || growth * 100 > maxRevPct + 1e-9) return false;
    }
    if (improvingMargin) {
      const cur = rev && isFiniteNum(rev.ytd_gross_margin) ? rev.ytd_gross_margin : null;
      const prior = rev && isFiniteNum(rev.prior_ytd_gross_margin) ? rev.prior_ytd_gross_margin : null;
      if (cur === null || prior === null || !(cur > prior)) return false;
    }
    if (maxPe !== null) {
      const pe = eligibleLocalMetricValue(localRow, "pe_ttm", withReference);
      if (pe === null || pe > maxPe + 1e-9) return false;
    }
    if (minRoePct !== null) {
      const roe = eligibleLocalMetricValue(localRow, "roe_ttm", withReference);
      if (roe === null || roe * 100 < minRoePct - 1e-9) return false;
    }
    if (maxEvSales !== null) {
      const evs = eligibleLocalMetricValue(localRow, "ev_sales", withReference);
      if (evs === null || evs > maxEvSales + 1e-9) return false;
    }
    const debt = reviewedDebtOf(localRow);
    if (maxNetDebtPct !== null) {
      const nde = debt && isFiniteNum(debt.net_debt_to_equity) ? debt.net_debt_to_equity : null;
      if (nde === null || nde * 100 > maxNetDebtPct + 1e-9) return false;
    }
    if (positiveOcf) {
      const ocf = debt && isFiniteNum(debt.operating_cash_flow_vnd) ? debt.operating_cash_flow_vnd : null;
      if (ocf === null || !(ocf > 0)) return false;
    }
    if (ocfHalfPbt) {
      const ocf = debt && isFiniteNum(debt.operating_cash_flow_vnd) ? debt.operating_cash_flow_vnd : null;
      const pbt = debt && isFiniteNum(debt.pbt_vnd) ? debt.pbt_vnd : null;
      if (ocf === null || pbt === null || !(pbt > 0) || ocf / pbt < 0.5 - 1e-9) return false;
    }
    if (minHistCagrPct !== null || steadyHist) {
      const hist = annualHistoryOf(localRow);
      if (minHistCagrPct !== null) {
        const cagr = hist && hist.revenueCagr !== null ? hist.revenueCagr : null;
        if (cagr === null || cagr * 100 < minHistCagrPct - 1e-9) return false;
      }
      if (steadyHist && !isAnnualHistorySteady(hist)) return false;
    }
    return true;
  }
  function localRowForTicker(rowsByTicker, ticker) {
    if (!rowsByTicker || typeof rowsByTicker !== "object") return null;
    return rowsByTicker[ticker] || rowsByTicker[String(ticker || "").trim().toUpperCase()] || null;
  }
  function localAnalysisSortValue(localRow, sortKey) {
    if (!localRow || typeof localRow !== "object") return null;
    if (sortKey === "ytd_growth") {
      const v = localRow.reviewed_revenue && localRow.reviewed_revenue.ytd_growth;
      return isFiniteNum(v) ? v : null;
    }
    if (sortKey === "ytd_gross_margin") {
      const v = localRow.reviewed_revenue && localRow.reviewed_revenue.ytd_gross_margin;
      return isFiniteNum(v) ? v : null;
    }
    if (sortKey === "pe_ttm" || sortKey === "roe_ttm" || sortKey === "ev_sales") {
      const v = localRow.metrics && localRow.metrics[sortKey] && localRow.metrics[sortKey].value;
      return isFiniteNum(v) ? v : null;
    }
    if (sortKey === "net_debt_to_equity") {
      const debt = reviewedDebtOf(localRow);
      return debt && isFiniteNum(debt.net_debt_to_equity) ? debt.net_debt_to_equity : null;
    }
    if (sortKey === "operating_cash_flow_vnd") {
      const debt = reviewedDebtOf(localRow);
      return debt && isFiniteNum(debt.operating_cash_flow_vnd) ? debt.operating_cash_flow_vnd : null;
    }
    if (sortKey === "annual_revenue_cagr") {
      const hist = annualHistoryOf(localRow);
      return hist && hist.revenueCagr !== null ? hist.revenueCagr : null;
    }
    return null;
  }
  function sortAnalysisRows(rows, rowsByTicker, sortKey, sortDir) {
    const list = Array.isArray(rows) ? rows.slice() : [];
    if (!sortKey || !LOCAL_ANALYSIS_SORT_KEYS.includes(sortKey) || (sortDir !== "asc" && sortDir !== "desc")) {
      return list.sort((a, b) => String(a.ticker || "").localeCompare(String(b.ticker || "")));
    }
    return list.sort((a, b) => {
      const av = localAnalysisSortValue(localRowForTicker(rowsByTicker, a.ticker), sortKey);
      const bv = localAnalysisSortValue(localRowForTicker(rowsByTicker, b.ticker), sortKey);
      if (av === null && bv === null) return String(a.ticker || "").localeCompare(String(b.ticker || ""));
      if (av === null) return 1;
      if (bv === null) return -1;
      if (av !== bv) return sortDir === "asc" ? av - bv : bv - av;
      return String(a.ticker || "").localeCompare(String(b.ticker || ""));
    });
  }
  function rankAnalysisRowsByQuery(rows, rowsByTicker, query) {
    const list = Array.isArray(rows) ? rows.slice() : [];
    if (!normalizeSearchText(query)) return list;
    return list.sort((a, b) => {
      const aName = localRowForTicker(rowsByTicker, a.ticker)?.company_name || "";
      const bName = localRowForTicker(rowsByTicker, b.ticker)?.company_name || "";
      const aRank = companyNameMatchRank(a.ticker, aName, query);
      const bRank = companyNameMatchRank(b.ticker, bName, query);
      const ra = aRank >= 0 ? aRank : 99;
      const rb = bRank >= 0 ? bRank : 99;
      if (ra !== rb) return ra - rb;
      return String(a.ticker || "").localeCompare(String(b.ticker || ""));
    });
  }
  function filterAndSortAnalysisRows(rows, localIndexResult, state, options) {
    const list = Array.isArray(rows) ? rows.slice() : [];
    const active = Boolean(isLocalSurface(options) && localIndexResult && localIndexResult.ok === true && localIndexResult.rowsByTicker);
    if (!active) return list;
    const s = state || {};
    const filtered = list.filter((rec) => matchesLocalAnalysisFilters(localRowForTicker(localIndexResult.rowsByTicker, rec.ticker), s.filters, rec));
    if (s.sortKey && LOCAL_ANALYSIS_SORT_KEYS.includes(s.sortKey) && (s.sortDir === "asc" || s.sortDir === "desc")) {
      return sortAnalysisRows(filtered, localIndexResult.rowsByTicker, s.sortKey, s.sortDir);
    }
    if (normalizeSearchText(s.query)) {
      return rankAnalysisRowsByQuery(filtered, localIndexResult.rowsByTicker, s.query);
    }
    return sortAnalysisRows(filtered, localIndexResult.rowsByTicker, s.sortKey, s.sortDir);
  }
  const LOCAL_ANALYSIS_VIEW_STORAGE_KEY = "stocklookup.analysis-table-view.v1";
  const LOCAL_ANALYSIS_VIEWS = Object.freeze(["compact", "full"]);
  const DEFAULT_LOCAL_ANALYSIS_VIEW = "compact";

  function normalizeLocalAnalysisView(value) {
    return value === "full" ? "full" : DEFAULT_LOCAL_ANALYSIS_VIEW;
  }
  function readLocalAnalysisView(storage) {
    try {
      const store = storage !== undefined ? storage : (typeof localStorage !== "undefined" ? localStorage : null);
      if (!store || typeof store.getItem !== "function") return DEFAULT_LOCAL_ANALYSIS_VIEW;
      const raw = store.getItem(LOCAL_ANALYSIS_VIEW_STORAGE_KEY);
      return raw === "full" || raw === "compact" ? raw : DEFAULT_LOCAL_ANALYSIS_VIEW;
    } catch (err) {
      return DEFAULT_LOCAL_ANALYSIS_VIEW;
    }
  }
  function writeLocalAnalysisView(view, storage) {
    const normalized = normalizeLocalAnalysisView(view);
    try {
      const store = storage !== undefined ? storage : (typeof localStorage !== "undefined" ? localStorage : null);
      if (!store || typeof store.setItem !== "function") return false;
      store.setItem(LOCAL_ANALYSIS_VIEW_STORAGE_KEY, normalized);
      return true;
    } catch (err) {
      return false;
    }
  }
  function analysisColumnCount(localActive, viewMode) {
    if (!localActive) return 6;
    return normalizeLocalAnalysisView(viewMode) === "compact"
      ? 2 + LOCAL_ANALYSIS_COLUMNS.length
      : 6 + LOCAL_ANALYSIS_COLUMNS.length;
  }
  const LOCAL_ANALYSIS_PRESETS = Object.freeze([
    {
      id: "cheap_real_profit",
      label: "Rẻ và có lãi thật",
      description: "P/E tối đa 10, dòng tiền kinh doanh ≥ 50% lợi nhuận trước thuế, nợ ròng/vốn tối đa 50%; sắp xếp P/E từ thấp đến cao.",
      filters: { maxPe: "10", ocfAtLeastHalfPbt: true, maxNetDebtToEquityPct: "50" },
      sortKey: "pe_ttm",
      sortDir: "asc",
    },
    {
      id: "growth_with_cash",
      label: "Tăng trưởng có dòng tiền",
      description: "Doanh thu tăng ít nhất 15%, dòng tiền kinh doanh ≥ 50% lợi nhuận trước thuế; sắp xếp tăng trưởng doanh thu từ cao đến thấp.",
      filters: { minRevenueGrowthPct: "15", ocfAtLeastHalfPbt: true },
      sortKey: "ytd_growth",
      sortDir: "desc",
    },
    {
      id: "cash_rich_low_debt",
      label: "Nhiều tiền, ít nợ",
      description: "Nợ ròng/vốn tối đa 0% (tiền ≥ nợ), ROE tối thiểu 10%; sắp xếp nợ ròng/vốn từ thấp đến cao.",
      filters: { maxNetDebtToEquityPct: "0", minRoePct: "10" },
      sortKey: "net_debt_to_equity",
      sortDir: "asc",
    },
    {
      id: "shrinking_revenue",
      label: "Doanh thu đang giảm",
      description: "Doanh thu tăng tối đa -10% (giảm ít nhất 10%); sắp xếp tăng trưởng doanh thu từ thấp đến cao.",
      filters: { maxRevenueGrowthPct: "-10" },
      sortKey: "ytd_growth",
      sortDir: "asc",
    },
    {
      id: "steady_multi_year",
      label: "Bền qua nhiều năm",
      description: "Có lãi và dòng tiền kinh doanh dương mọi năm (từ 3 năm đủ dữ liệu trở lên), ROE tối thiểu 10%; sắp xếp tăng trưởng doanh thu nhiều năm từ cao đến thấp.",
      filters: { steadyProfitAndOcf: true, minRoePct: "10" },
      sortKey: "annual_revenue_cagr",
      sortDir: "desc",
    },
  ]);
  const LOCAL_ANALYSIS_FILTER_META = Object.freeze([
    { key: "industry", label: "Ngành", param: "industry", clearValue: "", inputId: "ws-local-industry", kind: "select" },
    { key: "maxPe", label: "P/E tối đa", param: "pe", clearValue: "", inputId: "ws-local-max-pe", kind: "number", min: 0 },
    { key: "minRoePct", label: "ROE tối thiểu (%)", param: "roe", clearValue: "", inputId: "ws-local-min-roe", kind: "number" },
    { key: "maxEvSales", label: "EV/Doanh thu tối đa", param: "evs", clearValue: "", inputId: "ws-local-max-ev-sales", kind: "number", min: 0 },
    { key: "includeReference", label: "Lọc cả số ghi “Tham khảo”", param: "ref", clearValue: false, inputId: "ws-local-include-reference", kind: "check", relaxes: true },
    { key: "minRevenueGrowthPct", label: "Doanh thu tăng ít nhất (%)", param: "gmin", clearValue: "", inputId: "ws-local-min-growth", kind: "number" },
    { key: "maxRevenueGrowthPct", label: "Doanh thu tăng tối đa (%)", param: "gmax", clearValue: "", inputId: "ws-local-max-growth", kind: "number" },
    { key: "improvingGrossMargin", label: "Biên lãi gộp cải thiện", param: "gm", clearValue: false, inputId: "ws-local-improving-margin", kind: "check" },
    { key: "maxNetDebtToEquityPct", label: "Nợ ròng/Vốn tối đa (%)", param: "nde", clearValue: "", inputId: "ws-local-max-net-debt-equity", kind: "number" },
    { key: "positiveOperatingCashFlow", label: "Dòng tiền kinh doanh dương", param: "ocf", clearValue: false, inputId: "ws-local-positive-ocf", kind: "check" },
    { key: "ocfAtLeastHalfPbt", label: "Dòng tiền kinh doanh ≥ 50% lợi nhuận trước thuế", param: "ocfp", clearValue: false, inputId: "ws-local-ocf-half-pbt", kind: "check" },
    { key: "minAnnualRevenueCagrPct", label: "Tăng trưởng DT nhiều năm tối thiểu (%/năm)", param: "hcg", clearValue: "", inputId: "ws-local-min-hist-cagr", kind: "number" },
    { key: "steadyProfitAndOcf", label: "Có lãi và dòng tiền kinh doanh dương mọi năm", param: "hst", clearValue: false, inputId: "ws-local-hist-steady", kind: "check" },
  ]);
  const LOCAL_ANALYSIS_QUERY_KEYS = Object.freeze(
    LOCAL_ANALYSIS_FILTER_META.map((m) => m.param).concat(["sort", "dir"])
  );
  function defaultLocalAnalysisFilters(industry) {
    return {
      industry: typeof industry === "string" ? industry : "",
      minRevenueGrowthPct: "",
      maxRevenueGrowthPct: "",
      improvingGrossMargin: false,
      includeReference: false,
      maxPe: "",
      minRoePct: "",
      maxEvSales: "",
      maxNetDebtToEquityPct: "",
      positiveOperatingCashFlow: false,
      ocfAtLeastHalfPbt: false,
      minAnnualRevenueCagrPct: "",
      steadyProfitAndOcf: false,
    };
  }
  function parseQueryNumber(raw, opts) {
    if (typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    if (!/^[+-]?(?:\d+(?:[.,]\d*)?|\.\d+)$/.test(trimmed)) return "";
    const normalized = trimmed.replace(",", ".");
    const n = Number(normalized);
    if (!Number.isFinite(n)) return "";
    if (opts && isFiniteNum(opts.min) && n < opts.min) return "";
    return Object.is(n, -0) ? "0" : String(n);
  }
  function parseQueryBool(raw) {
    if (typeof raw !== "string") return false;
    const low = raw.trim().toLowerCase();
    return low === "1" || low === "true";
  }
  function localAnalysisStateFromQuery(search, industries) {
    const filters = defaultLocalAnalysisFilters("");
    let sortKey = "";
    let sortDir = "";
    let params;
    try {
      params = search instanceof URLSearchParams ? search : new URLSearchParams(String(search || ""));
    } catch (_) {
      return { filters, sortKey, sortDir };
    }
    const rawInd = params.get("industry");
    filters.industry = resolveIndustryFromQuery(rawInd, industries);
    for (let i = 0; i < LOCAL_ANALYSIS_FILTER_META.length; i++) {
      const meta = LOCAL_ANALYSIS_FILTER_META[i];
      if (meta.key === "industry") continue;
      const raw = params.get(meta.param);
      if (meta.kind === "number") {
        filters[meta.key] = parseQueryNumber(raw, { min: meta.min });
      } else if (meta.kind === "check") {
        filters[meta.key] = parseQueryBool(raw);
      }
    }
    const rawSort = (params.get("sort") || "").trim();
    const rawDir = (params.get("dir") || "").trim().toLowerCase();
    if (LOCAL_ANALYSIS_SORT_KEYS.includes(rawSort) && (rawDir === "asc" || rawDir === "desc")) {
      sortKey = rawSort;
      sortDir = rawDir;
    }
    return { filters, sortKey, sortDir };
  }
  function applyLocalAnalysisParamsToUrl(urlOrString, state) {
    const url = urlOrString instanceof URL ? new URL(urlOrString.toString()) : new URL(String(urlOrString));
    const s = state && typeof state === "object" ? state : {};
    const f = s.filters && typeof s.filters === "object" ? s.filters : {};
    for (let i = 0; i < LOCAL_ANALYSIS_FILTER_META.length; i++) {
      const meta = LOCAL_ANALYSIS_FILTER_META[i];
      if (meta.key === "industry") {
        const clean = typeof f.industry === "string" ? f.industry.trim() : "";
        if (clean) url.searchParams.set("industry", clean);
        else url.searchParams.delete("industry");
      } else if (meta.kind === "number") {
        const parsed = parseQueryNumber(String(f[meta.key] ?? ""), { min: meta.min });
        if (parsed !== "") url.searchParams.set(meta.param, parsed);
        else url.searchParams.delete(meta.param);
      } else if (meta.kind === "check") {
        if (f[meta.key]) url.searchParams.set(meta.param, "1");
        else url.searchParams.delete(meta.param);
      }
    }
    if (s.sortKey && LOCAL_ANALYSIS_SORT_KEYS.includes(s.sortKey) && (s.sortDir === "asc" || s.sortDir === "desc")) {
      url.searchParams.set("sort", s.sortKey);
      url.searchParams.set("dir", s.sortDir);
    } else {
      url.searchParams.delete("sort");
      url.searchParams.delete("dir");
    }
    return url;
  }
  function matchingLocalPresetId(filters, sortKey, sortDir) {
    const f = filters && typeof filters === "object" ? filters : {};
    for (let i = 0; i < LOCAL_ANALYSIS_PRESETS.length; i++) {
      const preset = LOCAL_ANALYSIS_PRESETS[i];
      if (sortKey !== preset.sortKey || sortDir !== preset.sortDir) continue;
      let ok = true;
      for (let j = 0; j < LOCAL_ANALYSIS_FILTER_META.length; j++) {
        const meta = LOCAL_ANALYSIS_FILTER_META[j];
        if (meta.key === "industry") continue;
        const expected = Object.prototype.hasOwnProperty.call(preset.filters, meta.key)
          ? preset.filters[meta.key]
          : meta.clearValue;
        const actual = f[meta.key];
        if (meta.kind === "check") {
          if (Boolean(actual) !== Boolean(expected)) { ok = false; break; }
        } else if (meta.kind === "number") {
          const expNum = parseOptionalNumber(expected);
          const actNum = parseOptionalNumber(actual);
          if (expNum === null && actNum === null) continue;
          if (expNum === null || actNum === null || Math.abs(actNum - expNum) > 1e-9) { ok = false; break; }
        }
      }
      if (ok) return preset.id;
    }
    return "";
  }
  function applyLocalPresetToState(presetId, currentFilters, currentSortKey, currentSortDir) {
    const keepIndustry = currentFilters && typeof currentFilters.industry === "string" ? currentFilters.industry : "";
    const activeId = matchingLocalPresetId(currentFilters, currentSortKey, currentSortDir);
    const preset = LOCAL_ANALYSIS_PRESETS.find((p) => p.id === presetId);
    if (!preset || activeId === presetId) {
      return { filters: defaultLocalAnalysisFilters(keepIndustry), sortKey: "", sortDir: "", activePresetId: "" };
    }
    const nextFilters = defaultLocalAnalysisFilters(keepIndustry);
    Object.keys(preset.filters).forEach((k) => {
      if (Object.prototype.hasOwnProperty.call(nextFilters, k)) nextFilters[k] = preset.filters[k];
    });
    return { filters: nextFilters, sortKey: preset.sortKey, sortDir: preset.sortDir, activePresetId: preset.id };
  }
  function isLocalFilterActive(filters, meta) {
    if (!filters || !meta) return false;
    if (meta.key === "industry") return typeof filters.industry === "string" && filters.industry.trim() !== "";
    if (meta.kind === "number") return parseOptionalNumber(filters[meta.key]) !== null;
    if (meta.kind === "check") return Boolean(filters[meta.key]);
    return false;
  }
  function suggestLocalFilterRemoval(baseRows, rowsByTicker, filters) {
    const list = Array.isArray(baseRows) ? baseRows : [];
    const f = filters && typeof filters === "object" ? filters : {};
    let best = null;
    for (let i = 0; i < LOCAL_ANALYSIS_FILTER_META.length; i++) {
      const meta = LOCAL_ANALYSIS_FILTER_META[i];
      if (meta.relaxes || !isLocalFilterActive(f, meta)) continue;
      const relaxed = Object.assign({}, f, { [meta.key]: meta.clearValue });
      let count = 0;
      for (let j = 0; j < list.length; j++) {
        const rec = list[j];
        if (matchesLocalAnalysisFilters(localRowForTicker(rowsByTicker, rec.ticker), relaxed, rec)) count++;
      }
      if (count > 0 && (!best || count > best.count)) {
        best = { key: meta.key, label: meta.label, count };
      }
    }
    return best;
  }
  function roundPlainNumber(value, digits) {
    if (!isFiniteNum(value)) return null;
    const factor = Math.pow(10, digits);
    const rounded = Math.round(value * factor) / factor;
    return Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  }
  function csvSafeCell(value) {
    if (value === null || value === undefined) return "";
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return "";
      return String(Object.is(value, -0) ? 0 : value);
    }
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  }
  function companyNameForLocalRow(localRow, card) {
    const sources = [localRow, card];
    for (let i = 0; i < sources.length; i++) {
      const src = sources[i];
      if (!src || typeof src !== "object") continue;
      const candidates = [src.company_name, src.company, src.name];
      for (let j = 0; j < candidates.length; j++) {
        if (typeof candidates[j] === "string" && candidates[j].trim()) return candidates[j].trim();
      }
    }
    return "";
  }
  function buildLocalAnalysisCsv(rows, localIndexResult, options) {
    const list = Array.isArray(rows) ? rows : [];
    const rowsByTicker = (localIndexResult && localIndexResult.rowsByTicker) || {};
    const opts = options && typeof options === "object" ? options : {};
    const cards = opts.cards && typeof opts.cards === "object" ? opts.cards : {};
    const dataDate = (localIndexResult && typeof localIndexResult.session === "string" && localIndexResult.session.trim())
      || (typeof opts.session === "string" ? opts.session.trim() : "");
    const header = [
      "Mã",
      "Công ty",
      "Ngành",
      "P/E",
      "ROE (%)",
      "Doanh thu 9T (%)",
      "Biên lãi gộp (%)",
      "EV/Doanh thu",
      "Nợ ròng/Vốn (%)",
      "Dòng tiền KD (tỷ VND)",
      "Tăng trưởng nhiều năm (%/năm)",
      "Năm đầu",
      "Năm cuối",
      "Năm có lãi",
      "Năm dòng tiền KD dương",
      "Ngày dữ liệu",
      "Ghi chú",
    ];
    const lines = [header.map(csvSafeCell).join(",")];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      if (!rec || typeof rec !== "object") continue;
      const ticker = String(rec.ticker || "").trim();
      const localRow = localRowForTicker(rowsByTicker, ticker);
      const card = cards[ticker] || cards[ticker.toUpperCase()] || null;
      const metrics = localRow && localRow.metrics && typeof localRow.metrics === "object" ? localRow.metrics : {};
      const rev = localRow && localRow.reviewed_revenue && typeof localRow.reviewed_revenue === "object" ? localRow.reviewed_revenue : {};
      const debt = reviewedDebtOf(localRow) || {};
      const hist = annualHistoryOf(localRow);
      const pe = metrics.pe_ttm && isFiniteNum(metrics.pe_ttm.value) ? metrics.pe_ttm : null;
      const roe = metrics.roe_ttm && isFiniteNum(metrics.roe_ttm.value) ? metrics.roe_ttm : null;
      const evs = metrics.ev_sales && isFiniteNum(metrics.ev_sales.value) ? metrics.ev_sales : null;
      const refLabels = [];
      if (pe && pe.screen_eligible !== true) refLabels.push("P/E");
      if (roe && roe.screen_eligible !== true) refLabels.push("ROE");
      if (evs && evs.screen_eligible !== true) refLabels.push("EV/Doanh thu");
      const industry = localIndexIndustryLabel(localRow) || sectorDisplayLabel(rec.sector);
      const note = refLabels.length ? `Tham khảo: ${refLabels.join(", ")}` : "";
      const rowCells = [
        ticker,
        companyNameForLocalRow(localRow, card),
        industry,
        pe ? roundPlainNumber(pe.value, 4) : null,
        roe ? roundPlainNumber(roe.value * 100, 4) : null,
        isFiniteNum(rev.ytd_growth) ? roundPlainNumber(rev.ytd_growth * 100, 4) : null,
        isFiniteNum(rev.ytd_gross_margin) ? roundPlainNumber(rev.ytd_gross_margin * 100, 4) : null,
        evs ? roundPlainNumber(evs.value, 4) : null,
        isFiniteNum(debt.net_debt_to_equity) ? roundPlainNumber(debt.net_debt_to_equity * 100, 4) : null,
        isFiniteNum(debt.operating_cash_flow_vnd) ? roundPlainNumber(debt.operating_cash_flow_vnd / 1e9, 4) : null,
        hist && hist.revenueCagr !== null ? roundPlainNumber(hist.revenueCagr * 100, 4) : null,
        hist ? hist.firstYear : null,
        hist ? hist.lastYear : null,
        hist && hist.profitYears !== null ? formatLocalYearRatio(hist.profitYears, hist.profitKnownYears) : null,
        hist && hist.cashFlowPositiveYears !== null ? formatLocalYearRatio(hist.cashFlowPositiveYears, hist.cashFlowKnownYears) : null,
        dataDate,
        note,
      ];
      lines.push(rowCells.map(csvSafeCell).join(","));
    }
    return `\uFEFF${lines.join("\r\n")}`;
  }
  function localAnalysisCsvFilename(session) {
    const clean = String(session || "").trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
    return clean ? `danh-sach-loc-${clean}.csv` : "danh-sach-loc.csv";
  }
  function analysisEmptyRowHtml(localActive, viewMode, suggestion, historyMeta) {
    const colspan = analysisColumnCount(localActive, viewMode);
    const histCount = historyMeta && historyMeta.active === true && isFiniteNum(historyMeta.withHistoryCount)
      ? Math.max(0, Math.round(historyMeta.withHistoryCount))
      : null;
    const histHint = localActive && histCount !== null
      ? `<div class="ws-local-empty-history mt-1" data-empty-history-count="${escHtml(String(histCount))}">Hiện có ${escHtml(histCount.toLocaleString("vi-VN"))} công ty có dữ liệu nhiều năm.</div>`
      : "";
    if (localActive && suggestion && suggestion.key && isFiniteNum(suggestion.count) && suggestion.count > 0) {
      const label = String(suggestion.label || "");
      const countText = Math.round(suggestion.count).toLocaleString("vi-VN");
      return `<tr data-analysis-empty="true"><td colspan="${colspan}" class="cockpit-note text-center py-3"><div>Không có công ty nào khớp bộ lọc hiện tại.</div>${histHint}<div class="ws-local-empty-suggestion mt-2" data-empty-suggestion="true"><span>Nếu bỏ bộ lọc <strong>${escHtml(label)}</strong> sẽ có ${escHtml(countText)} công ty phù hợp.</span> <button type="button" class="btn btn-sm btn-outline-light ws-local-remove-filter-btn" data-remove-local-filter="${escHtml(suggestion.key)}">Bỏ bộ lọc ${escHtml(label)}</button></div></td></tr>`;
    }
    return `<tr data-analysis-empty="true"><td colspan="${colspan}" class="cockpit-note text-center py-3"><div>Không có công ty nào khớp bộ lọc hiện tại.</div>${histHint}</td></tr>`;
  }
  function compactDecisionFullText(rec) {
    const postureCard = {
      research_action_posture: rec.posture === "UNAVAILABLE" ? null : rec.posture,
      evidence_currency: rec.evidence_currency,
      position_context: rec.position_context,
    };
    const parts = [actionPostureLabel(postureCard)];
    if (rec.evidence_currency) {
      const evLabel = evidenceCurrencyLabel(rec.evidence_currency);
      if (evLabel && !parts.includes(evLabel)) parts.push(evLabel);
    }
    if (rec.stance && rec.stance !== "UNAVAILABLE") {
      parts.push(`Sàng lọc nghiên cứu (phụ): ${researchScreenLabel({ research_stance: rec.stance, evidence_currency: rec.evidence_currency })}`);
    }
    return parts.join(" · ");
  }
  function compactDecisionCellHtml(rec) {
    const postureCard = {
      research_action_posture: rec.posture === "UNAVAILABLE" ? null : rec.posture,
      evidence_currency: rec.evidence_currency,
      position_context: rec.position_context,
    };
    const label = actionPostureLabel(postureCard);
    const fullTitle = compactDecisionFullText(rec);
    const raw = postureCard.research_action_posture || "UNAVAILABLE";
    const violating = evidenceCurrencyClass(rec.evidence_currency) === "NO_CURRENT_EVIDENCE" && raw === "WAIT_FOR_CONFIRMATION";
    const vf = getValueFormat();
    const tone = violating ? "neutral" : ((vf && typeof vf.getSemanticTone === "function") ? vf.getSemanticTone(raw, "research_action_posture") : "neutral");
    return `<td class="ws-compact-decision-cell" data-analysis-col="decision" title="${escHtml(fullTitle)}"><span class="cockpit-state tone-${tone} ws-action-posture ws-compact-decision-pill" data-action-posture="${escHtml(raw)}" data-tone="${tone}"${violating ? ' data-contract-violation="NO_CURRENT_EVIDENCE_WAIT"' : ""} title="${escHtml(fullTitle)}">${escHtml(label)}</span></td>`;
  }
  function formatLocalMatchCount(count) {
    const n = isFiniteNum(count) ? Math.max(0, Math.round(count)) : 0;
    return `${n.toLocaleString("vi-VN")} công ty phù hợp`;
  }
  function analysisHeadHtml(localActive, sortKey, sortDir, viewMode) {
    const base = '<th class="sticky-col">Mã</th><th>Quyết định</th><th>Cơ bản</th><th>Định giá</th><th>Kỹ thuật</th><th>Bằng chứng</th>';
    if (!localActive) return base;
    const compact = normalizeLocalAnalysisView(viewMode) === "compact";
    const extra = LOCAL_ANALYSIS_COLUMNS.map((col) => {
      const isActive = sortKey === col.key && (sortDir === "asc" || sortDir === "desc");
      const ariaSort = isActive ? (sortDir === "asc" ? "ascending" : "descending") : "none";
      const arrow = isActive ? (sortDir === "asc" ? "▲" : "▼") : "⇅";
      return `<th class="text-end" scope="col" aria-sort="${escHtml(ariaSort)}" data-local-col-head="${escHtml(col.key)}"><button type="button" class="ws-sort-btn${isActive ? " is-active" : ""}" data-local-sort="${escHtml(col.key)}" aria-label="${escHtml(`Sắp xếp theo ${col.label}`)}">${escHtml(col.label)} <span class="ws-sort-arrow" aria-hidden="true">${escHtml(arrow)}</span></button></th>`;
    }).join("");
    if (compact) {
      return `<th class="sticky-col">Mã</th>${extra}<th data-analysis-col-head="decision">Quyết định</th>`;
    }
    return base.replace("</th>", () => "</th>" + extra);
  }
  function analysisLocalCellsHtml(localRow) {
    const rev = localRow && localRow.reviewed_revenue && typeof localRow.reviewed_revenue === "object"
      ? localRow.reviewed_revenue : null;
    const growth = rev && isFiniteNum(rev.ytd_growth) ? rev.ytd_growth : null;
    const growthText = formatLocalRevenueGrowth(growth);
    const growthCls = growth === null ? "cockpit-note" : (growth > 0 ? "val-pos" : growth < 0 ? "val-neg" : "");
    const gm = formatLocalGrossMargin(rev ? rev.ytd_gross_margin : null, rev ? rev.prior_ytd_gross_margin : null);
    const gmDeltaCls = gm.deltaPp === null ? "" : (gm.deltaPp > 0 ? "val-pos" : gm.deltaPp < 0 ? "val-neg" : "");
    const gmDeltaHtml = gm.deltaText ? `<div class="cockpit-note ${gmDeltaCls}">${escHtml(gm.deltaText)}</div>` : "";
    const evs = formatLocalEvSales(localRow && localRow.metrics ? localRow.metrics.ev_sales : null);
    const metrics = localRow && localRow.metrics ? localRow.metrics : {};
    const debt = reviewedDebtOf(localRow);
    const nde = formatLocalNetDebtToEquity(debt ? debt.net_debt_to_equity : null);
    const ndeNoteHtml = nde.note ? `<div class="cockpit-note">${escHtml(nde.note)}</div>` : "";
    const ocf = formatLocalOperatingCashFlow(debt ? debt.operating_cash_flow_vnd : null, debt ? debt.flow_months : null);
    const ocfNoteHtml = ocf.note ? `<div class="cockpit-note">${escHtml(ocf.note)}</div>` : "";
    const hist = annualHistoryOf(localRow);
    const histCagr = formatLocalAnnualCagr(hist ? hist.revenueCagr : null, hist ? hist.firstYear : null, hist ? hist.lastYear : null);
    const histRangeHtml = !histCagr.missing && histCagr.rangeText ? `<div class="cockpit-note">${escHtml(histCagr.rangeText)}</div>` : "";
    return localMetricCellHtml("pe_ttm", formatLocalMetric(metrics.pe_ttm, 1, 1, ""))
      + localMetricCellHtml("roe_ttm", formatLocalMetric(metrics.roe_ttm, 1, 100, "%"))
      + `<td class="text-end ws-num-cell" data-local-col="ytd_growth"><span class="${growthCls}">${escHtml(growthText)}</span></td>`
      + `<td class="text-end ws-num-cell" data-local-col="ytd_gross_margin"><span class="${gm.missing ? "cockpit-note" : ""}">${escHtml(gm.valueText)}</span>${gmDeltaHtml}</td>`
      + localMetricCellHtml("ev_sales", evs)
      + `<td class="text-end ws-num-cell" data-local-col="net_debt_to_equity"${nde.cashRich ? ' data-cash-rich="true"' : ""}><span class="${nde.missing ? "cockpit-note" : ""}">${escHtml(nde.valueText)}</span>${ndeNoteHtml}</td>`
      + `<td class="text-end ws-num-cell" data-local-col="operating_cash_flow_vnd"${ocf.flowMonths ? ` data-flow-months="${escHtml(String(ocf.flowMonths))}"` : ""}><span class="${ocf.missing ? "cockpit-note" : ""}">${escHtml(ocf.valueText)}</span>${ocfNoteHtml}</td>`
      + `<td class="text-end ws-num-cell" data-local-col="annual_revenue_cagr"><span class="${histCagr.missing ? "cockpit-note" : ""}">${escHtml(histCagr.valueText)}</span>${histRangeHtml}</td>`;
  }
  function analysisLocalControlsHtml(matchCount, viewMode, options) {
    const currentView = normalizeLocalAnalysisView(viewMode);
    const isCompact = currentView === "compact";
    const opts = options && typeof options === "object" ? options : {};
    const industries = Array.isArray(opts.industries) ? opts.industries : [];
    const selectedIndustry = typeof opts.selectedIndustry === "string" ? opts.selectedIndustry.trim() : "";
    const selectedKey = selectedIndustry.toLowerCase();
    const overviewHtml = industries.length
      ? `<details class="ws-industry-overview" id="ws-local-industry-overview" data-industry-overview="true"><summary class="ws-industry-overview-summary">Các ngành đang ở mức nào</summary><div class="ws-industry-overview-body" id="ws-local-industry-overview-body"></div></details>`
      : "";
    const activePresetId = typeof opts.activePresetId === "string"
      ? opts.activePresetId
      : matchingLocalPresetId(opts.filters, opts.sortKey, opts.sortDir);
    const activePreset = LOCAL_ANALYSIS_PRESETS.find((p) => p.id === activePresetId) || null;
    const presetsHtml = `<div class="ws-local-presets" data-local-presets="true">
      <div class="ws-local-presets-row" role="group" aria-labelledby="ws-local-presets-label">
        <span id="ws-local-presets-label" class="ws-local-presets-label">Câu hỏi có sẵn</span>
        ${LOCAL_ANALYSIS_PRESETS.map((p) => {
          const isAct = activePreset && activePreset.id === p.id;
          return `<button type="button" class="btn btn-sm ws-local-preset-btn${isAct ? " is-active" : ""}" data-local-preset="${escHtml(p.id)}" aria-pressed="${isAct ? "true" : "false"}">${escHtml(p.label)}</button>`;
        }).join("")}
      </div>
      <p id="ws-local-preset-desc" class="cockpit-note ws-local-preset-desc mb-0"${activePreset ? "" : " hidden"}>${activePreset ? escHtml(activePreset.description) : ""}</p>
    </div>`;
    const industryBarHtml = industries.length
      ? `<div class="ws-local-industry-bar" data-local-filter-group="industry"><label class="ws-local-field ws-local-industry-field" for="ws-local-industry"><span>Ngành</span><select id="ws-local-industry" class="form-select form-select-sm"><option value="">Tất cả ngành</option>${industries.map((ind) => {
          const isSel = selectedKey && ind.key === selectedKey;
          return `<option value="${escHtml(ind.label)}"${isSel ? " selected" : ""}>${escHtml(`${ind.label} (${ind.count.toLocaleString("vi-VN")})`)}</option>`;
        }).join("")}</select></label></div>`
      : "";
    return `<div class="ws-local-screen" data-local-screen="true">
      ${overviewHtml}
      ${presetsHtml}
      ${industryBarHtml}
      <div class="ws-local-screen-groups">
        <fieldset class="ws-local-group" data-local-filter-group="valuation">
          <legend class="ws-local-group-title">Định giá</legend>
          <div class="ws-local-screen-fields">
            <label class="ws-local-field" for="ws-local-max-pe"><span>P/E tối đa</span><input id="ws-local-max-pe" type="number" step="any" min="0" class="form-control form-control-sm" placeholder="VD: 15"></label>
            <label class="ws-local-field" for="ws-local-min-roe"><span>ROE tối thiểu (%)</span><input id="ws-local-min-roe" type="number" step="any" class="form-control form-control-sm" placeholder="VD: 15"></label>
            <label class="ws-local-field" for="ws-local-max-ev-sales"><span>EV/Doanh thu tối đa</span><input id="ws-local-max-ev-sales" type="number" step="any" min="0" class="form-control form-control-sm" placeholder="VD: 3"></label>
            <label class="ws-local-check" for="ws-local-include-reference"><input id="ws-local-include-reference" type="checkbox"><span>Lọc cả số ghi “Tham khảo”</span></label>
          </div>
        </fieldset>
        <fieldset class="ws-local-group" data-local-filter-group="growth">
          <legend class="ws-local-group-title">Tăng trưởng</legend>
          <div class="ws-local-screen-fields">
            <label class="ws-local-field" for="ws-local-min-growth"><span>Doanh thu tăng ít nhất (%)</span><input id="ws-local-min-growth" type="number" step="any" class="form-control form-control-sm" placeholder="VD: 15"></label>
            <label class="ws-local-field" for="ws-local-max-growth"><span>Doanh thu tăng tối đa (%)</span><input id="ws-local-max-growth" type="number" step="any" class="form-control form-control-sm" placeholder="VD: -10"></label>
            <label class="ws-local-check" for="ws-local-improving-margin"><input id="ws-local-improving-margin" type="checkbox"><span>Biên lãi gộp cải thiện</span></label>
          </div>
        </fieldset>
        <fieldset class="ws-local-group" data-local-filter-group="debt">
          <legend class="ws-local-group-title">Nợ và dòng tiền</legend>
          <div class="ws-local-screen-fields">
            <label class="ws-local-field" for="ws-local-max-net-debt-equity"><span>Nợ ròng/Vốn tối đa (%)</span><input id="ws-local-max-net-debt-equity" type="number" step="any" class="form-control form-control-sm" placeholder="VD: 50"></label>
            <label class="ws-local-check" for="ws-local-positive-ocf"><input id="ws-local-positive-ocf" type="checkbox"><span>Dòng tiền kinh doanh dương</span></label>
            <label class="ws-local-check" for="ws-local-ocf-half-pbt"><input id="ws-local-ocf-half-pbt" type="checkbox"><span>Dòng tiền kinh doanh ≥ 50% lợi nhuận trước thuế</span></label>
          </div>
          <p class="cockpit-note mb-0 mt-1">Tiền gồm cả tiền gửi ngắn hạn, và có thể có tiền khách hàng trả trước.</p>
        </fieldset>
        <fieldset class="ws-local-group" data-local-filter-group="history">
          <legend class="ws-local-group-title">Nhiều năm</legend>
          <div class="ws-local-screen-fields">
            <label class="ws-local-field" for="ws-local-min-hist-cagr"><span>Tăng trưởng DT nhiều năm tối thiểu (%/năm)</span><input id="ws-local-min-hist-cagr" type="number" step="any" class="form-control form-control-sm" placeholder="VD: 10"></label>
            <label class="ws-local-check" for="ws-local-hist-steady"><input id="ws-local-hist-steady" type="checkbox"><span>Có lãi và dòng tiền kinh doanh dương mọi năm</span></label>
          </div>
        </fieldset>
      </div>
      <div class="ws-local-screen-meta">
        <span id="ws-local-screen-count" class="badge-soft bs-blue" aria-live="polite">${escHtml(formatLocalMatchCount(matchCount))}</span>
        <button type="button" id="ws-local-screen-reset" class="btn btn-sm btn-outline-light">Đặt lại</button>
        <button type="button" id="ws-local-export-csv" class="btn btn-sm btn-outline-light">Tải danh sách (CSV)</button>
        <div class="ws-local-view-switch" role="group" aria-labelledby="ws-local-view-label" data-analysis-view-switch="true">
          <span id="ws-local-view-label" class="ws-local-view-label">Hiển thị</span>
          <div class="ws-local-view-group">
            <button type="button" id="ws-analysis-view-compact" class="ws-local-view-btn${isCompact ? " is-active" : ""}" data-analysis-view="compact" aria-pressed="${isCompact ? "true" : "false"}">Gọn</button>
            <button type="button" id="ws-analysis-view-full" class="ws-local-view-btn${!isCompact ? " is-active" : ""}" data-analysis-view="full" aria-pressed="${!isCompact ? "true" : "false"}">Đầy đủ</button>
          </div>
        </div>
        <span class="cockpit-note ws-local-screen-note">${escHtml(LOCAL_ANALYSIS_READING_NOTE)}</span>
      </div>
    </div>`;
  }
  function analysisRowHtml(rec, localOptions) {
    const localActive = Boolean(localOptions && localOptions.localActive);
    const localRow = localActive ? (localOptions.localRow || null) : null;
    const extraCells = localActive ? analysisLocalCellsHtml(localRow) : "";
    const indexIndustry = localActive ? localIndexIndustryLabel(localRow) : "";
    const companyFull = localActive && localRow && typeof localRow.company_name === "string"
      ? localRow.company_name.trim()
      : "";
    const companyShort = companyFull ? shortCompanyName(companyFull) : "";
    const companyNameHtml = companyShort
      ? `<div class="cockpit-note ws-ticker-company" data-local-company-name="true" title="${escHtml(companyFull)}">${escHtml(companyShort)}</div>`
      : "";
    const sectorHtml = indexIndustry
      ? `<span data-local-industry="${escHtml(indexIndustry)}">${escHtml(indexIndustry)}</span>`
      : sectorDisplayHtml(rec.sector);
    if (localActive && normalizeLocalAnalysisView(localOptions.viewMode) === "compact") {
      const sectorTitle = indexIndustry || sectorDisplayLabel(rec.sector);
      return `<tr data-ticker="${escHtml(rec.ticker)}" style="cursor: pointer;"><td class="sticky-col"><button type="button" class="btn btn-link p-0 ws-ticker-link fw-bold font-monospace text-start" data-select-ticker="${escHtml(rec.ticker)}">${escHtml(rec.ticker)}</button>${companyNameHtml}<div class="cockpit-note ws-ticker-sector" title="${escHtml(sectorTitle)}">${sectorHtml}</div></td>${extraCells}${compactDecisionCellHtml(rec)}</tr>`;
    }
    return `<tr data-ticker="${escHtml(rec.ticker)}" style="cursor: pointer;"><td class="sticky-col"><button type="button" class="btn btn-link p-0 ws-ticker-link fw-bold font-monospace text-start" data-select-ticker="${escHtml(rec.ticker)}">${escHtml(rec.ticker)}</button>${companyNameHtml}<div class="cockpit-note">${sectorHtml}</div></td>${extraCells}<td>${actionPostureHtml({ research_action_posture: rec.posture === "UNAVAILABLE" ? null : rec.posture, evidence_currency: rec.evidence_currency, position_context: rec.position_context })}<div>${evidenceCurrencyHtml(rec.evidence_currency)}</div><div>${researchScreenHtml({ research_stance: rec.stance, evidence_currency: rec.evidence_currency })}</div></td><td>${pill(rec.fundamental, "fundamental_state")}</td><td>${pill(rec.valuation, "valuation_state")}</td><td>${pill(rec.tactical, "tactical_state")}</td><td>${analysisEvidenceHtml(rec)}</td></tr>`;
  }
  function analysisKpi(label, value) {
    return `<div class="cockpit-kpi"><div class="label">${escHtml(label)}</div><div class="value">${escHtml(value)}</div></div>`;
  }

  function getValueFormat() {
    if (typeof window !== "undefined" && window.VSValueFormat) return window.VSValueFormat;
    if (typeof require === "function") {
      try { return require("./value-format.js"); } catch (err) { return null; }
    }
    return null;
  }
  const OFFICIAL_SCOPE_REASON_VI = Object.freeze({
    FIRST_PARTY_CURRENT_HOSE_STOCK_MASTER_ROW: "có trong danh sách niêm yết của HOSE",
    FIRST_PARTY_CURRENT_HNX_OR_UPCOM_STOCK_LIST_ROW: "có trong danh sách của HNX hoặc UPCoM",
    DELISTED_OR_NO_LONGER_CURRENT: "đã hủy niêm yết hoặc không còn trong danh sách của sở",
    UNRESOLVED: "chưa rõ lý do",
  });

  function sectorDisplayHtml(value) {
    const vf = getValueFormat();
    if (vf && typeof vf.formatSectorLineage === "function") return `<span data-sector="${escHtml(value || "")}">${escHtml(vf.formatSectorLineage(value).label)}</span>`;
    return escHtml(value);
  }
  function sectorDisplayLabel(value) {
    const vf = getValueFormat();
    if (vf && typeof vf.formatSectorLineage === "function") return vf.formatSectorLineage(value).label;
    return String(value || "Chưa phân loại ngành");
  }
  function axisDisplayLabel(axis) {
    const vf = getValueFormat();
    if (vf && typeof vf.formatAxisLabel === "function") return vf.formatAxisLabel(axis) || axis;
    return axis;
  }
  function detailsHtml(payload, summary) {
    const vf = getValueFormat();
    if (vf && typeof vf.technicalDetailsHtml === "function") return vf.technicalDetailsHtml(payload, summary);
    return `<details class="vs-tech-details"><summary>${escHtml(summary || "Chi tiết kỹ thuật")}</summary><pre class="cockpit-code">${escHtml(JSON.stringify(payload ?? {}, null, 2))}</pre></details>`;
  }
  function provenanceBlock(identity) {
    const vf = getValueFormat();
    if (vf && typeof vf.provenanceHtml === "function") return vf.provenanceHtml(identity);
    return identity ? detailsHtml(identity, "Chi tiết dữ liệu") : "";
  }
  function conditionHeadline(obj) {
    if (!obj || typeof obj !== "object") {
      return { raw: "", label: formatWorkspaceState("", "rule_condition") };
    }
    const candidates = [obj.boundary_type, obj.trigger_type, obj.comparison_operator];
    const vf = getValueFormat();
    for (let i = 0; i < candidates.length; i++) {
      const raw = candidates[i];
      if (!raw) continue;
      if (vf && typeof vf.formatDomainState === "function") {
        const formatted = vf.formatDomainState(raw, "rule_condition");
        if (formatted.known) return formatted;
      }
    }
    return {
      raw: obj.boundary_type || obj.trigger_type || obj.comparison_operator || "",
      label: formatWorkspaceState(obj.boundary_type || obj.trigger_type || "", "rule_condition"),
    };
  }
  function conditionVisibleHtml(obj, options) {
    if (!obj || typeof obj !== "object" || !Object.keys(obj).length) {
      return '<span class="cockpit-note">Chưa có dữ liệu / không có mục được giữ lại</span>';
    }
    const surface = resolvePublicationSurface(options);
    const headline = conditionHeadline(obj);
    const operator = obj.comparison_operator ? formatWorkspaceState(obj.comparison_operator, "rule_condition") : "";
    const direction = obj.direction ? formatWorkspaceState(obj.direction, "rule_condition") : "";
    const extra = [];
    if (operator && operator !== headline.label) extra.push(operator);
    if (direction && direction !== headline.label && direction !== operator) extra.push(direction);
    return `<div class="cockpit-condition" data-condition="${escHtml(headline.raw)}" title="${escHtml(headline.raw)}"><div>${escHtml(headline.label)}</div>${
      extra.map((line) => `<div class="cockpit-note">${escHtml(line)}</div>`).join("")
    }</div>${detailsHtml(sanitizePayloadForSurface(obj, surface), "Chi tiết kỹ thuật")}`;
  }
  function marketContextHtml(ctx) {
    if (!ctx || typeof ctx !== "object" || !Object.keys(ctx).length) {
      return '<span class="cockpit-note">Chưa có dữ liệu</span>';
    }
    const fieldLabels = {
      leadership_state: "Dẫn dắt ngành",
      market_relative_momentum_bucket: "Động lượng so với thị trường",
      sector_relative_momentum_bucket: "Động lượng so với ngành",
    };
    const lines = Object.entries(ctx).map(([key, value]) => {
      const field = fieldLabels[key] || key;
      const label = formatWorkspaceState(value, "data_fitness");
      return `<div class="cockpit-note">${escHtml(field)}: <span data-state="${escHtml(value)}" title="${escHtml(value)}">${escHtml(label)}</span></div>`;
    });
    return `${lines.join("")}${detailsHtml(ctx, "Chi tiết dữ liệu")}`;
  }
  // CSS.escape is a browser global, absent in this project's Node test harness (and in older
  // browsers) -- selector construction must not crash or fall back to unescaped interpolation
  // just because that global is missing. The fallback backslash-escapes every character outside
  // [a-zA-Z0-9_-] the same way CSS.escape does for attribute-selector-safe values like tickers.
  function cssEscapeSelector(v) {
    const s = String(v ?? "");
    if (typeof CSS !== "undefined" && CSS && typeof CSS.escape === "function") return CSS.escape(s);
    return s.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
  }
  function unavailableLabel(v) {
    return (v === null || v === undefined || v === "" ? "UNAVAILABLE" : v);
  }
  // Vietnamese-safe variant for values interpolated DIRECTLY into visible text (a count, a
  // session date) rather than routed through pill()/formatWorkspaceState's domain lookup --
  // unavailableLabel's "UNAVAILABLE" sentinel is correct there (every domain table maps it),
  // but shown raw here it would leak English (DASHBOARD_INVESTOR_FIRST_PRESENTATION_
  // SIMPLIFICATION_V1 Phase 21).
  function unavailableText(v) {
    return (v === null || v === undefined || v === "") ? "Chưa có dữ liệu" : v;
  }
  // Domain-aware tone contract (value-format.js DOMAIN_SPECIFIC_TONES / getSemanticTone) is the
  // single source of truth for pill color -- a raw keyword bucket here would re-introduce the
  // cross-domain collisions it was built to fix (e.g. TRIGGERED reading adverse in every domain,
  // when it is constructive for confirmation_state and adverse for invalidation_state).
  function pill(v, domain) {
    const raw = unavailableLabel(v);
    const label = domain ? formatWorkspaceState(raw, domain) : raw;
    const vf = getValueFormat();
    const tone = (vf && typeof vf.getSemanticTone === "function") ? vf.getSemanticTone(raw, domain) : "neutral";
    return `<span class="cockpit-state tone-${tone}" data-state="${escHtml(raw)}" data-tone="${tone}" title="${escHtml(raw)}">${escHtml(label)}</span>`;
  }
  function listHtml(values, domain) {
    return (Array.isArray(values) && values.length
      ? `<ul class="cockpit-list">${values.map((x) => {
          if (typeof x === "string") {
            if (!domain) return `<li>${escHtml(x)}</li>`;
            return `<li><span data-state="${escHtml(x)}" title="${escHtml(x)}">${escHtml(formatWorkspaceState(x, domain))}</span></li>`;
          }
          const raw = (x && (x.value || x.metric_or_state || x.source_dimension)) || "";
          const label = raw ? formatWorkspaceState(String(raw), domain || "rule_condition") : formatWorkspaceState("", "rule_condition");
          return `<li><span data-state="${escHtml(raw)}" title="${escHtml(raw)}">${escHtml(label)}</span>${detailsHtml(x, "Chi tiết kỹ thuật")}</li>`;
        }).join("")}</ul>`
      : '<span class="cockpit-note">Chưa có dữ liệu / không có mục được giữ lại</span>');
  }
  function kpiHtml(label, value, domain) {
    const inner = typeof value === "string" && value.indexOf("<span") === 0
      ? value
      : (typeof value === "string" ? pill(value, domain) : escHtml(unavailableLabel(value)));
    return `<div class="cockpit-kpi"><div class="label">${escHtml(label)}</div><div class="value">${inner}</div></div>`;
  }
  function supportingMethodsHtml(methods, options) {
    if (!methods || !methods.length) return '<span class="cockpit-note">Chưa có phương pháp định giá tương đối sẵn sàng hỗ trợ nhãn này.</span>';
    const local = isLocalSurface(options);
    return `${!local ? `<p class="cockpit-note" data-public-status-note="true">${escHtml(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}<table class="cockpit-table"><thead><tr><th>Phương pháp</th><th>Phân vị</th><th>Số đối sánh</th><th>Phần bù/chiết khấu so với trung vị nhóm</th></tr></thead><tbody>${
      methods.map((m) => `<tr><td>${escHtml(m.method)}</td><td>${local ? escHtml(m.percentile) : '<span class="cockpit-note" data-public-status-only="true">Chỉ hiện trạng thái</span>'}</td><td>${escHtml(m.peer_count)}</td><td>${local ? escHtml(m.premium_or_discount_to_peer_median) : '<span class="cockpit-note" data-public-status-only="true">Chỉ hiện trạng thái</span>'}</td></tr>`).join("")
    }</tbody></table>`;
  }

  // Diagnostic values are display-only Producer truth.  The helpers below intentionally do
  // not derive a valuation, peer cohort, trigger, or any authority: they only shape retained
  // additive fields for an owner-readable card.
  function hasRetainedValue(value) {
    if (typeof value === "number") return Number.isFinite(value);
    if (typeof value === "string") return value.trim() !== "";
    return false;
  }
  function formatDiagnosticNumber(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 }).format(value);
    }
    return String(value);
  }
  function diagnosticPill(raw, label, tone) {
    const vf = getValueFormat();
    const effectiveTone = tone || (vf && typeof vf.getSemanticTone === "function" ? vf.getSemanticTone(raw, "availability_state") : "neutral");
    return `<span class="cockpit-state tone-${escHtml(effectiveTone)}" data-state="${escHtml(raw)}" data-tone="${escHtml(effectiveTone)}" title="${escHtml(raw)}">${escHtml(label)}</span>`;
  }
  function diagnosticReasonLabel(raw) {
    const vf = getValueFormat();
    if (vf && typeof vf.formatDiagnosticReason === "function") return vf.formatDiagnosticReason(raw);
    return formatWorkspaceState(raw, "diagnostic_reason");
  }
  function diagnosticReasonHtml(raw) {
    return `<span data-state="${escHtml(raw)}" title="${escHtml(raw)}">${escHtml(diagnosticReasonLabel(raw))}</span>`;
  }
  function diagnosticValueHtml(method, options) {
    const local = isLocalSurface(options);
    const hasVal = hasRetainedValue(method && method.value) || Boolean(method && method.value_redacted_for_public === true);
    if (hasVal) {
      if (local && hasRetainedValue(method && method.value)) {
        return `<strong class="ws-diagnostic-value" data-retained-value="true">${escHtml(formatDiagnosticNumber(method.value))}</strong>`;
      }
      return '<span class="cockpit-note ws-diagnostic-value" data-public-status-only="true">Có dữ liệu nghiên cứu (chỉ hiện trạng thái)</span>';
    }
    const state = (method || {}).earnings_state || ((method || {}).status === "PE_NOT_MEANINGFUL" ? "PE_NOT_MEANINGFUL" : "");
    if (state) {
      return `<span class="ws-diagnostic-value" data-state="${escHtml(state)}" title="${escHtml(state)}">${escHtml(formatWorkspaceState(state, state === "PE_NOT_MEANINGFUL" ? "valuation_state" : "earnings_state"))}</span>`;
    }
    return '<span class="cockpit-note ws-diagnostic-value">Chưa có dữ liệu</span>';
  }
  function recordStatusBlob(record) {
    const source = record || {};
    return [
      source.status, source.fitness, source.research_fitness, source.share_basis, source.method,
      source.availability_state, source.display_state, source.evidence_fitness, source.freshness_status,
    ].filter((part) => part !== null && part !== undefined && part !== "").join(" ").toUpperCase();
  }

  // Producer status stays the visible status. A proxy or blocked label never becomes READY.
  function financialStatusLabel(record) {
    const source = record || {};
    const tokens = [source.status, source.display_state, source.availability_state]
      .filter((part) => part !== null && part !== undefined && part !== "")
      .map((part) => String(part).toUpperCase());
    if (tokens.includes("NOT_APPLICABLE")) return { label: "Không áp dụng", tone: "neutral", kind: "not_applicable" };
    if (tokens.some((token) => token === "BLOCKED" || token === "INPUT_BLOCKED" || token.includes("BLOCKED"))) {
      return { label: "Bị chặn", tone: "adverse", kind: "blocked" };
    }
    const blob = recordStatusBlob(source);
    if (blob.includes("PROXY")) return { label: "Proxy nghiên cứu", tone: "info", kind: "proxy" };
    if (blob.includes("STALE")) return { label: "Đã cũ", tone: "watch", kind: "stale" };
    if (tokens.includes("TEMPORARILY_UNAVAILABLE")) return { label: "Tạm chưa có dữ liệu", tone: "neutral", kind: "unavailable" };
    if (tokens.some((token) => token === "UNAVAILABLE" || token === "NOT_AVAILABLE" || token === "MISSING")) {
      return { label: "Chưa có dữ liệu", tone: "neutral", kind: "unavailable" };
    }
    if (tokens.includes("INSUFFICIENT_DATA")) return { label: "Chưa đủ dữ liệu", tone: "neutral", kind: "insufficient" };
    return { label: "", tone: "neutral", kind: "published" };
  }

  function valuationAvailabilityHtml(method) {
    const classified = financialStatusLabel(method);
    if (classified.label) {
      const raw = (method && (method.status || method.availability_state || method.display_state)) || classified.kind;
      return diagnosticPill(raw, classified.label, classified.tone);
    }
    const availability = (method || {}).availability_state || "NOT_AVAILABLE";
    const blockers = (method || {}).blocker_reason_codes || [];
    const isBlockedWithoutValue = availability === "NOT_AVAILABLE" && !hasRetainedValue((method || {}).value)
      && (blockers.length || ["INPUT_BLOCKED", "BLOCKED", "NOT_APPLICABLE"].includes((method || {}).status));
    if (isBlockedWithoutValue) return diagnosticPill(availability, "Bị chặn", "adverse");
    if (availability === "AVAILABLE_QUALIFIED") return diagnosticPill(availability, formatWorkspaceState(availability, "availability_state"), "constructive");
    if (availability === "AVAILABLE_REFERENCE_ONLY") return diagnosticPill(availability, formatWorkspaceState(availability, "availability_state"), "watch");
    return diagnosticPill(availability, formatWorkspaceState(availability, "availability_state"), "neutral");
  }
  function diagnosticText(value, domain) {
    if (value === null || value === undefined || value === "") return "";
    const formatted = formatWorkspaceState(value, domain || "data_fitness");
    return `<span data-state="${escHtml(value)}" title="${escHtml(value)}">${escHtml(formatted)}</span>`;
  }
  function valuationPeerContextHtml(peer, options) {
    if (!peer || typeof peer !== "object" || !Object.keys(peer).length) return "";
    const local = isLocalSurface(options);
    const status = peer.status;
    const details = [];
    if (peer.peer_count != null) details.push(`Số đối sánh: ${formatDiagnosticNumber(peer.peer_count)}`);
    if (local && hasRetainedValue(peer.peer_median)) details.push(`Trung vị nhóm: ${formatDiagnosticNumber(peer.peer_median)}`);
    if (local && hasRetainedValue(peer.premium_or_discount_to_peer_median)) details.push(`Chênh lệch so với trung vị: ${formatDiagnosticNumber(peer.premium_or_discount_to_peer_median)}`);
    return `<div class="cockpit-note ws-diagnostic-context">Bối cảnh đối sánh: ${status ? diagnosticReasonHtml(status) : "Chưa có dữ liệu"}${details.length ? `<br>${escHtml(details.join(" · "))}` : ""}</div>`;
  }
  const VALUATION_METHOD_LABELS = Object.freeze({
    "P/E": "P/E",
    "P/E_TTM": "P/E · 12 tháng gần nhất",
    "P/E_REPORTED_PERIOD": "P/E · kỳ báo cáo · chỉ nghiên cứu",
    "P/S": "P/S",
    "P/S_TTM": "P/S · 12 tháng gần nhất",
    "P/S_REPORTED_PERIOD": "P/S · kỳ báo cáo · chỉ nghiên cứu",
    "P/B": "P/B",
    "P/B_CURRENT_RESEARCH": "P/B · nghiên cứu hiện tại",
    "P/B_OFFICIAL_RESEARCH": "P/B · nghiên cứu chính thức",
    "EV/EBITDA": "EV/EBITDA",
    "EV/EBITDA_CALC_READY": "EV/EBITDA · khả năng tính đã công bố",
    "EV/Sales": "EV/Doanh thu",
    "market_cap": "Vốn hóa",
  });

  function valuationMethodLabel(methodId) {
    return VALUATION_METHOD_LABELS[methodId] || methodId;
  }

  function valuationMethodHtml(methodId, method, options) {
    const surface = resolvePublicationSurface(options);
    const detail = method || {};
    const blockers = Array.isArray(detail.blocker_reason_codes) ? detail.blocker_reason_codes : [];
    const context = [];
    if (detail.period_basis) context.push(`Kỳ: ${formatWorkspaceState(detail.period_basis, "data_fitness")}`);
    if (detail.share_basis) context.push(`Cơ sở: ${formatWorkspaceState(detail.share_basis, "data_fitness")}`);
    if (detail.denominator_period_semantics) context.push(`Mẫu số: ${formatWorkspaceState(detail.denominator_period_semantics, "data_fitness")}`);
    const reporting = detail.reporting_basis;
    if (reporting && typeof reporting === "object" && reporting.time_basis) {
      context.push(`Cơ sở kỳ: ${formatWorkspaceState(reporting.time_basis, "data_fitness")}`);
    }
    return `<article class="ws-valuation-method" data-method="${escHtml(methodId)}">
      <div class="ws-valuation-method-head"><strong>${escHtml(valuationMethodLabel(methodId))}</strong>${valuationAvailabilityHtml(detail)}</div>
      <div class="ws-valuation-method-value">${diagnosticValueHtml(detail, options)}</div>
      ${valuationPeerContextHtml(detail.peer_relative, options)}
      ${context.length ? `<div class="cockpit-note ws-diagnostic-context">${escHtml(context.join(" · "))}</div>` : ""}
      ${blockers.length ? `<div class="cockpit-note ws-diagnostic-blocker">Thiếu/giới hạn: ${blockers.slice(0, 2).map(diagnosticReasonHtml).join(" · ")}${blockers.length > 2 ? " · …" : ""}</div>` : ""}
      ${detailsHtml(sanitizePayloadForSurface(detail, surface), "Chi tiết kỹ thuật phương pháp")}
    </article>`;
  }
  function valuationSummaryHtml(valuation) {
    const val = valuation || {};
    const summary = val.valuation_summary;
    if (summary && typeof summary === "object") {
      const available = Number(summary.available_method_count) || 0;
      const qualified = Number(summary.qualified_relative_method_count) || 0;
      const displayState = summary.valuation_display_state || "";
      let copy;
      if (available > 0) {
        copy = `${available} phương pháp định giá có dữ liệu nghiên cứu.`;
        copy += qualified > 0
          ? ` ${qualified} phương pháp đủ điều kiện cho bối cảnh định giá tương đối.`
          : " Chưa có phương pháp đủ điều kiện tạo kết luận định giá tương đối.";
      } else {
        copy = "Chưa có phương pháp định giá có dữ liệu nghiên cứu.";
      }
      return `<div class="ws-valuation-summary"${displayState ? ` data-state="${escHtml(displayState)}" title="${escHtml(displayState)}"` : ""}>${escHtml(copy)}</div>${detailsHtml(summary, "Chi tiết kỹ thuật định giá")}`;
    }
    // Older artifacts have only a count, not a retained method/value map.  Preserve that
    // limited fact without calling the methods intrinsic or inventing their identities.
    const legacyCount = Number(val.usable_relative_method_count) || 0;
    if (legacyCount > 0) {
      return `<div class="ws-valuation-summary">${escHtml(`${legacyCount} phương pháp định giá có dữ liệu nghiên cứu.`)}<div class="cockpit-note">Chi tiết từng phương pháp chưa được giữ lại cho phiên này.</div></div>`;
    }
    return '<div class="ws-valuation-summary">Chưa có phương pháp định giá có dữ liệu nghiên cứu.</div>';
  }
  function valuationDiagnosticsHtml(valuation, options) {
    const local = isLocalSurface(options);
    const val = valuation || {};
    const diagnostics = val.method_diagnostics && typeof val.method_diagnostics === "object" ? val.method_diagnostics : {};
    const methods = Object.entries(diagnostics);
    const publicNote = !local && methods.length
      ? `<p class="cockpit-note mt-2 mb-1" data-public-status-note="true">${escHtml(PUBLIC_STATUS_ONLY_NOTE)}.</p>`
      : "";
    return `${valuationSummaryHtml(val)}${publicNote}${methods.length
      ? `<div class="ws-valuation-methods" aria-label="Chi tiết phương pháp định giá">${methods.map(([id, method]) => valuationMethodHtml(id, method, options)).join("")}</div>`
      : (val.supporting_methods && val.supporting_methods.length ? supportingMethodsHtml(val.supporting_methods, options) : "")}`;
  }
  // Admitted official exact fields (audited annual / reviewed interim) carried verbatim from the
  // Producer with their own use limits. Context only: never a valuation input, TTM or annualized.
  const OFFICIAL_METRIC_VI = Object.freeze({
    revenue: "Doanh thu thuần", net_income: "Lợi nhuận sau thuế", attributable_net_income: "LNST cổ đông công ty mẹ",
    shareholders_equity: "Vốn chủ sở hữu", total_assets: "Tổng tài sản", cash_and_equivalents: "Tiền và tương đương tiền",
    operating_cash_flow: "Lưu chuyển tiền thuần từ HĐKD", total_interest_bearing_debt: "Nợ vay chịu lãi",
    provision_charge_or_reversal_adjustment: "Trích lập/hoàn nhập dự phòng (điều chỉnh LCTT)",
    investment_property_disposal_result: "Kết quả thanh lý BĐS đầu tư",
  });
  const OFFICIAL_USE_VI = Object.freeze({
    NOT_PERMITTED_AUDITED_ANNUAL_CONTEXT: "Bối cảnh năm đã kiểm toán – không dùng cho định giá",
    NOT_PERMITTED_EARNINGS_COMPONENT_CONTEXT: "Thành phần lợi nhuận – không dùng cho định giá",
    NOT_PERMITTED_FOREIGN_CURRENCY_CONTEXT: "Đồng tiền báo cáo gốc – không quy đổi, không dùng cho định giá",
    EXISTING_METRIC_PERIOD_CONTRACT_ONLY: "Chỉ dùng theo hợp đồng kỳ của chỉ số hiện hành",
  });
  function officialAmountText(value, currency) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "—";
    if (currency === "VND") return `${(value / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ VND`;
    return `${value.toLocaleString("vi-VN")} ${currency || ""}`.trim();
  }
  function officialFinancialContextHtml(rows) {
    if (!Array.isArray(rows) || !rows.length) return "";
    const assurance = { audited: "đã kiểm toán", reviewed: "đã soát xét" };
    const body = rows.map((r) => `<tr data-official-metric="${escHtml(r.canonical_metric)}" data-valuation-use="${escHtml(r.valuation_use)}"><td>${escHtml(OFFICIAL_METRIC_VI[r.canonical_metric] || r.canonical_metric)}</td><td>${escHtml(r.reporting_period)}${r.period_type === "interim" ? " (giữa niên độ)" : ""}</td><td class="text-end">${escHtml(officialAmountText(r.normalized_value, r.currency))}</td><td>${escHtml(assurance[r.audit_or_review_status] || r.audit_or_review_status || "—")} · ${escHtml(r.statement_scope === "consolidated" ? "hợp nhất" : (r.statement_scope || "—"))}</td><td><small>${escHtml(OFFICIAL_USE_VI[r.valuation_use] || r.valuation_use || "—")}</small></td></tr>`).join("");
    return `<div class="ws-official-financial-context mt-2" data-official-context-count="${rows.length}"><b>BCTC chính thức đã được chấp nhận</b><div class="cockpit-note">Số liệu nguyên văn từ báo cáo tài chính chính thức, có trích dẫn trang và mã băm tài liệu. Không tính TTM, không quy năm, không thay mẫu số của bội số định giá.</div><div class="tactical-wrap" tabindex="0" aria-label="Bảng số liệu BCTC chính thức"><table class="tactical-table"><thead><tr><th>Chỉ tiêu</th><th>Kỳ</th><th>Giá trị</th><th>Đảm bảo · phạm vi</th><th>Giới hạn sử dụng</th></tr></thead><tbody>${body}</tbody></table></div></div>`;
  }
  function fundamentalDiagnosticsHtml(fundamental, options) {
    const surface = resolvePublicationSurface(options);
    const data = fundamental || {};
    const warnings = Array.isArray(data.warnings_blockers) ? data.warnings_blockers : [];
    const state = data.state;
    const fitness = data.research_fitness || data.readiness;
    return `<div class="ws-axis-diagnostic">
      <div><b>Nền tảng doanh nghiệp</b> ${pill(state, "fundamental_state")}</div>
      ${data.trajectory ? `<div class="cockpit-note">Xu hướng lợi nhuận: ${diagnosticText(data.trajectory, "fundamental_trajectory")}</div>` : ""}
      ${fitness ? `<div class="cockpit-note">Chất lượng dữ liệu: ${pill(fitness, "data_fitness")}</div>` : ""}
      ${data.freshness_status ? `<div class="cockpit-note">Độ mới: ${pill(data.freshness_status, "freshness")}</div>` : ""}
      ${warnings.length ? `<div class="ws-diagnostic-blocker">Thiếu/giới hạn:<ul class="cockpit-list">${warnings.slice(0, 3).map((reason) => `<li>${diagnosticReasonHtml(reason)}</li>`).join("")}</ul></div>` : ""}
      ${(data.financial_health || data.current_features || data.peer_relative) ? detailsHtml(sanitizePayloadForSurface({ financial_health: data.financial_health, current_features: data.current_features, peer_relative: data.peer_relative, warnings_blockers: warnings }, surface), "Chi tiết kỹ thuật nền tảng") : ""}
    </div>`;
  }
  function retainedItemLabel(item) {
    if (typeof item === "string") {
      const looksLikeEnum = /^[A-Z][A-Z0-9_]+$/.test(item);
      return looksLikeEnum ? diagnosticReasonLabel(item) : item;
    }
    if (!item || typeof item !== "object") return "Chưa có dữ liệu";
    const candidate = item.label || item.title || item.headline || item.summary || item.event_type || item.classification || item.status || item.reason;
    if (candidate === undefined || candidate === null || candidate === "") return "Có dữ liệu được giữ lại";
    return typeof candidate === "string" && /^[A-Z][A-Z0-9_]+$/.test(candidate) ? diagnosticReasonLabel(candidate) : String(candidate);
  }
  function retainedItemsHtml(label, items) {
    if (!Array.isArray(items) || !items.length) return "";
    return `<div class="mt-2"><b>${escHtml(label)}</b><ul class="cockpit-list">${items.slice(0, 3).map((item) => `<li>${escHtml(retainedItemLabel(item))}${typeof item === "object" && item ? detailsHtml(item, "Chi tiết kỹ thuật") : ""}</li>`).join("")}</ul></div>`;
  }
  function catalystDiagnosticsHtml(catalyst) {
    const data = catalyst || {};
    const retained = ["qualified_current_catalysts", "pending_watch_items", "adverse_events", "event_classifications"].some((key) => Array.isArray(data[key]) && data[key].length);
    return `<div class="ws-axis-diagnostic"><b>Chất xúc tác</b> ${pill(data.status, "evidence_state")}
      ${!retained && data.status === "UNAVAILABLE" ? '<div class="cockpit-note">Chưa có dữ liệu chất xúc tác được giữ lại.</div>' : ""}
      ${retainedItemsHtml("Đã ghi nhận", data.qualified_current_catalysts)}
      ${retainedItemsHtml("Nội dung đang theo dõi", data.pending_watch_items)}
      ${retainedItemsHtml("Bối cảnh bất lợi", data.adverse_events)}
      ${retainedItemsHtml("Phân loại sự kiện", data.event_classifications)}
      ${data.freshness_status ? `<div class="cockpit-note">Độ mới: ${pill(data.freshness_status, "freshness")}</div>` : ""}</div>`;
  }
  function liquidityDiagnosticsHtml(liquidity, options) {
    const local = isLocalSurface(options);
    const data = liquidity || {};
    const hasVol = hasRetainedValue(data.current_session_volume) || data.value_redacted_for_public === true;
    const volMarkup = hasVol
      ? (local && hasRetainedValue(data.current_session_volume)
        ? `<div class="mt-2"><b>Khối lượng phiên hiện tại</b>: <span data-retained-value="true">${escHtml(formatDiagnosticNumber(data.current_session_volume))}</span></div>`
        : `<div class="mt-2"><b>Khối lượng phiên hiện tại</b>: <span class="cockpit-note" data-public-status-only="true">Có dữ liệu nghiên cứu (chỉ hiện trạng thái)</span></div><div class="cockpit-note" data-public-status-note="true">${escHtml(PUBLIC_STATUS_ONLY_NOTE)}.</div>`)
      : "";
    return `<div class="ws-axis-diagnostic"><b>Thanh khoản nghiên cứu</b> ${pill(data.readiness, "liquidity_state")}
      ${volMarkup}
      ${data.descriptive_research_state ? `<div class="cockpit-note">Bối cảnh phiên: ${diagnosticText(data.descriptive_research_state, "liquidity_state")}</div>` : ""}
      <div class="mt-2"><b>Năng lực thực hiện lệnh chính xác</b> ${pill(data.exact_execution_capacity_status, "liquidity_state")}</div>
      <div class="cockpit-note">Thanh khoản nghiên cứu không xác lập quy mô lệnh thực hiện.</div>
      ${data.authority_boundary ? detailsHtml(data.authority_boundary, "Chi tiết thẩm quyền thanh khoản") : ""}</div>`;
  }
  function sectorDiagnosticHtml(market, options) {
    const surface = resolvePublicationSurface(options);
    const local = surface === "LOCAL";
    const data = market || {};
    const diagnostic = data.sector_diagnostic || {};
    const context = data.sector_relative_context || {};
    const rows = [];
    if (diagnostic.breadth_support_state) rows.push(`<div class="cockpit-note">Hỗ trợ độ rộng: ${diagnosticText(diagnostic.breadth_support_state, "data_fitness")}</div>`);
    [
      ["Động lượng so với thị trường", diagnostic.market_relative_momentum],
      ["Động lượng so với ngành", diagnostic.sector_relative_momentum],
    ].forEach(([label, metric]) => {
      if (!metric || typeof metric !== "object") return;
      const parts = [];
      if (metric.status) parts.push(diagnosticReasonHtml(metric.status));
      if (local && hasRetainedValue(metric.momentum_percentile_descriptive)) parts.push(`Phân vị: ${formatDiagnosticNumber(metric.momentum_percentile_descriptive)}`);
      if (local && hasRetainedValue(metric.peer_median_momentum_20d)) parts.push(`Trung vị: ${formatDiagnosticNumber(metric.peer_median_momentum_20d)}`);
      if (parts.length) rows.push(`<div class="cockpit-note">${escHtml(label)}: ${parts.join(" · ")}</div>`);
    });
    return `${marketContextHtml(context)}${rows.join("")}${Object.keys(diagnostic).length ? detailsHtml(sanitizePayloadForSurface(diagnostic, surface), "Chi tiết kỹ thuật thị trường/ngành") : ""}`;
  }
  function booleanDiagnosticHtml(value, yes, no, key) {
    const raw = value === true ? "true" : "false";
    return `<span data-state="${raw}" data-diagnostic="${escHtml(key)}" title="${raw}">${escHtml(value ? yes : no)}</span>`;
  }
  function referenceTriggerHtml(referenceTrigger, options) {
    const surface = resolvePublicationSurface(options);
    const local = surface === "LOCAL";
    const trigger = referenceTrigger || {};
    const hasLevel = (hasRetainedValue(trigger.trigger_level) || trigger.value_redacted_for_public === true || trigger.trigger_level_redacted_for_public === true)
      && (trigger.trigger_level_exists !== false);
    if (!hasLevel) {
      return '<div class="cockpit-note">Chưa có mức kích hoạt tham chiếu được giữ lại.</div>';
    }
    const levelMarkup = local && hasRetainedValue(trigger.trigger_level)
      ? `<strong data-retained-value="true">${escHtml(formatDiagnosticNumber(trigger.trigger_level))}</strong>`
      : '<span class="cockpit-note" data-public-status-only="true">Có mức tham chiếu (chỉ hiện trạng thái)</span>';
    return `<div class="ws-reference-trigger" data-trigger-state="${escHtml(trigger.trigger_state || trigger.status || "")}">
      <div><b>Mức kích hoạt tham chiếu</b>: ${levelMarkup}</div>
      ${!local ? `<div class="cockpit-note" data-public-status-note="true">${escHtml(PUBLIC_STATUS_ONLY_NOTE)}.</div>` : ""}
      <div class="cockpit-note">Điều kiện kích hoạt: ${booleanDiagnosticHtml(trigger.trigger_condition_attached, "Đã gắn", "Chưa gắn", "trigger_condition_attached")}</div>
      <div class="cockpit-note">Trạng thái: ${booleanDiagnosticHtml(trigger.trigger_condition_satisfied, "Đã kích hoạt", "Chưa kích hoạt", "trigger_condition_satisfied")}</div>
      <div class="cockpit-note">Quyền mở vị thế: ${booleanDiagnosticHtml(trigger.entry_authority, "Đã được xác lập", "Chưa được xác lập", "entry_authority")}</div>
      <div class="cockpit-note">Mức tham chiếu không tự xác lập quyền mở vị thế.</div>
      ${detailsHtml(sanitizePayloadForSurface(trigger, surface), "Chi tiết kỹ thuật mức kích hoạt")}
    </div>`;
  }

  function retainedPrice(card) {
    const candidates = [card && card.current_price, (card || {}).price, ((card || {}).tactical || {}).current_price];
    return candidates.find(hasRetainedValue);
  }
  // PHASE 13 -- compact row cell for "Xu hướng tín hiệu" (Signal Velocity). A ticker with no
  // retained Signal Velocity record reads as a clean "—", never a raw enum or a system error.
  function rowSignalVelocityHtml(card) {
    const state = ((card || {}).signal_velocity || {}).overall_transition_state;
    return hasRetainedValue(state) ? pill(state, "signal_velocity_state") : '<span class="cockpit-note">—</span>';
  }
  // PHASE 13/17 -- compact row cell for "Dòng ngoại – giá". A ticker outside the current flow
  // research cohort reads as "Chưa theo dõi" (a scope fact), never like the flow system failed.
  function rowFlowPriceHtml(card) {
    const flow = (card || {}).flow_price || {};
    if (flow.cohort_membership === "OUTSIDE_CURRENT_FLOW_RESEARCH_COHORT") {
      return '<span class="cockpit-note">Chưa theo dõi</span>';
    }
    return hasRetainedValue(flow.relationship) ? pill(flow.relationship, "flow_price_relationship") : '<span class="cockpit-note">—</span>';
  }
  const MICRO_EXPLANATIONS = {
    "Pha kỹ thuật": "Mô tả bối cảnh giá theo dữ liệu được giữ lại. Đây là bằng chứng nghiên cứu, không phải lệnh mua hoặc bán.",
    "Mức sẵn sàng kỹ thuật": "Cho biết trạng thái thiết lập kỹ thuật hiện có; trạng thái này tách biệt với trạng thái hành động và xác nhận thực tế.",
    "Dấu hiệu": "Các đặc điểm kỹ thuật được giữ lại để hỗ trợ diễn giải, không tạo thẩm quyền giao dịch độc lập.",
    "Khối lượng phiên": "Khối lượng của phiên được giữ lại; không tự xác lập năng lực thực hiện lệnh hoặc thanh khoản đầy đủ.",
    "Định giá": "Định giá tương đối cần được đọc cùng kỳ dữ liệu, nhóm so sánh và các giới hạn được công bố.",
    "Nền tảng": "Tóm tắt trạng thái nền tảng doanh nghiệp theo dữ liệu nghiên cứu được giữ lại.",
    "Mức độ tin cậy của bằng chứng": "Mô tả độ mới và mức đầy đủ của dữ liệu, không phải xác suất giá sẽ tăng hay một điểm dự báo.",
    "Xu hướng tín hiệu": "Cho biết bằng chứng kỹ thuật đang thay đổi thế nào qua nhiều phiên được giữ lại. Đây là xu hướng của bằng chứng, không phải xác suất giá sẽ tăng.",
    "Quan hệ dòng ngoại – giá": "So sánh dòng vốn ngoại ròng (theo VALUE đã xác nhận) với diễn biến giá/cấu trúc kỹ thuật trong cùng phiên. Đây là quan hệ mô tả, không xác định ai đang mua/bán hay vì sao.",
  };
  // PHASE 5 -- state-specific meaning copy for Signal Velocity, distinct from the generic
  // MICRO_EXPLANATIONS hover text above. Only the three states the milestone specifies verbatim
  // copy for are hand-written; every other state falls back to a short generic sentence built
  // from the governed Vietnamese label so nothing is ever left blank.
  const SIGNAL_VELOCITY_STATE_COPY = {
    PERSISTENT_IMPROVEMENT: "Các lớp kỹ thuật đã cải thiện nhất quán qua nhiều quan sát được lưu giữ. Đây là xu hướng của bằng chứng, không phải xác suất giá tăng.",
    EARLY_IMPROVEMENT: "Một hoặc nhiều lớp kỹ thuật vừa cải thiện nhưng chưa đủ chuỗi quan sát để gọi là cải thiện bền bỉ.",
    DETERIORATING: "Nhiều bằng chứng kỹ thuật đang suy yếu hoặc có trạng thái bất lợi.",
  };
  function signalVelocityStateCopy(state) {
    return SIGNAL_VELOCITY_STATE_COPY[state] || `Trạng thái xu hướng tín hiệu: ${formatWorkspaceState(state, "signal_velocity_state")}.`;
  }
  function researchEvidenceQuality(state, why) {
    const label = formatWorkspaceState(state, "research_evidence_completeness");
    const toneMap = { COMPLETE_RETAINED_EVIDENCE: "constructive", PARTIAL_RETAINED_EVIDENCE: "caution", LIMITED_STALE_FLOW_CONTEXT: "caution", INSUFFICIENT_RETAINED_EVIDENCE: "neutral" };
    return { label, tone: toneMap[state] || "neutral", why: why || "Mô tả độ đầy đủ của dữ liệu được giữ lại, không phải xác suất kết quả." };
  }
  function signalVelocitySummaryHtml(card) {
    const velocity = (card || {}).signal_velocity || {};
    const quality = researchEvidenceQuality(velocity.evidence_quality);
    const value = formatWorkspaceState(velocity.overall_transition_state, "signal_velocity_state");
    return `<div class="ws-evidence-summary-item"><div>${helpLabelHtml("Xu hướng tín hiệu")}${evidenceQualityHtml(quality)}</div><strong>${escHtml(value)}</strong><p>${escHtml(signalVelocityStateCopy(velocity.overall_transition_state))}</p></div>`;
  }
  // PHASE 10 -- cohort scope is read from the Producer's own cohort_membership field (never
  // inferred client-side): a ticker outside the configured current-flow research cohort must
  // never read like the flow system failed for it.
  function flowPriceSummaryHtml(card) {
    const flow = (card || {}).flow_price || {};
    const quality = researchEvidenceQuality(flow.evidence_quality);
    const value = formatWorkspaceState(flow.relationship, "flow_price_relationship");
    let description;
    if (flow.cohort_membership === "OUTSIDE_CURRENT_FLOW_RESEARCH_COHORT") {
      description = "Chưa nằm trong phạm vi dữ liệu dòng ngoại hiện hành.";
    } else if (flow.relationship === "FLOW_UNAVAILABLE") {
      description = "Trong nhóm theo dõi dòng ngoại, nhưng dữ liệu phiên hiện tại chưa được ghi nhận.";
    } else {
      description = `Quan hệ dòng ngoại – giá: ${value}.`;
    }
    return `<div class="ws-evidence-summary-item"><div>${helpLabelHtml("Quan hệ dòng ngoại – giá")}${evidenceQualityHtml(quality)}</div><strong>${escHtml(value)}</strong><p>${escHtml(description)}</p></div>`;
  }
  function helpLabelHtml(label) {
    const explanation = MICRO_EXPLANATIONS[label];
    if (!explanation) return escHtml(label);
    return `<span class="ws-help" tabindex="0" data-help="${escHtml(explanation)}" aria-label="${escHtml(label)}. ${escHtml(explanation)}">${escHtml(label)}</span>`;
  }
  function evidenceQuality(card, axis) {
    const lineage = (card && card.lineage) || {};
    const freshness = (lineage.per_axis_freshness || {})[axis];
    const val = (card && card.valuation) || {};
    const fundamental = (card && card.fundamental) || {};
    if (axis === "valuation") {
      if (!val.relative_research_state || val.relative_research_state === "UNAVAILABLE") return { label: "Chưa đủ dữ liệu", tone: "neutral", why: "Chưa có dữ liệu định giá tương đối được giữ lại." };
      if (Number(val.qualified_relative_method_count || 0) > 0) return { label: "Khá", tone: "constructive", why: "Có phương pháp định giá tương đối đủ điều kiện nghiên cứu." };
      return { label: "Hạn chế", tone: "caution", why: "Dữ liệu định giá chỉ dùng làm tham khảo hoặc chưa đủ điều kiện đối sánh." };
    }
    if (axis === "fundamental") {
      if (!fundamental.state || fundamental.state === "UNAVAILABLE") return { label: "Chưa đủ dữ liệu", tone: "neutral", why: "Chưa có nền tảng doanh nghiệp đủ để diễn giải." };
      if (freshness === "CURRENT") return { label: "Hiện hành", tone: "constructive", why: "Nền tảng doanh nghiệp có dữ liệu cùng phiên dữ liệu." };
      return { label: "Hạn chế", tone: "caution", why: "Nền tảng doanh nghiệp không thuộc phiên hiện tại hoặc có giới hạn được giữ lại." };
    }
    if (!card || !card.entry_state) return { label: "Chưa đủ dữ liệu", tone: "neutral", why: "Chưa có trạng thái kỹ thuật được giữ lại." };
    if (freshness === "CURRENT") return { label: "Hiện hành", tone: "constructive", why: "Trạng thái kỹ thuật được giữ lại cho phiên dữ liệu hiện tại." };
    return { label: "Hạn chế", tone: "caution", why: "Trạng thái kỹ thuật không thuộc phiên hiện tại hoặc có giới hạn độ mới." };
  }
  function evidenceQualityHtml(quality) {
    return `<span class="ws-evidence-quality tone-${escHtml(quality.tone)}" tabindex="0" data-help="${escHtml(quality.why)}" aria-label="Mức độ tin cậy của bằng chứng: ${escHtml(quality.label)}. ${escHtml(quality.why)}">${escHtml(quality.label)}</span>`;
  }
  // P/B research proxy basis. The Producer already labels the denominator (total owners' equity,
  // including non-controlling interest where present) and its balance-sheet period; show both so a
  // low proxy is never read as a common-shareholder P/B or as proof that the stock is cheap.
  const q3Research = typeof require === "function" ? require("./q3-research.js") : window.VSQ3Research;
  const q3SuccessorFor = (...args) => q3Research ? q3Research.q3SuccessorFor(...args) : null;
  const q3SuccessorHtml = (...args) => q3Research ? q3Research.q3SuccessorHtml(...args) : "";

  function bookBasisNoteHtml(val, options) {
    const local = isLocalSurface(options);
    const d = (((val || {}).method_diagnostics) || {})["P/B_CURRENT_RESEARCH"] || {};
    const hasPb = hasRetainedValue(d.value) || d.value_redacted_for_public === true;
    if (!hasPb) return "";
    const nci = String(d.equity_definition || "").includes("INCLUDES_NCI");
    const basis = nci
      ? "tổng vốn chủ sở hữu hợp nhất (gồm lợi ích cổ đông không kiểm soát nếu có)"
      : (d.equity_definition ? formatWorkspaceState(d.equity_definition, "rule_condition") : "mẫu số chưa xác định");
    const lag = Number.isFinite(Number(d.book_period_lag_quarters)) && d.book_period_lag_quarters !== null ? `, trễ ${d.book_period_lag_quarters} quý` : "";
    const comparison = d.common_shareholder_comparison || {};
    const common = comparison.common_shareholder_pb || {};
    let commonLine = "";
    if (common.status === "UNAVAILABLE") {
      commonLine = ` P/B vốn cổ đông phổ thông (${escHtml(comparison.label || "COMMON_SHAREHOLDER_RESEARCH")}): chưa lập được (${escHtml((common.reason_codes || []).join(", ") || "thiếu vốn chủ cổ đông mẹ")}).`;
    } else if (common.status === "AVAILABLE") {
      const periodNote = comparison.periods_comparable ? "" : ", khác kỳ với P/B nghiên cứu đang hiển thị";
      commonLine = local && hasRetainedValue(common.value)
        ? ` P/B vốn cổ đông phổ thông ${escHtml(formatDiagnosticNumber(common.value))}×, kỳ ${escHtml(common.period || "chưa xác định")}${escHtml(periodNote)}.`
        : ` P/B vốn cổ đông phổ thông: có dữ liệu nghiên cứu (chỉ hiện trạng thái), kỳ ${escHtml(common.period || "chưa xác định")}${escHtml(periodNote)}.`;
    }
    const pbHeading = local && hasRetainedValue(d.value)
      ? `Cơ sở P/B nghiên cứu ${escHtml(formatDiagnosticNumber(d.value))}×:`
      : "Cơ sở P/B nghiên cứu (chỉ hiện trạng thái):";
    const publicNote = !local ? ` <span data-public-status-note="true">${escHtml(PUBLIC_STATUS_ONLY_NOTE)}.</span>` : "";
    return `<div class="ws-book-basis cockpit-note mt-1" data-equity-definition="${escHtml(d.equity_definition || "UNKNOWN")}" data-book-period="${escHtml(d.book_period || "UNKNOWN")}">
      <b>${pbHeading}</b> ${escHtml(basis)}, kỳ sổ sách ${escHtml(d.book_period || "chưa xác định")}${escHtml(lag)}; số cổ phiếu là tham khảo nghiên cứu.
      Đây không phải P/B trên vốn cổ đông công ty mẹ và không so trực tiếp với P/B tính từ BCTC kỳ mới hơn. P/B thấp không tự chứng minh cổ phiếu rẻ (cần xét lợi nhuận bất thường, dòng tiền, tồn kho).${commonLine}${publicNote}
    </div>`;
  }
  function valuationEvidenceSummaryHtml(val, options) {
    const local = isLocalSurface(options);
    const methods = (val && val.supporting_methods) || [];
    const method = methods.find((item) => item && (hasRetainedValue(item.value) || item.value_redacted_for_public === true));
    const summary = (val && val.valuation_summary) || {};
    const count = Number(summary.available_method_count || (val && val.usable_relative_method_count)) || 0;
    let value;
    if (local && method && hasRetainedValue(method.value)) {
      value = `${method.method}: ${formatDiagnosticNumber(method.value)}×`;
    } else if (count) {
      value = local ? `${count} phương pháp có dữ liệu` : `${count} phương pháp có dữ liệu (chỉ hiện trạng thái)`;
    } else if (method) {
      value = `${method.method}: có dữ liệu nghiên cứu (chỉ hiện trạng thái)`;
    } else {
      value = "Chưa có chỉ số được giữ lại";
    }
    const publicNote = !local && (count > 0 || Boolean(method))
      ? `<p class="cockpit-note mb-0" data-public-status-note="true">${escHtml(PUBLIC_STATUS_ONLY_NOTE)}.</p>`
      : "";
    return `<div class="ws-evidence-summary-item"><div>${helpLabelHtml("Định giá")}${evidenceQualityHtml(evidenceQuality({ valuation: val }, "valuation"))}</div><strong>${escHtml(value)}</strong><p>${escHtml(formatWorkspaceState((val || {}).relative_research_state, "valuation_state"))}</p>${publicNote}</div>`;
  }
  function evidenceSummaryHtml(card, options) {
    const fundamental = (card && card.fundamental) || {};
    const technical = evidenceQuality(card, "tactical");
    const foundation = evidenceQuality(card, "fundamental");
    return `<section class="ws-evidence-summary" aria-label="Tóm tắt bằng chứng">
      <div class="ws-evidence-summary-item"><div>${helpLabelHtml("Nền tảng")}${evidenceQualityHtml(foundation)}</div><strong>${escHtml(formatWorkspaceState(fundamental.state, "fundamental_state"))}</strong><p>${escHtml(formatWorkspaceState(fundamental.trajectory, "fundamental_trajectory"))}</p></div>
      ${valuationEvidenceSummaryHtml((card || {}).valuation || {}, options)}
      <div class="ws-evidence-summary-item"><div>${helpLabelHtml("Mức độ tin cậy của bằng chứng")}${evidenceQualityHtml(technical)}</div><strong>${escHtml(formatWorkspaceState((card || {}).entry_state, "tactical_state"))}</strong><p>${escHtml(technical.why)}</p></div>
      ${signalVelocitySummaryHtml(card)}
      ${flowPriceSummaryHtml(card)}
    </section>`;
  }
  function technicalSnapshotHtml(card, options) {
    const local = isLocalSurface(options);
    const tactical = (card || {}).tactical || {};
    const liquidity = (card || {}).liquidity || {};
    const rows = [];
    if (tactical.primary_entry_state || card.entry_state) rows.push(["Pha kỹ thuật", formatWorkspaceState(tactical.primary_entry_state || card.entry_state, "tactical_state")]);
    if (card.entry_action) rows.push(["Mức sẵn sàng kỹ thuật", formatWorkspaceState(card.entry_action, "entry_action")]);
    if (Array.isArray(card.setup_tags) && card.setup_tags.length) rows.push(["Dấu hiệu", card.setup_tags.slice(0, 2).map((item) => formatWorkspaceState(item, "setup_tag")).join(" · ")]);
    if (hasRetainedValue(liquidity.current_session_volume) || liquidity.value_redacted_for_public === true) {
      rows.push(["Khối lượng phiên", local && hasRetainedValue(liquidity.current_session_volume) ? formatDiagnosticNumber(liquidity.current_session_volume) : "Có dữ liệu nghiên cứu (chỉ hiện trạng thái)"]);
    }
    return rows.length ? `<div class="ws-technical-snapshot">${rows.map(([label, value]) => `<div><span>${helpLabelHtml(label)}</span><strong>${escHtml(value)}</strong></div>`).join("")}</div>` : '<p class="cockpit-note">Chưa có chỉ báo kỹ thuật hiện hành được giữ lại.</p>';
  }
  function selectedSignalEvidenceHtml(snapshot, ticker, session, registry, candleApi) {
    if (!snapshot || snapshot.scan_date !== session) {
      return '<p class="ws-signal-unavailable">Chưa có mẫu hình nến hoặc cấu trúc dòng tiền (SMC) hiện hành.</p>';
    }
    const row = ((snapshot.watchlist || []).find((item) => String(item.ticker || "").toUpperCase() === String(ticker || "").toUpperCase()));
    if (!row || (!(row.patterns || []).length && !(row.smc || []).length)) {
      return '<p class="ws-signal-unavailable">Chưa có mẫu hình nến hoặc cấu trúc dòng tiền (SMC) hiện hành.</p>';
    }
    const patterns = (row.patterns || []).map((key) => (registry || {})[key]).filter(Boolean);
    const smc = (row.smc || []).map((key) => ({ key, info: candleApi && candleApi.smcInfo ? candleApi.smcInfo(key) : null })).filter((item) => item.info);
    return `<section class="ws-signal-evidence" data-signal-session="${escHtml(snapshot.scan_date)}">
      <h6>Mẫu hình nến hiện tại</h6>
      ${patterns.length ? `<div class="ws-signal-chip-row">${patterns.map((pattern) => `<span class="ws-signal-chip"><b>${escHtml(pattern.name_vi || "Mẫu hình nến")}</b> <small>(${escHtml(pattern.name || pattern.key)})</small><em>${escHtml(candleApi && candleApi.directionLabel ? candleApi.directionLabel(pattern.direction, false) : pattern.direction || "")}</em></span>`).join("")}</div>` : '<p class="cockpit-note">Chưa có mẫu hình nến hiện hành được gắn nhãn.</p>'}
      <h6 class="mt-3">SMC hiện hành</h6>
      ${smc.length ? `<div class="ws-signal-chip-row">${smc.map((item) => `<span class="ws-signal-chip" title="${escHtml(item.info.tooltip)}"><b>${escHtml(item.info.vi)}</b> <small>(${escHtml(item.info.abbr)})</small></span>`).join("")}</div>` : '<p class="cockpit-note">Chưa có SMC hiện hành trong tập khái niệm được hỗ trợ.</p>'}
      <p class="cockpit-note mt-2">Bằng chứng hỗ trợ kỹ thuật, không phải thẩm quyền mua/bán độc lập.</p>
    </section>`;
  }

  // PHASE 6 -- deep evidence detail for Signal Velocity. acceleration_state is always
  // NOT_EVALUABLE_CATEGORICAL_ONLY on the retained contract; it is rendered only here (never in
  // the primary compact row) as a fixed sentence, never the raw enum.
  function axisListHtml(axes) {
    return Array.isArray(axes) && axes.length
      ? `<ul class="cockpit-list">${axes.map((a) => `<li>${escHtml(axisDisplayLabel(a))}</li>`).join("")}</ul>`
      : '<span class="cockpit-note">Chưa có trục nào được ghi nhận</span>';
  }
  function signalVelocityDeepHtml(card) {
    const velocity = (card || {}).signal_velocity || {};
    const span = velocity.retained_session_span || {};
    return `
      <div class="cockpit-grid mb-2">
        ${kpiHtml("Xu hướng tín hiệu", formatWorkspaceState(velocity.overall_transition_state, "signal_velocity_state"))}
        ${kpiHtml("Mức độ tin cậy của bằng chứng", formatWorkspaceState(velocity.evidence_quality, "research_evidence_completeness"))}
      </div>
      <div class="cockpit-note mb-2">${escHtml(signalVelocityStateCopy(velocity.overall_transition_state))}</div>
      <div class="mt-1"><b>Số quan sát hợp lệ</b> ${escHtml(unavailableText(velocity.valid_observation_count))}</div>
      <div class="mt-1"><b>Khoảng phiên được lưu giữ</b> ${hasRetainedValue(span.first) || hasRetainedValue(span.last) ? `${escHtml(unavailableText(span.first))} → ${escHtml(unavailableText(span.last))}` : "Chưa có dữ liệu"}</div>
      <div class="mt-1"><b>Tính liên tục</b> ${pill(velocity.continuity_state, "continuity_state")}</div>
      <div class="mt-1"><b>Chuyển trạng thái gần nhất</b> ${pill(velocity.latest_transition, "transition_direction")}</div>
      <div class="mt-1"><b>Độ bền của xu hướng</b> ${pill(velocity.persistence, "trajectory_persistence")}</div>
      <div class="mt-2"><b>Trục ủng hộ độc lập</b>${axisListHtml(velocity.independent_supporting_axes)}</div>
      <div class="mt-2"><b>Trục mâu thuẫn</b>${axisListHtml(velocity.contradicting_axes)}</div>
      <div class="mt-2 cockpit-note">Gia tốc: chưa thể đánh giá từ dữ liệu phân loại.</div>
      <div class="mt-2 cockpit-note">Xu hướng của bằng chứng được lưu giữ, không phải xác suất giá tăng hay dự báo.</div>`;
  }
  // PHASE 6/10/21 -- deep evidence detail for Flow-Price Divergence, including the cohort-scope
  // explanation that must never read like the flow acquisition system failed for an out-of-scope
  // ticker.
  function flowPriceDeepHtml(card) {
    const flow = (card || {}).flow_price || {};
    const freshness = flow.flow_freshness || {};
    const outsideCohort = flow.cohort_membership === "OUTSIDE_CURRENT_FLOW_RESEARCH_COHORT";
    return `
      <div class="cockpit-grid mb-2">
        ${kpiHtml("Quan hệ dòng ngoại – giá", formatWorkspaceState(flow.relationship, "flow_price_relationship"))}
        ${kpiHtml("Mức độ tin cậy của bằng chứng", formatWorkspaceState(flow.evidence_quality, "research_evidence_completeness"))}
      </div>
      <div class="mt-1"><b>Phạm vi theo dõi dòng ngoại</b> ${pill(flow.cohort_membership, "flow_cohort_membership")}</div>
      <div class="cockpit-note mb-2">${outsideCohort
        ? "Dòng ngoại hiện được thu thập cho nhóm theo dõi nghiên cứu đã xác định trước phiên. Mã này chưa nằm trong nhóm đó."
        : "Mã này thuộc nhóm theo dõi dòng ngoại hiện hành."}</div>
      <div class="mt-1"><b>Phiên tham chiếu</b> ${escHtml(unavailableText(flow.reference_session))}</div>
      <div class="mt-1"><b>Trạng thái dòng ngoại ròng</b> ${pill(flow.foreign_flow_state, "foreign_flow_state")}</div>
      <div class="mt-1"><b>Độ bền dòng ngoại</b> ${pill(flow.flow_persistence, "flow_persistence")}</div>
      <div class="mt-1"><b>Phiên dòng ngoại đủ điều kiện gần nhất</b> ${escHtml(unavailableText(flow.latest_qualified_flow_session))} ${freshness.status ? `· ${pill(freshness.status, "freshness")}` : ""}</div>
      <div class="mt-1"><b>Trạng thái giá/xu hướng tín hiệu</b> ${pill(flow.price_velocity_state, "signal_velocity_state")}</div>
      <div class="mt-1"><b>Bối cảnh xác nhận</b> ${pill(flow.participation_context, "flow_participation_context")}</div>
      <div class="mt-1"><b>Thị trường hỗ trợ</b> ${pill(flow.market_support, "market_sector_support_state")} · <b>Ngành hỗ trợ</b> ${pill(flow.sector_support, "market_sector_support_state")}</div>
      <div class="mt-2"><b>Giới hạn</b>${listHtml(flow.limitations, "rule_condition")}</div>
      <div class="cockpit-note mt-2">Quan hệ mô tả giữa dòng vốn ngoại ròng theo VALUE và giá/cấu trúc kỹ thuật — không xác định ai đang mua/bán hay vì sao, và không phải khuyến nghị mua/bán.</div>`;
  }

  // DASHBOARD_INVESTOR_FIRST_PRESENTATION_SIMPLIFICATION_V1: renders one slot from the
  // Producer's indicator_metric_display_state/v1 bridge (card.display_metrics, labelled via
  // the workspace artifact's own display_metric_catalog). An important metric never
  // disappears merely because its value is unavailable -- it renders its governed state
  // text instead (see METRIC_DISPLAY_STATE_MAP in value-format.js).
  const METRIC_VALUE_DOMAIN = Object.freeze({
    technical_trend_entry_state: "tactical_state",
    technical_invalidation: "invalidation_state",
    signal_velocity_state: "signal_velocity_state",
    foreign_flow_state: "foreign_flow_state",
    flow_price_relationship: "flow_price_relationship",
    flow_persistence_5session: "flow_persistence",
  });
  const METRIC_PERCENT_IDS = new Set(["gross_margin", "net_margin", "roe", "roa", "revenue_growth_yoy", "net_income_growth_yoy"]);
  const METRIC_MULTIPLE_IDS = new Set(["pe_ttm", "pb", "ps_ttm", "ev_sales", "ev_ebitda", "debt_to_equity", "cash_to_assets"]);

  function metricValueHtml(metricId, value) {
    if (METRIC_VALUE_DOMAIN[metricId]) return escHtml(formatWorkspaceState(value, METRIC_VALUE_DOMAIN[metricId]));
    if (typeof value === "number" && Number.isFinite(value)) {
      if (METRIC_PERCENT_IDS.has(metricId)) return `${escHtml(new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value * 100))}%`;
      if (METRIC_MULTIPLE_IDS.has(metricId)) return `${escHtml(formatDiagnosticNumber(value))}x`;
      return escHtml(formatDiagnosticNumber(value));
    }
    return escHtml(String(value ?? ""));
  }

  function sourceRecordForMetric(card, metricId, displayRecord) {
    const features = ((card || {}).fundamental || {}).current_features || {};
    const methods = ((card || {}).valuation || {}).method_diagnostics || {};
    // stocklookup-engine PR #222: a P/B value taken from the existing P/B_CURRENT_RESEARCH
    // method carries basis RESEARCH_PROXY; its own method record is the guard source.
    if (metricId === "pb" && (displayRecord || {}).basis === "RESEARCH_PROXY" && methods["P/B_CURRENT_RESEARCH"]) {
      return methods["P/B_CURRENT_RESEARCH"];
    }
    const published = {
      pe_ttm: methods["P/E_TTM"],
      ps_ttm: methods["P/S_TTM"],
      pb: methods["P/B"],
      ev_sales: methods["EV/Sales"],
      ev_ebitda: methods["EV/EBITDA"],
      roa: features.roa_eop_proxy || features.return_on_assets,
      roe: features.roe_eop_proxy || features.return_on_equity,
    };
    return published[metricId] || null;
  }

  function metricSlotHtml(displayMetrics, catalog, metricId, sourceRecord, options) {
    const record = (displayMetrics || {})[metricId];
    if (!record) return "";
    const local = isLocalSurface(options);
    const isEnumMetric = Boolean(METRIC_VALUE_DOMAIN[metricId]);
    const label = ((catalog || {})[metricId] || {}).label || metricId;
    const sourceClassified = sourceRecord ? financialStatusLabel(sourceRecord) : { label: "", kind: "published" };
    const displayClassified = financialStatusLabel(record);
    const guard = sourceClassified.kind !== "published" ? sourceClassified : displayClassified;
    const isAvailable = record.display_state === "AVAILABLE" && guard.kind === "published";
    const isRedacted = Boolean(record.value_redacted_for_public === true || (sourceRecord && sourceRecord.value_redacted_for_public === true));
    let valueHtml;
    if (isAvailable) {
      if (!isEnumMetric && (!local || isRedacted || !hasRetainedValue(record.value))) {
        valueHtml = '<span class="cockpit-note" data-public-status-only="true">Có dữ liệu nghiên cứu (chỉ hiện trạng thái)</span>';
      } else {
        valueHtml = metricValueHtml(metricId, record.value);
      }
      if (record.basis === "RESEARCH_PROXY") valueHtml += ' <span class="cockpit-note" data-metric-basis="RESEARCH_PROXY">(tham khảo nghiên cứu)</span>';
    } else if (guard.label) {
      const reason = sourceRecord && Array.isArray(sourceRecord.blocker_reason_codes) && sourceRecord.blocker_reason_codes[0]
        ? ` · ${diagnosticReasonLabel(sourceRecord.blocker_reason_codes[0])}`
        : "";
      const retainedSource = sourceRecord && hasRetainedValue(sourceRecord.value) ? sourceRecord.value : null;
      const retainedDisplay = guard.kind === "proxy" && hasRetainedValue(record.value) ? record.value : null;
      const retained = retainedSource !== null ? retainedSource : retainedDisplay;
      let retainedHtml = "";
      if (retained !== null || isRedacted) {
        retainedHtml = local && retained !== null
          ? ` · ${metricValueHtml(metricId, retained)}`
          : ' <span class="cockpit-note" data-public-status-only="true">· Chỉ hiện trạng thái</span>';
      }
      valueHtml = `<span class="cockpit-note">${escHtml(`${guard.label}${reason}`)}</span>${retainedHtml}`;
    } else {
      valueHtml = `<span class="cockpit-note">${escHtml(formatWorkspaceState(record.display_state, "metric_display_state"))}</span>`;
    }
    const stateAttr = guard.kind === "published" ? record.display_state : ((sourceRecord && sourceRecord.status) || record.display_state);
    return `<div class="ws-metric-slot" data-metric-id="${escHtml(metricId)}" data-metric-state="${escHtml(stateAttr)}">`
      + `<span class="ws-metric-label">${escHtml(label)}</span><span class="ws-metric-value">${valueHtml}</span></div>`;
  }

  // Every id in metricIds always renders a slot as long as the Producer bridge supplied a
  // record for it -- an unavailable metric shows its governed state, it is never dropped
  // from the grid (the milestone's "ABSOLUTE RULE": capability existence and current value
  // availability are separate concepts). Returns "" only when the bridge itself is entirely
  // absent (an older artifact/fixture without display_metrics), never for a partial result.
  function investorMetricsGridHtml(card, options, metricIds, groupLabel) {
    const displayMetrics = (card || {}).display_metrics;
    const catalog = (options || {}).displayMetricCatalog;
    if (!displayMetrics || !catalog) return "";
    const local = isLocalSurface(options);
    const rows = metricIds.map((id) => metricSlotHtml(displayMetrics, catalog, id, sourceRecordForMetric(card, id, displayMetrics[id]), options)).join("");
    const publicNote = !local && rows.includes('data-public-status-only="true"')
      ? `<p class="cockpit-note mt-1 mb-0" data-public-status-note="true">${escHtml(PUBLIC_STATUS_ONLY_NOTE)}.</p>`
      : "";
    return `<div class="ws-metric-group"><h6>${escHtml(groupLabel)}</h6><div class="ws-metric-grid">${rows}</div>${publicNote}</div>`;
  }

  function returnBalanceKind(featureId, feature) {
    const method = String((feature && feature.method) || "");
    const warnings = Array.isArray(feature && feature.warnings) ? feature.warnings.join(" ") : "";
    const blob = `${featureId} ${method} ${warnings}`.toLowerCase();
    const equity = /(^|_)roe($|_)|return_on_equity/.test(featureId) && !/roa|return_on_assets|asset/.test(featureId);
    const name = /roa|return_on_assets/.test(featureId) || (!equity && /asset/.test(blob) && /roa|return/.test(featureId))
      ? "ROA"
      : (equity || /roe|return_on_equity/.test(featureId) ? "ROE" : null);
    if (!name) return null;
    if (/annual/.test(blob)) return { name, balance: "annualized", phrase: "đã quy năm" };
    if (/average|avg_/.test(blob)) {
      return { name, balance: equity ? "average-equity" : "average-assets", phrase: equity ? "vốn bình quân" : "tài sản bình quân" };
    }
    if (/eop|ending|end_of_period|ending_balance/.test(blob)) {
      return { name, balance: equity ? "ending-equity" : "ending-assets", phrase: equity ? "vốn cuối kỳ" : "tài sản cuối kỳ" };
    }
    return { name, balance: "unspecified", phrase: "phương pháp mẫu số chưa được công bố" };
  }

  function reportedPeriodText(feature) {
    const periods = Array.isArray(feature && feature.input_periods) ? feature.input_periods.filter((period) => period !== null && period !== undefined && period !== "") : [];
    if (periods.length) return periods.join(", ");
    if (feature && feature.period_basis) return String(feature.period_basis);
    if (feature && feature.reporting_period) return String(feature.reporting_period);
    return "";
  }

  function returnBalanceMetricsHtml(fundamental, options) {
    const features = fundamental && fundamental.current_features;
    if (!features || typeof features !== "object" || Array.isArray(features)) return "";
    const local = isLocalSurface(options);
    const preferred = [
      "roa_eop_proxy", "roe_eop_proxy", "same_provider_roa", "same_provider_roe",
      "same_provider_roa_eop_proxy", "same_provider_roe_eop_proxy",
      "same_provider_roa_avg_assets", "same_provider_roe_avg_equity",
      "roa_annualized", "roe_annualized", "return_on_assets", "return_on_equity",
    ];
    const ids = [];
    preferred.forEach((id) => {
      if (Object.prototype.hasOwnProperty.call(features, id)) ids.push(id);
    });
    Object.keys(features).sort().forEach((id) => {
      if (!ids.includes(id) && /roa|roe|return_on_assets|return_on_equity/i.test(id)) ids.push(id);
    });
    const rows = ids.map((id) => {
      const feature = features[id] || {};
      const kind = returnBalanceKind(id, feature);
      if (!kind) return "";
      const classified = financialStatusLabel(feature);
      const statusLabel = classified.label || "Có dữ liệu nghiên cứu";
      const period = reportedPeriodText(feature);
      const reason = Array.isArray(feature.blocker_reason_codes) && feature.blocker_reason_codes[0]
        ? diagnosticReasonLabel(feature.blocker_reason_codes[0])
        : "";
      const metricId = kind.name === "ROE" ? "roe" : "roa";
      const hasVal = hasRetainedValue(feature.value) || feature.value_redacted_for_public === true;
      const valueHtml = hasVal
        ? (local && hasRetainedValue(feature.value)
          ? `<strong class="ws-diagnostic-value" data-retained-value="true">${metricValueHtml(metricId, feature.value)}</strong>`
          : '<span class="cockpit-note ws-diagnostic-value" data-public-status-only="true">Có dữ liệu nghiên cứu (chỉ hiện trạng thái)</span>')
        : `<span class="cockpit-note ws-diagnostic-value">Chưa có số liệu được công bố</span>`;
      return `<article class="ws-valuation-method ws-return-metric" data-metric-id="${escHtml(id)}" data-balance="${escHtml(kind.balance)}" data-return-name="${escHtml(kind.name)}">
        <div class="ws-valuation-method-head"><strong>${escHtml(kind.name)}</strong>${diagnosticPill(feature.status || classified.kind, statusLabel, classified.tone || "neutral")}</div>
        <div class="ws-valuation-method-value">${valueHtml}</div>
        <div class="cockpit-note ws-diagnostic-context">${escHtml(kind.phrase)}${period ? ` · Kỳ ${escHtml(period)}` : ""}</div>
        ${reason ? `<div class="cockpit-note ws-diagnostic-blocker">${escHtml(reason)}</div>` : ""}
      </article>`;
    }).join("");
    const publicNote = !local && rows.includes('data-public-status-only="true"')
      ? `<p class="cockpit-note mt-1 mb-0" data-public-status-note="true">${escHtml(PUBLIC_STATUS_ONLY_NOTE)}.</p>`
      : "";
    return rows ? `<div class="ws-valuation-methods" aria-label="ROA và ROE theo phương pháp đã công bố">${rows}</div>${publicNote}` : "";
  }

  function decisionCardHtml(card, options) {
    const opts = options || {};
    const surface = resolvePublicationSurface(opts);
    const local = surface === "LOCAL";
    const surfOpts = Object.assign({}, opts, { publicationSurface: surface });
    const ticker = String((opts.ticker || (card && card.ticker) || "")).trim().toUpperCase();
    if (!card) {
      return `<div class="cockpit-note" data-drawer-unavailable="true">Không có thẻ Cơ hội cho ${escHtml(ticker) || "UNKNOWN"}. Không chọn mã thay thế.</div>`;
    }
    const portfolio = opts.portfolio || card.portfolio || { evaluated: false, status: "NOT_EVALUATED" };
    const val = card.valuation || {};
    const why = card.why || {};
    const fundamental = card.fundamental || why.fundamental_evidence || {};
    const catalyst = card.catalyst || why.catalyst_evidence || {};
    const liquidity = card.liquidity || {};
    const marketSector = card.market_sector || why.market_sector_evidence || {};
    const referenceTrigger = card.reference_trigger || (card.tactical || {}).reference_trigger || (why.tactical_evidence || {}).reference_trigger || {};
    const sourceArtifacts = opts.sourceArtifacts || {};
    const price = retainedPrice(card);
    const hasPrice = hasRetainedValue(price) || card.value_redacted_for_public === true || card.price_available === true;
    const hasTrigger = hasRetainedValue(referenceTrigger.trigger_level) || referenceTrigger.value_redacted_for_public === true || referenceTrigger.trigger_level_redacted_for_public === true;
    const invalidation = ((card.invalidation || {}).technical || {});
    const technicalQuality = evidenceQuality(card, "tactical");
    const foundationQuality = evidenceQuality(card, "fundamental");
    // PHASE 14 (DASHBOARD_PAYLOAD_COMPACTION_AND_INVESTOR_FIRST_IA_V1): the primary (always
    // visible) detail is organized around exactly 5 investor-facing sections -- never around
    // backend engine/module names -- with every deeper diagnostic collapsed into ONE "Chi tiết
    // phân tích" disclosure below them (merging what used to be two separate <details>).
    const priceFactHtml = hasPrice
      ? (local && hasRetainedValue(price)
        ? `<span>Giá hiện tại <b>${escHtml(formatDiagnosticNumber(price))}</b></span>`
        : '<span>Giá hiện tại <b data-public-status-only="true">Có dữ liệu (chỉ hiện trạng thái)</b></span>')
      : "";
    const triggerFactHtml = hasTrigger
      ? (local && hasRetainedValue(referenceTrigger.trigger_level)
        ? `<span>Kích hoạt tham chiếu <b>${escHtml(formatDiagnosticNumber(referenceTrigger.trigger_level))}</b></span>`
        : '<span>Kích hoạt tham chiếu <b data-public-status-only="true">Có mức tham chiếu (chỉ hiện trạng thái)</b></span>')
      : "";
    const scenarioTriggerValue = hasTrigger
      ? (local && hasRetainedValue(referenceTrigger.trigger_level)
        ? formatDiagnosticNumber(referenceTrigger.trigger_level)
        : "Có mức tham chiếu (chỉ hiện trạng thái)")
      : "Chưa có dữ liệu";
    return `
          <section class="ws-drawer-overview" aria-label="Tóm tắt quyết định" data-decision-ticker="${escHtml(ticker)}" data-publication-surface="${escHtml(surface)}">
            <div class="ws-drawer-overview-head"><div><div class="section-eyebrow">Tóm tắt nghiên cứu</div><h4>${escHtml(ticker)} <span>${sectorDisplayHtml(card.sector)}</span></h4></div>${actionPostureHtml(card)}</div>
            <div class="ws-drawer-keyline">${evidenceCurrencyHtml(card.evidence_currency)} · ${opportunityPriorityHtml(card)}</div>
            <div class="ws-drawer-keyline">${pill(card.entry_state, "tactical_state")} · ${pill(card.research_stance_readiness, "research_readiness")} · ${pill(card.entry_action, "entry_action")} · ${researchScreenHtml(card)}</div>
            ${lensReconciliationHtml(card, surfOpts)}
            <div class="ws-drawer-facts">${priceFactHtml}${triggerFactHtml}${invalidation.boundary_type ? `<span>Vô hiệu <b>${escHtml(conditionHeadline(invalidation).label)}</b></span>` : ""}</div>
            ${!local && (hasPrice || hasTrigger) ? `<p class="cockpit-note mb-1" data-public-status-note="true">${escHtml(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}
            <p>${escHtml(`Quyết định hành động: ${actionPostureLabel(card)} (${evidenceCurrencyLabel(card.evidence_currency)}).`)}</p>
            <ul>${compactReasons(card, 3).map((reason) => `<li>${escHtml(reason)}</li>`).join("")}</ul>
          </section>

          <section class="ws-section" aria-labelledby="ws-section-price-${escHtml(ticker)}">
            <h5 id="ws-section-price-${escHtml(ticker)}" class="ws-section-title">Giá &amp; xu hướng</h5>
            ${technicalSnapshotHtml(card, surfOpts)}
            <div class="ws-evidence-summary-item"><div>${helpLabelHtml("Mức độ tin cậy của bằng chứng")}${evidenceQualityHtml(technicalQuality)}</div><strong>${escHtml(formatWorkspaceState(card.entry_state, "tactical_state"))}</strong><p>${escHtml(technicalQuality.why)}</p></div>
            <div class="ws-selected-signal" data-selected-signal-for="${escHtml(ticker)}"><p class="cockpit-note">Đang kiểm tra mẫu hình nến và cấu trúc dòng tiền (SMC)…</p></div>
          </section>

          <section class="ws-section" aria-labelledby="ws-section-signal-${escHtml(ticker)}">
            <h5 id="ws-section-signal-${escHtml(ticker)}" class="ws-section-title">Tín hiệu &amp; động lượng</h5>
            ${signalVelocitySummaryHtml(card)}
          </section>

          <section class="ws-section" aria-labelledby="ws-section-flow-${escHtml(ticker)}">
            <h5 id="ws-section-flow-${escHtml(ticker)}" class="ws-section-title">Dòng tiền</h5>
            ${flowPriceSummaryHtml(card)}
            ${investorMetricsGridHtml(card, surfOpts, ["foreign_flow_state", "flow_price_relationship", "flow_persistence_5session"], "Chi tiết")}
          </section>

          <section class="ws-section" aria-labelledby="ws-section-fundamentals-${escHtml(ticker)}">
            <h5 id="ws-section-fundamentals-${escHtml(ticker)}" class="ws-section-title">Cơ bản &amp; định giá</h5>
            <div class="ws-evidence-summary-item"><div>${helpLabelHtml("Nền tảng")}${evidenceQualityHtml(foundationQuality)}</div><strong>${escHtml(formatWorkspaceState(fundamental.state, "fundamental_state"))}</strong><p>${escHtml(formatWorkspaceState(fundamental.trajectory, "fundamental_trajectory"))}</p></div>
            ${financialPeriodHtml(card)}
            ${valuationEvidenceSummaryHtml(val, surfOpts)}
            ${bookBasisNoteHtml(val, surfOpts)}
            ${opts.q3Successor === null
              ? '<p class="cockpit-note">Chưa có dữ liệu nghiên cứu bổ sung quý III/2026 trong bản phát hành này.</p>'
              : q3SuccessorHtml(q3SuccessorFor(opts, ticker), surfOpts)}
            ${investorMetricsGridHtml(card, surfOpts, ["gross_margin", "net_margin", "revenue_growth_yoy", "net_income_growth_yoy", "operating_cash_flow_sign", "roe", "roa", "debt_to_equity", "ebitda"], "Cơ bản")}
            ${returnBalanceMetricsHtml(fundamental, surfOpts)}
            ${investorMetricsGridHtml(card, surfOpts, ["pe_ttm", "pb", "ps_ttm", "ev_sales", "ev_ebitda"], "Định giá")}
          </section>

          <section class="ws-section" aria-labelledby="ws-section-scenario-${escHtml(ticker)}">
            <h5 id="ws-section-scenario-${escHtml(ticker)}" class="ws-section-title">Kịch bản &amp; mốc quan trọng</h5>
            <div class="cockpit-grid mb-2">
              ${kpiHtml("Mức kích hoạt tham chiếu", scenarioTriggerValue)}
              ${kpiHtml("Trạng thái kích hoạt", pill(referenceTrigger.trigger_state || referenceTrigger.status, "confirmation_state"))}
            </div>
            <div class="mt-1"><b>Vô hiệu kỹ thuật</b> ${pill(((card.invalidation || {}).technical || {}).status, "invalidation_state")}</div>
            <div class="mt-1"><b>Vô hiệu nền tảng doanh nghiệp</b> ${pill(((card.invalidation || {}).fundamental || {}).status, "invalidation_state")}</div>
            <div class="cockpit-note mt-2">Mức tham chiếu không tự xác lập quyền mở vị thế — chỉ trạng thái đã kích hoạt mới có thể nâng trạng thái hành động.</div>
            <div class="mt-2 cockpit-note">Hồ sơ nghiên cứu dự kiến: ${pill((card.prospective_case || {}).status, "prospective_case")} · vòng đời luận điểm: ${escHtml(formatWorkspaceState((card.prospective_case || {}).thesis_lifecycle_state, "prospective_case"))}</div>
          </section>

          <details class="ws-deep-evidence"><summary>Dữ liệu &amp; phương pháp</summary><div class="cockpit-detail-grid">
            <div class="card"><div class="card-header"><h6>Quyết định</h6></div><div class="card-body">
              <b>Mã</b> ${escHtml(ticker)} · <b>Ngành</b> ${sectorDisplayHtml(card.sector)}<br>
              <div class="mt-1"><b>Phạm vi nghiên cứu chính thức</b> ${card.official_research_scope ? pill(card.official_research_scope.scope_bucket, "official_scope") : pill(null, "official_scope")}${
                card.official_research_scope && card.official_research_scope.current_research_scope_reason
                  ? ` <span class="cockpit-note">(${escHtml(OFFICIAL_SCOPE_REASON_VI[card.official_research_scope.current_research_scope_reason] || "Lý do chưa có bản dịch")})</span>` : ""
              }</div>
              <div class="mt-1"><b>Quyết định hành động</b> ${actionPostureHtml(card)} ${evidenceCurrencyHtml(card.evidence_currency)} <span class="cockpit-note">(quyết định chính, từ Quyết định tích hợp)</span></div>
              <div class="mt-1"><b>Vị thế</b> ${pill(((card.position_context || {}).position_state) || "UNKNOWN_POSITION_NOT_SUPPLIED", "position_context")} · ${opportunityPriorityHtml(card)}</div>
              <div class="mt-1"><b>Sàng lọc nghiên cứu (phụ)</b> ${researchScreenLabel(card) === formatWorkspaceState(card.research_stance, "research_stance") ? pill(card.research_stance, "research_stance") : researchScreenHtml(card)} <span class="cockpit-note">(bối cảnh sàng lọc/ứng viên, không phải quyết định hành động)</span></div>
              <div class="mt-1"><b>Mức sẵn sàng kỹ thuật</b> ${pill(card.entry_action, "entry_action")} <span class="cockpit-note">thiết lập kỹ thuật: ${pill(card.entry_state, "tactical_state")}</span>${VETO_RESEARCH_STANCES.has(card.research_stance) || lensReconciliationHtml(card, surfOpts) ? ' <span class="cockpit-state blocked">Không phải tín hiệu mua</span>' : ""}</div>
              ${stanceEntryGuidance(card.research_stance, card.entry_action) ? `<div class="cockpit-note mt-2">${escHtml(stanceEntryGuidance(card.research_stance, card.entry_action))}</div>` : ""}
              <div class="mt-2"><b>Lý do xác định (bằng chứng ủng hộ)</b>${listHtml(why.deterministic_reasons, "rule_condition")}</div>
              <div class="mt-2"><b>Bối cảnh đối trọng</b>${listHtml(why.counterbalancing_context, "rule_condition")}</div>
              <div class="mt-2"><b>Cảnh báo</b>${listHtml((card.counter_thesis || {}).warnings, "rule_condition")}</div>
              <div class="mt-2"><b>Phản luận chính</b>${listHtml((card.counter_thesis || {}).key_counter_thesis, "rule_condition")}</div>
              <div class="mt-2"><b>Trục chưa có dữ liệu</b>${listHtml((card.counter_thesis || {}).unavailable_dimensions, "rule_condition")}</div>
              <div class="mt-2 cockpit-note">kết quả phía trước: ${pill((card.prospective_case || {}).forward_outcome_status, "prospective_case")}</div>
            </div></div>
            <div class="card"><div class="card-header"><h6>Doanh nghiệp</h6></div><div class="card-body">
              ${fundamentalDiagnosticsHtml(fundamental, surfOpts)}
              ${officialFinancialContextHtml(val.official_financial_context)}
            </div></div>
            <div class="card"><div class="card-header"><h6>Định giá</h6></div><div class="card-body">
              <div class="mb-2"><b>Trạng thái định giá tương đối</b> ${pill(val.relative_research_state, "valuation_state")}</div>
              ${valuationDiagnosticsHtml(val, surfOpts)}
              ${(() => {
                const vc = getValuationCoverage();
                const methods = vc && vc.extractValuationMethods(val);
                if (!methods || !Object.keys(methods).length) return "";
                // LOCAL only: attach the private valuation index row when already loaded for this session.
                const localRow = surface === "LOCAL" && typeof vc.localRowFor === "function" ? vc.localRowFor(ticker, card.as_of_session) : undefined;
                if (surface === "LOCAL" && localRow === undefined && typeof vc.loadLocalIndex === "function") vc.loadLocalIndex(card.as_of_session);
                return `<div class="mt-3">${vc.renderTickerValuationMethodsHtml(ticker, methods, { session: card.as_of_session, publicationSurface: surface, localValuationRow: localRow })}</div>`;
              })()}
            </div></div>
            <div class="card"><div class="card-header"><h6>Kỹ thuật</h6></div><div class="card-body">
              <b>Kỹ thuật</b> ${pill((why.tactical_evidence || {}).primary_entry_state, "tactical_state")}<br>
              <div class="mt-2"><b>Nhãn thiết lập</b>${listHtml(card.setup_tags, "setup_tag")}</div>
              <div class="mt-2"><b>Thị trường/ngành</b> ${sectorDiagnosticHtml(marketSector, surfOpts)}</div>
              <div class="mt-2"><a class="tactical-link" data-candle-link href="investment-workspace.html?view=technical&amp;ticker=${encodeURIComponent(card.ticker || "")}">Mẫu hình nến &amp; chỉ báo kỹ thuật phiên này →</a></div>
            </div></div>
            <div class="card"><div class="card-header"><h6>Xu hướng tín hiệu</h6></div><div class="card-body">
              ${signalVelocityDeepHtml(card)}
            </div></div>
            <div class="card"><div class="card-header"><h6>Kích hoạt / Vô hiệu</h6></div><div class="card-body">
              <div class="cockpit-grid mb-2">${kpiHtml("Trạng thái biên", pill((card.confirmation || {}).status, "confirmation_state"))}${kpiHtml("Trạng thái kích hoạt thực tế", pill((card.confirmation || {}).confirmation_trigger_state, "confirmation_state"))}</div>
              <div class="cockpit-note mb-2">Trạng thái biên cho biết điều kiện kích hoạt đã được gắn (có giá trị/toán tử cơ sở) — không phải bằng chứng điều kiện đã kích hoạt. Chỉ trạng thái đã kích hoạt mới có thể nâng trạng thái hành động lên ứng viên mở vị thế.</div>
              ${conditionVisibleHtml(card.confirmation || {}, surfOpts)}
              <hr class="my-3">
              <b>Mức kích hoạt tham chiếu</b>
              ${referenceTriggerHtml(referenceTrigger, surfOpts)}
              <hr class="my-3">
              <b>${((card.invalidation || {}).technical || {}).semantic === "STANCE_RECONSIDERATION_WATCH" ? "Điều gì sẽ làm trạng thái này đáng xem xét lại" : "Kỹ thuật (vô hiệu luận điểm)"}</b> ${pill(((card.invalidation || {}).technical || {}).status, "invalidation_state")}
              ${((card.invalidation || {}).technical || {}).semantic === "STANCE_RECONSIDERATION_WATCH" ? '<div class="cockpit-note mb-1">Tư thế này là điều kiện cấm mở vị thế mới, không có luận điểm dài hạn để vô hiệu — biên này cho biết khi nào lệnh cấm đáng được xem xét lại, không phải điều kiện vô hiệu luận điểm.</div>' : ""}
              ${conditionVisibleHtml((card.invalidation || {}).technical || {}, surfOpts)}
              <b>Nền tảng doanh nghiệp</b> ${pill(((card.invalidation || {}).fundamental || {}).status, "invalidation_state")}
              ${conditionVisibleHtml((card.invalidation || {}).fundamental || {}, surfOpts)}
            </div></div>
            <div class="card"><div class="card-header"><h6>Chất xúc tác</h6></div><div class="card-body">
              ${catalystDiagnosticsHtml(catalyst)}
            </div></div>
            <div class="card"><div class="card-header"><h6>Thanh khoản</h6></div><div class="card-body">
              ${liquidityDiagnosticsHtml(liquidity, surfOpts)}
            </div></div>
            <div class="card"><div class="card-header"><h6>Quan hệ dòng ngoại – giá</h6></div><div class="card-body">
              ${flowPriceDeepHtml(card)}
            </div></div>
            <div class="card"><div class="card-header"><h6>Danh mục</h6></div><div class="card-body">
              ${portfolio && portfolio.evaluated ? `
                ${pill(portfolio.status, "portfolio_state")} · Nắm giữ: ${pill(portfolio.holding_status, "portfolio_state")} ${portfolio.weight != null ? `(${escHtml(portfolio.weight)})` : ""}<br>
                <b>Tập trung ngành (hiện có)</b> ${escHtml(portfolio.existing_sector_concentration_weight)}<br>
                <b>Tập trung kỹ thuật</b>${listHtml(Object.entries(portfolio.tactical_concentration || {}).map(([k, v]) => `${k}: ${v}`))}
                <b>Chân trời rủi ro chung</b> ${escHtml(portfolio.selected_joint_risk_horizon)} · ${pill(portfolio.joint_risk_status, "data_fitness")}<br>
                <b>Tương quan cặp</b> ${pill(portfolio.pairwise_correlation_status, "data_fitness")}<br>
                <b>Vi phạm hạn mức người dùng</b>${listHtml((portfolio.user_limit_breaches || []).map((b) => JSON.stringify(b)))}
                <b>Thanh khoản (vị thế đang nắm)</b> ${pill(portfolio.liquidity_research_context, "liquidity_state")} · Lệnh chính xác: ${pill(portfolio.exact_execution_capacity_status, "liquidity_state")}
              ` : `${pill("NOT_EVALUATED", "portfolio_state")}<div class="cockpit-note mt-1">${escHtml(formatWorkspaceState((portfolio || {}).reason, "portfolio_state") || "Chưa có bối cảnh danh mục. Tải một tệp bên trên, hoặc mở Trình soạn danh mục.")}</div>`}
              <div class="cockpit-note mt-2">Tư thế nghiên cứu của mã độc lập với mức phù hợp danh mục và không bị danh mục làm thay đổi.</div>
              <div class="mt-2"><a href="portfolio.html" class="cockpit-note">Mở Trình soạn danh mục &rarr;</a></div>
            </div></div>
            <div class="card"><div class="card-header"><h6>Dữ liệu</h6></div><div class="card-body">
              <div class="table-responsive"><table class="cockpit-table"><thead><tr><th>Trục</th><th>Độ mới dữ liệu</th><th>Phiên/kỳ nguồn</th><th>Proxy / đã xác nhận</th></tr></thead><tbody>
                ${Object.keys((card.lineage || {}).per_axis_freshness || {}).sort().map((axis) => `<tr><td>${escHtml(axisDisplayLabel(axis))}</td><td>${pill((card.lineage.per_axis_freshness || {})[axis], "freshness")}</td><td>${escHtml(unavailableText((card.lineage.per_axis_source_session || {})[axis]))}</td><td>${pill((card.lineage.per_axis_proxy_or_qualified_state || {})[axis], "data_fitness")}</td></tr>`).join("")}
              </tbody></table></div>
              <div class="cockpit-note mt-2">Bằng chứng sâu: ${pill(card.lineage && card.lineage.deep_evidence_availability, "data_fitness")}</div>
              <b>Điều kiện chặn</b>${listHtml(((card.lineage || {}).blockers || []).map((b) => `${axisDisplayLabel(b.axis)}: ${formatWorkspaceState(b.readiness, "research_readiness")} (${formatWorkspaceState(b.freshness_status, "freshness")})`))}
              <div class="mt-2">${provenanceBlock(sourceArtifacts && Object.keys(sourceArtifacts).length ? JSON.stringify(sourceArtifacts, null, 2) : "")}</div>
            </div></div>
          </div></details>`;
  }

  function renderDecisionCard(card, container, options) {
    const html = decisionCardHtml(card, options);
    if (container) container.innerHTML = html;
    return html;
  }

  function renderDecisionCardSurfaces(card, containers, options) {
    const html = decisionCardHtml(card, options);
    (containers || []).forEach((container) => {
      if (container) container.innerHTML = html;
    });
    return html;
  }

  // ---------------------------------------------------------------------
  // Browser-only rendering
  // ---------------------------------------------------------------------
  if (typeof document !== "undefined" && document.body && document.body.dataset.page === "investment-workspace") {
    (function renderInBrowser() {
      // Aliases only -- tone/pill computation lives once, at module scope (see pill() above),
      // routed through value-format.js's domain-aware tone contract.
      const esc = escHtml;
      const unavailable = unavailableLabel;

      let WORKSPACE = null;
      let ACTIVE_FILTERS = [];
      let SEARCH_QUERY = "";
      let PORTFOLIO_OVERRIDE = null;
      let SELECTED_TICKER = null;
      let WORKSPACE_VIEW = "opportunities";
      let SIGNAL_SNAPSHOT_PROMISE = null;
      let CURRENT_CANDLE_PROMISE = null;
      let COCKPIT_PROMISE = null;
      let COCKPIT_SESSION = null;
      let COCKPIT_WATCHLIST_BOUND = false;
      let ensureCockpitLoaded = () => Promise.resolve(null);

      function sharedLoadJson(url) {
        const scope = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null);
        const vf = scope && scope.VSValueFormat;
        if (vf && typeof vf.loadSharedJson === "function") {
          return vf.loadSharedJson(url);
        }
        return fetch(url, { cache: "no-cache" }).then((r) => {
          if (!r.ok) {
            const err = new Error(`HTTP_${r.status}`);
            err.status = r.status;
            throw err;
          }
          return r.json();
        });
      }
      const VALID_VIEWS = ["opportunities", "portfolio", "watchlist", "explore", "technical"];
      // INVESTOR_EVIDENCE_INVESTIGATION_WORKBENCH_V1: dossier / compare / journal share the same
      // index fetch and selected-ticker state; investigation-workbench.js renders their panels.
      // INVESTOR_CASE_DESK_LOCAL_REVIEW_INTEGRATION_V1: "case" shows one browser-local Consumer
      // Case Desk case next to the published session; case-desk-review.js owns that panel.
      const WORKBENCH_VIEWS = ["dossier", "compare", "journal", "case"];
      const ALL_VIEWS = VALID_VIEWS.concat(WORKBENCH_VIEWS);

      function effectivePortfolio(ticker, card) {
        if (PORTFOLIO_OVERRIDE) return joinPortfolioResearch(ticker, card.sector, PORTFOLIO_OVERRIDE);
        return card.portfolio;
      }

      function renderFilterChips() {
        const groups = {};
        FILTERS.forEach((f) => { (groups[f.group] = groups[f.group] || []).push(f); });
        document.getElementById("filter-chips").innerHTML = Object.entries(groups).map(([group, items]) => `
          <div class="ws-filter-group"><span class="cockpit-note ws-filter-group-label">${esc(FILTER_GROUP_LABELS[group] || group)}</span>
            ${items.map((f) => `<button type="button" class="cockpit-chip ws-filter-chip${ACTIVE_FILTERS.includes(f.id) ? " active" : ""}" data-filter="${f.id}">${esc(f.label)}</button>`).join("")}
          </div>`).join("");
      }

      function filteredTickers() {
        const cards = WORKSPACE.cards;
        const localActive = Boolean(isLocalSurface() && LOCAL_INDEX_RESULT && LOCAL_INDEX_RESULT.ok === true && LOCAL_INDEX_RESULT.rowsByTicker);
        const rowsByTicker = localActive ? LOCAL_INDEX_RESULT.rowsByTicker : null;
        return Object.keys(cards)
          .filter((t) => matchesFilters(cards[t], ACTIVE_FILTERS) && matchesSearch(t, cards[t], SEARCH_QUERY, rowsByTicker ? localRowForTicker(rowsByTicker, t) : null))
          .sort();
      }

      // capability-sync may finish before or after the workspace. Fill only
      // missing cells, leaving the published cards and public surface untouched.
      let technicalIndex;
      function fillLocalCloses() {
        if (!WORKSPACE || !technicalIndex || !isLocalSurface() ||
            technicalIndex.as_of_session !== WORKSPACE.as_of_session ||
            technicalIndex.as_of_session !== window.BUILD_INFO?.market_session) return;
        const fmt = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 4 });
        document.querySelectorAll("[data-missing-price]").forEach(cell => {
          const record = technicalIndex.tickers?.[cell.dataset.missingPrice];
          if (Number.isFinite(record?.close) && record.close > 0 && !record.value_redacted_for_public) {
            cell.textContent = fmt.format(record.close);
            cell.title = "Giá đóng cửa cùng phiên từ dữ liệu kỹ thuật";
          }
        });
      }
      document.addEventListener("vs:technical-index", event => {
        if (event.detail?.contract_version !== "dashboard_technical_structure_index/v1") return;
        technicalIndex = event.detail;
        fillLocalCloses();
      });

      function renderRow(ticker) {
        const card = WORKSPACE.cards[ticker];
        const local = isLocalSurface();
        const isSelected = ticker === SELECTED_TICKER;
        const trigger = card.reference_trigger || (card.tactical || {}).reference_trigger || {};
        const invalidation = ((card.invalidation || {}).technical || {});
        const price = retainedPrice(card);
        const hasPrice = hasRetainedValue(price) || card.value_redacted_for_public === true || card.price_available === true;
        const hasTrigger = hasRetainedValue(trigger.trigger_level) || trigger.value_redacted_for_public === true || trigger.trigger_level_redacted_for_public === true;
        const priceCell = hasPrice
          ? (local && hasRetainedValue(price) ? `<b>${esc(formatDiagnosticNumber(price))}</b>` : '<span class="cockpit-note" data-public-status-only="true">Có giá</span>')
          : '<span class="cockpit-note">—</span>';
        const triggerCell = hasTrigger
          ? (local && hasRetainedValue(trigger.trigger_level) ? esc(formatDiagnosticNumber(trigger.trigger_level)) : '<span class="cockpit-note" data-public-status-only="true">Có mức tham chiếu</span>')
          : '<span class="cockpit-note">Chưa có mức kích hoạt</span>';
        return `<tr data-row-ticker="${esc(ticker)}" class="${isSelected ? "ws-row-selected" : ""}" style="cursor: pointer;">
          <td class="sticky-col">
            <button type="button" class="btn btn-link p-0 ws-ticker-link fw-bold font-monospace text-start" data-select-ticker="${esc(ticker)}" aria-label="Xem chi tiết ${esc(ticker)}">${esc(ticker)}</button>
          </td>
          <td>${pill(card.entry_state, "tactical_state")}<div class="cockpit-note">${sectorDisplayHtml(card.sector)}</div></td>
          <td${local && !hasPrice ? ` data-missing-price="${esc(ticker)}"` : ""}>${priceCell}</td>
          <td>${rowSignalVelocityHtml(card)}</td>
          <td>${rowFlowPriceHtml(card)}</td>
          <td data-label="Kích hoạt tham chiếu">${triggerCell}</td>
          <td data-label="Vô hiệu">${invalidation.boundary_type ? esc(conditionHeadline(invalidation).label) : '<span class="cockpit-note">Chưa đủ dữ liệu vô hiệu</span>'}</td>
          <td>${actionPostureHtml(card)}<div>${evidenceCurrencyHtml(card.evidence_currency)}</div></td>
          <td class="cockpit-note" data-label="Điểm cần xem">${esc(compactReasons(card, 1)[0])}</td>
        </tr>`;
      }

      // GLASSY_SHELL_V1: no "four notable" cards (they were the first four eligible cards A-Z, and
      // ranking is prohibited). The section now opens every ticker by published posture: each
      // chip applies the matching posture filter to the full list below and shows its count.
      let POSTURE_COUNTS = null;
      function renderDecisionFocus() {
        const root = document.getElementById("decision-focus");
        if (!root) return;
        const postureFilters = FILTERS.filter((f) => f.group === "posture");
        if (!POSTURE_COUNTS) {
          const cards = Object.values(WORKSPACE.cards);
          POSTURE_COUNTS = Object.fromEntries(postureFilters.map((f) => [f.id, cards.filter((c) => f.test(c)).length]));
        }
        root.innerHTML = `<p class="cockpit-note ws-posture-note">${esc(Object.keys(WORKSPACE.cards).length.toLocaleString("vi-VN"))} mã, nhóm theo trạng thái hành động đã công bố. Bấm một nhóm để lọc danh sách bên dưới; đây không phải xếp hạng.</p>`
          + `<div class="ws-posture-chips" role="group" aria-label="Lọc theo trạng thái hành động">${postureFilters.map((f) => `<button type="button" class="ws-posture-chip" data-posture-filter="${esc(f.id)}" aria-pressed="${ACTIVE_FILTERS.includes(f.id) ? "true" : "false"}"${POSTURE_COUNTS[f.id] ? "" : " disabled"}><span>${esc(f.label)}</span><strong>${esc(POSTURE_COUNTS[f.id].toLocaleString("vi-VN"))}</strong></button>`).join("")}</div>`;
      }

      function renderList() {
        const tickers = filteredTickers();
        document.getElementById("opportunity-rows").innerHTML = tickers.map(renderRow).join("");
        fillLocalCloses();
        renderDecisionFocus();
        document.getElementById("row-count").textContent = `${tickers.length} / ${Object.keys(WORKSPACE.cards).length}`;
        document.getElementById("filter-count").textContent = ACTIVE_FILTERS.length ? `${ACTIVE_FILTERS.length} bộ lọc đang bật` : "";
        // PHASE 12 -- visible on the collapsed "Bộ lọc" control itself, so the reader can see a
        // filter is active without opening the panel.
        const badge = document.getElementById("filter-summary-badge");
        if (badge) {
          badge.textContent = ACTIVE_FILTERS.length ? String(ACTIVE_FILTERS.length) : "";
          badge.hidden = !ACTIVE_FILTERS.length;
        }
      }

      // Phân tích (analysis) view: shares WORKSPACE.cards, ACTIVE_FILTERS and SEARCH_QUERY with
      // the Cơ hội view. analysisEvidenceHtml/analysisRowHtml/analysisKpi are pure and live at
      // module scope (see above) so they're directly unit-testable, same as decisionCardHtml.
      let LOCAL_INDEX_RESULT = null;
      let LOCAL_INDEX_PROMISE = null;
      let LOCAL_INDEX_SESSION = null;
      let LOCAL_CONTROLS_MOUNTED = false;
      let LOCAL_SORT_BOUND = false;
      let LOCAL_INDUSTRY_OPTIONS = [];
      let LOCAL_INDUSTRY_URL_APPLIED = false;
      let INDUSTRY_OVERVIEW_INDEX = null;
      let INDUSTRY_OVERVIEW_ROWS = null;
      const INDUSTRY_OVERVIEW_SORT = { key: "", dir: "" };
      let LOCAL_LAST_ANALYSIS_ROWS = [];
      let LOCAL_PRESET_BUTTONS = [];
      const LOCAL_ANALYSIS_STATE = {
        filters: defaultLocalAnalysisFilters(""),
        sortKey: "",
        sortDir: "",
        viewMode: readLocalAnalysisView(),
      };

      function syncLocalAnalysisParams() {
        try {
          if (!window.history || typeof window.history.replaceState !== "function") return;
          const url = applyLocalAnalysisParamsToUrl(window.location.href, LOCAL_ANALYSIS_STATE);
          window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
        } catch (_) {}
      }

      function syncLocalAnalysisInputsFromState() {
        for (let i = 0; i < LOCAL_ANALYSIS_FILTER_META.length; i++) {
          const meta = LOCAL_ANALYSIS_FILTER_META[i];
          const el = document.getElementById(meta.inputId);
          if (!el) continue;
          if (meta.kind === "check") el.checked = Boolean(LOCAL_ANALYSIS_STATE.filters[meta.key]);
          else el.value = LOCAL_ANALYSIS_STATE.filters[meta.key] || "";
        }
      }

      function syncLocalPresetUi() {
        const activeId = matchingLocalPresetId(
          LOCAL_ANALYSIS_STATE.filters,
          LOCAL_ANALYSIS_STATE.sortKey,
          LOCAL_ANALYSIS_STATE.sortDir
        );
        const activePreset = LOCAL_ANALYSIS_PRESETS.find((p) => p.id === activeId) || null;
        LOCAL_PRESET_BUTTONS.forEach((btn) => {
          if (!btn) return;
          const isAct = Boolean(activePreset && btn.dataset && btn.dataset.localPreset === activePreset.id);
          if (btn.classList && typeof btn.classList.toggle === "function") btn.classList.toggle("is-active", isAct);
          if (typeof btn.setAttribute === "function") btn.setAttribute("aria-pressed", isAct ? "true" : "false");
        });
        const desc = document.getElementById("ws-local-preset-desc");
        if (desc) {
          desc.textContent = activePreset ? activePreset.description : "";
          desc.hidden = !activePreset;
        }
      }

      function downloadLocalAnalysisCsv() {
        if (!WORKSPACE || !LOCAL_INDEX_RESULT || LOCAL_INDEX_RESULT.ok !== true) return;
        const csv = buildLocalAnalysisCsv(LOCAL_LAST_ANALYSIS_ROWS, LOCAL_INDEX_RESULT, {
          cards: WORKSPACE.cards,
          session: WORKSPACE.as_of_session,
        });
        const filename = localAnalysisCsvFilename(LOCAL_INDEX_RESULT.session || WORKSPACE.as_of_session);
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const link = document.createElement("a");
        const canObjUrl = typeof URL !== "undefined" && typeof URL.createObjectURL === "function";
        const href = canObjUrl ? URL.createObjectURL(blob) : "";
        link.href = href;
        link.download = filename;
        if (typeof link.setAttribute === "function") link.setAttribute("download", filename);
        if (typeof link.click === "function") link.click();
        if (canObjUrl && typeof URL.revokeObjectURL === "function") {
          setTimeout(() => { try { URL.revokeObjectURL(href); } catch (_) {} }, 0);
        }
      }

      function removeSingleLocalFilter(filterKey) {
        const meta = LOCAL_ANALYSIS_FILTER_META.find((m) => m.key === filterKey && !m.relaxes);
        if (!meta) return;
        LOCAL_ANALYSIS_STATE.filters[meta.key] = meta.clearValue;
        const el = document.getElementById(meta.inputId);
        if (el) {
          if (meta.kind === "check") el.checked = false;
          else el.value = "";
        }
        syncLocalAnalysisParams();
        renderAnalysisView();
      }

      function renderLocalIndustryOverviewBody() {
        const body = document.getElementById("ws-local-industry-overview-body");
        if (!body || INDUSTRY_OVERVIEW_ROWS === null) return;
        body.innerHTML = localIndustryOverviewHtml(INDUSTRY_OVERVIEW_ROWS, INDUSTRY_OVERVIEW_SORT.key, INDUSTRY_OVERVIEW_SORT.dir);
      }

      function applyLocalIndustryChoice(industryValue, opts) {
        const next = resolveIndustryFromQuery(industryValue, LOCAL_INDUSTRY_OPTIONS);
        LOCAL_ANALYSIS_STATE.filters.industry = next;
        const indSelect = document.getElementById("ws-local-industry");
        if (indSelect) indSelect.value = next;
        syncLocalAnalysisParams();
        renderAnalysisView();
        if (opts && opts.scrollToTable) {
          const table = document.getElementById("analysis-table");
          if (table && typeof table.scrollIntoView === "function") {
            table.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
      }

      function ensureLocalIndexLoaded() {
        if (!WORKSPACE || !isLocalSurface()) return Promise.resolve(null);
        const wsSession = WORKSPACE.as_of_session || "";
        if (LOCAL_INDEX_PROMISE && LOCAL_INDEX_SESSION === wsSession) return LOCAL_INDEX_PROMISE;
        const vc = getValuationCoverage();
        if (!vc || typeof vc.loadLocalIndex !== "function") return Promise.resolve(null);
        const pending = vc.loadLocalIndex(wsSession)
          .then((res) => {
            if (LOCAL_INDEX_PROMISE !== pending) return LOCAL_INDEX_RESULT;
            LOCAL_INDEX_RESULT = res && res.ok === true ? res : null;
            if (!LOCAL_INDEX_RESULT && (!res || res.reason !== "LOCAL_VALUATION_INDEX_SESSION_MISMATCH")) {
              LOCAL_INDEX_PROMISE = null;
              LOCAL_INDEX_SESSION = null;
            }
            if (LOCAL_INDEX_RESULT && WORKSPACE_VIEW === "explore") renderAnalysisView();
            return LOCAL_INDEX_RESULT;
          })
          .catch(() => {
            if (LOCAL_INDEX_PROMISE === pending) {
              LOCAL_INDEX_PROMISE = null;
              LOCAL_INDEX_SESSION = null;
            }
            LOCAL_INDEX_RESULT = null;
            return null;
          });
        LOCAL_INDEX_PROMISE = pending;
        LOCAL_INDEX_SESSION = wsSession;
        return pending;
      }

      function setLocalAnalysisView(nextView) {
        const normalized = normalizeLocalAnalysisView(nextView);
        if (LOCAL_ANALYSIS_STATE.viewMode === normalized) return;
        LOCAL_ANALYSIS_STATE.viewMode = normalized;
        writeLocalAnalysisView(normalized);
        const prevScrollX = typeof window.scrollX === "number" ? window.scrollX : null;
        const prevScrollY = typeof window.scrollY === "number" ? window.scrollY : null;
        renderAnalysisView();
        if (
          prevScrollX !== null && prevScrollY !== null &&
          typeof window.scrollTo === "function" &&
          (window.scrollX !== prevScrollX || window.scrollY !== prevScrollY)
        ) {
          window.scrollTo(prevScrollX, prevScrollY);
        }
      }

      function syncLocalAnalysisViewSwitch(viewMode) {
        const isCompact = normalizeLocalAnalysisView(viewMode) === "compact";
        const compactBtn = document.getElementById("ws-analysis-view-compact");
        const fullBtn = document.getElementById("ws-analysis-view-full");
        if (compactBtn) {
          if (compactBtn.classList && typeof compactBtn.classList.toggle === "function") compactBtn.classList.toggle("is-active", isCompact);
          if (typeof compactBtn.setAttribute === "function") compactBtn.setAttribute("aria-pressed", isCompact ? "true" : "false");
        }
        if (fullBtn) {
          if (fullBtn.classList && typeof fullBtn.classList.toggle === "function") fullBtn.classList.toggle("is-active", !isCompact);
          if (typeof fullBtn.setAttribute === "function") fullBtn.setAttribute("aria-pressed", !isCompact ? "true" : "false");
        }
      }

      function mountLocalAnalysisControls(matchCount) {
        const host = document.getElementById("analysis-local-controls");
        if (!host || LOCAL_CONTROLS_MOUNTED) return;
        host.innerHTML = analysisLocalControlsHtml(matchCount, LOCAL_ANALYSIS_STATE.viewMode, {
          industries: LOCAL_INDUSTRY_OPTIONS,
          selectedIndustry: LOCAL_ANALYSIS_STATE.filters.industry,
          filters: LOCAL_ANALYSIS_STATE.filters,
          sortKey: LOCAL_ANALYSIS_STATE.sortKey,
          sortDir: LOCAL_ANALYSIS_STATE.sortDir,
        });
        LOCAL_CONTROLS_MOUNTED = true;
        LOCAL_PRESET_BUTTONS = typeof host.querySelectorAll === "function"
          ? Array.from(host.querySelectorAll("[data-local-preset]") || [])
          : [];
        syncLocalAnalysisInputsFromState();
        host.addEventListener("click", (e) => {
          const target = e && e.target;
          const btn = target && typeof target.closest === "function" ? target.closest("[data-local-preset]") : null;
          if (!btn || !btn.dataset) return;
          const next = applyLocalPresetToState(
            btn.dataset.localPreset,
            LOCAL_ANALYSIS_STATE.filters,
            LOCAL_ANALYSIS_STATE.sortKey,
            LOCAL_ANALYSIS_STATE.sortDir
          );
          LOCAL_ANALYSIS_STATE.filters = next.filters;
          LOCAL_ANALYSIS_STATE.sortKey = next.sortKey;
          LOCAL_ANALYSIS_STATE.sortDir = next.sortDir;
          syncLocalAnalysisInputsFromState();
          syncLocalAnalysisParams();
          renderAnalysisView();
        });
        if (LOCAL_INDUSTRY_OPTIONS.length) {
          const indSelect = document.getElementById("ws-local-industry");
          if (indSelect) {
            indSelect.value = LOCAL_ANALYSIS_STATE.filters.industry || "";
            indSelect.addEventListener("change", () => {
              applyLocalIndustryChoice(indSelect.value);
            });
          }
          const overviewDetails = document.getElementById("ws-local-industry-overview");
          if (overviewDetails) {
            overviewDetails.addEventListener("toggle", () => {
              if (!overviewDetails.open || !LOCAL_INDEX_RESULT || !LOCAL_INDEX_RESULT.rowsByTicker) return;
              if (INDUSTRY_OVERVIEW_INDEX !== LOCAL_INDEX_RESULT) {
                INDUSTRY_OVERVIEW_ROWS = buildLocalIndustryOverview(LOCAL_INDEX_RESULT.rowsByTicker, WORKSPACE ? WORKSPACE.cards : null);
                INDUSTRY_OVERVIEW_INDEX = LOCAL_INDEX_RESULT;
              }
              renderLocalIndustryOverviewBody();
            });
          }
          const overviewBody = document.getElementById("ws-local-industry-overview-body");
          if (overviewBody) {
            overviewBody.addEventListener("click", (e) => {
              const target = e && e.target;
              if (!target || typeof target.closest !== "function") return;
              const sortBtn = target.closest("[data-industry-sort]");
              if (sortBtn) {
                const key = sortBtn.dataset.industrySort;
                const col = LOCAL_INDUSTRY_OVERVIEW_COLUMNS.find((c) => c.key === key);
                if (!col) return;
                if (INDUSTRY_OVERVIEW_SORT.key !== key) {
                  INDUSTRY_OVERVIEW_SORT.key = key;
                  INDUSTRY_OVERVIEW_SORT.dir = col.defaultDir;
                } else if (INDUSTRY_OVERVIEW_SORT.dir === col.defaultDir) {
                  INDUSTRY_OVERVIEW_SORT.dir = col.defaultDir === "desc" ? "asc" : "desc";
                } else {
                  INDUSTRY_OVERVIEW_SORT.key = "";
                  INDUSTRY_OVERVIEW_SORT.dir = "";
                }
                renderLocalIndustryOverviewBody();
                return;
              }
              const pickBtn = target.closest("[data-pick-industry]");
              if (pickBtn) {
                applyLocalIndustryChoice(pickBtn.dataset.pickIndustry, { scrollToTable: true });
              }
            });
          }
        }
        const nums = [
          ["ws-local-min-growth", "minRevenueGrowthPct"],
          ["ws-local-max-growth", "maxRevenueGrowthPct"],
          ["ws-local-max-pe", "maxPe"],
          ["ws-local-min-roe", "minRoePct"],
          ["ws-local-max-ev-sales", "maxEvSales"],
          ["ws-local-max-net-debt-equity", "maxNetDebtToEquityPct"],
          ["ws-local-min-hist-cagr", "minAnnualRevenueCagrPct"],
        ];
        nums.forEach(([id, key]) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.addEventListener("input", () => {
            LOCAL_ANALYSIS_STATE.filters[key] = el.value;
            syncLocalAnalysisParams();
            renderAnalysisView();
          });
        });
        const checks = [
          ["ws-local-improving-margin", "improvingGrossMargin"],
          ["ws-local-include-reference", "includeReference"],
          ["ws-local-positive-ocf", "positiveOperatingCashFlow"],
          ["ws-local-ocf-half-pbt", "ocfAtLeastHalfPbt"],
          ["ws-local-hist-steady", "steadyProfitAndOcf"],
        ];
        checks.forEach(([id, key]) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.addEventListener("change", () => {
            LOCAL_ANALYSIS_STATE.filters[key] = Boolean(el.checked);
            syncLocalAnalysisParams();
            renderAnalysisView();
          });
        });
        const exportCsvBtn = document.getElementById("ws-local-export-csv");
        if (exportCsvBtn) {
          exportCsvBtn.addEventListener("click", () => downloadLocalAnalysisCsv());
        }
        const viewSwitchButtons = [
          [document.getElementById("ws-analysis-view-compact"), "compact"],
          [document.getElementById("ws-analysis-view-full"), "full"],
        ];
        viewSwitchButtons.forEach(([btn, mode], idx) => {
          if (!btn) return;
          btn.addEventListener("click", () => setLocalAnalysisView(mode));
          btn.addEventListener("keydown", (event) => {
            if (!event || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
            if (typeof event.preventDefault === "function") event.preventDefault();
            const other = viewSwitchButtons[idx === 0 ? 1 : 0];
            if (!other || !other[0]) return;
            setLocalAnalysisView(other[1]);
            if (typeof other[0].focus === "function") other[0].focus({ preventScroll: true });
          });
        });
        const resetBtn = document.getElementById("ws-local-screen-reset");
        if (resetBtn) {
          resetBtn.addEventListener("click", () => {
            LOCAL_ANALYSIS_STATE.filters = defaultLocalAnalysisFilters("");
            LOCAL_ANALYSIS_STATE.sortKey = "";
            LOCAL_ANALYSIS_STATE.sortDir = "";
            syncLocalAnalysisInputsFromState();
            syncLocalAnalysisParams();
            renderAnalysisView();
          });
        }
      }

      function bindLocalSortHeader() {
        const headRow = document.getElementById("analysis-head-row");
        if (!headRow || LOCAL_SORT_BOUND) return;
        LOCAL_SORT_BOUND = true;
        headRow.addEventListener("click", (e) => {
          const btn = e && e.target && typeof e.target.closest === "function" ? e.target.closest("[data-local-sort]") : null;
          if (!btn) return;
          const key = btn.dataset.localSort;
          const col = LOCAL_ANALYSIS_COLUMNS.find((c) => c.key === key);
          if (!col) return;
          if (LOCAL_ANALYSIS_STATE.sortKey !== key) {
            LOCAL_ANALYSIS_STATE.sortKey = key;
            LOCAL_ANALYSIS_STATE.sortDir = col.defaultDir;
          } else if (LOCAL_ANALYSIS_STATE.sortDir === col.defaultDir) {
            LOCAL_ANALYSIS_STATE.sortDir = col.defaultDir === "desc" ? "asc" : "desc";
          } else {
            LOCAL_ANALYSIS_STATE.sortKey = "";
            LOCAL_ANALYSIS_STATE.sortDir = "";
          }
          syncLocalAnalysisParams();
          renderAnalysisView();
        });
      }

      function renderAnalysisView() {
        if (!WORKSPACE) return;
        ensureLocalIndexLoaded();
        const localActive = Boolean(isLocalSurface() && LOCAL_INDEX_RESULT && LOCAL_INDEX_RESULT.ok === true && LOCAL_INDEX_RESULT.rowsByTicker);
        const viewMode = localActive ? normalizeLocalAnalysisView(LOCAL_ANALYSIS_STATE.viewMode) : "full";
        if (localActive && !LOCAL_CONTROLS_MOUNTED) {
          LOCAL_INDUSTRY_OPTIONS = collectLocalIndustries(Object.values(WORKSPACE.cards), LOCAL_INDEX_RESULT.rowsByTicker);
          if (!LOCAL_INDUSTRY_URL_APPLIED) {
            LOCAL_INDUSTRY_URL_APPLIED = true;
            try {
              const parsed = localAnalysisStateFromQuery(window.location.search, LOCAL_INDUSTRY_OPTIONS);
              LOCAL_ANALYSIS_STATE.filters = parsed.filters;
              LOCAL_ANALYSIS_STATE.sortKey = parsed.sortKey;
              LOCAL_ANALYSIS_STATE.sortDir = parsed.sortDir;
            } catch (_) {
              LOCAL_ANALYSIS_STATE.filters = defaultLocalAnalysisFilters("");
              LOCAL_ANALYSIS_STATE.sortKey = "";
              LOCAL_ANALYSIS_STATE.sortDir = "";
            }
          }
        }
        const baseRows = filteredTickers().map((t) => analysisRecord(WORKSPACE.cards[t]));
        const rows = localActive
          ? filterAndSortAnalysisRows(baseRows, LOCAL_INDEX_RESULT, Object.assign({}, LOCAL_ANALYSIS_STATE, { query: SEARCH_QUERY }))
          : baseRows;
        if (localActive) LOCAL_LAST_ANALYSIS_ROWS = rows;
        const controlsHost = document.getElementById("analysis-local-controls");
        if (controlsHost) {
          if (localActive) {
            mountLocalAnalysisControls(rows.length);
            controlsHost.hidden = false;
            syncLocalAnalysisViewSwitch(viewMode);
            syncLocalPresetUi();
            if (LOCAL_INDUSTRY_OPTIONS.length) {
              const indSelect = document.getElementById("ws-local-industry");
              if (indSelect) indSelect.value = LOCAL_ANALYSIS_STATE.filters.industry || "";
            }
            const countEl = document.getElementById("ws-local-screen-count");
            if (countEl) countEl.textContent = formatLocalMatchCount(rows.length);
          } else {
            controlsHost.hidden = true;
          }
        }
        const analysisTable = document.getElementById("analysis-table");
        if (analysisTable) {
          const isCompactTable = localActive && viewMode === "compact";
          if (analysisTable.classList && typeof analysisTable.classList.toggle === "function") {
            analysisTable.classList.toggle("is-compact", isCompactTable);
            analysisTable.classList.toggle("is-local-full", localActive && !isCompactTable);
          }
          if (analysisTable.dataset) {
            if (localActive) {
              analysisTable.dataset.analysisView = viewMode;
            } else {
              delete analysisTable.dataset.analysisView;
            }
          }
        }
        const headRow = document.getElementById("analysis-head-row");
        if (headRow) {
          if (localActive) {
            bindLocalSortHeader();
            headRow.innerHTML = analysisHeadHtml(true, LOCAL_ANALYSIS_STATE.sortKey, LOCAL_ANALYSIS_STATE.sortDir, viewMode);
          } else if (headRow.dataset && headRow.dataset.localHeadRendered === "true") {
            headRow.innerHTML = analysisHeadHtml(false);
          }
          if (headRow.dataset) headRow.dataset.localHeadRendered = localActive ? "true" : "false";
        }
        document.getElementById("analysis-rows").innerHTML = localActive
          ? (rows.length
              ? rows.map((rec) => analysisRowHtml(rec, { localActive: true, localRow: localRowForTicker(LOCAL_INDEX_RESULT.rowsByTicker, rec.ticker), viewMode })).join("")
              : analysisEmptyRowHtml(
                  true,
                  viewMode,
                  suggestLocalFilterRemoval(baseRows, LOCAL_INDEX_RESULT.rowsByTicker, LOCAL_ANALYSIS_STATE.filters),
                  {
                    active: parseOptionalNumber(LOCAL_ANALYSIS_STATE.filters.minAnnualRevenueCagrPct) !== null || Boolean(LOCAL_ANALYSIS_STATE.filters.steadyProfitAndOcf),
                    withHistoryCount: countCompaniesWithAnnualHistory(baseRows, LOCAL_INDEX_RESULT.rowsByTicker),
                  }
                ))
          : rows.map((rec) => analysisRowHtml(rec)).join("");
        document.getElementById("analysis-row-count").textContent = `${rows.length} / ${Object.keys(WORKSPACE.cards).length}`;
        const cov = WORKSPACE.coverage || {};
        const total = Object.keys(WORKSPACE.cards).length;
        const scope = getProductScopeFormat();
        document.getElementById("analysis-summary").innerHTML = [
          analysisKpi("Phạm vi sản phẩm", scope ? `${scope.formatCount(total)} thẻ quyết định` : `${total.toLocaleString("vi-VN")} thẻ quyết định`),
          analysisKpi("Quyết định hành động", cov.research_action_posture_distribution
            ? `${Object.keys(cov.research_action_posture_distribution).length} nhóm quyết định`
            : POSTURE_UNAVAILABLE_TEXT),
          analysisKpi("Trạng thái kỹ thuật", `${Object.keys(cov.entry_state_distribution || {}).length} trạng thái được giữ lại`),
          analysisKpi("Trục dữ liệu đã cũ", `${cov.stale_axis_present_count != null ? cov.stale_axis_present_count.toLocaleString("vi-VN") : "—"} nêu rõ, không ép về hiện tại`),
        ].join("");
      }

      function renderPortfolioView() {
        const root = document.getElementById("workspace-portfolio-summary");
        if (!root) return;
        const held = PORTFOLIO_OVERRIDE && Array.isArray(PORTFOLIO_OVERRIDE.normalized_positions) ? PORTFOLIO_OVERRIDE.normalized_positions.length : 0;
        root.innerHTML = [
          analysisKpi("Trạng thái", PORTFOLIO_OVERRIDE ? "Đã nạp bối cảnh danh mục" : "Chưa nạp bối cảnh danh mục"),
          analysisKpi("Vị thế được giữ lại", PORTFOLIO_OVERRIDE ? String(held) : "—"),
          analysisKpi("Nguyên tắc", "Không thay đổi trạng thái hành động của mã"),
        ].join("");
      }

      function renderTechnicalView() {
        const root = document.getElementById("workspace-technical-selected");
        if (!root) return;
        root.innerHTML = SELECTED_TICKER ? '<p class="cockpit-note">Đang kiểm tra bằng chứng kỹ thuật hiện hành…</p>' : '<p class="cockpit-note">Chọn một mã để xem tín hiệu kỹ thuật.</p>';
        if (SELECTED_TICKER) renderSelectedSignalEvidence(SELECTED_TICKER);
      }

      // ---- View switcher: internal views share one data fetch, one cards
      // universe and one selected-ticker state -- only the visible container changes.
      function setView(view, opts) {
        const next = ALL_VIEWS.includes(view) ? view : "opportunities";
        WORKSPACE_VIEW = next;
        const focusSection = document.getElementById("decision-focus-section");
        if (focusSection) focusSection.hidden = next !== "opportunities";
        document.querySelectorAll("[data-ws-view]").forEach((el) => { el.hidden = el.id !== `ws-view-${next}`; });
        document.querySelectorAll(".ws-view-tab").forEach((tab) => {
          const active = tab.dataset.view === next;
          tab.classList.toggle("active", active);
          tab.setAttribute("aria-selected", active ? "true" : "false");
          tab.tabIndex = active ? 0 : -1;
        });
        if (next === "dossier" && SELECTED_TICKER && DETAIL_LOADED_FOR !== SELECTED_TICKER && !opts?.selectingTicker) {
          showDecisionCard(SELECTED_TICKER);
        }
        if (next === "explore") renderAnalysisView();
        if (next === "portfolio") renderPortfolioView();
        if (next === "technical") renderTechnicalView();
        if (next === "opportunities" || next === "watchlist") ensureCockpitLoaded();
        const workbench = getInvestigationWorkbench();
        if (workbench) workbench.renderView(next, { focus: Boolean(opts && opts.focus) });
        const caseDesk = getCaseDeskReview();
        if (caseDesk && next === "case") caseDesk.render(Boolean(opts && opts.focus));
        try {
          const url = new URL(window.location.href);
          const currentParam = url.searchParams.get("view") || "opportunities";
          if (next !== "compare" && (url.searchParams.has("tickers") || url.searchParams.has("session"))) {
            // Comparison deep-link state belongs to the comparison view only.
            url.searchParams.delete("tickers");
            url.searchParams.delete("session");
            if (currentParam === next) window.history.replaceState({ view: next }, "", url.toString());
          }
          if (currentParam !== next) {
            if (next === "opportunities") url.searchParams.delete("view"); else url.searchParams.set("view", next);
            window.history.replaceState({ view: next }, "", url.toString());
          }
        } catch (_) {}
      }

      async function renderSelectedSignalEvidence(ticker) {
        const targets = document.querySelectorAll(`[data-selected-signal-for="${cssEscapeSelector(ticker)}"], #workspace-technical-selected`);
        const write = (html) => targets.forEach((el) => { el.innerHTML = html; });
        try {
          // CURRENT_SESSION_CANDLESTICK_PROJECTION_V1: prefer the Producer's current-session
          // projection, only when build_info attests it CURRENT for this exact session and the
          // payload names the same session. Otherwise fall through to the legacy path unchanged.
          const cp = window.VSCandlestickPatterns;
          const cpx = cp && cp.currentProjection;
          if (cpx && cpx.componentIsCurrent(window.BUILD_INFO, WORKSPACE.as_of_session)) {
            if (!CURRENT_CANDLE_PROMISE) CURRENT_CANDLE_PROMISE = cp.loadSnapshot().catch(() => null);
            const current = await CURRENT_CANDLE_PROMISE;
            if (!cpx.snapshotBindsComponent(current, cpx.candleComponent(window.BUILD_INFO), WORKSPACE.as_of_session)) {
              // Attested CURRENT but the payload is another projection (mixed release): unavailable,
              // never the legacy path and never the mismatched payload.
              write('<p class="ws-signal-unavailable" data-candle-availability="unavailable" data-reason="CANDLESTICK_PROJECTION_IDENTITY_NOT_ATTESTED">Dữ liệu mẫu hình nến chưa khớp bản phát hành đã xác thực; tạm không hiển thị.</p>');
              return;
            }
            {
              write(`<section class="ws-signal-evidence" data-signal-session="${escHtml(current.source_session)}" data-candle-contract="${escHtml(current.contract_version)}">${cpx.focusTickerHtml(current, String(ticker || "").toUpperCase())}${cpx.coverageHtml(current)}</section>`);
              return;
            }
          }
          let snapshot = null;
          if (typeof window !== "undefined" && window.CANDLE_SIGNALS && typeof window.CANDLE_SIGNALS === "object") {
            snapshot = window.CANDLE_SIGNALS;
          } else {
            const biFiles = window.BUILD_INFO && window.BUILD_INFO.files;
            const candleKnownState = (biFiles && typeof biFiles === "object" && !Array.isArray(biFiles) && Object.keys(biFiles).length > 0)
              ? (Object.prototype.hasOwnProperty.call(biFiles, "candle_signals.json") ||
                 Object.prototype.hasOwnProperty.call(biFiles, "data/candle_signals.json"))
              : null;
            if (candleKnownState === false) {
              write('<p class="ws-signal-unavailable">Bản phát hành này chưa có dữ liệu tín hiệu nến.</p>');
              return;
            }
            if (!SIGNAL_SNAPSHOT_PROMISE) {
              SIGNAL_SNAPSHOT_PROMISE = fetch("data/candle_signals.json", { cache: "no-cache" })
                .then((r) => {
                  if (r.ok) return r.json();
                  if (r.status !== 404 && typeof console !== "undefined" && typeof console.warn === "function") {
                    console.warn("Không thể tải data/candle_signals.json (HTTP " + r.status + ").");
                  }
                  return null;
                })
                .catch((err) => {
                  if (typeof console !== "undefined" && typeof console.warn === "function") {
                    console.warn("Lỗi tải data/candle_signals.json:", err);
                  }
                  return null;
                });
            }
            snapshot = await SIGNAL_SNAPSHOT_PROMISE;
          }
          if (!snapshot) {
            write('<p class="ws-signal-unavailable">Bản phát hành này chưa có dữ liệu tín hiệu nến.</p>');
            return;
          }
          if (snapshot.scan_date !== WORKSPACE.as_of_session) {
            write(selectedSignalEvidenceHtml(snapshot, ticker, WORKSPACE.as_of_session, {}, null));
            return;
          }
          const api = window.VSCandlestickPatterns;
          const patternsPayload = api && api.loadSnapshot ? await api.loadSnapshot() : null;
          write(selectedSignalEvidenceHtml(snapshot, ticker, WORKSPACE.as_of_session, (patternsPayload || {}).registry, api));
        } catch (_) {
          write('<p class="ws-signal-unavailable">Chưa có mẫu hình nến hoặc cấu trúc dòng tiền (SMC) hiện hành.</p>');
        }
      }

      function renderSupportingMethods(methods) {
        if (!methods || !methods.length) return '<span class="cockpit-note">Chưa có phương pháp định giá tương đối sẵn sàng hỗ trợ nhãn này.</span>';
        return `<table class="cockpit-table"><thead><tr><th>Phương pháp</th><th>Phân vị</th><th>Số đối sánh</th><th>Phần bù/chiết khấu so với trung vị nhóm</th></tr></thead><tbody>${
          methods.map((m) => `<tr><td>${esc(m.method)}</td><td>${esc(m.percentile)}</td><td>${esc(m.peer_count)}</td><td>${esc(m.premium_or_discount_to_peer_median)}</td></tr>`).join("")
        }</tbody></table>`;
      }

      let lastFocusedElement = null;

      function openDrawer(ticker) {
        const backdrop = document.getElementById("decision-drawer-backdrop");
        const drawer = document.getElementById("decision-drawer");
        if (!backdrop || !drawer) return;
        lastFocusedElement = document.activeElement;
        // The full card (a 10-18 MB detail shard) is fetched only when it is actually shown.
        if (ticker && WORKSPACE && WORKSPACE.cards[ticker] && DETAIL_LOADED_FOR !== ticker) showDecisionCard(ticker);
        backdrop.hidden = false;
        drawer.hidden = false;
        requestAnimationFrame(() => {
          backdrop.classList.add("is-open");
          drawer.classList.add("is-open");
          const closeBtn = document.getElementById("decision-drawer-close");
          if (closeBtn) closeBtn.focus();
        });
      }

      function closeDrawer() {
        const backdrop = document.getElementById("decision-drawer-backdrop");
        const drawer = document.getElementById("decision-drawer");
        if (!backdrop || !drawer) return;
        backdrop.classList.remove("is-open");
        drawer.classList.remove("is-open");
        setTimeout(() => {
          backdrop.hidden = true;
          drawer.hidden = true;
          if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
            lastFocusedElement.focus();
          }
          lastFocusedElement = null;
        }, 250);
      }

      // Monotonically increasing token: if the reader picks a different ticker while a shard
      // fetch for the previous one is still in flight, the stale response must never overwrite
      // what is now on screen for the newly-selected ticker.
      let DECISION_CARD_REQUEST_TOKEN = 0;
      // Which ticker's full card has been requested into the drawer/print surfaces. Selecting a
      // ticker without opening its details only updates the header and links: a plain visit to
      // Cơ hội must not download a multi-megabyte detail shard nobody asked to see.
      let DETAIL_LOADED_FOR = null;

      function showDecisionCard(ticker, opts) {
        const thin = WORKSPACE.cards[ticker];
        const inPageEl = document.getElementById("decision-card");
        const drawerEl = document.getElementById("decision-drawer-body");
        if (!thin) {
          const err = '<div class="cockpit-note">Không tìm thấy mã.</div>';
          if (drawerEl) drawerEl.innerHTML = err;
          if (inPageEl) inPageEl.innerHTML = err;
          return;
        }
        const drawerTicker = document.getElementById("decision-drawer-ticker");
        if (drawerTicker) drawerTicker.textContent = ticker;
        const drawerBadge = document.getElementById("decision-drawer-badge");
        if (drawerBadge) drawerBadge.innerHTML = actionPostureHtml(thin);
        const dossierLink = document.getElementById("drawer-dossier-link");
        if (dossierLink) dossierLink.href = `investment-workspace.html?view=dossier&ticker=${encodeURIComponent(ticker)}`;
        const exploreLink = document.getElementById("drawer-screener-link");
        if (exploreLink) {
          exploreLink.href = `investment-workspace.html?view=explore&ticker=${encodeURIComponent(ticker)}`;
          if (typeof exploreLink.removeAttribute === "function") exploreLink.removeAttribute("aria-disabled");
        }
        if (opts && opts.deferDetail && WORKSPACE_VIEW !== "dossier") {
          DETAIL_LOADED_FOR = null;
          DECISION_CARD_REQUEST_TOKEN++;
          const deferredHtml = '<div class="cockpit-note" data-detail-deferred="true">Mở chi tiết mã để tải thẻ đầy đủ.</div>';
          if (drawerEl) drawerEl.innerHTML = deferredHtml;
          if (inPageEl) inPageEl.innerHTML = deferredHtml;
          return;
        }
        const valuation = document.getElementById("ws-ticker-valuation-coverage");
        if (valuation) valuation.textContent = "Đang tải định giá…";
        DETAIL_LOADED_FOR = ticker;
        const loadingHtml = '<div class="cockpit-note">Đang tải chi tiết…</div>';
        if (drawerEl) drawerEl.innerHTML = loadingHtml;
        if (inPageEl) inPageEl.innerHTML = loadingHtml;

        const readModel = getWorkspaceReadModel();
        const requestToken = ++DECISION_CARD_REQUEST_TOKEN;
        const resolveDetail = readModel
          ? readModel.getTickerDetail(ticker, WORKSPACE)
          : Promise.resolve({ status: "unavailable", reason: "READ_MODEL_UNAVAILABLE" });
        Promise.all([resolveDetail, q3Research ? q3Research.load() : null]).then(([result, q3Successor]) => {
          if (requestToken !== DECISION_CARD_REQUEST_TOKEN) return; // superseded by a newer selection
          if (result.status !== "ok") {
            const message = '<div class="cockpit-note" data-drawer-unavailable="true">Tạm chưa có dữ liệu chi tiết.</div>';
            if (valuation) valuation.textContent = "Tạm chưa có dữ liệu định giá chi tiết.";
            if (drawerEl) drawerEl.innerHTML = message;
            if (inPageEl) inPageEl.innerHTML = message;
            return;
          }
          const card = result.card;
          const cardOpts = {
            ticker,
            portfolio: effectivePortfolio(ticker, card),
            sourceArtifacts: WORKSPACE.source_artifacts,
            displayMetricCatalog: WORKSPACE.display_metric_catalog,
            q3Successor,
          };
          // The drawer is the on-screen surface. The in-page node is print-only. Both receive
          // the same HTML string from one decisionCardHtml call.
          renderDecisionCardSurfaces(card, [drawerEl, inPageEl], cardOpts);
          if (drawerBadge) drawerBadge.innerHTML = actionPostureHtml(card);
          renderSelectedSignalEvidence(ticker);
          const vc = getValuationCoverage();
          if (valuation) valuation.textContent = "Tạm chưa có dữ liệu định giá chi tiết.";
          if (vc && typeof vc.renderTickerPanelInto === "function") {
            vc.renderTickerPanelInto("ws-ticker-valuation-coverage", ticker, card, {
              session: card.as_of_session || (WORKSPACE && WORKSPACE.as_of_session),
            });
          }
        });
      }

      // Explicit not-found state for a requested ticker/hash that does not resolve to a real card.
      // Never falls back to rendering a different ticker's decision card.
      function showTickerNotFound(requestedTicker) {
        SELECTED_TICKER = null;
        const select = document.getElementById("ticker-select");
        if (select) {
          select.selectedIndex = -1;
          select.setAttribute("aria-invalid", "true");
        }
        const inPageEl = document.getElementById("decision-card");
        const drawerEl = document.getElementById("decision-drawer-body");
        const err = `<div class="cockpit-note" data-drawer-unavailable="true">Không tìm thấy mã "${escHtml(requestedTicker)}". Không chọn mã thay thế.</div>`;
        if (drawerEl) drawerEl.innerHTML = err;
        if (inPageEl) inPageEl.innerHTML = err;
        const drawerTicker = document.getElementById("decision-drawer-ticker");
        if (drawerTicker) drawerTicker.textContent = requestedTicker || "—";
        const drawerBadge = document.getElementById("decision-drawer-badge");
        if (drawerBadge) drawerBadge.innerHTML = "";
        const exploreLink = document.getElementById("drawer-screener-link");
        if (exploreLink) {
          if (typeof exploreLink.removeAttribute === "function") exploreLink.removeAttribute("href");
          exploreLink.setAttribute("aria-disabled", "true");
        }
      }

      function selectTicker(ticker, opts) {
        if (!WORKSPACE.cards[ticker]) return;
        SELECTED_TICKER = ticker;
        const select = document.getElementById("ticker-select");
        if (select) select.value = ticker;
        if (select && typeof select.removeAttribute === "function") select.removeAttribute("aria-invalid");
        showDecisionCard(ticker, { deferDetail: !(opts && opts.openDrawer) });
        // Selection changes only a row class. Rebuilding the hidden 1,683-row
        // table and unchanged focus cards here dominated rapid dossier navigation.
        document.querySelectorAll("[data-row-ticker]").forEach((row) => {
          row.classList.toggle("ws-row-selected", row.dataset.rowTicker === ticker);
        });
        if (WORKSPACE_VIEW === "technical") renderTechnicalView();
        const workbench = getInvestigationWorkbench();
        if (workbench && WORKSPACE_VIEW === "dossier") workbench.renderView("dossier", { focus: Boolean(opts && opts.focusDossier) });
        const caseDesk = getCaseDeskReview();
        if (caseDesk && WORKSPACE_VIEW === "case") caseDesk.focusTicker(ticker);

        try {
          const url = new URL(window.location.href);
          if (url.searchParams.get("ticker") !== ticker) {
            url.searchParams.set("ticker", ticker);
            window.history.replaceState({ ticker }, "", url.toString());
          }
        } catch (_) {}

        if (opts && opts.openDrawer) {
          openDrawer(ticker);
        }
        if (opts && opts.scrollIntoView) {
          const sec = document.getElementById("decision-card-section");
          if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }

      function render(data) {
        WORKSPACE = data;
        document.getElementById("workspace").hidden = false;
        const sc = window.VSSessionCoherence;
        const coherence = sc ? sc.classify(data.as_of_session, sc.currentReleaseSession()) : null;
        const sessionLabel = (sc && coherence ? sc.sessionLabelText(coherence) : null) || data.as_of_session;
        const staleBanner = sc && coherence && sc.isConfirmedStale(coherence)
          ? sc.staleBannerHtml("Cơ hội", coherence, "INVESTMENT_DECISION_WORKSPACE_STALE")
          : "";
        const scope = getProductScopeFormat();
        const referenceScope = scope
          ? scope.formatProductScope(Object.keys(data.cards).length)
          : `Phạm vi sản phẩm: ${Object.keys(data.cards).length.toLocaleString("vi-VN")} mã`;
        document.getElementById("session-line").innerHTML = `${staleBanner}Phiên ${esc(window.VSShellNav?.sessionDate?.(sessionLabel) || sessionLabel)} · ${esc(referenceScope)}`;
        const systemDetail = document.getElementById("ws-system-status-detail");
        if (systemDetail) systemDetail.innerHTML = coherence && sc && sc.isConfirmedStale(coherence)
          ? "Dữ liệu không còn cùng phiên với bản phát hành; xem trạng thái độ mới ở từng trục."
          : `Dữ liệu cùng phiên ${sessionLabel}. Chi tiết nguồn gốc có trong Dữ liệu & phương pháp.${provenanceBlock(data.producer_artifact_identity)}`;
        renderFilterChips();
        renderList();
        renderDecisionFocus();
        const workbench = getInvestigationWorkbench();
        const caseDesk = getCaseDeskReview();
        const openDossier = (t) => {
          if (!WORKSPACE.cards[t]) return;
          closeDrawer();
          SELECTED_TICKER = t;
          setView("dossier", { selectingTicker: true });
          selectTicker(t, { focusDossier: true });
        };
        if (caseDesk) {
          caseDesk.attach({
            getWorkspace: () => WORKSPACE,
            getSelectedTicker: () => SELECTED_TICKER,
            setView: (view) => setView(view, { focus: true }),
            openDossier,
          });
        }
        if (workbench) {
          workbench.attach({
            getWorkspace: () => WORKSPACE,
            readModel: getWorkspaceReadModel(),
            getSelectedTicker: () => SELECTED_TICKER,
            getView: () => WORKSPACE_VIEW,
            setView: (view) => setView(view, { focus: true }),
            openDrawer: (t) => selectTicker(t, { openDrawer: true }),
            openDossier,
            getLocalIndex: () => LOCAL_INDEX_RESULT,
            loadLocalIndex: ensureLocalIndexLoaded,
            localCaseNoticeHtml: (t) => (caseDesk ? caseDesk.dossierNoticeHtml(caseDesk.currentModel(), t, WORKSPACE) : ""),
          });
        }
        const queryView = new URLSearchParams(window.location.search).get("view");
        const workbenchDeepLink = WORKBENCH_VIEWS.includes(queryView);
        if (workbenchDeepLink) {
          // A dossier deep link names its ticker; select it before the view renders so the
          // dossier opens on that ticker instead of the default one, without the drawer.
          const linkTicker = selectedTickerForDeepLink(Object.keys(data.cards), new URLSearchParams(window.location.search).get("ticker"));
          if (queryView === "dossier" && new URLSearchParams(window.location.search).get("ticker") && linkTicker) SELECTED_TICKER = linkTicker;
        }
        setView(queryView === "analysis" ? "explore" : queryView, { selectingTicker: true });
        const select = document.getElementById("ticker-select");
        const tickers = Object.keys(data.cards).sort();
        select.innerHTML = tickers.map((t) => `<option>${esc(t)}</option>`).join("");
        const queryTicker = new URLSearchParams(window.location.search).get("ticker");
        const rawHash = window.location.hash.replace(/^#/, "");
        // Legacy compatibility hashes from the pre-convergence Cockpit page name a page section,
        // not a ticker -- e.g. #lineage must not be parsed as a request for ticker "LINEAGE".
        const COMPAT_SECTION_HASHES = { lineage: "section-data-methodology", "market-overview": "section-market-overview", "ticker-research": null };
        const hashKey = rawHash.toLowerCase();
        const isCompatHash = Object.prototype.hasOwnProperty.call(COMPAT_SECTION_HASHES, hashKey);
        if (isCompatHash) {
          const sectionId = COMPAT_SECTION_HASHES[hashKey];
          const sectionEl = sectionId && document.getElementById(sectionId);
          if (sectionEl) {
            sectionEl.open = true;
            const disclosure = sectionEl.closest("details");
            if (disclosure) disclosure.open = true;
            if (typeof sectionEl.scrollIntoView === "function") sectionEl.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
        const hashTicker = isCompatHash ? "" : rawHash;
        const requestedTicker = queryTicker || hashTicker;
        const targetTicker = selectedTickerForDeepLink(tickers, requestedTicker);
        if (targetTicker) {
          selectTicker(targetTicker, { openDrawer: !workbenchDeepLink && Boolean(queryTicker || hashTicker), scrollIntoView: false });
        } else if (requestedTicker) {
          showTickerNotFound(requestedTicker);
          // The dossier view renders its own explicit not-found state; it never opens the drawer.
          if (!workbenchDeepLink) openDrawer();
        }

        // ?filter=<id>[,<id>] opens the list with those published filters on (Home's posture entry
        // links here). Unknown ids are ignored; the URL follows later chip changes.
        const queryFilters = filtersFromQuery(new URLSearchParams(window.location.search).get("filter"));
        if (queryFilters.length) {
          ACTIVE_FILTERS = queryFilters;
          const disclosure = document.getElementById("ws-filter-disclosure");
          if (disclosure) disclosure.open = true;
          renderFilterChips();
          renderList();
        }
        function syncFilterParam() {
          if (!window.history || typeof window.history.replaceState !== "function") return;
          const url = new URL(window.location.href);
          if (ACTIVE_FILTERS.length) url.searchParams.set("filter", ACTIVE_FILTERS.join(",")); else url.searchParams.delete("filter");
          window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
        }
        document.getElementById("filter-chips").addEventListener("click", (e) => {
          const btn = e.target.closest("[data-filter]");
          if (!btn) return;
          const id = btn.dataset.filter;
          ACTIVE_FILTERS = ACTIVE_FILTERS.includes(id) ? ACTIVE_FILTERS.filter((x) => x !== id) : ACTIVE_FILTERS.concat(id);
          renderFilterChips();
          renderList();
          syncFilterParam();
        });
        document.getElementById("filters-reset").addEventListener("click", () => {
          ACTIVE_FILTERS = []; SEARCH_QUERY = ""; document.getElementById("ticker-search").value = "";
          renderFilterChips(); renderList();
          syncFilterParam();
        });
        document.getElementById("ticker-search").addEventListener("input", (e) => { SEARCH_QUERY = e.target.value; renderList(); });

        document.getElementById("opportunity-rows").addEventListener("click", (e) => {
          const row = e.target.closest("tr[data-row-ticker]");
          if (!row) return;
          const ticker = row.dataset.rowTicker;
          selectTicker(ticker, { openDrawer: true });
        });

        document.getElementById("decision-focus").addEventListener("click", (e) => {
          const chip = e.target.closest("[data-posture-filter]");
          if (!chip) return;
          const id = chip.dataset.postureFilter;
          const postureIds = FILTERS.filter((f) => f.group === "posture").map((f) => f.id);
          const wasOn = ACTIVE_FILTERS.includes(id);
          ACTIVE_FILTERS = ACTIVE_FILTERS.filter((x) => !postureIds.includes(x)).concat(wasOn ? [] : [id]);
          renderFilterChips();
          renderList();
          syncFilterParam();
        });

        document.getElementById("analysis-rows").addEventListener("click", (e) => {
          const target = e && e.target;
          if (target && typeof target.closest === "function") {
            const removeBtn = target.closest("[data-remove-local-filter]");
            if (removeBtn && removeBtn.dataset) {
              removeSingleLocalFilter(removeBtn.dataset.removeLocalFilter);
              return;
            }
            const row = target.closest("tr[data-ticker]");
            if (!row) return;
            selectTicker(row.dataset.ticker, { openDrawer: true });
          }
        });

        document.querySelectorAll(".ws-view-tab").forEach((tab) => {
          tab.addEventListener("click", () => setView(tab.dataset.view, { focus: false }));
          tab.addEventListener("keydown", (event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const tabs = Array.from(document.querySelectorAll(".ws-view-tab"));
            const current = tabs.indexOf(tab);
            const index = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
              : (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
            setView(tabs[index].dataset.view);
            tabs[index].focus();
          });
        });

        select.addEventListener("change", () => selectTicker(select.value, { openDrawer: !WORKBENCH_VIEWS.includes(WORKSPACE_VIEW) }));

        const drawerDossierLink = document.getElementById("drawer-dossier-link");
        if (drawerDossierLink) {
          drawerDossierLink.addEventListener("click", (e) => {
            if (!SELECTED_TICKER || e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1) return;
            e.preventDefault();
            closeDrawer();
            setView("dossier", { focus: true });
          });
        }

        const openSelectedBtn = document.getElementById("ws-open-selected-drawer");
        if (openSelectedBtn) {
          openSelectedBtn.addEventListener("click", () => {
            if (SELECTED_TICKER) openDrawer(SELECTED_TICKER);
          });
        }

        const closeBtn = document.getElementById("decision-drawer-close");
        if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
        const backdrop = document.getElementById("decision-drawer-backdrop");
        if (backdrop) backdrop.addEventListener("click", closeDrawer);

        document.addEventListener("keydown", (e) => {
          if (e.key === "Escape") {
            const drawer = document.getElementById("decision-drawer");
            if (drawer && drawer.classList.contains("is-open")) {
              closeDrawer();
            }
          }
        });

        // The print-only card needs the selected ticker's detail; fetch it if it was deferred.
        window.addEventListener("beforeprint", () => {
          if (SELECTED_TICKER && DETAIL_LOADED_FOR !== SELECTED_TICKER) showDecisionCard(SELECTED_TICKER);
        });

        window.addEventListener("popstate", () => {
          const qTicker = new URLSearchParams(window.location.search).get("ticker");
          if (qTicker && WORKSPACE && WORKSPACE.cards[qTicker]) {
            selectTicker(qTicker, { openDrawer: true });
          } else if (!qTicker) {
            closeDrawer();
          }
        });

        function triggerExport(t) {
          // The drawer must already be open (and its shard fetched/cached) for `t` before the
          // export button is reachable, so this resolves instantly from cache -- never a fresh
          // network round-trip triggered by clicking "Xuất T0".
          const readModel = getWorkspaceReadModel();
          const resolveDetail = readModel
            ? readModel.getTickerDetail(t, WORKSPACE)
            : Promise.resolve({ status: "unavailable" });
          resolveDetail.then((result) => {
            const card = result.status === "ok" ? result.card : WORKSPACE.cards[t];
            const payload = buildT0Export(t, card, WORKSPACE.source_artifact_identity);
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
            a.download = `t0-candidate-${t}.json`;
            a.click();
          });
        }

        const drawerExport = document.getElementById("drawer-export-t0");
        if (drawerExport) {
          drawerExport.addEventListener("click", () => {
            if (SELECTED_TICKER) triggerExport(SELECTED_TICKER);
          });
        }

        document.getElementById("import-portfolio-research").addEventListener("change", (e) => {
          const file = e.target.files[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const payload = JSON.parse(reader.result);
              PORTFOLIO_OVERRIDE = payload.portfolio_research_context || payload;
              if (!PORTFOLIO_OVERRIDE || !PORTFOLIO_OVERRIDE.portfolio_id) throw new Error("missing portfolio_id");
              renderList();
              renderDecisionFocus();
              renderPortfolioView();
              if (SELECTED_TICKER && DETAIL_LOADED_FOR === SELECTED_TICKER) showDecisionCard(SELECTED_TICKER);
            } catch (err) {
              alert("Tệp dữ liệu danh mục không hợp lệ");
            }
          };
          reader.readAsText(file);
        });

        // Enrich with current_decision_cockpit.json data (strictly guarded by session coherence).
        // Only opportunities (#section-brief-market-context), watchlist (#cockpit-watchlist), and
        // the collapsed #section-data-methodology disclosure display fields from this artifact;
        // other views defer fetching it until one of those surfaces is opened.
        ensureCockpitLoaded = () => {
          const wsSession = (WORKSPACE && WORKSPACE.as_of_session) || null;
          if (COCKPIT_PROMISE && COCKPIT_SESSION === wsSession) return COCKPIT_PROMISE;
          const pending = sharedLoadJson("data/current_decision_cockpit.json")
            .then((cockpit) => {
              if (!cockpit) return null;
              const dc = (typeof window !== "undefined" && window.VSDecisionCockpit)
                ? window.VSDecisionCockpit
                : (typeof require === "function" ? require("./decision-cockpit.js") : null);

              const currentWsSession = (WORKSPACE && WORKSPACE.as_of_session) || null;
              const cpSession = (cockpit && cockpit.session) || null;

              // Session Coherence Gate: require exact session match before merging Cockpit values
              if (!currentWsSession || !cpSession || currentWsSession !== cpSession) {
                const mismatchHtml = (dc && dc.renderSessionMismatchHtml)
                  ? dc.renderSessionMismatchHtml(currentWsSession, cpSession, "SESSION_MISMATCH")
                  : `<p class="cockpit-note mb-0">Thông tin bổ sung chưa đồng bộ với phiên hiện tại.</p>`;
                // Every element populated only from the Cockpit artifact must clear on mismatch --
                // an incomplete list here lets a stale Cockpit-sourced value survive next to an
                // explicit "not synced" warning, which is worse than showing nothing.
                const containerIds = [
                  "cockpit-market-overview",
                  "cockpit-market-warnings",
                  "cockpit-watchlist",
                  "cockpit-portfolio-risk",
                  "cockpit-gaps",
                  "cockpit-verify-next",
                  "cockpit-lineage-content",
                ];
                containerIds.forEach((id) => {
                  const el = document.getElementById(id);
                  if (el) el.innerHTML = id === "cockpit-watchlist" ? `<tr><td colspan="6">${mismatchHtml}</td></tr>` : mismatchHtml;
                });
                const watchCountEl = document.getElementById("cockpit-watch-count");
                if (watchCountEl) watchCountEl.textContent = "—";
                const bmcSection = document.getElementById("section-brief-market-context");
                if (bmcSection) bmcSection.hidden = true;
                return null;
              }

              const bmcEl = document.getElementById("cockpit-brief-market-context");
              const bmcSectionEl = document.getElementById("section-brief-market-context");
              if (bmcEl && dc && dc.renderBriefMarketContextHtml) {
                const bmcHtml = dc.renderBriefMarketContextHtml(cockpit);
                bmcEl.innerHTML = bmcHtml;
                if (bmcSectionEl) bmcSectionEl.hidden = !bmcHtml;
              }

              // Real contract rendering via pure helpers
              const moEl = document.getElementById("cockpit-market-overview");
              if (moEl && dc && dc.renderMarketOverviewHtml) {
                moEl.innerHTML = dc.renderMarketOverviewHtml(cockpit);
              }
              const mwEl = document.getElementById("cockpit-market-warnings");
              if (mwEl && dc && dc.renderMarketWarningsHtml) {
                mwEl.innerHTML = dc.renderMarketWarningsHtml(cockpit);
              }

              const wlEl = document.getElementById("cockpit-watchlist");
              const wlCountEl = document.getElementById("cockpit-watch-count");
              if (wlEl && dc && dc.renderOwnerFocusHtml) {
                const tickers = (cockpit.owner_focus && Array.isArray(cockpit.owner_focus.tickers) && cockpit.owner_focus.tickers.length ? cockpit.owner_focus.tickers : (cockpit.watchlist?.tickers || [])).slice().sort();
                if (wlCountEl) wlCountEl.textContent = `${tickers.length} mã`;
                wlEl.innerHTML = dc.renderOwnerFocusHtml(cockpit, WORKSPACE ? WORKSPACE.cards : null, tickers);
                if (!COCKPIT_WATCHLIST_BOUND) {
                  COCKPIT_WATCHLIST_BOUND = true;
                  wlEl.addEventListener("click", (e) => {
                    const btn = e.target.closest("[data-ticker]");
                    if (btn) selectTicker(btn.dataset.ticker, { openDrawer: true });
                  });
                }
              }

              const prEl = document.getElementById("cockpit-portfolio-risk");
              if (prEl && dc && dc.renderPortfolioRiskHtml) {
                prEl.innerHTML = dc.renderPortfolioRiskHtml(cockpit);
              }

              const gapsEl = document.getElementById("cockpit-gaps");
              if (gapsEl && dc && dc.renderDataGapsHtml) {
                gapsEl.innerHTML = dc.renderDataGapsHtml(cockpit);
              }

              const vnEl = document.getElementById("cockpit-verify-next");
              if (vnEl && dc && dc.renderVerifyNextHtml) {
                vnEl.innerHTML = dc.renderVerifyNextHtml(cockpit);
              }

              const linEl = document.getElementById("cockpit-lineage-content");
              if (linEl && dc && dc.renderLineageHtml) {
                linEl.innerHTML = dc.renderLineageHtml(cockpit);
              }
              return cockpit;
            })
            .catch(() => {
              if (COCKPIT_PROMISE === pending) {
                COCKPIT_PROMISE = null;
                COCKPIT_SESSION = null;
              }
              return null;
            });
          COCKPIT_PROMISE = pending;
          COCKPIT_SESSION = wsSession;
          return pending;
        };

        const methodologyEl = document.getElementById("section-data-methodology");
        if (methodologyEl && typeof methodologyEl.addEventListener === "function") {
          methodologyEl.addEventListener("toggle", () => {
            if (methodologyEl.open) ensureCockpitLoaded();
          });
        }
        if (WORKSPACE_VIEW === "opportunities" || WORKSPACE_VIEW === "watchlist" || isCompatHash || (methodologyEl && methodologyEl.open)) {
          ensureCockpitLoaded();
        }
      }

      sharedLoadJson(DATA_URL)
        .then((data) => {
          if (!validateWorkspaceContract(data)) throw new Error("unsupported workspace contract");
          render(data);
        })
        .catch((err) => {
          const e = document.getElementById("workspace-error");
          e.hidden = false;
          e.textContent = `Chưa thể tải Cơ hội lúc này. Vui lòng thử tải lại trang.`;
        });
    })();
  }

  return {
    DATA_URL, SCHEMA_VERSION, CONTRACT_VERSION, validateWorkspaceContract, PORTFOLIO_STORAGE_KEY, RELATIVE_VALUATION_LABELS, FILTERS, filtersFromQuery, FILTER_GROUP_LABELS,
    matchesFilters, matchesSearch, selectedTickerForDeepLink, hasStaleAxis, joinPortfolioResearch,
    readLocalPortfolioHoldings, localHoldingFor, buildT0Export,
    VETO_RESEARCH_STANCES, TACTICAL_ACTIONABLE_ENTRY_READINESS, stanceEntryGuidance,
    actionPostureLabel, actionPostureHtml, evidenceCurrencyClass, evidenceCurrencyHtml, opportunityPriorityHtml,
    researchScreenHtml, researchScreenLabel, POSITION_CONDITIONAL_POSTURES, POSTURE_UNAVAILABLE_TEXT,
    decisionCardHtml, renderDecisionCard, renderDecisionCardSurfaces, technicalSnapshotHtml, selectedSignalEvidenceHtml, retainedPrice, compactReasons, notableTickers,
    financialStatusLabel, returnBalanceMetricsHtml, valuationMethodLabel,
    evidenceQuality, evidenceSummaryHtml,
    cssEscapeSelector,
    analysisRecord, analysisRows, analysisRowHtml, analysisEvidenceHtml,
    LOCAL_ANALYSIS_SORT_KEYS, LOCAL_ANALYSIS_READING_NOTE,
    LOCAL_ANALYSIS_VIEW_STORAGE_KEY, LOCAL_ANALYSIS_VIEWS, DEFAULT_LOCAL_ANALYSIS_VIEW,
    normalizeLocalAnalysisView, readLocalAnalysisView, writeLocalAnalysisView,
    analysisColumnCount, analysisEmptyRowHtml, compactDecisionFullText, compactDecisionCellHtml,
    formatLocalRevenueGrowth, formatLocalGrossMargin, formatLocalMetric, formatLocalEvSales,
    formatLocalBillionsVnd, formatLocalNetDebtToEquity, formatLocalOperatingCashFlow, localRowForTicker,
    annualHistoryOf, isAnnualHistorySteady, formatLocalYearRange, formatLocalAnnualCagr,
    formatLocalYearRatio, formatLocalDebtEquityPct, countCompaniesWithAnnualHistory,
    matchesLocalAnalysisFilters, sortAnalysisRows, filterAndSortAnalysisRows,
    LOCAL_INDUSTRY_OVERVIEW_COLUMNS, indexHasIndustry, collectLocalIndustries, resolveIndustryFromQuery,
    buildLocalIndustryOverview, sortLocalIndustryOverview, localIndustryOverviewHtml,
    LOCAL_ANALYSIS_PRESETS, LOCAL_ANALYSIS_FILTER_META, LOCAL_ANALYSIS_QUERY_KEYS,
    defaultLocalAnalysisFilters, localAnalysisStateFromQuery, applyLocalAnalysisParamsToUrl,
    matchingLocalPresetId, applyLocalPresetToState, suggestLocalFilterRemoval,
    csvSafeCell, buildLocalAnalysisCsv, localAnalysisCsvFilename,
    formatLocalMatchCount, analysisHeadHtml, analysisLocalCellsHtml, analysisLocalControlsHtml,
    rowSignalVelocityHtml, rowFlowPriceHtml,
    metricSlotHtml, investorMetricsGridHtml, metricValueHtml, unavailableText,
    PUBLIC_STATUS_ONLY_NOTE, resolvePublicationSurface,
    officialFinancialContextHtml, lensReconciliationHtml, financialPeriodHtml, bookBasisNoteHtml, q3SuccessorHtml, q3SuccessorFor,
  };
});
