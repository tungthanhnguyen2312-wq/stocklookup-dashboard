#!/usr/bin/env python3
"""PUBLIC path hygiene for the Dashboard publication checkout.

GitHub Pages publishes this whole checkout. Producer-generated PUBLIC artifacts (for example
``analysis_latest.json``, ``bundle_manifest.json`` and ``data/session_*_manifest.json``) carry
lineage locators that the Producer wrote as absolute paths on the Owner's machine. Those
locators are not identities -- every lineage entry also carries its ``identity`` / ``sha256`` /
``run_identity`` -- so the drive letter and machine root can be dropped without losing
provenance.

``--check`` lists absolute local paths in the publishable data artifacts and exits 1 if any are
found. ``--fix`` rewrites each absolute path to a machine-neutral locator: the part from the first
known evidence/repository root onward (``retained-evidence/...``, ``stock-core-private/...``),
otherwise the file name only. JSON is re-serialized in its original byte format (indent, key
order, line endings, trailing newline), and ``data/build_info.json`` / ``.js`` file digests are
updated for any rewritten file they pin, so the integrity map describes the bytes that are served.
Identity fields, sessions, build ids and every other value are left untouched. Idempotent.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

# Publishable Producer data artifacts (root-level JSON plus everything under data/).
SCAN_GLOBS = ("*.json", "data/*.json", "data/*.js", "data/workspace_detail/*.json", "report-*.html")
# Never rewritten: build identity is handled explicitly below, and these are not Producer lineage.
FIX_EXCLUDE = {"data/build_info.json", "data/build_info.js"}

# An absolute local filesystem path: drive-rooted (C:\ or C:/), UNC (\\host\share), or a POSIX
# home directory. URLs (https://...) are not matched because the drive must follow a non-letter.
ABS_PATH_RE = re.compile(
    r"(?<![A-Za-z0-9/:])(?:[A-Za-z]:(?:\\\\|\\|/)|\\\\\\\\[A-Za-z0-9_.$-]+\\\\|/(?:Users|home)/)"
    r"[^\s\"'<>|*?]*"
)
# Roots kept in the public locator (the part of the path from here on is repository/evidence
# relative and machine-neutral).
LOCATOR_ROOTS = ("retained-evidence", "stock-core-private", "market-dashboard", "private-dashboard")


def public_locator(path_text: str) -> str:
    """Machine-neutral locator for an absolute local path."""
    parts = [p for p in re.split(r"[\\/]+", path_text) if p]
    if parts and re.fullmatch(r"[A-Za-z]:", parts[0]):
        parts = parts[1:]
    lowered = [p.lower() for p in parts]
    for root in LOCATOR_ROOTS:
        if root in lowered:
            return "/".join(parts[lowered.index(root):])
    return parts[-1] if parts else ""


def scrub_text(value: str) -> str:
    return ABS_PATH_RE.sub(lambda m: public_locator(m.group(0)), value)


def _scrub(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {k: _scrub(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_scrub(v) for v in obj]
    if isinstance(obj, str) and ABS_PATH_RE.search(obj):
        return scrub_text(obj)
    return obj


def _json_format(raw: str, doc: Any) -> dict[str, Any] | None:
    """The json.dumps options that reproduce ``raw`` byte for byte, or None."""
    text = raw.replace("\r\n", "\n")
    for opts in (
        {"ensure_ascii": False, "indent": 2},
        {"indent": 2},
        {"ensure_ascii": False, "separators": (",", ":")},
        {"ensure_ascii": False},
        {},
    ):
        dumped = json.dumps(doc, **opts)
        if text in (dumped, dumped + "\n"):
            return {"opts": opts, "newline": text.endswith("\n"), "crlf": "\r\n" in raw}
    return None


def _dump(doc: Any, fmt: dict[str, Any]) -> bytes:
    text = json.dumps(doc, **fmt["opts"]) + ("\n" if fmt["newline"] else "")
    if fmt["crlf"]:
        text = text.replace("\n", "\r\n")
    return text.encode("utf-8")


def _candidates(root: Path) -> list[Path]:
    seen: dict[str, Path] = {}
    for pattern in SCAN_GLOBS:
        for path in root.glob(pattern):
            if path.is_file():
                seen[path.relative_to(root).as_posix()] = path
    return [seen[k] for k in sorted(seen)]


def find_leaks(root: Path) -> dict[str, list[str]]:
    leaks: dict[str, list[str]] = {}
    for path in _candidates(root):
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        found = [m.group(0) for m in ABS_PATH_RE.finditer(text)]
        if found:
            leaks[path.relative_to(root).as_posix()] = found
    return leaks


def _build_info_js(doc: dict[str, Any], original: str) -> str:
    lines = original.splitlines(keepends=True)
    head = "window.STOCK_LOOKUP_BUILD_INFO = "
    if not lines or not lines[0].startswith(head):
        raise ValueError("BUILD_INFO_JS_UNEXPECTED_SHAPE")
    lines[0] = head + json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + ";\n"
    return "".join(lines)


def fix(root: Path) -> list[str]:
    """Rewrite absolute local paths in Producer JSON artifacts; return the rewritten files."""
    changed: dict[str, bytes] = {}
    for path in _candidates(root):
        rel = path.relative_to(root).as_posix()
        if rel in FIX_EXCLUDE or path.suffix != ".json":
            continue
        raw = path.read_bytes().decode("utf-8")
        if not ABS_PATH_RE.search(raw):
            continue
        doc = json.loads(raw)
        fmt = _json_format(raw, doc)
        if fmt is None:
            raise ValueError(f"UNSUPPORTED_JSON_FORMAT:{rel}")
        new = _dump(_scrub(doc), fmt)
        if new != path.read_bytes():
            path.write_bytes(new)
            changed[rel] = new

    info_path = root / "data/build_info.json"
    js_path = root / "data/build_info.js"
    if changed and info_path.is_file():
        raw = info_path.read_text(encoding="utf-8")
        info = json.loads(raw)
        files = info.get("files") if isinstance(info.get("files"), dict) else {}
        touched = False
        for rel, data in changed.items():
            entry = files.get(rel)
            if isinstance(entry, dict):
                entry["sha256"] = hashlib.sha256(data).hexdigest()
                entry["size"] = len(data)
                touched = True
        if touched:
            fmt = _json_format(raw, json.loads(raw))
            if fmt is None:
                raise ValueError("UNSUPPORTED_JSON_FORMAT:data/build_info.json")
            info_path.write_bytes(_dump(info, fmt))
            if js_path.is_file():
                js_path.write_text(_build_info_js(info, js_path.read_text(encoding="utf-8")), encoding="utf-8", newline="")
            changed["data/build_info.json"] = b""
    return sorted(changed)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("root", nargs="?", default=".", type=Path)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="exit 1 if any absolute local path is publishable")
    mode.add_argument("--fix", action="store_true", help="rewrite absolute local paths to machine-neutral locators")
    args = p.parse_args(argv)
    root = args.root.resolve()
    if args.fix:
        for rel in fix(root):
            print(f"REWROTE {rel}")
    leaks = find_leaks(root)
    for rel, found in leaks.items():
        print(f"LOCAL_PATH {rel}: {len(found)}")
    if leaks:
        print("PUBLIC_PATH_HYGIENE_FAIL", file=sys.stderr)
        return 1
    print("PUBLIC_PATH_HYGIENE_PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
