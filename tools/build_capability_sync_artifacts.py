"""Deterministic public publication adapter for Stock Lookup capability synchronization.

Reads sealed, public-safe Stock Lookup Engine artifacts for an exact completed session
(from STOCK_LOOKUP_RETAINED_EVIDENCE_ROOT and STOCK_LOOKUP_RUNTIME_ROOT or explicit CLI args)
and emits two compact, session-coherent public read models for the static Dashboard:

1. data/capability_sync_summary.json  (dashboard_capability_sync_summary/v1)
   - Reusable Vietnamese indicator metadata catalog (indicator_catalog)
   - Market breadth, technical breadth (MA20/50/100/200, RSI, MACD, BOS/CHoCH, setups)
   - 21-sector leadership & rotation table (current_market_sector_leadership_context)
   - Macro regime axes (macro_market_regime_context from current_decision_cockpit)
   - Polymorphic strategy classification summary (7 strategies across 1,683 tickers)
   - Focus decision cards summary (decision_card_v1)
   - Truthful capability coverage & authority matrix (active, proxy, non-voting, stale, blocked)

2. data/technical_structure_index.json (dashboard_technical_structure_index/v1)
   - Compact per-ticker technical, market-structure (BOS/CHoCH/swings), breakout V3,
     confirmation/invalidation boundaries, active setup tags, strategy classifications,
     and sector/market relative momentum for fast browser filtering and dossier enrichment.

Analytical integrity & public safety:
- Never fabricates values, scores, probabilities, forecasts, or target prices.
- Never substitutes missing values with zero.
- Preserves exact / research-proxy / non-voting / stale / blocked semantics.
- Rejects forbidden private or execution-grade keys recursively before writing.
- Never embeds local filesystem paths or private portfolio holdings.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SUMMARY_CONTRACT = "dashboard_capability_sync_summary/v1"
INDEX_CONTRACT = "dashboard_technical_structure_index/v1"
SCHEMA_VERSION = "1.0.0"

FORBIDDEN_KEYS = frozenset({
    "target_price",
    "probability",
    "expected_return",
    "position_size",
    "sizing",
    "recommendation",
    "private_portfolio",
    "account_id",
    "api_key",
    "password",
    "secret",
    "broker_token",
})

LOCAL_PATH_RE = re.compile(r"(?:[A-Za-z]:\\|\\\\|/Users/|/home/)")

AUTHORITY_BOUNDARY = {
    "is_actionable": False,
    "non_voting_research_only": True,
    "no_universal_score_or_rank": True,
    "no_target_price_or_probability": True,
    "no_position_sizing_or_execution": True,
    "missing_values_never_zero": True,
}

# Reusable Vietnamese indicator catalog so frontend views and future metrics stay metadata-driven.
INDICATOR_CATALOG: list[dict[str, str]] = [
    {"key": "close", "label_vi": "Giá đóng cửa", "short_vi": "Giá", "unit": "nghìn VND", "family": "TECHNICAL_MOMENTUM", "authority_tier": "CURRENT_RESEARCH_PROXY", "tooltip_vi": "Giá đóng cửa phiên gần nhất theo nguồn DNSE (chưa xác nhận hệ số điều chỉnh quyền lịch sử)."},
    {"key": "ret1d", "label_vi": "Biến động 1 phiên", "short_vi": "% 1D", "unit": "%", "family": "TECHNICAL_MOMENTUM", "authority_tier": "CURRENT_RESEARCH_PROXY", "tooltip_vi": "Tỷ lệ thay đổi giá đóng cửa so với phiên liền trước."},
    {"key": "mom20d", "label_vi": "Động lượng 20 phiên", "short_vi": "Mom 20D", "unit": "%", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Mức tăng/giảm giá trong cửa sổ 20 phiên gần nhất (19 khoảng giao dịch)."},
    {"key": "vol20d", "label_vi": "Biến động 20 phiên", "short_vi": "Vol 20D", "unit": "%", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Độ lệch chuẩn lợi suất ngày trong 20 phiên gần nhất, đo mức dao động giá."},
    {"key": "rel_vol", "label_vi": "Khối lượng tương đối", "short_vi": "RelVol", "unit": "x", "family": "TECHNICAL_MOMENTUM", "authority_tier": "CURRENT_RESEARCH_PROXY", "tooltip_vi": "Tỷ lệ khối lượng phiên hiện tại so với trung bình gần nhất theo phạm vi nguồn dữ liệu."},
    {"key": "ma20", "label_vi": "MA20 (Trung bình 20 phiên)", "short_vi": "MA20", "unit": "nghìn VND", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Đường trung bình động đơn giản 20 phiên, phản ánh xu hướng ngắn hạn (~1 tháng)."},
    {"key": "ma50", "label_vi": "MA50 (Trung bình 50 phiên)", "short_vi": "MA50", "unit": "nghìn VND", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Đường trung bình động 50 phiên, phản ánh xu hướng trung hạn (~1 quý)."},
    {"key": "ma100", "label_vi": "MA100 (Trung bình 100 phiên)", "short_vi": "MA100", "unit": "nghìn VND", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Đường trung bình động 100 phiên, phản ánh xu hướng trung–dài hạn (~6 tháng)."},
    {"key": "ma200", "label_vi": "MA200 (Trung bình 200 phiên)", "short_vi": "MA200", "unit": "nghìn VND", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Đường trung bình động 200 phiên, mốc phân định xu hướng dài hạn (~1 năm)."},
    {"key": "ma_order", "label_vi": "Thứ tự đường MA", "short_vi": "Trật tự MA", "unit": "trạng thái", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "So sánh thứ tự MA20/MA50/MA100/MA200 (xếp tăng đồng thuận, xếp giảm, hay đan xen)."},
    {"key": "rsi14", "label_vi": "RSI (14 phiên)", "short_vi": "RSI14", "unit": "điểm", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Chỉ số sức mạnh tương đối Wilder 14 phiên (thang 0–100; >70 vùng quá mua, <30 vùng quá bán). Chỉ là phép đo, không phải tín hiệu mua/bán độc lập."},
    {"key": "rsi_div", "label_vi": "Phân kỳ RSI", "short_vi": "Phân kỳ RSI", "unit": "trạng thái", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Phát hiện phân kỳ tăng/giảm giữa giá và RSI trên các đỉnh/đáy đã xác nhận (độ trễ xác nhận 2 phiên)."},
    {"key": "macd", "label_vi": "MACD (12, 26, 9)", "short_vi": "MACD", "unit": "điểm", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Độ chênh EMA12 - EMA26 cùng đường tín hiệu EMA9 và Histogram. Giao cắt MACD là phép đo động lượng, không phải xác nhận lệnh."},
    {"key": "struct_state", "label_vi": "Cấu trúc thị trường", "short_vi": "Cấu trúc", "unit": "trạng thái", "family": "MARKET_STRUCTURE", "authority_tier": "NON_VOTING", "tooltip_vi": "Trạng thái cấu trúc giá theo chuỗi đỉnh/đáy (HH/HL/LH/LL), suy luận tất định từ dữ liệu đóng cửa."},
    {"key": "bos_state", "label_vi": "Phá vỡ cấu trúc (BOS)", "short_vi": "BOS", "unit": "trạng thái", "family": "MARKET_STRUCTURE", "authority_tier": "NON_VOTING", "tooltip_vi": "Break of Structure — giá đóng cửa vượt đỉnh/đáy cấu trúc xác nhận gần nhất theo quy tắc tất định."},
    {"key": "choch_state", "label_vi": "Đổi tính chất xu hướng (CHoCH)", "short_vi": "CHoCH", "unit": "trạng thái", "family": "MARKET_STRUCTURE", "authority_tier": "NON_VOTING", "tooltip_vi": "Change of Character — dấu hiệu cấu trúc giá đảo chiều so với chuỗi đỉnh/đáy trước đó."},
    {"key": "base_status", "label_vi": "Trạng thái nền giá", "short_vi": "Nền giá", "unit": "trạng thái", "family": "MARKET_STRUCTURE", "authority_tier": "NON_VOTING", "tooltip_vi": "Đánh giá cổ phiếu đang tích lũy trong nền giá, vượt nền hay phá vỡ nền."},
    {"key": "breakout_v3", "label_vi": "Trạng thái Breakout V3", "short_vi": "Breakout V3", "unit": "trạng thái", "family": "MARKET_STRUCTURE", "authority_tier": "NON_VOTING", "tooltip_vi": "Vị thế giá so với mốc Pivot của cấu trúc V3 (trên/dưới pivot, bứt phá, kiểm định lại)."},
    {"key": "pivot", "label_vi": "Mốc Pivot tham chiếu", "short_vi": "Pivot", "unit": "nghìn VND", "family": "MARKET_STRUCTURE", "authority_tier": "NON_VOTING", "tooltip_vi": "Mức giá pivot kỹ thuật để theo dõi bứt phá hoặc kiểm định lại nền giá."},
    {"key": "confirm_val", "label_vi": "Ngưỡng xác nhận", "short_vi": "Xác nhận", "unit": "nghìn VND", "family": "TACTICAL_BOUNDARIES", "authority_tier": "SCOPED_RESEARCH", "tooltip_vi": "Mức giá đóng cửa cần vượt/thỏa điều kiện để nâng trạng thái nghiên cứu chiến thuật; không phải lệnh mua."},
    {"key": "inval_val", "label_vi": "Ngưỡng vô hiệu kỹ thuật", "short_vi": "Vô hiệu", "unit": "nghìn VND", "family": "TACTICAL_BOUNDARIES", "authority_tier": "SCOPED_RESEARCH", "tooltip_vi": "Mức giá đóng cửa làm mất hiệu lực giả thuyết kỹ thuật hiện tại; không phải lệnh cắt lỗ tự động."},
    {"key": "setups", "label_vi": "Nhãn mẫu hình chiến thuật", "short_vi": "Setup tags", "unit": "danh sách", "family": "TACTICAL_BOUNDARIES", "authority_tier": "NON_VOTING", "tooltip_vi": "Các nhãn điều kiện kỹ thuật/ngành đang kích hoạt đồng thời (ví dụ: BREAKOUT_CONFIRMED_BY_RULE, NEAR_SUPPORT, EARLY_REVERSAL_STRUCTURE)."},
    {"key": "strategies", "label_vi": "Phân loại chiến lược phù hợp", "short_vi": "Chiến lược", "unit": "danh sách", "family": "STRATEGY_FUNDAMENTAL_VALUATION", "authority_tier": "SCOPED_RESEARCH", "tooltip_vi": "Nhóm chiến lược nghiên cứu (Tích lũy nền, Bứt phá, Đảo chiều sớm, Giá trị, Động lượng xu hướng, Cải thiện cơ bản, Sự kiện) mà mã đáp ứng điều kiện dữ liệu."},
    {"key": "sec_rel_mom", "label_vi": "Sức mạnh tương đối ngành (RS ngành)", "short_vi": "RS ngành", "unit": "phân vị", "family": "SECTOR_ROTATION", "authority_tier": "NON_VOTING", "tooltip_vi": "Vị thế động lượng 20 phiên của mã so với trung vị các mã cùng nhóm ngành (mô tả, không phải xếp hạng tuyệt đối)."},
    {"key": "mkt_rel_mom", "label_vi": "Sức mạnh tương đối thị trường (RS TT)", "short_vi": "RS TT", "unit": "phân vị", "family": "SECTOR_ROTATION", "authority_tier": "NON_VOTING", "tooltip_vi": "Vị thế động lượng 20 phiên của mã so với toàn bộ tập cổ phiếu quan sát được trong phiên."},
    {"key": "advance_ratio", "label_vi": "Tỷ lệ mã tăng", "short_vi": "% Tăng", "unit": "%", "family": "MARKET_BREADTH", "authority_tier": "SCOPED_RESEARCH", "tooltip_vi": "Tỷ lệ số mã tăng giá trên tổng số mã có giao dịch quan sát được đúng phiên."},
    {"key": "leadership_state", "label_vi": "Trạng thái dẫn dắt ngành", "short_vi": "Dẫn dắt", "unit": "trạng thái", "family": "SECTOR_ROTATION", "authority_tier": "SCOPED_RESEARCH", "tooltip_vi": "Phân loại nhóm ngành theo độ rộng tăng giá và tỷ lệ động lượng dương trong phiên."},
    {"key": "pe_ttm", "label_vi": "P/E (TTM / Nghiên cứu)", "short_vi": "P/E", "unit": "x", "family": "STRATEGY_FUNDAMENTAL_VALUATION", "authority_tier": "SCOPED_RESEARCH", "tooltip_vi": "Giá chia lợi nhuận trên cổ phiếu 4 quý gần nhất hoặc cơ sở nghiên cứu đủ điều kiện; luôn ghi rõ kỳ và nguồn."},
    {"key": "pb", "label_vi": "P/B (Giá / Giá trị sổ sách)", "short_vi": "P/B", "unit": "x", "family": "STRATEGY_FUNDAMENTAL_VALUATION", "authority_tier": "SCOPED_RESEARCH", "tooltip_vi": "Tỷ số giá thị trường trên giá trị sổ sách vốn chủ sở hữu."},
    {"key": "roe", "label_vi": "ROE (Tỷ suất sinh lời VCSH)", "short_vi": "ROE", "unit": "%", "family": "STRATEGY_FUNDAMENTAL_VALUATION", "authority_tier": "CURRENT_RESEARCH_PROXY", "tooltip_vi": "Lợi nhuận sau thuế trên vốn chủ sở hữu (ghi rõ cơ sở cuối kỳ hay bình quân theo dữ liệu tài chính)."},
]

STRATEGY_LABELS_VI: dict[str, dict[str, str]] = {
    "BASE_ACCUMULATION": {"label_vi": "Tích lũy nền giá", "horizon": "Ngắn – Trung hạn", "desc_vi": "Cổ phiếu đang đi ngang/tạo nền trong vùng hỗ trợ với cấu trúc ổn định."},
    "BREAKOUT": {"label_vi": "Bứt phá (Breakout)", "horizon": "Ngắn hạn (T+)", "desc_vi": "Giá vượt mốc pivot/kháng cự kèm điều kiện xác nhận cấu trúc."},
    "EARLY_REVERSAL": {"label_vi": "Đảo chiều sớm", "horizon": "Ngắn hạn (T+)", "desc_vi": "Áp lực bán suy yếu và xuất hiện tín hiệu đảo chiều cấu trúc ban đầu."},
    "TREND_MOMENTUM": {"label_vi": "Xu hướng & Động lượng", "horizon": "Ngắn – Trung hạn", "desc_vi": "Xu hướng tăng được duy trì với động lượng tích cực so với thị trường/ngành."},
    "FUNDAMENTAL_IMPROVEMENT": {"label_vi": "Cải thiện cơ bản", "horizon": "Trung – Dài hạn", "desc_vi": "Có bằng chứng cải thiện doanh thu, lợi nhuận hoặc chất lượng tài chính."},
    "VALUE": {"label_vi": "Định giá hấp dẫn (Giá trị)", "horizon": "Dài hạn", "desc_vi": "Bội số định giá tương đối đủ điều kiện và nằm ở vùng thấp so với chuẩn so sánh."},
    "EVENT_DRIVEN": {"label_vi": "Theo sự kiện doanh nghiệp", "horizon": "Theo sự kiện", "desc_vi": "Gắn với công bố thông tin hoặc sự kiện doanh nghiệp chính thức còn hiệu lực."},
}


def _round_num(value: Any, digits: int = 4) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if value != value or value in (float("inf"), float("-inf")):
        return None
    return round(float(value), digits)


def _safe_load_json(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8-sig"))


def _artifact_session(payload: dict[str, Any]) -> str | None:
    for key in ("as_of_session", "session", "target_session"):
        val = payload.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


def _assert_public_safe(obj: Any, path: str = "$") -> None:
    if isinstance(obj, dict):
        for key, val in obj.items():
            if str(key).lower() in FORBIDDEN_KEYS:
                raise ValueError(f"Forbidden key detected at {path}.{key}")
            _assert_public_safe(val, f"{path}.{key}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            _assert_public_safe(item, f"{path}[{idx}]")
    elif isinstance(obj, str):
        if LOCAL_PATH_RE.search(obj):
            raise ValueError(f"Local filesystem path leaked at {path}: {obj[:80]!r}")


def _canonical_sha256(payload: dict[str, Any]) -> str:
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def _load_session_artifact(path: Path, expected_session: str) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    meta: dict[str, Any] = {"available": False, "session": None, "artifact_identity": None, "reason": "FILE_NOT_FOUND"}
    payload = _safe_load_json(path)
    if payload is None:
        return None, meta
    found_session = _artifact_session(payload)
    meta["session"] = found_session
    meta["artifact_identity"] = payload.get("artifact_identity") or payload.get("projection_identity")
    if found_session and found_session != expected_session:
        meta["reason"] = f"SESSION_MISMATCH:{found_session}!={expected_session}"
        return None, meta
    meta["available"] = True
    meta["reason"] = "OK"
    return payload, meta


def _extract_macro_regime(cockpit: dict[str, Any] | None) -> dict[str, Any]:
    if not cockpit:
        return {"status": "UNAVAILABLE", "reason": "COCKPIT_NOT_AVAILABLE", "axes": []}
    mr = cockpit.get("macro_market_regime_context")
    if not isinstance(mr, dict):
        return {"status": "UNAVAILABLE", "reason": "MACRO_REGIME_MISSING", "axes": []}
    regime = mr.get("macro_regime") or {}
    dims = mr.get("dimensions") or {}
    axes: list[dict[str, Any]] = []
    for axis_key, axis_obj in sorted(dims.items()):
        if not isinstance(axis_obj, dict):
            continue
        ev_list = axis_obj.get("evidence") or []
        latest_obs = ev_list[0] if isinstance(ev_list, list) and ev_list else {}
        cadence = ((latest_obs.get("freshness") or {}).get("cadence_assessment") or {}) if isinstance(latest_obs, dict) else {}
        axes.append({
            "axis": axis_key,
            "state": axis_obj.get("state") or axis_obj.get("status") or "UNKNOWN",
            "authority": axis_obj.get("authority") or "UNKNOWN",
            "source": cadence.get("source"),
            "as_of_date": cadence.get("as_of_date"),
            "freshness_status": cadence.get("freshness_status"),
            "reason": axis_obj.get("reason") or axis_obj.get("summary"),
        })
    domestic = mr.get("domestic_macro_evidence") or {}
    return {
        "status": "AVAILABLE",
        "overall_state": regime.get("state") or "UNKNOWN",
        "meaning": regime.get("meaning") or "Bối cảnh mô tả độc lập từng trục; không dự báo cổ phiếu.",
        "supporting_axes": list(regime.get("supporting_axes") or []),
        "restrictive_axes": list(regime.get("restrictive_axes") or []),
        "unavailable_axes": list(regime.get("unavailable_axes") or []),
        "domestic_outcome": domestic.get("outcome"),
        "axes": axes,
    }


def _extract_focus_decision_cards(cockpit: dict[str, Any] | None) -> list[dict[str, Any]]:
    if not cockpit:
        return []
    dc1 = cockpit.get("decision_card_v1")
    if not isinstance(dc1, dict):
        return []
    cards: list[dict[str, Any]] = []
    for ticker, card in sorted(dc1.items()):
        if not isinstance(card, dict):
            continue
        catalyst = card.get("catalyst") or {}
        decision = card.get("decision") or card.get("research_action") or {}
        cards.append({
            "ticker": ticker,
            "posture": card.get("research_action_posture") or decision.get("posture"),
            "stance": card.get("research_stance") or decision.get("stance"),
            "tactical_state": (card.get("tactical") or {}).get("state") if isinstance(card.get("tactical"), dict) else None,
            "active_catalyst_count": catalyst.get("active_catalyst_count", 0),
            "active_risk_count": catalyst.get("active_risk_count", 0),
            "catalyst_fitness": catalyst.get("fitness"),
            "summary": card.get("summary") or card.get("headline"),
        })
    return cards


def _extract_sector_leadership(sector_payload: dict[str, Any] | None) -> dict[str, Any]:
    if not sector_payload:
        return {"status": "UNAVAILABLE", "market": {}, "groups": []}
    market = sector_payload.get("market") or {}
    groups_raw = (sector_payload.get("groups") or {}).get("records") or {}
    groups: list[dict[str, Any]] = []
    for _, g in groups_raw.items():
        if not isinstance(g, dict):
            continue
        trend_part = g.get("trend_participation") or {}
        groups.append({
            "sector_name": g.get("group_identity") or "Khác",
            "universe_member_count": g.get("universe_member_count"),
            "observed_count": g.get("exact_session_observed_count"),
            "advancing": g.get("advancing"),
            "declining": g.get("declining"),
            "unchanged": g.get("unchanged"),
            "advance_ratio": _round_num(g.get("advance_ratio"), 4),
            "decline_ratio": _round_num(g.get("decline_ratio"), 4),
            "positive_momentum_ratio": _round_num(g.get("positive_momentum_ratio"), 4),
            "negative_momentum_ratio": _round_num(g.get("negative_momentum_ratio"), 4),
            "above_ma20_ratio": _round_num(trend_part.get("above_ma20_ratio"), 4),
            "median_momentum_20d": _round_num(g.get("median_momentum_20d"), 4),
            "leadership_state": g.get("leadership_state") or "UNKNOWN",
            "breadth_state": (g.get("leadership_rule") or {}).get("breadth_state"),
            "status": g.get("status") or "UNKNOWN",
        })
    groups.sort(key=lambda r: (-(r["advance_ratio"] if r["advance_ratio"] is not None else -1.0), -(r["observed_count"] or 0), r["sector_name"]))
    market_rule = market.get("breadth_state_rule") or {}
    return {
        "status": "AVAILABLE",
        "group_count": len(groups),
        "market": {
            "advancing": market.get("advancing"),
            "declining": market.get("declining"),
            "unchanged": market.get("unchanged"),
            "advance_ratio": _round_num(market.get("advance_ratio"), 4),
            "decline_ratio": _round_num(market.get("decline_ratio"), 4),
            "breadth_coverage_ratio": _round_num(market.get("breadth_coverage_ratio"), 4),
            "positive_momentum_ratio": _round_num(market_rule.get("positive_momentum_ratio"), 4),
            "negative_momentum_ratio": _round_num(market_rule.get("negative_momentum_ratio"), 4),
            "above_ma20_ratio": _round_num(market_rule.get("trend_above_ma20_ratio"), 4),
            "breadth_state": market.get("breadth_state") or market_rule.get("rule"),
        },
        "groups": groups,
    }


def _build_capability_matrix(
    session: str,
    sources: dict[str, dict[str, Any]],
    tech_pulse: dict[str, Any],
    strategy_summary: dict[str, Any],
    sector_data: dict[str, Any],
    macro_regime: dict[str, Any],
    cockpit: dict[str, Any] | None,
) -> list[dict[str, Any]]:
    candlestick_stale_note = "Dữ liệu mẫu hình nến/SMC cũ (2026-11-06), giữ nhãn cảnh báo cũ."
    return [
        {
            "domain": "Thị trường, Độ rộng & Luân chuyển ngành",
            "status": "ACTIVE_CURRENT" if sector_data.get("status") == "AVAILABLE" else "PARTIAL",
            "authority": "SCOPED_RESEARCH",
            "session": session,
            "coverage": f"{sector_data.get('group_count', 0)} nhóm ngành · VN-Index & độ rộng toàn thị trường",
            "note_vi": "VN-Index đọc từ DNSE (không phải HOSE điều hành chỉ số); VN30/HNX-Index/UPCoM-Index chưa có chuỗi chỉ số riêng.",
        },
        {
            "domain": "Vĩ mô & Chế độ thị trường (Macro Regime)",
            "status": "ACTIVE_CURRENT" if macro_regime.get("status") == "AVAILABLE" else "PARTIAL",
            "authority": "SCOPED_RESEARCH",
            "session": session,
            "coverage": "17 chỉ báo vĩ mô + phân trục chế độ vĩ mô toàn cầu/nội địa",
            "note_vi": "Các trục nội địa (SBV/lãi suất điều hành/tín dụng) hiển thị trung thực là Chưa xác định khi thiếu nguồn chính thức.",
        },
        {
            "domain": "Chỉ báo kỹ thuật (MA20/50/100/200, RSI14, MACD, Động lượng, Biến động)",
            "status": "ACTIVE_CURRENT" if sources["momentum"]["available"] else "UNAVAILABLE",
            "authority": "NON_VOTING",
            "session": session,
            "coverage": f"{tech_pulse.get('eligible_count', 0)}/{tech_pulse.get('total_universe', 0)} mã đủ lịch sử",
            "note_vi": "Đồng bộ trực tiếp từ Tactical Momentum Context của Engine. ADX, OBV, CMF, Wyckoff, VSA chưa được Engine tính độc lập.",
        },
        {
            "domain": "Cấu trúc thị trường (BOS/CHoCH, Đỉnh-Đáy, Nền giá & Breakout V3)",
            "status": "ACTIVE_CURRENT" if sources["structure"]["available"] else "UNAVAILABLE",
            "authority": "NON_VOTING",
            "session": session,
            "coverage": f"{tech_pulse.get('structure_eligible_count', 0)} mã đủ điều kiện cấu trúc",
            "note_vi": "Suy luận tất định từ giá đóng cửa (BOS, CHoCH, Pivot, Nền giá V3); không phải bằng chứng dòng tiền tổ chức.",
        },
        {
            "domain": "Chiến thuật, Ngưỡng xác nhận & Vô hiệu",
            "status": "ACTIVE_CURRENT" if sources["bounds"]["available"] else "PARTIAL",
            "authority": "SCOPED_RESEARCH",
            "session": session,
            "coverage": f"Xác nhận sẵn sàng: {tech_pulse.get('boundary_readiness', {}).get('confirmation_ready', 0)} · Vô hiệu sẵn sàng: {tech_pulse.get('boundary_readiness', {}).get('invalidation_ready', 0)}",
            "note_vi": "Ngưỡng kỹ thuật phục vụ kiểm chứng giả thuyết, không phải lệnh giao dịch hay điểm cắt lỗ tự động.",
        },
        {
            "domain": "Phân loại chiến lược đa hình (7 chiến lược)",
            "status": "ACTIVE_CURRENT" if sources["strategy"]["available"] else "UNAVAILABLE",
            "authority": "SCOPED_RESEARCH",
            "session": session,
            "coverage": f"{strategy_summary.get('any_strategy_eligible', 0)} mã đạt ít nhất 1 chiến lược / {strategy_summary.get('total_universe', 0)} mã",
            "note_vi": "Phân tách rõ chiến lược ngắn hạn (Tích lũy, Breakout, Đảo chiều sớm) và dài hạn (Cơ bản, Giá trị).",
        },
        {
            "domain": "Phân tích cơ bản (Financial V2, Biên lợi nhuận, ROE/ROA, Đòn bẩy, Dòng tiền)",
            "status": "RESEARCH_PROXY",
            "authority": "SCOPED_RESEARCH",
            "session": session,
            "coverage": "Chi tiết trên 1.683 hồ sơ cổ phiếu (theo mức phủ BCTC từng mã)",
            "note_vi": "Giữ nguyên phân biệt kỳ FY/Quý/TTM và ngữ cảnh ngân hàng/chứng khoán. ROIC chưa phát hành; BCTC chính thức đang mở rộng dần.",
        },
        {
            "domain": "Định giá tương đối (P/E, P/B, P/S, EV/EBITDA, EV/Sales, Vốn hóa)",
            "status": "RESEARCH_PROXY",
            "authority": "SCOPED_RESEARCH",
            "session": session,
            "coverage": "Hiển thị trong Hồ sơ cổ phiếu & Bảng phân tích theo từng phương pháp đủ điều kiện",
            "note_vi": "Không tự suy diễn giá mục tiêu; các mã thiếu mẫu số lợi nhuận/số cổ phiếu được đánh dấu bị chặn minh bạch.",
        },
        {
            "domain": "Định giá nội tại (DCF/FCFF/DDM/Reverse Valuation)",
            "status": "BLOCKED_UPSTREAM",
            "authority": "BLOCKED",
            "session": session,
            "coverage": "0 mã đủ điều kiện phát hành",
            "note_vi": "Bị chặn ở tầng Engine do chưa có bộ giả định FCFF/WACC/tăng trưởng dài hạn được phê duyệt; không chế giá mục tiêu.",
        },
        {
            "domain": "Sự kiện doanh nghiệp, Cổ tức, Pha loãng & Tác động hệ số điều chỉnh (CA)",
            "status": "PARTIAL",
            "authority": "SCOPED_RESEARCH",
            "session": session,
            "coverage": "Sự kiện HOSE/HNX & bối cảnh cổ đông trong Hồ sơ cổ phiếu",
            "note_vi": "Chuỗi hệ số điều chỉnh giá lịch sử (CA factor chain) và PIT backtest đang bị chặn theo hợp đồng thẩm quyền.",
        },
        {
            "domain": "Mẫu hình nến (Candlestick) & Dòng tiền ngoại",
            "status": "STALE",
            "authority": "NON_VOTING",
            "session": "2026-11-06",
            "coverage": "Dòng ngoại theo dõi 11 mã trọng tâm · Mẫu hình nến 2026-11-06",
            "note_vi": candlestick_stale_note + " Giao dịch khối ngoại toàn sàn hiện chưa có nguồn chính thức đầy đủ.",
        },
        {
            "domain": "Chỉ báo tâm lý Fear & Greed & Thanh khoản thực thi lệnh",
            "status": "NOT_IMPLEMENTED",
            "authority": "BLOCKED",
            "session": session,
            "coverage": "Không phát hành",
            "note_vi": "Fear & Greed chưa triển khai trong Engine; thanh khoản thực thi/quy mô vị thế bị chặn cho tới khi có chính sách vốn và dữ liệu đủ chuẩn.",
        },
    ]


def build_capability_sync_payloads(
    *,
    session: str,
    retained_evidence_root: Path,
    runtime_root: Path,
) -> tuple[dict[str, Any], dict[str, Any]]:
    ops_root = retained_evidence_root / "operations-review"
    compact_session = session.replace("-", "")

    paths = {
        "momentum": ops_root / f"integrated-investment-decision-product-v1-{compact_session}" / "tactical_momentum_context_artifact.json",
        "structure": ops_root / f"integrated-investment-decision-product-v1-{compact_session}" / "market_structure_breakout_v3_projection_artifact.json",
        "setups": ops_root / f"integrated-investment-decision-product-v1-{compact_session}" / "tactical_setup_tags_artifact.json",
        "bounds": ops_root / f"integrated-investment-decision-product-v1-{compact_session}" / "tactical_confirmation_invalidation_boundaries_artifact.json",
        "descriptive": ops_root / f"market-wide-current-descriptive-research-v1-{compact_session}" / "market_wide_current_descriptive_research_artifact.json",
        "sector": ops_root / f"current-market-sector-leadership-context-v1-{compact_session}" / "current_market_sector_leadership_context_artifact.json",
        "strategy": ops_root / f"polymorphic-current-strategy-classification-v1-{compact_session}" / "polymorphic_current_strategy_classification_artifact.json",
        "cockpit": runtime_root / "data" / "current_decision_cockpit.json",
    }

    loaded: dict[str, dict[str, Any] | None] = {}
    sources_meta: dict[str, dict[str, Any]] = {}
    for key, path in paths.items():
        payload, meta = _load_session_artifact(path, session)
        loaded[key] = payload
        sources_meta[key] = meta

    mom_records = (loaded["momentum"] or {}).get("records") or {}
    struct_records = (loaded["structure"] or {}).get("records") or {}
    setup_records = (loaded["setups"] or {}).get("records") or {}
    bounds_records = (loaded["bounds"] or {}).get("records") or {}
    desc_records = (loaded["descriptive"] or {}).get("records") or {}
    sec_ticker_ctx = (loaded["sector"] or {}).get("ticker_contexts") or {}
    strat_records = (loaded["strategy"] or {}).get("records") or {}

    all_tickers = sorted(
        set(mom_records)
        | set(struct_records)
        | set(setup_records)
        | set(bounds_records)
        | set(desc_records)
        | set(strat_records)
    )

    ma_breadth = {k: {"above": 0, "total": 0} for k in ("ma20", "ma50", "ma100", "ma200")}
    rsi_zones: Counter[str] = Counter()
    rsi_div_counts: Counter[str] = Counter()
    macd_counts: Counter[str] = Counter()
    bos_counts: Counter[str] = Counter()
    choch_counts: Counter[str] = Counter()
    struct_state_counts: Counter[str] = Counter()
    breakout_counts: Counter[str] = Counter()
    base_counts: Counter[str] = Counter()
    setup_tag_counts: Counter[str] = Counter()
    confirm_status_counts: Counter[str] = Counter()
    inval_status_counts: Counter[str] = Counter()
    strategy_eligible_counts: Counter[str] = Counter()
    strategy_state_counts: Counter[str] = Counter()
    eligible_mom_count = 0
    eligible_struct_count = 0
    any_strategy_eligible = 0

    tickers_index: dict[str, dict[str, Any]] = {}

    for ticker in all_tickers:
        row: dict[str, Any] = {}

        # 1. Descriptive technicals (close, ret1d, mom20d, vol20d, rel_vol)
        drec = desc_records.get(ticker) or {}
        tvals = (drec.get("technical_features") or {}).get("values") or {}
        for dst, src, digits in (
            ("close", "close", 2),
            ("ret1d", "return_1d", 4),
            ("mom20d", "momentum_20d", 4),
            ("vol20d", "volatility_20d", 4),
            ("rel_vol", "relative_volume_provider_scoped", 3),
        ):
            val = _round_num(tvals.get(src), digits)
            if val is not None:
                row[dst] = val

        # 2. Tactical Momentum (MA20/50/100/200, RSI14, RSI div, MACD)
        mrec = mom_records.get(ticker) or {}
        if (mrec.get("eligibility") or {}).get("status") == "ELIGIBLE":
            eligible_mom_count += 1
            mas = mrec.get("moving_averages") or {}
            for period in ("20", "50", "100", "200"):
                ma_obj = mas.get(period) or {}
                if ma_obj.get("status") == "AVAILABLE":
                    ma_val = _round_num(ma_obj.get("value"), 2)
                    if ma_val is not None:
                        row[f"ma{period}"] = ma_val
                    above = ma_obj.get("price_above")
                    if isinstance(above, bool):
                        row[f"above_ma{period}"] = above
                        ma_breadth[f"ma{period}"]["total"] += 1
                        if above:
                            ma_breadth[f"ma{period}"]["above"] += 1
                    slope_state = (ma_obj.get("slope") or {}).get("slope_state")
                    if period == "20" and isinstance(slope_state, str):
                        row["ma20_slope"] = slope_state

            ma_ord = (mrec.get("moving_average_ordering") or {}).get("ma_ordering")
            if isinstance(ma_ord, str) and ma_ord:
                row["ma_order"] = ma_ord

            rsi = mrec.get("rsi") or {}
            if rsi.get("status") == "AVAILABLE":
                rsi_val = _round_num(rsi.get("value"), 2)
                if rsi_val is not None:
                    row["rsi14"] = rsi_val
                    if rsi_val >= 70.0:
                        rsi_zones["OVERBOUGHT"] += 1
                    elif rsi_val >= 50.0:
                        rsi_zones["BULLISH"] += 1
                    elif rsi_val >= 30.0:
                        rsi_zones["NEUTRAL_WEAK"] += 1
                    else:
                        rsi_zones["OVERSOLD"] += 1
                if isinstance(rsi.get("zone"), str):
                    row["rsi_zone"] = rsi["zone"]
                if isinstance(rsi.get("direction"), str):
                    row["rsi_dir"] = rsi["direction"]

            rsi_div = (mrec.get("rsi_divergence") or {}).get("divergence_state")
            if isinstance(rsi_div, str) and rsi_div:
                row["rsi_div"] = rsi_div
                if rsi_div != "NO_DIVERGENCE_CANDIDATE":
                    rsi_div_counts[rsi_div] += 1

            macd = mrec.get("macd") or {}
            if macd.get("status") == "AVAILABLE":
                for dst, src in (("macd", "macd_line"), ("macd_sig", "signal_line"), ("macd_hist", "histogram")):
                    v = _round_num(macd.get(src), 4)
                    if v is not None:
                        row[dst] = v
                if isinstance(macd.get("sign"), str):
                    macd_counts[macd["sign"]] += 1
                if isinstance(macd.get("histogram_direction"), str):
                    row["macd_dir"] = macd["histogram_direction"]
                cross = macd.get("cross_event")
                if isinstance(cross, str) and cross and cross != "NONE":
                    row["macd_cross"] = cross
                    macd_counts[cross] += 1

        # 3. Market Structure & Breakout V3 (BOS/CHoCH, Swings, Base, Pivot)
        srec = struct_records.get(ticker) or {}
        if srec.get("eligible") is True:
            eligible_struct_count += 1
            for dst, src in (
                ("struct_state", "market_structure_state"),
                ("bos_state", "bos_state"),
                ("bos_dir", "bos_direction"),
                ("choch_state", "choch_state"),
                ("swing_hi", "swing_high_sequence"),
                ("swing_lo", "swing_low_sequence"),
                ("base_status", "base_status"),
                ("breakout_v3", "breakout_state_v3"),
                ("breakout_evt", "breakout_event"),
                ("range_state", "range_state"),
            ):
                val = srec.get(src)
                if isinstance(val, str) and val and val != "NONE":
                    row[dst] = val
            for dst, src, digits in (
                ("bos_dist_pct", "bos_break_distance_pct", 4),
                ("pivot", "pivot_price", 2),
                ("dist_pivot_pct", "distance_to_pivot_pct", 4),
            ):
                val = _round_num(srec.get(src), digits)
                if val is not None:
                    row[dst] = val
            if row.get("bos_state"):
                bos_counts[row["bos_state"]] += 1
            if row.get("choch_state") and row["choch_state"] != "NO_CHOCH":
                choch_counts[row["choch_state"]] += 1
            if row.get("struct_state"):
                struct_state_counts[row["struct_state"]] += 1
            if row.get("breakout_v3"):
                breakout_counts[row["breakout_v3"]] += 1
            if row.get("base_status"):
                base_counts[row["base_status"]] += 1

        # 4. Setup Tags
        strec = setup_records.get(ticker) or {}
        active_setups = [s for s in (strec.get("active_setup_ids") or []) if isinstance(s, str)]
        if active_setups:
            row["setups"] = active_setups
            for tag in active_setups:
                setup_tag_counts[tag] += 1

        # 5. Confirmation & Invalidation Boundaries
        brec = bounds_records.get(ticker) or {}
        cb = brec.get("confirmation_boundary") or {}
        ib = brec.get("technical_invalidation_boundary") or {}
        cb_status = cb.get("status")
        ib_status = ib.get("status")
        if isinstance(cb_status, str):
            confirm_status_counts[cb_status] += 1
            if cb_status != "UNAVAILABLE":
                row["confirm_status"] = cb_status
        cb_val = _round_num(cb.get("value") if cb.get("value") is not None else cb.get("baseline_value"), 2)
        if cb_val is not None:
            row["confirm_val"] = cb_val
        if isinstance(cb.get("comparison_operator"), str):
            row["confirm_op"] = cb["comparison_operator"]

        if isinstance(ib_status, str):
            inval_status_counts[ib_status] += 1
            if ib_status != "UNAVAILABLE":
                row["inval_status"] = ib_status
        ib_val = _round_num(ib.get("value") if ib.get("value") is not None else ib.get("baseline_value"), 2)
        if ib_val is not None:
            row["inval_val"] = ib_val
        if isinstance(ib.get("comparison_operator"), str):
            row["inval_op"] = ib["comparison_operator"]

        # 6. Polymorphic Strategy Classification
        strat_rec = strat_records.get(ticker) or {}
        elig_strats = [s for s in (strat_rec.get("eligible_strategy_ids") or []) if isinstance(s, str)]
        rstate = strat_rec.get("record_strategy_state")
        if isinstance(rstate, str):
            strategy_state_counts[rstate] += 1
        if elig_strats:
            any_strategy_eligible += 1
            row["strategies"] = elig_strats
            for sid in elig_strats:
                strategy_eligible_counts[sid] += 1

        # 7. Sector & Market Relative Momentum
        sctx = sec_ticker_ctx.get(ticker) or {}
        mrm = sctx.get("market_relative_momentum") or {}
        srm = sctx.get("sector_relative_momentum") or {}
        mkt_pct = _round_num(mrm.get("momentum_percentile_descriptive"), 3)
        sec_pct = _round_num(srm.get("momentum_percentile_descriptive"), 3)
        if mkt_pct is not None:
            row["mkt_rel_mom"] = mkt_pct
        if sec_pct is not None:
            row["sec_rel_mom"] = sec_pct
        sec_lead = (sctx.get("sector_leadership_context") or {}).get("leadership_state")
        if isinstance(sec_lead, str) and sec_lead:
            row["sec_lead"] = sec_lead

        if row:
            tickers_index[ticker] = row

    sector_data = _extract_sector_leadership(loaded["sector"])
    macro_regime = _extract_macro_regime(loaded["cockpit"])
    focus_cards = _extract_focus_decision_cards(loaded["cockpit"])

    tech_pulse = {
        "total_universe": len(all_tickers),
        "eligible_count": eligible_mom_count,
        "structure_eligible_count": eligible_struct_count,
        "indexed_ticker_count": len(tickers_index),
        "ma_breadth": ma_breadth,
        "rsi_zones": dict(rsi_zones),
        "rsi_divergence": dict(rsi_div_counts),
        "macd_state": dict(macd_counts),
        "bos_state": dict(bos_counts),
        "choch_state": dict(choch_counts),
        "structure_state": dict(struct_state_counts),
        "breakout_v3": dict(breakout_counts),
        "base_status": dict(base_counts),
        "setup_tag_counts": dict(setup_tag_counts.most_common(25)),
        "boundary_readiness": {
            "confirmation_ready": confirm_status_counts.get("CONFIRMATION_READY", 0),
            "confirmation_conditional": confirm_status_counts.get("CONDITIONAL", 0),
            "invalidation_ready": inval_status_counts.get("TECHNICAL_INVALIDATION_READY", 0),
            "invalidation_conditional": inval_status_counts.get("CONDITIONAL", 0),
        },
    }

    strategies_catalog = []
    for sid, meta in STRATEGY_LABELS_VI.items():
        strategies_catalog.append({
            "id": sid,
            "label_vi": meta["label_vi"],
            "horizon": meta["horizon"],
            "desc_vi": meta["desc_vi"],
            "eligible_count": strategy_eligible_counts.get(sid, 0),
        })
    strategies_catalog.sort(key=lambda x: (-x["eligible_count"], x["id"]))

    strategy_summary = {
        "total_universe": len(all_tickers),
        "any_strategy_eligible": any_strategy_eligible,
        "state_counts": dict(strategy_state_counts),
        "strategies": strategies_catalog,
    }

    coverage_matrix = _build_capability_matrix(
        session=session,
        sources=sources_meta,
        tech_pulse=tech_pulse,
        strategy_summary=strategy_summary,
        sector_data=sector_data,
        macro_regime=macro_regime,
        cockpit=loaded["cockpit"],
    )

    generated_at = datetime.now(timezone.utc).isoformat()

    summary_payload: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "contract_version": SUMMARY_CONTRACT,
        "as_of_session": session,
        "generated_at": generated_at,
        "authority_boundary": AUTHORITY_BOUNDARY,
        "source_artifacts": sources_meta,
        "indicator_catalog": INDICATOR_CATALOG,
        "market_breadth_and_regime": {
            "market_breadth": sector_data.get("market") or {},
            "macro_regime": macro_regime,
        },
        "sector_leadership": sector_data,
        "technical_market_pulse": tech_pulse,
        "strategy_summary": strategy_summary,
        "focus_decision_cards": focus_cards,
        "capability_coverage_matrix": coverage_matrix,
    }

    index_payload: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "contract_version": INDEX_CONTRACT,
        "as_of_session": session,
        "generated_at": generated_at,
        "authority_boundary": AUTHORITY_BOUNDARY,
        "ticker_count": len(tickers_index),
        "tickers": tickers_index,
    }

    _assert_public_safe(summary_payload)
    _assert_public_safe(index_payload)

    summary_payload["artifact_sha256"] = _canonical_sha256(summary_payload)
    index_payload["artifact_sha256"] = _canonical_sha256(index_payload)
    return summary_payload, index_payload


def _write_json_atomic(path: Path, payload: dict[str, Any], *, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    if compact:
        text = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    else:
        text = json.dumps(payload, ensure_ascii=False, sort_keys=True, indent=2) + "\n"
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build public capability-sync JSON artifacts for Stock Lookup Dashboard.")
    parser.add_argument("--session", required=True, help="Exact completed market session (YYYY-MM-DD).")
    parser.add_argument(
        "--retained-evidence-root",
        default=os.environ.get("STOCK_LOOKUP_RETAINED_EVIDENCE_ROOT", ""),
        help="Path to retained-evidence directory (or STOCK_LOOKUP_RETAINED_EVIDENCE_ROOT).",
    )
    parser.add_argument(
        "--runtime-root",
        default=os.environ.get("STOCK_LOOKUP_RUNTIME_ROOT", ""),
        help="Path to dashboard-runtime directory (or STOCK_LOOKUP_RUNTIME_ROOT).",
    )
    parser.add_argument(
        "--output-dir",
        default=str(Path(__file__).resolve().parents[1] / "data"),
        help="Output data/ directory in Dashboard checkout.",
    )
    parser.add_argument("--dry-run", action="store_true", help="Validate and report stats without writing files.")
    args = parser.parse_args(argv)

    if not args.retained_evidence_root or not args.runtime_root:
        parser.error("Both --retained-evidence-root and --runtime-root (or corresponding env vars) are required.")

    summary_payload, index_payload = build_capability_sync_payloads(
        session=args.session,
        retained_evidence_root=Path(args.retained_evidence_root),
        runtime_root=Path(args.runtime_root),
    )

    out_dir = Path(args.output_dir)
    summary_path = out_dir / "capability_sync_summary.json"
    index_path = out_dir / "technical_structure_index.json"

    if not args.dry_run:
        _write_json_atomic(summary_path, summary_payload, compact=False)
        _write_json_atomic(index_path, index_payload, compact=True)

    print(
        json.dumps(
            {
                "status": "DRY_RUN" if args.dry_run else "WRITTEN",
                "session": args.session,
                "summary_bytes": len(json.dumps(summary_payload, ensure_ascii=False)),
                "index_bytes": len(json.dumps(index_payload, ensure_ascii=False, separators=(",", ":"))),
                "indexed_tickers": index_payload["ticker_count"],
                "sector_groups": summary_payload["sector_leadership"].get("group_count", 0),
                "strategy_eligible": summary_payload["strategy_summary"]["any_strategy_eligible"],
                "sources_available": sum(1 for v in summary_payload["source_artifacts"].values() if v["available"]),
                "sources_total": len(summary_payload["source_artifacts"]),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
