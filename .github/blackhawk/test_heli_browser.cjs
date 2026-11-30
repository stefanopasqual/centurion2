'use strict';
/*
 * CENTURION 2 - helicopter Free Flight browser check on the BUILT site (recreational mode).
 * Real Chromium, mobile touch profile, real volo.js/heli_fdm.js/three.js, touch events through
 * the Chrome DevTools protocol. Emulated phone and software GPU: NOT physical-device evidence.
 * Usage: node .github/blackhawk/test_heli_browser.cjs <siteDir> [outDir]
 * Env: CHROME_PATH (optional browser binary), PLAYWRIGHT_DIR (optional node_modules folder).
 */
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const site=path.resolve(process.argv[2]||'extracted/site');
const outDir=path.resolve(process.argv[3]||'heli-browser-report');
const pwPaths=[process.env.PLAYWRIGHT_DIR,path.resolve('historical-operations/node_modules'),path.resolve('node_modules')].filter(Boolean);
let pw=null;for(const p of pwPaths){try{pw=require(require.resolve('playwright',{paths:[p]}));break;}catch(e){}}
if(!pw)pw=require('playwright');
const {chromium,devices}=pw;
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json',
  '.glb':'model/gltf-binary','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.hdr':'application/octet-stream'};
const server=http.createServer((req,res)=>{
  const u=decodeURIComponent(req.url.split('?')[0]);const f=path.join(site,u.endsWith('/')?u+'index.html':u);
  if(!f.startsWith(site)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end();}
  res.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);
});
const results=[];
const grade=(aircraft,test,ok,detail)=>{results.push({aircraft,test,pass:!!ok,detail});
  console.log(`${ok?'PASS':'FAIL'} HELI-BROWSER ${aircraft} ${test} | ${detail}`);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=`http://127.0.0.1:${server.address().port}/`;
  fs.mkdirSync(outDir,{recursive:true});
  // CI runners ship Google Chrome (same as historical-operations/test-pbr.cjs); CHROME_PATH overrides it.
  const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  try{
    // 0. Free Flight must start for a jet and both helicopters (regression: partenza() before creaGiocatore()).
    {
      const page=await (await browser.newContext({...devices['Pixel 7 landscape']})).newPage();
      await page.goto(base+'index.html');await page.waitForFunction(()=>typeof VOLO!=='undefined');
      for(const a of ['F16','UH60','MH6']){
        const r=await page.evaluate(async a=>{try{VOLO.apri();await new Promise(r=>setTimeout(r,500));
          VOLO.avvia({aereo:a,partenza:'volo',comandi:'touch'});await new Promise(r=>setTimeout(r,800));
          return {ok:!!(VOLO.stato&&VOLO.stato.pl.A),name:VOLO.stato.pl.A.nome};}catch(e){return {ok:false,err:String(e)};}},a);
        grade(a,'Avvio volo libero',r.ok,r.ok?r.name:r.err);
      }
      await page.context().close();
    }
    for(const id of ['UH60','MH6']){
      const ctx=await browser.newContext({...devices['Pixel 7 landscape']});
      await ctx.addInitScript(a=>{localStorage.setItem('centurion_volo_pref',JSON.stringify({aereo:a,partenza:'volo',comandi:'touch',audio:true,nemici:0,sam:false,ora:'giorno'}));},id);
      const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto(base+'index.html');await page.waitForFunction(()=>typeof VOLO!=='undefined');
      await page.evaluate(()=>VOLO.apri());await page.waitForSelector('#vl-go',{state:'visible'});
      await page.tap('#vl-go');   // real tap: starts audio and the flight like a user
      await page.waitForFunction(()=>VOLO.stato&&VOLO.stato.pl.rotorSim&&VOLO.stato.t>1,null,{timeout:30000});
      const cdp=await ctx.newCDPSession(page);
      const box=async sel=>{const b=await page.locator(sel).boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2,b};};
      const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y,id])=>({x,y,id}))});
      const state=()=>page.evaluate(()=>{const S=VOLO.stato,P=S.pl,s=P.rotorSim,q=s.q;
        const rot=(v)=>{const [x,y,z]=v,qx=q[0],qy=q[1],qz=q[2],qw=q[3];const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);
          return [x+qw*tx+qy*tz-qz*ty,y+qw*ty+qz*tx-qx*tz,z+qw*tz+qx*ty-qy*tx];};
        const nose=rot([0,0,1]),right=rot([-1,0,0]),up=rot([0,1,0]);
        return {in:Object.assign({},S.in),thr:S.thr,t:S.t,v:s.v.slice(),nose,right,
          heading:Math.atan2(-nose[0],nose[2])*57.2958,bank:Math.atan2(-right[1],up[1])*57.2958,rpm:s.rpm,
          alt:s.r[1],vivo:P.vivo,audio:window.CENTURION_HELI_AUDIO?Object.assign({},window.CENTURION_HELI_AUDIO):null};});
      const restart=async()=>{await page.evaluate(()=>{VOLO.avvia(VOLO.stato.cfg);});
        await page.waitForFunction(()=>VOLO.stato&&VOLO.stato.pl.rotorSim&&VOLO.stato.t>1);};
      const stick=await box('#vl-stickzona'),R=70;
      // 1. Touch stick right / left / back / forward: command sign and aircraft response, then release.
      const axis=async(dx,dy,label,check)=>{
        await restart();const s0=await state();
        await touch('touchStart',[[stick.x,stick.y,1]]);await touch('touchMove',[[stick.x+dx*R*1.3,stick.y+dy*R*1.3,1]]);
        await sleep(250);const held=await state();await sleep(2500);const after=await state();
        await touch('touchEnd',[]);await sleep(500);const rel=await state();
        const v=after.v,along=v[0]*after.nose[0]+v[2]*after.nose[2],side=v[0]*after.right[0]+v[2]*after.right[2];
        const ok=check(held.in,{along,side})&&rel.in.sx===0&&rel.in.sy===0;
        grade(id,'Touch '+label,ok,`comando sx=${held.in.sx.toFixed(2)} sy=${held.in.sy.toFixed(2)}; risposta lungo muso ${along.toFixed(2)} m/s, laterale ${side.toFixed(2)} m/s; al rilascio sx=${rel.in.sx} sy=${rel.in.sy}`);
      };
      await axis(1,0,'cloche destra',(i,r)=>i.sx>.9&&Math.abs(i.sy)<.1&&r.side>.5);
      await axis(-1,0,'cloche sinistra',(i,r)=>i.sx<-.9&&Math.abs(i.sy)<.1&&r.side<-.5);
      await axis(0,-1,'cloche avanti',(i,r)=>i.sy<-.9&&Math.abs(i.sx)<.1&&r.along>.5);
      await axis(0,1,'cloche indietro',(i,r)=>i.sy>.9&&Math.abs(i.sx)<.1&&r.along<-.5);
      // 2. Pedals by touch: right pedal yaws right, release clears the command.
      for(const [sel,sign,label] of [['#vl-peddx',1,'pedale destro'],['#vl-pedsx',-1,'pedale sinistro']]){
        await restart();const p=await box(sel);const s0=await state();
        await touch('touchStart',[[p.x,p.y,2]]);await sleep(250);const held=await state();await sleep(1500);const after=await state();
        await touch('touchEnd',[]);await sleep(500);const rel=await state();
        const dh=((after.heading-s0.heading+540)%360)-180;
        grade(id,'Touch '+label,held.in.rud===sign&&Math.sign(dh)===sign&&Math.abs(dh)>5&&rel.in.rud===0,
          `rud=${held.in.rud}, prua ${dh.toFixed(1)}° in 1,5 s, al rilascio rud=${rel.in.rud}`);
      }
      // 3. Collective lever by touch: drag up raises the collective, drag down lowers it.
      {
        await restart();const m=await box('#vl-manetta');const s0=await state();
        await touch('touchStart',[[m.x,m.b.y+m.b.height*.15,3]]);await sleep(200);const up=await state();
        await touch('touchMove',[[m.x,m.b.y+m.b.height*.85,3]]);await sleep(200);const dn=await state();await touch('touchEnd',[]);
        grade(id,'Touch collettivo',up.thr>s0.thr&&dn.thr<up.thr&&Math.abs(up.thr-.85)<.05&&Math.abs(dn.thr-.15)<.05,
          `trim ${s0.thr.toFixed(2)} → su ${up.thr.toFixed(2)} → giù ${dn.thr.toFixed(2)}`);
      }
      // 4. Simultaneous touches: stick + pedal held together, then pointer cancel clears both.
      {
        await restart();const p=await box('#vl-peddx');
        await touch('touchStart',[[stick.x,stick.y,4]]);await touch('touchMove',[[stick.x+R*1.3,stick.y,4]]);
        await touch('touchStart',[[stick.x+R*1.3,stick.y,4],[p.x,p.y,5]]);await sleep(250);const both=await state();
        // CDP touchEnd lists the finger being lifted: release only the pedal finger
        await touch('touchEnd',[[p.x,p.y,5]]);await sleep(500);const one=await state();
        await touch('touchCancel',[]);await sleep(500);const none=await state();
        grade(id,'Touch simultanei e annullamento',both.in.sx>.9&&both.in.rud===1&&one.in.sx>.9&&one.in.rud===0&&none.in.sx===0&&none.in.rud===0,
          `insieme sx=${both.in.sx.toFixed(2)} rud=${both.in.rud}; dopo rilascio pedale sx=${one.in.sx.toFixed(2)} rud=${one.in.rud}; dopo annullamento sx=${none.in.sx} rud=${none.in.rud}`);
      }
      // 5. Audio and rotors: sound and rotor mesh both follow the same rotor RPM, also when RPM drops.
      {
        await restart();
        const sample=()=>page.evaluate(async()=>{const P=VOLO.stato.pl,u=P.obj&&P.obj.userData.uh60Rotors,m=u&&u.main;
          if(!m)return null;const ax=m.userData.centurionRotorAxis||(m.name==='rotor_main'?'y':'z');
          // rate per second of SIMULATED time: the game clamps long frames, so wall time is not the reference
          const a0=m.rotation[ax],t0=VOLO.stato.t;await new Promise(r=>setTimeout(r,1500));
          return {rate:(m.rotation[ax]-a0)/Math.max(1e-3,VOLO.stato.t-t0),rpm:P.rotorSim.rpm,audio:window.CENTURION_HELI_AUDIO&&Object.assign({},window.CENTURION_HELI_AUDIO)};});
        const on=await sample();
        await page.evaluate(()=>{const P=VOLO.stato.pl;P.fuel=0;P.rotorSim.fuel=0;});await sleep(4000);
        const off=await sample();
        const ok=on&&off&&on.audio&&off.audio&&Math.abs(on.audio.rpm-on.rpm)<.05&&off.rpm<on.rpm-.1&&
          off.audio.gain<on.audio.gain&&off.audio.bladeHz<on.audio.bladeHz&&off.rate<on.rate&&
          Math.abs(on.rate/27/on.rpm-1)<.15;
        grade(id,'Audio e rotori',ok,!on?'nodo rotore principale non trovato':
          `motore acceso: RPM ${on.rpm.toFixed(2)}, rotore ${on.rate.toFixed(1)} rad/s, audio ${on.audio?on.audio.gain.toFixed(3)+' / '+on.audio.bladeHz.toFixed(1)+' Hz':'assente'}; `+
          `senza carburante: RPM ${off.rpm.toFixed(2)}, rotore ${off.rate.toFixed(1)} rad/s, audio ${off.audio?off.audio.gain.toFixed(3)+' / '+off.audio.bladeHz.toFixed(1)+' Hz':'assente'}`);
      }
      // 6. Frame pacing in this emulated, software-rendered browser (informational only).
      {
        await restart();
        const f=await page.evaluate(()=>new Promise(r=>{const t=[];let last=performance.now();const end=last+4000;
          (function k(n){t.push(n-last);last=n;if(n<end)requestAnimationFrame(k);else{t.sort((a,b)=>a-b);r({n:t.length,p50:t[t.length>>1],p99:t[Math.floor(t.length*.99)]});}})(last);}));
        results.push({aircraft:id,test:'Frame time (informativo, SwiftShader emulato)',pass:null,
          detail:`${f.n} frame, p50 ${f.p50.toFixed(1)} ms, p99 ${f.p99.toFixed(1)} ms`});
        console.log(`INFO HELI-BROWSER ${id} frame time | ${f.n} frame, p50 ${f.p50.toFixed(1)} ms, p99 ${f.p99.toFixed(1)} ms`);
        await page.screenshot({path:path.join(outDir,`heli-${id}-pixel7-landscape.png`)});
      }
      grade(id,'Nessun errore JavaScript',errors.length===0,errors.length?errors.slice(0,3).join(' | '):'nessuno');
      await ctx.close();
    }
  }finally{await browser.close();server.close();}
  const failed=results.filter(r=>r.pass===false);
  fs.writeFileSync(path.join(outDir,'heli-browser-report.json'),JSON.stringify({
    scope:'Built site in headless Chromium, Pixel 7 landscape emulation, SwiftShader. Not a physical phone, not measured audio output.',
    results},null,1));
  console.log(`HELI_BROWSER_TOTAL ${results.filter(r=>r.pass).length}/${results.filter(r=>r.pass!==null).length} PASS`);
  if(failed.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;try{server.close();}catch(_){}});
