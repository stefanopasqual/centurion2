const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'patch_italia_arcade.py'),'utf8');
const start=src.indexOf('  const arcadeNaturalView ='),end=src.indexOf('  function arcadeBuild()');
assert(start>=0&&end>start);
class Fog{constructor(color,near,far){this.color={value:color,copy(c){this.value=c.value},set(c){this.value=c}};this.near=near;this.far=far}}
const cls=new Set(), calls=[],world={fog:{color:{value:123}}},original=world.fog,eye={};
const renderer={domElement:{classList:{toggle(k,v){if(v)cls.add(k);else cls.delete(k)}}},render(w,e){calls.push(w.fog);assert.equal(e,eye)}};
const ctx={THREE:{Fog},renderer,italyArcade:true,italyScenario:{},S:{cfg:{ora:'giorno'}}};
vm.createContext(ctx);
vm.runInContext(src.slice(start,end)+'\nthis.renderLandscape=renderArcadeLandscape;',ctx);
ctx.renderLandscape(renderer,world,eye,true,ctx.S);
assert.notEqual(calls.at(-1),original);assert.equal(calls.at(-1).color.value,123);assert.equal(world.fog,original);assert(cls.has('centurion-arcade-natural'));
for(const state of [{cfg:{ora:'notte'}},{cfg:{ora:'giorno'},nvg:true},{cfg:{ora:'giorno'},thermalMode:1}]){
 ctx.S=state;ctx.renderLandscape(renderer,world,eye,true,state);assert.equal(calls.at(-1),original);assert.equal(cls.size,0);
}
ctx.renderLandscape(renderer,world,eye,false,{cfg:{ora:'giorno'}});assert.equal(calls.at(-1),original);
ctx.S={cfg:{ora:'giorno'}};assert.throws(()=>ctx.renderLandscape({render(){throw Error('GPU')}},world,eye,true,ctx.S),/GPU/);assert.equal(world.fog,original);
assert(src.includes('}else renderArcadeLandscape(renderer,scene,camera,italyArcade && !!italyScenario,S);'));
console.log('PASS daylight landscape render, original fog restored, night/NVG/thermal excluded');
