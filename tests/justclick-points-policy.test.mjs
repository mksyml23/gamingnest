import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { estimatedJustClickRankReward, estimatedJustClickBoardRewards, JUSTCLICK_TIME_BOARDS } from '../soepgames/games/justclick-points-policy.js';
import { rewardFor } from '../soepgames/games/game-points-core.js';

test('Just Click rank policy uses one highest tier per time board', () => {
  for (const [place, points] of [[1,20],[2,10],[3,10],[4,5],[5,5],[6,3],[10,3],[11,0]]) {
    assert.equal(estimatedJustClickRankReward(place), points, `place ${place}`);
  }
  for (const invalid of [0,-1,1.5,'1',NaN,Infinity]) assert.equal(estimatedJustClickRankReward(invalid), 0);
  const estimate = estimatedJustClickBoardRewards({ mode_1: 1, mode_5: 3, mode_10: 5, mode_30: 11, mode_60: 10, level: 1, mode_random: 1 });
  assert.deepEqual(estimate, { rewards: { mode_1:20, mode_5:10, mode_10:5, mode_30:0, mode_60:3 }, total:38 });
  assert.deepEqual(JUSTCLICK_TIME_BOARDS, ['mode_1','mode_5','mode_10','mode_30','mode_60']);
});

test('unverified Just Click rank candidates cannot mint guest or account points', () => {
  for (const rank of [1,2,3,4,5,6,10]) assert.equal(rewardFor('justclick', `rank:${rank}`), 0);
  const page = readFileSync(new URL('../soepgames/games/justclick.html', import.meta.url), 'utf8');
  assert.match(page, /Global scores are community-submitted/);
  assert.match(page, /Rank points remain paused until scores can be verified/);
  assert.match(page, /no points are currently credited for these ranks/);
  assert.match(page, /jsonbin\.io/);
});
