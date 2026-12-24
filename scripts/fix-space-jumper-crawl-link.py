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

neon = root / "games/neon-breach.html"
for index, (file, text) in enumerate(changes):
    if file == neon:
        old = "h(\u0027div\u0027, { className: \"font-header font-black text-lg md:text-xl tracking-widest text-white drop-shadow-[0_0_8px_#00f3ff] select-none\" },"
        new = old.replace("h(\u0027div\u0027,", "h(\u0027h1\u0027,", 1)
        if text.count(old) != 1:
            raise RuntimeError("Unexpected Neon Breach title")
        changes[index] = (file, text.replace(old, new, 1))
        break
else:
    raise RuntimeError("Neon Breach was not prepared")

assets = list((root / "games/tictac/assets").glob("index-*.js"))
needle = "return V.jsx(\"div\",{className:\"flex justify-center items-center flex-wrap gap-x-3 sm:gap-x-5 gap-y-2 text-4xl sm:text-6xl font-black tracking-tighter uppercase mb-2 drop-shadow-sm px-2\",children:i.split(\" \")"
matching = [(p, p.read_text(encoding="utf-8")) for p in assets if needle in p.read_text(encoding="utf-8")]
if len(matching) != 1 or matching[0][1].count(needle) != 1:
    raise RuntimeError("Unexpected Tic Tac Chaos title bundle")
file, text = matching[0]
replacement = needle.replace("V.jsx(\"div\",", "V.jsx(\"h1\",{\"aria-label\":i,", 1).replace("{\"aria-label\":i,{className", "{\"aria-label\":i,className", 1)
changes.append((file, text.replace(needle, replacement, 1)))

# Wrap the existing ACES navigation title in a heading without changing its button.
file = root / "games/aces-assets/assets/game-bundle.mjs"
text = file.read_text(encoding="utf-8")
start_marker = "s.jsxs(\"button\",{id:\"nav-hub-btn\""
end_marker = ",s.jsxs(\"button\",{id:\"nav-database-btn\""
if text.count(start_marker) != 1 or text.count(end_marker) != 1:
    raise RuntimeError("Unexpected ACES header bundle")
start = text.index(start_marker)
end = text.index(end_marker, start)
button = text[start:end]
if not button.endswith("]})") or "ACES // " not in button:
    raise RuntimeError("Unexpected ACES navigation title")
text = text[:start] + "s.jsx(\"h1\",{style:{margin:0,fontSize:\"inherit\",fontWeight:\"inherit\"},children:" + button + "})" + text[end:]
for marker in ("s.jsx(\"h1\",{className:\"text-2xl md:text-4xl uppercase tracking-[0.35em]", "s.jsx(\"h1\",{className:\"text-2xl font-black text-[#00ff9d]\""):
    if text.count(marker) != 1:
        raise RuntimeError("Unexpected ACES section heading")
    text = text.replace(marker, marker.replace("\"h1\"", "\"h2\"", 1), 1)
changes.append((file, text))
for file, text in changes:
    file.write_text(text, encoding="utf-8")
print("Prepared loading and rendered H1 headings")
# Render the animation symbols from CSS, leaving the real name as heading text.
tic = root / "games/tictac/assets/index-CWS-HkVQ.js"
s = tic.read_text(encoding="utf-8")
old = "className:`block ${u?\"text-rose-500\":\"text-indigo-400\"}`,style:{backfaceVisibility:\"hidden\"},children:u?\"X\":\"O\""
new = "className:`block ttc-flip-front ${u?\"text-rose-500\":\"text-indigo-400\"}`,\"data-symbol\":u?\"X\":\"O\",\"aria-hidden\":true,style:{backfaceVisibility:\"hidden\"}"
if s.count(old) != 1:
    raise RuntimeError("Unexpected Tic Tac animation")
s = s.replace(old, new, 1)
old = "children:u.split(\"\").map((c,d)=>{const f=l++;return V.jsx(YA,{char:c,index:f},f)})"
new = "children:[u.split(\"\").map((c,d)=>{const f=l++;return V.jsx(YA,{char:c,index:f},f)}),o<i.split(\" \").length-1?\" \":\"\"]"
if s.count(old) != 1:
    raise RuntimeError("Unexpected Tic Tac word layout")
tic.write_text(s.replace(old, new, 1), encoding="utf-8")
css = root / "games/tictac/assets/index-CV14nfno.css"
css.write_text(css.read_text(encoding="utf-8") + "\n.ttc-flip-front::before{content:attr(data-symbol)}\n", encoding="utf-8")
neon = root / "games/neon-breach.html"
s = neon.read_text(encoding="utf-8")
old = "[\"NEON\", h(\\u0027span\\u0027, { className: \"text-neon-pink\" }, \"BREACH\"), h(\\u0027span\\u0027, { className: \"text-xs ml-2 text-neon-dim hidden md:inline\" }, \"EXPANSION\")]"
old = old.replace("\\u0027", chr(39))
new = old.replace("\"NEON\"", "\"NEON \"").replace("\"EXPANSION\"", "\" EXPANSION\"")
if s.count(old) != 1:
    raise RuntimeError("Unexpected Neon title text")
neon.write_text(s.replace(old, new, 1), encoding="utf-8")

# Keep Battle Core navigation on the current hosting site.
battlecore = root / "games/battlecore.html"
s = battlecore.read_text(encoding="utf-8")
old = "window.location.href = " + chr(39) + "index.html" + chr(39) + ";"
new = "window.location.href = " + chr(39) + "/" + chr(39) + ";"
if s.count(old) != 1:
    raise RuntimeError("Unexpected Battle Core home navigation")
battlecore.write_text(s.replace(old, new, 1), encoding="utf-8")
# Add a visible, genuine homepage link outside the app mount point.
# Keeping it outside React's root makes it available before and after hydration.
import re
nav_style = '<style>.gn-home-link{position:fixed;right:12px;top:12px;z-index:10000;padding:8px 12px;border:1px solid #64748b;border-radius:8px;background:#0f172a;color:#fff;font:600 13px/1.2 system-ui,sans-serif;text-decoration:none}.gn-home-link:hover,.gn-home-link:focus-visible{background:#1e293b;color:#fff;outline:2px solid #38bdf8;outline-offset:2px}</style>'
nav_link = '<a class="gn-home-link" href="/" aria-label="Back to all games">← All games</a>'
nav_files = ('games/strikezone.html','games/battlecore.html','games/tag.html','games/timbertycoon.html','games/aces.html','games/tictac/index.html','games/soulreaper/index.html','games/chrono-core/index.html')
prepared = []
for path in nav_files:
    file = root / path
    text = file.read_text(encoding='utf-8')
    if 'class="gn-home-link"' in text or len(re.findall(r'<body(?:\s[^>]*)?>', text, re.I)) != 1 or len(re.findall(r'</head\s*>', text, re.I)) != 1:
        raise RuntimeError(f'Unexpected navigation markup in {path}')
    text = re.sub(r'</head\s*>', lambda m: nav_style + m.group(), text, count=1, flags=re.I)
    text = re.sub(r'<body(?:\s[^>]*)?>', lambda m: m.group() + nav_link, text, count=1, flags=re.I)
    prepared.append((file, text))
for file, text in prepared:
    file.write_text(text, encoding='utf-8')
print('Added eight visible homepage links')

# Add missing social cards from the already verified Open Graph metadata.
from html.parser import HTMLParser
from html import escape

class SocialMeta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.values = {}
    def handle_starttag(self, tag, attrs):
        if tag.lower() == 'meta':
            data = dict(attrs)
            key = data.get('property', '').lower()
            if key.startswith('og:') and data.get('content'):
                self.values[key] = data['content']

social_paths = ('games/spendthemoney.html', 'games/timbertycoon.html',
                'games/tictac/index.html', 'games/soulreaper/index.html',
                'games/chrono-core/index.html')
social_prepared = []
for path in social_paths:
    file = root / path
    text = file.read_text(encoding='utf-8')
    meta = SocialMeta()
    meta.feed(text)
    keys = ('og:title', 'og:description', 'og:image')
    if 'twitter:card' in text.lower() or any(not meta.values.get(k) for k in keys):
        raise RuntimeError(f'Unexpected social metadata in {path}')
    if len(re.findall(r'</head\s*>', text, re.I)) != 1:
        raise RuntimeError(f'Unexpected head markup in {path}')
    tags = '\n<meta name="twitter:card" content="summary_large_image">\n'
    for key in keys:
        name = key.replace('og:', 'twitter:')
        tags += f'<meta name="{name}" content="{escape(meta.values[key], quote=True)}">\n'
    text = re.sub(r'</head\s*>', lambda m: tags + m.group(), text, count=1, flags=re.I)
    social_prepared.append((file, text))
for file, text in social_prepared:
    file.write_text(text, encoding='utf-8')
print('Added five social cards')

# Shorten descriptions while preserving accurate game details.
short_descriptions = {
    'games/battlecore.html': 'Play BATTLECORE, a tactical 2D tank shooter. Upgrade your systems, deploy mercenaries and defeat the titans for free.',
    'games/spendthemoney.html': 'Play Spend The Money, a billionaire simulator with timed quests and luxury items. See how fast you can spend your fortune.',
    'games/neon-breach.html': 'Play Neon Breach: Expansion. Hack the system, buy servers and unlock the Kernel skill tree in this cyberpunk idle game.',
    'games/scp-foundation.html': 'Play SCP Foundation: Containment Breach. Explore Site-19, fight anomalies and try to escape in this text-based RPG.',
}
description_prepared = []
pattern = r'(<meta\s+name="description"\s+content=")[^"]*(")'
for path, description in short_descriptions.items():
    file = root / path
    text = file.read_text(encoding='utf-8')
    matches = list(re.finditer(pattern, text, re.I))
    if len(matches) != 1 or len(description) > 160:
        raise RuntimeError(f'Unexpected description markup in {path}')
    text = re.sub(pattern, lambda m: m.group(1) + description + m.group(2), text, count=1, flags=re.I)
    description_prepared.append((file, text))
for file, text in description_prepared:
    file.write_text(text, encoding='utf-8')
print('Shortened four descriptions')

# Complete remaining verified SEO fixes in the assembled site.
space = root / 'games/spacejumper.html'
text = space.read_text(encoding='utf-8')
replacements = [
    ('<title>Space Jumper — Speel Gratis op GamingNest.nl</title>', '<title>Space Jumper | Free Online Arcade Game - GamingNest</title>'),
    ('Speel Space Jumper gratis op GamingNest.nl! Ontwijk lasers, pak schilden en overleef zo lang mogelijk in deze spannende sci-fi arcade game.', 'Play Space Jumper free online. Dodge lasers, collect shields and survive as long as you can in this sci-fi arcade game.'),
    ('Space Jumper — Gratis Arcade Game | GamingNest', 'Space Jumper | Free Online Arcade Game - GamingNest'),
    ('Hoe ver kom jij? Ontwijk lasers en overleef in Space Jumper. Speel direct in je browser!', 'Dodge lasers and survive in Space Jumper. Play free in your browser.'),
    ('Een spannende sci-fi arcade game waarin je lasers moet ontwijken en zover mogelijk moet komen.', 'A sci-fi arcade game where you dodge lasers and survive as long as you can.'),
]
for old, new in replacements:
    if text.count(old) != 1:
        raise RuntimeError('Unexpected Space Jumper metadata: ' + old[:50])
    text = text.replace(old, new, 1)
if 'twitter:card' in text.lower():
    raise RuntimeError('Unexpected existing Space Jumper card')
meta = SocialMeta()
meta.feed(text)
if not all(meta.values.get(k) for k in ('og:title', 'og:description', 'og:image')):
    raise RuntimeError('Missing Space Jumper Open Graph values')
tags = '<meta name="twitter:card" content="summary">\n'
for key in ('og:title', 'og:description', 'og:image'):
    tags += f'<meta name="{key.replace("og:", "twitter:")}" content="{escape(meta.values[key], quote=True)}">\n'
if len(re.findall(r'</head\s*>', text, re.I)) != 1:
    raise RuntimeError('Unexpected Space Jumper head')
text = re.sub(r'</head\s*>', lambda m: tags + m.group(), text, count=1, flags=re.I)
space.write_text(text, encoding='utf-8')

# React replaces this loading heading with the game's own heading on startup.
idle = root / 'games/idlegamedev.html'
text = idle.read_text(encoding='utf-8')
old = '<div id="root"></div>'
new = '<div id="root"><h1>Idle Game Dev</h1><p>Loading game…</p></div>'
if text.count(old) != 1:
    raise RuntimeError('Unexpected Idle Game Dev root')
idle.write_text(text.replace(old, new, 1), encoding='utf-8')

# Permit crawling of the intentionally unlisted Latin page so noindex is seen.
latin = root / 'games/latijn-leren-coniunctivus.html'
if 'noindex' not in latin.read_text(encoding='utf-8').lower():
    raise RuntimeError('Latin page lacks noindex')
robots = root / 'robots.txt'
text = robots.read_text(encoding='utf-8')
rule = 'Disallow: /games/latijn-leren-coniunctivus.html'
if text.count(rule) != 1:
    raise RuntimeError('Unexpected Latin robots rule')
robots.write_text(text.replace(rule + '\n', '', 1), encoding='utf-8')
print('Completed remaining SEO fixes')

# PaddleBoss SEO heading fix: keep the game visuals unchanged.
paddle = root / "games/paddleboss.html"
s = paddle.read_text(encoding="utf-8")
for old, new in (("#endScreen h1", "#endScreen h2"),
                 ("<h1>VICTORY!</h1>", "<h2>VICTORY!</h2>"),
                 (".game-info h2", ".game-info h1"),
                 ("<h2>About PaddleBoss</h2>", "<h1>About PaddleBoss</h1>")):
    if s.count(old) != 1:
        raise RuntimeError(f"Unexpected PaddleBoss markup: {old}")
    s = s.replace(old, new, 1)
paddle.write_text(s, encoding="utf-8")
print("Corrected PaddleBoss heading without changing game styling")

# Load the Paddle Boss improvements after the original game code.
paddle = root / "games/paddleboss.html"
paddle_text = paddle.read_text(encoding="utf-8")
paddle_script = '<script src="/games/paddleboss-enhance.js"></script>'
if paddle_text.count(paddle_script) == 0 and paddle_text.count("</body>") == 1:
    if not (root / "games/paddleboss-enhance.js").is_file():
        raise RuntimeError("Missing Paddle Boss enhancement script")
    paddle.write_text(paddle_text.replace("</body>", paddle_script + "\n</body>", 1), encoding="utf-8")
elif paddle_text.count(paddle_script) != 1:
    raise RuntimeError("Unexpected Paddle Boss body markup")
print("Verified Paddle Boss enhancement")

# Align Space Jumper gameplay title and public-facing copy.
space = root / "games/spacejumper.html"
text = space.read_text(encoding="utf-8")
space_replacements = [
    ("it.jsx(\"h1\",{className:\"text-6xl md:text-8xl font-black text-white mb-2 tracking-tight uppercase italic\",children:\"Starfighter Run\"})", "it.jsx(\"h2\",{className:\"text-6xl md:text-8xl font-black text-white mb-2 tracking-tight uppercase italic\",children:\"Space Jumper\"})"),
    ("<h1>Space Jumper op GamingNest</h1>", "<h1>Space Jumper</h1>"),
    ("Welkom bij <strong>Space Jumper</strong>, de ultieme sci-fi arcade game exclusief op <a href=\"https://gamingnest.nl\" style=\"color: #6366f1;\">GamingNest.nl</a>. Bestuur je ruimteschip, ontwijk de dodelijke lasers, verzamel blauwe schilden en groene krimp-orbs om te overleven.", "Play <strong>Space Jumper</strong> on <a href=\"https://gamingnest.nl\" style=\"color: #6366f1;\">GamingNest</a>. Pilot your ship, dodge lasers and collect shield and shrink power-ups to survive."),
    ("Hoe speel je Space Jumper?", "How to play Space Jumper"),
    ("Gebruik de <strong>Spatiebalk</strong> (of tik op je scherm) om je motoren te starten en omhoog te vliegen. Zorg dat je niet tegen de asteroïden botst en vermijd het laserkanon van de \"Imperial Dreadnought\" boss. Haal de hoogste highscore in lichtjaren (LY)!", "Use the <strong>spacebar</strong> or tap the screen to fire your engines and fly upward. Avoid asteroids and the Imperial Dreadnought boss laser, and aim for a high score in light-years (LY)."),
]
for old, new in space_replacements:
    if text.count(old) != 1:
        raise RuntimeError("Unexpected Space Jumper content; refusing unsafe replacement")
    text = text.replace(old, new, 1)
space.write_text(text, encoding="utf-8")
print("Verified Space Jumper title and English content")
