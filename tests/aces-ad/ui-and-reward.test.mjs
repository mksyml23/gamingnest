import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {makeAdExperimentShop,MOCK_ADS} from '../../soepgames/games/aces-assets/assets/ad-experiment-shop.mjs';
const path = new URL('../../soepgames/games/aces-assets/assets/game-bundle.mjs', import.meta.url);
const source = readFileSync(path,'utf8');
const fakeReact={useState:()=>[{status:'completed',seconds:0,clicks:987,persistent:true},()=>{}],useRef:x=>({current:x}),useEffect:()=>{}};
const jsx={jsx:(tag,props)=>({tag,props}),jsxs:(tag,props)=>({tag,props})};
function strings(node) { if(typeof node==='string')return [node]; if(Array.isArray(node))return node.flatMap(strings); if(!node || typeof node!=='object')return []; return [node.props?.['aria-label'],...strings(node.props?.children)].filter(Boolean); }
test('twenty unique fictional ads and both-language labels never expose private counts',()=>{
 assert.equal(MOCK_ADS.length,20);assert.equal(new Set(MOCK_ADS.map(x=>x.title)).size,20);
 for(const [lang,required] of [['en',['Watch joke ad · 10 sec · +500 Bits','FICTIONAL · NOT A REAL AD','Done: +500 Bits!']],['nl',['Bekijk grap-ad · 10 sec · +500 Bits','FICTIEF · GEEN ECHTE AD','Klaar: +500 Bits!']]]){
  const text=strings(makeAdExperimentShop(fakeReact,jsx)({lang,onReward:()=>true})).join(' ');
  for(const s of required)assert.ok(text.includes(s),s);
  assert.doesNotMatch(text,/simulation|simulatie|987|clicks|ad view/i);
 }
});
test('production reward adds exactly 500 Bits and fails closed on storage error',()=>{
 const match=source.match(/onAdReward:(\(\)=>\{const R=S\+500;try\{localStorage\.setItem\("aces_bits",R\.toString\(\)\);te\(R\);return !0\}catch\{return !1\}\})/);
 assert.ok(match,'production reward handler must match');
 let saved,rendered;const sandbox={S:37,localStorage:{setItem:(key,value)=>{assert.equal(key,'aces_bits');saved=value;}},te:v=>{rendered=v}};
 assert.equal(vm.runInNewContext('('+match[1]+')()',sandbox),true);assert.equal(saved,'537');assert.equal(rendered,537);
 sandbox.localStorage.setItem=()=>{throw Error('unavailable')};rendered=undefined;
 assert.equal(vm.runInNewContext('('+match[1]+')()',sandbox),false);assert.equal(rendered,undefined);
});
