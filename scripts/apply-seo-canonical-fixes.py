"""Fail-closed SEO metadata adjustments for the published static site."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "soepgames"


def replace_once(path: Path, old: bytes, new: bytes) -> None:
    content = path.read_bytes()
    count = content.count(old)
    if count != 1:
        raise RuntimeError(f"Expected one known SEO marker in {path}, found {count}; no change made")
    path.write_bytes(content.replace(old, new, 1))


battlecore = ROOT / "games/battlecore.html"
replace_once(
    battlecore,
    b"<meta property=\"og:url\" content=\"https://gamingnest.nl\">",
    b"<meta property=\"og:url\" content=\"https://gamingnest.nl/games/battlecore.html\">",
)
replace_once(
    battlecore,
    b"<meta name=\"twitter:url\" content=\"https://gamingnest.nl\">",
    b"<meta name=\"twitter:url\" content=\"https://gamingnest.nl/games/battlecore.html\">",
)
replace_once(
    battlecore,
    b"<link rel=\"canonical\" href=\"https://gamingnest.nl\">",
    b"<link rel=\"canonical\" href=\"https://gamingnest.nl/games/battlecore.html\">",
)

spend = ROOT / "games/spendthemoney.html"
old_description = b"  <meta name=\"description\" content=\"Play \\x27Spend The Money\\x27, the ultimate billionaire simulator game! Complete timed quests for famous billionaires, buy 60+ luxury items, and see how fast you can spend your fortune.\" />"
replace_once(
    spend,
    old_description,
    old_description + b"\\n  <link rel=\"canonical\" href=\"https://gamingnest.nl/games/spendthemoney.html\" />",
)
replace_once(
    spend,
    b"<meta property=\"og:url\" content=\"https://gamingnest.nl/\" />",
    b"<meta property=\"og:url\" content=\"https://gamingnest.nl/games/spendthemoney.html\" />",
)

print("Applied fail-closed canonical and social URL corrections")
