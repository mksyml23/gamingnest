"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
const { eventDocumentId } = require("./spendthemoney-core");

// These tests refuse real Firebase hosts and use only the disposable demo project.
const PROJECT_ID = "demo-gamingnest-spendthemoney";
const FUNCTIONS_HOST = "127.0.0.1:5001";
const FUNCTIONS_BASE_URL = "http://" + FUNCTIONS_HOST + "/" + PROJECT_ID + "/europe-west1/";
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "";
const firestoreEmulatorHost = process.env.FIRESTORE_EMULATOR_HOST || "";
const isLocalHost = value => value.startsWith("localhost:") || value.startsWith("127.0.0.1:") || value.startsWith("[::1]:");
if (!isLocalHost(authEmulatorHost) || !isLocalHost(firestoreEmulatorHost)) {
  throw new Error("Refusing to run without localhost Auth and Firestore Emulators.");
}
const runtimeProjectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (runtimeProjectId !== PROJECT_ID) {
  throw new Error("Refusing project " + (runtimeProjectId || "(unset)") + "; expected " + PROJECT_ID + ".");
}

const app = initializeApp({ projectId: PROJECT_ID }, "spendthemoney-functions-emulator-test");
const auth = getAuth(app);
const db = getFirestore(app);
const createdUids = new Set();
const STARTING_BALANCE = 10000000000;

async function createSyntheticUser() {
  const email = "functions-emulator-" + crypto.randomUUID() + "@example.test";
  const response = await fetch(
    "http://" + authEmulatorHost + "/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password: "emulator-only-" + crypto.randomUUID(), returnSecureToken: true })
    }
  );
  const payload = await response.json();
  assert.equal(response.ok, true, "Auth Emulator signup failed: " + JSON.stringify(payload));
  assert.equal(typeof payload.localId, "string");
  assert.equal(typeof payload.idToken, "string");
  createdUids.add(payload.localId);
  return payload.idToken;
}

async function callCallable(functionName, idToken, data) {
  const headers = { "content-type": "application/json" };
  if (idToken) headers.authorization = "Bearer " + idToken;
  const response = await fetch(FUNCTIONS_BASE_URL + functionName, {
    method: "POST",
    headers,
    body: JSON.stringify({ data })
  });
  return { response, payload: await response.json() };
}

function assertCallableError(result, status) {
  assert.ok(result.payload && result.payload.error, "Expected a controlled callable error: " + JSON.stringify(result.payload));
  assert.equal(result.payload.error.status, status, JSON.stringify(result.payload.error));
}

test("Functions Emulator verifies the quest server-side and awards exactly once", async () => {
  const unauthenticated = await callCallable("startSpendTheMoneyQuest", null, {
    expectedBalance: STARTING_BALANCE,
    expectedInventory: {}
  });
  assertCallableError(unauthenticated, "UNAUTHENTICATED");

  const ownerToken = await createSyntheticUser();
  const forgedStart = await callCallable("startSpendTheMoneyQuest", ownerToken, {
    expectedBalance: STARTING_BALANCE + 1,
    expectedInventory: {}
  });
  assertCallableError(forgedStart, "FAILED_PRECONDITION");

  const start = await callCallable("startSpendTheMoneyQuest", ownerToken, {
    expectedBalance: STARTING_BALANCE,
    expectedInventory: {}
  });
  assert.equal(start.response.ok, true, JSON.stringify(start.payload));
  const quest = start.payload.result;
  assert.equal(quest.balance, STARTING_BALANCE);
  assert.deepEqual(quest.inventory, {});
  assert.ok(quest.sessionId && quest.questId);
  const targetEntries = Object.entries(quest.targetItems || {});
  assert.ok(targetEntries.length > 0, "Server must create a non-empty quest target.");

  const invalidAction = await callCallable("recordSpendTheMoneyAction", ownerToken, {
    sessionId: quest.sessionId,
    questId: quest.questId,
    operationId: crypto.randomUUID(),
    action: "grant",
    productId: targetEntries[0][0]
  });
  assertCallableError(invalidAction, "INVALID_ARGUMENT");

  const strangerToken = await createSyntheticUser();
  const crossAccountAction = await callCallable("recordSpendTheMoneyAction", strangerToken, {
    sessionId: quest.sessionId,
    questId: quest.questId,
    operationId: crypto.randomUUID(),
    action: "buy",
    productId: targetEntries[0][0]
  });
  assertCallableError(crossAccountAction, "FAILED_PRECONDITION");

  let finalOperation = null;
  let completed = null;
  for (const [productId, quantity] of targetEntries) {
    for (let i = 0; i < quantity; i++) {
      finalOperation = {
        sessionId: quest.sessionId,
        questId: quest.questId,
        operationId: crypto.randomUUID(),
        action: "buy",
        productId
      };
      const action = await callCallable("recordSpendTheMoneyAction", ownerToken, finalOperation);
      assert.equal(action.response.ok, true, JSON.stringify(action.payload));
      completed = action.payload.result;
    }
  }
  assert.equal(completed.completed, true);
  assert.equal(completed.pointsAwarded, true);
  assert.equal(completed.points, 3);

  const replay = await callCallable("recordSpendTheMoneyAction", ownerToken, finalOperation);
  assert.equal(replay.response.ok, true, JSON.stringify(replay.payload));
  assert.equal(replay.payload.result.duplicate, true);
  assert.equal(replay.payload.result.points, 3);

  const summary = await db.doc("users/" + [...createdUids][0] + "/gamePoints/summary").get();
  assert.equal(summary.data().totalPoints, 3);
  const ownerUid = [...createdUids][0];
  const leaderboard = await db.doc("pointsLeaderboard/" + ownerUid).get();
  assert.equal(leaderboard.data().totalPoints, 3);
  const eventId = eventDocumentId("spendthemoney", "quest:" + quest.questId);
  const event = await db.doc("users/" + ownerUid + "/gamePoints/" + eventId).get();
  assert.equal(event.data().points, 3);
});

test.after(async () => {
  try {
    for (const uid of createdUids) await auth.deleteUser(uid);
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
});