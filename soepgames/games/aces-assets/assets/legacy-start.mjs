// Old game reads its original account document, but never writes it.
// Original device-local guest keys stay untouched and usable for guests.
import {auth, firestore} from '/firebase-app.js';
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import {doc, getDoc} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';
const status=document.querySelector('#legacy-status');
let started=false, initialUid=null;
const keys=new Set(['aces_unlocks','aces_final','aces_tut_completed']);
function pause(message){
  document.querySelector('#root')?.setAttribute('inert','');
  status.style.cssText='position:fixed;z-index:999999;inset:0;background:#111;color:white;padding:2rem;font:16px sans-serif';
  status.replaceChildren(document.createTextNode(message+' '));
  const button=document.createElement('button');button.textContent='Reload';button.onclick=()=>location.reload();status.append(button);
}
onAuthStateChanged(auth,async user=>{
  const uid=user?.uid||null;
  if(started){if(uid!==initialUid)pause('Account changed. Old ACES is paused to protect saves.');return;}
  started=true;initialUid=uid;
  const storage=globalThis.localStorage;
  const key=k=>{if(!keys.has(k))throw Error('Unexpected legacy save key');if((auth.currentUser?.uid||null)!==uid)throw Error('Account changed');return uid?'aces_legacy_account_v1:'+encodeURIComponent(uid)+':'+k:k};
  window.__legacyStorage={getItem:k=>storage.getItem(key(k)),setItem:(k,v)=>storage.setItem(key(k),v),removeItem:k=>storage.removeItem(key(k))};
  window.loadGameData=async game=>{
    if(!uid||game!=='aces')return null;
    const snapshot=await getDoc(doc(firestore,'users',uid,'games','aces'));
    if((auth.currentUser?.uid||null)!==uid)throw Error('Account changed');
    return snapshot.exists()?snapshot.data():null;
  };
  status.textContent=uid?'Old ACES: account cloud data is read-only; new legacy progress stays on this device.':'Old ACES: device-local guest save. Shared browsers may contain another player’s data.';
  try{await import('./legacy-game.mjs')}catch(e){pause('Old ACES could not load. Existing data was not deleted.');console.error(e)}
},()=>pause('Account verification failed. Existing data was not deleted.'));
