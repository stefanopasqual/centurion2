(function(root){
'use strict';
// Educational, dimensionless model. No aircraft performance, tactical data or real operating limits.
const clamp=n=>Math.max(0,Math.min(100,n));
const profiles={M01:[78,70,85,'Caldo e polvere','Trasporto e accoglienza'],M02:[70,55,70,'Vento irregolare','Assistenza e soccorso civile'],M03:[90,55,90,'Rete aeroportuale congestionata','Logistica e turnazioni'],M04:[74,80,85,'Pioggia e infrastrutture danneggiate','Protezione civile'],M05:[68,85,70,'Foschia e ospedali congestionati','Trasferimenti sanitari autorizzati'],M06:[82,58,80,'Comunicazioni eterogenee','Coordinamento civile'],M07:[75,80,85,'Notte e congestione','Continuita del traffico civile'],M08:[78,65,70,'Meteo in evoluzione','Trasporto civile notturno'],M09:[72,70,72,'Visibilita variabile','Assistenza aeromedica civile'],M10:[74,85,80,'Restrizioni ambientali ufficiali','Continuita umanitaria']};
const pressures=['Aggiornamento dei bollettini','Richieste di assistenza in aumento','Capacita amministrativa ridotta','Cambio turno del personale','Informazioni da riconciliare','Servizi disponibili in diminuzione'];
function createCampaignEngine(cases){
 const byId=new Map(cases.map(c=>[c[0],c]));
 if(byId.size!==10||Object.keys(profiles).some(id=>!byId.has(id)))throw Error('Catalogo incompleto');
 const scenario=id=>{const c=byId.get(id);if(!c)throw Error('Missione non valida');return c};
 const seedValue=seed=>{if(!Number.isSafeInteger(seed)||seed<1||seed>2147483647)throw Error('Seed non valido');return seed};
 function start(id,seed=20261129,mode='standard'){
  scenario(id);seedValue(seed);if(!['standard','crisi'].includes(mode))throw Error('Modalita non valida');
  const p=profiles[id],hard=mode==='crisi';
  return {id,seed,mode,step:0,safety:78,resources:p[0]-(hard?12:0),communication:64,progress:0,elapsed:0,fatigue:18,strain:hard?20:8,status:'active',decisions:[],history:[]};
 }
 function conditions(s){
  const p=profiles[s.id],n=((Math.imul(s.seed,1664525)+Math.imul(s.step+1,1013904223)+Number(s.id.slice(1))*69069)>>>0);
  const intensity=Math.min(10,Math.floor(p[1]/25)+(s.mode==='crisi'?2:0)+(n%4)+Math.floor(s.strain/35));
  return {environment:p[3],role:p[4],notice:pressures[n%pressures.length],intensity,demand:p[2]};
 }
 function advance(s,i){
  if(s.status!=='active')throw Error('Missione conclusa');const m=scenario(s.id),ev=m[8][s.step];if(!ev||!Number.isInteger(i)||!ev[2][i])throw Error('Scelta non valida');
  const o=ev[2][i],c=conditions(s),cost=Math.abs(o[2])+Math.ceil(c.intensity/3),delay=8+Math.abs(o[2])*2+c.intensity;
  const n={...s,step:s.step+1,safety:clamp(s.safety+o[1]-c.intensity-Math.floor(s.fatigue/25)),resources:clamp(s.resources-cost),communication:clamp(s.communication+o[3]-Math.ceil(c.intensity/2)),progress:clamp(s.progress+Math.max(0,o[4]-Math.floor(c.intensity/3))),elapsed:s.elapsed+delay,fatigue:clamp(s.fatigue+Math.ceil(delay/4)),strain:clamp(s.strain+c.intensity-Math.ceil(o[3]/2)),decisions:[...s.decisions,i]};
  n.status=n.resources<12||n.safety<45?'suspended':n.step===m[8].length?'complete':'active';
  n.history=[...s.history,{event:ev[0],decision:o[0],feedback:o[5],notice:c.notice,elapsed:n.elapsed,safety:n.safety,resources:n.resources,communication:n.communication,progress:n.progress,fatigue:n.fatigue,strain:n.strain}];return n;
 }
 function abort(s){if(s.status!=='active')throw Error('Missione conclusa');return {...s,status:'aborted'}}
 function score(s){return Math.round(.35*s.safety+.2*s.communication+.2*s.resources+.15*s.progress+.1*(100-s.fatigue))}
 function snapshot(s){return {version:2,id:s.id,seed:s.seed,mode:s.mode,decisions:s.decisions.slice(),aborted:s.status==='aborted'}}
 function restore(raw){
  if(!raw||raw.version!==2||!Array.isArray(raw.decisions)||raw.decisions.length>4||typeof raw.aborted!=='boolean')throw Error('Salvataggio non valido');
  let s=start(raw.id,raw.seed,raw.mode);for(const i of raw.decisions)s=advance(s,i);if(raw.aborted)s=abort(s);return s;
 }
 function report(s){return {scenario:scenario(s.id)[1],model:'educational synthetic v2',status:s.status,score:score(s),elapsed:s.elapsed,coverage:s.progress,resources:s.resources,safety:s.safety,coordination:s.communication,fatigue:s.fatigue,history:s.history.map(x=>({...x})),replay:snapshot(s)}}
 return {start,conditions,advance,abort,score,snapshot,restore,report};
}
const api={createCampaignEngine};if(typeof module==='object'&&module.exports)module.exports=api;else root.CenturionCampaign=api;
})(typeof globalThis==='object'?globalThis:this);
