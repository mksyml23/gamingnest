#!/usr/bin/env python3
"""Publish the final homepage at /games/index.html after build-time checks."""
from pathlib import Path

SITE_ROOT = Path(__file__).resolve().parents[1] / "soepgames"
SOURCE = SITE_ROOT / "index.html"
DESTINATION = SITE_ROOT / "games" / "index.html"

if not SOURCE.is_file():
    raise SystemExit(f"Homepage source is missing: {SOURCE}")

homepage = SOURCE.read_bytes()
if len(homepage) < 1_000 or b"<html" not in homepage.lower():
    raise SystemExit("Homepage source is unexpectedly small or is not HTML")

DESTINATION.parent.mkdir(parents=True, exist_ok=True)
temporary = DESTINATION.with_name(DESTINATION.name + ".tmp")
try:
    temporary.write_bytes(homepage)
    temporary.replace(DESTINATION)
finally:
    temporary.unlink(missing_ok=True)

if DESTINATION.read_bytes() != homepage:
    raise SystemExit("Copied /games/index.html does not exactly match the homepage")

print(f"Copied final homepage to {DESTINATION.relative_to(SITE_ROOT)} ({len(homepage)} bytes)")