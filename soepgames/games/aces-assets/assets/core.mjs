// ACES account bridge core. No network SDK is imported here; db is injected.
// db.transaction(callback) must execute a Firestore transaction, including retries.
export const KEYS = Object.freeze([
  'aces_language','aces_screenshake','aces_touch_mode','aces_volume',
  'aces_bits','aces_unlocked_skins','aces_active_skin','aces_v2_tut_completed',
  'aces_v2_unlocks','aces_standalone_unlocks_v1','aces_standalone_final_v1'
]);
const allowed = new Set(KEYS);
const clone = x => JSON.parse(JSON.stringify(x));
const object = x => x && typeof x === 'object' && !Array.isArray(x);
function validValues(v) {
  return object(v) && Object.entries(v).every(([k, x]) => allowed.has(k) && typeof x === 'string' && x.length <= 300000);
}
function validateDoc(d) {
  if (!object(d) || d.schema !== 1 || !Number.isSafeInteger(d.revision) || d.revision < 1 || !validValues(d.values)) throw Error('Invalid ACES cloud save; no changes made');
  return d;
}
function migrate(legacy) {
  const values = {};
  if (!legacy) return values;
  if (!object(legacy)) throw Error('Invalid legacy save');
  if (legacy.unlocks != null) {
    if (!Array.isArray(legacy.unlocks) || !legacy.unlocks.every(x => typeof x === 'string')) throw Error('Invalid legacy unlocks');
    values.aces_v2_unlocks = JSON.stringify([...new Set(legacy.unlocks)]);
  }
  if (legacy.tutCompleted != null) {
    if (typeof legacy.tutCompleted !== 'boolean') throw Error('Invalid legacy tutorial flag');
    if (legacy.tutCompleted) values.aces_v2_tut_completed = 'true';
  }
  // Legacy lastSession and profile stay untouched in the original aces document.
  return values;
}
const cacheKey = (uid, writerId) => 'aces_account_bridge_v1:' + encodeURIComponent(uid) + ':' + encodeURIComponent(writerId);
function readCache(storage, uid, writerId) {
  const raw = storage.getItem(cacheKey(uid, writerId));
  if (raw === null) return null;
  let c; try { c = JSON.parse(raw); } catch { throw Error('Invalid local account cache; no changes made'); }
  if (!object(c) || c.uid !== uid || !Number.isSafeInteger(c.revision) || c.revision < 1 || typeof c.dirty !== 'boolean' || !validValues(c.values)) throw Error('Invalid local account cache; no changes made');
  return c;
}
export async function openAccount({uid, writerId, db, storage, importLegacy = false, isCurrent = () => true, onStatus = () => {}}) {
  if (typeof uid !== 'string' || !uid || uid.includes('/') || typeof writerId !== 'string' || !writerId) throw Error('Invalid UID or writer');
  const cached = readCache(storage, uid, writerId); // before any write, including migration
  const current = () => { if (!isCurrent(uid)) throw Error('Account changed'); };
  current();
  const cloud = await db.transaction(async tx => {
    current();
    const modern = await tx.read(uid, 'aces_v3');
    const legacy = await tx.read(uid, 'aces'); // read before writes, retain legacy untouched
    const info = legacy ? {session:legacy.lastSession != null, profile:legacy.lastProfile != null, exists:true} : null;
    if (modern !== null) return {doc:clone(validateDoc(modern)), legacy:info};
    if (cached?.dirty) throw Error('Cloud save missing; local unsynced data retained');
    const doc = {schema: 1, revision: 1, values: importLegacy ? migrate(legacy) : {}};
    current(); await tx.write(uid, 'aces_v3', doc); current(); return {doc:clone(doc), legacy:info};
  });
  current();
  const legacyInfo=cloud.legacy, cloudDoc=cloud.doc;
  if (cached?.dirty && cached.revision !== cloudDoc.revision) throw Error('Cloud save conflict; local unsynced data retained');
  let state = cached?.dirty ? cached : {uid, revision: cloudDoc.revision, dirty: false, values: clone(cloudDoc.values)};
  let closed = false, pending = false, saving = false, problem = null;
  const notifyStatus = (...args) => {
    // UI/status callbacks are observers, never part of the save transaction.
    try {
      const result = onStatus(...args);
      if (result && typeof result.then === 'function') result.catch(() => {});
    } catch { /* callback failures must not roll back persisted state */ }
  };
  const persist = () => storage.setItem(cacheKey(uid, writerId), JSON.stringify(state));
  persist();
  function markDirty() { state.dirty = true; persist(); pending = true; notifyStatus("saving"); queueMicrotask(flush); }
  async function flush() {
    if (saving || closed || !pending || problem) return;
    saving = true;
    try {
      while (pending && !closed) {
        current(); pending = false;
        const base = state.revision, values = clone(state.values);
        const result = await db.transaction(async tx => {
          current(); const existing = await tx.read(uid, 'aces_v3');
          if (existing === null || validateDoc(existing).revision !== base) throw Error('Cloud save conflict; local unsynced data retained');
          current(); const next = {schema: 1, revision: base + 1, values};
          await tx.write(uid, 'aces_v3', next); current(); return next;
        });
        current(); state.revision = result.revision;
        // A mutation while the transaction ran remains pending and dirty.
        state.dirty = pending; persist();
        notifyStatus(pending ? 'saving' : 'saved');
      }
    } catch (e) { problem = e; notifyStatus('blocked', e); }
    finally { saving = false; }
  }
  if (state.dirty) { pending = true; notifyStatus("saving"); queueMicrotask(flush); }
  const facade = {
    legacyInfo,
    getItem(k) { if (!allowed.has(k)) throw Error('Unexpected ACES storage key: '+k); return Object.hasOwn(state.values,k) ? state.values[k] : null; },
    setItem(k,v) { if (closed || problem) throw Error('Account save is blocked'); if (!allowed.has(k)) throw Error('Unexpected ACES storage key: '+k); current(); const old = clone(state); state.values[k]=String(v); try { markDirty(); } catch(e) {state=old; throw e;} },
    setItems(values) {
      if (closed || problem) throw Error('Account save is blocked');
      if (!validValues(values)) throw Error('Invalid ACES values');
      current(); const old = clone(state);
      Object.assign(state.values, values);
      try { markDirty(); } catch(e) { state=old; throw e; }
    },
    removeItem(k) { if (closed || problem) throw Error('Account save is blocked'); if (!allowed.has(k)) throw Error('Unexpected ACES storage key: '+k); current(); const old=clone(state); delete state.values[k]; try {markDirty();} catch(e){state=old; throw e;} },
    close() { closed=true; },
    get status() { return problem ? 'blocked' : state.dirty ? 'saving' : 'saved'; },
    // Explicitly offered for tests/UI; no automatic overwrite of a conflict.
    async wait() { while (saving || (pending && !problem && !closed)) await new Promise(r=>setTimeout(r,0)); if (problem) throw problem; }
  };
  return facade;
}
export function dirtyCaches(storage, uid) {
  const prefix='aces_account_bridge_v1:'+encodeURIComponent(uid)+':', result=[];
  for(let i=0;i<storage.length;i++) {
    const key=storage.key(i); if(!key?.startsWith(prefix)) continue;
    let c; try { c=JSON.parse(storage.getItem(key)); } catch { throw Error('Invalid local account cache'); }
    if(!object(c)||c.uid!==uid||!Number.isSafeInteger(c.revision)||c.revision<1||typeof c.dirty!=='boolean'||!validValues(c.values)) throw Error('Invalid local account cache');
    if(c.dirty) result.push({key});
  }
  return result;
}
export async function retryCache({uid,key,db,storage,isCurrent=()=>true}) {
  if(!key.startsWith('aces_account_bridge_v1:'+encodeURIComponent(uid)+':')) throw Error('Invalid recovery owner');
  const raw=storage.getItem(key); let c; try {c=JSON.parse(raw)} catch {throw Error('Invalid recovery data')}
  if(!c||c.uid!==uid||!c.dirty||!Number.isSafeInteger(c.revision)||c.revision<1||!validValues(c.values)) throw Error('Invalid recovery data');
  const current=()=>{if(!isCurrent(uid))throw Error('Account changed'); if(storage.getItem(key)!==raw)throw Error('Recovery copy changed');};
  current();
  const next=await db.transaction(async tx=>{current();const doc=await tx.read(uid,'aces_v3');
    if(!doc||validateDoc(doc).revision!==c.revision)throw Error('Cloud save conflict; recovery retained');
    current();const next={schema:1,revision:c.revision+1,values:clone(c.values)};await tx.write(uid,'aces_v3',next);current();return next;});
  current();storage.setItem(key,JSON.stringify({...c,revision:next.revision,dirty:false}));
}
export function oldGuestInfo(storage) {
  return {modern:KEYS.some(k=>storage.getItem(k)!==null), legacy:['aces_unlocks','aces_final','aces_tut_completed'].some(k=>storage.getItem(k)!==null)};
}
export function importOldGuest(storage) {
  const prefix='aces_guest_bridge_v1:';
  if(KEYS.some(k=>storage.getItem(prefix+k)!==null)) throw Error('A guest save already exists; it was not replaced');
  const entries=KEYS.map(k=>[k,storage.getItem(k)]).filter(([,v])=>v!==null);
  if(!entries.length||!validValues(Object.fromEntries(entries))) throw Error('No valid earlier new-game guest save found');
  const done=[];
  try {for(const [k,v] of entries){storage.setItem(prefix+k,v);done.push(prefix+k)}}
  catch(e){for(const k of done)storage.removeItem(k);throw e;}
}
export function openGuest(storage, isCurrent=()=>true) {
  const prefix='aces_guest_bridge_v1:'; let closed=false;
  const check=k=>{if(closed || !isCurrent())throw Error('Guest session ended');if(!allowed.has(k))throw Error('Unexpected key');};
  return {
    getItem(k){check(k);return storage.getItem(prefix+k);},
    setItem(k,v){check(k);storage.setItem(prefix+k,String(v));},
    setItems(values){
      if(!validValues(values)) throw Error('Invalid ACES values');
      const entries=Object.entries(values);
      for(const [k] of entries) check(k);
      const old=entries.map(([k])=>[k,storage.getItem(prefix+k)]), done=[];
      try {
        for(const [k,v] of entries){check(k);storage.setItem(prefix+k,v);done.push(k);}
      } catch(e) {
        for(const k of done.reverse()){
          const prior=old.find(([name])=>name===k)[1];
          if(prior===null) storage.removeItem(prefix+k);
          else storage.setItem(prefix+k,prior);
        }
        throw e;
      }
    },
    removeItem(k){check(k);storage.removeItem(prefix+k);},
    close(){closed=true;}
  };
}
