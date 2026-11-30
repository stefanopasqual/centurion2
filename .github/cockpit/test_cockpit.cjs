const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const labels = [];
let clears = 0;
const art=[];
const ctx = {clearRect(){clears++;art.length=0},save(){},restore(){},fillRect(){},fillText(s){labels.push(s)},beginPath(){},ellipse(){art.push("ellipse")},stroke(){},moveTo(){},lineTo(){},closePath(){},fill(){art.push("polygon")}};
const canvas = {getContext(){return ctx}};
class Vector3 {
  constructor(...v){this.v=v}
  clone(){return new Vector3(...this.v)}
  toArray(){return this.v}
}
const scope = {window:{devicePixelRatio:1.5},innerWidth:832,innerHeight:384,THREE:{Vector3,Box3:class {isEmpty(){return true}}}};
vm.createContext(scope);
for(const f of ["cockpit.js","cockpit3d.js"])vm.runInContext(fs.readFileSync(path.join(__dirname,f),"utf8"),scope,{filename:f});
const C=scope.window.CENTURION_COCKPIT;
C.attach({querySelector(){return canvas}});
const model = {traverse(){},updateMatrixWorld(){}};
const root = {userData:{mdl:model},updateMatrixWorld(){},localToWorld(v){return v},worldToLocal(v){return v}};
for(const type of ["UH60","MH6","unknown"]){
  assert.equal(C.cameraEye(root,type),null,"unmapped aircraft must not inherit another aircraft eye");
  assert.equal(C.inspect(root,type).hasInterior,false);
  const data={hasInterior:false,kt:42,alt:123,hdg:80,nz:1,mach:0.1};
  labels.length=0; C.draw("cockpit",type,data);
  assert.ok(labels.some(s=>s.includes("CABINA SIMULATA")));
  assert.ok(labels.some(s=>s.includes("42 KT")&&s.includes("123 FT")));
  assert.equal(art.includes("ellipse"),type==="MH6");
  assert.equal(art.includes("polygon"),type==="UH60"||type==="MH6");
  labels.length=0; C.draw("helmet",type,data);
  assert.ok(labels.some(s=>s.includes(({UH60:"UH-60M Black Hawk",MH6:"MH-6 Little Bird"})[type]||type)));
  assert.ok(!labels.some(s=>s.includes("F-16")));
  labels.length=0; C.draw("cockpit",type,{...data,hasInterior:true});
  assert.equal(labels.length,0,"actual interior must not have generic panel");
  assert.equal(art.length,0,"actual interior must not have decorative cabin overlay");
}
assert.ok(C.cameraEye(root,"F16"),"existing mapped aircraft still works");
labels.length=0; const before=clears; C.draw("chase","UH60",{hasInterior:false});
assert.equal(labels.length,0); assert.equal(clears,before+1);
console.log("PASS cockpit generic fallback, camera cache, helmet label, 3D overlay and chase clearing");
