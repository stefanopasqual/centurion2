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
  const api={config,satelliteStyle,withTerrain,selectStyle,cameraStep,qualityProfile,can8k,sampleRender,ROME,ITALY};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(typeof window==="undefined")return;
  async function openHome({flight=false}={}){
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
    dialog.setAttribute("aria-label",flight?"Italia HD, sorvolo ricreativo":"Italia HD, esplorazione geografica");
    dialog.innerHTML='<header><strong>ITALIA HD · '+(flight?'VOLO LIBERO RICREATIVO':'ESPLORAZIONE 3D')+'</strong><button type="button" data-action="close">Chiudi Italia HD</button></header>'+
      '<div class="italia-tools"><button type="button" data-action="rome" disabled>Roma</button><button type="button" data-action="italy" disabled>Tutta Italia</button>'+
      '<button type="button" data-action="satellite" aria-pressed="true" disabled>Satellite</button><button type="button" data-action="cartography" aria-pressed="false" disabled>Cartografia</button><button type="button" data-action="pitch" aria-pressed="true" disabled>3D</button><button type="button" data-action="quality" aria-pressed="true" disabled>ULTRA</button><button type="button" data-action="native8k" aria-pressed="false" disabled>8K PC</button><span class="italia-render-stats" aria-label="Risoluzione e fotogrammi di rendering">FPS: —</span></div>'+
      '<div class="italia-map" aria-label="Mappa geografica"></div>'+(flight?'<div class="italia-flight" aria-label="Controlli del sorvolo"><button data-action="left" type="button" disabled aria-label="Ruota a sinistra">◀</button><button data-action="moving" type="button" disabled aria-pressed="false">Avvia sorvolo</button><button data-action="right" type="button" disabled aria-label="Ruota a destra">▶</button><button data-action="near" type="button" disabled aria-label="Avvicina la visuale">+</button><button data-action="far" type="button" disabled aria-label="Allontana la visuale">−</button></div><p class="italia-flight-help">Frecce sinistra/destra o pulsanti premuti · Spazio avvia/pausa · +/− zoom. Visuale panoramica, non simulazione fisica.</p>':'')+'<p class="italia-status" role="status">Caricamento mappa online…</p>'+
      '<details><summary>Fonti e limiti della rappresentazione</summary><p>Esplorazione geografica civile con sorvolo panoramico; nessun modello di volo o avionica. Immagini satellitari storiche, terreno DEM, dettaglio effettivo secondo la risoluzione delle fonti. ULTRA e 8K PC aumentano la risoluzione del rendering e non aggiungono informazioni alle fotografie originali. 8K PC usa un buffer fino a 7680 × 4320: la dimensione effettiva dipende da proporzioni del riquadro, WebGL e GPU. Nessun limite FPS imposto dal modulo. Connessione necessaria; nessuna fotogrammetria degli edifici. '+credits.imagery+' · '+credits.elevation+' · <a href="https://openfreemap.org/">OpenFreeMap</a> / <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>.</p></details>';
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
    const controls={moving:false,left:false,right:false};
    let frame=0,previous=null;
    const clearTurn=()=>{controls.left=false;controls.right=false;};
    function moving(value){
      controls.moving=!!value;
      if(flight){const b=get("moving");b.textContent=value?"Pausa sorvolo":"Avvia sorvolo";b.setAttribute("aria-pressed",String(!!value));}
    }
    function pause(){clearTurn();moving(false);previous=null;}
    function tick(now){
      if(closed||!map)return;
      if(previous!==null&&!document.hidden)cameraStep(map,controls,(now-previous)/1000);
      previous=now;
      frame=requestAnimationFrame(tick);
    }
    function onVisibility(){if(document.hidden)pause();}
    function onBlur(){pause();}
    const message=msg=>{status.textContent=msg;};
    get("close").addEventListener("click",()=>dialog.close());
    dialog.addEventListener("close",()=>{
      closed=true;cancelAnimationFrame(frame);document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("blur",onBlur);window.removeEventListener("resize",applyQuality);
      if(map){map.remove();map=null;}dialog.remove();focus?.focus?.();
    },{once:true});
    document.body.appendChild(dialog);dialog.showModal();
    try{
      const ml=await import(LIB);
      if(closed)return;
      native8k=can8k(device())&&screen.width*window.devicePixelRatio>=7680&&screen.height*window.devicePixelRatio>=4320;
      map=new ml.Map(config(viewport,device(),mode()));
      window.addEventListener("resize",applyQuality);
      get("quality").addEventListener("click",()=>{if(native8k){native8k=false;ultra=true;}else ultra=!ultra;applyQuality();});
      get("native8k").addEventListener("click",()=>{if(can8k(device())){native8k=!native8k;applyQuality();}});
      map.on("render",()=>{updateStats(sampleRender(renderSample,performance.now()));});
      map.on("webglcontextlost",()=>{native8k=false;ultra=false;get("native8k").setAttribute("aria-pressed","false");});
      map.on("webglcontextrestored",()=>applyQuality());
      applyQuality();
      map.addControl(new ml.NavigationControl({visualizePitch:true}),"top-right");
      map.addControl(new ml.ScaleControl({unit:"metric"}),"bottom-left");
      map.on("error",()=>{failed=true;message("Alcuni dati non sono disponibili. Controlla la rete o cambia cartografia.");});
      map.on("idle",()=>{if(!failed)message((kind==="satellite"?"Satellite storico · rilievo DEM":"Cartografia civile · rilievo DEM")+" · "+(native8k?"8K PC":ultra?"Ultra":"Bilanciata"));});
      function switchLayer(next){
        if(kind===next)return;
        kind=next;failed=false;message("Caricamento cartografia…");
        selectStyle(map,kind);
        get("satellite").setAttribute("aria-pressed",String(kind==="satellite"));
        get("cartography").setAttribute("aria-pressed",String(kind==="cartography"));
      }
      get("rome").addEventListener("click",()=>{pause();map.jumpTo({center:[...ROME],zoom:10,pitch:threeD?55:0,bearing:0});});
      get("italy").addEventListener("click",()=>{pause();map.fitBounds(ITALY,{padding:24,duration:0,pitch:0,bearing:0});});
      get("satellite").addEventListener("click",()=>switchLayer("satellite"));
      get("cartography").addEventListener("click",()=>switchLayer("cartography"));
      get("pitch").addEventListener("click",()=>{threeD=!threeD;get("pitch").setAttribute("aria-pressed",String(threeD));map.easeTo({pitch:threeD?55:0,duration:200});});
      map.on("pitchend",()=>{threeD=map.getPitch()>0;get("pitch").setAttribute("aria-pressed",String(threeD));});
      for(const name of ["rome","italy","satellite","cartography","pitch","quality"])get(name).disabled=false;
      if(flight){
        get("moving").addEventListener("click",()=>moving(!controls.moving));
        for(const key of ["left","right"]){
          const button=get(key);
          button.addEventListener("pointerdown",e=>{e.preventDefault();button.setPointerCapture?.(e.pointerId);controls[key]=true;});
          for(const event of ["pointerup","pointercancel","lostpointercapture"])button.addEventListener(event,()=>{controls[key]=false;});
          button.addEventListener("click",e=>{if(e.detail===0)map.jumpTo({bearing:map.getBearing()+(key==="left"?-15:15)});});
        }
        get("near").addEventListener("click",()=>map.easeTo({zoom:Math.min(14,map.getZoom()+.5),duration:160}));
        get("far").addEventListener("click",()=>map.easeTo({zoom:Math.max(4,map.getZoom()-.5),duration:160}));
        dialog.addEventListener("keydown",e=>{
          if(e.target?.closest?.("button,input,textarea,select")&&e.key===" ")return;
          if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
            e.preventDefault();e.stopPropagation();controls[e.key==="ArrowLeft"?"left":"right"]=true;
          }else if(e.key===" "){
            e.preventDefault();e.stopPropagation();if(!e.repeat)moving(!controls.moving);
          }
        });
        dialog.addEventListener("keyup",e=>{
          if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.stopPropagation();controls[e.key==="ArrowLeft"?"left":"right"]=false;}
        });
        document.addEventListener("visibilitychange",onVisibility);
        window.addEventListener("blur",onBlur);
        for(const name of ["left","moving","right","near","far"])get(name).disabled=false;
        get("moving").focus();
        frame=requestAnimationFrame(tick);
      }
    }catch(error){
      window.removeEventListener("resize",applyQuality);
      if(map){map.remove();map=null;}
      if(!closed)message("Mappa non disponibile: connessione o WebGL non supportati.");
      console.warn("ITALIA HD",error);
    }
  }
  window.CENTURION_ITALIA_HD={openHome,openFlight:()=>openHome({flight:true})};
})();
