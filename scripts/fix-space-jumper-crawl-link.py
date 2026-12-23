from pathlib import Path

homepage = Path(__file__).resolve().parent.parent / "soepgames/index.html"
links = (
    ("Strikezone", "/games/strikezone", "/games/strikezone.html"),
    ("Game of Tag", "/games/tag", "/tag.html"),
    ("Neon Breach", "/games/neon-breach", "/neon-breach"),
    ("Space Jumper", "/games/angryflap.html", "/space-jumper"),
    ("Paddle Boss", "/games/paddleboss", "/games/paddleboss.html"),
    ("Stock Market", "/games/stockmarket", "/games/stockmarket.html"),
    ("Pixelstack", "/games/pixelstack", "/pixelstack-fever"),
    ("Idle Game Dev", "/games/idlegamedev", "/games/idlegamedev.html"),
    ("Spend Money", "/games/spendthemoney", "/games/spendthemoney.html"),
    ("Parcour", "/games/parcour", "/neon-parkour"),
    ("ACES", "/games/aces", "/games/aces.html"),
    ("Battle Core", "/games/battlecore", "/games/battlecore.html"),
    ("Timber Tycoon", "/games/timbertycoon", "/games/timbertycoon.html"),
    ("Just Click", "/games/justclick", "/just-click"),
    ("SCP Foundation", "/games/scp-foundation", "/scp-containment-breach"),
)
source = homepage.read_text(encoding="utf-8")
original = source
for title, old_path, new_path in links:
    q = chr(34) if title == "Space Jumper" else chr(39)
    old = f"<li><a href={q}{old_path}{q}>Play {title}</a></li>"
    new = f"<li><a href={q}{new_path}{q}>Play {title}</a></li>"
    if source.count(old) == 1 and source.count(new) == 0:
        source = source.replace(old, new, 1)
    elif source.count(old) == 0 and source.count(new) == 1:
        continue
    else:
        raise RuntimeError(f"Unexpected homepage link for {title}; no changes made")
if source != original:
    homepage.write_text(source, encoding="utf-8")
print("Verified canonical URLs in static game list")
