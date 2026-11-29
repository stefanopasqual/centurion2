'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(__dirname+'/release-access.js','utf8');
for(const [raw,allowed] of [['{"livello":1}',true],['{"livello":2}',false],['{"livello":3}',false],['null',false],['bad',false]]){
 const root={hidden:false};let redirected=false;
 vm.runInNewContext(code,{sessionStorage:{getItem:()=>raw},document:{documentElement:root},location:{replace(p){assert.equal(p,'../index.html');redirected=true}}});
 assert.equal(redirected,!allowed);assert.equal(root.hidden,!allowed);
}
console.log('Historical gallery navigation guard passed');
