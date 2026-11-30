import test from 'node:test';
import assert from 'node:assert/strict';
import { rewardFor, sanitizeWorld, completedQuestIds, marketProfit, applyUniqueAward, SPACE_LEVEL_POINTS } from '../soepgames/games/game-points-core.js';

test('reward catalog grants exactly the requested values and rejects unknown events',()=>{
  assert.equal(rewardFor('neon-breach','start'),1);assert.equal(rewardFor('neon-breach','award:c1'),5);assert.equal(rewardFor('neon-breach','kernel:k1'),5);
  assert.equal(rewardFor('parcour','world:8'),10);assert.equal(rewardFor('parcour','best:8'),10);assert.equal(rewardFor('tag','start'),1);assert.equal(rewardFor('strikezone','start'),1);
  assert.deepEqual(SPACE_LEVEL_POINTS,{3:2,5:3,10:5,15:10,20:15,25:20,50:30,100:50});
  for(const [level,points] of Object.entries(SPACE_LEVEL_POINTS))assert.equal(rewardFor('spacejumper',`level:${level}`),points);
  assert.equal(rewardFor('idlegamedev','quest:q1'),5);assert.equal(rewardFor('idlegamedev','legacy:u1'),5);assert.equal(rewardFor('stockmarket','profit:3'),3);
  assert.equal(rewardFor('neon-breach','award:forged payload'),0);assert.equal(rewardFor('stockmarket','profit:0'),0);
});
test('world parsing, quest extraction and liquid market profit are bounded',()=>{
  assert.equal(sanitizeWorld('World 12'),12);assert.equal(sanitizeWorld(0),null);assert.equal(sanitizeWorld(101),null);
  assert.deepEqual(completedQuestIds([{id:'a',done:true},{id:'b',status:'active'},{title:'Q',claimed:true}]),['a','Q']);
  assert.equal(marketProfit({cash:12000,bank:{savings:500,loan:200}}),2300);
});
test('mock transaction writes each reward once and maintains aggregate',async()=>{
  const store=new Map([['summary',{totalPoints:4}]]);let clock=0;
  const runTransaction=async(_db,fn)=>fn({get:async ref=>({exists:()=>store.has(ref),data:()=>store.get(ref)}),set:(ref,value,opts)=>{store.set(ref,opts?.merge?{...store.get(ref),...value}:value)}});
  const input={runTransaction,db:{},eventRef:'event_neon_award_c1',summaryRef:'summary',points:5,payload:{game:'neon-breach',event:'award:c1'},timestamp:()=>++clock};
  assert.equal(await applyUniqueAward(input),true);assert.equal(store.get('summary').totalPoints,9);
  assert.equal(await applyUniqueAward(input),false);assert.equal(store.get('summary').totalPoints,9);
});
