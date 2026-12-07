const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {frame,mount}=require('./rotor_view.js');
for(const length of [9,20]){
  const f=frame(length,832/384,0,1);
  assert(f.z<0&&f.x<0&&f.y>0);
  assert(Math.hypot(f.x,f.y,f.z)<length*1.3);
  assert(f.fov===46);
  const turned=frame(length,2,1,0);
  assert(turned.x<0&&turned.z>0);
  assert.equal(frame(length,2,0,0,turned.heading).x,turned.x);
  assert(Math.abs(frame(length,.8,0,1).z)>Math.abs(f.z));
}
class El{
  constructor(text=''){this.textContent=text;this.children=[];this.events={};this.hidden=false;}
  setAttribute(){}appendChild(c){this.children.push(c);}
  addEventListener(ev,fn){(this.events[ev]??=[]).push(fn);}
  emit(ev){for(const fn of this.events[ev]||[])fn({stopPropagation(){}});}
}
const cyclic=new El('CLOCHE'),host=new El(),yaw=[],coll=[];
host.querySelector=s=>s==='#vl-stickzona .vl-hint'?cyclic:null;
global.document=new El();document.createElement=()=>new El();global.window=new El();
const ui=mount(host,v=>yaw.push(v),v=>coll.push(v));
const panel=host.children[0],collective=panel.children[0].children[1],pedal=panel.children[1].children[1];
assert(panel.hidden);
ui.sync(true,.64);assert(!panel.hidden);assert.equal(cyclic.textContent,'CICLICO');assert.equal(collective.value,'0.64');
assert.equal(panel.children[0].children[0].textContent,'COLLETTIVO 64%');
pedal.value='.42';pedal.emit('input');assert.equal(yaw.at(-1),.42);
collective.value='.73';collective.emit('input');assert.equal(coll.at(-1),.73);assert.equal(yaw.at(-1),.42);
collective.emit('pointerup');assert.equal(collective.value,'.73');assert.equal(yaw.at(-1),.42);
for(const ev of ['pointercancel','pointerup','lostpointercapture','blur','touchcancel']){
  pedal.value='-.5';pedal.emit('input');assert.equal(yaw.at(-1),-.5);
  pedal.emit(ev);assert.equal(yaw.at(-1),0);assert.equal(pedal.value,'0');
}
pedal.value='1';pedal.emit('input');window.emit('blur');assert.equal(yaw.at(-1),0);
pedal.value='.4';pedal.emit('input');document.hidden=true;document.emit('visibilitychange');assert.equal(yaw.at(-1),0);
pedal.value='.4';pedal.emit('input');ui.sync(true,.73,false);assert.equal(yaw.at(-1),0);assert(panel.hidden&&pedal.disabled&&collective.disabled);
const before=coll.length;collective.emit('input');assert.equal(coll.length,before);
ui.sync(true,.73,true);assert(!panel.hidden&&Number(collective.value)===.73);
ui.sync(false,.5);assert(panel.hidden);assert.equal(cyclic.textContent,'CLOCHE');
ui.sync(true,.32);assert.equal(collective.value,'0.32');assert.equal(pedal.value,'0');
if(process.argv[2]){
  const root=process.argv[2],v=fs.readFileSync(path.join(root,'js/volo.js'),'utf8'),h=fs.readFileSync(path.join(root,'index.html'),'utf8');
  assert(v.includes('CENTURION_ROTOR_VIEW.frame(size,camera.aspect'));
  assert(v.includes('if(S.cfg.aereo==="MH6")S.cam="chase";'));
  assert(v.includes('rotorUi.sync(!!S.pl.A?.rotorcraft,S.thr,'));
  assert(v.includes('TOUCH.rud=value;')&&v.includes('S.thr=value;'));
  assert(v.includes('lostpointercapture", fine)'));
  assert(h.includes('src="js/rotor_view.js"')&&h.includes('id="rotor-view-style"'));
}
console.log('PASS rotorcraft camera; independent collective/yaw, simultaneous inputs, release, cancellation, pause, restart and jet UI reset');
