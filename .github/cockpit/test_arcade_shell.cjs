// Mocked scene lifecycle checks: no WebGL, flight model, or external data.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
class Vector {
  constructor(x=0,y=0,z=0){this.set(x,y,z)}
  set(x,y,z){Object.assign(this,{x,y,z});return this}
  copy(v){return this.set(v.x,v.y,v.z)}
  clone(){return new Vector(this.x,this.y,this.z)}
  add(v){return this.set(this.x+v.x,this.y+v.y,this.z+v.z)}
  sub(v){return this.set(this.x-v.x,this.y-v.y,this.z-v.z)}
  multiplyScalar(s){return this.set(this.x*s,this.y*s,this.z*s)}
  length(){return Math.hypot(this.x,this.y,this.z)}
  normalize(){return this.multiplyScalar(1/this.length())}
}
class Node {
  constructor(){this.children=[];this.userData={};this.position=new Vector();this.rotation={};this.quaternion={copy(q){this.value=q;return this},setFromUnitVectors(){return this}};this.visible=true}
  add(n){this.children.push(n)}
  remove(n){this.children=this.children.filter(x=>x!==n)}
  traverse(f){f(this);this.children.forEach(n=>n.traverse(f))}
}
class Resource {constructor(data){Object.assign(this,data);this.disposed=0}dispose(){this.disposed++}}
class Geometry extends Resource{constructor(...args){super({args})}}
class Mesh extends Node{constructor(geometry,material){super();Object.assign(this,{geometry,material})}}
class Texture extends Resource{constructor(canvas){super({canvas,needsUpdate:false})}}
const THREE={Group:Node,Vector3:Vector,Mesh,BoxGeometry:Geometry,CylinderGeometry:Geometry,PlaneGeometry:Geometry,MeshStandardMaterial:Resource,MeshBasicMaterial:Resource,CanvasTexture:Texture,DoubleSide:2,LinearFilter:1};
const document={createElement(type){assert.equal(type,'canvas');const calls=[];return {getContext(){return {calls,fillRect(){},strokeRect(){},fillText(s){calls.push(s)},beginPath(){},moveTo(){},lineTo(){},stroke(){}}}}}};
const source=fs.readFileSync(process.argv[2]||path.join(__dirname,'cockpit.js'),'utf8');
const start=source.indexOf('  // Original decorative Arcade cockpit shell.');
const end=source.indexOf('  return {attach,resize,draw,profiles,eyes,inspect,setView,cameraEye,diagnose,arcadeShell,disposeArcadeShell};',start);
assert(start>=0&&end>start);
const C=vm.runInNewContext(source.slice(start,end)+'\n({arcadeShell,disposeArcadeShell})',{THREE,document});
let tests=0; const check=(name,fn)=>{fn();console.log('PASS '+name);tests++};
const scene=new Node(), other=new Node(), eye=new Vector(10,20,30), attitude={x:0,y:0,z:0,w:1}, readings={kt:123.4,alt:1234};
check('no scene and inactive startup are safe',()=>{C.arcadeShell(null,false);C.arcadeShell(scene,false);C.disposeArcadeShell(scene);assert.equal(scene.children.length,0)});
check('one shell with two displays and finite geometry',()=>{C.arcadeShell(scene,true,eye,attitude,readings);assert.equal(scene.children.length,1);const s=scene.children[0];assert.equal(s.userData.displays.length,2);assert(s.children.length>0);for(const n of s.children){assert(Object.values(n.position).every(Number.isFinite));assert(n.geometry.args.every(Number.isFinite))}assert.deepEqual(s.position,eye);assert.equal(s.quaternion.value,attitude)});
const shell=scene.children[0], displays=shell.userData.displays;
check('display values update and are reused',()=>{assert(displays[0].ctx.calls.includes('123'));assert(displays[1].ctx.calls.includes('1230'));assert(displays.every(d=>d.tex.needsUpdate));const counts=displays.map(d=>d.ctx.calls.length);C.arcadeShell(scene,true,new Vector(1,2,3),attitude,readings);assert.equal(scene.children[0],shell);assert.equal(scene.children.length,1);assert.deepEqual(displays.map(d=>d.ctx.calls.length),counts);C.arcadeShell(scene,true,eye,attitude,{kt:130,alt:1428});assert(displays[0].ctx.calls.includes('130'));assert(displays[1].ctx.calls.includes('1430'))});
check('hide, restore, and separate scene isolation',()=>{C.arcadeShell(scene,false);assert.equal(shell.visible,false);C.arcadeShell(other,true,eye,attitude,readings);assert.notEqual(other.children[0],shell);assert.equal(shell.visible,false);C.arcadeShell(scene,true,eye,attitude,readings);assert.equal(shell.visible,true);assert.equal(scene.children[0],shell)});
check('imported panel mode keeps the frame but hides duplicate instruments',()=>{
  C.arcadeShell(scene,true,eye,attitude,readings,true);
  assert(shell.userData.panel.length>0);
  assert(shell.userData.panel.every(n=>!n.visible));
  assert(shell.children.some(n=>n.visible&&!shell.userData.panel.includes(n)));
  C.arcadeShell(scene,true,eye,attitude,readings);
  assert(shell.userData.panel.every(n=>n.visible));
  assert.equal(scene.children.length,1);
});
const mats=new Set(shell.children.map(n=>n.material));
check('dispose each geometry, shared material and texture once',()=>{C.disposeArcadeShell(scene);C.disposeArcadeShell(scene);assert.equal(scene.children.length,0);for(const n of shell.children)assert.equal(n.geometry.disposed,1);for(const m of mats){assert.equal(m.disposed,1);if(m.map)assert.equal(m.map.disposed,1)}assert.equal(other.children.length,1)});
check('50 recreate/dispose cycles without stale scene children',()=>{for(let i=0;i<50;i++){C.arcadeShell(scene,true,eye,attitude,readings);assert.equal(scene.children.length,1);C.disposeArcadeShell(scene);assert.equal(scene.children.length,0)}});
C.disposeArcadeShell(other);
const patch=fs.readFileSync(path.join(__dirname,'../maps/patch_italia_arcade.py'),'utf8');
const gateLine=patch.split('\n').find(line=>line.includes('const arcadeF16View ='));
assert(gateLine);
const gate=vm.runInNewContext(gateLine+'\narcadeF16View;');
const state={cfg:{aereo:'F16'},cam:'cockpit',pl:{vivo:true}};
for(const [name,active,s,expected] of [['F16 cockpit',true,state,true],['outside arcade',false,state,false],['chase',true,{...state,cam:'chase'},false],['other aircraft',true,{...state,cfg:{aereo:'F15'}},false],['helmet',true,{...state,cam:'helmet'},false],['dead',true,{...state,pl:{vivo:false}},false],['cinematic',true,{...state,cineCam:()=>{}},false],['sequence',true,{...state,seqCam:{}},false],['null state',true,null,false]])check('view isolation: '+name,()=>assert.equal(gate(active,s),expected));
console.log('TOTAL '+tests+' PASS; '+shell.children.length+' mesh objects; '+mats.size+' distinct materials; '+displays.length+' textures.');
