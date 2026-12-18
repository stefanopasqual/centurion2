// node .github/maps/test_arcade_impact.cjs extracted/site
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict');
const T=require(path.resolve(process.argv[2],'vendor/three.min.js'));
const factory=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'arcade_impact.js'),'utf8')+'\nmakeArcadeImpact');
const scene=new T.Scene(), contact=new T.Vector3(2150,380,-1340);
for(const mobile of [true,false]){
  let samples=0;
  const height=(x,z)=>380+.41*(x-2150)-.16*(z+1340);
  const effect=factory(T,scene,contact,1.4,(x,z)=>{samples++;return height(x,z);},mobile);
  const root=scene.children[0], [dust,smoke]=root.children;
  assert.ok(root.position.equals(contact));
  const xyz=dust.geometry.attributes.position;
  assert.equal(samples,mobile?289:841);
  for(let i=0;i<xyz.count;i++){
    const expected=height(contact.x+xyz.getX(i),contact.z+xyz.getZ(i))+3.0;
    assert.ok(Math.abs(contact.y+xyz.getY(i)-expected)<1e-4);
  }
  let released=0;
  for(const m of root.children) for(const r of [m.geometry,m.material])
    r.addEventListener('dispose',()=>released++);
  const plane=smoke.material.uniforms.floorPlane.value;
  assert.ok(Math.abs(plane.x/plane.y+.41)<1e-5);
  assert.ok(Math.abs(plane.z/plane.y-.16)<1e-5);
  const start=smoke.position.y;
  assert.ok(effect.tick(.5));
  assert.ok(smoke.position.y>start);
  assert.equal(samples,xyz.count);
  assert.ok(Math.abs(plane.w*smoke.scale.y-plane.y*smoke.position.y)<1e-5);
  assert.equal(smoke.material.uniforms.t.value,.5);
  const camera=new T.PerspectiveCamera();
  camera.position.copy(contact).add(new T.Vector3(0,120,360));
  smoke.onBeforeRender(null,scene,camera);
  assert.ok(smoke.material.uniforms.eye.value.length()>1);
  assert.equal(effect.tick(2.31),false);
  effect.clear();
  assert.equal(released,4);
  assert.equal(scene.children.length,0);
}
console.log('PASS Arcade impact: sloped terrain, both tiers, camera, timing, disposal');
