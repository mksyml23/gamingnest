#!/usr/bin/env python3
"""Ensure the published game pages use GamingNest's production Umami tracker."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent / 'soepgames'
GAMES = ROOT / 'games'
MISSING = ['strikezone.html', 'neon-breach.html', 'spacejumper.html',
           'stockmarket.html', 'idlegamedev.html', 'spendthemoney.html',
           'parcour.html', 'aces.html', 'battlecore.html', 'justclick.html',
           'scp-foundation.html', 'chrono-core/index.html',
           'tictac/index.html', 'soulreaper/index.html']
ALREADY = ['tag.html', 'paddleboss.html', 'pixelstack.html', 'timbertycoon.html']
ALLOWED_DOMAINS = 'gamingnest.nl,www.gamingnest.nl'
EXPECTED_TRACKERS = 20  # 18 game pages + homepage + archived ACES; /games/index.html was retired
TRACKER = re.compile(r'<script\b(?=[^>]*\bsrc=["\']https://cloud\.umami\.is/script\.js["\'])[^>]*>\s*</script>', re.I | re.S)
DOMAIN = re.compile(r'\bdata-domains\s*=\s*(["\'])(.*?)\1', re.I | re.S)
ID = re.compile(r'\bdata-website-id\s*=\s*(["\'])([a-f0-9-]+)\1', re.I)

home_path = ROOT / 'index.html'
home = home_path.read_text(encoding='utf-8')
home_matches = list(TRACKER.finditer(home))
if len(home_matches) != 1:
    raise RuntimeError(f'Expected exactly one homepage Umami tracker, found {len(home_matches)}')
home_tag = home_matches[0].group(0)
home_id = ID.search(home_tag)
if not home_id:
    raise RuntimeError('Homepage tracker has no valid website id')
website_id = home_id.group(2)

def normalize(tag: str, page: str) -> str:
    found_id = ID.search(tag)
    if not found_id or found_id.group(2) != website_id:
        raise RuntimeError('Unexpected Umami website id in ' + page)
    domains = DOMAIN.search(tag)
    if domains and domains.group(2) != ALLOWED_DOMAINS:
        raise RuntimeError('Unexpected Umami domain filter in ' + page)
    # Keep all existing attributes and add the production-only host allowlist if absent.
    if not domains:
        open_end = tag.find('>')
        if open_end < 0:
            raise RuntimeError('Malformed Umami script tag in ' + page)
        tag = tag[:open_end].rstrip() + f' data-domains="{ALLOWED_DOMAINS}"' + tag[open_end:]
    return tag

normalized_home_tag = normalize(home_tag, 'index.html')
updates = []
if normalized_home_tag != home_tag:
    updates.append((home_path, home.replace(home_tag, normalized_home_tag, 1)))
home_tag = normalized_home_tag
for name in MISSING + ALREADY:
    path = GAMES / name
    text = path.read_text(encoding='utf-8')
    matches = list(TRACKER.finditer(text))
    other_umami = re.search(r'umami', text, re.I) and not matches
    if other_umami or len(matches) > 1:
        raise RuntimeError('Unexpected or duplicate Umami tracker in ' + name)
    if name in ALREADY and len(matches) != 1:
        raise RuntimeError('Expected one existing tracker in ' + name)
    if matches:
        tag = normalize(matches[0].group(0), name)
        updated = text[:matches[0].start()] + tag + text[matches[0].end():]
    else:
        if len(re.findall(r'</head\s*>', text, flags=re.I)) != 1:
            raise RuntimeError('Unexpected head in ' + name)
        updated = re.sub(r'</head\s*>', lambda m: home_tag + '\n' + m.group(0), text, count=1, flags=re.I)
    if updated != text:
        updates.append((path, updated))

# Validate all inputs before writing; then apply the planned changes.
for path, updated in updates:
    path.write_text(updated, encoding='utf-8')

# The retired /games/index.html page is intentionally excluded from the tracker inventory.
remaining = 0
scope_updates = []
for path in ROOT.rglob('*.html'):
    text = path.read_text(encoding='utf-8')
    def scope_tracker(match):
        global remaining
        remaining += 1
        return normalize(match.group(0), str(path.relative_to(ROOT)))
    updated = TRACKER.sub(scope_tracker, text)
    if updated != text:
        scope_updates.append((path, updated))
if remaining != EXPECTED_TRACKERS:
    raise RuntimeError(f'Expected {EXPECTED_TRACKERS} Umami trackers after build, found {remaining}')
for path, updated in scope_updates:
    path.write_text(updated, encoding='utf-8')
# The retired /games/index.html page is intentionally excluded from the tracker inventory.
# Domain restriction is applied and verified by apply-umami-domains.py later in
# the build command; do not reject existing tags here before that normalization.
remaining = sum(len(TRACKER.findall(path.read_text(encoding='utf-8'))) for path in ROOT.rglob('*.html'))
if remaining != EXPECTED_TRACKERS:
    raise RuntimeError(f'Expected {EXPECTED_TRACKERS} Umami trackers after build, found {remaining}')
print(f'Validated Umami tracking across 18 games ({remaining} trackers total).')
