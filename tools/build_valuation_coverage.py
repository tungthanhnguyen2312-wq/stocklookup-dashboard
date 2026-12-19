#!/usr/bin/env python3
"""Build public-safe Valuation & Coverage summary and optional compact projection.

Owner rules enforced:
- Count ONLY Producer statuses against the Producer-stated denominator; never
  recompute or estimate any valuation metric.
- Clearly partition OFFICIAL, RESEARCH, PROXY, BLOCKED, MISSING, and NOT_APPLICABLE.
- Missing/unavailable inputs emit status="UNAVAILABLE" and None, never 0.
- Reject forbidden internal/private keys and local filesystem paths before write.
- Never hard-code local machine paths; use CLI arguments or STOCK_LOOKUP_RUNTIME_ROOT.

Supported source artifact paths:
1. Published workspace read-model inside this repository:
     data/workspace_index.json + data/workspace_detail/<A-Z|_>.json
   (workspace_index/v1 thin cards under "cards"; workspace_detail_shard/v1 full cards under
    "tickers", each carrying card.valuation.method_diagnostics projected from
    integrated_decision_v1.valuation_methods). An unreadable populated read model exits 3
    after writing an UNAVAILABLE summary with WORKSPACE_DETAIL_SCHEMA_INCOMPATIBLE.
2. Producer retained-evidence artifacts (via --integrated-decision or
   --retained-evidence-root / STOCK_LOOKUP_RUNTIME_ROOT):
     operations-review/integrated-investment-decision-product-v1-<YYYYMMDD>/integrated_decision_v1_artifact.json
     operations-review/market-close-intelligence-v1-<YYYYMMDD>/market_close_intelligence_artifact.json
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import math
import os
import re
import sys
from pathlib import Path
from typing import Any, Mapping

CONTRACT_VERSION = "dashboard_valuation_coverage_summary/v1"
PROJECTION_CONTRACT_VERSION = "dashboard_valuation_methods_projection/v1"
# 1.1.0: adds metrics[].research_eligible_no_value (additive only; existing fields unchanged).
SCHEMA_VERSION = "1.1.0"

# Producer read-model contracts (stocklookup-engine workspace_public_read_model and the LOCAL
# private Owner surface write the same shapes): the index lists thin cards under "cards"; each
# detail shard lists full per-ticker cards under "tickers".
WORKSPACE_INDEX_CONTRACT_VERSION = "workspace_index/v1"
WORKSPACE_SHARD_CONTRACT_VERSION = "workspace_detail_shard/v1"
EXIT_WORKSPACE_SCHEMA_INCOMPATIBLE = 3
WORKSPACE_SCHEMA_INCOMPATIBLE_REASON = "WORKSPACE_DETAIL_SCHEMA_INCOMPATIBLE"


class WorkspaceSchemaError(ValueError):
    """A populated workspace read model that this reader cannot consume.

    Raised instead of silently counting zero tickers, so a Producer/Dashboard contract
    mismatch can never publish a successful-looking ``UNAVAILABLE / 0`` summary.
    """

PUBLICATION_SURFACE_PUBLIC = "PUBLIC"
PUBLICATION_SURFACE_LOCAL = "LOCAL"
PUBLIC_STATUS_ONLY_NOTE = (
    "Số liệu chi tiết chỉ hiển thị trong bản nghiên cứu riêng (giới hạn quyền dữ liệu nguồn)"
)


def normalize_publication_surface(raw: Any = None) -> str:
    """Normalize publication surface flag; missing or unknown fails safe to PUBLIC."""
    candidate = raw
    if candidate is None:
        candidate = os.environ.get("STOCK_LOOKUP_PUBLICATION_SURFACE")
    if isinstance(candidate, str) and candidate.strip().upper() == PUBLICATION_SURFACE_LOCAL:
        return PUBLICATION_SURFACE_LOCAL
    return PUBLICATION_SURFACE_PUBLIC

CORE_METHOD_ORDER = (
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
)

# Minimal, size-conscious field allowlist for per-ticker valuation_methods projection.
PROJECTION_METHOD_FIELDS = (
    "method_id",
    "value",
    "value_redacted_for_public",
    "value_available",
    "status",
    "applicability",
    "source_status",
    "p3f_method_status",
    "availability_state",
    "tier",
    "authority_tier",
    "authority",
    "source_tier",
    "evidence_tier",
    "research_tier",
    "usability",
    "source",
    "as_of_session",
    "session",
    "price_date",
    "as_of_date",
    "reporting_period",
    "period_basis",
    "denominator_metric",
    "denominator_period_semantics",
    "statement_scope",
    "share_basis",
    "earnings_definition",
    "equity_definition",
    "transcription_basis",
    "review_status",
    "distribution_status",
    "blocker_reason_codes",
    "reason_codes",
    "limitations",
)

RESEARCH_MARKERS = frozenset({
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
})

PROXY_MARKERS = frozenset({
    "PROXY",
    "RESEARCH_PROXY",
    "READY_RESEARCH_PROXY",
    "NON_AUTHORITATIVE_RESEARCH_PROXY",
    "DERIVED_PROXY",
    "CURRENT_SHARE_RESEARCH_PROXY",
    "PROVIDER_VALUATION_PROXY",
})

OFFICIAL_MARKERS = frozenset({
    "OFFICIAL",
    "OFFICIAL_QUALIFIED",
    "OFFICIAL_AUDITED",
    "OFFICIAL_REVIEWED",
    "OFFICIAL_FILING",
    "OFFICIAL_EXCHANGE",
    "EXACT_OR_QUALIFIED",
})

BLOCKED_STATUSES = frozenset({
    "INPUT_BLOCKED",
    "BLOCKED",
    "VALUATION_BLOCKED",
    "PE_NOT_MEANINGFUL",
    "PB_NOT_MEANINGFUL",
    "PS_NOT_MEANINGFUL",
    "EV_EBITDA_NOT_MEANINGFUL",
})

MISSING_STATUSES = frozenset({
    "UNAVAILABLE",
    "NOT_AVAILABLE",
    "MISSING",
    "INSUFFICIENT_DATA",
})

FORBIDDEN_PUBLIC_KEYS = frozenset({
    "source_path",
    "file_path",
    "absolute_path",
    "local_path",
    "db_path",
    "api_key",
    "token",
    "secret",
    "password",
    "credentials",
})

LOCAL_PATH_PATTERNS = (
    re.compile(r"[A-Za-z]:\\"),
    re.compile(r"(?:^|\s)/(?:Users|home|root|var/lib|opt|mnt)/"),
)


def _norm_str(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip()


def _is_finite_number(value: Any) -> bool:
    return not isinstance(value, bool) and isinstance(value, (int, float)) and math.isfinite(value)


#: Projection fields whose string values are period/date/session metadata (digits are legitimate).
PERIOD_METADATA_FIELDS = frozenset({
    "as_of_session", "session", "price_date", "as_of_date", "reporting_period", "period_basis",
})
#: Producer field-level distribution projections that withhold a value on the surface.
WITHHELD_DISTRIBUTION_STATUSES = frozenset({"STATUS_ONLY", "DENY"})
_NUMERIC_TEXT_RE = re.compile(r"[+-]?(?:\d+(?:[.,\s]\d+)*|[.,]\d+)(?:[eE][+-]?\d+)?")


def _is_numeric_text(value: Any) -> bool:
    """True for a string that encodes a number (``"1.2"``, ``"1,202"``, ``" 12.4 % "``, ``"1.2x"``)."""
    if not isinstance(value, str):
        return False
    text = value.strip().rstrip("%xX\u00d7").strip()
    if text.lower() in {"nan", "inf", "+inf", "-inf", "infinity", "-infinity"}:
        return True
    return bool(_NUMERIC_TEXT_RE.fullmatch(text))


def _collect_reason_codes(record: Mapping[str, Any]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []

    def add(item: Any) -> None:
        s = _norm_str(item)
        if s and s not in seen:
            seen.add(s)
            out.append(s)

    for key in ("blocker_reason_codes", "reason_codes", "reasons", "missing_reason_codes"):
        val = record.get(key)
        if isinstance(val, list):
            for entry in val:
                add(entry)
    for key in ("reason", "blocker_reason"):
        val = record.get(key)
        if isinstance(val, str):
            add(val)
    return out


def _collect_tier_tokens(method_id: str, record: Mapping[str, Any]) -> list[str]:
    tokens: list[str] = []
    for key in (
        "tier",
        "authority_tier",
        "authority",
        "source_tier",
        "evidence_tier",
        "research_tier",
        "usability",
        "transcription_basis",
        "review_status",
        "source_status",
        "status",
        "p3f_method_status",
        "availability_state",
        "share_basis",
    ):
        s = _norm_str(record.get(key))
        if s:
            tokens.append(s.upper())
    limitations = record.get("limitations")
    if isinstance(limitations, list):
        for lim in limitations:
            s = _norm_str(lim)
            if s:
                tokens.append(s.upper())
    id_upper = _norm_str(method_id).upper()
    if "RESEARCH" in id_upper:
        tokens.append("RESEARCH")
    if "PROXY" in id_upper:
        tokens.append("PROXY")
    return tokens


def classify_method_record(method_id: str, record: Mapping[str, Any] | None) -> dict[str, Any]:
    """Classify one Producer valuation method record without computing any metric."""
    if not isinstance(record, Mapping):
        return {
            "method_id": _norm_str(method_id),
            "authority_class": "MISSING",
            "coverage_bucket": "missing",
            "is_research_tier": False,
            "has_numeric_value": False,
            "has_usable_value": False,
            "is_redacted_public": False,
            "reason_codes": [],
        }

    applicability = _norm_str(record.get("applicability")).upper()
    status_raw = _norm_str(record.get("status") or record.get("source_status") or record.get("p3f_method_status"))
    status_upper = status_raw.upper()
    source_status_upper = _norm_str(record.get("source_status")).upper()
    p3f_upper = _norm_str(record.get("p3f_method_status")).upper()
    has_numeric = _is_finite_number(record.get("value"))
    # A Producer STATUS_ONLY/DENY distribution projection means no value was released to this
    # surface: a redaction flag cannot turn it into an available value.
    withheld_by_distribution = (
        _norm_str(record.get("distribution_status")).upper() in WITHHELD_DISTRIBUTION_STATUSES and not has_numeric
    )
    is_redacted_public = not withheld_by_distribution and (
        record.get("value_available") is True
        or (record.get("value_redacted_for_public") is True and record.get("value_available") is not False)
    )
    has_usable_value = has_numeric or is_redacted_public
    reason_codes = _collect_reason_codes(record)

    if (
        applicability == "NOT_APPLICABLE"
        or status_upper == "NOT_APPLICABLE"
        or (source_status_upper == "NOT_APPLICABLE" and p3f_upper == "NOT_APPLICABLE" and not has_usable_value)
    ):
        return {
            "method_id": _norm_str(method_id),
            "authority_class": "NOT_APPLICABLE",
            "coverage_bucket": "not_applicable",
            "is_research_tier": False,
            "has_numeric_value": False,
            "has_usable_value": False,
            "is_redacted_public": False,
            "reason_codes": reason_codes,
        }

    is_blocked = (
        status_upper in BLOCKED_STATUSES
        or source_status_upper in BLOCKED_STATUSES
        or p3f_upper in BLOCKED_STATUSES
    )
    is_missing = status_upper in MISSING_STATUSES or (not status_upper and not has_usable_value)

    if is_blocked or is_missing:
        return {
            "method_id": _norm_str(method_id),
            "authority_class": "MISSING",
            "coverage_bucket": "blocked" if (is_blocked or reason_codes) else "missing",
            "is_research_tier": False,
            "has_numeric_value": False,
            "has_usable_value": False,
            "is_redacted_public": False,
            "reason_codes": reason_codes,
        }

    if not has_usable_value:
        if status_upper == "RESEARCH_USABLE":
            return {
                "method_id": _norm_str(method_id),
                "authority_class": "RESEARCH_ELIGIBLE_NO_VALUE",
                "coverage_bucket": "research_eligible_no_value",
                "is_research_tier": True,
                "has_numeric_value": False,
                "has_usable_value": False,
                "is_redacted_public": False,
                "reason_codes": reason_codes,
            }
        return {
            "method_id": _norm_str(method_id),
            "authority_class": "MISSING",
            "coverage_bucket": "blocked" if reason_codes else "missing",
            "is_research_tier": False,
            "has_numeric_value": False,
            "has_usable_value": False,
            "is_redacted_public": False,
            "reason_codes": reason_codes,
        }

    tokens = _collect_tier_tokens(method_id, record)
    has_research = any(t in RESEARCH_MARKERS for t in tokens)
    has_proxy = any(t in PROXY_MARKERS for t in tokens)
    has_non_auth = any(
        t in {
            "NOT_AUTHORITATIVE",
            "OFFLINE_RESEARCH_ONLY",
            "DUAL_READER_REVIEWED_TRANSCRIPTION",
            "PROVIDER_RESEARCH",
            "CURRENT_RESEARCH_ONLY",
            "NON_AUTHORITATIVE_RESEARCH_PROXY",
        }
        for t in tokens
    )
    has_official = any(
        _norm_str(record.get(k)).upper() in OFFICIAL_MARKERS
        for k in ("tier", "authority_tier", "authority", "source_tier")
    ) or status_upper in OFFICIAL_MARKERS or source_status_upper in OFFICIAL_MARKERS

    explicit_proxy = (
        status_upper in {"READY_RESEARCH_PROXY", "NON_AUTHORITATIVE_RESEARCH_PROXY"}
        or _norm_str(record.get("tier")).upper() == "PROXY"
        or _norm_str(record.get("authority")).upper() == "NON_AUTHORITATIVE_RESEARCH_PROXY"
        or _norm_str(record.get("authority_tier")).upper() == "PROXY"
    )

    if explicit_proxy:
        return {
            "method_id": _norm_str(method_id),
            "authority_class": "PROXY",
            "coverage_bucket": "proxy",
            "is_research_tier": True,
            "has_numeric_value": has_numeric,
            "has_usable_value": True,
            "is_redacted_public": is_redacted_public,
            "reason_codes": reason_codes,
        }

    if has_official and not has_research and not has_proxy and not has_non_auth:
        return {
            "method_id": _norm_str(method_id),
            "authority_class": "OFFICIAL",
            "coverage_bucket": "official",
            "is_research_tier": False,
            "has_numeric_value": has_numeric,
            "has_usable_value": True,
            "is_redacted_public": is_redacted_public,
            "reason_codes": reason_codes,
        }

    if has_research or has_non_auth or not has_proxy:
        return {
            "method_id": _norm_str(method_id),
            "authority_class": "RESEARCH",
            "coverage_bucket": "research",
            "is_research_tier": True,
            "has_numeric_value": has_numeric,
            "has_usable_value": True,
            "is_redacted_public": is_redacted_public,
            "reason_codes": reason_codes,
        }

    return {
        "method_id": _norm_str(method_id),
        "authority_class": "PROXY",
        "coverage_bucket": "proxy",
        "is_research_tier": True,
        "has_numeric_value": has_numeric,
        "has_usable_value": True,
        "is_redacted_public": is_redacted_public,
        "reason_codes": reason_codes,
    }


def extract_valuation_methods(payload: Any) -> dict[str, Mapping[str, Any]] | None:
    """Locate valuation_methods / method_diagnostics on a ticker record without modifying values."""
    if not isinstance(payload, Mapping):
        return None
    if isinstance(payload.get("integrated_decision_v1"), Mapping):
        vm = payload["integrated_decision_v1"].get("valuation_methods")
        if isinstance(vm, Mapping):
            return dict(vm)
    vm = payload.get("valuation_methods")
    if isinstance(vm, Mapping):
        return dict(vm)
    val = payload.get("valuation")
    if isinstance(val, Mapping):
        if isinstance(val.get("valuation_methods"), Mapping):
            return dict(val["valuation_methods"])
        if isinstance(val.get("method_diagnostics"), Mapping):
            return dict(val["method_diagnostics"])
    md = payload.get("method_diagnostics")
    if isinstance(md, Mapping):
        return dict(md)
    return None


def project_valuation_methods(
    raw_methods: Mapping[str, Any] | None,
    *,
    publication_surface: str | None = PUBLICATION_SURFACE_PUBLIC,
) -> dict[str, dict[str, Any]]:
    """Build a minimal, size-conscious projection of one ticker's valuation_methods.

    On PUBLIC (the fail-safe default), provider-derived numeric values are omitted
    (value=None, value_redacted_for_public=True, value_available=True) while
    preserving all status, period, freshness, authority, and reason fields.
    On LOCAL, numeric values are preserved verbatim.
    """
    if not isinstance(raw_methods, Mapping):
        return {}
    surface = normalize_publication_surface(publication_surface)
    is_public = surface != PUBLICATION_SURFACE_LOCAL
    projected: dict[str, dict[str, Any]] = {}
    for method_id in sorted(raw_methods.keys()):
        rec = raw_methods.get(method_id)
        if not isinstance(rec, Mapping):
            continue
        slim: dict[str, Any] = {}
        for field in PROJECTION_METHOD_FIELDS:
            if field not in rec:
                continue
            val = rec[field]
            if val is None and field != "value":
                continue
            if isinstance(val, list) and not val and field not in {"blocker_reason_codes"}:
                continue
            slim[field] = val
        if "method_id" not in slim:
            slim["method_id"] = method_id
        if "value" not in slim:
            slim["value"] = None
        if is_public:
            _strip_public_numeric_metadata(slim)
            raw_value = slim.get("value")
            if raw_value is not None or rec.get("value_redacted_for_public") is True:
                slim["value"] = None
                slim["value_redacted_for_public"] = True
                if (
                    _is_finite_number(raw_value)
                    or rec.get("value_redacted_for_public") is True
                    or rec.get("value_available") is True
                ):
                    slim["value_available"] = True
                else:
                    slim["value_available"] = False
        projected[str(method_id)] = slim
    return projected


def _strip_public_numeric_metadata(slim: dict[str, Any]) -> None:
    """PUBLIC: no projected field other than the (separately redacted) value may carry a number.

    Numbers and numeric strings are dropped (period/session metadata excepted); lists keep only
    non-numeric strings; nested containers are dropped. Booleans and status text survive.
    """
    for field in list(slim):
        if field in {"value", "value_redacted_for_public", "value_available"}:
            continue
        val = slim[field]
        if isinstance(val, bool):
            continue
        if isinstance(val, (int, float)) or (_is_numeric_text(val) and field not in PERIOD_METADATA_FIELDS):
            del slim[field]
        elif isinstance(val, list):
            slim[field] = [item for item in val if isinstance(item, str) and not _is_numeric_text(item)]
        elif isinstance(val, (Mapping, set, tuple)):
            del slim[field]


def _ordered_method_ids(method_ids: set[str]) -> list[str]:
    rank = {m: idx for idx, m in enumerate(CORE_METHOD_ORDER)}
    return sorted(method_ids, key=lambda m: (rank.get(m, 9999), m))


def extract_market_close_turnover_proxy(
    market_close_doc: Mapping[str, Any] | None,
    *,
    expected_session: str | None = None,
    publication_surface: str | None = PUBLICATION_SURFACE_PUBLIC,
) -> dict[str, Any] | None:
    """Extract market_close_intelligence components.universe_turnover_proxy cleanly."""
    if not isinstance(market_close_doc, Mapping):
        return None
    mc_session = _norm_str(market_close_doc.get("session") or market_close_doc.get("as_of_session"))
    if expected_session and mc_session and mc_session != expected_session:
        return None
    components = market_close_doc.get("components")
    proxy = components.get("universe_turnover_proxy") if isinstance(components, Mapping) else market_close_doc.get("universe_turnover_proxy")
    if not isinstance(proxy, Mapping):
        return None
    surface = normalize_publication_surface(publication_surface)
    is_public = surface != PUBLICATION_SURFACE_LOCAL
    interp = market_close_doc.get("interpretation") if isinstance(market_close_doc.get("interpretation"), Mapping) else {}
    label = interp.get("turnover_proxy_label") if isinstance(interp, Mapping) else market_close_doc.get("turnover_proxy_label")
    has_ratio = _is_finite_number(proxy.get("ratio")) or proxy.get("value_redacted_for_public") is True
    out: dict[str, Any] = {
        "session": mc_session or expected_session,
        "status": proxy.get("status"),
        "method": proxy.get("method") or "AGGREGATED_UNIVERSE_TURNOVER_PROXY",
        "authority": proxy.get("authority") or "NON_AUTHORITATIVE_RESEARCH_PROXY",
        "is_official_liquidity": False,
        "ratio": None if is_public else (proxy.get("ratio") if _is_finite_number(proxy.get("ratio")) else None),
        "covered_ticker_count": proxy.get("covered_ticker_count"),
        "eligible_universe_count": proxy.get("eligible_universe_count"),
        "coverage_ratio": proxy.get("coverage_ratio") if _is_finite_number(proxy.get("coverage_ratio")) else None,
        "scope": proxy.get("scope"),
        "reason_codes": list(proxy.get("reason_codes") or []),
        "turnover_proxy_label": label,
    }
    if is_public and has_ratio:
        out["value_redacted_for_public"] = True
        out["value_available"] = True
    return out


def compute_valuation_coverage(
    records_by_ticker: Mapping[str, Any],
    *,
    session: str | None,
    denominator: int | None,
    source_artifact_identity: str | None = None,
    source_artifact_path_hint: str | None = None,
    denominator_source: str | None = None,
    top_reason_limit: int = 3,
    market_close: Mapping[str, Any] | None = None,
    publication_surface: str | None = PUBLICATION_SURFACE_PUBLIC,
) -> dict[str, Any]:
    """Compute market-wide valuation coverage ONLY by counting Producer statuses."""
    surface = normalize_publication_surface(publication_surface)
    entries: list[tuple[str, dict[str, Mapping[str, Any]]]] = []
    if isinstance(records_by_ticker, Mapping):
        for ticker, payload in sorted(records_by_ticker.items()):
            methods = extract_valuation_methods(payload)
            if methods is not None:
                entries.append((str(ticker), methods))

    valid_denom = (
        isinstance(denominator, int) and not isinstance(denominator, bool) and denominator > 0
    )
    turnover_proxy = extract_market_close_turnover_proxy(
        market_close, expected_session=session, publication_surface=surface
    )

    if not entries or not valid_denom:
        reason = "NO_VALUATION_METHOD_RECORDS" if not entries else "PRODUCER_DENOMINATOR_UNAVAILABLE"
        unavailable_out: dict[str, Any] = {
            "schema_version": SCHEMA_VERSION,
            "contract_version": CONTRACT_VERSION,
            "publication_surface": surface,
            "status": "UNAVAILABLE",
            "as_of_session": _norm_str(session) or None,
            "denominator": denominator if valid_denom else None,
            "denominator_source": _norm_str(denominator_source) or None,
            "observed_ticker_count": len(entries),
            "source_artifact_identity": _norm_str(source_artifact_identity) or None,
            "source_artifact_path_hint": _norm_str(source_artifact_path_hint) or None,
            "metrics": [],
            "market_close_turnover_proxy": turnover_proxy,
            "reason_codes": [reason],
        }
        if surface == PUBLICATION_SURFACE_PUBLIC:
            unavailable_out["data_rights_note"] = PUBLIC_STATUS_ONLY_NOTE
        return unavailable_out

    assert denominator is not None
    all_methods: set[str] = set()
    for _, methods in entries:
        all_methods.update(str(k) for k in methods.keys())

    metrics: list[dict[str, Any]] = []
    for method_id in _ordered_method_ids(all_methods):
        official = 0
        research = 0
        proxy = 0
        research_eligible_no_value = 0
        research_eligible_withheld_by_distribution = 0
        blocked = 0
        missing = 0
        not_applicable = 0
        blocker_counts: dict[str, int] = {}

        for _, methods in entries:
            rec = methods.get(method_id)
            cls = classify_method_record(method_id, rec)
            bucket = cls["coverage_bucket"]
            if bucket == "official":
                official += 1
            elif bucket == "research":
                research += 1
            elif bucket == "proxy":
                proxy += 1
            elif bucket == "research_eligible_no_value":
                research_eligible_no_value += 1
                if _norm_str((rec or {}).get("distribution_status")).upper() in WITHHELD_DISTRIBUTION_STATUSES:
                    research_eligible_withheld_by_distribution += 1
            elif bucket == "not_applicable":
                not_applicable += 1
            elif bucket == "blocked":
                blocked += 1
                for code in cls["reason_codes"]:
                    blocker_counts[code] = blocker_counts.get(code, 0) + 1
            else:
                missing += 1

        if denominator > len(entries):
            missing += denominator - len(entries)

        usable = official + research + proxy
        top_blockers = [
            {"code": code, "count": count}
            for code, count in sorted(blocker_counts.items(), key=lambda kv: (-kv[1], kv[0]))[:top_reason_limit]
        ]

        metrics.append({
            "method_id": method_id,
            "denominator": denominator,
            "official": official,
            "research": research,
            "proxy": proxy,
            "usable": usable,
            "research_eligible_no_value": research_eligible_no_value,
            # Subset of research_eligible_no_value whose value the Producer withheld by a
            # STATUS_ONLY/DENY distribution projection (rights), not by a missing calculation.
            "research_eligible_withheld_by_distribution": research_eligible_withheld_by_distribution,
            "blocked": blocked,
            "missing": missing,
            "not_applicable": not_applicable,
            "usable_ratio": round(usable / denominator, 6),
            "top_blockers": top_blockers,
        })

    out: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "contract_version": CONTRACT_VERSION,
        "publication_surface": surface,
        "status": "AVAILABLE",
        "as_of_session": _norm_str(session) or None,
        "denominator": denominator,
        "denominator_source": _norm_str(denominator_source) or None,
        "observed_ticker_count": len(entries),
        "source_artifact_identity": _norm_str(source_artifact_identity) or None,
        "source_artifact_path_hint": _norm_str(source_artifact_path_hint) or None,
        "metrics": metrics,
        "distribution_status_counts": _distribution_status_counts(entries),
        "market_close_turnover_proxy": turnover_proxy,
        "reason_codes": [],
    }
    if surface == PUBLICATION_SURFACE_PUBLIC:
        out["data_rights_note"] = PUBLIC_STATUS_ONLY_NOTE
    return out


def _distribution_status_counts(entries: list[tuple[str, Mapping[str, Any]]]) -> dict[str, int]:
    """Method records by Producer distribution_status (NONE = no distribution projection)."""
    counts: dict[str, int] = {}
    for _, methods in entries:
        for rec in methods.values():
            if isinstance(rec, Mapping):
                key = _norm_str(rec.get("distribution_status")).upper() or "NONE"
                counts[key] = counts.get(key, 0) + 1
    return dict(sorted(counts.items()))


def assert_public_safe(obj: Any, path: str = "$") -> None:
    """Reject forbidden internal keys, local filesystem paths, or PUBLIC value leaks."""
    if isinstance(obj, Mapping):
        if obj.get("publication_surface") == PUBLICATION_SURFACE_PUBLIC:
            if obj.get("contract_version") == PROJECTION_CONTRACT_VERSION and isinstance(obj.get("tickers"), Mapping):
                for ticker, methods in obj["tickers"].items():
                    if isinstance(methods, Mapping):
                        for method_id, rec in methods.items():
                            if isinstance(rec, Mapping) and rec.get("value") is not None:
                                raise ValueError(f"PUBLIC_VALUE_LEAK:{path}.tickers.{ticker}.{method_id}.value")
            proxy = obj.get("market_close_turnover_proxy")
            if isinstance(proxy, Mapping) and proxy.get("ratio") is not None:
                raise ValueError(f"PUBLIC_VALUE_LEAK:{path}.market_close_turnover_proxy.ratio")
        for key, value in obj.items():
            k_lower = str(key).lower()
            if k_lower in FORBIDDEN_PUBLIC_KEYS:
                raise ValueError(f"FORBIDDEN_PUBLIC_KEY:{path}.{key}")
            assert_public_safe(value, f"{path}.{key}")
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            assert_public_safe(item, f"{path}[{idx}]")
    elif isinstance(obj, str):
        for pat in LOCAL_PATH_PATTERNS:
            if pat.search(obj):
                raise ValueError(f"LOCAL_PATH_LEAK:{path}")


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _load_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _write_json_atomic(path: Path, payload: Mapping[str, Any]) -> str:
    assert_public_safe(payload)
    encoded = (json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    tmp_path.write_bytes(encoded)
    os.replace(tmp_path, path)
    return _sha256_bytes(encoded)


def _canonical_json_sha256(obj: Any) -> str:
    encoded = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return _sha256_bytes(encoded)


def _load_shard_tickers(
    shard_path: Path,
    *,
    session: str,
    expected_sha256: str | None = None,
    expected_identity: str | None = None,
) -> Mapping[str, Any]:
    """Return one ``workspace_detail_shard/v1`` shard's ``tickers`` map, or raise.

    Every Producer shard published since the read model was introduced carries its full
    cards under ``tickers``; an absent/foreign shape is a contract mismatch, never zero.
    When the index pins a shard (``shard_manifest[*].sha256``) or names a source artifact
    identity, the shard must match both; per-card ``ticker`` must match its key and each
    present ``valuation.method_diagnostics`` must be an object of method objects.
    """
    name = shard_path.name
    try:
        raw = shard_path.read_bytes()
        shard = json.loads(raw.decode("utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_SHARD_UNREADABLE:{name}:{type(exc).__name__}") from exc
    if expected_sha256 is not None:
        pinned = expected_sha256.strip().lower()
        if not pinned or (_sha256_bytes(raw) != pinned and _canonical_json_sha256(shard) != pinned):
            raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_MANIFEST_SHA256_MISMATCH:{name}")
    if not isinstance(shard, Mapping):
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_SHARD_NOT_OBJECT:{name}")
    contract = shard.get("contract_version")
    if contract != WORKSPACE_SHARD_CONTRACT_VERSION:
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_SHARD_CONTRACT_UNSUPPORTED:{name}:{contract}")
    shard_session = _norm_str(shard.get("as_of_session"))
    if session and shard_session != session:
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_SESSION_MISMATCH:{name}:{shard_session}!={session}")
    tickers = shard.get("tickers")
    if not isinstance(tickers, Mapping):
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_SHARD_TICKERS_MISSING:{name}")
    declared = shard.get("ticker_count")
    if isinstance(declared, int) and not isinstance(declared, bool) and declared != len(tickers):
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_SHARD_COUNT_MISMATCH:{name}:{declared}!={len(tickers)}")
    shard_identity = _norm_str(shard.get("source_artifact_identity"))
    if expected_identity and shard_identity != expected_identity:
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_SOURCE_IDENTITY_MISMATCH:{name}")
    for ticker, card in tickers.items():
        if not isinstance(card, Mapping):
            raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_CARD_NOT_OBJECT:{name}:{ticker}")
        if "ticker" in card and _norm_str(card.get("ticker")) != str(ticker):
            raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_CARD_TICKER_MISMATCH:{name}:{ticker}")
        valuation = card.get("valuation")
        if isinstance(valuation, Mapping) and "method_diagnostics" in valuation:
            diagnostics = valuation.get("method_diagnostics")
            if not isinstance(diagnostics, Mapping):
                raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_METHODS_NOT_OBJECT:{name}:{ticker}")
            for method_id, record in diagnostics.items():
                if not isinstance(record, Mapping):
                    raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_METHOD_NOT_OBJECT:{name}:{ticker}:{method_id}")
                _validate_method_record_types(record, f"{name}:{ticker}:{method_id}")
    return tickers


def _validate_method_record_types(record: Mapping[str, Any], tag: str) -> None:
    """Producer method records carry JSON-typed fields; anything else is a contract violation.

    A value is null or a finite JSON number -- a numeric string or bool is never a Producer
    value and must not be counted (or projected) as one.
    """
    value = record.get("value")
    if value is not None and not _is_finite_number(value):
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_METHOD_VALUE_TYPE:{tag}")
    for key in ("status", "source_status", "p3f_method_status", "applicability", "distribution_status", "tier"):
        if record.get(key) is not None and not isinstance(record.get(key), str):
            raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_METHOD_FIELD_TYPE:{tag}:{key}")
    for key in ("blocker_reason_codes", "reason_codes", "limitations"):
        codes = record.get(key)
        if codes is not None and not (isinstance(codes, list) and all(isinstance(c, str) for c in codes)):
            raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_METHOD_FIELD_TYPE:{tag}:{key}")
    for key in ("value_redacted_for_public", "value_available"):
        if record.get(key) is not None and not isinstance(record.get(key), bool):
            raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_METHOD_FIELD_TYPE:{tag}:{key}")


def load_from_workspace_dir(workspace_dir: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    """Load ticker valuation_methods from published data/workspace_index.json + workspace_detail/*.json."""
    index_path = workspace_dir / "workspace_index.json"
    try:
        index_doc = _load_json(index_path)
    except (OSError, json.JSONDecodeError) as exc:
        raise WorkspaceSchemaError(f"WORKSPACE_INDEX_UNREADABLE:{type(exc).__name__}") from exc
    if not isinstance(index_doc, Mapping):
        raise WorkspaceSchemaError("WORKSPACE_INDEX_NOT_OBJECT")
    index_contract = index_doc.get("contract_version")
    if index_contract is not None and index_contract != WORKSPACE_INDEX_CONTRACT_VERSION:
        raise WorkspaceSchemaError(f"WORKSPACE_INDEX_CONTRACT_UNSUPPORTED:{index_contract}")
    session = _norm_str(index_doc.get("as_of_session"))
    index_cards = index_doc.get("cards")
    if index_cards is None:
        index_cards = {}
    if not isinstance(index_cards, Mapping):
        raise WorkspaceSchemaError("WORKSPACE_INDEX_CARDS_NOT_OBJECT")
    if index_cards and not session:
        raise WorkspaceSchemaError("WORKSPACE_INDEX_SESSION_MISSING")
    coverage = index_doc.get("coverage") if isinstance(index_doc.get("coverage"), Mapping) else {}
    if coverage.get("zero_silent_ticker_drops") is False:
        raise WorkspaceSchemaError("WORKSPACE_INDEX_SILENT_TICKER_DROPS_DECLARED")
    denom = coverage.get("ticker_denominator")
    if not (isinstance(denom, int) and not isinstance(denom, bool) and denom > 0):
        denom = len(index_cards) if index_cards else None
    elif index_cards and denom != len(index_cards):
        raise WorkspaceSchemaError(f"WORKSPACE_INDEX_DENOMINATOR_MISMATCH:{denom}!={len(index_cards)}")
    index_identity = _norm_str(index_doc.get("source_artifact_identity"))
    manifest = index_doc.get("shard_manifest")
    pinned_sha: dict[str, str] = {}
    if isinstance(manifest, Mapping):
        for shard_key, entry in manifest.items():
            if isinstance(entry, Mapping) and "sha256" in entry and entry["sha256"] is not None:
                val = entry["sha256"]
                pinned_sha[f"{shard_key}.json"] = val if isinstance(val, str) else ""

    detail_dir = workspace_dir / "workspace_detail"
    records: dict[str, Any] = {}
    shard_ticker_counts: dict[str, int] = {}
    if detail_dir.is_dir():
        for shard_path in sorted(detail_dir.glob("*.json")):
            tickers = _load_shard_tickers(
                shard_path,
                session=session,
                expected_sha256=pinned_sha.get(shard_path.name),
                expected_identity=index_identity or None,
            )
            shard_ticker_counts[shard_path.name] = len(tickers)
            for ticker, card in tickers.items():
                if str(ticker) in records:
                    raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_DUPLICATE_TICKER:{ticker}")
                records[str(ticker)] = card

    # Zero-silent-drop reconciliation: every index ticker must have exactly one detail card,
    # and every manifest shard must exist with its declared ticker count.
    if index_cards and not records:
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_NO_READABLE_TICKERS:index_cards={len(index_cards)}")
    if set(records) != {str(t) for t in index_cards}:
        missing = len({str(t) for t in index_cards} - set(records))
        extra = len(set(records) - {str(t) for t in index_cards})
        raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_INDEX_TICKER_MISMATCH:missing={missing}:extra={extra}")
    if isinstance(manifest, Mapping):
        for shard_key, entry in sorted(manifest.items()):
            declared = entry.get("ticker_count") if isinstance(entry, Mapping) else None
            name = f"{shard_key}.json"
            if name not in shard_ticker_counts:
                raise WorkspaceSchemaError(f"WORKSPACE_DETAIL_MANIFEST_SHARD_MISSING:{name}")
            if isinstance(declared, int) and declared != shard_ticker_counts[name]:
                raise WorkspaceSchemaError(
                    f"WORKSPACE_DETAIL_MANIFEST_COUNT_MISMATCH:{name}:{declared}!={shard_ticker_counts[name]}"
                )

    meta = {
        "session": session,
        "denominator": denom,
        "source_artifact_identity": _norm_str(index_doc.get("source_artifact_identity")) or None,
        "source_artifact_path_hint": "data/workspace_index.json + data/workspace_detail/*.json",
        "denominator_source": "workspace_index.coverage.ticker_denominator",
    }
    return records, meta


def load_from_integrated_decision(artifact_path: Path) -> tuple[dict[str, Any], dict[str, Any]]:
    """Load ticker valuation_methods directly from Producer integrated_decision_v1 artifact."""
    doc = _load_json(artifact_path)
    session = _norm_str(doc.get("as_of_session") or doc.get("session"))
    raw_records = (
        doc.get("ticker_decisions")
        or doc.get("decisions")
        or doc.get("tickers")
        or doc.get("cards")
        or doc
    )
    records: dict[str, Any] = {}
    if isinstance(raw_records, list):
        for item in raw_records:
            if isinstance(item, Mapping) and item.get("ticker"):
                records[str(item["ticker"])] = item
    elif isinstance(raw_records, Mapping):
        for k, v in raw_records.items():
            if isinstance(v, Mapping) and extract_valuation_methods(v) is not None:
                records[str(v.get("ticker") or k)] = v

    denom = None
    for candidate in (
        (doc.get("coverage") or {}).get("ticker_denominator") if isinstance(doc.get("coverage"), Mapping) else None,
        doc.get("ticker_denominator"),
        doc.get("universe_count"),
        len(records) if records else None,
    ):
        if isinstance(candidate, int) and not isinstance(candidate, bool) and candidate > 0:
            denom = candidate
            break

    meta = {
        "session": session,
        "denominator": denom,
        "source_artifact_identity": _norm_str(doc.get("artifact_identity") or doc.get("source_artifact_identity")) or None,
        "source_artifact_path_hint": "operations-review/integrated-investment-decision-product-v1-<YYYYMMDD>/integrated_decision_v1_artifact.json",
        "denominator_source": "integrated_decision_v1.coverage.ticker_denominator",
    }
    return records, meta


def build_ticker_projection_payload(
    records_by_ticker: Mapping[str, Any],
    *,
    session: str | None,
    source_artifact_identity: str | None,
    source_artifact_path_hint: str | None,
    publication_surface: str | None = PUBLICATION_SURFACE_PUBLIC,
) -> dict[str, Any]:
    """Build compact per-ticker valuation_methods projection JSON (no bloat)."""
    surface = normalize_publication_surface(publication_surface)
    tickers: dict[str, dict[str, Any]] = {}
    for ticker, payload in sorted(records_by_ticker.items()):
        methods = extract_valuation_methods(payload)
        if methods is None:
            continue
        tickers[str(ticker)] = project_valuation_methods(methods, publication_surface=surface)
    out: dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "contract_version": PROJECTION_CONTRACT_VERSION,
        "publication_surface": surface,
        "as_of_session": _norm_str(session) or None,
        "ticker_count": len(tickers),
        "source_artifact_identity": _norm_str(source_artifact_identity) or None,
        "source_artifact_path_hint": _norm_str(source_artifact_path_hint) or None,
        "tickers": tickers,
    }
    if surface == PUBLICATION_SURFACE_PUBLIC:
        out["data_rights_note"] = PUBLIC_STATUS_ONLY_NOTE
    return out


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Build public-safe Valuation & Coverage summary JSON.")
    p.add_argument("--workspace-dir", type=Path, help="Published dashboard data/ directory containing workspace_index.json and workspace_detail/*.json.")
    p.add_argument("--integrated-decision", type=Path, help="Direct path to Producer integrated_decision_v1_artifact.json.")
    p.add_argument("--retained-evidence-root", type=Path, help="Root directory containing operations-review/ (falls back to STOCK_LOOKUP_RUNTIME_ROOT).")
    p.add_argument("--session", type=str, help="Expected session YYYY-MM-DD (required with --retained-evidence-root).")
    p.add_argument("--market-close", type=Path, help="Optional path to market_close_intelligence_artifact.json.")
    p.add_argument("--output", type=Path, default=Path("data/valuation_coverage_summary.json"), help="Output summary JSON path.")
    p.add_argument("--emit-ticker-projection", type=Path, help="Optional output path for minimal per-ticker valuation_methods projection.")
    p.add_argument(
        "--surface",
        choices=(PUBLICATION_SURFACE_PUBLIC, PUBLICATION_SURFACE_LOCAL),
        default=None,
        help="Target publication surface (PUBLIC strips provider-derived numbers; LOCAL preserves them). Defaults to PUBLIC.",
    )
    p.add_argument("--dry-run", action="store_true", help="Print summary JSON to stdout without writing files.")
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    market_close_doc: Mapping[str, Any] | None = None

    schema_error: str | None = None
    if args.workspace_dir:
        try:
            records, meta = load_from_workspace_dir(args.workspace_dir)
            index_session = _norm_str(meta.get("session"))
            if args.session and index_session and index_session != args.session:
                raise WorkspaceSchemaError(f"WORKSPACE_SESSION_MISMATCH:{index_session}!={args.session}")
        except WorkspaceSchemaError as exc:
            # Fail visibly (non-zero exit) but still replace the outputs with an honest
            # current-session UNAVAILABLE record, so no stale or zero summary looks valid.
            schema_error = str(exc)
            records = {}
            meta = {
                "session": args.session,
                "denominator": None,
                "source_artifact_identity": None,
                "source_artifact_path_hint": "data/workspace_index.json + data/workspace_detail/*.json",
                "denominator_source": "workspace_index.coverage.ticker_denominator",
            }
    elif args.integrated_decision:
        records, meta = load_from_integrated_decision(args.integrated_decision)
    else:
        root = args.retained_evidence_root
        if root is None:
            env_root = os.environ.get("STOCK_LOOKUP_RUNTIME_ROOT", "").strip()
            if env_root:
                root = Path(env_root)
        if root is None or not args.session:
            print(
                "Error: supply --workspace-dir, --integrated-decision, or (--retained-evidence-root / STOCK_LOOKUP_RUNTIME_ROOT with --session).",
                file=sys.stderr,
            )
            return 2
        compact_date = args.session.replace("-", "")
        id_path = root / "operations-review" / f"integrated-investment-decision-product-v1-{compact_date}" / "integrated_decision_v1_artifact.json"
        records, meta = load_from_integrated_decision(id_path)
        if not args.market_close:
            mc_candidate = root / "operations-review" / f"market-close-intelligence-v1-{compact_date}" / "market_close_intelligence_artifact.json"
            if mc_candidate.is_file():
                market_close_doc = _load_json(mc_candidate)

    if args.market_close:
        market_close_doc = _load_json(args.market_close)

    session = args.session or meta.get("session")
    surface = normalize_publication_surface(args.surface)
    summary = compute_valuation_coverage(
        records,
        session=session,
        denominator=meta.get("denominator"),
        source_artifact_identity=meta.get("source_artifact_identity"),
        source_artifact_path_hint=meta.get("source_artifact_path_hint"),
        denominator_source=meta.get("denominator_source"),
        market_close=market_close_doc,
        publication_surface=surface,
    )
    if schema_error is not None:
        summary["reason_codes"] = [WORKSPACE_SCHEMA_INCOMPATIBLE_REASON, schema_error]
    summary["generated_at_utc"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    assert_public_safe(summary)

    if args.dry_run:
        print(json.dumps(summary, ensure_ascii=False, indent=2, sort_keys=True))
        return EXIT_WORKSPACE_SCHEMA_INCOMPATIBLE if schema_error is not None else 0

    digest = _write_json_atomic(args.output, summary)
    print(f"Wrote {args.output} (surface={surface}, status={summary['status']}, metrics={len(summary['metrics'])}, sha256={digest[:12]})")

    if args.emit_ticker_projection:
        proj = build_ticker_projection_payload(
            records,
            session=session,
            source_artifact_identity=meta.get("source_artifact_identity"),
            source_artifact_path_hint=meta.get("source_artifact_path_hint"),
            publication_surface=surface,
        )
        if schema_error is not None:
            proj["status"] = "UNAVAILABLE"
            proj["reason_codes"] = [WORKSPACE_SCHEMA_INCOMPATIBLE_REASON, schema_error]
        proj_digest = _write_json_atomic(args.emit_ticker_projection, proj)
        print(f"Wrote {args.emit_ticker_projection} (surface={surface}, tickers={proj['ticker_count']}, sha256={proj_digest[:12]})")

    if schema_error is not None:
        print(f"Error: {WORKSPACE_SCHEMA_INCOMPATIBLE_REASON}: {schema_error}", file=sys.stderr)
        return EXIT_WORKSPACE_SCHEMA_INCOMPATIBLE
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
