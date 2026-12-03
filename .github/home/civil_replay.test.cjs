'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const viewport of [{width:390,height:844},{width:844,height:390}]){
   const page=await browser.newPage({viewport,isMobile:true,hasTouch:true});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route(/^https?:/,r=>r.abort());
   await page.goto(pathToFileURL(path.resolve(process.argv[2])).href);
   assert.match(await page.locator('#coverage').textContent(),/4064.*422.*70 min 19 s/);
   assert.equal(await page.locator('#time').getAttribute('max'),'421');
   for(const k of ['IAS','OAT','Pitch','Roll']){
    await page.locator('#channel').selectOption(k);
    assert.ok((await page.locator('#chart path').getAttribute('d')).includes('M'));
   }
   await page.locator('#play').click();
   await page.waitForFunction(()=>Number(document.getElementById('time').value)>0);
   await page.locator('#play').click();
   await page.locator('#time').evaluate(e=>{e.value=e.max;e.dispatchEvent(new Event('input',{bubbles:true}));});
   assert.match(await page.locator('#reading').textContent(),/^70:10/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile horizontal overflow');
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log('PASS civil replay: two mobile viewports, four channels, playback and timeline');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
