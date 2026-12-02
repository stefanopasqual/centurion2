"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const it=require("./italia_hd.js");
test("Rome initial view, bounds include mainland and both large islands",()=>{
  const cfg=it.config("map");
  assert.deepEqual(cfg.center,[12.4964,41.9028]);
  for(const [lon,lat] of [[7.7,45.1],[12.3,45.4],[13.36,38.12],[9.1,39.22],[12.6,35.5],[18.2,40.35]]){
    assert.ok(lon>=it.ITALY[0][0]&&lon<=it.ITALY[1][0]&&lat>=it.ITALY[0][1]&&lat<=it.ITALY[1][1]);
    assert.ok(lon>=cfg.maxBounds[0][0]&&lon<=cfg.maxBounds[1][0]);
  }
  assert.equal(cfg.renderWorldCopies,false);
});
test("satellite and DEM have explicit zoom limits and source attribution",()=>{
  const s=it.satelliteStyle();
  assert.equal(s.version,8);
  assert.equal(s.sources.satellite.maxzoom,13);
  assert.match(s.sources.satellite.attribution,/Copernicus Sentinel/);
  assert.equal(s.sources.italia_dem.encoding,"terrarium");
  assert.equal(s.sources.italia_dem.maxzoom,12);
  assert.match(s.sources.italia_dem.attribution,/EU-DEM/);
  assert.deepEqual(s.terrain,{source:"italia_dem",exaggeration:1});
});
test("civil style retains original layers and adds DEM without mutating input",()=>{
  const original={version:8,sources:{osm:{type:"vector"}},layers:[{id:"roads"}]};
  const added=it.withTerrain(original);
  assert.deepEqual(added.layers,original.layers);
  assert.deepEqual(added.sources.osm,original.sources.osm);
  assert.equal(original.sources.italia_dem,undefined);
  assert.equal(added.terrain.source,"italia_dem");
  const calls=[];const map={setStyle:(...args)=>calls.push(args)};
  it.selectStyle(map,"cartography");
  assert.match(calls[0][0],/openfreemap/);
  assert.ok(calls[0][1].transformStyle(null,original).sources.italia_dem);
  it.selectStyle(map,"satellite");assert.ok(calls[1][0].sources.satellite);
  assert.throws(()=>it.selectStyle(map,"invalid"));
});
test("home entry and staging include Italy HD; no mission or flight-engine dependency",()=>{
  const home=fs.readFileSync(path.join(__dirname,"home_hub.js"),"utf8");
  const patch=fs.readFileSync(path.join(__dirname,"patch_home.py"),"utf8");
  assert.match(home,/btn-italia-hd/);
  assert.match(home,/flight.insertAdjacentElement\('afterend', italy\)/);
  assert.match(home,/CENTURION_ITALIA_HD.openFlight\(\)/);
  assert.match(patch,/src="js\/italia_hd.js"/);
  assert.match(patch,/src="js\/italia_fleet.js"/);
  assert.ok(patch.indexOf('src="js/italia_fleet.js"')<patch.indexOf('src="js/italia_hd.js"'));
  const source=fs.readFileSync(path.join(__dirname,"italia_hd.js"),"utf8");
  assert.doesNotMatch(source,/\b(?:VOLO|APP|CENTURION_TERRAIN|MAPPA)\./);
});

test("scenic movement is frame limited, turns independently and never invokes aircraft dynamics",()=>{
  const calls=[];let bearing=0;
  const map={getBearing:()=>bearing,jumpTo:o=>{bearing=o.bearing;calls.push(["turn",bearing])},panBy:(v,o)=>calls.push(["pan",v,o])};
  it.cameraStep(map,{moving:false},.01);assert.equal(calls.length,0);
  it.cameraStep(map,{moving:true,right:true},10);
  assert.deepEqual(calls,[["turn",2.25],["pan",[0,-7],{duration:0}]]);
  it.cameraStep(map,{moving:false,left:true},.05);assert.equal(bearing,0);
  const old=calls.length;it.cameraStep(map,{moving:true},NaN);assert.equal(calls.length,old);
});
test("Italy is available from the Free Flight map picker without scenario translation",()=>{
  const picker=fs.readFileSync(path.join(__dirname,"../maps/maps5.js"),"utf8");
  assert.match(picker,/freeOnly&&window.CENTURION_ITALIA_HD/);
  assert.match(picker,/window.CENTURION_ITALIA_HD.openFlight\(\)/);
  assert.match(picker,/id="italia-hd-free"/);
});

test("Ultra render profile respects GPU pixel budget and native source limits",()=>{
  const laptop={dpr:2,width:1920,height:1080,memory:8};
  const u=it.qualityProfile(true,laptop),v=it.qualityProfile(false,laptop);
  assert.ok(u.pixelRatio>v.pixelRatio);
  assert.ok(u.pixelRatio*u.pixelRatio*laptop.width*laptop.height<=8000000.01);
  const mobile={dpr:3,width:390,height:844,memory:2};
  const low=it.qualityProfile(true,mobile);
  assert.ok(low.pixelRatio<=1.5);assert.equal(low.antialias,false);
  const cfg=it.config("map",laptop,true);
  assert.equal(cfg.canvasContextAttributes.antialias,true);
  assert.equal(cfg.canvasContextAttributes.powerPreference,"high-performance");
  assert.equal(cfg.style.sources.satellite.maxzoom,13);
  assert.equal(cfg.style.sources.italia_dem.maxzoom,12);
});
test("cinematic atmosphere and relief use valid bounded values and independent DEM sources",()=>{
  const s=it.satelliteStyle();
  assert.ok(s.sky["sky-color"]);assert.ok(s.sky["fog-ground-blend"]>=0&&s.sky["fog-ground-blend"]<=1);
  assert.notEqual(s.sources.italia_shade,s.sources.italia_dem);
  assert.deepEqual(s.sources.italia_shade.tiles,s.sources.italia_dem.tiles);
  const shade=s.layers.find(x=>x.id==="italia-relief");
  assert.equal(shade.source,"italia_shade");
  assert.equal(shade.type,"hillshade");
  assert.ok(shade.paint["hillshade-exaggeration"]<=1);
  assert.equal(s.layers.find(x=>x.id==="imagery").paint["raster-resampling"],"linear");
  assert.equal(it.withTerrain({version:8,sources:{},layers:[]}).sky["sky-color"],s.sky["sky-color"]);
});

test("8K render is available only on a supported desktop and respects aspect ratio",()=>{
  const pc={desktop:true,maxWidth:16384,maxHeight:16384,width:1920,height:1080,dpr:1,memory:8};
  assert.equal(it.can8k(pc),true);
  const p=it.qualityProfile("8k",pc);
  assert.equal(pc.width*p.pixelRatio,7680);
  assert.equal(pc.height*p.pixelRatio,4320);
  assert.deepEqual(it.config("map",pc,"8k").maxCanvasSize,[7680,4320]);
  const wide={...pc,width:2560,height:1080};
  const r=it.qualityProfile("8k",wide).pixelRatio;
  assert.ok(wide.width*r<=7680&&wide.height*r<=4320);
  for(const d of [{...pc,desktop:false},{...pc,maxWidth:4096},{...pc,maxHeight:4096},{...pc,memory:2}]){
    assert.equal(it.can8k(d),false);
    assert.ok(it.config("map",d,"8k").maxCanvasSize[0]<=4096);
    assert.ok(d.width*it.qualityProfile("8k",d).pixelRatio<=4096);
  }
});
test("render FPS measurement reports rates above 24 and clears after a long idle",()=>{
  for(const hz of [24,60,120,144]){
    const sample={start:null,last:null,count:0,fps:null};
    it.sampleRender(sample,0);
    for(let i=1;i<=hz;i++)it.sampleRender(sample,i*1000/hz);
    assert.equal(sample.fps,hz);
    assert.equal(it.sampleRender(sample,3000),null);
  }
  const source=fs.readFileSync(path.join(__dirname,"italia_hd.js"),"utf8");
  assert.match(source,/map\.on\("render",/);
  assert.match(source,/requestAnimationFrame\(tick\)/);
  assert.doesNotMatch(source,/1000\s*\/\s*24/);
});

test("home puts Italy and Italy Arcade immediately after Free Flight and before Helicopter Arcade",()=>{
  const vm=require("node:vm");
  const home=fs.readFileSync(path.join(__dirname,"home_hub.js"),"utf8");
  const start=home.indexOf("    const arcade = document.createElement('button');");
  const end=home.indexOf("    emblemi(roles);",start);
  assert.ok(start>=0&&end>start);
  const items=[];let opened=0;
  function element(){
    return {addEventListener(_,fn){this.click=fn;},insertAdjacentElement(where,item){
      assert.equal(where,"afterend");items.splice(items.indexOf(this)+1,0,item);
    }};
  }
  const flight=element();flight.id="btn-volo-splash";items.push(flight);
  let arcadeOpened=0;
  const window={CENTURION_ITALIA_HD:{openFlight(){opened++;},openArcade(){arcadeOpened++;}},alert(){assert.fail("Unexpected missing module");}};
  vm.runInNewContext(home.slice(start,end),{flight,document:{createElement:element},toppa:()=>"",window});
  assert.deepEqual(items.map(x=>x.id),["btn-volo-splash","btn-italia-hd","btn-italia-arcade","btn-heli-arcade"]);
  items[1].click();assert.equal(opened,1);
  items[2].click();assert.equal(arcadeOpened,1);
});

test("arcade pilot controls are bounded and deterministic; pause cannot climb",()=>{
  let s=it.newPilot();
  for(let i=0;i<200;i++)s=it.pilotStep(s,{moving:true,throttle:1,climb:1,turn:1},.05);
  assert.equal(s.power,1);assert.equal(s.height,1);assert.ok(s.speed>.99);assert.ok(s.bank>.99);
  for(let i=0;i<200;i++)s=it.pilotStep(s,{moving:true,throttle:-1,climb:-1,turn:-1},.05);
  assert.equal(s.power,0);assert.ok(s.speed<.001);assert.ok(s.bank<-.99);
  const a=it.pilotStep(s,{moving:false,climb:1},.05);
  assert.equal(a.height,s.height);
  assert.deepEqual(it.pilotStep(s,{moving:true,climb:1},NaN),s);
  assert.deepEqual(it.pilotStep(s,{moving:true,climb:1},10),it.pilotStep(s,{moving:true,climb:1},.05));
});
test("pilot view changes camera only, with bounded pitch and roll",()=>{
  const s={...it.newPilot(),bank:1};
  const a=it.pilotCamera(s,"chase",true),b=it.pilotCamera(s,"cockpit",true),c=it.pilotCamera(s,"cockpit",false);
  assert.ok(b.pitch>a.pitch&&b.pitch<=70);assert.ok(b.zoom>a.zoom);
  assert.equal(a.roll,-12);assert.equal(c.roll,0);assert.equal(c.pitch,0);
});
test("keyboard and direct touch controls share bounded normalized axes without a pad",()=>{
  assert.deepEqual(it.pilotInput({moving:true,right:true,up:true,more:true},{turn:.5,climb:.5}),{moving:true,turn:1,climb:1,throttle:1});
  assert.deepEqual(it.pilotInput({moving:false},{turn:NaN,climb:NaN}),{moving:false,turn:0,climb:0,throttle:0});
  assert.equal(it.pilotInput({moving:true},{turn:-5,climb:4}).turn,-1);
  assert.equal(it.pilotInput({moving:true},{turn:-5,climb:4}).climb,1);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname,"italia_hd.js"),"utf8"),/getGamepads|data-action="(?:left|right|up|down|more|less)"/);
});
test("hangar catalog uses ready aircraft, local imports and procedural fallback without equipment",()=>{
  const fleet=require("./italia_fleet.js");
  const models=["f22","typhoon","weapons","pj-operator","pj-mk18","geran2","ah6-centurion","mh6-centurion","a380"].map(id=>({id,name:id,status:"ready",glb:"models/"+id+".glb"}));
  models.push({id:"f15e",status:"ready",glb:"https://example.test/other.glb"},{id:"su57",status:"missing",glb:"models/su57.glb"});
  const entries=fleet.entries({models},["f104","a350","pj-operator"]);
  const ids=entries.filter(x=>!x.unavailable).map(x=>x.id);
  for(const id of ["f22","typhoon","mh6-centurion","a380","uav-fixed","uav-quad","f104","a350"])assert.ok(ids.includes(id),id);
  for(const id of ["weapons","pj-operator","pj-mk18","geran2","ah6-centurion","f15e","su57","j20"])assert.ok(!ids.includes(id),id);
  assert.equal(entries.find(x=>x.id==="j20").unavailable,true);
  assert.equal(entries.find(x=>x.id==="f104").local,true);
});
test("identifiable equipment nodes are hidden, main airframe remains",()=>{
  const fleet=require("./italia_fleet.js");
  const nodes=[{name:"airframe",visible:true},{name:"missile_1",visible:true},{name:"CENTURION_MH6_RESCUER_1",visible:true},{name:"wing",visible:true}];
  const root={name:"aircraft",visible:true,traverse(cb){cb(this);nodes.forEach(cb);}};
  fleet.hideEquipment(root);assert.equal(root.visible,true);
  assert.deepEqual(nodes.map(n=>n.visible),[true,false,false,true]);
});

test("Academy exploration assigns 12 static bounds checks without flight or route",()=>{
  const batches=it.inspectionBatches();
  assert.equal(batches.length,12);
  assert.equal(batches.reduce((n,b)=>n+b.passed,0),432);
  assert.deepEqual(batches.map(b=>b.id),Array.from({length:12},(_,i)=>i+1));
  assert.ok(batches.every(b=>Object.keys(b).sort().join(",")==="id,passed,total"&&b.total===36));
  assert.equal(it.inspectionBatches(it.ITALY,[[0,0],[1,1]]).reduce((n,b)=>n+b.passed,0),0);
  const html=fs.readFileSync(path.join(__dirname,"ai_academy.html"),"utf8");
  assert.ok(html.indexOf('src="../js/italia_hd.js"')<html.indexOf('src="academy.js"'));
  const viewer=fs.readFileSync(path.join(__dirname,"italia_hd.js"),"utf8");
  assert.match(viewer,/openInspection:onInspection=>openHome\(\{flight:false,onInspection\}\)/);
  assert.match(viewer,/const observer=!flight&&typeof onInspection/);
});
