"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const PROJECT_ID = "demo-gamingnest-spendthemoney";
const FUNCTIONS_BASE_URL = "http://127.0.0.1:5001/" + PROJECT_ID + "/europe-west1/";
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "";
const isLocalHost = value => value.startsWith("localhost:") || value.startsWith("127.0.0.1:") || value.startsWith("[::1]:");
if (!isLocalHost(authEmulatorHost)) {
  throw new Error("Refusing to run without the localhost Auth Emulator.");
}
const runtimeProjectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (runtimeProjectId !== PROJECT_ID) {
  throw new Error("Refusing project " + (runtimeProjectId || "(unset)") + "; expected " + PROJECT_ID + ".");
}

const app = initializeApp({ projectId: PROJECT_ID }, "account-points-leaderboard-functions-emulator-test");
const auth = getAuth(app);
const createdUids = new Set();

async function createSyntheticUser() {
  const email = "account-points-leaderboard-emulator-" + crypto.randomUUID() + "@example.test";
  const response = await fetch("http://" + authEmulatorHost + "/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "emulator-only-" + crypto.randomUUID(), returnSecureToken: true })
  });
  const payload = await response.json();
  assert.equal(response.ok, true, "Auth Emulator signup failed: " + JSON.stringify(payload));
  assert.equal(typeof payload.localId, "string");
  assert.equal(typeof payload.idToken, "string");
  createdUids.add(payload.localId);
  return payload.idToken;
}

async function callCallable(functionName, idToken, data = {}) {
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

test("Functions Emulator returns an authenticated sanitized leaderboard", async () => {
  const unauthenticated = await callCallable("getGamingNestLeaderboard", null);
  assertCallableError(unauthenticated, "UNAUTHENTICATED");

  const ownerToken = await createSyntheticUser();
  const firstOpen = await callCallable("markGameOpened", ownerToken, { gameId: "tag" });
  assert.equal(firstOpen.response.ok, true, JSON.stringify(firstOpen.payload));
  assert.equal(firstOpen.payload.result.totalPoints, 3);

  const result = await callCallable("getGamingNestLeaderboard", ownerToken, { limit: 999999 });
  assert.equal(result.response.ok, true, JSON.stringify(result.payload));
  const entries = result.payload.result.entries;
  assert.ok(Array.isArray(entries));
  assert.ok(entries.length <= 25);
  const self = entries.find(entry => entry.isYou);
  assert.ok(self);
  assert.equal(self.totalPoints, 3);
  assert.equal(typeof self.displayName, "string");
  assert.equal(Object.hasOwn(self, "uid"), false);
});

test.after(async () => {
  for (const uid of createdUids) await auth.deleteUser(uid);
  await deleteApp(app);
});