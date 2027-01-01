"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const leaderboardHelpers = require("./account-points-leaderboard");

class HttpsError extends Error {
 constructor(code, message) { super(message); this.code = code; }
}

function loadEntrypoint(env = {}) {
 const exports = {};
 const calls = [];
 const fakeRequire = name => {
 if (name === "node:crypto") return { randomInt() {}, randomUUID() {} };
 if (name === "firebase-functions/v2/https") return { onCall: (_options, fn) => fn, HttpsError };
 if (name === "firebase-admin/app") return { initializeApp() {}, getApps: () => [{}] };
 if (name === "firebase-admin/firestore") return { getFirestore: () => ({ collection: () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [] }) }) }) }) }), FieldValue: { serverTimestamp() {} } };
 if (name === "./spendthemoney-core") return {
 createSpendTheMoneyHandlers: () => ({
 startQuest: input => { calls.push({ kind: "start", input }); return { ok: true, sessionId: "session-12345678" }; },
 recordAction: input => { calls.push({ kind: "action", input }); return { ok: true, pointsAwarded: true, points: 3 }; }
 })
 };
 if (name === "./account-points-core") return {
 createAccountPointsHandlers: () => ({
 markGameOpened: input => { calls.push({ kind: "open", input }); return { ok: true, gameId: input.gameId, pointsAwarded: 3, totalPoints: 3 }; },
 setGameLike: input => { calls.push({ kind: "like", input }); return { ok: true, gameId: input.gameId, pointsDelta: input.liked ? 5 : -5, totalPoints: 5 }; },
 getAccountPointState: input => { calls.push({ kind: "state", input }); return { ok: true, totalPoints: 5, likedGames: ["tag"], openedGames: ["aces"] }; }
 })
 };
 if (name === "./account-points-config") return require("./account-points-config");
 if (name === "./account-points-leaderboard") return leaderboardHelpers;
 throw new Error("Unexpected dependency: " + name);
 };
 const source = fs.readFileSync(path.join(__dirname, "index.js"), "utf8");
 vm.runInNewContext(source, { exports, require: fakeRequire, process: { env }, console });
 return { exports, calls };
}

test("unauthenticated calls are rejected before server handlers", async () => {
 const app = loadEntrypoint({ FUNCTIONS_EMULATOR: "true" });
 await assert.rejects(app.exports.startSpendTheMoneyQuest({ data: {} }), { code: "unauthenticated" });
 await assert.rejects(app.exports.recordSpendTheMoneyAction({ data: {} }), { code: "unauthenticated" });
 await assert.rejects(app.exports.markGameOpened({ data: { gameId: "aces" } }), { code: "unauthenticated" });
 await assert.rejects(app.exports.setGameLike({ data: { gameId: "tag", liked: true } }), { code: "unauthenticated" });
 assert.equal(app.calls.length, 0);
});

test("server verification stays disabled outside emulator or explicit configuration", async () => {
 const app = loadEntrypoint({});
 const request = { auth: { uid: "trusted-user", token: { name: "Trusted Name" } }, data: { expectedBalance: 10000000000, expectedInventory: {} } };
 await assert.rejects(app.exports.startSpendTheMoneyQuest(request), { code: "failed-precondition" });
 await assert.rejects(app.exports.markGameOpened({ auth: request.auth, data: { gameId: "aces" } }), { code: "failed-precondition" });
 await assert.rejects(app.exports.setGameLike({ auth: request.auth, data: { gameId: "tag", liked: true } }), { code: "failed-precondition" });
 assert.equal(app.calls.length, 0);
});

test("emulator callables use authenticated uid and server-owned handlers", async () => {
 const app = loadEntrypoint({ FUNCTIONS_EMULATOR: "true" });
 const start = await app.exports.startSpendTheMoneyQuest({ auth: { uid: "trusted-user", token: { name: "Trusted Name" } }, data: { uid: "attacker", expectedBalance: 10000000000, expectedInventory: {}, displayName: "Fake Name" } });
 assert.equal(start.sessionId, "session-12345678");
 assert.equal(app.calls[0].kind, "start");
 assert.equal(app.calls[0].input.uid, "trusted-user");
 assert.equal(app.calls[0].input.expectedBalance, 10000000000);
 assert.equal(JSON.stringify(app.calls[0].input.expectedInventory), "{}");

 const action = await app.exports.recordSpendTheMoneyAction({ auth: { uid: "trusted-user", token: { name: "Trusted Name" } }, data: { uid: "attacker", sessionId: "session-12345678", questId: "quest-12345678", operationId: "operation-12345678", action: "buy", productId: "banana", displayName: "Fake Name" } });
 assert.equal(action.points, 3);
 assert.equal(app.calls[1].kind, "action");
 assert.equal(app.calls[1].input.uid, "trusted-user");
 assert.equal(app.calls[1].input.displayName, "Trusted Name");

 const opened = await app.exports.markGameOpened({ auth: { uid: "trusted-user", token: { name: "Trusted Name" } }, data: { uid: "attacker", gameId: "aces", points: 999999 } });
 assert.equal(opened.pointsAwarded, 3);
 assert.equal(app.calls[2].kind, "open");
 assert.equal(app.calls[2].input.uid, "trusted-user");
 assert.equal(app.calls[2].input.displayName, "Trusted Name");
 assert.equal(app.calls[2].input.gameId, "aces");
 assert.equal(Object.hasOwn(app.calls[2].input, "points"), false);

 const like = await app.exports.setGameLike({ auth: { uid: "trusted-user", token: { name: "Trusted Name" } }, data: { uid: "attacker", gameId: "tag", liked: true, points: 999999 } });
 assert.equal(like.pointsDelta, 5);
 assert.equal(app.calls[3].kind, "like");
 assert.equal(app.calls[3].input.uid, "trusted-user");
 assert.equal(app.calls[3].input.displayName, "Trusted Name");
 assert.equal(Object.hasOwn(app.calls[3].input, "points"), false);

 const state = await app.exports.getGamingNestPointState({ auth: { uid: "trusted-user", token: { name: "Trusted Name" } }, data: {} });
 assert.equal(state.totalPoints, 5);
 assert.equal(app.calls[4].kind, "state");
 assert.equal(app.calls[4].input.uid, "trusted-user");
});

test("public leaderboard computes a non-persistent guest estimate", async () => {
 const app = loadEntrypoint({ FUNCTIONS_EMULATOR: "true" });
 const result = await app.exports.getGamingNestLeaderboard({ data: { guestPoints: 45, uid: "attacker" } });
 assert.deepEqual(result.entries, []);
 assert.deepEqual(result.guestEstimate, { points: 45, rank: 1, lowerBound: false });
 assert.equal(app.calls.length, 0);
});

test("signed-in leaderboard ignores a client-supplied guest score", async () => {
 const app = loadEntrypoint({ FUNCTIONS_EMULATOR: "true" });
 const result = await app.exports.getGamingNestLeaderboard({ auth: { uid: "trusted-user", token: {} }, data: { guestPoints: 999999, uid: "attacker" } });
 assert.deepEqual(result.entries, []);
 assert.equal(result.guestEstimate, null);
 assert.equal(app.calls.length, 0);
});

test("bridge stays playable and awards no points when verification is unavailable", async () => {
 const currentQuest = { active: false };
 const DOM = { qDesc: { textContent: "" } };
 let localStarts = 0;
 const window = { addEventListener() {}, startRandomQuest() { localStarts++; currentQuest.active = true; return true; }, buyProduct() {}, sellProduct() {}, SpendTheMoneyPointsApi: { waitForAuth: async () => ({ uid: "synthetic-player" }), startQuest: async () => { throw new Error("synthetic unavailable"); } } };
 const bridge = fs.readFileSync(path.join(__dirname, "..", "soepgames", "games", "spendthemoney-points-bridge.js"), "utf8");
 vm.runInNewContext(bridge, { window, currentQuest, DOM, balance: 10000000000, historyData: {}, console: { warn() {} }, Promise });
 await window.startRandomQuest();
 assert.equal(localStarts, 1);
 assert.match(DOM.qDesc.textContent, /earns no GamingNest points/);
});
