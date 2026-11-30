const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(root, 'tests', '.idlegamedev-repeat-build-'));
const files = [
  'scripts/apply-excel-game-controls.py',
  'scripts/apply-idle-quest-reward-dedupe.py',
  'soepgames/games/idlegamedev.html',
  'soepgames/games/stockmarket.html',
];

function ensureParent(file) {
  fs.mkdirSync(path.dirname(path.join(temp, file)), { recursive: true });
}

function fromHead(file) {
  return execFileSync('git', ['show', `HEAD:${file}`], { cwd: root, maxBuffer: 10 * 1024 * 1024 });
}

try {
  for (const file of files) {
    ensureParent(file);
    const contents = file.startsWith('scripts/') ? fs.readFileSync(path.join(root, file)) : fromHead(file);
    fs.writeFileSync(path.join(temp, file), contents);
  }

  const idlePath = path.join(temp, 'soepgames/games/idlegamedev.html');
  const runPatch = (script) => execFileSync('python3', [path.join(temp, 'scripts', script)], { cwd: temp, encoding: 'utf8' });
  const buildPass = () => {
    runPatch('apply-excel-game-controls.py');
    runPatch('apply-idle-quest-reward-dedupe.py');
  };
  buildPass();
  const firstBuild = fs.readFileSync(idlePath);
  buildPass();
  const secondBuild = fs.readFileSync(idlePath);
  assert.deepEqual(secondBuild, firstBuild, 'two consecutive Excel game patch builds must be byte-identical');

  const idle = secondBuild.toString('utf8');
  assert.equal((idle.match(/const startNewStudio =/g) || []).length, 1, 'new-studio logic appears once');
  assert.equal((idle.match(/const resetStudio = async/g) || []).length, 1, 'reset logic appears once');
  assert.equal((idle.match(/GN_EXCEL_IDLE_CONTROLS_V1/g) || []).length, 1, 'stable Excel marker appears once');
  assert.equal((idle.match(/GN_IDLE_QUEST_REWARD_DEDUPE_V1/g) || []).length, 1, 'quest dedupe helper appears once');
  assert.equal((idle.match(/claimedQuestRewards: \[\]/g) || []).length, 2, 'new and reset saves each include a fresh claim ledger');
  console.log('PASS: two consecutive Idle Game Dev build passes are byte-identical and do not duplicate game code.');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
