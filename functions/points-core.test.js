'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { rewardFor, normalizeDisplayName, normalizeParcourScore, dailyLimit, awardOnce, submitBestParcourScore } = require('./points-core');

class FakeDb {
  constructor() { this.docs = new Map(); }
  doc(path) { return { path }; }
  async runTransaction(callback) {
    const writes = [];
    const tx = {
      get: async ref => {
        const value = this.docs.get(ref.path);
        return { exists: value !== undefined, data: () => value };
      },
      create: (ref, value) => writes.push({ kind: 'create', ref, value }),
      set: (ref, value) => writes.push({ kind: 'set', ref, value })
    };
    const result = await callback(tx);
    for (const write of writes) {
      if (write.kind === 'create' && this.docs.has(write.ref.path)) throw new Error('already exists');
      this.docs.set(write.ref.path, write.value);
    }
    return result;
  }
}
const timestamp = () => 'server-time';
const today = new Date('2026-11-30T12:00:00Z');

test('server allowlist matches intended reward catalog and rejects unsupported payloads', () => {
  assert.equal(rewardFor('neon-breach', 'start'), 1);
  assert.equal(rewardFor('neon-breach', 'award:ach_1'), 5);
  assert.equal(rewardFor('parcour', 'world:2'), 10);
  assert.equal(rewardFor('parcour', 'best:2:1250'), 0);
  assert.equal(rewardFor('parcour', 'world:101'), 0);
  assert.equal(rewardFor('spacejumper', 'level:50'), 30);
  assert.equal(rewardFor('idlegamedev', 'quest:quest_1'), 5);
  assert.equal(rewardFor('stockmarket', 'profit:1000000'), 0);
  assert.equal(rewardFor('unknown', 'start'), 0);
  assert.equal(rewardFor('tag', 'start'), 1);
  assert.equal(rewardFor('tag', 'award:made-up'), 0);
});

test('verified UID boundaries, deduplication, transaction totals, and daily limit are enforced', async () => {
  const db = new FakeDb();
  const input = { db, game: 'neon-breach', event: 'award:one', displayName: '<Alice>', maxDailyAwards: 2, timestamp, now: today };
  assert.deepEqual(await awardOnce({ ...input, uid: 'test-user-a' }), { awarded: true, totalPoints: 5 });
  assert.deepEqual(await awardOnce({ ...input, uid: 'test-user-a' }), { awarded: false, totalPoints: 5 });
  assert.deepEqual(await awardOnce({ ...input, uid: 'test-user-b' }), { awarded: true, totalPoints: 5 });
  assert.equal(db.docs.get('pointsLeaderboard/test-user-a').displayName, 'Alice');
  assert.equal(db.docs.get('users/test-user-a/gamePoints/summary').totalPoints, 5);
  assert.equal(db.docs.get('users/test-user-b/gamePoints/summary').totalPoints, 5);
  await awardOnce({ ...input, uid: 'test-user-a', event: 'award:two' });
  await assert.rejects(() => awardOnce({ ...input, uid: 'test-user-a', event: 'award:three' }), /daily award limit/);
  assert.equal(db.docs.get('users/test-user-a/gamePoints/summary').totalPoints, 10);
});

test('Parcour rejects malformed scores and only replaces the same account/world with a lower time', async () => {
  assert.equal(normalizeParcourScore({ worldIndex: 101, timeSeconds: 3, difficulty: 'Easy' }), null);
  assert.equal(normalizeParcourScore({ worldIndex: 2, timeSeconds: 0.3, difficulty: 'Easy' }), null);
  assert.equal(normalizeParcourScore({ worldIndex: 2, timeSeconds: 3, difficulty: '<script>' }), null);
  const db = new FakeDb();
  const save = (uid, timeSeconds) => submitBestParcourScore({ db, uid, displayName: 'Player', input: { worldIndex: 2, timeSeconds, difficulty: 'Easy' }, timestamp });
  assert.deepEqual(await save('test-user-a', 20), { accepted: true, improved: true });
  assert.deepEqual(await save('test-user-a', 25), { accepted: true, improved: false });
  assert.deepEqual(await save('test-user-a', 18), { accepted: true, improved: true });
  assert.deepEqual(await save('test-user-b', 30), { accepted: true, improved: true });
  assert.equal(db.docs.get('parcourLeaderboard/test-user-a_w2').timeSeconds, 18);
  assert.equal(db.docs.get('parcourLeaderboard/test-user-b_w2').timeSeconds, 30);
  assert.equal(db.docs.get('users/test-user-a/parcourScores/world2').timeSeconds, 18);
});

test('names are sanitized and daily limit configuration is bounded', () => {
  assert.equal(normalizeDisplayName('  <b>Alice</b>\n'), 'bAlice/b');
  assert.equal(normalizeDisplayName(''), 'Player');
  assert.equal(dailyLimit('25'), 25);
  assert.equal(dailyLimit('0'), 100);
  assert.equal(dailyLimit('99999'), 100);
});
