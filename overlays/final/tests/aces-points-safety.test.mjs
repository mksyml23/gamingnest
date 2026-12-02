import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const server = require('../functions/points-core.js');
const releaseBundle = await readFile(new URL('../soepgames/games/aces-assets/assets/game-bundle.mjs', import.meta.url), 'utf8');
const browserCoreText = await readFile(new URL('../soepgames/games/game-points-core.js', import.meta.url), 'utf8');
const { newAcesArchetypeEvent, rewardFor: browserRewardFor } = await import(
  `data:text/javascript;base64,${Buffer.from(browserCoreText).toString('base64')}`
);

class MemoryDb {
  constructor() { this.docs = new Map(); }
  doc(path) { return { path }; }
  async runTransaction(callback) {
    const writes = [];
    const tx = {
      get: async ref => {
        const value = this.docs.get(ref.path);
        return { exists: value !== undefined, data: () => value };
      },
      create: (ref, value) => writes.push({ kind: 'create', ref, value }),
      set: (ref, value) => writes.push({ kind: 'set', ref, value })
    };
    const result = await callback(tx);
    for (const write of writes) {
      if (write.kind === 'create' && this.docs.has(write.ref.path)) throw new Error('already exists');
      this.docs.set(write.ref.path, write.value);
    }
    return result;
  }
}
const timestamp = () => 'server-time';

function actualArchetypes() {
  // The current page is a pinned React release, not the older standalone HTML.
  const catalog = releaseBundle.match(/Bi=\[(.*?)\],Po=/);
  assert.ok(catalog, 'current React ACES archetype catalog should exist');
  return [...catalog[1].matchAll(/id:"([^"]+)"/g)].map(match => match[1]);
}

test('all 25 ACES archetypes produce the same allowed 5-point event in browser and server', () => {
  const archetypes = actualArchetypes();
  assert.equal(archetypes.length, 25);
  const events = archetypes.map(archetype => newAcesArchetypeEvent([], archetype));
  assert.equal(new Set(events).size, 25);
  for (const event of events) {
    assert.equal(browserRewardFor('aces', event), 5, event);
    assert.equal(server.rewardFor('aces', event), 5, event);
  }
});

test('a locally or cloud-saved unlock is not eligible again after reload or on replay', () => {
  const unlocks = [];
  const event = newAcesArchetypeEvent(unlocks, 'THE SURVIVOR');
  assert.equal(event, 'archetype:the-survivor');
  unlocks.push('THE SURVIVOR'); // ACES writes the unlock before scheduling its claim.
  const reloadedUnlocks = JSON.parse(JSON.stringify(unlocks));
  assert.equal(newAcesArchetypeEvent(reloadedUnlocks, 'THE SURVIVOR'), null);
  assert.equal(newAcesArchetypeEvent([...reloadedUnlocks, 'THE SURVIVOR'], 'THE SURVIVOR'), null);
  assert.equal(newAcesArchetypeEvent(['the survivor'], 'THE SURVIVOR'), null);
  assert.equal(newAcesArchetypeEvent([], 'not a real archetype'), null);
});

test('current React ACES release gates points on a newly unlocked archetype', () => {
  const anchor = 'Rr=N1(Nr),hh=fx(Nr),priorUnlocks=ox(),mh=dx(Rr.archetype);';
  const start = releaseBundle.indexOf(anchor);
  assert.ok(start >= 0, 'current unlock calculation should be present');
  const end = releaseBundle.indexOf('Se(!hh||!mh)', start);
  assert.ok(end > start, 'unlock state update should follow the point callback');
  const branch = releaseBundle.slice(start, end);
  assert.match(branch, /if\(mh\)\{const archetypeEvent=window\.GamingNestPoints\?\.newAcesArchetypeEvent\(priorUnlocks,Rr\.archetype\);if\(archetypeEvent\)window\.GamingNestPoints\?\.award\("aces",archetypeEvent\)\}/);
  assert.equal((releaseBundle.match(/newAcesArchetypeEvent\(priorUnlocks,Rr\.archetype\)/g) || []).length, 1);
});

test('privileged ledger persistence deduplicates an ACES event', async () => {
  const db = new MemoryDb();
  const input = { db, uid: 'test-user', game: 'aces', event: 'archetype:the-survivor', timestamp };
  assert.deepEqual(await server.awardOnce(input), { awarded: true, totalPoints: 5 });
  assert.deepEqual(await server.awardOnce(input), { awarded: false, totalPoints: 5 });
  assert.equal(db.docs.get('users/test-user/gamePoints/summary').totalPoints, 5);
});

test('Bits balances are not treated as trustworthy point events', () => {
  for (const event of ['bits:50', 'bits:500', 'bits:5000']) {
    assert.equal(browserRewardFor('aces', event), 0);
    assert.equal(server.rewardFor('aces', event), 0);
  }
});
