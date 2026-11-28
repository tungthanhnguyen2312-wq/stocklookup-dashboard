"""Unit & contract tests for tools/build_capability_sync_artifacts.py."""

from __future__ import annotations

import json
import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "tools") not in sys.path:
    sys.path.insert(0, str(ROOT / "tools"))

import build_capability_sync_artifacts as sync_mod


def _write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")


def _write_valid_fixture_tree(base: Path, session: str = "2026-11-27") -> tuple[Path, Path]:
    retained = base / "retained-evidence"
    runtime = base / "dashboard-runtime"
    compact = session.replace("-", "")
    ops = retained / "operations-review"

    _write_json(
        ops / f"integrated-investment-decision-product-v1-{compact}" / "tactical_momentum_context_artifact.json",
        {
            "as_of_session": session,
            "artifact_identity": "tactical_momentum_context:test-mom",
            "contract_version": "tactical_momentum_context/v1",
            "generated_at": "2026-11-27T16:00:00+00:00",
            "records": {
                "AAA": {
                    "eligibility": {"status": "ELIGIBLE"},
                    "moving_averages": {"20": {"status": "AVAILABLE", "value": 10.0, "price_above": True, "slope": {"slope_state": "RISING"}}},
                    "moving_average_ordering": {"ma_ordering": "ASCENDING_SHORT_OVER_LONG"},
                    "rsi": {"status": "AVAILABLE", "value": 30.0, "zone": "OVERSOLD", "direction": "FALLING"},
                    "rsi_divergence": {"divergence_state": "NO_DIVERGENCE_CANDIDATE"},
                    "macd": {"status": "AVAILABLE", "macd_line": 0.1, "signal_line": 0.05, "histogram": 0.05, "sign": "POSITIVE", "histogram_direction": "EXPANDING", "cross_event": "NONE"},
                },
                "BBB": {
                    "eligibility": {"status": "ELIGIBLE"},
                    "moving_averages": {"20": {"status": "AVAILABLE", "value": 20.0, "price_above": False, "slope": {"slope_state": "FALLING"}}},
                    "rsi": {"status": "AVAILABLE", "value": 58.0, "zone": "NEUTRAL", "direction": "RISING"},
                    "macd": {"status": "AVAILABLE", "macd_line": -0.2, "signal_line": -0.1, "histogram": -0.1, "sign": "NEGATIVE", "histogram_direction": "EXPANDING", "cross_event": "NONE"},
                },
                "CCC": {
                    "eligibility": {"status": "ELIGIBLE"},
                    "moving_averages": {"20": {"status": "AVAILABLE", "value": 30.0, "price_above": True}},
                    "rsi": {"status": "AVAILABLE", "value": 72.5, "zone": "OVERBOUGHT", "direction": "RISING"},
                },
            },
        },
    )
    _write_json(
        ops / f"integrated-investment-decision-product-v1-{compact}" / "market_structure_breakout_v3_projection_artifact.json",
        {
            "as_of_session": session,
            "artifact_identity": "market_structure_breakout_product_projection/v1:test-struct",
            "contract_version": "market_structure_breakout_product_projection/v1",
            "generated_at": "2026-11-27T16:00:00+00:00",
            "records": {
                "AAA": {"eligible": True, "market_structure_state": "UPTREND", "bos_state": "BULLISH_BOS_DETECTED_BY_RULE", "choch_state": "NO_CHOCH", "base_status": "IN_BASE", "breakout_state_v3": "BREAKOUT", "pivot_price": 10.5},
                "BBB": {"eligible": True, "market_structure_state": "DOWNTREND", "bos_state": "BEARISH_BOS_DETECTED_BY_RULE", "choch_state": "NO_CHOCH", "base_status": "NOT_IN_BASE", "breakout_state_v3": "BELOW_PIVOT"},
            },
        },
    )
    _write_json(
        ops / f"integrated-investment-decision-product-v1-{compact}" / "tactical_setup_tags_artifact.json",
        {
            "as_of_session": session,
            "artifact_identity": "tactical_setup_tags:test-setups",
            "contract_version": "tactical_setup_tags/v1",
            "generated_at": "2026-11-27T16:00:00+00:00",
            "records": {
                "AAA": {"active_setup_ids": ["NEAR_SUPPORT", "BREAKOUT_CONFIRMED_BY_RULE"]},
                "BBB": {"active_setup_ids": []},
            },
        },
    )
    _write_json(
        ops / f"integrated-investment-decision-product-v1-{compact}" / "tactical_confirmation_invalidation_boundaries_artifact.json",
        {
            "as_of_session": session,
            "artifact_identity": "tactical_confirmation_invalidation_boundaries:test-bounds",
            "contract_version": "tactical_confirmation_invalidation_boundaries/v1",
            "generated_at": "2026-11-27T16:00:00+00:00",
            "records": {
                "AAA": {
                    "confirmation_boundary": {"status": "READY", "value": 10.8, "comparison_operator": "FUTURE_CLOSE_GT_RESISTANCE_LEVEL"},
                    "technical_invalidation_boundary": {"status": "READY", "value": 9.8, "comparison_operator": "FUTURE_CLOSE_LT_SUPPORT_LEVEL"},
                },
                "BBB": {
                    "confirmation_boundary": {"status": "CONDITIONAL"},
                    "technical_invalidation_boundary": {"status": "CONDITIONAL"},
                },
            },
        },
    )
    _write_json(
        ops / f"market-wide-current-descriptive-research-v1-{compact}" / "market_wide_current_descriptive_research_artifact.json",
        {
            "as_of_session": session,
            "artifact_identity": "market_wide_current_descriptive_research:test-desc",
            "contract_version": "market_wide_current_descriptive_research/v1",
            "generated_at": "2026-11-27T16:00:00+00:00",
            "records": {
                "AAA": {"technical_features": {"values": {"close": 10.5, "return_1d": 0.02, "momentum_20d": 0.05, "volatility_20d": 0.01, "relative_volume_provider_scoped": 1.2}}},
            },
        },
    )
    _write_json(
        ops / f"current-market-sector-leadership-context-v1-{compact}" / "current_market_sector_leadership_context_artifact.json",
        {
            "as_of_session": session,
            "artifact_identity": "current_market_sector_leadership_context:test-sector",
            "contract_version": "current_market_sector_leadership_context/v1",
            "generated_at": "2026-11-27T16:00:00+00:00",
            "market": {"advancing": 2, "declining": 1, "unchanged": 0, "advance_ratio": 0.6667, "decline_ratio": 0.3333, "breadth_coverage_ratio": 1.0, "breadth_state": "MIXED_BREADTH"},
            "groups": {
                "records": {
                    "bank": {"group_identity": "ngân hàng", "universe_member_count": 2, "exact_session_observed_count": 2, "advancing": 2, "declining": 0, "unchanged": 0, "advance_ratio": 1.0, "decline_ratio": 0.0, "positive_momentum_ratio": 0.5, "negative_momentum_ratio": 0.5, "trend_participation": {"above_ma20_ratio": 0.5}, "median_momentum_20d": 0.02, "leadership_state": "LEADING", "status": "AVAILABLE"},
                }
            },
            "ticker_contexts": {
                "AAA": {"market_relative_momentum": {"momentum_percentile_descriptive": 0.8}, "sector_relative_momentum": {"momentum_percentile_descriptive": 0.9}, "sector_leadership_context": {"leadership_state": "LEADING"}},
            },
        },
    )
    _write_json(
        ops / f"polymorphic-current-strategy-classification-v1-{compact}" / "polymorphic_current_strategy_classification_artifact.json",
        {
            "as_of_session": session,
            "artifact_identity": "polymorphic_current_strategy_classification:test-strat",
            "contract_version": "polymorphic_current_strategy_classification/v1",
            "generated_at": "2026-11-27T16:00:00+00:00",
            "records": {
                "AAA": {"eligible_strategy_ids": ["BREAKOUT"], "record_strategy_state": "SINGLE_STRATEGY_ELIGIBLE"},
                "BBB": {"eligible_strategy_ids": [], "record_strategy_state": "DATA_LIMITED"},
            },
        },
    )
    _write_json(
        runtime / "data" / "current_decision_cockpit.json",
        {
            "session": session,
            "projection_identity": "dashboard_decision_cockpit_projection:test-cockpit",
            "contract_version": "dashboard_decision_cockpit_projection/v1",
            "generated_at": "2026-11-27T16:05:00+00:00",
            "macro_market_regime_context": {
                "contract_version": "macro_market_regime_context/v1",
                "macro_regime": {"state": "INSUFFICIENT_EVIDENCE", "meaning": "Axes independent.", "supporting_axes": [], "restrictive_axes": ["COMMODITY_CONTEXT"], "unavailable_axes": ["DOMESTIC_RATES"]},
                "domestic_macro_evidence": {"outcome": "UNKNOWN_NO_RETAINED_FIRST_PARTY_METRIC"},
                "dimensions": {
                    "COMMODITY_CONTEXT": {"state": "PRESSURE", "authority": "OFFICIAL_PUBLIC_SOURCE", "evidence": [{"freshness": {"cadence_assessment": {"source": "FRED", "as_of_date": "2026-11-24", "freshness_status": "expiring"}}}]},
                    "DOMESTIC_RATES": {"state": "UNKNOWN", "authority": "OFFICIAL_SOURCE_ROUTE_ATTEMPTED", "evidence": []},
                },
            },
            "decision_card_v1": {
                "EVF": {
                    "contract_version": "decision_card_v1",
                    "verdict": "AVOID",
                    "posture_condition_class": "BEARISH_STRUCTURE_ADVERSE",
                    "research_action_policy_version": "v2",
                    "setup": {
                        "tactical_phase": "BREAKDOWN",
                        "structure": {"state": "BREAKDOWN"},
                        "confirmation": {"state": "CONFIRMED"},
                    },
                    "entry_trigger": {"trigger_state": "TRIGGERED", "trigger_type": "CONFIRMED_BOS_TRIGGER", "trigger_level": 11.5},
                    "invalidation": {"invalidation_level": 11.5},
                    "fundamental": {"financial_composite_state": "INSUFFICIENT_EVIDENCE"},
                    "valuation": {"context": {"status": "UNAVAILABLE"}},
                    "evidence_quality": {"current_research_evidence_class": "TECHNICAL_MARKET_RESEARCH", "evidence_axis_coherence": {"state": "PARTIALLY_ALIGNED"}},
                    "catalyst": {"active_catalyst_count": 0, "active_risk_count": 0, "fitness": "NO_QUALIFIED_CORPORATE_EVENT", "state": "NO_QUALIFIED_CORPORATE_EVENT", "evidence_session": session},
                    "what_would_change_the_view": {
                        "why_now": "EVF: Bearish BOS detected by the structural rule.",
                        "daily_brief_transition": {"transition": "POSTURE_UNCHANGED"},
                    },
                },
                "MISSING_CAT": {
                    "contract_version": "decision_card_v1",
                    "verdict": "WAIT_FOR_CONFIRMATION",
                    "posture_condition_class": "NEUTRAL_WATCH",
                    "catalyst": {},
                },
            },
        },
    )
    return retained, runtime


class CapabilitySyncAdapterTests(unittest.TestCase):
    def test_forbidden_keys_rejected(self):
        for bad_key in ("target_price", "probability", "expected_return", "position_size", "api_key", "private_portfolio"):
            with self.assertRaises(ValueError):
                sync_mod._assert_public_safe({"nested": {bad_key: 123}})

    def test_local_filesystem_paths_rejected(self):
        with self.assertRaises(ValueError):
            sync_mod._assert_public_safe({"note": r"T:\StockLookup\production-v1\secret.json"})
        with self.assertRaises(ValueError):
            sync_mod._assert_public_safe({"note": r"C:\Users\alice\data.json"})

    def test_missing_values_never_substituted_with_zero(self):
        self.assertIsNone(sync_mod._round_num(None))
        self.assertIsNone(sync_mod._round_num(float("nan")))
        self.assertIsNone(sync_mod._round_num(float("inf")))
        self.assertIsNone(sync_mod._round_num(True))
        self.assertEqual(sync_mod._round_num(0), 0.0)
        self.assertIsNone(sync_mod._int_or_none(None))
        self.assertIsNone(sync_mod._int_or_none(True))
        self.assertEqual(sync_mod._int_or_none(0), 0)

    def test_session_mismatch_and_missing_session_fail_closed_for_source(self):
        with tempfile.TemporaryDirectory() as td:
            p_mismatch = Path(td) / "mismatch.json"
            p_mismatch.write_text(json.dumps({"as_of_session": "2026-11-13", "records": {}}), encoding="utf-8")
            payload, meta = sync_mod._load_session_artifact(p_mismatch, "2026-11-27")
            self.assertIsNone(payload)
            self.assertFalse(meta["available"])
            self.assertIn("SESSION_MISMATCH", meta["reason"])

            p_no_session = Path(td) / "no_session.json"
            p_no_session.write_text(json.dumps({"records": {}}), encoding="utf-8")
            payload2, meta2 = sync_mod._load_session_artifact(p_no_session, "2026-11-27")
            self.assertIsNone(payload2)
            self.assertFalse(meta2["available"])
            self.assertEqual(meta2["reason"], "MISSING_SESSION_FIELD")

    def test_cli_exits_nonzero_on_missing_or_invalid_required_source(self):
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            retained, runtime = _write_valid_fixture_tree(base, "2026-11-27")
            out_dir = base / "out"

            # 1. Valid fixture builds cleanly
            rc_ok = sync_mod.main([
                "--session", "2026-11-27",
                "--retained-evidence-root", str(retained),
                "--runtime-root", str(runtime),
                "--output-dir", str(out_dir),
            ])
            self.assertEqual(rc_ok, 0)
            self.assertTrue((out_dir / "capability_sync_summary.json").is_file())

            # 2. Missing required source exits non-zero and writes nothing
            out_missing = base / "out_missing"
            bounds_file = (
                retained / "operations-review"
                / "integrated-investment-decision-product-v1-20261127"
                / "tactical_confirmation_invalidation_boundaries_artifact.json"
            )
            bounds_backup = bounds_file.read_text(encoding="utf-8")
            bounds_file.unlink()
            rc_missing = sync_mod.main([
                "--session", "2026-11-27",
                "--retained-evidence-root", str(retained),
                "--runtime-root", str(runtime),
                "--output-dir", str(out_missing),
            ])
            self.assertNotEqual(rc_missing, 0)
            self.assertFalse((out_missing / "capability_sync_summary.json").exists())

            # 3. Required source lacking session field exits non-zero
            bounds_file.write_text(json.dumps({"records": {}}), encoding="utf-8")
            out_nosess = base / "out_nosess"
            rc_nosess = sync_mod.main([
                "--session", "2026-11-27",
                "--retained-evidence-root", str(retained),
                "--runtime-root", str(runtime),
                "--output-dir", str(out_nosess),
            ])
            self.assertNotEqual(rc_nosess, 0)
            self.assertFalse((out_nosess / "capability_sync_summary.json").exists())

            # 4. Required source with session mismatch exits non-zero
            bounds_file.write_text(json.dumps({"as_of_session": "2026-11-06", "records": {}}), encoding="utf-8")
            out_mismatch = base / "out_mismatch"
            rc_mismatch = sync_mod.main([
                "--session", "2026-11-27",
                "--retained-evidence-root", str(retained),
                "--runtime-root", str(runtime),
                "--output-dir", str(out_mismatch),
            ])
            self.assertNotEqual(rc_mismatch, 0)
            self.assertFalse((out_mismatch / "capability_sync_summary.json").exists())

            bounds_file.write_text(bounds_backup, encoding="utf-8")

    def test_rsi_zones_use_producer_zone_only_and_boundaries_use_ready(self):
        with tempfile.TemporaryDirectory() as td:
            retained, runtime = _write_valid_fixture_tree(Path(td), "2026-11-27")
            summary, index = sync_mod.build_capability_sync_payloads(
                session="2026-11-27",
                retained_evidence_root=retained,
                runtime_root=runtime,
                strict_required=True,
            )
            rsi_zones = summary["technical_market_pulse"]["rsi_zones"]
            self.assertEqual(rsi_zones, {"OVERBOUGHT": 1, "NEUTRAL": 1, "OVERSOLD": 1})
            self.assertNotIn("BULLISH", rsi_zones)
            self.assertNotIn("NEUTRAL_WEAK", rsi_zones)
            self.assertEqual(index["tickers"]["AAA"]["rsi_zone"], "OVERSOLD")
            self.assertEqual(index["tickers"]["BBB"]["rsi_zone"], "NEUTRAL")
            self.assertEqual(index["tickers"]["CCC"]["rsi_zone"], "OVERBOUGHT")

            br = summary["technical_market_pulse"]["boundary_readiness"]
            self.assertEqual(br["status"], "AVAILABLE")
            self.assertEqual(br["confirmation_ready"], 1)
            self.assertEqual(br["confirmation_conditional"], 1)
            self.assertEqual(br["invalidation_ready"], 1)
            self.assertEqual(br["invalidation_conditional"], 1)

    def test_missing_sources_emit_null_unavailable_and_reason_never_zero(self):
        with tempfile.TemporaryDirectory() as td:
            base = Path(td)
            empty_ret = base / "empty_ret"
            empty_rt = base / "empty_rt"
            empty_ret.mkdir()
            empty_rt.mkdir()
            summary, _ = sync_mod.build_capability_sync_payloads(
                session="2026-11-27",
                retained_evidence_root=empty_ret,
                runtime_root=empty_rt,
                strict_required=False,
            )
            pulse = summary["technical_market_pulse"]
            self.assertEqual(pulse["status"], "UNAVAILABLE")
            self.assertIsNone(pulse["eligible_count"])
            self.assertIsNone(pulse["total_universe"])
            self.assertIsNone(pulse["ma_breadth"])
            self.assertIsNone(pulse["rsi_zones"])
            self.assertEqual(pulse["rsi_zones_status"], "UNAVAILABLE")
            self.assertEqual(pulse["boundary_readiness"]["status"], "UNAVAILABLE")
            self.assertIsNone(pulse["boundary_readiness"]["confirmation_ready"])
            self.assertIsNone(pulse["boundary_readiness"]["invalidation_ready"])
            self.assertTrue(pulse["boundary_readiness"]["reason"])

            self.assertEqual(summary["sector_leadership"]["status"], "UNAVAILABLE")
            self.assertIsNone(summary["sector_leadership"]["group_count"])
            self.assertIsNone(summary["sector_leadership"]["market"])

            self.assertEqual(summary["strategy_summary"]["status"], "UNAVAILABLE")
            self.assertIsNone(summary["strategy_summary"]["any_strategy_eligible"])
            self.assertIsNone(summary["strategy_summary"]["total_universe"])

            self.assertEqual(summary["focus_decision_cards"]["status"], "UNAVAILABLE")
            self.assertIsNone(summary["focus_decision_cards"]["cards"])

            for row in summary["capability_coverage_matrix"]:
                self.assertNotIn("0/0", row["coverage"])
                if row["is_producer_derived"]:
                    self.assertEqual(row["status"], "UNAVAILABLE")
                    self.assertEqual(row["coverage"], "Chưa có dữ liệu")
                    self.assertIsNone(row["session"])

    def test_focus_decision_cards_mapped_to_decision_card_v1_keys(self):
        with tempfile.TemporaryDirectory() as td:
            retained, runtime = _write_valid_fixture_tree(Path(td), "2026-11-27")
            summary, _ = sync_mod.build_capability_sync_payloads(
                session="2026-11-27",
                retained_evidence_root=retained,
                runtime_root=runtime,
                strict_required=True,
            )
            fdc = summary["focus_decision_cards"]
            self.assertEqual(fdc["status"], "AVAILABLE")
            self.assertEqual(fdc["card_count"], 2)
            by_ticker = {c["ticker"]: c for c in fdc["cards"]}

            evf = by_ticker["EVF"]
            self.assertEqual(evf["verdict"], "AVOID")
            self.assertEqual(evf["posture_condition_class"], "BEARISH_STRUCTURE_ADVERSE")
            self.assertEqual(evf["tactical_phase"], "BREAKDOWN")
            self.assertEqual(evf["structure_state"], "BREAKDOWN")
            self.assertEqual(evf["confirmation_state"], "CONFIRMED")
            self.assertEqual(evf["trigger_state"], "TRIGGERED")
            self.assertEqual(evf["invalidation_level"], 11.5)
            self.assertEqual(evf["active_catalyst_count"], 0)
            self.assertEqual(evf["active_risk_count"], 0)
            self.assertIn("Bearish BOS", evf["why_now"])
            for obsolete_key in ("posture", "stance", "summary", "tactical_state"):
                self.assertNotIn(obsolete_key, evf)

            # Missing catalyst counts emit None, never 0
            mcat = by_ticker["MISSING_CAT"]
            self.assertIsNone(mcat["active_catalyst_count"])
            self.assertIsNone(mcat["active_risk_count"])

    def test_capability_matrix_separates_producer_and_static_rows(self):
        with tempfile.TemporaryDirectory() as td:
            retained, runtime = _write_valid_fixture_tree(Path(td), "2026-11-27")
            summary, _ = sync_mod.build_capability_sync_payloads(
                session="2026-11-27",
                retained_evidence_root=retained,
                runtime_root=runtime,
                strict_required=True,
            )
            matrix = summary["capability_coverage_matrix"]
            prod_rows = [r for r in matrix if r["is_producer_derived"]]
            static_rows = [r for r in matrix if not r["is_producer_derived"]]
            self.assertEqual(len(prod_rows), 7)
            self.assertEqual(len(static_rows), 6)
            for row in prod_rows:
                self.assertEqual(row["session"], "2026-11-27")
                self.assertTrue(row["source_artifact_identity"])
                self.assertNotIn("17 chỉ báo vĩ mô", row["coverage"])
            for row in static_rows:
                self.assertEqual(row["status"], "STATIC_DESCRIPTION")
                self.assertIsNone(row["session"])
                self.assertIsNone(row["source_artifact_identity"])
                self.assertEqual(row["coverage"], "Mô tả tĩnh (không phải số liệu Producer)")
                self.assertIsNone(re.search(r"\d", row["coverage"]))
                self.assertIsNone(re.search(r"\d", row["note_vi"]))

    def test_generated_artifacts_exist_and_satisfy_truthful_contract(self):
        summary_path = ROOT / "data" / "capability_sync_summary.json"
        index_path = ROOT / "data" / "technical_structure_index.json"
        self.assertTrue(summary_path.is_file(), "data/capability_sync_summary.json must exist")
        self.assertTrue(index_path.is_file(), "data/technical_structure_index.json must exist")

        summary = json.loads(summary_path.read_text(encoding="utf-8"))
        index = json.loads(index_path.read_text(encoding="utf-8"))

        self.assertEqual(summary["contract_version"], sync_mod.SUMMARY_CONTRACT)
        self.assertEqual(index["contract_version"], sync_mod.INDEX_CONTRACT)
        self.assertEqual(summary["as_of_session"], index["as_of_session"])
        self.assertFalse(summary["authority_boundary"]["is_actionable"])
        self.assertFalse(index["authority_boundary"]["is_actionable"])
        self.assertGreaterEqual(len(summary["indicator_catalog"]), 20)
        self.assertGreaterEqual(len(summary["capability_coverage_matrix"]), 10)
        self.assertGreater(index["ticker_count"], 100)

        # Finding 1: RSI zones strictly match Producer vocabulary
        rsi_zones = summary["technical_market_pulse"]["rsi_zones"]
        self.assertIsInstance(rsi_zones, dict)
        self.assertNotIn("BULLISH", rsi_zones)
        self.assertNotIn("NEUTRAL_WEAK", rsi_zones)
        self.assertTrue(set(rsi_zones.keys()).issuperset({"OVERBOUGHT", "NEUTRAL", "OVERSOLD"}))

        # Finding 2: boundary_readiness has real status and non-zero READY counts on 2026-11-27
        br = summary["technical_market_pulse"]["boundary_readiness"]
        self.assertEqual(br["status"], "AVAILABLE")
        self.assertIsInstance(br["confirmation_ready"], int)
        self.assertIsInstance(br["invalidation_ready"], int)
        self.assertGreater(br["confirmation_ready"] + br["invalidation_ready"], 0)

        # Finding 4: static rows have no digits and no session stamp
        static_rows = [r for r in summary["capability_coverage_matrix"] if not r.get("is_producer_derived")]
        self.assertGreaterEqual(len(static_rows), 1)
        for row in static_rows:
            self.assertEqual(row["status"], "STATIC_DESCRIPTION")
            self.assertIsNone(row["session"])
            self.assertEqual(row["coverage"], "Mô tả tĩnh (không phải số liệu Producer)")
            self.assertIsNone(re.search(r"\d", row["coverage"]))
            self.assertIsNone(re.search(r"\d", row["note_vi"]))

        # Finding 5: focus decision cards mapped to actual decision_card_v1 keys
        fdc = summary["focus_decision_cards"]
        self.assertIsInstance(fdc, dict)
        self.assertEqual(fdc["status"], "AVAILABLE")
        self.assertGreater(len(fdc["cards"]), 0)
        self.assertTrue(any(c.get("verdict") is not None for c in fdc["cards"]))
        self.assertTrue(any(c.get("posture_condition_class") is not None for c in fdc["cards"]))

        # Finding 8: provenance present on every panel
        for panel in (
            summary,
            summary["sector_leadership"],
            summary["technical_market_pulse"],
            summary["strategy_summary"],
            summary["market_breadth_and_regime"]["macro_regime"],
            summary["focus_decision_cards"],
            index,
        ):
            prov = panel.get("provenance")
            self.assertIsInstance(prov, dict)
            self.assertTrue(prov.get("source_artifact_identity"))
            self.assertTrue(prov.get("generated_at"))
            self.assertTrue(prov.get("method"))
            self.assertTrue(prov.get("as_of_session"))
            self.assertTrue(prov.get("usability"))

        sync_mod._assert_public_safe(summary)
        sync_mod._assert_public_safe(index)


if __name__ == "__main__":
    unittest.main()
