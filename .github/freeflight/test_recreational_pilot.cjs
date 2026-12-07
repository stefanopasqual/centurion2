'use strict';
// Scripted virtual player tests the actual fictional unarmed rotorcraft game model.
// This is software QA, not real aircraft flight testing or operational training.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const heli=require('../blackhawk/heli_fdm.js');
const src=fs.readFileSync(path.join(__dirname,'../blackhawk/patch_rotor.py'),'utf8');
const match=src.match(/MH6:\{([\s\S]*?)\},\s*A380:\{nome:/);
assert(match,'fictional profile missing');
const spec=vm.runInNewContext('({'+match[1]+'})');
assert(spec.nonArmato&&spec.arcadeInput);
const env={mass:spec.m,rho:1.225,ground:0,windWorld:[0,0,0]};
const initial={r:[0,120,0],v:[0,0,0],fuel:spec.fuel,collective:spec.collectiveHover};
const create=()=>heli.create(spec,initial);
const results=[],telemetry=[];
function check(name,condition,detail){
  assert(condition,name+' '+JSON.stringify(detail));
  results.push({name,detail}); console.log('PASS RECREATIONAL PILOT '+name+' '+JSON.stringify(detail));
}
function run(s,seconds,commands,dt=1/60,name='sample'){
  for(let i=0;i<Math.round(seconds/dt);i++){
    heli.step(s,dt,commands(s,i*dt),env);
    assert([...s.r,...s.v,...s.q,...s.w,...s.arcadeAxes].every(Number.isFinite));
    assert(Math.abs(Math.hypot(...s.q)-1)<1e-6);
    if(i%Math.max(1,Math.round(.5/dt))===0)telemetry.push({name,t:s.time,r:s.r.slice(),v:s.v.slice(),axes:s.arcadeAxes.slice()});
  }
  return s;
}
let s=create();
run(s,2,()=>({collective:spec.collectiveHover,roll:.02,pitch:-.03,rudder:.01}));
check('touch noise suppressed',Math.max(...s.arcadeAxes.map(Math.abs))===0,{axes:s.arcadeAxes});
s=create();
run(s,1/60,()=>({collective:spec.collectiveHover,roll:1}));
check('first-frame response is bounded',s.arcadeAxes[0]>0&&s.arcadeAxes[0]<.25,{axis:s.arcadeAxes[0]});
run(s,1,()=>({collective:spec.collectiveHover,roll:.4}));
check('held control responds',s.arcadeAxes[0]>.3&&s.arcadeAxes[0]<.5,{axis:s.arcadeAxes[0]});
run(s,1.5,()=>({collective:spec.collectiveHover}));
check('release smoothly returns to neutral',Math.abs(s.arcadeAxes[0])<.001,{axis:s.arcadeAxes[0]});
const f=run(create(),3,()=>({collective:spec.collectiveHover,pitch:-.25}),1/60,'forward');
const b=run(create(),3,()=>({collective:spec.collectiveHover,pitch:.25}),1/60,'backward');
check('opposite cyclic inputs have opposite game movement',f.r[2]>0&&b.r[2]<0,{forward:f.r[2],backward:b.r[2]});
const l=run(create(),2,()=>({collective:spec.collectiveHover,rudder:-.35}));
const r=run(create(),2,()=>({collective:spec.collectiveHover,rudder:.35}));
check('pedal direction remains independent',l.q[1]*r.q[1]<0,{left:l.q[1],right:r.q[1]});
const scenario=(s,t)=>({collective:spec.collectiveHover,roll:t<1?.3:0,pitch:t>=1&&t<2?-.25:0,rudder:t>=2&&t<3?.2:0});
const a=run(create(),4,scenario,1/30,'30Hz');
const c=run(create(),4,scenario,1/120,'120Hz');
check('frame-rate consistency',Math.hypot(...a.r.map((v,i)=>v-c.r[i]))<.1,{difference:Math.hypot(...a.r.map((v,i)=>v-c.r[i]))});
s=create();heli.step(s,1/60,{collective:NaN},env);
check('invalid collective leaves state finite',Number.isFinite(s.collective)&&s.r.every(Number.isFinite),{collective:s.collective});
s=heli.create(spec,{...initial,r:[0,spec.gearHeight+.01,0],v:[0,-15,0],collective:.1});
heli.step(s,1/60,{collective:.1},env);
const frozen=s.r.slice();heli.step(s,1/30,{collective:1},env);
check('game crash remains terminal',s.crashed&&s.r.every((v,i)=>v===frozen[i]),{crashed:s.crashed});
const italy=fs.readFileSync(path.join(__dirname,'../maps/patch_italia_arcade.py'),'utf8');
const start=italy.slice(italy.indexOf('  function italyStart(P) {'),italy.indexOf('  function arcadeRefresh() {'));
const ctx={S:{cfg:{aereo:'MH6',partenza:'mont'},thr:1},AEREI:{MH6:spec},italyArcade:false,
  italySite:()=>({c:[45.7,12],alt:2400,hdg:0}),toXZ:()=>({x:100,z:200}),quotaSuolo:()=>200,
  V3:(x,y,z)=>({x,y,z}),quatDaAssetto:()=>({}),P:{vel:{x:1,y:0,z:250}}};
vm.runInNewContext(start+'italyStart(P);',ctx);
check('Italy spawn does not inherit jet speed',ctx.P.vel.x===0&&ctx.P.vel.y===0&&ctx.P.vel.z===0&&ctx.S.thr===spec.collectiveHover&&ctx.P.carrello,
 {velocity:ctx.P.vel,collective:ctx.S.thr});
// The same aircraft keeps its original input response outside Arcade.
const modeFunctions=src.slice(src.indexOf('  function rotorArcadeActive(){'),src.indexOf('  function fisicaElicottero(dt){'));
assert(modeFunctions.includes('function rotorFlightProfile'));
const modes={spec};
vm.createContext(modes);
vm.runInContext(modeFunctions+'\nthis.choose=()=>rotorFlightProfile(spec,rotorArcadeActive());',modes);
const direct=modes.choose();
assert.equal(direct.arcadeInput,false);
modes.italyArcade=false;
assert.equal(modes.choose().arcadeInput,false);
modes.italyArcade=true;
assert.equal(modes.choose(),spec);
check('mode-scoped arcade input preserves the original flight profile',spec.arcadeInput&&direct.arcadeInput===false,{freeFlight:direct.arcadeInput,arcade:spec.arcadeInput});
assert.deepEqual(Object.keys(direct),Object.keys(spec));
assert(Object.keys(spec).every(k=>k==='arcadeInput'||direct[k]===spec[k]));
const raw=heli.create(direct,initial),filtered=create();
for(const state of [raw,filtered])heli.step(state,1/60,{collective:spec.collectiveHover,roll:.02},env);
check('non-arcade input bypasses arcade deadzone without changing the arcade response',
  raw.w[2]!==0&&raw.arcadeAxes.every(v=>v===0)&&filtered.arcadeAxes.every(v=>v===0)&&filtered.w[2]===0,
  {freeFlight:'direct',arcade:'filtered'});
const out=path.join(__dirname,'../blackhawk/reports');fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'recreational-pilot.json'),JSON.stringify({commit:process.env.GITHUB_SHA||'local',kind:'scripted fictional gameplay QA',results,telemetry},null,2));
console.log('RECREATIONAL PILOT FINAL '+results.length+'/'+results.length+' | '+telemetry.length+' samples');
