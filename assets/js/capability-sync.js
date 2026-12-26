(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.VSCapabilitySync = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const SUMMARY_URL = "data/capability_sync_summary.json";
  const INDEX_URL = "data/technical_structure_index.json";

  const MISMATCH_CONTAINER_IDS = Object.freeze([
    "cs-technical-pulse",
    "cs-sector-rotation",
    "cs-strategy-cards",
    "cs-dashboard-macro-regime",
    "cs-capability-matrix",
    "cs-macro-regime",
    "cs-technical-workbench",
    "cs-selected-technical-dossier",
  ]);

  const PRODUCER_RSI_ZONES = Object.freeze(["OVERBOUGHT", "NEUTRAL", "OVERSOLD"]);

  const RSI_ZONE_VI = {
    OVERBOUGHT: { label: "Quá mua (≥70)", cls: "bs-amber", barCls: "cs-bar-warn", valCls: "" },
    NEUTRAL: { label: "Trung tính (30–70)", cls: "bs-blue", barCls: "cs-bar-teal", valCls: "" },
    OVERSOLD: { label: "Quá bán (≤30)", cls: "bs-red", barCls: "cs-bar-bear", valCls: "val-neg" },
  };

  const LEADERSHIP_VI = {
    LEADING: { label: "Dẫn dắt", cls: "bs-green" },
    BROAD_STRENGTH: { label: "Mạnh đồng thuận", cls: "bs-green" },
    IMPROVING: { label: "Cải thiện", cls: "bs-teal" },
    MIXED: { label: "Phân hóa", cls: "bs-amber" },
    NEUTRAL: { label: "Trung tính", cls: "bs-gray" },
    NARROW: { label: "Thu hẹp", cls: "bs-amber" },
    WEAKENING: { label: "Suy yếu", cls: "bs-amber" },
    LAGGING: { label: "Tụt hậu", cls: "bs-red" },
    WEAK: { label: "Yếu", cls: "bs-red" },
    DATA_LIMITED: { label: "Thiếu dữ liệu", cls: "bs-gray" },
    UNKNOWN: { label: "Chưa xác định", cls: "bs-gray" },
  };

  const REGIME_STATE_VI = {
    SUPPORTIVE: { label: "Hỗ trợ", cls: "bs-green" },
    NEUTRAL: { label: "Trung tính", cls: "bs-blue" },
    PRESSURE: { label: "Áp lực", cls: "bs-amber" },
    RESTRICTIVE: { label: "Thắt chặt / Áp lực", cls: "bs-red" },
    RISING: { label: "Tăng áp lực", cls: "bs-amber" },
    MIXED_BREADTH: { label: "Độ rộng phân hóa", cls: "bs-amber" },
    WEAKENING: { label: "Suy yếu", cls: "bs-amber" },
    LEADING_GROUPS_PRESENT: { label: "Có nhóm ngành dẫn dắt", cls: "bs-green" },
    NO_LEADING_GROUP: { label: "Không có nhóm ngành dẫn dắt", cls: "bs-amber" },
    EASING: { label: "Giảm áp lực", cls: "bs-green" },
    STABLE: { label: "Ổn định", cls: "bs-blue" },
    TIGHTENING: { label: "Thắt chặt", cls: "bs-amber" },
    ACCELERATING: { label: "Tăng tốc", cls: "bs-amber" },
    IMPROVING: { label: "Cải thiện", cls: "bs-teal" },
    MIXED: { label: "Phân hóa", cls: "bs-amber" },
    BROAD_PARTICIPATION: { label: "Nhiều mã cùng tăng", cls: "bs-green" },
    DETERIORATING_BREADTH: { label: "Phần lớn mã suy yếu", cls: "bs-red" },
    BREADTH_POSITIVE: { label: "Độ rộng tích cực", cls: "bs-green" },
    BREADTH_NEGATIVE: { label: "Độ rộng tiêu cực", cls: "bs-red" },
    MOMENTUM_BREADTH_POSITIVE: { label: "Động lượng chung tích cực", cls: "bs-green" },
    MOMENTUM_BREADTH_NEGATIVE: { label: "Động lượng chung tiêu cực", cls: "bs-red" },
    EMPIRICAL_COHORT_TREND_PARTICIPATION_BROAD: { label: "Nhiều mã trong xu hướng tăng", cls: "bs-green" },
    EMPIRICAL_COHORT_TREND_PARTICIPATION_NARROW: { label: "Ít mã trong xu hướng tăng", cls: "bs-amber" },
    INSUFFICIENT_EVIDENCE: { label: "Chưa đủ bằng chứng tổng hợp", cls: "bs-amber" },
    UNKNOWN: { label: "Chưa xác định", cls: "bs-gray" },
    UNAVAILABLE: { label: "Chưa có dữ liệu", cls: "bs-gray" },
  };

  const AXIS_LABELS_VI = {
    GLOBAL_RATES: "Lãi suất toàn cầu (Fed / US Treasury)",
    USD_PRESSURE: "Áp lực đồng USD (DXY / USD-EM)",
    COMMODITY_CONTEXT: "Bối cảnh hàng hóa & năng lượng (Dầu WTI)",
    DOMESTIC_RATES: "Lãi suất điều hành nội địa (SBV)",
    INFLATION_PRESSURE: "Áp lực lạm phát (CPI)",
    FX_PRESSURE: "Áp lực tỷ giá USD/VND (SBV)",
    CREDIT_CONTEXT: "Tăng trưởng tín dụng nội địa",
    DOMESTIC_LIQUIDITY: "Thanh khoản hệ thống ngân hàng",
    EXACT_SESSION_BREADTH: "Độ rộng thị trường (mô tả đúng phiên)",
    FOREIGN_FLOW: "Dòng tiền khối ngoại",
    LEADERSHIP_DETERIORATION: "Suy yếu nhóm dẫn dắt",
    LEADERSHIP_PERSISTENCE: "Độ bền nhóm dẫn dắt",
    LIQUIDITY_RISK_APPETITE: "Khẩu vị rủi ro thanh khoản",
    MARKET_BREADTH: "Độ rộng thị trường (theo dữ liệu độ rộng riêng)",
    PARTICIPATION: "Mức độ tham gia",
    PRICE_REGIME: "Chế độ xu hướng giá",
    SECTOR_PARTICIPATION: "Mức độ tham gia theo ngành",
    SECTOR_RELATIVE_STRENGTH: "Sức mạnh tương đối ngành",
    VOLATILITY_STRESS: "Áp lực biến động",
  };

  const REGIME_CONTEXT_VI = {
    ABSENT: "Chưa có dữ liệu đầu vào",
    CURRENT_SESSION_DESCRIPTIVE: "Dữ liệu mô tả phiên hiện tại",
    CURRENT_CROSS_SECTIONAL_DESCRIPTIVE: "So sánh các nhóm trong phiên hiện tại",
    PRESENTATION_ONLY_NOT_ANALYTICAL: "Chỉ có thông tin trình bày, chưa có dữ liệu phân tích",
    OFFICIAL_SOURCE_ROUTE_ATTEMPTED: "Đã thử lấy dữ liệu từ nguồn chính thức",
    OFFICIAL_PUBLIC_SOURCE: "Nguồn công khai chính thức",
    stale: "Dữ liệu đã cũ",
    expiring: "Dữ liệu gần hết hạn sử dụng",
    current: "Dữ liệu còn hiệu lực",
    unknown: "Chưa xác định độ mới của dữ liệu",
    NO_EXPLICIT_BREADTH_ARTIFACT_IDENTITY: "Chưa có bộ dữ liệu độ rộng được xác định rõ",
    IMPROVING_AND_LAGGING_REQUIRE_A_PRIOR_COMPARABLE_SESSION_AND_ARE_NOT_EMITTED: "Cần phiên trước có thể so sánh",
    OBSERVATION_FRESHNESS_NOT_CURRENT: "Dữ liệu chưa đủ mới",
    OBSERVATION_AUTHORITY_NOT_QUALIFIED: "Nguồn dữ liệu chưa đủ điều kiện",
    OBSERVATION_UNAVAILABLE: "Chưa có số liệu quan sát",
    FRED_OBSERVATION_STALE_OR_UNKNOWN: "Dữ liệu FRED đã cũ hoặc chưa xác định độ mới",
  };

  function regimeContextHtml(value, fallback) {
    if (!value) return esc(fallback || MISSING_TEXT);
    const label = Object.prototype.hasOwnProperty.call(REGIME_CONTEXT_VI, value)
      ? REGIME_CONTEXT_VI[value]
      : /^[A-Z][A-Z0-9_]*$/.test(value) ? "Thông tin chưa có bản dịch" : value;
    return `<span title="${esc(value)}">${esc(label)}</span>`;
  }

  const ENTITY_CLASS_VI = Object.freeze({
    bank: "Ngân hàng",
    corporate: "Doanh nghiệp phi tài chính",
    securities: "Công ty chứng khoán",
    insurance: "Bảo hiểm",
    finance_company: "Công ty tài chính",
  });

  const BOS_LABELS_VI = {
    BULLISH_BOS_DETECTED_BY_RULE: { label: "BOS Tăng", cls: "bs-green" },
    BEARISH_BOS_DETECTED_BY_RULE: { label: "BOS Giảm", cls: "bs-red" },
    NO_BOS: { label: "Chưa có BOS", cls: "bs-gray" },
  };

  const CHOCH_LABELS_VI = {
    BULLISH_CHOCH_DETECTED_BY_RULE: { label: "CHoCH Tăng", cls: "bs-green" },
    BEARISH_CHOCH_DETECTED_BY_RULE: { label: "CHoCH Giảm", cls: "bs-red" },
    NO_CHOCH: { label: "—", cls: "bs-gray" },
  };

  const MA_ORDER_VI = {
    BULLISH_STACK: { label: "Xếp tăng (20>50>100>200)", cls: "bs-green" },
    ASCENDING_SHORT_OVER_LONG: { label: "Xếp tăng (ngắn > dài)", cls: "bs-green" },
    BEARISH_STACK: { label: "Xếp giảm (20<50<100<200)", cls: "bs-red" },
    DESCENDING_SHORT_UNDER_LONG: { label: "Xếp giảm (ngắn < dài)", cls: "bs-red" },
    MIXED: { label: "Đan xen", cls: "bs-amber" },
  };

  const BREAKOUT_V3_VI = {
    CONFIRMED_BREAKOUT: { label: "Vượt Pivot xác nhận", cls: "bs-green" },
    BREAKOUT: { label: "Vượt Pivot", cls: "bs-green" },
    EXTENDED_AFTER_BREAKOUT: { label: "Kéo dài sau Breakout", cls: "bs-teal" },
    ABOVE_PIVOT: { label: "Trên Pivot", cls: "bs-teal" },
    TESTING_PIVOT: { label: "Kiểm định Pivot", cls: "bs-blue" },
    NEAR_PIVOT: { label: "Sát Pivot", cls: "bs-blue" },
    BELOW_PIVOT: { label: "Dưới Pivot", cls: "bs-gray" },
    FAILED_BREAKOUT: { label: "Breakout thất bại", cls: "bs-red" },
  };

  const BASE_STATUS_VI = {
    IN_BASE: "Đang tạo nền",
    NOT_IN_BASE: "Ngoài nền giá",
    BREAKOUT_FROM_BASE: "Vượt khỏi nền",
    BROKEN_BASE: "Thủng nền giá",
    NO_BASE: "Chưa có nền rõ",
  };

  const CAP_STATUS_VI = {
    ACTIVE_CURRENT: { label: "Đang hoạt động (Đúng phiên)", cls: "bs-green" },
    RESEARCH_PROXY: { label: "Proxy nghiên cứu", cls: "bs-blue" },
    NON_VOTING: { label: "Mô tả (Không biểu quyết)", cls: "bs-blue" },
    PARTIAL: { label: "Một phần", cls: "bs-amber" },
    STALE: { label: "Dữ liệu cũ", cls: "bs-amber" },
    BLOCKED_UPSTREAM: { label: "Bị chặn theo thẩm quyền", cls: "bs-red" },
    NOT_IMPLEMENTED: { label: "Chưa triển khai", cls: "bs-gray" },
    STATIC_DESCRIPTION: { label: "Mô tả tĩnh (không phải số liệu Producer)", cls: "bs-gray" },
    UNAVAILABLE: { label: "Chưa có dữ liệu", cls: "bs-gray" },
  };

  const USABILITY_VI = {
    NON_VOTING_DESCRIPTIVE_RESEARCH: "Nghiên cứu mô tả (không biểu quyết, không phải lệnh giao dịch)",
    SCOPED_RESEARCH_DESCRIPTIVE_SECTOR_BREADTH: "Nghiên cứu theo phạm vi — độ rộng ngành mô tả (không phải khuyến nghị)",
    SCOPED_RESEARCH_STRATEGY_CLASSIFICATION: "Nghiên cứu theo phạm vi — phân loại điều kiện chiến lược (không phải lệnh mua)",
    SCOPED_RESEARCH_INDEPENDENT_AXES_NO_EQUITY_FORECAST: "Nghiên cứu bối cảnh vĩ mô theo trục độc lập (không dự báo cổ phiếu)",
    SCOPED_RESEARCH_NOT_EXECUTION_INSTRUCTION: "Nghiên cứu theo phạm vi (không phải lệnh thực thi)",
    UNAVAILABLE: "Chưa có dữ liệu khả dụng",
  };

  const SHORT_TERM_STRATEGIES = new Set(["BREAKOUT", "EARLY_REVERSAL", "BASE_ACCUMULATION", "TREND_MOMENTUM"]);
  const MISSING_TEXT = "Chưa có dữ liệu";
  const PUBLIC_STATUS_ONLY_NOTE = "Số liệu chi tiết chỉ hiển thị trong bản nghiên cứu riêng (giới hạn quyền dữ liệu nguồn)";

  function getSessionCoherence() {
    if (typeof window !== "undefined" && window.VSSessionCoherence) return window.VSSessionCoherence;
    if (typeof require === "function") {
      try { return require("./session-coherence.js"); } catch (err) { return null; }
    }
    return null;
  }

  function getValueFormat() {
    if (typeof window !== "undefined" && window.VSValueFormat) return window.VSValueFormat;
    if (typeof require === "function") {
      try { return require("./value-format.js"); } catch (err) { return null; }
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

  const GLOBAL_SEARCH_QUERY_LIMIT = 25;
  const GLOBAL_SEARCH_DEFAULT_LIMIT = 15;
  const GLOBAL_SEARCH_EMPTY_HTML = '<div class="p-3 cockpit-note" data-search-empty="true" role="status" aria-live="polite">Không tìm thấy mã hoặc công ty phù hợp. Hãy kiểm tra lại chính tả hoặc thử tìm bằng mã cổ phiếu.</div>';

  function localRowLookup(rowsByTicker, ticker) {
    if (!rowsByTicker || typeof rowsByTicker !== "object") return null;
    return rowsByTicker[ticker] || rowsByTicker[String(ticker || "").trim().toUpperCase()] || null;
  }

  function searchTickers(tickersMap, query, options) {
    const opts = options && typeof options === "object" ? options : {};
    const tickers = tickersMap && typeof tickersMap === "object" ? tickersMap : {};
    const allKeys = Object.keys(tickers).sort();
    const qNorm = normalizeSearchText(query);
    if (!qNorm) {
      return allKeys
        .filter((k) => tickers[k] && Array.isArray(tickers[k].strategies) && tickers[k].strategies.length > 0)
        .slice(0, GLOBAL_SEARCH_DEFAULT_LIMIT);
    }
    const local = resolvePublicationSurface(opts) === "LOCAL";
    const rowsByTicker = local && opts.localRowsByTicker && typeof opts.localRowsByTicker === "object"
      ? opts.localRowsByTicker
      : null;
    const scored = [];
    for (let i = 0; i < allKeys.length; i++) {
      const tk = allKeys[i];
      const localRow = rowsByTicker ? localRowLookup(rowsByTicker, tk) : null;
      const localName = localRow && typeof localRow.company_name === "string" ? localRow.company_name : "";
      const rank = companyNameMatchRank(tk, localName, query);
      if (rank >= 0) scored.push({ tk, rank });
    }
    scored.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.tk.localeCompare(b.tk)));
    return scored.slice(0, GLOBAL_SEARCH_QUERY_LIMIT).map((item) => item.tk);
  }

  function renderGlobalSearchRowHtml(tk, rec, summary, options) {
    const opts = options && typeof options === "object" ? options : {};
    const r = rec && typeof rec === "object" ? rec : {};
    const local = resolvePublicationSurface(opts) === "LOCAL";
    const localRow = local && opts.localRow && typeof opts.localRow === "object" ? opts.localRow : null;
    const bos = BOS_LABELS_VI[r.bos_state];
    const meta = local
      ? [
          r.close != null ? `Giá ${fmtNum(r.close, 2)}` : null,
          r.ret1d != null ? fmtPct(r.ret1d, 2) : null,
          r.rsi14 != null ? `RSI ${fmtNum(r.rsi14, 0)}` : null,
        ].filter(Boolean).join(" · ")
      : "Mở hồ sơ";
    const companyFull = localRow && typeof localRow.company_name === "string" ? localRow.company_name.trim() : "";
    const companyShort = companyFull ? shortCompanyName(companyFull) : "";
    const industry = localRow && typeof localRow.industry === "string" ? localRow.industry.trim() : "";
    const hasNameOrIndustry = local && Boolean(companyShort || industry);
    const leftHtml = hasNameOrIndustry
      ? `<span class="cs-modal-row-text"><span class="cs-modal-row-main"><strong>${esc(tk)}</strong>${companyShort ? ` <span class="cs-modal-company" data-local-company-name="true" title="${esc(companyFull)}">${esc(companyShort)}</span>` : ""}${industry ? ` <span class="cs-modal-industry" data-local-industry="${esc(industry)}">${esc(industry)}</span>` : ""}</span>${meta ? `<span class="cockpit-note cs-modal-row-meta">${esc(meta)}</span>` : ""}</span>`
      : `<span><strong>${esc(tk)}</strong> <span class="cockpit-note ms-2">${esc(meta || "Mở hồ sơ")}</span></span>`;
    return `<a class="cs-modal-row" href="investment-workspace.html?ticker=${encodeURIComponent(tk)}&view=dossier">
      ${leftHtml}
      <span>${bos && r.bos_state !== "NO_BOS" ? badge(bos.label, bos.cls) : ""}${(r.strategies || []).slice(0, 1).map((s) => " " + badge(strategyLabel(s, summary), "bs-blue")).join("")}</span>
    </a>`;
  }

  function renderGlobalSearchResultsHtml(tickersMap, query, summary, options) {
    const opts = options && typeof options === "object" ? options : {};
    const tickers = tickersMap && typeof tickersMap === "object" ? tickersMap : {};
    const surface = resolvePublicationSurface(opts);
    const local = surface === "LOCAL";
    const rowsByTicker = local && opts.localRowsByTicker && typeof opts.localRowsByTicker === "object"
      ? opts.localRowsByTicker
      : null;
    const matches = searchTickers(tickers, query, { localRowsByTicker: rowsByTicker, publicationSurface: surface });
    if (!matches.length) return GLOBAL_SEARCH_EMPTY_HTML;
    return matches.map((tk) => renderGlobalSearchRowHtml(tk, tickers[tk], summary, {
      publicationSurface: surface,
      localRow: rowsByTicker ? localRowLookup(rowsByTicker, tk) : null,
    })).join("");
  }

  function normalizeGroupKey(name) {
    return String(name == null ? "" : name).trim().toLowerCase();
  }

  function isEntityClassGroup(group) {
    const key = normalizeGroupKey(group && group.sector_name);
    return Boolean(key && Object.prototype.hasOwnProperty.call(ENTITY_CLASS_VI, key));
  }

  function partitionSectorGroups(groups) {
    const sectors = [];
    const entityClasses = [];
    for (const g of Array.isArray(groups) ? groups : []) {
      if (!g || typeof g !== "object") continue;
      if (isEntityClassGroup(g)) entityClasses.push(g);
      else sectors.push(g);
    }
    return { sectors, entityClasses };
  }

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

  function isFiniteNum(val) {
    return typeof val === "number" && Number.isFinite(val);
  }

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtNum(val, digits) {
    if (!isFiniteNum(val)) return "—";
    return val.toLocaleString("vi-VN", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function fmtCount(val) {
    if (!isFiniteNum(val)) return MISSING_TEXT;
    return val.toLocaleString("vi-VN");
  }

  function fmtPairCount(a, b) {
    if (!isFiniteNum(a) || !isFiniteNum(b)) return MISSING_TEXT;
    return `${a.toLocaleString("vi-VN")}/${b.toLocaleString("vi-VN")}`;
  }

  function fmtPct(ratio, digits) {
    if (!isFiniteNum(ratio)) return "—";
    const pct = ratio * 100;
    const sign = pct > 0 ? "+" : "";
    return `${sign}${pct.toLocaleString("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
  }

  function fmtSharePct(ratio) {
    if (!isFiniteNum(ratio)) return "—";
    return `${(ratio * 100).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }

  function badge(text, cls, title) {
    const t = title ? ` title="${esc(title)}"` : "";
    return `<span class="badge-soft ${esc(cls || "bs-gray")}"${t}>${esc(text)}</span>`;
  }

  // Market-wide context: every ticker carries the same tag, so it is not a pattern to filter by.
  const MARKET_WIDE_SETUP_TAGS = new Set(["MARKET_REGIME_HEADWIND", "MARKET_REGIME_TAILWIND"]);

  function setupLabel(tag) {
    const vf = getValueFormat();
    if (vf && typeof vf.formatDomainState === "function") {
      const formatted = vf.formatDomainState(tag, "setup_tag");
      if (formatted && formatted.known) return formatted.label;
    }
    return String(tag || "").replace(/_/g, " ");
  }

  function strategyLabel(id, summary) {
    const list = (summary && summary.strategy_summary && summary.strategy_summary.strategies) || [];
    const hit = list.find((item) => item.id === id);
    return hit ? hit.label_vi : String(id || "").replace(/_/g, " ");
  }

  function catalogTooltip(key, summary) {
    const cat = (summary && summary.indicator_catalog) || [];
    const hit = cat.find((item) => item.key === key);
    return hit ? hit.tooltip_vi : "";
  }

  function regimeStateMeta(state) {
    if (typeof state !== "string" || !state.trim()) return REGIME_STATE_VI.UNKNOWN;
    if (Object.prototype.hasOwnProperty.call(REGIME_STATE_VI, state)) {
      return REGIME_STATE_VI[state];
    }
    return { label: "Trạng thái chưa có bản dịch", cls: "bs-blue" };
  }

  function isSessionCoherent(payload, buildInfo) {
    if (!payload || typeof payload !== "object") return false;
    const actual = typeof payload.as_of_session === "string" ? payload.as_of_session.trim() : "";
    const expected = buildInfo && typeof buildInfo.market_session === "string" ? buildInfo.market_session.trim() : "";
    if (!actual || !expected) return false;
    return actual === expected;
  }

  function canMountGlobalSearch(summary, indexPayload, buildInfo) {
    return Boolean(
      summary &&
      indexPayload &&
      isSessionCoherent(summary, buildInfo) &&
      isSessionCoherent(indexPayload, buildInfo) &&
      summary.as_of_session === indexPayload.as_of_session
    );
  }

  function sectorHeadingText(summary) {
    const sec = summary && summary.sector_leadership;
    if (sec && sec.status === "AVAILABLE") {
      if (Array.isArray(sec.groups) && sec.groups.length > 0) {
        const { sectors } = partitionSectorGroups(sec.groups);
        if (sectors.length > 0) {
          return `Luân chuyển & Dẫn dắt ${sectors.length.toLocaleString("vi-VN")} nhóm ngành`;
        }
      }
      if (isFiniteNum(sec.group_count)) {
        return `Luân chuyển & Dẫn dắt ${sec.group_count.toLocaleString("vi-VN")} nhóm ngành`;
      }
    }
    return "Luân chuyển & Dẫn dắt nhóm ngành";
  }

  function renderProvenanceBarHtml(provenance, fallbackSummary) {
    const p = (provenance && typeof provenance === "object") ? provenance : {};
    const fs = (fallbackSummary && typeof fallbackSummary === "object") ? fallbackSummary : {};
    const session = p.as_of_session || fs.as_of_session || null;
    const period = p.reporting_period || (session ? `Phiên hoàn tất ${session}` : null);
    const sourceId = p.source_artifact_identity || (fs.provenance && fs.provenance.source_artifact_identity) || null;
    const genAt = p.generated_at || fs.generated_at || null;
    const method = p.method || fs.contract_version || null;
    const usabilityKey = p.usability || "NON_VOTING_DESCRIPTIVE_RESEARCH";
    const usability = USABILITY_VI[usabilityKey] || usabilityKey;

    return `<details class="cs-provenance-details" data-cs-provenance="true">
      <summary class="cs-provenance-summary">Nguồn &amp; phương pháp</summary>
      <div class="cs-provenance-bar">
        <span><strong>Phiên dữ liệu:</strong> ${esc(session || MISSING_TEXT)}</span>
        <span><strong>Kỳ:</strong> ${esc(period || MISSING_TEXT)}</span>
        <span><strong>Phương pháp:</strong> <code>${esc(method || MISSING_TEXT)}</code></span>
        <span><strong>Nguồn Producer:</strong> <code title="${esc(sourceId || "")}">${esc(sourceId || MISSING_TEXT)}</code></span>
        <span><strong>Thời điểm tạo:</strong> <code>${esc(genAt || MISSING_TEXT)}</code></span>
        <span><strong>Mức sử dụng:</strong> ${esc(usability)}</span>
      </div>
    </details>`;
  }

  function filterTechnicalTickers(tickersMap, filters, localRowsByTicker) {
    const f = filters || {};
    const qNorm = normalizeSearchText(f.query);
    const rowsByTicker = localRowsByTicker && typeof localRowsByTicker === "object" ? localRowsByTicker : null;
    const out = [];
    for (const [ticker, row] of Object.entries(tickersMap || {})) {
      if (!row || typeof row !== "object") continue;
      if (qNorm) {
        const localRow = rowsByTicker ? localRowLookup(rowsByTicker, ticker) : null;
        const localName = localRow && typeof localRow.company_name === "string" ? localRow.company_name : "";
        if (companyNameMatchRank(ticker, localName, qNorm) < 0) continue;
      }
      if (f.strategy && !(Array.isArray(row.strategies) && row.strategies.includes(f.strategy))) continue;
      if (f.setup && !(Array.isArray(row.setups) && row.setups.includes(f.setup))) continue;
      if (f.bos) {
        if (f.bos === "BULLISH_BOS" && row.bos_state !== "BULLISH_BOS_DETECTED_BY_RULE") continue;
        if (f.bos === "BEARISH_BOS" && row.bos_state !== "BEARISH_BOS_DETECTED_BY_RULE") continue;
        if (f.bos === "CHOCH" && (!row.choch_state || row.choch_state === "NO_CHOCH")) continue;
        if (f.bos === "IN_BASE" && row.base_status !== "IN_BASE") continue;
      }
      if (f.rsi) {
        if (typeof row.rsi_zone !== "string" || row.rsi_zone !== f.rsi) continue;
      }
      if (f.ma) {
        if (f.ma === "ABOVE_MA20" && row.above_ma20 !== true) continue;
        if (f.ma === "ABOVE_MA50" && row.above_ma50 !== true) continue;
        if (f.ma === "ABOVE_MA200" && row.above_ma200 !== true) continue;
        if (f.ma === "BULLISH_STACK" && row.ma_order !== "BULLISH_STACK" && row.ma_order !== "ASCENDING_SHORT_OVER_LONG") continue;
      }
      out.push({ ticker, ...row });
    }
    const sortBy = f.sort || "mkt_rel_mom";
    out.sort((a, b) => {
      const av = isFiniteNum(a[sortBy]) ? a[sortBy] : -Infinity;
      const bv = isFiniteNum(b[sortBy]) ? b[sortBy] : -Infinity;
      if (bv !== av) return bv - av;
      return a.ticker.localeCompare(b.ticker);
    });
    return out;
  }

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

  function currentReleaseKey() {
    try {
      const scope = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null);
      const bi = scope && (scope.BUILD_INFO || scope.STOCK_LOOKUP_BUILD_INFO);
      return (bi && typeof bi.market_session === "string") ? bi.market_session : "";
    } catch (_) {
      return "";
    }
  }

  let _summaryPromise = null;
  let _summaryRelease = null;
  let _indexPromise = null;
  let _indexRelease = null;

  function loadSummary() {
    const release = currentReleaseKey();
    if (!_summaryPromise || _summaryRelease !== release) {
      const pending = sharedLoadJson(SUMMARY_URL)
        .catch(() => {
          if (_summaryPromise === pending) {
            _summaryPromise = null;
            _summaryRelease = null;
          }
          return null;
        });
      _summaryPromise = pending;
      _summaryRelease = release;
    }
    return _summaryPromise;
  }

  function loadIndex() {
    const release = currentReleaseKey();
    if (!_indexPromise || _indexRelease !== release) {
      const pending = sharedLoadJson(INDEX_URL)
        .catch(() => {
          if (_indexPromise === pending) {
            _indexPromise = null;
            _indexRelease = null;
          }
          return null;
        });
      _indexPromise = pending;
      _indexRelease = release;
    }
    return _indexPromise;
  }

  function renderTechnicalPulseHtml(summary) {
    const pulse = (summary && summary.technical_market_pulse) || {};
    const provHtml = renderProvenanceBarHtml(pulse.provenance, summary);
    if (pulse.status === "UNAVAILABLE") {
      return `<p class="cockpit-note mb-2">${MISSING_TEXT} độ rộng kỹ thuật cho phiên này (${esc(pulse.reason || "UNAVAILABLE")}).</p>${provHtml}`;
    }

    const ma = pulse.ma_breadth && typeof pulse.ma_breadth === "object" ? pulse.ma_breadth : null;
    const rsi = pulse.rsi_zones && typeof pulse.rsi_zones === "object" ? pulse.rsi_zones : null;
    const bos = pulse.bos_state && typeof pulse.bos_state === "object" ? pulse.bos_state : null;
    const macd = pulse.macd_state && typeof pulse.macd_state === "object" ? pulse.macd_state : null;
    const br = pulse.boundary_readiness && typeof pulse.boundary_readiness === "object" ? pulse.boundary_readiness : null;

    const momDenom = isFiniteNum(pulse.momentum_record_count) ? pulse.momentum_record_count : pulse.total_universe;
    const coverageSummaryText = (isFiniteNum(pulse.eligible_count) && isFiniteNum(momDenom))
      ? `trên ${pulse.eligible_count.toLocaleString("vi-VN")}/${momDenom.toLocaleString("vi-VN")} mã đủ lịch sử`
      : `(${MISSING_TEXT} độ phủ lịch sử kỹ thuật)`;

    const maRows = !ma || pulse.momentum_status === "UNAVAILABLE"
      ? `<p class="cockpit-note mb-0">${MISSING_TEXT}</p>`
      : [
          { key: "ma20", label: "Trên MA20 (ngắn hạn)", cls: "cs-bar-teal" },
          { key: "ma50", label: "Trên MA50 (trung hạn)", cls: "cs-bar-bull" },
          { key: "ma100", label: "Trên MA100", cls: "cs-bar-bull" },
          { key: "ma200", label: "Trên MA200 (dài hạn)", cls: "cs-bar-bull" },
        ].map((item) => {
          const m = ma[item.key];
          if (!m || m.status === "UNAVAILABLE" || !isFiniteNum(m.above) || !isFiniteNum(m.total) || m.total <= 0) {
            return `<div class="cs-bar-row">
              <div class="cs-bar-head"><span>${esc(item.label)}</span><span>${MISSING_TEXT}</span></div>
            </div>`;
          }
          const pct = (m.above / m.total) * 100;
          return `<div class="cs-bar-row">
            <div class="cs-bar-head"><span>${esc(item.label)}</span><span>${fmtPairCount(m.above, m.total)} (${fmtNum(pct, 1)}%)</span></div>
            <div class="cs-bar-track"><div class="cs-bar-fill ${item.cls}" style="width:${pct.toFixed(1)}%"></div></div>
          </div>`;
        }).join("");

    let rsiCardBody = `<p class="cockpit-note mb-0">${MISSING_TEXT}</p>`;
    let rsiCountLabel = MISSING_TEXT;
    if (rsi && pulse.rsi_zones_status !== "UNAVAILABLE" && pulse.momentum_status !== "UNAVAILABLE") {
      const zoneEntries = PRODUCER_RSI_ZONES
        .filter((z) => isFiniteNum(rsi[z]))
        .map((z) => ({ zone: z, count: rsi[z], meta: RSI_ZONE_VI[z] }));
      const rsiTotal = zoneEntries.reduce((acc, item) => acc + item.count, 0);
      if (zoneEntries.length > 0 && rsiTotal > 0) {
        rsiCountLabel = `${rsiTotal.toLocaleString("vi-VN")} mã`;
        const segments = zoneEntries.map((item) => {
          const pct = (item.count / rsiTotal) * 100;
          return `<div class="cs-bar-fill ${item.meta.barCls}" style="width:${pct.toFixed(1)}%" title="${esc(item.meta.label)}: ${fmtCount(item.count)} mã (${fmtNum(pct, 1)}%)"></div>`;
        }).join("");
        const kvRows = zoneEntries.map((item) => {
          const vCls = item.meta.valCls ? ` ${item.meta.valCls}` : "";
          return `<div class="cs-kv-row"><span class="cs-kv-key">${esc(item.meta.label)}</span><span class="cs-kv-val${vCls}">${fmtCount(item.count)}</span></div>`;
        }).join("");
        rsiCardBody = `<div class="cs-bar-track mb-2">${segments}</div>${kvRows}`;
      }
    }

    const bosHtml = (!bos || pulse.structure_status === "UNAVAILABLE")
      ? MISSING_TEXT
      : `<span class="val-pos">${fmtCount(bos.BULLISH_BOS_DETECTED_BY_RULE)}</span> / <span class="val-neg">${fmtCount(bos.BEARISH_BOS_DETECTED_BY_RULE)}</span>`;

    const macdHtml = (!macd || pulse.momentum_status === "UNAVAILABLE")
      ? MISSING_TEXT
      : `<span class="val-pos">${fmtCount(macd.POSITIVE)}</span> / <span class="val-neg">${fmtCount(macd.NEGATIVE)}</span>`;

    const brAvail = Boolean(br && br.status === "AVAILABLE");
    const confirmReadyHtml = (brAvail && isFiniteNum(br.confirmation_ready))
      ? `${fmtCount(br.confirmation_ready)}${isFiniteNum(br.confirmation_conditional) ? ` <small class="cockpit-note">(điều kiện: ${fmtCount(br.confirmation_conditional)})</small>` : ""}`
      : MISSING_TEXT;
    const invalReadyHtml = (brAvail && isFiniteNum(br.invalidation_ready))
      ? `${fmtCount(br.invalidation_ready)}${isFiniteNum(br.invalidation_conditional) ? ` <small class="cockpit-note">(điều kiện: ${fmtCount(br.invalidation_conditional)})</small>` : ""}`
      : MISSING_TEXT;

    let setupsHtml = "";
    if (pulse.setups_status === "UNAVAILABLE" || !pulse.setup_tag_counts) {
      setupsHtml = `<div class="cockpit-note">Nhãn mẫu hình chiến thuật: ${MISSING_TEXT}.</div>`;
    } else {
      const chips = Object.entries(pulse.setup_tag_counts).filter(([tag]) => !MARKET_WIDE_SETUP_TAGS.has(tag)).slice(0, 10).map(([tag, cnt]) => {
        return `<a class="cs-chip" href="investment-workspace.html?view=technical&setup=${encodeURIComponent(tag)}" data-setup-tag="${esc(tag)}">
          <span>${esc(setupLabel(tag))}</span><span class="cs-chip-count">${fmtCount(cnt)}</span>
        </a>`;
      }).join("");
      if (chips) {
        setupsHtml = `<div><div class="cs-strategy-group-title">Mẫu hình chiến thuật đang kích hoạt (bấm để lọc)</div><div class="cs-chip-list">${chips}</div></div>`;
      }
    }

    return `
      <p class="cockpit-note mb-3">Độ rộng kỹ thuật toàn thị trường phiên <strong>${esc(summary.as_of_session || MISSING_TEXT)}</strong> ${esc(coverageSummaryText)} (chỉ mang tính mô tả, không biểu quyết hành động).</p>
      <div class="cs-section-grid mb-3">
        <div class="cs-stat-card">
          <div class="cs-stat-label"><span>Độ rộng đường trung bình động (MA)</span></div>
          ${maRows}
        </div>
        <div class="cs-stat-card">
          <div class="cs-stat-label"><span>Phân bố RSI(14) theo Producer</span><span>${esc(rsiCountLabel)}</span></div>
          ${rsiCardBody}
        </div>
        <div class="cs-stat-card">
          <div class="cs-stat-label"><span>Cấu trúc giá &amp; Ngưỡng chiến thuật</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">BOS Tăng / BOS Giảm</span><span class="cs-kv-val">${bosHtml}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">MACD Dương / Âm</span><span class="cs-kv-val">${macdHtml}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Ngưỡng xác nhận sẵn sàng</span><span class="cs-kv-val">${confirmReadyHtml}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Ngưỡng vô hiệu sẵn sàng</span><span class="cs-kv-val">${invalReadyHtml}</span></div>
        </div>
      </div>
      ${setupsHtml}
      ${provHtml}
    `;
  }

  function renderSectorRotationHtml(summary, filterMode, options) {
    const sec = (summary && summary.sector_leadership) || {};
    const provHtml = renderProvenanceBarHtml(sec.provenance, summary);
    const groups = Array.isArray(sec.groups) ? sec.groups : [];
    if (sec.status === "UNAVAILABLE" || !groups.length) {
      return `<p class="cockpit-note mb-2">${MISSING_TEXT} luân chuyển nhóm ngành cho phiên này.</p>${provHtml}`;
    }

    const local = isLocalSurface(options);
    const { sectors, entityClasses } = partitionSectorGroups(groups);
    const totalSectors = sectors.length;
    const filtered = sectors.filter((g) => {
      if (filterMode === "leading") return g.leadership_state === "LEADING" || g.leadership_state === "BROAD_STRENGTH";
      if (filterMode === "weak") return g.leadership_state === "WEAK" || g.leadership_state === "LAGGING" || g.leadership_state === "WEAKENING";
      return true;
    });

    const renderGroupRow = (g, isEntity) => {
      const lead = LEADERSHIP_VI[g.leadership_state] || LEADERSHIP_VI.UNKNOWN;
      const hasAdvRatio = isFiniteNum(g.advance_ratio);
      const advCell = hasAdvRatio
        ? `<div>${fmtSharePct(g.advance_ratio)}</div><div class="cs-bar-track" style="min-width:64px"><div class="cs-bar-fill cs-bar-bull" style="width:${(g.advance_ratio * 100).toFixed(0)}%"></div></div>`
        : "—";
      const hasMom = isFiniteNum(g.median_momentum_20d) || g.value_redacted_for_public === true;
      const momCls = local && isFiniteNum(g.median_momentum_20d) ? (g.median_momentum_20d > 0 ? "val-pos" : g.median_momentum_20d < 0 ? "val-neg" : "") : "";
      const momCell = hasMom
        ? (local && isFiniteNum(g.median_momentum_20d) ? fmtPct(g.median_momentum_20d, 2) : '<span class="cockpit-note" data-public-status-only="true">Chỉ hiện trạng thái</span>')
        : "—";
      const obsText = isFiniteNum(g.observed_count) ? g.observed_count.toLocaleString("vi-VN") : "—";
      const uniText = isFiniteNum(g.universe_member_count) ? g.universe_member_count.toLocaleString("vi-VN") : "—";
      const advText = isFiniteNum(g.advancing) ? g.advancing.toLocaleString("vi-VN") : "—";
      const decText = isFiniteNum(g.declining) ? g.declining.toLocaleString("vi-VN") : "—";
      const rawName = String(g.sector_name || "").trim();
      const entityKey = isEntity ? normalizeGroupKey(rawName) : "";
      const nameHtml = isEntity
        ? `<strong title="${esc(rawName)}" data-entity-class="${esc(entityKey)}">${esc(ENTITY_CLASS_VI[entityKey] || rawName)}</strong>`
        : `<strong>${esc(rawName)}</strong>`;
      return `<tr>
        <td>${nameHtml}</td>
        <td>${badge(lead.label, lead.cls)}</td>
        <td class="is-num">${obsText} / ${uniText}</td>
        <td class="is-num"><span class="val-pos">${advText}</span> / <span class="val-neg">${decText}</span></td>
        <td class="is-num">${advCell}</td>
        <td class="is-num">${fmtSharePct(g.above_ma20_ratio)}</td>
        <td class="is-num">${fmtSharePct(g.positive_momentum_ratio)}</td>
        <td class="is-num ${momCls}">${momCell}</td>
      </tr>`;
    };

    const rows = filtered.map((g) => renderGroupRow(g, false)).join("");
    const entityTableHtml = entityClasses.length
      ? `<div class="cs-entity-section mt-3" data-cs-entity-classes="true">
          <h6 class="cs-entity-table-title mb-2">Theo loại hình doanh nghiệp đã thẩm định</h6>
          <div class="cs-table-wrap">
            <table class="cs-table cs-entity-table">
              <thead><tr>
                <th>Loại hình doanh nghiệp</th>
                <th>Trạng thái dẫn dắt</th>
                <th class="is-num">Quan sát / Tổng</th>
                <th class="is-num">Tăng / Giảm</th>
                <th class="is-num">% Tăng</th>
                <th class="is-num">% Trên MA20</th>
                <th class="is-num">% Động lượng +</th>
                <th class="is-num">Trung vị Mom 20D</th>
              </tr></thead>
              <tbody>${entityClasses.map((g) => renderGroupRow(g, true)).join("")}</tbody>
            </table>
          </div>
        </div>`
      : "";

    return `
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2 cs-sector-toolbar">
        <p class="cockpit-note mb-0">Phân loại dẫn dắt và độ rộng trên ${totalSectors.toLocaleString("vi-VN")} nhóm ngành (phiên ${esc(summary.as_of_session || MISSING_TEXT)}).</p>
        <div class="btn-group btn-group-sm" role="group" aria-label="Lọc nhóm ngành">
          <button type="button" class="btn btn-outline-light ${!filterMode || filterMode === "all" ? "active" : ""}" data-cs-sec-filter="all">Tất cả (${totalSectors.toLocaleString("vi-VN")})</button>
          <button type="button" class="btn btn-outline-light ${filterMode === "leading" ? "active" : ""}" data-cs-sec-filter="leading">Dẫn dắt</button>
          <button type="button" class="btn btn-outline-light ${filterMode === "weak" ? "active" : ""}" data-cs-sec-filter="weak">Suy yếu</button>
        </div>
      </div>
      ${!local ? `<p class="cockpit-note mb-2" data-public-status-note="true">${esc(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}
      <div class="cs-table-wrap">
        <table class="cs-table" data-cs-sector-table="true">
          <thead><tr>
            <th>Nhóm ngành</th>
            <th>Trạng thái dẫn dắt</th>
            <th class="is-num">Quan sát / Tổng</th>
            <th class="is-num">Tăng / Giảm</th>
            <th class="is-num">% Tăng</th>
            <th class="is-num">% Trên MA20</th>
            <th class="is-num">% Động lượng +</th>
            <th class="is-num">Trung vị Mom 20D</th>
          </tr></thead>
          <tbody>${rows || '<tr><td colspan="8" class="cockpit-note">Không có nhóm ngành nào khớp bộ lọc.</td></tr>'}</tbody>
        </table>
      </div>
      ${entityTableHtml}
      ${provHtml}
    `;
  }

  function renderStrategyCardsHtml(summary) {
    const strat = (summary && summary.strategy_summary) || {};
    const provHtml = renderProvenanceBarHtml(strat.provenance, summary);
    const list = Array.isArray(strat.strategies) ? strat.strategies : [];
    if (strat.status === "UNAVAILABLE" || !list.length) {
      return `<p class="cockpit-note mb-2">${MISSING_TEXT} phân loại chiến lược cho phiên này.</p>${provHtml}`;
    }

    const shortList = list.filter((s) => SHORT_TERM_STRATEGIES.has(s.id));
    const longList = list.filter((s) => !SHORT_TERM_STRATEGIES.has(s.id));

    const itemHtml = (s) => `<a class="cs-strategy-item" href="investment-workspace.html?view=technical&strategy=${encodeURIComponent(s.id)}">
      <div><strong>${esc(s.label_vi)}</strong><small>${esc(s.desc_vi)}</small></div>
      <span class="cs-strategy-badge">${esc(fmtCount(s.eligible_count))}</span>
    </a>`;

    const eligiblePhrase = isFiniteNum(strat.any_strategy_eligible)
      ? `${strat.any_strategy_eligible.toLocaleString("vi-VN")} mã đạt ít nhất 1 chiến lược trong phiên ${esc(summary.as_of_session || MISSING_TEXT)}`
      : MISSING_TEXT;

    return `
      <p class="cockpit-note mb-3">Phân tách rõ <strong>nghiên cứu chiến thuật ngắn hạn (T+)</strong> và <strong>nghiên cứu cơ bản – định giá trung/dài hạn</strong> (${eligiblePhrase}). Bấm vào từng chiến lược để lọc danh sách mã.</p>
      <div class="cs-strategy-cols">
        <div>
          <div class="cs-strategy-group-title">Ngắn hạn &amp; Kỹ thuật (T+)</div>
          ${shortList.map(itemHtml).join("")}
        </div>
        <div>
          <div class="cs-strategy-group-title">Trung – Dài hạn, Cơ bản &amp; Sự kiện</div>
          ${longList.map(itemHtml).join("")}
        </div>
      </div>
      ${provHtml}
    `;
  }

  function renderMacroRegimeHtml(summary) {
    const mr = (summary && summary.market_breadth_and_regime && summary.market_breadth_and_regime.macro_regime) || null;
    const provHtml = renderProvenanceBarHtml(mr && mr.provenance, summary);
    if (!mr || mr.status !== "AVAILABLE") {
      return `<p class="cockpit-note mb-2">${MISSING_TEXT} chế độ vĩ mô cho phiên hiện tại.</p>${provHtml}`;
    }
    const overall = regimeStateMeta(mr.overall_state);
    const available = [];
    const missing = [];
    for (const a of mr.axes || []) {
      const st = regimeStateMeta(a.state);
      const label = `<span title="${esc(a.axis)}">${esc(AXIS_LABELS_VI[a.axis] || "Yếu tố chưa có tên tiếng Việt")}</span>`;
      const basis = regimeContextHtml(a.authority, "Chưa có thông tin nguồn");
      const source = a.source ? ` · ${esc(a.source)}` : "";
      const freshness = a.freshness_status ? ` · ${regimeContextHtml(a.freshness_status)}` : "";
      const reason = a.reason ? ` · ${regimeContextHtml(a.reason)}` : "";
      const session = a.as_of_date || a.reporting_period ||
        (["CURRENT_SESSION_DESCRIPTIVE", "CURRENT_CROSS_SECTIONAL_DESCRIPTIVE"].includes(a.authority)
          ? summary.as_of_session : null);
      const period = ` · ${esc(session || "Chưa có ngày dữ liệu")}`;
      if (!a.state || ["UNKNOWN", "UNAVAILABLE", "INSUFFICIENT_EVIDENCE"].includes(a.state)) {
        missing.push(`<li>${label} — ${badge(st.label, st.cls, a.state)} · ${basis}${source}${freshness}${reason}${a.as_of_date ? period : ""}</li>`);
      } else {
        available.push(`<div class="cs-stat-card">
          <div class="cs-stat-label">${label}</div>
          <div class="mb-1">${badge(st.label, st.cls, a.state)}</div>
          <div class="cockpit-note mb-0">${basis}${source}${period}${freshness}${reason}</div>
        </div>`);
      }
    }

    return `
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
        <div><strong>Trạng thái tổng hợp:</strong> ${badge(overall.label, overall.cls, mr.overall_state)}</div>
        <span class="cockpit-note mb-0">Phiên ${esc(summary.as_of_session || MISSING_TEXT)} · Các trục độc lập, không suy diễn thành dự báo cổ phiếu.</span>
      </div>
      <div class="cs-regime-grid">${available.join("")}</div>
      <details class="cs-provenance-details cs-regime-missing">
        <summary class="cs-provenance-summary">Chưa có dữ liệu: ${missing.length} yếu tố</summary>
        <ul class="cockpit-note mb-0">${missing.join("")}</ul>
      </details>
      ${provHtml}
    `;
  }

  function renderCapabilityMatrixHtml(summary) {
    const provHtml = renderProvenanceBarHtml(summary && summary.provenance, summary);
    const rows = ((summary && summary.capability_coverage_matrix) || []).map((item) => {
      const isStatic = item.status === "STATIC_DESCRIPTION" || item.is_producer_derived === false;
      const st = isStatic ? CAP_STATUS_VI.STATIC_DESCRIPTION : (CAP_STATUS_VI[item.status] || CAP_STATUS_VI.UNAVAILABLE);
      const sessionCell = isStatic ? "—" : (item.session || "—");
      const sourceCell = isStatic
        ? "—"
        : (item.source_artifact_identity ? `<code title="${esc(item.source_artifact_identity)}">${esc(item.source_artifact_identity)}</code>` : MISSING_TEXT);
      return `<tr>
        <td><strong>${esc(item.domain)}</strong></td>
        <td>${badge(st.label, st.cls)}</td>
        <td>${esc(sessionCell)}</td>
        <td>${esc(item.coverage || MISSING_TEXT)}</td>
        <td>${sourceCell}</td>
        <td style="white-space:normal;min-width:220px">${esc(item.note_vi || "")}</td>
      </tr>`;
    }).join("");
    return `<div class="mt-3">
      <h6 class="mb-2">Ma trận đồng bộ năng lực &amp; thẩm quyền dữ liệu</h6>
      <div class="cs-table-wrap"><table class="cs-table">
        <thead><tr><th>Nhóm năng lực</th><th>Trạng thái</th><th>Phiên nguồn</th><th>Độ phủ</th><th>Nguồn Producer</th><th>Giới hạn &amp; ghi chú</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      ${provHtml}
    </div>`;
  }

  function renderTickerTechnicalDossierHtml(ticker, rec, summary, indexPayload, options) {
    const prov = (indexPayload && indexPayload.provenance) || (summary && summary.technical_market_pulse && summary.technical_market_pulse.provenance) || (summary && summary.provenance);
    const provHtml = renderProvenanceBarHtml(prov, indexPayload || summary);
    if (!rec) {
      return `<div class="cockpit-note mb-2">Mã <strong>${esc(ticker)}</strong> ${MISSING_TEXT.toLowerCase()} chỉ báo kỹ thuật/cấu trúc đủ lịch sử trong phiên này (không thay giá trị thiếu bằng 0).</div>${provHtml}`;
    }
    const surface = resolvePublicationSurface(options);
    const local = surface === "LOCAL";
    const tip = (k) => {
      const t = catalogTooltip(k, summary);
      return t ? `<span class="cs-tooltip-q" title="${esc(t)}">?</span>` : "";
    };
    const maOrd = MA_ORDER_VI[rec.ma_order] || { label: rec.ma_order || "—", cls: "bs-gray" };
    const bos = BOS_LABELS_VI[rec.bos_state] || { label: rec.bos_state || "—", cls: "bs-gray" };
    const choch = CHOCH_LABELS_VI[rec.choch_state] || { label: rec.choch_state || "—", cls: "bs-gray" };
    const bo = BREAKOUT_V3_VI[rec.breakout_v3] || { label: rec.breakout_v3 || "—", cls: "bs-gray" };
    const rsiZoneMeta = rec.rsi_zone && RSI_ZONE_VI[rec.rsi_zone] ? RSI_ZONE_VI[rec.rsi_zone] : null;
    const maBadge = (val, above) => {
      const cls = above === true ? "val-pos" : above === false ? "val-neg" : "";
      const arrow = above === true ? "▲" : above === false ? "▼" : "";
      if (!local) {
        if (above === true) return `<span class="${cls}" data-public-status-only="true">Trên ${arrow}</span>`;
        if (above === false) return `<span class="${cls}" data-public-status-only="true">Dưới ${arrow}</span>`;
        return isFiniteNum(val) ? '<span class="cockpit-note" data-public-status-only="true">Có dữ liệu</span>' : "—";
      }
      if (!isFiniteNum(val)) return "—";
      return `<span class="${cls}">${fmtNum(val, 2)} ${arrow}</span>`;
    };
    const statusOrNum = (val, formatted) => {
      if (local) return isFiniteNum(val) ? formatted : "—";
      if (isFiniteNum(val) || rec.value_redacted_for_public === true) {
        return '<span class="cockpit-note" data-public-status-only="true">Có dữ liệu</span>';
      }
      return "—";
    };
    const setupsHtml = (rec.setups || []).map((s) => badge(setupLabel(s), "bs-blue")).join(" ") || '<span class="cockpit-note">Không có nhãn kích hoạt</span>';
    const stratsHtml = (rec.strategies || []).map((s) => badge(strategyLabel(s, summary), "bs-green")).join(" ") || '<span class="cockpit-note">Chưa đạt điều kiện chiến lược</span>';
    const priceLine = local
      ? `${fmtNum(rec.close, 2)} (${fmtPct(rec.ret1d, 2)})`
      : ((isFiniteNum(rec.close) || rec.value_redacted_for_public === true) ? '<span class="cockpit-note" data-public-status-only="true">Có dữ liệu giá (chỉ hiện trạng thái)</span>' : "—");
    const momLine = local
      ? `${fmtPct(rec.mom20d, 2)} / ${fmtPct(rec.vol20d, 2)}`
      : ((isFiniteNum(rec.mom20d) || isFiniteNum(rec.vol20d) || rec.value_redacted_for_public === true) ? '<span class="cockpit-note" data-public-status-only="true">Chỉ hiện trạng thái</span>' : "—");
    const macdLine = local
      ? `${fmtNum(rec.macd, 3)} / ${fmtNum(rec.macd_sig, 3)}`
      : ((isFiniteNum(rec.macd) || isFiniteNum(rec.macd_sig) || rec.value_redacted_for_public === true) ? '<span class="cockpit-note" data-public-status-only="true">Chỉ hiện trạng thái</span>' : "—");
    const histLine = local
      ? `${fmtNum(rec.macd_hist, 3)} ${rec.macd_cross ? badge(rec.macd_cross, "bs-teal") : ""}`
      : `${rec.macd_cross ? badge(rec.macd_cross, "bs-teal") : '<span class="cockpit-note" data-public-status-only="true">Chỉ hiện trạng thái</span>'}`;
    const relVolLine = local
      ? `${rec.rel_vol != null ? fmtNum(rec.rel_vol, 2) + "x" : "—"} · ${rec.mkt_rel_mom != null ? fmtSharePct(rec.mkt_rel_mom) : "—"}`
      : ((rec.rel_vol != null || rec.mkt_rel_mom != null || rec.value_redacted_for_public === true) ? '<span class="cockpit-note" data-public-status-only="true">Chỉ hiện trạng thái</span>' : "—");
    const pivotLine = local
      ? `${fmtNum(rec.pivot, 2)} · ${rec.sec_rel_mom != null ? fmtSharePct(rec.sec_rel_mom) : "—"}`
      : ((isFiniteNum(rec.pivot) || rec.sec_rel_mom != null || rec.value_redacted_for_public === true) ? '<span class="cockpit-note" data-public-status-only="true">Chỉ hiện trạng thái</span>' : "—");

    return `
      <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2" data-publication-surface="${esc(surface)}">
        <div><strong>Chỉ báo kỹ thuật, cấu trúc &amp; chiến lược — ${esc(ticker)}</strong> ${badge("Phiên " + esc((summary && summary.as_of_session) || MISSING_TEXT), "bs-blue")}</div>
        <span class="cockpit-note mb-0">Chỉ mang tính nghiên cứu mô tả · Không phải lệnh giao dịch</span>
      </div>
      ${!local ? `<p class="cockpit-note mb-2" data-public-status-note="true">${esc(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}
      <div class="cs-dossier-grid mb-3">
        <div class="cs-kv-box">
          <h6>Động lượng &amp; Đường MA</h6>
          <div class="cs-kv-row"><span class="cs-kv-key">Giá / % 1D ${tip("ret1d")}</span><span class="cs-kv-val">${priceLine}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Mom 20D / Vol 20D ${tip("mom20d")}</span><span class="cs-kv-val">${momLine}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">MA20 / MA50 ${tip("ma20")}</span><span class="cs-kv-val">${maBadge(rec.ma20, rec.above_ma20)} · ${maBadge(rec.ma50, rec.above_ma50)}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">MA100 / MA200 ${tip("ma200")}</span><span class="cs-kv-val">${maBadge(rec.ma100, rec.above_ma100)} · ${maBadge(rec.ma200, rec.above_ma200)}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Trật tự MA ${tip("ma_order")}</span><span class="cs-kv-val">${badge(maOrd.label, maOrd.cls)}</span></div>
        </div>
        <div class="cs-kv-box">
          <h6>RSI(14), MACD &amp; Khối lượng</h6>
          <div class="cs-kv-row"><span class="cs-kv-key">RSI(14) ${tip("rsi14")}</span><span class="cs-kv-val">${local ? fmtNum(rec.rsi14, 1) + " " : ""}${rsiZoneMeta ? badge(rsiZoneMeta.label, rsiZoneMeta.cls) : (rec.rsi_zone ? badge(rec.rsi_zone, "bs-gray") : (local ? "" : '<span class="cockpit-note">Chỉ hiện trạng thái</span>'))} ${rec.rsi_dir ? `(${esc(rec.rsi_dir)})` : ""}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Phân kỳ RSI ${tip("rsi_div")}</span><span class="cs-kv-val">${esc(rec.rsi_div && rec.rsi_div !== "NO_DIVERGENCE_CANDIDATE" ? rec.rsi_div : "Không có")}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">MACD / Signal ${tip("macd")}</span><span class="cs-kv-val">${macdLine}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Histogram / Cắt</span><span class="cs-kv-val">${histLine}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">RelVol / RS TT ${tip("rel_vol")}</span><span class="cs-kv-val">${relVolLine}</span></div>
        </div>
        <div class="cs-kv-box">
          <h6>Cấu trúc giá &amp; Breakout V3</h6>
          <div class="cs-kv-row"><span class="cs-kv-key">BOS ${tip("bos_state")}</span><span class="cs-kv-val">${badge(bos.label, bos.cls)} ${local && rec.bos_dist_pct != null ? fmtPct(rec.bos_dist_pct, 1) : ""}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">CHoCH ${tip("choch_state")}</span><span class="cs-kv-val">${badge(choch.label, choch.cls)}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Đỉnh / Đáy</span><span class="cs-kv-val">${esc(rec.swing_hi || "—")} / ${esc(rec.swing_lo || "—")}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Nền giá / Breakout ${tip("breakout_v3")}</span><span class="cs-kv-val">${esc(BASE_STATUS_VI[rec.base_status] || rec.base_status || "—")} · ${badge(bo.label, bo.cls)}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Pivot / RS ngành ${tip("pivot")}</span><span class="cs-kv-val">${pivotLine}</span></div>
        </div>
        <div class="cs-kv-box">
          <h6>Ngưỡng chiến thuật &amp; Chiến lược</h6>
          <div class="cs-kv-row"><span class="cs-kv-key">Ngưỡng xác nhận ${tip("confirm_val")}</span><span class="cs-kv-val val-pos">${statusOrNum(rec.confirm_val, fmtNum(rec.confirm_val, 2))}</span></div>
          <div class="cs-kv-row"><span class="cs-kv-key">Ngưỡng vô hiệu ${tip("inval_val")}</span><span class="cs-kv-val val-neg">${statusOrNum(rec.inval_val, fmtNum(rec.inval_val, 2))}</span></div>
          <div class="mt-2"><div class="cs-kv-key mb-1">Chiến lược phù hợp:</div><div class="cs-chip-list">${stratsHtml}</div></div>
          <div class="mt-2"><div class="cs-kv-key mb-1">Setup tags:</div><div class="cs-chip-list">${setupsHtml}</div></div>
        </div>
      </div>
      ${provHtml}
    `;
  }

  function mountGlobalSearch(indexPayload, summary) {
    if (typeof document === "undefined") return;
    const topbar = document.querySelector(".vs-topbar");
    const spacer = topbar && topbar.querySelector(".vs-topbar-spacer");
    if (!topbar || !spacer || document.getElementById("cs-global-search-btn")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "cs-global-search-btn";
    btn.className = "cs-search-trigger";
    btn.setAttribute("aria-label", "Tìm nhanh mã cổ phiếu");
    btn.innerHTML = '<span>Tìm mã…</span><span class="cs-search-kbd">Ctrl+K</span>';
    spacer.insertAdjacentElement("afterend", btn);

    const local = isLocalSurface();
    const placeholder = local
      ? "Nhập mã hoặc tên công ty (ví dụ: HPG, hoa phat, FPT)…"
      : "Nhập mã cổ phiếu (ví dụ: HPG, FPT, VCB, SSI)…";
    const dialogLabel = local ? "Tìm nhanh mã cổ phiếu hoặc tên công ty" : "Tìm nhanh mã cổ phiếu";
    const backdrop = document.createElement("div");
    backdrop.id = "cs-search-modal";
    backdrop.className = "cs-modal-backdrop";
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <div class="cs-modal" role="dialog" aria-modal="true" aria-label="${esc(dialogLabel)}">
        <div class="cs-modal-head">
          <input id="cs-search-input" class="cs-modal-input" type="search" placeholder="${esc(placeholder)}" aria-label="${esc(dialogLabel)}" autocomplete="off">
          <button type="button" id="cs-search-close" class="btn btn-sm btn-outline-light">Đóng</button>
        </div>
        <div id="cs-search-status" class="visually-hidden" role="status" aria-live="polite"></div>
        <div id="cs-search-results" class="cs-modal-results"></div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const input = document.getElementById("cs-search-input");
    const results = document.getElementById("cs-search-results");
    const statusEl = document.getElementById("cs-search-status");
    const closeBtn = document.getElementById("cs-search-close");
    const tickers = (indexPayload && indexPayload.tickers) || {};
    const session = (indexPayload && indexPayload.as_of_session) || (summary && summary.as_of_session) || "";
    let localRowsByTicker = null;
    let localIndexRequested = false;
    let lastFocused = null;

    function ensureLocalIndexForSearch() {
      if (!isLocalSurface() || localIndexRequested || !session) return;
      const vc = getValuationCoverage();
      if (!vc || typeof vc.loadLocalIndex !== "function") return;
      localIndexRequested = true;
      vc.loadLocalIndex(session)
        .then((res) => {
          if (res && res.ok === true && res.rowsByTicker) {
            localRowsByTicker = res.rowsByTicker;
            if (!backdrop.hidden) renderResults(input.value);
          }
        })
        .catch(() => {});
    }

    function renderResults(query) {
      const surface = isLocalSurface() ? "LOCAL" : "PUBLIC";
      const matches = searchTickers(tickers, query, { localRowsByTicker, publicationSurface: surface });
      results.innerHTML = renderGlobalSearchResultsHtml(tickers, query, summary, {
        localRowsByTicker,
        publicationSurface: surface,
      });
      if (statusEl) {
        statusEl.textContent = matches.length
          ? `${matches.length.toLocaleString("vi-VN")} kết quả phù hợp.`
          : "Không tìm thấy mã hoặc công ty phù hợp.";
      }
    }

    function openModal() {
      lastFocused = document.activeElement;
      backdrop.hidden = false;
      ensureLocalIndexForSearch();
      renderResults(input.value);
      setTimeout(() => input.focus(), 10);
    }
    function closeModal() {
      backdrop.hidden = true;
      if (lastFocused && typeof lastFocused.focus === "function") {
        lastFocused.focus();
      }
      lastFocused = null;
    }

    function focusRowAt(index) {
      const rows = Array.from(results.querySelectorAll("a.cs-modal-row"));
      if (!rows.length) return;
      if (index < 0) { input.focus(); return; }
      const target = rows[Math.min(index, rows.length - 1)];
      if (target && typeof target.focus === "function") target.focus();
    }

    btn.addEventListener("click", openModal);
    closeBtn.addEventListener("click", closeModal);
    backdrop.addEventListener("click", (ev) => { if (ev.target === backdrop) closeModal(); });
    input.addEventListener("input", () => renderResults(input.value));
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") closeModal();
      if (ev.key === "ArrowDown") {
        ev.preventDefault();
        focusRowAt(0);
      }
      if (ev.key === "Enter") {
        const first = results.querySelector("a.cs-modal-row");
        if (first) window.location.href = first.getAttribute("href");
      }
    });
    results.addEventListener("keydown", (ev) => {
      const rows = Array.from(results.querySelectorAll("a.cs-modal-row"));
      const idx = rows.indexOf(document.activeElement);
      if (ev.key === "ArrowDown" && idx >= 0) {
        ev.preventDefault();
        focusRowAt(idx + 1);
      } else if (ev.key === "ArrowUp" && idx >= 0) {
        ev.preventDefault();
        focusRowAt(idx - 1);
      } else if (ev.key === "Escape") {
        closeModal();
      }
    });
    document.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        if (backdrop.hidden) openModal(); else closeModal();
      } else if (ev.key === "Escape" && !backdrop.hidden) {
        closeModal();
      }
    });
  }

  function bootDashboardPage(summary) {
    if (typeof window !== "undefined") {
      window.__VS_CAPABILITY_SYNC_SUMMARY = summary;
      if (window.VSDashboardOverview && typeof window.VSDashboardOverview.syncHomeSectorsLeadership === "function") {
        window.VSDashboardOverview.syncHomeSectorsLeadership(summary);
      }
    }
    if (typeof document !== "undefined" && typeof CustomEvent === "function") {
      document.dispatchEvent(new CustomEvent("vs:capability-sync-summary", { detail: summary }));
    }

    const sectorHeading = document.getElementById("cs-sector-rot-heading");
    if (sectorHeading) sectorHeading.textContent = sectorHeadingText(summary);

    const pulseHost = document.getElementById("cs-technical-pulse");
    if (pulseHost) pulseHost.innerHTML = renderTechnicalPulseHtml(summary);

    const sectorHost = document.getElementById("cs-sector-rotation");
    if (sectorHost) {
      const bindSectorFilter = (mode) => {
        sectorHost.innerHTML = renderSectorRotationHtml(summary, mode);
        sectorHost.querySelectorAll("[data-cs-sec-filter]").forEach((btn) => {
          btn.addEventListener("click", () => bindSectorFilter(btn.getAttribute("data-cs-sec-filter")));
        });
      };
      bindSectorFilter("all");
    }

    const stratHost = document.getElementById("cs-strategy-cards");
    if (stratHost) stratHost.innerHTML = renderStrategyCardsHtml(summary);

    const regimeHost = document.getElementById("cs-dashboard-macro-regime");
    if (regimeHost) regimeHost.innerHTML = renderMacroRegimeHtml(summary);

    const matrixHost = document.getElementById("cs-capability-matrix");
    if (matrixHost) matrixHost.innerHTML = renderCapabilityMatrixHtml(summary);
  }

  function bootMacroPage(summary) {
    const host = document.getElementById("cs-macro-regime");
    if (host) host.innerHTML = renderMacroRegimeHtml(summary);
  }

  function bootWorkspacePage(summary, indexPayload) {
    const tickersMap = (indexPayload && indexPayload.tickers) || {};
    const techBoard = document.getElementById("cs-technical-workbench");
    const selectedHost = document.getElementById("cs-selected-technical-dossier");

    function renderSelectedForCurrent() {
      if (!selectedHost) return;
      const sel = document.getElementById("ticker-select");
      const tk = (sel && sel.value) || new URLSearchParams(window.location.search).get("ticker") || "";
      if (!tk) return;
      selectedHost.innerHTML = renderTickerTechnicalDossierHtml(tk.toUpperCase(), tickersMap[tk.toUpperCase()], summary, indexPayload);
    }

    const sel = document.getElementById("ticker-select");
    if (sel) sel.addEventListener("change", renderSelectedForCurrent);
    setTimeout(renderSelectedForCurrent, 250);
    setTimeout(renderSelectedForCurrent, 1000);

    if (!techBoard) return;

    const params = new URLSearchParams(window.location.search);
    const rawRsiParam = params.get("rsi") || "";
    const state = {
      query: "",
      strategy: params.get("strategy") || "",
      setup: params.get("setup") || "",
      bos: params.get("bos") || "",
      rsi: PRODUCER_RSI_ZONES.includes(rawRsiParam) ? rawRsiParam : "",
      ma: params.get("ma") || "",
      sort: "mkt_rel_mom",
      limit: 60,
    };

    const strategies = (summary.strategy_summary && summary.strategy_summary.strategies) || [];
    const setups = Object.keys((summary.technical_market_pulse && summary.technical_market_pulse.setup_tag_counts) || {});
    const workbenchProvHtml = renderProvenanceBarHtml(indexPayload && indexPayload.provenance, indexPayload || summary);

    techBoard.innerHTML = `
      <div class="cs-filter-bar">
        <input id="cs-tech-q" class="form-control form-control-sm" placeholder="Lọc theo mã…" value="${esc(state.query)}">
        <select id="cs-tech-strategy" class="form-select form-select-sm" aria-label="Lọc theo chiến lược">
          <option value="">Tất cả chiến lược</option>
          ${strategies.map((s) => `<option value="${esc(s.id)}" ${state.strategy === s.id ? "selected" : ""}>${esc(s.label_vi)}${isFiniteNum(s.eligible_count) ? ` (${s.eligible_count.toLocaleString("vi-VN")})` : ""}</option>`).join("")}
        </select>
        <select id="cs-tech-setup" class="form-select form-select-sm" aria-label="Lọc theo mẫu hình">
          <option value="">Tất cả setup</option>
          ${setups.map((t) => `<option value="${esc(t)}" ${state.setup === t ? "selected" : ""}>${esc(setupLabel(t))}</option>`).join("")}
        </select>
        <select id="cs-tech-bos" class="form-select form-select-sm" aria-label="Lọc cấu trúc BOS/CHoCH">
          <option value="">Cấu trúc: Tất cả</option>
          <option value="BULLISH_BOS" ${state.bos === "BULLISH_BOS" ? "selected" : ""}>BOS Tăng</option>
          <option value="BEARISH_BOS" ${state.bos === "BEARISH_BOS" ? "selected" : ""}>BOS Giảm</option>
          <option value="CHOCH" ${state.bos === "CHOCH" ? "selected" : ""}>Có CHoCH</option>
          <option value="IN_BASE" ${state.bos === "IN_BASE" ? "selected" : ""}>Đang tạo nền (Base)</option>
        </select>
        <select id="cs-tech-rsi" class="form-select form-select-sm" aria-label="Lọc vùng RSI">
          <option value="">RSI(14): Tất cả</option>
          <option value="OVERSOLD" ${state.rsi === "OVERSOLD" ? "selected" : ""}>Quá bán (≤30)</option>
          <option value="NEUTRAL" ${state.rsi === "NEUTRAL" ? "selected" : ""}>Trung tính (30–70)</option>
          <option value="OVERBOUGHT" ${state.rsi === "OVERBOUGHT" ? "selected" : ""}>Quá mua (≥70)</option>
        </select>
        <select id="cs-tech-ma" class="form-select form-select-sm" aria-label="Lọc vị thế MA">
          <option value="">Đường MA: Tất cả</option>
          <option value="ABOVE_MA20" ${state.ma === "ABOVE_MA20" ? "selected" : ""}>Trên MA20</option>
          <option value="ABOVE_MA50" ${state.ma === "ABOVE_MA50" ? "selected" : ""}>Trên MA50</option>
          <option value="ABOVE_MA200" ${state.ma === "ABOVE_MA200" ? "selected" : ""}>Trên MA200</option>
          <option value="BULLISH_STACK" ${state.ma === "BULLISH_STACK" ? "selected" : ""}>Xếp tăng (20&gt;50&gt;100&gt;200)</option>
        </select>
        <select id="cs-tech-sort" class="form-select form-select-sm" aria-label="Sắp xếp">
          <option value="mkt_rel_mom">Sắp theo RS thị trường</option>
          <option value="ret1d">Sắp theo % 1 phiên</option>
          <option value="mom20d">Sắp theo Động lượng 20D</option>
          <option value="rsi14">Sắp theo RSI(14)</option>
          <option value="rel_vol">Sắp theo Khối lượng tương đối</option>
        </select>
        <button type="button" id="cs-tech-reset" class="btn btn-sm btn-outline-light">Đặt lại</button>
        <span id="cs-tech-count" class="badge-soft bs-blue"></span>
      </div>
      <div class="cs-table-wrap">
        <table class="cs-table" id="cs-technical-table">
          <thead><tr>
            <th>Mã</th>
            <th class="is-num" title="${esc(catalogTooltip("close", summary))}">Giá</th>
            <th class="is-num" title="${esc(catalogTooltip("ret1d", summary))}">% 1D</th>
            <th class="is-num" title="${esc(catalogTooltip("mom20d", summary))}">Mom 20D</th>
            <th class="is-num" title="${esc(catalogTooltip("rsi14", summary))}">RSI14</th>
            <th title="${esc(catalogTooltip("ma_order", summary))}">MA20/50/200</th>
            <th title="${esc(catalogTooltip("bos_state", summary))}">Cấu trúc (BOS/CHoCH)</th>
            <th title="${esc(catalogTooltip("breakout_v3", summary))}">Nền &amp; Breakout V3</th>
            <th class="is-num" title="${esc(catalogTooltip("confirm_val", summary))}">Xác nhận / Vô hiệu</th>
            <th class="is-num" title="${esc(catalogTooltip("mkt_rel_mom", summary))}">RS TT</th>
            <th>Chiến lược &amp; Setup</th>
          </tr></thead>
          <tbody id="cs-tech-tbody"></tbody>
        </table>
      </div>
      <div class="mt-2 d-flex justify-content-center"><button type="button" id="cs-tech-more" class="btn btn-sm btn-outline-light" hidden>Xem thêm</button></div>
      ${workbenchProvHtml}
    `;

    const tbody = document.getElementById("cs-tech-tbody");
    const countEl = document.getElementById("cs-tech-count");
    const moreBtn = document.getElementById("cs-tech-more");

    function loadedLocalRowsMap() {
      if (!isLocalSurface()) return null;
      const vc = getValuationCoverage();
      const session = (indexPayload && indexPayload.as_of_session) || (summary && summary.as_of_session) || "";
      if (!vc || typeof vc.localRowFor !== "function" || !session) return null;
      const map = {};
      let found = false;
      for (const tk of Object.keys(tickersMap)) {
        const row = vc.localRowFor(tk, session);
        if (row && typeof row === "object") {
          map[tk] = row;
          found = true;
        }
      }
      return found ? map : null;
    }

    function renderTable() {
      const localRows = loadedLocalRowsMap();
      const rows = filterTechnicalTickers(tickersMap, state, localRows);
      countEl.textContent = `${rows.length.toLocaleString("vi-VN")} mã`;
      const slice = rows.slice(0, state.limit);
      moreBtn.hidden = rows.length <= state.limit;

      const local = isLocalSurface();
      tbody.innerHTML = slice.map((r) => {
        const retCls = local && isFiniteNum(r.ret1d) ? (r.ret1d > 0 ? "val-pos" : r.ret1d < 0 ? "val-neg" : "") : "";
        const momCls = local && isFiniteNum(r.mom20d) ? (r.mom20d > 0 ? "val-pos" : r.mom20d < 0 ? "val-neg" : "") : "";
        const maDots = [
          r.above_ma20 === true ? '<span class="val-pos">20▲</span>' : r.above_ma20 === false ? '<span class="val-neg">20▼</span>' : "—",
          r.above_ma50 === true ? '<span class="val-pos">50▲</span>' : r.above_ma50 === false ? '<span class="val-neg">50▼</span>' : "—",
          r.above_ma200 === true ? '<span class="val-pos">200▲</span>' : r.above_ma200 === false ? '<span class="val-neg">200▼</span>' : "—",
        ].join(" ");
        const bos = BOS_LABELS_VI[r.bos_state];
        const choch = r.choch_state && r.choch_state !== "NO_CHOCH" ? CHOCH_LABELS_VI[r.choch_state] : null;
        const bo = BREAKOUT_V3_VI[r.breakout_v3];
        const rsiZoneMeta = r.rsi_zone && RSI_ZONE_VI[r.rsi_zone] ? RSI_ZONE_VI[r.rsi_zone] : null;
        const tags = (r.strategies || []).slice(0, 2).map((s) => badge(strategyLabel(s, summary), "bs-green"))
          .concat((r.setups || []).slice(0, 2).map((t) => badge(setupLabel(t), "bs-blue")))
          .join(" ");
        const closeCell = local ? fmtNum(r.close, 2) : (isFiniteNum(r.close) || r.value_redacted_for_public ? '<span class="cockpit-note" data-public-status-only="true">Có giá</span>' : "—");
        const retCell = local ? fmtPct(r.ret1d, 2) : (isFiniteNum(r.ret1d) || r.value_redacted_for_public ? '<span class="cockpit-note">Trạng thái</span>' : "—");
        const momCell = local ? fmtPct(r.mom20d, 2) : (isFiniteNum(r.mom20d) || r.value_redacted_for_public ? '<span class="cockpit-note">Trạng thái</span>' : "—");
        const rsiCell = local ? fmtNum(r.rsi14, 1) : (rsiZoneMeta ? badge(rsiZoneMeta.label, rsiZoneMeta.cls) : "—");
        const threshCell = local
          ? `<span class="val-pos">${fmtNum(r.confirm_val, 2)}</span> / <span class="val-neg">${fmtNum(r.inval_val, 2)}</span>`
          : ((isFiniteNum(r.confirm_val) || isFiniteNum(r.inval_val) || r.value_redacted_for_public) ? '<span class="cockpit-note" data-public-status-only="true">Chỉ hiện trạng thái</span>' : "—");
        const rsCell = local ? (r.mkt_rel_mom != null ? fmtSharePct(r.mkt_rel_mom) : "—") : (r.mkt_rel_mom != null || r.value_redacted_for_public ? '<span class="cockpit-note">Trạng thái</span>' : "—");
        return `<tr class="is-clickable" data-cs-ticker="${esc(r.ticker)}">
          <td><strong>${esc(r.ticker)}</strong></td>
          <td class="is-num">${closeCell}</td>
          <td class="is-num ${retCls}">${retCell}</td>
          <td class="is-num ${momCls}">${momCell}</td>
          <td class="is-num">${rsiCell}</td>
          <td>${maDots}</td>
          <td>${bos ? badge(bos.label, bos.cls) : "—"} ${choch ? badge(choch.label, choch.cls) : ""}</td>
          <td>${bo ? badge(bo.label, bo.cls) : esc(BASE_STATUS_VI[r.base_status] || "—")}</td>
          <td class="is-num">${threshCell}</td>
          <td class="is-num">${rsCell}</td>
          <td>${tags || "—"}</td>
        </tr>`;
      }).join("") || '<tr><td colspan="11" class="cockpit-note">Không có mã nào khớp bộ lọc kỹ thuật.</td></tr>';

      tbody.querySelectorAll("tr[data-cs-ticker]").forEach((tr) => {
        tr.addEventListener("click", () => {
          const tk = tr.getAttribute("data-cs-ticker");
          if (sel) {
            sel.value = tk;
            sel.dispatchEvent(new Event("change", { bubbles: true }));
          }
          if (selectedHost) {
            selectedHost.innerHTML = renderTickerTechnicalDossierHtml(tk, tickersMap[tk], summary, indexPayload);
            selectedHost.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        });
      });
    }

    const bind = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener(el.tagName === "INPUT" ? "input" : "change", () => {
        state[key] = el.value;
        state.limit = 60;
        renderTable();
      });
    };
    bind("cs-tech-q", "query");
    bind("cs-tech-strategy", "strategy");
    bind("cs-tech-setup", "setup");
    bind("cs-tech-bos", "bos");
    bind("cs-tech-rsi", "rsi");
    bind("cs-tech-ma", "ma");
    bind("cs-tech-sort", "sort");

    const resetBtn = document.getElementById("cs-tech-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.query = state.strategy = state.setup = state.bos = state.rsi = state.ma = "";
        state.sort = "mkt_rel_mom";
        state.limit = 60;
        ["cs-tech-q", "cs-tech-strategy", "cs-tech-setup", "cs-tech-bos", "cs-tech-rsi", "cs-tech-ma"].forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.value = "";
        });
        const sortEl = document.getElementById("cs-tech-sort");
        if (sortEl) sortEl.value = "mkt_rel_mom";
        renderTable();
      });
    }
    moreBtn.addEventListener("click", () => {
      state.limit += 80;
      renderTable();
    });

    renderTable();
  }

  function mountDeferredGlobalSearch(summary, ensureIndexReady, mismatchNotice) {
    if (typeof document === "undefined") return;
    const topbar = document.querySelector(".vs-topbar");
    const spacer = topbar && topbar.querySelector(".vs-topbar-spacer");
    if (!topbar || !spacer || document.getElementById("cs-global-search-btn")) return;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "cs-global-search-btn";
    btn.className = "cs-search-trigger";
    btn.setAttribute("aria-label", "Tìm nhanh mã cổ phiếu");
    btn.innerHTML = '<span>Tìm mã…</span><span class="cs-search-kbd">Ctrl+K</span>';
    spacer.insertAdjacentElement("afterend", btn);

    let upgraded = false;
    let loading = false;
    let fallbackBackdrop = null;

    function showNotice() {
      if (!fallbackBackdrop) {
        fallbackBackdrop = document.createElement("div");
        fallbackBackdrop.id = "cs-search-modal";
        fallbackBackdrop.className = "cs-modal-backdrop";
        fallbackBackdrop.innerHTML = `<div class="cs-modal" role="dialog" aria-modal="true" aria-label="Tìm nhanh mã cổ phiếu"><div class="cs-modal-head"><span class="cockpit-note">Tìm nhanh</span><button type="button" id="cs-search-close-fallback" class="btn btn-sm btn-outline-light">Đóng</button></div><div class="cs-modal-results p-3">${mismatchNotice}</div></div>`;
        document.body.appendChild(fallbackBackdrop);
        const closeBtn = document.getElementById("cs-search-close-fallback");
        if (closeBtn) closeBtn.addEventListener("click", () => { fallbackBackdrop.hidden = true; });
        fallbackBackdrop.addEventListener("click", (ev) => { if (ev.target === fallbackBackdrop) fallbackBackdrop.hidden = true; });
      }
      fallbackBackdrop.hidden = false;
    }

    function activateAndOpen() {
      if (upgraded || loading) return;
      loading = true;
      ensureIndexReady().then((indexPayload) => {
        loading = false;
        const buildInfo = typeof window !== "undefined" ? window.BUILD_INFO : null;
        if (!canMountGlobalSearch(summary, indexPayload, buildInfo)) {
          showNotice();
          return;
        }
        upgraded = true;
        if (fallbackBackdrop && typeof fallbackBackdrop.remove === "function") {
          fallbackBackdrop.remove();
          fallbackBackdrop = null;
        }
        // Replace placeholder button so mountGlobalSearch binds cleanly without duplicate listeners.
        if (typeof btn.remove === "function") btn.remove();
        document.removeEventListener("keydown", onShortcut);
        mountGlobalSearch(indexPayload, summary);
        const realBtn = document.getElementById("cs-global-search-btn");
        if (realBtn && typeof realBtn.click === "function") realBtn.click();
      });
    }

    function onShortcut(ev) {
      if ((ev.ctrlKey || ev.metaKey) && ev.key && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        activateAndOpen();
      } else if (ev.key === "Escape" && fallbackBackdrop && !fallbackBackdrop.hidden) {
        fallbackBackdrop.hidden = true;
      }
    }

    btn.addEventListener("click", activateAndOpen);
    document.addEventListener("keydown", onShortcut);
  }

  function boot() {
    if (typeof document === "undefined" || typeof fetch !== "function") return;
    const page = document.body ? document.body.getAttribute("data-page") : "";
    const buildInfo = typeof window !== "undefined" ? window.BUILD_INFO : null;
    const notice = '<p class="cockpit-note">Dữ liệu đồng bộ năng lực chưa khớp phiên hiện hành hoặc thiếu thông tin phiên phát hành; tạm ẩn để đảm bảo tính trung thực phiên.</p>';

    if (page === "investment-workspace") {
      const rawView = (() => {
        try { return new URLSearchParams(window.location.search).get("view") || ""; }
        catch (_) { return ""; }
      })();
      const effectiveView = rawView === "analysis" ? "explore" : (rawView || "opportunities");
      const local = resolvePublicationSurface(buildInfo) === "LOCAL";
      const needsIndexNow = effectiveView === "technical" || (effectiveView === "opportunities" && local);
      if (!needsIndexNow) {
        let workspaceIndexBooted = false;
        const bootWithIndex = (summary, indexPayload) => {
          if (workspaceIndexBooted) return;
          const indexOk = Boolean(indexPayload && isSessionCoherent(indexPayload, buildInfo));
          if (!indexOk || indexPayload.as_of_session !== summary.as_of_session) {
            ["cs-technical-workbench", "cs-selected-technical-dossier"].forEach((id) => {
              const el = document.getElementById(id);
              if (el) el.innerHTML = notice;
            });
            return;
          }
          workspaceIndexBooted = true;
          if (local) {
            document.dispatchEvent(new CustomEvent("vs:technical-index", { detail: indexPayload }));
          }
          bootWorkspacePage(summary, indexPayload);
        };

        loadSummary().then((summary) => {
          const summaryOk = Boolean(summary && isSessionCoherent(summary, buildInfo));
          if (!summaryOk) {
            MISMATCH_CONTAINER_IDS.forEach((id) => {
              const el = document.getElementById(id);
              if (el) el.innerHTML = notice;
            });
            return;
          }
          const ensureIndex = () => loadIndex();
          mountDeferredGlobalSearch(summary, ensureIndex, notice);
          const triggerIfVisible = () => {
            if (workspaceIndexBooted) return;
            const techPanel = document.getElementById("ws-view-technical");
            const oppPanel = local ? document.getElementById("ws-view-opportunities") : null;
            if ((techPanel && !techPanel.hidden) || (oppPanel && !oppPanel.hidden)) {
              ensureIndex().then((indexPayload) => bootWithIndex(summary, indexPayload));
            }
          };
          const watchedIds = local ? ["ws-view-technical", "ws-view-opportunities"] : ["ws-view-technical"];
          watchedIds.forEach((panelId) => {
            const panel = document.getElementById(panelId);
            if (!panel) return;
            if (typeof MutationObserver === "function") {
              const obs = new MutationObserver(() => {
                triggerIfVisible();
                if (workspaceIndexBooted) obs.disconnect();
              });
              obs.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
            }
          });
          const tabIds = local ? ["ws-tab-technical", "ws-tab-opportunities"] : ["ws-tab-technical"];
          tabIds.forEach((tabId) => {
            const tab = document.getElementById(tabId);
            if (tab && typeof tab.addEventListener === "function") {
              tab.addEventListener("click", () => setTimeout(triggerIfVisible, 0));
            }
          });
          triggerIfVisible();
        });
        return;
      }
    }

    Promise.all([loadSummary(), loadIndex()]).then(([summary, indexPayload]) => {
      const summaryOk = Boolean(summary && isSessionCoherent(summary, buildInfo));
      const indexOk = Boolean(indexPayload && isSessionCoherent(indexPayload, buildInfo));

      if (!summaryOk) {
        MISMATCH_CONTAINER_IDS.forEach((id) => {
          const el = document.getElementById(id);
          if (el) el.innerHTML = notice;
        });
        return;
      }

      if (canMountGlobalSearch(summary, indexPayload, buildInfo)) {
        mountGlobalSearch(indexPayload, summary);
      }

      if (page === "dashboard") bootDashboardPage(summary);
      if (page === "macro") bootMacroPage(summary);
      if (page === "investment-workspace") {
        if (!indexOk || indexPayload.as_of_session !== summary.as_of_session) {
          ["cs-technical-workbench", "cs-selected-technical-dossier"].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = notice;
          });
          return;
        }
        if (resolvePublicationSurface(buildInfo) === "LOCAL") {
          document.dispatchEvent(new CustomEvent("vs:technical-index", { detail: indexPayload }));
        }
        bootWorkspacePage(summary, indexPayload);
      }
    });
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }

  return {
    SUMMARY_URL,
    INDEX_URL,
    MISMATCH_CONTAINER_IDS,
    PRODUCER_RSI_ZONES,
    ENTITY_CLASS_VI,
    PUBLIC_STATUS_ONLY_NOTE,
    resolvePublicationSurface,
    isSessionCoherent,
    canMountGlobalSearch,
    mountGlobalSearch,
    GLOBAL_SEARCH_QUERY_LIMIT,
    GLOBAL_SEARCH_DEFAULT_LIMIT,
    GLOBAL_SEARCH_EMPTY_HTML,
    searchTickers,
    renderGlobalSearchRowHtml,
    renderGlobalSearchResultsHtml,
    partitionSectorGroups,
    setupLabel,
    sectorHeadingText,
    renderProvenanceBarHtml,
    filterTechnicalTickers,
    renderTechnicalPulseHtml,
    renderSectorRotationHtml,
    renderStrategyCardsHtml,
    renderMacroRegimeHtml,
    renderCapabilityMatrixHtml,
    renderTickerTechnicalDossierHtml,
    fmtNum,
    fmtCount,
    fmtPairCount,
    fmtPct,
    fmtSharePct,
  };
});
