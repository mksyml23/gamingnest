"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { createSpendTheMoneyHandlers, eventDocumentId } = require("./spendthemoney-core");

// Fail closed before creating an Admin SDK client unless the local emulator is active.
const PROJECT_ID = "demo-gamingnest-spendthemoney";
const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST || "";
const emulatorHostIsLocal = emulatorHost.startsWith("localhost:") ||
  emulatorHost.startsWith("127.0.0.1:") || emulatorHost.startsWith("[::1]:");
const emulatorPort = emulatorHost.slice(emulatorHost.lastIndexOf(":") + 1);
if (!emulatorHostIsLocal || !/^[0-9]+$/.test(emulatorPort)) {
  throw new Error("Refusing to run without a localhost Firestore Emulator.");
}
const runtimeProjectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (runtimeProjectId !== PROJECT_ID) {
  throw new Error("Refusing project " + (runtimeProjectId || "(unset)") + "; expected " + PROJECT_ID + ".");
}

const app = initializeApp({ projectId: PROJECT_ID }, "spendthemoney-firestore-emulator-test");
const db = getFirestore(app);
class HttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const handlers = createSpendTheMoneyHandlers({
  db,
  HttpsError,
  serverTimestamp: () => FieldValue.serverTimestamp(),
  now: () => Date.now(),
  randomInt: () => 0,
  createId: () => crypto.randomUUID()
});
const STARTING_BALANCE = 10_000_000_000;
const newUid = () => "emulator-" + crypto.randomUUID().replaceAll("-", "");
const newOperationId = () => "buy-" + crypto.randomUUID();
async function readData(path) {
  const snapshot = await db.doc(path).get();
  return snapshot.exists ? snapshot.data() : null;
}

// This exercises the real Firestore transaction API against a disposable demo project.
test("Firestore Emulator persists quest progress and awards exactly once after a retry", async () => {
  const uid = newUid();
  const quest = await handlers.startQuest({
    uid,
    expectedBalance: STARTING_BALANCE,
    expectedInventory: {}
  });
  assert.deepEqual(quest.targetItems, { banana: 2 });
  assert.equal(quest.balance, STARTING_BALANCE);

  const firstOperationId = newOperationId();
  const first = await handlers.recordAction({
    uid,
    sessionId: quest.sessionId,
    questId: quest.questId,
    operationId: firstOperationId,
    action: "buy",
    productId: "banana"
  });
  assert.equal(first.completed, false);
  assert.equal(first.balance, STARTING_BALANCE - 1);
  assert.deepEqual(first.inventory, { banana: 1 });

  const sessionPath = "users/" + uid + "/spendthemoneySessions/" + quest.sessionId;
  const savedAfterFirst = await readData(sessionPath);
  assert.equal(savedAfterFirst.quest.progressItems.banana, 1);
  const resumed = await handlers.startQuest({
    uid,
    expectedBalance: first.balance,
    expectedInventory: first.inventory
  });
  assert.equal(resumed.sessionId, quest.sessionId);
  assert.equal(resumed.questId, quest.questId);
  assert.equal(resumed.progressItems.banana, 1);

  const finalOperationId = newOperationId();
  const completed = await handlers.recordAction({
    uid,
    sessionId: quest.sessionId,
    questId: quest.questId,
    operationId: finalOperationId,
    action: "buy",
    productId: "banana"
  });
  assert.equal(completed.completed, true);
  assert.equal(completed.pointsAwarded, true);
  assert.equal(completed.points, 3);
  assert.equal(completed.balance, STARTING_BALANCE + 1);

  const replay = await handlers.recordAction({
    uid,
    sessionId: quest.sessionId,
    questId: quest.questId,
    operationId: finalOperationId,
    action: "buy",
    productId: "banana"
  });
  assert.equal(replay.duplicate, true);
  assert.equal(replay.balance, completed.balance);
  assert.equal(replay.points, 3);

  const saved = await readData(sessionPath);
  assert.equal(saved.quest.status, "completed");
  assert.equal(saved.balance, STARTING_BALANCE + 1);
  assert.deepEqual(saved.inventory, { banana: 2 });
  assert.equal((await readData("users/" + uid + "/gamePoints/summary")).totalPoints, 3);
  assert.equal((await readData("pointsLeaderboard/" + uid)).totalPoints, 3);
  const eventCode = "quest:" + quest.questId;
  const eventId = eventDocumentId("spendthemoney", eventCode);
  assert.equal((await readData("users/" + uid + "/gamePoints/" + eventId)).points, 3);
});

test("Firestore Emulator rejects a mismatched save without changing server state", async () => {
  const uid = newUid();
  const quest = await handlers.startQuest({
    uid,
    expectedBalance: STARTING_BALANCE,
    expectedInventory: {}
  });
  const sessionPath = "users/" + uid + "/spendthemoneySessions/" + quest.sessionId;
  const before = await readData(sessionPath);

  await assert.rejects(
    handlers.startQuest({
      uid,
      expectedBalance: STARTING_BALANCE + 1,
      expectedInventory: {}
    }),
    error => error.code === "failed-precondition"
  );

  const after = await readData(sessionPath);
  assert.equal(after.balance, before.balance);
  assert.equal(after.quest.id, before.quest.id);
  assert.deepEqual(after.quest.progressItems, before.quest.progressItems);
  assert.equal(await readData("users/" + uid + "/gamePoints/summary"), null);
});

test.after(async () => {
  await db.terminate();
  await deleteApp(app);
});
