const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const M=require("./italy_minimap.js");
const C=40075016.686,R=Math.PI/180, origin=[41.9028,12.4964], o=M.mercator(...origin);
const samples=[origin,[45.7767,12.0436],[45.464,9.190],[40.852,14.268],[38.115,13.362],[39.223,9.122],[35.5,19]];
for(const [lat,lon] of samples){
  const m=M.mercator(lat,lon),k=Math.cos(origin[0]*R);
  const pos=M.worldToGeo((m[0]-o[0])*k,(m[1]-o[1])*k,...origin);
  assert(Math.abs(pos.lat-lat)<1e-8 && Math.abs(pos.lon-lon)<1e-8);
  const local=M.viewFor(lat,lon,false,160,100);
  const p=M.project(m,local,160,100);
  assert.deepEqual(p,[80,50]);
  const national=M.viewFor(lat,lon,true,280,240);
  assert(M.project(m,national,280,240).every(Number.isFinite));
}
assert.equal(M.worldToGeo(NaN,0,...origin),null);
assert.equal(M.regionCount,20);
assert.equal(M.nearestCity(...origin).name,"Roma");
assert.equal(M.nearestCity(45.7767,12.0436).name,"Montebelluna");
assert.equal(M.nearestCity(45.464,9.190).name,"Milano");
assert.equal(M.nearestCity(38.115,13.362).name,"Palermo");
const patch=fs.readFileSync(path.join(__dirname,"patch_italy_minimap.py"),"utf8");
assert(patch.includes("!italyScenario")&&patch.includes("ITALIA_ARCADE_BEGIN")&&patch.includes("italyMinimap.remove()"));
assert(!patch.includes("navigator.geolocation"));
if(process.argv[2]){
  const site=process.argv[2],volo=fs.readFileSync(path.join(site,"js/volo.js"),"utf8"),html=fs.readFileSync(path.join(site,"index.html"),"utf8");
  assert.equal((volo.match(/syncItalyMinimap\(\);/g)||[]).length,1);
  assert(volo.includes("italyMinimap.remove()")&&html.includes('src="js/italy_minimap.js"'));
  assert(fs.existsSync(path.join(site,"js/italy_minimap.js")));
}
console.log("PASS: 20 ISTAT regions, seven coordinate round trips, local centering, national view, city references, invalid input and unarmed-mode integration");
