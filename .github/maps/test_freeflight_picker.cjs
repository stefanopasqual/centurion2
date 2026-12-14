const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict'), path=require('node:path');
const root=path.resolve(process.argv[2]);
const mapSrc=fs.readFileSync(path.join(root,'js/maps5.js'),'utf8');
const uiSrc=fs.readFileSync(path.join(root,'js/volo.js'),'utf8');
function el(){return {children:[],style:{},appendChild(x){this.children.push(x)},append(...x){this.children.push(...x)},replaceChildren(){this.children=[]},addEventListener(){}}}
const cards=el(), close=el(), heading=el(), modal=el(); modal.querySelector=s=>({'#map5-cards':cards,'#map5-close':close,'h2':heading}[s]);
const body=el(), counts={ask:0,close:0,rebuild:0,open:0}; let answer=false;
const state={window:{confirm(){counts.ask++;return answer}},document:{readyState:'loading',addEventListener(){},createElement:(tag)=>tag==='div'&&!body.children.length?modal:el(),body,getElementById:()=>null},REGIONS:[{name:'A',icon:'',desc:''},{name:'B',icon:'',desc:''}],SCENARIO_DEFAULT:{},clone:()=>({}),trasla:(_,r)=>({id:r.name}),APP:{play(){},ricostruisci(){counts.rebuild++}},VOLO:{stato:null,attivo:true,chiudi(){counts.close++},apri(){counts.open++}}};
vm.createContext(state); const start=mapSrc.indexOf('let modal=null;'); const end=mapSrc.lastIndexOf('})();'); assert(start>=0&&end>start); vm.runInContext(mapSrc.slice(start,end),state);
function clickFree(i=0){cards.children[i].children[2].children[0].onclick()}
const api=state.window.CENTURION_MAPPE5;
api.openFree();assert.equal(cards.children.length,2);assert.equal(cards.children[0].children[2].children.length,1);assert.equal(heading.textContent,'Cambia mappa - Volo libero');
clickFree();assert.equal(counts.ask,0);assert.equal(counts.rebuild,1);assert.equal(counts.open,1);
state.VOLO.stato={};api.openFree();clickFree(1);assert.equal(counts.ask,1);assert.equal(counts.rebuild,1);assert.equal(counts.close,1);assert.equal(modal.style.display,'block');
answer=true;clickFree(1);assert.equal(counts.ask,2);assert.equal(counts.rebuild,2);assert.equal(counts.close,2);assert.equal(counts.open,2);assert.equal(state.APP.sc.id,'B');assert.equal(modal.style.display,'none');
api.openFree();close.onclick();assert.equal(modal.style.display,'none');assert.equal(counts.rebuild,2);
api.open();assert.equal(cards.children[0].children[2].children.length,2);
const binds=['m.querySelector("#vl-map-start").onclick = () => window.CENTURION_MAPPE5.openFree();','const mapPause = m.querySelector("#vl-map-pause"); if (mapPause) mapPause.onclick = () => window.CENTURION_MAPPE5.openFree();'];let calls=0;
const btn=el();const ctx={m:{querySelector:()=>btn},window:{CENTURION_MAPPE5:{openFree(){calls++}}}};
for(const bind of binds){assert(uiSrc.includes(bind));vm.runInNewContext(bind,ctx);btn.onclick();}
assert.equal(calls,2);assert(uiSrc.includes('S.lezione ? ""'));
console.log('PASS: Free Flight map selector setup/pause, cancellation, confirmation, close, general selector');

let italyOpened=0,arcadeOpened=0;state.window.CENTURION_ITALIA_HD={openFlight(){italyOpened++},openArcade(){arcadeOpened++}};
state.VOLO.stato=null;
api.openFree();assert.equal(cards.children.length,3);assert.equal(cards.children[0].id,'italia-hd-free');
const beforeRebuild=counts.rebuild;
assert.equal(cards.children[0].children[2].children.length,2);
assert.equal(cards.children[0].children[2].children[0].textContent,'🕹 Volo libero');
assert.equal(cards.children[0].style.cssText,cards.children[1].style.cssText);
cards.children[0].children[2].children[0].onclick();
assert.equal(italyOpened,1);assert.equal(counts.rebuild,beforeRebuild);assert.equal(modal.style.display,'none');
assert.equal(cards.children[0].children[2].children[1].textContent,'🏁 Arcade');
modal.style.display='block';cards.children[0].children[2].children[1].onclick();
assert.equal(arcadeOpened,1);assert.equal(modal.style.display,'none');
state.VOLO.stato={};answer=false;api.openFree();cards.children[0].children[2].children[0].onclick();assert.equal(italyOpened,1);
api.open();assert.equal(cards.children.length,2);
console.log('PASS Italy HD shares Free Flight map cards without scenario translation');

// Cycle all catalog entries through the actual menu using a mocked renderer.
// No simulated flight, external terrain fetch, or aircraft control is performed.
const startCatalog=mapSrc.indexOf('const REGIONS='),endCatalog=mapSrc.indexOf('const BASE=');
assert(startCatalog>=0&&endCatalog>startCatalog);
const actual=vm.runInNewContext(mapSrc.slice(startCatalog,endCatalog)+'REGIONS;');
assert(actual.length>0);
assert.equal(new Set(actual.map(r=>r.id)).size,actual.length);
state.REGIONS.splice(0,state.REGIONS.length,...actual);
state.VOLO.stato=null;
for(let i=0;i<actual.length;i++){
  api.openFree();assert.equal(cards.children.length,actual.length+1);
  clickFree(i+1);assert.equal(state.APP.sc.id,actual[i].name);
  assert.equal(modal.style.display,'none');
}
console.log('PASS all '+actual.length+' catalog map cards plus Italy HD/Arcade entry paths (mocked UI)');

const mapStart=uiSrc.indexOf('  function arcadeMapPoint('),mapEnd=uiSrc.indexOf('  function arcadeMiniMap(',mapStart);
assert(mapStart>=0&&mapEnd>mapStart);
const point=vm.runInNewContext(uiSrc.slice(mapStart,mapEnd)+'arcadeMapPoint;');
const origin={x:1000,z:-3000};
const same=(a,b)=>assert.equal(JSON.stringify(a),JSON.stringify(b));
same(point(origin,origin),{x:0,z:0,outside:false});
same(point({x:31000,z:-33000},origin),{x:1,z:-1,outside:false});
same(point({x:61000,z:-63000},origin),{x:1,z:-1,outside:true});
assert.equal(point({x:NaN,z:0},origin),null);
assert(uiSrc.includes('arcadeMiniMap(A, S.pl, g, W, H, sc);'));
console.log('PASS Italia Arcade position minimap: origin, edges, outside, invalid position');


// Visual shell is isolated to the recreational F16 cockpit, including camera changes.
const f16Line=uiSrc.split("\n").find(x=>x.includes("const arcadeF16View ="));
assert(f16Line);
const f16View=vm.runInNewContext(f16Line+"\narcadeF16View;");
const fv={cfg:{aereo:"F16"},cam:"cockpit",pl:{vivo:true}};
assert.equal(f16View(true,fv),true);
assert.equal(f16View(false,fv),false);
assert.equal(f16View(true,{...fv,cam:"chase"}),false);
assert.equal(f16View(true,{...fv,cfg:{aereo:"F15"}}),false);
assert.equal(f16View(true,{...fv,pl:{vivo:false}}),false);
assert.equal(f16View(true,{...fv,seqCam:{}}),false);
assert.equal(f16View(true,{...fv,cineCam:()=>{}}),false);
assert(uiSrc.includes("scossaCamera(dt); syncArcadeF16();"));
const cockpitSrc=fs.readFileSync(path.join(root,"js/cockpit.js"),"utf8");
assert(cockpitSrc.includes("arcadeShells=new WeakMap()"));
assert(cockpitSrc.includes("shell.visible=false"));
assert(cockpitSrc.includes("arcadeShell,disposeArcadeShell};"));
assert(uiSrc.includes("if (S && S.cineCam) syncArcadeF16();"));
assert(uiSrc.includes("CENTURION_COCKPIT.disposeArcadeShell(scene)"));
assert(cockpitSrc.includes("world.remove(shell);arcadeShells.delete(world)"));
console.log("PASS visual F16 arcade cockpit gating and integration");

// Exercise the actual staged cockpit module before deployment.
require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'../cockpit/test_arcade_shell.cjs'),path.join(root,'js/cockpit.js')],{stdio:'inherit'});


// The rotorcraft are selectable for recreational free flight, not the jet race.
const selectorLine=uiSrc.split("\n").find(x=>x.includes("const arcadeAirframes ="));
const raceLine=uiSrc.split("\n").find(x=>x.includes("const arcadeRace ="));
assert(selectorLine&&raceLine);
const catalog={F16:{},MH6:{rotorcraft:true,nonArmato:true},UH60:{rotorcraft:true},UAV:{drone:true},A380:{nonArmato:true},A10:{}};
const checks=vm.runInNewContext(selectorLine+"\n"+raceLine+"\n({list:arcadeAirframes(),mh6:arcadeRace({aereo:'MH6',arcadeMode:'race'}),uh60:arcadeRace({aereo:'UH60',arcadeMode:'race'}),jet:arcadeRace({aereo:'F16',arcadeMode:'race'})})",{AEREI:catalog});
assert.equal(JSON.stringify(checks.list),JSON.stringify(["F16","MH6","UH60"]));
assert.equal(checks.mh6,false);assert.equal(checks.uh60,false);assert.equal(checks.jet,true);
assert(uiSrc.includes('istruzioniHtml(p.aereo)')&&uiSrc.includes('race.disabled=!!A.rotorcraft'));
assert(uiSrc.includes('if(A?.rotorcraft){')&&uiSrc.includes('P.vel = V3(0,0,0);'));
console.log("PASS MH6/UH60 arcade free flight selector, rotor-specific help and jet-only race");

// Assert the generated Free Flight runtime selects the profile by actual mode.
assert(uiSrc.includes('CENTURION_HELI_FDM.create(rotorFlightProfile(A,rotorArcadeActive()),{'));
assert(uiSrc.includes('const collectiveRate=S.pl.A.rotorcraft&&rotorArcadeActive() ? .16 : .5;'));
const modeStart=uiSrc.indexOf('  function rotorArcadeActive(){'),modeEnd=uiSrc.indexOf('  function fisicaElicottero(dt){');
assert(modeStart>=0&&modeEnd>modeStart);
const modeCtx={profile:{rotorcraft:true,arcadeInput:true},italyArcade:false};
vm.createContext(modeCtx);
vm.runInContext(uiSrc.slice(modeStart,modeEnd)+'\nthis.profileForMode=()=>rotorFlightProfile(profile,rotorArcadeActive());',modeCtx);
assert.equal(modeCtx.profileForMode().arcadeInput,false);
modeCtx.italyArcade=true;
assert.equal(modeCtx.profileForMode(),modeCtx.profile);
modeCtx.italyArcade=false;
assert.equal(modeCtx.profileForMode().arcadeInput,false);
console.log('PASS generated mode-scoped rotorcraft input; Arcade unchanged, ordinary flight profile restored');

// Earth-inspired color grade must never leak to other modes or sensor views.
const gradeLine=uiSrc.split("\n").find(x=>x.includes("const arcadeNaturalView ="));
assert(gradeLine);
const grade=vm.runInNewContext(gradeLine+"\narcadeNaturalView;");
const day={cfg:{ora:"giorno"}};
assert.equal(grade(true,day),true);
assert.equal(grade(false,day),false);
assert.equal(grade(true,null),false);
assert.equal(grade(true,{cfg:{ora:"notte"}}),false);
assert.equal(grade(true,{...day,nvg:true}),false);
assert.equal(grade(true,{...day,thermalMode:1}),false);
const visualHtml=fs.readFileSync(path.join(root,"index.html"),"utf8");
assert(visualHtml.includes("#volo.vl-arcade #vl-canvas.centurion-arcade-natural"));
assert(uiSrc.includes('classList.remove("centurion-arcade-natural")'));
console.log("PASS isolated Arcade daylight visual grade");
