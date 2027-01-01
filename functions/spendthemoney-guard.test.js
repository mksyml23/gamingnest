"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function loadEntrypoint(env = {}) {
  const exports = {};
  const calls = [];
  const fakeRequire = name => {
    if (name === "node:crypto") return { randomInt() {}, randomUUID() {} };
    if (name === "firebase-functions/v2/https") return { onCall: (_options, fn) => fn, HttpsError };
    if (name === "firebase-admin/app") return { initializeApp() {}, getApps: () => [{}] };
    if (name === "firebase-admin/firestore") return { getFirestore: () => ({}), FieldValue: { serverTimestamp() {} } };
    if (name === "./spendthemoney-core") return {
      createSpendTheMoneyHandlers: () => ({
        startQuest: input => { calls.push({ kind: "start", input }); return { ok: true, sessionId: "session-12345678" }; },
        recordAction: input => { calls.push({ kind: "action", input }); return { ok: true, pointsAwarded: true, points: 3 }; }
      })
    };
    throw new Error("Unexpected dependency: " + name);
  };
  const source = fs.readFileSync(path.join(__dirname, "index.js"), "utf8");
  vm.runInNewContext(source, { exports, require: fakeRequire, process: { env }, console });
  return { exports, calls };
}

test("unauthenticated calls are rejected before server handlers", async () => {
  const app = loadEntrypoint({ FUNCTIONS_EMULATOR: "true" });
  await assert.rejects(app.exports.startSpendTheMoneyQuest({ data: {} }), { code: "unauthenticated" });
  await assert.rejects(app.exports.recordSpendTheMoneyAction({ data: {} }), { code: "unauthenticated" });
  assert.equal(app.calls.length, 0);
});

test("server verification stays disabled outside emulator or explicit configuration", async () => {
  const app = loadEntrypoint({});
  const request = { auth: { uid: "trusted-user", token: { name: "Trusted Name" } }, data: { expectedBalance: 10000000000, expectedInventory: {} } };
  await assert.rejects(app.exports.startSpendTheMoneyQuest(request), { code: "failed-precondition" });
  assert.equal(app.calls.length, 0);
});

test("emulator callables use the authenticated uid and server-owned handlers", async () => {
  const app = loadEntrypoint({ FUNCTIONS_EMULATOR: "true" });
  const start = await app.exports.startSpendTheMoneyQuest({
    auth: { uid: "trusted-user", token: { name: "Trusted Name" } },
    data: { uid: "attacker", expectedBalance: 10000000000, expectedInventory: {}, displayName: "Fake Name" }
  });
  assert.equal(start.sessionId, "session-12345678");
  assert.equal(app.calls[0].kind, "start");
  assert.equal(app.calls[0].input.uid, "trusted-user");
  assert.equal(app.calls[0].input.expectedBalance, 10000000000);
  assert.equal(JSON.stringify(app.calls[0].input.expectedInventory), "{}");

  const action = await app.exports.recordSpendTheMoneyAction({
    auth: { uid: "trusted-user", token: { name: "Trusted Name" } },
    data: { uid: "attacker", sessionId: "session-12345678", questId: "quest-12345678", operationId: "operation-12345678", action: "buy", productId: "banana", displayName: "Fake Name" }
  });
  assert.equal(action.points, 3);
  assert.equal(app.calls[1].kind, "action");
  assert.equal(app.calls[1].input.uid, "trusted-user");
  assert.equal(app.calls[1].input.displayName, "Trusted Name");
});

test("bridge stays playable and awards no points when verification is unavailable", async () => {
  const currentQuest = { active: false };
  const DOM = { qDesc: { textContent: "" } };
  let localStarts = 0;
  const window = {
    addEventListener() {},
    startRandomQuest() { localStarts++; currentQuest.active = true; return true; },
    buyProduct() {},
    sellProduct() {},
    SpendTheMoneyPointsApi: {
      waitForAuth: async () => ({ uid: "synthetic-player" }),
      startQuest: async () => { throw new Error("synthetic unavailable"); }
    }
  };
  const bridge = fs.readFileSync(path.join(__dirname, "..", "soepgames", "games", "spendthemoney-points-bridge.js"), "utf8");
  vm.runInNewContext(bridge, { window, currentQuest, DOM, balance: 10000000000, historyData: {}, console: { warn() {} }, Promise });
  await window.startRandomQuest();
  assert.equal(localStarts, 1);
  assert.match(DOM.qDesc.textContent, /earns no GamingNest points/);
});