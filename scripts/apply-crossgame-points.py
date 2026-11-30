#!/usr/bin/env python3
"""Build-time, idempotent GamingNest points and Parcour leaderboard integration."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'soepgames' / 'games'

def edit(filename, changes):
    path = ROOT / filename
    raw = path.read_bytes()
    text = raw.decode('utf-8')
    crlf = '\r\n' in text
    text = text.replace('\r\n', '\n')
    for old, new in changes:
        if new in text:
            continue
        if old not in text:
            raise SystemExit(f'{filename}: required anchor missing: {old[:80]!r}')
        if text.count(old) != 1:
            raise SystemExit(f'{filename}: anchor is not unique: {old[:80]!r}')
        text = text.replace(old, new, 1)
    if crlf:
        text = text.replace('\n', '\r\n')
    path.write_bytes(text.encode('utf-8'))

MODULE = '    <script type="module" src="game-points.js"></script>\n'
HEAD = ('</head>', MODULE + '</head>')
edit('neon-breach.html', [HEAD, ('async function startAndLoadGame() {', "async function startAndLoadGame() {\n            window.GamingNestPoints?.markGameStarted('neon-breach');")])
edit('idlegamedev.html', [HEAD])
edit('spacejumper.html', [HEAD])
edit('stockmarket.html', [HEAD, ('                business,\n                realEstate:', '                business,\n                portfolioValue: STOCKS.reduce((sum, s) => sum + (Number(portfolio[s.sym]) || 0) * s.price, 0),\n                realEstateValue: REAL_ESTATE.reduce((sum, r) => sum + (r.owned ? r.price : 0), 0),\n                businessValue: getBusinessValuation(),\n                realEstate:')])
edit('strikezone.html', [HEAD, ('function initGame(isFirstStart) {', "function initGame(isFirstStart) {\n            if (isFirstStart) window.GamingNestPoints?.markGameStarted('strikezone');")])
edit('tag.html', [HEAD, ("if (gameState === 'playing') { initGame(selectedMap); requestRef.current = requestAnimationFrame(loop); }", "if (gameState === 'playing') { window.GamingNestPoints?.markGameStarted('tag'); initGame(selectedMap); requestRef.current = requestAnimationFrame(loop); }")])
edit('parcour.html', [
    HEAD,
    ('                const URL = `/api/leaderboard${query}`;', '                const URL = `/api/leaderboard${query}`;\n                try { const online = await window.GamingNestPoints?.getParcourScores(worldFilter); if (online) return online; } catch (_) {}'),
    ('                const URL = `/api/leaderboard`;', '                const URL = `/api/leaderboard`;\n                try { const online = await window.GamingNestPoints?.submitParcourScore(name, time, difficulty, worldIndex); if (online) return true; } catch (_) {}'),
    ('                        onFinish: (time, bestTime, deaths, worldIndex) => {', '                        onFinish: (time, bestTime, deaths, worldIndex) => {\n                            window.GamingNestPoints?.completeParcourWorld(worldIndex, time);'),
    ("            const startWorld = (w) => { \n                setGameState('playing');", "            const startWorld = (w) => { \n                window.GamingNestPoints?.markGameStarted('parcour');\n                setGameState('playing');"),
])
print('cross-game points patches applied')
