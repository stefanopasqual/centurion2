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
  function withTerrain(style){
    return {...style,sources:{...style.sources,italia_dem:{
      type:"raster-dem",encoding:"terrarium",
      tiles:["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
      tileSize:256,maxzoom:12,attribution:credits.elevation
    }},terrain:{source:"italia_dem",exaggeration:1}};
  }
  function satelliteStyle(){
    return withTerrain({version:8,sources:{satellite:{
      type:"raster",tiles:["https://e.tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg"],
      tileSize:256,maxzoom:13,attribution:credits.imagery
    }},layers:[{id:"background",type:"background",paint:{"background-color":"#294451"}},
      {id:"imagery",type:"raster",source:"satellite",paint:{"raster-fade-duration":220}}]});
  }
  function config(container){
    return {container,style:satelliteStyle(),center:[...ROME],zoom:10,pitch:55,bearing:0,
      maxPitch:70,minZoom:4,maxZoom:17,maxBounds:[[4,34],[21,49]],
      renderWorldCopies:false,hash:false};
  }
  function selectStyle(map,kind){
    if(kind==="satellite")map.setStyle(satelliteStyle());
    else if(kind==="cartography")map.setStyle(VECTOR,{transformStyle:(_,style)=>withTerrain(style)});
    else throw new Error("Unknown Italy HD layer");
  }
  const api={config,satelliteStyle,withTerrain,selectStyle,ROME,ITALY};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(typeof window==="undefined")return;
  async function openHome(){
    if(document.getElementById("centurion-italia-hd"))return;
    if(!document.getElementById("centurion-maplibre-css")){
      const link=document.createElement("link");
      link.id="centurion-maplibre-css";link.rel="stylesheet";link.href=CSS;document.head.appendChild(link);
    }
    const dialog=document.createElement("dialog");dialog.id="centurion-italia-hd";
    dialog.setAttribute("aria-label","Italia HD, esplorazione geografica");
    dialog.innerHTML='<header><strong>ITALIA HD · ESPLORAZIONE 3D</strong><button type="button" data-action="close">Torna al menu</button></header>'+
      '<div class="italia-tools"><button type="button" data-action="rome" disabled>Roma</button><button type="button" data-action="italy" disabled>Tutta Italia</button>'+
      '<button type="button" data-action="satellite" aria-pressed="true" disabled>Satellite</button><button type="button" data-action="cartography" aria-pressed="false" disabled>Cartografia</button><button type="button" data-action="pitch" aria-pressed="true" disabled>3D</button></div>'+
      '<div class="italia-map" aria-label="Mappa geografica"></div><p class="italia-status" role="status">Caricamento mappa online…</p>'+
      '<details><summary>Fonti e limiti della rappresentazione</summary><p>Solo esplorazione geografica civile; non una scena di volo. Immagini satellitari storiche, terreno DEM, dettaglio effettivo secondo la risoluzione delle fonti. Connessione necessaria; nessuna fotogrammetria degli edifici. '+credits.imagery+' · '+credits.elevation+' · <a href="https://openfreemap.org/">OpenFreeMap</a> / <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>.</p></details>';
    const get=a=>dialog.querySelector('[data-action="'+a+'"]');
    const status=dialog.querySelector(".italia-status");
    const focus=document.activeElement;
    let map=null,closed=false,kind="satellite",threeD=true,failed=false;
    const message=msg=>{status.textContent=msg;};
    get("close").addEventListener("click",()=>dialog.close());
    dialog.addEventListener("close",()=>{closed=true;if(map){map.remove();map=null;}dialog.remove();focus?.focus?.();},{once:true});
    document.body.appendChild(dialog);dialog.showModal();
    try{
      const ml=await import(LIB);
      if(closed)return;
      map=new ml.Map(config(dialog.querySelector(".italia-map")));
      map.addControl(new ml.NavigationControl({visualizePitch:true}),"top-right");
      map.addControl(new ml.ScaleControl({unit:"metric"}),"bottom-left");
      map.on("error",()=>{failed=true;message("Alcuni dati non sono disponibili. Controlla la rete o cambia cartografia.");});
      map.on("idle",()=>{if(!failed)message(kind==="satellite"?"Satellite storico · rilievo DEM":"Cartografia civile · rilievo DEM");});
      function switchLayer(next){
        if(kind===next)return;
        kind=next;failed=false;message("Caricamento cartografia…");
        selectStyle(map,kind);
        get("satellite").setAttribute("aria-pressed",String(kind==="satellite"));
        get("cartography").setAttribute("aria-pressed",String(kind==="cartography"));
      }
      get("rome").addEventListener("click",()=>map.jumpTo({center:[...ROME],zoom:10,pitch:threeD?55:0,bearing:0}));
      get("italy").addEventListener("click",()=>map.fitBounds(ITALY,{padding:24,duration:0,pitch:0,bearing:0}));
      get("satellite").addEventListener("click",()=>switchLayer("satellite"));
      get("cartography").addEventListener("click",()=>switchLayer("cartography"));
      get("pitch").addEventListener("click",()=>{threeD=!threeD;get("pitch").setAttribute("aria-pressed",String(threeD));map.easeTo({pitch:threeD?55:0,duration:200});});
      map.on("pitchend",()=>{threeD=map.getPitch()>0;get("pitch").setAttribute("aria-pressed",String(threeD));});
      for(const name of ["rome","italy","satellite","cartography","pitch"])get(name).disabled=false;
    }catch(error){
      if(map){map.remove();map=null;}
      if(!closed)message("Mappa non disponibile: connessione o WebGL non supportati.");
      console.warn("ITALIA HD",error);
    }
  }
  window.CENTURION_ITALIA_HD={openHome};
})();
