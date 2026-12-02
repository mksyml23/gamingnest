import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { recordGuestPointCandidate, readGuestPointPreview, setGuestLikeCandidate } from '../soepgames/games/guest-points-preview.js';

const store = () => { const values = new Map(); return { getItem:k => values.get(k) ?? null, setItem:(k,v) => values.set(k,v) }; };
test('guest like preview is five points once per game, even after re-like', () => {
  const s = store();
  assert.equal(recordGuestPointCandidate('angryflap','like',s).recorded, true);
  assert.equal(recordGuestPointCandidate('angryflap','like',s).duplicate, true);
  assert.equal(recordGuestPointCandidate('chronocore','like',s).recorded, true);
  assert.equal(readGuestPointPreview(s).totalPoints,10);
  assert.equal(recordGuestPointCandidate('invalid','like',s).recorded,false);
});
test('homepage connects guest likes to preview, not durable account awards', async () => {
  const home = await readFile(new URL('../soepgames/index.html', import.meta.url),'utf8');
  const guest = await readFile(new URL('../soepgames/games/guest-points-home.js', import.meta.url),'utf8');
  assert.match(home,/gamingnest:guest-like/);
  const bridge = await readFile(new URL('../soepgames/games/guest-like-auth-bridge.js', import.meta.url),'utf8');
  assert.match(guest,/createGuestLikeAuthBridge/);
  assert.match(bridge,/else if \(!signedIn\) recordGuestLike\(game, liked\)/);
  assert.match(guest,/setGuestLikeCandidate\(game, liked\)/);
  assert.match(home,/game: id, liked: false/);
  assert.doesNotMatch(guest,/httpsCallable|setDoc|updateDoc/);
  const leaderboard = Math.max(home.indexOf('id="points-leaderboard-title"'), home.indexOf('id="points-heading"'));
  assert.ok(leaderboard >= 0 && leaderboard < home.indexOf('id="modal-account"'));
});

test('guest likes reverse and reapply once without disturbing other events', () => {
  const s = store();
  assert.equal(recordGuestPointCandidate('tag', 'start', s).totalPoints, 3);
  assert.deepEqual(setGuestLikeCandidate('tag', true, s), { changed: true, totalPoints: 8 });
  assert.deepEqual(setGuestLikeCandidate('tag', true, s), { changed: false, totalPoints: 8 });
  assert.deepEqual(setGuestLikeCandidate('tag', false, s), { changed: true, totalPoints: 3 });
  assert.deepEqual(setGuestLikeCandidate('tag', false, s), { changed: false, totalPoints: 3 });
  assert.deepEqual(setGuestLikeCandidate('tag', true, s), { changed: true, totalPoints: 8 });
  assert.equal(setGuestLikeCandidate('unknown', true, s).changed, false);
  assert.equal(readGuestPointPreview(s).totalPoints, 8);
});
