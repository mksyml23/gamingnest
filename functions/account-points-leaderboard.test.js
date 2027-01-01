"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildLeaderboardEntries } = require("./account-points-leaderboard");

const row = (id, data) => ({ id, data: () => data });

test("leaderboard ranks scores, marks the current player, and strips markup", () => {
  const entries = buildLeaderboardEntries({
    docs: [
      row("u1", { displayName: "A <pilot>", totalPoints: 20 }),
      row("u2", { displayName: "Player Two", totalPoints: 20 }),
      row("u3", { displayName: " ", totalPoints: 10 })
    ]
  }, "u2");

  assert.deepEqual(entries, [
    { rank: 1, displayName: "A pilot", totalPoints: 20, isYou: false },
    { rank: 1, displayName: "Player Two", totalPoints: 20, isYou: true },
    { rank: 3, displayName: "Player", totalPoints: 10, isYou: false }
  ]);
});

test("leaderboard skips invalid points and caps output at 25 rows", () => {
  const docs = [row("bad", { displayName: "Bad", totalPoints: -1 })];
  for (let index = 0; index < 30; index += 1) {
    docs.push(row("u" + index, { displayName: "Player " + index, totalPoints: 100 - index }));
  }
  const entries = buildLeaderboardEntries({ docs }, "u29", 500);
  assert.equal(entries.length, 25);
  assert.equal(entries.some(entry => entry.isYou), false);
  assert.equal(entries[0].rank, 1);
});