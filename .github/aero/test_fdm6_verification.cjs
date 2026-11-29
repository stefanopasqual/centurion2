/* node .github/aero/test_fdm6_verification.cjs
 * S1 numerical verification of the PRODUCTION fdm6 integrator and ISA model.
 * References are independent of fdm6 code: closed-form kinematics, a separately
 * coded RK4 rigid-body solver, and the U.S. Standard Atmosphere 1976 equations.
 * Tolerances are predeclared CENTURION project limits, not NASA/FAA criteria.
 * This is verification (equations solved correctly), NOT validation against
 * any real aircraft. Aerodynamic data remain gameplay estimates.
 */
'use strict';
const assert=require('node:assert/strict');
const f=require('./fdm6.js'),a=require('./aero_core.js');
const out={};
// ---- 1. Constant gravity, zero loads: analytic trajectory (10 s, 120 Hz)
{
  const I=f.inertia({icona:'f16',m:12000,S:27.87,span:9.96},12000);
  const s={r:[0,1000,0],v:[50,0,-20],q:[0,0,0,1],w:[0,0,0]};
  for(let i=0;i<1200;i++)f.integrate(s,1/120,[0,0,0],[0,0,0],I,12000);
  const g=a.GRAVITY,err=Math.hypot(s.r[0]-500,s.r[1]-(1000-g*50),s.r[2]+200);
  out.gravityPositionErrorM=err;
  assert.ok(err<1e-9,'analytic free-flight position '+err);
  assert.ok(Math.abs(s.v[1]+g*10)<1e-9,'analytic vertical velocity');
}
// ---- 2. Torque-free asymmetric body with cross inertia: order + invariants
const jet={icona:'f16',m:12000,S:27.87,span:9.96};
const I=f.inertia(jet,jet.m),w0=[0.6,-0.9,1.4];
const Iw=w=>[I.ix*w[0],I.iy*w[1]+I.iyz*w[2],I.iyz*w[1]+I.iz*w[2]];
const cr=(p,q)=>[p[1]*q[2]-p[2]*q[1],p[2]*q[0]-p[0]*q[2],p[0]*q[1]-p[1]*q[0]];
const solve=b=>[b[0]/I.ix,(I.iz*b[1]-I.iyz*b[2])/I.det,(I.iy*b[2]-I.iyz*b[1])/I.det];
function der(y){
  const q=y.slice(0,4),w=y.slice(4),wd=solve(cr(Iw(w),w));
  return [.5*(q[3]*w[0]+q[1]*w[2]-q[2]*w[1]),.5*(q[3]*w[1]+q[2]*w[0]-q[0]*w[2]),
    .5*(q[3]*w[2]+q[0]*w[1]-q[1]*w[0]),-.5*(q[0]*w[0]+q[1]*w[1]+q[2]*w[2]),...wd];
}
function rk4(T,h){
  let y=[0,0,0,1,...w0];
  for(let i=0,n=Math.round(T/h);i<n;i++){
    const k1=der(y),k2=der(y.map((v,j)=>v+h/2*k1[j])),k3=der(y.map((v,j)=>v+h/2*k2[j])),
      k4=der(y.map((v,j)=>v+h*k3[j]));
    y=y.map((v,j)=>v+h/6*(k1[j]+2*k2[j]+2*k3[j]+k4[j]));
    const m=Math.hypot(...y.slice(0,4));for(let j=0;j<4;j++)y[j]/=m;
  }
  return y;
}
const T=10,ref=rk4(T,1/8000),refCheck=rk4(T,1/16000);
assert.ok(Math.hypot(...ref.map((v,i)=>v-refCheck[i]))<1e-10,'RK4 reference self-converged');
const qdist=(p,q)=>Math.min(Math.hypot(...p.map((v,i)=>v-q[i])),Math.hypot(...p.map((v,i)=>v+q[i])));
function run(hz,seconds){
  const s={r:[0,0,0],v:[0,0,0],q:[0,0,0,1],w:w0.slice()};
  for(let i=0,n=Math.round(seconds*hz);i<n;i++)f.integrate(s,1/hz,[0,0,0],[0,0,0],I,jet.m);
  return s;
}
out.convergence=[];
let prev=null;
for(const hz of [60,120,240,480]){
  const s=run(hz,T);
  const ew=Math.hypot(...s.w.map((v,i)=>v-ref[4+i])),eq=qdist(s.q,ref.slice(0,4));
  const row={hz,omegaErrRadS:ew,quatErr:eq};
  if(prev){row.orderOmega=Math.log2(prev.ew/ew);row.orderQuat=Math.log2(prev.eq/eq);
    assert.ok(row.orderOmega>1.9&&row.orderOmega<2.1,'omega order '+row.orderOmega);
    assert.ok(row.orderQuat>1.9&&row.orderQuat<2.1,'attitude order '+row.orderQuat);}
  out.convergence.push(row);prev={ew,eq};
}
assert.ok(out.convergence[1].omegaErrRadS<1e-4,'120 Hz omega error after 10 s');
const E=w=>{const h=Iw(w);return .5*(w[0]*h[0]+w[1]*h[1]+w[2]*h[2]);};
{
  const s={r:[0,0,0],v:[0,0,0],q:[0,0,0,1],w:w0.slice()};
  const E0=E(s.w),H0=f.rotate(s.q,Iw(s.w)),Hn=Math.hypot(...H0);
  let dE30=0,dH30=0,dE600=0,dH600=0;
  for(let i=1;i<=600*120;i++){
    f.integrate(s,1/120,[0,0,0],[0,0,0],I,jet.m);
    const e=Math.abs(E(s.w)-E0)/E0,H=f.rotate(s.q,Iw(s.w));
    const h=Math.hypot(...H.map((v,j)=>v-H0[j]))/Hn;
    if(i<=30*120){dE30=Math.max(dE30,e);dH30=Math.max(dH30,h);}
    dE600=Math.max(dE600,e);dH600=Math.max(dH600,h);
  }
  Object.assign(out,{energyDrift30s:dE30,momentumDrift30s:dH30,energyDrift600s:dE600,momentumDrift600s:dH600});
  // Measured 29/11/2026: E 8.4e-6, H 8.5e-5 at 30 s (bounded, ~same at 600 s).
  // These guards catch regressions only. The design target proposed in the
  // Hyperrealism report (<1e-6 relative over 30 s) is NOT met by the current
  // 2nd-order integrator: tracked as open anomaly S1-A1.
  out.designTarget30s=1e-6;out.designTargetMet=dE30<1e-6&&dH30<1e-6;
  assert.ok(dE30<2e-5&&dH30<2e-4,'30 s invariant drift regression guard');
  assert.ok(dE600<1e-4&&dH600<2e-4,'600 s invariant drift at 120 Hz');
  assert.ok(Math.abs(Math.hypot(...s.q)-1)<1e-12,'unit quaternion');
}
// ---- 3. ISA against U.S. Standard Atmosphere 1976 (geopotential altitude)
{
  const R=287.053,g=9.80665;
  const r11=1.225*Math.pow(216.65/288.15,g/(.0065*R)-1);
  const r20=r11*Math.exp(-g*9000/(R*216.65));
  const ussa=h=>h<=11000?[288.15-.0065*h,1.225*Math.pow((288.15-.0065*h)/288.15,g/(.0065*R)-1)]:
    h<=20000?[216.65,r11*Math.exp(-g*(h-11000)/(R*216.65))]:
    [216.65+.001*(h-20000),r20*Math.pow((216.65+.001*(h-20000))/216.65,-(g/(.001*R)+1))];
  // Published USSA-1976 table anchors (kg/m^3) guard the reference itself.
  for(const [h,rho] of [[0,1.2250],[11000,.36392],[20000,.088035],[30000,.018012]])
    assert.ok(Math.abs(ussa(h)[1]-rho)/rho<2e-4,'reference anchor '+h);
  let maxT=0,maxRho=0;
  for(let h=0;h<=30000;h+=250){
    const m=a.isa(h),r=ussa(h);
    maxT=Math.max(maxT,Math.abs(m.temp-r[0]));maxRho=Math.max(maxRho,Math.abs(m.rho-r[1])/r[1]);
  }
  Object.assign(out,{isaMaxTempErrK:maxT,isaMaxRhoRelErr:maxRho});
  assert.ok(maxT<.01,'ISA temperature 0-30 km '+maxT);
  assert.ok(maxRho<1e-4,'ISA density 0-30 km '+maxRho);
  assert.ok(Math.abs(a.isa(0).soundSpeed-340.29)<.01,'sea-level speed of sound');
}
console.log('S1_VERIFICATION '+JSON.stringify(out));
console.log('PASS S1 verification: analytic gravity, 2nd-order convergence, invariant regression guard, ISA 0-30 km'+(out.designTargetMet?'':' | OPEN S1-A1: invariant drift above 1e-6 design target'));
