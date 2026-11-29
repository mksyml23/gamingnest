#!/usr/bin/env python3
"""Apply the isolated ACES preview ad/shop fix to one verified release only."""
from pathlib import Path
import hashlib, shutil
ROOT=Path(__file__).resolve().parent.parent
A=ROOT/'soepgames/games/aces-assets/assets'
HTML=ROOT/'soepgames/games/aces.html'
EXPECTED={
 'game-bundle.mjs':'7b720cde273b5e4f1d07140160d94503f395d64a7dd7f452aefa62b1d0590894',
 'ad-experiment-shop.mjs':'77ac475e522187402e41b5c9473b191855de2ce68ec9b63cd06235db4e393fd3',
 'ad-experiment.mjs':'9ddf7b89454a1f7496a4916dffbfe5fcc0f883d210a900429a5c0b432941c9d2',
 'core.mjs':'4f2a8a2e9712d5ef073a35626323ed02002c3ab6416a7b2ef00faeab4863282e',
 'browser.mjs':'f1400e7b65b838240d7224706acef6a619337e6747673eb0c4ccaa15907598ff',
}
HTML_SHA='c0a279877abe941d21935b339cad36e4c0451be59dcb9f63b910f573811d54f3'
def once(text,old,new,label):
 if text.count(old)!=1: raise RuntimeError(f'{label}: expected one patch point, got {text.count(old)}')
 return text.replace(old,new,1)
def main():
 data={}
 for name,sha in EXPECTED.items():
  p=A/name; raw=p.read_bytes()
  if hashlib.sha256(raw).hexdigest()!=sha: raise RuntimeError('Unexpected release input: '+name)
  data[name]=raw.decode('utf-8')
 raw=HTML.read_bytes()
 if hashlib.sha256(raw).hexdigest()!=HTML_SHA: raise RuntimeError('Unexpected ACES page input')
 bundle=data['game-bundle.mjs']
 bundle='import {newSkins as acesNewSkins, change as acesChangeCosmetic, changeSkin as acesChangeSkin, makeCosmetics as acesMakeCosmetics} from "./cosmetics.mjs";\n'+bundle
 bundle=once(bundle,'acesAdShop=acesMakeAdExperimentShop(j,s),Ec=[','acesAdShop=acesMakeAdExperimentShop(j,s),acesCosmetics=acesMakeCosmetics(j,s),Ec=[','shop component')
 bundle=once(bundle,'costBits:500}],cx=(', 'costBits:500},...acesNewSkins],cx=(','new skins')
 bundle=once(bundle,'onAdReward:adReward})=>e?', 'onAdReward:adReward,onChangeCosmetic:changeCosmetic})=>e?','shop handler prop')
 bundle=once(bundle,'s.jsx(acesAdShop,{lang:l,onReward:adReward}),...Ec.map','s.jsx(acesAdShop,{lang:l,onReward:adReward,onStart:()=>window.__acesMockAdStart?.()}),s.jsx(acesCosmetics,{inventory:n,bits:a,lang:l,onChange:changeCosmetic}),...Ec.map','shop UI and explicit start count')
 bundle=once(bundle,'rh=R=>{be(R),localStorage.setItem("aces_active_skin",R),ee.playEffect("jump")},oh=(R,T)=>{if(S<T)return;const D=S-T;te(D),localStorage.setItem("aces_bits",D.toString());const se=[...Fe,R];qt(se),localStorage.setItem("aces_unlocked_skins",JSON.stringify(se)),be(R),localStorage.setItem("aces_active_skin",R),ee.playEffect("success")}', 'rh=R=>{try{const x=acesChangeSkin(localStorage,Ec.find(item=>item.id===R));qt(x.inventory);te(x.bits);be(x.activeSkin);ee.playEffect("jump")}catch(err){he(o==="nl"?"Skin niet opgeslagen.":"Skin was not saved.");setTimeout(()=>he(null),3500)}},oh=(R,T)=>{rh(R)}','atomic skin changes')
 bundle=once(bundle,'const rh=R=>', 'const acesCosmeticChange=(type,id)=>{try{const result=acesChangeCosmetic(localStorage,type,id);qt(result.inventory);te(result.bits);he(o==="nl"?"Aanpassing opgeslagen.":"Cosmetic saved.");setTimeout(()=>he(null),1800)}catch(err){he(o==="nl"?"Aanpassing niet opgeslagen. Controleer je Bits en opslag.":"Cosmetic not saved. Check your Bits and save status.");setTimeout(()=>he(null),3500)}},rh=R=>','shop mutation')
 bundle=once(bundle,'children:[d&&s.jsx("div",{className:"scanline-effect"})','children:[s.jsx(acesCosmetics,{inventory:Fe,bits:S,lang:o,display:false}),d&&s.jsx("div",{className:"scanline-effect"})','apply equipped effects')
 bundle=once(bundle,'onEquipSkin:rh,onUnlockSkinWithBits:oh,onAdReward:', 'onEquipSkin:rh,onUnlockSkinWithBits:oh,onChangeCosmetic:acesCosmeticChange,onAdReward:','wire purchase handler')
 bundle=once(bundle,'onAdReward:()=>{const R=S+25;', 'onAdReward:()=>{const R=S+500;','500 Bits reward')
 ad=data['ad-experiment.mjs'].replace('5000','10000')
 if data['ad-experiment.mjs'].count('5000')!=2 or ad.count('10000')!=2: raise RuntimeError('Unexpected timer patch points')
 ad=once(ad,'export function createAdExperiment({ onChange = () => {}, onReward = () => false, clock = {}, storage, visibility = globalThis.document, eventTarget = globalThis } = {}) {', 'export function createAdExperiment({ onChange = () => {}, onReward = () => false, onStart = () => {}, clock = {}, storage, visibility = globalThis.document, eventTarget = globalThis } = {}) {','start callback')
 ad=once(ad,"      countClick(); status = 'running'; remaining = 10000; last = now();", "      countClick(); status = 'running'; remaining = 10000; last = now();\n      // Fire-and-forget: only this closed -> running transition counts; telemetry must never block play/reward.\n      try { Promise.resolve(onStart()).catch(() => {}); } catch { /* counter failures do not affect the mock ad */ }",'non-blocking start count')
 core=data['core.mjs']
 core=once(core,'    removeItem(k) { if (closed || problem)', '''    setItems(values) { if (closed || problem) throw Error('Account save is blocked'); if (!validValues(values)) throw Error('Invalid ACES values'); current(); const old=clone(state); Object.assign(state.values,values); try { markDirty(); } catch(e) {state=old; throw e;} },
    removeItem(k) { if (closed || problem)''','account atomic setter')
 core=once(core,'return {getItem(k){check(k);return storage.getItem(prefix+k);}, setItem(k,v){check(k);storage.setItem(prefix+k,String(v));}, removeItem(k)', '''return {getItem(k){check(k);return storage.getItem(prefix+k);}, setItem(k,v){check(k);storage.setItem(prefix+k,String(v));}, setItems(values){
    if(!validValues(values))throw Error('Invalid ACES values');const entries=Object.entries(values);for(const [k] of entries)check(k);
    const old=entries.map(([k])=>[k,storage.getItem(prefix+k)]),done=[];try{for(const [k,v] of entries){check(k);storage.setItem(prefix+k,String(v));done.push(k);}}
    catch(e){for(const k of done.reverse()){const v=old.find(x=>x[0]===k)[1];if(v===null)storage.removeItem(prefix+k);else storage.setItem(prefix+k,v);}throw e;}
  }, removeItem(k)''','guest atomic setter')
 page=raw.decode('utf-8')
 page=once(page,'    <script type="module" crossorigin src="/games/aces-assets/assets/browser.mjs"></script>', '    <link rel="stylesheet" href="/games/aces-assets/assets/ad-experiment.css">\n    <link rel="stylesheet" href="/games/aces-assets/assets/cosmetics.css">\n    <script type="module" crossorigin src="/games/aces-assets/assets/browser.mjs"></script>','asset links')
 browser=data['browser.mjs']
 browser=once(browser,"import {doc, runTransaction} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';", "import {doc, increment, runTransaction, updateDoc} from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';\nimport {createMockAdCounter} from './mock-ad-counter.mjs';",'Firestore counter imports')
 browser=once(browser,"const panel = document.createElement('div');", "const mockAdStart = createMockAdCounter({firestore,doc,updateDoc,increment});\nwindow.__acesMockAdStart = mockAdStart;\nconst panel = document.createElement('div');",'guest and account counter bridge')
 # Write only after every input and patch point has passed validation.
 (A/'game-bundle.mjs').write_text(bundle,encoding='utf-8')
 (A/'ad-experiment.mjs').write_text(ad,encoding='utf-8')
 (A/'ad-experiment-shop.mjs').write_bytes((ROOT/'scripts/aces-ad/ad-experiment-shop.mjs').read_bytes())
 (A/'mock-ad-counter.mjs').write_bytes((ROOT/'scripts/aces-ad/mock-ad-counter.mjs').read_bytes())
 (A/'ad-experiment.css').write_bytes((ROOT/'scripts/aces-ad/ad-experiment.css').read_bytes())
 (A/'core.mjs').write_text(core,encoding='utf-8')
 (A/'browser.mjs').write_text(browser,encoding='utf-8')
 for name in ('cosmetics.mjs','cosmetics.css'):(A/name).write_bytes((ROOT/'scripts/aces-cosmetics'/name).read_bytes())
 HTML.write_text(page,encoding='utf-8')
 print('Verified isolated ACES mock ad, reward, shop, and private start counter fixes applied')
if __name__=='__main__': main()
