'use strict';

const { LIKE_REWARD_GAMES } = require('./points-core');
function validUid(uid) {
  return typeof uid === 'string' && uid.length > 0 && uid.length <= 128 && !uid.includes('/');
}

/** Fail-closed callable guard. `liked` is only the requested action; reward
 * eligibility and prior state are resolved atomically from server-owned docs. */
function createLikeRewardHandler({ enabled = false, setLike, HttpsError } = {}) {
  const fail = (code, message) => {
    if (typeof HttpsError === 'function') throw new HttpsError(code, message);
    const error = new Error(message); error.code = code; throw error;
  };
  return async request => {
    const uid = request?.auth?.uid;
    if (!validUid(uid)) fail('unauthenticated', 'Sign in to like games.');
    // Client-supplied only as a stale-account guard; Auth UID remains authoritative.
    if (request?.data?.expectedUid !== uid) {
      fail('failed-precondition', 'The signed-in account changed; retry after confirming the account.');
    }
    if (typeof request?.app?.appId !== 'string' || !request.app.appId) {
      fail('failed-precondition', 'Verified app context is required.');
    }
    if (enabled !== true) fail('failed-precondition', 'Account like rewards are not enabled.');
    if (typeof setLike !== 'function') fail('failed-precondition', 'Account like rewards are not configured.');
    const { game, liked } = request?.data || {};
    if (typeof game !== 'string' || !LIKE_REWARD_GAMES.has(game) || typeof liked !== 'boolean') {
      fail('invalid-argument', 'A supported game and like state are required.');
    }
    try {
      return await setLike({ uid, game, liked, displayName: request.auth.token?.name });
    } catch (error) {
      if (/daily award limit/.test(error?.message || '')) fail('resource-exhausted', 'The daily points limit has been reached.');
      console.error('setAccountGameLike failed', error);
      fail('internal', 'The game like could not be saved.');
    }
  };
}

module.exports = { createLikeRewardHandler };
