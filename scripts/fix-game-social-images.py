"""Replace known broken game social-image URLs after all build steps."""
from pathlib import Path
from urllib.parse import quote
import re

ROOT = Path(__file__).resolve().parent.parent / "soepgames"
BASE = "https://gamingnest.nl/"
REMOTE = {"NEONBREACHLOGO.webp", "parcourlogo.webp", "idledevgamelogo.webp", "stockmarketlogo.webp", "tetrislogo.webp", "timbertycoonlogo.jpg", "scplogo.webp", "SpendTheMoneyLogo.webp"}
ROWS = [
    ("games/neon-breach.html", "images/neon-breach-banner.jpg", "NEONBREACHLOGO.webp"),
    ("games/parcour.html", "images/neon-parkour-banner.jpg", "parcourlogo.webp"),
    ("games/spacejumper.html", "images/space-jumper-banner.jpg", "assets/mobile-optimized/game-angryflap.webp"),
    ("games/idlegamedev.html", "images/idlegamedev-banner.jpg", "idledevgamelogo.webp"),
    ("games/stockmarket.html", "stockmarketlogo.png", "stockmarketlogo.webp"),
    ("games/justclick.html", "justclick.png", "justclicklogo.png"),
    ("games/strikezone.html", "arena-logo.webp", "strikezone logo.png"),
    ("games/pixelstack.html", "images/pixelstack-banner.jpg", "tetrislogo.webp"),
    ("games/timbertycoon.html", "timbertycoonlogo.png", "timbertycoonlogo.jpg"),
    ("games/paddleboss.html", "images/paddleboss-banner.jpg", "assets/mobile-optimized/game-paddleboss.webp"),
    ("games/scp-foundation.html", "images/scp-game-banner.jpg", "scplogo.webp"),
    ("games/spendthemoney.html", "https://ui-avatars.com/api/?name=SG&background=00c2a8&color=fff&size=512", "SpendTheMoneyLogo.webp"),
]

changes = []
for page, old, image in ROWS:
    path = ROOT / page
    if image not in REMOTE and not (ROOT / image).is_file():
        raise RuntimeError(f"Missing replacement image: {image}")
    content = path.read_text(encoding="utf-8")
    old_url = old if old.startswith("https://") else BASE + old
    new_url = BASE + quote(image, safe="/")
    tags = re.findall(r"<meta\b[^>]*>", content, flags=re.IGNORECASE)
    old_count = sum(tag.count(old_url) for tag in tags)
    new_count = sum(tag.count(new_url) for tag in tags)
    if old_count < 1 and new_count < 1:
        raise RuntimeError(f"Expected social image URL missing in {page}")
    updated = re.sub(r"<meta\b[^>]*>", lambda m: m.group(0).replace(old_url, new_url), content, flags=re.IGNORECASE)
    changes.append((path, updated))

for path, content in changes:
    path.write_text(content, encoding="utf-8")
print(f"Checked social images for {len(changes)} games")
