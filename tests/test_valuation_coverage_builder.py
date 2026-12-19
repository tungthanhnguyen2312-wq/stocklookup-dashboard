"""Unit tests for tools/build_valuation_coverage.py and publish_dashboard allowlist."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
if str(REPO_ROOT / "tools") not in sys.path:
    sys.path.insert(0, str(REPO_ROOT / "tools"))

import build_valuation_coverage as bvc
import publish_dashboard


def _producer_shard(session: str, shard_key: str, tickers: dict) -> dict:
    """A detail shard in the exact shape stocklookup-engine writes (workspace_detail_shard/v1)."""
    return {
        "schema_version": "1.0.0",
        "contract_version": "workspace_detail_shard/v1",
        "as_of_session": session,
        "source_artifact_identity": "investment_decision_workspace_projection/v1:test",
        "shard_key": shard_key,
        "ticker_count": len(tickers),
        "tickers": tickers,
    }


def _producer_index(session: str, shards: dict, *, denominator: int | None = None) -> dict:
    """A workspace index in the exact shape stocklookup-engine writes (workspace_index/v1).

    The index legitimately keeps thin cards under ``cards``; only shards use ``tickers``.
    """
    tickers = [t for names in shards.values() for t in names]
    return {
        "schema_version": "1.0.0",
        "contract_version": "workspace_index/v1",
        "as_of_session": session,
        "source_artifact_identity": "investment_decision_workspace_projection/v1:test",
        "coverage": {"ticker_denominator": len(tickers) if denominator is None else denominator,
                     "zero_silent_ticker_drops": True},
        "shard_manifest": {key: {"path": f"data/workspace_detail/{key}.json", "ticker_count": len(names)}
                           for key, names in shards.items()},
        "cards": {t: {"ticker": t, "detail_shard": key} for key, names in shards.items() for t in names},
    }


SAMPLE_SIX_TICKERS = {
    "EVF": {
        "ticker": "EVF",
        "valuation_methods": {
            "EV/EBITDA": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "EV/EBITDA", "period_basis": "EXISTING_CURRENT_VALUATION_METHOD", "status": "NOT_APPLICABLE", "value": None},
            "EV/EBITDA_CALC_READY": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "denominator_period_semantics": "SINGLE_REPORTING_PERIOD_NOT_ANNUALIZED", "method_id": "EV/EBITDA_CALC_READY", "period_basis": "2026-Q1", "status": "NOT_APPLICABLE", "value": None},
            "EV/Sales": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "EV/Sales", "p3f_method_status": "NOT_APPLICABLE", "period_basis": "EXISTING_CURRENT_VALUATION_METHOD", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "NOT_APPLICABLE", "status": "NOT_APPLICABLE", "value": None},
            "P/B": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/B", "p3f_method_status": "NOT_APPLICABLE", "period_basis": "EXISTING_CURRENT_VALUATION_METHOD", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "NOT_APPLICABLE", "status": "NOT_APPLICABLE", "value": None},
            "P/B_CURRENT_RESEARCH": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/B_CURRENT_RESEARCH", "period_basis": "POINT_IN_TIME_BALANCE_SHEET", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "status": "NOT_APPLICABLE", "value": None},
            "P/E": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["PARENT_PROFIT_NOT_QUALIFIED", "SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/E", "p3f_method_status": "NOT_APPLICABLE", "period_basis": "EXISTING_CURRENT_VALUATION_METHOD", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "NOT_APPLICABLE", "status": "INPUT_BLOCKED", "value": None},
            "P/E_TTM": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/E_TTM", "period_basis": "TTM_SUM", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "status": "NOT_APPLICABLE", "value": None},
            "P/S": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/S", "p3f_method_status": "NOT_APPLICABLE", "period_basis": "EXISTING_CURRENT_VALUATION_METHOD", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "NOT_APPLICABLE", "status": "NOT_APPLICABLE", "value": None},
            "P/S_TTM": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/S_TTM", "period_basis": "TTM_SUM", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "status": "NOT_APPLICABLE", "value": None},
            "market_cap": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "market_cap", "p3f_method_status": "RESEARCH_USABLE", "period_basis": "EXISTING_CURRENT_VALUATION_METHOD", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "RESEARCH_USABLE", "status": "RESEARCH_USABLE", "value": 8023969211100.0},
        },
    },
    "HPG": {
        "ticker": "HPG",
        "valuation_methods": {
            "EV/EBITDA": {"applicability": "APPLICABLE", "blocker_reason_codes": ["EXACT_EBITDA_COMPARABILITY_NOT_RETAINED"], "method_id": "EV/EBITDA", "period_basis": "EXISTING_CURRENT_VALUATION_METHOD", "status": "INPUT_BLOCKED", "value": None},
            "EV/EBITDA_CALC_READY": {"applicability": "APPLICABLE", "blocker_reason_codes": ["ebitda_not_ready", "unusable_term:cash_and_cash_equivalents", "unusable_term:total_interest_bearing_debt"], "method_id": "EV/EBITDA_CALC_READY", "period_basis": "2026-Q2", "status": "INPUT_BLOCKED", "value": None},
            "EV/Sales": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "EV/Sales", "period_basis": "2024", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "RESEARCH_USABLE", "status": "RESEARCH_USABLE", "value": 1.7578},
            "P/B": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/B", "period_basis": "2024", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "RESEARCH_USABLE", "status": "RESEARCH_USABLE", "value": 1.4654},
            "P/B_CURRENT_RESEARCH": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/B_CURRENT_RESEARCH", "period_basis": "POINT_IN_TIME_BALANCE_SHEET", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "status": "RESEARCH_USABLE", "value": 1.2019},
            "P/B_OFFICIAL_RESEARCH": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/B_OFFICIAL_RESEARCH", "period_basis": "2026-H1", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "status": "RESEARCH_USABLE", "value": 1.1872},
            "P/E": {"applicability": "APPLICABLE", "blocker_reason_codes": ["PARENT_PROFIT_NOT_QUALIFIED"], "method_id": "P/E", "source_status": "BLOCKED", "status": "INPUT_BLOCKED", "value": None},
            "P/E_REPORTED_PERIOD": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/E_REPORTED_PERIOD", "period_basis": "2026-H1", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "status": "RESEARCH_USABLE", "value": 10.8534},
            "P/E_TOTAL_INCLUDING_NCI": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/E_TOTAL_INCLUDING_NCI", "period_basis": "2024", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "RESEARCH_USABLE", "status": "RESEARCH_USABLE", "value": 13.9779},
            "P/E_TTM": {"applicability": "APPLICABLE", "blocker_reason_codes": ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"], "method_id": "P/E_TTM", "period_basis": "TTM_SUM", "status": "INPUT_BLOCKED", "value": None},
            "P/S": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/S", "period_basis": "2024", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "RESEARCH_USABLE", "status": "RESEARCH_USABLE", "value": 1.2100},
            "P/S_REPORTED_PERIOD": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/S_REPORTED_PERIOD", "period_basis": "2026-H1", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "status": "RESEARCH_USABLE", "value": 1.5548},
            "P/S_TTM": {"applicability": "APPLICABLE", "blocker_reason_codes": ["TTM_INPUT_UNAVAILABLE"], "method_id": "P/S_TTM", "period_basis": "TTM_SUM", "status": "INPUT_BLOCKED", "value": None},
            "market_cap": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "market_cap", "share_basis": "CURRENT_SHARE_RESEARCH_PROXY", "source_status": "RESEARCH_USABLE", "status": "RESEARCH_USABLE", "value": 168014993948000.0},
        },
    },
    "PAN": {
        "ticker": "PAN",
        "valuation_methods": {
            "EV/EBITDA": {"applicability": "APPLICABLE", "blocker_reason_codes": ["EXACT_EBITDA_COMPARABILITY_NOT_RETAINED"], "method_id": "EV/EBITDA", "status": "INPUT_BLOCKED", "value": None},
            "EV/EBITDA_CALC_READY": {"applicability": "APPLICABLE", "blocker_reason_codes": ["ebitda_not_ready"], "method_id": "EV/EBITDA_CALC_READY", "status": "INPUT_BLOCKED", "value": None},
            "EV/Sales": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "EV/Sales", "status": "RESEARCH_USABLE", "value": 0.7733},
            "P/B": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/B", "status": "RESEARCH_USABLE", "value": 0.4258},
            "P/B_CURRENT_RESEARCH": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/B_CURRENT_RESEARCH", "status": "RESEARCH_USABLE", "value": 0.3916},
            "P/E": {"applicability": "APPLICABLE", "blocker_reason_codes": ["PARENT_PROFIT_NOT_QUALIFIED"], "method_id": "P/E", "status": "INPUT_BLOCKED", "value": None},
            "P/E_TOTAL_INCLUDING_NCI": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/E_TOTAL_INCLUDING_NCI", "status": "RESEARCH_USABLE", "value": 3.2325},
            "P/E_TTM": {"applicability": "APPLICABLE", "blocker_reason_codes": ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"], "method_id": "P/E_TTM", "status": "INPUT_BLOCKED", "value": None},
            "P/S": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/S", "status": "RESEARCH_USABLE", "value": 0.2331},
            "P/S_TTM": {"applicability": "APPLICABLE", "blocker_reason_codes": ["TTM_INPUT_UNAVAILABLE"], "method_id": "P/S_TTM", "status": "INPUT_BLOCKED", "value": None},
            "market_cap": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "market_cap", "status": "RESEARCH_USABLE", "value": 3772631148300.0},
        },
    },
    "POW": {
        "ticker": "POW",
        "valuation_methods": {
            "EV/EBITDA": {"applicability": "APPLICABLE", "blocker_reason_codes": ["EXACT_EBITDA_COMPARABILITY_NOT_RETAINED"], "method_id": "EV/EBITDA", "status": "INPUT_BLOCKED", "value": None},
            "EV/EBITDA_CALC_READY": {"applicability": "APPLICABLE", "blocker_reason_codes": ["ebitda_not_ready"], "method_id": "EV/EBITDA_CALC_READY", "status": "INPUT_BLOCKED", "value": None},
            "EV/Sales": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "EV/Sales", "status": "RESEARCH_USABLE", "value": 1.7023},
            "P/B": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/B", "status": "RESEARCH_USABLE", "value": 1.1676},
            "P/B_CURRENT_RESEARCH": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/B_CURRENT_RESEARCH", "status": "RESEARCH_USABLE", "value": 0.9806},
            "P/E": {"applicability": "APPLICABLE", "blocker_reason_codes": ["PARENT_PROFIT_NOT_QUALIFIED"], "method_id": "P/E", "status": "INPUT_BLOCKED", "value": None},
            "P/E_TOTAL_INCLUDING_NCI": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/E_TOTAL_INCLUDING_NCI", "status": "RESEARCH_USABLE", "value": 33.4303},
            "P/E_TTM": {"applicability": "APPLICABLE", "blocker_reason_codes": ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"], "method_id": "P/E_TTM", "status": "INPUT_BLOCKED", "value": None},
            "P/S": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "P/S", "status": "RESEARCH_USABLE", "value": 1.3362},
            "P/S_TTM": {"applicability": "APPLICABLE", "blocker_reason_codes": ["TTM_INPUT_UNAVAILABLE"], "method_id": "P/S_TTM", "status": "INPUT_BLOCKED", "value": None},
            "market_cap": {"applicability": "APPLICABLE", "blocker_reason_codes": [], "method_id": "market_cap", "status": "RESEARCH_USABLE", "value": 40495563081600.0},
        },
    },
    "SSI": {
        "ticker": "SSI",
        "valuation_methods": {
            "EV/EBITDA": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "EV/EBITDA", "status": "NOT_APPLICABLE", "value": None},
            "EV/EBITDA_CALC_READY": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "EV/EBITDA_CALC_READY", "status": "NOT_APPLICABLE", "value": None},
            "EV/Sales": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "EV/Sales", "status": "NOT_APPLICABLE", "value": None},
            "P/B": {"applicability": "APPLICABLE", "blocker_reason_codes": ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], "method_id": "P/B", "status": "INPUT_BLOCKED", "value": None},
            "P/B_CURRENT_RESEARCH": {"applicability": "APPLICABLE", "blocker_reason_codes": ["MARKET_CAP_RESEARCH_INPUT_UNAVAILABLE"], "method_id": "P/B_CURRENT_RESEARCH", "status": "INPUT_BLOCKED", "value": None},
            "P/E": {"applicability": "APPLICABLE", "blocker_reason_codes": ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], "method_id": "P/E", "status": "INPUT_BLOCKED", "value": None},
            "P/E_TTM": {"applicability": "APPLICABLE", "blocker_reason_codes": ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"], "method_id": "P/E_TTM", "status": "INPUT_BLOCKED", "value": None},
            "P/S": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/S", "status": "NOT_APPLICABLE", "value": None},
            "P/S_TTM": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/S_TTM", "status": "NOT_APPLICABLE", "value": None},
            "market_cap": {"applicability": "APPLICABLE", "blocker_reason_codes": ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], "method_id": "market_cap", "status": "INPUT_BLOCKED", "value": None},
        },
    },
    "VCB": {
        "ticker": "VCB",
        "valuation_methods": {
            "EV/EBITDA": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "EV/EBITDA", "status": "NOT_APPLICABLE", "value": None},
            "EV/EBITDA_CALC_READY": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "EV/EBITDA_CALC_READY", "status": "NOT_APPLICABLE", "value": None},
            "EV/Sales": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "EV/Sales", "status": "NOT_APPLICABLE", "value": None},
            "P/B": {"applicability": "APPLICABLE", "blocker_reason_codes": ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], "method_id": "P/B", "status": "INPUT_BLOCKED", "value": None},
            "P/B_CURRENT_RESEARCH": {"applicability": "APPLICABLE", "blocker_reason_codes": ["MARKET_CAP_RESEARCH_INPUT_UNAVAILABLE"], "method_id": "P/B_CURRENT_RESEARCH", "status": "INPUT_BLOCKED", "value": None},
            "P/E": {"applicability": "APPLICABLE", "blocker_reason_codes": ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "FINANCIAL_VALUE_SCALE_NOT_CANONICAL_FOR_CURRENT_VALUATION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], "method_id": "P/E", "status": "INPUT_BLOCKED", "value": None},
            "P/E_TTM": {"applicability": "APPLICABLE", "blocker_reason_codes": ["TTM_INPUT_UNAVAILABLE", "PARENT_PROFIT_NOT_QUALIFIED"], "method_id": "P/E_TTM", "status": "INPUT_BLOCKED", "value": None},
            "P/S": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/S", "status": "NOT_APPLICABLE", "value": None},
            "P/S_TTM": {"applicability": "NOT_APPLICABLE", "blocker_reason_codes": ["SECTOR_ENTITY_METHOD_NOT_SUPPORTED"], "method_id": "P/S_TTM", "status": "NOT_APPLICABLE", "value": None},
            "market_cap": {"applicability": "APPLICABLE", "blocker_reason_codes": ["CURRENT_COMMON_OUTSTANDING_COVERAGE_NOT_PROVEN_THROUGH_PRICE_SESSION", "STALE_SHARE_FAIL_CLOSED_CORPORATE_ACTION_OR_UNVERIFIABLE_FRESHNESS", "missing_explicit_official_ex_date_on_share_relevant_event"], "method_id": "market_cap", "status": "INPUT_BLOCKED", "value": None},
        },
    },
}


class ValuationCoverageBuilderTests(unittest.TestCase):
    def test_counts_six_ticker_sample_with_exact_partition(self) -> None:
        summary = bvc.compute_valuation_coverage(
            SAMPLE_SIX_TICKERS,
            session="2026-11-27",
            denominator=6,
            source_artifact_identity="sha256:sample",
            denominator_source="sample_fixture",
        )
        self.assertEqual(summary["status"], "AVAILABLE")
        self.assertEqual(summary["as_of_session"], "2026-11-27")
        self.assertEqual(summary["denominator"], 6)

        by_id = {row["method_id"]: row for row in summary["metrics"]}
        self.assertEqual(by_id["market_cap"]["official"], 0)
        self.assertEqual(by_id["market_cap"]["research"], 4)
        self.assertEqual(by_id["market_cap"]["usable"], 4)
        self.assertEqual(by_id["market_cap"]["blocked"], 2)
        self.assertEqual(by_id["market_cap"]["not_applicable"], 0)

        self.assertEqual(by_id["EV/EBITDA"]["usable"], 0)
        self.assertEqual(by_id["EV/EBITDA"]["blocked"], 3)
        self.assertEqual(by_id["EV/EBITDA"]["not_applicable"], 3)
        self.assertEqual(
            by_id["EV/EBITDA"]["top_blockers"][0],
            {"code": "EXACT_EBITDA_COMPARABILITY_NOT_RETAINED", "count": 3},
        )

        # EVF P/E has applicability=NOT_APPLICABLE -> counted as not_applicable, not blocked
        self.assertEqual(by_id["P/E"]["usable"], 0)
        self.assertEqual(by_id["P/E"]["blocked"], 5)
        self.assertEqual(by_id["P/E"]["not_applicable"], 1)

        self.assertEqual(by_id["P/B_OFFICIAL_RESEARCH"]["research"], 1)
        self.assertEqual(by_id["P/B_OFFICIAL_RESEARCH"]["missing"], 5)

        for row in summary["metrics"]:
            total = (
                row["official"]
                + row["research"]
                + row["proxy"]
                + row["blocked"]
                + row["missing"]
                + row["not_applicable"]
            )
            self.assertEqual(total, 6, f"Partition mismatch for {row['method_id']}")

    def test_official_research_proxy_future_fields_and_blocked_zero_never_usable(self) -> None:
        records = {
            "AAA": {
                "valuation_methods": {
                    "EPS": {"value": 3200, "status": "OFFICIAL_QUALIFIED", "tier": "OFFICIAL", "share_basis": "OFFICIAL_SHARE_COUNT"},
                    "BVPS": {"value": 18500, "status": "AVAILABLE", "tier": "PROVIDER_RESEARCH"},
                    "P/E_TTM": {"value": 10.5, "status": "OFFLINE_RESEARCH_ONLY", "transcription_basis": "DUAL_READER_REVIEWED_TRANSCRIPTION"},
                    "earnings_yield": {"value": 0.095, "status": "READY_RESEARCH_PROXY"},
                    "EV/EBITDA": {"value": 0, "status": "INPUT_BLOCKED", "blocker_reason_codes": ["MISSING_DEBT_OR_CASH_INPUTS"]},
                }
            },
            "BBB": {
                "valuation_methods": {
                    "EPS": {"value": None, "status": "INPUT_BLOCKED", "blocker_reason_codes": ["EPS_INPUT_UNAVAILABLE"]},
                    "BVPS": {"value": None, "status": "NOT_APPLICABLE", "applicability": "NOT_APPLICABLE"},
                    "P/E_TTM": {"value": None, "status": "UNAVAILABLE"},
                    "earnings_yield": {"value": None, "status": "INPUT_BLOCKED", "blocker_reason_codes": ["EARNINGS_YIELD_INPUT_UNAVAILABLE"]},
                    "EV/EBITDA": {"value": None, "status": "NOT_APPLICABLE", "applicability": "NOT_APPLICABLE"},
                }
            },
        }
        summary = bvc.compute_valuation_coverage(records, session="2026-11-27", denominator=2)
        by_id = {row["method_id"]: row for row in summary["metrics"]}

        self.assertEqual(by_id["EPS"]["official"], 1)
        self.assertEqual(by_id["EPS"]["research"], 0)
        self.assertEqual(by_id["EPS"]["blocked"], 1)

        self.assertEqual(by_id["BVPS"]["official"], 0)
        self.assertEqual(by_id["BVPS"]["research"], 1)
        self.assertEqual(by_id["BVPS"]["not_applicable"], 1)

        self.assertEqual(by_id["P/E_TTM"]["research"], 1)
        self.assertEqual(by_id["P/E_TTM"]["missing"], 1)

        self.assertEqual(by_id["earnings_yield"]["proxy"], 1)
        self.assertEqual(by_id["earnings_yield"]["blocked"], 1)

        # Blocked EV/EBITDA with value=0 must stay blocked, never usable
        self.assertEqual(by_id["EV/EBITDA"]["usable"], 0)
        self.assertEqual(by_id["EV/EBITDA"]["blocked"], 1)
        self.assertEqual(by_id["EV/EBITDA"]["not_applicable"], 1)

    def test_empty_or_missing_denominator_is_unavailable_not_zero(self) -> None:
        empty = bvc.compute_valuation_coverage({}, session="2026-11-27", denominator=6)
        self.assertEqual(empty["status"], "UNAVAILABLE")
        self.assertEqual(empty["metrics"], [])

        no_denom = bvc.compute_valuation_coverage(SAMPLE_SIX_TICKERS, session="2026-11-27", denominator=None)
        self.assertEqual(no_denom["status"], "UNAVAILABLE")
        self.assertIsNone(no_denom["denominator"])
        self.assertEqual(no_denom["metrics"], [])

    def test_projection_strips_bloat_and_respects_public_vs_local_surface(self) -> None:
        raw = {
            "P/E_TTM": {
                "method_id": "P/E_TTM",
                "value": 12.3,
                "status": "OFFLINE_RESEARCH_ONLY",
                "tier": "PROVIDER_RESEARCH",
                "period_basis": "2026-Q3",
                "transcription_basis": "DUAL_READER_REVIEWED_TRANSCRIPTION",
                "blocker_reason_codes": [],
                "internal_debug_blob": {"huge": [1, 2, 3]},
                "raw_sql_query": "SELECT * FROM secret",
            }
        }
        # Default / PUBLIC strips provider-derived numeric values and marks value_redacted_for_public
        slim_public = bvc.project_valuation_methods(raw)
        self.assertIn("P/E_TTM", slim_public)
        self.assertIsNone(slim_public["P/E_TTM"]["value"])
        self.assertTrue(slim_public["P/E_TTM"]["value_redacted_for_public"])
        self.assertEqual(slim_public["P/E_TTM"]["tier"], "PROVIDER_RESEARCH")
        self.assertEqual(slim_public["P/E_TTM"]["transcription_basis"], "DUAL_READER_REVIEWED_TRANSCRIPTION")
        self.assertNotIn("internal_debug_blob", slim_public["P/E_TTM"])
        self.assertNotIn("raw_sql_query", slim_public["P/E_TTM"])

        # Classification still counts pre-redacted PUBLIC record as RESEARCH (not MISSING)
        cls_redacted = bvc.classify_method_record("P/E_TTM", slim_public["P/E_TTM"])
        self.assertEqual(cls_redacted["authority_class"], "RESEARCH")
        self.assertTrue(cls_redacted["has_usable_value"])
        self.assertTrue(cls_redacted["is_redacted_public"])

        # LOCAL retains full numeric value while still stripping bloat
        slim_local = bvc.project_valuation_methods(raw, publication_surface="LOCAL")
        self.assertEqual(slim_local["P/E_TTM"]["value"], 12.3)
        self.assertNotIn("internal_debug_blob", slim_local["P/E_TTM"])
        self.assertNotIn("raw_sql_query", slim_local["P/E_TTM"])

    def test_market_close_turnover_proxy_extraction_and_session_guard(self) -> None:
        mc = {
            "session": "2026-11-27",
            "components": {
                "universe_turnover_proxy": {
                    "status": "AVAILABLE",
                    "method": "AGGREGATED_UNIVERSE_TURNOVER_PROXY",
                    "authority": "NON_AUTHORITATIVE_RESEARCH_PROXY",
                    "is_official_liquidity": False,
                    "ratio": 0.82,
                    "covered_ticker_count": 800,
                    "eligible_universe_count": 956,
                    "coverage_ratio": 0.83682,
                    "scope": "ELIGIBLE_SAME_SESSION_DESCRIPTIVE_UNIVERSE",
                    "reason_codes": [],
                }
            },
            "interpretation": {
                "turnover_proxy_label": "BOUNCE_LOW_LIQUIDITY_UNCONFIRMED",
            },
        }
        extracted = bvc.extract_market_close_turnover_proxy(mc, expected_session="2026-11-27")
        self.assertIsNotNone(extracted)
        assert extracted is not None
        self.assertEqual(extracted["authority"], "NON_AUTHORITATIVE_RESEARCH_PROXY")
        self.assertFalse(extracted["is_official_liquidity"])
        self.assertEqual(extracted["turnover_proxy_label"], "BOUNCE_LOW_LIQUIDITY_UNCONFIRMED")
        # Default PUBLIC strips ratio and marks redacted while keeping coverage counts
        self.assertIsNone(extracted["ratio"])
        self.assertTrue(extracted["value_redacted_for_public"])
        self.assertEqual(extracted["covered_ticker_count"], 800)

        extracted_local = bvc.extract_market_close_turnover_proxy(
            mc, expected_session="2026-11-27", publication_surface="LOCAL"
        )
        assert extracted_local is not None
        self.assertEqual(extracted_local["ratio"], 0.82)

        # Mismatched session fails closed to None
        self.assertIsNone(bvc.extract_market_close_turnover_proxy(mc, expected_session="2026-11-28"))

    def test_public_safety_guard_rejects_secrets_and_local_paths(self) -> None:
        with self.assertRaises(ValueError):
            bvc.assert_public_safe({"api_key": "secret-token"})
        with self.assertRaises(ValueError):
            bvc.assert_public_safe({"note": r"T:\StockLookup\private\file.json"})
        with self.assertRaises(ValueError):
            bvc.assert_public_safe({"note": "/Users/alice/private/file.json"})
        # Relative public hint passes cleanly
        bvc.assert_public_safe({"source_artifact_path_hint": "data/workspace_index.json"})

    def test_cli_workspace_dir_and_integrated_decision_modes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ws_dir = root / "data"
            detail_dir = ws_dir / "workspace_detail"
            detail_dir.mkdir(parents=True)

            (ws_dir / "workspace_index.json").write_text(
                json.dumps(_producer_index("2026-11-27", {"H": ["HPG"], "S": ["SSI"]}, denominator=2)),
                encoding="utf-8",
            )
            (detail_dir / "H.json").write_text(
                json.dumps(_producer_shard("2026-11-27", "H", {
                    "HPG": {
                        "ticker": "HPG",
                        "valuation": {"method_diagnostics": SAMPLE_SIX_TICKERS["HPG"]["valuation_methods"]},
                    }
                })),
                encoding="utf-8",
            )
            (detail_dir / "S.json").write_text(
                json.dumps(_producer_shard("2026-11-27", "S", {
                    "SSI": {
                        "ticker": "SSI",
                        "valuation": {"method_diagnostics": SAMPLE_SIX_TICKERS["SSI"]["valuation_methods"]},
                    }
                })),
                encoding="utf-8",
            )

            out_ws = root / "out_ws.json"
            rc = bvc.main(["--workspace-dir", str(ws_dir), "--output", str(out_ws)])
            self.assertEqual(rc, 0)
            doc = json.loads(out_ws.read_text(encoding="utf-8"))
            self.assertEqual(doc["status"], "AVAILABLE")
            self.assertEqual(doc["denominator"], 2)
            by_id = {m["method_id"]: m for m in doc["metrics"]}
            self.assertEqual(by_id["market_cap"]["research"], 1)
            self.assertEqual(by_id["market_cap"]["blocked"], 1)

            # Integrated decision + ticker projection mode
            id_path = root / "integrated_decision_v1_artifact.json"
            id_path.write_text(
                json.dumps({
                    "as_of_session": "2026-11-27",
                    "artifact_identity": "sha256:producer",
                    "coverage": {"ticker_denominator": 6},
                    "ticker_decisions": list(SAMPLE_SIX_TICKERS.values()),
                }),
                encoding="utf-8",
            )
            out_id = root / "out_id.json"
            out_proj = root / "out_proj.json"
            rc2 = bvc.main([
                "--integrated-decision",
                str(id_path),
                "--output",
                str(out_id),
                "--emit-ticker-projection",
                str(out_proj),
            ])
            self.assertEqual(rc2, 0)
            proj = json.loads(out_proj.read_text(encoding="utf-8"))
            self.assertEqual(proj["publication_surface"], "PUBLIC")
            self.assertEqual(proj["ticker_count"], 6)
            self.assertIn("HPG", proj["tickers"])
            self.assertIsNone(proj["tickers"]["HPG"]["P/B_CURRENT_RESEARCH"]["value"])
            self.assertTrue(proj["tickers"]["HPG"]["P/B_CURRENT_RESEARCH"]["value_redacted_for_public"])

            # LOCAL surface preserves numeric values in CLI mode
            out_proj_local = root / "out_proj_local.json"
            rc3 = bvc.main([
                "--integrated-decision",
                str(id_path),
                "--output",
                str(out_id),
                "--emit-ticker-projection",
                str(out_proj_local),
                "--surface",
                "LOCAL",
            ])
            self.assertEqual(rc3, 0)
            proj_local = json.loads(out_proj_local.read_text(encoding="utf-8"))
            self.assertEqual(proj_local["publication_surface"], "LOCAL")
            self.assertEqual(proj_local["tickers"]["HPG"]["P/B_CURRENT_RESEARCH"]["value"], 1.2019)

    def test_publish_dashboard_allows_valuation_coverage_artifacts(self) -> None:
        self.assertTrue(publish_dashboard.is_safe_web_artifact("data/valuation_coverage_summary.json"))
        self.assertTrue(publish_dashboard.is_safe_web_artifact("data/valuation_methods_index.json"))

    def test_publish_dashboard_surface_sanitization_public_vs_local_and_missing_default(self) -> None:
        self.assertEqual(publish_dashboard.normalize_publication_surface(None), "PUBLIC")
        self.assertEqual(publish_dashboard.normalize_publication_surface(""), "PUBLIC")
        self.assertEqual(publish_dashboard.normalize_publication_surface("UNKNOWN"), "PUBLIC")
        self.assertEqual(publish_dashboard.normalize_publication_surface("PUBLIC"), "PUBLIC")
        self.assertEqual(publish_dashboard.normalize_publication_surface("LOCAL"), "LOCAL")

        sample_payload = {
            "as_of_session": "2026-11-27",
            "coverage": {"ticker_denominator": 1683},
            "tickers": {
                "PAN": {
                    "current_price": 28400,
                    "valuation": {
                        "method_diagnostics": {
                            "P/B_CURRENT_RESEARCH": {
                                "status": "RESEARCH_USABLE",
                                "value": 0.3916,
                                "period_basis": "POINT_IN_TIME_BALANCE_SHEET",
                            }
                        },
                        "official_financial_context": [
                            {"canonical_metric": "revenue", "normalized_value": 123456789, "currency": "VND"}
                        ],
                    },
                }
            },
        }
        pub = publish_dashboard.sanitize_public_data_payload(sample_payload)
        self.assertEqual(pub["publication_surface"], "PUBLIC")
        self.assertEqual(pub["data_rights_note"], publish_dashboard.PUBLIC_STATUS_ONLY_NOTE)
        self.assertEqual(pub["coverage"]["ticker_denominator"], 1683)
        self.assertIsNone(pub["tickers"]["PAN"]["current_price"])
        self.assertTrue(pub["tickers"]["PAN"]["value_redacted_for_public"])
        pb_pub = pub["tickers"]["PAN"]["valuation"]["method_diagnostics"]["P/B_CURRENT_RESEARCH"]
        self.assertIsNone(pb_pub["value"])
        self.assertTrue(pb_pub["value_redacted_for_public"])
        self.assertEqual(pb_pub["status"], "RESEARCH_USABLE")
        # Official issuer filing context remains intact on PUBLIC
        self.assertEqual(pub["tickers"]["PAN"]["valuation"]["official_financial_context"][0]["normalized_value"], 123456789)

        loc = publish_dashboard.sanitize_public_data_payload(sample_payload, publication_surface="LOCAL")
        self.assertEqual(loc["publication_surface"], "LOCAL")
        self.assertEqual(loc["tickers"]["PAN"]["current_price"], 28400)
        self.assertEqual(loc["tickers"]["PAN"]["valuation"]["method_diagnostics"]["P/B_CURRENT_RESEARCH"]["value"], 0.3916)

        with tempfile.TemporaryDirectory() as tmp:
            src_json = Path(tmp) / "src.json"
            dst_pub = Path(tmp) / "pub.json"
            dst_loc = Path(tmp) / "loc.json"
            src_json.write_text(json.dumps(sample_payload), encoding="utf-8")

            publish_dashboard.publish_artifact_for_surface(src_json, dst_pub, relative="data/sample.json", publication_surface="PUBLIC")
            publish_dashboard.publish_artifact_for_surface(src_json, dst_loc, relative="data/sample.json", publication_surface="LOCAL")
            written_pub = json.loads(dst_pub.read_text(encoding="utf-8"))
            written_loc = json.loads(dst_loc.read_text(encoding="utf-8"))
            self.assertEqual(written_pub["publication_surface"], "PUBLIC")
            self.assertIsNone(written_pub["tickers"]["PAN"]["valuation"]["method_diagnostics"]["P/B_CURRENT_RESEARCH"]["value"])
            self.assertEqual(written_loc["tickers"]["PAN"]["valuation"]["method_diagnostics"]["P/B_CURRENT_RESEARCH"]["value"], 0.3916)

        # Screener fallback content strips numeric columns on PUBLIC and retains them on LOCAL
        csv_rows = [{"ticker": "HPG", "exchange": "HSX", "date": "2026-11-27", "close": "27500", "pe": "12.5", "structure": "up"}]
        pub_js = publish_dashboard.screener_fallback_content(csv_rows, [], "2026-11-27", "2026-11-27T18:00:00+07:00")
        self.assertIn('"publication_surface":"PUBLIC"', pub_js)
        self.assertNotIn("27500", pub_js)
        self.assertNotIn("12.5", pub_js)
        loc_js = publish_dashboard.screener_fallback_content(csv_rows, [], "2026-11-27", "2026-11-27T18:00:00+07:00", publication_surface="LOCAL")
        self.assertIn('"publication_surface":"LOCAL"', loc_js)
        self.assertIn("27500", loc_js)
        self.assertIn("12.5", loc_js)


class WorkspaceDetailProducerContractTests(unittest.TestCase):
    """--workspace-dir must read the real Producer read model and never report a silent zero.

    Regression for the 2026-12-17 private Dashboard: the Engine writes shard cards under
    ``tickers`` (workspace_detail_shard/v1) but this reader looked for ``cards``, so a
    populated workspace produced ``UNAVAILABLE / 0`` with exit code 0.
    """

    SESSION = "2026-11-27"

    def _write(self, ws_dir: Path, shards: dict, *, index: dict | None = None, session: str | None = None) -> None:
        session = session or self.SESSION
        detail_dir = ws_dir / "workspace_detail"
        detail_dir.mkdir(parents=True, exist_ok=True)
        layout = {key: list(cards) for key, cards in shards.items()}
        (ws_dir / "workspace_index.json").write_text(
            json.dumps(index if index is not None else _producer_index(session, layout)), encoding="utf-8")
        for key, cards in shards.items():
            (detail_dir / f"{key}.json").write_text(json.dumps(_producer_shard(session, key, cards)), encoding="utf-8")

    @staticmethod
    def _card(ticker: str) -> dict:
        return {"ticker": ticker,
                "valuation": {"method_diagnostics": SAMPLE_SIX_TICKERS[ticker]["valuation_methods"]}}

    def _run(self, ws_dir: Path, *extra: str) -> tuple[int, dict, dict]:
        out = ws_dir.parent / "summary.json"
        proj = ws_dir.parent / "methods.json"
        rc = bvc.main(["--workspace-dir", str(ws_dir), "--output", str(out),
                       "--emit-ticker-projection", str(proj), *extra])
        return rc, json.loads(out.read_text(encoding="utf-8")), json.loads(proj.read_text(encoding="utf-8"))

    def _producer_layout(self) -> dict:
        shards: dict = {}
        for ticker in SAMPLE_SIX_TICKERS:
            shards.setdefault(ticker[0], {})[ticker] = self._card(ticker)
        return shards

    def test_producer_shaped_shards_are_counted_with_consistent_projection(self) -> None:
        for surface in ("PUBLIC", "LOCAL"):
            with self.subTest(surface=surface), tempfile.TemporaryDirectory() as tmp:
                ws_dir = Path(tmp) / "data"
                self._write(ws_dir, self._producer_layout())
                rc, summary, proj = self._run(ws_dir, "--surface", surface, "--session", self.SESSION)
                self.assertEqual(rc, 0)
                self.assertEqual(summary["status"], "AVAILABLE")
                self.assertEqual(summary["reason_codes"], [])
                self.assertEqual(summary["denominator"], len(SAMPLE_SIX_TICKERS))
                self.assertEqual(summary["observed_ticker_count"], len(SAMPLE_SIX_TICKERS))
                # The methods index and the summary describe the same ticker population.
                self.assertEqual(set(proj["tickers"]), set(SAMPLE_SIX_TICKERS))
                self.assertEqual(proj["ticker_count"], summary["observed_ticker_count"])
                for metric in summary["metrics"]:
                    buckets = sum(
                        metric[k]
                        for k in (
                            "official",
                            "research",
                            "proxy",
                            "research_eligible_no_value",
                            "blocked",
                            "missing",
                            "not_applicable",
                        )
                    )
                    self.assertEqual(buckets, summary["denominator"], metric["method_id"])
                    projected_usable = sum(
                        1 for methods in proj["tickers"].values()
                        if bvc.classify_method_record(metric["method_id"], methods.get(metric["method_id"]))["coverage_bucket"]
                        in ("official", "research", "proxy"))
                    self.assertEqual(projected_usable, metric["usable"], metric["method_id"])
                hpg = proj["tickers"]["HPG"]["P/B_CURRENT_RESEARCH"]
                if surface == "PUBLIC":
                    self.assertEqual(summary["publication_surface"], "PUBLIC")
                    self.assertIn("data_rights_note", summary)
                    self.assertIsNone(hpg["value"])
                    self.assertTrue(hpg["value_redacted_for_public"])
                    self.assertEqual(hpg["status"], "RESEARCH_USABLE")
                else:
                    self.assertEqual(summary["publication_surface"], "LOCAL")
                    self.assertNotIn("data_rights_note", summary)
                    self.assertEqual(hpg["value"], 1.2019)

    def test_valid_empty_inputs_stay_unavailable_without_failing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            ws_dir.mkdir()
            (ws_dir / "workspace_index.json").write_text(json.dumps(_producer_index(self.SESSION, {})), encoding="utf-8")
            rc, summary, proj = self._run(ws_dir)
            self.assertEqual(rc, 0)
            self.assertEqual(summary["status"], "UNAVAILABLE")
            self.assertEqual(summary["reason_codes"], ["NO_VALUATION_METHOD_RECORDS"])
            self.assertIsNone(summary["denominator"])
            self.assertEqual(proj["ticker_count"], 0)
            self.assertNotIn("status", proj)

    def test_cards_without_valuation_methods_are_a_legitimate_absence(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            self._write(ws_dir, {"H": {"HPG": {"ticker": "HPG", "valuation": {}}}})
            rc, summary, _ = self._run(ws_dir)
            self.assertEqual(rc, 0)
            self.assertEqual(summary["status"], "UNAVAILABLE")
            self.assertEqual(summary["reason_codes"], ["NO_VALUATION_METHOD_RECORDS"])

    def _assert_incompatible(self, ws_dir: Path, detail_prefix: str, *extra: str) -> dict:
        rc, summary, proj = self._run(ws_dir, *extra)
        self.assertEqual(rc, bvc.EXIT_WORKSPACE_SCHEMA_INCOMPATIBLE)
        self.assertEqual(summary["status"], "UNAVAILABLE")
        self.assertEqual(summary["reason_codes"][0], "WORKSPACE_DETAIL_SCHEMA_INCOMPATIBLE")
        self.assertTrue(summary["reason_codes"][1].startswith(detail_prefix), summary["reason_codes"])
        self.assertEqual(summary["observed_ticker_count"], 0)
        self.assertEqual(proj["status"], "UNAVAILABLE")
        self.assertEqual(proj["ticker_count"], 0)
        bvc.assert_public_safe(summary)
        return summary

    def test_populated_shards_under_a_foreign_key_fail_visibly(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            self._write(ws_dir, {"H": {"HPG": self._card("HPG")}})
            shard_path = ws_dir / "workspace_detail" / "H.json"
            shard = json.loads(shard_path.read_text(encoding="utf-8"))
            shard["cards"] = shard.pop("tickers")  # the pre-fix reader's expectation
            shard_path.write_text(json.dumps(shard), encoding="utf-8")
            self._assert_incompatible(ws_dir, "WORKSPACE_DETAIL_SHARD_TICKERS_MISSING:H.json")

    def test_missing_or_malformed_shard_payloads_fail_visibly(self) -> None:
        cases = {
            "unreadable_json": ("{not json", "WORKSPACE_DETAIL_SHARD_UNREADABLE:H.json"),
            "not_an_object": ("[]", "WORKSPACE_DETAIL_SHARD_NOT_OBJECT:H.json"),
            "foreign_contract": (None, "WORKSPACE_DETAIL_SHARD_CONTRACT_UNSUPPORTED:H.json"),
            "card_not_object": (None, "WORKSPACE_DETAIL_CARD_NOT_OBJECT:H.json:HPG"),
            "count_mismatch": (None, "WORKSPACE_DETAIL_SHARD_COUNT_MISMATCH:H.json"),
            "shard_file_missing": (None, "WORKSPACE_DETAIL_NO_READABLE_TICKERS"),
            "ticker_dropped": (None, "WORKSPACE_DETAIL_INDEX_TICKER_MISMATCH:missing=1:extra=0"),
        }
        for name, (raw, prefix) in cases.items():
            with self.subTest(case=name), tempfile.TemporaryDirectory() as tmp:
                ws_dir = Path(tmp) / "data"
                self._write(ws_dir, {"H": {"HPG": self._card("HPG")}, "S": {"SSI": self._card("SSI")}})
                shard_path = ws_dir / "workspace_detail" / "H.json"
                shard = json.loads(shard_path.read_text(encoding="utf-8"))
                if raw is not None:
                    shard_path.write_text(raw, encoding="utf-8")
                elif name == "foreign_contract":
                    shard["contract_version"] = "workspace_detail_shard/v0"
                elif name == "card_not_object":
                    shard["tickers"]["HPG"] = "HPG"
                elif name == "count_mismatch":
                    shard["ticker_count"] = 2
                elif name == "shard_file_missing":
                    shard_path.unlink()
                    (ws_dir / "workspace_detail" / "S.json").unlink()
                elif name == "ticker_dropped":
                    shard["tickers"] = {}
                    shard["ticker_count"] = 0
                if raw is None and shard_path.exists():
                    shard_path.write_text(json.dumps(shard), encoding="utf-8")
                self._assert_incompatible(ws_dir, prefix)

    def test_manifest_shard_missing_fails_visibly(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            self._write(ws_dir, {"H": {"HPG": self._card("HPG")}})
            index = json.loads((ws_dir / "workspace_index.json").read_text(encoding="utf-8"))
            index["shard_manifest"]["Z"] = {"path": "data/workspace_detail/Z.json", "ticker_count": 0}
            (ws_dir / "workspace_index.json").write_text(json.dumps(index), encoding="utf-8")
            self._assert_incompatible(ws_dir, "WORKSPACE_DETAIL_MANIFEST_SHARD_MISSING:Z.json")

    def test_session_mismatch_fails_visibly_and_replaces_stale_outputs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            self._write(ws_dir, {"H": {"HPG": self._card("HPG")}})
            rc, summary, _ = self._run(ws_dir)
            self.assertEqual((rc, summary["status"]), (0, "AVAILABLE"))
            # Shard from another session than its index.
            shard_path = ws_dir / "workspace_detail" / "H.json"
            shard = json.loads(shard_path.read_text(encoding="utf-8"))
            shard_path.write_text(json.dumps({**shard, "as_of_session": "2026-11-26"}), encoding="utf-8")
            self._assert_incompatible(ws_dir, "WORKSPACE_DETAIL_SESSION_MISMATCH:H.json")
            # Whole read model from another session than the requested one: the previous
            # AVAILABLE summary is replaced by an UNAVAILABLE one for the requested session.
            shard_path.write_text(json.dumps(shard), encoding="utf-8")
            summary = self._assert_incompatible(ws_dir, "WORKSPACE_SESSION_MISMATCH", "--session", "2026-12-17")
            self.assertEqual(summary["as_of_session"], "2026-12-17")

    def test_inconsistent_populated_inputs_fail_visibly(self) -> None:
        """Blocker (1): a populated read model that is internally inconsistent is never AVAILABLE."""
        import hashlib

        def pin_sha(ws_dir: Path, index: dict) -> None:
            for key in index["shard_manifest"]:
                raw = (ws_dir / "workspace_detail" / f"{key}.json").read_bytes()
                index["shard_manifest"][key]["sha256"] = hashlib.sha256(raw).hexdigest()

        cases = {
            "index_session_missing": "WORKSPACE_INDEX_SESSION_MISSING",
            "denominator_mismatch": "WORKSPACE_INDEX_DENOMINATOR_MISMATCH:500!=2",
            "manifest_sha256_mismatch": "WORKSPACE_DETAIL_MANIFEST_SHA256_MISMATCH:H.json",
            "card_ticker_mismatch": "WORKSPACE_DETAIL_CARD_TICKER_MISMATCH:H.json:HPG",
            "method_not_object": "WORKSPACE_DETAIL_METHOD_NOT_OBJECT:H.json:HPG:P/E",
            "methods_not_object": "WORKSPACE_DETAIL_METHODS_NOT_OBJECT:H.json:HPG",
            "source_identity_mismatch": "WORKSPACE_DETAIL_SOURCE_IDENTITY_MISMATCH:H.json",
        }
        for name, prefix in cases.items():
            with self.subTest(case=name), tempfile.TemporaryDirectory() as tmp:
                ws_dir = Path(tmp) / "data"
                self._write(ws_dir, {"H": {"HPG": self._card("HPG")}, "S": {"SSI": self._card("SSI")}})
                index_path = ws_dir / "workspace_index.json"
                shard_path = ws_dir / "workspace_detail" / "H.json"
                index = json.loads(index_path.read_text(encoding="utf-8"))
                shard = json.loads(shard_path.read_text(encoding="utf-8"))
                if name == "index_session_missing":
                    index.pop("as_of_session")
                    shard["as_of_session"] = "2026-11-25"
                elif name == "denominator_mismatch":
                    index["coverage"]["ticker_denominator"] = 500
                elif name == "card_ticker_mismatch":
                    shard["tickers"]["HPG"]["ticker"] = "DEF"
                elif name == "method_not_object":
                    shard["tickers"]["HPG"]["valuation"]["method_diagnostics"]["P/E"] = "invalid"
                elif name == "methods_not_object":
                    shard["tickers"]["HPG"]["valuation"]["method_diagnostics"] = []
                elif name == "source_identity_mismatch":
                    shard["source_artifact_identity"] = "stale"
                shard_path.write_text(json.dumps(shard), encoding="utf-8")
                pin_sha(ws_dir, index)
                if name == "manifest_sha256_mismatch":
                    index["shard_manifest"]["H"]["sha256"] = "0" * 64
                index_path.write_text(json.dumps(index), encoding="utf-8")
                self._assert_incompatible(ws_dir, prefix)

    def test_pinned_consistent_inputs_stay_available(self) -> None:
        import hashlib

        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            self._write(ws_dir, self._producer_layout())
            index_path = ws_dir / "workspace_index.json"
            index = json.loads(index_path.read_text(encoding="utf-8"))
            for key in index["shard_manifest"]:
                raw = (ws_dir / "workspace_detail" / f"{key}.json").read_bytes()
                index["shard_manifest"][key]["sha256"] = hashlib.sha256(raw).hexdigest()
            index_path.write_text(json.dumps(index), encoding="utf-8")
            rc, summary, _ = self._run(ws_dir, "--session", self.SESSION)
            self.assertEqual((rc, summary["status"], summary["reason_codes"]), (0, "AVAILABLE", []))

    def test_public_projection_redacts_non_numeric_values_and_guard_rejects_leaks(self) -> None:
        """Blocker (2): PUBLIC projection must never leak stringified or non-null values."""
        raw = {
            "P/E_TTM": {"status": "RESEARCH_USABLE", "value": "12.3456789"},
            "P/B": {"status": "RESEARCH_USABLE", "value": float("nan")},
            "P/S": {"status": "RESEARCH_USABLE", "value": {"raw": 3.5}},
            "market_cap": {"status": "RESEARCH_USABLE", "value": 1000.0},
        }
        pub = bvc.project_valuation_methods(raw, publication_surface="PUBLIC")
        for mid in raw:
            self.assertIsNone(pub[mid]["value"], mid)
            self.assertTrue(pub[mid]["value_redacted_for_public"], mid)
        self.assertTrue(pub["market_cap"].get("value_available"))
        self.assertIs(pub["P/E_TTM"].get("value_available"), False)
        self.assertEqual(
            bvc.classify_method_record("P/E_TTM", pub["P/E_TTM"])["coverage_bucket"],
            "research_eligible_no_value",
        )

        # Defense-in-depth: assert_public_safe rejects any non-null PUBLIC value or proxy ratio.
        with self.assertRaisesRegex(ValueError, "PUBLIC_VALUE_LEAK"):
            bvc.assert_public_safe({
                "publication_surface": "PUBLIC",
                "contract_version": bvc.PROJECTION_CONTRACT_VERSION,
                "tickers": {"ABC": {"P/E_TTM": {"value": "12.3456789"}}},
            })
        with self.assertRaisesRegex(ValueError, "PUBLIC_VALUE_LEAK"):
            bvc.assert_public_safe({
                "publication_surface": "PUBLIC",
                "contract_version": bvc.CONTRACT_VERSION,
                "market_close_turnover_proxy": {"ratio": "0.15"},
            })

    def test_research_eligible_no_value_bucket_is_separate_from_usable_and_missing(self) -> None:
        """Blocker (3): RESEARCH_USABLE with null value goes to research_eligible_no_value, not usable or missing."""
        records = {
            "AAA": {
                "ticker": "AAA",
                "valuation": {
                    "method_diagnostics": {
                        "P/B_CURRENT_RESEARCH": {"status": "RESEARCH_USABLE", "value": 1.25},
                    }
                },
            },
            "BBB": {
                "ticker": "BBB",
                "valuation": {
                    "method_diagnostics": {
                        "P/B_CURRENT_RESEARCH": {
                            "status": "RESEARCH_USABLE",
                            "distribution_status": "STATUS_ONLY",
                            "availability_state": "AVAILABLE_QUALIFIED",
                            "value": None,
                        },
                    }
                },
            },
            "CCC": {
                "ticker": "CCC",
                "valuation": {
                    "method_diagnostics": {
                        "P/B_CURRENT_RESEARCH": {"status": "INPUT_BLOCKED", "blocker_reason_codes": ["MISSING_PRICE"], "value": None},
                    }
                },
            },
            "DDD": {
                "ticker": "DDD",
                "valuation": {
                    "method_diagnostics": {
                        "P/B_CURRENT_RESEARCH": {"status": None, "value": None},
                    }
                },
            },
        }
        for surface in ("LOCAL", "PUBLIC"):
            with self.subTest(surface=surface):
                summary = bvc.compute_valuation_coverage(
                    records, session="2026-12-17", denominator=5, publication_surface=surface
                )
                self.assertEqual(summary["schema_version"], "1.2.0")
                self.assertEqual(summary["status"], "AVAILABLE")
                self.assertEqual(len(summary["metrics"]), 1)
                m = summary["metrics"][0]
                self.assertEqual(m["usable"], 1)
                self.assertEqual(m["research"], 1)
                self.assertEqual(m["research_eligible_no_value"], 1)
                self.assertEqual(m["blocked"], 1)
                self.assertEqual(m["missing"], 2)  # DDD + 1 absent from denominator=5
                self.assertEqual(m["not_applicable"], 0)
                total = (
                    m["official"]
                    + m["research"]
                    + m["proxy"]
                    + m["research_eligible_no_value"]
                    + m["blocked"]
                    + m["missing"]
                    + m["not_applicable"]
                )
                self.assertEqual(total, 5)
                self.assertAlmostEqual(m["usable_ratio"], 0.2, places=6)
                bvc.assert_public_safe(summary)

        # Projection on PUBLIC must keep value=None and never leak numeric values.
        proj = bvc.build_ticker_projection_payload(
            records,
            session="2026-12-17",
            source_artifact_identity="unit",
            source_artifact_path_hint="unit",
            publication_surface="PUBLIC",
        )
        bvc.assert_public_safe(proj)
        self.assertIsNone(proj["tickers"]["AAA"]["P/B_CURRENT_RESEARCH"]["value"])
        self.assertTrue(proj["tickers"]["AAA"]["P/B_CURRENT_RESEARCH"]["value_available"])
        self.assertIsNone(proj["tickers"]["BBB"]["P/B_CURRENT_RESEARCH"]["value"])
        self.assertNotIn("value_available", proj["tickers"]["BBB"]["P/B_CURRENT_RESEARCH"])
        self.assertEqual(
            bvc.classify_method_record("P/B_CURRENT_RESEARCH", proj["tickers"]["BBB"]["P/B_CURRENT_RESEARCH"])["coverage_bucket"],
            "research_eligible_no_value",
        )


class MergeBlockerRegressionTests(WorkspaceDetailProducerContractTests):
    """PR #46 merge blockers: method field types, silent drops, PUBLIC numeric strings, distribution."""

    def _single(self, record: dict) -> dict:
        return {"H": {"HPG": {"ticker": "HPG", "valuation": {"method_diagnostics": {"P/B": record}}}}}

    def test_invalid_method_field_types_fail_visibly(self) -> None:
        base = {"status": "RESEARCH_USABLE", "value": 1.2}
        cases = {
            "value_numeric_string": ({**base, "value": "1.2"}, "WORKSPACE_DETAIL_METHOD_VALUE_TYPE:H.json:HPG:P/B"),
            "value_bool": ({**base, "value": True}, "WORKSPACE_DETAIL_METHOD_VALUE_TYPE:H.json:HPG:P/B"),
            "value_nested": ({**base, "value": {"x": 1}}, "WORKSPACE_DETAIL_METHOD_VALUE_TYPE:H.json:HPG:P/B"),
            "status_int": ({**base, "status": 5}, "WORKSPACE_DETAIL_METHOD_FIELD_TYPE:H.json:HPG:P/B:status"),
            "distribution_list": ({**base, "distribution_status": ["DENY"]},
                                  "WORKSPACE_DETAIL_METHOD_FIELD_TYPE:H.json:HPG:P/B:distribution_status"),
            "reason_codes_str": ({**base, "reason_codes": "X"}, "WORKSPACE_DETAIL_METHOD_FIELD_TYPE:H.json:HPG:P/B:reason_codes"),
            "limitations_numbers": ({**base, "limitations": [1]}, "WORKSPACE_DETAIL_METHOD_FIELD_TYPE:H.json:HPG:P/B:limitations"),
            "flag_string": ({**base, "value_redacted_for_public": "yes"},
                            "WORKSPACE_DETAIL_METHOD_FIELD_TYPE:H.json:HPG:P/B:value_redacted_for_public"),
        }
        for name, (record, prefix) in cases.items():
            with self.subTest(case=name), tempfile.TemporaryDirectory() as tmp:
                ws_dir = Path(tmp) / "data"
                self._write(ws_dir, self._single(record))
                self._assert_incompatible(ws_dir, prefix)

    def test_legitimate_unavailable_and_withheld_records_stay_valid(self) -> None:
        records = [
            {"status": "RESEARCH_USABLE", "value": None, "distribution_status": "STATUS_ONLY",
             "distribution_reason": "PROVIDER_RIGHTS", "value_redacted_for_public": True},
            {"availability": "UNAVAILABLE", "value": None, "distribution_status": "DENY", "reason_codes": ["NO_RIGHTS"]},
            {"status": "BLOCKED", "value": None, "blocker_reason_codes": ["MISSING_EQUITY"]},
        ]
        for record in records:
            with self.subTest(record=record), tempfile.TemporaryDirectory() as tmp:
                ws_dir = Path(tmp) / "data"
                self._write(ws_dir, self._single(record))
                rc, summary, _ = self._run(ws_dir)
                self.assertEqual(rc, 0)
                self.assertEqual(summary["status"], "AVAILABLE")

    def test_declared_silent_ticker_drops_fail_visibly(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            layout = {"H": {"HPG": self._card("HPG")}}
            self._write(ws_dir, layout)
            index = json.loads((ws_dir / "workspace_index.json").read_text(encoding="utf-8"))
            index["coverage"]["zero_silent_ticker_drops"] = False
            (ws_dir / "workspace_index.json").write_text(json.dumps(index), encoding="utf-8")
            self._assert_incompatible(ws_dir, "WORKSPACE_INDEX_SILENT_TICKER_DROPS_DECLARED")

    def test_research_eligibility_is_not_value_availability(self) -> None:
        withheld = {"status": "RESEARCH_USABLE", "value": None, "distribution_status": "STATUS_ONLY",
                    "value_redacted_for_public": True}
        denied = {"availability": "UNAVAILABLE", "value": None, "distribution_status": "DENY"}
        layout = {
            "A": {"AAA": {"ticker": "AAA", "valuation": {"method_diagnostics": {"P/B_CURRENT_RESEARCH": withheld}}}},
            "B": {"BBB": {"ticker": "BBB", "valuation": {"method_diagnostics": {"P/B_CURRENT_RESEARCH": denied}}}},
        }
        for surface in ("PUBLIC", "LOCAL"):
            with self.subTest(surface=surface), tempfile.TemporaryDirectory() as tmp:
                ws_dir = Path(tmp) / "data"
                self._write(ws_dir, layout)
                rc, summary, _ = self._run(ws_dir, "--surface", surface)
                self.assertEqual(rc, 0)
                metric = next(m for m in summary["metrics"] if m["method_id"] == "P/B_CURRENT_RESEARCH")
                self.assertEqual(metric["usable"], 0)
                self.assertEqual(metric["research_eligible_no_value"], 1)
                self.assertEqual(metric["research_eligible_withheld_by_distribution"], 1)
                self.assertEqual(summary["distribution_status_counts"], {"DENY": 1, "STATUS_ONLY": 1})
                bvc.assert_public_safe(summary)


class PublicNumericStringProtectionTests(unittest.TestCase):
    """PUBLIC field-level distribution rights hold for numbers and numeric strings at any depth."""

    def _project(self, methods: dict, surface: str) -> dict:
        return bvc.build_ticker_projection_payload(
            {"HPG": {"valuation_methods": methods}}, session="2026-12-17", source_artifact_identity="unit",
            source_artifact_path_hint="unit", publication_surface=surface)["tickers"]["HPG"]

    def test_projection_drops_numeric_strings_outside_value(self) -> None:
        methods = {"P/B": {"status": "RESEARCH_USABLE", "value": 1.2, "source": "12.5", "tier": "1,202",
                           "limitations": ["CURRENT_RESEARCH_ONLY", "1.5", 3], "reporting_period": "2026-Q3",
                           "period_basis": "2024", "as_of_session": "2026-12-17"}}
        original = json.loads(json.dumps(methods))
        rec = self._project(methods, "PUBLIC")["P/B"]
        self.assertIsNone(rec["value"])
        self.assertTrue(rec["value_redacted_for_public"])
        self.assertNotIn("source", rec)
        self.assertNotIn("tier", rec)
        self.assertEqual(rec["limitations"], ["CURRENT_RESEARCH_ONLY"])
        self.assertEqual(rec["status"], "RESEARCH_USABLE")
        self.assertEqual(rec["reporting_period"], "2026-Q3")
        self.assertEqual(rec["period_basis"], "2024")
        self.assertEqual(methods, original)  # input not mutated
        local = self._project(methods, "LOCAL")["P/B"]
        self.assertEqual(local["value"], 1.2)  # LOCAL unchanged by PUBLIC rules

    def test_sanitize_public_payload_redacts_numeric_strings_at_any_depth(self) -> None:
        payload = {"tickers": {"HPG": {
            "price": "27,500",
            "valuation": {"method_diagnostics": {
                "P/B": {"status": "RESEARCH_USABLE", "value": "1.2019", "reporting_period": "2026-Q3",
                        "peer_count": 5, "operands": {"equity": "1.5e12", "shares": 6.4e9}},
                "P/E": "12.4",
            }},
        }}}
        original = json.loads(json.dumps(payload))
        out = publish_dashboard.sanitize_public_data_payload(payload, publication_surface="PUBLIC")
        hpg = out["tickers"]["HPG"]
        diag = hpg["valuation"]["method_diagnostics"]
        self.assertIsNone(hpg["price"])
        self.assertIsNone(diag["P/B"]["value"])
        self.assertIsNone(diag["P/B"]["operands"]["equity"])
        self.assertIsNone(diag["P/B"]["operands"]["shares"])
        self.assertIsNone(diag["P/E"])
        self.assertTrue(diag["P/B"]["value_redacted_for_public"])
        self.assertEqual(diag["P/B"]["status"], "RESEARCH_USABLE")
        self.assertEqual(diag["P/B"]["reporting_period"], "2026-Q3")
        self.assertEqual(diag["P/B"]["peer_count"], 5)
        self.assertEqual(payload, original)
        local = publish_dashboard.sanitize_public_data_payload(payload, publication_surface="LOCAL")
        self.assertEqual(local["tickers"]["HPG"]["valuation"]["method_diagnostics"]["P/B"]["value"], "1.2019")


if __name__ == "__main__":
    unittest.main()


def _local_index(session: str, rows: list, *, coverage: dict | None = None, eligible: dict | None = None,
                 **overrides) -> dict:
    """A private_local_valuation_index/v1 document in the shape the Engine private surface writes."""
    columns = [{"key": "pe_ttm", "methods": ["P/E_TTM"]}, {"key": "pb", "methods": ["P/B", "P/B_CURRENT_RESEARCH"]}]
    populated = {c["key"]: sum(1 for r in rows if (r.get("metrics", {}).get(c["key"]) or {}).get("value") is not None)
                 for c in columns}
    screen = {c["key"]: sum(1 for r in rows if (r.get("metrics", {}).get(c["key"]) or {}).get("screen_eligible") is True
                            and (r.get("metrics", {}).get(c["key"]) or {}).get("value") is not None)
              for c in columns}
    doc = {
        "schema_version": "1.0.0",
        "contract_version": "private_local_valuation_index/v1",
        "publication_surface": "LOCAL",
        "session": session,
        "status": "AVAILABLE",
        "artifact_identity": "private_local_valuation_index/v1:test",
        "authority": "RESEARCH_DISPLAY_ONLY",
        "screen_eligibility_rule": "TEST_RULE",
        "evaluated_ticker_count": 3,
        "ticker_count": len(rows),
        "columns": columns,
        "coverage": coverage if coverage is not None else populated,
        "screen_eligible_coverage": eligible if eligible is not None else screen,
        "rows": rows,
    }
    doc.update(overrides)
    return doc


LOCAL_ROWS = [
    {"ticker": "HPG", "metrics": {
        "pe_ttm": {"value": 9.8765, "method": "P/E_TTM", "tier": "PROVIDER_RESEARCH", "screen_eligible": False,
                   "screen_ineligible_reasons": ["WARNING:NON_RECURRING_RESEARCH_LEAD"]},
        "pb": {"value": 2.3456, "method": "P/B", "tier": "PROVIDER_RESEARCH", "screen_eligible": True}}},
    {"ticker": "SSI", "metrics": {
        "pb": {"value": 3.2109, "method": "P/B_CURRENT_RESEARCH", "tier": "PROVIDER_RESEARCH", "screen_eligible": True}}},
]


class LocalResearchLayerTests(WorkspaceDetailProducerContractTests):
    """LOCAL research layer: counts the private valuation index honestly; PUBLIC never reads it."""

    SESSION = "2026-12-18"

    def _layout(self) -> dict:
        record = {"status": "RESEARCH_USABLE", "value": None, "distribution_status": "STATUS_ONLY",
                  "value_redacted_for_public": True}
        denied = {"value": None, "distribution_status": "DENY",
                  "reason_codes": ["VIETSTOCK_AUTOMATED_COLLECTION_DISABLED_TERMS_OF_USE"]}
        return {
            "H": {"HPG": {"ticker": "HPG", "valuation": {"method_diagnostics": {"P/E_TTM": denied, "P/B": record}}}},
            "S": {"SSI": {"ticker": "SSI", "valuation": {"method_diagnostics": {"P/E_TTM": denied, "P/B": record}}}},
            "V": {"VNM": {"ticker": "VNM", "valuation": {"method_diagnostics": {"P/E_TTM": record, "P/B": record}}}},
        }

    def _write_index(self, ws_dir: Path, doc) -> None:
        text = doc if isinstance(doc, str) else json.dumps(doc)
        (ws_dir / "local_valuation_index.json").write_text(text, encoding="utf-8")

    def test_deny_without_status_is_withheld_by_policy_and_partition_is_exact(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            self._write(ws_dir, self._layout())
            for surface in ("PUBLIC", "LOCAL"):
                rc, summary, _ = self._run(ws_dir, "--surface", surface)
                self.assertEqual(rc, 0)
                pe = next(m for m in summary["metrics"] if m["method_id"] == "P/E_TTM")
                self.assertEqual(pe["withheld_by_policy"], 2)
                self.assertEqual(pe["blocked"], 0)
                self.assertEqual(pe["missing"], 0)
                self.assertEqual(pe["usable"], 0)
                for m in summary["metrics"]:
                    parts = sum(m.get(k, 0) for k in ("official", "research", "proxy", "research_eligible_no_value",
                                                       "withheld_by_policy", "blocked", "missing", "not_applicable"))
                    self.assertEqual(parts, summary["denominator"], m["method_id"])

    def test_local_layer_counts_values_and_eligibility_without_copying_values(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            self._write(ws_dir, self._layout())
            self._write_index(ws_dir, _local_index(self.SESSION, LOCAL_ROWS))
            rc, summary, proj = self._run(ws_dir, "--surface", "LOCAL")
            self.assertEqual(rc, 0)
            layer = summary["local_research_layer"]
            self.assertEqual(layer["status"], "AVAILABLE")
            self.assertEqual(layer["tickers_with_any_value"], 2)
            self.assertEqual(layer["tickers_with_any_screen_eligible_value"], 2)
            self.assertEqual(layer["tickers_without_any_value"], 1)
            cols = {c["key"]: c for c in layer["columns"]}
            self.assertEqual((cols["pe_ttm"]["populated"], cols["pe_ttm"]["screen_eligible"],
                              cols["pe_ttm"]["research_only"]), (1, 0, 1))
            self.assertEqual(cols["pe_ttm"]["top_ineligible_reasons"],
                             [{"code": "WARNING:NON_RECURRING_RESEARCH_LEAD", "count": 1}])
            self.assertEqual((cols["pb"]["populated"], cols["pb"]["screen_eligible"]), (2, 2))
            self.assertEqual(layer["by_method"]["P/B_CURRENT_RESEARCH"], {"populated": 1, "screen_eligible": 1})
            pb = next(m for m in summary["metrics"] if m["method_id"] == "P/B")
            self.assertEqual((pb["local_research_values"], pb["local_research_screen_eligible"]), (1, 1))
            # The workspace counts are untouched: no research value is promoted into them.
            self.assertEqual(pb["usable"], 0)
            text = json.dumps(summary) + json.dumps(proj)
            for leaked in ("9.8765", "2.3456", "3.2109"):
                self.assertNotIn(leaked, text)

    def test_public_never_reads_local_index_and_guard_rejects_local_keys(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            self._write(ws_dir, self._layout())
            # Unreadable on purpose: PUBLIC must not even open it.
            self._write_index(ws_dir, "{not json")
            rc, summary, _ = self._run(ws_dir, "--surface", "PUBLIC")
            self.assertEqual(rc, 0)
            self.assertNotIn("local_research_layer", summary)
            for m in summary["metrics"]:
                self.assertNotIn("local_research_values", m)
                self.assertNotIn("local_research_screen_eligible", m)
            bvc.assert_public_safe(summary)
            leaked = dict(summary, local_research_layer={"status": "AVAILABLE"})
            with self.assertRaises(Exception):
                bvc.assert_public_safe(leaked)
            leaked_metric = dict(summary, metrics=[dict(summary["metrics"][0], local_research_values=3)])
            with self.assertRaises(Exception):
                bvc.assert_public_safe(leaked_metric)

    def test_local_layer_is_unavailable_on_any_disagreement(self) -> None:
        cases = {
            "unreadable": ("{not json", "LOCAL_VALUATION_INDEX_UNREADABLE"),
            "wrong_contract": (_local_index(self.SESSION, LOCAL_ROWS, contract_version="x/v0"),
                               "LOCAL_VALUATION_INDEX_CONTRACT_UNSUPPORTED"),
            "public_surface": (_local_index(self.SESSION, LOCAL_ROWS, publication_surface="PUBLIC"),
                               "LOCAL_VALUATION_INDEX_SURFACE_NOT_LOCAL"),
            "stale_session": (_local_index("2026-12-17", LOCAL_ROWS), "LOCAL_VALUATION_INDEX_SESSION_MISMATCH"),
            "count_mismatch": (_local_index(self.SESSION, LOCAL_ROWS, coverage={"pe_ttm": 5, "pb": 2}),
                               "LOCAL_VALUATION_INDEX_COVERAGE_COUNT_MISMATCH"),
            "eligible_mismatch": (_local_index(self.SESSION, LOCAL_ROWS, eligible={"pe_ttm": 1, "pb": 2}),
                                  "LOCAL_VALUATION_INDEX_SCREEN_ELIGIBLE_COUNT_MISMATCH"),
            "duplicate": (_local_index(self.SESSION, LOCAL_ROWS + [LOCAL_ROWS[1]], coverage={}, eligible={},
                                       ticker_count=3), "LOCAL_VALUATION_INDEX_DUPLICATE_TICKER"),
            "outside_universe": (_local_index(self.SESSION, LOCAL_ROWS + [{"ticker": "ZZZ", "metrics": {}}]),
                                 "LOCAL_VALUATION_INDEX_UNIVERSE_MISMATCH"),
            "string_value": (_local_index(self.SESSION, [{"ticker": "HPG", "metrics": {"pb": {"value": "1.1"}}}],
                                          coverage={}, eligible={}),
                             "LOCAL_VALUATION_INDEX_VALUE_TYPE"),
        }
        for name, (doc, prefix) in cases.items():
            with self.subTest(case=name), tempfile.TemporaryDirectory() as tmp:
                ws_dir = Path(tmp) / "data"
                self._write(ws_dir, self._layout())
                self._write_index(ws_dir, doc)
                rc, summary, _ = self._run(ws_dir, "--surface", "LOCAL")
                # The workspace summary itself stays valid; only the LOCAL layer is withheld.
                self.assertEqual(rc, 0)
                self.assertEqual(summary["status"], "AVAILABLE")
                layer = summary["local_research_layer"]
                self.assertEqual(layer["status"], "UNAVAILABLE")
                self.assertTrue(layer["reason_codes"][0].startswith(prefix), layer["reason_codes"])
                for m in summary["metrics"]:
                    self.assertNotIn("local_research_values", m)

    def test_missing_local_index_leaves_no_layer(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ws_dir = Path(tmp) / "data"
            self._write(ws_dir, self._layout())
            rc, summary, _ = self._run(ws_dir, "--surface", "LOCAL")
            self.assertEqual(rc, 0)
            self.assertIsNone(summary.get("local_research_layer"))


class IntegratedDecisionSessionTests(unittest.TestCase):
    """Another session's Producer artifact must never be labelled with the requested session."""

    def _artifact(self, root: Path, session: str) -> Path:
        path = root / "integrated_decision_v1_artifact.json"
        path.write_text(json.dumps({
            "as_of_session": session,
            "artifact_identity": "sha256:producer",
            "coverage": {"ticker_denominator": 6},
            "ticker_decisions": list(SAMPLE_SIX_TICKERS.values()),
        }), encoding="utf-8")
        return path

    def test_integrated_decision_session_mismatch_fails_visibly(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out = root / "summary.json"
            rc = bvc.main(["--integrated-decision", str(self._artifact(root, "2026-11-26")),
                           "--session", "2026-11-27", "--output", str(out)])
            self.assertNotEqual(rc, 0)
            doc = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(doc["status"], "UNAVAILABLE")
            self.assertTrue(any(str(c).startswith("INTEGRATED_DECISION_SESSION_MISMATCH") for c in doc["reason_codes"]),
                            doc["reason_codes"])
            self.assertEqual(doc["metrics"], [])

    def test_retained_evidence_missing_artifact_fails_visibly(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            out = root / "summary.json"
            rc = bvc.main(["--retained-evidence-root", str(root), "--session", "2026-11-27", "--output", str(out)])
            self.assertNotEqual(rc, 0)
            doc = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(doc["status"], "UNAVAILABLE")
            self.assertIn("INTEGRATED_DECISION_ARTIFACT_MISSING", doc["reason_codes"])
