'use strict';
// Abstract board game: no aircraft dynamics, external controls or exported policy.
function academy(seed = 42) {
  const size = 6, goal = 5, start = 30;
  const q = Array.from({length: 36}, () => [0,0,0,0]);
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const move = (s,a) => Math.max(0,Math.min(5,Math.floor(s/6)+[-1,0,1,0][a]))*6 + Math.max(0,Math.min(5,s%6+[0,1,0,-1][a]));
  const best = s => q[s].indexOf(Math.max(...q[s]));
  let episodes = 0, wins = 0, recent = [];
  function train(n) {
    for (let i=0;i<n;i++) {
      let s=start, done=false;
      for(let t=0;t<80;t++) {
        const a=random()<0.25 ? Math.floor(random()*4) : best(s);
        const next=move(s,a), reward=next===goal ? 20 : -1;
        q[s][a] += 0.3*(reward+(next===goal?0:0.9*Math.max(...q[next]))-q[s][a]);
        s=next;
        if(s===goal){done=true;break;}
      }
      episodes++; wins+=Number(done); recent.push(Number(done));
      if(recent.length>100)recent.shift();
    }
  }
  function evaluate() {
    let s=start, path=[s];
    for(let i=0;i<36 && s!==goal;i++){s=move(s,best(s));path.push(s);}
    return {path,success:s===goal};
  }
  return {size,start,goal,train,evaluate,stats:()=>({episodes,wins,recent:recent.length?Math.round(100*recent.reduce((a,b)=>a+b,0)/recent.length):0})};
}
if(typeof module!=='undefined' && require.main===module){
  const assert=require('node:assert/strict');
  const game=academy();
  assert.equal(game.evaluate().success,false);
  game.train(600);
  const result=game.evaluate();
  assert.equal(game.stats().episodes,600);
  assert.equal(result.success,true);
  assert.equal(result.path.length,11);
  assert.ok(result.path.every(s=>Number.isInteger(s)&&s>=0&&s<36));
  console.log('PASS AI Academy: deterministic training and shortest grid path');
}
if(typeof document!=='undefined'){
  let game=academy(), timer=null;
  const el=id=>document.getElementById(id);
  function draw(position,trail=[]){
    el('board').replaceChildren();
    for(let s=0;s<36;s++){
      const cell=document.createElement('span');
      cell.className='cell'+(s===game.goal?' goal':'')+(trail.includes(s)?' trail':'')+(s===position?' current':'');
      cell.textContent=s===position?'▲':s===game.goal?'◎':s===game.start?'S':'';
      el('board').append(cell);
    }
  }
  function refresh(){
    const s=game.stats();
    el('stats').textContent='Episodi: '+s.episodes+' | Successi: '+s.wins+' | Ultimi 100: '+s.recent+'%';
    draw(game.start);
    const r=game.evaluate();
    el('result').textContent=r.success?'Valutazione senza esplorazione: percorso completato in '+(r.path.length-1)+' mosse.':'Valutazione: percorso non completato.';
  }
  function stop(){clearInterval(timer);timer=null;}
  for(const n of [1,100,500])el('train'+n).onclick=()=>{stop();game.train(n);refresh();};
  el('reset').onclick=()=>{stop();game=academy();refresh();};
  el('replay').onclick=()=>{stop();const {path}=game.evaluate();let i=0;draw(path[0],[path[0]]);timer=setInterval(()=>{i++;if(i>=path.length){stop();return;}draw(path[i],path.slice(0,i+1));},150);};
  refresh();
}
