from __future__ import annotations

import importlib.util
import os
from pathlib import Path
import tempfile

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "points-leaderboard-overlay" / "install.py"
spec = importlib.util.spec_from_file_location("points_leaderboard_overlay", SCRIPT)
installer = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(installer)

ids = "\n".join(f'<div id="{value}"></div>' for value in installer.REQUIRED_IDS)
base_html = f'''<!doctype html><html><head>{installer.GUARD_MARKER}{installer.GUARD_SCRIPT}</head><body>{ids}
{installer.home_module if hasattr(installer, "home_module") else '<script type="module" src="/games/points-leaderboard-home.js"></script>'}
</body></html>'''

with tempfile.TemporaryDirectory(prefix="gn-leaderboard-overlay-") as temp:
    root = Path(temp)
    publish = root / "soepgames"
    game_dir = publish / "games"
    source_dir = root / "scripts" / "points-leaderboard-overlay" / "assets"
    game_dir.mkdir(parents=True)
    source_dir.mkdir(parents=True)
    homepage = publish / "index.html"
    homepage.write_text(base_html, encoding="utf-8")
    for name in installer.ASSETS:
        (source_dir / name).write_text(f"asset:{name}\n", encoding="utf-8")
    installer.PUBLISH = publish
    installer.SOURCE = source_dir

    before = homepage.read_bytes()
    os.environ["CONTEXT"] = "production"
    assert installer.install() == 0
    assert homepage.read_bytes() == before
    assert not any((game_dir / name).exists() for name in installer.ASSETS)

    os.environ["CONTEXT"] = "deploy-preview"
    assert installer.install() == 0
    after = homepage.read_text(encoding="utf-8")
    assert installer.GUARD_MARKER in after and installer.GUARD_SCRIPT in after
    assert after.index(installer.GUARD_MARKER) < after.index(installer.GUARD_SCRIPT)
    assert after.count(installer.CSS_LINK) == 1
    assert after.count(installer.DRAWER_BOOTSTRAP) == 1
    for name in installer.ASSETS:
        assert (game_dir / name).read_text(encoding="utf-8") == f"asset:{name}\n"
    first = after
    assert installer.install() == 0
    assert homepage.read_text(encoding="utf-8") == first

    homepage.write_text(after.replace('id="points-heading"', 'id="wrong-heading"'), encoding="utf-8")
    try:
        installer.install()
    except RuntimeError as exc:
        assert "IDs differ" in str(exc)
    else:
        raise AssertionError("missing restored HTML ID was not rejected")

print("PASS: production no-op, preview copy/injection, fail-closed IDs, guard retention, and idempotence")
