'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { eventDocumentId } = require('./spendthemoney-core');

const PROJECT_ID = 'demo-gamingnest-spendthemoney';
const FUNCTIONS_BASE_URL = 'http://127.0.0.1:5001/' + PROJECT_ID + '/europe-west1/';
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '';
const firestoreEmulatorHost = process.env.FIRESTORE_EMULATOR_HOST || '';
const isLocalHost = value => value.startsWith('localhost:') || value.startsWith('127.0.0.1:') || value.startsWith('[::1]:');
if (!isLocalHost(authEmulatorHost) || !isLocalHost(firestoreEmulatorHost)) {
  throw new Error('Refusing to run without localhost Auth and Firestore Emulators.');
}
const runtimeProjectId = process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT;
if (runtimeProjectId !== PROJECT_ID) {
  throw new Error('Refusing project ' + (runtimeProjectId || '(unset)') + '; expected ' + PROJECT_ID + '.');
}

const app = initializeApp({ projectId: PROJECT_ID }, 'account-points-functions-emulator-test');
const auth = getAuth(app);
const db = getFirestore(app);
const createdUids = new Set();

async function createSyntheticUser() {
  const email = 'account-points-emulator-' + crypto.randomUUID() + '@example.test';
  const response = await fetch('http://' + authEmulatorHost + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'emulator-only-' + crypto.randomUUID(), returnSecureToken: true })
  });
  const payload = await response.json();
  assert.equal(response.ok, true, 'Auth Emulator signup failed: ' + JSON.stringify(payload));
  assert.equal(typeof payload.localId, 'string');
  assert.equal(typeof payload.idToken, 'string');
  createdUids.add(payload.localId);
  return payload.idToken;
}

async function callCallable(functionName, idToken, data = {}) {
  const headers = { 'content-type': 'application/json' };
  if (idToken) headers.authorization = 'Bearer ' + idToken;
  const response = await fetch(FUNCTIONS_BASE_URL + functionName, {
    method: 'POST', headers, body: JSON.stringify({ data })
  });
  return { response, payload: await response.json() };
}

function assertCallableError(result, status) {
  assert.ok(result.payload && result.payload.error, 'Expected a controlled callable error: ' + JSON.stringify(result.payload));
  assert.equal(result.payload.error.status, status, JSON.stringify(result.payload.error));
}

test('Functions Emulator awards first-open and current-like points exactly once', async () => {
  const unauthenticated = await callCallable('markGameOpened', null, { gameId: 'tag' });
  assertCallableError(unauthenticated, 'UNAUTHENTICATED');

  const ownerToken = await createSyntheticUser();
  const first = await callCallable('markGameOpened', ownerToken, { gameId: 'angryflap', points: 999999 });
  assert.equal(first.response.ok, true, JSON.stringify(first.payload));
  assert.equal(first.payload.result.gameId, 'spacejumper');
  assert.equal(first.payload.result.pointsAwarded, 3);
  assert.equal(first.payload.result.totalPoints, 3);

  const replay = await callCallable('markGameOpened', ownerToken, { gameId: 'spacejumper', points: 999999 });
  assert.equal(replay.response.ok, true, JSON.stringify(replay.payload));
  assert.equal(replay.payload.result.awarded, false);
  assert.equal(replay.payload.result.pointsAwarded, 0);

  const like = await callCallable('setGameLike', ownerToken, { gameId: 'tag', liked: true, points: 999999 });
  assert.equal(like.response.ok, true, JSON.stringify(like.payload));
  assert.equal(like.payload.result.pointsDelta, 5);
  assert.equal(like.payload.result.totalPoints, 8);
  const likeReplay = await callCallable('setGameLike', ownerToken, { gameId: 'tag', liked: true });
  assert.equal(likeReplay.payload.result.changed, false);
  assert.equal(likeReplay.payload.result.totalPoints, 8);
  const unlike = await callCallable('setGameLike', ownerToken, { gameId: 'tag', liked: false });
  assert.equal(unlike.payload.result.pointsDelta, -5);
  assert.equal(unlike.payload.result.totalPoints, 3);

  const state = await callCallable('getGamingNestPointState', ownerToken);
  assert.equal(state.response.ok, true, JSON.stringify(state.payload));
  assert.equal(state.payload.result.totalPoints, 3);
  assert.deepEqual(state.payload.result.openedGames, ['spacejumper']);
  assert.deepEqual(state.payload.result.likedGames, []);

  const invalidGame = await callCallable('markGameOpened', ownerToken, { gameId: 'made-up-game' });
  assertCallableError(invalidGame, 'INVALID_ARGUMENT');
  const ownerUid = [...createdUids][0];
  const summary = await db.doc('users/' + ownerUid + '/gamePoints/summary').get();
  assert.equal(summary.data().totalPoints, 3);
  assert.equal(summary.data().likePoints, 0);
  const leaderboard = await db.doc('pointsLeaderboard/' + ownerUid).get();
  assert.equal(leaderboard.data().totalPoints, 3);
  const openEvent = await db.doc('users/' + ownerUid + '/gamePoints/' + eventDocumentId('spacejumper', 'first-open:spacejumper')).get();
  assert.equal(openEvent.data().points, 3);
  const likeEvent = await db.doc('users/' + ownerUid + '/gamePoints/' + eventDocumentId('tag', 'like:tag:2')).get();
  assert.equal(likeEvent.data().points, -5);
});

test.after(async () => {
  try {
    for (const uid of createdUids) await auth.deleteUser(uid);
  } finally {
    await db.terminate();
    await deleteApp(app);
  }
});
