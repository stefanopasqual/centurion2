const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
(async()=>{
  let requests=0,loads=0,failManifest=true,failLoad=true;
  const GLTF={man:null,cache:{},loader:null},loaded={name:"correct model"};
  const THREE={GLTFLoader:class{load(url,ok,_progress,bad){loads++;queueMicrotask(()=>failLoad?bad(Error("temporary")):ok({scene:loaded}));}}};
  const context={GLTF,THREE,fetch:async()=>{requests++;return failManifest?{ok:false,status:503}:{ok:true,json:async()=>({F16:{file:"f16.glb"}})};},console:{warn(){}},queueMicrotask};
  vm.createContext(context);
  const api=vm.runInContext(fs.readFileSync(path.join(__dirname,"gltf_retry.js"),"utf8")+"\n({gltfManifest,gltfScene})",context);
  await api.gltfManifest();assert.equal(GLTF.man,null);
  failManifest=false;
  const a=api.gltfManifest(),b=api.gltfManifest();assert.equal(a,b);
  assert.equal((await a).F16.file,"f16.glb");assert.equal(requests,2);
  assert.equal(await api.gltfScene("f16.glb"),null);assert.equal(loads,2);assert.equal(GLTF.cache["f16.glb"],undefined);
  failLoad=false;
  const p=api.gltfScene("f16.glb"),q=api.gltfScene("f16.glb");assert.equal(p,q);
  assert.equal(await p,loaded);assert.equal(await api.gltfScene("f16.glb"),loaded);assert.equal(loads,3);
  assert.equal(await api.gltfScene("other.glb"),loaded);assert.equal(loads,4);
  console.log("PASS GLB manifest recovery, bounded retry, failed-cache eviction, request deduplication and separate asset keys");
  if(process.argv[2]){
    const site=process.argv[2],v=fs.readFileSync(path.join(site,"js/vista3d.js"),"utf8"),f=fs.readFileSync(path.join(site,"js/volo.js"),"utf8"),h=fs.readFileSync(path.join(site,"index.html"),"utf8");
    assert(v.includes("return gltfScene(m.file).then(scene => {"));
    assert(v.includes("delete GLTF.cache[file]"));
    assert(f.includes("scene !== owner || g.parent !== owner"));
    assert(f.includes("r: 7.5, h: 2.4"));
    assert(f.includes("if(S.eiez)camera.position.copy(_cp)"));
    assert(f.includes("camera.fov = S.eiez ? 46 : 60;"));
    assert(h.includes("position:relative!important;inset:auto!important"));
    assert(h.includes('src="js/italy_minimap.js"'));
    console.log("PASS actual staged integration: loader, minimap layering and cinematic close-up");
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
