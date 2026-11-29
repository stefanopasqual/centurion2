// Automated test conductor for the isolated generic rigid-body laboratory.
// No aircraft models, flight controls, missions, weapons or production imports.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { state, massProperties, createKernel } from './core.mjs';
import { createClock } from './clock.mjs';
import { createRecorder } from './telemetry.mjs';

const results = [];
function check(id, title, severity, test) {
  try { const evidence = test(); results.push({id,title,severity,status:'PASS',evidence}); }
  catch (e) { results.push({id,title,severity,status:'FAIL',evidence:e.message}); }
}
const near = (a,b,tol=1e-10) => assert.ok(Math.abs(a-b)<=tol, `actual=${a}, expected=${b}, tolerance=${tol}`);
const sample = () => state([1,2,3],[3,4,0]);
const inert = () => createKernel(massProperties(2,[3,0,0,0,3,0,0,0,3]),{gravity:[0,0,0]});

check('RT01','Independent analytic drift of an inert body','high',()=>{
  const k=inert(); let s=sample(); const c=createClock();
  for(let i=0;i<600;i++) c.advance(1/60,(t,h)=>{s=k.step(s,t,h)});
  [31,42,3].forEach((x,i)=>near(s.r[i],x,1e-8));
  assert.equal(c.tick,1200); return {position:s.r,ticks:c.tick};
});
check('RT02','Repeatability under alternating rendering intervals','high',()=>{
  function run(intervals){const c=createClock(),k=inert();let s=sample();for(const h of intervals)c.advance(h,(t,dt)=>{s=k.step(s,t,dt)});return {s,tick:c.tick,dropped:c.droppedSeconds};}
  const a=run(Array(120).fill(1/120));
  const b=run(Array.from({length:60},(_,i)=>i%2?3/120:1/120));
  assert.deepEqual(a,b);return {ticks:a.tick,dropped:a.dropped};
});
check('RT03','Explicit accounting of a two-second scheduling stall','high',()=>{
  const c=createClock();const r=c.advance(2,()=>{});near(c.time+c.droppedSeconds,2);assert.equal(r.overrun,true);return {accepted:c.time,discarded:c.droppedSeconds};
});
check('RT04','Invalid scheduling intervals do not mutate clock','high',()=>{
  const c=createClock();for(const x of [-1,NaN,Infinity])assert.throws(()=>c.advance(x,()=>{}));assert.equal(c.tick,0);assert.equal(c.droppedSeconds,0);return '3 invalid inputs rejected';
});
check('RT05','Clock accounting after failed callback and restart','high',()=>{
  const c=createClock();assert.throws(()=>c.advance(2,()=>{throw Error('injected callback failure')}));
  c.advance(0,()=>{});const accounted=c.time+c.droppedSeconds;
  near(accounted,2);return {accounted};
});
check('RT06','State isolation from callback mutation','high',()=>{
  const s=sample();const copy=structuredClone(s);const k=createKernel(massProperties(2,[3,0,0,0,3,0,0,0,3]),{loads:(x)=>{x.r[0]=99;return {force:[0,0,0],moment:[0,0,0]}}});
  assert.throws(()=>k.step(s,0,1/120),TypeError);assert.deepEqual(s,copy);return 'mutation rejected; caller state unchanged';
});
check('RT07','Nonfinite load rejected without corrupting input','high',()=>{
  const s=sample();const copy=structuredClone(s);const k=createKernel(massProperties(2,[3,0,0,0,3,0,0,0,3]),{loads:()=>({force:[NaN,0,0],moment:[0,0,0]})});
  assert.throws(()=>k.step(s,0,1/120),RangeError);assert.deepEqual(s,copy);return 'invalid load rejected';
});
check('RT08','Unphysical inertia rejected','high',()=>{assert.throws(()=>massProperties(1,[1,0,0,0,1,0,0,0,3]),RangeError);return 'triangle inequality violation rejected';});
check('RT09','Telemetry snapshots immutable and isolated','high',()=>{
  const rec=createRecorder(),s=sample(),f=rec.record(0,s);s.r[0]=99;assert.equal(f.r[0],1);assert.throws(()=>{f.v[0]=99},TypeError);rec.frames().length=0;assert.equal(rec.frames().length,1);return 'no alias to input or returned array';
});
check('RT10','Bounded buffer, monotonic timestamps and reset','medium',()=>{
  const r=createRecorder(3);for(let i=0;i<100;i++)r.record(i,sample());assert.deepEqual(r.frames().map(f=>f.t),[97,98,99]);assert.throws(()=>r.record(99,sample()));assert.throws(()=>r.record(98,sample()));r.clear();r.record(0,sample());return 'capacity and ordering enforced';
});
check('RT11','Invalid quaternion and vector rejected without recording','high',()=>{
  const r=createRecorder();assert.throws(()=>r.record(0,{...sample(),q:[0,0,0,0]}));assert.throws(()=>r.record(0,{...sample(),v:[NaN,0,0]}));assert.equal(r.frames().length,0);return 'invalid samples rejected';
});
check('RT12','Derived telemetry must be finite even on extreme numeric inputs','high',()=>{
  const r=createRecorder();const s={...sample(),v:[Number.MAX_VALUE,Number.MAX_VALUE,0]};
  try{const f=r.record(0,s);assert.ok(Number.isFinite(f.speed),`nonfinite derived speed accepted: ${f.speed}`);}catch(e){if(e instanceof RangeError){assert.equal(r.frames().length,0);return 'overflow rejected';}throw e;}
  return 'derived value finite';
});
check('RT13','Sparse telemetry arrays rejected','medium',()=>{const r=createRecorder();assert.throws(()=>r.record(0,{...sample(),r:Array(3)}));assert.equal(r.frames().length,0);return 'sparse input rejected';});
check('RT14','Report gate rejects a synthetic high-severity failure','high',()=>{assert.equal(gate([{status:'PASS',severity:'high'}]),'GO_LAB_ONLY');assert.equal(gate([{status:'FAIL',severity:'high'}]),'HOLD_LAB');return 'negative control passed';});

check('RT15','Partial callback failure preserves successful ticks and discards pending time','high',()=>{
  const c=createClock(); const marker=new Error('partial failure'); let calls=0;
  c.advance(c.dt/2,()=>assert.fail('unexpected tick'));
  assert.throws(()=>c.advance(2,()=>{if(++calls===6)throw marker;}),e=>e===marker);
  assert.equal(c.tick,5); near(c.time+c.droppedSeconds,2+c.dt/2);
  assert.equal(c.advance(0,()=>assert.fail('stale retry')).steps,0);
  c.advance(c.dt,()=>{}); assert.equal(c.tick,6);
  near(c.time+c.droppedSeconds,2+1.5*c.dt);
  return {successfulTicksBeforeRestart:5,discarded:c.droppedSeconds};
});
check('RT16','Reentrant clock operations cannot corrupt accounting','high',()=>{
  const c=createClock();assert.throws(()=>c.advance(c.dt,()=>c.advance(c.dt,()=>{})),/reentrant/);
  assert.equal(c.tick,0); near(c.droppedSeconds,c.dt);
  assert.throws(()=>c.advance(c.dt,()=>c.resetRemainder()),/reentrant/);
  near(c.droppedSeconds,2*c.dt);assert.equal(c.tick,0);
  c.advance(c.dt,()=>{});assert.equal(c.tick,1);return 'reentrant advance and reset rejected';
});
check('RT17','Overflow rejection is atomic and recorder can continue','high',()=>{
  const r=createRecorder(2);const f=r.record(0,sample());
  assert.throws(()=>r.record(1,{...sample(),v:[Number.MAX_VALUE,Number.MAX_VALUE,0]}),RangeError);
  assert.deepEqual(r.frames(),[f]);const next=r.record(1,sample());assert.equal(next.speed,5);
  assert.deepEqual(JSON.parse(JSON.stringify(r.frames())),r.frames());return 'buffer preserved, same timestamp accepted after rejected frame';
});
check('RT18','Large representable norm remains finite and unmodified','medium',()=>{
  const r=createRecorder();const v=[Number.MAX_VALUE/2,Number.MAX_VALUE/2,0];const f=r.record(0,{...sample(),v});
  assert.ok(Number.isFinite(f.speed));assert.equal(f.speed,Math.hypot(...v));assert.deepEqual(f.v,v);return {speed:f.speed};
});
check('RT19','Deterministic adversarial clock accounting across stalls and failures','high',()=>{
  let seed=0x12345678;const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2**32;};
  const c=createClock();let elapsed=0,maxError=0,failures=0,alpha=0;
  for(let i=0;i<3000;i++){
    const h=rand()*0.6;elapsed+=h;let count=0;const fail=rand()<0.2;const limit=1+Math.floor(rand()*10);
    const marker=new Error('injected fault');
    try{const result=c.advance(h,()=>{if(fail&&++count===limit)throw marker;});alpha=result.alpha;}
    catch(e){assert.equal(e,marker);alpha=0;failures++;}
    const error=Math.abs(c.time+c.droppedSeconds+alpha*c.dt-elapsed);maxError=Math.max(error,maxError);assert.ok(error<1e-8);
  }
  assert.ok(failures>0);return {iterations:3000,failures,maxError};
});
check('RT20','Gate fails closed for missing, duplicate or invalid results','high',()=>{
  assert.equal(gate([]),'HOLD_LAB');assert.equal(gate([{status:'UNKNOWN',severity:'high'}]),'HOLD_LAB');
  assert.equal(gate([{id:'A',status:'PASS',severity:'high'},{id:'A',status:'PASS',severity:'high'}]),'HOLD_LAB');
  assert.equal(gate([{id:'A',status:'PASS',severity:'high'}],['A','B']),'HOLD_LAB');return 'negative controls rejected';
});
check('RT21','Invalid callback does not change accumulated time','high',()=>{
  const c=createClock();assert.throws(()=>c.advance(2,null),RangeError);assert.equal(c.tick,0);assert.equal(c.droppedSeconds,0);
  c.advance(c.dt,()=>{});assert.equal(c.tick,1);return 'invalid callback rejected before time mutation';
});

function gate(rows,expected){
  if(!rows.length||rows.some(x=>!['PASS','FAIL'].includes(x.status)||!['high','medium'].includes(x.severity)))return 'HOLD_LAB';
  const ids=rows.map(x=>x.id).filter(Boolean);
  if(new Set(ids).size!==ids.length || (expected&&(ids.length!==expected.length||expected.some(id=>!ids.includes(id)))))return 'HOLD_LAB';
  return rows.some(x=>x.status==='FAIL'&&x.severity==='high')?'HOLD_LAB':rows.some(x=>x.status==='FAIL')?'REVIEW_LAB':'GO_LAB_ONLY';
}
const provenance=Object.fromEntries(['core.mjs','clock.mjs','telemetry.mjs','redteam.mjs'].map(name=>{const b=readFileSync(new URL(name,import.meta.url));return [name,createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex')];}));
const report={scope:'Isolated generic rigid-body and software robustness tests; no flight qualification',runtime:process.version,gitBlobHashes:provenance,results,summary:{pass:results.filter(x=>x.status==='PASS').length,fail:results.filter(x=>x.status==='FAIL').length,gate:gate(results,Array.from({length:21},(_,i)=>'RT'+String(i+1).padStart(2,'0')))},notRun:['Aircraft-specific aerodynamics and performance','Cockpit and real-device tests','Human pilot evaluation','Formal training qualification']};
console.log(JSON.stringify(report,null,2));
process.exitCode=report.summary.gate==='GO_LAB_ONLY'?0:1;
