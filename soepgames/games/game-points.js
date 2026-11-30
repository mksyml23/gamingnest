import { auth, firestore } from './firebase-app.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import { collection, doc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, where } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';
import { rewardFor, sanitizeWorld, collectSaveEvents, SPACE_LEVEL_POINTS, applyUniqueAward, sortLeaderboard } from './game-points-core.js';

let currentUser = null;
const pendingStarts = new Set();
const safeId = value => String(value).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 140);
function award(game, event) {
  const points = rewardFor(game, event), user = currentUser;
  if (!user || !points) return Promise.resolve(false); // guests earn no account-bound points
  const eventRef = doc(firestore, 'users', user.uid, 'gamePoints', safeId(`${game}_${event}`));
  const summaryRef = doc(firestore, 'users', user.uid, 'gamePoints', 'summary');
  const leaderboardRef = doc(firestore, 'pointsLeaderboard', user.uid);
  const displayName = String(user.displayName || user.email?.split('@')[0] || 'Player').replace(/[<>]/g, '').slice(0, 24);
  return applyUniqueAward({runTransaction, db:firestore, eventRef, summaryRef, leaderboardRef, points, payload:{game,event}, displayName, timestamp:serverTimestamp})
    .catch(error => { console.warn('[GamingNest points] award not saved; preview rules/backend may not be configured', error); return false; });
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
  const user=currentUser, w=sanitizeWorld(world), seconds=typeof time==='number'?time:Number(String(time).replace(/[^\d.]/g,''));
  if (!user || !w || !Number.isFinite(seconds) || seconds<=0 || seconds>86400) return false;
  const ref=doc(firestore,'parcourLeaderboard',`${user.uid}_w${w}`);
  try { return await runTransaction(firestore, async tx => {
    const old=await tx.get(ref); if(old.exists() && Number(old.data().timeSeconds)<=seconds) return true;
    tx.set(ref,{uid:user.uid,name:String(name||user.displayName||user.email?.split('@')[0]||'Player').replace(/[<>]/g,'').slice(0,24),world:`World ${w}`,worldIndex:w,timeSeconds:seconds,time:seconds,difficulty:String(difficulty||'Normal').slice(0,20),updatedAt:serverTimestamp()}); return true;
  }); } catch(error) { console.warn('[Parcour leaderboard] score not saved; preview rules/backend may not be configured',error); return false; }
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
