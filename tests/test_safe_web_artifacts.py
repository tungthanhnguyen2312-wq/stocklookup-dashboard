"""SAFE_WEB_ARTIFACT publication contract for product surfaces.

Pins the Dashboard-side allowlist so existing Workspace/Portfolio surfaces
are publication-ready, future screener projection filenames are accepted
without being required, and unrelated or unsafe paths stay rejected.
"""

from __future__ import annotations

import importlib.util
import re
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))
SPEC = importlib.util.spec_from_file_location("publish_dashboard", ROOT / "publish_dashboard.py")
publisher = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(publisher)

REQUIRED_PRODUCT_SURFACES = (
    "investment-workspace.html",
    "portfolio.html",
    "data/workspace_index.json",
)
FUTURE_SCREENER_PROJECTION = (
    "data/screener_master_projection.json",
    "data/screener_master_projection.js",
)
STATIC_PAGES = (
    "investment-workspace.html",
    "portfolio.html",
    "screener.html",
)
ATTR_RE = re.compile(r'(?:src|href)=["\']([^"\']+)["\']', re.I)
FETCH_RE = re.compile(r'fetch\(\s*["\']([^"\']+)["\']', re.I)


def _relative_page_assets(html: str) -> list[str]:
    found: list[str] = []
    for raw in ATTR_RE.findall(html) + FETCH_RE.findall(html):
        relative = raw.split("?", 1)[0].split("#", 1)[0]
        if not relative:
            continue
        if relative.startswith(("http://", "https://", "//", "/", "data:", "mailto:", "#")):
            continue
        found.append(relative)
    return found


def _seed_web(root: Path) -> None:
    (root / "dashboard.html").write_text("<html><body>ok</body></html>\n", encoding="utf-8")
    (root / "investment-workspace.html").write_text(
        '<html><script src="assets/js/investment-workspace.js"></script></html>\n',
        encoding="utf-8",
    )
    (root / "portfolio.html").write_text(
        '<html><script src="portfolio.js"></script></html>\n', encoding="utf-8",
    )
    (root / "portfolio.js").write_text("/* portfolio */\n", encoding="utf-8")
    (root / "assets/js").mkdir(parents=True, exist_ok=True)
    (root / "assets/js/investment-workspace.js").write_text(
        'const DATA_URL = "data/workspace_index.json";\n', encoding="utf-8",
    )
    for relative in sorted(publisher.SAFE_WEB_ARTIFACTS):
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        if path.exists():
            continue
        if relative.endswith(".json"):
            path.write_text("{}\n", encoding="utf-8")
        elif relative.endswith(".csv"):
            path.write_text("ticker,exchange,date\nHPG,HSX,2026-08-28\n", encoding="utf-8")
        else:
            path.write_text("/* fixture */\n", encoding="utf-8")


class SafeWebArtifactAllowlistTests(unittest.TestCase):
    def test_required_product_surfaces_are_accepted(self):
        for relative in REQUIRED_PRODUCT_SURFACES:
            self.assertIn(relative, publisher.SAFE_WEB_ARTIFACTS)
            self.assertIn(relative, publisher.REQUIRED_PRODUCT_SURFACE_ARTIFACTS)
            self.assertTrue(publisher.is_safe_web_artifact(relative), relative)

    def test_future_screener_projection_filenames_are_accepted(self):
        for relative in FUTURE_SCREENER_PROJECTION:
            self.assertIn(relative, publisher.OPTIONAL_SAFE_WEB_ARTIFACTS)
            self.assertNotIn(relative, publisher.SAFE_WEB_ARTIFACTS)
            self.assertTrue(publisher.is_safe_web_artifact(relative), relative)

    def test_unrelated_arbitrary_files_are_rejected(self):
        rejected = (
            "notes.txt",
            "secrets.env",
            "data/random.json",
            "data/evil.js",
            "analysis_latest.md",
            "operations-review/artifact.json",
            "vn_stock.db",
            "config.json",
            "tickers.txt",
        )
        for relative in rejected:
            self.assertFalse(publisher.is_safe_web_artifact(relative), relative)

    def test_path_traversal_and_unsafe_paths_are_rejected(self):
        rejected = (
            "../investment-workspace.html",
            "..\\portfolio.html",
            "data/../../vn_stock.db",
            "data/../screen_snapshot.csv",
            "/etc/passwd",
            "C:\\Windows\\System32\\config",
            "//evil.example/x",
            "file:///tmp/x",
            "data/screener_master_projection.json/../secrets.json",
            "",
            ".",
            "./portfolio.html",
            "data//workspace_index.json",
        )
        for relative in rejected:
            self.assertFalse(publisher.is_safe_web_artifact(relative), relative)
            self.assertIsNone(publisher.normalize_web_artifact_relative(relative), relative)

    def test_existing_copy_artifacts_remain_accepted(self):
        for relative in publisher.COPY_ARTIFACTS:
            self.assertIn(relative, publisher.SAFE_WEB_ARTIFACTS)
            self.assertTrue(publisher.is_safe_web_artifact(relative), relative)
        self.assertTrue(publisher.is_safe_web_artifact("data/screener_data.js"))
        self.assertTrue(publisher.is_safe_web_artifact("data/build_info.json"))
        self.assertTrue(publisher.is_safe_web_artifact("data/build_info.js"))

    def test_query_string_does_not_bypass_exact_allowlist(self):
        self.assertTrue(
            publisher.is_safe_web_artifact("data/workspace_index.json?v=1")
        )
        self.assertTrue(
            publisher.is_safe_web_artifact("data/screener_master_projection.js?v=abc")
        )
        self.assertFalse(publisher.is_safe_web_artifact("data/random.json?v=1"))

    def test_allowlist_is_exact_not_generic_data_json(self):
        self.assertFalse(publisher.is_safe_web_artifact("data/current_decision_cockpit.json"))
        self.assertFalse(publisher.is_safe_web_artifact("data/shadow_recommendation_product_surface.json"))


class PublicationWhitelistBehaviorTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.web = Path(self._tmp.name)
        _seed_web(self.web)
        self._orig_backend = publisher.BACKEND_ROOT
        self._orig_web = publisher.WEB_ROOT
        publisher.BACKEND_ROOT = publisher.WEB_ROOT = self.web
        self.addCleanup(self._restore)

    def _restore(self):
        publisher.BACKEND_ROOT = self._orig_backend
        publisher.WEB_ROOT = self._orig_web

    def test_required_product_surfaces_are_in_whitelist(self):
        whitelist = publisher.build_whitelist()
        for relative in REQUIRED_PRODUCT_SURFACES:
            self.assertIn(relative, whitelist)

    def test_missing_optional_projection_does_not_block_publication(self):
        for relative in FUTURE_SCREENER_PROJECTION:
            self.assertFalse((self.web / relative).exists())
        whitelist = publisher.build_whitelist()
        for relative in FUTURE_SCREENER_PROJECTION:
            self.assertNotIn(relative, whitelist)
        publisher.validate_json_artifacts()

    def test_present_optional_projection_is_included(self):
        json_path = self.web / "data/screener_master_projection.json"
        js_path = self.web / "data/screener_master_projection.js"
        json_path.write_text('{"schema_version":"screener_master_projection/v1"}\n', encoding="utf-8")
        js_path.write_text("window.SCREENER_MASTER_PROJECTION = {};\n", encoding="utf-8")
        whitelist = publisher.build_whitelist()
        self.assertIn("data/screener_master_projection.json", whitelist)
        self.assertIn("data/screener_master_projection.js", whitelist)
        publisher.validate_json_artifacts()

    def test_unrelated_on_disk_file_is_not_auto_whitelisted(self):
        (self.web / "data/random.json").write_text("{}\n", encoding="utf-8")
        (self.web / "notes.txt").write_text("nope\n", encoding="utf-8")
        whitelist = publisher.build_whitelist()
        self.assertNotIn("data/random.json", whitelist)
        self.assertNotIn("notes.txt", whitelist)

    def test_html_extracted_traversal_is_dropped(self):
        (self.web / "dashboard.html").write_text(
            '<html><a href="../vn_stock.db">bad</a><script src="app.js"></script></html>\n',
            encoding="utf-8",
        )
        (self.web / "app.js").write_text("/* app */\n", encoding="utf-8")
        (self.web / "vn_stock.db").write_text("sqlite\n", encoding="utf-8")
        whitelist = publisher.build_whitelist()
        self.assertNotIn("../vn_stock.db", whitelist)
        self.assertNotIn("vn_stock.db", whitelist)
        self.assertIn("app.js", whitelist)

    def test_empty_optional_json_is_rejected_when_present(self):
        (self.web / "data/screener_master_projection.json").write_text("", encoding="utf-8")
        with self.assertRaises(ValueError):
            publisher.validate_json_artifacts()


class StaticReferenceValidationTests(unittest.TestCase):
    def test_product_pages_reference_existing_relative_assets(self):
        missing: list[str] = []
        for name in STATIC_PAGES:
            html = (ROOT / name).read_text(encoding="utf-8")
            self.assertTrue(html.strip(), name)
            for relative in _relative_page_assets(html):
                if not (ROOT / relative).is_file():
                    missing.append(f"{name} -> {relative}")
        self.assertEqual(missing, [])

    def test_workspace_and_screener_fetch_existing_workspace_index(self):
        workspace_js = (ROOT / "assets/js/investment-workspace.js").read_text(encoding="utf-8")
        screener = (ROOT / "screener.html").read_text(encoding="utf-8")
        self.assertIn("data/workspace_index.json", workspace_js)
        screener_js = (ROOT / "assets/js/screener-master.js").read_text(encoding="utf-8")
        self.assertIn("data/workspace_index.json", screener_js)
        self.assertTrue((ROOT / "data/workspace_index.json").is_file())
        self.assertFalse((ROOT / "data/investment_decision_workspace.json").exists(),
                          "the pre-compaction ~95MB monolith must be retired")
        self.assertNotIn("screener_master_projection", workspace_js)

    def test_screener_primary_row_source_is_master_projection(self):
        screener = (ROOT / "screener.html").read_text(encoding="utf-8")
        screener_js = (ROOT / "assets/js/screener-master.js").read_text(encoding="utf-8")
        self.assertIn("data/screener_master_projection.json", screener_js)
        self.assertIn("data/screener_master_projection.js", screener_js)
        self.assertNotIn('loadCsv("screen_snapshot.csv"', screener)
        self.assertTrue((ROOT / "data/screener_master_projection.json").is_file())
        self.assertTrue((ROOT / "data/screener_master_projection.js").is_file())

    def test_tracked_required_surfaces_exist(self):
        for relative in REQUIRED_PRODUCT_SURFACES:
            self.assertTrue((ROOT / relative).is_file(), relative)


class PagesWorkflowContractTests(unittest.TestCase):
    def setUp(self):
        self.workflow = (ROOT / ".github/workflows/deploy-pages.yml").read_text(encoding="utf-8")

    def test_pages_verification_requires_existing_product_surfaces(self):
        for relative in REQUIRED_PRODUCT_SURFACES:
            self.assertGreaterEqual(self.workflow.count(f'"{relative}"'), 2, relative)

    def test_pages_verification_does_not_require_missing_future_projection(self):
        self.assertIn("data/screener_master_projection.json", self.workflow)
        self.assertIn("data/screener_master_projection.js", self.workflow)
        self.assertIn("OPTIONAL_PUBLIC_FILES", self.workflow)
        required_block = self.workflow.split("OPTIONAL_PUBLIC_FILES")[0]
        self.assertNotIn("screener_master_projection", required_block.split("FILES=(")[-1])



# LOCAL-only artifacts the Engine writes into the private surface (outside this checkout). GitHub
# Pages uploads the whole checkout, so a tracked copy of any of these would be public.
LOCAL_ONLY_ARTIFACT_RE = re.compile(
    r"^(?:data/local_valuation_index\.(?:json|js)|data/private_[^/]+|data/vowner_[^/]+|assets/js/private-[^/]+\.js)$"
)


class PublicOnlyPublicationBoundaryTests(unittest.TestCase):
    """The tracked checkout is the PUBLIC site: no LOCAL artifact, no LOCAL build identity."""

    def _tracked(self) -> list[str]:
        import subprocess
        try:
            out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
        except (OSError, subprocess.CalledProcessError):
            self.skipTest("git checkout not available")
        return [p for p in out.decode("utf-8").split("\0") if p]

    def test_local_only_artifacts_are_never_tracked(self):
        leaked = [p for p in self._tracked() if LOCAL_ONLY_ARTIFACT_RE.match(p)]
        self.assertEqual(leaked, [])

    def test_local_only_pattern_matches_engine_private_files(self):
        for path in ("data/local_valuation_index.json", "data/local_valuation_index.js",
                     "data/private_owner_brief.json", "data/vowner_research_screen.js",
                     "assets/js/private-local-valuation.js"):
            self.assertRegex(path, LOCAL_ONLY_ARTIFACT_RE)
        for path in ("data/valuation_coverage_summary.json", "assets/js/valuation-coverage.js", "data/workspace_index.json"):
            self.assertNotRegex(path, LOCAL_ONLY_ARTIFACT_RE)

    def test_local_only_artifacts_are_not_publishable(self):
        for path in ("data/local_valuation_index.json", "data/private_owner_brief.json", "assets/js/private-local-valuation.js"):
            self.assertNotIn(path, publisher.SAFE_WEB_ARTIFACTS)
            self.assertNotIn(path, publisher.OPTIONAL_SAFE_WEB_ARTIFACTS)

    def test_tracked_build_identity_is_not_local(self):
        import json
        for name in ("data/build_info.json",):
            path = ROOT / name
            if not path.is_file():
                continue
            doc = json.loads(path.read_text(encoding="utf-8"))
            self.assertNotEqual(str(doc.get("publication_surface") or "").upper(), "LOCAL")
            self.assertIsNot(doc.get("local_only"), True)
            self.assertNotIn("LOCAL_PRIVATE", str(doc.get("distribution_boundary") or ""))


def _load_path_hygiene():
    spec = importlib.util.spec_from_file_location("public_path_hygiene", ROOT / "tools/public_path_hygiene.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


path_hygiene = _load_path_hygiene()


class PublicPathHygieneTests(unittest.TestCase):
    """GitHub Pages serves every tracked data artifact: none may carry an absolute local path."""

    def test_tracked_public_artifacts_carry_no_local_paths(self):
        self.assertEqual(path_hygiene.find_leaks(ROOT), {})

    def test_deploy_workflow_refuses_local_paths_before_upload(self):
        workflow = (ROOT / ".github/workflows/deploy-pages.yml").read_text(encoding="utf-8")
        check = workflow.index("tools/public_path_hygiene.py . --check")
        self.assertLess(check, workflow.index("actions/upload-pages-artifact"))

    def test_locator_drops_machine_root_but_keeps_evidence_relative_path(self):
        cases = {
            "T:\\StockLookup\\production-v1\\retained-evidence\\ops\\run\\a.json": "retained-evidence/ops/run/a.json",
            "T:/StockLookup/production-v1/retained-evidence/ops/a.json": "retained-evidence/ops/a.json",
            "C:\\Projects\\StockLookup\\stock-core-private\\tools\\x.py": "stock-core-private/tools/x.py",
            "C:\\Users\\someone\\Desktop\\notes.json": "notes.json",
            "/home/someone/private/file.json": "file.json",
        }
        for raw, expected in cases.items():
            self.assertEqual(path_hygiene.public_locator(raw), expected, raw)

    def test_urls_and_identities_are_not_paths(self):
        for text in ("https://example.github.io/stocklookup-dashboard/dashboard.html",
                     "daily_producer_run:6d3a32b947e08aef4b87082e3c11d34b932bda99e154eb965a250dd8c6cf7a1b",
                     "market_wide_current_valuation:abc", "2026-11-27T19:30:11+07:00", "ratio 1:2"):
            self.assertIsNone(path_hygiene.ABS_PATH_RE.search(text), text)

    def test_fix_preserves_format_identity_and_build_digest(self):
        import hashlib
        import json
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data").mkdir()
            lineage = {"lineage": {"run": {"path": "T:\\SL\\production-v1\\retained-evidence\\r\\m.json",
                                           "run_identity": "daily_producer_run:" + "a" * 64, "sha256": "b" * 64}},
                       "note": "Phiên giao dịch"}
            raw = json.dumps(lineage, ensure_ascii=False, indent=2).replace("\n", "\r\n").encode("utf-8")
            (root / "analysis_latest.json").write_bytes(raw)
            session = {"dashboard_session": "2026-11-27", "source_artifacts": [{"path": "/home/x/y/z.json", "identity": "k:1"}]}
            (root / "data/session_2026_11_27_manifest.json").write_text(json.dumps(session, indent=2) + "\n", encoding="utf-8")
            info = {"build_id": "b1", "files": {"analysis_latest.json": {"sha256": hashlib.sha256(raw).hexdigest(), "size": len(raw)}}}
            (root / "data/build_info.json").write_text(json.dumps(info, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            (root / "data/build_info.js").write_text(
                "window.STOCK_LOOKUP_BUILD_INFO = " + json.dumps(info, ensure_ascii=False, separators=(",", ":")) + ";\n"
                "window.BUILD_INFO = window.STOCK_LOOKUP_BUILD_INFO;\n", encoding="utf-8")
            self.assertEqual(set(path_hygiene.find_leaks(root)), {"analysis_latest.json", "data/session_2026_11_27_manifest.json"})

            path_hygiene.fix(root)
            self.assertEqual(path_hygiene.find_leaks(root), {})
            fixed = (root / "analysis_latest.json").read_bytes()
            self.assertIn(b"\r\n", fixed)
            doc = json.loads(fixed)
            self.assertEqual(doc["lineage"]["run"]["path"], "retained-evidence/r/m.json")
            self.assertEqual(doc["lineage"]["run"]["run_identity"], lineage["lineage"]["run"]["run_identity"])
            self.assertEqual(doc["lineage"]["run"]["sha256"], "b" * 64)
            self.assertEqual(doc["note"], "Phiên giao dịch")
            session_doc = json.loads((root / "data/session_2026_11_27_manifest.json").read_text(encoding="utf-8"))
            self.assertEqual(session_doc["source_artifacts"][0], {"path": "z.json", "identity": "k:1"})
            new_info = json.loads((root / "data/build_info.json").read_text(encoding="utf-8"))
            self.assertEqual(new_info["files"]["analysis_latest.json"]["sha256"], hashlib.sha256(fixed).hexdigest())
            self.assertEqual(new_info["files"]["analysis_latest.json"]["size"], len(fixed))
            self.assertEqual(new_info["build_id"], "b1")
            js = (root / "data/build_info.js").read_text(encoding="utf-8")
            self.assertEqual(json.loads(js.splitlines()[0].split("=", 1)[1].strip().rstrip(";")), new_info)
            self.assertTrue(js.endswith("window.BUILD_INFO = window.STOCK_LOOKUP_BUILD_INFO;\n"))

            before = {p: p.read_bytes() for p in root.rglob("*") if p.is_file()}
            self.assertEqual(path_hygiene.fix(root), [])
            self.assertEqual(before, {p: p.read_bytes() for p in root.rglob("*") if p.is_file()})


if __name__ == "__main__":
    unittest.main()
