#!/usr/bin/env python3
"""Add the existing Umami tracker to published game pages, after the release build."""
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

home = (ROOT / 'index.html').read_text(encoding='utf-8')
pattern = r'<script\s+defer\s+src="https://cloud\.umami\.is/script\.js"\s+data-website-id="[a-f0-9-]+"\s*></script>'
matches = re.findall(pattern, home)
if len(matches) != 1:
    raise RuntimeError('Expected exactly one standard homepage Umami tracker')
# Avoid sending deploy-preview or local tests into the live analytics dashboard.
tag = matches[0].replace('></script>', ' data-domains="gamingnest.nl,www.gamingnest.nl"></script>')
updates = []
for name in MISSING:
    p = GAMES / name
    text = p.read_text(encoding='utf-8')
    if 'umami' in text.lower() or len(re.findall(r'</head\s*>', text, flags=re.I)) != 1:
        raise RuntimeError('Unexpected tracker or head in ' + name)
    updated = re.sub(r'</head\s*>', lambda m: tag + '\n' + m.group(0), text, count=1, flags=re.I)
    updates.append((p, updated))
for name in ALREADY:
    text = (GAMES / name).read_text(encoding='utf-8')
    if text.count(matches[0]) != 1:
        raise RuntimeError('Existing game tracker differs from homepage: ' + name)
for p, updated in updates:
    p.write_text(updated, encoding='utf-8')
print(f'Added Umami pageview tracking to {len(updates)} games; left {len(ALREADY)} existing trackers unchanged.')
