'use strict';

// Deterministic, local-only staging contract test. This is not Firebase Emulator,
// does not initialize Firebase Admin, and must never be wired to a deployed app.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { awardOnce, eventDocumentId } = require('./points-core');
const { createFailClosedClaimHandler } = require('./points-api-guard');
const { createTicTacVerifiedClaimHandler } = require('./tictac-verified-claim');

const LOCAL_SECRET = 'only-for-this-in-memory-staging-test-never-deploy';
const FIXED_NOW = new Date('2026-12-01T12:00:00.000Z');
const HttpsError = class extends Error {
  constructor(code, message) { super(message); this.code = code; }
};

class IsolatedFirestoreMock {
  constructor() { this.docs = new Map(); this.tail = Promise.resolve(); }
  doc(path) { return { path }; }
  read(path) {
    const value = this.docs.get(path);
    return value === undefined ? null : structuredClone(value);
  }
  async runTransaction(callback) {
    let unlock;
    const previous = this.tail;
    this.tail = new Promise(resolve => { unlock = resolve; });
    await previous;
    try {
      const writes = [];
      const tx = {
        get: async ref => {
          const value = this.docs.get(ref.path);
          return { exists: value !== undefined, data: () => value === undefined ? undefined : structuredClone(value) };
        },
        create: (ref, value) => writes.push({ kind: 'create', ref, value: structuredClone(value) }),
        set: (ref, value) => writes.push({ kind: 'set', ref, value: structuredClone(value) })
      };
      const result = await callback(tx);
      for (const write of writes) {
        if (write.kind === 'create' && this.docs.has(write.ref.path)) throw new Error('mock create conflict');
      }
      for (const write of writes) this.docs.set(write.ref.path, write.value);
      return result;
    } finally { unlock(); }
  }
}

// Test-only trusted engine adapter. It intentionally is not exported from the
// backend and is never called with browser-provided winner/score data.
function trustedTestEngineReceipt(uid, event, issuedAtMs = Date.now()) {
  const body = Buffer.from(JSON.stringify({ v: 1, uid, game: 'tictac-chaos', event, issuedAtMs })).toString('base64url');
  const signature = crypto.createHmac('sha256', LOCAL_SECRET).update(body).digest('base64url');
  return `${body}.${signature}`;
}

function makeHarness() {
  const db = new IsolatedFirestoreMock();
  const award = ({ uid, game, event, displayName }) => awardOnce({
    db, uid, game, event, displayName, maxDailyAwards: 50,
    timestamp: () => 'isolated-server-time', now: FIXED_NOW
  });
  const clientClaim = createFailClosedClaimHandler(HttpsError, 'claimGamePoint');
  const verifiedTicTacClaim = createTicTacVerifiedClaimHandler({
    HttpsError, enabled: true, secret: LOCAL_SECRET, award
  });
  return { db, clientClaim, verifiedTicTacClaim };
}

const request = (uid, data, name = `Player-${uid}`) => ({
  auth: { uid, token: { name } }, data
});

test('isolated staging backend blocks arbitrary browser claims and wrong-account replay without writes', async () => {
  const { db, clientClaim, verifiedTicTacClaim } = makeHarness();
  const arbitrary = request('alice', {
    expectedUid: 'alice', game: 'neon-breach', event: 'award:forged', points: 999999,
    uid: 'bob', receipt: 'client-invented'
  });
  await assert.rejects(clientClaim(arbitrary), error => error.code === 'failed-precondition');
  assert.equal(db.docs.size, 0, 'unverified browser event did not reach persistence');

  const receiptForAlice = trustedTestEngineReceipt('alice', 'win:chaos');
  await assert.rejects(
    verifiedTicTacClaim(request('bob', { expectedUid: 'bob', receipt: receiptForAlice })),
    error => error.code === 'invalid-argument'
  );
  await assert.rejects(
    verifiedTicTacClaim(request('alice', { expectedUid: 'bob', receipt: receiptForAlice })),
    error => error.code === 'failed-precondition'
  );
  assert.equal(db.docs.size, 0, 'wrong account and stale account context wrote nowhere');
});

test('trusted server receipt flows through authenticated handler and atomic ledger exactly once under replay', async () => {
  const { db, verifiedTicTacClaim } = makeHarness();
  const receipt = trustedTestEngineReceipt('alice', 'win:strategic');
  const claim = () => verifiedTicTacClaim(request('alice', {
    expectedUid: 'alice', receipt, uid: 'bob', game: 'neon-breach', event: 'award:forged', points: 999
  }, 'Alice'));

  const responses = await Promise.all(Array.from({ length: 20 }, claim));
  assert.equal(responses.filter(result => result.awarded).length, 1);
  assert.equal(responses.filter(result => !result.awarded).length, 19);
  assert.equal(db.read('users/alice/gamePoints/summary').totalPoints, 5);
  assert.equal(db.read('pointsLeaderboard/alice').totalPoints, 5);
  assert.equal(db.read('users/bob/gamePoints/summary'), null, 'payload UID cannot redirect the authenticated write');
  assert.equal(db.read(`users/alice/gamePoints/${eventDocumentId('tictac-chaos', 'win:strategic')}`).points, 5);
  assert.equal(db.read('users/alice/gamePointsControl/20261201').awardCount, 1);
});

test('receipt is bound to one identity and tampered, expired, or unsupported reward claims fail closed', async () => {
  const { db, verifiedTicTacClaim } = makeHarness();
  const valid = trustedTestEngineReceipt('alice', 'win:easy');
  const [body, signature] = valid.split('.');
  const alteredPayload = Buffer.from(JSON.stringify({ v: 1, uid: 'alice', game: 'tictac-chaos', event: 'win:chaos', issuedAtMs: Date.now() })).toString('base64url');
  const malformed = `${alteredPayload}.${signature}`;
  const expired = trustedTestEngineReceipt('alice', 'win:easy', Date.now() - 10 * 60 * 1000);
  const unsupported = trustedTestEngineReceipt('alice', 'win:admin');
  for (const receipt of [malformed, expired, unsupported]) {
    await assert.rejects(
      verifiedTicTacClaim(request('alice', { expectedUid: 'alice', receipt })),
      error => error.code === 'invalid-argument'
    );
  }
  // A correctly shaped receipt for Alice cannot authenticate as Bob.
  await assert.rejects(
    verifiedTicTacClaim(request('bob', { expectedUid: 'bob', receipt: valid })),
    error => error.code === 'invalid-argument'
  );
  assert.equal(db.docs.size, 0);
});
