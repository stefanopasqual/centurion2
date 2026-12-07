'use strict';
// Browser software QA of the staged game, not flight training or aircraft performance validation.
// No combat inputs, external services, production authentication changes, or Arcade changes.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('../../historical-operations/node_modules/playwright');
const site=path.resolve(process.argv[2]),origin=process.argv[3];
const root=path.resolve(__dirname,'../..');
const numerical=JSON.parse(fs.readFileSync(path.join(root,'.github/aero/reports/all-aircraft-flight-report.json'),'utf8'));
const helicopter=JSON.parse(fs.readFileSync(path.join(root,'.github/blackhawk/reports/recreational-pilot.json'),'utf8'));
const science=JSON.parse(fs.readFileSync(path.join(site,'ai-academy/science-reference.json'),'utf8'));
const jets=['F16','F15','F2000','F22','SU35','F14','SU57','EA18','A10','KC30','E7','A380'];
const report={schema:1,revision:process.env.GITHUB_SHA||null,scope:'staged real 3D application; non-combat input, menu, lifecycle and clock QA; no real aircraft performance claims',numericalComparison:'coverage and same-build engine provenance; not an identical trajectory comparison',productionAircraftValidated:false,results:[],simulator:null};
const digest=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
for(const [name,value] of Object.entries(science.engine_release.modules)){
  assert.equal(digest(path.join(site,'js',name)),value.sha256,'staged engine changed after release verification: '+name);
}
assert.equal(science.build_revision,report.revision);
assert.equal(helicopter.commit,report.revision);
assert.equal(numerical.buildRevision,report.revision);
assert(numerical.results.length>0&&numerical.counts.FAIL===0,'numerical baseline failed');
assert(helicopter.results.length>0&&helicopter.results.every(r=>typeof r.name==='string'&&r.name.length>0),'missing recreational QA evidence');
report.numericalReports={
  fleet: {revision:numerical.buildRevision,counts:numerical.counts,sha256:digest(path.join(root,'.github/aero/reports/all-aircraft-flight-report.json'))},
  recreational: {revision:helicopter.commit,checks:helicopter.results.length,sha256:digest(path.join(root,'.github/blackhawk/reports/recreational-pilot.json'))}
};
report.engineRelease=science.engine_release;
const byId=new Map(numerical.results.map(r=>[r.summary.name,r.summary.outcome]));
for(const id of [...jets,'UH60'])assert.equal(byId.get(id),'PASS','missing or failed numerical reference '+id);
const mobile={viewport:{width:832,height:384},hasTouch:true,isMobile:true,deviceScaleFactor:1};
const desktop={viewport:{width:1100,height:660},deviceScaleFactor:1};
async function setup(browser,device,id){
  const ctx=await browser.newContext({...device,serviceWorkers:'block'});
  try{
  const page=await ctx.newPage(),errors=[];
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.addInitScript(id=>{localStorage.setItem('centurion_volo_pref',JSON.stringify({aereo:id,partenza:'volo',ora:'giorno',nemici:0,sam:false,diff:'recluta',comandi:'touch',inverti:false,audio:false}));},id);
  await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>typeof APP!=='undefined'&&!!APP.engine&&typeof VOLO!=='undefined',null,{timeout:60000});
  return {ctx,page,errors};
  }catch(e){await ctx.close();throw e;}
}
const wait=(page,fn,arg)=>page.waitForFunction(fn,arg,{timeout:60000});
async function one(browser,id,device,label){
  const result={aircraft:id,device:label,numerical:id==='MH6'?'PASS':byId.get(id),interactive:'FAIL',checks:[]};
  report.results.push(result);
  let ctx;
  try{
    const session=await setup(browser,device,id);ctx=session.ctx;const {page,errors}=session;
    await page.locator('#btn-volo-splash').click();
    const choice=page.locator('[data-k="aereo"][data-v="'+id+'"]');
    await choice.click();
    result.checks.push('aircraft selection');
    await page.locator('#vl-go').click();
    await wait(page,id=>VOLO.stato?.cfg.aereo===id&&VOLO.stato.t>0&&VOLO.stato.pl.vivo,id);
    assert(await page.evaluate(()=>!VOLO.stato.cfg.arcadeMode&&!VOLO.stato.cfg.sam&&VOLO.stato.cfg.nemici===0),'unexpected mode or adversaries');
    assert(await page.evaluate(()=>!!(VOLO.stato.pl.rigid6||VOLO.stato.pl.rotorSim)),'no live flight state');
    assert(await page.locator('#vl-canvas').isVisible());
    assert(await page.evaluate(()=>{const p=VOLO.stato.pl;return [...p.pos.toArray(),...p.vel.toArray(),...p.Q.toArray()].every(Number.isFinite);}), 'invalid game state');
    result.checks.push('real scene started and simulation state initialized');
    if(label==='mobile'){
      const stick=page.locator('#vl-stickzona'),b=await stick.boundingBox();
      assert(b&&b.width>60&&b.height>60,'unusable stick region');
      const p={x:b.x+b.width*.5,y:b.y+b.height*.5,id:1};
      const cdp=await ctx.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...p,x:p.x+24}]});
      await wait(page,()=>VOLO.stato.in.sx>.03);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await wait(page,()=>Math.abs(VOLO.stato.in.sx)<.02);
      await cdp.detach();
      const rotor=id==='MH6'||id==='UH60';
      const slider=page.locator(rotor?'#vl-collective':'#vl-manetta');
      assert(await slider.isVisible(),'missing flight slider');
      const s=await slider.boundingBox();
      assert(s&&s.width>0&&s.height>0);
      await page.touchscreen.tap(s.x+s.width*(rotor?.55:.5),s.y+s.height*.45);
      await wait(page,()=>Number.isFinite(VOLO.stato.thr)&&VOLO.stato.thr>=0&&VOLO.stato.thr<=1);
      const value=await page.evaluate(()=>VOLO.stato.thr);
      assert(Math.abs(value-.55)<.12,'slider input did not reach simulation');
      result.checks.push('touch stick, release and independent slider');
    }else{
      await page.keyboard.down('ArrowRight');
      await wait(page,()=>VOLO.stato.in.sx>.03);
      await page.keyboard.up('ArrowRight');
      await wait(page,()=>Math.abs(VOLO.stato.in.sx)<.08);
      result.checks.push('keyboard stick and release');
    }
    await page.locator('#vl-pausa').click();
    await wait(page,()=>VOLO.stato.pausa);
    const paused=await page.evaluate(()=>VOLO.stato.t);
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(()=>VOLO.stato.t),paused,'clock advanced while paused');
    await page.locator('#vl-riprendi').click();
    await wait(page,t=>!VOLO.stato.pausa&&VOLO.stato.t>t,paused);
    result.checks.push('pause, frozen clock and resume');
    assert(await page.evaluate(()=>{const p=VOLO.stato.pl;return p.vivo&&[...p.pos.toArray(),...p.vel.toArray(),...p.Q.toArray()].every(Number.isFinite);}), 'invalid game state after input');
    await page.locator('#vl-esci').click();
    await wait(page,()=>!VOLO.attivo&&VOLO.stato===null);
    assert.deepEqual(errors,[],'browser page exceptions');
    result.checks.push('exit and cleanup');
    assert.equal(result.numerical,'PASS','numerical test not passed');
    result.interactive='PASS';
    console.log('PASS INTERACTIVE '+JSON.stringify(result));
  }catch(e){result.error=String(e);console.error('FAIL INTERACTIVE '+JSON.stringify(result));}
  finally{if(ctx)await ctx.close();}
}
async function simulator(browser){
  let ctx;const result={interactive:'FAIL',checks:[]};report.simulator=result;
  try{
    const session=await setup(browser,desktop,'A380');ctx=session.ctx;const {page,errors}=session;
    await page.locator('.role-btn[data-role="TRAINER"]').click();
    await wait(page,()=>document.getElementById('app')&&!document.getElementById('app').classList.contains('hidden'));
    const before=await page.evaluate(()=>APP.engine.t);
    await page.locator('#btn-step').click();
    const t=await page.evaluate(()=>APP.engine.t);
    assert(Number.isFinite(t)&&t>before,'step did not advance simulator time');
    await page.locator('#btn-play').click();
    await wait(page,()=>APP.playing);
    await page.locator('#btn-play').click();
    await wait(page,()=>!APP.playing);
    const stopped=await page.evaluate(()=>APP.engine.t);
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(()=>APP.engine.t),stopped);
    result.checks.push('simulator transport and paused clock');
    // The home hub deliberately hides the old top-bar Free Flight entry.
    await page.locator('#topbar .brand').click();
    await page.locator('#btn-volo-splash').click();
    await wait(page,()=>VOLO.attivo);
    await page.locator('#vl-indietro').click();
    await wait(page,()=>!VOLO.attivo);
    await page.locator('.role-btn[data-role="TRAINER"]').click();
    await wait(page,()=>!document.getElementById('app').classList.contains('hidden'));
    assert.equal(await page.evaluate(()=>APP.engine.t),stopped,'simulator clock changed during home navigation');
    result.checks.push('simulator-to-home-to-free-flight navigation and return');
    assert.deepEqual(errors,[]);
    result.interactive='PASS';console.log('PASS SIMULATOR UI '+JSON.stringify(result));
  }catch(e){result.error=String(e);console.error('FAIL SIMULATOR UI '+JSON.stringify(result));}
  finally{if(ctx)await ctx.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    // One mobile session per numerical jet reference, plus independent desktop and rotor checks.
    for(const id of jets)await one(browser,id,mobile,'mobile');
    await one(browser,'A380',desktop,'desktop');
    await one(browser,'MH6',mobile,'mobile');
    await one(browser,'MH6',desktop,'desktop');
    await one(browser,'UH60',mobile,'mobile');
    await simulator(browser);
  }finally{await browser.close();}
  report.status=report.results.every(r=>r.interactive==='PASS')&&report.simulator?.interactive==='PASS'?'PASS':'FAIL';
  fs.writeFileSync(path.join(root,'interactive-flight-qa.json'),JSON.stringify(report,null,2)+'\n');
  console.log('INTERACTIVE_QA_FINAL '+JSON.stringify({status:report.status,passed:report.results.filter(r=>r.interactive==='PASS').length,total:report.results.length,simulator:report.simulator?.interactive,revision:report.revision}));
  if(report.status!=='PASS')process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
