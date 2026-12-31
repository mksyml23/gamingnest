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
