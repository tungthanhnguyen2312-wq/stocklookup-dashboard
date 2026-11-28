"""Deterministic public publication adapter for Stock Lookup capability synchronization.

Reads sealed, public-safe Stock Lookup Engine artifacts for an exact completed session
(from STOCK_LOOKUP_RETAINED_EVIDENCE_ROOT and STOCK_LOOKUP_RUNTIME_ROOT or explicit CLI args)
and emits two compact, session-coherent public read models for the static Dashboard:

1. data/capability_sync_summary.json  (dashboard_capability_sync_summary/v1)
   - Reusable Vietnamese indicator metadata catalog (indicator_catalog)
   - Market breadth, technical breadth (MA20/50/100/200, RSI, MACD, BOS/CHoCH, setups)
   - Sector leadership & rotation table (group_count derived from Producer artifact)
   - Macro regime axes (macro_market_regime_context from current_decision_cockpit)
   - Polymorphic strategy classification summary (derived from Producer artifact)
   - Focus decision cards summary (mapped to decision_card_v1 actual keys)
   - Truthful capability coverage & authority matrix (Producer-derived rows + explicit static descriptions)

2. data/technical_structure_index.json (dashboard_technical_structure_index/v1)
   - Compact per-ticker technical, market-structure (BOS/CHoCH/swings), breakout V3,
     confirmation/invalidation boundaries, active setup tags, strategy classifications,
     and sector/market relative momentum for fast browser filtering and dossier enrichment.

Analytical integrity & public safety:
- Reflects only what the Producer actually produces; never invents thresholds or splits.
- Never fabricates values, scores, probabilities, forecasts, or target prices.
- Never substitutes missing values with zero; missing emits null + UNAVAILABLE + reason.
- Fails closed (non-zero exit) when any required source is missing, lacks a session field,
  or mismatches the target session.
- Preserves provenance (source artifact identity, as_of_session, generated_at, method, usability).
- Rejects forbidden private or execution-grade keys recursively before writing.
- Never embeds local filesystem paths or private portfolio holdings.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SUMMARY_CONTRACT = "dashboard_capability_sync_summary/v1"
INDEX_CONTRACT = "dashboard_technical_structure_index/v1"
SCHEMA_VERSION = "1.0.0"

REQUIRED_SOURCES = frozenset({
    "momentum",
    "structure",
    "setups",
    "bounds",
    "descriptive",
    "sector",
    "strategy",
    "cockpit",
})

PRODUCER_RSI_ZONES: tuple[str, ...] = ("OVERBOUGHT", "NEUTRAL", "OVERSOLD")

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

STATIC_ROW_COVERAGE_LABEL = "Mô tả tĩnh (không phải số liệu Producer)"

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
    {"key": "rsi14", "label_vi": "RSI (14 phiên)", "short_vi": "RSI14", "unit": "điểm", "family": "TECHNICAL_MOMENTUM", "authority_tier": "NON_VOTING", "tooltip_vi": "Chỉ số sức mạnh tương đối Wilder 14 phiên (thang 0–100; ≥70 quá mua OVERBOUGHT, ≤30 quá bán OVERSOLD, giữa là trung tính NEUTRAL theo đúng phân vùng Producer). Chỉ là phép đo, không phải tín hiệu mua/bán độc lập."},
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


class MissingRequiredSourcesError(RuntimeError):
    """Raised when one or more required Producer sources are missing or fail session validation."""

    def __init__(self, missing_sources: dict[str, str]) -> None:
        self.missing_sources = dict(missing_sources)
        summary = ", ".join(f"{k}={v}" for k, v in sorted(self.missing_sources.items()))
        super().__init__(f"Required Producer sources unavailable or invalid: {summary}")


def _round_num(value: Any, digits: int = 4) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if value != value or value in (float("inf"), float("-inf")):
        return None
    return round(float(value), digits)


def _int_or_none(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value


def _safe_load_json(path: Path) -> dict[str, Any] | None:
    if not path.is_file():
        return None
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    return data if isinstance(data, dict) else None


def _artifact_session(payload: dict[str, Any]) -> str | None:
    for key in ("as_of_session", "session", "target_session"):
        val = payload.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


def _artifact_generated_at(payload: dict[str, Any]) -> str | None:
    for key in ("generated_at", "requested_at", "produced_at", "created_at", "updated_at"):
        val = payload.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


def _artifact_method(payload: dict[str, Any]) -> str | None:
    for key in ("method", "methodology", "rule", "contract_version"):
        val = payload.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return None


def _artifact_reporting_period(payload: dict[str, Any]) -> str | None:
    for key in ("reporting_period", "period", "window"):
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
    meta: dict[str, Any] = {
        "available": False,
        "session": None,
        "artifact_identity": None,
        "contract_version": None,
        "generated_at": None,
        "method": None,
        "reporting_period": None,
        "source_file": path.name,
        "reason": "FILE_NOT_FOUND",
    }
    if not path.is_file():
        return None, meta
    try:
        raw_obj = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError):
        meta["reason"] = "INVALID_JSON"
        return None, meta
    if not isinstance(raw_obj, dict):
        meta["reason"] = "INVALID_JSON_OBJECT"
        return None, meta
    payload = raw_obj
    found_session = _artifact_session(payload)
    meta["session"] = found_session
    meta["artifact_identity"] = (
        payload.get("artifact_identity")
        or payload.get("projection_identity")
        or payload.get("canonical_decision_packet_identity")
    )
    cv = payload.get("contract_version")
    meta["contract_version"] = cv.strip() if isinstance(cv, str) and cv.strip() else None
    meta["generated_at"] = _artifact_generated_at(payload)
    meta["method"] = _artifact_method(payload)
    meta["reporting_period"] = _artifact_reporting_period(payload)
    if not found_session:
        meta["reason"] = "MISSING_SESSION_FIELD"
        return None, meta
    if found_session != expected_session:
        meta["reason"] = f"SESSION_MISMATCH:{found_session}!={expected_session}"
        return None, meta
    meta["available"] = True
    meta["reason"] = "OK"
    return payload, meta


def _build_panel_provenance(
    source_keys: tuple[str, ...],
    sources_meta: dict[str, dict[str, Any]],
    *,
    default_method: str,
    bundle_generated_at: str,
    usability: str,
    reporting_period: str | None = None,
) -> dict[str, Any]:
    entries: list[dict[str, Any]] = []
    identities: list[str] = []
    sessions: list[str] = []
    methods: list[str] = []
    source_gen_times: list[str] = []
    source_periods: list[str] = []
    for key in source_keys:
        sm = sources_meta.get(key) or {}
        entry = {
            "key": key,
            "available": bool(sm.get("available")),
            "artifact_identity": sm.get("artifact_identity"),
            "session": sm.get("session"),
            "generated_at": sm.get("generated_at"),
            "method": sm.get("method"),
            "source_file": sm.get("source_file"),
            "reason": sm.get("reason"),
        }
        entries.append(entry)
        if entry["available"]:
            if isinstance(entry["artifact_identity"], str) and entry["artifact_identity"]:
                identities.append(entry["artifact_identity"])
            if isinstance(entry["session"], str) and entry["session"]:
                sessions.append(entry["session"])
            if isinstance(entry["method"], str) and entry["method"] and entry["method"] not in methods:
                methods.append(entry["method"])
            if isinstance(entry["generated_at"], str) and entry["generated_at"] and entry["generated_at"] not in source_gen_times:
                source_gen_times.append(entry["generated_at"])
            rp = sm.get("reporting_period")
            if isinstance(rp, str) and rp and rp not in source_periods:
                source_periods.append(rp)

    unique_sessions = sorted(set(sessions))
    panel_session = unique_sessions[0] if len(unique_sessions) == 1 else None
    source_identity = ", ".join(identities) if identities else None
    source_generated_at = source_gen_times[0] if len(source_gen_times) == 1 else (", ".join(source_gen_times) if source_gen_times else None)
    resolved_method = " + ".join(methods) if methods else default_method
    resolved_period = (
        reporting_period
        or (source_periods[0] if source_periods else None)
        or (f"Phiên hoàn tất {panel_session}" if panel_session else None)
    )
    return {
        "as_of_session": panel_session,
        "reporting_period": resolved_period,
        "source_artifact_identity": source_identity,
        "source_artifacts": entries,
        "source_generated_at": source_generated_at,
        "generated_at": source_generated_at or bundle_generated_at,
        "bundle_generated_at": bundle_generated_at,
        "method": resolved_method,
        "usability": usability,
    }


def _extract_macro_regime(
    cockpit: dict[str, Any] | None,
    sources_meta: dict[str, dict[str, Any]],
    bundle_generated_at: str,
) -> dict[str, Any]:
    if not cockpit:
        reason = (sources_meta.get("cockpit") or {}).get("reason") or "COCKPIT_NOT_AVAILABLE"
        return {
            "status": "UNAVAILABLE",
            "reason": reason,
            "overall_state": None,
            "meaning": None,
            "supporting_axes": [],
            "restrictive_axes": [],
            "unavailable_axes": [],
            "domestic_outcome": None,
            "axes": [],
            "provenance": _build_panel_provenance(
                ("cockpit",),
                sources_meta,
                default_method="macro_market_regime_context",
                bundle_generated_at=bundle_generated_at,
                usability="UNAVAILABLE",
            ),
        }
    mr = cockpit.get("macro_market_regime_context")
    if not isinstance(mr, dict):
        return {
            "status": "UNAVAILABLE",
            "reason": "MACRO_REGIME_MISSING",
            "overall_state": None,
            "meaning": None,
            "supporting_axes": [],
            "restrictive_axes": [],
            "unavailable_axes": [],
            "domestic_outcome": None,
            "axes": [],
            "provenance": _build_panel_provenance(
                ("cockpit",),
                sources_meta,
                default_method="macro_market_regime_context",
                bundle_generated_at=bundle_generated_at,
                usability="UNAVAILABLE",
            ),
        }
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
    mr_method = (
        (mr.get("contract_version") if isinstance(mr.get("contract_version"), str) else None)
        or (mr.get("methodology") if isinstance(mr.get("methodology"), str) else None)
        or "macro_market_regime_context"
    )
    prov = _build_panel_provenance(
        ("cockpit",),
        sources_meta,
        default_method=mr_method,
        bundle_generated_at=bundle_generated_at,
        usability="SCOPED_RESEARCH_INDEPENDENT_AXES_NO_EQUITY_FORECAST",
    )
    if mr_method and mr_method != "macro_market_regime_context":
        prov["method"] = mr_method
    return {
        "status": "AVAILABLE",
        "reason": None,
        "overall_state": regime.get("state") or "UNKNOWN",
        "meaning": regime.get("meaning") or "Bối cảnh mô tả độc lập từng trục; không dự báo cổ phiếu.",
        "supporting_axes": list(regime.get("supporting_axes") or []),
        "restrictive_axes": list(regime.get("restrictive_axes") or []),
        "unavailable_axes": list(regime.get("unavailable_axes") or []),
        "domestic_outcome": domestic.get("outcome"),
        "axes": axes,
        "provenance": prov,
    }


def _extract_focus_decision_cards(
    cockpit: dict[str, Any] | None,
    sources_meta: dict[str, dict[str, Any]],
    bundle_generated_at: str,
) -> dict[str, Any]:
    if not cockpit:
        reason = (sources_meta.get("cockpit") or {}).get("reason") or "COCKPIT_NOT_AVAILABLE"
        return {
            "status": "UNAVAILABLE",
            "reason": reason,
            "card_count": None,
            "cards": None,
            "provenance": _build_panel_provenance(
                ("cockpit",),
                sources_meta,
                default_method="decision_card_v1",
                bundle_generated_at=bundle_generated_at,
                usability="UNAVAILABLE",
            ),
        }
    dc1 = cockpit.get("decision_card_v1")
    if not isinstance(dc1, dict):
        return {
            "status": "UNAVAILABLE",
            "reason": "DECISION_CARD_V1_MISSING",
            "card_count": None,
            "cards": None,
            "provenance": _build_panel_provenance(
                ("cockpit",),
                sources_meta,
                default_method="decision_card_v1",
                bundle_generated_at=bundle_generated_at,
                usability="UNAVAILABLE",
            ),
        }
    cards: list[dict[str, Any]] = []
    for ticker, card in sorted(dc1.items()):
        if not isinstance(card, dict):
            continue
        setup = card.get("setup") if isinstance(card.get("setup"), dict) else {}
        setup_struct = setup.get("structure") if isinstance(setup.get("structure"), dict) else {}
        setup_confirm = setup.get("confirmation") if isinstance(setup.get("confirmation"), dict) else {}
        catalyst = card.get("catalyst") if isinstance(card.get("catalyst"), dict) else {}
        entry_trigger = card.get("entry_trigger") if isinstance(card.get("entry_trigger"), dict) else {}
        invalidation = card.get("invalidation") if isinstance(card.get("invalidation"), dict) else {}
        fundamental = card.get("fundamental") if isinstance(card.get("fundamental"), dict) else {}
        valuation = card.get("valuation") if isinstance(card.get("valuation"), dict) else {}
        val_ctx = valuation.get("context") if isinstance(valuation.get("context"), dict) else {}
        ev_qual = card.get("evidence_quality") if isinstance(card.get("evidence_quality"), dict) else {}
        ev_coh = ev_qual.get("evidence_axis_coherence") if isinstance(ev_qual.get("evidence_axis_coherence"), dict) else {}
        change_view = card.get("what_would_change_the_view") if isinstance(card.get("what_would_change_the_view"), dict) else {}
        brief_trans = change_view.get("daily_brief_transition") if isinstance(change_view.get("daily_brief_transition"), dict) else {}

        cards.append({
            "ticker": ticker,
            "contract_version": card.get("contract_version"),
            "verdict": card.get("verdict"),
            "posture_condition_class": card.get("posture_condition_class"),
            "research_action_policy_version": card.get("research_action_policy_version"),
            "tactical_phase": setup.get("tactical_phase"),
            "structure_state": setup_struct.get("state"),
            "confirmation_state": setup_confirm.get("state"),
            "trigger_state": entry_trigger.get("trigger_state"),
            "trigger_type": entry_trigger.get("trigger_type"),
            "trigger_level": _round_num(entry_trigger.get("trigger_level"), 2),
            "invalidation_level": _round_num(invalidation.get("invalidation_level"), 2),
            "fundamental_composite_state": fundamental.get("financial_composite_state"),
            "valuation_status": val_ctx.get("status"),
            "evidence_class": ev_qual.get("current_research_evidence_class"),
            "evidence_coherence_state": ev_coh.get("state"),
            "active_catalyst_count": _int_or_none(catalyst.get("active_catalyst_count")),
            "active_risk_count": _int_or_none(catalyst.get("active_risk_count")),
            "catalyst_fitness": catalyst.get("fitness"),
            "catalyst_state": catalyst.get("state"),
            "catalyst_evidence_session": catalyst.get("evidence_session"),
            "transition": brief_trans.get("transition"),
            "why_now": change_view.get("why_now"),
        })
    prov = _build_panel_provenance(
        ("cockpit",),
        sources_meta,
        default_method="decision_card_v1",
        bundle_generated_at=bundle_generated_at,
        usability="SCOPED_RESEARCH_NOT_EXECUTION_INSTRUCTION",
    )
    prov["method"] = "decision_card_v1"
    return {
        "status": "AVAILABLE",
        "reason": None,
        "card_count": len(cards),
        "cards": cards,
        "provenance": prov,
    }


def _extract_sector_leadership(
    sector_payload: dict[str, Any] | None,
    sources_meta: dict[str, dict[str, Any]],
    bundle_generated_at: str,
) -> dict[str, Any]:
    if not sector_payload:
        reason = (sources_meta.get("sector") or {}).get("reason") or "SECTOR_ARTIFACT_UNAVAILABLE"
        return {
            "status": "UNAVAILABLE",
            "reason": reason,
            "group_count": None,
            "market": None,
            "groups": [],
            "provenance": _build_panel_provenance(
                ("sector",),
                sources_meta,
                default_method="current_market_sector_leadership_context/v1",
                bundle_generated_at=bundle_generated_at,
                usability="UNAVAILABLE",
            ),
        }
    market = sector_payload.get("market") or {}
    groups_raw = (sector_payload.get("groups") or {}).get("records") or {}
    groups: list[dict[str, Any]] = []
    for _, g in groups_raw.items():
        if not isinstance(g, dict):
            continue
        trend_part = g.get("trend_participation") or {}
        groups.append({
            "sector_name": g.get("group_identity") or "Khác",
            "universe_member_count": _int_or_none(g.get("universe_member_count")),
            "observed_count": _int_or_none(g.get("exact_session_observed_count")),
            "advancing": _int_or_none(g.get("advancing")),
            "declining": _int_or_none(g.get("declining")),
            "unchanged": _int_or_none(g.get("unchanged")),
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
    groups.sort(key=lambda r: (-(r["advance_ratio"] if r["advance_ratio"] is not None else -1.0), -(r["observed_count"] if r["observed_count"] is not None else -1), r["sector_name"]))
    market_rule = market.get("breadth_state_rule") or {}
    return {
        "status": "AVAILABLE",
        "reason": None,
        "group_count": len(groups),
        "market": {
            "advancing": _int_or_none(market.get("advancing")),
            "declining": _int_or_none(market.get("declining")),
            "unchanged": _int_or_none(market.get("unchanged")),
            "advance_ratio": _round_num(market.get("advance_ratio"), 4),
            "decline_ratio": _round_num(market.get("decline_ratio"), 4),
            "breadth_coverage_ratio": _round_num(market.get("breadth_coverage_ratio"), 4),
            "positive_momentum_ratio": _round_num(market_rule.get("positive_momentum_ratio"), 4),
            "negative_momentum_ratio": _round_num(market_rule.get("negative_momentum_ratio"), 4),
            "above_ma20_ratio": _round_num(market_rule.get("trend_above_ma20_ratio"), 4),
            "breadth_state": market.get("breadth_state") or market_rule.get("rule"),
        },
        "groups": groups,
        "provenance": _build_panel_provenance(
            ("sector",),
            sources_meta,
            default_method="current_market_sector_leadership_context/v1",
            bundle_generated_at=bundle_generated_at,
            usability="SCOPED_RESEARCH_DESCRIPTIVE_SECTOR_BREADTH",
        ),
    }


def _static_matrix_row(domain: str, note_vi: str) -> dict[str, Any]:
    return {
        "domain": domain,
        "is_producer_derived": False,
        "source_artifact_key": None,
        "source_artifact_identity": None,
        "method": None,
        "generated_at": None,
        "status": "STATIC_DESCRIPTION",
        "authority": "STATIC_DESCRIPTION",
        "session": None,
        "coverage": STATIC_ROW_COVERAGE_LABEL,
        "note_vi": note_vi,
    }


def _build_capability_matrix(
    sources: dict[str, dict[str, Any]],
    tech_pulse: dict[str, Any],
    strategy_summary: dict[str, Any],
    sector_data: dict[str, Any],
    macro_regime: dict[str, Any],
    bundle_generated_at: str,
) -> list[dict[str, Any]]:
    def _src_row(
        *,
        domain: str,
        source_key: str,
        available: bool,
        authority: str,
        coverage: str,
        note_vi: str,
        default_method: str,
    ) -> dict[str, Any]:
        sm = sources.get(source_key) or {}
        return {
            "domain": domain,
            "is_producer_derived": True,
            "source_artifact_key": source_key,
            "source_artifact_identity": sm.get("artifact_identity") if available else None,
            "method": (sm.get("method") or default_method) if available else None,
            "generated_at": (sm.get("generated_at") or bundle_generated_at) if available else None,
            "status": "ACTIVE_CURRENT" if available else "UNAVAILABLE",
            "authority": authority if available else "UNAVAILABLE",
            "session": sm.get("session") if available else None,
            "coverage": coverage if available else "Chưa có dữ liệu",
            "note_vi": note_vi if available else f"Chưa có dữ liệu từ nguồn Producer ({sm.get('reason') or 'UNAVAILABLE'}).",
        }

    # 1. Sector leadership (Producer: sector)
    sec_ok = sector_data.get("status") == "AVAILABLE" and sector_data.get("group_count") is not None
    sec_cov = f"{sector_data['group_count']} nhóm ngành · Độ rộng toàn thị trường từ Producer" if sec_ok else "Chưa có dữ liệu"

    # 2. Macro regime (Producer: cockpit.macro_market_regime_context)
    mr_ok = macro_regime.get("status") == "AVAILABLE"
    mr_axes = macro_regime.get("axes") or []
    mr_known = sum(1 for a in mr_axes if a.get("state") not in (None, "UNKNOWN", "UNAVAILABLE"))
    mr_cov = (
        f"{len(mr_axes)} trục chế độ vĩ mô ({mr_known} trục có trạng thái, {len(mr_axes) - mr_known} trục chưa xác định)"
        if mr_ok
        else "Chưa có dữ liệu"
    )

    # 3. Technical momentum (Producer: momentum)
    mom_ok = sources["momentum"]["available"] and tech_pulse.get("eligible_count") is not None and tech_pulse.get("momentum_record_count") is not None
    mom_cov = f"{tech_pulse['eligible_count']}/{tech_pulse['momentum_record_count']} mã đủ lịch sử" if mom_ok else "Chưa có dữ liệu"

    # 4. Market structure (Producer: structure)
    struct_ok = sources["structure"]["available"] and tech_pulse.get("structure_eligible_count") is not None and tech_pulse.get("structure_record_count") is not None
    struct_cov = f"{tech_pulse['structure_eligible_count']}/{tech_pulse['structure_record_count']} mã đủ điều kiện cấu trúc" if struct_ok else "Chưa có dữ liệu"

    # 5. Setup tags (Producer: setups)
    setups_ok = sources["setups"]["available"] and tech_pulse.get("setups_active_ticker_count") is not None and tech_pulse.get("setups_record_count") is not None
    setups_tag_n = len(tech_pulse.get("setup_tag_counts") or {}) if setups_ok else 0
    setups_cov = f"{tech_pulse['setups_active_ticker_count']}/{tech_pulse['setups_record_count']} mã có nhãn ({setups_tag_n} loại nhãn)" if setups_ok else "Chưa có dữ liệu"

    def _cnt_text(v: Any) -> str:
        return str(v) if isinstance(v, int) and not isinstance(v, bool) else "Chưa có dữ liệu"

    # 6. Tactical boundaries (Producer: bounds)
    br = tech_pulse.get("boundary_readiness") or {}
    bounds_ok = sources["bounds"]["available"] and br.get("status") == "AVAILABLE"
    bounds_cov = (
        f"Xác nhận sẵn sàng: {_cnt_text(br.get('confirmation_ready'))} (có điều kiện: {_cnt_text(br.get('confirmation_conditional'))}) · "
        f"Vô hiệu sẵn sàng: {_cnt_text(br.get('invalidation_ready'))} (có điều kiện: {_cnt_text(br.get('invalidation_conditional'))})"
        if bounds_ok
        else "Chưa có dữ liệu"
    )

    # 7. Polymorphic strategies (Producer: strategy)
    strat_ok = sources["strategy"]["available"] and strategy_summary.get("status") == "AVAILABLE"
    strat_n = len(strategy_summary.get("strategies") or []) if strat_ok else 0
    strat_cov = (
        f"{strategy_summary['any_strategy_eligible']}/{strategy_summary['total_universe']} mã đạt ít nhất 1 chiến lược ({strat_n} chiến lược)"
        if strat_ok
        else "Chưa có dữ liệu"
    )

    return [
        _src_row(
            domain="Thị trường, Độ rộng & Luân chuyển ngành",
            source_key="sector",
            available=sec_ok,
            authority="SCOPED_RESEARCH",
            coverage=sec_cov,
            note_vi="Trực tiếp từ Producer current_market_sector_leadership_context; mô tả độ rộng và động lượng theo nhóm ngành đúng phiên.",
            default_method="current_market_sector_leadership_context/v1",
        ),
        _src_row(
            domain="Vĩ mô & Chế độ thị trường (Macro Regime)",
            source_key="cockpit",
            available=mr_ok,
            authority="SCOPED_RESEARCH",
            coverage=mr_cov,
            note_vi="Các trục vĩ mô được đánh giá độc lập từ current_decision_cockpit; trục thiếu nguồn chính thức hiển thị Chưa xác định.",
            default_method="macro_market_regime_context",
        ),
        _src_row(
            domain="Chỉ báo kỹ thuật (MA20/50/100/200, RSI14, MACD, Động lượng, Biến động)",
            source_key="momentum",
            available=mom_ok,
            authority="NON_VOTING",
            coverage=mom_cov,
            note_vi="Đồng bộ trực tiếp từ Producer tactical_momentum_context; giữ nguyên phân vùng RSI (OVERBOUGHT/NEUTRAL/OVERSOLD) của Producer.",
            default_method="tactical_momentum_context/v1",
        ),
        _src_row(
            domain="Cấu trúc thị trường (BOS/CHoCH, Đỉnh-Đáy, Nền giá & Breakout V3)",
            source_key="structure",
            available=struct_ok,
            authority="NON_VOTING",
            coverage=struct_cov,
            note_vi="Suy luận tất định từ giá đóng cửa theo Producer market_structure_breakout_v3_projection; không phải bằng chứng dòng tiền tổ chức.",
            default_method="market_structure_breakout_v3_projection/v1",
        ),
        _src_row(
            domain="Nhãn mẫu hình chiến thuật (Setup Tags)",
            source_key="setups",
            available=setups_ok,
            authority="NON_VOTING",
            coverage=setups_cov,
            note_vi="Đồng bộ trực tiếp từ Producer tactical_setup_tags; các nhãn kỹ thuật mang tính mô tả điều kiện đồng thời.",
            default_method="tactical_setup_tags/v1",
        ),
        _src_row(
            domain="Chiến thuật, Ngưỡng xác nhận & Vô hiệu",
            source_key="bounds",
            available=bounds_ok,
            authority="SCOPED_RESEARCH",
            coverage=bounds_cov,
            note_vi="Đồng bộ trực tiếp từ Producer tactical_confirmation_invalidation_boundaries; phục vụ kiểm chứng giả thuyết, không phải lệnh giao dịch.",
            default_method="tactical_confirmation_invalidation_boundaries/v1",
        ),
        _src_row(
            domain="Phân loại chiến lược đa hình",
            source_key="strategy",
            available=strat_ok,
            authority="SCOPED_RESEARCH",
            coverage=strat_cov,
            note_vi="Đồng bộ trực tiếp từ Producer polymorphic_current_strategy_classification; phân tách chiến lược ngắn hạn và trung/dài hạn.",
            default_method="polymorphic_current_strategy_classification/v1",
        ),
        _static_matrix_row(
            domain="Phân tích cơ bản (BCTC, Biên lợi nhuận, ROE/ROA, Đòn bẩy, Dòng tiền)",
            note_vi="Xem trực tiếp trên Hồ sơ cổ phiếu theo từng kỳ BCTC đủ điều kiện; bảng đồng bộ này không tự tổng hợp số liệu BCTC.",
        ),
        _static_matrix_row(
            domain="Định giá tương đối (P/E, P/B, P/S, EV/EBITDA, EV/Sales, Vốn hóa)",
            note_vi="Xem trên Hồ sơ cổ phiếu và Bảng phân tích theo từng phương pháp đủ điều kiện; không tự suy diễn giá mục tiêu.",
        ),
        _static_matrix_row(
            domain="Định giá nội tại (DCF/FCFF/DDM/Reverse Valuation)",
            note_vi="Chưa phát hành ở tầng Producer do chưa có bộ giả định chiết khấu và tăng trưởng dài hạn được phê duyệt.",
        ),
        _static_matrix_row(
            domain="Sự kiện doanh nghiệp, Cổ tức, Pha loãng & Hệ số điều chỉnh (CA)",
            note_vi="Bối cảnh sự kiện và vốn cổ đông hiển thị trong Hồ sơ cổ phiếu; chuỗi hệ số điều chỉnh lịch sử và PIT chưa được cấp thẩm quyền.",
        ),
        _static_matrix_row(
            domain="Mẫu hình nến (Candlestick) & Dòng tiền ngoại",
            note_vi="Tài nguyên bổ trợ nằm ngoài gói đồng bộ này; trạng thái độ mới được kiểm tra riêng tại từng màn hình tiêu thụ.",
        ),
        _static_matrix_row(
            domain="Chỉ báo tâm lý Fear & Greed & Thanh khoản thực thi lệnh",
            note_vi="Không nằm trong phạm vi phát hành của Producer; quy mô vị thế và thực thi lệnh bị chặn theo ranh giới thẩm quyền.",
        ),
    ]


def build_capability_sync_payloads(
    *,
    session: str,
    retained_evidence_root: Path,
    runtime_root: Path,
    strict_required: bool = True,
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

    if strict_required:
        missing_required = {
            key: sources_meta[key]["reason"]
            for key in sorted(REQUIRED_SOURCES)
            if not sources_meta[key]["available"]
        }
        if missing_required:
            raise MissingRequiredSourcesError(missing_required)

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

    ma_breadth_raw = {k: {"above": 0, "total": 0} for k in ("ma20", "ma50", "ma100", "ma200")}
    rsi_zones_counter: Counter[str] = Counter()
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
    setups_active_ticker_count = 0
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

        # 2. Tactical Momentum (MA20/50/100/200, RSI14, RSI zone as produced, RSI div, MACD)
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
                        ma_breadth_raw[f"ma{period}"]["total"] += 1
                        if above:
                            ma_breadth_raw[f"ma{period}"]["above"] += 1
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
                rsi_zone = rsi.get("zone")
                if isinstance(rsi_zone, str) and rsi_zone.strip():
                    zone_clean = rsi_zone.strip()
                    row["rsi_zone"] = zone_clean
                    rsi_zones_counter[zone_clean] += 1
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
            setups_active_ticker_count += 1
            row["setups"] = active_setups
            for tag in active_setups:
                setup_tag_counts[tag] += 1

        # 5. Confirmation & Invalidation Boundaries
        brec = bounds_records.get(ticker) or {}
        cb = brec.get("confirmation_boundary") or {}
        ib = brec.get("technical_invalidation_boundary") or {}
        cb_status = cb.get("status")
        ib_status = ib.get("status")
        if isinstance(cb_status, str) and cb_status:
            confirm_status_counts[cb_status] += 1
            if cb_status != "UNAVAILABLE":
                row["confirm_status"] = cb_status
        cb_val = _round_num(cb.get("value") if cb.get("value") is not None else cb.get("baseline_value"), 2)
        if cb_val is not None:
            row["confirm_val"] = cb_val
        if isinstance(cb.get("comparison_operator"), str):
            row["confirm_op"] = cb["comparison_operator"]

        if isinstance(ib_status, str) and ib_status:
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

    generated_at = datetime.now(timezone.utc).isoformat()

    sector_data = _extract_sector_leadership(loaded["sector"], sources_meta, generated_at)
    macro_regime = _extract_macro_regime(loaded["cockpit"], sources_meta, generated_at)
    focus_cards = _extract_focus_decision_cards(loaded["cockpit"], sources_meta, generated_at)

    mom_avail = sources_meta["momentum"]["available"]
    struct_avail = sources_meta["structure"]["available"]
    setups_avail = sources_meta["setups"]["available"]
    bounds_avail = sources_meta["bounds"]["available"]

    ma_breadth: dict[str, dict[str, Any]] | None
    if mom_avail:
        ma_breadth = {}
        for k in ("ma20", "ma50", "ma100", "ma200"):
            total_k = ma_breadth_raw[k]["total"]
            if total_k > 0:
                ma_breadth[k] = {"status": "AVAILABLE", "above": ma_breadth_raw[k]["above"], "total": total_k}
            else:
                ma_breadth[k] = {"status": "UNAVAILABLE", "reason": "NO_ELIGIBLE_OBSERVATIONS", "above": None, "total": None}
    else:
        ma_breadth = None

    if mom_avail and sum(rsi_zones_counter.values()) > 0:
        rsi_zones_out: dict[str, int] | None = {z: rsi_zones_counter.get(z, 0) for z in PRODUCER_RSI_ZONES}
        for extra_zone, cnt in sorted(rsi_zones_counter.items()):
            if extra_zone not in rsi_zones_out:
                rsi_zones_out[extra_zone] = cnt
        rsi_zones_status = "AVAILABLE"
        rsi_zones_reason = None
    else:
        rsi_zones_out = None
        rsi_zones_status = "UNAVAILABLE"
        rsi_zones_reason = sources_meta["momentum"]["reason"] if not mom_avail else "NO_PRODUCER_RSI_ZONE_OBSERVATIONS"

    if bounds_avail and (confirm_status_counts or inval_status_counts):
        boundary_readiness: dict[str, Any] = {
            "status": "AVAILABLE",
            "reason": None,
            "confirmation_ready": (
                confirm_status_counts.get("READY", 0) + confirm_status_counts.get("CONFIRMATION_READY", 0)
                if confirm_status_counts
                else None
            ),
            "confirmation_conditional": (
                confirm_status_counts.get("CONDITIONAL", 0)
                if confirm_status_counts
                else None
            ),
            "invalidation_ready": (
                inval_status_counts.get("READY", 0) + inval_status_counts.get("TECHNICAL_INVALIDATION_READY", 0)
                if inval_status_counts
                else None
            ),
            "invalidation_conditional": (
                inval_status_counts.get("CONDITIONAL", 0)
                if inval_status_counts
                else None
            ),
            "confirmation_status_counts": dict(confirm_status_counts) if confirm_status_counts else None,
            "invalidation_status_counts": dict(inval_status_counts) if inval_status_counts else None,
        }
    else:
        boundary_readiness = {
            "status": "UNAVAILABLE",
            "reason": sources_meta["bounds"]["reason"] if not bounds_avail else "NO_BOUNDARY_STATUS_OBSERVATIONS",
            "confirmation_ready": None,
            "confirmation_conditional": None,
            "invalidation_ready": None,
            "invalidation_conditional": None,
            "confirmation_status_counts": None,
            "invalidation_status_counts": None,
        }

    pulse_avail_flags = (mom_avail, struct_avail, setups_avail, bounds_avail)
    if all(pulse_avail_flags):
        pulse_status = "AVAILABLE"
        pulse_reason = None
    elif any(pulse_avail_flags):
        pulse_status = "PARTIAL"
        pulse_reason = ",".join(
            f"{k}:{sources_meta[k]['reason']}"
            for k in ("momentum", "structure", "setups", "bounds")
            if not sources_meta[k]["available"]
        )
    else:
        pulse_status = "UNAVAILABLE"
        pulse_reason = ",".join(
            f"{k}:{sources_meta[k]['reason']}"
            for k in ("momentum", "structure", "setups", "bounds")
        )

    tech_pulse: dict[str, Any] = {
        "status": pulse_status,
        "reason": pulse_reason,
        "momentum_status": "AVAILABLE" if mom_avail else "UNAVAILABLE",
        "momentum_reason": None if mom_avail else sources_meta["momentum"]["reason"],
        "momentum_record_count": len(mom_records) if mom_avail else None,
        "structure_status": "AVAILABLE" if struct_avail else "UNAVAILABLE",
        "structure_reason": None if struct_avail else sources_meta["structure"]["reason"],
        "structure_record_count": len(struct_records) if struct_avail else None,
        "setups_status": "AVAILABLE" if setups_avail else "UNAVAILABLE",
        "setups_reason": None if setups_avail else sources_meta["setups"]["reason"],
        "setups_record_count": len(setup_records) if setups_avail else None,
        "setups_active_ticker_count": setups_active_ticker_count if setups_avail else None,
        "total_universe": len(all_tickers) if all_tickers else None,
        "eligible_count": eligible_mom_count if mom_avail else None,
        "structure_eligible_count": eligible_struct_count if struct_avail else None,
        "indexed_ticker_count": len(tickers_index) if all_tickers else None,
        "ma_breadth": ma_breadth,
        "rsi_zones_status": rsi_zones_status,
        "rsi_zones_reason": rsi_zones_reason,
        "rsi_zones": rsi_zones_out,
        "rsi_divergence": dict(rsi_div_counts) if mom_avail else None,
        "macd_state": dict(macd_counts) if (mom_avail and macd_counts) else None,
        "bos_state": dict(bos_counts) if struct_avail else None,
        "choch_state": dict(choch_counts) if struct_avail else None,
        "structure_state": dict(struct_state_counts) if struct_avail else None,
        "breakout_v3": dict(breakout_counts) if struct_avail else None,
        "base_status": dict(base_counts) if struct_avail else None,
        "setup_tag_counts": dict(setup_tag_counts.most_common(25)) if setups_avail else None,
        "boundary_readiness": boundary_readiness,
        "provenance": _build_panel_provenance(
            ("momentum", "structure", "setups", "bounds"),
            sources_meta,
            default_method="tactical_momentum_context + market_structure_breakout_v3_projection + tactical_setup_tags + tactical_confirmation_invalidation_boundaries",
            bundle_generated_at=generated_at,
            usability="NON_VOTING_DESCRIPTIVE_RESEARCH" if pulse_status != "UNAVAILABLE" else "UNAVAILABLE",
        ),
    }

    strat_avail = sources_meta["strategy"]["available"]
    if strat_avail:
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
        strategy_summary: dict[str, Any] = {
            "status": "AVAILABLE",
            "reason": None,
            "total_universe": len(strat_records),
            "any_strategy_eligible": any_strategy_eligible,
            "state_counts": dict(strategy_state_counts),
            "strategies": strategies_catalog,
            "provenance": _build_panel_provenance(
                ("strategy",),
                sources_meta,
                default_method="polymorphic_current_strategy_classification/v1",
                bundle_generated_at=generated_at,
                usability="SCOPED_RESEARCH_STRATEGY_CLASSIFICATION",
            ),
        }
    else:
        strategy_summary = {
            "status": "UNAVAILABLE",
            "reason": sources_meta["strategy"]["reason"],
            "total_universe": None,
            "any_strategy_eligible": None,
            "state_counts": None,
            "strategies": [],
            "provenance": _build_panel_provenance(
                ("strategy",),
                sources_meta,
                default_method="polymorphic_current_strategy_classification/v1",
                bundle_generated_at=generated_at,
                usability="UNAVAILABLE",
            ),
        }

    coverage_matrix = _build_capability_matrix(
        sources=sources_meta,
        tech_pulse=tech_pulse,
        strategy_summary=strategy_summary,
        sector_data=sector_data,
        macro_regime=macro_regime,
        bundle_generated_at=generated_at,
    )

    summary_provenance = _build_panel_provenance(
        tuple(sorted(paths.keys())),
        sources_meta,
        default_method=SUMMARY_CONTRACT,
        bundle_generated_at=generated_at,
        usability="NON_VOTING_DESCRIPTIVE_RESEARCH",
    )

    index_source_keys = ("descriptive", "momentum", "structure", "setups", "bounds", "strategy", "sector")
    index_provenance = _build_panel_provenance(
        index_source_keys,
        sources_meta,
        default_method=INDEX_CONTRACT,
        bundle_generated_at=generated_at,
        usability="NON_VOTING_DESCRIPTIVE_RESEARCH",
    )

    summary_payload: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "contract_version": SUMMARY_CONTRACT,
        "as_of_session": session,
        "generated_at": generated_at,
        "authority_boundary": AUTHORITY_BOUNDARY,
        "provenance": summary_provenance,
        "source_artifacts": sources_meta,
        "indicator_catalog": INDICATOR_CATALOG,
        "market_breadth_and_regime": {
            "market_breadth": sector_data.get("market"),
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
        "provenance": index_provenance,
        "source_artifacts": {k: sources_meta[k] for k in index_source_keys},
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

    try:
        summary_payload, index_payload = build_capability_sync_payloads(
            session=args.session,
            retained_evidence_root=Path(args.retained_evidence_root),
            runtime_root=Path(args.runtime_root),
            strict_required=True,
        )
    except MissingRequiredSourcesError as exc:
        print(
            json.dumps(
                {
                    "status": "FAILED",
                    "error": "REQUIRED_SOURCES_UNAVAILABLE",
                    "session": args.session,
                    "missing_sources": exc.missing_sources,
                },
                ensure_ascii=False,
            ),
            file=sys.stderr,
        )
        return 2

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
                "sector_groups": summary_payload["sector_leadership"].get("group_count"),
                "strategy_eligible": summary_payload["strategy_summary"].get("any_strategy_eligible"),
                "sources_available": sum(1 for v in summary_payload["source_artifacts"].values() if v["available"]),
                "sources_total": len(summary_payload["source_artifacts"]),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
