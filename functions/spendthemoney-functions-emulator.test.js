"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

// Use only the disposable local emulators and never a real Firebase project.
const PROJECT_ID = "demo-gamingnest-spendthemoney";
const FUNCTIONS_HOST = "127.0.0.1:5001";
const FUNCTIONS_BASE_URL = "http://" + FUNCTIONS_HOST + "/" + PROJECT_ID + "/europe-west1/";
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "";
const authHostIsLocal = authEmulatorHost.startsWith("localhost:") ||
  authEmulatorHost.startsWith("127.0.0.1:") ||
  authEmulatorHost.startsWith("[::1]:");
const authEmulatorPort = authEmulatorHost.slice(authEmulatorHost.lastIndexOf(":") + 1);
if (!authHostIsLocal || !/^[0-9]+$/.test(authEmulatorPort)) {
  throw new Error("Refusing to run without a localhost Auth Emulator.");
}
const runtimeProjectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (runtimeProjectId !== PROJECT_ID) {
  throw new Error("Refusing project " + (runtimeProjectId || "(unset)") + "; expected " + PROJECT_ID + ".");
}

const app = initializeApp({ projectId: PROJECT_ID }, "spendthemoney-functions-emulator-test");
const auth = getAuth(app);
let createdUid = null;

async function createSyntheticUser() {
  const email = "functions-emulator-" + crypto.randomUUID() + "@example.test";
  const response = await fetch(
    "http://" + authEmulatorHost + "/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        password: "emulator-only-" + crypto.randomUUID(),
        returnSecureToken: true
      })
    }
  );
  const payload = await response.json();
  assert.equal(response.ok, true, "Auth Emulator signup failed: " + JSON.stringify(payload));
  assert.equal(typeof payload.localId, "string");
  assert.equal(typeof payload.idToken, "string");
  createdUid = payload.localId;
  return payload.idToken;
}

async function callCallable(functionName, idToken) {
  const headers = { "content-type": "application/json" };
  if (idToken) headers.authorization = "Bearer " + idToken;
  const response = await fetch(FUNCTIONS_BASE_URL + functionName, {
    method: "POST",
    headers,
    body: JSON.stringify({
      data: { expectedBalance: 100, expectedInventory: [] }
    })
  });
  const payload = await response.json();
  assert.ok(payload && payload.error, "Callable should return a controlled error while gameplay verification is disabled.");
  return payload.error;
}

test("Functions Emulator authenticates synthetic callers and keeps gameplay fail-closed", async () => {
  const unauthenticated = await callCallable("startSpendTheMoneyQuest", null);
  assert.equal(unauthenticated.status, "UNAUTHENTICATED");

  const idToken = await createSyntheticUser();
  const verifiedTokenError = await callCallable("startSpendTheMoneyQuest", idToken);
  assert.equal(verifiedTokenError.status, "FAILED_PRECONDITION");
  assert.match(verifiedTokenError.message, /verification is not available yet/);

  const actionError = await callCallable("recordSpendTheMoneyAction", idToken);
  assert.equal(actionError.status, "FAILED_PRECONDITION");
});

test.after(async () => {
  try {
    if (createdUid) await auth.deleteUser(createdUid);
  } finally {
    await deleteApp(app);
  }
});
