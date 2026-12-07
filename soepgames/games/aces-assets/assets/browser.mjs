// Production ACES boot: real Firebase, with local account-scoped recovery.
import {markGameStarted as markAcesGameStarted} from '/games/game-points.js';
import {auth, firestore} from '/firebase-app.js';
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import {doc, runTransaction} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';
import {openAccount, openGuest, dirtyCaches, retryCache, oldGuestInfo, importOldGuest} from './core.mjs';
const pointsRoot=document.querySelector('#root');
let acesStartedByInteraction=false;
function startAcesOnInteraction(event){if(acesStartedByInteraction||!event.isTrusted)return;acesStartedByInteraction=true;pointsRoot?.removeEventListener('pointerdown',startAcesOnInteraction);pointsRoot?.removeEventListener('keydown',startAcesOnInteraction);markAcesGameStarted('aces');}
pointsRoot?.addEventListener('pointerdown',startAcesOnInteraction);
pointsRoot?.addEventListener('keydown',startAcesOnInteraction);
const panel = document.createElement('div');
panel.id='aces-save-panel'; panel.setAttribute('role','status');
panel.style.cssText='position:fixed;z-index:2147483647;inset:0;background:#0d1117;color:white;padding:2rem;font:16px sans-serif;overflow:auto';
const badge=document.createElement('div'); badge.id='aces-save-status'; badge.setAttribute('role','status'); badge.style.cssText='position:fixed;z-index:2147483646;right:8px;bottom:8px;background:#111;color:white;padding:6px;font:12px sans-serif';
document.body.append(panel,badge);
let bridge=null, started=false, generation=0, currentUid=null;
function show(message, actions=[]) {
  document.querySelector('#root')?.setAttribute('inert','');
  panel.style.display='block'; panel.replaceChildren();
  const p=document.createElement('p'); p.textContent=message; panel.append(p);
  for(const [label,fn] of actions) {const b=document.createElement('button');b.textContent=label;b.style.cssText='margin:8px;padding:10px';b.onclick=fn;panel.append(b);}
}
function hide(){panel.style.display='none';document.querySelector('#root')?.removeAttribute('inert');}
function exportCache(key) {
  const value=localStorage.getItem(key); if(value===null){show('Recovery data is no longer available.',[['Reload',()=>location.reload()]]);return;}
  const blob=new Blob([value],{type:'application/json'}), a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='aces-recovery.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
const db={transaction(fn){return runTransaction(firestore,t=>fn({
  async read(uid,game){const s=await t.get(doc(firestore,'users',uid,'games',game));return s.exists()?s.data():null;},
  async write(uid,game,value){t.set(doc(firestore,'users',uid,'games',game),value);}
}));}};
const writerId=crypto.randomUUID(); // per page, not cloned sessionStorage
function recoveryActions(uid,my) {
  const caches=dirtyCaches(localStorage,uid);
  const actions=[];
  for(const [i,c] of caches.entries()) {
    actions.push(['Export recovery '+(i+1),()=>exportCache(c.key)]);
    actions.push(['Retry recovery '+(i+1),async()=>{
      show('Trying to sync recovery data…');
      try {await retryCache({uid,key:c.key,db,storage:localStorage,isCurrent:id=>auth.currentUser?.uid===id && generation===my});
        if(generation===my) location.reload();
      } catch(e) {if(generation===my) show('Recovery could not be synced: '+e.message+'. Your local copy has not been deleted.',recoveryActions(uid,my));}
    }]);
  }
  actions.push(['Continue with cloud (keep recovery copies)',()=>{sessionStorage.setItem('aces-ignore-recovery-once',uid);location.reload();}]);
  actions.push(['Reload',()=>location.reload()]);
  return actions;
}
async function launch(b,uid,my){
  if(my!==generation)return;
  try {window.__acesStorage=b;badge.textContent=uid?(b.status==='saved'?'Cloud saved':'Saving…'):'Guest: saved on this device';started=true;hide();await import('./game-bundle.mjs');}
  catch(e){show('The game failed to start. Your save has not been deleted. '+e.message,[['Reload',()=>location.reload()]]);}
}
async function start(uid,my,ignoreRecovery=false,importLegacy=false,choiceMade=false){
  try {
    show('Checking your ACES save…');
    if(uid && !ignoreRecovery && dirtyCaches(localStorage,uid).length){
      show('Unsynced account progress was found on this device. Export it or retry sync. A conflict cannot be overwritten automatically.',recoveryActions(uid,my));return;
    }
    if(uid && !choiceMade) {
      const result=await db.transaction(async tx=>({modern:await tx.read(uid,'aces_v3'),legacy:await tx.read(uid,'aces')}));
      if(my!==generation || auth.currentUser?.uid!==uid)return;
      if(!result.modern && result.legacy) {
        show('An old ACES account save exists. You can copy only its unlocks and tutorial flag into a new separate save, or start fresh. Old sessions and profiles cannot be converted; the old save stays unchanged. The old game remains available.',[
          ['Copy supported old unlocks and tutorial',()=>start(uid,my,ignoreRecovery,true,true)],
          ['Start separate new save',()=>start(uid,my,ignoreRecovery,false,true)],
          ['Open old ACES',()=>location.href='/games/aces-legacy.html']]);return;
      }
    }
    const b=uid?await openAccount({uid,writerId,db,storage:localStorage,importLegacy,isCurrent:id=>auth.currentUser?.uid===id&&generation===my,
      onStatus:(s,e)=>{if(my!==generation)return; badge.textContent=s==='saved'?'Cloud saved':s==='saving'?'Saving…':'Save blocked';if(s==='blocked')show('Save blocked: '+(e?.message||'sync failed')+'. Unsynced progress remains on this device.',recoveryActions(uid,my));}
    }):openGuest(localStorage,()=>my===generation && !auth.currentUser);
    if(my!==generation){b.close();return;}
    bridge=b;
    const prior=oldGuestInfo(localStorage), legacy=b.legacyInfo;
    const messages=[];
    if(legacy?.session||legacy?.profile) messages.push('Your old account session and profile cannot be converted to the new game. They remain in the old game. Old sessions and profiles remain in the old game; they were not converted.');
    if(prior.legacy) messages.push('An older guest save is on this device. It cannot be converted; open the old game to access it.');
    if(prior.modern) messages.push('An earlier new-game save is on this device. It may belong to anyone who used this browser. It is not imported into accounts.');
    if(messages.length){
      const proceed=()=>{if(my!==generation)return;launch(b,uid,my)};
      const actions=[['Continue with separate new save',proceed],['Open old ACES',()=>{location.href='/games/aces-legacy.html'}]];
      if(!uid&&prior.modern)actions.unshift(['Copy earlier new-game save into empty guest save',()=>{try{importOldGuest(localStorage);proceed()}catch(e){show('Import failed: '+e.message+'. Original data remains on this device.',[['Reload',()=>location.reload()],['Open old ACES',()=>location.href='/games/aces-legacy.html']])}}]);
      show(messages.join(' '),actions);return;
    }
    await launch(b,uid,my);
  }catch(e){if(my===generation)show('ACES could not safely load your save: '+e.message+'. Local recovery copies are retained where available.',uid?recoveryActions(uid,my):[['Reload',()=>location.reload()]]);console.error('ACES save unavailable',e);}
}
onAuthStateChanged(auth,user=>{
  const my=++generation, uid=user?.uid||null;
  if(started){bridge?.close();show('The account changed. The game is paused to prevent mixing saves. Reload to use the current account. Unsynced progress is retained.',[['Export previous account recovery',()=>{const c=currentUid&&dirtyCaches(localStorage,currentUid)[0];if(c)exportCache(c.key);}],['Reload',()=>location.reload()]]);return;}
  bridge?.close();bridge=null;currentUid=uid;const skip=uid&&sessionStorage.getItem('aces-ignore-recovery-once')===uid;sessionStorage.removeItem('aces-ignore-recovery-once');start(uid,my,!!skip);
},e=>{++generation;bridge?.close();show('Account verification failed. The game is paused.',[['Reload',()=>location.reload()]]);console.error(e);});
