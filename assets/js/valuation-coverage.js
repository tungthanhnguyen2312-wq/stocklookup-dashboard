/*
 * Valuation & Coverage view ("Định giá & độ phủ") for Stock Lookup Dashboard.
 *
 * Owner rules enforced here:
 *  - Show only what the Producer actually produces; never invent or compute a valuation metric.
 *  - Every rendered value shows session date, reporting period/basis, method, source/authority, and usability.
 *  - Explicitly distinguish OFFICIAL, RESEARCH (provider/research tier), PROXY, MISSING (with reason), and NOT_APPLICABLE.
 *  - Missing/blocked/N/A is NEVER rendered as 0.
 *  - Research-tier values always carry a visible "Nghiên cứu — không phải số liệu chính thức" badge.
 *  - Unknown Producer codes map to the explicit fallback label ("chưa có nhãn tiếng Việt"); raw codes never leak in visible text.
 *  - Market-wide coverage counts ONLY Producer statuses against the Producer-stated denominator.
 *  - Market close universe_turnover_proxy renders separately with NON_AUTHORITATIVE_RESEARCH_PROXY authority label
 *    ("Proxy nghiên cứu — không phải thanh khoản chính thức") and never occupies the official liquidity slot.
 */
(function (root, factory) {
  const api = factory(
    root && root.VSValueFormat,
    root && root.VSSessionCoherence
  );
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.VSValuationCoverage = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (browserValueFormat, browserSessionCoherence) {
  "use strict";

  let valueFormatApi = browserValueFormat || null;
  if (!valueFormatApi && typeof require === "function") {
    try { valueFormatApi = require("./value-format.js"); } catch (_) { valueFormatApi = null; }
  }
  let sessionCoherenceApi = browserSessionCoherence || null;
  if (!sessionCoherenceApi && typeof require === "function") {
    try { sessionCoherenceApi = require("./session-coherence.js"); } catch (_) { sessionCoherenceApi = null; }
  }

  const SUMMARY_URL = "data/valuation_coverage_summary.json";
  const SUMMARY_CONTRACT = "dashboard_valuation_coverage_summary/v1";
  const RESEARCH_BADGE_TEXT = "Nghiên cứu — không phải số liệu chính thức";
  const TURNOVER_PROXY_AUTHORITY_LABEL = "Proxy nghiên cứu — không phải thanh khoản chính thức";
  const UNKNOWN_CODE_FALLBACK = "Điều kiện dữ liệu chưa có nhãn tiếng Việt";
  const MISSING_VALUE_TEXT = "Chưa có dữ liệu";
  const NA_VALUE_TEXT = "Không áp dụng";
  const RESEARCH_ELIGIBLE_NO_VALUE_TEXT = "Đủ điều kiện nghiên cứu (chưa có số)";
  const WITHHELD_BY_DISTRIBUTION_TEXT = "giữ lại theo quyền phân phối";
  const DATA_RIGHTS_HIDDEN_TEXT = "Ẩn theo quyền dữ liệu";
  const WITHHELD_BY_POLICY_TEXT = "Giữ lại theo chính sách nguồn dữ liệu";
  const LOCAL_INDEX_URL = "data/local_valuation_index.json";
  const LOCAL_INDEX_CONTRACT = "private_local_valuation_index/v1";
  const LOCAL_LAYER_TITLE = "Chỉ số định giá LOCAL (bản nghiên cứu riêng)";
  const LOCAL_SCREEN_ELIGIBLE_TEXT = "Đủ điều kiện sàng lọc";
  const LOCAL_RESEARCH_ONLY_TEXT = "Chỉ để tham khảo";
  const PUBLIC_STATUS_ONLY_NOTE =
    (sessionCoherenceApi && sessionCoherenceApi.PUBLIC_STATUS_ONLY_NOTE) ||
    "Số liệu chi tiết chỉ hiển thị trong bản nghiên cứu riêng (giới hạn quyền dữ liệu nguồn)";

  function resolvePublicationSurface(explicitOrBuildInfo) {
    if (sessionCoherenceApi && typeof sessionCoherenceApi.resolvePublicationSurface === "function") {
      return sessionCoherenceApi.resolvePublicationSurface(explicitOrBuildInfo);
    }
    let raw = null;
    if (typeof explicitOrBuildInfo === "string") {
      raw = explicitOrBuildInfo;
    } else if (explicitOrBuildInfo && typeof explicitOrBuildInfo === "object") {
      raw =
        explicitOrBuildInfo.publicationSurface ||
        explicitOrBuildInfo.publication_surface ||
        explicitOrBuildInfo.surface ||
        (explicitOrBuildInfo.buildInfo &&
          (explicitOrBuildInfo.buildInfo.publication_surface || explicitOrBuildInfo.buildInfo.publicationSurface)) ||
        null;
    }
    if (!raw) {
      try {
        const g = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null);
        const info = g && (g.BUILD_INFO || g.STOCK_LOOKUP_BUILD_INFO);
        if (info && typeof info === "object") {
          raw = info.publication_surface || info.publicationSurface || null;
        }
      } catch (_) {
        raw = null;
      }
    }
    return String(raw || "").trim().toUpperCase() === "LOCAL" ? "LOCAL" : "PUBLIC";
  }

  const CORE_METHOD_ORDER = [
    "market_cap",
    "P/E",
    "P/E_TTM",
    "P/E_REPORTED_PERIOD",
    "P/E_TOTAL_INCLUDING_NCI",
    "P/B",
    "P/B_OFFICIAL_RESEARCH",
    "P/B_CURRENT_RESEARCH",
    "P/S",
    "P/S_TTM",
    "P/S_REPORTED_PERIOD",
    "EV/EBITDA",
    "EV/EBITDA_CALC_READY",
    "EV/Sales",
    "EPS",
    "EPS_TTM",
    "EPS_BASIC",
    "EPS_DILUTED",
    "BVPS",
    "earnings_yield",
    "EARNINGS_YIELD",
    "E/P",
    "E/P_TTM",
    "EV/EBIT",
    "P/FCF",
    "P/OCF",
    "dividend_yield",
    "DIVIDEND_YIELD",
  ];

  const METHOD_LABELS_VI = {
    market_cap: "Vốn hóa thị trường",
    "P/E": "P/E (hiện hành)",
    "P/E_TTM": "P/E 4 quý gần nhất (TTM)",
    "P/E_REPORTED_PERIOD": "P/E theo kỳ báo cáo",
    "P/E_TOTAL_INCLUDING_NCI": "P/E tổng lợi nhuận sau thuế (gồm cổ đông không kiểm soát)",
    "P/B": "P/B (hiện hành)",
    "P/B_CURRENT_RESEARCH": "P/B nghiên cứu hiện tại",
    "P/B_OFFICIAL_RESEARCH": "P/B nghiên cứu từ báo cáo tài chính công bố",
    "P/S": "P/S (hiện hành)",
    "P/S_TTM": "P/S 4 quý gần nhất (TTM)",
    "P/S_REPORTED_PERIOD": "P/S theo kỳ báo cáo",
    "EV/Sales": "EV/Doanh thu (EV/Sales)",
    "EV/EBITDA": "EV/EBITDA",
    "EV/EBITDA_CALC_READY": "EV/EBITDA (tính theo kỳ báo cáo)",
    "EV/EBIT": "EV/EBIT",
    "P/FCF": "P/FCF",
    "P/OCF": "P/OCF",
    EPS: "Lợi nhuận trên mỗi cổ phiếu (EPS)",
    eps: "Lợi nhuận trên mỗi cổ phiếu (EPS)",
    EPS_TTM: "EPS 4 quý gần nhất (TTM)",
    eps_ttm: "EPS 4 quý gần nhất (TTM)",
    EPS_BASIC: "EPS cơ bản",
    eps_basic: "EPS cơ bản",
    EPS_DILUTED: "EPS pha loãng",
    eps_diluted: "EPS pha loãng",
    BVPS: "Giá trị sổ sách mỗi cổ phiếu (BVPS)",
    bvps: "Giá trị sổ sách mỗi cổ phiếu (BVPS)",
    earnings_yield: "Tỷ suất lợi nhuận trên giá (E/P)",
    EARNINGS_YIELD: "Tỷ suất lợi nhuận trên giá (E/P)",
    "E/P": "Tỷ suất lợi nhuận trên giá (E/P)",
    "E/P_TTM": "Tỷ suất lợi nhuận 4 quý trên giá (E/P TTM)",
    dividend_yield: "Tỷ suất cổ tức",
    DIVIDEND_YIELD: "Tỷ suất cổ tức",
    EPS_TTM_PROXY_CURRENT_SHARES: "EPS 4 quý (TTM) trên số cổ phiếu hiện tại",
    EPS_TTM_WEIGHTED_AVG: "EPS 4 quý (TTM) theo bình quân gia quyền",
    earnings_yield_TTM: "Tỷ suất lợi nhuận 4 quý trên giá (E/P TTM)",
    EBITDA: "EBITDA",
    EV: "Giá trị doanh nghiệp (EV)",
    ROA: "ROA (lợi nhuận / tổng tài sản)",
    ROA_TTM: "ROA 4 quý gần nhất (TTM)",
    ROE: "ROE (lợi nhuận / vốn chủ sở hữu)",
    ROE_TTM: "ROE 4 quý gần nhất (TTM)",
  };

  const AUTHORITY_CLASS_META = {
    OFFICIAL: {
      code: "OFFICIAL",
      label: "Chính thức",
      badgeClass: "vc-badge-official",
      shortLabel: "Chính thức",
    },
    RESEARCH: {
      code: "RESEARCH",
      label: "Nghiên cứu",
      badgeClass: "vc-badge-research",
      shortLabel: "Nghiên cứu",
    },
    PROXY: {
      code: "PROXY",
      label: "Ước tính tham khảo (Proxy)",
      badgeClass: "vc-badge-proxy",
      shortLabel: "Ước tính tham khảo (Proxy)",
    },
    RESEARCH_ELIGIBLE_NO_VALUE: {
      code: "RESEARCH_ELIGIBLE_NO_VALUE",
      label: RESEARCH_ELIGIBLE_NO_VALUE_TEXT,
      badgeClass: "vc-badge-research",
      shortLabel: RESEARCH_ELIGIBLE_NO_VALUE_TEXT,
    },
    WITHHELD_BY_POLICY: {
      code: "WITHHELD_BY_POLICY",
      label: WITHHELD_BY_POLICY_TEXT,
      badgeClass: "vc-badge-na",
      shortLabel: WITHHELD_BY_POLICY_TEXT,
    },
    MISSING: {
      code: "MISSING",
      label: "Thiếu dữ liệu",
      badgeClass: "vc-badge-missing",
      shortLabel: "Thiếu dữ liệu",
    },
    NOT_APPLICABLE: {
      code: "NOT_APPLICABLE",
      label: "Không áp dụng",
      badgeClass: "vc-badge-na",
      shortLabel: "Không áp dụng",
    },
  };

  const STATUS_LABELS_VI = {
    APPLICABLE: "Áp dụng",
    NOT_APPLICABLE: "Không áp dụng",
    OFFICIAL: "Chính thức",
    OFFICIAL_QUALIFIED: "Chính thức đạt chuẩn",
    OFFICIAL_AUDITED: "Chính thức đã kiểm toán",
    OFFICIAL_REVIEWED: "Chính thức đã soát xét",
    EXACT_OR_QUALIFIED: "Đạt chuẩn chính thức",
    AVAILABLE: "Có dữ liệu",
    AVAILABLE_QUALIFIED: "Đủ điều kiện nghiên cứu",
    AVAILABLE_REFERENCE_ONLY: "Chỉ dùng tham khảo",
    VALUATION_READY: "Đủ điều kiện định giá nghiên cứu",
    RESEARCH_USABLE: "Dùng được cho nghiên cứu",
    READY_RESEARCH_PROXY: "Ước tính nghiên cứu tham khảo",
    OFFLINE_RESEARCH_ONLY: "Nghiên cứu ngoại tuyến",
    PROVIDER_RESEARCH: "Nghiên cứu từ nhà cung cấp dữ liệu",
    CURRENT_RESEARCH_ONLY: "Chỉ phục vụ nghiên cứu hiện tại",
    DUAL_READER_REVIEWED_TRANSCRIPTION: "Bản chép số liệu đã đối chiếu hai người đọc",
    INPUT_BLOCKED: "Bị chặn do thiếu đầu vào",
    BLOCKED: "Bị chặn",
    VALUATION_BLOCKED: "Bị chặn định giá",
    UNAVAILABLE: "Chưa có dữ liệu",
    NOT_AVAILABLE: "Chưa có dữ liệu",
    MISSING: "Thiếu dữ liệu",
    INSUFFICIENT_DATA: "Không đủ dữ liệu",
    PE_NOT_MEANINGFUL: "P/E không có ý nghĩa (lợi nhuận không dương)",
    PB_NOT_MEANINGFUL: "P/B không có ý nghĩa (vốn chủ sở hữu không dương)",
    PS_NOT_MEANINGFUL: "P/S không có ý nghĩa (doanh thu không dương)",
    EV_EBITDA_NOT_MEANINGFUL: "EV/EBITDA không có ý nghĩa (EBITDA không dương)",
    PARTIAL: "Có một phần dữ liệu",
  };

  const TIER_LABELS_VI = {
    WITHHELD_BY_POLICY: "Giữ lại theo chính sách nguồn dữ liệu",
    OFFICIAL: "Số liệu chính thức",
    OFFICIAL_QUALIFIED: "Số liệu chính thức đạt chuẩn",
    OFFICIAL_AUDITED: "Báo cáo chính thức đã kiểm toán",
    OFFICIAL_REVIEWED: "Báo cáo chính thức đã soát xét",
    OFFICIAL_FILING: "Báo cáo công bố chính thức",
    OFFICIAL_EXCHANGE: "Nguồn chính thức từ sở giao dịch",
    OFFICIAL_SHARE_COUNT: "Số cổ phiếu lưu hành chính thức",
    RESEARCH: "Bậc nghiên cứu",
    RESEARCH_USABLE: "Bậc nghiên cứu (không phải chính thức)",
    RESEARCH_ONLY: "Chỉ phục vụ nghiên cứu",
    CURRENT_RESEARCH_ONLY: "Chỉ phục vụ nghiên cứu hiện tại",
    OFFLINE_RESEARCH_ONLY: "Nghiên cứu ngoại tuyến",
    PROVIDER_RESEARCH: "Nghiên cứu từ nhà cung cấp dữ liệu",
    PROVIDER_RESEARCH_TIER: "Nghiên cứu từ nhà cung cấp dữ liệu",
    REVIEWED_ORIGINAL_FILING: "Đọc từ báo cáo gốc, đã đối chiếu",
    DUAL_READER_REVIEWED_TRANSCRIPTION: "Bản chép số liệu đã đối chiếu hai người đọc",
    SCOPED_RESEARCH: "Nghiên cứu theo phạm vi giới hạn",
    AVAILABLE_REFERENCE_ONLY: "Tham khảo đối chiếu",
    NOT_AUTHORITATIVE: "Không mang thẩm quyền chính thức",
    NON_AUTHORITATIVE_RESEARCH_PROXY: TURNOVER_PROXY_AUTHORITY_LABEL,
    CURRENT_SHARE_RESEARCH_PROXY: "Cơ sở cổ phiếu tham khảo phục vụ nghiên cứu",
    PROVIDER_VALUATION_PROXY: "Cơ sở cổ phiếu tham khảo từ nhà cung cấp dữ liệu",
    RESEARCH_PROXY: "Ước tính tham khảo phục vụ nghiên cứu",
    DERIVED_PROXY: "Ước tính tham khảo suy dẫn",
    PROXY: "Ước tính tham khảo (Proxy)",
    MISSING: "Thiếu dữ liệu",
    NOT_APPLICABLE: "Không áp dụng",
  };

  const PERIOD_LABELS_VI = {
    EXISTING_CURRENT_VALUATION_METHOD: "Kỳ báo cáo gần nhất theo phương pháp hiện hành",
    POINT_IN_TIME_BALANCE_SHEET: "Bảng cân đối kế toán tại thời điểm báo cáo",
    BALANCE_SHEET_INSTANT: "Thời điểm chốt bảng cân đối kế toán",
    SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED: "Một kỳ báo cáo đơn lẻ (không quy năm)",
    TTM_SUM: "Tổng 4 quý gần nhất (TTM)",
    TRAILING_12M: "12 tháng gần nhất (TTM)",
    ANNUAL: "Cả năm tài chính",
    ANNUALIZED: "Quy năm",
    FY: "Năm tài chính",
    QUARTERLY: "Theo quý",
    SEMI_ANNUAL: "Bán niên",
    YTD: "Lũy kế từ đầu năm",
  };

  const SCOPE_AND_DEFINITION_LABELS_VI = {
    consolidated: "Hợp nhất",
    CONSOLIDATED: "Hợp nhất",
    separate: "Báo cáo riêng (công ty mẹ)",
    SEPARATE: "Báo cáo riêng (công ty mẹ)",
    parent: "Công ty mẹ",
    PARENT: "Công ty mẹ",
    unknown: "Chưa xác định báo cáo hợp nhất hay riêng",
    UNKNOWN: "Chưa xác định báo cáo hợp nhất hay riêng",
    shareholders_equity: "Vốn chủ sở hữu",
    net_income: "Lợi nhuận sau thuế",
    revenue: "Doanh thu thuần",
    ebitda: "EBITDA",
    ebit: "EBIT",
    parent_net_income: "Lợi nhuận sau thuế cổ đông công ty mẹ",
    TOTAL_OWNERS_EQUITY_AS_REPORTED_INCLUDES_NCI_WHERE_PRESENT: "Tổng vốn chủ sở hữu theo báo cáo (gồm lợi ích cổ đông không kiểm soát nếu có)",
    REPORTED_TOTAL_NET_INCOME_NOT_PARENT_ATTRIBUTABLE: "Tổng lợi nhuận sau thuế theo báo cáo (chưa tách cổ đông công ty mẹ)",
    PARENT_ATTRIBUTABLE_NET_INCOME: "Lợi nhuận sau thuế của cổ đông công ty mẹ",
    ELIGIBLE_SAME_SESSION_DESCRIPTIVE_UNIVERSE: "Rổ mã cùng phiên có dữ liệu khối lượng và nền 20 phiên (không phải toàn sàn)",
    AGGREGATED_UNIVERSE_TURNOVER_PROXY: "Tổng hợp tỷ số khối lượng hiện tại so với nền 20 phiên của rổ mã cùng phiên",
  };

  const REASON_LABELS_VI = {
    NO_VALUATION_METHOD_RECORDS: "Nguồn phát hành chưa có bản ghi phương pháp định giá cho phiên này",
    PRODUCER_DENOMINATOR_UNAVAILABLE: "Nguồn phát hành chưa cung cấp mẫu số toàn thị trường",
    WORKSPACE_DETAIL_SCHEMA_INCOMPATIBLE: "Dữ liệu chi tiết mã không đọc được do lệch cấu trúc với nguồn phát hành — cần kiểm tra bản dựng",
    SECTOR_ENTITY_METHOD_NOT_SUPPORTED: "Phương pháp không áp dụng cho loại hình doanh nghiệp hoặc ngành này",
    PARENT_PROFIT_NOT_QUALIFIED: "Lợi nhuận sau thuế cổ đông công ty mẹ chưa đủ điều kiện định giá",
    EXACT_EBITDA_COMPARABILITY_NOT_RETAINED: "Chưa giữ lại đủ dữ liệu EBITDA tương đương để tính chính xác",
    ebitda_not_ready: "Chỉ tiêu EBITDA chưa đủ điều kiện tính toán",
    "unusable_term:cash_and_cash_equivalents": "Khoản mục tiền và tương đương tiền chưa đủ điều kiện sử dụng",
    "unusable_term:total_interest_bearing_debt": "Khoản mục tổng nợ vay chịu lãi chưa đủ điều kiện sử dụng",
    "unusable_term:ebitda": "Khoản mục EBITDA chưa đủ điều kiện sử dụng",
    "unusable_term:net_income": "Khoản mục lợi nhuận sau thuế chưa đủ điều kiện sử dụng",
    "unusable_term:shareholders_equity": "Khoản mục vốn chủ sở hữu chưa đủ điều kiện sử dụng",
    "unusable_term:revenue": "Khoản mục doanh thu thuần chưa đủ điều kiện sử dụng",
    "unusable_term:depreciation_and_amortization": "Khoản mục khấu hao chưa đủ điều kiện sử dụng",
    TTM_INPUT_UNAVAILABLE: "Thiếu chuỗi 4 quý liên tiếp (TTM) đủ điều kiện",
    CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION: "Chưa chứng minh được độ phủ số cổ phiếu phổ thông lưu hành đến phiên giá hiện tại",
    STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS: "Dừng an toàn do số cổ phiếu cũ, có sự kiện quyền hoặc chưa xác minh được độ mới",
    missing_explicit_official_ex_date_on_share_relevant_event: "Thiếu ngày giao dịch không hưởng quyền chính thức cho sự kiện ảnh hưởng số cổ phiếu",
    MARKET_CAP_RESEARCH_INPUT_UNAVAILABLE: "Thiếu đầu vào vốn hóa nghiên cứu đủ điều kiện",
    FINANCIAL_VALUE_SCALE_NOT_CANONICAL_FOR_CURRENT_VALUATION: "Thang đo số liệu tài chính chưa chuẩn hóa cho định giá hiện hành",
    SHARE_BASIS_UNAVAILABLE: "Thiếu cơ sở số cổ phiếu lưu hành đủ điều kiện",
    MISSING_DEBT_OR_CASH_INPUTS: "Thiếu dữ liệu nợ vay hoặc tiền mặt đủ điều kiện",
    NEGATIVE_OR_NON_POSITIVE_EARNINGS: "Lợi nhuận âm hoặc bằng 0 nên bội số không có ý nghĩa",
    NEGATIVE_OR_NON_POSITIVE_EQUITY: "Vốn chủ sở hữu âm hoặc bằng 0 nên bội số không có ý nghĩa",
    PRICE_INPUT_UNAVAILABLE: "Thiếu giá đóng cửa đúng phiên",
    EPS_INPUT_UNAVAILABLE: "Thiếu đầu vào EPS đủ điều kiện",
    BVPS_INPUT_UNAVAILABLE: "Thiếu đầu vào BVPS đủ điều kiện",
    EARNINGS_YIELD_INPUT_UNAVAILABLE: "Thiếu đầu vào tỷ suất lợi nhuận trên giá",
    NO_OFFICIAL_FILING_FOR_PERIOD: "Chưa có báo cáo tài chính công bố chính thức cho kỳ này",
    OFFLINE_RESEARCH_ONLY: "Dữ liệu chỉ phục vụ nghiên cứu ngoại tuyến, không phải số liệu chính thức",
    DUAL_READER_REVIEWED_TRANSCRIPTION: "Số liệu từ bản chép đã đối chiếu hai người đọc (không phải nguồn chính thức)",
    PROVIDER_RESEARCH: "Số liệu bậc nghiên cứu từ nhà cung cấp dữ liệu",
    CURRENT_RESEARCH_ONLY: "Chỉ dùng cho nghiên cứu hiện tại",
    NOT_AUTHORITATIVE: "Không phải số liệu chính thức mang thẩm quyền công bố",
    NOT_PIT: "Không phải dữ liệu tại thời điểm lịch sử",
    NOT_FOR_TARGET_PRICE: "Không dùng để lập mức định giá khuyến nghị",
    NOT_FOR_SIZING: "Không dùng để xác định tỷ trọng vị thế",
    NOT_FOR_EXECUTION: "Không dùng để kích hoạt lệnh giao dịch",
    NO_ANNUALIZATION_OR_TTM: "Không quy năm và không cộng dồn 4 quý (TTM)",
    NCI_NOT_DEDUCTED: "Chưa loại trừ lợi ích cổ đông không kiểm soát",
    "SHARE_BASIS=CURRENT_SHARE_RESEARCH_PROXY": "Cơ sở cổ phiếu dùng số liệu tham khảo nghiên cứu",
    "SHARE_BASIS=PROVIDER_VALUATION_PROXY": "Cơ sở cổ phiếu tham khảo từ nhà cung cấp dữ liệu",
    PROVIDER_EQUITY_VALUE_NOT_INDEPENDENTLY_RECONCILED: "Vốn chủ sở hữu từ nhà cung cấp chưa được đối chiếu độc lập",
    NO_ELIGIBLE_SAME_SESSION_CONSTITUENTS: "Không có mã hợp lệ cùng phiên để tính ước lượng thanh khoản",
    VOLUME_OR_BASELINE_FIELDS_ABSENT: "Thiếu dữ liệu khối lượng hoặc mức nền 20 phiên",
    TURNOVER_PROXY_COVERAGE_BELOW_MINIMUM: "Độ phủ mã có dữ liệu khối lượng thấp hơn ngưỡng tối thiểu",
    TURNOVER_PROXY_DENOMINATOR_NON_POSITIVE: "Mẫu số nền thanh khoản 20 phiên không dương",
    NO_MARKET_WIDE_QUALIFIED_LIQUIDITY_BOUND: "Chưa gắn dữ liệu thanh khoản chính thức toàn sàn",
    NO_MARKET_WIDE_QUALIFIED_FOREIGN_VALUE_BOUND: "Chưa gắn dữ liệu giao dịch khối ngoại chính thức toàn sàn",
    // Workspace-layer blockers observed on real Producer output (2026-12 sessions).
    PROVIDER_FIELD_SEMANTIC_BLOCKED: "Ý nghĩa trường dữ liệu từ nhà cung cấp chưa được xác nhận",
    PROVIDER_FIELD_PROVENANCE_OR_VALUE_UNQUALIFIED: "Nguồn gốc hoặc giá trị trường dữ liệu nhà cung cấp chưa đủ điều kiện",
    PROVIDER_STATEMENT_SCOPE_UNRESOLVED: "Chưa xác định được báo cáo hợp nhất hay riêng lẻ",
    PROVIDER_TTM_FOUR_QUALIFIED_STANDALONE_QUARTERS_REQUIRED: "Cần đủ 4 quý riêng lẻ đủ điều kiện để cộng TTM",
    PROVIDER_TTM_QUARTER_GAP: "Chuỗi quý bị đứt nên không cộng được TTM",
    MARKET_CAP_MONETARY_BASIS_UNAVAILABLE: "Chưa có vốn hóa theo đơn vị tiền đủ điều kiện",
    EV_NCI_UNRESOLVED: "Chưa xử lý được lợi ích cổ đông không kiểm soát khi tính EV",
    PROVIDER_FINANCIAL_PERIOD_STALE: "Kỳ báo cáo tài chính từ nhà cung cấp đã cũ",
    WEIGHTED_AVERAGE_SHARES_UNAVAILABLE: "Thiếu số cổ phiếu bình quân gia quyền",
    VIETSTOCK_AUTOMATED_COLLECTION_DISABLED_TERMS_OF_USE: "Nguồn Vietstock tự động đã tắt theo điều khoản sử dụng",
    // Share-count basis of a LOCAL index row (Engine current_common_shares_authority tiers).
    OFFICIAL_REGISTERED_SHARES: "Số cổ phiếu theo đăng ký chính thức",
    PROVIDER_REPORTED_LAGGED: "Số cổ phiếu do nhà cung cấp báo cáo, cập nhật trễ",
    PROVIDER_REPORTED_STALE: "Số cổ phiếu do nhà cung cấp báo cáo, đã cũ",
    ENTITY_CLASS_UNRESOLVED: "Chưa xác định được loại hình doanh nghiệp (ngân hàng, chứng khoán, bảo hiểm…)",
    VALUATION_INPUT_BLOCKED: "Đầu vào định giá đang bị chặn",
    PROVIDER_MONETARY_BASIS_UNRESOLVED: "Chưa xác định được đơn vị tiền của số liệu nhà cung cấp",
    NOT_OFFICIAL: "Không phải số liệu chính thức",
    HISTORICAL_PIT_UNKNOWN: "Chưa rõ thời điểm số liệu được biết trong quá khứ",
    NOT_FOR_VALUE_STRATEGY: "Không dùng cho chiến lược đầu tư giá trị tự động",
    NOT_FOR_AUTHORITATIVE_RANKING: "Không dùng để xếp hạng chính thức",
    NOT_FOR_PIT_BACKTEST: "Không dùng cho kiểm định lịch sử (backtest)",
    NOT_PIT_BACKTEST_ELIGIBLE: "Không đủ điều kiện kiểm định lịch sử (backtest)",
    PRICE_SESSION_MISSING: "Thiếu giá của phiên hiện tại",
    price_basis_unknown_and_unverified_universe_wide: "Cơ sở giá (điều chỉnh hay chưa) chưa được xác minh trên toàn thị trường",
    share_count_not_evidenced_by_any_retained_provider_line: "Số cổ phiếu chưa có dòng dữ liệu nhà cung cấp nào làm bằng chứng",
    PROVIDER_SHARE_BASIS_UNAVAILABLE: "Nhà cung cấp chưa có số cổ phiếu dùng được",
    PROVIDER_SHARE_BASIS_DATE_UNRESOLVED: "Chưa xác định được ngày của số cổ phiếu",
    CALCULATION_READINESS_CONTEXT_UNAVAILABLE: "Chưa có bối cảnh kiểm tra khả năng tính toán",
    contradicted_by_official_exchange_share_observation: "Số cổ phiếu mâu thuẫn với số liệu chính thức của sở giao dịch",
    invalidated_by_share_changing_event_after_observation: "Số cổ phiếu mất hiệu lực do sự kiện thay đổi vốn sau thời điểm quan sát",
    PROVIDER_REPORTED_PRICE_BASIS_NOT_INDEPENDENTLY_VERIFIED: "Cơ sở giá của nhà cung cấp chưa được xác minh độc lập",
    OWN_HISTORY_UNAVAILABLE_LATEST_PERIOD_ONLY_PIPELINE: "Chỉ có kỳ gần nhất, chưa có lịch sử của chính doanh nghiệp",
    SINGLE_REPORTING_PERIOD_DENOMINATOR_NOT_TTM: "Mẫu số chỉ là một kỳ báo cáo, chưa phải 4 quý (TTM)",
    negative_or_zero_ebitda_denominator: "EBITDA âm hoặc bằng 0 nên bội số không có ý nghĩa",
    BOOK_EQUITY_PERIOD_STALE: "Vốn chủ sở hữu thuộc kỳ báo cáo đã cũ",
    BOOK_EQUITY_UNAVAILABLE: "Thiếu vốn chủ sở hữu",
    NON_POSITIVE_BOOK_EQUITY: "Vốn chủ sở hữu âm hoặc bằng 0 nên P/B không có ý nghĩa",
    NONPOSITIVE_DENOMINATOR_NOT_MEANINGFUL: "Mẫu số âm hoặc bằng 0 nên bội số không có ý nghĩa",
    POSITIVE_DENOMINATOR_REQUIRED: "Cần mẫu số dương để bội số có ý nghĩa",
    VSDC_REGISTERED_COUNT_BELOW_LATER_EXCHANGE_CIRCULATING_COUNT: "Số cổ phiếu đăng ký VSDC thấp hơn số lưu hành sau đó trên sở giao dịch",
    PRICE_PROVIDER_REJECTED: "Giá từ nhà cung cấp bị loại",
    PROVIDER_RESEARCH_REQUIRES_FIELD_LEVEL_RIGHTS_AND_SEMANTICS: "Số liệu nghiên cứu cần xác nhận quyền dùng và ý nghĩa từng trường",
    PROVIDER_REPORTING_PERIOD_UNRESOLVED: "Chưa xác định được kỳ báo cáo",
    conflicted_input_fact: "Các nguồn đầu vào mâu thuẫn nhau",
    PROVIDER_DERIVED_COMPONENT_LINEAGE_UNRESOLVED: "Chưa truy được nguồn gốc của thành phần tính toán",
    SHARE_BASIS_VSDC_REGISTERED_INCLUDES_TREASURY: "Số cổ phiếu đăng ký VSDC còn gồm cổ phiếu quỹ",
    PEER_COHORT_ISOLATED: "Nhóm so sánh quá nhỏ hoặc tách biệt",
    SHARE_BASIS_LAGGED_PROVIDER_ISSUED: "Số cổ phiếu phát hành theo nhà cung cấp có độ trễ",
    PE_EPS_TTM_BASIS_INCONSISTENT_DO_NOT_PAIR: "P/E và EPS dùng hai cửa sổ 4 quý khác nhau — không ghép hai số này",
    OFFICIAL_QUALIFIED_FINANCIAL_INPUT_UNAVAILABLE: "Chưa có đầu vào tài chính chính thức đủ điều kiện",
    SHARE_COUNT_EQUITY_CONSISTENCY_RISK_UNREGISTERED_CONVERSION: "Rủi ro lệch số cổ phiếu do chuyển đổi chưa đăng ký",
    MATERIAL_NON_RECURRING_DISPOSAL_GAIN: "Có lãi thanh lý bất thường đáng kể",
    COMPARATIVE_RESTATED: "Số liệu kỳ so sánh đã được trình bày lại",
    FY2025_RESTATEMENT_IMPACT_UNKNOWN: "Chưa rõ ảnh hưởng của việc trình bày lại năm 2025",
    GOING_CONCERN_EMPHASIS_HISTORY: "Từng có đoạn nhấn mạnh về khả năng hoạt động liên tục",
    OVERDUE_DEBT_AND_LIQUIDITY_RISK: "Có nợ quá hạn và rủi ro thanh khoản",
    ACCOUNTING_POLICY_CHANGE: "Có thay đổi chính sách kế toán",
    EARNINGS_COMPARABILITY_LIMITED: "Lợi nhuận khó so sánh giữa các kỳ",
    UNNORMALIZED_EARNINGS: "Lợi nhuận chưa được chuẩn hóa",
    OFFICIAL_REPORTED_PERIOD_INPUT_NOT_ADMITTED: "Đầu vào kỳ báo cáo chính thức chưa được chấp nhận",
    PRICE_FINANCIAL_CURRENCY_MISMATCH_NO_FX_CONVERSION_CONTRACT: "Giá và báo cáo tài chính khác đơn vị tiền, chưa có quy tắc quy đổi",
    PRICE_BASIS_UNPROVEN_OBSERVE_ONLY: "Cơ sở giá chưa được chứng minh — chỉ quan sát",
    SCREEN_INELIGIBLE_UNSPECIFIED: "Không đủ điều kiện sàng lọc (nguồn không nêu lý do)",
    // LOCAL valuation index layer
    LOCAL_VALUATION_INDEX_SESSION_MISMATCH: "Chỉ số định giá LOCAL thuộc phiên khác — không ghép",
    LOCAL_VALUATION_INDEX_NOT_AVAILABLE: "Chỉ số định giá LOCAL chưa sẵn sàng cho phiên này",
    SOURCE_ARTIFACT_INCOMPATIBLE: "Dữ liệu nguồn không cùng phiên hoặc không tồn tại — cần kiểm tra bản dựng",
  };

  const PROVIDER_FIELD_LABELS_VI = {
    operating_profit: "lợi nhuận hoạt động",
    depreciation_and_amortization: "khấu hao",
    shareholders_equity: "vốn chủ sở hữu",
    total_equity: "vốn chủ sở hữu",
    borrowings_and_finance_leases: "nợ vay và thuê tài chính",
    total_interest_bearing_debt: "nợ vay chịu lãi",
    cash_and_cash_equivalents: "tiền và tương đương tiền",
    revenue: "doanh thu thuần",
    total_assets: "tổng tài sản",
    attributable_net_income: "lợi nhuận sau thuế của cổ đông công ty mẹ",
    net_income_attributable_to_parent: "lợi nhuận sau thuế của cổ đông công ty mẹ",
  };
  const PROVIDER_PERIOD_LABELS_VI = {
    ANNUAL: "năm",
    SINGLE_QUARTER: "quý riêng lẻ",
    TTM: "4 quý gần nhất (TTM)",
    YEAR_TO_DATE: "lũy kế từ đầu năm",
    POINT_IN_TIME_BALANCE_SHEET: "số dư bảng cân đối tại thời điểm",
  };
  const ENTITY_SECTOR_LABELS_VI = { insurance: "bảo hiểm", bank: "ngân hàng", securities: "chứng khoán" };
  const EARNINGS_QUALITY_LABELS_VI = {
    SINGLE_QUARTER_PROFIT_SPIKE: "Lợi nhuận một quý tăng đột biến trong cửa sổ 4 quý",
    EARNINGS_NOT_BACKED_BY_CASH: "Lợi nhuận chưa được dòng tiền kinh doanh hỗ trợ",
    REVIEWED_TTM_BRIDGE_ONLY: "tính từ số cả năm và lũy kế, chưa xét riêng từng quý",
    LAST_YEAR_Q4_OVER_HALF: "quý 4 năm trước chiếm hơn nửa lợi nhuận bốn quý",
    REVIEWED_ONE_OFF_ITEMS: "có khoản bất thường lớn, xem phần cảnh báo",
    NOT_EVALUATED: "chưa đủ dữ liệu để đánh giá",
  };
  const WARNING_LABELS_VI = {
    non_recurring_research_candidate: "Có dấu hiệu lợi nhuận bất thường (không lặp lại)",
    LATEST_BALANCE_SHEET_PERIOD_UNUSABLE_EARLIER_PERIOD_USED: "Kỳ cân đối mới nhất chưa dùng được nên dùng kỳ trước",
    PRICE_LAST_TRADE_NOT_SESSION: "Giá là của lần khớp gần nhất, không phải phiên này",
    OFFICIAL_REGISTRATION_EXCLUDES_PENDING_RIGHTS: "Số cổ phiếu đăng ký chưa gồm phần quyền đang chờ phát hành",
    PENDING_RIGHTS_SHARES_NOT_REGISTERED_OBSERVE_ONLY: "Cổ phiếu từ quyền mua chưa được đăng ký, chỉ quan sát",
    REGISTERED_SHARES_EXCEED_LISTED_VOLUME_UNLISTED_CLASS_OBSERVE_ONLY: "Số cổ phiếu đăng ký cao hơn số niêm yết vì có phần chưa niêm yết, chỉ quan sát",
  };

  // Parameterised Producer codes ("CODE:detail"). Returns null when the family is unknown.
  function mapParameterisedCode(raw) {
    const idx = raw.indexOf(":");
    if (idx <= 0) return null;
    const head = raw.slice(0, idx);
    const tail = raw.slice(idx + 1);
    if (head === "PROVIDER_FIELD_NOT_AVAILABLE") {
      const fields = tail.split("/").map((f) => PROVIDER_FIELD_LABELS_VI[f]).filter(Boolean);
      return fields.length ? `Nhà cung cấp chưa có trường ${fields[0]}` : "Nhà cung cấp chưa có trường dữ liệu cần thiết";
    }
    if (head === "PROVIDER_REQUIRED_PERIOD_NOT_AVAILABLE") {
      const periods = tail.split("/").map((x) => PROVIDER_PERIOD_LABELS_VI[x]).filter(Boolean);
      return periods.length ? `Nhà cung cấp chưa có số liệu kỳ cần thiết (${periods.join(", ")})` : "Nhà cung cấp chưa có số liệu kỳ cần thiết";
    }
    if (head === "PROVIDER_SECTOR_PARENT_PROFIT_LINE_UNMAPPED") {
      return `Chưa ánh xạ dòng lợi nhuận công ty mẹ cho ngành ${ENTITY_SECTOR_LABELS_VI[tail] || "đặc thù"}`;
    }
    if (head === "vsdc_entitlement_notice_after_provider_observation") {
      return "Có thông báo quyền từ VSDC sau thời điểm nhà cung cấp ghi nhận số cổ phiếu";
    }
    if (head === "EARNINGS_QUALITY") {
      return EARNINGS_QUALITY_LABELS_VI[tail] ? `Chất lượng lợi nhuận: ${EARNINGS_QUALITY_LABELS_VI[tail]}` : "Chất lượng lợi nhuận cần kiểm tra";
    }
    if (head === "WARNING") {
      return WARNING_LABELS_VI[tail] ? `Cảnh báo: ${WARNING_LABELS_VI[tail]}` : null;
    }
    return null;
  }

  const TURNOVER_PROXY_LABELS_VI = {
    BOUNCE_LOW_LIQUIDITY_UNCONFIRMED: "Nhịp hồi với thanh khoản thấp, chưa được xác nhận",
    ADVANCE_ON_ABOVE_AVERAGE_TURNOVER: "Đà tăng đi kèm thanh khoản cao hơn mức trung bình 20 phiên",
  };

  const RESEARCH_MARKERS = new Set([
    "RESEARCH",
    "RESEARCH_USABLE",
    "RESEARCH_ONLY",
    "CURRENT_RESEARCH_ONLY",
    "OFFLINE_RESEARCH_ONLY",
    "PROVIDER_RESEARCH",
    "PROVIDER_RESEARCH_TIER",
    "DUAL_READER_REVIEWED_TRANSCRIPTION",
    "SCOPED_RESEARCH",
    "AVAILABLE_REFERENCE_ONLY",
    "NOT_AUTHORITATIVE",
  ]);

  const PROXY_MARKERS = new Set([
    "PROXY",
    "RESEARCH_PROXY",
    "READY_RESEARCH_PROXY",
    "NON_AUTHORITATIVE_RESEARCH_PROXY",
    "DERIVED_PROXY",
    "CURRENT_SHARE_RESEARCH_PROXY",
    "PROVIDER_VALUATION_PROXY",
  ]);

  const OFFICIAL_MARKERS = new Set([
    "OFFICIAL",
    "OFFICIAL_QUALIFIED",
    "OFFICIAL_AUDITED",
    "OFFICIAL_REVIEWED",
    "OFFICIAL_FILING",
    "OFFICIAL_EXCHANGE",
    "EXACT_OR_QUALIFIED",
  ]);

  const BLOCKED_STATUSES = new Set([
    "INPUT_BLOCKED",
    "BLOCKED",
    "VALUATION_BLOCKED",
    "PE_NOT_MEANINGFUL",
    "PB_NOT_MEANINGFUL",
    "PS_NOT_MEANINGFUL",
    "EV_EBITDA_NOT_MEANINGFUL",
  ]);

  const MISSING_STATUSES = new Set([
    "UNAVAILABLE",
    "NOT_AVAILABLE",
    "MISSING",
    "INSUFFICIENT_DATA",
  ]);

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function normStr(value) {
    return value == null ? "" : String(value).trim();
  }

  function formatInt(value) {
    if (!isFiniteNumber(value)) return MISSING_VALUE_TEXT;
    return Math.round(value).toLocaleString("vi-VN");
  }

  function formatDecimal(value, digits) {
    if (!isFiniteNumber(value)) return MISSING_VALUE_TEXT;
    const d = typeof digits === "number" ? digits : 2;
    return value.toLocaleString("vi-VN", {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    });
  }

  function formatPercentFromRatio(ratio, digits) {
    if (!isFiniteNumber(ratio)) return MISSING_VALUE_TEXT;
    const d = typeof digits === "number" ? digits : 1;
    return `${(ratio * 100).toLocaleString("vi-VN", {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    })}%`;
  }

  const COMPLETE_ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const COMPLETE_QUARTER_RE = /^(\d{4})-Q([1-4])$/i;
  const TEXT_ISO_DATE_RE = /(?<![A-Za-z0-9_/:.-])(\d{4})-(\d{2})-(\d{2})(?![A-Za-z0-9_/T-]|\.[A-Za-z0-9]|:[A-Za-z0-9])/g;
  const TEXT_QUARTER_RE = /(?<![A-Za-z0-9_/:.-])(\d{4})-Q([1-4])(?![A-Za-z0-9_/-]|\.[A-Za-z0-9]|:[A-Za-z0-9])/gi;

  function isValidCalendarDate(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  /** Format a complete calendar ISO date ("2026-09-30") as "30/09/2026". Leaves anything else unchanged. */
  function formatDisplayDate(value) {
    if (typeof value !== "string") return value == null ? "" : String(value);
    const trimmed = value.trim();
    const m = trimmed.match(COMPLETE_ISO_DATE_RE);
    if (!m) return value;
    if (!isValidCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]))) return value;
    return value.replace(trimmed, `${m[3]}/${m[2]}/${m[1]}`);
  }

  /** Format a complete quarter ("2026-Q3") as "quý 3/2026" or a complete ISO date as "30/09/2026". */
  function formatDisplayPeriod(value) {
    if (typeof value !== "string") return value == null ? "" : String(value);
    const trimmed = value.trim();
    const q = trimmed.match(COMPLETE_QUARTER_RE);
    if (q) return value.replace(trimmed, `quý ${q[2]}/${q[1]}`);
    return formatDisplayDate(value);
  }

  /** Replace complete calendar ISO dates and quarters inside visible plain text (never URLs, timestamps, or keys). */
  function formatDisplayText(text) {
    if (typeof text !== "string" || !text) return text == null ? "" : String(text);
    const withDates = text.replace(TEXT_ISO_DATE_RE, (match, ys, ms, ds) => (
      isValidCalendarDate(Number(ys), Number(ms), Number(ds)) ? `${ds}/${ms}/${ys}` : match
    ));
    return withDates.replace(TEXT_QUARTER_RE, "quý $2/$1");
  }

  /** Replace only ISO dates inside plain text (preserves quarters when a caller handles them separately). */
  function formatDisplayDatesInText(text) {
    if (typeof text !== "string" || !text) return text == null ? "" : String(text);
    return text.replace(TEXT_ISO_DATE_RE, (match, ys, ms, ds) => (
      isValidCalendarDate(Number(ys), Number(ms), Number(ds)) ? `${ds}/${ms}/${ys}` : match
    ));
  }

  /** Rewrite only visible TEXT_NODEs under rootEl, skipping code/mono/inputs/raw technical details/URLs. */
  function formatVisibleDatesInElement(rootEl) {
    if (!rootEl || typeof rootEl.childNodes === "undefined") return;
    const skipTags = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "TEXTAREA", "INPUT", "SELECT"]);
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const cur = node.nodeValue;
        if (typeof cur === "string" && cur.indexOf("-") !== -1) {
          const next = formatDisplayText(cur);
          if (next !== cur) node.nodeValue = next;
        }
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = String(node.tagName || "").toUpperCase();
      if (skipTags.has(tag)) return;
      if (node.classList && (node.classList.contains("wb-mono") || node.classList.contains("wb-tech"))) return;
      if (tag === "A" && /^https?:\/\//i.test(String(node.textContent || "").trim())) return;
      const children = node.childNodes;
      for (let i = 0; i < children.length; i += 1) walk(children[i]);
    };
    walk(rootEl);
  }

  function isIsoOrPeriodLiteral(raw) {
    return /^\d{4}(?:-(?:Q[1-4]|H[12]|9M|TTM|\d{2}-\d{2}))?$/i.test(raw);
  }

  function formatPeriodLiteral(raw) {
    const s = normStr(raw);
    if (!s) return MISSING_VALUE_TEXT;
    if (/^\d{4}$/.test(s)) return `Năm ${s}`;
    const qMatch = s.match(/^(\d{4})-Q([1-4])$/i);
    if (qMatch) return `Quý ${qMatch[2]}/${qMatch[1]}`;
    const hMatch = s.match(/^(\d{4})-H([12])$/i);
    if (hMatch) return hMatch[2] === "1" ? `Bán niên đầu ${hMatch[1]}` : `Bán niên cuối ${hMatch[1]}`;
    const m9Match = s.match(/^(\d{4})-9M$/i);
    if (m9Match) return `9 tháng đầu ${m9Match[1]}`;
    const ttmMatch = s.match(/^(\d{4})-TTM$/i);
    if (ttmMatch) return `4 quý gần nhất (${ttmMatch[1]})`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    return null;
  }

  function lookupValueFormat(raw, domain) {
    if (!valueFormatApi || typeof valueFormatApi.formatState !== "function") return null;
    const domainCandidates = domain === "reason"
      ? ["rule_condition", "valuation_state", "data_fitness"]
      : domain === "status"
        ? ["valuation_state", "data_fitness"]
        : ["valuation_state", "data_fitness", "rule_condition"];
    for (const d of domainCandidates) {
      const label = valueFormatApi.formatState(raw, d);
      if (label && label !== raw && !/chưa có nhãn tiếng Việt/i.test(label) && !/[A-Z]{2,}_[A-Z0-9_]+/.test(label)) {
        return label;
      }
    }
    return null;
  }

  /**
   * Map any Producer code to Vietnamese.
   * Unknown codes ALWAYS return UNKNOWN_CODE_FALLBACK ("Điều kiện dữ liệu chưa có nhãn tiếng Việt")
   * and NEVER echo the raw code into visible text.
   */
  function mapCodeLabel(code, domain) {
    const raw = normStr(code);
    if (!raw) {
      return { raw: "", label: MISSING_VALUE_TEXT, known: false };
    }
    const upper = raw.toUpperCase();

    if (domain === "method") {
      if (METHOD_LABELS_VI[raw]) return { raw, label: METHOD_LABELS_VI[raw], known: true };
      if (METHOD_LABELS_VI[upper]) return { raw, label: METHOD_LABELS_VI[upper], known: true };
      return { raw, label: `Phương pháp định giá (${UNKNOWN_CODE_FALLBACK})`, known: false };
    }

    if (domain === "turnover_label") {
      if (TURNOVER_PROXY_LABELS_VI[raw]) return { raw, label: TURNOVER_PROXY_LABELS_VI[raw], known: true };
      if (TURNOVER_PROXY_LABELS_VI[upper]) return { raw, label: TURNOVER_PROXY_LABELS_VI[upper], known: true };
      return { raw, label: UNKNOWN_CODE_FALLBACK, known: false };
    }

    if (domain === "period") {
      const periodFormatted = formatPeriodLiteral(raw);
      if (periodFormatted) return { raw, label: periodFormatted, known: true };
      if (PERIOD_LABELS_VI[raw]) return { raw, label: PERIOD_LABELS_VI[raw], known: true };
      if (PERIOD_LABELS_VI[upper]) return { raw, label: PERIOD_LABELS_VI[upper], known: true };
      return { raw, label: UNKNOWN_CODE_FALLBACK, known: false };
    }

    if (domain === "tier") {
      if (TIER_LABELS_VI[raw]) return { raw, label: TIER_LABELS_VI[raw], known: true };
      if (TIER_LABELS_VI[upper]) return { raw, label: TIER_LABELS_VI[upper], known: true };
    }

    if (domain === "status") {
      if (STATUS_LABELS_VI[raw]) return { raw, label: STATUS_LABELS_VI[raw], known: true };
      if (STATUS_LABELS_VI[upper]) return { raw, label: STATUS_LABELS_VI[upper], known: true };
    }

    if (domain === "scope") {
      if (SCOPE_AND_DEFINITION_LABELS_VI[raw]) return { raw, label: SCOPE_AND_DEFINITION_LABELS_VI[raw], known: true };
      if (SCOPE_AND_DEFINITION_LABELS_VI[upper]) return { raw, label: SCOPE_AND_DEFINITION_LABELS_VI[upper], known: true };
    }

    // Check general reason / status / tier / period / scope maps in priority order
    if (REASON_LABELS_VI[raw]) return { raw, label: REASON_LABELS_VI[raw], known: true };
    if (REASON_LABELS_VI[upper]) return { raw, label: REASON_LABELS_VI[upper], known: true };
    if (STATUS_LABELS_VI[raw]) return { raw, label: STATUS_LABELS_VI[raw], known: true };
    if (STATUS_LABELS_VI[upper]) return { raw, label: STATUS_LABELS_VI[upper], known: true };
    if (TIER_LABELS_VI[raw]) return { raw, label: TIER_LABELS_VI[raw], known: true };
    if (TIER_LABELS_VI[upper]) return { raw, label: TIER_LABELS_VI[upper], known: true };
    if (PERIOD_LABELS_VI[raw]) return { raw, label: PERIOD_LABELS_VI[raw], known: true };
    if (PERIOD_LABELS_VI[upper]) return { raw, label: PERIOD_LABELS_VI[upper], known: true };
    if (SCOPE_AND_DEFINITION_LABELS_VI[raw]) return { raw, label: SCOPE_AND_DEFINITION_LABELS_VI[raw], known: true };
    if (SCOPE_AND_DEFINITION_LABELS_VI[upper]) return { raw, label: SCOPE_AND_DEFINITION_LABELS_VI[upper], known: true };
    if (TURNOVER_PROXY_LABELS_VI[raw]) return { raw, label: TURNOVER_PROXY_LABELS_VI[raw], known: true };
    if (TURNOVER_PROXY_LABELS_VI[upper]) return { raw, label: TURNOVER_PROXY_LABELS_VI[upper], known: true };

    // Handle structured key=value or unusable_term:field forms without leaking raw identifiers
    if (raw.startsWith("SHARE_BASIS=")) {
      const val = raw.slice("SHARE_BASIS=".length);
      const mapped = mapCodeLabel(val, "tier");
      return {
        raw,
        label: mapped.known ? `Cơ sở cổ phiếu: ${mapped.label}` : `Cơ sở cổ phiếu (${UNKNOWN_CODE_FALLBACK})`,
        known: mapped.known,
      };
    }
    if (raw.startsWith("unusable_term:")) {
      const term = raw.slice("unusable_term:".length);
      const mappedTerm = SCOPE_AND_DEFINITION_LABELS_VI[term];
      if (mappedTerm) {
        return { raw, label: `Khoản mục ${mappedTerm} chưa đủ điều kiện sử dụng`, known: true };
      }
      return { raw, label: `Khoản mục đầu vào chưa đủ điều kiện sử dụng (${UNKNOWN_CODE_FALLBACK})`, known: false };
    }

    const parameterised = mapParameterisedCode(raw);
    if (parameterised) return { raw, label: parameterised, known: true };

    if (isIsoOrPeriodLiteral(raw)) {
      return { raw, label: formatPeriodLiteral(raw), known: true };
    }

    const vfLabel = lookupValueFormat(raw, domain);
    if (vfLabel) return { raw, label: vfLabel, known: true };

    return { raw, label: UNKNOWN_CODE_FALLBACK, known: false };
  }

  function extractValuationMethods(source) {
    if (!source || typeof source !== "object") return null;
    if (source.integrated_decision_v1 && typeof source.integrated_decision_v1.valuation_methods === "object") {
      return source.integrated_decision_v1.valuation_methods;
    }
    if (source.valuation_methods && typeof source.valuation_methods === "object" && !Array.isArray(source.valuation_methods)) {
      return source.valuation_methods;
    }
    if (source.valuation && typeof source.valuation === "object") {
      if (source.valuation.valuation_methods && typeof source.valuation.valuation_methods === "object") {
        return source.valuation.valuation_methods;
      }
      if (source.valuation.method_diagnostics && typeof source.valuation.method_diagnostics === "object") {
        return source.valuation.method_diagnostics;
      }
    }
    if (source.method_diagnostics && typeof source.method_diagnostics === "object" && !Array.isArray(source.method_diagnostics)) {
      return source.method_diagnostics;
    }
    // Check if the object itself is already a map of method_id -> method record
    const values = Object.values(source);
    if (values.length && values.every((v) => v && typeof v === "object" && ("status" in v || "applicability" in v || "value" in v || "method_id" in v))) {
      return source;
    }
    return null;
  }

  function collectReasonCodes(record) {
    if (!record || typeof record !== "object") return [];
    const seen = new Set();
    const out = [];
    const add = (item) => {
      const s = normStr(item);
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    };
    const arrays = [
      record.blocker_reason_codes,
      record.reason_codes,
      record.reasons,
      record.missing_reason_codes,
    ];
    for (const arr of arrays) {
      if (Array.isArray(arr)) arr.forEach(add);
    }
    if (typeof record.reason === "string") add(record.reason);
    if (typeof record.blocker_reason === "string") add(record.blocker_reason);
    return out;
  }

  function collectLimitationCodes(record) {
    if (!record || typeof record !== "object") return [];
    const seen = new Set();
    const out = [];
    if (Array.isArray(record.limitations)) {
      for (const item of record.limitations) {
        const s = normStr(item);
        if (s && !seen.has(s)) {
          seen.add(s);
          out.push(s);
        }
      }
    }
    return out;
  }

  function collectTierTokens(methodId, record) {
    const tokens = [];
    const push = (v) => {
      const s = normStr(v);
      if (s) tokens.push(s.toUpperCase());
    };
    push(record.tier);
    push(record.authority_tier);
    push(record.authority);
    push(record.source_tier);
    push(record.evidence_tier);
    push(record.research_tier);
    push(record.usability);
    push(record.transcription_basis);
    push(record.review_status);
    push(record.source_status);
    push(record.status);
    push(record.p3f_method_status);
    push(record.availability_state);
    push(record.share_basis);
    if (Array.isArray(record.limitations)) {
      for (const lim of record.limitations) push(lim);
    }
    const idUpper = normStr(methodId).toUpperCase();
    if (idUpper.includes("RESEARCH")) tokens.push("RESEARCH");
    if (idUpper.includes("PROXY")) tokens.push("PROXY");
    return tokens;
  }

  function pickExplicitTierCode(record) {
    const candidates = [
      record.tier,
      record.authority_tier,
      record.authority,
      record.source_tier,
      record.evidence_tier,
      record.research_tier,
      record.transcription_basis,
      record.review_status,
      record.usability,
      record.source_status,
      record.share_basis,
      record.status,
    ];
    for (const c of candidates) {
      const s = normStr(c);
      if (s) return s;
    }
    return "";
  }

  /**
   * Classify a single Producer valuation method record into one of the 5 strict
   * authority/availability classes without ever computing or guessing a metric.
   */
  function classifyMethodRecord(methodId, record) {
    if (!record || typeof record !== "object") {
      return {
        methodId: normStr(methodId),
        authorityClass: "MISSING",
        coverageBucket: "missing",
        isResearchTier: false,
        hasNumericValue: false,
        numericValue: null,
        statusRaw: "MISSING",
        tierRaw: "",
        reasonCodes: [],
        limitationCodes: [],
      };
    }

    const applicability = normStr(record.applicability).toUpperCase();
    const statusRaw = normStr(record.status || record.source_status || record.p3f_method_status || "");
    const statusUpper = statusRaw.toUpperCase();
    const sourceStatusUpper = normStr(record.source_status).toUpperCase();
    const p3fUpper = normStr(record.p3f_method_status).toUpperCase();
    const hasNumericValue = isFiniteNumber(record.value);
    // Producer STATUS_ONLY/DENY projections release no value; a redaction flag cannot override that.
    const withheldByDistribution = !hasNumericValue &&
      ["STATUS_ONLY", "DENY"].includes(normStr(record.distribution_status).toUpperCase());
    const isRedactedPublicValue = !withheldByDistribution && (
      record.value_available === true ||
      (record.value_redacted_for_public === true && record.value_available !== false));
    const hasUsableValue = hasNumericValue || isRedactedPublicValue;
    const reasonCodes = collectReasonCodes(record);
    const limitationCodes = collectLimitationCodes(record);
    const tierRaw = pickExplicitTierCode(record);

    // 1. NOT_APPLICABLE takes precedence (e.g. EVF P/E has applicability=NOT_APPLICABLE and status=INPUT_BLOCKED).
    if (
      applicability === "NOT_APPLICABLE" ||
      statusUpper === "NOT_APPLICABLE" ||
      (sourceStatusUpper === "NOT_APPLICABLE" && p3fUpper === "NOT_APPLICABLE" && !hasUsableValue)
    ) {
      return {
        methodId: normStr(methodId),
        authorityClass: "NOT_APPLICABLE",
        coverageBucket: "not_applicable",
        isResearchTier: false,
        hasNumericValue: false,
        hasUsableValue: false,
        isRedactedPublicValue: false,
        numericValue: null,
        statusRaw: statusRaw || "NOT_APPLICABLE",
        tierRaw: tierRaw || "NOT_APPLICABLE",
        reasonCodes,
        limitationCodes,
      };
    }

    // 2. Producer DENY projection with no method status: the value lives only in restricted retained
    // data the distribution policy keeps off this layer. Withheld, not a missing input.
    if (normStr(record.distribution_status).toUpperCase() === "DENY" && !hasNumericValue && !statusUpper) {
      return {
        methodId: normStr(methodId),
        authorityClass: "WITHHELD_BY_POLICY",
        coverageBucket: "withheld_by_policy",
        isResearchTier: false,
        hasNumericValue: false,
        hasUsableValue: false,
        isRedactedPublicValue: false,
        numericValue: null,
        statusRaw: "WITHHELD_BY_POLICY",
        tierRaw: tierRaw || "WITHHELD_BY_POLICY",
        reasonCodes,
        limitationCodes,
      };
    }

    // 3. Blocked / Missing / non-numeric value -> never shown as 0, never usable.
    const isBlockedStatus =
      BLOCKED_STATUSES.has(statusUpper) ||
      BLOCKED_STATUSES.has(sourceStatusUpper) ||
      BLOCKED_STATUSES.has(p3fUpper);
    const isMissingStatus =
      MISSING_STATUSES.has(statusUpper) ||
      (!statusUpper && !hasUsableValue);

    if (isBlockedStatus || isMissingStatus) {
      return {
        methodId: normStr(methodId),
        authorityClass: "MISSING",
        coverageBucket: isBlockedStatus || reasonCodes.length > 0 ? "blocked" : "missing",
        isResearchTier: false,
        hasNumericValue: false,
        hasUsableValue: false,
        isRedactedPublicValue: false,
        numericValue: null,
        statusRaw: statusRaw || (isBlockedStatus ? "INPUT_BLOCKED" : "MISSING"),
        tierRaw: tierRaw || "MISSING",
        reasonCodes,
        limitationCodes,
      };
    }

    if (!hasUsableValue) {
      if (statusUpper === "RESEARCH_USABLE") {
        return {
          methodId: normStr(methodId),
          authorityClass: "RESEARCH_ELIGIBLE_NO_VALUE",
          coverageBucket: "research_eligible_no_value",
          isResearchTier: true,
          hasNumericValue: false,
          hasUsableValue: false,
          isRedactedPublicValue: false,
          numericValue: null,
          statusRaw: statusRaw || "RESEARCH_USABLE",
          tierRaw: tierRaw || "RESEARCH",
          reasonCodes,
          limitationCodes,
        };
      }
      return {
        methodId: normStr(methodId),
        authorityClass: "MISSING",
        coverageBucket: reasonCodes.length > 0 ? "blocked" : "missing",
        isResearchTier: false,
        hasNumericValue: false,
        hasUsableValue: false,
        isRedactedPublicValue: false,
        numericValue: null,
        statusRaw: statusRaw || "MISSING",
        tierRaw: tierRaw || "MISSING",
        reasonCodes,
        limitationCodes,
      };
    }

    // 3. Usable value present (or explicitly redacted on PUBLIC while keeping status) -> classify OFFICIAL vs RESEARCH vs PROXY strictly from Producer fields.
    const tokens = collectTierTokens(methodId, record);
    const hasResearchMarker = tokens.some((t) => RESEARCH_MARKERS.has(t));
    const hasProxyMarker = tokens.some((t) => PROXY_MARKERS.has(t));
    const hasExplicitNonAuthoritative =
      tokens.includes("NOT_AUTHORITATIVE") ||
      tokens.includes("OFFLINE_RESEARCH_ONLY") ||
      tokens.includes("DUAL_READER_REVIEWED_TRANSCRIPTION") ||
      tokens.includes("PROVIDER_RESEARCH") ||
      tokens.includes("CURRENT_RESEARCH_ONLY") ||
      tokens.includes("NON_AUTHORITATIVE_RESEARCH_PROXY");
    const hasExplicitOfficial =
      OFFICIAL_MARKERS.has(normStr(record.tier).toUpperCase()) ||
      OFFICIAL_MARKERS.has(normStr(record.authority_tier).toUpperCase()) ||
      OFFICIAL_MARKERS.has(normStr(record.authority).toUpperCase()) ||
      OFFICIAL_MARKERS.has(normStr(record.source_tier).toUpperCase()) ||
      OFFICIAL_MARKERS.has(statusUpper) ||
      OFFICIAL_MARKERS.has(sourceStatusUpper);

    // Explicit pure-proxy status (e.g. READY_RESEARCH_PROXY / NON_AUTHORITATIVE_RESEARCH_PROXY / PROXY tier)
    const explicitProxyStatus =
      statusUpper === "READY_RESEARCH_PROXY" ||
      statusUpper === "NON_AUTHORITATIVE_RESEARCH_PROXY" ||
      normStr(record.tier).toUpperCase() === "PROXY" ||
      normStr(record.authority).toUpperCase() === "NON_AUTHORITATIVE_RESEARCH_PROXY" ||
      normStr(record.authority_tier).toUpperCase() === "PROXY";

    if (explicitProxyStatus) {
      return {
        methodId: normStr(methodId),
        authorityClass: "PROXY",
        coverageBucket: "proxy",
        isResearchTier: true,
        hasNumericValue,
        hasUsableValue: true,
        isRedactedPublicValue,
        numericValue: hasNumericValue ? record.value : null,
        statusRaw,
        tierRaw: tierRaw || "PROXY",
        reasonCodes,
        limitationCodes,
      };
    }

    // Official ONLY when Producer explicitly asserts official authority AND no research/proxy/non-authoritative qualifier is present
    if (hasExplicitOfficial && !hasResearchMarker && !hasProxyMarker && !hasExplicitNonAuthoritative) {
      return {
        methodId: normStr(methodId),
        authorityClass: "OFFICIAL",
        coverageBucket: "official",
        isResearchTier: false,
        hasNumericValue,
        hasUsableValue: true,
        isRedactedPublicValue,
        numericValue: hasNumericValue ? record.value : null,
        statusRaw,
        tierRaw: tierRaw || "OFFICIAL",
        reasonCodes,
        limitationCodes,
      };
    }

    // Research tier (RESEARCH_USABLE, OFFLINE_RESEARCH_ONLY, DUAL_READER_REVIEWED_TRANSCRIPTION, PROVIDER_RESEARCH, etc.)
    // Fail-safe: any usable value without explicit clean OFFICIAL authority stays RESEARCH (never silently upgraded to OFFICIAL).
    if (hasResearchMarker || hasExplicitNonAuthoritative || !hasProxyMarker) {
      return {
        methodId: normStr(methodId),
        authorityClass: "RESEARCH",
        coverageBucket: "research",
        isResearchTier: true,
        hasNumericValue,
        hasUsableValue: true,
        isRedactedPublicValue,
        numericValue: hasNumericValue ? record.value : null,
        statusRaw,
        tierRaw: tierRaw || "RESEARCH",
        reasonCodes,
        limitationCodes,
      };
    }

    return {
      methodId: normStr(methodId),
      authorityClass: "PROXY",
      coverageBucket: "proxy",
      isResearchTier: true,
      hasNumericValue,
      hasUsableValue: true,
      isRedactedPublicValue,
      numericValue: hasNumericValue ? record.value : null,
      statusRaw,
      tierRaw: tierRaw || "PROXY",
      reasonCodes,
      limitationCodes,
    };
  }

  function hasExplicitDataRightsHiddenReason(record) {
    if (!record || typeof record !== "object") return false;
    for (const key of ["value_hidden_reason", "redaction_reason", "value_redacted_reason"]) {
      const val = normStr(record[key]).toUpperCase();
      if (val && (val.includes("RIGHTS") || val.includes("LICEN"))) {
        return true;
      }
    }
    return false;
  }

  function formatMethodValue(methodId, value, authorityClass) {
    if (authorityClass === "NOT_APPLICABLE") return NA_VALUE_TEXT;
    if (authorityClass === "RESEARCH_ELIGIBLE_NO_VALUE") return RESEARCH_ELIGIBLE_NO_VALUE_TEXT;
    if (authorityClass === "WITHHELD_BY_POLICY") return WITHHELD_BY_POLICY_TEXT;
    if (authorityClass === "MISSING" || !isFiniteNumber(value)) return MISSING_VALUE_TEXT;

    const idLower = normStr(methodId).toLowerCase();
    if (idLower === "market_cap") {
      if (Math.abs(value) >= 1e9) {
        return `${formatDecimal(value / 1e9, 2)} tỷ đồng`;
      }
      return `${formatInt(value)} đồng`;
    }
    if (idLower === "eps" || idLower.startsWith("eps_") || idLower === "bvps" || idLower.startsWith("bvps_")) {
      return `${formatInt(value)} đồng/cp`;
    }
    if (idLower === "roe" || idLower === "roa" || idLower.startsWith("roe_") || idLower.startsWith("roa_")) {
      // Producer ROE/ROA are decimal ratios (0.25 -> 25,0%).
      return `${formatDecimal(value * 100, 1)}%`;
    }
    if (
      idLower === "earnings_yield" ||
      idLower === "dividend_yield" ||
      idLower === "e/p" ||
      idLower === "e/p_ttm" ||
      idLower.endsWith("_yield")
    ) {
      // Producer yields in decimal ratio (e.g. 0.085 -> 8,50%) unless clearly already > 1
      const pct = Math.abs(value) <= 1 ? value * 100 : value;
      return `${formatDecimal(pct, 2)}%`;
    }
    return `${formatDecimal(value, 2)}×`;
  }

  function orderedMethodIds(methodsMap, expectedFutureFields) {
    const present = Object.keys(methodsMap || {});
    const knownOrder = new Map(CORE_METHOD_ORDER.map((m, idx) => [m, idx]));
    const extraExpected = Array.isArray(expectedFutureFields)
      ? expectedFutureFields.filter((f) => typeof f === "string" && f.trim())
      : [];
    const combined = Array.from(new Set([...present, ...extraExpected]));
    return combined.sort((a, b) => {
      const ia = knownOrder.has(a) ? knownOrder.get(a) : 9999;
      const ib = knownOrder.has(b) ? knownOrder.get(b) : 9999;
      if (ia !== ib) return ia - ib;
      return a.localeCompare(b);
    });
  }

  function buildPeriodBasisText(record) {
    if (!record || typeof record !== "object") return MISSING_VALUE_TEXT;
    const parts = [];
    const seen = new Set();
    const pushMapped = (val, domain) => {
      const s = normStr(val);
      if (!s) return;
      const label = mapCodeLabel(s, domain).label;
      if (label && !seen.has(label)) {
        seen.add(label);
        parts.push(label);
      }
    };
    pushMapped(record.reporting_period, "period");
    pushMapped(record.period_basis, "period");
    pushMapped(record.denominator_period_semantics, "period");
    pushMapped(record.statement_scope, "scope");
    return parts.length ? parts.join(" · ") : MISSING_VALUE_TEXT;
  }

  function buildSourceAndBasisText(record, classification) {
    if (!record || typeof record !== "object") return MISSING_VALUE_TEXT;
    const parts = [];
    const seen = new Set();
    const addLabel = (val, domain) => {
      const s = normStr(val);
      if (!s) return;
      const mapped = mapCodeLabel(s, domain).label;
      if (mapped && !seen.has(mapped)) {
        seen.add(mapped);
        parts.push(mapped);
      }
    };
    addLabel(record.source, "tier");
    addLabel(record.tier || record.authority_tier || record.authority || record.source_tier, "tier");
    addLabel(record.transcription_basis, "tier");
    addLabel(record.review_status, "tier");
    addLabel(record.share_basis, "tier");
    addLabel(record.earnings_definition, "scope");
    addLabel(record.equity_definition, "scope");
    if (!parts.length && classification && classification.tierRaw) {
      addLabel(classification.tierRaw, "tier");
    }
    return parts.length ? parts.join(" · ") : MISSING_VALUE_TEXT;
  }

  function buildUsabilityText(record, classification) {
    if (!record || typeof record !== "object") return MISSING_VALUE_TEXT;
    const usabilityRaw = normStr(record.usability || record.status || record.source_status || "");
    if (usabilityRaw) {
      return mapCodeLabel(usabilityRaw, "status").label;
    }
    return (AUTHORITY_CLASS_META[classification.authorityClass] || AUTHORITY_CLASS_META.MISSING).label;
  }

  function renderProvenanceBarHtml(meta) {
    const m = meta || {};
    const items = [
      ["Phiên dữ liệu", normStr(m.session || m.as_of_session) || MISSING_VALUE_TEXT],
      ["Kỳ báo cáo", normStr(m.reportingPeriod) || "Theo từng phương pháp"],
      ["Phương pháp", normStr(m.method) || "Hiển thị nguyên trạng từ nguồn phát hành (không tự tính lại)"],
      ["Nguồn", normStr(m.source) || "Quyết định đầu tư tích hợp"],
      ["Mức sử dụng", normStr(m.usability) || "Nghiên cứu định tính & đối chiếu (không phải lệnh giao dịch)"],
    ];
    return `<div class="vc-provenance-bar" data-vc-provenance="true">${items
      .map(([k, v]) => `<span><strong>${esc(k)}:</strong> ${esc(v)}</span>`)
      .join("")}</div>`;
  }

  function formatPublicStatusValue(authorityClass) {
    if (authorityClass === "OFFICIAL") return "Có dữ liệu chính thức (chỉ hiện trạng thái)";
    if (authorityClass === "PROXY") return "Có ước tính tham khảo (chỉ hiện trạng thái)";
    if (authorityClass === "RESEARCH") return "Có dữ liệu nghiên cứu (chỉ hiện trạng thái)";
    if (authorityClass === "NOT_APPLICABLE") return NA_VALUE_TEXT;
    if (authorityClass === "WITHHELD_BY_POLICY") return WITHHELD_BY_POLICY_TEXT;
    return MISSING_VALUE_TEXT;
  }

  // ---------------------------------------------------------------------------------------
  // LOCAL private valuation index (Engine: private_local_valuation_index/v1). LOCAL surface only.
  // The index holds the research values the workspace projection withholds; it is display-only
  // (no score, rank or trade instruction). Nothing here computes or promotes a value.
  // ---------------------------------------------------------------------------------------
  const LOCAL_PROVIDER_LABELS_VI = {
    VietstockOwner: "Vietstock (tài khoản nghiên cứu riêng của Owner)",
    VCI: "Nhà cung cấp dữ liệu VCI",
    "BCTC gốc": "Báo cáo tài chính công ty công bố",
    AlgolabOwner: "Algolab (tài khoản nghiên cứu riêng của Owner)",
    official_issuer_ir: "Trang quan hệ nhà đầu tư của doanh nghiệp",
  };
  const LOCAL_COLUMN_LABELS_VI = {
    pe_ttm: "P/E 4 quý (TTM)",
    pb: "P/B",
    eps_ttm: "EPS 4 quý (TTM)",
    bvps: "BVPS",
    roe_ttm: "ROE 4 quý (TTM)",
    roa_ttm: "ROA 4 quý (TTM)",
    ev_sales: "EV/Doanh thu",
  };

  /** Validate a LOCAL index document against the page session; returns { ok, reason, rowsByTicker }. */
  function validateLocalIndex(doc, expectedSession) {
    if (!doc || typeof doc !== "object") return { ok: false, reason: "LOCAL_VALUATION_INDEX_NOT_AVAILABLE" };
    if (doc.contract_version !== LOCAL_INDEX_CONTRACT || normStr(doc.publication_surface).toUpperCase() !== "LOCAL") {
      return { ok: false, reason: "LOCAL_VALUATION_INDEX_NOT_AVAILABLE" };
    }
    const session = normStr(doc.session || doc.as_of_session);
    // A page session is mandatory: the private index is never joined to an unknown session.
    if (!normStr(expectedSession) || session !== normStr(expectedSession)) {
      return { ok: false, reason: "LOCAL_VALUATION_INDEX_SESSION_MISMATCH", session };
    }
    if (normStr(doc.status).toUpperCase() !== "AVAILABLE" || !Array.isArray(doc.rows)) {
      return { ok: false, reason: "LOCAL_VALUATION_INDEX_NOT_AVAILABLE", session };
    }
    const rowsByTicker = {};
    doc.rows.forEach((row) => { if (row && typeof row.ticker === "string") rowsByTicker[row.ticker] = row; });
    return { ok: true, session, rowsByTicker, doc };
  }

  /** Describe one LOCAL index metric for display (value text, tier, period, eligibility, reasons). */
  function describeLocalMetric(columnKey, metric) {
    if (!metric || typeof metric !== "object" || !isFiniteNumber(metric.value)) return null;
    const methodId = normStr(metric.method) || columnKey;
    const eligible = metric.screen_eligible === true;
    const reasons = (Array.isArray(metric.screen_ineligible_reasons) ? metric.screen_ineligible_reasons : [])
      .map((code) => mapCodeLabel(code, "reason").label);
    const tierRaw = normStr(metric.tier);
    const tierLabel = tierRaw ? mapCodeLabel(tierRaw, "tier").label : "Bậc nghiên cứu";
    const provider = normStr(metric.provider);
    const period = normStr(metric.reporting_period || metric.period_basis);
    const normalized = isFiniteNumber(metric.normalized_value)
      ? formatMethodValue(methodId, metric.normalized_value, "RESEARCH")
      : "";
    return {
      columnKey,
      methodId,
      columnLabel: LOCAL_COLUMN_LABELS_VI[columnKey] || mapCodeLabel(methodId, "method").label,
      methodLabel: mapCodeLabel(methodId, "method").label,
      valueText: formatMethodValue(methodId, metric.value, "RESEARCH"),
      tierLabel,
      providerLabel: provider ? (LOCAL_PROVIDER_LABELS_VI[provider] || "Nhà cung cấp dữ liệu khác") : "",
      periodText: period ? (isIsoOrPeriodLiteral(period) ? `kỳ ${formatPeriodLiteral(period)}` : mapCodeLabel(period, "period").label) : "",
      shareBasisDate: normStr(metric.share_basis_date),
      eligible,
      eligibilityText: eligible ? LOCAL_SCREEN_ELIGIBLE_TEXT : LOCAL_RESEARCH_ONLY_TEXT,
      reasons: Array.from(new Set(reasons)),
      inconsistent: normStr(metric.consistency_status).toUpperCase() === "INCONSISTENT",
      normalizedText: normalized,
    };
  }

  /** All populated metrics of one LOCAL index row, in index column order. */
  function describeLocalRow(row) {
    if (!row || typeof row !== "object" || !row.metrics || typeof row.metrics !== "object") return [];
    return Object.keys(row.metrics)
      .map((key) => describeLocalMetric(key, row.metrics[key]))
      .filter(Boolean);
  }

  function localMetricLineHtml(d) {
    const meta = [d.tierLabel, d.providerLabel, d.periodText].filter(Boolean).join(" · ");
    const reasons = !d.eligible && d.reasons.length ? `: ${d.reasons.join("; ")}` : "";
    return `<div class="vc-local-value" data-vc-local-method="${esc(d.methodId)}" data-vc-local-eligible="${d.eligible ? "true" : "false"}">` +
      `<span class="vc-meta-label">LOCAL:</span> <strong>${esc(d.valueText)}</strong>` +
      `${d.normalizedText ? ` <span class="vc-muted-note">(chuẩn hóa loại quý đột biến: ${esc(d.normalizedText)})</span>` : ""}` +
      ` <span class="vc-badge ${d.eligible ? "vc-badge-official" : "vc-badge-proxy"}">${esc(d.eligibilityText)}</span>` +
      `<div class="vc-muted-note">${esc(meta)}${esc(reasons)}</div>` +
    `</div>`;
  }

  /**
   * Render per-ticker Producer valuation_methods table/cards.
   * Safe to embed inside investment-workspace.js <details class="ws-deep-evidence">
   * (contains NO nested <details> tags and NO raw SCREAMING_SNAKE codes in visible text).
   * Surface-aware: on PUBLIC (or when publication_surface is missing), provider-derived
   * numeric values are hidden and rendered as status-only with PUBLIC_STATUS_ONLY_NOTE.
   */
  function renderTickerValuationMethodsHtml(ticker, sourceOrMethods, options) {
    const opts = options || {};
    const surface = resolvePublicationSurface(opts);
    const isPublic = surface !== "LOCAL";
    const methodsMap = extractValuationMethods(sourceOrMethods);
    const session = normStr(
      opts.session ||
      (sourceOrMethods && (sourceOrMethods.as_of_session || sourceOrMethods.session)) ||
      ""
    );
    const sourceLabel = normStr(opts.sourceLabel) || "Quyết định đầu tư tích hợp";
    const safeTicker = normStr(ticker || (sourceOrMethods && sourceOrMethods.ticker) || "");
    // LOCAL only: research values the workspace layer withholds, read from the LOCAL valuation index row.
    const localByMethod = {};
    if (!isPublic && opts.localValuationRow) {
      describeLocalRow(opts.localValuationRow).forEach((d) => { localByMethod[d.methodId] = d; });
    }
    const localMethodIds = Object.keys(localByMethod);
    const expectedFutureFields = (Array.isArray(opts.expectedFutureFields) ? opts.expectedFutureFields : [])
      .concat(localMethodIds.filter((id) => !methodsMap || !Object.prototype.hasOwnProperty.call(methodsMap, id)));

    if (!methodsMap || (!Object.keys(methodsMap).length && !expectedFutureFields.length)) {
      return `<section class="vc-panel" data-vc-panel="ticker" data-vc-ticker="${esc(safeTicker)}" data-vc-surface="${esc(surface)}" data-vc-empty="true">` +
        `<div class="vc-header"><h4 class="vc-title">Định giá theo phương pháp${safeTicker ? ` · ${esc(safeTicker)}` : ""}</h4>` +
        `<span class="vc-badge vc-badge-missing">Thiếu dữ liệu</span></div>` +
        `<p class="cockpit-note mb-2">${MISSING_VALUE_TEXT} định giá từ nguồn phát hành cho mã này.</p>` +
        `${renderProvenanceBarHtml({ session, source: sourceLabel, usability: MISSING_VALUE_TEXT })}</section>`;
    }

    const methodIds = orderedMethodIds(methodsMap, expectedFutureFields);
    let officialCount = 0;
    let researchCount = 0;
    let proxyCount = 0;
    let researchEligibleNoValueCount = 0;
    let withheldCount = 0;
    let missingCount = 0;
    let naCount = 0;
    let anyRedactedOnPublic = false;

    const rows = methodIds.map((methodId) => {
      const rec = methodsMap[methodId];
      const cls = classifyMethodRecord(methodId, rec);
      if (cls.authorityClass === "OFFICIAL") officialCount += 1;
      else if (cls.authorityClass === "RESEARCH") researchCount += 1;
      else if (cls.authorityClass === "PROXY") proxyCount += 1;
      else if (cls.authorityClass === "RESEARCH_ELIGIBLE_NO_VALUE") researchEligibleNoValueCount += 1;
      else if (cls.authorityClass === "WITHHELD_BY_POLICY") withheldCount += 1;
      else if (cls.authorityClass === "NOT_APPLICABLE") naCount += 1;
      else missingCount += 1;
      const localLine = localByMethod[methodId] ? localMetricLineHtml(localByMethod[methodId]) : "";

      const meta = AUTHORITY_CLASS_META[cls.authorityClass] || AUTHORITY_CLASS_META.MISSING;
      const methodLabel = mapCodeLabel(methodId, "method").label;
      const isEligibleNoValue = cls.coverageBucket === "research_eligible_no_value";
      const hideNumericValue = cls.hasUsableValue && (isPublic || !cls.hasNumericValue);
      if (hideNumericValue) anyRedactedOnPublic = true;
      const valueText = isEligibleNoValue
        ? (hasExplicitDataRightsHiddenReason(rec) ? DATA_RIGHTS_HIDDEN_TEXT : RESEARCH_ELIGIBLE_NO_VALUE_TEXT)
        : (hideNumericValue
          ? formatPublicStatusValue(cls.authorityClass)
          : formatMethodValue(methodId, cls.numericValue, cls.authorityClass));
      const valueStateAttr = isEligibleNoValue
        ? "research-eligible-no-value"
        : (hideNumericValue
          ? "status-only"
          : (cls.hasNumericValue ? "numeric" : cls.authorityClass.toLowerCase()));
      const statusLabel = mapCodeLabel(cls.statusRaw, "status").label;
      const periodText = buildPeriodBasisText(rec);
      const sourceText = buildSourceAndBasisText(rec, cls);
      const usabilityText = buildUsabilityText(rec, cls);
      const methodDate = normStr(rec && (rec.as_of_session || rec.session || rec.price_date || rec.as_of_date)) || session || MISSING_VALUE_TEXT;

      const mappedReasons = cls.reasonCodes.map((code) => ({
        code,
        mapped: mapCodeLabel(code, "reason"),
      }));
      const mappedLimitations = cls.limitationCodes.map((code) => ({
        code,
        mapped: mapCodeLabel(code, "reason"),
      }));

      const researchBadgeHtml = cls.isResearchTier
        ? `<span class="vc-research-warning" data-research-badge="true">${esc(RESEARCH_BADGE_TEXT)}</span>`
        : "";

      const reasonsHtml = mappedReasons.length
        ? `<ul class="vc-reason-list" data-vc-reasons="true">${mappedReasons
            .map(({ code, mapped }) => `<li data-reason-code="${esc(code)}" data-code-known="${mapped.known ? "true" : "false"}">${esc(mapped.label)}</li>`)
            .join("")}</ul>`
        : (!rec
            ? `<div class="vc-muted-note">Chưa được công bố trong dữ liệu phiên hiện tại.</div>`
            : `<div class="vc-muted-note">Không có điều kiện chặn.</div>`);

      const limitationsHtml = mappedLimitations.length
        ? `<div class="vc-limitation-line"><span class="vc-meta-label">Giới hạn sử dụng:</span> ${mappedLimitations
            .map(({ code, mapped }) => `<span class="vc-limitation-chip" data-limitation-code="${esc(code)}">${esc(mapped.label)}</span>`)
            .join(" ")}</div>`
        : "";

      const html = `<tr class="vc-method-row vc-row-${cls.authorityClass.toLowerCase()}" role="row" data-vc-method="${esc(methodId)}" data-vc-authority="${esc(cls.authorityClass)}" data-vc-usable="${cls.hasUsableValue ? "true" : "false"}">` +
        `<td class="vc-col-method" role="cell" data-label="Phương pháp &amp; bậc thẩm quyền">` +
          `<div class="vc-method-name">${esc(methodLabel)}</div>` +
          `<div class="vc-badges-inline">` +
            `<span class="vc-badge ${meta.badgeClass}" data-vc-tier-badge="${esc(cls.authorityClass)}">${esc(meta.label)}</span>` +
            `${researchBadgeHtml}` +
          `</div>` +
        `</td>` +
        `<td class="vc-col-value" role="cell" data-label="${isPublic ? "Trạng thái dữ liệu" : "Giá trị / Trạng thái"}" data-vc-value-state="${esc(valueStateAttr)}">` +
          `<strong class="vc-value-text">${esc(valueText)}</strong>` +
          `${localLine}` +
        `</td>` +
        `<td class="vc-col-status" role="cell" data-label="Tình trạng &amp; mức sử dụng">` +
          `<div class="vc-status-line" data-vc-status-code="${esc(cls.statusRaw)}">${esc(statusLabel)}</div>` +
          `<div class="vc-meta-sub"><span class="vc-meta-label">Mức sử dụng:</span> ${esc(usabilityText)}</div>` +
        `</td>` +
        `<td class="vc-col-basis" role="cell" data-label="Ngày, kỳ báo cáo &amp; nguồn">` +
          `<div><span class="vc-meta-label">Phiên/ngày:</span> ${esc(methodDate)}</div>` +
          `<div><span class="vc-meta-label">Kỳ &amp; cơ sở:</span> ${esc(periodText)}</div>` +
          `<div><span class="vc-meta-label">Nguồn &amp; bậc:</span> ${esc(sourceText)}</div>` +
        `</td>` +
        `<td class="vc-col-reasons" role="cell" data-label="Lý do &amp; giới hạn từ nguồn phát hành">${reasonsHtml}${limitationsHtml}</td>` +
      `</tr>`;
      return { html, hasValue: cls.hasUsableValue || Boolean(localLine) };
    });
    // Methods without any value are folded under their count, so the ones with a value read first.
    const valueRowsHtml = rows.filter((row) => row.hasValue).map((row) => row.html).join("");
    const emptyRows = rows.filter((row) => !row.hasValue);
    const tableHtml = (body) => `<div class="table-responsive vc-table-wrap">` +
      `<table class="cockpit-table vc-table" role="table">` +
        `<thead role="rowgroup"><tr role="row">` +
          `<th role="columnheader" scope="col">Phương pháp &amp; bậc thẩm quyền</th>` +
          `<th role="columnheader" scope="col">${isPublic ? "Trạng thái dữ liệu" : "Giá trị / Trạng thái"}</th>` +
          `<th role="columnheader" scope="col">Tình trạng &amp; mức sử dụng</th>` +
          `<th role="columnheader" scope="col">Ngày, kỳ báo cáo &amp; nguồn</th>` +
          `<th role="columnheader" scope="col">Lý do &amp; giới hạn từ nguồn phát hành</th>` +
        `</tr></thead>` +
        `<tbody role="rowgroup">${body}</tbody>` +
      `</table>` +
    `</div>`;
    const emptyRowsHtml = emptyRows.length
      ? `<details class="vc-empty-methods" data-vc-empty-methods="${formatInt(emptyRows.length)}">` +
          `<summary>${valueRowsHtml ? `${formatInt(emptyRows.length)} phương pháp chưa có số` : "Chưa phương pháp nào có số"}: bấm để xem lý do</summary>` +
          tableHtml(emptyRows.map((row) => row.html).join("")) +
        `</details>`
      : "";

    const countsStrip = [
      `<span class="vc-badge vc-badge-official">Chính thức: ${formatInt(officialCount)}</span>`,
      `<span class="vc-badge vc-badge-research">Nghiên cứu: ${formatInt(researchCount)}</span>`,
      proxyCount > 0 ? `<span class="vc-badge vc-badge-proxy">Ước tính tham khảo (Proxy): ${formatInt(proxyCount)}</span>` : "",
      researchEligibleNoValueCount > 0 ? `<span class="vc-badge vc-badge-research">${esc(RESEARCH_ELIGIBLE_NO_VALUE_TEXT)}: ${formatInt(researchEligibleNoValueCount)}</span>` : "",
      withheldCount > 0 ? `<span class="vc-badge vc-badge-na">${esc(WITHHELD_BY_POLICY_TEXT)}: ${formatInt(withheldCount)}</span>` : "",
      `<span class="vc-badge vc-badge-missing">Thiếu / bị chặn: ${formatInt(missingCount)}</span>`,
      `<span class="vc-badge vc-badge-na">Không áp dụng: ${formatInt(naCount)}</span>`,
      localMethodIds.length ? `<span class="vc-badge vc-badge-official" data-vc-local-count="${formatInt(localMethodIds.length)}">Có số ở chỉ số LOCAL: ${formatInt(localMethodIds.length)}</span>` : "",
    ].filter(Boolean).join(" ");
    const localNoteHtml = localMethodIds.length
      ? `<div class="vc-local-note" data-vc-local-note="true">Cột "Giá trị / Trạng thái" cho biết lớp dữ liệu chung của Engine phát hành gì cho mã này; dòng <b>LOCAL</b> là số liệu nghiên cứu từ chỉ số định giá LOCAL (bản nghiên cứu riêng), kèm bậc nguồn, kỳ báo cáo và việc có đủ điều kiện sàng lọc hay chỉ để tham khảo.</div>`
      : "";

    const publicBannerHtml = (isPublic || anyRedactedOnPublic)
      ? `<div class="vc-public-banner" data-public-status-note="true">${esc(PUBLIC_STATUS_ONLY_NOTE)}.</div>`
      : "";

    return `<section class="vc-panel" data-vc-panel="ticker" data-vc-ticker="${esc(safeTicker)}" data-vc-surface="${esc(surface)}">` +
      `<div class="vc-header">` +
        `<div>` +
          `<h4 class="vc-title">Định giá &amp; độ phủ phương pháp${safeTicker ? ` · ${esc(safeTicker)}` : ""}</h4>` +
          `<p class="vc-subtitle">Hiển thị nguyên trạng từng phương pháp từ nguồn phát hành; không tự tính lại và không thay số liệu thiếu bằng 0.</p>` +
        `</div>` +
        `<div class="vc-counts-strip">${countsStrip}</div>` +
      `</div>` +
      `${publicBannerHtml}${localNoteHtml}` +
      `${valueRowsHtml ? tableHtml(valueRowsHtml) : ""}${emptyRowsHtml}` +
      `${renderProvenanceBarHtml({
        session,
        reportingPeriod: "Ghi rõ trên từng phương pháp",
        method: "Đọc trực tiếp các trường định giá do nguồn phát hành cung cấp",
        source: sourceLabel,
        usability: researchCount + proxyCount > 0 && officialCount === 0
          ? RESEARCH_BADGE_TEXT
          : "Phân tách rõ Chính thức / Nghiên cứu / Thiếu dữ liệu / Không áp dụng",
      })}` +
    `</section>`;
  }

  /**
   * Compute market-wide valuation coverage ONLY by counting Producer statuses against
   * the Producer-stated denominator. Never recomputes any valuation metric.
   */
  function computeValuationCoverage(recordsByTicker, options) {
    const opts = options || {};
    const session = normStr(opts.session || opts.as_of_session || "");
    const topReasonLimit = typeof opts.topReasonLimit === "number" && opts.topReasonLimit > 0 ? opts.topReasonLimit : 3;
    const sourceArtifact = normStr(opts.sourceArtifact || opts.source_artifact_identity || "");
    const denominatorSource = normStr(opts.denominatorSource || "");

    const entries = [];
    if (Array.isArray(recordsByTicker)) {
      for (const item of recordsByTicker) {
        if (!item || typeof item !== "object") continue;
        const t = normStr(item.ticker);
        const methods = extractValuationMethods(item);
        if (t && methods) entries.push([t, methods]);
      }
    } else if (recordsByTicker && typeof recordsByTicker === "object") {
      for (const [ticker, payload] of Object.entries(recordsByTicker)) {
        const methods = extractValuationMethods(payload);
        if (methods) entries.push([ticker, methods]);
      }
    }

    const explicitDenominator = isFiniteNumber(opts.denominator) && opts.denominator > 0
      ? Math.round(opts.denominator)
      : null;

    if (!entries.length || explicitDenominator === null) {
      return {
        contract_version: SUMMARY_CONTRACT,
        status: "UNAVAILABLE",
        as_of_session: session || null,
        denominator: explicitDenominator,
        denominator_source: denominatorSource || null,
        observed_ticker_count: entries.length,
        source_artifact_identity: sourceArtifact || null,
        metrics: [],
        reason_codes: !entries.length ? ["NO_VALUATION_METHOD_RECORDS"] : ["PRODUCER_DENOMINATOR_UNAVAILABLE"],
      };
    }

    const allMethodsSet = new Set();
    for (const [, methods] of entries) {
      for (const m of Object.keys(methods)) allMethodsSet.add(m);
    }
    const methodList = orderedMethodIds(
      Object.fromEntries(Array.from(allMethodsSet).map((m) => [m, true]))
    );

    const metrics = methodList.map((methodId) => {
      let official = 0;
      let research = 0;
      let proxy = 0;
      let researchEligibleNoValue = 0;
      let withheldByPolicy = 0;
      let blocked = 0;
      let missing = 0;
      let notApplicable = 0;
      const blockerCounts = new Map();

      for (const [, methods] of entries) {
        const rec = Object.prototype.hasOwnProperty.call(methods, methodId) ? methods[methodId] : null;
        const cls = classifyMethodRecord(methodId, rec);
        if (cls.coverageBucket === "official") official += 1;
        else if (cls.coverageBucket === "research") research += 1;
        else if (cls.coverageBucket === "proxy") proxy += 1;
        else if (cls.coverageBucket === "research_eligible_no_value") researchEligibleNoValue += 1;
        else if (cls.coverageBucket === "withheld_by_policy") withheldByPolicy += 1;
        else if (cls.coverageBucket === "not_applicable") notApplicable += 1;
        else if (cls.coverageBucket === "blocked") {
          blocked += 1;
          for (const code of cls.reasonCodes) {
            blockerCounts.set(code, (blockerCounts.get(code) || 0) + 1);
          }
        } else {
          missing += 1;
        }
      }

      // Tickers inside the Producer-stated denominator that were absent from observed records count as missing.
      if (explicitDenominator > entries.length) {
        missing += explicitDenominator - entries.length;
      }

      const usable = official + research + proxy;
      const topBlockers = Array.from(blockerCounts.entries())
        .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
        .slice(0, topReasonLimit)
        .map(([code, count]) => ({ code, count }));

      return {
        method_id: methodId,
        denominator: explicitDenominator,
        official,
        research,
        proxy,
        usable,
        research_eligible_no_value: researchEligibleNoValue,
        withheld_by_policy: withheldByPolicy,
        blocked,
        missing,
        not_applicable: notApplicable,
        usable_ratio: explicitDenominator > 0 ? Number((usable / explicitDenominator).toFixed(6)) : null,
        top_blockers: topBlockers,
      };
    });

    return {
      contract_version: SUMMARY_CONTRACT,
      status: "AVAILABLE",
      as_of_session: session || null,
      denominator: explicitDenominator,
      denominator_source: denominatorSource || null,
      observed_ticker_count: entries.length,
      source_artifact_identity: sourceArtifact || null,
      metrics,
      reason_codes: [],
    };
  }

  /**
   * Render market-wide valuation coverage table from a Producer-derived summary object.
   * Fails closed on missing data or session mismatch; never shows 0 for unavailable summary.
   */
  function renderLocalLayerHtml(layer, surface) {
    if (surface !== "LOCAL" || !layer || typeof layer !== "object") return "";
    if (layer.status !== "AVAILABLE") {
      const reasons = Array.isArray(layer.reason_codes) ? layer.reason_codes : [];
      const text = reasons.length ? Array.from(new Set(reasons.map((c) => mapCodeLabel(c, "reason").label))).join("; ") : "Chưa có dữ liệu.";
      return `<section class="vc-local-layer" data-vc-local-layer="unavailable"><h5 class="vc-title">${esc(LOCAL_LAYER_TITLE)}</h5>` +
        `<p class="cockpit-note mb-2">${esc(text)} Bảng trạng thái lớp workspace bên dưới vẫn đúng nhưng không cho biết số liệu LOCAL.</p></section>`;
    }
    const evaluated = isFiniteNumber(layer.evaluated_ticker_count) ? layer.evaluated_ticker_count : null;
    const columns = Array.isArray(layer.columns) ? layer.columns : [];
    const rows = columns.map((col) => {
      const populated = isFiniteNumber(col.populated) ? col.populated : null;
      const eligible = isFiniteNumber(col.screen_eligible) ? col.screen_eligible : null;
      const researchOnly = isFiniteNumber(col.research_only) ? col.research_only : null;
      const notPopulated = isFiniteNumber(col.not_populated) ? col.not_populated : null;
      const tiers = col.tier_counts && typeof col.tier_counts === "object" ? col.tier_counts : {};
      const tierText = Object.keys(tiers).map((t) => `${t === "UNSPECIFIED" ? "Chưa ghi bậc" : mapCodeLabel(t, "tier").label}: ${formatInt(tiers[t])}`).join(" · ");
      const reasons = Array.isArray(col.top_ineligible_reasons) ? col.top_ineligible_reasons : [];
      const reasonsHtml = reasons.length
        ? `<ul class="vc-reason-list">${reasons.map((r) => `<li data-reason-code="${esc(r.code)}">${esc(mapCodeLabel(r.code, "reason").label)} <span class="vc-count-chip">(${formatInt(r.count)} mã)</span></li>`).join("")}</ul>`
        : `<span class="vc-muted-note">Không có</span>`;
      return `<tr data-vc-local-column="${esc(col.key)}">` +
        `<td><strong>${esc(LOCAL_COLUMN_LABELS_VI[col.key] || mapCodeLabel((col.methods || [])[0], "method").label)}</strong><div class="vc-muted-note">${esc(tierText)}</div></td>` +
        `<td class="vc-num">${populated !== null ? `${formatInt(populated)}${evaluated ? `/${formatInt(evaluated)}` : ""}` : MISSING_VALUE_TEXT}</td>` +
        `<td class="vc-num">${eligible !== null ? formatInt(eligible) : MISSING_VALUE_TEXT}</td>` +
        `<td class="vc-num">${researchOnly !== null ? formatInt(researchOnly) : MISSING_VALUE_TEXT}</td>` +
        `<td class="vc-num">${notPopulated !== null ? formatInt(notPopulated) : MISSING_VALUE_TEXT}</td>` +
        `<td>${reasonsHtml}</td>` +
      `</tr>`;
    }).join("");
    const withAny = isFiniteNumber(layer.tickers_with_any_value) ? layer.tickers_with_any_value : null;
    const withEligible = isFiniteNumber(layer.tickers_with_any_screen_eligible_value) ? layer.tickers_with_any_screen_eligible_value : null;
    const owner = isFiniteNumber(layer.owner_research_snapshot_ticker_count)
      ? ` Dữ liệu Vietstock từ tài khoản nghiên cứu riêng phủ ${formatInt(layer.owner_research_snapshot_ticker_count)} mã; mốc thời gian theo ngày của nhà cung cấp, không phải dữ liệu tại thời điểm lịch sử.`
      : "";
    return `<section class="vc-local-layer" data-vc-local-layer="available">` +
      `<h5 class="vc-title">${esc(LOCAL_LAYER_TITLE)}</h5>` +
      `<p class="vc-subtitle"><strong>${withAny !== null ? formatInt(withAny) : MISSING_VALUE_TEXT}</strong>${evaluated ? `/${formatInt(evaluated)}` : ""} mã có ít nhất một chỉ số định giá nghiên cứu` +
        `${withEligible !== null ? ` · <strong>${formatInt(withEligible)}</strong> mã có ít nhất một chỉ số đủ điều kiện sàng lọc` : ""}.` +
        ` Mọi số liệu ở đây là bậc nghiên cứu, chỉ để hiển thị: không chấm điểm, không xếp hạng, không phải khuyến nghị giao dịch.${esc(owner)}</p>` +
      `<div class="table-responsive"><table class="cockpit-table vc-table vc-local-table"><thead><tr>` +
        `<th>Chỉ số</th><th class="vc-num">Có số</th><th class="vc-num">${esc(LOCAL_SCREEN_ELIGIBLE_TEXT)}</th>` +
        `<th class="vc-num">${esc(LOCAL_RESEARCH_ONLY_TEXT)}</th><th class="vc-num">Chưa có số</th><th>Lý do chưa đủ điều kiện sàng lọc</th>` +
      `</tr></thead><tbody>${rows}</tbody></table></div>` +
      `<p class="vc-muted-note">"${esc(LOCAL_SCREEN_ELIGIBLE_TEXT)}": có số, nhất quán, không có cảnh báo phương pháp và không bị giữ lại để rà soát. "${esc(LOCAL_RESEARCH_ONLY_TEXT)}": có số nhưng có cảnh báo (ví dụ lợi nhuận bất thường) — đọc kèm lý do, không dùng để lọc mã.</p>` +
    `</section>`;
  }

  function renderMarketCoverageHtml(summary, buildInfoSession, options) {
    const surface = resolvePublicationSurface(options || (summary && summary.publication_surface ? summary : undefined));
    const expectedSession = normStr(buildInfoSession);
    if (!summary || typeof summary !== "object") {
      return `<div class="vc-panel" data-vc-panel="market-coverage" data-vc-status="unavailable" data-vc-surface="${esc(surface)}">` +
        `<p class="cockpit-note mb-2">${MISSING_VALUE_TEXT} độ phủ định giá toàn thị trường cho phiên hiện tại.</p>` +
        `${renderProvenanceBarHtml({ session: expectedSession, method: "Đếm trạng thái từ nguồn phát hành", usability: MISSING_VALUE_TEXT })}` +
      `</div>`;
    }

    const summarySession = normStr(summary.as_of_session || summary.session);
    if (expectedSession && summarySession && expectedSession !== summarySession) {
      return `<div class="vc-panel" data-vc-panel="market-coverage" data-vc-status="session-mismatch" data-vc-surface="${esc(surface)}">` +
        `<div class="vc-alert-warn">Độ phủ định giá (phiên ${esc(summarySession)}) không khớp với phiên hiện hành (${esc(expectedSession)}) — tạm ẩn để tránh trộn phiên.</div>` +
        `${renderProvenanceBarHtml({ session: expectedSession, method: "Kiểm tra khớp phiên bắt buộc", usability: "Tạm ẩn do lệch phiên" })}` +
      `</div>`;
    }

    if (summary.status !== "AVAILABLE" || !isFiniteNumber(summary.denominator) || summary.denominator <= 0 || !Array.isArray(summary.metrics) || !summary.metrics.length) {
      const reasons = Array.isArray(summary.reason_codes) ? summary.reason_codes : [];
      const reasonText = reasons.length
        ? Array.from(new Set(reasons.map((c) => mapCodeLabel(c, "reason").label))).join("; ")
        : "Chưa có thống kê trạng thái từ nguồn phát hành.";
      return `${renderLocalLayerHtml(surface === "LOCAL" && normStr(summary.publication_surface).toUpperCase() === "LOCAL" ? summary.local_research_layer : null, surface)}<div class="vc-panel" data-vc-panel="market-coverage" data-vc-status="unavailable" data-vc-surface="${esc(surface)}">` +
        `<p class="cockpit-note mb-2">${MISSING_VALUE_TEXT} độ phủ định giá toàn thị trường. ${esc(reasonText)}</p>` +
        `${renderProvenanceBarHtml({ session: summarySession || expectedSession, method: "Đếm trạng thái từ nguồn phát hành", usability: MISSING_VALUE_TEXT })}` +
      `</div>`;
    }

    const denom = summary.denominator;
    // Both the page surface and the summary's own surface must be LOCAL before the private layer renders.
    const localLayer = surface === "LOCAL" && normStr(summary.publication_surface).toUpperCase() === "LOCAL"
      ? summary.local_research_layer : null;
    const showLocalColumn = Boolean(localLayer && localLayer.status === "AVAILABLE");
    const rowsHtml = summary.metrics.map((row) => {
      const methodLabel = mapCodeLabel(row.method_id, "method").label;
      const official = isFiniteNumber(row.official) ? row.official : null;
      const research = isFiniteNumber(row.research) ? row.research : null;
      const proxy = isFiniteNumber(row.proxy) ? row.proxy : null;
      const usable = isFiniteNumber(row.usable) ? row.usable : null;
      const researchEligibleNoValue = isFiniteNumber(row.research_eligible_no_value) ? row.research_eligible_no_value : null;
      const withheldByDistribution = isFiniteNumber(row.research_eligible_withheld_by_distribution)
        ? row.research_eligible_withheld_by_distribution : null;
      const withheldNote = withheldByDistribution !== null && withheldByDistribution > 0
        ? ` <span class="vc-muted-note" data-vc-withheld-by-distribution="${formatInt(withheldByDistribution)}">(${formatInt(withheldByDistribution)} ${esc(WITHHELD_BY_DISTRIBUTION_TEXT)})</span>`
        : "";
      const withheldByPolicy = isFiniteNumber(row.withheld_by_policy) ? row.withheld_by_policy : null;
      const localValues = isFiniteNumber(row.local_research_values) ? row.local_research_values : null;
      const localEligible = isFiniteNumber(row.local_research_screen_eligible) ? row.local_research_screen_eligible : null;
      const blocked = isFiniteNumber(row.blocked) ? row.blocked : null;
      const missing = isFiniteNumber(row.missing) ? row.missing : null;
      const na = isFiniteNumber(row.not_applicable) ? row.not_applicable : null;
      const usablePct = usable !== null ? formatPercentFromRatio(usable / denom, 1) : MISSING_VALUE_TEXT;
      const researchOrProxy = (research !== null || proxy !== null)
        ? (research || 0) + (proxy || 0)
        : null;

      const blockers = Array.isArray(row.top_blockers) ? row.top_blockers : [];
      const blockersHtml = blockers.length
        ? `<ul class="vc-reason-list">${blockers
            .map((b) => {
              const mapped = mapCodeLabel(b.code, "reason");
              return `<li data-reason-code="${esc(b.code)}">${esc(mapped.label)} <span class="vc-count-chip">(${formatInt(b.count)} mã)</span></li>`;
            })
            .join("")}</ul>`
        : `<span class="vc-muted-note">Không có lý do chặn nổi bật</span>`;

      const hasResearchOnly = ((researchOrProxy !== null && researchOrProxy > 0) || (researchEligibleNoValue !== null && researchEligibleNoValue > 0)) && (official === null || official === 0);
      const researchTag = hasResearchOnly
        ? `<div><span class="vc-research-warning" data-research-badge="true">${esc(RESEARCH_BADGE_TEXT)}</span></div>`
        : "";

      return `<tr data-vc-coverage-metric="${esc(row.method_id)}">` +
        `<td><strong>${esc(methodLabel)}</strong>${researchTag}</td>` +
        `<td class="vc-num">${usable !== null ? `${formatInt(usable)}/${formatInt(denom)} <span class="vc-muted-note">(${esc(usablePct)})</span>` : MISSING_VALUE_TEXT}</td>` +
        `<td class="vc-num">${official !== null ? formatInt(official) : MISSING_VALUE_TEXT}</td>` +
        `<td class="vc-num">${researchOrProxy !== null ? formatInt(researchOrProxy) : MISSING_VALUE_TEXT}</td>` +
        `<td class="vc-num">${researchEligibleNoValue !== null ? formatInt(researchEligibleNoValue) : MISSING_VALUE_TEXT}${withheldNote}</td>` +
        `<td class="vc-num">${withheldByPolicy !== null ? formatInt(withheldByPolicy) : "—"}</td>` +
        (showLocalColumn
          ? `<td class="vc-num" data-vc-local-values="${localValues !== null ? formatInt(localValues) : ""}">${localValues !== null ? `${formatInt(localValues)}${localEligible !== null ? ` <span class="vc-muted-note">(${formatInt(localEligible)} đủ đk sàng lọc)</span>` : ""}` : "—"}</td>`
          : "") +
        `<td class="vc-num">${blocked !== null ? formatInt(blocked) : MISSING_VALUE_TEXT}</td>` +
        `<td class="vc-num">${missing !== null ? formatInt(missing) : MISSING_VALUE_TEXT}</td>` +
        `<td class="vc-num">${na !== null ? formatInt(na) : MISSING_VALUE_TEXT}</td>` +
        `<td>${blockersHtml}</td>` +
      `</tr>`;
    }).join("");

    const publicBannerHtml = surface !== "LOCAL"
      ? `<div class="vc-public-banner" data-public-status-note="true">${esc(PUBLIC_STATUS_ONLY_NOTE)}.</div>`
      : "";
    const dist = summary.distribution_status_counts && typeof summary.distribution_status_counts === "object" ? summary.distribution_status_counts : {};
    const statusOnly = isFiniteNumber(dist.STATUS_ONLY) ? dist.STATUS_ONLY : 0;
    const denied = isFiniteNumber(dist.DENY) ? dist.DENY : 0;
    const layerNoteHtml = (statusOnly || denied)
      ? `<p class="vc-muted-note" data-vc-distribution-note="true">Lớp workspace của Engine chỉ phát hành trạng thái cho ${formatInt(statusOnly)} bản ghi phương pháp${denied ? ` và giữ lại ${formatInt(denied)} bản ghi theo chính sách nguồn dữ liệu` : ""}. Vì vậy "${surface === "LOCAL" ? "Có số ở lớp workspace" : "Có giá trị"}" thấp hoặc bằng 0 <b>không</b> có nghĩa là không có số liệu định giá${showLocalColumn ? ` — số liệu nghiên cứu nằm ở chỉ số định giá LOCAL (bản nghiên cứu riêng) phía trên và ở cột "Có số (LOCAL)"` : ""}.</p>`
      : "";
    // With a LOCAL research layer above, the workspace-layer partition is a diagnostic: keep it one
    // click away instead of a 26-row wall on the home page.
    const collapseWorkspace = showLocalColumn;
    const workspaceTitleHtml = !collapseWorkspace && surface === "LOCAL"
      ? `<h5 class="vc-title mt-3">Trạng thái phương pháp ở lớp workspace (Engine)</h5>`
      : "";
    const workspaceOpen = collapseWorkspace
      ? `<details class="vc-workspace-details" data-vc-workspace-details="true"><summary>Trạng thái phương pháp ở lớp workspace (Engine) · ${formatInt(summary.metrics.length)} phương pháp — chẩn đoán vì sao lớp này chưa phát hành số</summary>`
      : "";
    const workspaceClose = collapseWorkspace ? "</details>" : "";

    return `${renderLocalLayerHtml(localLayer, surface)}<div class="vc-panel" data-vc-panel="market-coverage" data-vc-status="available" data-vc-session="${esc(summarySession)}" data-vc-surface="${esc(surface)}">` +
      `<div class="vc-header">` +
        `<div>` +
          `<div class="vc-subtitle">Phiên <strong>${esc(summarySession || MISSING_VALUE_TEXT)}</strong> · Mẫu số do nguồn phát hành công bố: <strong>${formatInt(denom)} mã</strong>. Chỉ đếm trạng thái từ dữ liệu công bố, không tự tính định giá.</div>` +
        `</div>` +
      `</div>` +
      `${workspaceTitleHtml}${publicBannerHtml}${workspaceOpen}${layerNoteHtml}` +
      `<div class="table-responsive">` +
        `<table class="cockpit-table vc-table">` +
          `<thead><tr>` +
            `<th>Chỉ tiêu định giá</th>` +
            `<th class="vc-num">${surface === "LOCAL" ? "Có số ở lớp workspace" : "Có giá trị"}</th>` +
            `<th class="vc-num">Chính thức</th>` +
            `<th class="vc-num">Nghiên cứu / Proxy</th>` +
            `<th class="vc-num">${esc(RESEARCH_ELIGIBLE_NO_VALUE_TEXT)}</th>` +
            `<th class="vc-num">${esc(WITHHELD_BY_POLICY_TEXT)}</th>` +
            (showLocalColumn ? `<th class="vc-num">Có số (LOCAL)</th>` : "") +
            `<th class="vc-num">Bị chặn</th>` +
            `<th class="vc-num">Thiếu dữ liệu</th>` +
            `<th class="vc-num">Không áp dụng</th>` +
            `<th>Lý do bị chặn chính</th>` +
          `</tr></thead>` +
          `<tbody>${rowsHtml}</tbody>` +
        `</table>` +
      `</div>${workspaceClose}` +
      `${renderProvenanceBarHtml({
        session: summarySession || expectedSession,
        reportingPeriod: "Theo từng chỉ tiêu trong phiên",
        method: "Đếm phân loại trạng thái từ nguồn phát hành trên mẫu số công bố",
        source: summary.denominator_source || "Tổng hợp định giá toàn thị trường",
        usability: "Thống kê độ phủ dữ liệu (phân tách Chính thức / Nghiên cứu / Bị chặn / Không áp dụng)",
      })}` +
    `</div>`;
  }

  function extractTurnoverProxy(marketCloseOrProxy) {
    if (!marketCloseOrProxy || typeof marketCloseOrProxy !== "object") return null;
    let proxy = null;
    let labelCode = null;
    let session = normStr(marketCloseOrProxy.session || marketCloseOrProxy.as_of_session || "");

    if (marketCloseOrProxy.components && marketCloseOrProxy.components.universe_turnover_proxy) {
      proxy = marketCloseOrProxy.components.universe_turnover_proxy;
      labelCode = (marketCloseOrProxy.interpretation && marketCloseOrProxy.interpretation.turnover_proxy_label) ||
        marketCloseOrProxy.turnover_proxy_label || null;
    } else if (marketCloseOrProxy.universe_turnover_proxy) {
      proxy = marketCloseOrProxy.universe_turnover_proxy;
      labelCode = marketCloseOrProxy.turnover_proxy_label ||
        (marketCloseOrProxy.interpretation && marketCloseOrProxy.interpretation.turnover_proxy_label) || null;
    } else if (
      marketCloseOrProxy.method === "AGGREGATED_UNIVERSE_TURNOVER_PROXY" ||
      marketCloseOrProxy.authority === "NON_AUTHORITATIVE_RESEARCH_PROXY"
    ) {
      proxy = marketCloseOrProxy;
      labelCode = marketCloseOrProxy.turnover_proxy_label || marketCloseOrProxy.label || null;
    }

    if (!proxy || typeof proxy !== "object") return null;
    return { proxy, labelCode: normStr(labelCode), session };
  }

  /**
   * Render market_close_intelligence components.universe_turnover_proxy in its own
   * clearly-labeled non-authoritative research block — NEVER in the official liquidity slot.
   * Returns "" when the Producer did not emit universe_turnover_proxy.
   * On PUBLIC (or missing publication_surface), hides the provider-derived ratio and shows
   * status + coverage + descriptive label + PUBLIC_STATUS_ONLY_NOTE.
   */
  function renderTurnoverProxyHtml(marketCloseOrProxy, sessionOverride, options) {
    const extracted = extractTurnoverProxy(marketCloseOrProxy);
    if (!extracted) return "";

    const surface = resolvePublicationSurface(options || (marketCloseOrProxy && marketCloseOrProxy.publication_surface ? marketCloseOrProxy : undefined));
    const isPublic = surface !== "LOCAL";
    const { proxy, labelCode } = extracted;
    const session = normStr(sessionOverride || extracted.session);
    const authorityRaw = normStr(proxy.authority || "NON_AUTHORITATIVE_RESEARCH_PROXY");
    const authorityLabel = authorityRaw === "NON_AUTHORITATIVE_RESEARCH_PROXY"
      ? TURNOVER_PROXY_AUTHORITY_LABEL
      : mapCodeLabel(authorityRaw, "tier").label;

    const statusUpper = normStr(proxy.status).toUpperCase();
    const methodLabel = mapCodeLabel(proxy.method || "AGGREGATED_UNIVERSE_TURNOVER_PROXY", "scope").label;
    const scopeLabel = mapCodeLabel(proxy.scope || "ELIGIBLE_SAME_SESSION_DESCRIPTIVE_UNIVERSE", "scope").label;
    const labelMapped = labelCode ? mapCodeLabel(labelCode, "turnover_label") : null;
    const hasRatio = isFiniteNumber(proxy.ratio);
    const hasAvailableProxy = statusUpper === "AVAILABLE" && (hasRatio || proxy.value_redacted_for_public === true);

    if (!hasAvailableProxy) {
      const reasons = collectReasonCodes(proxy);
      const reasonText = reasons.length
        ? reasons.map((c) => mapCodeLabel(c, "reason").label).join("; ")
        : "Chưa đủ dữ liệu khối lượng cùng phiên.";
      return `<div class="mc-turnover-proxy" data-turnover-proxy="true" data-authority="${esc(authorityRaw)}" data-status="UNAVAILABLE" data-vc-surface="${esc(surface)}">` +
        `<div class="vc-badges-inline mb-1">` +
          `<span class="vc-badge vc-badge-proxy">${esc(authorityLabel)}</span>` +
          `<span class="vc-badge vc-badge-missing">${MISSING_VALUE_TEXT}</span>` +
        `</div>` +
        `<p class="cockpit-note mb-1">Ước lượng khối lượng rổ nghiên cứu so với nền 20 phiên: <strong>${MISSING_VALUE_TEXT}</strong> (${esc(reasonText)}).</p>` +
        `${renderProvenanceBarHtml({
          session,
          reportingPeriod: "So với nền 20 phiên gần nhất",
          method: methodLabel,
          source: scopeLabel,
          usability: authorityLabel,
        })}` +
      `</div>`;
    }

    const hideRatio = isPublic || !hasRatio;
    const ratioText = hideRatio
      ? "Có dữ liệu ước tính (chỉ hiện trạng thái)"
      : `${formatDecimal(proxy.ratio, 2)}× so với trung bình 20 phiên`;
    const coveredText = isFiniteNumber(proxy.covered_ticker_count) && isFiniteNumber(proxy.eligible_universe_count)
      ? `${formatInt(proxy.covered_ticker_count)}/${formatInt(proxy.eligible_universe_count)} mã${isFiniteNumber(proxy.coverage_ratio) ? ` (${formatPercentFromRatio(proxy.coverage_ratio, 1)})` : ""}`
      : MISSING_VALUE_TEXT;

    const descriptiveLine = labelMapped
      ? `<p class="mb-1" data-turnover-proxy-label="${esc(labelCode)}"><strong>Nhận định mô tả:</strong> ${esc(labelMapped.label)}.</p>`
      : "";
    const publicNoteLine = hideRatio
      ? `<p class="cockpit-note mb-1" data-public-status-note="true">${esc(PUBLIC_STATUS_ONLY_NOTE)}.</p>`
      : "";

    return `<div class="mc-turnover-proxy" data-turnover-proxy="true" data-authority="${esc(authorityRaw)}" data-status="AVAILABLE" data-vc-surface="${esc(surface)}">` +
      `<div class="vc-badges-inline mb-1">` +
        `<span class="vc-badge vc-badge-proxy">${esc(authorityLabel)}</span>` +
        `<span class="vc-research-warning" data-research-badge="true">${esc(RESEARCH_BADGE_TEXT)}</span>` +
      `</div>` +
      `<p class="mb-1"><strong>Ước lượng hoạt động khối lượng rổ nghiên cứu:</strong> ${esc(ratioText)} · Độ phủ rổ: ${esc(coveredText)}.</p>` +
      `${descriptiveLine}` +
      `${publicNoteLine}` +
      `<p class="cockpit-note mb-1">Chỉ dựa trên khối lượng cổ phiếu của rổ mã có dữ liệu cùng phiên (không phải giá trị giao dịch VND và không thay thế thanh khoản chính thức toàn sàn).</p>` +
      `${renderProvenanceBarHtml({
        session,
        reportingPeriod: "So với nền 20 phiên gần nhất",
        method: methodLabel,
        source: scopeLabel,
        usability: authorityLabel,
      })}` +
    `</div>`;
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

  // One fetch per page and release; LOCAL pages only. PUBLIC never requests the private index.
  let localIndexPromise = null;
  let localIndexSession = null;
  let localIndexResult = null;
  function loadLocalIndex(expectedSession, fetchJson) {
    if (resolvePublicationSurface() !== "LOCAL") {
      return Promise.resolve({ ok: false, reason: "PUBLIC_SURFACE" });
    }
    const buildSession = (() => {
      try {
        const scope = typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : null);
        return (scope && scope.BUILD_INFO && scope.BUILD_INFO.market_session) || "";
      } catch (_) {
        return "";
      }
    })();
    const releaseSession = normStr(buildSession || expectedSession);
    if (localIndexPromise && localIndexSession !== releaseSession && !fetchJson) {
      localIndexPromise = null;
      localIndexResult = null;
    }
    if (!localIndexPromise) {
      const hasCustomFetch = typeof fetchJson === "function";
      const loadDoc = () => {
        if (hasCustomFetch) return fetchJson(LOCAL_INDEX_URL);
        return typeof fetch === "function" ? sharedLoadJson(LOCAL_INDEX_URL) : Promise.resolve(null);
      };
      const pending = Promise.resolve()
        .then(loadDoc)
        .catch(() => null)
        .then((doc) => {
          if (doc) return doc;
          if (typeof window !== "undefined" && window.LOCAL_VALUATION_INDEX) return window.LOCAL_VALUATION_INDEX;
          if (
            typeof location !== "undefined" &&
            location.protocol === "file:" &&
            valueFormatApi &&
            typeof valueFormatApi.loadFallbackScript === "function"
          ) {
            return valueFormatApi.loadFallbackScript("data/local_valuation_index.js", "LOCAL_VALUATION_INDEX").catch(() => null);
          }
          // Do not remember a failed/empty load so a later call can retry.
          if (localIndexPromise === pending) {
            localIndexPromise = null;
            localIndexSession = null;
          }
          return null;
        });
      localIndexPromise = pending;
      localIndexSession = releaseSession;
    }
    return localIndexPromise.then((doc) => {
      localIndexResult = Object.assign(validateLocalIndex(doc, expectedSession), { expectedSession: normStr(expectedSession) });
      return localIndexResult;
    });
  }
  /** Synchronous lookup once loadLocalIndex resolved for this session; undefined while unknown. */
  function localRowFor(ticker, expectedSession) {
    if (!localIndexResult || localIndexResult.expectedSession !== normStr(expectedSession)) return undefined;
    return localIndexResult.ok ? (localIndexResult.rowsByTicker[normStr(ticker)] || null) : null;
  }

  function renderTickerPanelInto(containerId, ticker, cardOrMethods, options) {
    if (typeof document === "undefined") return;
    const host = document.getElementById(containerId);
    if (!host) return;
    const opts = Object.assign({}, options || {});
    const safeTicker = normStr(ticker);
    host.setAttribute("data-vc-ticker", safeTicker);
    if (resolvePublicationSurface(opts) === "LOCAL" && opts.localValuationRow === undefined) {
      const session = normStr(opts.session || (cardOrMethods && cardOrMethods.as_of_session));
      const row = localRowFor(safeTicker, session);
      if (row === undefined) {
        loadLocalIndex(session).then(() => {
          if (host.isConnected && host.getAttribute("data-vc-ticker") === safeTicker && localRowFor(safeTicker, session) !== undefined) {
            renderTickerPanelInto(containerId, ticker, cardOrMethods, options);
          }
        });
      } else {
        opts.localValuationRow = row;
      }
    }
    host.innerHTML = renderTickerValuationMethodsHtml(ticker, cardOrMethods, opts);
    formatVisibleDatesInElement(host);
  }

  let marketCoverageLoaded = false;
  let marketCoverageDeferredBound = false;
  function isWorkspaceExploreHidden(wsHost) {
    if (!wsHost || typeof document === "undefined") return false;
    const panel = (typeof wsHost.closest === "function" && wsHost.closest("[data-ws-view]"))
      || (typeof document.getElementById === "function" && document.getElementById("ws-view-explore"));
    return Boolean(panel && panel.hidden === true);
  }

  function loadAndRenderMarketCoverage(force) {
    if (typeof document === "undefined" || typeof fetch !== "function") return;
    if (marketCoverageLoaded && !force) return;
    const standaloneHost = document.getElementById("vc-market-coverage");
    const wsHost = document.getElementById("ws-valuation-coverage");
    const hosts = [standaloneHost, wsHost].filter(Boolean);
    if (!hosts.length) return;

    // On investment-workspace.html, #ws-valuation-coverage lives inside the #ws-view-explore tab;
    // defer fetching data/valuation_coverage_summary.json until that view is actually visible.
    if (!standaloneHost && wsHost && !force && isWorkspaceExploreHidden(wsHost)) {
      if (!marketCoverageDeferredBound) {
        marketCoverageDeferredBound = true;
        const panel = (typeof wsHost.closest === "function" && wsHost.closest("[data-ws-view]"))
          || (typeof document.getElementById === "function" && document.getElementById("ws-view-explore"));
        const maybeLoad = () => {
          if (!marketCoverageLoaded && panel && !panel.hidden) {
            loadAndRenderMarketCoverage(true);
          }
        };
        if (panel && typeof MutationObserver === "function") {
          const observer = new MutationObserver(() => {
            maybeLoad();
            if (marketCoverageLoaded) observer.disconnect();
          });
          observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
        }
        const exploreTab = typeof document.getElementById === "function" && document.getElementById("ws-tab-explore");
        if (exploreTab && typeof exploreTab.addEventListener === "function") {
          exploreTab.addEventListener("click", () => setTimeout(maybeLoad, 0));
        }
      }
      return;
    }

    marketCoverageLoaded = true;
    const buildSession =
      (typeof window !== "undefined" && window.BUILD_INFO && window.BUILD_INFO.market_session) || "";

    sharedLoadJson(SUMMARY_URL)
      .then((summary) => {
        const info = typeof window !== "undefined" ? window.BUILD_INFO : null;
        const html = renderMarketCoverageHtml(summary, buildSession, info && typeof info === "object" ? { buildInfo: info } : undefined);
        hosts.forEach((el) => { el.innerHTML = html; });
      })
      .catch(() => {
        marketCoverageLoaded = false;
        const html = renderMarketCoverageHtml(null, buildSession);
        hosts.forEach((el) => { el.innerHTML = html; });
      });
  }

  function boot() {
    loadAndRenderMarketCoverage();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }

  return {
    SUMMARY_URL,
    SUMMARY_CONTRACT,
    RESEARCH_BADGE_TEXT,
    TURNOVER_PROXY_AUTHORITY_LABEL,
    UNKNOWN_CODE_FALLBACK,
    MISSING_VALUE_TEXT,
    NA_VALUE_TEXT,
    PUBLIC_STATUS_ONLY_NOTE,
    CORE_METHOD_ORDER,
    METHOD_LABELS_VI,
    AUTHORITY_CLASS_META,
    STATUS_LABELS_VI,
    TIER_LABELS_VI,
    PERIOD_LABELS_VI,
    REASON_LABELS_VI,
    TURNOVER_PROXY_LABELS_VI,
    resolvePublicationSurface,
    mapCodeLabel,
    extractValuationMethods,
    classifyMethodRecord,
    formatMethodValue,
    formatDisplayDate,
    formatDisplayPeriod,
    formatDisplayText,
    formatDisplayDatesInText,
    formatVisibleDatesInElement,
    computeValuationCoverage,
    renderTickerValuationMethodsHtml,
    renderMarketCoverageHtml,
    renderTurnoverProxyHtml,
    renderTickerPanelInto,
    renderLocalLayerHtml,
    validateLocalIndex,
    loadLocalIndex,
    localRowFor,
    describeLocalMetric,
    describeLocalRow,
    LOCAL_INDEX_URL,
    LOCAL_INDEX_CONTRACT,
    LOCAL_LAYER_TITLE,
    WITHHELD_BY_POLICY_TEXT,
    boot,
  };
});
