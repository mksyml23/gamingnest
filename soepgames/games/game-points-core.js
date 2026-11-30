export const SPACE_LEVEL_POINTS = Object.freeze({3:2,5:3,10:5,15:10,20:15,25:20,50:30,100:50});
export function rewardFor(game, event) {
  if ([neon-breach,parcour,tag,strikezone].includes(game) && event === start) return 1;
  if (game === neon-breach && /^(award|kernel):[A-Za-z0-9_-]{1,80}$/.test(event)) return 5;
  if (game === parcour && /^(world|best):[1-9][0-9]{0,2}$/.test(event)) return 10;
  if (game === spacejumper) { const m = /^level:(\d+)$/.exec(event); return m ? (SPACE_LEVEL_POINTS[Number(m[1])] || 0) : 0; }
  if (game === idlegamedev && /^(quest|legacy):[A-Za-z0-9_-]{1,100}$/.test(event)) return 5;
  if (game === stockmarket) { const m = /^profit:(\d+)$/.exec(event); return m && Number(m[1]) > 0 ? 3 : 0; }
  return 0;
}
export function sanitizeWorld(value) {
  const m = String(value ?? ).match(/\d+/); const n = m ? Number(m[0]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : null;
}
export function completedQuestIds(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(q => q && typeof q === object && (q.completed === true || q.done === true || q.claimed === true || [completed,complete,done,claimed].includes(String(q.status || q.state || ).toLowerCase()))).map((q,i) => String(q.id ?? q.key ?? q.title ?? i).replace(/[^A-Za-z0-9_-]/g,_).slice(0,100));
}
export function marketProfit(save) {
  const cash = Number(save?.cash); const savings = Number(save?.bank?.savings || 0); const loan = Number(save?.bank?.loan || 0);
  const assets = Number(save?.portfolioValue || 0) + Number(save?.realEstateValue || 0) + Number(save?.businessValue || 0);
  return Number.isFinite(cash+savings-loan+assets) ? cash+savings-loan+assets-10000 : 0;
}

// Transaction adapter is injectable so idempotency can be verified without Firebase or live rules.
export function applyUniqueAward({runTransaction, db, eventRef, summaryRef, points, payload, timestamp}) {
  return runTransaction(db, async tx => {
    const existing = await tx.get(eventRef);
    if (existing.exists()) return false;
    const summary = await tx.get(summaryRef);
    const total = Number(summary.data()?.totalPoints || 0);
    tx.set(eventRef, {...payload, points, createdAt: timestamp()});
    tx.set(summaryRef, {totalPoints: total + points, updatedAt: timestamp()}, {merge:true});
    return true;
  });
}
