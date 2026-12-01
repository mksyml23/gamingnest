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

import shutil
for relative in ("functions/points-core.js", "functions/like-reward-guard.test.js"):
    shutil.copyfile(root / "recovery" / "overrides" / relative, root / relative)
print("Preview overrides applied.")
