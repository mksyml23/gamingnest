#!/usr/bin/env python3
"""Prove the deploy-preview installer is replay-safe in an isolated fixture."""
from __future__ import annotations

import contextlib
import hashlib
import importlib.util
import io
import os
from pathlib import Path
import tempfile

SCRIPT = Path(__file__).resolve().parent / "install.py"
SOURCE = SCRIPT.with_name("preview-isolation.js")
spec = importlib.util.spec_from_file_location("preview_isolation_install", SCRIPT)
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


with tempfile.TemporaryDirectory(prefix="gn-preview-repeat-") as td:
    root = Path(td)
    publish = root / "soepgames"
    (publish / "games").mkdir(parents=True)
    (publish / "index.html").write_text(
        '<!doctype html><html><head><!-- <script src="decoy.js"></script> -->'
        '<script>const decoy = "<script src=\'not-a-tag.js\'>";</script>'
        '<title>Home</title></head><body>Home</body></html>', encoding="utf-8"
    )
    (publish / "games" / "index.html").write_text(
        '<!doctype html><html><head><title>Games</title></head><body>'
        'const k = ["$2a$10$FAKE_ONLY"];</body></html>', encoding="utf-8"
    )
    (publish / "games" / "justclick.html").write_text(
        '<!doctype html><html><head><title>Just Click</title></head><body>'
        "const accessKey = 'FAKE_ONLY'; jsonBinKey: 'FAKE_ONLY'"
        '</body></html>', encoding="utf-8"
    )
    installer.ROOT = root
    installer.PUBLISH = publish
    installer.SOURCE = SOURCE
    old_context = os.environ.get("CONTEXT")
    try:
        before = {p.relative_to(publish).as_posix(): digest(p) for p in publish.rglob("*") if p.is_file()}
        os.environ["CONTEXT"] = "production"
        with contextlib.redirect_stdout(io.StringIO()):
            installer.install()
        after_production = {p.relative_to(publish).as_posix(): digest(p) for p in publish.rglob("*") if p.is_file()}
        assert before == after_production, "production context must not install preview isolation"
        os.environ["CONTEXT"] = "deploy-preview"
        with contextlib.redirect_stdout(io.StringIO()):
            installer.install()
        first = {p.relative_to(publish).as_posix(): digest(p) for p in publish.rglob("*") if p.is_file()}
        with contextlib.redirect_stdout(io.StringIO()):
            installer.install()
        second = {p.relative_to(publish).as_posix(): digest(p) for p in publish.rglob("*") if p.is_file()}
        assert first == second, "second preview-isolation install changed assembled output"
        assert len([p for p in publish.rglob("*.html") if "GN_PREVIEW_ISOLATION" in p.read_text()]) == 3
        assert b"$2a$10$" not in b"".join(p.read_bytes() for p in publish.rglob("*" ) if p.is_file())
    finally:
        if old_context is None:
            os.environ.pop("CONTEXT", None)
        else:
            os.environ["CONTEXT"] = old_context

print("PASS: deploy-preview installer is idempotent, ignores fake tags, and redacts fixture credentials")
