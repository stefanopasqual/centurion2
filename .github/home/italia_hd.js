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
  function qualityProfile(ultra,device={}){
    const dpr=Number.isFinite(device.dpr)?Math.max(1,device.dpr):1;
    const w=Math.max(1,Number.isFinite(device.width)?device.width:1280);
    const h=Math.max(1,Number.isFinite(device.height)?device.height:720);
    const memory=Number.isFinite(device.memory)?device.memory:4;
    const low=memory<=2;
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
      pixelRatio:quality.pixelRatio,canvasContextAttributes:{antialias:quality.antialias,powerPreference:"high-performance"},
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
  const api={config,satelliteStyle,withTerrain,selectStyle,cameraStep,qualityProfile,ROME,ITALY};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(typeof window==="undefined")return;
  async function openHome({flight=false}={}){
    if(document.getElementById("centurion-italia-hd"))return;
    if(!document.getElementById("centurion-maplibre-css")){
      const link=document.createElement("link");
      link.id="centurion-maplibre-css";link.rel="stylesheet";link.href=CSS;document.head.appendChild(link);
    }
    const dialog=document.createElement("dialog");dialog.id="centurion-italia-hd";
    dialog.setAttribute("aria-label",flight?"Italia HD, sorvolo ricreativo":"Italia HD, esplorazione geografica");
    dialog.innerHTML='<header><strong>ITALIA HD · '+(flight?'VOLO LIBERO RICREATIVO':'ESPLORAZIONE 3D')+'</strong><button type="button" data-action="close">Chiudi Italia HD</button></header>'+
      '<div class="italia-tools"><button type="button" data-action="rome" disabled>Roma</button><button type="button" data-action="italy" disabled>Tutta Italia</button>'+
      '<button type="button" data-action="satellite" aria-pressed="true" disabled>Satellite</button><button type="button" data-action="cartography" aria-pressed="false" disabled>Cartografia</button><button type="button" data-action="pitch" aria-pressed="true" disabled>3D</button><button type="button" data-action="quality" aria-pressed="true" disabled>ULTRA</button></div>'+
      '<div class="italia-map" aria-label="Mappa geografica"></div>'+(flight?'<div class="italia-flight" aria-label="Controlli del sorvolo"><button data-action="left" type="button" disabled aria-label="Ruota a sinistra">◀</button><button data-action="moving" type="button" disabled aria-pressed="false">Avvia sorvolo</button><button data-action="right" type="button" disabled aria-label="Ruota a destra">▶</button><button data-action="near" type="button" disabled aria-label="Avvicina la visuale">+</button><button data-action="far" type="button" disabled aria-label="Allontana la visuale">−</button></div><p class="italia-flight-help">Frecce sinistra/destra o pulsanti premuti · Spazio avvia/pausa · +/− zoom. Visuale panoramica, non simulazione fisica.</p>':'')+'<p class="italia-status" role="status">Caricamento mappa online…</p>'+
      '<details><summary>Fonti e limiti della rappresentazione</summary><p>Esplorazione geografica civile con sorvolo panoramico; nessun modello di volo o avionica. Immagini satellitari storiche, terreno DEM, dettaglio effettivo secondo la risoluzione delle fonti. ULTRA aumenta la risoluzione del rendering e non aggiunge informazioni alle fotografie originali. Connessione necessaria; nessuna fotogrammetria degli edifici. '+credits.imagery+' · '+credits.elevation+' · <a href="https://openfreemap.org/">OpenFreeMap</a> / <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>.</p></details>';
    const get=a=>dialog.querySelector('[data-action="'+a+'"]');
    const status=dialog.querySelector(".italia-status");
    const focus=document.activeElement;
    let map=null,closed=false,kind="satellite",threeD=true,failed=false,ultra=true;
    const viewport=dialog.querySelector(".italia-map");
    const device=()=>({dpr:window.devicePixelRatio,memory:navigator.deviceMemory,
      width:viewport.clientWidth,height:viewport.clientHeight});
    function applyQuality(){
      if(!map)return;
      map.setPixelRatio(qualityProfile(ultra,device()).pixelRatio);
      get("quality").textContent=ultra?"ULTRA":"BILANCIATA";
      get("quality").setAttribute("aria-pressed",String(ultra));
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
      map=new ml.Map(config(viewport,device(),ultra));
      window.addEventListener("resize",applyQuality);
      get("quality").addEventListener("click",()=>{ultra=!ultra;applyQuality();});
      map.addControl(new ml.NavigationControl({visualizePitch:true}),"top-right");
      map.addControl(new ml.ScaleControl({unit:"metric"}),"bottom-left");
      map.on("error",()=>{failed=true;message("Alcuni dati non sono disponibili. Controlla la rete o cambia cartografia.");});
      map.on("idle",()=>{if(!failed)message((kind==="satellite"?"Satellite storico · rilievo DEM":"Cartografia civile · rilievo DEM")+" · "+(ultra?"Ultra":"Bilanciata"));});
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
