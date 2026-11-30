'use strict';
const engine=CenturionCampaign.createCampaignEngine(cases);
const key='centurion-historical-v2',panel=document.getElementById('panel'),catalog=document.getElementById('catalog'),check=document.getElementById('check');
let saved={};try{const v=JSON.parse(localStorage.getItem(key)||'{}');if(v&&typeof v==='object'&&!Array.isArray(v))saved=v}catch{}
let active=cases[0],state=load(active[0]);
function load(id){try{const s=engine.restore(saved[id]);if(s.id===id)return s}catch{}return engine.start(id)}
function persist(){saved[state.id]=engine.snapshot(state);try{localStorage.setItem(key,JSON.stringify(saved))}catch{check.textContent='Salvataggio locale non disponibile.'}}
function el(tag,txt,parent,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;parent.append(n);return n}
function btn(txt,parent,fn){const b=el('button',txt,parent);b.type='button';b.addEventListener('click',fn);return b}
function meter(parent,label,value){const d=el('div',label+' '+value+'/100',parent,'metric'),m=el('meter',undefined,d);m.min=0;m.max=100;m.value=value;m.setAttribute('aria-label',label)}
function exportReport(){const url=URL.createObjectURL(new Blob([JSON.stringify(engine.report(state),null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=state.id+'-debrief.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function render(){
 panel.replaceChildren();catalog.querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',String(b.dataset.id===active[0])));
 const c=engine.conditions(state),done=state.status!=='active';
 el('div',active[0]+' / '+active[2]+' / '+active[3],panel,'eyebrow');el('h2',active[1],panel);
 const archive=el('details',undefined,panel);el('summary','Archivio storico — contesto documentario',archive);el('p',active[4],archive);
 el('h3','Scenario originale — '+active[6],panel);el('p',active[5],panel);el('p',active[7],panel);
 const scene=el('a','Apri ambientazione 3D interattiva',panel,'return-link');scene.href='scene3d.html?mission='+encodeURIComponent(active[0]);
 const gameLink=el('a','GIOCA — sfida 3D arcade',panel,'return-link');gameLink.href='pbr.html?play=1&mission='+encodeURIComponent(active[0]);
 const hd=el('a','Anteprima GLB/PBR',panel,'return-link');hd.href='pbr.html?mission='+encodeURIComponent(active[0]);
 const situ=el('div',undefined,panel,'situation');el('div','SALA OPERATIVA / '+c.role,situ,'eyebrow');
 el('p',c.environment+' · '+state.elapsed+' unità temporali simulate · modalità '+state.mode,situ);
 el('p','Aggiornamento: '+c.notice+' · pressione '+c.intensity+'/10 · domanda sintetica '+c.demand+'/100',situ,'warning');
 const track=el('div',undefined,situ,'track');for(let i=0;i<active[8].length;i++){const d=el('span',(i+1)+' · '+active[8][i][0],track,i<state.step?'passed':i===state.step&&!done?'current':'pending');d.setAttribute('aria-label',(i<state.step?'Concluso: ':i===state.step&&!done?'Corrente: ':'In attesa: ')+active[8][i][0])}
 const stats=el('div',undefined,panel,'meters');for(const [label,k] of [['Sicurezza','safety'],['Risorse','resources'],['Coordinamento','communication'],['Avanzamento','progress'],['Affaticamento','fatigue'],['Pressione organizzativa','strain']])meter(stats,label,state[k]);
 el('hr',undefined,panel);
 if(done){
 const labels={complete:'Ciclo decisionale concluso',aborted:'Sospensione volontaria',suspended:'Sospensione per soglie didattiche'};
 el('h3',labels[state.status]+' — debriefing',panel);el('p','Indice didattico: '+engine.score(state)+'/100 · copertura '+state.progress+'/100 · risorse residue '+state.resources+'/100',panel,'status');
 el('p','La conclusione del ciclo non certifica il raggiungimento dell’obiettivo. Le soglie e i punteggi sono sintetici, non limiti operativi reali.',panel);
 el('p','Rivedi i compromessi tra tutela delle persone, capacità residua, stanchezza e qualità delle informazioni.',panel);
 }else{
 const ev=active[8][state.step];el('small','Evento '+(state.step+1)+'/'+active[8].length,panel);el('h3',ev[0],panel);el('p',ev[1],panel);
 const opts=el('div',undefined,panel,'options');ev[2].forEach((o,i)=>btn(o[0],opts,()=>{state=engine.advance(state,i);persist();render()}));
 }
 const controls=el('div',undefined,panel,'controls');
 if(!done)btn('Sospendi e apri debriefing',controls,()=>{state=engine.abort(state);persist();render()});
 btn('Esporta rapporto JSON',controls,exportReport);
 const settings=el('details',undefined,panel);el('summary','Nuova sessione / modalità e seed riproducibile',settings);
 const label=el('label','Seed (1–2147483647) ',settings);const input=el('input',undefined,label);input.type='number';input.min=1;input.max=2147483647;input.step=1;input.value=state.seed;
 const ml=el('label','Modalità ',settings);const mode=el('select',undefined,ml);for(const v of ['standard','crisi']){const o=el('option',v,mode);o.value=v}mode.value=state.mode;
 const error=el('p','',settings,'warning');btn('Avvia nuova sessione',settings,()=>{try{const next=engine.start(active[0],Number(input.value),mode.value);if(state.step>0||state.status!=='active'){if(!confirm('Sostituire il salvataggio di questa missione?'))return}state=next;persist();render()}catch(e){error.textContent=e.message}});
 if(state.history.length){el('h3','Registro decisionale',panel);const log=el('ol',undefined,panel,'log');for(const h of state.history){const li=el('li',undefined,log);el('strong',h.event+' · T+'+h.elapsed,li);el('p',h.decision+' — '+h.feedback,li);el('small',h.notice+' | sicurezza '+h.safety+' | risorse '+h.resources+' | avanzamento '+h.progress+' | affaticamento '+h.fatigue,li)}}
 el('small','Laboratorio decisionale non-combat. Nessuna fisica di volo, addestramento operativo o ricostruzione tattica; condizioni, tempi e indici sono fittizi.',panel);
}
for(const m of cases){const b=btn(m[0]+' · '+m[1],catalog,()=>{active=m;state=load(m[0]);render()});b.dataset.id=m[0]}
check.textContent='Motore v2 · sessioni riproducibili · salvataggio locale separato dalla v1';
render();
