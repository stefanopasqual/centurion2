'use strict';
/*
 * CENTURION 2 - automatic virtual pilot for helicopter controls (recreational Free Flight).
 * Flies the production rotorcraft FDM (heli_fdm.js) with the exact UH60 and MH6 specs that
 * patch_rotor.py installs into Free Flight, at 30 and 60 FPS frame steps.
 * Automated simulated pilot: NOT a human evaluation, NOT certification, NOT OEM data.
 * Usage: node .github/blackhawk/test_heli_autopilot.cjs [outDir]
 */
const fs=require('node:fs'),path=require('node:path');
const fdm=require('../aero/fdm6.js'),heli=require('./heli_fdm.js');
const PI=Math.PI,D=180/PI,G=9.80665;
const outDir=process.argv[2]||path.join(__dirname,'reports');

// ---- production specs, read from the Free Flight patch (single source of truth)
function specFromPatch(id){
  const src=fs.readFileSync(path.join(__dirname,'patch_rotor.py'),'utf8');
  const start=src.indexOf('    '+id+':{');
  if(start<0)throw Error('spec '+id+' not found in patch_rotor.py');
  let i=src.indexOf('{',start),depth=0,end=-1;
  for(;i<src.length;i++){if(src[i]==='{')depth++;else if(src[i]==='}'&&--depth===0){end=i;break;}}
  const body=src.slice(src.indexOf('{',start),end+1).replace(/\/\/[^\n]*/g,'');
  return Function('"use strict";return ('+body+');')();
}
const isaRho=h=>{const T=288.15-.0065*Math.max(0,h);return 1.225*Math.pow(T/288.15,4.2559);};

// ---- helpers
const norm=a=>Math.hypot(...a),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function attitude(s){
  const nose=fdm.rotate(s.q,[0,0,1]),right=fdm.rotate(s.q,[-1,0,0]),up=fdm.rotate(s.q,[0,1,0]);
  return {nose,right,heading:Math.atan2(-nose[0],nose[2])*D,
    pitch:Math.asin(Math.max(-1,Math.min(1,nose[1])))*D,bank:Math.atan2(-right[1],up[1])*D};
}
const finite=s=>[...s.r,...s.v,...s.q,...s.w].every(Number.isFinite)&&Math.abs(norm(s.q)-1)<1e-6;
const wrap=a=>((a+540)%360)-180;

function harness(id,fps){
  const spec=specFromPatch(id),DT=1/fps,mass=spec.m,telemetry=[];
  function create(alt,extra){
    return heli.create(spec,Object.assign({r:[0,alt,0],v:[0,0,0],fuel:spec.fuel,
      collective:spec.collectiveHover,rpm:1},extra||{}));
  }
  // Fly `seconds` with controller(s,t)->{collective,roll,pitch,rudder}; returns per-frame samples.
  function fly(s,phase,seconds,controller){
    const out=[],n=Math.round(seconds*fps),t0=s.time;
    for(let k=0;k<n;k++){
      const cmd=controller(s,s.time-t0);
      const w0=s.w.slice();
      heli.step(s,DT,cmd,{mass,rho:isaRho(s.r[1]),ground:0,windWorld:[0,0,0]});
      const a=attitude(s),o=s.last||{};
      const row={t:s.time,phase,x:s.r[0],alt:s.r[1],z:s.r[2],vx:s.v[0],vs:s.v[1],vz:s.v[2],
        heading:a.heading,pitch:a.pitch,bank:a.bank,wx:s.w[0],wy:s.w[1],wz:s.w[2],
        dw:norm(s.w.map((v,i)=>v-w0[i])),collective:s.collective,rpm:s.rpm,
        rotorPhase:s.rotorPhase,onGround:!!o.onGround,crashed:!!o.crashed,
        hard:!!o.hardLanding,unsafe:!!o.unsafeLanding,nz:o.nz,finite:finite(s),
        nose:a.nose,right:a.right};
      out.push(row);
      if(k%Math.max(1,Math.round(fps/10))===0)telemetry.push(row);
      if(s.crashed)break;
    }
    return out;
  }
  const hold=c=>()=>({collective:c,roll:0,pitch:0,rudder:0});
  // Trim: collective giving zero steady vertical speed in hands-off hover (bisection).
  function trimCollective(alt=120){
    let lo=.2,hi=1;
    for(let i=0;i<30;i++){
      const c=(lo+hi)/2,s=create(alt,{collective:c});
      const r=fly(s,'trim',20,hold(c));
      if(r[r.length-1].vs>0)hi=c;else lo=c;
    }
    return (lo+hi)/2;
  }
  return {spec,DT,create,fly,hold,trimCollective,telemetry,fps,id};
}

function runAircraft(id,fps){
  const H=harness(id,fps),results=[];
  const grade=(test,ok,detail)=>{results.push({aircraft:id,fps,test,pass:!!ok,detail});};
  const c0=H.trimCollective();
  const hover=(alt=120)=>{const s=H.create(alt,{collective:c0});H.fly(s,'settle',5,H.hold(c0));return s;};
  const allFinite=r=>r.every(x=>x.finite&&!x.crashed);

  // 1. Collective: progressive climb then progressive descent
  {
    const s=hover(),up=H.fly(s,'collective+',10,H.hold(c0+.08)),dn=H.fly(s,'collective-',10,H.hold(c0-.08));
    const step=Math.max(1,Math.round(H.fps/10));
    const jerk=r=>{let m=0;for(let i=step;i<r.length;i+=step)m=Math.max(m,Math.abs(r[i].vs-r[i-step].vs));return m;};
    // Progressive = vertical speed changes monotonically (no reversal or oscillation) and ends
    // with the commanded sign; collective servo lag (0.8 s) and inherited climb rate are allowed.
    const mono=(r,sgn)=>{for(let i=step;i<r.length;i+=step)if(sgn*(r[i].vs-r[i-step].vs)<-.02)return false;return true;};
    const climb=mono(up,1)&&up.at(-1).vs>0,descend=mono(dn,-1)&&dn.at(-1).vs<0;
    const maxUp=Math.max(...up.map(x=>x.vs)),maxDn=Math.min(...dn.map(x=>x.vs));
    const j=Math.max(jerk(up),jerk(dn));
    grade('Collettivo',allFinite(up)&&allFinite(dn)&&climb&&descend&&maxUp<12&&maxDn>-12&&j<1.5,
      `trim=${c0.toFixed(3)} salita max ${maxUp.toFixed(2)} m/s (+${(up.at(-1).alt-up[0].alt).toFixed(1)} m), discesa max ${maxDn.toFixed(2)} m/s, Δvs max ${j.toFixed(2)} m/s per 0,1 s`);
  }
  // 2/3. Cyclic: velocity along nose (longitudinal) or right vector (lateral)
  const cyclic=(axis,sign)=>{
    const s=hover(),cmd={collective:c0,roll:0,pitch:0,rudder:0};cmd[axis]=.4*sign;
    const r=H.fly(s,axis+(sign>0?'+':'-'),6,()=>cmd),e=r.at(-1);
    const v=[e.vx,0,e.vz];
    return {r,along:dot(v,[e.nose[0],0,e.nose[2]]),side:dot(v,[e.right[0],0,e.right[2]]),
      dHead:Math.abs(wrap(e.heading-r[0].heading))};
  };
  {
    const fwd=cyclic('pitch',-1),back=cyclic('pitch',1);
    const ok=allFinite(fwd.r)&&allFinite(back.r)&&fwd.along>2&&back.along<-2&&
      Math.abs(fwd.side)<.5*Math.abs(fwd.along)&&Math.abs(back.side)<.5*Math.abs(back.along);
    grade('Ciclico longitudinale',ok,`barra avanti → ${fwd.along.toFixed(2)} m/s lungo il muso; barra indietro → ${back.along.toFixed(2)} m/s; deriva laterale ${fwd.side.toFixed(2)}/${back.side.toFixed(2)} m/s`);
    const rgt=cyclic('roll',1),lft=cyclic('roll',-1);
    const ok2=allFinite(rgt.r)&&allFinite(lft.r)&&rgt.side>2&&lft.side<-2;
    grade('Ciclico laterale',ok2,`barra a destra → ${rgt.side.toFixed(2)} m/s verso destra; a sinistra → ${lft.side.toFixed(2)} m/s; prua ${rgt.dHead.toFixed(1)}°/${lft.dHead.toFixed(1)}°`);
  }
  // 4. Pedals: right pedal turns nose right (heading increases)
  {
    const turn=sign=>{const s=hover();const r=H.fly(s,'pedal',3,()=>({collective:c0,roll:0,pitch:0,rudder:.5*sign}));
      let acc=0;for(let i=1;i<r.length;i++)acc+=wrap(r[i].heading-r[i-1].heading);return {r,acc};};
    const R=turn(1),L=turn(-1);
    grade('Pedali',allFinite(R.r)&&allFinite(L.r)&&R.acc>20&&L.acc<-20,
      `pedale destro ${R.acc.toFixed(1)}° in 3 s, pedale sinistro ${L.acc.toFixed(1)}°`);
  }
  // 5. Hover: hands-off at trim, 30 s
  {
    const s=hover(),r=H.fly(s,'hover',30,H.hold(c0));
    const maxAtt=Math.max(...r.map(x=>Math.max(Math.abs(x.pitch),Math.abs(x.bank))));
    const maxRate=Math.max(...r.map(x=>Math.hypot(x.wx,x.wy,x.wz)));
    const drift=Math.abs(r.at(-1).alt-r[0].alt),hs=Math.max(...r.map(x=>Math.hypot(x.vx,x.vz)));
    const first=r.slice(0,r.length/2),second=r.slice(r.length/2);
    const amp=a=>Math.max(...a.map(x=>Math.abs(x.vs)));
    const growing=amp(second)>amp(first)*1.2+1e-3;
    grade('Hovering',allFinite(r)&&maxAtt<2&&maxRate<.02&&drift<2&&hs<.5&&!growing,
      `30 s mani libere: assetto max ${maxAtt.toFixed(3)}°, velocità angolare max ${maxRate.toFixed(4)} rad/s, deriva quota ${drift.toFixed(2)} m, velocità orizz. max ${hs.toFixed(3)} m/s, ampiezza ${growing?'crescente':'non crescente'}`);
  }
  // 6. Release: full simultaneous deflection 3 s, then neutral 8 s
  {
    const s=hover(150);H.fly(s,'deflect',3,()=>({collective:c0,roll:1,pitch:-1,rudder:1}));
    const r=H.fly(s,'release',8,H.hold(c0));
    const maxDw=Math.max(...r.map(x=>x.dw))*(H.fps/60);
    const settle=r.findIndex(x=>Math.abs(x.bank)<5&&Math.abs(x.pitch)<5&&Math.hypot(x.wx,x.wy,x.wz)<.05);
    const loss=r[0].alt-Math.min(...r.map(x=>x.alt));
    grade('Rilascio comandi',allFinite(r)&&maxDw<.1&&settle>=0&&settle/H.fps<5&&loss<15,
      `Δω max ${maxDw.toFixed(3)} rad/s per frame (60 FPS eq.), livellato in ${settle<0?'mai':(settle/H.fps).toFixed(2)+' s'}, perdita quota ${loss.toFixed(1)} m`);
  }
  // 7. Landing: autopilot descent on vertical-speed hold, then collective down on the ground
  {
    const s=hover(30);let contact=null,integ=0;
    // PI vertical-speed hold: -1.5 m/s above 8 m, -0.5 m/s in the final metres (ground effect)
    const r=H.fly(s,'landing',90,(st)=>{
      const agl=st.r[1]-H.spec.gearHeight,target=agl>8?-1.5:-.5,err=target-st.v[1];
      integ=Math.max(-2,Math.min(2,integ+err*H.DT));
      return {collective:Math.max(0,Math.min(1,c0+.08*err+.05*integ)),roll:0,pitch:0,rudder:0};
    });
    contact=r.findIndex(x=>x.onGround);
    const before=contact>0?r[contact-1]:null;
    const post=contact>=0?H.fly(s,'ground',5,H.hold(.2)):[];
    const stays=post.every(x=>x.onGround&&!x.crashed);
    const att=Math.max(...post.map(x=>Math.max(Math.abs(x.pitch),Math.abs(x.bank))),0);
    const slide=Math.max(...post.map(x=>Math.hypot(x.vx,x.vz)),0);
    const ok=contact>=0&&!r.some(x=>x.hard||x.unsafe||x.crashed)&&before&&before.vs>-1&&stays&&att<5&&slide<.5;
    grade('Atterraggio',ok,contact<0?'nessun contatto entro 90 s':
      `contatto a ${(r[contact].t-r[0].t).toFixed(1)} s, discesa al contatto ${before.vs.toFixed(2)} m/s, a terra 5 s: ${stays?'stabile':'instabile'}, assetto max ${att.toFixed(2)}°, scivolamento max ${slide.toFixed(3)} m/s`);
  }
  // 8. Simultaneous controls: every axis responds with the same sign as when used alone
  {
    const s=hover(),r=H.fly(s,'combined',6,()=>({collective:c0+.05,roll:.3,pitch:-.3,rudder:.3}));
    const e=r.at(-1),v=[e.vx,0,e.vz];
    let yaw=0;for(let i=1;i<r.length;i++)yaw+=wrap(r[i].heading-r[i-1].heading);
    const climb=e.alt-r[0].alt,along=dot(v,[e.nose[0],0,e.nose[2]]);
    const ok=allFinite(r)&&climb>0&&along>0&&yaw>0&&Math.abs(e.bank)<45&&Math.abs(e.pitch)<45;
    grade('Comandi simultanei',ok,`collettivo+ciclico avanti/destra+pedale destro: salita ${climb.toFixed(1)} m, avanzamento ${along.toFixed(2)} m/s, imbardata ${yaw.toFixed(1)}°, bank ${e.bank.toFixed(1)}°`);
  }
  return {results,trim:c0,telemetry:H.telemetry,spec:H.spec,
    script:()=>{const s=hover();const seq=[[3,{collective:c0+.06,roll:0,pitch:0,rudder:0}],[3,{collective:c0,roll:0,pitch:-.4,rudder:0}],
      [3,{collective:c0,roll:.4,pitch:0,rudder:.3}],[4,{collective:c0,roll:0,pitch:0,rudder:0}]];
      for(const [t,c] of seq)H.fly(s,'script',t,()=>c);return s;}};
}

// ---- run both aircraft at 30 and 60 FPS
fs.mkdirSync(outDir,{recursive:true});
const all=[],summary={};
for(const id of ['UH60','MH6']){
  const runs={};
  for(const fps of [60,30]){
    const r=runAircraft(id,fps);runs[fps]=r;all.push(...r.results);
    const rows=r.telemetry.map(x=>[x.phase,x.t.toFixed(3),x.alt.toFixed(3),x.vs.toFixed(3),
      Math.hypot(x.vx,x.vz).toFixed(3),x.heading.toFixed(2),x.pitch.toFixed(2),x.bank.toFixed(2),
      x.collective.toFixed(4),x.rpm.toFixed(4),x.onGround].join(','));
    fs.writeFileSync(path.join(outDir,`autopilot-${id}-${fps}fps.csv`),
      'phase,t,alt_m,vs_ms,hspeed_ms,heading_deg,pitch_deg,bank_deg,collective,rpm,onGround\n'+rows.join('\n')+'\n');
  }
  // 11. Frame-rate consistency: identical scripted flight at 30 and 60 FPS
  const a=runs[60].script(),b=runs[30].script();
  const dp=norm(a.r.map((v,i)=>v-b.r[i])),dq=Math.min(norm(a.q.map((v,i)=>v-b.q[i])),norm(a.q.map((v,i)=>v+b.q[i])));
  all.push({aircraft:id,fps:'30 vs 60',test:'Fluidità (fisica 30/60 FPS)',pass:dp<.5&&dq<1e-3,
    detail:`stessa sequenza di 13 s: scarto posizione ${dp.toExponential(2)} m, scarto assetto ${dq.toExponential(2)}`});
  // Rotor animation phase is driven by rotor RPM (same state the renderer reads).
  const s=heli.create(runs[60].spec,{r:[0,120,0],collective:runs[60].trim,rpm:1,fuel:runs[60].spec.fuel});
  const p0=s.rotorPhase;heli.step(s,1/60,{collective:runs[60].trim},{mass:runs[60].spec.m,rho:1.2,ground:0});
  const rate=((s.rotorPhase-p0+2*PI)%(2*PI))*60/s.rpm;
  all.push({aircraft:id,fps:60,test:'Rotori (fase da RPM)',pass:Math.abs(rate-27)<.5,
    detail:`velocità di fase rotore principale ${rate.toFixed(2)} rad/s per unità di RPM (atteso 27)`});
  summary[id]={trimCollective60:+runs[60].trim.toFixed(4),trimCollective30:+runs[30].trim.toFixed(4)};
}
for(const r of all)console.log(`${r.pass?'PASS':'FAIL'} AUTOPILOT ${r.aircraft} ${r.fps}FPS ${r.test} | ${r.detail}`);
const failed=all.filter(r=>!r.pass);
fs.writeFileSync(path.join(outDir,'autopilot-report.json'),JSON.stringify({
  generated:'node .github/blackhawk/test_heli_autopilot.cjs',fdm:heli.version,
  scope:'Automated virtual pilot on the production rotorcraft FDM; not human, browser, audio or certification evidence.',
  summary,results:all},null,1));
console.log(`AUTOPILOT_TOTAL ${all.length-failed.length}/${all.length} PASS`);
if(failed.length)process.exitCode=1;
