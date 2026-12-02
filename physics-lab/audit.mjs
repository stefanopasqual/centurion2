// Reproducible measurements for the isolated, generic rigid-body laboratory.
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {createClock} from './clock.mjs';
import {createKernel,massProperties,rotate,state} from './core.mjs';

const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const dirty=execFileSync('git',['status','--porcelain','--','physics-lab'],{encoding:'utf8'}).trim().length>0;
const h=1/120, zero={gravity:[0,0,0]}, sphere=massProperties(2,[3,0,0,0,3,0,0,0,3]);
const magnitude=v=>Math.hypot(...v), error=(a,b)=>magnitude(a.map((x,i)=>x-b[i]));
const difference=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
const evolve=(k,s,n,dt=h)=>{for(let i=0;i<n;i++)s=k.step(s,i*dt,dt);return s;};
const rows=[];
function measure(name,absTolerance,relativeTolerance,run){
  const start=performance.now();
  try{
    const result=run();
    const pass=Number.isFinite(result.absoluteError)&&Number.isFinite(result.relativeError)&&
      result.absoluteError<=absTolerance&&result.relativeError<=relativeTolerance&&result.otherPass!==false;
    rows.push({name,revision,dirty,absoluteTolerance:absTolerance,relativeTolerance,...result,
      durationMs:performance.now()-start,status:pass?'PASS':'FAIL'});
  }catch(e){rows.push({name,revision,dirty,absoluteTolerance:absTolerance,relativeTolerance,
    absoluteError:null,relativeError:null,durationMs:performance.now()-start,status:'FAIL',error:String(e)});}
}
measure('uniform translation and linear momentum',1e-9,1e-10,()=>{
  const start=state([1,2,3],[2,-3,4]),s=evolve(createKernel(sphere,zero),start,1200);
  const expected=[21,-28,43],absoluteError=error(s.r,expected);
  const momentumError=error(s.v.map(x=>2*x),start.v.map(x=>2*x));
  return {absoluteError,relativeError:absoluteError/magnitude(expected),unit:'m',momentumErrorKgMS:momentumError,momentumToleranceKgMS:1e-12,otherPass:momentumError<1e-12};
});
measure('analytic free fall',1e-10,1e-10,()=>{
  const s=evolve(createKernel(sphere),state([0,0,100],[3,0,0]),240),expected=[6,0,100-.5*9.80665*4];
  const absoluteError=error(s.r,expected);
  return {absoluteError,relativeError:absoluteError/magnitude(expected),unit:'m'};
});
measure('elementary rotations',1e-14,1e-14,()=>{
  const t=Math.SQRT1_2,cases=[[[t,0,0,t],[0,1,0],[0,0,1]],[[0,t,0,t],[0,0,1],[1,0,0]],[[0,0,t,t],[1,0,0],[0,1,0]]];
  const absoluteError=Math.max(...cases.map(([q,v,expected])=>error(rotate(q,v),expected)));
  return {absoluteError,relativeError:absoluteError,unit:'dimensionless'};
});
measure('composed rotations',1e-14,1e-14,()=>{
  const t=Math.SQRT1_2,composed=[.5,.5,-.5,.5],v=[.3,-.4,.8];
  // Independent matrices for Rx(pi/2), then Ry(pi/2).
  const expected=[v[1],-v[2],-v[0]],absoluteError=error(rotate(composed,v),expected);
  return {absoluteError,relativeError:absoluteError/magnitude(v),unit:'dimensionless'};
});
measure('inverse rotation and translation',1e-13,1e-13,()=>{
  let seed=17,max=0,rel=0;
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  for(let i=0;i<1000;i++){
    const raw=Array.from({length:4},()=>2*rand()-1),n=magnitude(raw),q=raw.map(x=>x/n);
    const v=Array.from({length:3},()=>2*rand()-1),offset=[3,-5,2],world=rotate(q,v).map((x,j)=>x+offset[j]);
    const inverse=[-q[0],-q[1],-q[2],q[3]],back=rotate(inverse,world.map((x,j)=>x-offset[j]));
    const e=error(back,v);max=Math.max(max,e);rel=Math.max(rel,e/Math.max(1,magnitude(v)));
  }
  return {absoluteError:max,relativeError:rel,unit:'m',samples:1000};
});
measure('quaternion norm',1e-12,1e-12,()=>{
  const p=massProperties(5,[3,.2,.1,.2,4,.3,.1,.3,5]),k=createKernel(p,zero);
  let s=state(undefined,undefined,undefined,[.6,.4,.8]),max=0;
  for(let i=0;i<1200;i++){s=k.step(s,i*h,h);max=Math.max(max,Math.abs(magnitude(s.q)-1));}
  return {absoluteError:max,relativeError:max,unit:'dimensionless'};
});
measure('torque-free body conservation',1e-3,1e-4,()=>{
  const p=massProperties(5,[3,.2,.1,.2,4,.3,.1,.3,5]),k=createKernel(p,zero);
  const start=state(undefined,undefined,undefined,[.6,.4,.8]),a=k.invariants(start),b=k.invariants(evolve(k,start,2400));
  const absoluteError=error(a.angularMomentumWorld,b.angularMomentumWorld),relativeError=absoluteError/magnitude(a.angularMomentumWorld);
  const energyRelativeError=Math.abs(a.rotationalEnergy-b.rotationalEnergy)/a.rotationalEnergy;
  return {absoluteError,relativeError,unit:'kg m²/s',energyRelativeError,energyRelativeTolerance:1e-4,otherPass:energyRelativeError<1e-4};
});
measure('midpoint convergence order',.2,.1,()=>{
  const k=createKernel(massProperties(1,[2,0,0,0,2,0,0,0,3]),zero),a=.7,b=.8,f=.4;
  const solve=hz=>{const s=evolve(k,state(undefined,undefined,undefined,[a,0,b]),10*hz,1/hz);return error(s.w,[a*Math.cos(f*10),a*Math.sin(f*10),b]);};
  const coarse=solve(60),fine=solve(120),order=Math.log2(coarse/fine),absoluteError=Math.abs(order-2);
  return {absoluteError,relativeError:absoluteError/2,unit:'order',coarseErrorRadPerSec:coarse,fineErrorRadPerSec:fine,observedOrder:order};
});
measure('SI force mass acceleration consistency',1e-10,1e-10,()=>{
  const loads=()=>({force:[6,0,0],moment:[0,0,0]}),s=evolve(createKernel(sphere,{...zero,loads}),state(),480);
  const absoluteError=Math.abs(s.r[0]-24),velocityError=Math.abs(s.v[0]-12);
  return {absoluteError,relativeError:absoluteError/24,unit:'m',velocityErrorMPerS:velocityError,velocityToleranceMPerS:1e-10,otherPass:velocityError<1e-10};
});
measure('frame-rate independence',0,0,()=>{
  const k=createKernel(sphere,{...zero,loads:(_s,t)=>({force:[Math.sin(t),0,0],moment:[0,0,.2*Math.cos(t)]})});
  const run=fps=>{const c=createClock();let s=state();for(let i=0;i<fps*10;i++)c.advance(1/fps,(t,dt)=>{s=k.step(s,t,dt);});return {s,c};};
  const base=run(120),flatten=s=>[...s.r,...s.v,...s.q,...s.w];let absoluteError=0,valid=true;
  for(const fps of [5,10,15,30,60,90]){const r=run(fps);absoluteError=Math.max(absoluteError,difference(flatten(r.s),flatten(base.s)));valid&&=r.c.tick===1200&&r.c.droppedSeconds===0;}
  return {absoluteError,relativeError:absoluteError,unit:'maximum state component',otherPass:valid};
});
measure('120 minute propagation',1e-6,1e-6,()=>{
  const k=createKernel(sphere,zero),s=evolve(k,state([0,0,0],[1,0,0],[0,0,0,1],[0,0,.02]),864000);
  const angle=.02*7200,q=[0,0,Math.sin(angle/2),Math.cos(angle/2)];
  const absoluteError=Math.min(error(s.q,q),error(s.q,q.map(x=>-x))),positionError=Math.abs(s.r[0]-7200);
  return {absoluteError,relativeError:absoluteError,unit:'quaternion chord distance',positionErrorM:positionError,positionToleranceM:1e-5,otherPass:positionError<1e-5};
});
measure('numeric invalid-input stress',0,0,()=>{
  const bad=[()=>state([NaN,0,0]),()=>state(undefined,undefined,[0,0,0,0]),()=>state(undefined,undefined,[Infinity,0,0,1]),
    ()=>massProperties(0,[1,0,0,0,1,0,0,0,1]),()=>massProperties(1,[1,0,0,0,0,0,0,0,1]),
    ()=>massProperties(1,[1,0,0,0,1,0,0,0,1e-14]),()=>rotate([0,0,0,0],[1,0,0]),()=>createClock({hz:1e308})];
  let failures=0;for(const f of bad){try{f();failures++;}catch(e){if(!(e instanceof RangeError))failures++;}}
  return {absoluteError:failures,relativeError:failures/bad.length,unit:'unexpected acceptances',samples:bad.length};
});
console.log(JSON.stringify({revision,dirty,node:process.version,platform:process.platform,arch:process.arch,rows},null,2));
if(rows.some(r=>r.status==='FAIL'))process.exitCode=1;
