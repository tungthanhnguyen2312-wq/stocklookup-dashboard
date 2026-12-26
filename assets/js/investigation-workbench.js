(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.VSInvestigationWorkbench = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  // INVESTOR_EVIDENCE_INVESTIGATION_WORKBENCH_V1: Discover -> Investigate -> Challenge ->
  // Compare -> Monitor -> Retain notes -> Export. Every market statement on these surfaces is a
  // Producer field rendered verbatim (or a Vietnamese label for that exact field value). This
  // module only regroups, labels and counts what the published workspace detail already says:
  // it never derives a posture, score, rank, target, probability, size or recommendation, and it
  // never computes a cross-security statistic the published contract does not explicitly permit.

  const JOURNAL_STORAGE_KEY = "stocklookup.investigation-journal.v1";
  const JOURNAL_SCHEMA = "investigation_journal/v1";
  const EXPORT_SCHEMA = "investor_research_dossier_export/v1";
  const MIN_COMPARE = 2;
  const MAX_COMPARE = 5;
  const LIMITS = Object.freeze({ entries: 200, hypothesis: 4000, item: 600, questions: 60, conditions: 40, importBytes: 1000000 });
  const TICKER_RE = /^[A-Z0-9]{2,10}$/;
  const SESSION_RE = /^\d{4}-\d{2}-\d{2}$/;
  const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;
  const DISCLAIMER = "Tài liệu ghi chú nghiên cứu cá nhân, chỉ phục vụ nghiên cứu. Không phải gói dữ liệu niêm phong của Producer, không phải báo cáo tài chính đã được kiểm toán hay soát xét, không phải khuyến nghị mua/bán, không có giá mục tiêu, xác suất hay quy mô vị thế.";

  function getValueFormat() {
    if (typeof window !== "undefined" && window.VSValueFormat) return window.VSValueFormat;
    if (typeof require === "function") {
      try { return require("./value-format.js"); } catch (err) { return null; }
    }
    return null;
  }
  function shortCompanyName(fullName) {
    const vf = getValueFormat();
    if (vf && typeof vf.shortCompanyName === "function") return vf.shortCompanyName(fullName);
    return String(fullName ?? "").replace(/\s+/g, " ").trim();
  }
  function localCompanyNameOf(localRow) {
    return localRow && typeof localRow === "object" && typeof localRow.company_name === "string"
      ? localRow.company_name.trim()
      : "";
  }
  function getCardPresentation() {
    if (typeof window !== "undefined" && window.VSWorkspaceCardPresentation) return window.VSWorkspaceCardPresentation;
    if (typeof require === "function") {
      try { return require("./workspace-card-presentation.js"); } catch (err) { return null; }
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

  function getValuationCoverage() {
    if (typeof window !== "undefined" && window.VSValuationCoverage) return window.VSValuationCoverage;
    if (typeof require === "function") {
      try { return require("./valuation-coverage.js"); } catch (err) { return null; }
    }
    return null;
  }

  function fmtDate(value) {
    const vc = getValuationCoverage();
    return vc && typeof vc.formatDisplayDate === "function" ? vc.formatDisplayDate(value) : (value == null ? "" : String(value));
  }
  function fmtDatesInText(value) {
    const vc = getValuationCoverage();
    return vc && typeof vc.formatDisplayDatesInText === "function" ? vc.formatDisplayDatesInText(value) : (value == null ? "" : String(value));
  }
  function fmtVisibleDatesInEl(el) {
    const vc = getValuationCoverage();
    if (vc && typeof vc.formatVisibleDatesInElement === "function") vc.formatVisibleDatesInElement(el);
  }

  function getInvestmentWorkspace() {
    if (typeof window !== "undefined" && window.VSInvestmentWorkspace) return window.VSInvestmentWorkspace;
    if (typeof require === "function") {
      try { return require("./investment-workspace.js"); } catch (err) { return null; }
    }
    return null;
  }

  function isLocalSurface(opts) {
    return resolvePublicationSurface(opts) === "LOCAL";
  }

  function h(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }
  function obj(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
  function arr(value) { return Array.isArray(value) ? value : []; }
  function str(value) { return typeof value === "string" ? value : ""; }
  function hasValue(value) {
    if (typeof value === "number") return Number.isFinite(value);
    if (typeof value === "string") return value.trim() !== "";
    return false;
  }
  function normTicker(value) {
    const t = String(value ?? "").trim().toUpperCase();
    return TICKER_RE.test(t) ? t : "";
  }
  function stableHash(text) {
    let hash = 5381;
    const s = String(text);
    for (let i = 0; i < s.length; i++) hash = ((hash * 33) ^ s.charCodeAt(i)) >>> 0;
    return hash.toString(36);
  }

  // ---------------------------------------------------------------------------------------
  // Labels. Vietnamese wording for Producer codes that value-format.js does not yet carry.
  // A label restates the code; it never adds a judgement the code does not already make.
  // ---------------------------------------------------------------------------------------
  const WB_LABELS = Object.freeze({
    // posture condition classes / scenario reasons
    BEARISH_STRUCTURE_ADVERSE: "Cấu trúc giá giảm, bất lợi",
    UNQUALIFIED_TACTICAL_STRUCTURE: "Cấu trúc kỹ thuật chưa đủ điều kiện",
    UNQUALIFIED_TACTICAL_AND_FUNDAMENTAL: "Kỹ thuật và nền tảng đều chưa đủ điều kiện",
    MISSING_CURRENT_EVIDENCE: "Thiếu bằng chứng phiên hiện tại",
    PENDING_DEFINED_CONFIRMATION: "Đang chờ điều kiện xác nhận đã xác định",
    EARLY_MONITOR_NO_TRIGGER: "Theo dõi sớm, chưa có mức giá kích hoạt",
    FUNDAMENTAL_DETERIORATION_VETO_NO_NEW_ENTRY: "Nền tảng suy yếu — không mở vị thế mới",
    EXTENDED_NO_CHASE: "Giá đã đi xa — không đuổi giá",
    FRESH_ENTRY_TRIGGER: "Có mức kích hoạt mới",
    BASE_UNCONFIRMED: "Nền giá chưa được xác nhận",
    DISTRIBUTION_OR_BREAKDOWN_WITH_DETERIORATION: "Phân phối hoặc phá vỡ kèm suy yếu",
    CONSTRUCTIVE_TREND_NO_FRESH_ENTRY: "Xu hướng tích cực nhưng chưa có điểm vào mới",
    EARLY_REVERSAL_AWAITING_HIGHER_LOW: "Đảo chiều sớm, chờ đáy sau cao hơn",
    DISTRIBUTION_RISK_NO_FRESH_ENTRY: "Rủi ro phân phối — không mở vị thế mới",
    PARTICIPATION_CONTRADICTION_NARROWS_ENTRY: "Mức tham gia mâu thuẫn, thu hẹp điều kiện vào",
    CONFIRMED_RETEST_ENTRY: "Kiểm định lại đã được xác nhận",
    FAILED_BREAKOUT_REBASE_REQUIRED: "Bứt phá thất bại — cần tạo nền lại",
    FAILED_BREAKOUT_WITH_DETERIORATION: "Bứt phá thất bại kèm nền tảng suy yếu",
    BEARISH_BREADTH_NARROWS_FRESH_ENTRY: "Thị trường chung suy yếu, thu hẹp điều kiện vào mới",
    // market context (context only, never a gate)
    DETERIORATING_BREADTH: "Độ rộng thị trường suy giảm",
    NARROW_LEADERSHIP: "Dẫn dắt ở nhóm hẹp",
    MARKET_BREADTH_DETERIORATING_BREADTH: "Độ rộng thị trường suy giảm",
    MARKET_REGIME_HEADWIND: "Thị trường chung là lực cản (chỉ là bối cảnh)",
    MARKET_REGIME_TAILWIND: "Thị trường chung hỗ trợ (chỉ là bối cảnh)",
    NO_QUALIFIED_ENTRY_TRIGGER: "Chưa có mức giá kích hoạt rõ ràng",
    NO_QUALIFIED_INVALIDATION_OR_ADVERSE_EVIDENCE: "Chưa có điều kiện vô hiệu hay bằng chứng bất lợi rõ ràng",
    QUALIFIED_INTEGRATED_INVALIDATION: "Đã có điều kiện rõ ràng để nhận biết khi nhận định sai",
    QUALIFIED_INTEGRATED_ENTRY_TRIGGER: "Đã có mức giá kích hoạt rõ ràng",
    OBSERVED_REFERENCE: "Đang theo dõi",
    NOT_ADMITTED: "Chưa đủ điều kiện",
    REFERENCE_CASE_NOT_MOST_PROBABLE: "Kịch bản tham chiếu là mốc để so sánh, không có nghĩa là khả năng xảy ra cao nhất",
    RESEARCH_ONLY_NOT_EXECUTION: "Chỉ để nghiên cứu, không phải lệnh giao dịch",
    PRICE_BASIS_UNVERIFIED_OR_MIXED: "Chuỗi giá dùng để tính chưa được kiểm chứng (có thể lẫn giá đã và chưa điều chỉnh)",
    UPWARD_INVALIDATION_RESOLVES_BEARISH_STRUCTURE_NOT_LONG_SETUP: "Vô hiệu theo chiều lên chỉ chấm dứt cấu trúc giảm, không tạo thiết lập mua",
    UNKNOWN_UNCALIBRATED: "Không ước tính xác suất",
    TECHNICAL_INVALIDATION_ALREADY_SOURCED_FROM_TACTICAL_CONFIRMATION_INVALIDATION_BOUNDARIES_VIA_TACTICAL_BEHAVIOR_CONTEXT: "Biên vô hiệu kỹ thuật đã nằm trong điều kiện xác nhận/vô hiệu kỹ thuật",
    STATE_HAS_NO_DIRECTIONAL_THESIS_TO_CONFIRM_OR_INVALIDATE: "Hiện chưa có nhận định theo một hướng nào nên chưa có mốc vô hiệu",
    ENTRY_STATE_TECHNICALLY_INELIGIBLE_NO_RETAINED_BOUNDARY: "Trạng thái kỹ thuật chưa đủ điều kiện, chưa có biên được giữ lại",
    // financial analysis
    FA_V2_CAPITAL_EFFICIENCY_UNAVAILABLE: "Chưa có dữ liệu hiệu quả sử dụng vốn",
    FA_V2_DEBT_EVIDENCE_UNAVAILABLE: "Chưa có bằng chứng về nợ",
    FA_V2_CASH_CONVERSION_PROXY_NOT_READY: "Chỉ số chuyển đổi tiền mặt chưa sẵn sàng",
    FA_V2_BALANCE_SHEET_STRENGTHENING: "Bảng cân đối kế toán củng cố",
    SECTOR_LEADERSHIP_LEADING: "Ngành đang dẫn dắt",
    MISSING_SAME_NATIVE_PERIOD_SCOPE_SERIES: "Thiếu chuỗi dữ liệu cùng kỳ và phạm vi",
    KBS_PERIOD_IDENTITY_UNVERIFIED: "Chưa xác minh được số liệu của một nguồn thuộc đúng kỳ nào",
    MISSING_STANDALONE_QUARTER_CFO: "Thiếu dòng tiền kinh doanh quý riêng lẻ",
    FUNDAMENTAL_FEATURE_STORE_ABSENT: "Chưa có kho chỉ tiêu nền tảng",
    MISSING_COMPATIBLE_POINT_IN_TIME_SERIES: "Thiếu chuỗi số dư thời điểm tương thích",
    MISSING_COMPATIBLE_STANDALONE_QUARTER_SERIES: "Thiếu chuỗi quý riêng lẻ tương thích",
    GENERIC_CORPORATE_FEATURE_NOT_APPLICABLE: "Chỉ tiêu doanh nghiệp chung không áp dụng",
    MISSING_STANDALONE_QUARTER_EARNINGS: "Thiếu lợi nhuận quý riêng lẻ",
    MISSING_COMPATIBLE_FLOW_INPUT: "Thiếu dữ liệu dòng tương thích",
    MISSING_SAME_PROVIDER_CFO_AND_NET_INCOME: "Thiếu dòng tiền kinh doanh và lợi nhuận cùng nguồn",
    MISSING_STANDALONE_NET_INCOME: "Thiếu lợi nhuận quý riêng lẻ",
    MISSING_STANDALONE_OPERATING_CASH_FLOW: "Thiếu dòng tiền kinh doanh quý riêng lẻ",
    MISSING_SAME_PROVIDER_SAME_QUARTER_PRIOR_YEAR_FCF_PROXY_INPUTS: "Thiếu dữ liệu dòng tiền tự do cùng quý năm trước",
    MISSING_SAME_PROVIDER_TICKER_PERIOD_SECURITIES_COMPONENT_PAIR: "Thiếu cặp số liệu công ty chứng khoán cùng nguồn",
    MISSING_SAME_PROVIDER_TICKER_PERIOD_BANK_COMPONENT_PAIR: "Thiếu cặp số liệu ngân hàng cùng nguồn",
    MISSING_COMPATIBLE_SAME_QUARTER_PRIOR_YEAR_LOAN_BALANCE: "Thiếu dư nợ cho vay cùng quý năm trước",
    MISSING_PROVIDER_DERIVED_NET_INTEREST_MARGIN_OBSERVATION: "Thiếu quan sát biên lãi ròng từ nhà cung cấp",
    MISSING_PRIOR_YEAR_TTM_WINDOW: "Thiếu cửa sổ 12 tháng của năm trước",
    ISSUER_NOT_BANK: "Không phải ngân hàng",
    ISSUER_NOT_SECURITIES: "Không phải công ty chứng khoán",
    ENTITY_TYPE_NOT_SUPPORTED_THIS_MILESTONE: "Loại hình doanh nghiệp chưa được hỗ trợ",
    FEATURE_STORE_RESEARCH_PROXY: "Số liệu tham khảo tính từ dữ liệu nhà cung cấp",
    BLOCKED_BY_EVIDENCE: "Bị chặn do thiếu bằng chứng",
    PARENT_PROFIT_NOT_QUALIFIED: "Lợi nhuận thuộc cổ đông công ty mẹ chưa đủ điều kiện",
    INDUSTRIAL_FINANCIAL_ANALYSIS: "Phân tích tài chính doanh nghiệp phi tài chính",
    OTHER_FINANCIAL_LIMITED_ANALYSIS: "Phân tích giới hạn cho tổ chức tài chính",
    UNCLASSIFIED_GENERIC_FINANCIAL_ANALYSIS: "Phân tích chung, chưa phân loại",
    POSITIVE_NET_WORKING_CAPITAL: "Vốn lưu động ròng dương",
    NEGATIVE_NET_WORKING_CAPITAL: "Vốn lưu động ròng âm",
    WORKING_CAPITAL_IMPROVING: "Vốn lưu động cải thiện",
    WORKING_CAPITAL_WORSENING: "Vốn lưu động xấu đi",
    WORKING_CAPITAL_UNAVAILABLE: "Chưa có dữ liệu vốn lưu động",
    CURRENT_RATIO_IMPROVING: "Hệ số thanh toán hiện hành cải thiện",
    CURRENT_RATIO_WORSENING: "Hệ số thanh toán hiện hành xấu đi",
    STRENGTHENING: "Củng cố",
    WORSENING: "Xấu đi",
    WEAKENING: "Suy yếu",
    HEALTHY: "Lành mạnh",
    WEAK: "Yếu",
    CASH_QUALITY_UNAVAILABLE: "Chưa có dữ liệu chất lượng dòng tiền",
    POSITIVE_CFO: "Dòng tiền kinh doanh dương",
    NEGATIVE_CFO: "Dòng tiền kinh doanh âm",
    BLOCKED_INCOMPATIBLE: "Bị chặn do không tương thích",
    POINT_IN_TIME_TRAJECTORY_COMPATIBLE: "Tương thích theo quỹ đạo số dư thời điểm",
    SAME_NATIVE_SERIES_RESEARCH_COMPATIBLE: "Cùng chuỗi gốc, tương thích cho nghiên cứu",
    OBSERVED_EQUITY_ASSETS_DETERIORATING: "Tỷ lệ vốn chủ/tài sản đang suy giảm",
    OBSERVED_CASH_CONVERSION_WEAK: "Chuyển đổi tiền mặt yếu",
    EQUITY_ASSETS_DETERIORATION_WATCH: "Theo dõi suy giảm tỷ lệ vốn chủ/tài sản",
    CASH_CONVERSION_DETERIORATION_WATCH: "Theo dõi suy giảm chuyển đổi tiền mặt",
    BALANCE_SHEET: "Bảng cân đối kế toán",
    CASH_CONVERSION: "Chuyển đổi tiền mặt",
    // valuation
    RESEARCH_USABLE: "Dùng được cho nghiên cứu",
    PB_NOT_MEANINGFUL: "P/B không có ý nghĩa",
    ENTITY_CLASS_UNRESOLVED: "Chưa xác định loại hình doanh nghiệp",
    PROVIDER_RESEARCH_NOT_AUTHORIZED_FOR_ABSOLUTE_VALUATION_INPUTS: "Dữ liệu nhà cung cấp chưa được phép dùng cho định giá tuyệt đối",
    ebitda_not_ready: "EBITDA chưa sẵn sàng",
    PRICE_SESSION_MISSING: "Thiếu giá của phiên",
    price_basis_unknown_and_unverified_universe_wide: "Cơ sở giá chưa xác định và chưa được kiểm chứng",
    share_count_not_evidenced_by_any_retained_provider_line: "Số cổ phiếu chưa có bằng chứng từ nguồn",
    "unusable_term:cash_and_cash_equivalents": "Không dùng được khoản tiền và tương đương tiền",
    "unusable_term:total_interest_bearing_debt": "Không dùng được khoản tổng nợ vay chịu lãi",
    BOOK_EQUITY_UNAVAILABLE: "Chưa có vốn chủ sở hữu sổ sách",
    BOOK_EQUITY_PERIOD_STALE: "Kỳ vốn chủ sở hữu đã cũ",
    negative_or_zero_ebitda_denominator: "EBITDA âm hoặc bằng 0",
    NON_POSITIVE_BOOK_EQUITY: "Vốn chủ sở hữu không dương",
    OFFICIAL_QUALIFIED_FINANCIAL_INPUT_UNAVAILABLE: "Chưa có đầu vào tài chính chính thức đủ điều kiện",
    FINANCIAL_VALUE_SCALE_NOT_CANONICAL_FOR_CURRENT_VALUATION: "Đơn vị số liệu tài chính chưa chuẩn hóa cho định giá",
    conflicted_input_fact: "Dữ kiện đầu vào mâu thuẫn",
    OFFICIAL_REPORTED_PERIOD_INPUT_NOT_ADMITTED: "Số liệu báo cáo chính thức của kỳ này chưa đủ điều kiện sử dụng",
    PRICE_PROVIDER_REJECTED: "Nguồn giá bị từ chối",
    CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION: "Chưa chứng minh số cổ phiếu lưu hành đến phiên giá",
    STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS: "Số cổ phiếu có thể đã cũ do sự kiện doanh nghiệp",
    missing_explicit_official_ex_date_on_share_relevant_event: "Thiếu ngày giao dịch không hưởng quyền chính thức",
    PRICE_FINANCIAL_CURRENCY_MISMATCH_NO_FX_CONVERSION_CONTRACT: "Lệch đơn vị tiền tệ giữa giá và báo cáo tài chính",
    CALCULATION_READINESS_PERIOD_STALE: "Kỳ dữ liệu tính toán đã cũ",
    POSITIVE_DENOMINATOR_REQUIRED: "Chỉ tính được khi giá trị dùng để chia lớn hơn 0",
    STATEMENT_SCOPE_UNKNOWN_NOT_PEER_COMPARABLE: "Chưa rõ phạm vi báo cáo — không đối sánh được",
    BELOW_MIN_COHORT_MEMBERS: "Nhóm đối sánh dưới số thành viên tối thiểu",
    INCOMPATIBLE_OR_UNAVAILABLE_BASIS: "Cơ sở không tương thích hoặc chưa có",
    INTRINSIC_VALUE_METHOD_NOT_ADMITTED: "Chưa có phương pháp đủ tin cậy để tính giá trị hợp lý",
    NO_VALUATION_METHOD_AVAILABLE: "Chưa có phương pháp định giá",
    RESEARCH_METHODS_AVAILABLE_NOT_PEER_QUALIFIED: "Có phương pháp nghiên cứu nhưng chưa đủ điều kiện đối sánh",
    PEER_RELATIVE_QUALIFIED: "Đối sánh tương đối đủ điều kiện nghiên cứu",
    CURRENT_SHARE_RESEARCH_PROXY: "Tính theo số cổ phiếu hiện tại (tham khảo)",
    PROVIDER_VALUATION_PROXY: "Định giá của nhà cung cấp, chỉ dùng nghiên cứu",
    TTM_SUM: "12 tháng gần nhất",
    POINT_IN_TIME_BALANCE_SHEET: "Số dư mới nhất",
    EXISTING_CURRENT_VALUATION_METHOD: "Phương pháp định giá hiện hành",
    UNVERIFIED_RESEARCH_PRICE: "giá nghiên cứu chưa kiểm chứng",
    RETURN_RATIO: "tỷ suất",
    // technical / triggers
    SIGNAL_VELOCITY_ARTIFACT_NOT_SUPPLIED_OR_UNSUPPORTED_CONTRACT: "Chưa có dữ liệu xu hướng tín hiệu nhiều phiên cho mã này",
    BELOW_TRIGGER: "Dưới mức kích hoạt",
    APPROACHING: "Đang tiến gần mức kích hoạt",
    PIVOT_BREAKOUT_TRIGGER: "Kích hoạt khi vượt đỉnh xoay",
    NO_TRIGGER: "Không có mức kích hoạt",
    CONFIRMED_BOS_TRIGGER: "Kích hoạt khi phá cấu trúc đã xác nhận",
    RETEST_BROKEN_PIVOT: "Kiểm định lại đỉnh xoay đã vượt",
    CONFIRMED_SWING_LOW_BY_RULE_OR_V1_SUPPORT_FALLBACK: "Đáy gần nhất đã được xác nhận (hoặc vùng hỗ trợ)",
    CONFIRMED_SWING_HIGH_BY_RULE_OR_V1_RESISTANCE_FALLBACK: "Đỉnh gần nhất đã được xác nhận (hoặc vùng kháng cự)",
    MULTI_SIGNAL_RULE_NOT_REDUCED_TO_A_SINGLE_THRESHOLD: "Quy tắc nhiều tín hiệu, không quy về một ngưỡng",
    NO_RETAINED_NEXT_SESSION_EXTENSION_THRESHOLD: "Chưa có ngưỡng mở rộng cho phiên kế tiếp",
    DISJUNCTIVE_CONFIRMATION_NOT_A_SINGLE_FIXED_BOUNDARY: "Xác nhận theo nhiều nhánh, không phải một biên cố định",
    BELOW_TO_INVALIDATE: "Vô hiệu nếu xuống dưới",
    ABOVE_TO_INVALIDATE: "Vô hiệu nếu vượt lên trên",
    SECTOR_LEADING: "Ngành dẫn dắt",
    SECTOR_WEAKENING: "Ngành suy yếu",
    // corporate events
    CASH_DIVIDEND: "Cổ tức tiền mặt",
    STOCK_DIVIDEND: "Cổ tức cổ phiếu",
    AGM: "Đại hội cổ đông",
    BONUS: "Cổ phiếu thưởng",
    RIGHTS: "Quyền mua",
    OTHER: "Sự kiện khác",
    POSITIVE_CATALYST: "Chất xúc tác tích cực",
    INELIGIBLE: "Không đủ điều kiện làm chất xúc tác",
    NEUTRAL_INFORMATION: "Thông tin trung tính",
    RECENT: "Gần đây",
    UPCOMING: "Sắp diễn ra",
    PAST: "Đã qua",
    EX_DATE_TODAY: "Ngày không hưởng quyền là hôm nay",
    // public thesis focus cards (history)
    LONG_TERM_INVESTOR: "Góc nhìn dài hạn",
    SHORT_TERM_INVESTOR: "Góc nhìn ngắn hạn",
    CONTESTED: "Đang có bằng chứng trái chiều",
    ADVERSE: "Bất lợi",
    NOT_CONFIRMED: "Chưa xác nhận",
    SUPPORTIVE: "Ủng hộ",
    BUILT: "Đầy đủ",
    PARTIAL: "Một phần",
    // published contract blocked outputs
    NOT_EMITTED: "Không đưa ra",
    RANKING_PROHIBITED: "Cấm xếp hạng",
    FORECAST_PROHIBITED: "Cấm dự báo xác suất",
    SCORING_PROHIBITED: "Cấm chấm điểm",
    backtest_or_pit_outcome: "Kết quả kiểm định quá khứ",
    ordinal_rank: "Xếp hạng thứ tự",
    portfolio_optimization: "Tối ưu hóa danh mục",
    probability_of_success: "Xác suất thành công",
    target_price: "Giá mục tiêu",
    universal_score: "Điểm tổng hợp",
  });

  const FEATURE_LABELS = Object.freeze({
    assets_yoy: "Tổng tài sản (so cùng kỳ)", bank_cir: "Tỷ lệ chi phí/thu nhập (CIR)", bank_ldr: "Tỷ lệ cho vay/huy động (LDR)",
    bank_loan_growth: "Tăng trưởng cho vay", bank_nim_provider_proxy: "Biên lãi ròng (NIM)", bank_npl_ratio: "Tỷ lệ nợ xấu (NPL)",
    bank_provision_coverage: "Tỷ lệ bao phủ dự phòng", brokerage_revenue_mix: "Cơ cấu doanh thu môi giới", cash_to_assets: "Tiền / Tổng tài sản",
    cash_yoy: "Tiền (so cùng kỳ)", cfo_to_net_income: "Dòng tiền kinh doanh / Lợi nhuận", cfo_to_net_income_ttm: "Dòng tiền kinh doanh / Lợi nhuận (12 tháng)",
    current_ratio: "Hệ số thanh toán hiện hành", current_ratio_direction: "Xu hướng hệ số thanh toán hiện hành", debt_to_assets: "Nợ / Tổng tài sản",
    debt_to_equity: "Nợ / Vốn chủ sở hữu", debt_to_equity_direction: "Xu hướng Nợ / Vốn chủ sở hữu", equity_to_assets: "Vốn chủ sở hữu / Tổng tài sản",
    equity_to_assets_direction: "Xu hướng Vốn chủ sở hữu / Tổng tài sản", equity_yoy: "Vốn chủ sở hữu (so cùng kỳ)", free_cash_flow_proxy: "Dòng tiền tự do (ước tính)",
    free_cash_flow_proxy_direction: "Xu hướng dòng tiền tự do", fvtpl_asset_intensity: "Tỷ trọng tài sản FVTPL", gross_margin: "Biên lợi nhuận gộp",
    gross_margin_direction: "Xu hướng biên lợi nhuận gộp", loan_interest_income_mix: "Cơ cấu thu nhập lãi cho vay", margin_lending_asset_intensity: "Tỷ trọng cho vay ký quỹ",
    mixed_provider_asset_turnover_proxy: "Vòng quay tài sản (nhiều nguồn)", mixed_provider_roa_proxy: "ROA (nhiều nguồn)", net_income_qoq: "Lợi nhuận (so quý trước)",
    net_income_same_quarter_yoy: "Lợi nhuận (so cùng quý năm trước)", net_income_sign: "Dấu của lợi nhuận", net_income_ttm: "Lợi nhuận 12 tháng",
    net_income_ttm_yoy: "Lợi nhuận 12 tháng (so cùng kỳ)", net_income_ytd_yoy: "Lợi nhuận lũy kế năm (so cùng kỳ)", net_margin: "Biên lợi nhuận ròng",
    net_margin_direction: "Xu hướng biên lợi nhuận ròng", net_working_capital: "Vốn lưu động ròng", net_working_capital_direction: "Xu hướng vốn lưu động ròng",
    operating_cash_flow_qoq: "Dòng tiền kinh doanh (so quý trước)", operating_cash_flow_same_quarter_yoy: "Dòng tiền kinh doanh (so cùng quý năm trước)",
    operating_cash_flow_sign: "Dấu của dòng tiền kinh doanh", operating_cash_flow_ttm: "Dòng tiền kinh doanh 12 tháng", operating_cash_flow_ttm_yoy: "Dòng tiền kinh doanh 12 tháng (so cùng kỳ)",
    pbt_margin: "Biên lợi nhuận trước thuế", profit_before_tax_qoq: "Lợi nhuận trước thuế (so quý trước)", profit_before_tax_same_quarter_yoy: "Lợi nhuận trước thuế (so cùng quý năm trước)",
    profit_before_tax_ttm: "Lợi nhuận trước thuế 12 tháng", profit_before_tax_ttm_yoy: "Lợi nhuận trước thuế 12 tháng (so cùng kỳ)", revenue_qoq: "Doanh thu (so quý trước)",
    revenue_same_quarter_yoy: "Doanh thu (so cùng quý năm trước)", revenue_ttm: "Doanh thu 12 tháng", revenue_ttm_yoy: "Doanh thu 12 tháng (so cùng kỳ)",
    revenue_ytd_yoy: "Doanh thu lũy kế năm (so cùng kỳ)", same_provider_asset_turnover_eop_proxy: "Vòng quay tài sản (tài sản cuối kỳ)", same_provider_roa: "ROA",
    same_provider_roa_avg_assets: "ROA (tài sản bình quân)", same_provider_roa_eop_proxy: "ROA (tài sản cuối kỳ)", same_provider_roe: "ROE",
    same_provider_roe_avg_equity: "ROE (vốn chủ bình quân)", same_provider_roe_eop_proxy: "ROE (vốn chủ cuối kỳ)", ttm_net_margin: "Biên lợi nhuận ròng 12 tháng",
    ttm_pbt_margin: "Biên lợi nhuận trước thuế 12 tháng",
    cash_and_cash_equivalents_pit_trajectory: "Quỹ đạo tiền và tương đương tiền", cash_earnings_alignment: "Mức khớp giữa tiền và lợi nhuận",
    net_income_same_period_yoy: "Lợi nhuận (so cùng kỳ)", net_income_ttm_sum: "Tổng lợi nhuận 12 tháng", operating_cash_flow_ttm_sum: "Tổng dòng tiền kinh doanh 12 tháng",
    profit_state: "Trạng thái lợi nhuận", revenue_same_period_yoy: "Doanh thu (so cùng kỳ)", revenue_ttm_sum: "Tổng doanh thu 12 tháng",
    roa_eop_proxy: "ROA (tài sản cuối kỳ)", roe_eop_proxy: "ROE (vốn chủ cuối kỳ)", shareholders_equity_pit_trajectory: "Quỹ đạo vốn chủ sở hữu",
    total_assets_pit_trajectory: "Quỹ đạo tổng tài sản",
    balance_sheet_state: "Bảng cân đối kế toán", bank_asset_quality_state: "Chất lượng tài sản ngân hàng", bank_efficiency_state: "Hiệu quả hoạt động ngân hàng",
    bank_funding_state: "Huy động vốn ngân hàng", brokerage_mix_trajectory_state: "Cơ cấu doanh thu môi giới", capital_efficiency_state: "Hiệu quả sử dụng vốn",
    cash_conversion_state: "Chuyển đổi tiền mặt", current_ratio_trajectory_state: "Hệ số thanh toán hiện hành", earnings_turnaround_state: "Chuyển biến lợi nhuận",
    free_cash_flow_proxy_direction_state: "Dòng tiền tự do", fvtpl_asset_intensity_trajectory_state: "Tài sản FVTPL", gross_margin_trajectory_state: "Biên lợi nhuận gộp",
    growth_state: "Tăng trưởng", leverage_state: "Đòn bẩy tài chính", margin_lending_intensity_trajectory_state: "Cho vay ký quỹ", margin_state: "Biên lợi nhuận",
    profitability_state: "Khả năng sinh lời", resilience_state: "Sức chống chịu", working_capital_state: "Vốn lưu động", working_capital_trajectory_state: "Xu hướng vốn lưu động",
    balance_sheet: "Bảng cân đối kế toán", cash_quality: "Chất lượng dòng tiền", leverage: "Đòn bẩy", margin: "Biên lợi nhuận", profitability: "Khả năng sinh lời",
  });

  // The financial-analysis evidence sentences are a small fixed set of Producer templates
  // ("<TICKER>: <template>"). Each is shown in Vietnamese with the original kept as a tooltip;
  // an unseen template is shown verbatim and marked as the Producer's original wording.
  const FA_TEXT_LABELS = Object.freeze({
    "positive net working capital": "Vốn lưu động ròng dương",
    "negative net working capital": "Vốn lưu động ròng âm",
    "equity/assets strengthening": "Tỷ lệ vốn chủ sở hữu / tổng tài sản củng cố",
    "leverage improving alongside working capital improving": "Đòn bẩy cải thiện cùng vốn lưu động cải thiện",
    "leverage worsening alongside working capital worsening": "Đòn bẩy xấu đi cùng vốn lưu động xấu đi",
    "leverage worsening despite positive net working capital": "Đòn bẩy xấu đi dù vốn lưu động ròng dương",
    "CFO/net-income proxy is positive": "Dòng tiền kinh doanh / lợi nhuận (ước tính) dương",
    "CFO/net-income proxy is weak": "Dòng tiền kinh doanh / lợi nhuận (ước tính) yếu",
  });
  function faTextItem(text, ticker, polarity, period, source) {
    const body = ticker && String(text).startsWith(`${ticker}:`) ? String(text).slice(ticker.length + 1).trim() : String(text);
    const known = FA_TEXT_LABELS[body];
    return item("PRODUCER_INFERENCE", "business", known || text, { polarity, period, source: known ? "Phân tích tài chính" : `${source} (mô tả gốc)`, verbatim: !known, originalText: text });
  }

  const AXIS_LABELS = Object.freeze({
    catalyst: "Sự kiện doanh nghiệp", downside_invalidation: "Điều kiện vô hiệu", fundamental: "Nền tảng doanh nghiệp", liquidity: "Thanh khoản",
    market_sector: "Thị trường & ngành", tactical: "Kỹ thuật", valuation: "Định giá", valuation_share_basis: "Cơ sở số cổ phiếu định giá",
  });

  const VALUATION_METHOD_LABELS = Object.freeze({
    "P/E": "P/E", "P/E_TTM": "P/E · 12 tháng gần nhất", "P/E_REPORTED_PERIOD": "P/E · kỳ báo cáo", "P/S": "P/S", "P/S_TTM": "P/S · 12 tháng gần nhất",
    "P/S_REPORTED_PERIOD": "P/S · kỳ báo cáo", "P/B": "P/B", "P/B_CURRENT_RESEARCH": "P/B · nghiên cứu hiện tại", "P/B_OFFICIAL_RESEARCH": "P/B · nghiên cứu chính thức",
    "EV/EBITDA": "EV/EBITDA", "EV/EBITDA_CALC_READY": "EV/EBITDA · khả năng tính", "EV/Sales": "EV/Doanh thu", market_cap: "Vốn hóa",
  });

  // Placeholder labels value-format.js returns for a code it does not know. Treated as unknown.
  const PLACEHOLDER_LABELS = new Set(["", "Chưa xác định", "Điều kiện kỹ thuật", "Xem chi tiết kỹ thuật"]);

  // Returns { raw, label, known }. Never returns a bare code as the visible label.
  function codeLabel(code, domain) {
    const raw = code === null || code === undefined ? "" : String(code).trim();
    if (!raw) return { raw: "", label: "Chưa có dữ liệu", known: false };
    if (Object.prototype.hasOwnProperty.call(WB_LABELS, raw)) return { raw, label: WB_LABELS[raw], known: true };
    const vf = getValueFormat();
    if (vf) {
      if (domain && typeof vf.formatDomainState === "function") {
        const f = vf.formatDomainState(raw, domain);
        if (f.known && f.label !== raw && !PLACEHOLDER_LABELS.has(f.label)) return { raw, label: f.label, known: true };
      }
      if (typeof vf.formatKnownLabel === "function") {
        const label = vf.formatKnownLabel(raw, domain || "rule_condition");
        if (label !== raw && !PLACEHOLDER_LABELS.has(label)) return { raw, label, known: true };
      }
    }
    if (/^\d{4}(?:-(?:Q[1-4]|H[12]|\d{2}-\d{2}))?$/.test(raw)) return { raw, label: raw, known: true };
    // Valuation reason/limitation codes share one Vietnamese vocabulary with the coverage panel.
    const vc = getValuationCoverage();
    if (vc && typeof vc.mapCodeLabel === "function") {
      const mapped = vc.mapCodeLabel(raw, "reason");
      if (mapped && mapped.known) return { raw, label: mapped.label, known: true };
    }
    return { raw, label: "Điều kiện dữ liệu chưa có nhãn tiếng Việt", known: false };
  }
  function featureLabel(id) {
    const raw = String(id || "");
    return FEATURE_LABELS[raw] || AXIS_LABELS[raw] || "Chỉ tiêu tài chính khác";
  }
  function axisLabel(axis) {
    const raw = String(axis || "");
    if (AXIS_LABELS[raw]) return AXIS_LABELS[raw];
    const vf = getValueFormat();
    const label = vf && typeof vf.formatAxisLabel === "function" ? vf.formatAxisLabel(raw) : "";
    return label && label !== raw ? label : "Trục dữ liệu khác";
  }
  function methodLabel(id) {
    if (VALUATION_METHOD_LABELS[id]) return VALUATION_METHOD_LABELS[id];
    const vc = getValuationCoverage();
    const mapped = vc && typeof vc.mapCodeLabel === "function" ? vc.mapCodeLabel(id, "method") : null;
    return mapped && mapped.known ? mapped.label : "Phương pháp định giá khác";
  }

  // Polarity of a Producer code, read from the code's own wording. Adverse wording wins so an
  // adverse fact can never be shown as support.
  function codePolarity(code) {
    const raw = String(code || "").toUpperCase();
    if (!raw) return "neutral";
    if (/(^|_)(ADVERSE|DETERIORAT\w*|RISK|BREAKDOWN|EXPENSIVE|WEAK\w*|WORSEN\w*|NEGATIVE|VETO|DOWNTREND|DISTRIBUTION|FAILED|FAILURE|CONTRADICT\w*)(_|$)/.test(raw)) return "adverse";
    if (/^(NOT|NO|NON|UN)_/.test(raw)) return "neutral";
    if (/(^|_)(STRENGTHEN\w*|IMPROV\w*|LEADING|ATTRACTIVE|CONSTRUCTIVE|POSITIVE|HEALTHY|UPTREND|SUPPORTIVE)(_|$)/.test(raw)) return "constructive";
    return "neutral";
  }
  function textPolarity(text) {
    const s = String(text || "").toLowerCase();
    if (/(worsen|deteriorat|weak|negative|declin)/.test(s)) return "adverse";
    if (/(strengthen|improv|positive|healthy)/.test(s)) return "constructive";
    return "neutral";
  }

  // Which business dimension a Producer reason code speaks to. Used only to group evidence so a
  // technical reason is never presented as evidence about the business.
  function reasonDimension(code) {
    const raw = String(code || "").toUpperCase();
    if (/^FA_V2|CASH_CONVERSION|BALANCE_SHEET|EQUITY_ASSETS|DEBT_EVIDENCE/.test(raw)) return "business";
    if (/TACTICAL|TECHNICAL|BREAKOUT|BREAKDOWN|PRICE_VOLUME|MOMENTUM|TREND|DISTRIBUTION|RETEST|PIVOT|REVERSAL|BASE_/.test(raw)) return "technical";
    if (/FUNDAMENTAL|EARNINGS|PROFIT|MARGIN|REVENUE/.test(raw)) return "business";
    if (/RELATIVE_RESEARCH|VALUATION/.test(raw)) return "valuation";
    if (/SECTOR|MARKET|BREADTH|LEADERSHIP/.test(raw)) return "market";
    if (/CATALYST|EVENT/.test(raw)) return "catalyst";
    return "other";
  }
  const DIMENSIONS = Object.freeze({
    technical: { label: "Kỹ thuật & giá", caveat: "Bằng chứng kỹ thuật và giá — không xác lập chất lượng doanh nghiệp." },
    market: { label: "Thị trường & ngành", caveat: "Bối cảnh thị trường/ngành — không phải bằng chứng về doanh nghiệp." },
    business: { label: "Doanh nghiệp & tài chính", caveat: "Bằng chứng tài chính theo kỳ báo cáo đã nêu." },
    valuation: { label: "Định giá", caveat: "Nhãn định giá tương đối chỉ dùng cho nghiên cứu, không phải giá trị hợp lý." },
    catalyst: { label: "Sự kiện doanh nghiệp", caveat: "Sự kiện theo nguồn công bố; không suy ra tác động giá." },
    other: { label: "Khác", caveat: "" },
  });

  // Visible separation of what kind of statement each item is.
  const EVIDENCE_KINDS = Object.freeze({
    SOURCE_FACT: { label: "Số liệu có nguồn công bố", cls: "source" },
    PRODUCER_INFERENCE: { label: "Đánh giá từ dữ liệu", cls: "inference" },
    CONDITIONAL: { label: "Điều kiện tương lai", cls: "conditional" },
    RESEARCH_ONLY: { label: "Số liệu tham khảo", cls: "research" },
    HISTORICAL: { label: "Thông tin quá khứ", cls: "historical" },
    MISSING: { label: "Chưa có dữ liệu", cls: "gap" },
    STALE: { label: "Số liệu cũ", cls: "gap" },
    BLOCKED: { label: "Chưa tính được", cls: "gap" },
    INCOMPATIBLE: { label: "Không khớp kỳ/nguồn", cls: "gap" },
    LIMITATION: { label: "Giới hạn sử dụng", cls: "gap" },
    HUMAN_NOTE: { label: "Ghi chú của bạn", cls: "note" },
  });
  const GAP_KINDS = new Set(["MISSING", "STALE", "BLOCKED", "INCOMPATIBLE", "LIMITATION"]);

  function kindBadgeHtml(kind) {
    const k = EVIDENCE_KINDS[kind] || EVIDENCE_KINDS.PRODUCER_INFERENCE;
    return `<span class="wb-kind wb-kind-${k.cls}" data-evidence-kind="${h(kind)}">${h(k.label)}</span>`;
  }
  function codeHtml(code, domain) {
    const l = codeLabel(code, domain);
    return `<span data-code="${h(l.raw)}" title="${h(l.raw)}"${l.known ? "" : ' data-unlabeled="true"'}>${h(l.label)}</span>`;
  }
  function toneFor(polarity) { return polarity === "adverse" ? "adverse" : polarity === "constructive" ? "constructive" : "neutral"; }
  function pillHtml(code, domain, toneOverride) {
    const l = codeLabel(code, domain);
    const vf = getValueFormat();
    const tone = toneOverride || (vf && typeof vf.getSemanticTone === "function" ? vf.getSemanticTone(l.raw || "UNAVAILABLE", domain) : "neutral");
    return `<span class="cockpit-state tone-${h(tone)}" data-state="${h(l.raw)}" title="${h(l.raw)}">${h(l.label)}</span>`;
  }

  function formatNumber(value, digits) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "";
    return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: digits === undefined ? 2 : digits }).format(value);
  }
  function featureValueText(id, value) {
    if (typeof value !== "number" || !Number.isFinite(value)) return "";
    const key = String(id || "");
    if (/current_ratio$|debt_to_equity$|turnover/.test(key)) return `${formatNumber(value, 2)} lần`;
    if (/yoy|qoq|margin|_to_assets|roa|roe|growth|mix|intensity|ldr|cir|npl|nim|coverage|trajectory|cfo_to/.test(key)) return `${formatNumber(value * 100, 1)}%`;
    return `${formatNumber(value, 2)} (đơn vị chưa công bố)`;
  }

  // ---------------------------------------------------------------------------------------
  // Dossier adapter
  // ---------------------------------------------------------------------------------------
  function item(kind, dimension, labelText, extra) {
    return Object.assign({ kind, dimension: dimension || "other", label: labelText }, extra || {});
  }
  function codeItem(kind, code, extra) {
    const l = codeLabel(code, (extra && extra.domain) || "rule_condition");
    return item(kind, (extra && extra.dimension) || reasonDimension(code), l.label, Object.assign({ raw: l.raw, polarity: codePolarity(code) }, extra || {}));
  }
  function dedupeItems(items) {
    const seen = new Set();
    return items.filter((it) => {
      const key = `${it.kind}|${it.raw || ""}|${it.label}|${it.detail || ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function entityClassOf(card) {
    const c = obj(card);
    const fa = obj(obj(obj(c.why).financial_analysis).compact);
    const raw = str(obj(c.fundamental).entity_type) || str(obj(c.valuation).entity_class) || str(fa.issuer_type);
    return raw ? raw.toLowerCase() : "unknown";
  }
  function industryOf(sectorRaw) {
    const raw = str(sectorRaw);
    const parts = raw.split("|").map((p) => p.trim()).filter(Boolean);
    if (parts[0] === "PROVIDER_DESCRIPTIVE_CLASSIFICATION" && parts.length >= 3) return parts[parts.length - 1];
    return "";
  }
  function sectorDisplay(sectorRaw) {
    const vf = getValueFormat();
    if (vf && typeof vf.formatSectorLineage === "function") return vf.formatSectorLineage(sectorRaw).label;
    return industryOf(sectorRaw) || "Chưa phân loại ngành";
  }

  function postureBlock(c) {
    const pres = getCardPresentation();
    const conditionClass = str(c.posture_condition_class);
    const ev = str(c.evidence_currency);
    return {
      raw: c.research_action_posture || null,
      label: pres ? pres.actionPostureLabel(c) : (c.research_action_posture || "Chưa có dữ liệu"),
      html: pres ? pres.actionPostureHtml(c) : h(c.research_action_posture || ""),
      evidenceCurrencyRaw: ev || null,
      evidenceCurrencyHtml: pres ? pres.evidenceCurrencyHtml(ev) : h(ev),
      evidenceCurrencyClass: pres ? pres.evidenceCurrencyClass(ev) : "UNKNOWN",
      conditionClass: conditionClass ? codeLabel(conditionClass) : null,
      policyVersion: str(c.research_action_policy_version) || null,
      positionState: str(obj(c.position_context).position_state) || "UNKNOWN_POSITION_NOT_SUPPLIED",
      positionConditional: Boolean(obj(c.action_presentation).position_conditional),
      secondaryScreen: c.research_stance ? codeLabel(c.research_stance, "research_stance") : null,
      priority: obj(c.opportunity_priority).research_priority_tier ? codeLabel(obj(c.opportunity_priority).research_priority_tier, "opportunity_priority") : null,
      reasons: arr(obj(c.why).deterministic_reasons).filter((r) => typeof r === "string").map((r) => codeItem("PRODUCER_INFERENCE", r, { source: "Lý do của trạng thái hiện tại" })),
    };
  }

  function strategyBlock(c) {
    const scen = obj(c.conditional_scenarios);
    const cases = ["base", "bull", "bear"].filter((k) => obj(scen[k]).case_status).map((k) => {
      const s = obj(scen[k]);
      return {
        case: k,
        caseLabel: k === "base" ? "Kịch bản tham chiếu" : k === "bull" ? "Kịch bản tích cực" : "Kịch bản bất lợi",
        status: codeLabel(s.case_status, "evidence_state"),
        reason: s.reason_code ? codeLabel(s.reason_code) : null,
        probability: codeLabel(s.probability_status || "UNKNOWN_UNCALIBRATED"),
        actionable: s.is_actionable === true,
      };
    });
    return {
      entryState: c.entry_state || null,
      entryAction: c.entry_action || null,
      readiness: c.research_stance_readiness || null,
      setupTags: arr(c.setup_tags).filter((t) => typeof t === "string"),
      scenarios: cases,
      scenarioLimitations: arr(scen.limitations).filter((t) => typeof t === "string").map((t) => codeLabel(t)),
      targetPriceStatus: scen.official_target_price_status || "NOT_EMITTED",
      probabilityStatus: scen.probability_status || "NOT_EMITTED",
    };
  }

  function evidenceBlock(c) {
    const why = obj(c.why);
    const ct = obj(c.counter_thesis);
    const fa = obj(obj(why.financial_analysis).compact);
    const faPeriod = str(fa.as_of_financial_period) || str(obj(c.fundamental).source_period);
    const sv = obj(c.signal_velocity);
    const cat = obj(c.catalyst);
    const support = [];
    const counter = [];
    const neutral = [];
    const place = (it) => {
      if (it.polarity === "adverse") counter.push(it);
      else if (it.polarity === "constructive") support.push(it);
      else neutral.push(it);
    };
    arr(why.deterministic_reasons).filter((r) => typeof r === "string").forEach((r) => place(codeItem("PRODUCER_INFERENCE", r, { source: "Lý do của trạng thái hiện tại" })));
    arr(why.counterbalancing_context).filter((r) => typeof r === "string").forEach((r) => place(codeItem("PRODUCER_INFERENCE", r, { source: "Bối cảnh đối trọng" })));
    arr(obj(why.financial_analysis).supporting).filter((r) => typeof r === "string").forEach((r) => place(codeItem("PRODUCER_INFERENCE", r, { dimension: "business", period: faPeriod, source: "Phân tích tài chính" })));
    const ticker = str(c.ticker);
    arr(fa.deterministic_positive_evidence).filter((t) => typeof t === "string").forEach((t) => support.push(faTextItem(t, ticker, "constructive", faPeriod, "Phân tích tài chính")));
    arr(ct.key_counter_thesis).filter((r) => typeof r === "string").forEach((r) => counter.push(Object.assign(codeItem("PRODUCER_INFERENCE", r, { source: "Phản luận chính" }), { polarity: "adverse" })));
    arr(fa.negative_evidence).filter((t) => typeof t === "string").forEach((t) => counter.push(faTextItem(t, ticker, "adverse", faPeriod, "Phân tích tài chính")));
    arr(fa.conflicting_evidence).filter((t) => typeof t === "string").forEach((t) => counter.push(faTextItem(t, ticker, "adverse", faPeriod, "Bằng chứng tài chính trái chiều")));
    const ctFa = obj(ct.financial_analysis);
    arr(ctFa.counter_thesis).concat(arr(ctFa.current_financial_weakness)).filter((r) => typeof r === "string")
      .forEach((r) => counter.push(Object.assign(codeItem("PRODUCER_INFERENCE", r, { dimension: "business", period: faPeriod, source: "Điểm yếu tài chính hiện tại" }), { polarity: "adverse" })));
    arr(sv.independent_supporting_axes).filter((a) => typeof a === "string").forEach((a) => support.push(item("PRODUCER_INFERENCE", "technical", `Trục kỹ thuật ủng hộ: ${axisLabel(a)}`, { raw: a, polarity: "constructive", source: "Xu hướng tín hiệu" })));
    arr(sv.contradicting_axes).filter((a) => typeof a === "string").forEach((a) => counter.push(item("PRODUCER_INFERENCE", "technical", `Trục kỹ thuật mâu thuẫn: ${axisLabel(a)}`, { raw: a, polarity: "adverse", source: "Xu hướng tín hiệu" })));
    const eventItem = (e, polarity) => {
      const ev = obj(e);
      const label = `${codeLabel(ev.event_type).label}${ev.event_date ? ` · ${ev.event_date}` : ""} · ${codeLabel(ev.event_state).label}`;
      return item(ev.event_state === "PAST" ? "HISTORICAL" : "SOURCE_FACT", "catalyst", label, { raw: str(ev.event_type), polarity, knownAt: str(ev.known_at), source: codeLabel(ev.catalyst_class).label });
    };
    arr(cat.qualified_current_catalysts).forEach((e) => support.push(eventItem(e, "constructive")));
    arr(cat.adverse_events).forEach((e) => counter.push(eventItem(e, "adverse")));
    return { support: dedupeItems(support), counter: dedupeItems(counter), neutral: dedupeItems(neutral) };
  }

  // Adverse conditions are collected separately so they stay visible in the compact overview.
  function adverseBlock(c, evidence) {
    const out = [];
    const posture = str(c.research_action_posture);
    if (posture === "AVOID") out.push({ label: "Trạng thái hành động là Tránh: không mở vị thế mới", raw: posture });
    if (posture === "REDUCE") out.push({ label: "Trạng thái hành động là Giảm tỷ trọng (dành cho người đang nắm giữ)", raw: posture });
    if (posture === "HOLD_DO_NOT_ADD") out.push({ label: "Trạng thái hành động: nắm giữ nhưng không mua thêm", raw: posture });
    if (["BREAKDOWN_RISK", "DISTRIBUTION_RISK", "DOWNTREND"].includes(str(c.entry_state))) out.push({ label: `Xu hướng giá: ${codeLabel(c.entry_state, "tactical_state").label}`, raw: c.entry_state, dimension: "technical" });
    const cond = str(c.posture_condition_class);
    if (cond && codePolarity(cond) === "adverse") out.push({ label: codeLabel(cond).label, raw: cond, dimension: reasonDimension(cond) });
    const pres = getCardPresentation();
    const evClass = pres ? pres.evidenceCurrencyClass(c.evidence_currency) : "";
    if (evClass === "NO_CURRENT_EVIDENCE" || evClass === "LAST_TRADE_AS_OF") out.push({ label: pres.evidenceCurrencyLabel(c.evidence_currency), raw: str(c.evidence_currency) });
    const inv = obj(c.invalidation);
    if (str(obj(inv.technical).status) === "TRIGGERED") out.push({ label: "Dữ liệu ghi nhận điều kiện vô hiệu kỹ thuật đã xảy ra", dimension: "technical", raw: "TECHNICAL_INVALIDATION_TRIGGERED" });
    if (str(obj(inv.fundamental).status) === "TRIGGERED") out.push({ label: "Dữ liệu ghi nhận điều kiện vô hiệu về nền tảng đã xảy ra", dimension: "business", raw: "FUNDAMENTAL_INVALIDATION_TRIGGERED" });
    if (str(obj(c.signal_velocity).overall_transition_state) === "DETERIORATING") out.push({ label: "Tín hiệu qua nhiều phiên đang suy yếu", raw: "DETERIORATING", dimension: "technical" });
    if (str(obj(c.official_research_scope).scope_bucket) === "OUTSIDE_CURRENT_OFFICIAL_RESEARCH_SCOPE") out.push({ label: "Mã nằm ngoài phạm vi nghiên cứu chính thức hiện hành", raw: "OUTSIDE_CURRENT_OFFICIAL_RESEARCH_SCOPE" });
    (evidence ? evidence.counter : []).forEach((it) => out.push({ label: it.label, raw: it.raw || "", verbatim: it.verbatim, dimension: it.dimension }));
    const seen = new Set();
    return out.filter((a) => { const k = a.label; if (seen.has(k)) return false; seen.add(k); return true; });
  }

  function technicalBlock(c) {
    const sv = obj(c.signal_velocity);
    const fp = obj(c.flow_price);
    const ms = obj(c.market_sector);
    const src = obj(ms.sector_relative_context);
    const liq = obj(c.liquidity);
    const ref = obj(c.reference_trigger);
    const price = [c.current_price, c.price, obj(c.tactical).current_price].find(hasValue);
    const priceRedacted = Boolean(c.value_redacted_for_public === true || obj(c.tactical).value_redacted_for_public === true || c.price_available === true);
    return {
      entryState: c.entry_state || null,
      entryAction: c.entry_action || null,
      setupTags: arr(c.setup_tags).filter((t) => typeof t === "string"),
      price: hasValue(price) ? price : null,
      priceRedacted,
      priceUnit: "giá nghiên cứu chưa kiểm chứng",
      signalVelocity: { state: sv.overall_transition_state || null, quality: sv.evidence_quality || null, reason: sv.reason_code ? codeLabel(sv.reason_code) : null, observations: typeof sv.valid_observation_count === "number" ? sv.valid_observation_count : null },
      flow: { relationship: fp.relationship || null, cohort: fp.cohort_membership || null, foreignFlow: fp.foreign_flow_state || null, persistence: fp.flow_persistence || null, latestSession: str(fp.latest_qualified_flow_session) || null },
      market: { breadth: ms.breadth_regime || null, leadership: src.leadership_state || null, marketBucket: src.market_relative_momentum_bucket || null, sectorBucket: src.sector_relative_momentum_bucket || null },
      liquidity: { readiness: liq.readiness || null, volume: hasValue(liq.current_session_volume) ? liq.current_session_volume : null, volumeRedacted: Boolean(liq.value_redacted_for_public === true), session: str(liq.source_session) || null, execution: liq.exact_execution_capacity_status || null },
      referenceLevel: hasValue(ref.trigger_level) ? ref.trigger_level : null,
      referenceLevelRedacted: Boolean(ref.value_redacted_for_public === true || ref.trigger_level_redacted_for_public === true),
    };
  }

  function featureRecord(id, ff) {
    const f = obj(ff);
    const ctx = obj(f.source_feature_context);
    const fitness = str(f.fitness);
    const reasons = arr(f.reason_codes).filter((r) => typeof r === "string");
    const value = typeof ctx.value === "number" ? ctx.value : (typeof f.value === "number" ? f.value : null);
    const redacted = Boolean(ctx.value_redacted_for_public === true || f.value_redacted_for_public === true);
    const providers = Array.from(new Set(arr(ctx.source_fact_refs).map((r) => str(obj(r).provider)).filter(Boolean)));
    const periods = Array.from(new Set(arr(ctx.period_identity).filter((p) => typeof p === "string")));
    return {
      id, label: featureLabel(id), fitness, reasons, value, redacted, valueText: featureValueText(id, value),
      periods, asOf: str(f.as_of_period), scope: arr(ctx.scope).filter((s) => typeof s === "string"), method: str(ctx.method),
      providers, factRefCount: arr(ctx.source_fact_refs).length, notApplicable: fitness === "NOT_APPLICABLE",
      ready: /^READY/.test(fitness) && (value !== null || redacted),
      blocked: /BLOCKED/.test(fitness) || (!/^READY/.test(fitness) && fitness !== "NOT_APPLICABLE" && value === null && !redacted),
      mixedProvider: /^mixed_provider/.test(id) || providers.length > 1,
    };
  }

  function fundamentalsBlock(c) {
    const fu = obj(c.fundamental);
    const fa = obj(obj(obj(c.why).financial_analysis).compact);
    const entityClass = entityClassOf(c);
    const period = str(fa.as_of_financial_period) || str(fu.source_period) || null;
    const establishes = [];
    const unavailable = [];
    const unavailableStates = [];
    let notApplicableCount = 0;
    const isUnavailableState = (v) => !v || /UNAVAILABLE|NOT_APPLICABLE|INSUFFICIENT|NOT_READY/.test(v);
    Object.keys(fa).filter((k) => /_state$/.test(k) && typeof fa[k] === "string").sort().forEach((k) => {
      const v = fa[k];
      if (v === "NOT_APPLICABLE") { notApplicableCount++; return; }
      if (isUnavailableState(v)) { unavailableStates.push({ raw: k, label: featureLabel(k), state: codeLabel(v).label }); return; }
      establishes.push(item("PRODUCER_INFERENCE", "business", featureLabel(k), { raw: k, value: codeLabel(v).label, valueRaw: v, polarity: codePolarity(v), period, source: "Phân tích báo cáo tài chính" }));
    });
    const features = Object.keys(obj(fa.feature_fitness)).sort().map((id) => featureRecord(id, fa.feature_fitness[id]));
    features.forEach((f) => {
      if (f.notApplicable) { notApplicableCount++; return; }
      if (f.ready) {
        establishes.push(item("RESEARCH_ONLY", "business", f.label, {
          raw: f.id, value: f.valueText, valueRedacted: f.redacted, period: f.periods.join(" → ") || f.asOf, source: f.providers.length ? `Tính từ dữ liệu nhà cung cấp ${f.providers.join(", ")}` : "Tính từ dữ liệu nhà cung cấp",
          detail: f.mixedProvider ? "Kết hợp nhiều nguồn" : "", factRefCount: f.factRefCount, numeric: true,
        }));
      } else if (f.blocked) {
        const reason = f.reasons[0] || f.fitness;
        const incompatible = /INCOMPATIBLE|CROSS_PROVIDER|UNVERIFIED/.test(f.reasons.join(" "));
        unavailable.push(item(incompatible ? "INCOMPATIBLE" : (/BLOCKED/.test(f.fitness) ? "BLOCKED" : "MISSING"), "business", f.label, { raw: f.id, detail: codeLabel(reason).label, reasonRaw: reason, period }));
      }
    });
    const seenIds = new Set(features.map((f) => f.id));
    arr(fa.missing_dimensions).filter((m) => typeof m === "string").forEach((m) => {
      const [id, reason] = m.split(":");
      if (seenIds.has(id)) return;
      unavailable.push(item("MISSING", "business", featureLabel(id), { raw: id, detail: codeLabel(reason || "").label, reasonRaw: reason || "", period }));
    });
    const health = obj(fu.financial_health);
    const healthRows = Object.keys(health).filter((k) => typeof health[k] === "string").map((k) => ({ id: k, label: featureLabel(k), state: codeLabel(health[k], "fundamental_state"), raw: health[k] }));
    const limitations = [];
    if (str(fa.pit_authority) === "NOT_GRANTED" || arr(fa.warnings).includes("PIT_AUTHORITY_NOT_GRANTED")) limitations.push("Chưa xác minh được thời điểm số liệu này được công bố ra thị trường, nên chỉ dùng để tham khảo hiện tại, không dùng để kiểm tra lại quá khứ.");
    if (str(fu.freshness_status) && str(fu.freshness_status) !== "CURRENT") limitations.push(`Độ mới: ${codeLabel(fu.freshness_status, "freshness").label}${period ? ` (kỳ ${period})` : ""}.`);
    arr(fu.warnings_blockers).filter((w) => typeof w === "string").slice(0, 6).forEach((w) => limitations.push(codeLabel(w, "diagnostic_reason").label));
    return {
      entityClass, isBank: entityClass === "bank", family: fa.analysis_family ? codeLabel(fa.analysis_family) : null,
      period, freshness: str(fu.freshness_status) || null, state: fu.state || null, trajectory: fu.trajectory || null,
      researchFitness: str(fu.research_fitness) || null, establishes: dedupeItems(establishes), unavailable: dedupeItems(unavailable), unavailableStates,
      notApplicableCount, health: healthRows, limitations: Array.from(new Set(limitations)), lineageRef: str(fa.lineage_ref) || null,
      contentIdentity: str(fa.financial_content_identity) || null,
    };
  }

  function citationOf(sourceFact) {
    const s = obj(sourceFact);
    if (!s.citation_id) return null;
    return {
      citationId: str(s.citation_id), documentSha256: str(s.document_sha256), reportingPeriod: str(s.reporting_period),
      periodStart: str(s.period_start), periodEnd: str(s.period_end), statementScope: str(s.statement_scope),
      sourcePage: typeof s.source_page === "number" ? s.source_page : null, lineCode: str(s.line_code),
      knowledgeAvailableAt: str(s.knowledge_available_at), observedAt: str(s.observed_at), publicationDate: str(s.publication_date) || null,
      currency: str(s.currency), assurance: str(s.assurance) || str(s.assurance_level) || null,
    };
  }

  // LOCAL private valuation index row (display-only research values the workspace layer withholds).
  // `localCtx` is the validated loader result; absent on PUBLIC, where the index is never requested.
  function localValuationBlock(localCtx) {
    const lc = obj(localCtx);
    if (!Object.keys(lc).length) return { status: "NOT_REQUESTED", metrics: [] };
    if (!lc.ok) return { status: "UNAVAILABLE", reason: codeLabel(lc.reason || "LOCAL_VALUATION_INDEX_NOT_AVAILABLE").label, metrics: [] };
    const row = lc.row;
    if (!row) return { status: "NO_ROW", metrics: [] };
    const vc = getValuationCoverage();
    const metrics = vc && typeof vc.describeLocalRow === "function" ? vc.describeLocalRow(row) : [];
    return {
      status: metrics.length ? "LOADED" : "NO_ROW",
      metrics,
      rowWarnings: arr(row.row_warnings).filter((w) => typeof w === "string").map((w) => codeLabel(w).label),
      shareStatus: str(row.share_status) ? codeLabel(row.share_status).label : "",
      priceBasisReview: str(row.price_basis_review) || "",
      periods: Array.from(new Set(metrics.map((x) => x.periodText).filter(Boolean))),
    };
  }

  function valuationBlock(c, localCtx) {
    const va = obj(c.valuation);
    const summary = obj(va.valuation_summary);
    const methods = obj(va.method_diagnostics);
    const establishes = [];
    const unavailable = [];
    // Methods whose value the Producer withholds from this layer (STATUS_ONLY research status, or a
    // DENY policy projection): not missing data, so never turned into gaps or verification questions.
    const withheld = [];
    Object.keys(methods).forEach((id) => {
      const m = obj(methods[id]);
      const peer = obj(m.peer_relative);
      const citation = citationOf(m.source_fact);
      const isRedacted = m.value_redacted_for_public === true;
      if ((hasValue(m.value) || isRedacted) && m.availability_state !== "NOT_AVAILABLE" && !/BLOCK/.test(str(m.status))) {
        establishes.push(item("RESEARCH_ONLY", "valuation", methodLabel(id), {
          raw: id,
          value: hasValue(m.value) ? (typeof m.value === "number" ? (id === "market_cap" ? `${formatNumber(m.value, 0)} đồng` : `${formatNumber(m.value, 2)}×`) : String(m.value)) : "",
          valueRedacted: isRedacted,
          availability: codeLabel(m.availability_state, "availability_state"), period: str(m.period_basis) ? codeLabel(m.period_basis).label : "",
          shareBasis: str(m.share_basis) ? codeLabel(m.share_basis).label : "",
          peer: peer.status ? { status: codeLabel(peer.status, "diagnostic_reason"), count: typeof peer.peer_count === "number" ? peer.peer_count : null, percentile: typeof peer.percentile === "number" ? peer.percentile : null } : null,
          citation, numeric: true,
        }));
      } else if (!hasValue(m.value) && (str(m.status) === "RESEARCH_USABLE" || (str(m.distribution_status) === "DENY" && !str(m.status)))) {
        const denied = str(m.distribution_status) === "DENY";
        const codes = arr(m.reason_codes).concat(arr(m.blocker_reason_codes)).filter((b) => typeof b === "string");
        withheld.push(item("LIMITATION", "valuation", methodLabel(id), {
          raw: id,
          policy: denied,
          detail: denied
            ? `Giữ lại theo chính sách nguồn dữ liệu${codes[0] ? ` — ${codeLabel(codes[0], "diagnostic_reason").label}` : ""}`
            : "Có trạng thái dùng được cho nghiên cứu, nhưng lớp dữ liệu chung chỉ phát hành trạng thái, không phát hành số",
          reasonRaw: denied ? (codes[0] || "DENY") : "STATUS_ONLY",
          period: str(m.period_basis) ? codeLabel(m.period_basis).label : "",
        }));
      } else {
        const blockers = arr(m.blocker_reason_codes).filter((b) => typeof b === "string");
        const reason = blockers[0] || str(m.status) || str(m.availability_state);
        unavailable.push(item(/BLOCK/.test(str(m.status)) || blockers.length ? "BLOCKED" : "MISSING", "valuation", methodLabel(id), { raw: id, detail: codeLabel(reason, "diagnostic_reason").label, reasonRaw: reason, extraReasons: blockers.slice(1, 3).map((b) => codeLabel(b, "diagnostic_reason").label) }));
      }
    });
    const rr = obj(va.research_readiness);
    const intrinsic = obj(rr.intrinsic_value);
    const local = localValuationBlock(localCtx);
    // A method that carries a LOCAL index value is counted once, under LOCAL; it is not counted
    // again as withheld or unavailable (the workspace-layer status is still shown per method).
    const localIds = new Set((local.metrics || []).map((d) => d.methodId));
    const outsideLocal = (list) => list.filter((x) => !localIds.has(x.raw));
    return {
      relativeState: va.relative_research_state || null,
      displayState: summary.valuation_display_state ? codeLabel(summary.valuation_display_state) : null,
      availableCount: typeof summary.available_method_count === "number" ? summary.available_method_count : null,
      qualifiedCount: typeof summary.qualified_relative_method_count === "number" ? summary.qualified_relative_method_count : null,
      entityClass: str(va.entity_class) || null,
      shareBasis: str(va.share_basis) ? codeLabel(va.share_basis) : null,
      freshness: str(va.freshness_status) || null,
      establishes, unavailable, withheld,
      withheldOutsideLocal: outsideLocal(withheld),
      unavailableOutsideLocal: outsideLocal(unavailable),
      local,
      intrinsic: intrinsic.readiness ? { readiness: codeLabel(intrinsic.readiness, "research_readiness"), reason: codeLabel(intrinsic.reason_code) } : null,
      targetPrice: codeLabel(rr.official_target_price_status || "NOT_EMITTED"),
      probability: codeLabel(rr.probability_status || "NOT_EMITTED"),
      citedInputs: establishes.filter((e) => e.citation).length,
    };
  }

  // A condition is described by what the Producer published; a future comparison is never shown
  // as having happened, and a reference level never becomes entry authority.
  function conditionRecord(cond, role) {
    const c = obj(cond);
    const operator = str(c.comparison_operator);
    const isFuture = /^FUTURE_/.test(operator) || str(c.direction) === "STATE_TRANSITION";
    const triggerState = str(c.confirmation_trigger_state);
    let fired = "UNKNOWN";
    if (role === "confirmation") fired = triggerState === "TRIGGERED" ? "PRODUCER_REPORTED_TRIGGERED" : (triggerState ? "NOT_EVALUATED_OR_NOT_TRIGGERED" : "UNKNOWN");
    if (role === "invalidation") fired = str(c.status) === "TRIGGERED" ? "PRODUCER_REPORTED_TRIGGERED" : "NOT_TRIGGERED_PER_PRODUCER";
    return {
      role,
      status: c.status ? codeLabel(c.status, role === "invalidation" ? "invalidation_state" : "confirmation_state") : codeLabel(""),
      statusRaw: str(c.status) || null,
      boundary: c.boundary_type ? codeLabel(c.boundary_type) : null,
      operator: operator ? codeLabel(operator) : null,
      direction: c.direction ? codeLabel(c.direction) : null,
      level: hasValue(c.value) ? c.value : null,
      levelRedacted: Boolean(c.value_redacted_for_public === true),
      unit: str(c.unit) ? codeLabel(c.unit).label : "",
      baselineSession: str(c.baseline_period_session) || null,
      semantic: str(c.semantic) || null,
      isFuture,
      fired,
      triggerState: triggerState ? codeLabel(triggerState, "confirmation_state") : null,
      warnings: arr(c.warnings).filter((w) => typeof w === "string").map((w) => codeLabel(w).label),
      sourceText: str(c.reason) && !/^[A-Z0-9_]+$/.test(str(c.reason)) ? str(c.reason) : "",
      reasonCode: str(c.reason) && /^[A-Z0-9_]+$/.test(str(c.reason)) ? codeLabel(c.reason) : null,
      available: Boolean(c.status && c.status !== "UNAVAILABLE"),
    };
  }

  function conditionsBlock(c) {
    const ref = obj(c.reference_trigger);
    const inv = obj(c.invalidation);
    const fi = obj(inv.fundamental);
    const scen = obj(c.conditional_scenarios);
    const sv = obj(c.signal_velocity);
    const confirmation = [conditionRecord(c.confirmation, "confirmation")];
    const reference = ref.status ? {
      level: hasValue(ref.trigger_level) ? ref.trigger_level : null,
      levelRedacted: Boolean(ref.value_redacted_for_public === true || ref.trigger_level_redacted_for_public === true),
      state: ref.trigger_state ? codeLabel(ref.trigger_state, "confirmation_state") : null,
      stateRaw: str(ref.trigger_state) || null,
      type: ref.trigger_type ? codeLabel(ref.trigger_type) : null,
      satisfied: ref.trigger_condition_satisfied === true,
      attached: ref.trigger_condition_attached === true,
      entryAuthority: ref.entry_authority === true,
      invalidationLevel: hasValue(ref.invalidation_level) ? ref.invalidation_level : null,
      invalidationLevelRedacted: Boolean(ref.invalidation_level_redacted_for_public === true || ref.value_redacted_for_public === true),
      invalidationMethod: ref.invalidation_method ? codeLabel(ref.invalidation_method) : null,
    } : null;
    const weakening = [];
    const bear = obj(scen.bear);
    if (bear.case_status) weakening.push({ label: `Kịch bản bất lợi — ${codeLabel(bear.case_status, "evidence_state").label}`, detail: bear.reason_code ? codeLabel(bear.reason_code).label : "", kind: "CONDITIONAL" });
    arr(inv.future_financial_invalidation_watch).forEach((w) => {
      if (typeof w === "string") weakening.push({ label: codeLabel(w).label, detail: "Điều kiện theo dõi cho kỳ báo cáo tương lai", kind: "CONDITIONAL" });
      else if (w && typeof w === "object") weakening.push({ label: codeLabel(w.trigger_type || w.watch_state).label, detail: w.thesis_dimension ? codeLabel(w.thesis_dimension).label : "", kind: "CONDITIONAL" });
    });
    arr(sv.contradicting_axes).filter((a) => typeof a === "string").forEach((a) => weakening.push({ label: `Trục mâu thuẫn: ${axisLabel(a)}`, detail: "Xu hướng tín hiệu", kind: "PRODUCER_INFERENCE" }));
    if (str(sv.overall_transition_state) === "DETERIORATING") weakening.push({ label: "Xu hướng tín hiệu đang suy yếu", detail: "", kind: "PRODUCER_INFERENCE" });
    const invalidation = [conditionRecord(inv.technical, "invalidation")];
    const fundamentalInvalidation = fi.status ? {
      status: codeLabel(fi.status, "invalidation_state"), statusRaw: str(fi.status),
      dimension: fi.thesis_dimension ? codeLabel(fi.thesis_dimension).label : "",
      baseline: fi.baseline_state ? codeLabel(fi.baseline_state).label : "",
      watch: fi.watch_state ? codeLabel(fi.watch_state).label : "",
      asOf: str(fi.as_of) || null,
      trigger: fi.trigger_type ? codeLabel(fi.trigger_type) : null,
      fired: str(fi.status) === "TRIGGERED",
    } : null;
    const bull = obj(scen.bull);
    return {
      confirmation, reference, weakening, invalidation, fundamentalInvalidation,
      bull: bull.case_status ? { status: codeLabel(bull.case_status, "evidence_state"), reason: bull.reason_code ? codeLabel(bull.reason_code) : null } : null,
    };
  }

  // Every gap the Producer published, normalized. Questions are derived from these mechanically:
  // one template per gap kind, filled only with the gap's own labels.
  function gapsBlock(c, fundamentals, valuation, ctx) {
    const gaps = [];
    const add = (kind, axis, key, labelText, detail, extra) => gaps.push(Object.assign({ kind, axis, key: `${axis}|${key}`, label: labelText, detail: detail || "" }, extra || {}));
    const li = obj(c.lineage);
    const fresh = obj(li.per_axis_freshness);
    const srcSession = obj(li.per_axis_source_session);
    Object.keys(fresh).sort().forEach((axis) => {
      const v = str(fresh[axis]);
      if (!v || v === "CURRENT") return;
      add(v === "UNAVAILABLE" ? "MISSING" : "STALE", axis, `fresh:${v}`, axisLabel(axis), codeLabel(v, "freshness").label, { source: str(srcSession[axis]) || null });
    });
    arr(li.blockers).forEach((b) => {
      const bb = obj(b);
      if (!bb.axis) return;
      add(/BLOCK/.test(str(bb.readiness)) ? "BLOCKED" : "MISSING", str(bb.axis), `blocker:${bb.readiness}`, axisLabel(bb.axis), `${codeLabel(bb.readiness, "research_readiness").label}${bb.freshness_status ? ` · ${codeLabel(bb.freshness_status, "freshness").label}` : ""}`);
    });
    const pres = getCardPresentation();
    const evClass = pres ? pres.evidenceCurrencyClass(c.evidence_currency) : "";
    if (evClass === "NO_CURRENT_EVIDENCE" || evClass === "LAST_TRADE_AS_OF") add("STALE", "tactical", `currency:${evClass}`, "Bằng chứng kỹ thuật", pres.evidenceCurrencyLabel(c.evidence_currency));
    // One gap per shared Producer reason, listing the affected items, so a single root cause
    // (for example one missing source series) yields one verification question, not twenty.
    const grouped = (items, axis, prefix, noun) => {
      const groups = new Map();
      items.forEach((u) => {
        const k = `${u.kind}|${u.reasonRaw || u.detail}`;
        if (!groups.has(k)) groups.set(k, { kind: u.kind, detail: u.detail, reasonRaw: u.reasonRaw || "", period: u.period || null, labels: [], raws: [] });
        const g = groups.get(k);
        g.labels.push(u.label);
        g.raws.push(u.raw);
      });
      groups.forEach((g) => {
        const shown = g.labels.slice(0, 4).join(", ") + (g.labels.length > 4 ? ` và ${g.labels.length - 4} ${noun} khác` : "");
        add(g.kind, axis, `${prefix}:${g.kind}:${g.reasonRaw || g.detail}`, g.labels.length === 1 ? g.labels[0] : `${g.labels.length} ${noun}: ${shown}`, g.detail, { period: g.period, members: g.raws, reasonRaw: g.reasonRaw });
      });
    };
    grouped(fundamentals.unavailable, "fundamental", "features", "chỉ tiêu");
    grouped(valuation.unavailable, "valuation", "methods", "phương pháp");
    if (valuation.intrinsic && /BLOCK/.test(valuation.intrinsic.readiness.raw)) add("BLOCKED", "valuation", "intrinsic", "Giá trị hợp lý (định giá nội tại)", valuation.intrinsic.reason.label, { reasonRaw: valuation.intrinsic.reason.raw });
    const ct = obj(c.counter_thesis);
    arr(ct.unavailable_dimensions).filter((d) => typeof d === "string").forEach((d) => add("MISSING", reasonDimension(d) === "business" ? "fundamental" : "other", `dim:${d}`, codeLabel(d).label, ""));
    arr(ct.warnings).filter((w) => typeof w === "string").forEach((w) => add("LIMITATION", "other", `warn:${w}`, codeLabel(w).label, ""));
    const sv = obj(c.signal_velocity);
    if (sv.reason_code) add("MISSING", "tactical", `sv:${sv.reason_code}`, "Xu hướng tín hiệu nhiều phiên", codeLabel(sv.reason_code).label);
    const fp = obj(c.flow_price);
    if (fp.cohort_membership === "OUTSIDE_CURRENT_FLOW_RESEARCH_COHORT") add("LIMITATION", "market_sector", "flow:outside", "Dòng vốn ngoại", "Mã chưa nằm trong nhóm theo dõi dòng ngoại hiện hành");
    const cat = obj(c.catalyst);
    if (str(cat.status) === "UNAVAILABLE" && !gaps.some((g) => g.axis === "catalyst")) add("MISSING", "catalyst", "catalyst", "Sự kiện doanh nghiệp", "Chưa có dữ liệu sự kiện được giữ lại");
    const ck = obj(c.current_corporate_knowledge);
    if (str(ck.status) === "UNAVAILABLE") add("MISSING", "catalyst", "knowledge", "Thông tin doanh nghiệp hiện hành", "Chưa có lớp thông tin doanh nghiệp hiện hành");
    const pc = obj(c.prospective_case);
    if (pc.status && /UNAVAILABLE/.test(str(pc.status))) add("MISSING", "other", "prospective", "Hồ sơ theo dõi luận điểm qua thời gian", codeLabel(pc.status, "prospective_case").label);
    if (str(obj(c.position_context).position_state) === "UNKNOWN_POSITION_NOT_SUPPLIED") add("LIMITATION", "other", "position", "Vị thế cá nhân", "Trang không biết bạn có nắm giữ mã này hay không và không suy đoán điều đó");
    const seen = new Set();
    return gaps.filter((g) => { if (seen.has(g.key)) return false; seen.add(g.key); return true; }).map((g) => Object.assign(g, { question: verificationQuestion(g, ctx) }));
  }

  function verificationQuestion(gap, ctx) {
    const t = (ctx && ctx.ticker) || "mã này";
    const postureLabel = (ctx && ctx.postureLabel) || "hiện tại";
    let text;
    switch (gap.kind) {
      case "STALE":
        text = `${gap.label} của ${t} đang dùng dữ liệu ${gap.source ? `kỳ/phiên ${gap.source}` : "không thuộc phiên hiện tại"} (${gap.detail}). Đã có số liệu mới hơn được công bố chưa?`;
        break;
      case "INCOMPATIBLE":
        text = `${gap.label} của ${t}: dữ liệu khác nguồn, khác kỳ hoặc chưa kiểm chứng (${gap.detail}). Có thể đối chiếu từ một nguồn duy nhất, cùng kỳ và cùng phạm vi báo cáo không?`;
        break;
      case "BLOCKED":
        text = gap.axis === "valuation"
          ? `${gap.label} của ${t} đang bị chặn (${gap.detail}). Đầu vào nào cần kiểm chứng từ báo cáo gốc để mở khóa?`
          : `${gap.label} của ${t} đang bị chặn (${gap.detail}). Báo cáo gốc có cung cấp dữ liệu cần thiết${gap.period ? ` cho kỳ ${gap.period}` : ""} không?`;
        break;
      case "LIMITATION":
        text = `Giới hạn "${gap.label}"${gap.detail ? ` (${gap.detail})` : ""} ảnh hưởng thế nào đến cách đọc tư thế "${postureLabel}" của ${t}?`;
        break;
      default:
        text = `${gap.label} của ${t} chưa có${gap.detail ? ` (${gap.detail})` : ""}. Nguồn công bố nào có thể cung cấp${gap.period ? ` cho kỳ ${gap.period}` : ""}?`;
    }
    return { id: `g-${stableHash(`${t}|${gap.key}`)}`, text, gapKey: gap.key };
  }

  function freshnessBlock(c, ctx) {
    const li = obj(c.lineage);
    const fresh = obj(li.per_axis_freshness);
    const src = obj(li.per_axis_source_session);
    const pq = obj(li.per_axis_proxy_or_qualified_state);
    const axes = Object.keys(fresh).sort().map((axis) => ({
      axis, label: axisLabel(axis), freshness: str(fresh[axis]), source: str(src[axis]) || null, qualification: pq[axis] ? codeLabel(pq[axis], "data_fitness").label : "",
    }));
    const dm = obj(c.display_metrics);
    const dmKeys = Object.keys(dm);
    const dmAvailable = dmKeys.filter((k) => str(obj(dm[k]).display_state) === "AVAILABLE" && obj(dm[k]).value !== null && obj(dm[k]).value !== undefined).length;
    const cardSession = str(c.as_of_session) || null;
    return {
      axes,
      currentAxes: axes.filter((a) => a.freshness === "CURRENT").length,
      metricsAvailable: dmAvailable, metricsTotal: dmKeys.length,
      deepEvidence: li.deep_evidence_availability ? codeLabel(li.deep_evidence_availability, "data_fitness").label : null,
      cardSession, indexSession: (ctx && ctx.session) || null,
      sessionMismatch: Boolean(ctx && ctx.session && cardSession && ctx.session !== cardSession),
    };
  }

  function provenanceBlock(c, ctx, fundamentals) {
    const rows = [];
    const add = (labelText, value) => { if (hasValue(value)) rows.push({ label: labelText, value: String(value) }); };
    add("Định danh quyết định", c.decision_identity);
    add("Bản chiếu Cơ hội đã công bố", ctx && ctx.sourceArtifactIdentity);
    add("Nguồn quyết định hành động", ctx && ctx.decisionSource);
    add("Dòng dõi phân tích tài chính", fundamentals.lineageRef);
    add("Nội dung tài chính", fundamentals.contentIdentity);
    add("Hợp đồng kịch bản", obj(c.conditional_scenarios).source_contract);
    add("Hàng đợi ưu tiên xem xét", obj(c.opportunity_priority).source_contract);
    add("Dòng ngoại – giá", obj(c.flow_price).source_artifact_identity);
    add("Phiên dữ liệu", c.as_of_session);
    return rows;
  }

  function buildDossier(card, ctx) {
    const c = obj(card);
    const context = obj(ctx);
    const ticker = normTicker(c.ticker || context.ticker);
    if (!ticker || !Object.keys(c).length) return null;
    const posture = postureBlock(c);
    const qctx = { ticker, postureLabel: posture.label };
    const evidence = evidenceBlock(c);
    const fundamentals = fundamentalsBlock(c);
    const valuation = valuationBlock(c, context.localValuation);
    const gaps = gapsBlock(c, fundamentals, valuation, qctx);
    const localPeerComparison = buildLocalPeerComparison(ticker, c, context);
    const session = str(c.as_of_session) || context.session || null;
    const validLocal = resolveValidLocalIndex(context.localIndex, session);
    const localRow = (context.localValuation && context.localValuation.ok === true && context.localValuation.row)
      ? context.localValuation.row
      : (validLocal ? localRowLookup(validLocal.rowsByTicker, ticker) : null);
    const quickRead = buildQuickRead(ticker, c, { localRow, localPeerComparison, session });
    const companyName = localCompanyNameOf(localRow);
    return {
      ticker,
      session,
      companyName,
      sector: { raw: str(c.sector), label: sectorDisplay(c.sector), industry: industryOf(c.sector) },
      entityClass: entityClassOf(c),
      posture,
      strategy: strategyBlock(c),
      evidence,
      adverse: adverseBlock(c, evidence),
      technical: technicalBlock(c),
      fundamentals,
      valuation,
      localPeerComparison,
      quickRead,
      conditions: conditionsBlock(c),
      gaps,
      questions: gaps.map((g) => g.question),
      freshness: freshnessBlock(c, context),
      provenance: provenanceBlock(c, context, fundamentals),
      authority: { isActionable: false, probability: "NOT_EMITTED", targetPrice: "NOT_EMITTED", ranking: "PROHIBITED" },
    };
  }

  // ---------------------------------------------------------------------------------------
  // Plain-language reading layer (INVESTOR_FRIENDLY_DASHBOARD_UX_20261108).
  // A deterministic restatement of the dossier model for a reader with no finance background.
  // It only selects, groups and re-words what the model already carries. It never adds a
  // judgement, a score, a rank, a probability or a target; it never turns a condition into an
  // event, a reference level into an entry, or a missing figure into a negative verdict.
  // ---------------------------------------------------------------------------------------
  const POSTURE_MEANING = Object.freeze({
    INITIATE_ON_BREAKOUT: "Chỉ xem xét mở vị thế nếu giá vượt được mức kích hoạt đã nêu. Bản thân trạng thái này chưa phải tín hiệu mua.",
    ACCUMULATE_ON_RETEST: "Chỉ xem xét tích lũy nếu giá quay lại vùng đã vượt và giữ được. Bản thân trạng thái này chưa phải tín hiệu mua.",
    EARLY_WATCH: "Đáng đưa vào danh sách theo dõi, nhưng chưa có mức giá kích hoạt để hành động.",
    WAIT_FOR_CONFIRMATION: "Cần chờ thêm tín hiệu xác nhận; hiện chưa có cơ sở để hành động.",
    HOLD: "Dành cho người đang nắm giữ: tiếp tục giữ. Trang không biết bạn có nắm giữ mã này hay không.",
    HOLD_DO_NOT_ADD: "Dành cho người đang nắm giữ: có thể giữ nhưng không mua thêm. Trang không biết bạn có nắm giữ mã này hay không.",
    REDUCE: "Dành cho người đang nắm giữ: cân nhắc giảm tỷ trọng. Trang không biết bạn có nắm giữ mã này hay không.",
    AVOID: "Không mở vị thế mới ở thời điểm này.",
    INSUFFICIENT_CURRENT_RESEARCH: "Chưa đủ dữ liệu của phiên hiện tại để đưa ra trạng thái hành động.",
  });
  const SERIOUS_POSTURES = new Set(["AVOID", "REDUCE", "HOLD_DO_NOT_ADD"]);
  // Why ordinary corporate yardsticks do not apply to financial issuers. Domain explanation only.
  const ENTITY_NOTES = Object.freeze({
    bank: "Ngân hàng được đọc bằng thước đo riêng (biên lãi ròng, nợ xấu, cho vay/huy động); P/E hay biên lợi nhuận của doanh nghiệp thông thường không áp dụng.",
    securities: "Công ty chứng khoán được đọc bằng thước đo riêng (cơ cấu doanh thu môi giới, cho vay ký quỹ, tài sản tài chính FVTPL); nhiều chỉ tiêu của doanh nghiệp thông thường không áp dụng.",
    finance_company: "Công ty tài chính được đọc bằng thước đo riêng (thu nhập lãi, chi phí dự phòng rủi ro tín dụng); nhiều chỉ tiêu của doanh nghiệp thông thường không áp dụng.",
    insurance: "Doanh nghiệp bảo hiểm được đọc bằng thước đo riêng (phí bảo hiểm, bồi thường, đầu tư); nhiều chỉ tiêu của doanh nghiệp thông thường không áp dụng.",
  });

  // Topic a missing figure belongs to, so dozens of rows read as a handful of themes.
  const THEMES = Object.freeze({
    earnings: "Lợi nhuận & doanh thu", cash: "Dòng tiền", efficiency: "Hiệu quả sử dụng vốn",
    health: "Sức khỏe tài chính", sector: "Chỉ tiêu riêng của ngân hàng / chứng khoán", valuation: "Định giá",
  });
  function themeOf(id, axis) {
    if (axis === "valuation") return "valuation";
    const k = String(id || "").toLowerCase();
    if (/^bank_|brokerage|fvtpl|margin_lending|loan_interest/.test(k)) return "sector";
    if (/cfo|operating_cash_flow|free_cash_flow|cash_conversion|cash_earnings|cash_quality/.test(k)) return "cash";
    if (/roa|roe|turnover|capital_efficiency/.test(k)) return "efficiency";
    if (/net_income|revenue|profit|margin|earnings|growth|pbt/.test(k)) return "earnings";
    return "health";
  }

  // Why a figure is not usable, explained in everyday words. These are readings of the original
  // reason code, not new business states; the original reason stays attached to every row.
  const REASON_CATEGORIES = Object.freeze({
    NO_DATA: { label: "Chưa có dữ liệu", text: "Chưa có số liệu cần thiết." },
    PARTIAL: { label: "Có dữ liệu nhưng chưa đủ để tính", text: "Đã có một phần số liệu nhưng còn thiếu kỳ hoặc thành phần để tính." },
    INCOMPATIBLE: { label: "Số liệu không khớp nhau", text: "Các số liệu khác kỳ, khác phạm vi hoặc khác nguồn nên không ghép lại để tính được." },
    RESEARCH_SCOPE: { label: "Chỉ dùng để tham khảo", text: "Có số liệu để tham khảo nhưng chưa đủ điều kiện dùng chính thức." },
    NOT_APPLICABLE: { label: "Không áp dụng", text: "Chỉ tiêu không phù hợp với loại hình doanh nghiệp này; đây không phải thiếu dữ liệu." },
    PENDING: { label: "Đang chờ xác nhận", text: "Điều kiện cho tương lai, chưa xảy ra." },
    NOT_PERMITTED: { label: "Chưa đủ căn cứ để kết luận", text: "Do hạn chế về nguồn, thời điểm công bố hoặc phương pháp, chưa thể rút ra kết luận từ phần này." },
    STALE: { label: "Số liệu cũ", text: "Đang dùng số liệu của kỳ hoặc phiên trước." },
  });
  function reasonCategory(kind, reason) {
    const r = String(reason || "").toUpperCase();
    if (kind === "STALE") return "STALE";
    if (/NOT_APPLICABLE|NOT_SUPPORTED|ISSUER_NOT_|ENTITY_METHOD/.test(r)) return "NOT_APPLICABLE";
    if (kind === "LIMITATION" || /PIT|AUTHORITY|NOT_AUTHORIZED|INTRINSIC_VALUE|NOT_EMITTED|PRICE_BASIS|EXECUTION|NOT_PROVEN|FAIL_CLOSED|REJECTED/.test(r)) return "NOT_PERMITTED";
    if (/NOT_ADMITTED|RESEARCH_ONLY|PROVIDER_RESEARCH|PROXY/.test(r)) return "RESEARCH_SCOPE";
    if (kind === "INCOMPATIBLE") return "INCOMPATIBLE";
    if (/SERIES|CONSECUTIVE|STANDALONE|TTM|PRIOR_YEAR|BOUNDARY|DENOMINATOR|NOT_READY|EBITDA|PAIR|PERIODS|SAME_QUARTER/.test(r)) return "PARTIAL";
    if (/INCOMPATIBLE|CROSS_PROVIDER|SAME_PROVIDER|UNVERIFIED|SCOPE_UNKNOWN|MIXED|MISMATCH|CONFLICT|COMPATIBLE/.test(r)) return "INCOMPATIBLE";
    return kind === "BLOCKED" ? "PARTIAL" : "NO_DATA";
  }

  // Every unusable fundamental/valuation row, grouped by theme then by shared root reason. Raw
  // counts and rows are preserved; only the reading order changes.
  function unknownGroups(m) {
    const themes = new Map();
    const add = (theme, it) => {
      if (!themes.has(theme)) themes.set(theme, { theme, label: THEMES[theme], items: [], notApplicable: [], reasons: new Map() });
      const g = themes.get(theme);
      const category = reasonCategory(it.kind, it.reasonRaw || it.detail);
      const row = { label: it.label, kind: it.kind, raw: it.raw || "", reasonRaw: it.reasonRaw || "", detail: it.detail || "", category, period: it.period || null };
      if (category === "NOT_APPLICABLE") { g.notApplicable.push(row); return; }
      g.items.push(row);
      const rk = `${category}|${row.reasonRaw || row.detail}`;
      if (!g.reasons.has(rk)) g.reasons.set(rk, { category, detail: row.detail, reasonRaw: row.reasonRaw, rows: [] });
      g.reasons.get(rk).rows.push(row);
    };
    m.fundamentals.unavailable.forEach((u) => add(themeOf(u.raw), u));
    m.valuation.unavailable.forEach((u) => add("valuation", u));
    return Object.keys(THEMES).filter((t) => themes.has(t)).map((t) => {
      const g = themes.get(t);
      const reasons = Array.from(g.reasons.values());
      const byCategory = {};
      g.items.forEach((r) => { byCategory[r.category] = (byCategory[r.category] || 0) + 1; });
      const mainCategory = Object.keys(byCategory).sort((a, b) => byCategory[b] - byCategory[a])[0] || null;
      const mainReason = reasons.filter((r) => r.category === mainCategory).sort((x, y) => y.rows.length - x.rows.length)[0] || null;
      return { theme: g.theme, label: g.label, items: g.items, notApplicable: g.notApplicable, reasons, byCategory, mainCategory, mainDetail: mainReason && mainReason.detail ? mainReason.detail : "" };
    });
  }

  function bucketTone(raw) {
    const r = String(raw || "").toUpperCase();
    if (/UPPER|TOP|ABOVE|LEADING/.test(r)) return "constructive";
    if (/LOWER|BOTTOM|BELOW|LAGGING/.test(r)) return "adverse";
    return "neutral";
  }
  function trendTone(raw) {
    const r = String(raw || "").toUpperCase();
    if (/UPTREND|BREAKOUT_READY|BASE_BUILDING|EARLY_REVERSAL|EASING/.test(r)) return "constructive";
    if (/DOWNTREND|BREAKDOWN|DISTRIBUTION/.test(r)) return "adverse";
    return "neutral";
  }
  const DIMENSION_TAGS = Object.freeze({ technical: "Kỹ thuật", market: "Thị trường & ngành", business: "Tài chính", valuation: "Định giá", catalyst: "Sự kiện", other: "" });

  function plainBrief(m, opts) {
    const local = isLocalSurface(opts);
    const p = m.posture;
    const raw = String(p.raw || "");
    const noCurrent = p.evidenceCurrencyClass === "NO_CURRENT_EVIDENCE";
    const meaning = noCurrent
      ? "Mã này không có dữ liệu giao dịch của phiên hiện tại; mọi nhận định bên dưới cần đọc thận trọng."
      : (POSTURE_MEANING[raw] || "Chưa có giải thích ngắn cho trạng thái này; xem phần chi tiết bên dưới.");
    const why = p.reasons.filter((r) => r.polarity === "neutral").map((r) => r.label).slice(0, 2);
    const serious = SERIOUS_POSTURES.has(raw) || noCurrent || m.adverse.some((a) => /TRIGGERED$|OUTSIDE_CURRENT_OFFICIAL/.test(a.raw || ""));
    const f = m.fundamentals;
    const data = [];
    if (noCurrent) data.push("Giá & kỹ thuật: không có dữ liệu giao dịch của phiên hiện tại.");
    else if (p.evidenceCurrencyClass === "LAST_TRADE_AS_OF") data.push(`Giá & kỹ thuật: dùng giao dịch gần nhất trước phiên ${fmtDate(m.session) || "hiện tại"} (${fmtDate(String(p.evidenceCurrencyRaw || "").split(":")[1] || "chưa rõ ngày")}).`);
    else data.push(`Giá & kỹ thuật: dữ liệu phiên ${fmtDate(m.session) || "—"}.`);
    if (!f.period) data.push("Tài chính: chưa có số liệu báo cáo dùng được.");
    else if (f.freshness && f.freshness !== "CURRENT") data.push(`Tài chính: đang dùng số liệu kỳ ${f.period}; cần thận trọng vì có thể chưa phản ánh đầy đủ tình hình mới.`);
    else data.push(`Tài chính: số liệu kỳ ${f.period}.`);
    if (f.limitations.some((l) => /thời điểm/.test(l))) data.push("Chưa xác minh được thời điểm số liệu tài chính được công bố ra thị trường, nên chỉ dùng để tham khảo hiện tại.");
    if (f.establishes.some((e) => e.kind === "RESEARCH_ONLY") || m.valuation.establishes.length) data.push("Các con số tài chính và định giá là số liệu tham khảo tính từ dữ liệu nhà cung cấp, chưa phải số liệu chính thức đã kiểm toán.");
    if (local && m.valuation.local.status === "LOADED" && m.valuation.local.periods.length) {
      data.push(`Định giá LOCAL: số liệu ${m.valuation.local.periods.join(", ")}${f.period && !m.valuation.local.periods.some((x) => x.includes(String(f.period).replace(/^(\d{4})-Q(\d)$/, "Quý $2/$1"))) ? ` — khác kỳ tài chính ${f.period} ở trên; hai nguồn được giữ riêng` : ""}.`);
    }
    if (m.freshness.sessionMismatch) data.push(`Dữ liệu chi tiết thuộc phiên ${fmtDate(m.freshness.cardSession)}, khác phiên đang hiển thị ${fmtDate(m.freshness.indexSession)}; hai phiên không được ghép.`);

    const t = m.technical;
    const trendLabel = codeLabel(t.entryState, "tactical_state");
    const rsLabel = t.market.marketBucket ? codeLabel(t.market.marketBucket, "data_fitness") : null;
    const differ = rsLabel && trendTone(t.entryState) !== bucketTone(t.market.marketBucket);

    const c = m.conditions;
    const watch = [];
    const conf = c.confirmation[0];
    if (conf && conf.available) watch.push({ role: "Tín hiệu xác nhận", text: conf.boundary ? conf.boundary.label : conf.status.label, state: conf.fired === "PRODUCER_REPORTED_TRIGGERED" ? "happened" : "pending" });
    if (c.reference && (c.reference.level !== null || c.reference.levelRedacted)) {
      const levelText = local && c.reference.level !== null
        ? `${formatNumber(c.reference.level, 4)} — mốc tham chiếu, không phải điểm mua`
        : "Có mức tham chiếu (chỉ hiện trạng thái) — mốc tham chiếu, không phải điểm mua";
      watch.push({ role: "Mức giá kích hoạt", text: levelText, state: c.reference.satisfied ? "happened" : "pending" });
    }
    if (c.reference && (c.reference.invalidationLevel !== null || c.reference.invalidationLevelRedacted)) {
      const invText = local && c.reference.invalidationLevel !== null
        ? `${formatNumber(c.reference.invalidationLevel, 4)}${c.reference.invalidationMethod ? ` — ${c.reference.invalidationMethod.label}` : ""}`
        : `Có mốc cần xem lại (chỉ hiện trạng thái)${c.reference.invalidationMethod ? ` — ${c.reference.invalidationMethod.label}` : ""}`;
      watch.push({ role: "Mốc giá cần xem lại", text: invText, state: "reference" });
    }
    const inv = c.invalidation[0];
    if (inv && inv.available) watch.push({ role: "Điều kiện vô hiệu kỹ thuật", text: inv.boundary ? inv.boundary.label : inv.status.label, state: inv.fired === "PRODUCER_REPORTED_TRIGGERED" ? "happened" : "pending" });
    const fi = c.fundamentalInvalidation;
    if (fi && fi.statusRaw !== "UNAVAILABLE" && fi.dimension) watch.push({ role: "Điều kiện về nền tảng", text: fi.dimension ? `${fi.dimension}${fi.baseline ? ` hiện ${fi.baseline.toLowerCase()}` : ""}${fi.watch ? `; cần xem lại nếu chuyển sang ${fi.watch.toLowerCase()} ở kỳ báo cáo tới` : ""}` : fi.status.label, state: fi.fired ? "happened" : "pending" });
    c.weakening.forEach((w) => watch.push({ role: w.kind === "CONDITIONAL" ? "Dấu hiệu suy yếu có thể xảy ra" : "Dấu hiệu suy yếu đang ghi nhận", text: w.label, state: w.kind === "CONDITIONAL" ? "pending" : "now" }));

    const v = m.valuation;
    const unknowns = unknownGroups(m);
    const usable = v.establishes.filter((e) => e.raw !== "market_cap");
    const intrinsicBlocked = v.intrinsic && /BLOCK/.test(v.intrinsic.readiness.raw);
    return {
      postureLabel: p.label, meaning, why, serious, data,
      positives: m.evidence.support, cautions: m.adverse,
      trend: { label: trendLabel.label, rs: rsLabel ? rsLabel.label : null, differ: Boolean(differ), leadership: t.market.leadership ? codeLabel(t.market.leadership, "data_fitness").label : null },
      watch,
      valuation: {
        relative: v.relativeState && !/UNAVAILABLE|INSUFFICIENT/.test(String(v.relativeState)) ? codeLabel(v.relativeState, "valuation_state").label : null,
        usable, blocked: v.unavailable, withheld: v.withheld, local: v.local,
        blockedOutsideLocal: v.unavailableOutsideLocal, withheldOutsideLocal: v.withheldOutsideLocal,
        sameMethodDifferentBasis: (() => { const seen = {}; let dup = ""; usable.slice(0, 4).forEach((e) => { const base = e.label.split(" · ")[0]; if (seen[base] && seen[base] !== (e.period || "-")) dup = base; seen[base] = e.period || "-"; }); return dup; })(),
        fairValue: intrinsicBlocked ? `Chưa đủ căn cứ để xác định giá trị hợp lý: ${v.intrinsic.reason.label.charAt(0).toLowerCase()}${v.intrinsic.reason.label.slice(1)}.` : (v.intrinsic ? `Định giá giá trị hợp lý: ${v.intrinsic.readiness.label}.` : "Chưa có đánh giá giá trị hợp lý cho mã này."),
      },
      unknowns,
      notApplicableTotal: f.notApplicableCount + unknowns.reduce((n, g) => n + g.notApplicable.length, 0),
      entityNote: ENTITY_NOTES[m.entityClass] || "",
    };
  }

  // ---------------------------------------------------------------------------------------
  // Dossier rendering
  // ---------------------------------------------------------------------------------------
  function itemHtml(it, opts) {
    const o = opts || {};
    const meta = [];
    if (it.numeric && (o.hideNumericValue || it.valueRedacted || !it.value)) {
      meta.push('<span class="cockpit-note" data-public-status-only="true">Có dữ liệu nghiên cứu (chỉ hiện trạng thái)</span>');
    } else if (it.value) {
      meta.push(`<strong class="wb-item-value">${h(it.value)}</strong>`);
    }
    if (it.detail) meta.push(`<span>${h(it.detail)}</span>`);
    if (it.period) meta.push(`<span>${/^\d/.test(String(it.period)) ? `Kỳ ${h(it.period)}` : `Cơ sở kỳ: ${h(it.period)}`}</span>`);
    if (it.source && !o.hideSource) meta.push(`<span>${h(it.source)}</span>`);
    if (it.knownAt) meta.push(`<span>Biết từ ${h(fmtDate(it.knownAt))}</span>`);
    return `<li class="wb-item wb-item-${h(EVIDENCE_KINDS[it.kind] ? EVIDENCE_KINDS[it.kind].cls : "inference")}" data-polarity="${h(it.polarity || "neutral")}" data-evidence-kind="${h(it.kind)}"${it.raw ? ` data-code="${h(it.raw)}"` : ""}>
      <div class="wb-item-head">${o.hideKind ? "" : kindBadgeHtml(it.kind)}<span class="wb-item-label"${it.verbatim ? ' lang="en"' : ""}${it.originalText && !it.verbatim ? ` title="${h(it.originalText)}"` : ""}>${h(it.label)}</span></div>
      ${meta.length ? `<div class="wb-item-meta">${meta.join(" · ")}</div>` : ""}
      ${it.citation ? citationHtml(it.citation) : ""}
    </li>`;
  }
  // A list states its evidence kind and shared source once, in its header, instead of on
  // every row. Mixed lists keep the per-row badge.
  function itemListHtml(items, opts) {
    const o = opts || {};
    if (!items.length) return "";
    const kinds = new Set(items.map((it) => it.kind));
    const sources = new Set(items.map((it) => it.source || ""));
    const uniformKind = kinds.size === 1;
    const uniformSource = sources.size === 1 && items[0].source;
    const head = uniformKind || uniformSource ? `<div class="wb-list-kind">${uniformKind ? kindBadgeHtml(items[0].kind) : ""}${uniformSource ? `<span class="cockpit-note">${h(items[0].source)}</span>` : ""}</div>` : "";
    const limit = o.limit || items.length;
    const render = (list) => `<ul class="wb-items">${list.map((it) => itemHtml(it, { hideKind: uniformKind, hideSource: Boolean(uniformSource), hideNumericValue: Boolean(o.hideNumericValue) })).join("")}</ul>`;
    return `${head}${render(items.slice(0, limit))}${items.length > limit ? `<details class="wb-more"><summary>Xem thêm ${items.length - limit} mục</summary>${render(items.slice(limit))}</details>` : ""}`;
  }
  function itemsByDimensionHtml(items, emptyText) {
    if (!items.length) return `<p class="cockpit-note mb-0">${h(emptyText)}</p>`;
    const groups = {};
    items.forEach((it) => { (groups[it.dimension] = groups[it.dimension] || []).push(it); });
    return Object.keys(DIMENSIONS).filter((d) => groups[d]).map((d) => `<div class="wb-dim" data-dimension="${h(d)}">
      <div class="wb-dim-head">${h(DIMENSIONS[d].label)}</div>
      ${DIMENSIONS[d].caveat ? `<div class="wb-dim-caveat">${h(DIMENSIONS[d].caveat)}</div>` : ""}
      ${itemListHtml(groups[d])}</div>`).join("");
  }
  function citationHtml(cit) {
    return `<div class="wb-citation">${kindBadgeHtml("SOURCE_FACT")}
      <div>Đầu vào có trích dẫn báo cáo: kỳ ${h(cit.reportingPeriod || "—")}${cit.periodStart || cit.periodEnd ? ` (${h(fmtDate(cit.periodStart))} → ${h(fmtDate(cit.periodEnd))})` : ""}${cit.statementScope ? ` · ${h(cit.statementScope === "consolidated" ? "hợp nhất" : cit.statementScope)}` : ""}${cit.sourcePage !== null ? ` · trang ${h(cit.sourcePage)}` : ""}${cit.lineCode ? ` · mã chỉ tiêu ${h(cit.lineCode)}` : ""}</div>
      <div>Thời điểm biết: ${h(fmtDate(cit.knowledgeAvailableAt) || "—")} · Ngày công bố: ${h(fmtDate(cit.publicationDate) || "chưa công bố")} · Mức đảm bảo (kiểm toán/soát xét): ${h(cit.assurance || "chưa được công bố trong dữ liệu")}</div>
      <details class="wb-tech"><summary>Định danh trích dẫn</summary><div class="wb-mono">${h(cit.citationId)}</div><div class="wb-mono">tài liệu ${h(cit.documentSha256)}</div></details>
    </div>`;
  }
  function conditionHtml(cond, opts) {
    const local = isLocalSurface(opts);
    if (!cond.available && !cond.reasonCode) return '<p class="cockpit-note mb-0">Chưa có điều kiện này cho phiên hiện tại.</p>';
    const fired = !cond.available ? "" : cond.fired === "PRODUCER_REPORTED_TRIGGERED"
      ? '<span class="cockpit-state tone-watch" data-fired="producer-reported">Dữ liệu ghi nhận đã xảy ra</span>'
      : (cond.isFuture ? '<span class="cockpit-state tone-neutral" data-fired="future">Chưa xảy ra — điều kiện cho phiên tới</span>' : '<span class="cockpit-state tone-neutral" data-fired="not-reported">Chưa được ghi nhận là đã xảy ra</span>');
    const parts = [];
    if (cond.boundary) parts.push(`<div><b>Điều cần xảy ra</b> ${h(cond.boundary.label)}</div>`);
    if (cond.operator) parts.push(`<div><b>So sánh</b> ${h(cond.operator.label)}</div>`);
    if (cond.direction) parts.push(`<div><b>Chiều</b> ${h(cond.direction.label)}</div>`);
    if (cond.level !== null || cond.levelRedacted) {
      if (local && cond.level !== null) {
        parts.push(`<div><b>Mức tham chiếu</b> ${h(formatNumber(cond.level, 4))}${cond.unit ? ` <span class="cockpit-note">(${h(cond.unit)})</span>` : ""}${cond.baselineSession ? ` <span class="cockpit-note">từ phiên ${h(fmtDate(cond.baselineSession))}</span>` : ""}</div>`);
      } else {
        parts.push(`<div><b>Mức tham chiếu</b> <span class="cockpit-note" data-public-status-only="true">Có mức tham chiếu (chỉ hiện trạng thái)</span>${cond.baselineSession ? ` <span class="cockpit-note">từ phiên ${h(fmtDate(cond.baselineSession))}</span>` : ""}</div>`);
        parts.push(`<div class="cockpit-note" data-public-status-note="true">${h(PUBLIC_STATUS_ONLY_NOTE)}.</div>`);
      }
    }
    if (cond.semantic === "STANCE_RECONSIDERATION_WATCH") parts.push('<div class="cockpit-note">Biên này cho biết khi nào lệnh cấm mở vị thế mới đáng được xem xét lại — không phải tín hiệu mua.</div>');
    if (cond.reasonCode) parts.push(`<div class="cockpit-note">${h(cond.reasonCode.label)}</div>`);
    cond.warnings.forEach((w) => parts.push(`<div class="cockpit-note">${h(w)}</div>`));
    return `<div class="wb-condition" data-condition-role="${h(cond.role)}">
      <div class="wb-condition-head">${pillHtml(cond.statusRaw || "UNAVAILABLE", cond.role === "invalidation" ? "invalidation_state" : "confirmation_state")} ${fired}</div>
      ${parts.join("")}
      ${cond.sourceText ? `<details class="wb-tech"><summary>Mô tả gốc (tiếng Anh)</summary><p lang="en">${h(cond.sourceText)}</p></details>` : ""}
    </div>`;
  }
  function referenceHtml(ref, opts) {
    if (!ref) return "";
    const local = isLocalSurface(opts);
    const hasLevel = ref.level !== null || ref.levelRedacted;
    const hasInv = ref.invalidationLevel !== null || ref.invalidationLevelRedacted;
    const levelMarkup = hasLevel
      ? (local && ref.level !== null
        ? `<strong>${h(formatNumber(ref.level, 4))}</strong>`
        : '<span class="cockpit-note" data-public-status-only="true">Có mức tham chiếu (chỉ hiện trạng thái)</span>')
      : '<span class="cockpit-note">chưa có mức</span>';
    const invMarkup = hasInv
      ? (local && ref.invalidationLevel !== null
        ? `<div><b>Mốc giá cần xem lại</b> ${h(formatNumber(ref.invalidationLevel, 4))}${ref.invalidationMethod ? ` <span class="cockpit-note">${h(ref.invalidationMethod.label)}</span>` : ""}</div>`
        : `<div><b>Mốc giá cần xem lại</b> <span class="cockpit-note" data-public-status-only="true">Có mốc cần xem lại (chỉ hiện trạng thái)</span>${ref.invalidationMethod ? ` <span class="cockpit-note">${h(ref.invalidationMethod.label)}</span>` : ""}</div>`)
      : "";
    const publicNote = !local && (hasLevel || hasInv)
      ? `<div class="cockpit-note" data-public-status-note="true">${h(PUBLIC_STATUS_ONLY_NOTE)}.</div>`
      : "";
    const fired = ref.satisfied
      ? '<span class="cockpit-state tone-watch" data-fired="producer-reported">Dữ liệu ghi nhận đã chạm mức tham chiếu</span>'
      : '<span class="cockpit-state tone-neutral" data-fired="not-reported">Chưa chạm mức tham chiếu</span>';
    return `<div class="wb-condition" data-condition-role="reference">
      <div class="wb-condition-head"><b>Mức giá kích hoạt tham chiếu</b> ${levelMarkup} ${fired}</div>
      ${ref.type ? `<div><b>Loại</b> ${h(ref.type.label)}</div>` : ""}
      ${ref.state ? `<div><b>Trạng thái hiện tại</b> ${h(ref.state.label)}</div>` : ""}
      ${invMarkup}
      ${publicNote}
      <div class="cockpit-note">Quyền mở vị thế: ${ref.entryAuthority ? "đã được xác lập" : "chưa được xác lập"}. Mức tham chiếu không phải điểm mua và không tự thay đổi trạng thái hành động.</div>
    </div>`;
  }

  function sectionHtml(id, title, countText, body, open) {
    return `<details class="wb-section" id="${h(id)}"${open ? " open" : ""}><summary><span class="wb-section-title">${h(title)}</span>${countText ? `<span class="wb-section-count">${h(countText)}</span>` : ""}</summary><div class="wb-section-body">${body}</div></details>`;
  }

  function legendHtml() {
    return `<div class="wb-legend"><h6>Cách đọc các nhãn</h6><ul>${Object.keys(EVIDENCE_KINDS).map((k) => `<li>${kindBadgeHtml(k)} ${h({
      SOURCE_FACT: "Số liệu hoặc sự kiện có nguồn công bố cụ thể (kỳ, trang, thời điểm biết).",
      PRODUCER_INFERENCE: "Phân loại hoặc lý do do hệ thống phân tích suy ra từ dữ liệu.",
      CONDITIONAL: "Điều kiện cho tương lai; chưa xảy ra.",
      RESEARCH_ONLY: "Số liệu tính từ dữ liệu nhà cung cấp, chưa phải số liệu chính thức đã kiểm chứng.",
      HISTORICAL: "Thông tin của các phiên hoặc kỳ trước.",
      MISSING: "Chưa có số liệu cần thiết.", STALE: "Số liệu không thuộc phiên/kỳ hiện tại.", BLOCKED: "Chưa đủ điều kiện để tính chỉ tiêu này.",
      INCOMPATIBLE: "Số liệu khác nguồn hoặc khác kỳ, không ghép được.", LIMITATION: "Giới hạn cách dùng dữ liệu.",
      HUMAN_NOTE: "Nội dung bạn tự viết; không phải dữ liệu phân tích.",
    }[k])}</li>`).join("")}</ul>
    <h6 class="mt-2">Vì sao một chỉ tiêu chưa dùng được</h6><ul>${Object.keys(REASON_CATEGORIES).map((k) => `<li><b>${h(REASON_CATEGORIES[k].label)}</b> — ${h(REASON_CATEGORIES[k].text)}</li>`).join("")}</ul></div>`;
  }

  const WATCH_STATE = Object.freeze({
    pending: '<span class="wb-watch-state" data-watch-state="pending">Chưa xảy ra</span>',
    happened: '<span class="wb-watch-state wb-watch-happened" data-watch-state="happened">Đã xảy ra theo dữ liệu</span>',
    reference: '<span class="wb-watch-state" data-watch-state="reference">Mốc tham chiếu</span>',
    now: '<span class="wb-watch-state wb-watch-now" data-watch-state="now">Đang ghi nhận</span>',
  });
  function briefCard(cls, title, body, extraAttrs) {
    return `<div class="wb-brief-card ${cls}"${extraAttrs || ""}><h3 class="wb-brief-title">${title}</h3>${body}</div>`;
  }
  function briefListHtml(rows, limit, moreHref, moreNoun) {
    const shown = rows.slice(0, limit);
    return `<ul class="wb-brief-list">${shown.join("")}</ul>${rows.length > limit ? `<a class="wb-brief-more" href="${moreHref}" data-wb-open-section="${moreHref.slice(1)}">Xem thêm ${rows.length - limit} ${moreNoun}</a>` : ""}`;
  }
  function tagHtml(text) { return text ? `<span class="wb-tag">${h(text)}</span>` : ""; }

  function overviewHtml(m, opts) {
    const surface = resolvePublicationSurface(opts);
    const local = surface === "LOCAL";
    const saved = Boolean(opts && opts.saved);
    const inCompare = Boolean(opts && opts.inCompare);
    const p = m.posture;
    const b = plainBrief(m, { publicationSurface: surface });
    const businessTag = (it) => (it.dimension === "business" && it.period ? `Tài chính kỳ ${it.period}` : DIMENSION_TAGS[it.dimension] || "");
    const cautionList = b.cautions.filter((a) => a.raw !== p.raw || !b.serious);
    const cautionRows = cautionList.map((a) => `<li${a.verbatim ? ' lang="en"' : ""} data-code="${h(a.raw)}">${h(a.label)} ${tagHtml(DIMENSION_TAGS[a.dimension] || "")}</li>`);
    const cautions = `<div class="wb-adverse" role="note" aria-label="Điểm cần thận trọng"${b.serious ? ' data-severity="serious"' : ""}>
        <h3 class="wb-brief-title wb-adverse-title">${b.serious ? "Cần lưu ý trước tiên" : "Điểm cần thận trọng"}${cautionList.length ? ` <span class="wb-brief-count">${cautionList.length}</span>` : ""}</h3>
        ${cautionList.length ? briefListHtml(cautionRows, 4, "#wb-sec-evidence", "điểm") : '<p class="wb-brief-empty">Dữ liệu phiên này không ghi nhận điểm bất lợi riêng cho mã này. Điều đó không có nghĩa là không có rủi ro.</p>'}
      </div>`;
    const posTags = new Set(b.positives.map(businessTag));
    const posTagOnce = posTags.size === 1 ? Array.from(posTags)[0] : "";
    const positives = briefCard("wb-brief-positive", `Điểm tích cực${b.positives.length ? ` <span class="wb-brief-count">${b.positives.length}</span>` : ""}`,
      b.positives.length
        ? `${briefListHtml(b.positives.map((it) => `<li data-code="${h(it.raw || "")}"${it.verbatim ? ' lang="en"' : ""}>${h(it.label)} ${posTagOnce ? "" : tagHtml(businessTag(it))}</li>`), 4, "#wb-sec-evidence", "điểm")}${posTagOnce ? `<p class="wb-brief-foot">Nhóm: ${h(posTagOnce.charAt(0).toLowerCase() + posTagOnce.slice(1))}.</p>` : ""}`
        : '<p class="wb-brief-empty">Chưa có điểm tích cực nào được dữ liệu xác lập ở phiên này.</p>');
    const hasWatchNumeric = Boolean(m.conditions.reference && (m.conditions.reference.level !== null || m.conditions.reference.invalidationLevel !== null || m.conditions.reference.levelRedacted || m.conditions.reference.invalidationLevelRedacted));
    const watch = briefCard("wb-brief-watch", "Điều cần theo dõi",
      b.watch.length
        ? `${briefListHtml(b.watch.map((w) => `<li data-watch-role="${h(w.role)}"><span class="wb-watch-role">${h(w.role)}</span> ${h(w.text)} ${WATCH_STATE[w.state]}</li>`), 4, "#wb-sec-conditions", "điều kiện")}${!local && hasWatchNumeric ? `<p class="cockpit-note" data-public-status-note="true">${h(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}<p class="wb-brief-foot">Điều kiện "chưa xảy ra" chỉ là mốc để theo dõi, không phải dự báo.</p>`
        : '<p class="wb-brief-empty">Chưa có điều kiện xác nhận hay vô hiệu nào được công bố cho mã này.</p>');
    const val = b.valuation;
    const hasLocalFigures = local && val.local && (val.local.metrics || []).length > 0;
    const blockedShown = hasLocalFigures ? val.blockedOutsideLocal : val.blocked;
    const withheldShown = hasLocalFigures ? val.withheldOutsideLocal : val.withheld;
    const renderValFigure = (e) => {
      const valueMarkup = local && e.value && !e.valueRedacted
        ? `<b>${h(e.value)}</b>`
        : '<span class="cockpit-note" data-public-status-only="true">Có dữ liệu nghiên cứu (chỉ hiện trạng thái)</span>';
      return `<li data-code="${h(e.raw)}"><span>${h(e.label)}</span> ${valueMarkup} <span class="cockpit-note">${h(e.period ? (/^\d/.test(e.period) ? `kỳ ${e.period}` : `theo ${e.period.toLowerCase()}`) : "")}</span></li>`;
    };
    const localVal = local ? val.local : { status: "NOT_REQUESTED", metrics: [] };
    const localFigures = localVal.metrics || [];
    const renderLocalFigure = (d) => `<li data-code="${h(d.methodId)}" data-local-eligible="${d.eligible ? "true" : "false"}"><span>${h(d.columnLabel)}</span> <b>${h(d.valueText)}</b> <span class="wb-tag" data-local-usage="${d.eligible ? "screen" : "research-only"}">${h(d.eligibilityText)}</span> <span class="cockpit-note">${h(d.periodText)}</span></li>`;
    const ineligibleNotes = Array.from(new Set(localFigures.filter((d) => !d.eligible).flatMap((d) => d.reasons))).slice(0, 3);
    const emptyValuation = localVal.status === "NO_ROW"
      ? '<p class="wb-brief-empty">Chưa có chỉ số định giá nghiên cứu nào cho mã này, kể cả trong bản LOCAL.</p>'
      : (val.withheld.length && !local
        ? `<p class="wb-brief-empty">${val.withheld.length} phương pháp có trạng thái nghiên cứu nhưng bản công khai chỉ hiện trạng thái, không hiện số.</p>`
        : '<p class="wb-brief-empty">Chưa có chỉ số định giá nào tính được.</p>');
    const valuation = briefCard("wb-brief-valuation", "Định giá cho biết gì?",
      `<p class="wb-brief-strong">${h(val.fairValue)}</p>
      ${val.relative ? `<p>So với nhóm doanh nghiệp tương tự: <b>${h(val.relative)}</b> <span class="cockpit-note">(chỉ để tham khảo)</span></p>` : ""}
      ${localFigures.length ? `<ul class="wb-brief-list wb-brief-figures" data-local-valuation="true">${localFigures.slice(0, 8).map(renderLocalFigure).join("")}</ul>
        <p class="cockpit-note" data-local-valuation-note="true">Số liệu nghiên cứu từ chỉ số định giá LOCAL (bản riêng), không phải số liệu chính thức.${ineligibleNotes.length ? ` Chưa đủ điều kiện sàng lọc vì: ${h(ineligibleNotes.join("; "))}.` : ""}</p>` : ""}
      ${local && localVal.status === "UNAVAILABLE" ? `<p class="cockpit-note" data-local-valuation-unavailable="true">Chỉ số định giá LOCAL: ${h(localVal.reason)}.</p>` : ""}
      ${val.usable.length ? `<ul class="wb-brief-list wb-brief-figures">${val.usable.slice(0, 4).map(renderValFigure).join("")}</ul>` : (localFigures.length ? "" : emptyValuation)}
      ${!local && val.usable.length ? `<p class="cockpit-note" data-public-status-note="true">${h(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}
      ${val.sameMethodDifferentBasis ? `<p class="cockpit-note">${h(val.sameMethodDifferentBasis)} có hai giá trị vì dùng số liệu ở hai thời điểm khác nhau; không so trực tiếp hai con số này.</p>` : ""}
      ${blockedShown.length ? `<p class="cockpit-note">Chưa tính được ${blockedShown.length} chỉ số${hasLocalFigures ? " khác" : ""}: ${h(blockedShown.slice(0, 4).map((x) => x.label).join(", "))}${blockedShown.length > 4 ? ` và ${blockedShown.length - 4} chỉ số khác` : ""}.</p>` : ""}
      ${local && withheldShown.length ? `<p class="cockpit-note" data-withheld-count="${withheldShown.length}">${withheldShown.length} phương pháp ${hasLocalFigures ? "khác " : ""}bị lớp dữ liệu chung giữ lại (chỉ phát hành trạng thái hoặc theo chính sách nguồn) — không phải thiếu dữ liệu.</p>` : ""}
      <p class="wb-brief-foot">Các chỉ số là số liệu tham khảo, không phải giá trị hợp lý. Trang không đưa ra giá mục tiêu.</p>`);
    const mainDetail = (g) => (g.mainDetail ? g.mainDetail.charAt(0).toLowerCase() + g.mainDetail.slice(1) : "");
    const unknownRows = b.unknowns.filter((g) => g.items.length).map((g) => `<li data-theme="${h(g.theme)}"><b>${h(g.label)}</b>: ${g.items.length} chỉ tiêu chưa dùng được — ${h(REASON_CATEGORIES[g.mainCategory].label.toLowerCase())}${mainDetail(g) ? ` (chủ yếu: ${h(mainDetail(g))})` : ""}.</li>`);
    const fz = m.fundamentals;
    const unknown = briefCard("wb-brief-unknown", "Những gì chưa biết",
      `${unknownRows.length ? briefListHtml(unknownRows, 4, "#wb-sec-fundamentals", "nhóm") : '<p class="wb-brief-empty">Không ghi nhận chỉ tiêu tài chính hay định giá nào bị thiếu.</p>'}
      ${b.notApplicableTotal ? `<p class="cockpit-note">${b.notApplicableTotal} chỉ tiêu không áp dụng cho loại hình doanh nghiệp này — không tính là thiếu.</p>` : ""}
      ${b.entityNote ? `<p class="cockpit-note" data-entity-note="true">${h(b.entityNote)}</p>` : ""}
      ${unknownRows.length ? '<p class="wb-brief-foot">Thiếu dữ liệu không có nghĩa là doanh nghiệp đang xấu đi; chỉ là chưa đủ căn cứ để đánh giá phần đó.</p>' : ""}`);
    const trend = briefCard("wb-brief-trend", "Giá đang diễn biến thế nào?",
      `<ul class="wb-brief-list"><li><span class="wb-watch-role">Xu hướng giá</span> <b>${h(b.trend.label)}</b></li>
        ${b.trend.rs ? `<li><span class="wb-watch-role">So với thị trường</span> <b>${h(b.trend.rs)}</b></li>` : ""}
        ${b.trend.leadership ? `<li><span class="wb-watch-role">Vị thế của ngành</span> <b>${h(b.trend.leadership)}</b></li>` : ""}</ul>
      ${b.trend.differ ? '<p class="wb-brief-foot" data-two-lenses="true">Đây là hai cách nhìn khác nhau: xu hướng nói về đường đi của chính giá cổ phiếu, còn "so với thị trường" là sức mạnh tương đối so với các mã khác trong cùng thời gian. Hai kết quả có thể khác nhau và không gộp thành một kết luận.</p>' : ""}`);
    const peerComparison = localPeerComparisonHtml(m, { publicationSurface: surface, foldState: opts && opts.foldState, compactPhone: opts && opts.compactPhone });
    const quickReadMarkup = quickReadHtml(m, { publicationSurface: surface });
    const companyFull = local && typeof m.companyName === "string" ? m.companyName.trim() : "";
    const companyShort = companyFull ? shortCompanyName(companyFull) : "";
    const companyNameHtml = companyShort
      ? `<div class="wb-dossier-company" data-local-company-name="true" title="${h(companyFull)}">${h(companyShort)}</div>`
      : "";
    return `<section class="wb-overview" id="wb-overview" aria-labelledby="wb-dossier-heading" data-dossier-ticker="${h(m.ticker)}" data-publication-surface="${h(surface)}">
      <div class="wb-overview-head">
        <div><div class="section-eyebrow">Hồ sơ cổ phiếu · phiên ${h(fmtDate(m.session) || "—")}</div>
          <h2 id="wb-dossier-heading" class="wb-dossier-title" tabindex="-1">${h(m.ticker)} <span>${h(m.sector.label)}</span></h2>${companyNameHtml}</div>
        <div class="wb-posture">${p.html} ${p.evidenceCurrencyHtml}</div>
      </div>
      ${m.freshness.sessionMismatch ? `<div class="vs-alert vs-alert-warning" role="status">Dữ liệu chi tiết thuộc phiên ${h(fmtDate(m.freshness.cardSession))}, khác phiên đang hiển thị ${h(fmtDate(m.freshness.indexSession))}. Không ghép hai phiên.</div>` : ""}
      ${quickReadMarkup}
      <div class="wb-lead" data-brief="situation">
        <h3 class="wb-brief-title">Tình hình hiện tại</h3>
        <p class="wb-lead-text"><strong>${h(b.postureLabel)}.</strong> ${h(b.meaning)}</p>
        ${b.why.length ? `<p class="wb-lead-why">Lý do chính: ${h(b.why.join("; "))}.</p>` : ""}
      </div>
      ${b.serious ? cautions : ""}
      <div class="wb-brief">
        ${positives}
        ${b.serious ? "" : cautions}
        ${watch}
        ${valuation}${peerComparison ? `\n        ${peerComparison}` : ""}
        ${trend}
        ${unknown}
      </div>
      <div class="wb-certainty" data-brief="certainty"><h3 class="wb-brief-title">Mức độ tin cậy của dữ liệu</h3><ul>${b.data.map((d) => `<li>${h(d)}</li>`).join("")}</ul></div>
      <div class="wb-actions" role="group" aria-label="Thao tác với hồ sơ">
        <button type="button" class="btn btn-sm ${saved ? "btn-outline-warning" : "btn-outline-light"}" data-wb-action="${saved ? "unsave" : "save"}" aria-pressed="${saved ? "true" : "false"}">${saved ? "Bỏ khỏi sổ nghiên cứu" : "Lưu vào sổ nghiên cứu"}</button>
        <button type="button" class="btn btn-sm btn-outline-light" data-wb-action="${inCompare ? "compare-remove" : "compare-add"}">${inCompare ? "Bỏ khỏi danh sách so sánh" : "Thêm vào so sánh"}</button>
        <button type="button" class="btn btn-sm btn-outline-secondary" data-wb-action="open-drawer">Xem thẻ chi tiết đầy đủ</button>
        <span class="wb-actions-secondary">
          <button type="button" class="btn btn-sm btn-link" data-wb-action="export-json">Xuất JSON</button>
          <button type="button" class="btn btn-sm btn-link" data-wb-action="export-html">Tải bản in</button>
          <button type="button" class="btn btn-sm btn-link" data-wb-action="print">In</button>
        </span>
      </div>
      <p class="cockpit-note mb-0">Trang chỉ diễn giải dữ liệu đã công bố: không xếp hạng, không đưa ra giá mục tiêu hay xác suất, và không phải lời khuyên mua bán.</p>
    </section>`;
  }

  function strategyHtml(m) {
    const s = m.strategy;
    const p = m.posture;
    return `<div class="cockpit-grid mb-2">
        <div class="cockpit-kpi"><div class="label">Trạng thái hành động</div><div class="value">${p.html}</div></div>
        <div class="cockpit-kpi"><div class="label">Xu hướng giá</div><div class="value">${pillHtml(s.entryState, "tactical_state")}</div></div>
        <div class="cockpit-kpi"><div class="label">Mức sẵn sàng kỹ thuật</div><div class="value">${pillHtml(s.entryAction, "entry_action")}</div></div>
        <div class="cockpit-kpi"><div class="label">Mức sẵn sàng nghiên cứu</div><div class="value">${pillHtml(s.readiness, "research_readiness")}</div></div>
      </div>
      ${p.conditionClass ? `<p class="mb-1"><span class="cockpit-note">Nhóm tình huống:</span> ${codeHtml(p.conditionClass.raw)}</p>` : ""}
      <h6>Lý do của trạng thái hiện tại <span class="cockpit-note">(theo thứ tự công bố)</span></h6>
      ${itemListHtml(p.reasons) || '<p class="cockpit-note">Chưa có lý do được giữ lại.</p>'}
      ${p.secondaryScreen ? `<div class="cockpit-note mt-2">Sàng lọc nghiên cứu (phụ, không phải quyết định): ${h(p.secondaryScreen.label)}</div>` : ""}
      ${p.priority ? `<div class="cockpit-note">Thứ tự xem xét (chỉ là thứ tự kiểm tra, không thay đổi trạng thái): ${h(p.priority.label)}</div>` : ""}
      ${s.setupTags.length ? `<div class="wb-keyline mt-2"><span class="cockpit-note">Dấu hiệu kỹ thuật:</span> ${s.setupTags.map((t) => pillHtml(t, "setup_tag", "neutral")).join(" ")}</div>` : ""}
      ${s.scenarios.length ? `<h6 class="mt-3">Các kịch bản</h6>
        <div class="wb-list-kind">${kindBadgeHtml("CONDITIONAL")}<span class="cockpit-note">Mỗi kịch bản chỉ xảy ra khi điều kiện của nó được đáp ứng. Không kịch bản nào có xác suất được ước tính.</span></div>
        <ul class="wb-items">${s.scenarios.map((sc) => `<li class="wb-item wb-item-conditional" data-scenario="${h(sc.case)}"><div class="wb-item-head"><span class="wb-item-label"><b>${h(sc.caseLabel)}</b> — ${h(sc.status.label)}</span></div>${sc.reason ? `<div class="wb-item-meta">${h(sc.reason.label)}</div>` : ""}</li>`).join("")}</ul>` : ""}
      ${s.scenarioLimitations.length ? `<ul class="cockpit-list">${s.scenarioLimitations.map((l) => `<li class="cockpit-note">${h(l.label)}</li>`).join("")}</ul>` : ""}
      <div class="cockpit-note">Giá mục tiêu: ${h(codeLabel(s.targetPriceStatus).label)} · Xác suất: ${h(codeLabel(s.probabilityStatus).label)}${p.policyVersion ? ` · Phiên bản quy tắc: ${h(p.policyVersion)}` : ""}</div>`;
  }

  function technicalHtml(m, opts) {
    const local = isLocalSurface(opts);
    const t = m.technical;
    const differ = t.market.marketBucket && trendTone(t.entryState) !== bucketTone(t.market.marketBucket);
    const hasPrice = t.price !== null || t.priceRedacted;
    const hasVolume = t.liquidity.volume !== null || t.liquidity.volumeRedacted;
    const priceCell = hasPrice
      ? (local && t.price !== null
        ? `${h(formatNumber(t.price, 4))} <span class="cockpit-note">(${h(t.priceUnit)})</span>`
        : '<span class="cockpit-note" data-public-status-only="true">Có dữ liệu giá nghiên cứu (chỉ hiện trạng thái)</span>')
      : '<span class="cockpit-note">Chưa có giá được giữ lại</span>';
    const volumeCell = hasVolume
      ? (local && t.liquidity.volume !== null
        ? ` · ${h(formatNumber(t.liquidity.volume, 0))} cổ phiếu${t.liquidity.session ? ` (phiên ${h(fmtDate(t.liquidity.session))})` : ""}`
        : ` · <span class="cockpit-note" data-public-status-only="true">Có dữ liệu khối lượng (chỉ hiện trạng thái)${t.liquidity.session ? ` (phiên ${h(fmtDate(t.liquidity.session))})` : ""}</span>`)
      : "";
    const rows = [
      ["Xu hướng giá", pillHtml(t.entryState, "tactical_state")],
      ["Mức sẵn sàng kỹ thuật", pillHtml(t.entryAction, "entry_action")],
      ["Giá hiện tại", priceCell],
      ["Diễn biến tín hiệu qua nhiều phiên", `${pillHtml(t.signalVelocity.state, "signal_velocity_state")}${t.signalVelocity.reason ? ` <span class="cockpit-note">${h(t.signalVelocity.reason.label)}</span>` : ""}`],
      ["Dòng vốn ngoại và giá", t.flow.cohort === "OUTSIDE_CURRENT_FLOW_RESEARCH_COHORT" ? '<span class="cockpit-note">Chưa thuộc nhóm theo dõi dòng ngoại</span>' : `${pillHtml(t.flow.relationship, "flow_price_relationship")} ${t.flow.foreignFlow ? pillHtml(t.flow.foreignFlow, "foreign_flow_state") : ""}${t.flow.latestSession ? ` <span class="cockpit-note">phiên ${h(fmtDate(t.flow.latestSession))}</span>` : ""}`],
      ["Độ rộng thị trường", pillHtml(t.market.breadth, "data_fitness", "neutral")],
      ["Vị thế của ngành", pillHtml(t.market.leadership, "data_fitness", "neutral")],
      ["Sức mạnh so với thị trường / trong ngành", `${pillHtml(t.market.marketBucket, "data_fitness", "neutral")} / ${pillHtml(t.market.sectorBucket, "data_fitness", "neutral")}`],
      ["Khối lượng giao dịch", `${pillHtml(t.liquidity.readiness, "liquidity_state")}${volumeCell}`],
    ];
    return `<div class="wb-dim-caveat">${h(DIMENSIONS.technical.caveat)} Thiết lập kỹ thuật vẫn được hiển thị đầy đủ dù dữ liệu tài chính thiếu.</div>
      <dl class="wb-dl">${rows.map(([k, v]) => `<div><dt>${h(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>
      ${!local && (hasPrice || hasVolume) ? `<p class="cockpit-note" data-public-status-note="true">${h(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}
      ${differ ? '<p class="cockpit-note" data-two-lenses="true">Xu hướng giá và sức mạnh tương đối là hai phép đo khác nhau: một mã có thể đi ngang nhưng vẫn mạnh hơn phần lớn thị trường trong cùng thời gian, hoặc ngược lại.</p>' : ""}
      <div class="cockpit-note">Khả năng khớp lệnh khối lượng lớn: ${h(codeLabel(t.liquidity.execution, "liquidity_state").label)}. Khối lượng giao dịch chỉ để tham khảo, không cho biết quy mô lệnh phù hợp.</div>`;
  }

  function unknownThemeHtml(g) {
    return `<details class="wb-more wb-theme" data-theme="${h(g.theme)}"><summary><b>${h(g.label)}</b> — ${g.items.length} chỉ tiêu <span class="cockpit-note">(${Object.keys(g.byCategory).map((k) => `${REASON_CATEGORIES[k].label.toLowerCase()}: ${g.byCategory[k]}`).join(" · ")})</span></summary>
      ${g.reasons.map((r) => `<div class="wb-reason-group" data-reason-category="${h(r.category)}" data-reason-code="${h(r.reasonRaw)}">
        <div class="wb-reason-head"><span class="wb-kind wb-kind-gap">${h(REASON_CATEGORIES[r.category].label)}</span> <span class="cockpit-note">${h(r.detail || REASON_CATEGORIES[r.category].text)}${r.rows[0].period ? ` · kỳ ${h(r.rows[0].period)}` : ""}</span></div>
        <ul class="wb-chips">${r.rows.map((x) => `<li data-code="${h(x.raw)}" data-evidence-kind="${h(x.kind)}" title="${h(x.reasonRaw)}">${h(x.label)}</li>`).join("")}</ul></div>`).join("")}
    </details>`;
  }

  function fundamentalsHtml(m, opts) {
    const local = isLocalSurface(opts);
    const f = m.fundamentals;
    const inference = f.establishes.filter((e) => e.kind !== "RESEARCH_ONLY");
    const figures = f.establishes.filter((e) => e.kind === "RESEARCH_ONLY");
    const allGroups = unknownGroups(m).filter((g) => g.theme !== "valuation");
    const groups = allGroups.filter((g) => g.items.length);
    const naRows = allGroups.reduce((out, g) => out.concat(g.notApplicable), []);
    const fundamentalUnavailable = groups.reduce((n, g) => n + g.items.length, 0);
    const head = `<div class="wb-keyline"><span class="cockpit-note">Loại hình:</span> ${pillHtml(f.entityClass === "unknown" ? "" : f.entityClass, "entity_type", "neutral")} ${f.family ? `<span class="cockpit-note">${h(f.family.label)}</span>` : ""} ${f.period ? `<span class="cockpit-note">Kỳ tài chính ${h(f.period)}</span>` : ""} ${f.freshness ? pillHtml(f.freshness, "freshness") : ""}</div>
      ${f.isBank ? '<div class="wb-bank-note">Ngân hàng dùng thước đo riêng (biên lãi ròng, nợ xấu, cho vay/huy động…). Không đọc theo biên lợi nhuận hay P/E của doanh nghiệp phi tài chính.</div>' : (ENTITY_NOTES[f.entityClass] ? `<div class="wb-bank-note">${h(ENTITY_NOTES[f.entityClass])}</div>` : "")}
      ${f.limitations.length ? `<ul class="cockpit-list">${f.limitations.map((l) => `<li class="cockpit-note">${h(l)}</li>`).join("")}</ul>` : ""}`;
    return `${head}
      <h6>Đánh giá tổng hợp từ báo cáo tài chính</h6>
      ${itemListHtml(inference) || '<p class="cockpit-note">Chưa có đánh giá tổng hợp nào cho kỳ này.</p>'}
      <h6 class="mt-3">Các con số tham khảo</h6>
      ${!local && figures.length ? `<p class="cockpit-note" data-public-status-note="true">${h(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}
      ${itemListHtml(figures, { limit: 6, hideNumericValue: !local }) || '<p class="cockpit-note">Dữ liệu tài chính hiện chưa xác lập được con số nào cho mã này.</p>'}
      <h6 class="mt-3">Chỉ tiêu chưa dùng được <span class="cockpit-note">(${fundamentalUnavailable})</span></h6>
      ${groups.length ? `<p class="cockpit-note">Nhóm theo chủ đề; mỗi lý do chung chỉ nêu một lần. Mở từng nhóm để xem đủ danh sách.</p>${groups.map(unknownThemeHtml).join("")}` : '<p class="cockpit-note">Không có chỉ tiêu bị thiếu được ghi nhận.</p>'}
      ${naRows.length ? `<p class="cockpit-note" data-reason-category="NOT_APPLICABLE">Không áp dụng cho loại hình doanh nghiệp này (không phải thiếu dữ liệu): ${naRows.map((x) => `<span data-code="${h(x.raw)}" title="${h(x.reasonRaw)}">${h(x.label)}</span>`).join(", ")}.</p>` : ""}
      ${f.unavailableStates.length ? `<p class="cockpit-note">Chưa có đánh giá tổng hợp cho: ${h(f.unavailableStates.map((x) => x.label).join(", "))}.</p>` : ""}
      ${f.notApplicableCount ? `<p class="cockpit-note">${f.notApplicableCount} chỉ tiêu không áp dụng cho loại hình doanh nghiệp này (không tính là thiếu).</p>` : ""}`;
  }

  function valuationCountText(m, local) {
    const v = m.valuation;
    const parts = [];
    const hasLocal = local && v.local.metrics.length > 0;
    if (hasLocal) parts.push(`${v.local.metrics.length} chỉ số LOCAL có số`);
    if (!hasLocal || v.establishes.length) parts.push(`${v.establishes.length} ${hasLocal ? "có số ở lớp dữ liệu chung" : "tính được"}`);
    const withheld = hasLocal ? v.withheldOutsideLocal : v.withheld;
    const unavailable = hasLocal ? v.unavailableOutsideLocal : v.unavailable;
    if (withheld.length) parts.push(`${withheld.length} ${hasLocal ? "khác " : ""}bị giữ lại`);
    parts.push(`${unavailable.length} ${hasLocal ? "khác " : ""}chưa tính được`);
    return parts.join(" · ");
  }

  function localValuationHtml(lv) {
    if (lv.status === "UNAVAILABLE") return `<p class="cockpit-note" data-local-valuation-unavailable="true">${h(lv.reason)}.</p>`;
    if (lv.status === "NO_ROW") return '<p class="cockpit-note">Chỉ số định giá LOCAL chưa có số cho mã này.</p>';
    if (lv.status !== "LOADED") return "";
    const rows = lv.metrics.map((d) => `<tr role="row" data-local-method="${h(d.methodId)}">
        <td role="cell" data-label="Chỉ số"><b>${h(d.columnLabel)}</b><div class="cockpit-note">${h(d.methodLabel)}</div></td>
        <td role="cell" data-label="Giá trị"><b>${h(d.valueText)}</b>${d.normalizedText ? `<div class="cockpit-note">Nếu thay quý đột biến bằng trung vị các quý còn lại: ${h(d.normalizedText)}</div>` : ""}</td>
        <td role="cell" data-label="Mức dùng"><span class="cockpit-state tone-${d.eligible ? "constructive" : "neutral"}">${h(d.eligibilityText)}</span>${d.inconsistent ? '<div class="cockpit-note">Không nhất quán giữa các chỉ số — không ghép</div>' : ""}</td>
        <td role="cell" data-label="Kỳ, bậc &amp; nguồn">${h([fmtDatesInText(d.periodText), d.tierLabel, d.providerLabel].filter(Boolean).join(" · "))}${d.shareBasisDate ? `<div class="cockpit-note">Số cổ phiếu tính đến ${h(fmtDate(d.shareBasisDate))}</div>` : ""}</td>
        <td role="cell" data-label="Lý do chưa đủ điều kiện sàng lọc">${d.reasons.length ? `<ul class="wb-reason-list">${d.reasons.map((r) => `<li>${h(r)}</li>`).join("")}</ul>` : '<span class="cockpit-note">Không có</span>'}</td>
      </tr>`).join("");
    return `<div class="table-responsive wb-local-val-wrap"><table class="cockpit-table wb-table" role="table" data-local-valuation-table="true"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Chỉ số</th><th role="columnheader" scope="col">Giá trị</th><th role="columnheader" scope="col">Mức dùng</th><th role="columnheader" scope="col">Kỳ, bậc &amp; nguồn</th><th role="columnheader" scope="col">Lý do chưa đủ điều kiện sàng lọc</th></tr></thead><tbody role="rowgroup">${rows}</tbody></table></div>
      ${lv.shareStatus ? `<p class="cockpit-note">Cơ sở số cổ phiếu: ${h(lv.shareStatus)}.</p>` : ""}
      ${lv.rowWarnings.length ? `<p class="cockpit-note">Cảnh báo chung: ${h(lv.rowWarnings.join("; "))}.</p>` : ""}
      ${lv.priceBasisReview ? `<p class="cockpit-note" data-price-basis-review="true" title="${h(lv.priceBasisReview)}">Cơ sở giá phiên đang được rà soát độc lập — các chỉ số dựa trên giá chỉ để quan sát.</p>` : ""}
      <p class="cockpit-note">"Đủ điều kiện sàng lọc" vẫn là số liệu nghiên cứu, không phải giá trị hợp lý hay khuyến nghị. "Chỉ để tham khảo": đọc kèm lý do bên cạnh.</p>`;
  }

  function valuationHtml(m, opts) {
    const local = isLocalSurface(opts);
    const v = m.valuation;
    const localSection = local && v.local.status !== "NOT_REQUESTED"
      ? `<h6>Chỉ số định giá LOCAL (bản nghiên cứu riêng)</h6>${localValuationHtml(v.local)}`
      : "";
    const withheldSection = v.withheld.length
      ? `<h6 class="mt-3">Phương pháp bị lớp dữ liệu chung giữ lại</h6><p class="cockpit-note">${local ? "Lớp dữ liệu chung (workspace) không phát hành số cho các phương pháp này; khi có, số liệu nghiên cứu nằm ở bảng LOCAL phía trên." : "Bản công khai chỉ hiện trạng thái cho các phương pháp này."} Đây không phải thiếu dữ liệu.</p>${itemListHtml(v.withheld, { hideNumericValue: true })}`
      : "";
    const g = unknownGroups(m).find((x) => x.theme === "valuation");
    const valEst = v.establishes.length ? itemListHtml(v.establishes.map((e) => Object.assign({}, e, {
      detail: [e.availability ? e.availability.label : "", e.shareBasis, e.peer ? `So với nhóm tương tự: ${e.peer.status.label}${e.peer.count !== null ? ` · ${e.peer.count} mã` : ""}` : ""].filter(Boolean).join(" · "),
    })), { hideNumericValue: !local }) : '<p class="cockpit-note">Chưa có phương pháp định giá nào có giá trị được giữ lại.</p>';
    return `<div class="wb-keyline">${pillHtml(v.relativeState, "valuation_state")} ${v.displayState ? `<span class="cockpit-note">${h(v.displayState.label)}</span>` : ""} ${v.shareBasis ? `<span class="cockpit-note">${h(v.shareBasis.label)}</span>` : ""}</div>
      <div class="wb-dim-caveat">${h(DIMENSIONS.valuation.caveat)} Giá trị hợp lý: ${v.intrinsic ? `${h(v.intrinsic.readiness.label)} — ${h(v.intrinsic.reason.label)}` : "chưa được công bố"}. Giá mục tiêu: ${h(v.targetPrice.label)}.</div>
      ${localSection}
      <h6${localSection ? ' class="mt-3"' : ""}>${local ? "Chỉ số có số ở lớp dữ liệu chung" : "Chỉ số tính được (để tham khảo)"}</h6>
      ${!local && v.establishes.length ? `<p class="cockpit-note" data-public-status-note="true">${h(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}${valEst}
      ${withheldSection}
      <h6 class="mt-3">Chỉ số chưa tính được</h6>${g && g.items.length ? unknownThemeHtml(g) : '<p class="cockpit-note">Không có phương pháp nào bị thiếu.</p>'}
      ${g && g.notApplicable.length ? `<p class="cockpit-note" data-reason-category="NOT_APPLICABLE">Không áp dụng cho loại hình doanh nghiệp này (không phải thiếu dữ liệu): ${g.notApplicable.map((x) => `<span data-code="${h(x.raw)}" title="${h(x.reasonRaw)}">${h(x.label)}</span>`).join(", ")}.</p>` : ""}`;
  }

  function conditionsHtml(m, opts) {
    const c = m.conditions;
    return `<p class="cockpit-note">Các mốc để biết khi nào nhận định được xác nhận, yếu đi hoặc cần xem lại. Điều kiện cho phiên tương lai không bao giờ được hiển thị như đã xảy ra.</p>
      <h6>Xác nhận</h6>${c.confirmation.map((cond) => conditionHtml(cond, opts)).join("")}${referenceHtml(c.reference, opts)}
      ${c.bull ? `<div class="cockpit-note">Kịch bản tích cực — ${h(c.bull.status.label)}${c.bull.reason ? `: ${h(c.bull.reason.label)}` : ""}</div>` : ""}
      <h6 class="mt-3">Suy yếu</h6>${c.weakening.length ? `<ul class="wb-items">${c.weakening.map((w) => `<li class="wb-item">${kindBadgeHtml(w.kind)} <span class="wb-item-label">${h(w.label)}</span>${w.detail ? `<div class="wb-item-meta">${h(w.detail)}</div>` : ""}</li>`).join("")}</ul>` : '<p class="cockpit-note">Chưa có điều kiện suy yếu riêng.</p>'}
      <h6 class="mt-3">Vô hiệu / xem xét lại</h6>${c.invalidation.map((cond) => conditionHtml(cond, opts)).join("")}
      ${c.fundamentalInvalidation ? `<div class="wb-condition" data-condition-role="fundamental-invalidation"><div class="wb-condition-head"><b>Điều kiện về nền tảng</b> ${pillHtml(c.fundamentalInvalidation.statusRaw, "invalidation_state")} ${c.fundamentalInvalidation.fired ? '<span class="cockpit-state tone-adverse" data-fired="producer-reported">Dữ liệu ghi nhận đã xảy ra</span>' : '<span class="cockpit-state tone-neutral" data-fired="future">Chưa xảy ra — điều kiện cho kỳ báo cáo tới</span>'}</div>
        ${c.fundamentalInvalidation.dimension ? `<div><b>Khía cạnh</b> ${h(c.fundamentalInvalidation.dimension)}${c.fundamentalInvalidation.baseline ? ` · hiện tại ${h(c.fundamentalInvalidation.baseline)}` : ""}${c.fundamentalInvalidation.watch ? ` · cần xem lại nếu chuyển sang ${h(c.fundamentalInvalidation.watch)}` : ""}</div>` : ""}
        ${c.fundamentalInvalidation.asOf ? `<div class="cockpit-note">Kỳ cơ sở ${h(fmtDate(c.fundamentalInvalidation.asOf))}</div>` : ""}</div>` : ""}`;
  }

  // Display order only: questions whose single root cause blocks the most figures come first.
  // The question set, identities and texts are unchanged.
  function questionOrder(gaps) {
    return gaps.map((g, i) => ({ g, i, w: arr(g.members).length || 1 })).sort((a, b) => b.w - a.w || a.i - b.i).map((x) => x.g);
  }
  function questionsHtml(m, journalEntry) {
    const userQs = journalEntry ? journalEntry.questions : [];
    const tracked = new Set(userQs.map((q) => q.gap_key).filter(Boolean));
    const li = (g) => `<li class="wb-item wb-item-gap" data-gap-key="${h(g.key)}" data-evidence-kind="${h(g.kind)}">
        <div class="wb-question">${h(g.question.text)}</div>
        <div class="wb-item-meta"><span class="wb-kind wb-kind-gap">${h(REASON_CATEGORIES[reasonCategory(g.kind, g.reasonRaw || g.key)].label)}</span>${g.source ? ` · nguồn ${h(g.source)}` : ""}</div>
        ${journalEntry ? (tracked.has(g.key) ? '<span class="cockpit-note">Đã đưa vào sổ nghiên cứu</span>' : `<button type="button" class="btn btn-sm btn-outline-light" data-wb-action="track-question" data-gap-key="${h(g.key)}">Theo dõi câu hỏi này</button>`) : ""}
      </li>`;
    if (!m.gaps.length) return '<p class="cockpit-note">Không ghi nhận khoảng trống dữ liệu cho mã này.</p>';
    const ordered = questionOrder(m.gaps);
    const top = ordered.slice(0, 5);
    const topKeys = new Set(top.map((g) => g.key));
    const rest = m.gaps.filter((g) => !topKeys.has(g.key));
    const byAxis = {};
    rest.forEach((g) => { (byAxis[g.axis] = byAxis[g.axis] || []).push(g); });
    const restHtml = Object.keys(byAxis).sort().map((axis) => `<div class="wb-dim"><div class="wb-dim-head">${h(axisLabel(axis) === "Trục dữ liệu khác" ? "Khác" : axisLabel(axis))} <span class="cockpit-note">(${byAxis[axis].length})</span></div><ul class="wb-items">${byAxis[axis].map(li).join("")}</ul></div>`).join("");
    return `<p class="cockpit-note">Mỗi câu hỏi xuất phát từ một khoảng trống dữ liệu đã công bố; các chỉ tiêu cùng thiếu một nguồn được gộp vào một câu hỏi. Đây không phải nhận định mới.${journalEntry ? "" : " Lưu hồ sơ vào sổ nghiên cứu để theo dõi từng câu hỏi."}</p>
      <h6>Câu hỏi ảnh hưởng nhiều chỉ tiêu nhất</h6><ul class="wb-items" data-questions="top">${top.map(li).join("")}</ul>
      ${rest.length ? `<details class="wb-more" data-questions="rest"><summary>Xem ${rest.length} câu hỏi còn lại</summary>${restHtml}</details>` : ""}`;
  }

  function freshnessHtml(m) {
    const f = m.freshness;
    return `<div class="table-responsive"><table class="cockpit-table wb-table"><thead><tr><th>Nhóm dữ liệu</th><th>Độ mới</th><th>Phiên/kỳ nguồn</th><th>Mức đủ điều kiện</th></tr></thead><tbody>${f.axes.map((a) => `<tr><td>${h(a.label)}</td><td>${pillHtml(a.freshness, "freshness")}</td><td>${h(fmtDate(a.source) || "—")}</td><td>${h(a.qualification || "—")}</td></tr>`).join("")}</tbody></table></div>
      <p class="cockpit-note mb-1">${f.currentAxes}/${f.axes.length} nhóm dữ liệu thuộc phiên hiện tại · ${f.metricsAvailable}/${f.metricsTotal} chỉ tiêu hiển thị có giá trị. Đây là số đếm độ đầy đủ, không phải điểm đánh giá.</p>
      ${f.deepEvidence ? `<p class="cockpit-note mb-0">Bằng chứng chuyên sâu: ${h(f.deepEvidence)}</p>` : ""}`;
  }

  function provenanceHtml(m) {
    const codes = [];
    const push = (label, raw) => { if (raw) codes.push([label, raw]); };
    push("Trạng thái hành động", m.posture.raw);
    if (m.posture.conditionClass) push("Nhóm tình huống", m.posture.conditionClass.raw);
    m.posture.reasons.forEach((r) => push("Lý do", r.raw));
    push("Xu hướng giá", m.technical.entryState);
    m.fundamentals.unavailable.concat(m.valuation.unavailable).forEach((u) => push(u.label, u.reasonRaw));
    return `${legendHtml()}
      <h6 class="mt-3">Nguồn gốc dữ liệu</h6>
      <p class="cockpit-note">Hồ sơ là bản đọc lại dữ liệu đã công bố, không phải gói dữ liệu niêm phong của hệ thống phân tích.</p>
      <dl class="wb-dl wb-dl-mono">${m.provenance.map((r) => `<div><dt>${h(r.label)}</dt><dd class="wb-mono">${h(r.value)}</dd></div>`).join("")}</dl>
      <details class="wb-tech"><summary>Mã trạng thái và mã lý do gốc (${codes.length})</summary><dl class="wb-dl wb-dl-mono">${codes.map(([k, v]) => `<div><dt>${h(k)}</dt><dd class="wb-mono">${h(v)}</dd></div>`).join("")}</dl></details>`;
  }

  function notesHtml(m, entry, stale) {
    if (!entry) {
      return `<div class="wb-note-empty">${kindBadgeHtml("HUMAN_NOTE")} <span>Lưu hồ sơ vào sổ nghiên cứu để viết giả thuyết, câu hỏi và điều kiện bạn muốn theo dõi. Ghi chú chỉ nằm trong trình duyệt này.</span>
        <button type="button" class="btn btn-sm btn-outline-light" data-wb-action="save">Lưu vào sổ nghiên cứu</button></div>`;
    }
    const open = entry.questions.filter((q) => q.status === "open").length;
    return `<div class="wb-notes" data-journal-entry="${h(entry.id)}">
      <div class="wb-notes-head">${kindBadgeHtml("HUMAN_NOTE")} <span class="cockpit-note">Lưu từ phiên ${h(fmtDate(entry.session_saved))} · cập nhật ${h(fmtDate(entry.updated_at))}</span></div>
      ${stale && stale.sessionDiffers ? `<div class="vs-alert vs-alert-warning" role="status">Ghi chú được viết ở phiên ${h(fmtDate(entry.session_saved))}; dữ liệu đang hiển thị thuộc phiên ${h(fmtDate(stale.currentSession))}. Hãy đọc lại các điều kiện trước khi dùng ghi chú.</div>` : ""}
      <label class="form-label" for="wb-hypothesis">Giả thuyết của bạn</label>
      <textarea id="wb-hypothesis" class="form-control form-control-sm wb-textarea" rows="3" maxlength="${LIMITS.hypothesis}" data-wb-field="hypothesis" placeholder="Bạn đang kiểm tra điều gì về mã này?">${h(entry.hypothesis)}</textarea>
      <div class="wb-note-status cockpit-note" aria-live="polite" data-wb-save-status></div>
      <h6 class="mt-3">Câu hỏi nghiên cứu <span class="cockpit-note">(${open} đang mở / ${entry.questions.length})</span></h6>
      <ul class="wb-note-list">${entry.questions.map((q) => `<li data-question-id="${h(q.id)}" data-status="${h(q.status)}">
        <button type="button" class="btn btn-sm ${q.status === "reviewed" ? "btn-outline-success" : "btn-outline-light"}" data-wb-action="toggle-question" data-question-id="${h(q.id)}" aria-pressed="${q.status === "reviewed" ? "true" : "false"}">${q.status === "reviewed" ? "Đã xem xét" : "Đang mở"}</button>
        <span class="wb-note-text">${h(q.text)}</span>${q.origin === "producer_gap" ? ' <span class="cockpit-note">(từ khoảng trống dữ liệu)</span>' : ""}
        <button type="button" class="btn btn-sm btn-link wb-remove" data-wb-action="remove-question" data-question-id="${h(q.id)}" aria-label="Xóa câu hỏi">Xóa</button></li>`).join("") || '<li class="cockpit-note">Chưa có câu hỏi.</li>'}</ul>
      <form class="wb-inline-form" data-wb-form="question"><label class="vs-visually-hidden" for="wb-new-question">Câu hỏi mới</label><input id="wb-new-question" class="form-control form-control-sm" maxlength="${LIMITS.item}" placeholder="Thêm câu hỏi…" autocomplete="off"><button type="submit" class="btn btn-sm btn-outline-light">Thêm</button></form>
      <h6 class="mt-3">Điều kiện bạn muốn theo dõi</h6>
      <ul class="wb-note-list">${entry.conditions.map((c) => `<li data-condition-id="${h(c.id)}"><span class="wb-note-text">${h(c.text)}</span><button type="button" class="btn btn-sm btn-link wb-remove" data-wb-action="remove-condition" data-condition-id="${h(c.id)}" aria-label="Xóa điều kiện">Xóa</button></li>`).join("") || '<li class="cockpit-note">Chưa có điều kiện.</li>'}</ul>
      <form class="wb-inline-form" data-wb-form="condition"><label class="vs-visually-hidden" for="wb-new-condition">Điều kiện mới</label><input id="wb-new-condition" class="form-control form-control-sm" maxlength="${LIMITS.item}" placeholder="Ví dụ: đọc lại khi có báo cáo quý mới" autocomplete="off"><button type="submit" class="btn btn-sm btn-outline-light">Thêm</button></form>
      <p class="cockpit-note mt-2 mb-0">Ghi chú của bạn không phải dữ liệu phân tích và không thay đổi trạng thái hành động.</p>
    </div>`;
  }

  const FOLD_STORAGE_KEY = "wb.dossier.fold.v1";
  const QUICK_READ_NCI_LARGE_SHARE = 0.10;
  const FOLDABLE_SECTIONS = new Set([
    "wb-sec-evidence",
    "wb-sec-conditions",
    "wb-sec-posture",
    "wb-sec-technical",
    "wb-sec-fundamentals",
    "wb-sec-valuation",
    "wb-sec-questions",
    "wb-sec-freshness",
    "wb-sec-history",
    "wb-sec-provenance",
  ]);
  const QUICK_READ_SKIP_EQ_CODES = new Set([
    "EARNINGS_QUALITY:REVIEWED_TTM_BRIDGE_ONLY",
    "EARNINGS_QUALITY:NOT_EVALUATED",
  ]);

  function isCompactPhone(opts) {
    if (opts && typeof opts.compactPhone === "boolean") return opts.compactPhone;
    if (typeof window === "undefined") return false;
    try {
      if (typeof window.matchMedia === "function") return Boolean(window.matchMedia("(max-width: 480px)").matches);
      return Number(window.innerWidth) > 0 && Number(window.innerWidth) <= 480;
    } catch (err) {
      return false;
    }
  }
  function loadFoldState(storage) {
    const out = {};
    try {
      const store = storage || (typeof window !== "undefined" ? window.sessionStorage : null);
      if (!store || typeof store.getItem !== "function") return out;
      const raw = store.getItem(FOLD_STORAGE_KEY);
      if (!raw) return out;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return out;
      Object.keys(parsed).forEach((k) => {
        if (typeof parsed[k] === "boolean") out[k] = parsed[k];
      });
    } catch (err) {
      return out;
    }
    return out;
  }
  function saveFoldState(id, isOpen, storage) {
    if (!id) return false;
    try {
      const store = storage || (typeof window !== "undefined" ? window.sessionStorage : null);
      if (!store || typeof store.setItem !== "function") return false;
      const state = loadFoldState(store);
      state[id] = Boolean(isOpen);
      store.setItem(FOLD_STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      return false;
    }
  }
  function resolveFoldOpen(id, defaultOpen, foldState, compactPhone) {
    if (foldState && Object.prototype.hasOwnProperty.call(foldState, id) && typeof foldState[id] === "boolean") {
      return foldState[id];
    }
    if (compactPhone && (id === "wb-dossier-peer" || FOLDABLE_SECTIONS.has(id))) {
      return false;
    }
    return Boolean(defaultOpen);
  }
  function dossierConditionsCount(m) {
    const c = obj(m && m.conditions);
    return arr(c.confirmation).length
      + arr(c.invalidation).length
      + arr(c.weakening).length
      + (c.reference ? 1 : 0)
      + (c.fundamentalInvalidation ? 1 : 0);
  }
  function dossierSections(m, opts) {
    if (!m) return [];
    const o = opts || {};
    const surface = resolvePublicationSurface(o);
    const local = surface === "LOCAL";
    const entry = o.journalEntry || null;
    const ev = obj(m.evidence);
    const out = [];
    if (local && m.quickRead && m.quickRead.ok && arr(m.quickRead.items).length > 0) {
      out.push({ id: "wb-quick-read", label: "Đọc nhanh" });
    }
    out.push({ id: "wb-overview", label: "Tổng quan" });
    if (local && m.localPeerComparison && m.localPeerComparison.ok === true && m.localPeerComparison.filledRows > 0) {
      out.push({ id: "wb-dossier-peer", label: "Cùng ngành" });
    }
    if (arr(ev.support).length + arr(ev.counter).length + arr(ev.neutral).length > 0) {
      out.push({ id: "wb-sec-evidence", label: "Bằng chứng" });
    }
    if (dossierConditionsCount(m) > 0) {
      out.push({ id: "wb-sec-conditions", label: "Điều kiện" });
    }
    if (m.posture || m.strategy) {
      out.push({ id: "wb-sec-posture", label: "Trạng thái" });
    }
    const tech = obj(m.technical);
    const liq = obj(tech.liquidity);
    if (tech.entryState || tech.entryAction || tech.price !== null || tech.priceRedacted || liq.readiness || liq.volume !== null || liq.volumeRedacted || obj(tech.market).breadth || obj(tech.market).leadership) {
      out.push({ id: "wb-sec-technical", label: "Kỹ thuật" });
    }
    const fund = obj(m.fundamentals);
    if (arr(fund.establishes).length + arr(fund.unavailable).length + arr(fund.unavailableStates).length + arr(fund.limitations).length > 0) {
      out.push({ id: "wb-sec-fundamentals", label: "Tài chính" });
    }
    const val = obj(m.valuation);
    const hasLocalVal = local && obj(val.local).metrics && arr(val.local.metrics).length > 0;
    if (hasLocalVal || arr(val.establishes).length + arr(val.withheld).length + arr(val.unavailable).length > 0 || val.relativeState || val.displayState) {
      out.push({ id: "wb-sec-valuation", label: "Định giá" });
    }
    if (arr(m.gaps).length > 0) {
      out.push({ id: "wb-sec-questions", label: "Câu hỏi" });
    }
    if (arr(obj(m.freshness).axes).length > 0) {
      out.push({ id: "wb-sec-freshness", label: "Độ mới" });
    }
    if (entry) {
      out.push({ id: "wb-sec-notes", label: "Ghi chú" });
    }
    if (o.historyHtml) {
      out.push({ id: "wb-sec-history", label: "Lịch sử" });
    }
    if (arr(m.provenance).length > 0) {
      out.push({ id: "wb-sec-provenance", label: "Nguồn" });
    }
    return out;
  }
  function sectionNavHtml(m, opts) {
    const sections = dossierSections(m, opts);
    if (sections.length < 2) return "";
    return `<nav class="wb-secnav" aria-label="Mục trong hồ sơ"><div class="wb-secnav-list">${sections.map((s, idx) =>
      `<a class="wb-secnav-chip" href="#${h(s.id)}" data-wb-secnav-link="${h(s.id)}" data-wb-open-section="${h(s.id)}"${idx === 0 ? ' aria-current="location"' : ""}>${h(s.label)}</a>`
    ).join("")}</div></nav>`;
  }

  function qrFmtNum(value, digits, fixed) {
    if (!isFiniteNum(value)) return "—";
    const rounded = Math.round(value * Math.pow(10, digits)) / Math.pow(10, digits);
    const norm = Object.is(rounded, -0) || rounded === 0 ? 0 : value;
    return norm.toLocaleString("vi-VN", {
      minimumFractionDigits: fixed ? digits : 0,
      maximumFractionDigits: digits,
    });
  }
  function qrFormatPeriod(raw) {
    const s = str(raw).trim();
    if (!s) return "";
    if (/^\d{4}-Q[1-4]$/i.test(s)) return `kỳ ${s}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `ngày ${s}`;
    return `kỳ ${s}`;
  }
  function qrIsUsableSection(sec) {
    if (!sec || typeof sec !== "object" || Array.isArray(sec)) return false;
    if (sec.usable === false || sec.screen_eligible === false) return false;
    const status = str(sec.status).trim();
    if (status && /^(UNAVAILABLE|BLOCKED|NOT_AVAILABLE|INCOMPATIBLE)$/i.test(status)) return false;
    return true;
  }
  function quickReadPeerSentence(peerComparison) {
    if (!peerComparison || peerComparison.ok !== true || !Array.isArray(peerComparison.rows)) return null;
    const order = ["pe_ttm", "pb", "ev_sales"];
    let chosen = null;
    for (let i = 0; i < order.length; i++) {
      const r = peerComparison.rows.find((row) => row && row.id === order[i]);
      if (r && r.enoughPeers === true && r.ownEligible === true && !r.ownMissing
          && isFiniteNum(r.ownValue) && isFiniteNum(r.median) && str(r.periodEnd).trim()) {
        chosen = r;
        break;
      }
    }
    if (!chosen) return null;
    const diff = chosen.ownValue - chosen.median;
    const cmp = Math.abs(diff) <= 1e-9
      ? `ngang bằng trung vị ngành ${chosen.medianText}`
      : (diff < 0 ? `thấp hơn trung vị ngành ${chosen.medianText}` : `cao hơn trung vị ngành ${chosen.medianText}`);
    return {
      id: "peer_multiple",
      text: `${chosen.label} kỳ ${str(chosen.periodEnd).trim()} là ${chosen.ownText}, ${cmp} (${chosen.peerCount.toLocaleString("vi-VN")} công ty cùng ngành).`,
      target: "wb-dossier-peer",
      linkLabel: "Xem so sánh ngành",
    };
  }
  function quickReadRevenueMarginSentence(localRow, peerComparison, fallbackPeriod) {
    const rev = localRow && localRow.reviewed_revenue;
    if (!qrIsUsableSection(rev)) return null;
    const ws = getInvestmentWorkspace();
    let basePeriod = "";
    let growthVal = null;
    if (isFiniteNum(rev.ytd_growth)) {
      growthVal = rev.ytd_growth;
      basePeriod = "9 tháng";
    } else if (isFiniteNum(rev.fiscal_growth)) {
      growthVal = rev.fiscal_growth;
      const months = isFiniteNum(rev.fiscal_months) && rev.fiscal_months > 0 ? Math.round(rev.fiscal_months) : null;
      basePeriod = months ? `${months} tháng đầu năm tài chính` : "đầu năm tài chính";
    }
    const hasGrowth = growthVal !== null;
    const growthDir = hasGrowth ? (growthVal > 1e-9 ? 1 : (growthVal < -1e-9 ? -1 : 0)) : 0;
    let growthClause = "";
    if (hasGrowth) {
      if (growthVal > 2) {
        growthClause = `tăng gấp ${(1 + growthVal).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} lần so với cùng kỳ`;
      } else if (growthDir > 0) {
        const gText = ws && typeof ws.formatLocalRevenueGrowth === "function"
          ? ws.formatLocalRevenueGrowth(growthVal).replace(/^\+/, "")
          : `${qrFmtNum(growthVal * 100, 1, true)}%`;
        growthClause = `tăng ${gText} so với cùng kỳ`;
      } else if (growthDir < 0) {
        const gAbs = ws && typeof ws.formatLocalRevenueGrowth === "function"
          ? ws.formatLocalRevenueGrowth(Math.abs(growthVal)).replace(/^\+/, "")
          : `${qrFmtNum(Math.abs(growthVal) * 100, 1, true)}%`;
        growthClause = `giảm ${gAbs} so với cùng kỳ`;
      } else {
        growthClause = "đi ngang (0,0%) so với cùng kỳ";
      }
    }
    const hasGm = isFiniteNum(rev.ytd_gross_margin);
    const hasPriorGm = isFiniteNum(rev.prior_ytd_gross_margin);
    let gmDir = 0;
    let gmClause = "";
    let gmText = "";
    let deltaAbsText = "";
    if (hasGm) {
      gmText = `${qrFmtNum(rev.ytd_gross_margin * 100, 1, true)}%`;
      if (hasPriorGm) {
        const deltaPp = Math.round((rev.ytd_gross_margin - rev.prior_ytd_gross_margin) * 1000) / 10;
        const safeDelta = Object.is(deltaPp, -0) || deltaPp === 0 ? 0 : deltaPp;
        gmDir = safeDelta > 0 ? 1 : (safeDelta < 0 ? -1 : 0);
        deltaAbsText = `${qrFmtNum(Math.abs(safeDelta), 1, true)} điểm %`;
        if (gmDir > 0) gmClause = `biên lãi gộp tăng ${deltaAbsText} lên ${gmText}`;
        else if (gmDir < 0) gmClause = `biên lãi gộp giảm ${deltaAbsText} xuống ${gmText}`;
        else gmClause = `biên lãi gộp không đổi ở mức ${gmText}`;
      }
    }
    if (!hasGrowth && !(hasGm && hasPriorGm)) return null;
    const rawPeriod = str(rev.period_end).trim() || str(rev.as_of).trim() || str(obj(localRow && localRow.reviewed_debt).as_of).trim() || str(fallbackPeriod).trim();
    const periodBase = basePeriod || "9 tháng";
    const periodText = rawPeriod ? `${periodBase} (${qrFormatPeriod(rawPeriod)})` : periodBase;
    let text = "";
    if (hasGrowth && hasGm && hasPriorGm) {
      const opposite = (growthDir > 0 && gmDir < 0) || (growthDir < 0 && gmDir > 0);
      text = `Doanh thu ${periodText} ${growthClause}${opposite ? " nhưng " : " và "}${gmClause}.`;
    } else if (hasGrowth && hasGm) {
      text = `Doanh thu ${periodText} ${growthClause}; biên lãi gộp ở mức ${gmText}.`;
    } else if (hasGrowth) {
      text = `Doanh thu ${periodText} ${growthClause}.`;
    } else {
      const dirWord = gmDir > 0 ? `tăng ${deltaAbsText}` : (gmDir < 0 ? `giảm ${deltaAbsText}` : "không đổi");
      text = `Biên lãi gộp ${periodText} là ${gmText} (${dirWord} so với cùng kỳ).`;
    }
    const peerHasRev = Boolean(peerComparison && peerComparison.ok === true && arr(peerComparison.rows).some((r) => r && (r.id === "ytd_growth" || r.id === "ytd_gross_margin")));
    return {
      id: "revenue_margin",
      text,
      target: peerHasRev ? "wb-dossier-peer" : "wb-sec-fundamentals",
      linkLabel: peerHasRev ? "Xem so sánh ngành" : "Xem số liệu tài chính",
    };
  }
  function quickReadCashProfitSentence(localRow, fallbackPeriod) {
    const debt = localRow && localRow.reviewed_debt;
    if (!qrIsUsableSection(debt)) return null;
    if (!isFiniteNum(debt.operating_cash_flow_vnd) || !isFiniteNum(debt.pbt_vnd)) return null;
    const ocf = debt.operating_cash_flow_vnd;
    const pbt = debt.pbt_vnd;
    const months = isFiniteNum(debt.flow_months) && debt.flow_months > 0 ? Math.round(debt.flow_months) : null;
    const rawPeriod = str(debt.as_of).trim() || str(fallbackPeriod).trim();
    const periodText = [months ? `${months} tháng` : "", rawPeriod ? `đến ${rawPeriod}` : ""].filter(Boolean).join(" ");
    if (!periodText) return null;
    const ocfAbs = formatBillionsVnd(Math.abs(ocf));
    const pbtAbs = formatBillionsVnd(Math.abs(pbt));
    let text = "";
    if (pbt > 0 && ocf < 0) {
      text = `Lợi nhuận trước thuế ${periodText} là ${pbtAbs} tỷ đồng nhưng dòng tiền kinh doanh âm ${ocfAbs} tỷ đồng.`;
    } else if (pbt < 0 && ocf > 0) {
      text = `Lợi nhuận trước thuế ${periodText} âm ${pbtAbs} tỷ đồng nhưng dòng tiền kinh doanh dương ${ocfAbs} tỷ đồng.`;
    } else if (pbt > 0 && ocf === 0) {
      text = `Lợi nhuận trước thuế ${periodText} là ${pbtAbs} tỷ đồng nhưng dòng tiền kinh doanh bằng 0 tỷ đồng.`;
    } else if (pbt > 0 && ocf > 0) {
      const pct = Math.round((ocf / pbt) * 100);
      text = `Dòng tiền kinh doanh ${periodText} là ${ocfAbs} tỷ đồng, bằng ${pct.toLocaleString("vi-VN")}% lợi nhuận trước thuế ${pbtAbs} tỷ đồng.`;
    } else if (pbt === 0) {
      const ocfWord = ocf < 0 ? `âm ${ocfAbs}` : (ocf > 0 ? ocfAbs : "bằng 0");
      text = `Dòng tiền kinh doanh ${periodText} là ${ocfWord} tỷ đồng trong khi lợi nhuận trước thuế bằng 0 tỷ đồng.`;
    } else {
      const ocfWord = ocf < 0 ? `âm ${ocfAbs}` : "bằng 0";
      text = `Lợi nhuận trước thuế ${periodText} âm ${pbtAbs} tỷ đồng và dòng tiền kinh doanh ${ocfWord} tỷ đồng.`;
    }
    return {
      id: "cash_profit",
      text,
      target: "wb-sec-fundamentals",
      linkLabel: "Xem số liệu tài chính",
    };
  }
  function quickReadDebtSentence(localRow, fallbackPeriod) {
    const debt = localRow && localRow.reviewed_debt;
    if (!qrIsUsableSection(debt)) return null;
    if (!isFiniteNum(debt.net_debt_to_equity)) return null;
    const rawPeriod = str(debt.as_of).trim() || str(fallbackPeriod).trim();
    if (!rawPeriod) return null;
    const ratio = debt.net_debt_to_equity;
    const pctAbsVal = Math.abs(ratio * 100);
    const rounded = Math.round(pctAbsVal * 10) / 10;
    const pctAbsText = `${qrFmtNum(rounded, 1, true)}%`;
    const hasCashDebt = isFiniteNum(debt.cash_vnd) && isFiniteNum(debt.total_debt_vnd);
    const detail = hasCashDebt
      ? ` (tiền và tiền gửi ${formatBillionsVnd(debt.cash_vnd)} tỷ đồng, nợ vay ${formatBillionsVnd(debt.total_debt_vnd)} tỷ đồng)`
      : "";
    let text = "";
    if (ratio < 0 && rounded > 0) {
      text = `Tại ${qrFormatPeriod(rawPeriod)}, công ty dư tiền (tiền nhiều hơn nợ vay)${detail}, nợ ròng/vốn chủ sở hữu là -${pctAbsText}.`;
    } else if (rounded === 0) {
      text = `Tại ${qrFormatPeriod(rawPeriod)}, nợ ròng gần bằng 0% vốn chủ sở hữu${detail}.`;
    } else {
      text = `Tại ${qrFormatPeriod(rawPeriod)}, nợ ròng bằng ${pctAbsText} vốn chủ sở hữu${detail}.`;
    }
    return {
      id: "debt_equity",
      text,
      target: "wb-sec-fundamentals",
      linkLabel: "Xem số liệu tài chính",
    };
  }
  function quickReadAnnualHistorySentence(localRow) {
    const ws = getInvestmentWorkspace();
    const hist = ws && typeof ws.annualHistoryOf === "function" ? ws.annualHistoryOf(localRow) : null;
    if (!hist) return null;
    let cagrClause = "";
    if (hist.revenueCagr !== null) {
      const pct = hist.revenueCagr * 100;
      const rounded = Math.round(pct * 10) / 10;
      const safe = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
      const absText = `${qrFmtNum(Math.abs(safe), 1, true)}%/năm`;
      if (safe > 0) cagrClause = `doanh thu tăng bình quân ${absText}`;
      else if (safe < 0) cagrClause = `doanh thu giảm bình quân ${absText}`;
      else cagrClause = "doanh thu đi ngang bình quân 0,0%/năm";
    }
    const facts = [];
    if (hist.profitYears !== null) {
      facts.push(`${hist.profitYears}/${hist.profitKnownYears} năm có lãi`);
    }
    if (hist.cashFlowPositiveYears !== null) {
      facts.push(`${hist.cashFlowPositiveYears}/${hist.cashFlowKnownYears} năm dòng tiền kinh doanh dương`);
    }
    if (!cagrClause && !facts.length) return null;
    const periodPrefix = hist.firstYear === hist.lastYear
      ? `Năm ${hist.firstYear}`
      : `Từ ${hist.firstYear} đến ${hist.lastYear}`;
    let text = "";
    if (cagrClause && facts.length) text = `${periodPrefix} ${cagrClause}; ${facts.join(", ")}.`;
    else if (cagrClause) text = `${periodPrefix} ${cagrClause}.`;
    else text = `${periodPrefix}: ${facts.join(", ")}.`;
    return {
      id: "annual_history",
      text,
      target: "wb-sec-fundamentals",
      linkLabel: "Xem số liệu tài chính",
    };
  }
  function quickReadMinoritySentence(card) {
    const pbDiag = obj(obj(obj(obj(card).valuation).method_diagnostics)["P/B_CURRENT_RESEARCH"]);
    const comp = obj(pbDiag.common_shareholder_comparison);
    const common = obj(comp.common_shareholder_pb);
    const proxy = obj(comp.proxy_pb);
    const proxyVal = isFiniteNum(proxy.value) ? proxy.value : (isFiniteNum(pbDiag.value) ? pbDiag.value : null);
    const commonVal = isFiniteNum(common.value) ? common.value : null;
    if (comp.periods_comparable !== true || str(common.status) !== "AVAILABLE") return null;
    if (proxyVal === null || !(proxyVal > 0) || commonVal === null || !(commonVal > proxyVal)) return null;
    const nciShare = 1 - (proxyVal / commonVal);
    if (nciShare < QUICK_READ_NCI_LARGE_SHARE) return null;
    const period = str(common.period).trim() || str(proxy.book_period).trim() || str(pbDiag.book_period).trim();
    if (!period) return null;
    return {
      id: "minority_interest",
      text: `Lợi ích cổ đông không kiểm soát ${qrFormatPeriod(period)} chiếm khoảng ${qrFmtNum(nciShare * 100, 1, true)}% tổng vốn chủ sở hữu hợp nhất (P/B tổng ${qrFmtNum(proxyVal, 2, true)} so với P/B cổ đông công ty mẹ ${qrFmtNum(commonVal, 2, true)}).`,
      target: "wb-sec-valuation",
      linkLabel: "Xem định giá",
    };
  }
  function quickReadWarningsSentence(localRow, session) {
    if (!localRow || typeof localRow !== "object") return null;
    const seen = new Set();
    const warnings = [];
    const pushWarning = (rawText) => {
      const cleaned = str(rawText).trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      warnings.push(cleaned);
    };
    arr(localRow.row_warnings).forEach((w) => {
      if (typeof w !== "string") return;
      const mapped = codeLabel(w);
      if (mapped && mapped.known) pushWarning(mapped.label);
    });
    if (str(localRow.price_basis_review).trim()) {
      pushWarning("Cơ sở giá phiên đang được rà soát độc lập, các chỉ số dựa trên giá chỉ để quan sát");
    }
    const metrics = obj(localRow.metrics);
    Object.keys(metrics).forEach((mk) => {
      const m = obj(metrics[mk]);
      arr(m.screen_ineligible_reasons).concat(arr(m.warnings)).forEach((code) => {
        if (typeof code !== "string") return;
        if (!/^(WARNING|EARNINGS_QUALITY):/.test(code)) return;
        if (QUICK_READ_SKIP_EQ_CODES.has(code)) return;
        const mapped = codeLabel(code);
        if (mapped && mapped.known) pushWarning(mapped.label);
      });
    });
    if (!warnings.length) return null;
    const rawPeriod = str(session).trim() || extractLocalPeriods(localRow)[0] || "";
    const periodSuffix = rawPeriod
      ? ` (${/^\d{4}-\d{2}-\d{2}$/.test(rawPeriod) ? `phiên ${rawPeriod}` : qrFormatPeriod(rawPeriod)})`
      : "";
    const shown = warnings.slice(0, 2);
    const rest = warnings.length - shown.length;
    return {
      id: "warnings",
      text: `Cảnh báo đã ghi nhận${periodSuffix}: ${shown.join("; ")}${rest > 0 ? ` và ${rest} cảnh báo khác` : ""}.`,
      target: "wb-sec-valuation",
      linkLabel: "Xem định giá",
    };
  }
  function buildQuickRead(ticker, card, ctx) {
    const context = obj(ctx);
    const localRow = context.localRow && typeof context.localRow === "object" ? context.localRow : null;
    const peerComparison = context.localPeerComparison || null;
    if (!localRow && !peerComparison) return null;
    const session = str(context.session).trim();
    const rowPeriods = extractLocalPeriods(localRow);
    const fallbackPeriod = rowPeriods.length === 1 ? rowPeriods[0] : "";
    const items = [
      quickReadPeerSentence(peerComparison),
      quickReadRevenueMarginSentence(localRow, peerComparison, fallbackPeriod),
      quickReadCashProfitSentence(localRow, fallbackPeriod),
      quickReadDebtSentence(localRow, fallbackPeriod),
      quickReadAnnualHistorySentence(localRow),
      quickReadMinoritySentence(card),
      quickReadWarningsSentence(localRow, session),
    ].filter(Boolean).slice(0, 7).map((item) => Object.assign({}, item, {
      text: fmtDatesInText(item.text),
    }));
    if (!items.length) return null;
    return { ok: true, ticker: normTicker(ticker), session: session || null, items };
  }
  function quickReadHtml(m, opts) {
    if (!isLocalSurface(opts)) return "";
    const qr = m && m.quickRead;
    if (!qr || qr.ok !== true || !Array.isArray(qr.items) || !qr.items.length) return "";
    return `<section class="wb-quick-read" id="wb-quick-read" data-quick-read="true" aria-labelledby="wb-quick-read-heading">
        <h3 class="wb-brief-title" id="wb-quick-read-heading">Đọc nhanh</h3>
        <ul class="wb-quick-read-list">${qr.items.slice(0, 7).map((it) =>
          `<li data-quick-read-item="${h(it.id)}"><span>${h(it.text)}</span> <a class="wb-quick-read-link" href="#${h(it.target)}" data-wb-open-section="${h(it.target)}">${h(it.linkLabel)}</a></li>`
        ).join("")}</ul>
      </section>`;
  }

  function dossierHtml(m, opts) {
    const o = opts || {};
    if (!m) return '<div class="cockpit-note" data-dossier-unavailable="true">Chưa có dữ liệu để lập hồ sơ cho mã này.</div>';
    const surface = resolvePublicationSurface(o);
    const surfOpts = { publicationSurface: surface };
    const entry = o.journalEntry || null;
    const ev = m.evidence;
    const fundUnavailable = m.fundamentals.unavailable.length;
    const foldState = o.foldState || {};
    const compactPhone = Boolean(o.compactPhone);
    const secOpen = (id, def) => resolveFoldOpen(id, def, foldState, compactPhone);
    const condCount = dossierConditionsCount(m);
    const navHtml = sectionNavHtml(m, { publicationSurface: surface, journalEntry: entry, historyHtml: o.historyHtml });
    const techSummary = m.technical && m.technical.entryState ? codeLabel(m.technical.entryState, "tactical_state").label : "";
    return `${navHtml}${overviewHtml(m, { saved: Boolean(entry), inCompare: o.inCompare, publicationSurface: surface, foldState, compactPhone })}
      <div class="wb-deep-head"><h3 class="wb-deep-title">Tìm hiểu sâu hơn</h3><p class="cockpit-note mb-0">Mở từng phần để xem đầy đủ con số, bằng chứng, kỳ báo cáo và lý do gốc.</p></div>
      ${sectionHtml("wb-sec-notes", "Ghi chú của bạn", entry ? `${entry.questions.filter((q) => q.status === "open").length} câu hỏi đang mở` : "chưa lưu", notesHtml(m, entry, o.stale), secOpen("wb-sec-notes", Boolean(entry)))}
      ${sectionHtml("wb-sec-evidence", "Toàn bộ điểm tích cực và điểm cần thận trọng", `${ev.support.length} tích cực · ${ev.counter.length} cần thận trọng`, `<p class="cockpit-note">Mỗi điểm được xếp theo chiều của chính dữ liệu (tích cực hay bất lợi) và nhóm theo khía cạnh. Số lượng mỗi bên không cho biết bên nào đúng hơn.</p><div class="wb-two-col"><div><h6>Điểm tích cực</h6>${itemsByDimensionHtml(ev.support, "Chưa có điểm tích cực nào được ghi nhận cho phiên này.")}</div><div><h6>Điểm cần thận trọng</h6>${itemsByDimensionHtml(ev.counter, "Chưa có điểm bất lợi nào được ghi nhận cho phiên này.")}</div></div>${ev.neutral.length ? `<h6 class="mt-3">Đang chờ / trung tính</h6>${itemsByDimensionHtml(ev.neutral, "")}` : ""}`, secOpen("wb-sec-evidence", false))}
      ${sectionHtml("wb-sec-conditions", "Điều kiện xác nhận, suy yếu và xem xét lại", condCount ? `${condCount} điều kiện` : "chưa có điều kiện", conditionsHtml(m, surfOpts), secOpen("wb-sec-conditions", false))}
      ${sectionHtml("wb-sec-posture", "Trạng thái hành động và các kịch bản", `${m.strategy.scenarios.length} kịch bản`, strategyHtml(m), secOpen("wb-sec-posture", false))}
      ${sectionHtml("wb-sec-technical", "Giá, kỹ thuật và thị trường", techSummary, technicalHtml(m, surfOpts), secOpen("wb-sec-technical", false))}
      ${sectionHtml("wb-sec-fundamentals", "Số liệu tài chính", `${m.fundamentals.establishes.length} có số liệu · ${fundUnavailable} chưa dùng được`, fundamentalsHtml(m, surfOpts), secOpen("wb-sec-fundamentals", false))}
      ${sectionHtml("wb-sec-valuation", "Định giá chi tiết", valuationCountText(m, surface === "LOCAL"), valuationHtml(m, surfOpts), secOpen("wb-sec-valuation", false))}
      ${sectionHtml("wb-sec-questions", "Câu hỏi cần kiểm chứng", `${m.gaps.length} câu hỏi`, questionsHtml(m, entry), secOpen("wb-sec-questions", false))}
      ${sectionHtml("wb-sec-freshness", "Độ mới của dữ liệu", `${m.freshness.currentAxes}/${m.freshness.axes.length} nhóm thuộc phiên hiện tại`, freshnessHtml(m), secOpen("wb-sec-freshness", false))}
      ${sectionHtml("wb-sec-history", "Lịch sử công khai", o.historyHtml ? "đã tải" : "tải khi mở", o.historyHtml || historyPlaceholderHtml(), secOpen("wb-sec-history", false))}
      ${sectionHtml("wb-sec-provenance", "Chi tiết dữ liệu và phương pháp", m.provenance.length ? `${m.provenance.length} thông tin nguồn` : "", provenanceHtml(m), secOpen("wb-sec-provenance", false))}`;
  }

  // ---------------------------------------------------------------------------------------
  // Comparison
  // ---------------------------------------------------------------------------------------
  const COMPARE_REFUSALS = Object.freeze({
    TOO_FEW: `Chọn ít nhất ${MIN_COMPARE} mã để so sánh.`,
    TOO_MANY: `Chỉ so sánh tối đa ${MAX_COMPARE} mã một lần.`,
    DUPLICATE: "Danh sách có mã bị trùng; mỗi mã chỉ xuất hiện một lần.",
    INVALID_TICKER: "Có mã không hợp lệ.",
    UNKNOWN_TICKER: "Có mã không có trong dữ liệu phiên hiện tại.",
    SESSION_MISMATCH: "Liên kết so sánh thuộc một phiên khác phiên dữ liệu đang hiển thị. Không ghép dữ liệu của hai phiên.",
    MIXED_SESSION_DETAIL: "Dữ liệu chi tiết của các mã không cùng một phiên. Không so sánh.",
  });

  function parseTickerList(value) {
    if (Array.isArray(value)) return value.map((t) => String(t));
    return String(value || "").split(/[\s,;]+/).filter(Boolean);
  }

  function validateComparisonRequest(rawTickers, indexDoc, requestedSession) {
    const errors = [];
    const list = parseTickerList(rawTickers).map((t) => String(t).trim().toUpperCase()).filter(Boolean);
    const session = str(obj(indexDoc).as_of_session);
    const invalid = list.filter((t) => !TICKER_RE.test(t));
    if (invalid.length) errors.push({ code: "INVALID_TICKER", label: COMPARE_REFUSALS.INVALID_TICKER, tickers: invalid.slice(0, 5) });
    const valid = list.filter((t) => TICKER_RE.test(t));
    const unique = Array.from(new Set(valid));
    if (unique.length !== valid.length) errors.push({ code: "DUPLICATE", label: COMPARE_REFUSALS.DUPLICATE });
    const cards = obj(obj(indexDoc).cards);
    const unknown = unique.filter((t) => !cards[t]);
    if (unknown.length) errors.push({ code: "UNKNOWN_TICKER", label: COMPARE_REFUSALS.UNKNOWN_TICKER, tickers: unknown });
    if (unique.length < MIN_COMPARE) errors.push({ code: "TOO_FEW", label: COMPARE_REFUSALS.TOO_FEW });
    if (unique.length > MAX_COMPARE) errors.push({ code: "TOO_MANY", label: COMPARE_REFUSALS.TOO_MANY });
    if (requestedSession && requestedSession !== session) errors.push({ code: "SESSION_MISMATCH", label: COMPARE_REFUSALS.SESSION_MISMATCH, requestedSession, session });
    const mixed = unique.filter((t) => cards[t] && str(cards[t].as_of_session) && str(cards[t].as_of_session) !== session);
    if (mixed.length) errors.push({ code: "MIXED_SESSION_DETAIL", label: COMPARE_REFUSALS.MIXED_SESSION_DETAIL, tickers: mixed });
    return { ok: errors.length === 0, tickers: unique, session, errors };
  }

  // The only cross-security statistics this page may compute are the ones the published contract
  // names explicitly. workspace_index/v1 names none (and blocks ranking and scoring), so the
  // permitted list is empty and every number is shown side by side instead.
  function permittedCrossSecurityStatistics(indexDoc) {
    const declared = obj(indexDoc).permitted_cross_security_statistics;
    return Array.isArray(declared) ? declared.filter((s) => typeof s === "string") : [];
  }

  const COMPARE_VALUATION_METHODS = ["P/E", "P/B", "P/S", "EV/Sales", "EV/EBITDA", "P/E_TTM", "P/S_TTM", "P/B_CURRENT_RESEARCH"];
  const COMPARE_FEATURES = ["equity_to_assets", "debt_to_assets", "cash_to_assets", "current_ratio", "assets_yoy", "equity_yoy", "revenue_same_quarter_yoy", "net_income_same_quarter_yoy", "gross_margin", "net_margin"];
  const NC_REASONS = Object.freeze({
    DETAIL_UNAVAILABLE: "Chưa tải được dữ liệu chi tiết",
    VALUE_MISSING: "Không có giá trị được giữ lại",
    METHOD_BLOCKED: "Phương pháp bị chặn",
    PERIOD_DIFFERS: "Khác kỳ dữ liệu",
    SHARE_BASIS_DIFFERS: "Khác cơ sở số cổ phiếu",
    ENTITY_CLASS_DIFFERS: "Khác loại hình (ngân hàng / phi ngân hàng)",
    METHOD_DIFFERS: "Khác phương pháp tính",
    SCOPE_DIFFERS: "Khác phạm vi báo cáo",
    NOT_APPLICABLE: "Không áp dụng cho loại hình",
  });

  function compareRow(kind, id, label, cells) {
    const reasons = new Set();
    if (cells.some((cl) => cl.reason)) cells.forEach((cl) => { if (cl.reason) reasons.add(cl.reason); });
    if (!reasons.size) {
      const keys = ["period", "shareBasis", "entityClass", "method", "scope"];
      const codes = { period: "PERIOD_DIFFERS", shareBasis: "SHARE_BASIS_DIFFERS", entityClass: "ENTITY_CLASS_DIFFERS", method: "METHOD_DIFFERS", scope: "SCOPE_DIFFERS" };
      keys.forEach((k) => {
        const vals = new Set(cells.map((cl) => cl[k] === undefined ? "" : String(cl[k])));
        if (vals.size > 1) reasons.add(codes[k]);
      });
    }
    return { kind, id, label, cells, comparable: reasons.size === 0, reasons: Array.from(reasons).map((r) => ({ code: r, label: NC_REASONS[r] })) };
  }

  const LOCAL_COMPARE_METRIC_KEYS = Object.freeze(["pe_ttm", "pb", "roe_ttm", "roa_ttm", "ev_sales"]);
  const LOCAL_COMPARE_BANK_OR_BROKER = new Set(["bank", "securities", "broker", "brokerage"]);
  const LOCAL_COMPARE_ORDINARY = new Set(["corporate", "non_financial", "industrial", "ordinary"]);
  function isOrdinaryEntityClass(cls) {
    return LOCAL_COMPARE_ORDINARY.has(String(cls || "").trim().toLowerCase());
  }

  function isFiniteNum(value) {
    return typeof value === "number" && Number.isFinite(value);
  }
  function formatBillionsVnd(vnd) {
    if (!isFiniteNum(vnd)) return "—";
    const bn = vnd / 1e9;
    const rounded = Math.round(bn * 10) / 10;
    const normalized = Object.is(rounded, -0) || rounded === 0 ? 0 : bn;
    return normalized.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  }
  function resolveValidLocalIndex(localIndex, session) {
    const expected = str(session).trim();
    if (!expected || !localIndex || typeof localIndex !== "object") return null;
    const vc = getValuationCoverage();
    if (localIndex.doc && typeof localIndex.doc === "object") {
      if (!vc || typeof vc.validateLocalIndex !== "function") return null;
      const checked = vc.validateLocalIndex(localIndex.doc, expected);
      return checked && checked.ok === true ? checked : null;
    }
    if (Object.prototype.hasOwnProperty.call(localIndex, "contract_version") || Array.isArray(localIndex.rows)) {
      if (!vc || typeof vc.validateLocalIndex !== "function") return null;
      const checked = vc.validateLocalIndex(localIndex, expected);
      return checked && checked.ok === true ? checked : null;
    }
    if (localIndex.ok === true && str(localIndex.session).trim() === expected && localIndex.rowsByTicker && typeof localIndex.rowsByTicker === "object") {
      return localIndex;
    }
    return null;
  }
  function extractLocalPeriods(row) {
    const r = obj(row);
    const metrics = obj(r.metrics);
    const populated = new Set();
    const fallback = new Set();
    LOCAL_COMPARE_METRIC_KEYS.forEach((key) => {
      const m = obj(metrics[key]);
      const p = str(m.period_end).trim();
      if (!p) return;
      if (isFiniteNum(m.value)) populated.add(p);
      else fallback.add(p);
    });
    if (populated.size) return Array.from(populated);
    Object.keys(metrics).forEach((key) => {
      const m = obj(metrics[key]);
      const p = str(m.period_end).trim();
      if (!p) return;
      if (isFiniteNum(m.value)) populated.add(p);
      else fallback.add(p);
    });
    if (populated.size) return Array.from(populated);
    if (fallback.size) return Array.from(fallback);
    const rowPeriod = str(r.period_end).trim();
    return rowPeriod ? [rowPeriod] : [];
  }
  function buildLocalComparisonValuation(models, session, localIndex) {
    const valid = resolveValidLocalIndex(localIndex, session);
    if (!valid || !valid.rowsByTicker) return null;
    const ws = getInvestmentWorkspace();
    if (!ws) return null;
    const lookupRow = (ticker) => ws.localRowForTicker(valid.rowsByTicker, ticker);
    const {
      formatLocalMetric: fmtMetric,
      formatLocalEvSales: fmtEvSales,
      formatLocalRevenueGrowth: fmtGrowth,
      formatLocalGrossMargin: fmtGrossMargin,
      formatLocalNetDebtToEquity: fmtNetDebt,
      formatLocalBillionsVnd: fmtBillions,
      annualHistoryOf: getAnnualHistory,
      formatLocalYearRange: fmtYearRange,
      formatLocalAnnualCagr: fmtAnnualCagr,
      formatLocalYearRatio: fmtYearRatio,
      formatLocalDebtEquityPct: fmtDePct,
    } = ws;
    const fmtBn = typeof fmtBillions === "function" ? fmtBillions : formatBillionsVnd;

    const companies = models.map((m) => {
      const row = lookupRow(m.ticker);
      const localClass = str(obj(row).entity_class).trim().toLowerCase();
      const rawDebt = row && row.reviewed_debt && typeof row.reviewed_debt === "object" && !Array.isArray(row.reviewed_debt)
        ? row.reviewed_debt : null;
      const debt = rawDebt && Object.keys(rawDebt).length ? rawDebt : null;
      const hist = typeof getAnnualHistory === "function" ? getAnnualHistory(row) : null;
      return {
        ticker: m.ticker,
        row,
        metrics: obj(obj(row).metrics),
        rev: row && row.reviewed_revenue && typeof row.reviewed_revenue === "object" ? row.reviewed_revenue : null,
        debt,
        hist,
        entityClass: localClass || m.entityClass || "unknown",
        periods: extractLocalPeriods(row),
      };
    });
    const hasDebt = companies.some((c) => Boolean(c.debt));
    const hasAnnualHistory = companies.some((c) => Boolean(c.hist));

    const allPeriods = new Set();
    companies.forEach((c) => c.periods.forEach((p) => allPeriods.add(p)));
    const mixedPeriods = allPeriods.size > 1;
    const periodByTicker = companies.filter((c) => c.periods.length).map((c) => ({ ticker: c.ticker, period: c.periods.join(", ") }));
    const hasBankOrBroker = companies.some((c) => LOCAL_COMPARE_BANK_OR_BROKER.has(c.entityClass));
    const hasOrdinary = companies.some((c) => LOCAL_COMPARE_ORDINARY.has(c.entityClass));
    const bankOrBrokerWithCompany = hasBankOrBroker && hasOrdinary;

    const metricCell = (shown) => ({
      valueText: shown.valueText,
      missing: shown.missing,
      eligible: shown.eligible,
      note: !shown.missing && !shown.eligible ? "Tham khảo" : "",
    });
    const growthCell = (rev) => {
      if (rev && isFiniteNum(rev.ytd_growth)) {
        return { valueText: fmtGrowth(rev.ytd_growth), missing: false, basis: "ytd", note: "" };
      }
      if (rev && isFiniteNum(rev.fiscal_growth)) {
        const months = isFiniteNum(rev.fiscal_months) && rev.fiscal_months > 0 ? Math.round(rev.fiscal_months) : null;
        return {
          valueText: fmtGrowth(rev.fiscal_growth),
          missing: false,
          basis: "fiscal",
          fiscalMonths: months,
          note: months ? `${months} tháng đầu năm tài chính` : "Đầu năm tài chính",
        };
      }
      return { valueText: "—", missing: true, basis: "missing", note: "" };
    };
    const marginCell = (rev) => {
      const gm = fmtGrossMargin(rev ? rev.ytd_gross_margin : null, rev ? rev.prior_ytd_gross_margin : null);
      return { valueText: gm.valueText, missing: gm.missing, note: gm.deltaText };
    };
    const billionsCell = (vnd, note) => (
      isFiniteNum(vnd)
        ? { valueText: fmtBn(vnd), missing: false, note: note || "" }
        : { valueText: "—", missing: true, note: "" }
    );
    const debtFlowCell = (debt, field) => {
      const v = debt ? debt[field] : null;
      const months = debt && isFiniteNum(debt.flow_months) && debt.flow_months > 0 ? Math.round(debt.flow_months) : null;
      const note = months && months !== 9 ? `${months} tháng` : "";
      const cell = billionsCell(v, note);
      if (!cell.missing && months) cell.flowMonths = months;
      return cell;
    };
    const netDebtCell = (debt) => {
      const nd = fmtNetDebt(debt ? debt.net_debt_to_equity : null);
      return { valueText: nd.valueText, missing: nd.missing, note: nd.note, cashRich: nd.cashRich };
    };

    const rows = [
      {
        id: "market_cap_vnd",
        label: "Vốn hóa (tỷ đồng)",
        cells: companies.map((c) => billionsCell(c.row ? c.row.market_cap_vnd : null, "")),
      },
      { id: "pe_ttm", label: "P/E", cells: companies.map((c) => metricCell(fmtMetric(c.metrics.pe_ttm, 1, 1, ""))) },
      { id: "pb", label: "P/B", cells: companies.map((c) => metricCell(fmtMetric(c.metrics.pb, 2, 1, ""))) },
      { id: "roe_ttm", label: "ROE", cells: companies.map((c) => metricCell(fmtMetric(c.metrics.roe_ttm, 1, 100, "%"))) },
      { id: "roa_ttm", label: "ROA", cells: companies.map((c) => metricCell(fmtMetric(c.metrics.roa_ttm, 1, 100, "%"))) },
      { id: "ev_sales", label: "EV/Doanh thu", cells: companies.map((c) => metricCell(fmtEvSales(c.metrics.ev_sales))) },
      {
        id: "ttm_revenue_vnd",
        label: "Doanh thu 4 quý (tỷ đồng)",
        cells: companies.map((c) => billionsCell(c.rev ? c.rev.ttm_vnd : null, "")),
      },
      { id: "ytd_growth", label: "Doanh thu 9 tháng so với cùng kỳ", cells: companies.map((c) => growthCell(c.rev)) },
      { id: "ytd_gross_margin", label: "Biên lãi gộp 9 tháng", cells: companies.map((c) => marginCell(c.rev)) },
    ];
    if (hasDebt) {
      rows.push(
        { id: "total_debt_vnd", label: "Nợ vay (tỷ đồng)", cells: companies.map((c) => billionsCell(c.debt ? c.debt.total_debt_vnd : null, "")) },
        { id: "cash_vnd", label: "Tiền và tiền gửi (tỷ đồng)", cells: companies.map((c) => billionsCell(c.debt ? c.debt.cash_vnd : null, "")) },
        { id: "net_debt_to_equity", label: "Nợ ròng/Vốn", cells: companies.map((c) => netDebtCell(c.debt)) },
        { id: "operating_cash_flow_vnd", label: "Dòng tiền kinh doanh (tỷ đồng)", cells: companies.map((c) => debtFlowCell(c.debt, "operating_cash_flow_vnd")) },
        { id: "pbt_vnd", label: "Lợi nhuận trước thuế (tỷ đồng)", cells: companies.map((c) => debtFlowCell(c.debt, "pbt_vnd")) }
      );
    }

    const annualHistoryRows = [];
    if (hasAnnualHistory) {
      const rangeNoteOf = (hist) => (hist && typeof fmtYearRange === "function" ? fmtYearRange(hist.firstYear, hist.lastYear) : "");
      annualHistoryRows.push(
        {
          id: "annual_revenue_cagr",
          label: "Tăng trưởng doanh thu nhiều năm",
          cells: companies.map((c) => {
            if (!c.hist || c.hist.revenueCagr === null || typeof fmtAnnualCagr !== "function") {
              return { valueText: "—", missing: true, note: "" };
            }
            const shown = fmtAnnualCagr(c.hist.revenueCagr, c.hist.firstYear, c.hist.lastYear);
            return { valueText: shown.valueText, missing: shown.missing, note: shown.rangeText };
          }),
        },
        {
          id: "annual_profit_years",
          label: "Số năm có lãi",
          cells: companies.map((c) => {
            if (!c.hist || c.hist.profitYears === null || typeof fmtYearRatio !== "function") {
              return { valueText: "—", missing: true, note: "" };
            }
            return { valueText: fmtYearRatio(c.hist.profitYears, c.hist.profitKnownYears), missing: false, note: rangeNoteOf(c.hist) };
          }),
        },
        {
          id: "annual_ocf_positive_years",
          label: "Số năm dòng tiền kinh doanh dương",
          cells: companies.map((c) => {
            if (!c.hist || c.hist.cashFlowPositiveYears === null || typeof fmtYearRatio !== "function") {
              return { valueText: "—", missing: true, note: "" };
            }
            return { valueText: fmtYearRatio(c.hist.cashFlowPositiveYears, c.hist.cashFlowKnownYears), missing: false, note: rangeNoteOf(c.hist) };
          }),
        },
        {
          id: "annual_debt_to_equity_change",
          label: "Vay/Vốn chủ sở hữu (năm đầu → năm cuối)",
          cells: companies.map((c) => {
            if (!c.hist || typeof fmtDePct !== "function") {
              return { valueText: "—", missing: true, note: "" };
            }
            const firstText = fmtDePct(c.hist.debtToEquityFirst);
            const lastText = fmtDePct(c.hist.debtToEquityLast);
            if (!firstText && !lastText) return { valueText: "—", missing: true, note: "" };
            return { valueText: `${firstText || "—"} → ${lastText || "—"}`, missing: false, note: rangeNoteOf(c.hist) };
          }),
        }
      );
    }

    const companyNamesByTicker = {};
    companies.forEach((c) => {
      const name = localCompanyNameOf(c.row);
      if (name) companyNamesByTicker[c.ticker] = name;
    });
    return {
      ok: true,
      session: valid.session,
      tickers: companies.map((c) => c.ticker),
      companyNamesByTicker,
      rows,
      hasDebt,
      hasAnnualHistory,
      annualHistoryRows,
      mixedPeriods,
      periodByTicker,
      bankOrBrokerWithCompany,
    };
  }

  const LOCAL_PEER_MIN_PEERS = 5;
  const LOCAL_PEER_READING_NOTE = "Thấp hơn không có nghĩa là rẻ, cao hơn không có nghĩa là tốt; cần đọc cùng chất lượng lợi nhuận.";
  const GENERIC_PEER_SECTORS = new Set([
    "unknown", "corporate", "non_financial", "industrial", "ordinary",
    "bank", "securities", "broker", "brokerage", "insurance", "finance_company",
    "chưa phân loại ngành", "doanh nghiệp",
  ]);
  const LOCAL_PEER_ROW_SPECS = Object.freeze([
    { id: "pe_ttm", label: "P/E", kind: "ratio", positiveOnly: true, digits: 1, factor: 1, unit: "" },
    { id: "pb", label: "P/B", kind: "ratio", positiveOnly: false, digits: 2, factor: 1, unit: "" },
    { id: "roe_ttm", label: "ROE", kind: "ratio", positiveOnly: false, digits: 1, factor: 100, unit: "%" },
    { id: "ev_sales", label: "EV/Doanh thu", kind: "ratio", positiveOnly: false, digits: 2, factor: 1, unit: "×" },
    { id: "ytd_growth", label: "Doanh thu 9 tháng", kind: "revenue", field: "ytd_growth" },
    { id: "ytd_gross_margin", label: "Biên lãi gộp 9 tháng", kind: "revenue", field: "ytd_gross_margin" },
  ]);

  function localRowLookup(rowsByTicker, ticker) {
    if (!rowsByTicker || typeof rowsByTicker !== "object") return null;
    const ws = getInvestmentWorkspace();
    if (ws && typeof ws.localRowForTicker === "function") return ws.localRowForTicker(rowsByTicker, ticker);
    return rowsByTicker[ticker] || rowsByTicker[String(ticker || "").trim().toUpperCase()] || null;
  }
  function peerIndustryOf(sectorRaw) {
    const fromProvider = industryOf(sectorRaw);
    if (fromProvider) return { key: fromProvider.toLowerCase(), label: fromProvider };
    const raw = str(sectorRaw).trim();
    if (!raw || raw.includes("|") || GENERIC_PEER_SECTORS.has(raw.toLowerCase())) return null;
    const label = sectorDisplay(raw);
    if (!label || GENERIC_PEER_SECTORS.has(label.toLowerCase())) return null;
    return { key: label.toLowerCase(), label };
  }
  // the private index names the industry of nearly every company; the card often names only its class
  function peerIndustryFor(row, card) {
    const own = str(obj(row).industry).trim();
    return own ? { key: own.toLowerCase(), label: own } : peerIndustryOf(obj(card).sector);
  }
  // Marked for reading only because the profit was added up from the filings or the last trade was earlier:
  // fine for the middle of an industry. One-off profits, reference prices and old periods are not.
  const PEER_HARMLESS_REASONS = new Set(["EARNINGS_QUALITY:REVIEWED_TTM_BRIDGE_ONLY", "WARNING:PRICE_LAST_TRADE_NOT_SESSION"]);
  function usableForPeers(metric) {
    if (metric.screen_eligible === true) return true;
    const reasons = metric.screen_ineligible_reasons;
    return Array.isArray(reasons) && reasons.length > 0 && reasons.every((r) => PEER_HARMLESS_REASONS.has(r));
  }
  function peerEntityClassOf(row, card) {
    const raw = str(obj(row).entity_class).trim().toLowerCase();
    if (raw && raw !== "unknown") return raw;
    const fromCard = entityClassOf(card);
    return fromCard && fromCard !== "unknown" ? fromCard : "";
  }
  function computeMedian(values) {
    if (!Array.isArray(values) || !values.length) return null;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  function computeHigherSharePct(ownValue, peerValues) {
    if (!isFiniteNum(ownValue) || !Array.isArray(peerValues) || !peerValues.length) return null;
    let higher = 0;
    let equal = 0;
    for (let i = 0; i < peerValues.length; i++) {
      const diff = peerValues[i] - ownValue;
      if (Math.abs(diff) <= 1e-12) equal++;
      else if (diff > 0) higher++;
    }
    const pct = Math.round(((higher * 2 + equal) * 10) / peerValues.length) * 5;
    return Math.max(0, Math.min(100, pct));
  }
  function formatLocalPeerValue(spec, value, ws) {
    if (!isFiniteNum(value)) return "—";
    if (spec.id === "ytd_growth") {
      if (ws && typeof ws.formatLocalRevenueGrowth === "function") return ws.formatLocalRevenueGrowth(value);
      if (value > 2) return `gấp ${(1 + value).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} lần`;
      const pct = value * 100;
      const norm = Object.is(pct, -0) || Math.abs(pct) < 1e-12 ? 0 : pct;
      return `${norm > 0 ? "+" : ""}${norm.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    }
    if (spec.id === "ytd_gross_margin") {
      if (ws && typeof ws.formatLocalGrossMargin === "function") return ws.formatLocalGrossMargin(value, null).valueText;
      const pct = value * 100;
      const norm = Object.is(pct, -0) || Math.abs(pct) < 1e-12 ? 0 : pct;
      return `${norm.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
    }
    if (spec.id === "ev_sales" && ws && typeof ws.formatLocalEvSales === "function") {
      return ws.formatLocalEvSales({ value, screen_eligible: true }).valueText;
    }
    if (ws && typeof ws.formatLocalMetric === "function") {
      return ws.formatLocalMetric({ value, screen_eligible: true }, spec.digits, spec.factor, spec.unit).valueText;
    }
    const scaled = value * spec.factor;
    const norm = Object.is(scaled, -0) || Math.abs(scaled) < 1e-12 ? 0 : scaled;
    return `${norm.toLocaleString("vi-VN", { minimumFractionDigits: spec.digits, maximumFractionDigits: spec.digits })}${spec.unit}`;
  }
  function buildLocalPeerComparison(ticker, card, ctx) {
    const context = obj(ctx);
    const c = obj(card);
    const targetTicker = String(ticker || c.ticker || context.ticker || "").trim().toUpperCase();
    if (!targetTicker) return null;
    const cardSession = str(c.as_of_session).trim();
    const ctxSession = str(context.session || obj(context.indexDoc).as_of_session).trim();
    if (cardSession && ctxSession && cardSession !== ctxSession) return null;
    const expectedSession = ctxSession || cardSession;
    const valid = resolveValidLocalIndex(context.localIndex, expectedSession);
    if (!valid || !valid.rowsByTicker) return null;
    const cards = obj(context.cards || obj(context.indexDoc).cards);
    const ownCard = Object.keys(c).length ? c : obj(cards[targetTicker]);
    const ownRow = localRowLookup(valid.rowsByTicker, targetTicker);
    const targetIndustry = peerIndustryFor(ownRow, { sector: ownCard.sector || obj(cards[targetTicker]).sector });
    if (!targetIndustry) return null;
    const targetClass = peerEntityClassOf(ownRow, ownCard);
    if (!targetClass) return null;

    // Compute the industry + entity_class peer group once per page (excluding this company).
    const peers = [];
    const seen = new Set([targetTicker]);
    const rowKeys = Object.keys(valid.rowsByTicker);
    for (let i = 0; i < rowKeys.length; i++) {
      const rawKey = rowKeys[i];
      const peerRow = valid.rowsByTicker[rawKey];
      if (!peerRow || typeof peerRow !== "object") continue;
      const peerTicker = String(peerRow.ticker || rawKey || "").trim().toUpperCase();
      if (!peerTicker || seen.has(peerTicker)) continue;
      seen.add(peerTicker);
      const peerCard = cards[peerTicker] || cards[rawKey];
      if (!peerCard || typeof peerCard !== "object") continue;
      const peerInd = peerIndustryFor(peerRow, peerCard);
      if (!peerInd || peerInd.key !== targetIndustry.key) continue;
      const peerCls = peerEntityClassOf(peerRow, peerCard);
      if (!peerCls || peerCls !== targetClass) continue;
      const cap = peerRow.market_cap_vnd;
      peers.push({
        ticker: peerTicker,
        metrics: obj(peerRow.metrics),
        rev: peerRow.reviewed_revenue && typeof peerRow.reviewed_revenue === "object" ? peerRow.reviewed_revenue : null,
        marketCap: isFiniteNum(cap) && cap > 0 ? cap : null,
      });
    }

    const ws = getInvestmentWorkspace();
    const ownMetrics = obj(obj(ownRow).metrics);
    const ownRev = ownRow && ownRow.reviewed_revenue && typeof ownRow.reviewed_revenue === "object" ? ownRow.reviewed_revenue : null;
    const ownPeriods = extractLocalPeriods(ownRow);
    const fallbackOwnPeriod = ownPeriods.length === 1 ? ownPeriods[0] : "";

    const allRows = LOCAL_PEER_ROW_SPECS.map((spec) => {
      let ownVal = null;
      let ownEligible = null;
      let ownPeriod = "";
      const peerValues = [];
      if (spec.kind === "ratio") {
        const ownMetric = ownMetrics[spec.id];
        const rawOwn = ownMetric && typeof ownMetric === "object" && isFiniteNum(ownMetric.value) ? ownMetric.value : null;
        ownVal = rawOwn !== null && (!spec.positiveOnly || rawOwn > 0) ? rawOwn : null;
        ownEligible = ownVal !== null ? ownMetric.screen_eligible === true : false;
        ownPeriod = str(obj(ownMetric).period_end).trim() || (ownVal === null ? fallbackOwnPeriod : str(obj(ownRow).period_end).trim());
        if (ownPeriod) {
          for (let i = 0; i < peers.length; i++) {
            const pm = peers[i].metrics[spec.id];
            if (!pm || typeof pm !== "object" || !usableForPeers(pm)) continue;
            if (!isFiniteNum(pm.value) || (spec.positiveOnly && !(pm.value > 0))) continue;
            if (str(pm.period_end).trim() !== ownPeriod) continue;
            peerValues.push(pm.value);
          }
        }
      } else {
        ownVal = ownRev && isFiniteNum(ownRev[spec.field]) ? ownRev[spec.field] : null;
        for (let i = 0; i < peers.length; i++) {
          const prev = peers[i].rev;
          if (!prev || !isFiniteNum(prev[spec.field])) continue;
          peerValues.push(prev[spec.field]);
        }
      }
      const peerCount = peerValues.length;
      const enoughPeers = peerCount >= LOCAL_PEER_MIN_PEERS;
      const median = enoughPeers ? computeMedian(peerValues) : null;
      const medianText = enoughPeers ? formatLocalPeerValue(spec, median, ws) : "";
      const higherPct = enoughPeers && ownVal !== null ? computeHigherSharePct(ownVal, peerValues) : null;
      const positionText = enoughPeers
        ? (higherPct === null ? "—" : higherPct === 0 ? "cao hơn hầu hết" : higherPct === 100 ? "thấp hơn hầu hết" : `thấp hơn ${higherPct}% số công ty`)
        : "Chưa đủ công ty để so sánh";
      return {
        id: spec.id,
        label: spec.label,
        kind: spec.kind,
        periodEnd: ownPeriod || null,
        ownValue: ownVal,
        ownMissing: ownVal === null,
        ownText: formatLocalPeerValue(spec, ownVal, ws),
        ownEligible: spec.kind === "ratio" ? ownEligible : null,
        ownReferenceMark: spec.kind === "ratio" && ownVal !== null && !ownEligible,
        peerCount,
        enoughPeers,
        median,
        medianText,
        higherPct,
        positionText,
      };
    });

    // a ratio that neither the company nor its industry has (EV/sales of a bank) is not a gap worth a row
    const rows = allRows.filter((r) => r.enoughPeers || !r.ownMissing);
    const filledRows = rows.filter((r) => r.enoughPeers).length;
    if (!filledRows) return null;

    const ownCap = ownRow && isFiniteNum(ownRow.market_cap_vnd) && ownRow.market_cap_vnd > 0 ? ownRow.market_cap_vnd : null;
    let closestPeers = [];
    if (ownCap !== null) {
      closestPeers = peers
        .filter((p) => p.marketCap !== null)
        .map((p) => ({
          ticker: p.ticker,
          marketCap: p.marketCap,
          ratio: p.marketCap >= ownCap ? p.marketCap / ownCap : ownCap / p.marketCap,
        }))
        .sort((a, b) => (Math.abs(a.ratio - b.ratio) > 1e-12 ? a.ratio - b.ratio : a.ticker.localeCompare(b.ticker)))
        .slice(0, 4);
    }
    const compareTickers = closestPeers.length ? [targetTicker].concat(closestPeers.map((p) => p.ticker)) : [];
    const compareHref = compareTickers.length >= MIN_COMPARE
      ? `investment-workspace.html?view=compare&tickers=${compareTickers.map((t) => encodeURIComponent(t)).join(",")}&session=${encodeURIComponent(valid.session)}`
      : "";

    return {
      ok: true,
      ticker: targetTicker,
      session: valid.session,
      industry: targetIndustry.label,
      industryKey: targetIndustry.key,
      entityClass: targetClass,
      groupSize: peers.length,
      filledRows,
      rows,
      closestPeers,
      compareTickers,
      compareHref,
      note: LOCAL_PEER_READING_NOTE,
    };
  }

  function localPeerComparisonHtml(m, opts) {
    if (!isLocalSurface(opts)) return "";
    const pc = m && m.localPeerComparison;
    if (!pc || pc.ok !== true || !pc.filledRows || !Array.isArray(pc.rows) || !pc.rows.length) return "";
    const bodyRows = pc.rows.map((r) => {
      const ownAttrs = ['class="text-end wb-num-cell"', 'data-peer-own="true"'];
      if (typeof r.ownEligible === "boolean") ownAttrs.push(`data-screen-eligible="${r.ownEligible ? "true" : "false"}"`);
      const ownHtml = `<td ${ownAttrs.join(" ")}><span${r.ownMissing ? ' class="cockpit-note"' : ""}>${h(r.ownText)}</span>${r.ownReferenceMark ? '<div class="cockpit-note">Tham khảo</div>' : ""}</td>`;
      const peerCols = r.enoughPeers
        ? `<td class="text-end wb-num-cell" data-peer-median="true">${h(r.medianText)}</td><td class="text-end wb-num-cell" data-peer-count="true">${h(r.peerCount.toLocaleString("vi-VN"))}</td><td class="wb-peer-pos" data-peer-position="true"${r.higherPct !== null ? ` data-peer-higher-pct="${h(r.higherPct)}"` : ""}><span${r.higherPct === null ? ' class="cockpit-note"' : ""}>${h(r.positionText)}</span></td>`
        : '<td colspan="3" class="cockpit-note" data-peer-insufficient="true">Chưa đủ công ty để so sánh</td>';
      return `<tr data-peer-row="${h(r.id)}" data-peer-enough="${r.enoughPeers ? "true" : "false"}"><th scope="row" class="wb-sticky-col">${h(r.label)}</th>${ownHtml}${peerCols}</tr>`;
    }).join("");
    const compareLinkHtml = pc.compareHref
      ? `<p class="wb-peer-actions mb-0"><a class="wb-brief-more wb-peer-link" href="${h(pc.compareHref)}" data-wb-open-compare="${h(pc.compareTickers.join(","))}" data-wb-compare-session="${h(pc.session)}">${h(`So sánh với ${pc.closestPeers.length} công ty gần nhất về vốn hóa`)}</a></p>`
      : "";
    const peerSummary = `${pc.filledRows} chỉ tiêu · ${pc.groupSize} công ty cùng ngành`;
    const peerOpen = resolveFoldOpen("wb-dossier-peer", true, opts && opts.foldState, Boolean(opts && opts.compactPhone));
    return `<div class="wb-brief-card wb-brief-peer" id="wb-dossier-peer" data-dossier-local-peer="true" data-wb-foldable="peer" data-wb-folded="${peerOpen ? "false" : "true"}"><h3 class="wb-brief-title wb-fold-head"><button type="button" class="wb-fold-btn" data-wb-fold-toggle="wb-dossier-peer" aria-expanded="${peerOpen ? "true" : "false"}" aria-controls="wb-dossier-peer-body"><span class="wb-fold-label">So với cùng ngành</span><span class="wb-fold-summary">${h(peerSummary)}</span><span class="wb-fold-caret" aria-hidden="true"></span></button></h3><div class="wb-fold-body" id="wb-dossier-peer-body"${peerOpen ? "" : " hidden"}>
      <p class="cockpit-note wb-peer-meta">Nhóm cùng ngành: ${h(pc.industry)} (cùng loại hình, không tính ${h(pc.ticker)}). Trung vị bỏ các công ty có lãi bất thường hoặc chưa có giá khớp.</p>
      <div class="table-responsive wb-local-scroll"><table class="cockpit-table wb-table wb-peer-table"><thead><tr><th scope="col" class="wb-sticky-col">Chỉ tiêu</th><th scope="col" class="text-end">${h(pc.ticker)}</th><th scope="col" class="text-end">Trung vị ngành</th><th scope="col" class="text-end">Số công ty</th><th scope="col">Vị trí</th></tr></thead><tbody>${bodyRows}</tbody></table></div>
      <p class="cockpit-note wb-peer-note" data-peer-disclaimer="true">${h(LOCAL_PEER_READING_NOTE)}</p>
      ${compareLinkHtml}</div></div>`;
  }

  function localComparisonValuationHtml(cmp, opts) {
    if (!isLocalSurface(opts)) return "";
    const lv = cmp && cmp.localValuation;
    if (!lv || lv.ok !== true || !Array.isArray(lv.rows) || !lv.rows.length) return "";
    const tickers = arr(cmp.tickers);
    const cellHtml = (cl, rowId) => {
      const attrs = ['class="text-end wb-num-cell"', `data-local-metric="${h(rowId)}"`];
      if (typeof cl.eligible === "boolean") attrs.push(`data-screen-eligible="${cl.eligible ? "true" : "false"}"`);
      if (cl.basis) attrs.push(`data-growth-basis="${h(cl.basis)}"`);
      if (cl.fiscalMonths) attrs.push(`data-fiscal-months="${h(cl.fiscalMonths)}"`);
      if (cl.cashRich) attrs.push('data-cash-rich="true"');
      if (cl.flowMonths) attrs.push(`data-flow-months="${h(String(cl.flowMonths))}"`);
      const valHtml = `<span${cl.missing ? ' class="cockpit-note"' : ""}>${h(cl.valueText)}</span>`;
      const noteHtml = cl.note ? `<div class="cockpit-note">${h(cl.note)}</div>` : "";
      return `<td ${attrs.join(" ")}>${valHtml}${noteHtml}</td>`;
    };
    const bodyHtml = lv.rows.map((r) => `<tr data-local-compare-row="${h(r.id)}"><th scope="row" class="wb-sticky-col">${h(r.label)}</th>${r.cells.map((cl) => cellHtml(cl, r.id)).join("")}</tr>`).join("");
    const histBodyHtml = lv.hasAnnualHistory && Array.isArray(lv.annualHistoryRows) && lv.annualHistoryRows.length
      ? `<tbody data-local-compare-group="annual_history"><tr class="wb-compare-group-row" data-local-compare-group-head="annual_history"><th scope="colgroup" colspan="${tickers.length + 1}">Nhiều năm</th></tr>${lv.annualHistoryRows.map((r) => `<tr data-local-compare-row="${h(r.id)}"><th scope="row" class="wb-sticky-col">${h(r.label)}</th>${r.cells.map((cl) => cellHtml(cl, r.id)).join("")}</tr>`).join("")}</tbody>`
      : "";
    const heading = lv.hasDebt ? "Định giá, tăng trưởng, nợ và dòng tiền" : "Định giá và tăng trưởng";
    const mixedNote = lv.mixedPeriods
      ? `<p class="cockpit-note wb-local-note" data-compare-mixed-periods="true">Kỳ báo cáo của các công ty không giống nhau (${h(lv.periodByTicker.map((x) => `${x.ticker}: ${x.period}`).join("; "))}).</p>`
      : "";
    const finMixNote = lv.bankOrBrokerWithCompany
      ? (lv.hasDebt
        ? '<p class="cockpit-note wb-local-note" data-compare-financial-mix="true">Khi đặt ngân hàng hoặc công ty chứng khoán cạnh doanh nghiệp thường: P/E, P/B có thể so sánh, còn các dòng doanh thu, nợ và dòng tiền thì không.</p>'
        : '<p class="cockpit-note wb-local-note" data-compare-financial-mix="true">Khi đặt ngân hàng hoặc công ty chứng khoán cạnh doanh nghiệp thường: P/E, P/B có thể so sánh, còn các dòng doanh thu thì không.</p>')
      : "";
    const namesMap = lv.companyNamesByTicker && typeof lv.companyNamesByTicker === "object" ? lv.companyNamesByTicker : null;
    const compareHeaderCell = (t) => {
      const full = namesMap && typeof namesMap[t] === "string" ? namesMap[t].trim() : "";
      const short = full ? shortCompanyName(full) : "";
      const nameHtml = short
        ? `<div class="wb-compare-company" data-local-company-name="true" title="${h(full)}">${h(short)}</div>`
        : "";
      return `<th scope="col" class="text-end">${h(t)}${nameHtml}</th>`;
    };
    return `<section class="wb-local-valuation" data-compare-local-valuation="true" aria-labelledby="wb-compare-local-heading">
      <h3 id="wb-compare-local-heading" class="h6 mt-3">${h(heading)}</h3>
      <div class="table-responsive wb-local-scroll"><table class="cockpit-table wb-table wb-compare-table wb-local-table"><thead><tr><th scope="col" class="wb-sticky-col">Chỉ tiêu</th>${tickers.map(compareHeaderCell).join("")}</tr></thead><tbody>${bodyHtml}</tbody>${histBodyHtml}</table></div>
      ${mixedNote}${finMixNote}
    </section>`;
  }

  function buildComparison(entries, ctx) {
    const context = obj(ctx);
    const list = arr(entries);
    const tickers = list.map((e) => e.ticker);
    const models = list.map((e) => ({ ticker: e.ticker, thin: obj(e.thin), detail: e.detail ? obj(e.detail) : null, entityClass: entityClassOf(e.detail || e.thin), industry: industryOf((e.detail || e.thin || {}).sector) }));
    const classes = new Set(models.map((m) => m.entityClass));
    const bankMix = classes.has("bank") && classes.size > 1;
    const producerState = models.map((m) => {
      const c = m.detail || m.thin;
      const pres = getCardPresentation();
      return {
        ticker: m.ticker, postureHtml: pres ? pres.actionPostureHtml(c) : h(c.research_action_posture), postureRaw: c.research_action_posture || null,
        evidenceCurrencyHtml: pres ? pres.evidenceCurrencyHtml(c.evidence_currency) : "", conditionClass: c.posture_condition_class ? codeLabel(c.posture_condition_class).label : "",
        entryState: c.entry_state || null, sector: sectorDisplay(c.sector), entityClass: m.entityClass,
      };
    });
    const valuationRows = COMPARE_VALUATION_METHODS.map((id) => {
      const cells = models.map((m) => {
        if (!m.detail) return { ticker: m.ticker, reason: "DETAIL_UNAVAILABLE" };
        const md = obj(obj(obj(m.detail.valuation).method_diagnostics)[id]);
        if (!Object.keys(md).length) return { ticker: m.ticker, reason: "VALUE_MISSING" };
        const base = { ticker: m.ticker, period: str(md.period_basis), shareBasis: str(md.share_basis), entityClass: m.entityClass, status: str(md.status) };
        if (md.availability_state === "NOT_AVAILABLE" || /BLOCK/.test(str(md.status))) return Object.assign(base, { reason: "METHOD_BLOCKED", detail: codeLabel(arr(md.blocker_reason_codes)[0] || md.status, "diagnostic_reason").label });
        if (!hasValue(md.value) && md.value_redacted_for_public === true) {
          return Object.assign(base, { value: null, valueRedacted: true, display: "Có dữ liệu nghiên cứu (chỉ hiện trạng thái)", availability: codeLabel(md.availability_state, "availability_state").label });
        }
        if (!hasValue(md.value)) return Object.assign(base, { reason: "VALUE_MISSING" });
        return Object.assign(base, { value: md.value, display: `${formatNumber(md.value, 2)}×`, availability: codeLabel(md.availability_state, "availability_state").label });
      });
      return compareRow("valuation", id, methodLabel(id), cells);
    }).filter((row) => row.cells.some((cl) => cl.reason !== "VALUE_MISSING" || cl.value !== undefined) && row.cells.some((cl) => cl.reason !== "DETAIL_UNAVAILABLE"));
    const featureRows = COMPARE_FEATURES.map((id) => {
      const cells = models.map((m) => {
        if (!m.detail) return { ticker: m.ticker, reason: "DETAIL_UNAVAILABLE" };
        const ff = obj(obj(obj(obj(obj(m.detail.why).financial_analysis).compact).feature_fitness)[id]);
        if (!Object.keys(ff).length) return { ticker: m.ticker, reason: "VALUE_MISSING" };
        const f = featureRecord(id, ff);
        const base = { ticker: m.ticker, period: f.periods.join("→") || f.asOf, method: f.method, scope: f.scope.join(","), entityClass: m.entityClass };
        if (f.notApplicable) return Object.assign(base, { reason: "NOT_APPLICABLE" });
        if (!f.ready) return Object.assign(base, { reason: f.blocked ? "METHOD_BLOCKED" : "VALUE_MISSING", detail: f.reasons[0] ? codeLabel(f.reasons[0]).label : "" });
        return Object.assign(base, { value: f.value, valueRedacted: f.redacted, display: f.valueText || "Có dữ liệu nghiên cứu (chỉ hiện trạng thái)", provider: f.providers.join(", ") });
      });
      return compareRow("fundamental", id, featureLabel(id), cells);
    }).filter((row) => row.cells.some((cl) => cl.value !== undefined));
    const byIndustry = {};
    models.forEach((m) => { if (m.industry) (byIndustry[m.industry] = byIndustry[m.industry] || []).push(m.ticker); });
    const sameSectorGroups = Object.keys(byIndustry).filter((k) => byIndustry[k].length >= 2).map((k) => ({ industry: k, tickers: byIndustry[k] }));
    const sectorContext = models.map((m) => {
      const c = m.detail || m.thin;
      const src = obj(obj(c.market_sector).sector_relative_context);
      return { ticker: m.ticker, industry: m.industry, sector: sectorDisplay(c.sector), leadership: src.leadership_state || null, sectorBucket: src.sector_relative_momentum_bucket || null, marketBucket: src.market_relative_momentum_bucket || null };
    });
    const descriptive = models.map((m) => {
      const c = m.detail || m.thin;
      const fresh = obj(obj(c.lineage).per_axis_freshness);
      const axes = Object.keys(fresh);
      return {
        ticker: m.ticker, entryState: c.entry_state || null, signalVelocity: obj(c.signal_velocity).overall_transition_state || null,
        flow: obj(c.flow_price).cohort_membership === "OUTSIDE_CURRENT_FLOW_RESEARCH_COHORT" ? "OUTSIDE" : (obj(c.flow_price).relationship || null),
        valuationLabel: obj(c.valuation).relative_research_state || null, fundamentalState: obj(c.fundamental).state || null,
        currentAxes: axes.filter((a) => fresh[a] === "CURRENT").length, totalAxes: axes.length,
      };
    });
    const rows = valuationRows.concat(featureRows);
    const localValuation = buildLocalComparisonValuation(models, context.session || null, context.localIndex);
    return {
      tickers, session: context.session || null, bankMix, entityClasses: Array.from(classes),
      producerState, comparable: rows.filter((r) => r.comparable), notComparable: rows.filter((r) => !r.comparable),
      sameSectorGroups, sectorContext, descriptive,
      localValuation,
      permittedStatistics: permittedCrossSecurityStatistics(context.indexDoc),
      blockedOutputs: Object.entries(obj(obj(context.indexDoc).blocked_outputs)).map(([k, v]) => ({ key: k, label: codeLabel(k).label, state: codeLabel(v).label })),
      detailMissing: models.filter((m) => !m.detail).map((m) => m.ticker),
    };
  }

  function periodText(period) {
    const raw = String(period || "");
    return /^\d{4}/.test(raw) ? raw : codeLabel(raw).label;
  }
  function compareCellHtml(cell, opts) {
    const local = isLocalSurface(opts);
    if (cell.value !== undefined) {
      if (local && cell.value !== null && !cell.valueRedacted) {
        return `<strong>${h(cell.display)}</strong>${cell.period ? `<div class="cockpit-note">${h(periodText(cell.period))}</div>` : ""}`;
      }
      return `<span class="cockpit-note" data-public-status-only="true">Có dữ liệu nghiên cứu (chỉ hiện trạng thái)</span>${cell.period ? `<div class="cockpit-note">${h(periodText(cell.period))}</div>` : ""}`;
    }
    return `<span class="cockpit-note">${h(NC_REASONS[cell.reason] || "Chưa có dữ liệu")}${cell.detail ? ` · ${h(cell.detail)}` : ""}</span>${cell.period ? `<div class="cockpit-note">${h(periodText(cell.period))}</div>` : ""}`;
  }
  function compareTableHtml(rows, tickers, mode, opts) {
    if (!rows.length) return `<p class="cockpit-note">${mode === "comparable" ? "Không có chỉ tiêu nào cùng phương pháp, cùng kỳ và cùng cơ sở cho các mã đã chọn." : "Không có hàng nào bị loại."}</p>`;
    return `<div class="table-responsive"><table class="cockpit-table wb-table wb-compare-table"><thead><tr><th>Chỉ tiêu</th>${tickers.map((t) => `<th>${h(t)}</th>`).join("")}${mode === "comparable" ? "" : "<th>Lý do không so sánh</th>"}</tr></thead><tbody>${rows.map((r) => `<tr data-compare-row="${h(r.id)}" data-comparable="${r.comparable ? "true" : "false"}"><th scope="row">${h(r.label)}${mode === "comparable" ? "" : ' <span class="cockpit-state tone-watch">KHÔNG SO SÁNH ĐƯỢC</span>'}</th>${r.cells.map((cl) => `<td>${compareCellHtml(cl, opts)}</td>`).join("")}${mode === "comparable" ? "" : `<td>${h(r.reasons.map((x) => x.label).join(" · "))}</td>`}</tr>`).join("")}</tbody></table></div>`;
  }

  function comparisonHtml(cmp, opts) {
    const o = opts || {};
    if (!cmp) return "";
    const surface = resolvePublicationSurface(o);
    const local = surface === "LOCAL";
    const surfOpts = { publicationSurface: surface };
    const t = cmp.tickers;
    return `<section class="wb-compare-result" aria-labelledby="wb-compare-heading" data-publication-surface="${h(surface)}">
      <h2 id="wb-compare-heading" class="h5" tabindex="-1">So sánh ${h(t.join(", "))} · phiên ${h(cmp.session || "—")}</h2>
      <p class="cockpit-note">Thứ tự giữ nguyên như bạn chọn. Không có điểm, xếp hạng hay mã "thắng". Mỗi tư thế là của Producer cho từng mã.</p>
      ${!local ? `<p class="cockpit-note" data-public-status-note="true">${h(PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}
      <div class="wb-actions" role="group" aria-label="Thao tác với so sánh">
        <button type="button" class="btn btn-sm ${o.saved ? "btn-outline-warning" : "btn-outline-light"}" data-wb-action="${o.saved ? "compare-unsave" : "compare-save"}" aria-pressed="${o.saved ? "true" : "false"}">${o.saved ? "Bỏ khỏi sổ nghiên cứu" : "Lưu so sánh vào sổ"}</button>
        <button type="button" class="btn btn-sm btn-outline-light" data-wb-action="compare-export-json">Xuất so sánh (JSON)</button>
        <button type="button" class="btn btn-sm btn-outline-light" data-wb-action="compare-export-html">Tải bản in (HTML)</button>
      </div>
      ${cmp.detailMissing.length ? `<div class="vs-alert vs-alert-warning" role="status">Chưa tải được dữ liệu chi tiết cho ${h(cmp.detailMissing.join(", "))}; các ô liên quan được đánh dấu chưa có dữ liệu.</div>` : ""}
      ${localComparisonValuationHtml(cmp, surfOpts)}
      <h3 class="h6 mt-3">Tư thế của Producer (đặt cạnh nhau)</h3>
      <div class="table-responsive"><table class="cockpit-table wb-table"><thead><tr><th>Mã</th><th>Quyết định hành động</th><th>Phân loại điều kiện</th><th>Kỹ thuật</th><th>Loại hình</th></tr></thead><tbody>${cmp.producerState.map((p) => `<tr><th scope="row"><a href="investment-workspace.html?view=dossier&amp;ticker=${encodeURIComponent(p.ticker)}" data-wb-open-dossier="${h(p.ticker)}">${h(p.ticker)}</a></th><td>${p.postureHtml} ${p.evidenceCurrencyHtml}</td><td>${h(p.conditionClass || "—")}</td><td>${pillHtml(p.entryState, "tactical_state")}</td><td>${h(codeLabel(p.entityClass === "unknown" ? "" : p.entityClass, "entity_type").label)}</td></tr>`).join("")}</tbody></table></div>
      ${cmp.bankMix ? '<div class="wb-bank-note" role="note"><b>Ngân hàng và doanh nghiệp phi ngân hàng</b>: mô hình kinh tế khác nhau (thu nhập lãi, nợ xấu, đòn bẩy theo quy định). Các chỉ số như P/E, P/S, EV/Doanh thu hay biên lợi nhuận được đánh dấu không so sánh được giữa hai nhóm.</div>' : ""}
      <h3 class="h6 mt-3">Số liệu cùng phương pháp, cùng kỳ, cùng cơ sở</h3>
      <p class="cockpit-note">Chỉ đặt cạnh nhau. Không tính chênh lệch, trung bình hay thứ hạng.</p>
      ${compareTableHtml(cmp.comparable, t, "comparable", surfOpts)}
      <h3 class="h6 mt-3">Thống kê liên mã</h3>
      <p class="cockpit-note">${cmp.permittedStatistics.length ? `Hợp đồng dữ liệu cho phép: ${h(cmp.permittedStatistics.join(", "))}.` : "Hợp đồng dữ liệu đã công bố không cho phép phép tính liên mã nào, nên trang không tính."}${cmp.blockedOutputs.length ? ` Đầu ra bị chặn: ${h(cmp.blockedOutputs.map((b) => `${b.label} (${b.state})`).join(" · "))}.` : ""}</p>
      <h3 class="h6 mt-3">Bối cảnh cùng ngành</h3>
      ${cmp.sameSectorGroups.length ? cmp.sameSectorGroups.map((g) => `<div class="wb-dim"><div class="wb-dim-head">${h(g.industry)}: ${h(g.tickers.join(", "))}</div><ul class="cockpit-list">${cmp.sectorContext.filter((s) => g.tickers.includes(s.ticker)).map((s) => `<li>${h(s.ticker)}: dẫn dắt ngành ${h(codeLabel(s.leadership, "data_fitness").label)} · động lượng so với ngành ${h(codeLabel(s.sectorBucket, "data_fitness").label)}</li>`).join("")}</ul><div class="cockpit-note">Bối cảnh do Producer công bố cho từng mã; không xếp hạng trong ngành.</div></div>`).join("") : '<p class="cockpit-note">Không có cặp mã nào được công bố cùng một ngành chi tiết. Phân loại hiện có chủ yếu là loại hình doanh nghiệp, chưa đủ để coi là cùng ngành.</p>'}
      <h3 class="h6 mt-3">Quan sát mô tả (khác ngành / khác loại hình)</h3>
      <p class="cockpit-note">Mô tả trạng thái từng mã, không phải so sánh.</p>
      <div class="table-responsive"><table class="cockpit-table wb-table"><thead><tr><th>Mã</th><th>Ngành / loại hình</th><th>Kỹ thuật</th><th>Xu hướng tín hiệu</th><th>Dòng ngoại – giá</th><th>Nền tảng</th><th>Nhãn định giá (nhóm riêng)</th><th>Trục hiện hành</th></tr></thead><tbody>${cmp.descriptive.map((d) => {
        const sc = cmp.sectorContext.find((s) => s.ticker === d.ticker) || {};
        return `<tr><th scope="row">${h(d.ticker)}</th><td>${h(sc.industry || sc.sector || "—")}</td><td>${pillHtml(d.entryState, "tactical_state")}</td><td>${pillHtml(d.signalVelocity, "signal_velocity_state")}</td><td>${d.flow === "OUTSIDE" ? '<span class="cockpit-note">Chưa theo dõi</span>' : pillHtml(d.flow, "flow_price_relationship")}</td><td>${pillHtml(d.fundamentalState, "fundamental_state")}</td><td>${pillHtml(d.valuationLabel, "valuation_state")}</td><td>${d.currentAxes}/${d.totalAxes}</td></tr>`;
      }).join("")}</tbody></table></div>
      <h3 class="h6 mt-3">So sánh không đủ điều kiện</h3>
      <p class="cockpit-note">Các chỉ tiêu dưới đây được hiển thị cạnh nhau nhưng KHÔNG so sánh được, kèm lý do.</p>
      ${compareTableHtml(cmp.notComparable, t, "not", surfOpts)}
    </section>`;
  }

  function refusalHtml(validation) {
    return `<div class="vs-alert vs-alert-warning" role="alert" data-compare-refused="true"><b>Không so sánh.</b><ul class="mb-0">${validation.errors.map((e) => `<li data-refusal="${h(e.code)}">${h(e.label)}${e.tickers && e.tickers.length ? ` (${h(e.tickers.join(", "))})` : ""}${e.requestedSession ? ` Phiên trong liên kết: ${h(e.requestedSession)}; phiên hiện tại: ${h(e.session)}.` : ""}</li>`).join("")}</ul></div>`;
  }

  // ---------------------------------------------------------------------------------------
  // Personal research journal (browser storage only)
  // ---------------------------------------------------------------------------------------
  function sanitizeText(value, max) {
    if (typeof value !== "string") return "";
    let s = typeof value.normalize === "function" ? value.normalize("NFC") : value;
    s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/[‪-‮⁦-⁩​-‏﻿]/g, "").replace(/\r\n?/g, "\n").trim();
    if (max && s.length > max) s = s.slice(0, max);
    return s;
  }
  // Untrusted timestamps: well-formed and not in the future, otherwise replaced by `fallback`.
  function validIso(value, fallback) {
    if (typeof value !== "string" || !ISO_RE.test(value)) return fallback;
    const t = Date.parse(value);
    return Number.isFinite(t) && t <= Date.parse(fallback) + 86400000 ? value : fallback;
  }
  function nowIso(now) { return (now instanceof Date ? now : new Date()).toISOString().replace(/\.\d{3}Z$/, "Z"); }
  function entryIdFor(kind, tickers) {
    return kind === "comparison" ? `comparison:${tickers.slice().sort().join("+")}` : `dossier:${tickers[0]}`;
  }
  function emptyJournal() { return { schema_version: JOURNAL_SCHEMA, entries: [] }; }

  function normalizeQuestion(raw, usedIds, stamp) {
    const q = obj(raw);
    const text = sanitizeText(q.text, LIMITS.item);
    if (!text) return null;
    let id = typeof q.id === "string" && /^[a-z0-9-]{1,40}$/.test(q.id) ? q.id : `q-${stableHash(text)}`;
    while (usedIds.has(id)) id = `${id.slice(0, 34)}-${stableHash(id + usedIds.size)}`.slice(0, 40);
    usedIds.add(id);
    const gapKey = typeof q.gap_key === "string" && q.gap_key.length <= 160 && /^[A-Za-z0-9_|:+\-./]+$/.test(q.gap_key) ? q.gap_key : null;
    return { id, text, status: q.status === "reviewed" ? "reviewed" : "open", origin: q.origin === "producer_gap" && gapKey ? "producer_gap" : "user", gap_key: gapKey, created_at: validIso(q.created_at, stamp) };
  }
  function normalizeCondition(raw, usedIds, stamp) {
    const c = obj(raw);
    const text = sanitizeText(c.text, LIMITS.item);
    if (!text) return null;
    let id = typeof c.id === "string" && /^[a-z0-9-]{1,40}$/.test(c.id) ? c.id : `c-${stableHash(text)}`;
    while (usedIds.has(id)) id = `${id.slice(0, 34)}-${stableHash(id + usedIds.size)}`.slice(0, 40);
    usedIds.add(id);
    return { id, text, created_at: validIso(c.created_at, stamp) };
  }

  // Builds a clean entry from untrusted input. Identity is always re-derived from the tickers,
  // never trusted from the input. Unknown fields (including any holdings) are dropped.
  function normalizeEntry(raw, stamp) {
    const e = obj(raw);
    const kind = e.kind === "comparison" ? "comparison" : "dossier";
    const tickers = Array.from(new Set(arr(e.tickers).map(normTicker).filter(Boolean)));
    if (kind === "dossier" && tickers.length !== 1) return null;
    if (kind === "comparison" && (tickers.length < MIN_COMPARE || tickers.length > MAX_COMPARE)) return null;
    const usedQ = new Set();
    const usedC = new Set();
    const questions = arr(e.questions).slice(0, LIMITS.questions).map((q) => normalizeQuestion(q, usedQ, stamp)).filter(Boolean);
    const conditions = arr(e.conditions).slice(0, LIMITS.conditions).map((c) => normalizeCondition(c, usedC, stamp)).filter(Boolean);
    const seenText = new Set();
    const dedupQ = questions.filter((q) => { const k = q.text.toLowerCase(); if (seenText.has(k)) return false; seenText.add(k); return true; });
    return {
      id: entryIdFor(kind, tickers), kind, tickers,
      session_saved: typeof e.session_saved === "string" && SESSION_RE.test(e.session_saved) ? e.session_saved : null,
      saved_at: validIso(e.saved_at, stamp), updated_at: validIso(e.updated_at, stamp),
      hypothesis: sanitizeText(e.hypothesis, LIMITS.hypothesis), questions: dedupQ, conditions,
    };
  }

  function normalizeJournal(raw, now) {
    const stamp = nowIso(now);
    const j = obj(raw);
    if (j.schema_version !== JOURNAL_SCHEMA) return null;
    const out = emptyJournal();
    const ids = new Set();
    arr(j.entries).slice(0, LIMITS.entries).forEach((e) => {
      const n = normalizeEntry(e, stamp);
      if (n && !ids.has(n.id)) { ids.add(n.id); out.entries.push(n); }
    });
    return out;
  }

  function loadJournal(storage) {
    let store = storage;
    try { if (!store && typeof localStorage !== "undefined") store = localStorage; } catch (err) { store = null; }
    if (!store) return { status: "unavailable", journal: emptyJournal() };
    let raw;
    try { raw = store.getItem(JOURNAL_STORAGE_KEY); } catch (err) { return { status: "unavailable", journal: emptyJournal() }; }
    if (!raw) return { status: "empty", journal: emptyJournal() };
    try {
      const parsed = JSON.parse(raw);
      const journal = normalizeJournal(parsed);
      return journal ? { status: "ok", journal } : { status: "corrupt", journal: emptyJournal() };
    } catch (err) {
      return { status: "corrupt", journal: emptyJournal() };
    }
  }
  function saveJournal(storage, journal) {
    let store = storage;
    try { if (!store && typeof localStorage !== "undefined") store = localStorage; } catch (err) { store = null; }
    if (!store) return false;
    try { store.setItem(JOURNAL_STORAGE_KEY, JSON.stringify(journal)); return true; } catch (err) { return false; }
  }
  function clearJournal(storage) {
    try { (storage || localStorage).removeItem(JOURNAL_STORAGE_KEY); return true; } catch (err) { return false; }
  }

  function findEntry(journal, id) { return arr(obj(journal).entries).find((e) => e.id === id) || null; }
  function upsertEntry(journal, kind, tickers, session, now) {
    const stamp = nowIso(now);
    const clean = Array.from(new Set(arr(tickers).map(normTicker).filter(Boolean)));
    const id = entryIdFor(kind, clean);
    const existing = findEntry(journal, id);
    if (existing) return { journal, entry: existing, created: false };
    if (journal.entries.length >= LIMITS.entries) return { journal, entry: null, created: false, error: "LIMIT" };
    const entry = normalizeEntry({ kind, tickers: clean, session_saved: session, saved_at: stamp, updated_at: stamp }, stamp);
    if (!entry) return { journal, entry: null, created: false, error: "INVALID" };
    journal.entries.push(entry);
    return { journal, entry, created: true };
  }
  function removeEntry(journal, id) { journal.entries = journal.entries.filter((e) => e.id !== id); return journal; }
  function touch(entry, now) { entry.updated_at = nowIso(now); return entry; }
  function setHypothesis(entry, text, now) { entry.hypothesis = sanitizeText(text, LIMITS.hypothesis); return touch(entry, now); }
  function addQuestion(entry, text, origin, gapKey, now) {
    if (entry.questions.length >= LIMITS.questions) return null;
    const used = new Set(entry.questions.map((q) => q.id));
    const q = normalizeQuestion({ text, origin, gap_key: gapKey, created_at: nowIso(now) }, used, nowIso(now));
    if (!q) return null;
    if (entry.questions.some((x) => x.text.toLowerCase() === q.text.toLowerCase() || (gapKey && x.gap_key === gapKey))) return null;
    entry.questions.push(q);
    touch(entry, now);
    return q;
  }
  function setQuestionStatus(entry, id, status, now) {
    const q = entry.questions.find((x) => x.id === id);
    if (!q) return null;
    q.status = status === "reviewed" ? "reviewed" : "open";
    touch(entry, now);
    return q;
  }
  function removeQuestion(entry, id, now) { entry.questions = entry.questions.filter((q) => q.id !== id); return touch(entry, now); }
  function addCondition(entry, text, now) {
    if (entry.conditions.length >= LIMITS.conditions) return null;
    const used = new Set(entry.conditions.map((c) => c.id));
    const c = normalizeCondition({ text, created_at: nowIso(now) }, used, nowIso(now));
    if (!c || entry.conditions.some((x) => x.text.toLowerCase() === c.text.toLowerCase())) return null;
    entry.conditions.push(c);
    touch(entry, now);
    return c;
  }
  function removeCondition(entry, id, now) { entry.conditions = entry.conditions.filter((c) => c.id !== id); return touch(entry, now); }

  function entryStaleness(entry, indexDoc) {
    const cards = obj(obj(indexDoc).cards);
    const currentSession = str(obj(indexDoc).as_of_session) || null;
    const missing = entry.tickers.filter((t) => !cards[t]);
    return { missingTickers: missing, sessionDiffers: Boolean(entry.session_saved && currentSession && entry.session_saved !== currentSession), currentSession };
  }

  function exportJournal(journal, now) {
    return {
      schema_version: JOURNAL_SCHEMA, export_kind: "USER_RESEARCH_JOURNAL", exported_at: nowIso(now),
      privacy_note: "Ghi chú cá nhân do người dùng viết, chỉ lưu trong trình duyệt. Không chứa vị thế nắm giữ.",
      not_a_sealed_producer_packet: true, entries: journal.entries,
    };
  }

  // Merging never silently replaces what is already in this browser: a differing imported
  // hypothesis is appended under a label, existing question statuses stay as they are, and new
  // questions/conditions are added with fresh identities when an imported id collides.
  function mergeEntry(target, incoming, stamp) {
    let changed = false;
    if (incoming.hypothesis && incoming.hypothesis !== target.hypothesis) {
      target.hypothesis = target.hypothesis
        ? sanitizeText(`${target.hypothesis}

[Nhập từ tệp] ${incoming.hypothesis}`, LIMITS.hypothesis)
        : incoming.hypothesis;
      changed = true;
    }
    const usedIds = new Set(target.questions.map((q) => q.id));
    const texts = new Set(target.questions.map((q) => q.text.toLowerCase()));
    incoming.questions.forEach((q) => {
      if (target.questions.length >= LIMITS.questions || texts.has(q.text.toLowerCase())) return;
      const copy = Object.assign({}, q);
      while (usedIds.has(copy.id)) copy.id = `${copy.id.slice(0, 32)}-${stableHash(copy.id + usedIds.size)}`.slice(0, 40);
      usedIds.add(copy.id);
      texts.add(copy.text.toLowerCase());
      target.questions.push(copy);
      changed = true;
    });
    const ctexts = new Set(target.conditions.map((c) => c.text.toLowerCase()));
    const cids = new Set(target.conditions.map((c) => c.id));
    incoming.conditions.forEach((c) => {
      if (target.conditions.length >= LIMITS.conditions || ctexts.has(c.text.toLowerCase())) return;
      const copy = Object.assign({}, c);
      while (cids.has(copy.id)) copy.id = `${copy.id.slice(0, 32)}-${stableHash(copy.id + cids.size)}`.slice(0, 40);
      cids.add(copy.id);
      ctexts.add(copy.text.toLowerCase());
      target.conditions.push(copy);
      changed = true;
    });
    if (changed) target.updated_at = stamp;
    if (!target.session_saved && incoming.session_saved) target.session_saved = incoming.session_saved;
    return target;
  }

  // Safe import of a journal export or of a dossier export's labelled user-notes section.
  // Never throws; returns the merged journal plus a report the page shows verbatim.
  function importJournal(current, text, ctx) {
    const context = obj(ctx);
    const report = { ok: false, error: null, added: 0, merged: 0, duplicatesInFile: 0, invalid: 0, overLimit: 0, sanitized: 0, staleTickers: [], sessionDiffers: 0, ignoredHoldings: false };
    const base = normalizeJournal(current || emptyJournal(), context.now) || emptyJournal();
    if (typeof text !== "string" || !text.trim()) { report.error = "EMPTY_FILE"; return { journal: base, report }; }
    if (text.length > LIMITS.importBytes) { report.error = "FILE_TOO_LARGE"; return { journal: base, report }; }
    let parsed;
    try { parsed = JSON.parse(text); } catch (err) { report.error = "NOT_JSON"; return { journal: base, report }; }
    const doc = obj(parsed);
    let rawEntries;
    if (doc.schema_version === JOURNAL_SCHEMA) rawEntries = arr(doc.entries);
    else if (doc.schema_version === EXPORT_SCHEMA) rawEntries = arr(obj(doc.user_notes).entries);
    else { report.error = "UNSUPPORTED_SCHEMA"; return { journal: base, report }; }
    const blob = JSON.stringify(parsed);
    report.ignoredHoldings = /"(positions|normalized_positions|holdings|weight|quantity)"\s*:/.test(blob);
    const stamp = nowIso(context.now);
    const cards = obj(obj(context.indexDoc).cards);
    const currentSession = str(obj(context.indexDoc).as_of_session);
    const seenInFile = new Set();
    rawEntries.forEach((rawEntry) => {
      const n = normalizeEntry(rawEntry, stamp);
      if (!n) { report.invalid++; return; }
      const re = obj(rawEntry);
      const rawTexts = [re.hypothesis].concat(arr(re.questions).map((q) => obj(q).text), arr(re.conditions).map((c) => obj(c).text)).filter((x) => typeof x === "string");
      const cleanTexts = [n.hypothesis].concat(n.questions.map((q) => q.text), n.conditions.map((c) => c.text));
      if (rawTexts.some((t) => !cleanTexts.includes(t.trim()) && t.trim())) report.sanitized++;
      if (seenInFile.has(n.id)) report.duplicatesInFile++;
      seenInFile.add(n.id);
      n.tickers.forEach((t) => { if (Object.keys(cards).length && !cards[t] && !report.staleTickers.includes(t)) report.staleTickers.push(t); });
      if (currentSession && n.session_saved && n.session_saved !== currentSession) report.sessionDiffers++;
      const existing = findEntry(base, n.id);
      if (existing) { mergeEntry(existing, n, stamp); report.merged++; return; }
      if (base.entries.length >= LIMITS.entries) { report.overLimit++; return; }
      base.entries.push(n);
      report.added++;
    });
    report.ok = true;
    return { journal: base, report };
  }

  const IMPORT_ERRORS = Object.freeze({
    EMPTY_FILE: "Tệp trống.",
    FILE_TOO_LARGE: "Tệp quá lớn (giới hạn 1 MB).",
    NOT_JSON: "Tệp không phải JSON hợp lệ.",
    UNSUPPORTED_SCHEMA: "Tệp không phải sổ nghiên cứu hoặc hồ sơ đã xuất từ trang này.",
  });
  function importReportHtml(report) {
    if (!report) return "";
    if (!report.ok) return `<div class="vs-alert vs-alert-warning" role="alert" data-import-error="${h(report.error)}">Không nhập được: ${h(IMPORT_ERRORS[report.error] || "Lỗi không xác định.")} Sổ nghiên cứu hiện tại không thay đổi.</div>`;
    const lines = [`Đã thêm ${report.added} mục, gộp ${report.merged} mục trùng với sổ hiện có.`];
    if (report.duplicatesInFile) lines.push(`${report.duplicatesInFile} mục trùng lặp trong tệp đã được gộp.`);
    if (report.invalid) lines.push(`${report.invalid} mục không hợp lệ đã bị bỏ qua.`);
    if (report.overLimit) lines.push(`${report.overLimit} mục vượt giới hạn ${LIMITS.entries} mục đã bị bỏ qua.`);
    if (report.sanitized) lines.push(`${report.sanitized} mục có ký tự điều khiển, quá dài hoặc trùng nội dung đã được làm sạch; mọi nội dung chỉ hiển thị dạng văn bản thuần.`);
    if (report.staleTickers.length) lines.push(`Mã không còn trong dữ liệu hiện hành: ${report.staleTickers.join(", ")} (ghi chú vẫn được giữ, được đánh dấu cũ).`);
    if (report.sessionDiffers) lines.push(`${report.sessionDiffers} mục được viết ở phiên khác phiên hiện tại.`);
    if (report.ignoredHoldings) lines.push("Tệp có dữ liệu vị thế/danh mục; phần đó đã bị bỏ qua vì sổ nghiên cứu không lưu vị thế nắm giữ.");
    return `<div class="vs-alert vs-alert-info" role="status" data-import-ok="true"><ul class="mb-0">${lines.map((l) => `<li>${h(l)}</li>`).join("")}</ul></div>`;
  }

  // ---------------------------------------------------------------------------------------
  // Export: JSON + printable HTML
  // ---------------------------------------------------------------------------------------
  function exportItem(it, local) {
    const out = { evidence_kind: it.kind, dimension: it.dimension, label: it.label };
    const hideVal = !local && Boolean(it.numeric);
    ["raw", "value", "detail", "period", "source"].forEach((k) => {
      if (k === "value" && hideVal) {
        out.value_status = "PUBLIC_STATUS_ONLY";
        return;
      }
      if (hasValue(it[k])) out[k === "raw" ? "producer_code" : k] = it[k];
    });
    if (it.citation) out.citation = it.citation;
    return out;
  }
  function dossierExportRecord(m, local) {
    const mapItem = (it) => exportItem(it, local);
    return {
      ticker: m.ticker, session: m.session, sector: m.sector.label, entity_class: m.entityClass,
      producer_state: {
        research_action_posture: m.posture.raw, posture_label: m.posture.label, evidence_currency: m.posture.evidenceCurrencyRaw,
        posture_condition_class: m.posture.conditionClass ? m.posture.conditionClass.raw : null,
        entry_state: m.strategy.entryState, entry_action: m.strategy.entryAction, policy_version: m.posture.policyVersion,
        producer_reasons: m.posture.reasons.map(mapItem),
        scenarios: m.strategy.scenarios.map((s) => ({ case: s.case, status: s.status.raw, reason: s.reason ? s.reason.raw : null, probability: s.probability.raw })),
      },
      adverse_conditions: m.adverse.map((a) => ({ label: a.label, producer_code: a.raw || null })),
      evidence_for: m.evidence.support.map(mapItem),
      evidence_against: m.evidence.counter.map(mapItem),
      evidence_neutral: m.evidence.neutral.map(mapItem),
      fundamentals: { period: m.fundamentals.period, freshness: m.fundamentals.freshness, establishes: m.fundamentals.establishes.map(mapItem), unavailable: m.fundamentals.unavailable.map(mapItem), limitations: m.fundamentals.limitations },
      valuation: { relative_research_state: m.valuation.relativeState, establishes: m.valuation.establishes.map(mapItem), unavailable: m.valuation.unavailable.map(mapItem), target_price: "NOT_EMITTED", probability: "NOT_EMITTED" },
      conditions: {
        confirmation: m.conditions.confirmation.map((c) => ({ status: c.statusRaw, boundary: c.boundary ? c.boundary.raw : null, operator: c.operator ? c.operator.raw : null, level: local ? c.level : null, is_future_condition: c.isFuture, fired: c.fired })),
        reference_trigger: m.conditions.reference ? { level: local ? m.conditions.reference.level : null, producer_state: m.conditions.reference.stateRaw, satisfied_per_producer: m.conditions.reference.satisfied, entry_authority: m.conditions.reference.entryAuthority } : null,
        weakening: m.conditions.weakening.map((w) => ({ label: w.label, detail: w.detail })),
        invalidation: m.conditions.invalidation.map((c) => ({ status: c.statusRaw, boundary: c.boundary ? c.boundary.raw : null, operator: c.operator ? c.operator.raw : null, level: local ? c.level : null, semantic: c.semantic, fired: c.fired })),
        fundamental_invalidation: m.conditions.fundamentalInvalidation ? { status: m.conditions.fundamentalInvalidation.statusRaw, dimension: m.conditions.fundamentalInvalidation.dimension, fired: m.conditions.fundamentalInvalidation.fired } : null,
      },
      gaps: m.gaps.map((g) => ({ kind: g.kind, axis: g.axis, label: g.label, detail: g.detail, verification_question: g.question.text })),
      freshness: { per_axis: m.freshness.axes, current_axes: m.freshness.currentAxes, total_axes: m.freshness.axes.length, metrics_available: m.freshness.metricsAvailable, metrics_total: m.freshness.metricsTotal },
      provenance: m.provenance,
    };
  }
  function comparisonExportRecord(cmp, local) {
    if (!cmp) return null;
    const cell = (cl) => {
      const out = { ticker: cl.ticker, value: local ? (cl.value === undefined ? null : cl.value) : null, period: cl.period || null, reason: cl.reason || null };
      // Optional fields must be absent, not undefined: the export model and the
      // downloaded JSON must describe the same cells on either publication surface.
      if (!local && cl.value !== undefined) out.value_status = "PUBLIC_STATUS_ONLY";
      return out;
    };
    const row = (r) => ({ id: r.id, label: r.label, comparable: r.comparable, not_comparable_reasons: r.reasons.map((x) => x.code), cells: r.cells.map(cell) });
    return {
      tickers: cmp.tickers, session: cmp.session, bank_non_bank_mix: cmp.bankMix,
      producer_state: cmp.producerState.map((p) => ({ ticker: p.ticker, research_action_posture: p.postureRaw, entity_class: p.entityClass })),
      comparable_side_by_side: cmp.comparable.map(row), not_comparable: cmp.notComparable.map(row),
      cross_security_statistics: cmp.permittedStatistics.length ? cmp.permittedStatistics : "NONE_PERMITTED_BY_PUBLISHED_CONTRACT",
      same_sector_groups: cmp.sameSectorGroups, ranking: "NOT_PRODUCED",
    };
  }
  function buildDossierExport(input) {
    const i = obj(input);
    const surface = resolvePublicationSurface(i);
    const local = surface === "LOCAL";
    const dossiers = arr(i.dossiers).filter(Boolean);
    const indexDoc = obj(i.indexDoc);
    const notes = arr(i.journalEntries).filter(Boolean);
    return {
      schema_version: EXPORT_SCHEMA,
      export_kind: "USER_RESEARCH_DOSSIER",
      publication_surface: surface,
      data_rights_note: local ? null : PUBLIC_STATUS_ONLY_NOTE,
      exported_at: nowIso(i.now),
      disclaimer: DISCLAIMER,
      not_a_sealed_producer_packet: true,
      not_a_qualified_financial_report: true,
      not_a_recommendation: true,
      session: str(indexDoc.as_of_session) || (dossiers[0] && dossiers[0].session) || null,
      tickers: i.comparison ? i.comparison.tickers : dossiers.map((d) => d.ticker),
      source: {
        index_contract: str(indexDoc.contract_version) || null,
        source_artifact_identity: str(indexDoc.source_artifact_identity) || null,
        primary_action_decision_source: str(obj(indexDoc.decision_authority).primary_action_decision_source) || null,
        rendered_by: "Dashboard investigation workbench (client-side regrouping of published fields)",
      },
      dossiers: dossiers.map((m) => dossierExportRecord(m, local)),
      comparison: comparisonExportRecord(i.comparison, local),
      user_notes: {
        label: "Ghi chú của người dùng — không phải dữ liệu Producer",
        entries: notes.map((e) => JSON.parse(JSON.stringify(e))),
      },
    };
  }

  function printableHtml(doc) {
    const d = obj(doc);
    const surface = resolvePublicationSurface(d);
    const local = surface === "LOCAL";
    const list = (items) => arr(items).length ? `<ul>${arr(items).map((x) => `<li>${h(x.label)}${x.value ? ` — <b>${h(x.value)}</b>` : (x.value_status === "PUBLIC_STATUS_ONLY" ? " — <i>Có dữ liệu nghiên cứu (chỉ hiện trạng thái)</i>" : "")}${x.detail ? ` (${h(x.detail)})` : ""}${x.period ? ` · kỳ ${h(x.period)}` : ""} <small>[${h((EVIDENCE_KINDS[x.evidence_kind] || {}).label || x.evidence_kind || "")}]</small></li>`).join("")}</ul>` : "<p><i>Không có mục nào.</i></p>";
    const dossierSection = (r) => `<section><h2>${h(r.ticker)} <small>${h(r.sector || "")} · phiên ${h(r.session || "")}</small></h2>
      <p><b>Tư thế của Producer:</b> ${h(r.producer_state.posture_label)} <small>(${h(r.producer_state.research_action_posture || "")})</small></p>
      ${r.adverse_conditions.length ? `<div class="adverse"><b>Điều kiện bất lợi:</b><ul>${r.adverse_conditions.map((a) => `<li>${h(a.label)}</li>`).join("")}</ul></div>` : ""}
      <h3>Bằng chứng ủng hộ</h3>${list(r.evidence_for)}
      <h3>Phản biện / bất lợi</h3>${list(r.evidence_against)}
      <h3>Cơ bản đã xác lập</h3>${list(r.fundamentals.establishes)}
      <h3>Cơ bản chưa có</h3>${list(r.fundamentals.unavailable)}
      <h3>Định giá (chỉ dùng nghiên cứu)</h3>${list(r.valuation.establishes)}
      <h3>Điều kiện</h3><ul>${r.conditions.confirmation.map((c) => `<li>Xác nhận: ${h(c.status || "—")}${c.is_future_condition ? " · điều kiện tương lai, chưa xảy ra" : ""}</li>`).join("")}${r.conditions.weakening.map((w) => `<li>Suy yếu: ${h(w.label)}</li>`).join("")}${r.conditions.invalidation.map((c) => `<li>Vô hiệu: ${h(c.status || "—")}</li>`).join("")}</ul>
      <h3>Khoảng trống & câu hỏi kiểm chứng</h3><ol>${r.gaps.map((g) => `<li>${h(g.verification_question)}</li>`).join("")}</ol>
      <h3>Độ mới</h3><p>${h(r.freshness.current_axes)}/${h(r.freshness.total_axes)} trục hiện hành.</p>
      <h3>Nguồn gốc</h3><ul class="mono">${r.provenance.map((p) => `<li>${h(p.label)}: ${h(p.value)}</li>`).join("")}</ul></section>`;
    const cmp = d.comparison;
    const cmpSection = cmp ? `<section><h2>So sánh ${h(cmp.tickers.join(", "))}</h2><p>Không xếp hạng, không chấm điểm. Thống kê liên mã: ${h(Array.isArray(cmp.cross_security_statistics) ? cmp.cross_security_statistics.join(", ") : "không được hợp đồng dữ liệu cho phép")}.</p>
      <h3>Cùng cơ sở (đặt cạnh nhau)</h3><ul>${cmp.comparable_side_by_side.map((r) => `<li>${h(r.label)}: ${r.cells.map((c) => `${h(c.ticker)} ${h(c.value === null ? (c.value_status === "PUBLIC_STATUS_ONLY" ? "có dữ liệu (chỉ hiện trạng thái)" : "—") : formatNumber(c.value, 4))}`).join(" | ")}</li>`).join("") || "<li><i>Không có</i></li>"}</ul>
      <h3>Không so sánh được</h3><ul>${cmp.not_comparable.map((r) => `<li>${h(r.label)}: ${h(r.not_comparable_reasons.map((x) => NC_REASONS[x] || x).join(", "))}</li>`).join("") || "<li><i>Không có</i></li>"}</ul></section>` : "";
    const notes = arr(obj(d.user_notes).entries);
    const notesSection = `<section class="notes"><h2>${h(obj(d.user_notes).label || "Ghi chú của người dùng")}</h2>${notes.length ? notes.map((e) => `<div><h3>${h(e.tickers.join(", "))}</h3>${e.hypothesis ? `<p><b>Giả thuyết:</b> ${h(e.hypothesis)}</p>` : ""}<ul>${e.questions.map((q) => `<li>[${q.status === "reviewed" ? "đã xem xét" : "đang mở"}] ${h(q.text)}</li>`).join("")}</ul>${e.conditions.length ? `<p><b>Điều kiện theo dõi:</b></p><ul>${e.conditions.map((c) => `<li>${h(c.text)}</li>`).join("")}</ul>` : ""}</div>`).join("") : "<p><i>Không có ghi chú.</i></p>"}</section>`;
    return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hồ sơ nghiên cứu ${h((d.tickers || []).join(", "))} · ${h(d.session || "")}</title>
<style>body{font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;background:#fff;max-width:900px;margin:24px auto;padding:0 16px}h1{font-size:20px}h2{font-size:17px;border-bottom:1px solid #ccc;padding-bottom:4px;margin-top:28px}h3{font-size:14px;margin:14px 0 4px}small{color:#555;font-weight:400}.disclaimer{border:2px solid #b45309;background:#fff7ed;padding:10px 12px;border-radius:6px}.adverse{border-left:4px solid #b91c1c;padding-left:10px}.notes{border:1px dashed #a16207;background:#fefce8;padding:8px 14px;border-radius:6px}.mono{font-family:ui-monospace,Consolas,monospace;font-size:11px;word-break:break-all}@media print{body{margin:0}section{break-inside:avoid-page}}</style></head><body>
<h1>Hồ sơ nghiên cứu cá nhân — ${h((d.tickers || []).join(", "))}</h1>
<p class="disclaimer"><b>Chỉ phục vụ nghiên cứu.</b> ${h(d.disclaimer || DISCLAIMER)}</p>
${!local ? `<p class="disclaimer" data-public-status-note="true">${h(d.data_rights_note || PUBLIC_STATUS_ONLY_NOTE)}.</p>` : ""}
<p><small>Phiên dữ liệu ${h(d.session || "—")} · xuất lúc ${h(d.exported_at || "")} · nguồn ${h(obj(d.source).source_artifact_identity || "—")}</small></p>
${arr(d.dossiers).map(dossierSection).join("")}${cmpSection}${notesSection}
</body></html>`;
  }

  // ---------------------------------------------------------------------------------------
  // Public history. The only per-ticker history the public Dashboard publishes is the rotating
  // set of thesis focus cards inside each session companion manifest (about 12 tickers per
  // session, lens states only). Posture history per ticker is not published. HISTORY_SOURCES is
  // the seam for a future per-ticker history artifact.
  // ---------------------------------------------------------------------------------------
  const HISTORY_SOURCES = Object.freeze([{
    id: "thesis_focus_cards",
    label: "Thẻ luận điểm trọng tâm trong tệp phiên công khai",
    urlForSession: (session) => `data/session_${session.replace(/-/g, "_")}_manifest.json`,
    limitation: "Mỗi phiên chỉ công bố khoảng 12 thẻ luận điểm trọng tâm, luân phiên giữa các mã, và chỉ có trạng thái theo góc nhìn dài hạn/ngắn hạn. Lịch sử tư thế hành động từng mã chưa được công bố công khai.",
  }]);

  function candidateSessions(currentSession, count) {
    if (!SESSION_RE.test(str(currentSession))) return [];
    const out = [];
    const d = new Date(`${currentSession}T00:00:00Z`);
    for (let i = 0; out.length < (count || 30) && i < 90; i++) {
      const day = d.getUTCDay();
      if (day !== 0 && day !== 6) out.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() - 1);
    }
    return out;
  }
  function extractFocusCardHistory(manifest, ticker) {
    const m = obj(manifest);
    const session = str(m.dashboard_session);
    const cards = arr(obj(m.thesis_evidence).focus_cards);
    const card = cards.find((c) => obj(c).ticker === ticker);
    if (!session) return null;
    if (!card) return { session, present: false, cohortSize: cards.length };
    const lenses = obj(card.lenses);
    return {
      session, present: true, cohortSize: cards.length,
      lenses: Object.keys(lenses).sort().map((k) => ({ lens: k, label: codeLabel(k).label, state: str(obj(lenses[k]).state), stateLabel: codeLabel(obj(lenses[k]).state, "evidence_state").label })),
      matrixStatus: str(card.matrix_status), limitationCount: arr(card.blocker_families).length,
    };
  }
  function loadPublicHistory(ticker, currentSession, fetchJson, count) {
    const source = HISTORY_SOURCES[0];
    const sessions = candidateSessions(currentSession, count || 30);
    const fetcher = fetchJson || ((url) => fetch(url, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)));
    return Promise.all(sessions.map((s) => Promise.resolve().then(() => fetcher(source.urlForSession(s))).catch(() => null))).then((docs) => {
      const published = docs.map((doc) => (doc ? extractFocusCardHistory(doc, ticker) : null)).filter(Boolean);
      const appearances = published.filter((p) => p.present);
      return { status: published.length ? "ok" : "none", source: source.id, sourceLabel: source.label, limitation: source.limitation, checkedSessions: sessions.length, publishedSessions: published.length, appearances, ticker };
    });
  }
  function historyPlaceholderHtml() {
    return `<p class="cockpit-note">${h(HISTORY_SOURCES[0].limitation)}</p><button type="button" class="btn btn-sm btn-outline-light" data-wb-action="load-history">Tải lịch sử công khai (khoảng 30 phiên)</button>`;
  }
  function historyHtml(result) {
    if (!result) return historyPlaceholderHtml();
    if (result.status === "loading") return '<p class="cockpit-note" role="status">Đang tải các tệp phiên công khai…</p>';
    const r = result;
    const body = r.appearances.length
      ? `<div class="table-responsive"><table class="cockpit-table wb-table"><thead><tr><th>Phiên</th>${r.appearances[0].lenses.map((l) => `<th>${h(l.label)}</th>`).join("")}<th>Mức đầy đủ</th></tr></thead><tbody>${r.appearances.map((a) => `<tr><td>${h(a.session)}</td>${a.lenses.map((l) => `<td>${pillHtml(l.state, "evidence_state", "neutral")}</td>`).join("")}<td>${h(codeLabel(a.matrixStatus).label)}</td></tr>`).join("")}</tbody></table></div>`
      : `<p class="cockpit-note">${h(r.ticker)} không xuất hiện trong thẻ luận điểm trọng tâm của ${r.publishedSessions} phiên công khai gần nhất. Điều này không nói gì về tư thế của mã ở các phiên đó.</p>`;
    return `${kindBadgeHtml("HISTORICAL")} <span class="cockpit-note">${h(r.sourceLabel)} · đã kiểm tra ${r.checkedSessions} ngày giao dịch, có ${r.publishedSessions} tệp phiên công khai.</span>
      ${body}<p class="cockpit-note mb-0">${h(r.limitation)}</p>`;
  }

  // ---------------------------------------------------------------------------------------
  // Journal view rendering
  // ---------------------------------------------------------------------------------------
  function journalListHtml(journal, indexDoc, status) {
    const privacy = `<div class="wb-privacy" role="note"><b>Quyền riêng tư:</b> Sổ nghiên cứu chỉ lưu trong trình duyệt này trên thiết bị này, tách biệt với Trình soạn danh mục. Trang không gửi ghi chú đi đâu, không có tài khoản hay máy chủ. Sổ nghiên cứu không phải danh mục nắm giữ và trang không suy đoán bạn đang nắm giữ mã nào. Xóa dữ liệu trình duyệt sẽ xóa sổ — hãy xuất tệp để giữ bản sao.</div>`;
    const statusHtml = status === "corrupt"
      ? '<div class="vs-alert vs-alert-warning" role="alert">Dữ liệu sổ nghiên cứu trong trình duyệt bị hỏng nên không được dùng. <button type="button" class="btn btn-sm btn-outline-light" data-wb-action="journal-reset">Xóa dữ liệu hỏng</button></div>'
      : (status === "unavailable" ? '<div class="vs-alert vs-alert-warning" role="alert">Trình duyệt đang chặn lưu trữ cục bộ; ghi chú sẽ mất khi tải lại trang. Hãy xuất tệp để giữ bản sao.</div>' : "");
    const entries = arr(obj(journal).entries).slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
    const rows = entries.map((e) => {
      const st = entryStaleness(e, indexDoc);
      const open = e.questions.filter((q) => q.status === "open").length;
      const href = e.kind === "comparison"
        ? `investment-workspace.html?view=compare&tickers=${encodeURIComponent(e.tickers.join(","))}&session=${encodeURIComponent(e.session_saved || "")}`
        : `investment-workspace.html?view=dossier&ticker=${encodeURIComponent(e.tickers[0])}`;
      return `<li class="wb-journal-entry" data-entry-id="${h(e.id)}">
        <div class="wb-journal-main"><a href="${h(href)}" data-wb-open-entry="${h(e.id)}" class="wb-journal-link">${e.kind === "comparison" ? "So sánh " : ""}<b>${h(e.tickers.join(", "))}</b></a>
          <span class="cockpit-note">lưu từ phiên ${h(e.session_saved || "—")} · ${open} câu hỏi đang mở / ${e.questions.length} · ${e.conditions.length} điều kiện</span>
          ${st.missingTickers.length ? `<span class="cockpit-state tone-watch">Mã không còn trong dữ liệu hiện hành: ${h(st.missingTickers.join(", "))}</span>` : ""}
          ${st.sessionDiffers ? '<span class="cockpit-state tone-neutral">Viết ở phiên khác</span>' : ""}
          ${e.hypothesis ? `<div class="wb-journal-hypothesis">${kindBadgeHtml("HUMAN_NOTE")} ${h(e.hypothesis.length > 160 ? `${e.hypothesis.slice(0, 160)}…` : e.hypothesis)}</div>` : ""}</div>
        <button type="button" class="btn btn-sm btn-outline-secondary" data-wb-action="journal-remove" data-entry-id="${h(e.id)}" aria-label="Xóa ${h(e.tickers.join(", "))} khỏi sổ">Xóa</button>
      </li>`;
    }).join("");
    return `${privacy}${statusHtml}
      <div class="wb-actions" role="group" aria-label="Sao lưu sổ nghiên cứu">
        <button type="button" class="btn btn-sm btn-outline-light" data-wb-action="journal-export"${entries.length ? "" : " disabled"}>Xuất sổ nghiên cứu (tệp JSON)</button>
        <label class="btn btn-sm btn-outline-light mb-0" for="wb-journal-import">Nhập sổ nghiên cứu từ tệp</label>
        <input id="wb-journal-import" type="file" accept="application/json,.json" class="vs-visually-hidden" data-wb-import>
      </div>
      <div data-wb-import-report aria-live="polite"></div>
      ${entries.length ? `<ul class="wb-journal-list">${rows}</ul>` : '<p class="cockpit-note">Sổ nghiên cứu đang trống. Mở một hồ sơ điều tra và chọn "Lưu vào sổ nghiên cứu".</p>'}`;
  }

  // ---------------------------------------------------------------------------------------
  // Browser wiring
  // ---------------------------------------------------------------------------------------
  const UI = { ctx: null, bound: false, journal: emptyJournal(), journalStatus: "empty", compare: [], dossier: null, dossierKey: null, dossierHasLocal: false, dossierPending: null, dossierToken: 0, compareToken: 0, comparison: null, comparisonKey: null, comparisonEntries: null, comparePending: null, localIndex: null, history: {}, hypothesisTimer: null, journalDirty: false, dirtyEntries: new Set(), importToken: 0, applyingFoldState: false, spyObserver: null, spyScrollHandler: null, spyResizeHandler: null, foldMedia: null, foldMediaHandler: null };

  function teardownDossierChrome() {
    if (UI.spyObserver && typeof UI.spyObserver.disconnect === "function") {
      try { UI.spyObserver.disconnect(); } catch (err) { /* ignore */ }
    }
    UI.spyObserver = null;
    if (UI.spyScrollHandler && typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      try { window.removeEventListener("scroll", UI.spyScrollHandler); } catch (err) { /* ignore */ }
    }
    UI.spyScrollHandler = null;
    if (UI.spyResizeHandler && typeof window !== "undefined" && typeof window.removeEventListener === "function") {
      try { window.removeEventListener("resize", UI.spyResizeHandler); } catch (err) { /* ignore */ }
    }
    UI.spyResizeHandler = null;
  }
  // On the private build a block of filing cards sits above the dossier. The section menu and the quick
  // read move in front of it, into a box without layout of its own, so they stay first on the page.
  function clearDossierLead() {
    const lead = typeof document !== "undefined" ? document.getElementById("wb-dossier-lead") : null;
    if (lead && typeof lead.replaceChildren === "function") lead.replaceChildren();
  }
  function liftDossierLead(root) {
    clearDossierLead();
    if (!root || typeof root.querySelector !== "function" || !root.parentElement) return;
    const cards = document.getElementById("private-reviewed-one-off");
    if (!cards || cards.parentElement !== root.parentElement) return;
    const moved = [root.querySelector(".wb-secnav"), root.querySelector("#wb-quick-read")].filter(Boolean);
    if (!moved.length) return;
    let lead = document.getElementById("wb-dossier-lead");
    if (!lead) {
      lead = document.createElement("div");
      lead.id = "wb-dossier-lead";
      root.parentElement.insertBefore(lead, cards);
    }
    lead.replaceChildren(...moved);
  }
  function dossierNavScope(root) {
    const lead = typeof document !== "undefined" ? document.getElementById("wb-dossier-lead") : null;
    return lead && lead.childElementCount ? lead : root;
  }
  function setActiveSecnavLink(activeId, root) {
    const scope = dossierNavScope(root || (typeof document !== "undefined" ? document.getElementById("wb-dossier") : null));
    if (!scope || typeof scope.querySelectorAll !== "function") return;
    const links = scope.querySelectorAll("[data-wb-secnav-link]");
    let activeLink = null;
    for (let i = 0; i < links.length; i++) {
      const link = links[i];
      const match = link.getAttribute("data-wb-secnav-link") === activeId;
      if (match) {
        link.setAttribute("aria-current", "location");
        activeLink = link;
      } else {
        link.removeAttribute("aria-current");
      }
    }
    if (activeLink && typeof activeLink.closest === "function") {
      const list = activeLink.closest(".wb-secnav-list");
      if (list && typeof list.scrollWidth === "number" && list.scrollWidth > list.clientWidth + 2) {
        const left = activeLink.offsetLeft;
        const right = left + activeLink.offsetWidth;
        const viewLeft = list.scrollLeft;
        const viewRight = viewLeft + list.clientWidth;
        if (left < viewLeft) list.scrollLeft = Math.max(0, left - 8);
        else if (right > viewRight) list.scrollLeft = right - list.clientWidth + 8;
      }
    }
  }
  function syncDossierScrollOffsets(root) {
    if (typeof document === "undefined" || !document.documentElement || !document.documentElement.style) return;
    try {
      const topbar = document.querySelector(".vs-topbar");
      let topbarOffset = isCompactPhone() ? 60 : 72;
      if (topbar && typeof topbar.getBoundingClientRect === "function") {
        const rect = topbar.getBoundingClientRect();
        const computedTop = typeof window !== "undefined" && typeof window.getComputedStyle === "function"
          ? parseFloat(window.getComputedStyle(topbar).top) || 0
          : 0;
        if (rect.height > 0) topbarOffset = Math.ceil(rect.height + Math.max(0, computedTop) + 8);
      }
      document.documentElement.style.setProperty("--wb-topbar-offset", `${topbarOffset}px`);
      const scope = dossierNavScope(root || document.getElementById("wb-dossier"));
      const secnav = scope && typeof scope.querySelector === "function" ? scope.querySelector(".wb-secnav") : null;
      let secnavH = 44;
      if (secnav && typeof secnav.getBoundingClientRect === "function") {
        const sRect = secnav.getBoundingClientRect();
        if (sRect.height > 0) secnavH = Math.ceil(sRect.height + 8);
      }
      document.documentElement.style.setProperty("--wb-secnav-h", `${secnavH}px`);
    } catch (err) { /* ignore layout measurement failures */ }
  }
  function computeActiveSectionId(targets, threshold) {
    let bestId = "";
    let bestTop = -Infinity;
    for (let i = 0; i < targets.length; i++) {
      const el = targets[i];
      if (!el || typeof el.getBoundingClientRect !== "function") continue;
      const top = el.getBoundingClientRect().top;
      if (top <= threshold && top > bestTop) {
        bestTop = top;
        bestId = el.id;
      }
    }
    if (!bestId && targets.length) bestId = targets[0].id;
    return bestId;
  }
  function setupDossierScrollSpy(root) {
    teardownDossierChrome();
    if (!root || typeof root.querySelectorAll !== "function") return;
    const links = dossierNavScope(root).querySelectorAll("[data-wb-secnav-link]");
    if (!links.length) return;
    syncDossierScrollOffsets(root);
    const targets = [];
    for (let i = 0; i < links.length; i++) {
      const id = links[i].getAttribute("data-wb-secnav-link");
      const el = id && typeof document !== "undefined" ? document.getElementById(id) : null;
      if (el) targets.push(el);
    }
    if (!targets.length) return;
    const getThreshold = () => {
      try {
        const t = parseFloat(document.documentElement.style.getPropertyValue("--wb-topbar-offset")) || 72;
        const n = parseFloat(document.documentElement.style.getPropertyValue("--wb-secnav-h")) || 44;
        return t + n + 16;
      } catch (err) {
        return 132;
      }
    };
    const updateFromPositions = () => {
      const id = computeActiveSectionId(targets, getThreshold());
      if (id) setActiveSecnavLink(id, root);
    };
    if (typeof IntersectionObserver === "function") {
      try {
        const obs = new IntersectionObserver(() => {
          updateFromPositions();
        }, { rootMargin: "-15% 0px -65% 0px", threshold: [0, 0.1, 0.5] });
        targets.forEach((el) => obs.observe(el));
        UI.spyObserver = obs;
      } catch (err) {
        UI.spyObserver = null;
      }
    }
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      let ticking = false;
      const onScroll = () => {
        if (ticking) return;
        ticking = true;
        const run = () => { ticking = false; updateFromPositions(); };
        if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(run);
        else setTimeout(run, 16);
      };
      UI.spyScrollHandler = onScroll;
      window.addEventListener("scroll", onScroll, { passive: true });
      const onResize = () => { syncDossierScrollOffsets(root); updateFromPositions(); };
      UI.spyResizeHandler = onResize;
      window.addEventListener("resize", onResize, { passive: true });
    }
    updateFromPositions();
  }
  function setPeerFoldOpen(el, open) {
    if (!el) return;
    el.setAttribute("data-wb-folded", open ? "false" : "true");
    const btn = typeof el.querySelector === "function" ? el.querySelector("[data-wb-fold-toggle]") : null;
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    const body = typeof el.querySelector === "function" ? el.querySelector(".wb-fold-body") : null;
    if (body) body.hidden = !open;
  }
  function applyDossierFoldState(root) {
    if (!root || typeof root.querySelectorAll !== "function") return;
    const state = loadFoldState();
    const compact = isCompactPhone();
    UI.applyingFoldState = true;
    try {
      const peer = typeof root.querySelector === "function" ? root.querySelector("#wb-dossier-peer") : null;
      if (peer) setPeerFoldOpen(peer, resolveFoldOpen("wb-dossier-peer", true, state, compact));
      const secs = root.querySelectorAll("details.wb-section[id]");
      for (let i = 0; i < secs.length; i++) {
        const sec = secs[i];
        const id = sec.id;
        if (!id) continue;
        if (Object.prototype.hasOwnProperty.call(state, id)) sec.open = Boolean(state[id]);
        else if (compact && FOLDABLE_SECTIONS.has(id)) sec.open = false;
      }
    } finally {
      UI.applyingFoldState = false;
    }
  }

  function wsDoc() { return UI.ctx && UI.ctx.getWorkspace ? UI.ctx.getWorkspace() : null; }
  function persist() {
    const ok = saveJournal(null, UI.journal);
    if (ok) { UI.journalDirty = false; UI.dirtyEntries.clear(); }
    if (!ok && UI.journalStatus !== "corrupt") UI.journalStatus = "unavailable";
    return ok;
  }
  function flushJournal() {
    clearTimeout(UI.hypothesisTimer);
    if (UI.journalDirty) persist();
  }
  function releaseKey(doc) { return JSON.stringify([doc.as_of_session, doc.source_artifact_identity]); }
  function currentView(view, doc) { return wsDoc() === doc && (!UI.ctx.getView || UI.ctx.getView() === view); }
  function invalidateComparison() {
    UI.compareToken++; UI.comparePending = null; UI.comparison = null; UI.comparisonKey = null; UI.comparisonEntries = null;
    const out = document.getElementById("wb-compare-result");
    if (out) out.innerHTML = '<p class="cockpit-note">Danh sách đã đổi. Chọn So sánh để tải đúng các mã hiện tại.</p>';
  }
  function paintDossier(doc, partial, focus) {
    flushJournal();
    const model = UI.dossier, root = document.getElementById("wb-dossier");
    const entry = findEntry(UI.journal, entryIdFor("dossier", [model.ticker]));
    const caseNotice = UI.ctx.localCaseNoticeHtml ? UI.ctx.localCaseNoticeHtml(model.ticker) : "";
    const foldState = loadFoldState();
    const compactPhone = isCompactPhone();
    UI.applyingFoldState = true;
    try {
      root.innerHTML = `${caseNotice}${partial ? '<div class="vs-alert vs-alert-warning" role="status">Tạm chưa tải được dữ liệu chi tiết; hồ sơ chỉ dựng từ phần tóm tắt nên nhiều mục được đánh dấu thiếu. <button type="button" data-wb-action="dossier-retry" class="btn btn-sm btn-outline-light">Thử lại chi tiết</button></div>' : ""}${dossierHtml(model, {
        journalEntry: entry, inCompare: UI.compare.includes(model.ticker), stale: entry ? entryStaleness(entry, doc) : null,
        historyHtml: UI.history[model.ticker] ? historyHtml(UI.history[model.ticker]) : null,
        foldState, compactPhone,
      })}`;
    } finally {
      UI.applyingFoldState = false;
    }
    if (typeof window !== "undefined" && window.VSValuationCoverage && typeof window.VSValuationCoverage.renderTickerPanelInto === "function") {
      const li = currentLocalIndexFor(doc && doc.as_of_session);
      window.VSValuationCoverage.renderTickerPanelInto("ws-ticker-valuation-coverage", model.ticker, UI.dossierCard || null, {
        session: doc && doc.as_of_session,
        localValuationRow: li && li.ok ? (localRowLookup(li.rowsByTicker, model.ticker) || null) : undefined,
      });
    }
    fmtVisibleDatesInEl(root);
    liftDossierLead(root);
    setupDossierScrollSpy(root);
    if (focus) focusHeading("wb-dossier-heading");
  }
  function download(filename, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }
  function printHtml(html) {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    frame.srcdoc = html;
    frame.onload = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (err) { /* print unavailable */ } setTimeout(() => frame.remove(), 1000); };
    document.body.appendChild(frame);
  }
  function setUrl(params) {
    try {
      const url = new URL(window.location.href);
      Object.keys(params).forEach((k) => { if (params[k] === null || params[k] === undefined || params[k] === "") url.searchParams.delete(k); else url.searchParams.set(k, params[k]); });
      window.history.replaceState(window.history.state, "", url.toString());
    } catch (err) { /* history unavailable */ }
  }
  function focusHeading(id) {
    const el = document.getElementById(id);
    if (el && typeof el.focus === "function") el.focus({ preventScroll: false });
  }

  function buildDossierWithLocal(card, doc, ticker, localRes) {
    const validLocal = resolveValidLocalIndex(localRes, doc.as_of_session);
    const localValuation = validLocal
      ? { ok: true, row: localRowLookup(validLocal.rowsByTicker, ticker) }
      : (localRes && typeof localRes === "object" && localRes.ok === false
        ? { ok: false, reason: localRes.reason }
        : undefined);
    return buildDossier(card, {
      ticker,
      session: doc.as_of_session,
      sourceArtifactIdentity: doc.source_artifact_identity,
      decisionSource: obj(doc.decision_authority).primary_action_decision_source,
      indexDoc: doc,
      localValuation,
      localIndex: validLocal || null,
    });
  }

  function renderDossierView(focus, retry) {
    const root = document.getElementById("wb-dossier");
    const doc = wsDoc();
    if (!root || !doc) return;
    const params = new URLSearchParams(window.location.search);
    const requested = (UI.ctx.getSelectedTicker && UI.ctx.getSelectedTicker()) || params.get("ticker") || "";
    const ticker = normTicker(requested);
    const key = releaseKey(doc) + ticker;
    if (!retry && UI.dossier && UI.dossierKey === key) {
      if (isLocalSurface() && !UI.dossierHasLocal && UI.dossierCard) {
        const readyLocal = currentLocalIndexFor(doc.as_of_session);
        if (readyLocal) {
          UI.dossier = buildDossierWithLocal(UI.dossierCard, doc, ticker, readyLocal);
          UI.dossierHasLocal = true;
        } else {
          const token = UI.dossierToken;
          requestLocalIndexFor(doc.as_of_session).then((res) => {
            if (res) UI.localIndex = res;
            if (token !== UI.dossierToken || UI.dossierKey !== key || !currentView("dossier", doc)
                || (UI.ctx.getSelectedTicker && normTicker(UI.ctx.getSelectedTicker()) !== ticker)
                || !UI.dossier || UI.dossier.ticker !== ticker || !UI.dossierCard) return;
            const valid = resolveValidLocalIndex(res, doc.as_of_session);
            if (!valid) return;
            UI.dossier = buildDossierWithLocal(UI.dossierCard, doc, ticker, valid);
            UI.dossierHasLocal = true;
            paintDossier(doc, false, false);
          });
        }
      }
      paintDossier(doc, false, focus);
      return;
    }
    if (UI.dossierPending && UI.dossierPending.key === key) { UI.dossierPending.focus ||= focus; return; }
    flushJournal();
    const token = ++UI.dossierToken;
    UI.dossier = null; UI.dossierCard = null; UI.dossierKey = null; UI.dossierHasLocal = false; UI.dossierPending = null;
    clearDossierLead();
    const vcHost = document.getElementById("ws-ticker-valuation-coverage");
    if (!ticker) {
      root.innerHTML = '<p class="cockpit-note">Chọn một mã ở ô "Mã" phía trên, hoặc mở "Xem luận điểm" từ danh sách, để lập hồ sơ điều tra.</p>';
      if (vcHost) vcHost.innerHTML = '<p class="cockpit-note">Chọn một mã để xem bảng định giá chi tiết theo từng phương pháp.</p>';
      return;
    }
    if (!doc.cards[ticker]) {
      root.innerHTML = `<div class="cockpit-note" data-dossier-unavailable="true">Không tìm thấy mã "${h(requested)}" trong dữ liệu phiên ${h(doc.as_of_session)}. Không chọn mã thay thế.</div>`;
      if (vcHost) vcHost.innerHTML = "";
      return;
    }
    const pending = { key, focus };
    UI.dossierPending = pending;
    root.innerHTML = `<p class="cockpit-note" role="status">Đang tải hồ sơ ${h(ticker)}…</p>`;
    const readModel = UI.ctx.readModel;
    const detailPromise = readModel ? readModel.getTickerDetail(ticker, doc) : Promise.resolve({ status: "unavailable" });
    // LOCAL pages only: reuse the workspace's shared private index loader; PUBLIC never requests it.
    const localPromise = isLocalSurface()
      ? requestLocalIndexFor(doc.as_of_session).then((res) => { if (res) UI.localIndex = res; return res; })
      : null;
    detailPromise.then((result) => {
      if (token !== UI.dossierToken || !currentView("dossier", doc)
          || (UI.ctx.getSelectedTicker && normTicker(UI.ctx.getSelectedTicker()) !== ticker)) return;
      UI.dossierPending = null;
      let card = result && result.status === "ok" ? result.card : null;
      let partial = false;
      if (!card) { card = doc.cards[ticker]; partial = true; }
      const readyLocal = isLocalSurface() ? currentLocalIndexFor(doc.as_of_session) : null;
      const model = buildDossierWithLocal(card, doc, ticker, readyLocal);
      UI.dossier = model;
      UI.dossierCard = card;
      UI.dossierKey = partial ? null : key;
      UI.dossierHasLocal = Boolean(readyLocal);
      paintDossier(doc, partial, pending.focus);
      if (localPromise && !readyLocal) {
        localPromise.then((res) => {
          if (token !== UI.dossierToken || !currentView("dossier", doc)
              || (UI.ctx.getSelectedTicker && normTicker(UI.ctx.getSelectedTicker()) !== ticker)
              || !UI.dossier || UI.dossier.ticker !== ticker) return;
          const valid = resolveValidLocalIndex(res, doc.as_of_session);
          if (!valid) return;
          UI.dossier = buildDossierWithLocal(card, doc, ticker, valid);
          UI.dossierHasLocal = true;
          paintDossier(doc, partial, false);
        });
      }
    });
  }

  function renderCompareTray() {
    const tray = document.getElementById("wb-compare-tray");
    if (!tray) return;
    tray.innerHTML = UI.compare.length
      ? UI.compare.map((t) => `<span class="cockpit-chip wb-tray-chip">${h(t)} <button type="button" class="wb-chip-remove" data-wb-action="tray-remove" data-ticker="${h(t)}" aria-label="Bỏ ${h(t)} khỏi danh sách so sánh">×</button></span>`).join("")
      : '<span class="cockpit-note">Chưa chọn mã nào.</span>';
    const count = document.getElementById("wb-compare-count");
    if (count) count.textContent = `${UI.compare.length}/${MAX_COMPARE}`;
  }

  function appendComparisonResearch(out, key, doc, tickers) {
    const research = window.VSQ3Research;
    const wanted = [
      ["PAN", "data-comparison-pan-research", "PAN · Ghi chú định giá nghiên cứu"],
      ["POW", "data-comparison-pow-research", "POW · Dòng tiền và số so sánh"],
      ["EVF", "data-comparison-evf-research", "EVF · Công ty tài chính, 9 tháng đã soát xét"],
      ["SSI", "data-comparison-ssi-research", "SSI · Công ty chứng khoán, hợp nhất chưa soát xét"],
    ].filter(([ticker]) => tickers.includes(ticker));
    if (!research || !wanted.length) return;
    const token = UI.compareToken;
    research.load().then((q3Successor) => {
      if (UI.compareToken !== token || UI.comparisonKey !== key || !currentView("compare", doc)) return;
      for (const [ticker, attr, title] of wanted) {
        if (out.querySelector(`[${attr}]`)) continue;
        const record = research.q3SuccessorFor({ q3Successor }, ticker);
        const html = record && (Array.isArray(record.observations) || Array.isArray(record.shadow_rows))
          ? research.q3SuccessorHtml(record) : "";
        if (html) out.insertAdjacentHTML("beforeend", `<section ${attr}><h4>${title}</h4>${html}</section>`);
      }
    });
  }

  function currentLocalIndexFor(session) {
    const fromCtx = UI.ctx && typeof UI.ctx.getLocalIndex === "function" ? UI.ctx.getLocalIndex() : null;
    return resolveValidLocalIndex(fromCtx || UI.localIndex, session);
  }
  function requestLocalIndexFor(session) {
    if (!isLocalSurface()) return Promise.resolve(null);
    if (UI.ctx && typeof UI.ctx.loadLocalIndex === "function") {
      return Promise.resolve().then(() => UI.ctx.loadLocalIndex()).catch(() => null);
    }
    const vc = getValuationCoverage();
    if (vc && typeof vc.loadLocalIndex === "function") {
      return vc.loadLocalIndex(session).catch(() => null);
    }
    return Promise.resolve(null);
  }
  function paintComparison(out, key, doc, tickers, focus) {
    const saved = Boolean(findEntry(UI.journal, entryIdFor("comparison", tickers)));
    out.innerHTML = comparisonHtml(UI.comparison, { saved }) + (UI.comparison.detailMissing.length
      ? '<button type="button" class="btn btn-sm btn-outline-light" data-wb-action="compare-run">Thử lại chi tiết còn thiếu</button>' : "");
    appendComparisonResearch(out, key, doc, tickers);
    if (focus) focusHeading("wb-compare-heading");
  }

  function runComparison(tickers, requestedSession, focus) {
    const out = document.getElementById("wb-compare-result");
    const doc = wsDoc();
    if (!out || !doc) return;
    const validation = validateComparisonRequest(tickers, doc, requestedSession);
    if (!validation.ok) {
      UI.compareToken++; UI.comparePending = null;
      UI.comparison = null; UI.comparisonKey = null; UI.comparisonEntries = null;
      out.innerHTML = refusalHtml(validation);
      const alertEl = out.querySelector("[role=alert]");
      if (focus && alertEl) { alertEl.setAttribute("tabindex", "-1"); alertEl.focus(); }
      return;
    }
    UI.compare = validation.tickers.slice();
    renderCompareTray();
    setUrl({ view: "compare", tickers: validation.tickers.join(","), session: validation.session, ticker: null });
    const key = releaseKey(doc) + validation.tickers.join(",");
    if (UI.comparison && UI.comparisonKey === key && !UI.comparison.detailMissing.length) {
      const token = UI.compareToken;
      if (isLocalSurface() && !(UI.comparison.localValuation && UI.comparison.localValuation.ok)) {
        const readyLocal = currentLocalIndexFor(validation.session);
        if (readyLocal && UI.comparisonEntries) {
          UI.comparison = buildComparison(UI.comparisonEntries, { session: validation.session, indexDoc: doc, localIndex: readyLocal });
        } else {
          requestLocalIndexFor(validation.session).then((res) => {
            if (res) UI.localIndex = res;
            if (token !== UI.compareToken || UI.comparisonKey !== key || !currentView("compare", doc) || !UI.comparison || !UI.comparisonEntries) return;
            const valid = resolveValidLocalIndex(res, validation.session);
            if (!valid) return;
            UI.comparison = buildComparison(UI.comparisonEntries, { session: validation.session, indexDoc: doc, localIndex: valid });
            paintComparison(out, key, doc, validation.tickers, false);
          });
        }
      }
      paintComparison(out, key, doc, validation.tickers, focus);
      return;
    }
    if (UI.comparePending === key) return;
    const token = ++UI.compareToken;
    UI.comparePending = key; UI.comparison = null; UI.comparisonKey = null; UI.comparisonEntries = null;
    out.innerHTML = `<p class="cockpit-note" role="status">Đang tải dữ liệu chi tiết cho ${h(validation.tickers.join(", "))}…</p>`;
    const readModel = UI.ctx.readModel;
    const localPromise = isLocalSurface()
      ? requestLocalIndexFor(validation.session).then((res) => { if (res) UI.localIndex = res; return res; })
      : null;
    Promise.all(validation.tickers.map((t) => (readModel ? readModel.getTickerDetail(t, doc) : Promise.resolve({ status: "unavailable" })).then((r) => ({ ticker: t, thin: doc.cards[t], detail: r && r.status === "ok" ? r.card : null }))))
      .then((entries) => {
        if (token !== UI.compareToken || !currentView("compare", doc)) return;
        UI.comparePending = null;
        const detailSessions = new Set(entries.filter((e) => e.detail).map((e) => str(e.detail.as_of_session)));
        if (detailSessions.size > 1 || (detailSessions.size === 1 && !detailSessions.has(validation.session))) {
          UI.comparison = null; UI.comparisonEntries = null;
          out.innerHTML = refusalHtml({ errors: [{ code: "MIXED_SESSION_DETAIL", label: COMPARE_REFUSALS.MIXED_SESSION_DETAIL }] });
          return;
        }
        const readyLocal = currentLocalIndexFor(validation.session);
        UI.comparisonEntries = entries;
        UI.comparison = buildComparison(entries, { session: validation.session, indexDoc: doc, localIndex: readyLocal });
        UI.comparisonKey = key;
        paintComparison(out, key, doc, validation.tickers, focus);
        if (localPromise && !(UI.comparison.localValuation && UI.comparison.localValuation.ok)) {
          localPromise.then((res) => {
            if (token !== UI.compareToken || UI.comparisonKey !== key || !currentView("compare", doc) || !UI.comparison) return;
            const valid = resolveValidLocalIndex(res, validation.session);
            if (!valid) return;
            UI.comparison = buildComparison(entries, { session: validation.session, indexDoc: doc, localIndex: valid });
            paintComparison(out, key, doc, validation.tickers, false);
          });
        }
      });
  }

  function renderCompareView(focus) {
    const doc = wsDoc();
    if (!doc) return;
    const list = document.getElementById("wb-ticker-options");
    if (list && !list.childElementCount) list.innerHTML = Object.keys(doc.cards).sort().map((t) => `<option value="${h(t)}"></option>`).join("");
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("tickers");
    if (fromUrl !== null) {
      runComparison(fromUrl, params.get("session") || "", focus);
    } else {
      renderCompareTray();
      const out = document.getElementById("wb-compare-result");
      if (out && !UI.comparison) out.innerHTML = '<p class="cockpit-note">Thêm 2–5 mã rồi chọn "So sánh". Liên kết của trang sẽ giữ nguyên danh sách và phiên dữ liệu để bạn quay lại.</p>';
    }
  }

  function renderJournalView(focus) {
    const root = document.getElementById("wb-journal");
    if (!root) return;
    root.innerHTML = journalListHtml(UI.journal, wsDoc(), UI.journalStatus);
    if (focus) focusHeading("wb-journal-heading");
  }

  function renderView(view, opts) {
    flushJournal();
    if (view !== "dossier") { teardownDossierChrome(); UI.dossierToken++; UI.dossierPending = null; UI.dossier = null; UI.dossierKey = null; UI.dossierHasLocal = false; }
    if (view !== "compare") { UI.compareToken++; UI.comparePending = null; }
    const focus = Boolean(opts && opts.focus);
    if (view === "dossier") renderDossierView(focus);
    else if (view === "compare") renderCompareView(focus);
    else if (view === "journal") renderJournalView(focus);
  }

  function currentDossierEntry(create) {
    if (!UI.dossier) return null;
    const id = entryIdFor("dossier", [UI.dossier.ticker]);
    let entry = findEntry(UI.journal, id);
    if (!entry && create) {
      const res = upsertEntry(UI.journal, "dossier", [UI.dossier.ticker], UI.dossier.session);
      entry = res.entry;
    }
    return entry;
  }

  function exportFor(kind) {
    flushJournal();
    const doc = wsDoc();
    if (kind === "dossier" && UI.dossier) {
      const entry = currentDossierEntry(false);
      return buildDossierExport({ dossiers: [UI.dossier], indexDoc: doc, journalEntries: entry ? [entry] : [] });
    }
    if (kind === "compare" && UI.comparison) {
      const entry = findEntry(UI.journal, entryIdFor("comparison", UI.comparison.tickers));
      return buildDossierExport({ dossiers: [], comparison: UI.comparison, indexDoc: doc, journalEntries: entry ? [entry] : [] });
    }
    return null;
  }

  function handleAction(action, el) {
    flushJournal();
    const doc = wsDoc();
    switch (action) {
      case "dossier-retry": { renderDossierView(true, true); return; }
      case "save": { if (!UI.dossier) return; upsertEntry(UI.journal, "dossier", [UI.dossier.ticker], UI.dossier.session); persist(); renderDossierView(false); setTimeout(() => focusHeading("wb-hypothesis"), 0); return; }
      case "unsave": { if (!UI.dossier) return; const entry = currentDossierEntry(false); if (entry && (entry.hypothesis || entry.questions.length || entry.conditions.length) && !window.confirm(`Xóa hồ sơ ${UI.dossier.ticker} và mọi ghi chú khỏi sổ nghiên cứu?`)) return; removeEntry(UI.journal, entryIdFor("dossier", [UI.dossier.ticker])); persist(); renderDossierView(false); return; }
      case "compare-add": case "compare-remove": {
        if (!UI.dossier) return;
        const t = UI.dossier.ticker;
        if (action === "compare-add" && !UI.compare.includes(t)) { if (UI.compare.length >= MAX_COMPARE) { window.alert(COMPARE_REFUSALS.TOO_MANY); return; } UI.compare.push(t); }
        if (action === "compare-remove") UI.compare = UI.compare.filter((x) => x !== t);
        invalidateComparison(); renderCompareTray(); renderDossierView(false); return;
      }
      case "export-json": case "compare-export-json": {
        const out = exportFor(action === "export-json" ? "dossier" : "compare"); if (!out) return;
        download(`ho-so-nghien-cuu-${out.tickers.join("-")}-${out.session || "phien"}.json`, JSON.stringify(out, null, 2), "application/json"); return;
      }
      case "export-html": case "compare-export-html": {
        const out = exportFor(action === "export-html" ? "dossier" : "compare"); if (!out) return;
        download(`ho-so-nghien-cuu-${out.tickers.join("-")}-${out.session || "phien"}.html`, printableHtml(out), "text/html"); return;
      }
      case "print": { const out = exportFor("dossier"); if (out) printHtml(printableHtml(out)); return; }
      case "open-drawer": { if (UI.dossier && UI.ctx.openDrawer) UI.ctx.openDrawer(UI.dossier.ticker); return; }
      case "track-question": {
        const entry = currentDossierEntry(true); if (!entry || !UI.dossier) return;
        const gap = UI.dossier.gaps.find((g) => g.key === el.dataset.gapKey); if (!gap) return;
        addQuestion(entry, gap.question.text, "producer_gap", gap.key); persist(); renderDossierView(false); return;
      }
      case "toggle-question": { const entry = currentDossierEntry(false); if (!entry) return; const q = entry.questions.find((x) => x.id === el.dataset.questionId); if (!q) return; setQuestionStatus(entry, q.id, q.status === "open" ? "reviewed" : "open"); persist(); renderDossierView(false); setTimeout(() => { const b = document.querySelector(`[data-wb-action="toggle-question"][data-question-id="${q.id}"]`); if (b) b.focus(); }, 0); return; }
      case "remove-question": { const entry = currentDossierEntry(false); if (!entry) return; removeQuestion(entry, el.dataset.questionId); persist(); renderDossierView(false); return; }
      case "remove-condition": { const entry = currentDossierEntry(false); if (!entry) return; removeCondition(entry, el.dataset.conditionId); persist(); renderDossierView(false); return; }
      case "load-history": {
        if (!UI.dossier || !doc) return;
        const t = UI.dossier.ticker;
        UI.history[t] = { status: "loading" };
        const sec = document.querySelector("#wb-sec-history .wb-section-body"); if (sec) sec.innerHTML = historyHtml(UI.history[t]);
        loadPublicHistory(t, doc.as_of_session).then((r) => { if (wsDoc() !== doc) return; UI.history[t] = r; const s = document.querySelector("#wb-sec-history .wb-section-body"); if (s && currentView("dossier", doc) && UI.dossier && UI.dossier.ticker === t) s.innerHTML = historyHtml(r); });
        return;
      }
      case "tray-remove": { UI.compare = UI.compare.filter((x) => x !== el.dataset.ticker); invalidateComparison(); renderCompareTray(); return; }
      case "compare-run": { runComparison(UI.compare, "", true); return; }
      case "compare-clear": { UI.compareToken++; UI.comparePending = null; UI.compare = []; UI.comparison = null; UI.comparisonKey = null; UI.comparisonEntries = null; renderCompareTray(); setUrl({ tickers: null, session: null }); const out = document.getElementById("wb-compare-result"); if (out) out.innerHTML = ""; return; }
      case "compare-save": { if (!UI.comparison) return; upsertEntry(UI.journal, "comparison", UI.comparison.tickers, UI.comparison.session); persist(); document.getElementById("wb-compare-result").innerHTML = comparisonHtml(UI.comparison, { saved: true }); return; }
      case "compare-unsave": { if (!UI.comparison) return; removeEntry(UI.journal, entryIdFor("comparison", UI.comparison.tickers)); persist(); document.getElementById("wb-compare-result").innerHTML = comparisonHtml(UI.comparison, { saved: false }); return; }
      case "journal-export": { download(`so-nghien-cuu-${(doc && doc.as_of_session) || "phien"}.json`, JSON.stringify(exportJournal(UI.journal), null, 2), "application/json"); return; }
      case "journal-remove": {
        const id = el.dataset.entryId; const entry = findEntry(UI.journal, id); if (!entry) return;
        if (!window.confirm(`Xóa ${entry.tickers.join(", ")} và mọi ghi chú khỏi sổ nghiên cứu?`)) return;
        UI.importToken++; removeEntry(UI.journal, id); persist(); renderJournalView(false); focusHeading("wb-journal-heading"); return;
      }
      case "journal-reset": { if (!window.confirm("Xóa dữ liệu sổ nghiên cứu bị hỏng trong trình duyệt này?")) return; UI.importToken++; clearJournal(); UI.journal = emptyJournal(); UI.journalStatus = "empty"; renderJournalView(true); return; }
      default:
    }
  }

  function addTickerToTray(raw) {
    const doc = wsDoc();
    const t = normTicker(raw);
    const msg = document.getElementById("wb-compare-msg");
    const say = (text) => { if (msg) msg.textContent = text; };
    if (!t) { say("Mã không hợp lệ."); return false; }
    if (!doc || !doc.cards[t]) { say(`Không có mã ${t} trong dữ liệu phiên hiện tại.`); return false; }
    if (UI.compare.includes(t)) { say(`${t} đã có trong danh sách.`); return false; }
    if (UI.compare.length >= MAX_COMPARE) { say(COMPARE_REFUSALS.TOO_MANY); return false; }
    UI.compare.push(t);
    invalidateComparison();
    say(`Đã thêm ${t}.`);
    renderCompareTray();
    return true;
  }

  function bind() {
    if (UI.bound) return;
    UI.bound = true;
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-wb-action]");
      if (btn && btn.closest(".wb-root")) { e.preventDefault(); handleAction(btn.dataset.wbAction, btn); return; }
      const foldBtn = e.target.closest("[data-wb-fold-toggle]");
      if (foldBtn) {
        e.preventDefault();
        const targetId = foldBtn.getAttribute("data-wb-fold-toggle");
        const box = targetId ? document.getElementById(targetId) : null;
        if (box) {
          const nextOpen = foldBtn.getAttribute("aria-expanded") !== "true";
          setPeerFoldOpen(box, nextOpen);
          saveFoldState(targetId, nextOpen);
          syncDossierScrollOffsets();
        }
        return;
      }
      const openSection = e.target.closest("[data-wb-open-section]");
      if (openSection) {
        const targetId = openSection.getAttribute("data-wb-open-section");
        const sec = targetId ? document.getElementById(targetId) : null;
        if (sec) {
          e.preventDefault();
          if (sec.tagName === "DETAILS") {
            sec.open = true;
            saveFoldState(targetId, true);
          } else if (sec.getAttribute("data-wb-foldable") === "peer") {
            setPeerFoldOpen(sec, true);
            saveFoldState(targetId, true);
          }
          if (typeof sec.scrollIntoView === "function") sec.scrollIntoView({ block: "start", behavior: "auto" });
          if (openSection.hasAttribute("data-wb-secnav-link")) setActiveSecnavLink(targetId);
          if (sec.tagName === "DETAILS") {
            const s = sec.querySelector("summary");
            if (s && typeof s.focus === "function") s.focus({ preventScroll: true });
          } else if (sec.getAttribute("data-wb-foldable") === "peer") {
            const fb = sec.querySelector("[data-wb-fold-toggle]");
            if (fb && typeof fb.focus === "function") fb.focus({ preventScroll: true });
          } else if (typeof sec.querySelector === "function") {
            const heading = sec.querySelector("h2, h3");
            if (heading && typeof heading.focus === "function") {
              if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
              heading.focus({ preventScroll: true });
            }
          }
        }
        return;
      }
      const openDossier = e.target.closest("[data-wb-open-dossier]");
      if (openDossier && UI.ctx) { e.preventDefault(); UI.ctx.openDossier(openDossier.dataset.wbOpenDossier); return; }
      const openCompare = e.target.closest("[data-wb-open-compare]");
      if (openCompare && UI.ctx && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && (e.button === undefined || e.button === 0)) {
        const tickers = parseTickerList(openCompare.dataset.wbOpenCompare || "");
        if (tickers.length >= MIN_COMPARE) {
          e.preventDefault();
          UI.compare = tickers.slice(0, MAX_COMPARE);
          UI.ctx.setView("compare");
          runComparison(tickers, openCompare.dataset.wbCompareSession || "", true);
          return;
        }
      }
      const openEntry = e.target.closest("[data-wb-open-entry]");
      if (openEntry && UI.ctx) {
        e.preventDefault();
        const entry = findEntry(UI.journal, openEntry.dataset.wbOpenEntry);
        if (!entry) return;
        if (entry.kind === "comparison") { UI.compare = entry.tickers.slice(); UI.ctx.setView("compare"); runComparison(entry.tickers, "", true); }
        else UI.ctx.openDossier(entry.tickers[0]);
      }
    });
    document.addEventListener("submit", (e) => {
      const form = e.target.closest("[data-wb-form]");
      if (!form) return;
      e.preventDefault();
      const input = form.querySelector("input");
      const value = input ? input.value : "";
      if (form.dataset.wbForm === "compare-add") { if (addTickerToTray(value) && input) input.value = ""; return; }
      const entry = currentDossierEntry(false);
      if (!entry || !value.trim()) return;
      const added = form.dataset.wbForm === "question" ? addQuestion(entry, value, "user", null) : addCondition(entry, value);
      if (!added) return;
      persist();
      renderDossierView(false);
      setTimeout(() => { const next = document.getElementById(form.dataset.wbForm === "question" ? "wb-new-question" : "wb-new-condition"); if (next) next.focus(); }, 0);
    });
    document.addEventListener("input", (e) => {
      const field = e.target.closest("[data-wb-field='hypothesis']");
      if (!field) return;
      const entry = currentDossierEntry(false);
      if (!entry) return;
      // Draft state changes synchronously; only the storage write is debounced.
      // Re-render/export/import can no longer read the previous hypothesis.
      setHypothesis(entry, field.value);
      UI.journalDirty = true;
      UI.dirtyEntries.add(entry.id);
      clearTimeout(UI.hypothesisTimer);
      const status = document.querySelector("[data-wb-save-status]");
      if (status) status.textContent = "Đang lưu…";
      UI.hypothesisTimer = setTimeout(() => { const ok = persist(); if (status && status.isConnected) status.textContent = ok ? "Đã lưu trong trình duyệt này." : "Không lưu được vào trình duyệt; hãy xuất tệp để giữ ghi chú."; }, 400);
    });
    document.addEventListener("change", (e) => {
      const input = e.target.closest("[data-wb-import]");
      if (!input || !input.files || !input.files[0]) return;
      flushJournal();
      const importToken = ++UI.importToken;
      const file = input.files[0];
      const reportEl = () => document.querySelector("[data-wb-import-report]");
      if (file.size > LIMITS.importBytes) { const r = reportEl(); if (r) r.innerHTML = importReportHtml({ ok: false, error: "FILE_TOO_LARGE" }); input.value = ""; return; }
      const reader = new FileReader();
      reader.onload = () => {
        if (importToken !== UI.importToken) return;
        flushJournal();
        const { journal, report } = importJournal(UI.journal, String(reader.result || ""), { indexDoc: wsDoc() });
        if (report.ok) { UI.journal = journal; if (UI.journalStatus !== "unavailable") UI.journalStatus = "ok"; persist(); }
        if (UI.ctx.getView() === "journal") renderJournalView(false);
        const r = reportEl(); if (r) r.innerHTML = importReportHtml(report);
      };
      reader.onerror = () => { if (importToken !== UI.importToken) return; const r = reportEl(); if (r) r.innerHTML = importReportHtml({ ok: false, error: "NOT_JSON" }); };
      reader.readAsText(file);
      input.value = "";
    });
    window.addEventListener("storage", (e) => {
      if (e.key !== JOURNAL_STORAGE_KEY) return;
      const loaded = loadJournal();
      if (loaded.status === "corrupt" || loaded.status === "unavailable") { UI.journalStatus = loaded.status; return; }
      const drafts = { entries: UI.journal.entries.filter(entry => UI.dirtyEntries.has(entry.id)) };
      UI.journal = UI.journalDirty ? importJournal(loaded.journal, JSON.stringify(exportJournal(drafts))).journal : loaded.journal;
      UI.journalStatus = loaded.status;
      flushJournal();
      const view = UI.ctx && UI.ctx.getView ? UI.ctx.getView() : "";
      if (view === "journal") renderJournalView(false);
      if (view === "dossier" && UI.dossier) paintDossier(wsDoc(), UI.dossierKey === null, false);
    });
    document.addEventListener("toggle", (e) => {
      if (UI.applyingFoldState) return;
      const t = e.target;
      if (!t || t.tagName !== "DETAILS" || !t.classList || !t.classList.contains("wb-section") || !t.id) return;
      saveFoldState(t.id, Boolean(t.open));
    }, true);
    if (typeof window !== "undefined" && typeof window.matchMedia === "function" && !UI.foldMedia) {
      try {
        const mq = window.matchMedia("(max-width: 480px)");
        const onMq = () => {
          const root = document.getElementById("wb-dossier");
          if (root && UI.dossier) { applyDossierFoldState(root); syncDossierScrollOffsets(root); }
        };
        if (typeof mq.addEventListener === "function") mq.addEventListener("change", onMq);
        else if (typeof mq.addListener === "function") mq.addListener(onMq);
        UI.foldMedia = mq;
        UI.foldMediaHandler = onMq;
      } catch (err) { /* ignore matchMedia errors */ }
    }
    window.addEventListener("pagehide", flushJournal);
  }

  function attach(ctx) {
    flushJournal(); UI.dossierToken++; UI.compareToken++; UI.importToken++;
    UI.dossier = null; UI.dossierKey = null; UI.dossierHasLocal = false; UI.dossierPending = null; UI.comparison = null; UI.comparisonKey = null; UI.comparisonEntries = null; UI.comparePending = null; UI.localIndex = null;
    UI.ctx = ctx;
    UI.history = {};
    const loaded = loadJournal();
    UI.journal = loaded.journal;
    UI.journalStatus = loaded.status;
    if (typeof document !== "undefined") bind();
  }

  return {
    JOURNAL_STORAGE_KEY, JOURNAL_SCHEMA, EXPORT_SCHEMA, MIN_COMPARE, MAX_COMPARE, LIMITS, DISCLAIMER, EVIDENCE_KINDS, HISTORY_SOURCES, WB_LABELS,
    PUBLIC_STATUS_ONLY_NOTE, resolvePublicationSurface,
    codeLabel, codePolarity, reasonDimension, featureLabel, axisLabel, sanitizeText, stableHash, normTicker,
    buildDossier, dossierHtml, buildLocalPeerComparison, localPeerComparisonHtml, verificationQuestion,
    buildQuickRead, quickReadHtml, dossierSections, sectionNavHtml,
    FOLD_STORAGE_KEY, isCompactPhone, loadFoldState, saveFoldState, resolveFoldOpen,
    LOCAL_PEER_MIN_PEERS, peerIndustryFor, usableForPeers, computeMedian, peerEntityClassOf, isOrdinaryEntityClass,
    validateComparisonRequest, buildComparison, comparisonHtml, refusalHtml, permittedCrossSecurityStatistics,
    emptyJournal, normalizeEntry, normalizeJournal, loadJournal, saveJournal, clearJournal, findEntry, upsertEntry, removeEntry,
    setHypothesis, addQuestion, setQuestionStatus, removeQuestion, addCondition, removeCondition, entryStaleness, entryIdFor,
    exportJournal, importJournal, importReportHtml, journalListHtml,
    buildDossierExport, printableHtml,
    candidateSessions, extractFocusCardHistory, loadPublicHistory, historyHtml,
    attach, renderView,
  };
});
