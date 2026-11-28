"""Unit & contract tests for tools/build_capability_sync_artifacts.py."""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT / "tools") not in sys.path:
    sys.path.insert(0, str(ROOT / "tools"))

import build_capability_sync_artifacts as sync_mod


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

    def test_session_mismatch_fails_closed_for_source(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "sample.json"
            p.write_text(json.dumps({"as_of_session": "2026-11-13", "records": {}}), encoding="utf-8")
            payload, meta = sync_mod._load_session_artifact(p, "2026-11-27")
            self.assertIsNone(payload)
            self.assertFalse(meta["available"])
            self.assertIn("SESSION_MISMATCH", meta["reason"])

    def test_generated_artifacts_exist_and_satisfy_contract(self):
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

        sync_mod._assert_public_safe(summary)
        sync_mod._assert_public_safe(index)


if __name__ == "__main__":
    unittest.main()
