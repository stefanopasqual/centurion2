'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=fs.readFileSync(process.argv[2]||path.join(__dirname,'patch_sonic.py'),'utf8');
const a=source.indexOf('function comfortBuffet('),b=source.indexOf('\n  function aggiornaSonic(',a);
assert.ok(a>=0&&b>a,'comfort envelope missing');
const comfort=new Function(source.slice(a,b)+'\nreturn comfortBuffet;')();
for(const hz of [30,60,120]){
 const fx={};
 let previous=Infinity;
 for(let i=0;i<2*hz;i++){
   comfort(fx,1.25,1/hz);
   assert.ok(fx.buffet>=0&&fx.buffet<=.25&&fx.buffet<=previous+1e-12);
   if(i>=Math.ceil(.6*hz))assert.equal(fx.buffet,0);
   previous=fx.buffet;
 }
 comfort(fx,0,1/hz);
 assert.equal(fx.buffetElapsed,0);assert.equal(fx.buffet,0);
 comfort(fx,1,1/hz);assert.ok(fx.buffet>0);
 comfort(fx,NaN,1/hz);assert.equal(fx.buffet,0);
}
const fx={};
comfort(fx,1,0);assert.equal(fx.buffet,.25);
comfort(fx,1,0);assert.equal(fx.buffet,.25);
comfort(fx,1,.6);assert.equal(fx.buffet,0);
comfort(null,1,.1);
assert.ok(!source.includes('if(S.sonicPending)buffet=1;'),'audio must not hold camera vibration');
assert.ok(source.includes('S.fx.scossa=Math.max(S.fx.scossa||0,.18);'),'reduced sonic camera impulse missing');
console.log('PASS cosmetic transonic shake: cap, short fade, no sustained shake, rearm, 30/60/120 Hz');

const visualSource=fs.readFileSync(path.join(__dirname,'sonic_fx.js'),'utf8');
const fadeStart=visualSource.indexOf('function visualFade('),fadeEnd=visualSource.indexOf('\n  //',fadeStart);
assert.ok(fadeStart>=0&&fadeEnd>fadeStart,'visual fade missing');
const visualFade=new Function(visualSource.slice(fadeStart,fadeEnd)+'\nreturn visualFade;')();
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,`${a} != ${b}`);
for(const hz of [30,60,120]){
  let opacity=0;
  for(let i=0;i<hz/2;i++)opacity=visualFade(opacity,1,1/hz);
  close(opacity,1-Math.pow(.78,30));
  for(let i=0;i<hz/2;i++)opacity=visualFade(opacity,0,1/hz);
  close(opacity,(1-Math.pow(.78,30))*Math.pow(.90,30));
}
close(visualFade(.5,1,0),.5);
close(visualFade(.5,0,-1),.5);
close(visualFade(0,1,NaN),.22);
close(visualFade(1,0,10),Math.pow(.90,15));
console.log('PASS visual condensation fade: 30/60/120 FPS, pause, clock edge cases');
