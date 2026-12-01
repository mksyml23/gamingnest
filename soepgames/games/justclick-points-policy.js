// Just Click rank rewards are a policy calculator only. The public JSONBin
// leaderboard is player-submitted and MUST NOT be used to award account points.
// A trusted server-side rank verifier is required before this can mint anything.
export const JUSTCLICK_TIME_BOARDS = Object.freeze(['mode_1', 'mode_5', 'mode_10', 'mode_30', 'mode_60']);

/** Highest rank tier for one time board; tiers never stack. */
export function estimatedJustClickRankReward(place) {
  if (!Number.isSafeInteger(place) || place < 1) return 0;
  if (place === 1) return 20;
  if (place <= 3) return 10;
  if (place <= 5) return 5;
  if (place <= 10) return 3;
  return 0;
}

/** Sum independent time-board estimates, counting only the highest tier per board. */
export function estimatedJustClickBoardRewards(placesByBoard = {}) {
  const rewards = {};
  for (const board of JUSTCLICK_TIME_BOARDS) {
    rewards[board] = estimatedJustClickRankReward(placesByBoard?.[board]);
  }
  return { rewards, total: Object.values(rewards).reduce((sum, points) => sum + points, 0) };
}
