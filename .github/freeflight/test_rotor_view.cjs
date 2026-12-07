const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {frame,mount}=require("./rotor_view.js");
for(const length of [9,20]){
  const f=frame(length,832/384,0,1);
  assert(f.z<0&&f.x<0&&f.y>0);
  assert(Math.hypot(f.x,f.y,f.z)<length*1.3);
  assert(f.fov===46);
  const turned=frame(length,2,1,0);
  assert(turned.x<0&&turned.z>0);
  const vertical=frame(length,2,0,0,turned.heading);
  assert.equal(vertical.x,turned.x);
  const narrow=frame(length,.8,0,1);
  assert(Math.abs(narrow.z)>Math.abs(f.z));
}
class El{
  constructor(text=""){this.textContent=text;this.children=[];this.events={};this.hidden=false;}
  setAttribute(){}removeAttribute(){}appendChild(c){this.children.push(c);}
  addEventListener(ev,fn){this.events[ev]=fn;}
  emit(ev){this.events[ev]?.({stopPropagation(){}});}
}
const cyclic=new El("CLOCHE"),collective=new El("MANETTA"),pedals=new El(),events=[];
global.document={createElement:()=>new El()};global.window={addEventListener(){}};
const ui=mount({querySelector:s=>({"#vl-stickzona .vl-hint":cyclic,"#vl-manetta span":collective,"#vl-pedali":pedals})[s]},v=>events.push(v));
const label=pedals.children[0],slider=label.children[0];
assert(label.hidden);
ui.sync(true,.64);assert(!label.hidden);assert.equal(cyclic.textContent,"CICLICO");assert.equal(collective.textContent,"COLL. 64%");
slider.value=".42";slider.emit("input");assert.equal(events.at(-1),.42);
slider.emit("pointercancel");assert.equal(events.at(-1),0);assert.equal(slider.value,"0");
slider.value="-.5";slider.emit("input");assert.equal(events.at(-1),-.5);
slider.emit("pointerup");assert.equal(events.at(-1),0);
ui.sync(false,.5);assert(label.hidden);assert.equal(cyclic.textContent,"CLOCHE");assert.equal(collective.textContent,"MANETTA");
if(process.argv[2]){
  const root=process.argv[2],v=fs.readFileSync(path.join(root,"js/volo.js"),"utf8"),h=fs.readFileSync(path.join(root,"index.html"),"utf8");
  assert(v.includes("CENTURION_ROTOR_VIEW.frame(size,camera.aspect"));
  assert(v.includes('if(S.cfg.aereo==="MH6")S.cam="chase";'));
  assert(v.includes("rotorUi.sync(!!S.pl.A?.rotorcraft,S.thr)"));
  assert(h.includes('src="js/rotor_view.js"')&&h.includes('id="rotor-view-style"'));
}
console.log("PASS rotorcraft decorative camera framing, yaw continuity, independent analog pedal and UI reset");
