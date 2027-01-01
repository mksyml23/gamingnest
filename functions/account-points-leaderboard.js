"use strict";

function buildLeaderboardEntries(snapshot, currentUid, requestedLimit = 25) {
  const docs = snapshot && Array.isArray(snapshot.docs) ? snapshot.docs : [];
  const limit = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 25) : 25;
  const rows = [];
  let previousPoints = null;
  let rank = 0;

  for (const doc of docs) {
    if (!doc || typeof doc.id !== "string" || typeof doc.data !== "function") continue;
    const data = doc.data() || {};
    const totalPoints = data.totalPoints;
    if (!Number.isSafeInteger(totalPoints) || totalPoints < 0) continue;
    if (rows.length === 0 || totalPoints !== previousPoints) rank = rows.length + 1;
    const rawName = typeof data.displayName === "string" ? data.displayName : "";
    const displayName = rawName.replaceAll("<", "").replaceAll(">", "").trim().slice(0, 24) || "Player";
    rows.push({ rank, displayName, totalPoints, isYou: doc.id === currentUid });
    previousPoints = totalPoints;
    if (rows.length >= limit) break;
  }

  return rows;
}

module.exports = { buildLeaderboardEntries };