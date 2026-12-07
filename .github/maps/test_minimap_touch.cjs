// Real browser touch and mouse; production CSS and map code, mock game state.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const root=process.argv[2],html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const style=html.match(/<style id="italy-minimap-style">([\s\S]*?)<\/style>/)[1];
const source=fs.readFileSync(path.join(__dirname,"../../_integration_inspect/volo.js"),"utf8");
const markup=source.match(/ov\.innerHTML = \x60([\s\S]*?)\x60;/)[1];
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const device of [{name:"mobile",viewport:{width:832,height:384},hasTouch:true,isMobile:true,deviceScaleFactor:2},{name:"desktop",viewport:{width:1280,height:720},hasTouch:false}]){
   const {name,...opts}=device,ctx=await browser.newContext(opts),page=await ctx.newPage();
   const errors=[];page.on("pageerror",e=>errors.push(String(e)));
   await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><div id="volo" class="vl-italia touch">'+markup+'</div>');
   await page.addStyleTag({path:path.join(root,"style.css")});
   await page.addStyleTag({content:style});
   await page.addScriptTag({path:path.join(root,"js/italy_minimap.js")});
   await page.addScriptTag({content:'let italyScenario=null,italyArcade=false,S=null;const ov=document.getElementById("volo"),TERRA={lat0:41.9028,lon0:12.4964},R2D=180/Math.PI;const V3=(x,y,z)=>({x,y,z,applyQuaternion(){return this;}});function disegnaHudBase(){}function arcadeHud(){}let taps=0;ov.addEventListener("pointerdown",()=>taps++);'});
   await page.addScriptTag({path:path.join(root,"js/volo.js")});
   for(const mode of ["free","arcade-fly","arcade-race"]){
    await page.evaluate(mode=>{
     distruggiScena();italyScenario={};italyArcade=mode!=="free";
     ov.classList.toggle("vl-arcade",italyArcade);
     ov.querySelector("#vl-menu").classList.add("hidden");
     S={cfg:{arcadeMode:mode==="arcade-race"?"race":"fly"},arc:mode==="arcade-race"?{}:null,
        pl:{pos:{x:0,z:0},Q:{},vivo:true},menu:false,fine:false};
     disegnaHud();
    },mode);
    const panel=page.locator("#vl-italy-minimap"),button=panel.locator("button"),canvas=panel.locator("canvas");
    assert(await panel.isVisible(),name+" "+mode+" map visibility");
    assert.match(await panel.locator(".im-location").textContent(),/Roma/);
    assert.equal(await button.getAttribute("aria-pressed"),"false");
    const bounds=await canvas.boundingBox();
    assert(bounds&&bounds.width>=100&&bounds.height>=70);
    const x=bounds.x+bounds.width/2,y=bounds.y+bounds.height/2;
    assert(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest("#vl-italy-minimap"),{x,y}),name+" "+mode+" map obstructed");
    if(opts.hasTouch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);
    assert.equal(await button.getAttribute("aria-pressed"),"true",name+" "+mode+" whole-map tap");
    assert((await panel.boundingBox()).width>bounds.width);
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"),"false");
    assert.equal(await page.evaluate(()=>taps),0,"map touch must not reach flight controls");
    await page.evaluate(()=>{S.menu=true;ov.querySelector("#vl-menu").classList.remove("hidden");});
    assert(!(await panel.isVisible()),"pause menu not obstructed before next frame");
    await page.evaluate(()=>{S.menu=false;ov.querySelector("#vl-menu").classList.add("hidden");disegnaHud();});
    assert(await panel.isVisible(),"resume restores map");
    await page.evaluate(()=>{distruggiScena();});
    assert.equal(await panel.count(),0,"cleanup");
    console.log("PASS "+name+" "+mode+" map visible, tappable, collapsible, input isolated and cleanup");
   }
   await page.evaluate(()=>{italyScenario=null;italyArcade=false;disegnaHud();});
   assert.equal(await page.locator("#vl-italy-minimap").count(),0);
   assert.deepEqual(errors,[]);
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
