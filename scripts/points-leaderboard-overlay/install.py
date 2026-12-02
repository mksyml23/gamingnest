#!/usr/bin/env python3
"""Install the redesigned leaderboard only into isolated Netlify Deploy Previews."""
from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PUBLISH = ROOT / "soepgames"
SOURCE = ROOT / "scripts" / "points-leaderboard-overlay" / "assets"
ASSETS = (
    "points-leaderboard-home.js",
    "points-leaderboard-drawer.js",
    "points-leaderboard.css",
)
GUARD_MARKER = "<!-- GN_PREVIEW_ISOLATION -->"
GUARD_SCRIPT = '<script src="/preview-isolation.js"></script>'
CSS_LINK = '<link rel="stylesheet" href="/games/points-leaderboard.css">'
DRAWER_BOOTSTRAP = '<script type="module" src="/games/points-leaderboard-drawer.js"></script>'
REQUIRED_IDS = (
    "gamingnest-points",
    "points-heading",
    "points-account-status",
    "points-leaderboard-body",
    "guest-points-preview",
    "guest-points-preview-total",
    "guest-points-preview-rank",
    "guest-points-preview-note",
)


def install() -> int:
    context = os.environ.get("CONTEXT", "")
    if context != "deploy-preview":
        print(f"points leaderboard overlay: no-op (CONTEXT={context or 'unset'})")
        return 0

    homepage = PUBLISH / "index.html"
    game_dir = PUBLISH / "games"
    if not homepage.is_file() or not game_dir.is_dir():
        raise RuntimeError("assembled homepage is missing; refusing preview overlay")
    source_paths = [SOURCE / name for name in ASSETS]
    if not all(path.is_file() for path in source_paths):
        raise RuntimeError("overlay source assets are missing; refusing preview overlay")

    text = homepage.read_text(encoding="utf-8")
    if GUARD_MARKER not in text or GUARD_SCRIPT not in text:
        raise RuntimeError("preview guard is absent; refusing leaderboard overlay")
    if text.count(GUARD_MARKER) != 1 or text.count(GUARD_SCRIPT) != 1:
        raise RuntimeError("preview guard is duplicated or malformed; refusing overlay")
    missing = [element_id for element_id in REQUIRED_IDS if f'id="{element_id}"' not in text]
    if missing:
        raise RuntimeError("restored homepage IDs differ from the overlay contract: " + ", ".join(missing))
    for element_id in REQUIRED_IDS:
        if text.count(f'id="{element_id}"') != 1:
            raise RuntimeError(f"homepage ID #{element_id} is not unique; refusing overlay")

    # The preview CSP intentionally blocks external Firebase modules. Bootstrap the
    # drawer separately so its local-only presentation remains usable; account and
    # verified-points behavior stays governed by the existing preview guard.
    home_module = '<script type="module" src="/games/points-leaderboard-home.js"></script>'
    if home_module not in text:
        raise RuntimeError("restored homepage leaderboard module is missing")
    if text.count(home_module) != 1:
        raise RuntimeError("restored homepage leaderboard module is duplicated")

    for source in source_paths:
        shutil.copyfile(source, game_dir / source.name)

    if CSS_LINK not in text:
        head_close = text.lower().rfind("</head>")
        if head_close < 0:
            raise RuntimeError("homepage head is missing; refusing stylesheet injection")
        text = text[:head_close] + "\n    " + CSS_LINK + "\n" + text[head_close:]
    if DRAWER_BOOTSTRAP not in text:
        text = text.replace(home_module, home_module + "\n" + DRAWER_BOOTSTRAP, 1)
    if text.count(CSS_LINK) != 1 or text.count(DRAWER_BOOTSTRAP) != 1:
        raise RuntimeError("leaderboard stylesheet/bootstrap is duplicated")
    if text.index(GUARD_MARKER) > text.index(GUARD_SCRIPT):
        raise RuntimeError("preview guard script order changed; refusing overlay")
    homepage.write_text(text, encoding="utf-8")
    print("Installed redesigned left leaderboard assets in deploy-preview only.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(install())
    except Exception as exc:
        print(f"points leaderboard overlay FAILED CLOSED: {exc}", file=sys.stderr)
        sys.exit(2)
