(function(root){
'use strict';
// Fictional board-game coordinates and turn budgets, not flight performance or operational routes.
const names=[['Materiali','Accoglienza','Assistenza','Consegna'],['Kit medico','Punto assistenza','Materiali','Rientro'],['Documenti','Carico','Ricezione','Consegna'],['Acqua','Riparo','Medicinali','Centro raccolta'],['Materiali sanitari','Accoglienza','Rifornimenti','Consegna'],['Informazioni','Assistenza','Materiali','Ricezione'],['Bollettino','Terminal','Accoglienza','Consegna'],['Materiali','Centro civile','Assistenza','Ricezione'],['Kit medico','Accoglienza','Materiali','Consegna'],['Rifornimenti','Centro civile','Accoglienza','Consegna']];
const routes=[[[1,2],[5,2],[5,5],[3,6]],[[5,3],[5,1],[1,1],[1,5]],[[3,1],[1,1],[1,5],[5,5]],[[2,5],[1,2],[4,1],[5,4]],[[5,5],[2,5],[2,1],[5,1]],[[1,4],[5,4],[5,1],[3,2]],[[2,1],[4,1],[5,5],[1,5]],[[1,2],[1,5],[4,5],[5,2]],[[5,2],[2,1],[1,4],[4,5]],[[3,1],[5,3],[3,5],[1,3]]];
const ids=names.map((_,i)=>'M'+String(i+1).padStart(2,'0'));
function start(id){const i=ids.indexOf(id);if(i<0)throw Error('Scenario sconosciuto');return {id,x:3,z:3,step:0,moves:0,budget:32,score:0,status:'active',targets:routes[i].map(([x,z],j)=>({x,z,label:names[i][j]}))};}
function move(s,dx,dz){if(s.status!=='active'||!Number.isInteger(dx)||!Number.isInteger(dz)||Math.abs(dx)+Math.abs(dz)!==1)return s;const x=s.x+dx,z=s.z+dz;if(x<0||x>6||z<0||z>6)return s;const n={...s,x,z,moves:s.moves+1};const t=s.targets[s.step];if(x===t.x&&z===t.z){n.step++;n.score+=100;}n.status=n.step===s.targets.length?'complete':n.moves>=n.budget?'failed':'active';return n;}
function pause(s){return s.status==='active'?{...s,status:'paused'}:s.status==='paused'?{...s,status:'active'}:s;}
function abort(s){return ['active','paused'].includes(s.status)?{...s,status:'aborted'}:s;}
function report(s){
 const optimal=s.targets.reduce((acc,t,i)=>{const prev=i?s.targets[i-1]:{x:3,z:3};return acc+Math.abs(t.x-prev.x)+Math.abs(t.z-prev.z);},0);
 return {id:s.id,status:s.status,objectives:s.step,total:s.targets.length,moves:s.moves,remaining:s.budget-s.moves,score:s.score,optimal,efficiency:s.status==='complete'&&s.moves>0?Math.round(100*optimal/s.moves):null};
}
function bestMoves(s,previous){
 const r=report(s),valid=Number.isInteger(previous)&&previous>=r.optimal&&previous<=s.budget;
 return s.status==='complete'?Math.min(valid?previous:Infinity,s.moves):valid?previous:null;
}
const api={ids,start,move,pause,abort,report,bestMoves};if(typeof module==='object'&&module.exports)module.exports=api;else root.CenturionPlay=api;
})(typeof globalThis==='object'?globalThis:this);
