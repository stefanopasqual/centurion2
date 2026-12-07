  // One shared in-flight request per asset; transient failures never poison the cache.
  function gltfManifest() {
    if (GLTF.man) return GLTF.man;
    const task = Promise.resolve().then(() => fetch("modelli/manifest.json", {cache:"no-store"}))
      .then(r => { if (!r.ok) throw Error("Manifest HTTP "+r.status); return r.json(); })
      .then(man => {
        if (!man || !Object.values(man).some(m=>m && m.file)) throw Error("Manifest GLB vuoto");
        if (typeof THREE.GLTFLoader !== "undefined") return man;
        return new Promise((resolve,reject) => {
          const s=document.createElement("script"); s.src="vendor/GLTFLoader.js";
          s.onload=()=>typeof THREE.GLTFLoader!=="undefined"?resolve(man):reject(Error("GLTFLoader non disponibile"));
          s.onerror=()=>{s.remove();reject(Error("GLTFLoader non caricato"));}; document.head.appendChild(s);
        });
      }).catch(e => { if(GLTF.man===task)GLTF.man=null; console.warn("Manifest GLB non disponibile",e); return {}; });
    GLTF.man=task; return task;
  }
  function gltfScene(file) {
    if (GLTF.cache[file]) return GLTF.cache[file];
    const load = () => new Promise((resolve,reject)=>{
      GLTF.loader=GLTF.loader || new THREE.GLTFLoader();
      GLTF.loader.load("modelli/"+file,g=>g?.scene?resolve(g.scene):reject(Error("GLB senza scena")),undefined,reject);
    });
    const task=load().catch(()=>load()).catch(e=>{
      if(GLTF.cache[file]===task)delete GLTF.cache[file];
      console.warn("glTF non caricabile",file,e); return null;
    });
    GLTF.cache[file]=task; return task;
  }
