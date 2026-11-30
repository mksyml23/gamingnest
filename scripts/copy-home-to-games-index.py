#!/usr/bin/env python3
"""Publish the final homepage at /games/index.html after build-time checks.

The homepage normally lives at /, but this copy is served from /games/index.html.
Make root-owned asset URLs absolute in the copy only, while leaving page/game
links and the root homepage untouched.
"""
from pathlib import Path
import re

SITE_ROOT = Path(__file__).resolve().parents[1] / "soepgames"
SOURCE = SITE_ROOT / "index.html"
DESTINATION = SITE_ROOT / "games" / "index.html"

if not SOURCE.is_file():
    raise SystemExit(f"Homepage source is missing: {SOURCE}")

homepage = SOURCE.read_bytes()
if len(homepage) < 1_000 or b"<html" not in homepage.lower():
    raise SystemExit("Homepage source is unexpectedly small or is not HTML")

# Only the /games/ copy needs this adjustment: relative assets/ URLs (including
# JS-generated game thumbnails and CSS url(...) references) otherwise resolve
# under /games/assets. Do not touch /assets URLs, ordinary game links, or tracking.
html = homepage.decode("utf-8")
html, asset_rewrites = re.subn(r"(?<![A-Za-z0-9_./-])assets/", "/assets/", html)
if asset_rewrites == 0:
    raise SystemExit("Expected relative root asset references were not found")

DESTINATION.parent.mkdir(parents=True, exist_ok=True)
temporary = DESTINATION.with_name(DESTINATION.name + ".tmp")
try:
    temporary.write_text(html, encoding="utf-8")
    temporary.replace(DESTINATION)
finally:
    temporary.unlink(missing_ok=True)

if DESTINATION.read_bytes() != html.encode("utf-8"):
    raise SystemExit("Copied /games/index.html does not match normalized homepage")

print(f"Copied final homepage to {DESTINATION.relative_to(SITE_ROOT)} ({DESTINATION.stat().st_size} bytes; normalized {asset_rewrites} root asset references)")
