import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GUEST_PREVIEW_STORAGE_KEY,
  readGuestPointPreview,
  recordGuestPointCandidate,
  setGuestLikeCandidate
} from '../soepgames/games/guest-points-preview.js';
import { createGuestLikeAuthBridge } from '../soepgames/games/guest-like-auth-bridge.js';

function memoryStorage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), raw: () => values.get(GUEST_PREVIEW_STORAGE_KEY) };
}
function fakeAuth() {
  let callback;
  return {
    subscribeAuth(cb) { callback = cb; return () => { callback = null; }; },
    resolve(user) { assert.equal(typeof callback, 'function'); callback(user); }
  };
}
const event = (game, liked) => ({ detail: { game, liked } });

test('auth race buffers rapid guest like/unlike/relike and preserves unrelated points', () => {
  const storage = memoryStorage();
  assert.equal(recordGuestPointCandidate('tag', 'start', storage).totalPoints, 3);
  const auth = fakeAuth();
  const bridge = createGuestLikeAuthBridge({
    subscribeAuth: auth.subscribeAuth,
    recordGuestLike: (game, liked) => setGuestLikeCandidate(game, liked, storage)
  });
  bridge.handle(event('tag', true));
  bridge.handle(event('tag', false));
  bridge.handle(event('tag', true));
  assert.deepEqual(readGuestPointPreview(storage), { events: [{ game: 'tag', event: 'start' }], totalPoints: 3 });
  auth.resolve(null);
  assert.deepEqual(readGuestPointPreview(storage), {
    events: [{ game: 'tag', event: 'start' }, { game: 'tag', event: 'like' }], totalPoints: 8
  });
  bridge.handle(event('tag', true));
  assert.equal(readGuestPointPreview(storage).totalPoints, 8);
  bridge.handle(event('tag', false));
  bridge.handle(event('tag', false));
  assert.deepEqual(readGuestPointPreview(storage), { events: [{ game: 'tag', event: 'start' }], totalPoints: 3 });
  bridge.handle(event('tag', true));
  assert.equal(readGuestPointPreview(storage).totalPoints, 8);
});

test('auth race discards pending likes for signed-in users and never writes account data', () => {
  const storage = memoryStorage();
  recordGuestPointCandidate('tag', 'start', storage);
  setGuestLikeCandidate('angryflap', true, storage);
  const before = storage.raw();
  const auth = fakeAuth();
  let guestRecorderCalls = 0;
  const bridge = createGuestLikeAuthBridge({
    subscribeAuth: auth.subscribeAuth,
    recordGuestLike: (game, liked) => {
      guestRecorderCalls += 1;
      return setGuestLikeCandidate(game, liked, storage);
    }
  });
  bridge.handle(event('tag', false));
  bridge.handle(event('tag', true));
  auth.resolve({ uid: 'fake-user' });
  bridge.handle(event('tag', false));
  bridge.handle(event('new-game', true));
  assert.equal(guestRecorderCalls, 0);
  assert.equal(storage.raw(), before);
  assert.deepEqual(readGuestPointPreview(storage), {
    events: [{ game: 'tag', event: 'start' }, { game: 'angryflap', event: 'like' }], totalPoints: 8
  });
  bridge.dispose();
});

test('installer output wires the pure bridge and guest-only preview with no account writers', async () => {
  const { readFile } = await import('node:fs/promises');
  const home = await readFile(new URL('../soepgames/games/guest-points-home.js', import.meta.url), 'utf8');
  const bridge = await readFile(new URL('../soepgames/games/guest-like-auth-bridge.js', import.meta.url), 'utf8');
  const index = await readFile(new URL('../soepgames/index.html', import.meta.url), 'utf8');
  assert.match(home, /createGuestLikeAuthBridge/);
  assert.match(home, /setGuestLikeCandidate\(game, liked\)/);
  assert.match(bridge, /pending\.set\(game, liked\)/);
  assert.doesNotMatch(home + bridge, /httpsCallable|setDoc\(|updateDoc\(/);
  assert.match(index, /gamingnest:guest-like/);
  assert.match(index, /liked: false/);
  assert.match(index, /src="\/games\/guest-points-home\.js"/);
});

test('malformed like events never count as guest likes', () => {
  const auth = fakeAuth();
  const recorded = [];
  const bridge = createGuestLikeAuthBridge({ subscribeAuth: auth.subscribeAuth, recordGuestLike: (game, liked) => recorded.push([game, liked]) });
  bridge.handle({ detail: { game: 'tag' } });
  bridge.handle({ detail: { game: 'tag', liked: 'false' } });
  auth.resolve(null);
  bridge.handle({ detail: { game: 'tag', liked: null } });
  assert.deepEqual(recorded, []);
  bridge.handle(event('tag', true));
  bridge.handle(event('tag', false));
  assert.deepEqual(recorded, [['tag', true], ['tag', false]]);
});
