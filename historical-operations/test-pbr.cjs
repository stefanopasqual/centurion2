const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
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
  }
  await page.setViewportSize({width:390,height:844});await page.locator('button[data-id="M01"]').click();await page.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:120000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  await page.goto('http://127.0.0.1:8080/f104a-study.html',{waitUntil:'load',timeout:120000});
  await page.waitForFunction(()=>['true','error'].includes(document.body.dataset.ready),null,{timeout:30000});
  assert.equal(await page.locator('body').getAttribute('data-ready'),'true',await page.locator('#status').innerText());
  assert.equal(await page.locator('#view canvas').count(),1);
  for(const size of [{width:390,height:844},{width:1280,height:900}]){
   await page.setViewportSize(size);
   for(const id of ['front','side','top','rear']) await page.locator('#'+id).click();
   await page.locator('#light').click();
   assert.equal(await page.locator('#light').getAttribute('aria-pressed'),'true');
   await page.locator('#light').click();
   assert.equal(await page.locator('#light').getAttribute('aria-pressed'),'false');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
   await page.locator('#front').click();
   await page.locator('#view').screenshot({path:'pbr-screenshots/F104A-'+size.width+'.png',timeout:30000});
  }
  assert.equal(await page.locator('a[href="../ef2000/viewer.html"]').count(),1);
  assert.deepEqual(errors,[]);console.log('Ten scenes and F-104A visual study; desktop/mobile checks passed.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
