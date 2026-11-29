'''Fail-closed SEO metadata adjustments for the published static site.'''
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'soepgames'
Q = bytes([34])


def replace_once(path: Path, old: bytes, new: bytes) -> None:
    content = path.read_bytes()
    count = content.count(old)
    if count != 1:
        raise RuntimeError(f'Expected one known SEO marker in {path}, found {count}; no change made')
    path.write_bytes(content.replace(old, new, 1))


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

print('Applied fail-closed canonical and social URL corrections')
