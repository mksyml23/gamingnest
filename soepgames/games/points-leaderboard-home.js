import { auth, firestore } from './firebase-app.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import { collection, getDocs, limit, orderBy, query } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';
import { sortLeaderboard } from './game-points-core.js';
const status=document.getElementById('points-account-status'), body=document.getElementById('points-leaderboard-body');
function esc(value){const e=document.createElement('span');e.textContent=String(value??'');return e.innerHTML;}
function showRows(rows){
  if(!rows.length){body.innerHTML='<p>No points yet — play a supported game while signed in.</p>';return;}
  body.innerHTML='<ol>'+rows.map((r,i)=>`<li><span>${i+1}. ${esc(r.displayName||'Player')}</span><strong>${Number(r.totalPoints)||0} pts</strong></li>`).join('')+'</ol>';
}
onAuthStateChanged(auth,user=>{
  if(status) status.innerHTML=user?`Signed in as <strong>${esc(user.displayName||user.email?.split('@')[0]||'Player')}</strong>. Your account points sync across devices.`:'Guest players can browse and play, but points are only saved for signed-in accounts. <button type="button" onclick="openAccount()">Sign in or create account</button>';
});
try {
  const snap=await getDocs(query(collection(firestore,'pointsLeaderboard'),orderBy('totalPoints','desc'),limit(100)));
  const rows=sortLeaderboard(snap.docs.map(d=>({uid:d.id,...d.data()})));
  showRows(rows);
} catch(error) {
  console.warn('[GamingNest points] leaderboard read unavailable',error);
  if(body) body.innerHTML='<p>Leaderboard is temporarily unavailable.</p>';
}
