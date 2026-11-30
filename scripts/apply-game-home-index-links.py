"""Normalize known game-home controls to the site root during preview builds."""
from pathlib import Path
import os

ROOT = Path(os.environ.get("GN_ROOT", Path(__file__).resolve().parents[1]))

# Exact, reviewed navigation anchors only. Do not rewrite embedded game URLs,
# assets, unrelated controls, or Latin course navigation.
PATCHES = [
    ("soepgames/games/battlecore.html", "window.location.href = 'index.html'", "window.location.href = '/'", "Battlecore home button"),
    ('soepgames/games/idlegamedev.html', 'href: "/index.html"', 'href: "/"', "Idle Game Dev home button"),
    ("soepgames/games/justclick.html", '<a href="index.html" class="home-btn-fixed">', '<a href="/" class="home-btn-fixed">', "Just Click home button"),
    ("soepgames/games/parcour.html", '<a href="index.html" className="absolute top-6 left-6', '<a href="/" className="absolute top-6 left-6', "Parcour home button"),
    ("soepgames/games/stockmarket.html", '<a href="index.html" class="home-btn">', '<a href="/" class="home-btn">', "Marketflip home button"),
    ("soepgames/games/tag.html", '<a href="index.html" className="bg-slate-800 hover:bg-blue-600', '<a href="/" className="bg-slate-800 hover:bg-blue-600', "Tag home button"),
]

pending = []
for relative_path, old, new, label in PATCHES:
    path = ROOT / relative_path
    text = path.read_bytes().decode("utf-8")
    old_count = text.count(old)
    new_count = text.count(new)
    if old_count == 1 and new_count == 0:
        pending.append((path, text, old, new, label))
    elif old_count == 0 and new_count == 1:
        continue  # already applied; safe to run again
    else:
        raise RuntimeError(
            f"Fail-closed for {label} in {relative_path}: "
            f"expected exactly one old anchor or one rewritten anchor; "
            f"found old={old_count}, new={new_count}"
        )

# Validate all anchors before writing any file, avoiding partial application.
for path, text, old, new, _label in pending:
    path.write_bytes(text.replace(old, new, 1).encode("utf-8"))

print(f"Normalized {len(PATCHES)} exact game-home links to / ({len(pending)} changed).")