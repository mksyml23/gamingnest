'use strict';

const crypto = require('node:crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { createSpendTheMoneyHandlers } = require('./spendthemoney-core');

if (!getApps().length) initializeApp();
const db = getFirestore();
const callableOptions = {
  region: 'europe-west1',
  enforceAppCheck: process.env.GN_REQUIRE_APP_CHECK === 'true',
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

// Safety gate: no points until server-owned starting state and integration are verified.
function requireVerifiedGameplay() {
  throw new HttpsError('failed-precondition', 'Spend The Money point verification is not available yet.');
}

function requireUid(request) {
  const uid = request.auth && request.auth.uid;
  if (!uid || typeof uid !== 'string' || uid.length > 128 || uid.includes('/')) {
    throw new HttpsError('unauthenticated', 'Sign in to save GamingNest points.');
  }
  return uid;
}
async function safely(label, callback) {
  try { return await callback(); }
  catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error(label, error);
    throw new HttpsError('internal', 'Spend The Money points could not be saved.');
  }
}

exports.startSpendTheMoneyQuest = onCall(callableOptions, request => safely('startSpendTheMoneyQuest failed', async () => {
  requireVerifiedGameplay();
  const uid = requireUid(request);
  const data = request.data && typeof request.data === 'object' ? request.data : {};
  return handlers.startQuest({
    uid,
    expectedBalance: data.expectedBalance,
    expectedInventory: data.expectedInventory
  });
}));

exports.recordSpendTheMoneyAction = onCall(callableOptions, request => safely('recordSpendTheMoneyAction failed', async () => {
  requireVerifiedGameplay();
  const uid = requireUid(request);
  const data = request.data && typeof request.data === 'object' ? request.data : {};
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
