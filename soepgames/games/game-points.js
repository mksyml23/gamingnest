import { auth, firestore } from './firebase-app.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import { collection, doc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';
import { rewardFor, sanitizeWorld, completedQuestIds, marketProfit, SPACE_LEVEL_POINTS, applyUniqueAward } from './game-points-core.js';

let currentUser = null;
const pendingStarts = new Set();
const docId = s => String(s).replace(/[^A-Za-z0-9_-]/g,'_').slice(0,140);
function award(game,event) {
  const points = rewardFor(game,event), user = currentUser;
  if (!user || !points) return Promise.resolve(false);
  const eid = docId(`${game}:${event}`), eventRef = doc(firestore,'users',user.uid,'gamePoints','events',eid);
  const summaryRef = doc(firestore,'users',user.uid,'gamePoints','summary');
  return applyUniqueAward({runTransaction, db:firestore, eventRef, summaryRef, points, payload:{game,event}, timestamp:serverTimestamp})
    .catch(e=>{console.warn('[GamingNest points] write unavailable; no server rule/config may be deployed',e);return false;});
}
function markGameStarted(game) { pendingStarts.add(game); if(currentUser) award(game,'start'); }
function completeParcourWorld(world,time) { const w=sanitizeWorld(world); if(!w)return false; award('parcour',`world:${w}`); award('parcour',`best:${w}`); return true; }
onAuthStateChanged(auth,user=>{currentUser=user;if(user) for(const game of pendingStarts) award(game,'start');});

async function submitParcourScore(name,time,difficulty,world) {
  const user=currentUser, w=sanitizeWorld(world), seconds=typeof time==='number'?time:Number(String(time).replace(/[^\d.]/g,''));
  if(!user||!w||!Number.isFinite(seconds)||seconds<=0||seconds>86400) return false;
  const ref=doc(firestore,'parcourLeaderboard',`${user.uid}_w${w}`);
  try { return await runTransaction(firestore,async tx=>{ const old=await tx.get(ref); if(old.exists()&&Number(old.data().timeSeconds)<=seconds)return true;
    tx.set(ref,{uid:user.uid,name:String(name||user.displayName||user.email?.split('@')[0]||'Player').replace(/[<>]/g,'').slice(0,24),world:`World ${w}`,worldIndex:w,timeSeconds:seconds,time:seconds,difficulty:String(difficulty||'Normal').slice(0,20),updatedAt:serverTimestamp()});return true; }); }
  catch(e){console.warn('[Parcour leaderboard] Firestore write unavailable (rules may not be deployed)',e);return false;}
}
async function getParcourScores(world) {
  const w=sanitizeWorld(world);
  try { const q=query(collection(firestore,'parcourLeaderboard'),orderBy('timeSeconds','asc'),limit(200)); const snap=await getDocs(q);
    return snap.docs.map(d=>d.data()).filter(x=>!w||Number(x.worldIndex)===w).map(x=>({name:x.name,time:x.timeSeconds,world:x.world,difficulty:x.difficulty}));
  } catch(e){console.warn('[Parcour leaderboard] public read unavailable (rules may not be deployed)',e);return null;}
}
function parse(raw){try{return raw?JSON.parse(raw):null}catch{return null}}
function deltaIds(before,after,key){const a=new Set(Array.isArray(before?.[key])?before[key].map(x=>typeof x==='object'?x.id:x):[]);return (Array.isArray(after?.[key])?after[key]:[]).map(x=>typeof x==='object'?x.id:x).filter(x=>x!=null&&!a.has(x)).map(String)}
function monitorSave(key,oldRaw,newRaw){const before=parse(oldRaw),after=parse(newRaw);if(!after)return;
  if(key==='neonBreachExp'&&before){for(const id of deltaIds(before,after,'achievements'))award('neon-breach',`award:${id}`);for(const id of deltaIds(before,after,'coreNodes'))award('neon-breach',`kernel:${id}`);}
  if(key==='gamedev_empire_save'&&before){for(const id of completedQuestIds(after.quests)){if(!completedQuestIds(before.quests).includes(id))award('idlegamedev',`quest:${id}`);}for(const id of deltaIds(before,after,'rebirthUpgrades'))award('idlegamedev',`legacy:${id}`);}
  if(key==='astroBirdHighScore'){const prev=Number(oldRaw||0),next=Number(newRaw||0);for(const [level] of Object.entries(SPACE_LEVEL_POINTS))if(prev<Number(level)&&next>=Number(level))award('spacejumper',`level:${level}`);}
  if(key==='marketflip_save'&&before){const old=Math.floor(Math.max(0,marketProfit(before))/1000),next=Math.floor(Math.max(0,marketProfit(after))/1000);for(let i=old+1;i<=next;i++)award('stockmarket',`profit:${i}`);}
}
try { const original=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){const old=this===localStorage?this.getItem(k):null;const result=original.call(this,k,v);if(this===localStorage&&['neonBreachExp','gamedev_empire_save','astroBirdHighScore','marketflip_save'].includes(String(k)))monitorSave(String(k),old,String(v));return result;}; } catch(e){console.warn('[GamingNest points] storage instrumentation unavailable',e);}
const path=location.pathname.toLowerCase();
window.GamingNestPoints={award,markGameStarted,completeParcourWorld,submitParcourScore,getParcourScores,SPACE_LEVEL_POINTS};
