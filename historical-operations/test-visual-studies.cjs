'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const origin='http://127.0.0.1:8080/';
(async()=>{
 const browser=await chromium.launch();
 try {
  for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
   const page=await browser.newPage({viewport,reducedMotion:'reduce'});
   const errors=[]; page.on('pageerror',error=>errors.push(String(error)));
   const layout=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow');
   await page.goto(origin+'index.html'); await layout();
   for(const name of ['ocean-preview.html','altitude-datums.html','night-cinematic-preview.html']){
    const link=page.locator('a[href="'+name+'"]'); assert.equal(await link.count(),1);
    await link.click(); assert.equal(new URL(page.url()).pathname,'/'+name); await layout();
    if(name==='ocean-preview.html'){
     const canvas=page.locator('canvas'); await page.waitForFunction(()=>document.querySelector('canvas').width>300);
     const before=await canvas.evaluate(c=>c.toDataURL());
     assert.equal(await page.locator('#pause').getAttribute('aria-pressed'),'true');
     await page.locator('#rough').fill('100');
     assert.notEqual(await canvas.evaluate(c=>c.toDataURL()),before);
     await page.locator('#pause').click();
     assert.equal(await page.locator('#pause').getAttribute('aria-pressed'),'false');
     await page.locator('#pause').click();
    }else if(name==='altitude-datums.html'){
     assert.match(await page.locator('#test').innerText(),/3 casi superati/);
     await page.locator('#height').fill('100');
     assert.equal(await page.locator('#agl').innerText(),'100 m');
     assert.equal(await page.locator('#msl').innerText(),'450 m');
     assert.equal(await page.locator('#ellipsoid').innerText(),'495 m');
    }else{
     const img=page.locator('.scene img'); assert.ok(await img.evaluate(i=>i.complete&&i.naturalWidth>0));
     const before=await img.evaluate(i=>getComputedStyle(i).filter);
     await page.locator('#green').check();
     assert.notEqual(await img.evaluate(i=>getComputedStyle(i).filter),before);
    }
    await page.locator('a[href="index.html"]').click();
    assert.equal(new URL(page.url()).pathname,'/index.html');
   }
   assert.deepEqual(errors,[]); await page.close();
   console.log('Visual studies passed at '+viewport.width+'x'+viewport.height);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
