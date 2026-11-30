'use strict';
const a=require('./play-core.js'),assert=require('node:assert/strict');let moves=0;
for(const id of a.ids){let s=a.start(id);assert.equal(a.move(a.pause(s),1,0).status,'paused');assert.equal(a.abort(s).status,'aborted');assert.equal(a.move(s,1,1),s);for(const t of s.targets){while(s.x!==t.x){s=a.move(s,Math.sign(t.x-s.x),0);moves++;}while(s.z!==t.z){s=a.move(s,0,Math.sign(t.z-s.z));moves++;}}assert.equal(s.status,'complete',id);assert.equal(s.score,400);assert.equal(a.move(s,1,0),s);}
let s=a.start('M01');for(let i=0;i<32;i++)s=a.move(s,i%2?-1:1,0);assert.equal(s.status,'failed');assert.throws(()=>a.start('M99'));console.log('PASS 10/10 arcade scenarios, '+moves+' moves, pause/abort/timeout/terminal');

for(const id of a.ids){let s=a.start(id);const initial=a.report(s);assert.equal(initial.remaining,32);assert.equal(initial.efficiency,null);assert.equal(a.bestMoves(s,-1),null);for(const t of s.targets){while(s.x!==t.x)s=a.move(s,Math.sign(t.x-s.x),0);while(s.z!==t.z)s=a.move(s,0,Math.sign(t.z-s.z));}const r=a.report(s);assert.equal(r.efficiency,100);assert.equal(r.objectives,4);assert.equal(r.remaining,32-r.moves);assert.equal(a.bestMoves(s,null),r.moves);assert.equal(a.bestMoves(s,0),r.moves);assert.equal(a.bestMoves(s,33),r.moves);assert.equal(a.bestMoves(s,r.moves+1),r.moves);}
console.log('PASS debrief and record validation for all ten fictional scenarios');
