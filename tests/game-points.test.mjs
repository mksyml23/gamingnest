import test from 'node:test';
import assert from 'node:assert/strict';
import { rewardFor, sanitizeWorld, completedQuestIds, marketProfit, collectSaveEvents, applyUniqueAward, sortLeaderboard, SPACE_LEVEL_POINTS } from '../soepgames/games/game-points-core.js';

test('workbook reward catalog is exact and rejects malformed events',()=>{
  assert.equal(rewardFor('neon-breach','start'),1); assert.equal(rewardFor('neon-breach','award:a1'),5); assert.equal(rewardFor('neon-breach','kernel:k1'),5);
  assert.equal(rewardFor('parcour','start'),1); assert.equal(rewardFor('parcour','world:8'),10); assert.equal(rewardFor('parcour','best:8:25123'),10);
  assert.equal(rewardFor('tag','start'),1); assert.equal(rewardFor('strikezone','start'),1);
  assert.deepEqual(SPACE_LEVEL_POINTS,{3:2,5:3,10:5,15:10,20:15,25:20,50:30,100:50});
  for(const [level,points] of Object.entries(SPACE_LEVEL_POINTS)) assert.equal(rewardFor('spacejumper',`level:${level}`),points);
  assert.equal(rewardFor('idlegamedev','quest:q1'),5); assert.equal(rewardFor('idlegamedev','legacy:u1'),5); assert.equal(rewardFor('stockmarket','profit:3'),3);
  assert.equal(rewardFor('neon-breach','award:forged payload'),0); assert.equal(rewardFor('parcour','best:8'),0); assert.equal(rewardFor('stockmarket','profit:0'),0);
});
test('world, quest and market calculations handle invalid inputs',()=>{
  assert.equal(sanitizeWorld('World 12'),12); assert.equal(sanitizeWorld(0),null); assert.equal(sanitizeWorld(101),null);
  assert.deepEqual(completedQuestIds([{id:'a',done:true},{id:'b',status:'active'},{title:'Q',claimed:true}]),['a','Q']);
  assert.equal(marketProfit({cash:12000,bank:{savings:500,loan:200}}),2300); assert.equal(marketProfit({cash:'n/a'}),0);
});
test('idempotent transaction increments only the current UID and public leaderboard row once',async()=>{
  const store=new Map(), writes=[];
  const runTransaction=async(_db,fn)=>fn({get:async ref=>({exists:()=>store.has(ref),data:()=>store.get(ref)}),set:(ref,value,opts)=>{writes.push(ref);store.set(ref,opts?.merge?{...store.get(ref),...value}:value)}});
  async function award(uid){return applyUniqueAward({runTransaction,db:{},eventRef:`users/${uid}/gamePoints/neon_award_a1`,summaryRef:`users/${uid}/gamePoints/summary`,leaderboardRef:`pointsLeaderboard/${uid}`,points:5,payload:{game:'neon-breach',event:'award:a1'},displayName:uid,timestamp:()=>1});}
  assert.equal(await award('u1'),true); assert.equal(await award('u1'),false); assert.equal(await award('u2'),true);
  assert.equal(store.get('users/u1/gamePoints/summary').totalPoints,5); assert.equal(store.get('users/u2/gamePoints/summary').totalPoints,5);
  assert.equal(store.get('pointsLeaderboard/u1').displayName,'u1'); assert.equal(store.get('pointsLeaderboard/u2').totalPoints,5);
  assert.equal(writes.filter(x=>x==='users/u1/gamePoints/summary').length,1);
});
test('transaction/API failures reject rather than silently claim a save',async()=>{
  await assert.rejects(()=>applyUniqueAward({runTransaction:async()=>{throw new Error('permission-denied')},db:{},eventRef:'e',summaryRef:'s',leaderboardRef:'l',points:1,payload:{},displayName:'Player',timestamp:()=>1}),/permission-denied/);
});
test('leaderboard is descending, stable for ties, and input is not mutated',()=>{
  const input=[{uid:'b',displayName:'Bee',totalPoints:4},{uid:'a',displayName:'Able',totalPoints:4},{uid:'c',displayName:'Cat',totalPoints:9}];
  assert.deepEqual(sortLeaderboard(input).map(x=>x.uid),['c','a','b']); assert.equal(input[0].uid,'b');
});

test('save event hooks detect only newly earned Neon and Idle Game events',()=>{
  assert.deepEqual(collectSaveEvents('neonBreachExp',{achievements:['a1'],coreNodes:['k1']},{achievements:['a1','a2'],coreNodes:['k1','k2']}),[
    {game:'neon-breach',event:'award:a2'},{game:'neon-breach',event:'kernel:k2'}
  ]);
  assert.deepEqual(collectSaveEvents('gamedev_empire_save',{quests:[{id:'q1',done:true}],rebirthUpgrades:[{id:'speed',level:2}]},{quests:[{id:'q1',done:true},{id:'q2',status:'complete'}],rebirthUpgrades:[{id:'speed',level:4}]}),[
    {game:'idlegamedev',event:'quest:q2'},{game:'idlegamedev',event:'legacy:speed:3'},{game:'idlegamedev',event:'legacy:speed:4'}
  ]);
  assert.deepEqual(collectSaveEvents('neonBreachExp',null,{achievements:['old']}),[]);
});
test('Space Jumper awards each newly crossed configured score milestone once',()=>{
  assert.deepEqual(collectSaveEvents('astroBirdHighScore',2,6),[
    {game:'spacejumper',event:'level:3'},{game:'spacejumper',event:'level:5'}
  ]);
  assert.deepEqual(collectSaveEvents('astroBirdHighScore',6,4),[]);
});
test('stock-market profit awards only newly crossed $1k milestones',()=>{
  assert.deepEqual(collectSaveEvents('marketflip_save',{cash:11000},{cash:13500}),[{game:'stockmarket',event:'profit:2'},{game:'stockmarket',event:'profit:3'}]);
});
test('Parcour world sanitization rejects spoofed and out-of-range values',()=>{
  assert.equal(sanitizeWorld('World 3'),3); assert.equal(sanitizeWorld('3'),3); assert.equal(sanitizeWorld('World 101'),null); assert.equal(sanitizeWorld('9abc'),null);
  assert.equal(rewardFor('parcour','world:101'),0); assert.equal(rewardFor('parcour','best:3:99999999999'),0);
});
