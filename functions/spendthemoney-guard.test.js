'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

test('public callables fail closed without invoking gameplay handlers', async () => {
  let handlerCalls = 0;
  const exports = {};
  const fakeRequire = name => {
    if (name === 'node:crypto') return { randomInt() {}, randomUUID() {} };
    if (name === 'firebase-functions/v2/https') return { onCall: (_options, fn) => fn, HttpsError };
    if (name === 'firebase-admin/app') return { initializeApp() {}, getApps: () => [{}] };
    if (name === 'firebase-admin/firestore') return { getFirestore: () => ({}), FieldValue: { serverTimestamp() {} } };
    if (name === './spendthemoney-core') return { createSpendTheMoneyHandlers: () => ({
      startQuest: () => { handlerCalls++; },
      recordAction: () => { handlerCalls++; }
    }) };
    throw new Error('Unexpected dependency: ' + name);
  };
  const source = fs.readFileSync(path.join(__dirname, 'index.js'), 'utf8');
  vm.runInNewContext(source, { exports, require: fakeRequire, process: { env: {} }, console });
  for (const request of [{}, { auth: { uid: 'synthetic-player', token: {} }, data: { startingBalance: 1e15 } }]) {
    await assert.rejects(exports.startSpendTheMoneyQuest(request), { code: 'failed-precondition' });
    await assert.rejects(exports.recordSpendTheMoneyAction(request), { code: 'failed-precondition' });
  }
  assert.equal(handlerCalls, 0);
});

test('quest button uses bridge and falls back without points', async () => {
  const currentQuest = { active: false };
  const DOM = { qBtn: {}, qDesc: { textContent: '' } };
  let localStarts = 0;
  let serverStarts = 0;
  const originalStart = () => { localStarts++; currentQuest.active = true; };
  DOM.qBtn.onclick = originalStart;
  const window = {
    startRandomQuest: originalStart,
    buyProduct() {}, sellProduct() {}, addEventListener() {},
    SpendTheMoneyPointsApi: {
      waitForAuth: async () => ({ uid: 'synthetic-player' }),
      startQuest: async () => { serverStarts++; throw new Error('disabled'); }
    }
  };
  const bridge = fs.readFileSync(path.join(__dirname, '../soepgames/games/spendthemoney-points-bridge.js'), 'utf8');
  vm.runInNewContext(bridge, { window, DOM, currentQuest, balance: 10000000000, console: { warn() {} }, Promise });
  assert.equal(DOM.qBtn.onclick, window.startRandomQuest);
  assert.notEqual(DOM.qBtn.onclick, originalStart);
  await DOM.qBtn.onclick();
  assert.equal(serverStarts, 1);
  assert.equal(localStarts, 1);
  assert.match(DOM.qDesc.textContent, /earns no GamingNest points/);
});
