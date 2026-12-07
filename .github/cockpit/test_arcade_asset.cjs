const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'arcade_asset.js'), 'utf8');
class Node {
  constructor() {
    this.children = []; this.visible = true;
    this.position = { copy: v => { this.eye = v; } };
    this.quaternion = { copy: q => { this.attitude = q; } };
  }
  add(n) { this.children.push(n); }
  remove(n) { this.children = this.children.filter(x => x !== n); }
  traverse(f) { f(this); this.children.forEach(n => n.traverse(f)); }
}
function resource(props = {}) { return {...props, disposed: 0, dispose() { this.disposed++; }}; }
function model() {
  const scene = new Node(), texture = resource({isTexture: true});
  const material = resource({map: texture}), second = resource({map: texture});
  const geometry = resource();
  for (let i=0; i<2; i++) { const n = new Node(); Object.assign(n, {geometry, material: [material, second]}); scene.add(n); }
  return {scene, resources:[texture, material, second, geometry]};
}
function harness({asset = true, loader = true, throws = false} = {}) {
  const pending = [], credits = [], fallback = [], disposed = [];
  const C = {arcadeShell(...args) {fallback.push(args);}, disposeArcadeShell(w) {disposed.push(w);}};
  const original = C.arcadeShell;
  const document = {createElement(tag) {assert.equal(tag,'a');return {style:{},remove(){credits.splice(credits.indexOf(this),1);}};},body:{appendChild(n){credits.push(n);}}};
  const THREE = {Group:Node};
  if (loader) THREE.GLTFLoader = class {load(file, ok, _progress, bad) {if (throws) throw Error('sync failure');pending.push({file,ok,bad});}};
  const window = {CENTURION_COCKPIT:C};
  if (asset) window.CENTURION_ARCADE_ASSET = {file:'assets/cockpit/fixture.glb',author:'Fixture',license:'CC-BY-4.0',source:'https://sketchfab.com/3d-models/fixture'};
  vm.runInNewContext(source,{window,document,THREE});
  return {C,original,pending,credits,fallback,disposed};
}
let total=0;
function test(name, fn) {try {fn();console.log('PASS '+name);total++;} catch(e){console.error('FAIL '+name, e.message);process.exitCode=1;}}
const eye={x:1,y:2,z:3}, attitude={x:0,y:0,z:0,w:1}, readings={kt:100,alt:1000};
test('no asset preserves existing implementation',()=>{const h=harness({asset:false});assert.equal(h.C.arcadeShell,h.original);});
test('loader unavailable preserves fallback',()=>{const h=harness({loader:false}),w=new Node();h.C.arcadeShell(w,true,eye,attitude,readings);assert.equal(h.fallback.at(-1)[1],true);assert.equal(w.children.length,0);});
test('inactive startup does not load',()=>{const h=harness(),w=new Node();h.C.arcadeShell(w,false);assert.equal(h.pending.length,0);assert.equal(h.fallback.at(-1)[1],false);});
test('async load once, fallback until ready, placement and attribution',()=>{const h=harness(),w=new Node(),m=model();for(let i=0;i<50;i++)h.C.arcadeShell(w,true,eye,attitude,readings);assert.equal(h.pending.length,1);assert.equal(h.fallback.at(-1)[1],true);h.pending[0].ok({scene:m.scene});assert.equal(w.children[0].visible,false);h.C.arcadeShell(w,true,eye,attitude,readings);assert.equal(w.children.length,1);assert.equal(w.children[0].eye,eye);assert.equal(w.children[0].attitude,attitude);assert.equal(w.children[0].visible,true);assert.equal(h.credits[0].hidden,false);assert.equal(h.credits[0].href,'https://sketchfab.com/3d-models/fixture');assert.equal(h.fallback.at(-1)[1],true);assert.equal(h.fallback.at(-1)[5],true);});
test('switch away and back without reloading',()=>{const h=harness(),w=new Node();h.C.arcadeShell(w,true,eye,attitude,readings);h.pending[0].ok({scene:model().scene});h.C.arcadeShell(w,true,eye,attitude,readings);h.C.arcadeShell(w,false);assert.equal(w.children[0].visible,false);assert.equal(h.credits[0].hidden,true);h.C.arcadeShell(w,true,eye,attitude,readings);assert.equal(w.children[0].visible,true);assert.equal(h.pending.length,1);});
test('late load after leaving view stays hidden',()=>{const h=harness(),w=new Node();h.C.arcadeShell(w,true,eye,attitude,readings);h.C.arcadeShell(w,false);h.pending[0].ok({scene:model().scene});assert.equal(w.children[0].visible,false);assert.equal(h.credits[0].hidden,true);});
test('failed load leaves fallback and does not flood requests',()=>{const h=harness(),w=new Node();h.C.arcadeShell(w,true,eye,attitude,readings);h.pending[0].bad(Error('network'));for(let i=0;i<100;i++)h.C.arcadeShell(w,true,eye,attitude,readings);assert.equal(h.pending.length,1);assert.equal(h.fallback.at(-1)[1],true);assert.equal(h.credits.length,0);});
test('dispose deduplicates geometry, materials and textures',()=>{const h=harness(),w=new Node(),m=model();h.C.arcadeShell(w,true,eye,attitude,readings);h.pending[0].ok({scene:m.scene});h.C.disposeArcadeShell(w);h.C.disposeArcadeShell(w);assert.equal(w.children.length,0);assert.equal(h.credits.length,0);assert(m.resources.every(r=>r.disposed===1));});
test('late callback after teardown cannot attach stale geometry',()=>{const h=harness(),w=new Node(),m=model();h.C.arcadeShell(w,true,eye,attitude,readings);h.C.disposeArcadeShell(w);h.pending[0].ok({scene:m.scene});assert.equal(w.children.length,0);assert.equal(h.credits.length,0);assert(m.resources.every(r=>r.disposed===1));});
test('50 repeated load and dispose cycles',()=>{const h=harness(),w=new Node();for(let i=0;i<50;i++){const m=model();h.C.arcadeShell(w,true,eye,attitude,readings);h.pending.at(-1).ok({scene:m.scene});h.C.arcadeShell(w,true,eye,attitude,readings);assert.equal(w.children.length,1);h.C.disposeArcadeShell(w);assert.equal(w.children.length,0);assert.equal(h.credits.length,0);assert(m.resources.every(r=>r.disposed===1));}assert.equal(h.pending.length,50);});
test('synchronous loader exception must preserve fallback',()=>{const h=harness({throws:true}),w=new Node();h.C.arcadeShell(w,true,eye,attitude,readings);assert.equal(h.fallback.at(-1)[1],true);});
test('empty scene must preserve fallback',()=>{const h=harness(),w=new Node();h.C.arcadeShell(w,true,eye,attitude,readings);h.pending[0].ok({scene:null});h.C.arcadeShell(w,true,eye,attitude,readings);assert.equal(w.children.length,0);assert.equal(h.fallback.at(-1)[1],true);});
test('geometry-free scene must preserve fallback',()=>{const h=harness(),w=new Node();h.C.arcadeShell(w,true,eye,attitude,readings);h.pending[0].ok({scene:new Node()});h.C.arcadeShell(w,true,eye,attitude,readings);assert.equal(w.children.length,0);assert.equal(h.fallback.at(-1)[1],true);});
test('retain original lit materials and clear transparent depth writes',()=>{
  const h=harness(),w=new Node(),m=model();
  const solid=m.resources[1], glass=m.resources[2];
  Object.assign(solid,{metalness:1,roughness:.1,side:0});
  Object.assign(glass,{metalness:.8,roughness:.1,transparent:true,depthWrite:true});
  h.C.arcadeShell(w,true,eye,attitude,readings);
  h.pending[0].ok({scene:m.scene});
  assert.equal(solid.metalness,.18);assert.equal(solid.roughness,.48);
  assert.equal(solid.side,0);assert.equal(solid.disposed,0);
  assert.equal(glass.depthWrite,false);assert.equal(glass.roughness,.1);
  assert.equal(m.scene.children[0].material[0],solid);
  h.C.disposeArcadeShell(w);
  assert(m.resources.every(r=>r.disposed===1));
});
console.log('TOTAL '+total+'/14 PASS');
