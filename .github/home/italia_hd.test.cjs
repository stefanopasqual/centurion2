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
  assert.match(home,/arcade.insertAdjacentElement\('afterend', italy\)/);
  assert.match(home,/CENTURION_ITALIA_HD.openHome\(\)/);
  assert.match(patch,/src="js\/italia_hd.js"/);
  const source=fs.readFileSync(path.join(__dirname,"italia_hd.js"),"utf8");
  assert.doesNotMatch(source,/\b(?:VOLO|APP|CENTURION_TERRAIN|MAPPA)\./);
});
