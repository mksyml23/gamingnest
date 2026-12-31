"use strict";
// Synthetic E2E: real bridge + server core, in-memory transactions only.
// No Firebase connection and no live points are used.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { createSpendTheMoneyHandlers, eventDocumentId } = require("./spendthemoney-core");
const START = 10000000000;
const bridge = fs.readFileSync(path.join(__dirname, "..", "soepgames", "games", "spendthemoney-points-bridge.js"), "utf8");
const copy = value => value === undefined ? undefined : structuredClone(value);
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
class MemoryDb {
  constructor() { this.docs = new Map(); }
  doc(path) { return path; }
  read(path) { return copy(this.docs.get(path)); }
  async runTransaction(callback) {
    const staged = new Map();
    const tx = {
      get: async path => { const value = staged.has(path) ? staged.get(path) : this.docs.get(path); return { exists: value !== undefined, data: () => copy(value) }; },
      set: (path, value) => staged.set(path, copy(value)),
      create: (path, value) => { if (staged.has(path) || this.docs.has(path)) throw new Error("duplicate document"); staged.set(path, copy(value)); }
    };
    const result = await callback(tx);
    for (const [path, value] of staged) this.docs.set(path, value);
    return result;
  }
}
function backend() {
  const db = new MemoryDb(); let id = 0;
  const handlers = createSpendTheMoneyHandlers({ db, HttpsError, serverTimestamp: () => "synthetic", now: () => Date.now(), randomInt: () => 0, createId: () => "synthetic-id-" + String(++id).padStart(6, "0") });
  return { db, handlers };
}
function game({ handlers, uid, save, counter }) {
  const state = { balance: save.balance }; const historyData = {};
  for (const [id, qty] of Object.entries(save.inventory || {})) if (qty) historyData[id] = { name: id, price: 1, qty };
  const quest = { active: false, targetItems: {}, progressItems: {}, reward: 0 };
  const DOM = { qBtn: { style: {}, onclick: null }, qDesc: { textContent: "" }, qTimer: { style: {} }, qGiver: { textContent: "" }, qList: { innerHTML: "" } };
  const adapter = { attempts: [], pending: [], dropNextAck: false };
  const api = {
    waitForAuth: async () => ({ uid }),
    startQuest: snapshot => handlers.startQuest({ ...snapshot, uid }),
    recordAction: payload => {
      adapter.attempts.push(copy(payload));
      const request = (async () => {
        const result = await handlers.recordAction({ ...payload, uid, displayName: "Synthetic Player" });
        if (adapter.dropNextAck) { adapter.dropNextAck = false; throw new Error("synthetic lost response"); }
        return result;
      })();
      adapter.pending.push(request); return request;
    }
  };
  function progress(id) {
    if (!quest.active || quest.targetItems[id] === undefined) return;
    quest.progressItems[id] = (quest.progressItems[id] || 0) + 1;
    if (Object.entries(quest.targetItems).every(([key, qty]) => (quest.progressItems[key] || 0) >= qty)) { quest.active = false; state.balance += quest.reward; }
  }
  const window = {
    SpendTheMoneyPointsApi: api, addEventListener() {},
    crypto: { randomUUID: () => "operation-" + String(++counter.value).padStart(6, "0") },
    startRandomQuest() { quest.active = true; return true; },
    buyProduct(product) {
      if (!product || state.balance < product.price) return;
      state.balance -= product.price;
      const item = historyData[product.id] || (historyData[product.id] = { name: product.id, price: product.price, qty: 0 });
      item.qty++; progress(product.id);
    },
    sellProduct(product) { const item = product && historyData[product.id]; if (!item || item.qty < 1) return; state.balance += product.price; if (--item.qty === 0) delete historyData[product.id]; }
  };
  const context = { window, currentQuest: quest, DOM, historyData, renderQuestList() {}, questTick() {}, setInterval: () => 1, clearInterval() {}, console: { warn() {} } };
  Object.defineProperty(context, "balance", { get: () => state.balance, set: value => { state.balance = value; } });
  vm.runInNewContext(bridge, context, { filename: "spendthemoney-points-bridge.js" });
  return { window, quest, DOM, adapter, snapshot: () => ({ balance: state.balance, inventory: Object.fromEntries(Object.entries(historyData).map(([id, item]) => [id, item.qty])) }) };
}
async function waitForAttempts(adapter, total) {
  for (let i = 0; adapter.attempts.length < total && i < 100; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(adapter.attempts.length, total);
  await Promise.allSettled(adapter.pending); await new Promise(resolve => setImmediate(resolve));
}

test("bridge resumes quest and an ack-loss retry awards once", async () => {
  const b = backend(); const uid = "synthetic-user"; const counter = { value: 0 };
  const first = game({ handlers: b.handlers, uid, save: { balance: START, inventory: {} }, counter });
  await first.window.startRandomQuest(); assert.equal(first.quest.targetItems.banana, 2);
  first.window.buyProduct({ id: "banana", price: 1 }); await waitForAttempts(first.adapter, 1);
  const path = "users/" + uid + "/spendthemoneySessions/" + first.quest.serverSessionId;
  assert.equal(b.db.read(path).quest.progressItems.banana, 1);
  assert.equal(b.db.read("users/" + uid + "/gamePoints/summary"), undefined);
  const resumed = game({ handlers: b.handlers, uid, save: first.snapshot(), counter });
  const local = resumed.snapshot(); await resumed.window.startRandomQuest();
  assert.equal(resumed.quest.serverSessionId, first.quest.serverSessionId);
  assert.equal(resumed.quest.serverQuestId, first.quest.serverQuestId);
  assert.equal(resumed.quest.progressItems.banana, 1); assert.deepEqual(resumed.snapshot(), local);
  resumed.adapter.dropNextAck = true; resumed.window.buyProduct({ id: "banana", price: 1 }); await waitForAttempts(resumed.adapter, 2);
  assert.equal(resumed.adapter.attempts[0].operationId, resumed.adapter.attempts[1].operationId);
  const done = b.db.read(path); assert.equal(done.quest.status, "completed"); assert.equal(done.balance, START + 1);
  assert.equal(b.db.read("users/" + uid + "/gamePoints/summary").totalPoints, 3);
  assert.equal(b.db.read("pointsLeaderboard/" + uid).totalPoints, 3);
  assert.ok(b.db.read("users/" + uid + "/gamePoints/" + eventDocumentId("spendthemoney", "quest:" + done.quest.id)));
  assert.ok(resumed.DOM.qDesc.textContent.includes("+3 GamingNest points"));
});

test("mismatched save remains playable but earns no points", async () => {
  const b = backend(); const uid = "synthetic-mismatch-user"; const counter = { value: 0 };
  const owner = game({ handlers: b.handlers, uid, save: { balance: START, inventory: {} }, counter });
  await owner.window.startRandomQuest();
  const path = "users/" + uid + "/spendthemoneySessions/" + owner.quest.serverSessionId; const before = b.db.read(path);
  const changed = game({ handlers: b.handlers, uid, save: { balance: START + 1, inventory: {} }, counter });
  await changed.window.startRandomQuest();
  assert.equal(changed.quest.active, true); assert.ok(changed.DOM.qDesc.textContent.includes("earns no GamingNest points"));
  assert.equal(changed.quest.serverSessionId, undefined); assert.equal(changed.adapter.attempts.length, 0);
  assert.deepEqual(b.db.read(path), before); assert.equal(b.db.read("users/" + uid + "/gamePoints/summary"), undefined);
});
