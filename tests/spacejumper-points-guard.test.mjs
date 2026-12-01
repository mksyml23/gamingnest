import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(resolve(root, 'soepgames/games/spacejumper.html'), 'utf8');
const firebase = readFileSync(resolve(root, 'soepgames/firebase-app.js'), 'utf8');
const pointApi = readFileSync(resolve(root, 'soepgames/games/game-points.js'), 'utf8');
const start = 'hsReady.current&&hsOwner.current===runOwnerUid.current';
const end = '&&window.GamingNestPoints?.recordSpaceJumperLevel(runLevelRef.current)';
const startAt = html.indexOf(start);
const endAt = startAt < 0 ? -1 : html.indexOf(end, startAt);
assert.ok(startAt >= 0 && endAt > startAt, 'guest-safe Space Jumper completion guard is present');
const guard = new Function('hsReady', 'hsOwner', 'runOwnerUid', 'runLevelRef', 'window', `return ${html.slice(startAt, endAt + end.length)};`);

function simulate(loadedUid, runUid, currentUid) {
  let awarded = 0;
  const window = {
    getCurrentGameSaveUid: () => currentUid,
    GamingNestPoints: { recordSpaceJumperLevel: () => { awarded += 1; return true; } },
  };
  const result = guard({ current: true }, { current: loadedUid }, { current: runUid }, { current: 2 }, window);
  return { result, awarded };
}

test('auth UID getter models guests as null; guest events go to preview only', () => {
  assert.match(firebase, /window\.getCurrentGameSaveUid\s*=\s*\(\)\s*=>\s*auth\.currentUser\?\.uid\s*\|\|\s*null/);
  assert.match(pointApi, /if \(!uid\)\s*\{\s*\/\/ Browser activity is only a local, explicitly unverified guest estimate\.[\s\S]*?if \(authResolved\) recordGuestPointCandidate\(game, event\)/);
  assert.deepEqual(simulate(null, null, null), { result: true, awarded: 1 });
});

test('matching signed-in account can record a level', () => {
  assert.deepEqual(simulate('uid-a', 'uid-a', 'uid-a'), { result: true, awarded: 1 });
});

test('account or guest identity changes during a run fail closed', () => {
  assert.deepEqual(simulate('uid-a', 'uid-a', 'uid-b'), { result: false, awarded: 0 });
  assert.deepEqual(simulate(null, null, 'uid-b'), { result: false, awarded: 0 });
  assert.deepEqual(simulate('uid-b', 'uid-a', 'uid-a'), { result: false, awarded: 0 });
  assert.deepEqual(simulate('uid-a', 'uid-a', null), { result: false, awarded: 0 });
});
