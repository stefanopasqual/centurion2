'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
const {createCampaignEngine}=require('./campaign-core.js');
let cases;
if(fs.existsSync(__dirname+'/index.html')){
 const html=fs.readFileSync(__dirname+'/index.html','utf8');const a=html.indexOf('const cases=['),b=html.indexOf('\n];',a);assert(a>=0&&b>a);cases=vm.runInNewContext(html.slice(a,b+3)+'; cases;');
}else{
 // Local fixture tests the exact core; remote test uses the ten real scenarios.
 cases=Array.from({length:10},(_,i)=>['M'+String(i+1).padStart(2,'0'),'Fixture',2021,'Fiction','History','Setting','Role','Goal',Array.from({length:4},(_,j)=>['Event '+j,'Description',[['Option A',8,-6,8,12,'A'],['Option B',10,-9,5,4,'B']]])]);
}
const e=createCampaignEngine(cases);let terminal=0,transitions=0,aborts=0;
function walk(s){
 assert.deepEqual(e.restore(e.snapshot(s)),s);assert(Number.isInteger(e.score(s)));assert(e.score(s)>=0&&e.score(s)<=100);for(const k of ['safety','resources','communication','progress','fatigue','strain'])assert(s[k]>=0&&s[k]<=100);
 if(s.status!=='active'){terminal++;assert.throws(()=>e.advance(s,0));assert.throws(()=>e.abort(s));return;}
 const stopped=e.abort(s);assert.deepEqual(e.restore(e.snapshot(stopped)),stopped);aborts++;
 assert.throws(()=>e.advance(s,-1));assert.throws(()=>e.advance(s,2));for(let i=0;i<2;i++){const next=e.advance(s,i);assert(next.elapsed>s.elapsed);assert(next.resources<s.resources);assert(next.step===s.step+1);assert.deepEqual(e.advance(s,i),next);transitions++;walk(next);}
}
for(const c of cases)for(const mode of ['standard','crisi'])for(const seed of [1,20261129,2147483647])walk(e.start(c[0],seed,mode));
assert.throws(()=>e.start('M99'));assert.throws(()=>e.start('M01',0));assert.throws(()=>e.start('M01',1,'x'));assert.throws(()=>e.restore({version:1}));assert.throws(()=>e.restore({version:2,id:'M01',seed:1,mode:'standard',decisions:[2],aborted:false}));
console.log(JSON.stringify({scenarios:cases.length,terminal,transitions,aborts,fixture:!fs.existsSync(__dirname+'/index.html')}));
