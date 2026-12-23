from pathlib import Path

root = Path(__file__).resolve().parent.parent / "soepgames"
homepage = root / "index.html"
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

# Retain real, visible game names while the JavaScript applications load.
changes = []
def prepare(path, replacements):
    file = root / path
    text = file.read_text(encoding="utf-8")
    for old, new in replacements:
        if text.count(old) != 1:
            raise RuntimeError(f"Unexpected H1 markup in {path}; no H1 files written")
        text = text.replace(old, new, 1)
    changes.append((file, text))

def loading(title):
    return f"<h1>{title}</h1><p>Loading game…</p>"

for path, title in (("games/tictac/index.html", "Tic Tac Chaos"),
                    ("games/soulreaper/index.html", "Soul Reaper"),
                    ("games/chrono-core/index.html", "Chrono Core")):
    old = f"<main id=\"root\" aria-label=\"{title} game\"></main>"
    new = f"<main id=\"root\" aria-label=\"{title} game\">{loading(title)}</main>"
    prepare(path, [(old, new)])
for path, title in (("games/neon-breach.html", "Neon Breach: Expansion"),
                    ("games/aces.html", "ACES: Psychological Platformer")):
    prepare(path, [("<div id=\"root\"></div>", f"<div id=\"root\">{loading(title)}</div>")])
prepare("games/parcour.html", [("Initializing Neon Parkour 3.0...<br>", "<h1>Neon Parkour 3.0</h1>Initializing game...<br>")])
prepare("games/strikezone.html", [("<h1>Arena Clash: Nexus spelen op GamingNest</h1>", "<p>Arena Clash: Nexus spelen op GamingNest</p>")])
style = "text-2xl md:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-white tracking-tighter"
prepare("games/battlecore.html", [(f"<h1 class=\"{style}\">{name}</h1>", f"<h2 class=\"{style}\">{name}</h2>") for name in ("COMMAND DECK", "MERCENARIES")])
prepare("games/scp-foundation.html", [("        h1 {", "        h1, .hero-selection-title {"), ("<h1>Choose Your Hero</h1>", "<h2 class=\"hero-selection-title\">Choose Your Hero</h2>")])
for file, text in changes:
    file.write_text(text, encoding="utf-8")
print("Prepared H1 loading titles and game menu hierarchy")
