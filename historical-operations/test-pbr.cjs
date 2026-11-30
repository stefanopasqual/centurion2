const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const game=require('./play-core.js');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900},deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('http://127.0.0.1:8080/pbr.html',{waitUntil:'load',timeout:120000});
  await page.waitForFunction(()=>document.body.dataset.ready==='true'||document.body.dataset.ready==='error',null,{timeout:120000});
  fs.mkdirSync('pbr-screenshots',{recursive:true});
  for(let i=1;i<=10;i++){
   const id='M'+String(i).padStart(2,'0');
   if(i!==1){await page.locator('button[data-id="'+id+'"]').click();await page.waitForFunction(()=>document.body.dataset.ready==='true'||document.body.dataset.ready==='error',null,{timeout:120000});}
   assert.equal(await page.locator('body').getAttribute('data-ready'),'true',await page.locator('#status').innerText());
   assert.match(await page.locator('#overlay').innerText(),new RegExp('^'+id));
   assert.equal(await page.locator('canvas').count(),1);
   await page.waitForTimeout(300);
   await page.locator('#view').screenshot({path:'pbr-screenshots/'+id+'.png',timeout:30000});
   await page.locator('#play-start').click();
   await page.waitForSelector('#play-ui[data-state="active"]');
   await page.locator('#play-pause').click();
   assert.equal(await page.locator('#play-ui').getAttribute('data-state'),'paused');
   await page.locator('#play-pause').click();
   let x=3,z=3;const keys=[];
   for(const t of game.start(id).targets){
    while(x!==t.x){keys.push(x<t.x?'ArrowRight':'ArrowLeft');x+=Math.sign(t.x-x);}
    while(z!==t.z){keys.push(z<t.z?'ArrowDown':'ArrowUp');z+=Math.sign(t.z-z);}
   }
   await page.evaluate(keys=>{for(const key of keys)window.dispatchEvent(new KeyboardEvent('keydown',{key}));},keys);
   assert.equal(await page.locator('#play-ui').getAttribute('data-state'),'complete',id);
   assert.match(await page.locator('#play-stats').innerText(),/Punti 400/);
   assert.match(await page.locator('#play-debrief').innerText(),/efficienza di gioco 100%/);
   assert.equal(await page.locator('#play-progress').evaluate(e=>e.value),4);
   assert.equal(await page.locator('#play-map span').count(),49);
   assert.match(await page.locator('#play-best').innerText(),/Record locale: \d+ mosse/);
   await page.locator('#play-restart').click();
   await page.waitForSelector('#play-ui[data-state="active"]');
   assert.match(await page.locator('#play-stats').innerText(),/Mosse 0/);
   assert.equal(await page.locator('#play-progress').evaluate(e=>e.value),0);
   assert.match(await page.locator('#play-best').innerText(),/Record locale: \d+ mosse/);
   await page.locator('#play-abort').click();
   assert.equal(await page.locator('#play-ui').getAttribute('data-state'),'aborted');
   await page.locator('#play-exit').click();
   assert.equal(await page.locator('#play-ui').isHidden(),true);
   console.log(id+' interactive gameplay PASS');
  }
  await page.setViewportSize({width:390,height:844});await page.locator('button[data-id="M01"]').click();await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:120000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  await page.locator('#play-start').click();
  await page.waitForSelector('#play-ui[data-state="active"]');
  await page.locator('[data-move="0,-1"]').click();
  assert.match(await page.locator('#play-stats').innerText(),/Mosse 1/);
  await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',repeat:true})));
  assert.match(await page.locator('#play-stats').innerText(),/Mosse 1/);
  assert.equal(await page.locator('#play-overlay').isVisible(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  await page.locator('#play-exit').click();
  assert.deepEqual(errors,[]);console.log('Ten scenes loaded and played to completion; mobile layout and input passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
