export const SPACE_LEVEL_POINTS = Object.freeze({ 3: 2, 5: 3, 10: 5, 15: 10, 20: 15, 25: 20, 50: 30, 100: 50 });
const START_GAMES = new Set(['neon-breach', 'parcour', 'tag', 'strikezone']);
export function rewardFor(game, event) {
  if (START_GAMES.has(game) && event === 'start') return 1;
  if (game === 'neon-breach' && /^(award|kernel):[A-Za-z0-9_-]{1,80}$/.test(event)) return 5;
  if (game === 'parcour') {
    const world=/^world:(\d+)$/.exec(event), best=/^best:(\d+):([1-9]\d{0,9})$/.exec(event);
    if ((world && sanitizeWorld(world[1]) !== null) || (best && sanitizeWorld(best[1]) !== null)) return 10;
  }
  if (game === 'spacejumper') { const m = /^level:(\d+)$/.exec(event); return m ? (SPACE_LEVEL_POINTS[Number(m[1])] || 0) : 0; }
  if (game === 'idlegamedev' && /^(quest|legacy):[A-Za-z0-9_-]{1,100}(?::[1-9]\d{0,5})?$/.test(event)) return 5;
  if (game === 'stockmarket' && /^profit:[1-9]\d*$/.test(event)) return 3;
  return 0;
}
export function sanitizeWorld(value) {
  const m = String(value ?? '').trim().match(/^(?:world\s*)?(\d+)$/i); const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
}
export function completedQuestIds(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(q => q && typeof q === 'object' && (q.completed === true || q.done === true || q.claimed === true || ['completed','complete','done','claimed'].includes(String(q.status || q.state || '').toLowerCase())))
    .map((q, i) => String(q.id ?? q.key ?? q.title ?? i).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 100));
}
export function marketProfit(save) {
  const cash = Number(save?.cash), savings = Number(save?.bank?.savings || 0), loan = Number(save?.bank?.loan || 0);
  const assets = Number(save?.portfolioValue || 0) + Number(save?.realEstateValue || 0) + Number(save?.businessValue || 0);
  const total = cash + savings - loan + assets - 10000;
  return Number.isFinite(total) ? total : 0;
}
function ids(list) { return Array.isArray(list) ? list.map(x => typeof x === 'object' ? x?.id : x).filter(x => x != null).map(String) : []; }
export function collectSaveEvents(key, before, after) {
  if (!after || !before) return [];
  const out=[];
  if (key==='neonBreachExp') {
    for (const id of ids(after.achievements).filter(x=>!new Set(ids(before.achievements)).has(x))) out.push({game:'neon-breach',event:`award:${id}`});
    for (const id of ids(after.coreNodes).filter(x=>!new Set(ids(before.coreNodes)).has(x))) out.push({game:'neon-breach',event:`kernel:${id}`});
  } else if (key==='gamedev_empire_save') {
    const old=completedQuestIds(before.quests);
    for (const id of completedQuestIds(after.quests)) if(!old.includes(id)) out.push({game:'idlegamedev',event:`quest:${id}`});
    for (const u of (Array.isArray(after.rebirthUpgrades)?after.rebirthUpgrades:[])) {
      const prior=(Array.isArray(before.rebirthUpgrades)?before.rebirthUpgrades:[]).find(x=>x?.id===u?.id);
      const gained=Math.max(0,Number(u?.level||0)-Number(prior?.level||0));
      for(let level=1;level<=gained;level++) out.push({game:'idlegamedev',event:`legacy:${u.id}:${Number(prior?.level||0)+level}`});
    }
  } else if (key==='astroBirdHighScore') {
    const old=Number(before), next=Number(after);
    if (Number.isFinite(old) && Number.isFinite(next) && next>old)
      for (const level of Object.keys(SPACE_LEVEL_POINTS).map(Number).sort((a,b)=>a-b)) if(old<level && next>=level) out.push({game:'spacejumper',event:`level:${level}`});
  } else if (key==='marketflip_save') {
    const old=Math.floor(Math.max(0,marketProfit(before))/1000), next=Math.floor(Math.max(0,marketProfit(after))/1000);
    for(let i=old+1;i<=next && i-old<=1000;i++) out.push({game:'stockmarket',event:`profit:${i}`});
  }
  return out.filter(x=>rewardFor(x.game,x.event)>0);
}
// Transaction callback is injectable to test repeat submissions and errors without touching Firebase.
export function applyUniqueAward({ runTransaction, db, eventRef, summaryRef, leaderboardRef, points, payload, timestamp, displayName }) {
  return runTransaction(db, async tx => {
    const event = await tx.get(eventRef);
    if (event.exists()) return false;
    const summary = await tx.get(summaryRef);
    const total = Number(summary.data()?.totalPoints || 0) + points;
    tx.set(eventRef, { ...payload, points, createdAt: timestamp() });
    tx.set(summaryRef, { totalPoints: total, updatedAt: timestamp() }, { merge: true });
    tx.set(leaderboardRef, { displayName, totalPoints: total, updatedAt: timestamp() }, { merge: true });
    return true;
  });
}
export function sortLeaderboard(rows) {
  return [...rows].sort((a,b)=>(Number(b.totalPoints)-Number(a.totalPoints)) || String(a.displayName||'').localeCompare(String(b.displayName||'')) || String(a.uid||'').localeCompare(String(b.uid||'')));
}
