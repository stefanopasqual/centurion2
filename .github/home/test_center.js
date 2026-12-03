/* CENTURION 2 — research audit dashboard, no production FDM integration. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports){module.exports=api;return;}
  const run=()=>api.install(root.document,root);
  if(root.document.readyState==='loading')root.document.addEventListener('DOMContentLoaded',run,{once:true});
  else run();
})(typeof window==='undefined'?null:window,function(){
  'use strict';
  const isAllowed=access=>!access||access.livello===1;
  const release = null;
  const htmlText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const metrics=Object.freeze([
    ['Integrita GLB','23/23','PASS statico'],
    ['Immagini incorporate','143','Controllate'],
    ['Regressioni hangar','6/6','CI precedente'],
    ['Red Team generico','21/21','PASS laboratorio'],
    ['Regressione matematica','12/12','PASS laboratorio'],
    ['Verifiche numeriche civili','115/115','PASS laboratorio'],
    ['Polare civile ASK 21','24/26','HOLD'],
    ['Browser e dispositivo reale','NOT RUN','Da verificare']
  ]);
  const assets=[
    ['F-22, F-16, Su-35, F-14, EA-18G, A-10','GLB integro; verifica visiva aperta'],
    ['Typhoon, F-15E, Su-57','GLB integro; avvisi conversione texture'],
    ['C-130J, MC-130J, UH-60 (3 varianti), MH-6, AH-6','GLB integro; animazioni da verificare visivamente'],
    ['MQ-9, Hermes 900, Orion-E, Geran-2','GLB integro; verifica visiva aperta'],
    ['J-20','Solo anteprima esterna'],['A380','GLB originale non presente nella build'],
    ['F-104','Assente dalla revisione verificata']
  ];
  const validSample=s=>!!s&&Number.isFinite(s.t)&&s.t>=0&&Array.isArray(s.position)&&s.position.length===3&&Array.from(s.position).every(Number.isFinite);
  function selfCheck(){
    // Purely synthetic data checks, not a flight test or the VTP suite.
    const results=[
      validSample({t:0,position:[0,0,0]}),
      !validSample({t:1,position:[0,Infinity,0]}),
      !validSample({t:NaN,position:[0,0,0]}),
      !validSample({t:0,position:[0,0]}),
      !validSample({t:0,position:Array(3)})
    ];
    return {pass:results.filter(Boolean).length,total:results.length};
  }
  const markup=(current=release)=>[
    '<div class="tc-head"><div><p class="tc-kicker">VIRTUAL TEST PILOT / RED TEAM</p><h2 id="tc-title">CENTURION TEST CENTER</h2></div><button type="button" id="tc-close" aria-label="Chiudi Test Center">Chiudi</button></div>',
    '<p class="tc-status"><strong>HOLD</strong> — validazione aeronautica non conclusa. Nessuna qualificazione addestrativa.</p>',
    '<section aria-labelledby="tc-release"><h3 id="tc-release">Report della build corrente</h3><p class="tc-status">'+(current?'Revisione <code>'+htmlText(current.revision||'locale')+'</code> — '+htmlText(current.summary):'Report non generato in questa copia. Consultare GitHub Actions.')+'</p><div class="tc-links"><a href="ai-academy/index.html">AI Academy / Scientific Reference Lab</a><a href="ai-academy/science-reference.json">Report scientifico della build</a><a href="ai-academy/matrix.json">Matrice visuale e integrità asset</a><a target="_blank" rel="noopener noreferrer" href="https://github.com/stefanopasqual/centurion2/actions/workflows/academy-endurance.yml">Collaudi giornalieri e report browser</a></div><p>I risultati del laboratorio generico, dei menu simulati e dei file 3D non dimostrano validazione dinamica o rendering integrale della flotta.</p></section>',
    '<p>Archivio storico: 29 novembre 2026. Asset e CI: revisione <code>a02f0f2f</code>. Dati storici, non misure di un volo in corso.</p>',
    '<section aria-labelledby="tc-results"><h3 id="tc-results">Evidenze di collaudo</h3><div class="tc-metrics">',
    ...metrics.map(([name,value,note])=>'<div class="tc-stat"><span>'+name+'</span><strong>'+value+'</strong><small>'+note+'</small></div>'),
    '</div></section>',
    '<section><h3>Registro hangar</h3><div class="tc-table"><table><thead><tr><th scope="col">Aeromobile</th><th scope="col">Esito asset 3D</th></tr></thead><tbody>',
    ...assets.map(([name,note])=>'<tr><td>'+name+'</td><td>'+note+'</td></tr>'),
    '</tbody></table></div><p>Integrita del file non equivale a fedelta del modello o validazione in volo. Nessun dato di prestazione militare validato.</p></section>',
    '<section><h3>Laboratorio civile ASK 21</h3><p>29 simulazioni dinamiche, 122.400 tick, 8.727 campioni; polare: 24 PASS, 1 FAIL, 1 fuori dominio. Il modello e bidimensionale, senza assetto o comandi. Sorgenti di ricerca separati dal motore live.</p></section>',
    '<section><h3>Autocontrollo del pannello</h3><p>Verifica cinque casi sintetici di integrita dei dati. Non esegue voli, non riesegue le suite storiche e non modifica il verdetto.</p><button type="button" id="tc-selfcheck">Esegui autocontrollo</button><p id="tc-self-result" role="status" aria-live="polite">Non eseguito</p></section>',
    '<section><h3>Rapporti e codice</h3><div class="tc-links"><a target="_blank" rel="noopener noreferrer" href="https://github.com/stefanopasqual/centurion2/tree/research/vtp05-civilian/civilian-vtp05">VTP-05: rapporto e sorgenti</a><a target="_blank" rel="noopener noreferrer" href="https://github.com/stefanopasqual/centurion2/tree/review/hangar-audit-20261129/research-audits">Audit hangar e archivio</a><a target="_blank" rel="noopener noreferrer" href="https://github.com/stefanopasqual/centurion2/actions/runs/46270962103">Log CI della build verificata</a></div></section>'
  ].join('');
  function install(doc,win){
    if(!isAllowed(win.CENTURION_ACCESSO))return null;
    const flight=doc.getElementById('btn-volo-splash');
    if(!flight||!flight.parentElement||doc.getElementById('centurion-test-center-home'))return null;
    const card=doc.createElement('button');
    card.type='button';card.id='centurion-test-center-home';card.className='tc-home-card';
    card.innerHTML='<span class="big"><svg class="home-emblema" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="#173a55" stroke="#91c7e9" stroke-width="2.4"/><circle cx="32" cy="32" r="24" fill="#0b1826"/><path d="M15 34h10l5-13 6 24 5-11h8" fill="none" stroke="#f2f8fd" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/></svg></span><b>TEST CENTER</b><small>Collaudi, Red Team e diagnostica</small>';
    const dialog=doc.createElement('dialog');dialog.id='centurion-test-center';dialog.setAttribute('aria-labelledby','tc-title');dialog.innerHTML=markup();
    doc.body.appendChild(dialog);
    const close=()=>{if(dialog.open)dialog.close();};
    dialog.querySelector('#tc-close').addEventListener('click',close);
    dialog.addEventListener('close',()=>card.focus());
    dialog.querySelector('#tc-selfcheck').addEventListener('click',()=>{
      const r=selfCheck();dialog.querySelector('#tc-self-result').textContent=r.pass+'/'+r.total+' '+(r.pass===r.total?'PASS':'FAIL')+' — dati sintetici, non collaudo di volo.';
    });
    card.addEventListener('click',()=>{
      if(!isAllowed(win.CENTURION_ACCESSO)||dialog.open)return;
      if(typeof dialog.showModal==='function')dialog.showModal();
      else win.alert('Test Center richiede un browser aggiornato.');
    });
    // The access module creates its Hangar card after home_hub. For encrypted/local builds
    // without a role gate, reuse the existing Hangar click handler instead of adding access.
    const place=()=>{
      if(!isAllowed(win.CENTURION_ACCESSO)){card.remove();close();return;}
      let hangar=doc.getElementById('centurion-hangar-home');
      if(!hangar&&!win.CENTURION_ACCESSO){
        hangar=doc.getElementById('tc-hangar-home');
        if(!hangar){
          const original=doc.getElementById('btn-hangar-splash');
          if(original){
            hangar=doc.createElement('button');hangar.type='button';hangar.id='tc-hangar-home';hangar.className='tc-home-card';
            hangar.innerHTML='<span class="big" aria-hidden="true">&#x2302;</span><b>HANGAR 3D</b><small>I velivoli in dettaglio</small>';
            hangar.addEventListener('click',()=>(doc.getElementById('ef2000-launcher')||original).click());
            (doc.getElementById('btn-historical-operations')||flight).insertAdjacentElement('afterend',hangar);
          }
        }
      }
      const historical=doc.getElementById('btn-historical-operations');
      const anchor=hangar&&hangar.parentElement===flight.parentElement?hangar:historical&&historical.parentElement===flight.parentElement?historical:flight;
      if(anchor.nextElementSibling!==card)anchor.insertAdjacentElement('afterend',card);
    };
    place();
    if(typeof win.MutationObserver==='function')new win.MutationObserver(place).observe(flight.parentElement,{childList:true});
    return {card,dialog,place};
  }
  return {isAllowed,selfCheck,install,markup};
});
