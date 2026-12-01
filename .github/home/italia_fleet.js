/* Italia HD: existing hangar models as visual arcade airframes only. */
(() => {
  "use strict";
  const AIRFRAMES=new Set(["typhoon","f15e","su57","su35","f14","ea18","f22","f16","f16-rebuilt","a10-centurion","mc130j-centurion","c130j-hercules","mh6-centurion","uh60-pack","uh60m-wtiger","uh60-centurion","mq9-centurion","hermes900-centurion","orion-e","a380","f104","j20"]);
  const isAirframe=id=>AIRFRAMES.has(id)||/^a3(?:00|10|18|19|20|21|30|40|50|80)$/.test(id);
  function entries(manifest={},keys=[]){
    const byId=new Map(),locals=new Set(keys.filter(id=>typeof id==="string"&&isAirframe(id)));
    for(const m of Array.isArray(manifest?.models)?manifest.models:[]){
      if(!m||!AIRFRAMES.has(m.id)||m.status!=="ready"||m.glb!=="models/"+m.id+".glb")continue;
      byId.set(m.id,{id:m.id,name:String(m.name||m.id),file:m.glb,local:locals.has(m.id),
        credit:String(m.attribution||[m.author,m.license].filter(Boolean).join(" · "))});
    }
    for(const m of [
      {id:"a380",name:"Airbus A380",factory:"airbus"},
      {id:"uav-fixed",name:"UAV ala fissa · non armato",factory:"fixed"},
      {id:"uav-quad",name:"Quadricottero · non armato",factory:"quad"}
    ])if(!byId.has(m.id))byId.set(m.id,{...m,local:locals.has(m.id),credit:"CENTURION2 · modello originale"});
    for(const id of locals)if(!byId.has(id))byId.set(id,{id,name:id==="f104"?"F-104 Starfighter":id==="j20"?"J-20 Mighty Dragon":id.toUpperCase()+" · import locale",local:true,credit:"GLB locale dell’hangar · licenza originale"});
    for(const [id,name] of [["f104","F-104 Starfighter"],["j20","J-20 Mighty Dragon"]])
      if(!byId.has(id))byId.set(id,{id,name,unavailable:true});
    return [...byId.values()].sort((a,b)=>a.name.localeCompare(b.name,"it"));
  }
  function stored(key){
    return new Promise((ok,bad)=>{
      if(!window.indexedDB){ok(key?null:[]);return;}
      const r=indexedDB.open("centurion2-glb-v1",1);
      r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains("files"))r.result.createObjectStore("files");};
      r.onerror=()=>bad(r.error);
      r.onsuccess=()=>{
        const db=r.result;
        try{
          const store=db.transaction("files","readonly").objectStore("files"),q=key?store.get(key):store.getAllKeys();
          q.onsuccess=()=>{db.close();ok(q.result);};
          q.onerror=()=>{db.close();bad(q.error);};
        }catch(e){db.close();bad(e);}
      };
    });
  }
  async function catalog(){
    const [manifest,keys]=await Promise.all([
      fetch("models/manifest.json",{cache:"no-cache"}).then(r=>r.ok?r.json():{}).catch(()=>({})),
      stored().catch(()=>[])
    ]);
    return entries(manifest,keys||[]);
  }
  function hideEquipment(root){
    root.traverse(o=>{
      if(o!==root&&/(?:missile|rocket|bomb|weapon|armament|gunpod|gunbarrel|cannon|mk18|m18pistol|CENTURION_MH6_RESCUER)/i.test(o.name||""))o.visible=false;
    });
  }
  function dispose(root){
    const resources=new Set();
    root?.traverse(o=>{
      if(o.geometry)resources.add(o.geometry);
      for(const m of (Array.isArray(o.material)?o.material:[o.material])){
        if(!m)continue;
        for(const v of Object.values(m))if(v?.isTexture)resources.add(v);
        resources.add(m);
      }
    });
    resources.forEach(r=>r.dispose?.());
  }
  function display(container,caption,fallback){
    const T=window.THREE;
    let renderer,scene,camera,holder,model,serial=0,closed=false,lastBank=null;
    function init(){
      if(renderer)return;
      if(!T||!T.WebGLRenderer)throw Error("Three.js non disponibile");
      renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:"low-power"});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
      renderer.setSize(300,160,false);renderer.setClearColor(0,0);
      if(T.sRGBEncoding!==undefined)renderer.outputEncoding=T.sRGBEncoding;
      container.appendChild(renderer.domElement);
      scene=new T.Scene();camera=new T.PerspectiveCamera(33,300/160,.1,100);
      camera.position.set(1.35,1.25,-5.6);camera.lookAt(0,0,0);
      holder=new T.Group();scene.add(holder);
      scene.add(new T.HemisphereLight(0xe4f0ff,0x69717b,1.6));
      const key=new T.DirectionalLight(0xfff0d7,2.1);key.position.set(2,5,-4);scene.add(key);
    }
    function clear(){
      if(model){holder.remove(model);dispose(model);model=null;}
      fallback.hidden=false;container.hidden=true;lastBank=null;
    }
    async function load(entry){
      const getLoader=()=>{if(!T.GLTFLoader)throw Error("GLTFLoader non disponibile");return new T.GLTFLoader();};
      if(entry.local){
        try{
          const b=await stored(entry.id);
          if(b?.arrayBuffer){const bytes=await b.arrayBuffer();return await new Promise((ok,bad)=>getLoader().parse(bytes,"",g=>ok(g.scene),bad));}
        }catch(e){if(!entry.file&&!entry.factory)throw e;}
      }
      if(entry.file)return new Promise((ok,bad)=>getLoader().load(entry.file,g=>ok(g.scene),undefined,bad));
      if(entry.factory==="airbus"&&window.CENTURION_A380?.create){
        const a=window.CENTURION_A380.create(T);a.userData.setGear?.(false);return a;
      }
      if((entry.factory==="fixed"||entry.factory==="quad")&&window.CENTURION_REALISM?.drone)
        return window.CENTURION_REALISM.drone(entry.factory==="quad").g;
      throw Error("Modello GLB non disponibile");
    }
    async function select(entry){
      const seq=++serial;clear();caption.textContent=entry.name+" · caricamento modello…";
      let root;
      try{
        init();root=await load(entry);
        if(closed||seq!==serial){dispose(root);return;}
        hideEquipment(root);
        const yaw={typhoon:-90,f15e:-90,su57:-90,su35:-90,ea18:-90,f22:180,f16:180,"f16-rebuilt":180}[entry.id];
        if(yaw!==undefined)root.rotation.y+=yaw*Math.PI/180;
        root.updateMatrixWorld(true);
        const box=new T.Box3().setFromObject(root),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
        const edge=Math.max(size.x,size.y,size.z);
        if(!Number.isFinite(edge)||edge<=0)throw Error("Geometria non valida");
        const group=new T.Group();group.add(root);group.scale.setScalar(2.5/edge);
        root.position.sub(center);model=group;holder.add(model);
        fallback.hidden=true;container.hidden=false;
        caption.textContent=entry.name+(entry.credit?" · "+entry.credit:"");render(0);
      }catch(e){
        if(closed||seq!==serial){if(root)dispose(root);return;}
        if(root&&!model)dispose(root);clear();
        caption.textContent=entry.name+" · GLB non disponibile, visuale generica";
        console.warn("ITALIA HD visual asset",e);
      }
    }
    function render(bank){
      if(!renderer||!model||container.hidden||lastBank!==null&&Math.abs(bank-lastBank)<.005)return;
      lastBank=bank;holder.rotation.z=bank*.30;renderer.render(scene,camera);
    }
    function close(){
      closed=true;serial++;clear();
      if(renderer){renderer.dispose();renderer.forceContextLoss?.();renderer.domElement.remove();renderer=null;}
    }
    return {select,render,close};
  }
  const api={entries,hideEquipment,catalog,display};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(typeof window!=="undefined")window.CENTURION_ITALIA_FLEET=api;
})();
