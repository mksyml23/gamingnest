import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createAccountLikeController } from '../soepgames/games/account-like-controller.mjs';
import { createFirstOpenClient } from '../soepgames/games/game-first-open-client.js';

const require = createRequire(import.meta.url);
const { awardOnce, setCanonicalGameLike, eventDocumentId } = require('../functions/points-core.js');
const { createGameFirstOpenHandler } = require('../functions/game-first-open.js');
const { createLikeRewardHandler } = require('../functions/like-reward-guard.js');
const FIXED_NOW = new Date('2026-12-01T11:00:00.000Z');
const LOCAL_ONLY_SECRET = 'local-isolated-e2e-secret-never-used-outside-this-test';

// Deliberately a tiny in-memory Firebase-like contract fake, not the Firebase
// Emulator and never connected to production. Transactions serialize and stage
// writes atomically; read() represents the post-commit account summary read.
class FakeFirestore {
  constructor() { this.docs = new Map(); this.tail = Promise.resolve(); }
  doc(path) { return { path }; }
  read(path) {
    const value = this.docs.get(path);
    return value === undefined ? null : structuredClone(value);
  }
  async runTransaction(callback) {
    let unlock;
    const prior = this.tail;
    this.tail = new Promise(resolve => { unlock = resolve; });
    await prior;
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
        if (write.kind === 'create' && this.docs.has(write.ref.path)) throw new Error('document already exists');
      }
      for (const write of writes) this.docs.set(write.ref.path, write.value);
      return result;
    } finally { unlock(); }
  }
}

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const serverTime = () => 'fake-server-timestamp';
function makeHarness() {
  const db = new FakeFirestore();
  const firstOpenHandler = createGameFirstOpenHandler({
    HttpsError, enabled: true, secret: LOCAL_ONLY_SECRET, now: () => FIXED_NOW,
    award: args => awardOnce({ db, ...args, maxDailyAwards: 100, timestamp: serverTime, now: FIXED_NOW })
  });
  const likeHandler = createLikeRewardHandler({
    HttpsError, enabled: true,
    setLike: args => setCanonicalGameLike({ db, ...args, maxDailyAwards: 100, timestamp: serverTime, now: FIXED_NOW })
  });
  const firstOpenRequest = (uid, data) => firstOpenHandler({
    auth: { uid, token: { name: `Name-${uid}` } }, app: { appId: 'isolated-local-test' }, data
  });
  const likeRequest = (uid, data) => likeHandler({
    auth: { uid, token: { name: `Name-${uid}` } }, app: { appId: 'isolated-local-test' }, data
  });
  return { db, firstOpenHandler, likeHandler, firstOpenRequest, likeRequest };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
async function waitFor(predicate, message) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await tick();
  }
  assert.fail(message);
}

test('isolated client-to-handler-to-transaction-to-read flow is idempotent and account-scoped', async () => {
  const { db, firstOpenRequest, likeRequest } = makeHarness();
  let clientUser = { uid: 'account-a' };
  let authUid = clientUser.uid;
  let firstOpenCalls = 0;
  const firstOpenClient = createFirstOpenClient({
    getUser: () => clientUser,
    getAuthUid: () => authUid,
    isActive: () => true,
    wait: async () => {},
    claimCall: async data => {
      firstOpenCalls++;
      const response = await firstOpenRequest(authUid, data);
      // Simulate a successful commit whose callable response is lost in transit.
      if (firstOpenCalls === 1) {
        const error = new Error('simulated response loss after commit');
        error.code = 'unavailable';
        throw error;
      }
      return { data: response };
    }
  });

  const firstOpenResult = await firstOpenClient.claim('justclick', 'account-a');
  assert.equal(firstOpenCalls, 2, 'client retried the transient lost reply');
  assert.equal(firstOpenResult.accepted, true, 'handler response matches the client adapter contract');
  assert.equal(firstOpenResult.awarded, false, 'idempotent retry reports no second award');
  assert.equal(firstOpenResult.totalPoints, 3);
  assert.equal(db.read('users/account-a/gamePoints/summary')?.totalPoints, 3);

  // Concurrent clients all hit the same authenticated callable. The backend
  // transaction, not only a browser debounce, must enforce one reward.
  const likeOutcomes = [];
  const controllers = Array.from({ length: 12 }, () => createAccountLikeController({
    getUser: () => clientUser,
    callSet: data => likeRequest(authUid, data),
    onResult: result => likeOutcomes.push(result)
  }));
  for (const controller of controllers) {
    controller.authChanged(clientUser);
    controller.request({ game: 'tag', liked: true });
  }
  await waitFor(() => likeOutcomes.length === 12, 'concurrent like calls did not settle');
  assert.equal(likeOutcomes.filter(result => result.status === 'awarded').length, 1);
  assert.equal(likeOutcomes.filter(result => result.status === 'already-awarded').length, 11, 'repeated idempotent likes report the existing lifetime award');
  assert.equal(db.read('users/account-a/canonicalGameLikes/tag')?.liked, true);
  assert.equal(db.read('users/account-a/gamePoints/summary')?.totalPoints, 8);

  // A request captured under A but processed after the auth token changed to B
  // fails the expectedUid stale-account guard, leaving both accounts untouched.
  let releaseStaleRequest;
  let enteredStaleRequest;
  const staleRequestStarted = new Promise(resolve => { enteredStaleRequest = resolve; });
  const staleRequestGate = new Promise(resolve => { releaseStaleRequest = resolve; });
  const switchOutcomes = [];
  const switchController = createAccountLikeController({
    getUser: () => clientUser,
    callSet: async data => {
      enteredStaleRequest();
      await staleRequestGate;
      return likeRequest(authUid, data);
    },
    onResult: result => switchOutcomes.push(result)
  });
  switchController.authChanged(clientUser);
  switchController.request({ game: 'aces', liked: true });
  await staleRequestStarted;
  clientUser = { uid: 'account-b' };
  authUid = clientUser.uid;
  switchController.authChanged(clientUser);
  releaseStaleRequest();
  await tick();
  assert.equal(db.read('users/account-b/gamePoints/summary'), null, 'stale A action did not credit B');
  assert.equal(db.read('users/account-a/canonicalGameLikes/aces'), null, 'mismatched stale action wrote nowhere');
  assert.equal(switchOutcomes.length, 0, 'late response is ignored after account switch');

  // B can earn their own independent like reward; A retains only A's points.
  switchController.request({ game: 'aces', liked: true });
  await waitFor(() => switchOutcomes.length === 1, 'new-account like did not settle');
  assert.equal(switchOutcomes[0].status, 'awarded');
  assert.equal(db.read('users/account-a/gamePoints/summary')?.totalPoints, 8);
  assert.equal(db.read('users/account-b/gamePoints/summary')?.totalPoints, 5);

  // Verify durable ledger and leaderboard reads reflect the same account totals.
  assert.equal(db.read(`users/account-a/gamePoints/${eventDocumentId('justclick', 'start')}`)?.points, 3);
  assert.equal(db.read(`users/account-a/gamePoints/${eventDocumentId('tag', 'like')}`)?.points, 5);
  assert.equal(db.read(`users/account-b/gamePoints/${eventDocumentId('aces', 'like')}`)?.points, 5);
  assert.equal(db.read('pointsLeaderboard/account-a')?.totalPoints, 8);
  assert.equal(db.read('pointsLeaderboard/account-b')?.totalPoints, 5);
  assert.equal(db.read('users/account-a/gamePointsControl/20261201')?.awardCount, 2);
  assert.equal(db.read('users/account-b/gamePointsControl/20261201')?.awardCount, 1);
});

test('ambiguous lost like response retries through the actual callable without duplicate award', async () => {
  const { db, likeRequest } = makeHarness();
  const user = { uid: 'retry-account' };
  const results = [];
  let calls = 0;
  const controller = createAccountLikeController({
    getUser: () => user,
    maxRetries: 1,
    sleep: async () => {},
    callSet: async data => {
      calls++;
      const committed = await likeRequest(user.uid, data);
      if (calls === 1) {
        const lostReply = new Error('simulated network loss after Firestore commit');
        lostReply.code = 'functions/unavailable';
        throw lostReply;
      }
      return { data: committed };
    },
    onResult: result => results.push(result)
  });
  controller.authChanged(user);
  controller.request({ game: 'pixelstack', liked: true });
  await waitFor(() => results.length === 1, 'retried like did not settle');
  assert.equal(calls, 2);
  assert.equal(results[0].status, 'already-awarded');
  assert.equal(db.read('users/retry-account/canonicalGameLikes/pixelstack')?.liked, true);
  assert.equal(db.read('users/retry-account/gamePoints/summary')?.totalPoints, 5);
  assert.equal(db.read(`users/retry-account/gamePoints/${eventDocumentId('pixelstack', 'like')}`)?.points, 5);
  assert.equal(db.read('users/retry-account/gamePointsControl/20261201')?.awardCount, 1);
});
