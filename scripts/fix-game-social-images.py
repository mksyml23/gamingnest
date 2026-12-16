"""Replace known broken game social-image URLs after all build steps."""
from pathlib import Path
from urllib.parse import quote
import re

ROOT = Path(__file__).resolve().parent.parent / "soepgames"
BASE = "https://gamingnest.nl/"
ROWS = [
    ("games/neon-breach.html", "images/neon-breach-banner.jpg", "assets/mobile-optimized/game-neon-breach.webp"),
    ("games/parcour.html", "images/neon-parkour-banner.jpg", "assets/mobile-optimized/game-parcour.webp"),
    ("games/spacejumper.html", "images/space-jumper-banner.jpg", "assets/mobile-optimized/game-angryflap.webp"),
    ("games/idlegamedev.html", "images/idlegamedev-banner.jpg", "assets/mobile-optimized/game-idlegamedev.webp"),
    ("games/stockmarket.html", "stockmarketlogo.png", "assets/mobile-optimized/game-stockmarket.webp"),
    ("games/justclick.html", "justclick.png", "justclicklogo.png"),
    ("games/strikezone.html", "arena-logo.webp", "strikezone logo.png"),
    ("games/pixelstack.html", "images/pixelstack-banner.jpg", "assets/mobile-optimized/game-pixelstack.webp"),
    ("games/timbertycoon.html", "timbertycoonlogo.png", "assets/mobile-optimized/game-timbertycoon.webp"),
    ("games/paddleboss.html", "images/paddleboss-banner.jpg", "assets/mobile-optimized/game-paddleboss.webp"),
    ("games/scp-foundation.html", "images/scp-game-banner.jpg", "assets/mobile-optimized/game-scp-foundation.webp"),
]

changes = []
for page, old, image in ROWS:
    path = ROOT / page
    if not (ROOT / image).is_file():
        raise RuntimeError(f"Missing replacement image: {image}")
    content = path.read_text(encoding="utf-8")
    old_url = BASE + old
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
