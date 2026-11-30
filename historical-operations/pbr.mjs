import * as THREE from 'three';
import {createPlayMode} from './play-mode.mjs';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {EXRLoader} from 'three/addons/loaders/EXRLoader.js';
const profiles=[
 ['M01','Allies Refuge','day','transport','Altopiano immaginario · luce diurna',0xc5b9a4,0.008,1.9],
 ['M02','Bolar 34','cloud','rescue','Centro di soccorso civile · cielo coperto',0xb4aa96,0.011,0.9],
 ['M03','Aquila Omnia','interior','transport','Hangar logistico · ispezione visuale',0x9f9d99,0.003,1.2],
 ['M04','Tomodachi','cloud','rescue','Assistenza in calamità · costa immaginaria',0x82969c,0.015,0.8],
 ['M05','Steel Horizon','industrial','rescue','Centro sanitario fittizio · area industriale',0x8a857d,0.014,1.0],
 ['M06','Unified Protector','day','transport','Piazzale civile mediterraneo · diurno',0xc5c9c1,0.006,1.8],
 ['M07','Night Shield','night','transport','Terminal civile notturno · illuminazione di servizio',0x272f42,0.008,0.08],
 ['M08','Neptune Spear','night','rescue','Studio visuale indipendente · trasporto civile',0x2b3038,0.012,0.08],
 ['M09','Kayla Mueller','industrial','rescue','Studio indipendente · assistenza aeromedica',0xa7a097,0.009,1.2],
 ['M10','Midnight Hammer','cloud','transport','Hub umanitario immaginario · cielo coperto',0xa5aaa9,0.009,0.9]
];
const $=id=>document.getElementById(id),manifest=await fetch('asset-manifest.json').then(r=>{if(!r.ok)throw Error('Manifest asset mancante');return r.json()});
function asset(prefix){const entries=Object.values(manifest).filter(x=>x.file.startsWith('assets/'+prefix+'.'));if(entries.length!==1)throw Error('Asset mancante o ambiguo: '+prefix);return entries[0].file}
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;renderer.outputColorSpace=THREE.SRGBColorSpace;$('view').prepend(renderer.domElement);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(46,1,.1,900),controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.maxPolarAngle=Math.PI*.49;controls.minDistance=5;controls.maxDistance=160;
const root=new THREE.Group();scene.add(root);
const ambient=new THREE.HemisphereLight(0xdbe9ff,0x726553,0.8);scene.add(ambient);
const sun=new THREE.DirectionalLight(0xfff1db,2);sun.position.set(40,65,35);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-42,right:42,top:42,bottom:-42,near:1,far:170});sun.shadow.bias=-0.0004;sun.shadow.normalBias=.03;scene.add(sun);
const fill=new THREE.DirectionalLight(0xd3e4ff,.3);fill.position.set(-30,15,-35);scene.add(fill);
const loader=new GLTFLoader(),draco=new DRACOLoader().setDecoderPath('./vendor/three/examples/jsm/libs/draco/'),ktx=new KTX2Loader().setTranscoderPath('./vendor/three/examples/jsm/libs/basis/').detectSupport(renderer);loader.setDRACOLoader(draco).setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
const pmrem=new THREE.PMREMGenerator(renderer);pmrem.compileEquirectangularShader();
const textures=new THREE.TextureLoader(),maps=await Promise.all(['diff','nor_gl','rough'].map(x=>textures.loadAsync(asset('asphalt_'+x))));
maps[0].colorSpace=THREE.SRGBColorSpace;for(const t of maps){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(24,24);t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy())}
const material=new THREE.MeshStandardMaterial({map:maps[0],normalMap:maps[1],roughnessMap:maps[2],roughness:.85,metalness:0});
const plane=new THREE.Mesh(new THREE.PlaneGeometry(130,130),material);plane.rotation.x=-Math.PI/2;plane.receiveShadow=true;scene.add(plane);
const cache=new Map(),envCache=new Map();let generation=0,current=null,mixers=[],lastTime=performance.now();
function cached(map,key,fn){if(!map.has(key))map.set(key,fn().catch(e=>{map.delete(key);throw e}));return map.get(key)}
async function environment(key){return cached(envCache,key,async()=>{const path=asset(key);const tex=await (path.endsWith('.exr')?new EXRLoader():new RGBELoader()).loadAsync(path);tex.mapping=THREE.EquirectangularReflectionMapping;return {background:tex,reflection:pmrem.fromEquirectangular(tex)}})}
async function model(key){return cached(cache,key,()=>loader.loadAsync(asset(key)))}
function visual(g,extent,x,z,yaw){
 const obj=g.scene.clone(true);obj.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(obj),size=bounds.getSize(new THREE.Vector3());const largest=Math.max(size.x,size.y,size.z);if(!Number.isFinite(largest)||largest<=0)throw Error('Invalid model bounds');
 obj.scale.multiplyScalar(extent/largest);obj.rotation.y=yaw;obj.updateMatrixWorld(true);
 const b=new THREE.Box3().setFromObject(obj),center=b.getCenter(new THREE.Vector3());obj.position.set(x-center.x,-b.min.y+.02,z-center.z);
 obj.traverse(n=>{if(n.isMesh){n.castShadow=true;n.receiveShadow=true}});return obj
}
const play=createPlayMode({scene,root,camera,controls,visual,getModel:model,getProfile:()=>current,restoreView:setCamera});
function setCamera(){const h=current?.[3]==='transport'?15:10;camera.position.set(39,h,42);controls.target.set(0,3,0);controls.update()}
async function select(p){
 play.stop(false);$('play-start').disabled=true;const token=++generation;current=p;$('overlay').textContent=p[0]+' · '+p[1];$('status').textContent='Caricamento GLB e HDRI originali…';document.body.dataset.ready='loading';root.clear();mixers=[];
 for(const b of $('nav').children)b.setAttribute('aria-current',String(b.dataset.id===p[0]));
 try{
  const [env,air,truck]=await Promise.all([environment(p[2]),model(p[3]),model('truck')]);if(token!==generation)return;
  scene.background=env.background;scene.environment=env.reflection.texture;scene.fog=new THREE.FogExp2(p[5],p[6]);sun.intensity=p[7];ambient.intensity=p[2]==='night'?.15:.55;fill.intensity=p[2]==='night'?2.5:.35;
  const a=visual(air,p[3]==='transport'?32:19,0,0,p[0]==='M03'?.25:.6),t=visual(truck,5.5,-18,16,-.4);root.add(a,t);
  // Display-only normalization; geometry and proportions of the imported model stay intact.
  setCamera();const num=Object.values(manifest).filter(x=>x.file.endsWith('.glb')).length;$('status').textContent='GLB caricati · PBR e HDRI attivi · '+num+' modelli nel pacchetto';document.body.dataset.ready='true';$('play-start').disabled=false;
 }catch(e){if(token===generation){$('status').textContent='Errore asset: '+e.message;document.body.dataset.ready='error';console.error(e)}}
}
for(const p of profiles){const b=document.createElement('button');b.textContent=p[0]+' '+p[1];b.dataset.id=p[0];b.onclick=()=>select(p);$('nav').append(b)}
$('orbit').onclick=()=>{controls.autoRotate=!controls.autoRotate;$('orbit').setAttribute('aria-pressed',String(controls.autoRotate))};$('reset').onclick=setCamera;$('quality').onchange=()=>{renderer.setPixelRatio(Math.min(devicePixelRatio,Number($('quality').value)));resize()};
function resize(){const w=$('view').clientWidth,h=$('view').clientHeight;if(w&&h){renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}}new ResizeObserver(resize).observe($('view'));resize();
renderer.domElement.addEventListener('webglcontextlost',e=>{$('status').textContent='Contesto grafico perso; ricaricare la pagina.';document.body.dataset.ready='error';e.preventDefault()});
function frame(now){const delta=Math.min(.05,(now-lastTime)/1000);lastTime=now;if(play.active())play.frame(delta);else controls.update(delta);renderer.render(scene,camera);requestAnimationFrame(frame)}setCamera();requestAnimationFrame(frame);
const id=new URLSearchParams(location.search).get('mission');await select(profiles.find(p=>p[0]===id)||profiles[0]);

if(new URLSearchParams(location.search).get('play')==='1'&&document.body.dataset.ready==='true')await play.start();
