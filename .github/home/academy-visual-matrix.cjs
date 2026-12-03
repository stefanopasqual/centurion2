'use strict';
// Visual and navigation QA only. No aircraft dynamics, control inputs or flight routes.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const args=process.argv.slice(2),site=args.includes('--site')?path.resolve(args[args.indexOf('--site')+1]):null;
const output=site?path.join(site,'ai-academy','matrix.json'):path.join(root,'academy-visual-matrix-report.json');
const read=f=>fs.readFileSync(f,'utf8');
const map=read(site?path.join(site,'js/maps5.js'):path.join(root,'.github/maps/maps5.js'));
const fleetSource=read(path.join(__dirname,'italia_fleet.js'));
const fleet=require('./italia_fleet.js');
const a=map.indexOf('const REGIONS='),b=map.indexOf('const BASE=',a),c=map.indexOf('let modal=null;'),d=map.lastIndexOf('})();');
assert(a>=0&&b>a&&c>b&&d>c);
const regions=vm.runInNewContext(map.slice(a,b)+'REGIONS;').map(({id,name,icon,desc})=>({id,name,icon,desc}));
const maps=[{id:'italia-hd',name:'Italia HD'},{id:'italia-arcade',name:'Italia Arcade'},...regions.map(({id,name})=>({id,name}))];
assert.equal(new Set(maps.map(m=>m.id)).size,maps.length);
const list=fleetSource.match(/const AIRFRAMES=new Set\((\[[^\]]+\])\);/);
assert.ok(list,'visual catalogue declaration missing');
const configured=JSON.parse(list[1]);
const manifest=site?JSON.parse(read(path.join(site,'models/manifest.json'))):{};
const entries=fleet.entries(manifest,[]);
const byId=new Map(entries.map(e=>[e.id,e]));
const ids=new Set([...configured,...entries.map(e=>e.id)]);
// Include every recognized visual entry in the actual compiled manifest.
if(site)for(const m of manifest.models||[]){
  if(typeof m?.id==='string'&&/^a3(?:00|10|18|19|20|21|30|40|50|80)$/.test(m.id))ids.add(m.id);
}
function headerCheck(file){
  let fd;
  try{
    fd=fs.openSync(file,'r');
    const h=Buffer.alloc(12),n=fs.readSync(fd,h,0,12,0);
    return n===12&&h.toString('ascii',0,4)==='glTF'&&h.readUInt32LE(4)===2&&h.readUInt32LE(8)===fs.fstatSync(fd).size?'header-valid':'header-invalid';
  }catch(e){if(e.code==='ENOENT')return 'file-missing';throw e;}finally{if(fd!==undefined)fs.closeSync(fd);}
}
const aircraft=[...ids].sort().map(id=>{
  const e=byId.get(id);
  const m=site?(manifest.models||[]).find(x=>x?.id===id):null;
  const file=e?.file||(m?.status==='ready'&&m.glb==='models/'+id+'.glb'?m.glb:null);
  return {id,name:e?.name||id,asset:!site?'not-inspected':file?headerCheck(path.join(site,file)):e?.factory?'procedural-not-rendered':'not-verified'};
});
const report={schema:1,buildRevision:process.env.GITHUB_SHA||null,scope:'catalogue pairing, menu navigation, optional GLB header validation; no flight or actual 3D rendering',maps,aircraft,pairs:maps.flatMap(m=>aircraft.map(a=>({map:m.id,aircraft:a.id,asset:a.asset,visualRender:'not-executed',flight:'not-executed'}))),devices:[],status:'FAIL'};
assert.equal(report.pairs.length,maps.length*aircraft.length);
async function run(){
  if(args.includes('--browser')){
    const {chromium}=require('playwright');
    const browser=await chromium.launch();
    try{
      for(const device of [{name:'phone-portrait',width:390,height:844},{name:'phone-landscape',width:844,height:390},{name:'desktop',width:1280,height:800}]){
        const page=await browser.newPage({viewport:{width:device.width,height:device.height}});
        const errors=[];page.on('pageerror',e=>errors.push(e.message));
        await page.route(/^https?:/,route=>route.abort());
        await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div class="splash-links"></div><label>Visual QA fixture <select id="aircraft"></select></label>');
        // Run the real map menu against inert stubs. The aircraft selector is a QA fixture.
        await page.addScriptTag({content:'const REGIONS='+JSON.stringify(regions)+'; const SCENARIO_DEFAULT={}; const clone=()=>({}); const trasla=(_,r)=>({id:r.id}); let selectedMap=null; const APP={play(){},ricostruisci(){selectedMap=this.sc.id}}; const VOLO={stato:null,attivo:false,chiudi(){},apri(){}}; window.CENTURION_ITALIA_HD={openFlight(){selectedMap="italia-hd"},openArcade(){selectedMap="italia-arcade"}};\n'+map.slice(c,d)+'\nwindow.qaSelectedMap=()=>selectedMap;'});
        const result=await page.evaluate(({aircraft,maps})=>{
          const sel=document.getElementById('aircraft');
          for(const a of aircraft)sel.add(new Option(a.name,a.id));
          let passed=0,overflow=false;
          const issues=[];
          for(const m of maps){
            for(const a of aircraft){
              sel.value=a.id;
              window.CENTURION_MAPPE5.openFree();
              const modal=document.getElementById('centurion-map5-modal'),cards=document.getElementById('map5-cards');
              if(cards.children.length!==maps.length-1)throw Error('map card count');
              const index=maps.findIndex(x=>x.id===m.id);
              const card=cards.children[index<2?0:index-1],buttons=card.querySelectorAll('button');
              overflow=overflow||modal.scrollWidth>modal.clientWidth+2;
              const btn=buttons[index===1?1:0];
              if(!btn)throw Error('missing map button '+m.id);
              btn.click();
              if(window.qaSelectedMap()===m.id&&sel.value===a.id&&modal.style.display==='none')passed++;
              else issues.push({map:m.id,aircraft:a.id});
            }
          }
          return {passed,expected:maps.length*aircraft.length,overflow,issues};
        },{aircraft,maps});
        report.devices.push({...device,...result,errors});
        await page.close();
        assert.equal(result.passed,report.pairs.length);
        assert.equal(errors.length,0);
      }
    }finally{await browser.close();}
  }
  report.assetWarnings=aircraft.filter(a=>['header-invalid','file-missing'].includes(a.asset));
  report.status=report.assetWarnings.length?'WARN':'PASS';
  console.log('ACADEMY_VISUAL_QA',JSON.stringify({maps:maps.length,aircraft:aircraft.length,pairs:report.pairs.length,devices:report.devices.map(({name,passed,expected,overflow})=>({name,passed,expected,overflow})),assetWarnings:report.assetWarnings.length,status:report.status}));
}
run().catch(e=>{report.error=e.message;console.error(e);process.exitCode=1;}).finally(()=>{fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2));});
