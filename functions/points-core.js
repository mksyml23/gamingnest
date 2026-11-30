'use strict';

const crypto = require('node:crypto');
const START_GAMES = new Set(['neon-breach', 'parcour', 'tag', 'strikezone']);
const SPACE_LEVEL_POINTS = Object.freeze({ 3: 2, 5: 3, 10: 5, 15: 10, 20: 15, 25: 20, 50: 30, 100: 50 });
const DAILY_LIMIT_DEFAULT = 100;

function sanitizeWorld(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
}

// This validates event shape and points only. It cannot prove that the browser
// actually earned an event; see docs-GN-POINTS-RULES-PROPOSAL.md.
function rewardFor(game, event) {
  if (typeof game !== 'string' || typeof event !== 'string' || event.length > 140) return 0;
  if (START_GAMES.has(game) && event === 'start') return 1;
  if (game === 'neon-breach' && /^(award|kernel):[A-Za-z0-9_-]{1,80}$/.test(event)) return 5;
  if (game === 'parcour') {
    const world = /^world:(\d+)$/.exec(event);
    if (world && sanitizeWorld(world[1]) !== null) return 10;
    // A best-time event has no points: invented unique times cannot mint points.
    return 0;
  }
  if (game === 'spacejumper') {
    const m = /^level:(\d+)$/.exec(event);
    return m ? (SPACE_LEVEL_POINTS[Number(m[1])] || 0) : 0;
  }
  if (game === 'idlegamedev' && /^(quest|legacy):[A-Za-z0-9_-]{1,100}(?::[1-9]\d{0,5})?$/.test(event)) return 5;
  if (game === 'stockmarket' && /^profit:[1-9]\d{0,5}$/.test(event)) return 3;
  return 0;
}

function normalizeDisplayName(value) {
  if (typeof value !== 'string') return 'Player';
  const name = value.replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 24);
  return name || 'Player';
}

function normalizeParcourScore(input) {
  if (!input || typeof input !== 'object') return null;
  const worldIndex = sanitizeWorld(input.worldIndex);
  const timeSeconds = Number(input.timeSeconds);
  if (!worldIndex || !Number.isFinite(timeSeconds) || timeSeconds < 1 || timeSeconds > 86400) return null;
  const difficulty = typeof input.difficulty === 'string' ? input.difficulty.trim().slice(0, 20) : '';
  if (!difficulty || !/^[A-Za-z0-9 _-]+$/.test(difficulty)) return null;
  return { worldIndex, timeSeconds, difficulty };
}

function dailyLimit(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : DAILY_LIMIT_DEFAULT;
}
function utcDayKey(now = new Date()) {
  return now.toISOString().slice(0, 10).replaceAll('-', '');
}
function safeTotal(value) {
  const n = Number(value || 0);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}
function eventDocumentId(game, event) {
  return crypto.createHash('sha256').update(`${game}\0${event}`).digest('hex');
}

async function awardOnce({ db, uid, game, event, displayName, maxDailyAwards = DAILY_LIMIT_DEFAULT, timestamp, now = new Date() }) {
  const points = rewardFor(game, event);
  if (!uid || !points) throw new Error('invalid award request');
  const eventId = eventDocumentId(game, event);
  const eventRef = db.doc(`users/${uid}/gamePoints/${eventId}`);
  const summaryRef = db.doc(`users/${uid}/gamePoints/summary`);
  const rateRef = db.doc(`users/${uid}/gamePointsControl/${utcDayKey(now)}`);
  const leaderboardRef = db.doc(`pointsLeaderboard/${uid}`);
  return db.runTransaction(async tx => {
    const eventSnap = await tx.get(eventRef);
    const summarySnap = await tx.get(summaryRef);
    if (eventSnap.exists) return { awarded: false, totalPoints: safeTotal(summarySnap.data()?.totalPoints) };
    const rateSnap = await tx.get(rateRef);
    const count = safeTotal(rateSnap.data()?.awardCount);
    if (count >= maxDailyAwards) throw new Error('daily award limit reached');
    const totalPoints = safeTotal(summarySnap.data()?.totalPoints) + points;
    if (!Number.isSafeInteger(totalPoints)) throw new Error('points total out of range');
    tx.create(eventRef, { game, eventCode: event, points, createdAt: timestamp() });
    tx.set(summaryRef, { totalPoints, updatedAt: timestamp() });
    tx.set(leaderboardRef, { displayName: normalizeDisplayName(displayName), totalPoints, updatedAt: timestamp() });
    tx.set(rateRef, { awardCount: count + 1, updatedAt: timestamp() });
    return { awarded: true, totalPoints };
  });
}

async function submitBestParcourScore({ db, uid, input, displayName, timestamp }) {
  const score = normalizeParcourScore(input);
  if (!uid || !score) throw new Error('invalid Parcour score');
  const publicRef = db.doc(`parcourLeaderboard/${uid}_w${score.worldIndex}`);
  const privateRef = db.doc(`users/${uid}/parcourScores/world${score.worldIndex}`);
  return db.runTransaction(async tx => {
    const previous = await tx.get(privateRef);
    const previousTime = Number(previous.data()?.timeSeconds);
    const improved = !Number.isFinite(previousTime) || score.timeSeconds < previousTime;
    if (!improved) return { accepted: true, improved: false };
    const row = {
      name: normalizeDisplayName(displayName),
      world: `World ${score.worldIndex}`,
      worldIndex: score.worldIndex,
      timeSeconds: score.timeSeconds,
      time: score.timeSeconds,
      difficulty: score.difficulty,
      updatedAt: timestamp()
    };
    tx.set(privateRef, row);
    tx.set(publicRef, row);
    return { accepted: true, improved: true };
  });
}

module.exports = { START_GAMES, SPACE_LEVEL_POINTS, DAILY_LIMIT_DEFAULT, sanitizeWorld, rewardFor, normalizeDisplayName, normalizeParcourScore, dailyLimit, awardOnce, submitBestParcourScore, utcDayKey, eventDocumentId };
