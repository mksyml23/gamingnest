from pathlib import Path

homepage = Path(__file__).resolve().parent.parent / "soepgames/index.html"
links = (
    ("Game of Tag", "/games/tag.html", "/tag.html"),
    ("Neon Breach", "/games/neon-breach.html", "/neon-breach"),
    ("Space Jumper", "/games/angryflap.html", "/space-jumper"),
    ("Pixelstack", "/games/pixelstack.html", "/pixelstack-fever"),
    ("Parcour", "/games/parcour.html", "/neon-parkour"),
    ("Just Click", "/games/justclick.html", "/just-click"),
    ("SCP Foundation", "/games/scp-foundation.html", "/scp-containment-breach"),
)
source = homepage.read_text(encoding="utf-8")
original = source
for title, old_path, new_path in links:
    old = f"<li><a href=\"{old_path}\">Play {title}</a></li>"
    new = f"<li><a href=\"{new_path}\">Play {title}</a></li>"
    if source.count(old) == 1 and source.count(new) == 0:
        source = source.replace(old, new, 1)
    elif source.count(old) == 0 and source.count(new) == 1:
        continue
    else:
        raise RuntimeError(f"Unexpected homepage link for {title}; no changes made")
if source != original:
    homepage.write_text(source, encoding="utf-8")
print("Verified canonical URLs in static game list")
