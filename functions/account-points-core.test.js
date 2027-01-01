'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAccountPointsHandlers } = require('./account-points-core');

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

class FakeDb {
  constructor() { this.docs = new Map(); this.queue = Promise.resolve(); }
  doc(path) {
    return {
      path,
      get: async () => {
        const value = this.docs.get(path);
        return { exists: value !== undefined, data: () => value === undefined ? undefined : structuredClone(value) };
      }
    };
  }
  async runTransaction(callback) {
    const previous = this.queue;
    let release;
    this.queue = new Promise(resolve => { release = resolve; });
    await previous;
    const writes = [];
    const tx = {
      get: async ref => {
        const value = this.docs.get(ref.path);
        return { exists: value !== undefined, data: () => value === undefined ? undefined : structuredClone(value) };
      },
      create: (ref, value) => writes.push({ kind: 'create', path: ref.path, value: structuredClone(value) }),
      set: (ref, value) => writes.push({ kind: 'set', path: ref.path, value: structuredClone(value) })
    };
    try {
      const result = await callback(tx);
      for (const write of writes) {
        if (write.kind === 'create' && this.docs.has(write.path)) throw new Error('already exists');
      }
      for (const write of writes) this.docs.set(write.path, write.value);
      return result;
    } finally { release(); }
  }
}

function setup(options = {}) {
  const db = new FakeDb();
  const handlers = createAccountPointsHandlers({
    db, HttpsError, dailyLimit: options.dailyLimit || 100,
    serverTimestamp: () => 'SERVER_TIME', now: () => Date.UTC(2027, 0, 1)
  });
  return { db, handlers };
}

function errorCode(error) { return error && error.code; }

test('first-open uses a fixed award, canonical aliases, and an idempotent account event', async () => {
  const { db, handlers } = setup();
  const first = await handlers.markGameOpened({ uid: 'u1', gameId: 'angryflap', points: 999999, displayName: 'Player One' });
  assert.equal(first.gameId, 'spacejumper');
  assert.equal(first.pointsAwarded, 3);
  assert.equal(first.totalPoints, 3);
  const replay = await handlers.markGameOpened({ uid: 'u1', gameId: 'spacejumper', points: 999999 });
  assert.equal(replay.awarded, false);
  assert.equal(replay.pointsAwarded, 0);
  assert.equal(replay.totalPoints, 3);
  assert.equal(db.docs.get('users/u1/gamePoints/summary').totalPoints, 3);
  assert.deepEqual(db.docs.get('users/u1/gamePoints/summary').openedGames, ['spacejumper']);
});

test('like points follow canonical state and never stack on replay', async () => {
  const { db, handlers } = setup();
  const noChange = await handlers.setGameLike({ uid: 'u1', gameId: 'tag', liked: false, points: 1000 });
  assert.equal(noChange.pointsDelta, 0);
  const liked = await handlers.setGameLike({ uid: 'u1', gameId: 'tag', liked: true, points: 1000 });
  assert.equal(liked.pointsDelta, 5);
  assert.equal(liked.totalPoints, 5);
  const replay = await handlers.setGameLike({ uid: 'u1', gameId: 'tag', liked: true, points: 1000 });
  assert.equal(replay.changed, false);
  assert.equal(replay.totalPoints, 5);
  const unliked = await handlers.setGameLike({ uid: 'u1', gameId: 'tag', liked: false });
  assert.equal(unliked.pointsDelta, -5);
  assert.equal(unliked.totalPoints, 0);
  const unlikeReplay = await handlers.setGameLike({ uid: 'u1', gameId: 'tag', liked: false });
  assert.equal(unlikeReplay.changed, false);
  const reliked = await handlers.setGameLike({ uid: 'u1', gameId: 'tag', liked: true });
  assert.equal(reliked.pointsDelta, 5);
  assert.equal(reliked.totalPoints, 5);
  const summary = db.docs.get('users/u1/gamePoints/summary');
  assert.equal(summary.likePoints, 5);
  assert.deepEqual(summary.likedGames, ['tag']);
});

test('concurrent first-open requests award exactly once', async () => {
  const { db, handlers } = setup();
  const results = await Promise.all(Array.from({ length: 24 }, () => handlers.markGameOpened({ uid: 'u1', gameId: 'pixelstack' })));
  assert.equal(results.filter(result => result.awarded).length, 1);
  assert.equal(db.docs.get('users/u1/gamePoints/summary').totalPoints, 3);
});

test('concurrent like requests award exactly one current-like balance', async () => {
  const { db, handlers } = setup();
  const results = await Promise.all(Array.from({ length: 24 }, () => handlers.setGameLike({ uid: 'u1', gameId: 'pixelstack', liked: true })));
  assert.equal(results.filter(result => result.changed).length, 1);
  const summary = db.docs.get('users/u1/gamePoints/summary');
  assert.equal(summary.totalPoints, 5);
  assert.equal(summary.likePoints, 5);
});

test('unknown games, malformed like values, and missing users fail closed', async () => {
  const { handlers } = setup();
  await assert.rejects(handlers.markGameOpened({ uid: 'u1', gameId: 'not-a-game' }), error => errorCode(error) === 'invalid-argument');
  await assert.rejects(handlers.setGameLike({ uid: 'u1', gameId: 'tag', liked: 'true' }), error => errorCode(error) === 'invalid-argument');
  await assert.rejects(handlers.markGameOpened({ uid: '', gameId: 'tag' }), error => errorCode(error) === 'unauthenticated');
});

test('daily award cap blocks extra awards without changing account state', async () => {
  const { db, handlers } = setup({ dailyLimit: 1 });
  await handlers.markGameOpened({ uid: 'u1', gameId: 'tag' });
  await assert.rejects(handlers.setGameLike({ uid: 'u1', gameId: 'tag', liked: true }), error => errorCode(error) === 'resource-exhausted');
  assert.equal(db.docs.get('users/u1/gamePoints/summary').totalPoints, 3);
  assert.equal(db.docs.has('users/u1/gameLikes/tag'), false);
});

test('point state is scoped to the authenticated account path', async () => {
  const { handlers } = setup();
  await handlers.markGameOpened({ uid: 'u1', gameId: 'aces' });
  const other = await handlers.getAccountPointState({ uid: 'u2' });
  assert.equal(other.totalPoints, 0);
  assert.deepEqual(other.openedGames, []);
});
