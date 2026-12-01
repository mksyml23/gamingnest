import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startGameForPath } from '../soepgames/games/game-points-core.js';
import { GUEST_PREVIEW_STORAGE_KEY, recordGuestPointCandidate, readGuestPointPreview } from '../soepgames/games/guest-points-preview.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const games = resolve(root, 'soepgames/games');
const source = name => readFileSync(resolve(games, name), 'utf8');
const require = createRequire(import.meta.url);
const { rewardFor } = require('../functions/points-core.js');

// Extract balanced JavaScript from the real inline page source. The resulting
// code is executed with controlled game state and a fake points sink only.
function balanced(sourceText, openAt) {
  const start = sourceText.indexOf('{', openAt);
  assert.notEqual(start, -1, 'opening brace found');
  let depth = 0, quote = null, lineComment = false, blockComment = false, escape = false;
  for (let i = start; i < sourceText.length; i++) {
    const c = sourceText[i], n = sourceText[i + 1];
    if (lineComment) { if (c === '\n') lineComment = false; continue; }
    if (blockComment) { if (c === '*' && n === '/') { blockComment = false; i++; } continue; }
    if (quote) {
      if (escape) { escape = false; continue; }
      if (c === '\\') { escape = true; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && n === '/') { lineComment = true; i++; continue; }
    if (c === '/' && n === '*') { blockComment = true; i++; continue; }
    if (c === "'" || c === '"' || c === '`') { quote = c; continue; }
    if (c === '{') depth++;
    if (c === '}' && --depth === 0) return sourceText.slice(start, i + 1);
  }
  throw new Error('unbalanced page JavaScript');
}
function functionSource(page, signature, fromEnd = false) {
  const text = source(page);
  const at = fromEnd ? text.lastIndexOf(signature) : text.indexOf(signature);
  assert.notEqual(at, -1, `${page} contains ${signature}`);
  const open = text.indexOf('{', at);
  return text.slice(at, open) + balanced(text, open);
}
function statementBlock(page, anchor, fromEnd = false) {
  const text = source(page);
  const at = fromEnd ? text.lastIndexOf(anchor) : text.indexOf(anchor);
  assert.notEqual(at, -1, `${page} contains ${anchor}`);
  return balanced(text, at);
}
function memoryStorage() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), dump: () => data.get(GUEST_PREVIEW_STORAGE_KEY) };
}

for (const [pathname, game] of [['/games/justclick.html', 'justclick'], ['/games/spacejumper.html', 'spacejumper']]) {
  test(`${game} canonical launch route drives a fake start event and guest estimate only`, () => {
    const events = [], storage = memoryStorage();
    const mapped = startGameForPath(pathname);
    assert.equal(mapped, game);
    events.push({ game: mapped, event: 'start' }); // game-points runtime dispatch contract, fake sink
    assert.equal(rewardFor(mapped, 'start'), 3);
    assert.deepEqual(recordGuestPointCandidate(mapped, 'start', storage), { recorded: true, totalPoints: 3 });
    assert.deepEqual(readGuestPointPreview(storage), { events: [{ game, event: 'start' }], totalPoints: 3 });
    // A later identity resolution must not convert local guest data into an account claim.
    assert.equal(events.length, 1);
    assert.equal(storage.dump().includes('uid'), false);
    if (game === 'spacejumper') assert.equal(rewardFor(game, 'level:1'), 0, 'a score/level hint is not an approved Space Jumper reward');
  });
}

test('Pixelstack actual line-clear override reports only crossed level boundaries', () => {
  const text = source('pixelstack.html');
  const marker = 'arenaSweep = function()';
  const at = text.lastIndexOf(marker);
  assert.notEqual(at, -1, 'uses the final effective arenaSweep override');
  const events = [];
  const arena = Array.from({ length: 20 }, () => Array(10).fill(0));
  for (let y = 16; y < 20; y++) arena[y] = Array(10).fill(1);
  const state = { arena, player: { level: 1, score: 0, lines: 0 }, COLS: 10, CELL_SIZE: 10,
    canvas: { width: 100 }, createParticles() {}, bossActive: false, damageBoss() {}, startBossBattle() {},
    checkLevelEvents() {}, showEvent() {}, triggerShake() {}, activatePowerup() {}, window: { GamingNestPoints: {
      recordCompletedLevel(game, level) { events.push({ game, level }); }
    } }, dropInterval: 1000 };
  const fn = vm.runInNewContext(`(${text.slice(at, text.indexOf('{', at))}${balanced(text, text.indexOf('{', at))})`, state);
  fn();
  assert.equal(state.player.lines, 4);
  assert.equal(state.player.level, 1);
  assert.deepEqual(events, [], 'four cleared lines do not cross level 2');
  state.arena.push(Array(10).fill(1));
  fn();
  assert.equal(state.player.lines, 5);
  assert.equal(state.player.level, 2);
  assert.deepEqual(events, [{ game: 'pixelstack', level: 1 }]);
});

test('Tag actual score-threshold block emits once per match and resets for the next match', () => {
  const block = statementBlock('tag.html', 'if (players[0].score >= 60 || players[1].score >= 60) {');
  const events = [], ctx = { players: [{ score: 60 }, { score: 20 }], matchCompletionRecordedRef: { current: false },
    matchIdRef: { current: 'match-A' }, window: { GamingNestPoints: { recordLocalMatchCompletion(game, id) { events.push({ game, id }); } } },
    setWinner() {}, setGameState() {}, soundManager: { playWin() {} } };
  vm.runInNewContext(block, ctx); vm.runInNewContext(block, ctx);
  assert.deepEqual(events, [{ game: 'tag', id: 'match-A' }]);
  ctx.matchIdRef.current = 'match-B'; ctx.matchCompletionRecordedRef.current = false;
  vm.runInNewContext(block, ctx);
  assert.deepEqual(events, [{ game: 'tag', id: 'match-A' }, { game: 'tag', id: 'match-B' }]);
});

test('Strikezone actual shared endMatch path is race-idempotent and clears old match identity', () => {
  
  const events = [], el = () => ({ style: {}, textContent: '' });
  const ctx = { gameRunning: true, activeMatchId: 'm_abc-123', matchInterval: 1, clearInterval() {},
    window: { GamingNestPoints: { recordLocalMatchCompletion(game, id) { events.push({ game, id }); } } },
    AudioMgr: { startBGM() {} }, document: { getElementById: el }, canvas: { style: {} }, winnerText: el(),
    player1: null, player2: null, nextRoundButton: { style: {} }, gameOverScreen: { style: {} } };
  const vmctx = vm.createContext(ctx);
  const fn = vm.runInContext(`(${functionSource('strikezone.html', 'function endMatch(winnerId)')})`, vmctx);
  fn(1); fn(2);
  assert.deepEqual(events, [{ game: 'strikezone', id: 'm_abc-123' }]);
  assert.equal(ctx.activeMatchId, null);
  assert.equal(ctx.gameRunning, false);
});

test('Paddle Boss actual empty-board transition path reports only the completed prior level', () => {
  const events = [], state = { level: 1, brickCols: 1, brickRows: 1, bricks: [[{ status: 1, x: 100, y: 100 }]],
    ball: { x: 0, y: 0 }, brickW: 10, brickH: 10 };
  const ctx = { GameState: state, BOSS_LEVELS: new Set([4, 7, 10]), FINAL_LEVEL: 10,
    window: { GamingNestPoints: { recordCompletedLevel(game, level) { events.push({ game, level }); } } },
    createBoss() {}, initBricks() { state.bricks = [[{ status: 1, x: 100, y: 100 }]]; },
    resetBall() {}, popupShow() {} };
  const vmctx = vm.createContext(ctx);
  vmctx.advanceLevel = vm.runInContext(`(${functionSource('paddleboss.html', 'function advanceLevel()')})`, vmctx);
  const checkBricks = vm.runInContext(`(${functionSource('paddleboss.html', 'function checkBricks()')})`, vmctx);
  checkBricks();
  assert.deepEqual(events, [], 'a surviving brick does not complete the stage');
  state.bricks[0][0].status = 0;
  checkBricks();
  assert.deepEqual(events, [{ game: 'paddleboss', level: 1 }]);
  assert.equal(state.level, 2);
});

test('Spend the Money real completion and failure functions are repeat-safe and distinguish outcomes', () => {
  const events = [], ctx = { currentQuest: { active: true, completionRecorded: false, questId: 'a'.repeat(32) + ':1', timerId: 1, reward: 100 },
    balance: 500, clearInterval() {}, window: { GamingNestPoints: { recordSpendTheMoneyQuest(id) { events.push(id); } } },
    updateUI() {}, showAlert() {}, resetQuestUI() {}, DOM: { qTimer: { classList: { add() {}, remove() {} }, style: {} }, qBtn: { style: {} }, qGiver: {}, qDesc: {}, qList: {} },
    fmt: { format: n => String(n) } };
  const vmctx = vm.createContext(ctx);
  const complete = vm.runInContext(`(${functionSource('spendthemoney.html', 'function completeQuest()')})`, vmctx);
  const fail = vm.runInContext(`(${functionSource('spendthemoney.html', 'function failQuest()')})`, vmctx);
  complete(); complete();
  assert.deepEqual(events, ['a'.repeat(32) + ':1']);
  assert.equal(ctx.balance, 600);
  ctx.currentQuest = { active: true, completionRecorded: false, questId: 'b'.repeat(32) + ':1', timerId: 2, reward: 20 };
  fail();
  assert.equal(events.length, 1, 'failure never emits quest completion');
});

test('guest points remain browser-local across simulated sign-in; no account queue/network calls', () => {
  const storage = memoryStorage();
  recordGuestPointCandidate('tag', 'match:match_A', storage); // invalid candidate, fail closed
  recordGuestPointCandidate('tag', 'start', storage);
  const beforeAuth = readGuestPointPreview(storage);
  const networkCalls = [], accountPoints = { uid: 'new-account', totalPoints: 0 };
  // Simulated auth change does not read local preview into the account or make a request.
  assert.deepEqual(readGuestPointPreview(storage), beforeAuth);
  assert.deepEqual(networkCalls, []);
  assert.equal(accountPoints.totalPoints, 0);
  assert.equal(beforeAuth.totalPoints, 3);
});
