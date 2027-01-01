"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildLeaderboardEntries, estimateGuestRank } = require("./account-points-leaderboard");

const row = (id, data) => ({ id, data: () => data });

test("leaderboard sanitizes names and ranks ties consistently", () => {
  const snapshot = {
    docs: [
      row("alpha", { displayName: "A <pilot>", totalPoints: 20 }),
      row("beta", { displayName: "   ", totalPoints: 20 }),
      row("gamma", { displayName: "Maksym", totalPoints: 10 }),
      row("invalid", { displayName: "Bad score", totalPoints: "10" })
    ]
  };
  const entries = buildLeaderboardEntries(snapshot, "beta", 25);
  assert.deepEqual(entries, [
    { rank: 1, displayName: "A pilot", totalPoints: 20, isYou: false },
    { rank: 1, displayName: "Player", totalPoints: 20, isYou: true },
    { rank: 3, displayName: "Maksym", totalPoints: 10, isYou: false }
  ]);
  assert.equal(Object.hasOwn(entries[1], "uid"), false);
});

test("guest rank is estimated without changing the official board", () => {
  const snapshot = { docs: [row("alpha", { displayName: "A", totalPoints: 10 }), row("beta", { displayName: "B", totalPoints: 5 }), row("gamma", { displayName: "C", totalPoints: 5 })] };
  const entries = buildLeaderboardEntries(snapshot, null, 25);
  assert.deepEqual(estimateGuestRank(snapshot, entries, 5), { points: 5, rank: 2, lowerBound: false });
  assert.equal(estimateGuestRank(snapshot, entries, -1), null);
  assert.equal(estimateGuestRank(snapshot, entries, 1000000001), null);
});

test("guest rank reports a lower bound beyond the fetched top 25", () => {
  const snapshot = { docs: Array.from({ length: 25 }, (_, index) => row("player-" + index, { displayName: "Player", totalPoints: 100 - index })) };
  const entries = buildLeaderboardEntries(snapshot, null, 500);
  assert.equal(entries.length, 25);
  assert.deepEqual(estimateGuestRank(snapshot, entries, 50), { points: 50, rank: 26, lowerBound: true });
});