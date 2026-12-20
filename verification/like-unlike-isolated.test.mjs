import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { setCanonicalGameLike } = require("../functions/points-core.js");
const { createLikeRewardHandler } = require("../functions/like-reward-guard.js");
class FakeFirestore {
  constructor() { this.docs = new Map(); this.tail = Promise.resolve(); }
  doc(path) { return { path }; }
  read(path) { const value = this.docs.get(path); return value === undefined ? null : structuredClone(value); }
  async runTransaction(callback) {
    let unlock;
    const prior = this.tail;
    this.tail = new Promise(resolve => { unlock = resolve; });
    await prior;
    try {
      const writes = [];
      const tx = {
        get: async ref => { const value = this.docs.get(ref.path); return { exists: value !== undefined, data: () => value === undefined ? undefined : structuredClone(value) }; },
        create: (ref, value) => writes.push({ kind: "create", ref, value: structuredClone(value) }),
        set: (ref, value) => writes.push({ kind: "set", ref, value: structuredClone(value) })
      };
      const result = await callback(tx);
      for (const write of writes) if (write.kind === "create" && this.docs.has(write.ref.path)) throw new Error("document already exists");
      for (const write of writes) this.docs.set(write.ref.path, write.value);
      return result;
    } finally { unlock(); }
  }
}
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
test("like, unlike, repeat unlike, and relike track exactly five points", async () => {
  const db = new FakeFirestore();
  const now = new Date("2026-12-01T11:00:00.000Z");
  const handler = createLikeRewardHandler({ HttpsError, enabled: true,
    setLike: args => setCanonicalGameLike({ db, ...args, maxDailyAwards: 100, timestamp: () => "fake-time", now }) });
  const setLike = liked => handler({ auth: { uid: "account-a", token: { name: "Test" } }, app: { appId: "isolated-test" }, data: { expectedUid: "account-a", game: "tag", liked } });
  const total = () => db.read("users/account-a/gamePoints/summary")?.totalPoints ?? 0;
  const board = () => db.read("pointsLeaderboard/account-a")?.totalPoints ?? 0;
  await setLike(true);
  assert.equal(total(), 5, "first like grants five points");
  assert.equal(board(), 5, "leaderboard matches the first like");
  await setLike(true);
  assert.equal(total(), 5, "repeated like does not duplicate points");
  await setLike(false);
  assert.equal(db.read("users/account-a/canonicalGameLikes/tag")?.liked, false);
  assert.equal(total(), 0, "unlike removes the five points");
  assert.equal(board(), 0, "leaderboard reflects the removal");
  await setLike(false);
  assert.equal(total(), 0, "repeated unlike does not remove extra points");
  await setLike(true);
  assert.equal(total(), 5, "relike restores exactly five points");
  assert.equal(board(), 5, "leaderboard reflects the restored points");
});
