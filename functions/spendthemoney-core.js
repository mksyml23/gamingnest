'use strict';

const crypto = require('node:crypto');
const PRODUCTS = [
  ['banana', 1], ['water', 2], ['coffee', 5], ['pizza', 12], ['bigmac', 15], ['cinema', 20], ['book', 25], ['netflix', 180], ['shoes', 200], ['headphones', 250],
  ['ps5', 500], ['xbox', 500], ['switch', 450], ['iphone', 1200], ['samsung', 1300], ['macbook', 2500], ['pigeon', 1000], ['dog', 3000], ['pc', 5000], ['rolex', 15000],
  ['horse', 50000], ['tesla', 90000], ['bmwi8', 150000], ['porsche', 200000], ['amg', 250000], ['lambo', 300000], ['ferrari', 350000], ['rollsroyce', 450000], ['diamond', 500000], ['tank', 8000000],
  ['bugatti', 3000000], ['heli', 5000000], ['island', 10000000], ['penthouse', 20000000], ['mansion', 45000000], ['jet', 50000000], ['yacht', 150000000], ['boeing', 400000000], ['monalisa', 860000000],
  ['nba', 2500000000], ['skyscraper', 3000000000], ['twitter', 44000000000], ['rocket', 1500000000], ['moon', 25000000000], ['goldbar', 650000], ['cruise', 1200000000], ['submarine', 2000000000],
  ['stadium', 1500000000], ['pyramid', 5000000000], ['amazon', 50000000000], ['mars', 500000000000]
].map(([id, price]) => ({ id, price })).sort((a, b) => a.price - b.price);
const PRICE_BY_ID = Object.freeze(Object.fromEntries(PRODUCTS.map(p => [p.id, p.price])));
const QUEST_POINTS = 3;
const DAILY_LIMIT_DEFAULT = 100;
const QUEST_STARTING_BALANCE = 10_000_000_000;

function normalizeDisplayName(value) {
  if (typeof value !== 'string') return 'Player';
  const name = value.replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 24);
  return name || 'Player';
}
function utcDayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10).replaceAll('-', '');
}
function eventDocumentId(game, event) {
  return crypto.createHash('sha256').update(`${game}\0${event}`).digest('hex');
}
function safeTotal(value) {
  const n = Number(value || 0);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function createSpendTheMoneyHandlers({ db, HttpsError, serverTimestamp = () => null, now = () => Date.now(), randomInt, createId }) {
  if (!db || !HttpsError || !randomInt || !createId) throw new TypeError('Missing trusted backend dependency');
  const fail = (code, message) => { throw new HttpsError(code, message); };
  const cleanUid = uid => typeof uid === 'string' && uid.length > 0 && uid.length <= 128 ? uid : fail('unauthenticated', 'Sign in is required.');
  const random = max => {
    const n = randomInt(max);
    if (!Number.isInteger(n) || n < 0 || n >= max) throw new Error('Trusted random source returned an invalid value');
    return n;
  };
  function makeQuest(balance, id) {
    const affordable = PRODUCTS.filter(p => p.price <= balance / 4);
    if (affordable.length < 3) return fail('failed-precondition', 'Balance is too low to start a quest.');
    for (let attempt = 0; attempt < 25; attempt++) {
      const drawCount = 2 + random(3);
      const targets = {};
      let total = 0;
      for (let i = 0; i < drawCount; i++) {
        const product = affordable[random(affordable.length)];
        let qty = 1 + random(3);
        if (product.price > 1000000) qty = 1;
        targets[product.id] = (targets[product.id] || 0) + qty;
        total += product.price * qty;
      }
      if (total > balance) continue;
      const durationSec = 30 + drawCount * 10;
      const startedAtMs = now();
      return { id, status: 'active', targetItems: targets, progressItems: Object.fromEntries(Object.keys(targets).map(k => [k, 0])), reward: Math.floor(total * 1.5), durationSec, startedAtMs, expiresAtMs: startedAtMs + durationSec * 1000 };
    }
    return fail('failed-precondition', 'Could not create a quest within the current balance.');
  }
  async function startQuest({ uid, expectedBalance, expectedInventory }) {
    uid = cleanUid(uid);
    if (!Number.isSafeInteger(expectedBalance) || expectedBalance < 0 || !expectedInventory || typeof expectedInventory !== 'object' || Array.isArray(expectedInventory)) return fail('invalid-argument', 'Invalid game state snapshot.');
    const claimedInventory = {};
    for (const [productId, quantity] of Object.entries(expectedInventory)) {
      if (!Object.prototype.hasOwnProperty.call(PRICE_BY_ID, productId) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000) return fail('invalid-argument', 'Invalid inventory snapshot.');
      claimedInventory[productId] = quantity;
    }
    const matchesInventory = serverInventory => {
      const stored = serverInventory && typeof serverInventory === 'object' && !Array.isArray(serverInventory) ? serverInventory : {};
      const keys = new Set([...Object.keys(stored), ...Object.keys(claimedInventory)]);
      for (const key of keys) if (stored[key] !== claimedInventory[key]) return false;
      return true;
    };
    const controlRef = db.doc('users/' + uid + '/spendthemoneyQuestControl/current');
    const response = (sessionId, session) => ({
      sessionId,
      questId: session.quest.id,
      targetItems: session.quest.targetItems,
      progressItems: session.quest.progressItems,
      reward: session.quest.reward,
      durationSec: session.quest.durationSec,
      expiresAtMs: session.quest.expiresAtMs,
      balance: session.balance,
      inventory: session.inventory || {}
    });
    return db.runTransaction(async tx => {
      const controlSnap = await tx.get(controlRef);
      if (controlSnap.exists) {
        const sessionId = controlSnap.data().sessionId;
        if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(sessionId)) return fail('failed-precondition', 'Invalid stored quest pointer.');
        const sessionRef = db.doc('users/' + uid + '/spendthemoneySessions/' + sessionId);
        const sessionSnap = await tx.get(sessionRef);
        if (sessionSnap.exists) {
          const session = sessionSnap.data();
          if (session.balance !== expectedBalance || !matchesInventory(session.inventory)) return fail('failed-precondition', 'Saved game state does not match the server quest state.');
          const nowMs = now();
          if (session.quest && session.quest.status === 'active' && nowMs <= session.quest.expiresAtMs) return response(sessionId, session);
          const quest = makeQuest(session.balance, createId());
          const updated = { ...session, quest, updatedAtMs: nowMs };
          tx.set(sessionRef, updated);
          return response(sessionId, updated);
        }
      }
      if (expectedBalance !== QUEST_STARTING_BALANCE || Object.keys(claimedInventory).length !== 0) return fail('failed-precondition', 'A verified quest must start from the clean server-owned game state.');
      const balance = QUEST_STARTING_BALANCE;
      const sessionId = createId();
      const quest = makeQuest(balance, createId());
      const session = { uid, balance, inventory: {}, quest, createdAtMs: now() };
      const sessionRef = db.doc('users/' + uid + '/spendthemoneySessions/' + sessionId);
      tx.create(sessionRef, session);
      tx.set(controlRef, { sessionId, updatedAtMs: now() });
      return response(sessionId, session);
    });
  }
  async function recordAction({ uid, sessionId, questId, operationId, action, productId, displayName }) {
    uid = cleanUid(uid);
    if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(sessionId) || typeof questId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(questId) || typeof operationId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(operationId)) return fail('invalid-argument', 'Invalid quest action identifiers.');
    if (action !== 'buy' && action !== 'sell') return fail('invalid-argument', 'Unsupported game action.');
    if (!Object.prototype.hasOwnProperty.call(PRICE_BY_ID, productId)) return fail('invalid-argument', 'Unknown product.');
    const price = PRICE_BY_ID[productId];
    const sessionRef = db.doc(`users/${uid}/spendthemoneySessions/${sessionId}`);
    const operationRef = db.doc(`users/${uid}/spendthemoneyOperations/${sessionId}_${operationId}`);
    return db.runTransaction(async tx => {
      const [sessionSnap, operationSnap] = await Promise.all([tx.get(sessionRef), tx.get(operationRef)]);
      if (operationSnap.exists) return { ...operationSnap.data(), duplicate: true };
      if (!sessionSnap.exists) return fail('failed-precondition', 'Game session was not found.');
      const session = sessionSnap.data();
      const quest = session.quest;
      if (!quest || quest.id !== questId || quest.status !== 'active') return fail('failed-precondition', 'Quest is not active.');
      const nowMs = now();
      if (nowMs > quest.expiresAtMs) return fail('deadline-exceeded', 'Quest time has expired.');
      const inventory = { ...(session.inventory || {}) };
      const progress = { ...(quest.progressItems || {}) };
      let balance = session.balance;
      if (action === 'buy') {
        if (balance < price) return fail('failed-precondition', 'Not enough game balance.');
        balance -= price;
        inventory[productId] = (inventory[productId] || 0) + 1;
        if (Object.prototype.hasOwnProperty.call(quest.targetItems, productId)) progress[productId] = (progress[productId] || 0) + 1;
      } else {
        if ((inventory[productId] || 0) < 1) return fail('failed-precondition', 'No server-recorded item to sell.');
        balance += price;
        inventory[productId] -= 1;
        if (inventory[productId] === 0) delete inventory[productId];
        if (Object.prototype.hasOwnProperty.call(quest.targetItems, productId)) progress[productId] = Math.max(0, (progress[productId] || 0) - 1);
      }
      const completed = Object.entries(quest.targetItems).every(([id, qty]) => (progress[id] || 0) >= qty);
      const updatedQuest = { ...quest, progressItems: progress, status: completed ? 'completed' : 'active', ...(completed ? { completedAtMs: nowMs } : {}) };
      if (completed) balance += safeTotal(quest.reward);
      const updatedSession = { ...session, balance, inventory, quest: updatedQuest };
      let pointsAwarded = false;
      let totalPoints = null;
      let eventRef, summaryRef, rateRef, leaderboardRef;
      let eventSnap, summarySnap, rateSnap, leaderboardSnap;
      if (completed) {
        const eventCode = `quest:${questId}`;
        const eventId = eventDocumentId('spendthemoney', eventCode);
        eventRef = db.doc(`users/${uid}/gamePoints/${eventId}`);
        summaryRef = db.doc(`users/${uid}/gamePoints/summary`);
        rateRef = db.doc(`users/${uid}/gamePointsControl/${utcDayKey(nowMs)}`);
        leaderboardRef = db.doc(`pointsLeaderboard/${uid}`);
        [eventSnap, summarySnap, rateSnap, leaderboardSnap] = await Promise.all([tx.get(eventRef), tx.get(summaryRef), tx.get(rateRef), tx.get(leaderboardRef)]);
        if (!eventSnap.exists) {
          const count = safeTotal(rateSnap.exists ? rateSnap.data().awardCount : 0);
          if (count >= DAILY_LIMIT_DEFAULT) return fail('resource-exhausted', 'Daily GamingNest points limit reached.');
          const oldTotal = safeTotal(summarySnap.exists ? summarySnap.data().totalPoints : 0);
          totalPoints = oldTotal + QUEST_POINTS;
          if (!Number.isSafeInteger(totalPoints)) return fail('resource-exhausted', 'GamingNest points total is out of range.');
          const oldBoard = leaderboardSnap.exists ? leaderboardSnap.data() : {};
          const safeName = normalizeDisplayName(displayName || oldBoard.displayName);
          pointsAwarded = true;
          tx.create(eventRef, { game: 'spendthemoney', eventCode, points: QUEST_POINTS, createdAt: serverTimestamp() });
          tx.set(summaryRef, { totalPoints, updatedAt: serverTimestamp() });
          tx.set(rateRef, { awardCount: count + 1, updatedAt: serverTimestamp() });
          tx.set(leaderboardRef, { displayName: safeName, totalPoints, updatedAt: serverTimestamp() });
        } else {
          totalPoints = summarySnap.exists ? safeTotal(summarySnap.data().totalPoints) : null;
        }
      }
      const response = { ok: true, balance, inventory, progressItems: progress, completed, pointsAwarded, points: pointsAwarded ? QUEST_POINTS : 0, totalPoints };
      tx.set(sessionRef, updatedSession);
      tx.create(operationRef, response);
      return response;
    });
  }
  return { startQuest, recordAction };
}

module.exports = { createSpendTheMoneyHandlers, PRODUCTS, QUEST_POINTS, eventDocumentId, utcDayKey };
