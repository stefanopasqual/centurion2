'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const api=require('./test_center.js');
function fixture(level){
 const roots=new Map(),handlers=new Map(),row={children:[]};
 function element(id){
   const e={id,parentElement:null,open:false,innerHTML:'',focus(){this.focused=true},setAttribute(){},addEventListener(k,f){handlers.set(this.id+':'+k,f)},querySelector(s){const key=s.slice(1);if(!roots.has(key))roots.set(key,element(key));return roots.get(key)},showModal(){this.open=true},close(){this.open=false;handlers.get(this.id+':close')?.()},remove(){const a=this.parentElement?.children;if(a){const i=a.indexOf(this);if(i>=0)a.splice(i,1);}this.parentElement=null},click(){handlers.get(this.id+':click')?.()},insertAdjacentElement(where,x){assert.equal(where,'afterend');x.remove();const a=this.parentElement.children;a.splice(a.indexOf(this)+1,0,x);x.parentElement=this.parentElement;roots.set(x.id,x)}};
   Object.defineProperty(e,'nextElementSibling',{get(){const a=this.parentElement?.children;return a?.[a.indexOf(this)+1]||null;}});
   return e;
 }
 const flight=element('btn-volo-splash');flight.parentElement=row;row.children.push(flight);roots.set(flight.id,flight);
 const original=element('btn-hangar-splash');roots.set(original.id,original);
 const doc={body:{appendChild(e){roots.set(e.id,e)}},getElementById:id=>roots.get(id)||null,createElement:()=>element('')};
 const win={CENTURION_ACCESSO:level===undefined?undefined:{livello:level},alert(){},MutationObserver:class{constructor(cb){this.cb=cb}observe(){win.notify=this.cb}}};
 return {doc,win,row,flight,roots,element,original,handlers};
}
test('owner: Test Center follows Hangar even when Hangar arrives later; no duplicates',()=>{
 const f=fixture(1),a=api.install(f.doc,f.win);assert.ok(a);
 assert.deepEqual(f.row.children.map(x=>x.id),['btn-volo-splash','centurion-test-center-home']);
 const h=f.element('centurion-hangar-home');f.flight.insertAdjacentElement('afterend',h);f.win.notify();
 assert.deepEqual(f.row.children.map(x=>x.id),['btn-volo-splash','centurion-hangar-home','centurion-test-center-home']);
 f.win.notify();assert.equal(f.row.children.length,3);assert.equal(api.install(f.doc,f.win),null);
});
test('limited roles cannot install or open the center',()=>{
 for(const level of [2,3,0,4]){const f=fixture(level);assert.equal(api.install(f.doc,f.win),null);}
 const f=fixture(1),a=api.install(f.doc,f.win);f.win.CENTURION_ACCESSO={livello:3};a.card.click();assert.equal(a.dialog.open,false);f.win.notify();assert.equal(f.row.children.length,1);
});
test('ungated build reuses original hangar handler and places center after it',()=>{
 const f=fixture();let clicked=0;f.original.addEventListener('click',()=>clicked++);const a=api.install(f.doc,f.win);
 assert.deepEqual(f.row.children.map(x=>x.id),['btn-volo-splash','tc-hangar-home','centurion-test-center-home']);
 f.roots.get('tc-hangar-home').click();assert.equal(clicked,1);a.card.click();assert.equal(a.dialog.open,true);
});
test('dialog opens, closes, restores focus, runs synthetic checks',()=>{
 const f=fixture(1),a=api.install(f.doc,f.win);a.card.click();assert.equal(a.dialog.open,true);
 a.dialog.querySelector('#tc-selfcheck').click();assert.match(a.dialog.querySelector('#tc-self-result').textContent,/5\/5 PASS/);
 a.dialog.querySelector('#tc-close').click();assert.equal(a.dialog.open,false);assert.equal(a.card.focused,true);
});
test('historical report and limitations remain visible',()=>{
 assert.deepEqual(api.selfCheck(),{pass:5,total:5});
 const m=api.markup();for(const s of ['HOLD','NOT RUN','24/26','23/23','115/115','non misure di un volo','Non esegue voli','research/vtp05-civilian','review/hangar-audit-20261129'])assert.ok(m.includes(s),s);
});

test('historical collection stays adjacent to Free Flight, before Hangar and Test Center',()=>{const f=fixture(1),hist=f.element('btn-historical-operations');f.flight.insertAdjacentElement('afterend',hist);api.install(f.doc,f.win);const hangar=f.element('centurion-hangar-home');hist.insertAdjacentElement('afterend',hangar);f.win.notify();assert.deepEqual(f.row.children.map(x=>x.id),['btn-volo-splash','btn-historical-operations','centurion-hangar-home','centurion-test-center-home']);});


test('ungated Hangar opens the dedicated 3D launcher even when it loads later',()=>{
 const f=fixture();let originalClicks=0,launcherClicks=0;
 f.original.addEventListener('click',()=>originalClicks++);
 api.install(f.doc,f.win);
 const launcher=f.element('ef2000-launcher');f.roots.set(launcher.id,launcher);
 launcher.addEventListener('click',()=>launcherClicks++);
 f.roots.get('tc-hangar-home').click();
 assert.equal(launcherClicks,1);assert.equal(originalClicks,0);
});

test('current release links and scope are explicit; report strings are escaped',()=>{
 const m=api.markup({revision:'test<build>',summary:'Fonte civile verificata; <non validato>'});
 for(const a of ['ai-academy/index.html','ai-academy/science-reference.json','ai-academy/matrix.json','academy-endurance.yml','Archivio storico','test&lt;build&gt;','&lt;non validato&gt;','non dimostrano validazione dinamica'])assert.ok(m.includes(a),a);
 assert.ok(!m.includes('test<build>'));
 assert.match(api.markup(),/Report non generato/);
});
