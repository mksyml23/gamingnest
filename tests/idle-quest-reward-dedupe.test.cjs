const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const idlePath = path.join(root, 'soepgames/games/idlegamedev.html');
const marketPath = path.join(root, 'soepgames/games/stockmarket.html');
const idle = fs.readFileSync(idlePath, 'utf8');
const market = fs.readFileSync(marketPath, 'utf8');
const marker = '// GN_IDLE_QUEST_REWARD_DEDUPE_V1';
assert.equal(idle.split(marker).length - 1, 1, 'dedupe helper must be installed exactly once');
assert.match(idle, /claimedQuestRewards: claimedQuestRewardsRef\.current/);
assert.match(
  idle,
  /claimedQuestRewards: claimedQuestRewardsRef\.current,\n\s+upgrades, research, gameFeatures, releasedGames, quests, tutorialState, studioName, gameName, competitors\n/,
  'quest patch preserves the marker expected by the Excel build patcher',
);
assert.match(idle, /savedQuests\.filter\(\(q\) => q\.completed\)/, 'legacy completed quests migrate into claim ledger');
assert.equal((idle.match(/claimedQuestRewards: \[\]/g) || []).length, 2, 'new studio and reset start with a fresh ledger');
assert.equal((idle.match(/const startNewStudio =/g) || []).length, 1, 'repeat builds must not duplicate new-studio logic');
assert.equal((idle.match(/const resetStudio = async/g) || []).length, 1, 'repeat builds must not duplicate reset logic');
assert.equal((idle.match(/GN_EXCEL_IDLE_CONTROLS_V1/g) || []).length, 1, 'stable Excel game-controls marker appears once');

const start = idle.indexOf('  const claimQuestRewardOnce =');
const end = idle.indexOf('  reactExports.useEffect(() => {', start);
assert(start >= 0 && end > start, 'reward claim helper is present');
const helperSource = idle.slice(start, end);
let save = {
  money: 1000, totalEarned: 1000, studioName: 'Mock QA Studio',
  quests: [{ id: 'q2', title: 'First Release', target: 1, current: 0, reward: 1000, type: 'games', completed: false }],
  releasedGames: [], claimedQuestRewards: []
};
const storage = new Map([['gamedev_empire_save', JSON.stringify(save)]]);
const localStorage = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
const notifications = [];
const cloudWrites = [];
const stateRef = { current: structuredClone(save) };
const claimedQuestRewardsRef = { current: [] };
let money = 1000;
const setMoney = (value) => { money = value; stateRef.current.money = value; };
const window = { saveGameData: (key, value) => { cloudWrites.push([key, structuredClone(value)]); return Promise.resolve(); } };
const addNotification = (text) => notifications.push(text);
const formatMoney = (value) => `€${value}`;
const runHelper = new Function('stateRef', 'claimedQuestRewardsRef', 'money', 'localStorage', 'setMoney', 'window', 'addNotification', 'formatMoney', 'console', `${helperSource}; return claimQuestRewardOnce;`);
const claim = runHelper(stateRef, claimedQuestRewardsRef, money, localStorage, setMoney, window, addNotification, formatMoney, console);
const quest = stateRef.current.quests[0];
assert.equal(claim(quest, 1), true, 'first completion grants reward');
assert.equal(claim(quest, 1), false, 'React updater replay is rejected');
assert.equal(money, 2000, '€1,000 is granted once');
assert.equal(notifications.length, 1, 'completion notification is emitted once');
let persisted = JSON.parse(localStorage.getItem('gamedev_empire_save'));
assert.deepEqual(persisted.claimedQuestRewards, ['q2']);
assert.equal(persisted.quests[0].completed, true);
assert.equal(persisted.money, 2000);
assert.equal(cloudWrites.length, 1, 'same durable claim is mirrored to cloud');

// Simulate reload from the just-written local account save, then replay the quest effect.
save = structuredClone(persisted);
const reloadRef = { current: structuredClone(save) };
const reloadClaims = { current: [...new Set([...save.claimedQuestRewards, ...save.quests.filter((q) => q.completed).map((q) => q.id)])] };
let reloadedMoney = save.money;
const reloadClaim = runHelper(reloadRef, reloadClaims, reloadedMoney, localStorage, (value) => { reloadedMoney = value; }, window, addNotification, formatMoney, console);
assert.equal(reloadClaim(save.quests[0], 1), false, 'reload cannot claim completed quest again');
assert.equal(reloadedMoney, 2000);
assert.equal(notifications.length, 1);

// Marketflip reset archives before overwriting live state and blocks saves until load completes.
assert.match(market, /marketFlipSaveReady = false/);
assert.match(market, /marketFlipSaveReady = true/);
const archiveAt = market.indexOf('localStorage.setItem(`marketflip_archive_${stamp}`');
const resetAt = market.indexOf('cash = 10000;', archiveAt);
assert(archiveAt >= 0 && resetAt > archiveAt, 'Marketflip archives before resetting cash');
assert(market.includes('The cloud archive could not be confirmed. Your device archive is safe; reset was cancelled'), 'Marketflip cancels reset if cloud archive fails');
console.log('PASS: First Release reward, updater replay, reload persistence, legacy claims, idle reset ledger, Marketflip archive/reset guards.');
