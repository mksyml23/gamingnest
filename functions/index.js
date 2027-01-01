"use strict";

const crypto = require("node:crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { createSpendTheMoneyHandlers } = require("./spendthemoney-core");

if (!getApps().length) initializeApp();
const db = getFirestore();
const callableOptions = {
  region: "europe-west1",
  enforceAppCheck: process.env.GN_REQUIRE_APP_CHECK === "true",
  maxInstances: 3
};
const handlers = createSpendTheMoneyHandlers({
  db,
  HttpsError,
  serverTimestamp: () => FieldValue.serverTimestamp(),
  now: () => Date.now(),
  randomInt: max => crypto.randomInt(max),
  createId: () => crypto.randomUUID()
});

// Server-owned quest state is enabled in the Functions Emulator or only by explicit deployment configuration.
function requireVerifiedGameplay() {
  const emulatorEnabled = process.env.FUNCTIONS_EMULATOR === "true";
  const explicitlyEnabled = process.env.GN_ENABLE_SPENDTHEMONEY_SERVER_VERIFICATION === "true";
  if (!emulatorEnabled && !explicitlyEnabled) {
    throw new HttpsError("failed-precondition", "Spend The Money server verification is disabled in this environment.");
  }
}

function requireUid(request) {
  const uid = request.auth && request.auth.uid;
  if (!uid || typeof uid !== "string" || uid.length > 128 || uid.includes("/")) {
    throw new HttpsError("unauthenticated", "Sign in to save GamingNest points.");
  }
  return uid;
}
async function safely(label, callback) {
  try { return await callback(); }
  catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error(label, error);
    throw new HttpsError("internal", "Spend The Money points could not be saved.");
  }
}

exports.startSpendTheMoneyQuest = onCall(callableOptions, request => safely("startSpendTheMoneyQuest failed", async () => {
  const uid = requireUid(request);
  requireVerifiedGameplay();
  const data = request.data && typeof request.data === "object" ? request.data : {};
  return handlers.startQuest({
    uid,
    expectedBalance: data.expectedBalance,
    expectedInventory: data.expectedInventory
  });
}));

exports.recordSpendTheMoneyAction = onCall(callableOptions, request => safely("recordSpendTheMoneyAction failed", async () => {
  const uid = requireUid(request);
  requireVerifiedGameplay();
  const data = request.data && typeof request.data === "object" ? request.data : {};
  return handlers.recordAction({
    uid,
    sessionId: data.sessionId,
    questId: data.questId,
    operationId: data.operationId,
    action: data.action,
    productId: data.productId,
    displayName: request.auth.token && request.auth.token.name
  });
}));