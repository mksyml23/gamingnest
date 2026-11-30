#!/usr/bin/env python3
"""Keep /games/ in sync with the fully built Firebase homepage."""
from pathlib import Path

root = Path(__file__).resolve().parent.parent / "soepgames"
home = (root / "index.html").read_text(encoding="utf-8")
if home.count("<head>") != 1 or "/firebase-app.js" not in home or "JSONBIN_URL" in home:
    raise RuntimeError("Homepage is not the expected Firebase version; refusing to replace /games/")
# Resolve the homepage's relative images from the site root, even at /games/.
page = home.replace("<head>", '<head>\n    <base href="/">', 1)
(root / "games" / "index.html").write_text(page, encoding="utf-8")
print("Updated /games/ from the built Firebase homepage")
