/** Run with node .github/maps/test_arcade_exhaust.cjs extracted/site */
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const fs = require('node:fs');
const T = require(path.resolve(process.argv[2], 'vendor/three.min.js'));
const factory = vm.runInNewContext(fs.readFileSync(path.join(__dirname,'arcade_exhaust.js'),'utf8')+'\nmakeArcadeExhaust');
const v = factory(T), scene = new T.Scene(), obj = new T.Group(), mdl = new T.Group();
scene.add(obj);
const state = {pl:{obj,vivo:true,fuel:100,ab:1,spinta:1},cfg:{ora:'notte'},cam:'out',t:2};
v.update(scene,state);
assert.equal(scene.children.length,1);
obj.add(mdl);
obj.userData.mdl = mdl;
for(const x of [-1,1]){
  const n = new T.Group();
  n.position.x = x;
  n.userData.postbruciatore = true;
  mdl.add(n);
}
v.update(scene,state);
v.update(scene,state);
const jets = scene.getObjectsByProperty('name','arcade_heat');
assert.equal(jets.length,2);
assert.equal(scene.children.length,2);
const light = scene.children[1];
assert.ok(light.intensity>0 && light.position.x===0);
const camera = new T.PerspectiveCamera(60,1,.1,100);
scene.updateMatrixWorld();
let copies = 0, expectedSize = 256;
const renderer = {
  getRenderTarget:()=>null,
  getDrawingBufferSize:s=>s.set(512,512),
  copyFramebufferToTexture:(pos,tex)=>{
    assert.ok(pos.x>=0 && pos.x<=512-expectedSize && pos.y>=0 && pos.y<=512-expectedSize);
    assert.equal(tex.image.width,expectedSize);
    copies++;
  }
};
for (const jet of jets) jet.onBeforeRender(renderer,scene,camera);
assert.equal(copies,2);
for(const [lvl, size] of [[1,192],[2,128],[3,0],[0,256]]){
  state.italyGov={lvl};
  expectedSize=size;
  v.update(scene,state);
  const old=copies;
  for(const jet of jets) jet.onBeforeRender(renderer,scene,camera);
  assert.equal(copies-old,size?2:0);
  assert.equal(jets[0].visible,!!size);
  assert.ok(light.intensity>0);
}
const far=new T.PerspectiveCamera(60,1,.1,10000);
far.position.z=5000;
far.updateMatrixWorld();
jets[0].onBeforeRender(renderer,scene,far);
assert.equal(jets[0].material.uniforms.ready.value,0);
renderer.getDrawingBufferSize=s=>s.set(128,128);
jets[0].onBeforeRender(renderer,scene,camera);
assert.equal(jets[0].material.uniforms.ready.value,0);
state.cam='cockpit';
v.update(scene,state);
assert.equal(light.intensity,0);
assert.ok(jets.every(j=>!j.visible));
state.cam='out';
state.pl.fuel=0;
v.update(scene,state);
assert.ok(jets.every(j=>!j.visible));
let disposed=0;
for(const j of jets) j.material.uniforms.frame.value.addEventListener('dispose',()=>disposed++);
v.clear(); v.clear();
assert.equal(disposed,2);
assert.equal(scene.children.length,1);
console.log('PASS Arcade exhaust');
