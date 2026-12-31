'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSpendTheMoneyHandlers, eventDocumentId } = require('./spendthemoney-core');

class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
class FakeFirestore {
  constructor() { this.docs = new Map(); this.tail = Promise.resolve(); }
  doc(path) { return { path }; }
  read(path) { const value = this.docs.get(path); return value === undefined ? null : structuredClone(value); }
  async runTransaction(callback) {
    let unlock;
    const prior = this.tail;
    this.tail = new Promise(resolve => { unlock = resolve; });
    await prior;
    try {
      const writes = [];
      const tx = {
        get: async ref => { const value = this.docs.get(ref.path); return { exists: value !== undefined, data: () => value === undefined ? undefined : structuredClone(value) }; },
        create: (ref, value) => writes.push({ kind: 'create', ref, value: structuredClone(value) }),
        set: (ref, value) => writes.push({ kind: 'set', ref, value: structuredClone(value) })
      };
      const result = await callback(tx);
      for (const write of writes) if (write.kind === 'create' && this.docs.has(write.ref.path)) throw new Error('duplicate create in fake transaction');
      for (const write of writes) this.docs.set(write.ref.path, write.value);
      return result;
    } finally { unlock(); }
  }
}
function harness({ nowRef = { value: 1000 } } = {}) {
  const db = new FakeFirestore();
  let id = 0;
  const handlers = createSpendTheMoneyHandlers({ db, HttpsError, now: () => nowRef.value, randomInt: () => 0, createId: () => `test-id-${++id}`, serverTimestamp: () => 'server-time' });
  return { db, handlers, nowRef };
}
const start = handlers => handlers.startQuest({ uid: 'alice', expectedBalance: 10000000000, expectedInventory: {}, startingBalance: 10000000000, targetItems: { mars: 999 }, reward: 999999 });
const action = (handlers, quest, values = {}) => handlers.recordAction({ uid: 'alice', sessionId: quest.sessionId, questId: quest.questId, operationId: 'purchase-0001', action: 'buy', productId: 'banana', points: 999999, claimedPrice: 0, ...values });

test('server creates canonical quest targets and ignores client reward claims', async () => {
  const { db, handlers } = harness();
  const quest = await start(handlers);
  assert.deepEqual(quest.targetItems, { banana: 2 });
  assert.equal(quest.reward, 3);
  assert.equal(quest.durationSec, 50);
  assert.equal(db.read(`users/alice/spendthemoneySessions/${quest.sessionId}`).quest.status, 'active');
  assert.equal(db.read('users/alice/gamePoints/summary'), null);
});

test('only server-recorded purchases complete a quest and award three points exactly once under retries', async () => {
  const { db, handlers } = harness();
  const quest = await start(handlers);
  const first = await action(handlers, quest);
  assert.equal(first.completed, false);
  assert.equal(first.pointsAwarded, false);
  const retry = await action(handlers, quest);
  assert.equal(retry.duplicate, true);
  assert.equal(db.read(`users/alice/spendthemoneySessions/${quest.sessionId}`).balance, 9999999999);
  const second = await action(handlers, quest, { operationId: 'purchase-0002' });
  assert.equal(second.completed, true);
  assert.equal(second.balance, 10000000001);
  assert.equal(db.read(`users/alice/spendthemoneySessions/${quest.sessionId}`).balance, 10000000001);
  assert.equal(second.pointsAwarded, true);
  assert.equal(second.points, 3);
  assert.equal(db.read('users/alice/gamePoints/summary').totalPoints, 3);
  assert.equal(db.read('pointsLeaderboard/alice').totalPoints, 3);
  assert.equal(db.read(`users/alice/gamePoints/${eventDocumentId('spendthemoney', `quest:${quest.questId}`)}`).points, 3);
  assert.equal(db.read('users/alice/gamePointsControl/19700101').awardCount, 1);
  const replay = await action(handlers, quest, { operationId: 'purchase-0002' });
  assert.equal(replay.duplicate, true);
  assert.equal(db.read('users/alice/gamePoints/summary').totalPoints, 3);
});

test('selling a server-recorded target item reverses progress before completion', async () => {
  const { db, handlers } = harness();
  const quest = await start(handlers);
  await action(handlers, quest, { operationId: 'purchase-0001' });
  const sold = await action(handlers, quest, { operationId: 'sell-000001', action: 'sell' });
  assert.equal(sold.progressItems.banana, 0);
  assert.equal(sold.pointsAwarded, false);
  await action(handlers, quest, { operationId: 'purchase-0002' });
  const final = await action(handlers, quest, { operationId: 'purchase-0003' });
  assert.equal(final.completed, true);
  assert.equal(db.read('users/alice/gamePoints/summary').totalPoints, 3);
});

test('forged completion, invalid products, expired quests, and another account fail closed', async () => {
  const { db, handlers, nowRef } = harness();
  const quest = await start(handlers);
  await assert.rejects(action(handlers, quest, { action: 'complete' }), e => e.code === 'invalid-argument');
  await assert.rejects(action(handlers, quest, { operationId: 'bad-product-1', productId: 'made_up' }), e => e.code === 'invalid-argument');
  await assert.rejects(handlers.recordAction({ uid: 'bob', sessionId: quest.sessionId, questId: quest.questId, operationId: 'bob-buy-0001', action: 'buy', productId: 'banana' }), e => e.code === 'failed-precondition');
  nowRef.value = quest.expiresAtMs + 1;
  await assert.rejects(action(handlers, quest, { operationId: 'late-buy-0001' }), e => e.code === 'deadline-exceeded');
  assert.equal(db.read('users/alice/gamePoints/summary'), null);
  assert.equal(db.read('users/bob/gamePoints/summary'), null);
});

test('concurrent replay of the same operation changes balance only once', async () => {
  const { db, handlers } = harness();
  const quest = await start(handlers);
  const results = await Promise.all(Array.from({ length: 12 }, () => action(handlers, quest)));
  assert.equal(results.filter(r => !r.duplicate).length, 1);
  assert.equal(db.read(`users/alice/spendthemoneySessions/${quest.sessionId}`).balance, 9999999999);
  assert.equal(db.read('users/alice/gamePoints/summary'), null);
});

test('quest starting balance is server-owned and cannot be chosen by the client', async () => {
  for (const claimedBalance of [undefined, 0, 1, -1, 999999999999999, 'invalid']) {
    const { db, handlers } = harness();
    const quest = await handlers.startQuest({ uid: 'alice', expectedBalance: 10000000000, expectedInventory: {}, startingBalance: claimedBalance });
    const sessionPath = 'users/alice/spendthemoneySessions/' + quest.sessionId;
    assert.equal(db.read(sessionPath).balance, 10000000000);
    assert.deepEqual(quest.targetItems, { banana: 2 });
    const result = await action(handlers, quest);
    assert.equal(result.balance, 9999999999);
    assert.equal(result.pointsAwarded, false);
    assert.equal(db.read(sessionPath).balance, 9999999999);
  }
});

test('server keeps one session and starts the next quest from server-owned state', async () => {
  const { db, handlers } = harness();
  const first = await start(handlers);
  const retry = await start(handlers);
  assert.equal(retry.sessionId, first.sessionId);
  assert.equal(retry.questId, first.questId);
  await action(handlers, first);
  const completed = await action(handlers, first, { operationId: 'purchase-0002' });
  assert.equal(completed.completed, true);
  const sessionPath = 'users/alice/spendthemoneySessions/' + first.sessionId;
  const completedSession = db.read(sessionPath);
  const next = await handlers.startQuest({ uid: 'alice', expectedBalance: completedSession.balance, expectedInventory: completedSession.inventory });
  assert.equal(next.sessionId, first.sessionId);
  assert.notEqual(next.questId, first.questId);
  assert.equal(next.balance, completedSession.balance);
  assert.deepEqual(next.inventory, completedSession.inventory);
  assert.equal(db.read(sessionPath).quest.status, 'active');
  assert.equal([...db.docs.keys()].filter(path => path.startsWith('users/alice/spendthemoneySessions/')).length, 1);
});

test('server rejects a mismatched local save without advancing the quest', async () => {
  const { db, handlers } = harness();
  const quest = await start(handlers);
  await assert.rejects(handlers.startQuest({ uid: 'alice', expectedBalance: 9999999999, expectedInventory: {} }), e => e.code === 'failed-precondition');
  const session = db.read('users/alice/spendthemoneySessions/' + quest.sessionId);
  assert.equal(session.quest.id, quest.questId);
  assert.equal(session.balance, 10000000000);
});

test('extra target purchases remain counted when one is sold', async () => {
  const {db, handlers} = harness();
  const quest = await start(handlers);
  const ref = 'users/alice/spendthemoneySessions/' + quest.sessionId;
  const session = db.read(ref);
  session.quest.targetItems = {banana: 1, water: 1};
  session.quest.progressItems = {banana: 0, water: 0};
  db.docs.set(ref, session);
  await action(handlers, quest, {operationId: 'extra-buy-0001'});
  await action(handlers, quest, {operationId: 'extra-buy-0002'});
  const result = await action(handlers, quest, {operationId: 'extra-sell-001', action: 'sell'});
  assert.equal(result.progressItems.banana, 1);
  assert.equal(result.completed, false);
  const final = await action(handlers, quest, {operationId: 'extra-water-01', productId: 'water'});
  assert.equal(final.completed, true);
});
