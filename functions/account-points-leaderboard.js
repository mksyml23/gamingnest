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

function estimateGuestRank(snapshot, entries, guestPoints) {
  if (!Number.isSafeInteger(guestPoints) || guestPoints < 0 || guestPoints > 1000000000) return null;
  const rows = Array.isArray(entries) ? entries : [];
  const higherCount = rows.filter(entry => Number.isSafeInteger(entry.totalPoints) && entry.totalPoints > guestPoints).length;
  const documents = snapshot && Array.isArray(snapshot.docs) ? snapshot.docs : [];
  const lastScore = rows.length ? rows[rows.length - 1].totalPoints : null;
  const lowerBound = documents.length >= 25 && Number.isSafeInteger(lastScore) && guestPoints < lastScore;
  return { points: guestPoints, rank: higherCount + 1, lowerBound };
}

module.exports = { buildLeaderboardEntries, estimateGuestRank };