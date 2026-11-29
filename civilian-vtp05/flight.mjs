// Isolated civilian glider point-mass verification only. No attitude or controls.
import {createKernel,massProperties,state} from './core.mjs';
import {createClock} from './clock.mjs';
import {createRecorder} from './telemetry.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const model=JSON.parse(readFileSync('model.json','utf8'));
const {g,rho,S}=model.constants,K=model.knots,C=model.pchipCoefficients;
function drag(cl){if(!Number.isFinite(cl)||cl<K[0][0]||cl>K.at(-1)[0])throw Error('outside calibrated coefficient domain');let j=0;while(j<K.length-2&&cl>K[j+1][0])j++;const x=cl-K[j][0];const cd=((C[0][j]*x+C[1][j])*x+C[2][j])*x+C[3][j];if(!(cd>0&&Number.isFinite(cd)))throw Error('invalid drag');return cd;}
function eq(m,cl,cd){return {v:Math.sqrt(2*m*g/(rho*S*Math.hypot(cl,cd))),ga:-Math.atan2(cd,cl)};}
function run({name,m,cl,wind=0,perturbed=false,duration=30,hz=120,record=true}){
 const cd=drag(cl),e=eq(m,cl,cd),v=e.v*(perturbed?1.1:1),ga=e.ga-(perturbed?.02:0);
 let s=state([0,0,1500],[v*Math.cos(ga)+wind,0,v*Math.sin(ga)]);const start=JSON.parse(JSON.stringify(s));
 const loads=s=>{const x=s.v[0]-wind,z=s.v[2],a=Math.hypot(x,z);if(!(a>1e-9&&Number.isFinite(a)))throw Error('invalid airspeed');const Q=.5*rho*S*a*a,L=Q*cl,D=Q*cd;return {force:[(-D*x-L*z)/a,0,(-D*z+L*x)/a],moment:[0,0,0]};};
 const kernel=createKernel(massProperties(m,[1,0,0,0,1,0,0,0,1]),{gravity:[0,0,-g],loads});
 const clock=createClock({hz,maxSteps:hz,maxRecoverySeconds:1}),rec=createRecorder(duration*10+1),rows=[];
 const E=()=>.5*m*Math.hypot(s.v[0]-wind,s.v[2])**2+m*g*s.r[2],P=()=>.5*rho*S*cd*Math.hypot(s.v[0]-wind,s.v[2])**3;
 const E0=E();let prevE=E0,prevP=P(),work=0,maxIncrease=0;
 const capture=t=>{const a=rec.record(t,s);rows.push([name,t,a.r[0],a.r[2],a.v[0],a.v[2],Math.hypot(a.v[0]-wind,a.v[2]),E()]);};
 if(record)capture(0);
 for(let i=0;i<duration;i++)clock.advance(1,(t,h,tick)=>{s=kernel.step(s,t,h);const en=E(),power=P();work+=(prevP+power)*h/2;maxIncrease=Math.max(maxIncrease,en-prevE);prevE=en;prevP=power;if(record&&(tick+1)%(hz/10)===0)capture((tick+1)/hz);});
 return {name,m,cl,cd,wind,perturbed,hz,duration,start,final:s,ticks:clock.tick,dropped:clock.droppedSeconds,energyResidual:Math.abs(E()-E0+work)/work,maxEnergyIncrease:maxIncrease,rows};
}
const held=model.rows.filter(r=>r.split==='holdout'&&r.predicted);
const runs=held.map(r=>run({name:`polar_${r.m}_${r.speed}`,m:r.m,cl:r.predicted.cl}));
const pt=held.find(r=>r.m===470&&r.speed===107);const c={m:pt.m,cl:pt.predicted.cl,perturbed:true,duration:60};
runs.push(run({...c,name:'transient120'}),run({...c,name:'transient60',hz:60,record:false}),run({...c,name:'transient240',hz:240,record:false}),run({...c,name:'transientWind',wind:5}));
const csv=['case,t_s,x_m,z_m,vx_ground_mps,vz_mps,tas_mps,energy_j',...runs.flatMap(r=>r.rows.map(x=>x.join(',')))].join('\n')+'\n';
writeFileSync('dynamic-flight.csv',csv);writeFileSync('simulation.json',JSON.stringify({scope:model.protocol.scope,traceSHA256:createHash('sha256').update(csv).digest('hex'),runs:runs.map(({rows,...r})=>r),samples:runs.reduce((n,r)=>n+r.rows.length,0),ticks:runs.reduce((n,r)=>n+r.ticks,0)},null,2)+'\n');
