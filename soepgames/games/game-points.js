import { auth, firestore } from './firebase-app.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import { collection, getDocs, limit, orderBy, query, where } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js';
import { rewardFor, sanitizeWorld, collectSaveEvents, SPACE_LEVEL_POINTS, sortLeaderboard } from './game-points-core.js';

const functions = getFunctions(auth.app, 'europe-west1');
const claimGamePoint = httpsCallable(functions, 'claimGamePoint');
const submitParcourScoreCall = httpsCallable(functions, 'submitParcourScore');

let currentUser = null;
const pendingStarts = new Set();
function award(game, event) {
  if (!currentUser || !rewardFor(game, event)) return Promise.resolve(false);
  return claimGamePoint({ game, event }).then(result => !!result.data?.awarded)
    .catch(error => { console.warn('[GamingNest points] trusted award endpoint unavailable; points were not saved', error); return false; });
}
function markGameStarted(game) { pendingStarts.add(game); if (currentUser) return award(game, 'start'); return Promise.resolve(false); }
function completeParcourWorld(world, time, previousBest) {
  const w = sanitizeWorld(world), seconds = Number(time), best = Number(previousBest);
  if (!w || !Number.isFinite(seconds) || seconds <= 0) return false;
  award('parcour', `world:${w}`);
  if (!Number.isFinite(best) || best <= 0 || seconds < best) award('parcour', `best:${w}:${Math.round(seconds * 1000)}`);
  return true;
}
async function submitParcourScore(name, time, difficulty, world) {
  const w = sanitizeWorld(world);
  const seconds = typeof time === 'number' ? time : Number(String(time).replace(/[^\d.]/g, ''));
  if (!currentUser || !w || !Number.isFinite(seconds) || seconds < 1 || seconds > 86400) return false;
  try {
    const result = await submitParcourScoreCall({ worldIndex: w, timeSeconds: seconds, difficulty: String(difficulty || 'Normal') });
    return !!result.data?.accepted;
  } catch (error) {
    console.warn('[Parcour leaderboard] trusted score endpoint unavailable; score was not saved', error);
    return false;
  }
}
async function getParcourScores(world) {
  const w=sanitizeWorld(world);
  try {
    const ref=collection(firestore,'parcourLeaderboard');
    const q=w ? query(ref,where('worldIndex','==',w),limit(200)) : query(ref,orderBy('timeSeconds','asc'),limit(200));
    const snap=await getDocs(q);
    return snap.docs.map(d=>d.data()).filter(x=>!w||Number(x.worldIndex)===w)
      .map(x=>({name:x.name,time:Number(x.timeSeconds),world:x.world,difficulty:x.difficulty}))
      .sort((a,b)=>a.time-b.time||String(a.name).localeCompare(String(b.name)));
  } catch(error) { console.warn('[Parcour leaderboard] public read unavailable',error); return null; }
}
function parse(raw) { try { return raw ? JSON.parse(raw) : null; } catch { return null; } }
function monitorSave(key, oldRaw, newRaw) {
  const before=parse(oldRaw), after=parse(newRaw);
  // First-time save writes are intentionally not retroactively rewarded.
  for (const item of collectSaveEvents(key, before, after)) award(item.game, item.event);
}
try {
  const original=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value) {
    const old=this===localStorage?this.getItem(key):null, result=original.call(this,key,value);
    if(this===localStorage && ['neonBreachExp','gamedev_empire_save','marketflip_save','astroBirdHighScore'].includes(String(key))) monitorSave(String(key),old,String(value));
    return result;
  };
} catch(error) { console.warn('[GamingNest points] save observation unavailable',error); }
onAuthStateChanged(auth,user=>{ currentUser=user; if(user) for(const game of pendingStarts) award(game,'start'); });
window.GamingNestPoints={award,markGameStarted,completeParcourWorld,submitParcourScore,getParcourScores,SPACE_LEVEL_POINTS};
export { award, markGameStarted, completeParcourWorld, submitParcourScore, getParcourScores, sortLeaderboard };
