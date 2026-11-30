const assert=require("node:assert/strict");
const {available,newRound,pulse}=require("./heli_arcade.js");
assert.ok(available("UH60")&&available("MH6"));
assert.equal(available("F16"),false);
const state=newRound();
assert.equal(pulse(state,-1),null);
assert.equal(state.charges,8);
assert.equal(pulse(state,0),true);
assert.equal(state.points,1);
assert.equal(pulse(state,0),false);
assert.equal(state.points,1);
for(let i=0;i<6;i++)assert.equal(pulse(state,state.next),true);
assert.equal(state.charges,0);
assert.equal(state.points,7);
assert.equal(pulse(state,0),null);
assert.deepEqual(newRound(),{charges:8,points:0,next:0});
console.log("PASS isolated helicopter arcade: availability, hits, misses, limits, reset");

// Verify the standalone menu dialog uses the same game and closes cleanly.
const fs=require("node:fs"),vm=require("node:vm");
class El {
  constructor(tag){this.tagName=tag;this.children=[];this.style={};this.events={};this.hidden=false;}
  setAttribute(){}
  appendChild(child){this.children.push(child);child.parent=this;return child;}
  addEventListener(name,fn){this.events[name]=fn;}
  showModal(){this.open=true;}
  close(){this.open=false;this.events.close?.();}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
}
const body=new El("body");
const doc={body,createElement:t=>new El(t),getElementById:id=>body.children.find(x=>x.id===id)};
const scope={window:{},document:doc};vm.createContext(scope);
vm.runInContext(fs.readFileSync(require("node:path").join(__dirname,"heli_arcade.js"),"utf8"),scope);
scope.window.CENTURION_HELI_ARCADE.openHome();
const dialog=body.children[0];
assert.ok(dialog.open);
assert.equal(dialog.id,"centurion-heli-arcade-dialog");
const game=dialog.children[2];
assert.equal(game.children[1].hidden,false);
assert.equal(game.children[1].children[1].children[0].disabled,false);
game.children[1].children[1].children[0].events.click();
assert.match(game.children[1].children[0].textContent,/Punti 1/);
scope.window.CENTURION_HELI_ARCADE.openHome();assert.equal(body.children.length,1);
dialog.children[3].events.click();assert.equal(body.children.length,0);
console.log("PASS arcade menu dialog opens, plays, prevents duplicates and closes");
