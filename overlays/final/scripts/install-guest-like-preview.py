#!/usr/bin/env python3
"""Install the tested, local-only guest-like preview into Netlify publish output."""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "scripts" / "guest-like-preview"
PUBLISH = ROOT / "soepgames"
TARGET = PUBLISH / "games"
FILES = ("guest-points-preview.js", "guest-points-home.js", "guest-like-auth-bridge.js")

home = PUBLISH / "index.html"
if not home.is_file():
    raise SystemExit("Guest-like install refused: missing generated homepage")
html = home.read_text(encoding="utf-8")
required = (
    'id="guest-points-preview"',
    'src="/games/guest-points-home.js"',
    "gamingnest:guest-like",
)
missing = [needle for needle in required if needle not in html]
if missing:
    raise SystemExit("Guest-like install refused: homepage lacks " + ", ".join(repr(x) for x in missing))
# The clean homepage builder adds the like event; install the inverse event too,
# so its local candidate can be removed on unlike. This is idempotent and scoped
# to the guest-only branch of toggleLike.
unlike_event = "window.dispatchEvent(new CustomEvent('gamingnest:guest-like', { detail: { game: id, liked: false } }));"
if unlike_event not in html:
    anchor = "localStorage.setItem('like_' + id, 'false');"
    if html.count(anchor) != 1:
        raise SystemExit("Guest-like install refused: missing unique guest unlike anchor")
    html = html.replace(anchor, anchor + chr(10) + "                    " + unlike_event, 1)
default_like_event = "window.dispatchEvent(new CustomEvent('gamingnest:guest-like', { detail: { game: id } }));"
explicit_like_event = "window.dispatchEvent(new CustomEvent('gamingnest:guest-like', { detail: { game: id, liked: true } }));"
if explicit_like_event not in html:
    if html.count(default_like_event) == 1:
        html = html.replace(default_like_event, explicit_like_event, 1)
    else:
        raise SystemExit("Guest-like install refused: missing unique guest like event")
if unlike_event not in html:
    raise SystemExit("Guest-like install failed to wire guest unlike")
home.write_text(html, encoding="utf-8")
for required_file in (TARGET / "game-points-core.js", TARGET / "firebase-app.js"):
    if not required_file.is_file():
        raise SystemExit(f"Guest-like install refused: missing prerequisite {required_file.relative_to(ROOT)}")
for name in FILES:
    source = SOURCE / name
    if not source.is_file():
        raise SystemExit(f"Guest-like install refused: missing source {source.relative_to(ROOT)}")
    shutil.copyfile(source, TARGET / name)

installed_home = (TARGET / "guest-points-home.js").read_text(encoding="utf-8")
if "createGuestLikeAuthBridge" not in installed_home or "setGuestLikeCandidate(game, liked)" not in installed_home:
    raise SystemExit("Guest-like install verification failed: built module is incomplete")
print("Installed guest-like preview and auth-race bridge into Netlify publish output.")
