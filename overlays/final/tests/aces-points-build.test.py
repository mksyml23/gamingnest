#!/usr/bin/env python3
"""Build-level ACES points regression against the pinned React release; no Firebase/network/deploy."""
from pathlib import Path
import hashlib
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]

def run(stage):
    for script in ('apply-release-8ce7aec.py', 'apply-aces-preview-fixes.py', 'apply-aces-points-build.py'):
        result = subprocess.run(['python3', 'scripts/' + script], cwd=stage,
                                capture_output=True, text=True, timeout=30)
        assert result.returncode == 0, (script, result.stdout, result.stderr)

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

with tempfile.TemporaryDirectory(prefix='aces-points-build-') as directory:
    stage = Path(directory)
    (stage/'scripts').mkdir(); (stage/'soepgames/games').mkdir(parents=True)
    shutil.rmtree(stage/'scripts')
    shutil.copytree(ROOT/'scripts', stage/'scripts')
    shutil.copy(ROOT/'soepgames/games/game-points.js', stage/'soepgames/games/game-points.js')
    shutil.copytree(ROOT/'.release-aces-mobile-8ce7aec', stage/'.release-aces-mobile-8ce7aec')
    run(stage)
    out=stage/'soepgames/games/aces-assets/assets'
    bundle=out/'game-bundle.mjs'; browser=out/'browser.mjs'; ad=out/'ad-experiment.mjs'
    ad_hash=sha(ad); legacy_hash=sha(stage/'soepgames/games/aces-legacy.html')
    text=bundle.read_text(); boot=browser.read_text(); points=(stage/'soepgames/games/game-points.js').read_text()
    assert text.count('newAcesArchetypeEvent(priorUnlocks,Rr.archetype)') == 1
    assert 'if(mh){const archetypeEvent=' in text and 'award("aces",archetypeEvent)' in text
    current_profiles = re.search(r'Bi=\[(.*?)\],Po=', text)
    assert current_profiles, 'current React release profile catalog was not found'
    current_ids = [name.lower().replace(' ', '-') for name in re.findall(r'id:"([^"]+)"', current_profiles.group(1))]
    assert len(current_ids) == 25 and len(set(current_ids)) == 25, current_ids
    policy = (ROOT/'functions/points-core.js').read_text()
    policy_profiles = re.search(r'const ACES_ARCHETYPES = new Set\(\[(.*?)\]\);', policy)
    assert policy_profiles
    allowed_ids = set(re.findall(r"'([^']+)'", policy_profiles.group(1)))
    assert set(current_ids) == allowed_ids, (set(current_ids) - allowed_ids, allowed_ids - set(current_ids))
    assert 'onAdReward:()=>{const R=S+500;' in text
    assert "import {markGameStarted as markAcesGameStarted} from '/games/game-points.js';" in boot
    assert boot.count('function startAcesOnInteraction') == 1
    assert "event.isTrusted" in boot and "markAcesGameStarted('aces')" in boot
    assert "if (startGame && startGame !== 'aces') markGameStarted(startGame);" in points
    assert 'remaining = 10000' in ad.read_text()  # existing 10-second ad fix remains intact
    run(stage)  # clean archive extraction plus injection a second time
    assert sha(ad) == ad_hash
    assert sha(stage/'soepgames/games/aces-legacy.html') == legacy_hash
    assert (out/'game-bundle.mjs').read_text().count('newAcesArchetypeEvent(priorUnlocks,Rr.archetype)') == 1
    assert (out/'browser.mjs').read_text().count('function startAcesOnInteraction') == 1
    assert "if (startGame && startGame !== 'aces') markGameStarted(startGame);" in (stage/'soepgames/games/game-points.js').read_text()
print('PASS: actual pinned React build hooks, trusted-interaction start, new allowlisted unlock callback, no duplicate injection, unchanged ad/legacy assets')
