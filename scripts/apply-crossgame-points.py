#!/usr/bin/env python3
"""Idempotently install account-bound points hooks and leaderboard in preview builds."""
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]

def edit(path, edits):
    raw = path.read_bytes().decode('utf-8')
    nl = '\r\n' if '\r\n' in raw else '\n'
    text = raw.replace('\r\n', '\n')
    for old, new, label in edits:
        if new in text:
            continue
        count = text.count(old)
        if count != 1:
            raise RuntimeError(f'{path.name}: expected unique {label} anchor, found {count}')
        text = text.replace(old, new, 1)
    path.write_bytes(text.replace('\n', nl).encode('utf-8'))

def add_module(filename):
    edit(ROOT / 'soepgames' / 'games' / filename, [('</head>', '<script type="module" src="game-points.js"></script>\n</head>', 'points module')])

for name in ('neon-breach.html', 'parcour.html', 'spacejumper.html', 'idlegamedev.html', 'tag.html', 'strikezone.html', 'stockmarket.html'):
    add_module(name)
edit(ROOT/'soepgames/games/neon-breach.html', [("async function startAndLoadGame() {", "async function startAndLoadGame() {\n            window.GamingNestPoints?.markGameStarted('neon-breach');", 'Neon start')])
edit(ROOT/'soepgames/games/strikezone.html', [("function initGame(isFirstStart) {", "function initGame(isFirstStart) {\n            if (isFirstStart) window.GamingNestPoints?.markGameStarted('strikezone');", 'Strikezone first start')])
edit(ROOT/'soepgames/games/tag.html', [("if (gameState === 'playing') { initGame(selectedMap); requestRef.current = requestAnimationFrame(loop); }", "if (gameState === 'playing') { window.GamingNestPoints?.markGameStarted('tag'); initGame(selectedMap); requestRef.current = requestAnimationFrame(loop); }", 'Tag start')])
edit(ROOT/'soepgames/games/stockmarket.html', [("""                portfolio,
                business,
                realEstate:""", """                portfolio,
                portfolioValue: STOCKS.reduce((sum, stock) => sum + (Number(portfolio[stock.sym]) || 0) * stock.price, 0),
                business,
                businessValue: getBusinessValuation(),
                realEstateValue: REAL_ESTATE.reduce((sum, property) => sum + (property.owned ? property.price : 0), 0),
                realEstate:""", 'Marketflip net-worth snapshot')])
edit(ROOT/'soepgames/games/parcour.html', [
    ("                let remoteScores = [];", "                const accountRows = await window.GamingNestPoints?.getParcourScores(worldFilter);\n                if (Array.isArray(accountRows)) return accountRows;\n                let remoteScores = [];", 'Parcour leaderboard read'),
    ("                let localSaved = false;", "                const accountSaved = await window.GamingNestPoints?.submitParcourScore(name, time, difficulty, worldIndex);\n                if (accountSaved) return { uploaded: true, localSaved: false };\n                let localSaved = false;", 'Parcour leaderboard write'),
    ("onFinish: (time, bestTime, deaths, worldIndex) => {", "onFinish: (time, bestTime, deaths, worldIndex) => {\n                            window.GamingNestPoints?.completeParcourWorld(worldIndex, time, bestTime);", 'Parcour completion awards'),
    ("const startWorld = (w) => { \n                setGameState('playing');", "const startWorld = (w) => { \n                window.GamingNestPoints?.markGameStarted('parcour');\n                setGameState('playing');", 'Parcour start')])
home=ROOT/'soepgames/index.html'
edit(home, [
    ('    <!-- HALL OF FAME SECTION -->', '''    <section id="gamingnest-points" aria-labelledby="points-heading" style="max-width:800px;margin:36px auto;padding:24px;background:#111827;border:1px solid #334155;border-radius:18px;color:#fff">
      <h2 id="points-heading">GamingNest Points Leaderboard</h2>
      <p id="points-account-status" aria-live="polite">Loading account status…</p>
      <div id="points-leaderboard-body" aria-live="polite"><p>Loading leaderboard…</p></div>
    </section>
    <!-- HALL OF FAME SECTION -->''', 'homepage points panel'),
    ('</body>', '<script type="module" src="/games/points-leaderboard-home.js"></script>\n</body>', 'homepage leaderboard module')])
print('Installed cross-game points hooks and account leaderboard.')
