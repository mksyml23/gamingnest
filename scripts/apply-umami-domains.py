#!/usr/bin/env python3
"""Keep preview/staging hosts out of GamingNest's production Umami site."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent / "soepgames"
ALLOWED_DOMAINS = "gamingnest.nl,www.gamingnest.nl"
TRACKER = re.compile(
    r"<script\b(?=[^>]*\bsrc=[\"']https://cloud\.umami\.is/script\.js[\"'])[^>]*>",
    re.IGNORECASE | re.DOTALL,
)
DOMAINS = re.compile(r"\bdata-domains\s*=\s*([\"'])(.*?)\1", re.IGNORECASE | re.DOTALL)

updates = []
tracker_count = 0
for path in ROOT.rglob("*.html"):
    text = path.read_text(encoding="utf-8")

    def restrict(match: re.Match[str]) -> str:
        global tracker_count
        tracker_count += 1
        tag = match.group(0)
        existing = DOMAINS.search(tag)
        if existing:
            if existing.group(2) != ALLOWED_DOMAINS:
                raise RuntimeError(f"Unexpected Umami domain filter in {path}; refusing to overwrite")
            return tag
        return tag[:-1] + f' data-domains="{ALLOWED_DOMAINS}">'

    updated = TRACKER.sub(restrict, text)
    if updated != text:
        updates.append((path, updated))

# 18 games, homepage, and the archived ACES legacy page; the old /games/index.html is retired.
EXPECTED_TRACKERS = 20
if tracker_count != EXPECTED_TRACKERS:
    raise RuntimeError(f"Expected exactly {EXPECTED_TRACKERS} Umami page trackers after build, found {tracker_count}")
for path, updated in updates:
    path.write_text(updated, encoding="utf-8")

# Re-read every page and fail if any Umami tracker can report from a preview hostname.
remaining = 0
for path in ROOT.rglob("*.html"):
    text = path.read_text(encoding="utf-8")
    for match in TRACKER.finditer(text):
        remaining += 1
        domains = DOMAINS.search(match.group(0))
        if not domains or domains.group(2) != ALLOWED_DOMAINS:
            raise RuntimeError(f"Umami tracker lacks the production-only domain filter: {path}")
if remaining != EXPECTED_TRACKERS:
    raise RuntimeError(f"Expected {EXPECTED_TRACKERS} restricted Umami trackers after update, found {remaining}")

print(f"Restricted all {remaining} Umami trackers to the two production hostnames")

# Apply the modal layout after homepage generation; the next build step copies this page.
from runpy import run_path
run_path(str(Path(__file__).resolve().parent / "apply-account-modal-layout.py"), run_name="__main__")
