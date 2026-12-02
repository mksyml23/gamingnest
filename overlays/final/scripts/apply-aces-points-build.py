#!/usr/bin/env python3
"""Add ACES points hooks to the verified current React release output only."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def replace_once(path, old, new, label):
    text = path.read_text(encoding='utf-8')
    if new and new in text:
        if text.count(new) != 1:
            raise RuntimeError(f'{label}: duplicate injected hook')
        return
    if not new and old not in text:
        return
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f'{label}: expected one current-build anchor, found {count}')
    path.write_text(text.replace(old, new, 1), encoding='utf-8')


def main():
    points = ROOT / 'soepgames/games/game-points.js'
    browser = ROOT / 'soepgames/games/aces-assets/assets/browser.mjs'
    bundle = ROOT / 'soepgames/games/aces-assets/assets/game-bundle.mjs'
    for path in (points, browser, bundle):
        if not path.is_file():
            raise RuntimeError(f'Missing expected current ACES build input: {path.relative_to(ROOT)}')

    # ACES start is awarded only after trusted interaction in browser.mjs has booted the save bridge.
    replace_once(
        points,
        'if (startGame) markGameStarted(startGame);',
        "if (startGame && startGame !== 'aces') markGameStarted(startGame);",
        'defer ACES start until player interaction')
    replace_once(
        browser,
        "// Production ACES boot: real Firebase, with local account-scoped recovery.\n",
        "// Production ACES boot: real Firebase, with local account-scoped recovery.\n"
        "import {markGameStarted as markAcesGameStarted} from '/games/game-points.js';\n",
        'load points API before game boot')
    replace_once(
        browser,
        "const panel = document.createElement('div');\n",
        "const pointsRoot=document.querySelector('#root');\n"
        "let acesStartedByInteraction=false;\n"
        "function startAcesOnInteraction(event){if(acesStartedByInteraction||!event.isTrusted)return;acesStartedByInteraction=true;"
        "pointsRoot?.removeEventListener('pointerdown',startAcesOnInteraction);"
        "pointsRoot?.removeEventListener('keydown',startAcesOnInteraction);markAcesGameStarted('aces');}\n"
        "pointsRoot?.addEventListener('pointerdown',startAcesOnInteraction);\n"
        "pointsRoot?.addEventListener('keydown',startAcesOnInteraction);\n"
        "const panel = document.createElement('div');\n",
        'award ACES start after interaction')
    replace_once(
        bundle,
        'Rr=N1(Nr),hh=fx(Nr),mh=dx(Rr.archetype);',
        'Rr=N1(Nr),hh=fx(Nr),priorUnlocks=ox(),mh=dx(Rr.archetype);'
        'if(mh){const archetypeEvent=window.GamingNestPoints?.newAcesArchetypeEvent(priorUnlocks,Rr.archetype);'
        'if(archetypeEvent)window.GamingNestPoints?.award("aces",archetypeEvent)}',
        'award only newly persisted allowlisted archetype')
    print('Installed points hooks in current React ACES release output.')


if __name__ == '__main__':
    main()
