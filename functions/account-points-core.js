'use strict';

const { eventDocumentId, utcDayKey } = require('./spendthemoney-core');

const FIRST_OPEN_POINTS = 3;
const LIKE_POINTS = 5;
const DAILY_LIMIT = 100;
const GAME_IDS = Object.freeze([
  'strikezone', 'tag', 'neon-breach', 'spacejumper', 'paddleboss', 'stockmarket',
  'pixelstack', 'idlegamedev', 'spendthemoney', 'parcour', 'aces', 'battlecore',
  'timbertycoon', 'justclick', 'scp-foundation', 'chrono-core', 'tictac', 'soulreaper'
]);
const GAME_ID_SET = new Set(GAME_IDS);
const GAME_ALIASES = Object.freeze({ angryflap: 'spacejumper', chronocore: 'chrono-core' });

function createAccountPointsHandlers({ db, HttpsError, serverTimestamp = () => null, now = () => Date.now(), dailyLimit = DAILY_LIMIT }) {
  if (!db || !HttpsError) throw new TypeError('Missing trusted backend dependency');
  const fail = (code, message) => { throw new HttpsError(code, message); };
  const cleanUid = uid => {
    if (typeof uid !== 'string' || uid.length < 1 || uid.length > 128 || uid.includes('/')) {
      return fail('unauthenticated', 'Sign in to save GamingNest points.');
    }
    return uid;
  };
  const cleanGameId = raw => {
    if (typeof raw !== 'string' || raw.length > 64) return fail('invalid-argument', 'Unsupported game.');
    const input = raw.trim().toLowerCase();
    const gameId = GAME_ALIASES[input] || input;
    if (!GAME_ID_SET.has(gameId)) return fail('invalid-argument', 'Unsupported game.');
    return gameId;
  };
  const numberFrom = (data, key) => {
    const value = data && data[key];
    if (value === undefined || value === null) return 0;
    if (!Number.isSafeInteger(value) || value < 0) return fail('failed-precondition', 'Account points data needs repair.');
    return value;
  };
  const arrayFrom = (data, key) => {
    const value = data && data[key];
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.some(id => typeof id !== 'string' || !GAME_ID_SET.has(id))) {
      return fail('failed-precondition', 'Account points data needs repair.');
    }
    return [...new Set(value)].sort();
  };
  const cleanName = value => {
    if (typeof value !== 'string') return '';
    return value.replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 24);
  };
  const accountRefs = uid => ({
    summary: db.doc(`users/${uid}/gamePoints/summary`),
    leaderboard: db.doc(`pointsLeaderboard/${uid}`)
  });
  const controlRef = (uid, nowMs) => db.doc(`users/${uid}/gamePointsControl/${utcDayKey(nowMs)}`);
  const countFrom = snap => numberFrom(snap && snap.exists ? snap.data() : {}, 'awardCount');
  const checkedDailyLimit = () => Number.isSafeInteger(dailyLimit) && dailyLimit > 0 ? dailyLimit : DAILY_LIMIT;
  const boardValue = (oldBoard, displayName, totalPoints) => ({
    ...(oldBoard || {}),
    displayName: cleanName(displayName) || cleanName(oldBoard && oldBoard.displayName) || 'Player',
    totalPoints,
    updatedAt: serverTimestamp()
  });

  async function markGameOpened({ uid, gameId: rawGameId, displayName }) {
    uid = cleanUid(uid);
    const gameId = cleanGameId(rawGameId);
    const eventCode = `first-open:${gameId}`;
    const eventRef = db.doc(`users/${uid}/gamePoints/${eventDocumentId(gameId, eventCode)}`);
    const refs = accountRefs(uid);
    const nowMs = now();
    const rateRef = controlRef(uid, nowMs);
    return db.runTransaction(async tx => {
      const [eventSnap, summarySnap, boardSnap] = await Promise.all([
        tx.get(eventRef), tx.get(refs.summary), tx.get(refs.leaderboard)
      ]);
      const summary = summarySnap.exists ? summarySnap.data() : {};
      const totalBefore = numberFrom(summary, 'totalPoints');
      const openedGames = arrayFrom(summary, 'openedGames');
      if (eventSnap.exists || openedGames.includes(gameId)) {
        return { ok: true, gameId, awarded: false, pointsAwarded: 0, totalPoints: totalBefore };
      }
      const rateSnap = await tx.get(rateRef);
      const count = countFrom(rateSnap);
      if (count >= checkedDailyLimit()) return fail('resource-exhausted', 'Daily GamingNest points limit reached.');
      const totalPoints = totalBefore + FIRST_OPEN_POINTS;
      const firstOpenPoints = numberFrom(summary, 'firstOpenPoints') + FIRST_OPEN_POINTS;
      if (!Number.isSafeInteger(totalPoints) || !Number.isSafeInteger(firstOpenPoints)) {
        return fail('resource-exhausted', 'GamingNest points total is out of range.');
      }
      tx.create(eventRef, { game: gameId, eventCode, points: FIRST_OPEN_POINTS, createdAt: serverTimestamp() });
      tx.set(refs.summary, {
        ...summary, totalPoints, firstOpenPoints,
        openedGames: [...openedGames, gameId].sort(), updatedAt: serverTimestamp()
      });
      tx.set(rateRef, { awardCount: count + 1, updatedAt: serverTimestamp() });
      tx.set(refs.leaderboard, boardValue(boardSnap.exists ? boardSnap.data() : {}, displayName, totalPoints));
      return { ok: true, gameId, awarded: true, pointsAwarded: FIRST_OPEN_POINTS, totalPoints };
    });
  }

  async function setGameLike({ uid, gameId: rawGameId, liked, displayName }) {
    uid = cleanUid(uid);
    const gameId = cleanGameId(rawGameId);
    if (typeof liked !== 'boolean') return fail('invalid-argument', 'Like state must be true or false.');
    const likeRef = db.doc(`users/${uid}/gameLikes/${gameId}`);
    const refs = accountRefs(uid);
    const nowMs = now();
    const rateRef = controlRef(uid, nowMs);
    return db.runTransaction(async tx => {
      const [likeSnap, summarySnap, boardSnap] = await Promise.all([
        tx.get(likeRef), tx.get(refs.summary), tx.get(refs.leaderboard)
      ]);
      const summary = summarySnap.exists ? summarySnap.data() : {};
      const likeData = likeSnap.exists ? likeSnap.data() : {};
      const currentLiked = likeSnap.exists ? likeData.liked : false;
      if (typeof currentLiked !== 'boolean') return fail('failed-precondition', 'Account like data needs repair.');
      const likedGames = arrayFrom(summary, 'likedGames');
      const storedLikePoints = numberFrom(summary, 'likePoints');
      if (storedLikePoints !== likedGames.length * LIKE_POINTS) {
        return fail('failed-precondition', 'Account like ledger needs repair.');
      }
      if (currentLiked !== likedGames.includes(gameId)) {
        return fail('failed-precondition', 'Account like state needs repair.');
      }
      const totalBefore = numberFrom(summary, 'totalPoints');
      if (currentLiked === liked) {
        return { ok: true, gameId, liked, changed: false, pointsDelta: 0, totalPoints: totalBefore };
      }
      const version = numberFrom(likeData, 'version') + 1;
      const eventCode = `like:${gameId}:${version}`;
      const eventRef = db.doc(`users/${uid}/gamePoints/${eventDocumentId(gameId, eventCode)}`);
      const eventSnap = await tx.get(eventRef);
      if (eventSnap.exists) return fail('failed-precondition', 'Like event replay was rejected.');
      const delta = liked ? LIKE_POINTS : -LIKE_POINTS;
      const nextLikedGames = liked ? [...likedGames, gameId].sort() : likedGames.filter(id => id !== gameId);
      const nextLikePoints = storedLikePoints + delta;
      const totalPoints = totalBefore + delta;
      if (nextLikePoints !== nextLikedGames.length * LIKE_POINTS || totalPoints < 0 || !Number.isSafeInteger(totalPoints)) {
        return fail('failed-precondition', 'Account like ledger needs repair.');
      }
      let count = null;
      if (liked) {
        const rateSnap = await tx.get(rateRef);
        count = countFrom(rateSnap);
        if (count >= checkedDailyLimit()) return fail('resource-exhausted', 'Daily GamingNest points limit reached.');
      }
      tx.create(eventRef, { game: gameId, eventCode, eventType: 'like', liked, points: delta, createdAt: serverTimestamp() });
      tx.set(likeRef, { liked, version, updatedAt: serverTimestamp() });
      tx.set(refs.summary, {
        ...summary, totalPoints, likePoints: nextLikePoints,
        likedGames: nextLikedGames, updatedAt: serverTimestamp()
      });
      if (liked) tx.set(rateRef, { awardCount: count + 1, updatedAt: serverTimestamp() });
      tx.set(refs.leaderboard, boardValue(boardSnap.exists ? boardSnap.data() : {}, displayName, totalPoints));
      return { ok: true, gameId, liked, changed: true, pointsDelta: delta, totalPoints };
    });
  }

  async function getAccountPointState({ uid }) {
    uid = cleanUid(uid);
    const snap = await accountRefs(uid).summary.get();
    const summary = snap.exists ? snap.data() : {};
    return {
      ok: true,
      totalPoints: numberFrom(summary, 'totalPoints'),
      likedGames: arrayFrom(summary, 'likedGames'),
      openedGames: arrayFrom(summary, 'openedGames')
    };
  }

  return { markGameOpened, setGameLike, getAccountPointState };
}

module.exports = { createAccountPointsHandlers, GAME_IDS, FIRST_OPEN_POINTS, LIKE_POINTS };
