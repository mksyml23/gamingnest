"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { initializeApp, deleteApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

// Fail closed unless the local Auth Emulator and disposable demo project are active.
const PROJECT_ID = "demo-gamingnest-spendthemoney";
const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || "";
const emulatorHostIsLocal = emulatorHost.startsWith("localhost:") ||
  emulatorHost.startsWith("127.0.0.1:") ||
  emulatorHost.startsWith("[::1]:");
const emulatorPort = emulatorHost.slice(emulatorHost.lastIndexOf(":") + 1);
if (!emulatorHostIsLocal || !/^[0-9]+$/.test(emulatorPort)) {
  throw new Error("Refusing to run without a localhost Auth Emulator.");
}
const runtimeProjectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (runtimeProjectId !== PROJECT_ID) {
  throw new Error("Refusing project " + (runtimeProjectId || "(unset)") + "; expected " + PROJECT_ID + ".");
}

const app = initializeApp({ projectId: PROJECT_ID }, "spendthemoney-auth-emulator-test");
const auth = getAuth(app);
let createdUid = null;

test("Auth Emulator issues a synthetic ID token verified by the Admin SDK", async () => {
  const email = "auth-emulator-" + crypto.randomUUID() + "@example.test";
  const response = await fetch(
    "http://" + emulatorHost + "/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key",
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

  const decoded = await auth.verifyIdToken(payload.idToken);
  assert.equal(decoded.uid, createdUid);
  assert.equal(decoded.aud, PROJECT_ID);

  const user = await auth.getUser(createdUid);
  assert.equal(user.email, email);
});

test.after(async () => {
  try {
    if (createdUid) await auth.deleteUser(createdUid);
  } finally {
    await deleteApp(app);
  }
});
