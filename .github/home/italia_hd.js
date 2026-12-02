/* Standalone Italy geographic exploration. No flight/mission APIs, no data export. */
(() => {
  "use strict";
  const LIB="https://unpkg.com/maplibre-gl@6.20.0/dist/maplibre-gl.mjs";
  const CSS="https://unpkg.com/maplibre-gl@6.20.0/dist/maplibre-gl.css";
  const ROME=[12.4964,41.9028];
  const ITALY=[[6.5,35.4],[18.7,47.2]];
  const VECTOR="https://tiles.openfreemap.org/styles/liberty";
  const credits={
    imagery:'<a href="https://cloudless.eox.at/">EOxCloudless</a> by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 &amp; 2017) · CC BY 4.0',
    elevation:'Mapzen Terrain Tiles · Europe terrain data produced using Copernicus data and information funded by the European Union – EU-DEM layers; SRTM courtesy of USGS · <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Data sources</a>'
  };
  const SKY={"sky-color":"#5193cc","horizon-color":"#dcebf5","fog-color":"#d1e1ea",
    "sky-horizon-blend":.48,"horizon-fog-blend":.52,"fog-ground-blend":.12};
  // Rendering quality never changes the native resolution of the geographic data.
  const NATIVE_8K=[7680,4320];
  function can8k(device={}){
    return device.desktop===true&&!(Number.isFinite(device.memory)&&device.memory<4)&&
      device.maxWidth>=NATIVE_8K[0]&&device.maxHeight>=NATIVE_8K[1];
  }
  function qualityProfile(ultra,device={}){
    const dpr=Number.isFinite(device.dpr)?Math.max(1,device.dpr):1;
    const w=Math.max(1,Number.isFinite(device.width)?device.width:1280);
    const h=Math.max(1,Number.isFinite(device.height)?device.height:720);
    const memory=Number.isFinite(device.memory)?device.memory:4;
    const low=memory<=2;
    if(ultra==="8k"&&can8k(device)){
      return {pixelRatio:Math.min(NATIVE_8K[0]/w,NATIVE_8K[1]/h),antialias:true};
    }
    const budget=low?2000000:ultra?(memory>=6?8000000:5000000):2500000;
    const requested=ultra?Math.max(2,dpr):Math.min(1.5,dpr);
    const cap=Math.min(low?1.5:ultra?3:1.5,4096/w,4096/h,Math.sqrt(budget/(w*h)));
    return {pixelRatio:Math.max(.5,Math.min(requested,cap)),antialias:!low};
  }
  function withTerrain(style){
    return {...style,sources:{...style.sources,italia_dem:{
      type:"raster-dem",encoding:"terrarium",
      tiles:["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
      tileSize:256,maxzoom:12,attribution:credits.elevation
    }},terrain:{source:"italia_dem",exaggeration:1},sky:{...SKY}};
  }
  function satelliteStyle(){
    const style=withTerrain({version:8,sources:{satellite:{
      type:"raster",tiles:["https://e.tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg"],
      tileSize:256,maxzoom:13,attribution:credits.imagery
    }},layers:[{id:"background",type:"background",paint:{"background-color":"#294451"}},
      {id:"imagery",type:"raster",source:"satellite",paint:{"raster-fade-duration":300,"raster-resampling":"linear","raster-contrast":.07,"raster-saturation":.04}}]});
    // Separate DEM source for hillshade prevents terrain/hillshade cache contention.
    style.sources.italia_shade={...style.sources.italia_dem,tiles:[...style.sources.italia_dem.tiles]};
    style.layers.push({id:"italia-relief",type:"hillshade",source:"italia_shade",paint:{
      "hillshade-illumination-anchor":"map","hillshade-illumination-direction":315,
      "hillshade-exaggeration":.23,"hillshade-shadow-color":"#344250",
      "hillshade-highlight-color":"#f5efdd","hillshade-accent-color":"#4d5150"}});
    return style;
  }
  function config(container,device={},ultra=true){
    const quality=qualityProfile(ultra,device);
    return {container,style:satelliteStyle(),center:[...ROME],zoom:10,pitch:55,bearing:0,
      maxPitch:70,minZoom:4,maxZoom:17,maxBounds:[[4,34],[21,49]],
      pixelRatio:quality.pixelRatio,
      maxCanvasSize:can8k(device)?[...NATIVE_8K]:[Math.min(4096,device.maxWidth||4096),Math.min(4096,device.maxHeight||4096)],
      canvasContextAttributes:{antialias:quality.antialias,powerPreference:"high-performance"},
      renderWorldCopies:false,hash:false};
  }
  function selectStyle(map,kind){
    if(kind==="satellite")map.setStyle(satelliteStyle());
    else if(kind==="cartography")map.setStyle(VECTOR,{transformStyle:(_,style)=>withTerrain(style)});
    else throw new Error("Unknown Italy HD layer");
  }
  // A deliberately non-physical scenic camera: screen pixels and view rotation only.
  function cameraStep(map,controls,dt){
    const t=Math.max(0,Math.min(.05,Number.isFinite(dt)?dt:0));
    if(!t)return;
    const turn=(controls.right?1:0)-(controls.left?1:0);
    if(turn)map.jumpTo({bearing:map.getBearing()+turn*45*t});
    if(controls.moving)map.panBy([0,-140*t],{duration:0});
  }
  // Fictional arcade pilot state: normalized visual controls, not aircraft performance or navigation data.
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  function newPilot(){return {power:.55,speed:0,height:.45,bank:0};}
  function pilotStep(state,input,dt){
    const t=clamp(Number.isFinite(dt)?dt:0,0,.05);
    const axis=k=>clamp(Number.isFinite(input[k])?input[k]:0,-1,1);
    const power=clamp(state.power+axis("throttle")*.5*t,0,1);
    const speed=state.speed+(input.moving?power-state.speed:-state.speed)*Math.min(1,2.4*t);
    const height=clamp(state.height+(input.moving?axis("climb")*speed*.30*t:0),0,1);
    const bank=state.bank+(axis("turn")-state.bank)*Math.min(1,4*t);
    return {power,speed,height,bank};
  }
  function pilotCamera(state,view,threeD){
    return {zoom:13-6*state.height+(view==="cockpit"?.45:0),
      pitch:threeD?(view==="cockpit"?68:56):0,
      roll:threeD?-state.bank*12:0};
  }
  function pilotInput(controls,drag={}){
    const axis=n=>Number.isFinite(n)?clamp(n,-1,1):0;
    return {moving:controls.moving,
      turn:clamp((controls.right?1:0)-(controls.left?1:0)+axis(drag.turn),-1,1),
      climb:clamp((controls.up?1:0)-(controls.down?1:0)+axis(drag.climb),-1,1),
      throttle:(controls.more?1:0)-(controls.less?1:0)};
  }
  // Count actual map render events, not requestAnimationFrame callbacks.
  function sampleRender(sample,now){
    if(sample.start===null||now-sample.last>1500||now<sample.last){
      sample.start=now;sample.last=now;sample.count=0;sample.fps=null;return null;
    }
    sample.last=now;sample.count++;
    const elapsed=now-sample.start;
    if(elapsed>=1000){sample.fps=Math.round(sample.count*1000/elapsed);sample.start=now;sample.count=0;}
    return sample.fps;
  }
  // Static bounds audit only: no route, tile requests, positions retained or flight interface.
  function inspectionBatches(bounds=ITALY,allowed=config("map").maxBounds){
    const [[west,south],[east,north]]=bounds;
    return Array.from({length:12},(_,i)=>{
      let passed=0;
      for(let j=0;j<36;j++){
        const lon=west+(east-west)*j/35,lat=south+(north-south)*i/11;
        if(Number.isFinite(lon)&&Number.isFinite(lat)&&lon>=allowed[0][0]&&lon<=allowed[1][0]&&lat>=allowed[0][1]&&lat<=allowed[1][1])passed++;
      }
      return {id:i+1,passed,total:36};
    });
  }
  const api={inspectionBatches,config,satelliteStyle,withTerrain,selectStyle,cameraStep,qualityProfile,can8k,sampleRender,newPilot,pilotStep,pilotCamera,pilotInput,ROME,ITALY};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(typeof window==="undefined")return;
  async function openHome({flight=false,onInspection}={}){
    const observer=!flight&&typeof onInspection==="function"?onInspection:null;
    const inspection={frames:0,idles:0,errors:0,contextLosses:0,fps:null,width:0,height:0};
    let lastReport=-Infinity;
    function reportInspection(phase){
      if(observer)try{observer({...inspection,phase});}catch(_){}
    }
    if(document.getElementById("centurion-italia-hd"))return;
    // Query a small context, then release it; do not allocate an 8K test buffer.
    const gpu={maxWidth:4096,maxHeight:4096};
    const desktop=window.matchMedia("(pointer:fine)").matches&&navigator.maxTouchPoints<=1;
    if(desktop){
      const gl=document.createElement("canvas").getContext("webgl2",{powerPreference:"high-performance"});
      if(gl){
        const edge=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
        const dims=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
        gpu.maxWidth=Math.min(edge,dims[0]);gpu.maxHeight=Math.min(edge,dims[1]);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    }
    if(!document.getElementById("centurion-maplibre-css")){
      const link=document.createElement("link");
      link.id="centurion-maplibre-css";link.rel="stylesheet";link.href=CSS;document.head.appendChild(link);
    }
    const dialog=document.createElement("dialog");dialog.id="centurion-italia-hd";
    dialog.setAttribute("aria-label",flight?"Italia HD, pilotaggio civile arcade":"Italia HD, esplorazione geografica");
    dialog.innerHTML='<header><strong>ITALIA HD · '+(flight?'VOLO LIBERO RICREATIVO':'ESPLORAZIONE 3D')+'</strong><button type="button" data-action="close">Chiudi Italia HD</button></header>'+
      '<div class="italia-tools"><button type="button" data-action="rome" disabled>Roma</button><button type="button" data-action="italy" disabled>Tutta Italia</button>'+
      '<button type="button" data-action="satellite" aria-pressed="true" disabled>Satellite</button><button type="button" data-action="cartography" aria-pressed="false" disabled>Cartografia</button><button type="button" data-action="pitch" aria-pressed="true" disabled>3D</button><button type="button" data-action="quality" aria-pressed="true" disabled>ULTRA</button><button type="button" data-action="native8k" aria-pressed="false" disabled>8K PC</button><span class="italia-render-stats" aria-label="Risoluzione e fotogrammi di rendering">FPS: —</span></div>'+
      '<div class="italia-stage"><div class="italia-map" aria-label="Mappa geografica"></div>'+(flight?
      '<div class="italia-pilot" data-view="chase" hidden><div class="italia-weather" hidden></div><div class="italia-hangar-model" hidden></div><svg class="italia-plane" viewBox="0 0 300 125" aria-hidden="true"><defs><linearGradient id="italia-metal" x2="0" y2="1"><stop stop-color="#f8fcff"/><stop offset="1" stop-color="#778da1"/></linearGradient></defs><path d="M142 32L18 76 9 86 136 77 132 102 105 112 106 117 150 110 194 117 195 112 168 102 164 77 291 86 282 76 158 32 156 14 150 5 144 14Z" fill="url(#italia-metal)" stroke="#334655" stroke-width="2"/><path d="M145 33L155 33 157 51 143 51Z" fill="#284c62"/><path d="M150 76V110" stroke="#285b8c" stroke-width="5"/><path d="M40 77L78 69M222 69L260 77" stroke="#285b8c" stroke-width="5"/></svg><div class="italia-cockpit" aria-hidden="true"><i></i><i></i><div class="italia-dashboard"></div></div><div class="italia-instruments" aria-label="Indicatori arcade"><span>SPINTA <b data-gauge="power">55%</b></span><span>VELOCITÀ <b data-gauge="speed">0%</b></span><span>QUOTA <b data-gauge="height">45%</b></span><span>ASSETTO <b data-gauge="bank">0%</b></span></div></div><div class="italia-steering" hidden aria-hidden="true"></div>':'')+'</div>'+
      (flight?'<div class="italia-flight" aria-label="Controlli del pilotaggio arcade"><label>Velivolo <select data-action="aircraft" disabled><option>Caricamento hangar…</option></select></label><label>Spinta <input data-action="power" type="range" min="0" max="100" step="1" value="55" disabled aria-label="Spinta simulata"></label><button data-action="moving" type="button" disabled aria-pressed="false">Avvia volo</button><button data-action="view" type="button" disabled aria-pressed="false">Abitacolo</button><button data-action="weather" type="button" disabled aria-pressed="false">Foschia</button><button data-action="reset" type="button" disabled>Riparti</button></div><p class="italia-flight-help">Trascina sulla visuale per virare e salire/scendere, oppure usa le frecce. Spinta con cursore o +/−. Nessun pad o armamento.</p><p class="italia-model-credit" role="status">Catalogo hangar in caricamento…</p>':'')+'<p class="italia-status" role="status">Caricamento mappa online…</p>'+
      '<details><summary>Fonti e limiti della rappresentazione</summary><p>Pilotaggio arcade senza sistemi di armamento, con modelli visivi hangar e abitacolo schematico. I modelli mantengono le licenze originali; eventuali armamenti incorporati nella geometria non separabile possono restare visibili. Indicatori relativi, non un modello aerodinamico, avionica, decollo o atterraggio fisico. Immagini satellitari storiche, terreno DEM, dettaglio effettivo secondo la risoluzione delle fonti. ULTRA e 8K PC aumentano la risoluzione del rendering e non aggiungono informazioni alle fotografie originali. 8K PC usa un buffer fino a 7680 × 4320: la dimensione effettiva dipende da proporzioni del riquadro, WebGL e GPU. Nessun limite FPS imposto dal modulo. Connessione necessaria; nessuna fotogrammetria degli edifici. '+credits.imagery+' · '+credits.elevation+' · <a href="https://openfreemap.org/">OpenFreeMap</a> / <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>.</p></details>';
    const get=a=>dialog.querySelector('[data-action="'+a+'"]');
    const status=dialog.querySelector(".italia-status");
    const focus=document.activeElement;
    let map=null,closed=false,kind="satellite",threeD=true,failed=false,ultra=true,native8k=false;
    const viewport=dialog.querySelector(".italia-map");
    const device=()=>({dpr:window.devicePixelRatio,memory:navigator.deviceMemory,desktop,...gpu,
      width:viewport.clientWidth,height:viewport.clientHeight});
    const stats=dialog.querySelector(".italia-render-stats");
    const renderSample={start:null,last:null,count:0,fps:null};
    const mode=()=>native8k?"8k":ultra;
    function updateStats(fps=renderSample.fps){
      if(!map)return;
      const canvas=map.getCanvas(),w=canvas.width,h=canvas.height;
      const text=w+" × "+h+" px · FPS: "+(fps===null?"—":fps);
      if(stats.textContent!==text)stats.textContent=text;
    }
    function applyQuality(){
      if(!map)return;
      if(native8k&&!can8k(device()))native8k=false;
      map.setPixelRatio(qualityProfile(mode(),device()).pixelRatio);
      get("quality").textContent=ultra?"ULTRA":"BILANCIATA";
      get("quality").setAttribute("aria-pressed",String(ultra&&!native8k));
      const b=get("native8k");
      b.disabled=!can8k(device());b.setAttribute("aria-pressed",String(native8k));
      b.title=b.disabled?"8K non disponibile per questo dispositivo":"Rendering fino a 7680 × 4320, nessun limite FPS software";
      updateStats();
    }
    const controls={moving:false,left:false,right:false,up:false,down:false,more:false,less:false};
    const keys={ArrowLeft:"left",ArrowRight:"right",ArrowUp:"up",ArrowDown:"down","+":"more","=":"more","-":"less"};
    const overlay=dialog.querySelector(".italia-pilot"),steering=dialog.querySelector(".italia-steering");
    const drag={turn:0,climb:0};
    let pointer=null,display=null,pilot=newPilot(),view="chase",frame=0,previous=null;
    const clearInput=()=>{for(const k of Object.values(keys))controls[k]=false;pointer=null;drag.turn=drag.climb=0;};
    function gauges(){
      if(!overlay)return;
      for(const [k,v] of Object.entries(pilot)){
        const el=overlay.querySelector('[data-gauge="'+k+'"]');
        const text=Math.round(v*100)+"%";if(el.textContent!==text)el.textContent=text;
      }
      overlay.style.setProperty("--italia-bank",pilot.bank*18+"deg");
      const power=get("power"),value=String(Math.round(pilot.power*100));
      if(power.value!==value)power.value=value;
      if(view==="chase"&&!overlay.hidden)display?.render(pilot.bank);
    }
    function moving(value){
      controls.moving=!!value;
      if(!value)clearInput();
      if(flight){const b=get("moving");b.textContent=value?"Pausa volo":"Avvia volo";b.setAttribute("aria-pressed",String(!!value));steering.hidden=!value;}
      if(value&&map){pilot.height=clamp((13-map.getZoom()+(view==="cockpit"?.45:0))/6,0,1);overlay.hidden=false;}
    }
    function pause(){clearInput();moving(false);pilot.speed=0;pilot.bank=0;previous=null;gauges();}
    function resetPilot(){pause();pilot=newPilot();overlay.hidden=false;map.jumpTo({center:[...ROME],bearing:0,...pilotCamera(pilot,view,threeD)});gauges();}
    function tick(now){
      if(closed||!map)return;
      if(previous!==null&&!document.hidden){
        const input=pilotInput(controls,drag);
        const dt=clamp((now-previous)/1000,0,.05);
        pilot=pilotStep(pilot,input,dt);
        if(controls.moving){
          map.jumpTo({bearing:map.getBearing()+pilot.bank*35*dt,...pilotCamera(pilot,view,threeD)});
          if(pilot.speed>.001)map.panBy([0,-pilot.speed*230*dt],{duration:0});
        }
        gauges();
      }
      previous=now;
      frame=requestAnimationFrame(tick);
    }
    function onVisibility(){if(document.hidden)pause();}
    function onBlur(){pause();}
    const message=msg=>{status.textContent=msg;};
    get("close").addEventListener("click",()=>dialog.close());
    dialog.addEventListener("close",()=>{
      closed=true;cancelAnimationFrame(frame);document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("blur",onBlur);window.removeEventListener("resize",applyQuality);
      display?.close();if(map){map.remove();map=null;}dialog.remove();focus?.focus?.();reportInspection("closed");
    },{once:true});
    document.body.appendChild(dialog);dialog.showModal();reportInspection("loading");
    try{
      const ml=await import(LIB);
      if(closed)return;
      native8k=can8k(device())&&screen.width*window.devicePixelRatio>=7680&&screen.height*window.devicePixelRatio>=4320;
      map=new ml.Map(config(viewport,device(),mode()));
      window.addEventListener("resize",applyQuality);
      get("quality").addEventListener("click",()=>{if(native8k){native8k=false;ultra=true;}else ultra=!ultra;applyQuality();});
      get("native8k").addEventListener("click",()=>{if(can8k(device())){native8k=!native8k;applyQuality();}});
      map.on("render",()=>{
        const now=performance.now(),fps=sampleRender(renderSample,now);
        updateStats(fps);
        if(observer){
          inspection.frames++;
          inspection.fps=fps;
          const canvas=map.getCanvas();inspection.width=canvas.width;inspection.height=canvas.height;
          if(now-lastReport>=1000){lastReport=now;reportInspection("rendering");}
        }
      });
      map.on("webglcontextlost",()=>{native8k=false;ultra=false;get("native8k").setAttribute("aria-pressed","false");if(observer){inspection.contextLosses++;reportInspection("context-lost");}});
      map.on("webglcontextrestored",()=>applyQuality());
      applyQuality();
      map.addControl(new ml.NavigationControl({visualizePitch:true}),"top-right");
      map.addControl(new ml.ScaleControl({unit:"metric"}),"bottom-left");
      map.on("error",()=>{failed=true;message("Alcuni dati non sono disponibili. Controlla la rete o cambia cartografia.");if(observer){inspection.errors++;reportInspection("error");}});
      map.on("idle",()=>{if(!failed)message((kind==="satellite"?"Satellite storico · rilievo DEM":"Cartografia civile · rilievo DEM")+" · "+(native8k?"8K PC":ultra?"Ultra":"Bilanciata"));if(observer){inspection.idles++;reportInspection("idle");}});
      function switchLayer(next){
        if(kind===next)return;
        kind=next;failed=false;message("Caricamento cartografia…");
        selectStyle(map,kind);
        get("satellite").setAttribute("aria-pressed",String(kind==="satellite"));
        get("cartography").setAttribute("aria-pressed",String(kind==="cartography"));
      }
      get("rome").addEventListener("click",()=>{if(flight)resetPilot();else map.jumpTo({center:[...ROME],zoom:10,pitch:threeD?55:0,bearing:0,roll:0});});
      get("italy").addEventListener("click",()=>{pause();if(overlay)overlay.hidden=true;map.fitBounds(ITALY,{padding:24,duration:0,pitch:0,bearing:0,roll:0});});
      get("satellite").addEventListener("click",()=>switchLayer("satellite"));
      get("cartography").addEventListener("click",()=>switchLayer("cartography"));
      get("pitch").addEventListener("click",()=>{threeD=!threeD;get("pitch").setAttribute("aria-pressed",String(threeD));map.easeTo({pitch:threeD?(flight&&view==="cockpit"?68:55):0,roll:0,duration:200});});
      map.on("pitchend",()=>{threeD=map.getPitch()>0;get("pitch").setAttribute("aria-pressed",String(threeD));});
      for(const name of ["rome","italy","satellite","cartography","pitch","quality"])get(name).disabled=false;
      if(flight){
        resetPilot();
        get("moving").addEventListener("click",()=>moving(!controls.moving));
        get("reset").addEventListener("click",resetPilot);
        get("view").addEventListener("click",()=>{
          view=view==="chase"?"cockpit":"chase";overlay.hidden=false;overlay.dataset.view=view;
          get("view").textContent=view==="cockpit"?"Esterna":"Abitacolo";
          get("view").setAttribute("aria-pressed",String(view==="cockpit"));
          map.jumpTo(pilotCamera(pilot,view,threeD));
        });
        get("weather").addEventListener("click",()=>{
          const fog=overlay.querySelector(".italia-weather");fog.hidden=!fog.hidden;
          get("weather").setAttribute("aria-pressed",String(!fog.hidden));
        });
        const select=get("aircraft"),credit=dialog.querySelector(".italia-model-credit"),fleet=window.CENTURION_ITALIA_FLEET;
        if(fleet){
          display=fleet.display(overlay.querySelector(".italia-hangar-model"),credit,overlay.querySelector(".italia-plane"));
          fleet.catalog().then(entries=>{
            if(closed)return;
            select.replaceChildren();
            for(const entry of entries){
              const option=document.createElement("option");option.value=entry.id;option.textContent=entry.name+(entry.unavailable?" · richiede GLB":"");option.disabled=!!entry.unavailable;select.appendChild(option);
            }
            function change(){const entry=entries.find(x=>x.id===select.value&&!x.unavailable);if(entry)display.select(entry);}
            select.value=(entries.find(x=>x.id==="a380"&&!x.unavailable)||entries.find(x=>!x.unavailable))?.id||"";
            select.disabled=false;select.addEventListener("change",change);change();
          }).catch(()=>{credit.textContent="Catalogo non disponibile · visuale generica";});
        }else credit.textContent="Catalogo non disponibile · visuale generica";
        get("power").addEventListener("input",e=>{pilot.power=clamp(Number(e.target.value)/100,0,1);gauges();});
        steering.addEventListener("pointerdown",e=>{
          if(!controls.moving||pointer)return;
          pointer={id:e.pointerId,x:e.clientX,y:e.clientY};steering.setPointerCapture?.(e.pointerId);e.preventDefault();
        });
        steering.addEventListener("pointermove",e=>{
          if(!pointer||pointer.id!==e.pointerId)return;
          const range=Math.max(50,Math.min(140,steering.clientWidth*.25));
          drag.turn=clamp((e.clientX-pointer.x)/range,-1,1);
          drag.climb=clamp((pointer.y-e.clientY)/range,-1,1);
        });
        for(const event of ["pointerup","pointercancel","lostpointercapture"])steering.addEventListener(event,e=>{
          if(pointer?.id===e.pointerId){pointer=null;drag.turn=drag.climb=0;}
        });
        dialog.addEventListener("keydown",e=>{
          if(e.target?.closest?.("input,textarea,select")||e.altKey||e.ctrlKey||e.metaKey)return;
          if(keys[e.key]){e.preventDefault();e.stopPropagation();controls[keys[e.key]]=true;}
          else if(e.key===" "&&!e.target?.closest?.("button")){e.preventDefault();e.stopPropagation();if(!e.repeat)moving(!controls.moving);}
        });
        dialog.addEventListener("keyup",e=>{if(keys[e.key]){e.stopPropagation();controls[keys[e.key]]=false;}});
        document.addEventListener("visibilitychange",onVisibility);
        window.addEventListener("blur",onBlur);
        for(const name of ["power","moving","view","weather","reset"])get(name).disabled=false;
        get("moving").focus();
        frame=requestAnimationFrame(tick);
      }
    }catch(error){
      window.removeEventListener("resize",applyQuality);
      if(map){map.remove();map=null;}
      if(!closed)message("Mappa non disponibile: connessione o WebGL non supportati.");
      if(observer){inspection.errors++;reportInspection("unavailable");}
      console.warn("ITALIA HD",error);
    }
  }
  window.CENTURION_ITALIA_HD={openHome,inspectionBatches,openInspection:onInspection=>openHome({flight:false,onInspection}),openFlight:()=>{
    if(window.CENTURION_ITALIA_NATIVE?.open) return window.CENTURION_ITALIA_NATIVE.open();
    window.alert("Italia HD: il modulo Volo libero non è disponibile in questa build.");
  },openArcade:()=>{
    if(window.CENTURION_ITALIA_NATIVE?.openArcade) return window.CENTURION_ITALIA_NATIVE.openArcade();
    window.alert("Italia Arcade non è disponibile in questa build.");
  }};
})();
