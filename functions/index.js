'use strict';

const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { rewardFor, normalizeParcourScore, normalizeDisplayName, dailyLimit, awardOnce, submitBestParcourScore } = require('./points-core');

if (!getApps().length) initializeApp();
const db = getFirestore();
const REGION = 'europe-west1';
const MAX_DAILY_AWARDS = dailyLimit(process.env.GN_POINTS_DAILY_AWARD_LIMIT);
const REQUIRE_APP_CHECK = process.env.GN_REQUIRE_APP_CHECK === 'true';
const callableOptions = { region: REGION, enforceAppCheck: REQUIRE_APP_CHECK, maxInstances: 3 };

function requireUid(request) {
  const uid = request.auth && request.auth.uid;
  if (!uid || typeof uid !== 'string' || uid.length > 128 || uid.includes('/')) {
    throw new HttpsError('unauthenticated', 'Sign in to save points.');
  }
  return uid;
}
function timestamp() { return FieldValue.serverTimestamp(); }

// All writes are Admin SDK writes and must be blocked from browser clients by
// additive Firestore rules. UID and display name come from verified Auth claims.
exports.claimGamePoint = onCall(callableOptions, async request => {
  const uid = requireUid(request);
  const { game, event } = request.data || {};
  if (!rewardFor(game, event)) throw new HttpsError('invalid-argument', 'Unsupported points event.');
  try {
    return await awardOnce({
      db, uid, game, event,
      displayName: normalizeDisplayName(request.auth.token.name),
      maxDailyAwards: MAX_DAILY_AWARDS,
      timestamp
    });
  } catch (error) {
    if (/daily award limit/.test(error.message)) throw new HttpsError('resource-exhausted', error.message);
    if (/out of range/.test(error.message)) throw new HttpsError('failed-precondition', error.message);
    console.error('claimGamePoint failed', error);
    throw new HttpsError('internal', 'Points could not be saved.');
  }
});

exports.submitParcourScore = onCall(callableOptions, async request => {
  const uid = requireUid(request);
  const input = request.data || {};
  if (!normalizeParcourScore(input)) throw new HttpsError('invalid-argument', 'Invalid Parcour score.');
  try {
    return await submitBestParcourScore({
      db, uid, input,
      displayName: normalizeDisplayName(request.auth.token.name),
      timestamp
    });
  } catch (error) {
    console.error('submitParcourScore failed', error);
    throw new HttpsError('internal', 'Parcour score could not be saved.');
  }
});
