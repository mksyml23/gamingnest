#!/usr/bin/env python3
"""Restore the backed-up points work into a clean checkout of this branch."""
import base64
import gzip
import hashlib
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parent.parent
paths = sorted((root / "recovery").glob("part-*.txt"))
if len(paths) != 30:
    raise SystemExit("Incomplete backup: expected 30 parts")
patch = gzip.decompress(base64.b64decode("".join(p.read_text() for p in paths), validate=True))
if hashlib.sha256(patch).hexdigest() != "95b59a2f274777a9943371da334f6636c2514d523c6bc3735acfd87013d3419b":
    raise SystemExit("Backup checksum mismatch")
subprocess.run(["git", "apply", "--exclude=netlify.toml", "--check", "-"], cwd=root, input=patch, check=True)
subprocess.run(["git", "apply", "--exclude=netlify.toml", "-"], cwd=root, input=patch, check=True)
print("Points work restored as uncommitted changes. Review and test before deployment.")

OVERRIDES = {'functions/points-core.js': ('recovery/overrides/points-core.js.gz.b64', '602b8e2f41caaa4fd7064cf0eff3b759d9fdf2178317e292360037498e0e28af'), 'functions/like-reward-guard.test.js': ('recovery/overrides/like-reward-guard.test.js.gz.b64', '805d40b4b34b3fd4807e410d2a1fb90b2afa2c08e984bc7a052efd3b41912b18')}
for target, (source, expected) in OVERRIDES.items():
    data = gzip.decompress(base64.b64decode((root / source).read_text(), validate=True))
    if hashlib.sha256(data).hexdigest() != expected: raise SystemExit("Preview override checksum mismatch")
    (root / target).write_bytes(data)
print("Preview overrides verified and applied.")
