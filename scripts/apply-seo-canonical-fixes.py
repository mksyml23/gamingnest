'''Fail-closed SEO metadata adjustments for the published static site.'''
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'soepgames'
Q = bytes([34])


def replace_once(path: Path, old: bytes, new: bytes) -> None:
    content = path.read_bytes()
    old_count, new_count = content.count(old), content.count(new)
    if old_count == 1 and new_count == 0:
        path.write_bytes(content.replace(old, new, 1))
        return
    if new_count == 1 and (old_count == 0 or (old in new and old_count == 1)):
        return  # already-correct output (including insertion markers retained verbatim)
    raise RuntimeError(
        f'Expected one known SEO input or its exact output in {path}; '
        f'found input={old_count}, output={new_count}; no change made'
    )


battlecore = ROOT / 'games/battlecore.html'
replace_once(
    battlecore,
    b'<meta property=' + Q + b'og:url' + Q + b' content=' + Q + b'https://gamingnest.nl' + Q + b'>',
    b'<meta property=' + Q + b'og:url' + Q + b' content=' + Q + b'https://gamingnest.nl/games/battlecore.html' + Q + b'>',
)
replace_once(
    battlecore,
    b'<meta name=' + Q + b'twitter:url' + Q + b' content=' + Q + b'https://gamingnest.nl' + Q + b'>',
    b'<meta name=' + Q + b'twitter:url' + Q + b' content=' + Q + b'https://gamingnest.nl/games/battlecore.html' + Q + b'>',
)
replace_once(
    battlecore,
    b'<link rel=' + Q + b'canonical' + Q + b' href=' + Q + b'https://gamingnest.nl' + Q + b'>',
    b'<link rel=' + Q + b'canonical' + Q + b' href=' + Q + b'https://gamingnest.nl/games/battlecore.html' + Q + b'>',
)

spend = ROOT / 'games/spendthemoney.html'
marker = b'  <!-- Open Graph / Social Media -->'
canonical = b'  <link rel=' + Q + b'canonical' + Q + b' href=' + Q + b'https://gamingnest.nl/games/spendthemoney.html' + Q + b' />'
replace_once(spend, marker, canonical + bytes([10]) + marker)
replace_once(
    spend,
    b'<meta property=' + Q + b'og:url' + Q + b' content=' + Q + b'https://gamingnest.nl/' + Q + b' />',
    b'<meta property=' + Q + b'og:url' + Q + b' content=' + Q + b'https://gamingnest.nl/games/spendthemoney.html' + Q + b' />',
)

# Just Click's canonical is the public /just-click route; keep its social URL in sync.
just_click = ROOT / 'games/justclick.html'
replace_once(
    just_click,
    b'<meta property=' + Q + b'og:url' + Q + b' content=' + Q + b'https://gamingnest.nl/games/justclick' + Q + b' />',
    b'<meta property=' + Q + b'og:url' + Q + b' content=' + Q + b'https://gamingnest.nl/just-click' + Q + b' />',
)

# Link to canonical URLs after the release build restores the homepage.
homepage = ROOT / 'index.html'
for game in (b'aces', b'idlegamedev', b'battlecore', b'stockmarket',
             b'strikezone', b'timbertycoon', b'paddleboss', b'spendthemoney'):
    replace_once(
        homepage,
        b"url: '/games/" + game + b"'",
        b"url: '/games/" + game + b".html'",
    )

print('Applied fail-closed canonical and social URL corrections')
# Battle Core social artwork.
replace_once(battlecore, b'<meta property=' + Q + b'og:site_name' + Q + b' content=' + Q + b'GamingNest' + Q + b'>', b'<meta property=' + Q + b'og:image' + Q + b' content=' + Q + b'https://gamingnest.nl/battlecore.webp' + Q + b'>' + bytes([10]) + b'    <meta property=' + Q + b'og:site_name' + Q + b' content=' + Q + b'GamingNest' + Q + b'>')
# Align remaining game-card links with each page's canonical URL.
homepage = ROOT / 'index.html'
for old_url, canonical_url in (
    (b'/games/tag', b'/tag.html'),
    (b'/games/neon-breach', b'/neon-breach'),
    (b'/games/parcour', b'/neon-parkour'),
    (b'/games/spacejumper', b'/space-jumper'),
    (b'/games/justclick', b'/just-click'),
    (b'/games/pixelstack', b'/pixelstack-fever'),
    (b'/games/tictac', b'/games/tictac/'),
    (b'/games/soulreaper', b'/games/soulreaper/'),
    (b'/games/scp-foundation', b'/scp-containment-breach'),
):
    replace_once(
        homepage,
        b"url: '" + old_url + b"'",
        b"url: '" + canonical_url + b"'",
    )
