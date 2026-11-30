import * as THREE from 'three';
import './play-core.js';
const game=globalThis.CenturionPlay;
const $=id=>document.getElementById(id);
export function createPlayMode({scene,root,camera,controls,visual,getModel,getProfile,restoreView}){
 let state=null,player=null,marker=null,board=null,stamp=0;
 const ui=$('play-ui'),go=$('play-start');
 const loc=n=>(n-3)*12;
 function dispose(){for(const obj of [board,marker])if(obj){obj.removeFromParent();obj.geometry.dispose();if(Array.isArray(obj.material))obj.material.forEach(m=>m.dispose());else obj.material.dispose();}board=marker=null;player?.removeFromParent();player=null;}
 function cameraView(){const f=Math.max(1,1/camera.aspect);camera.position.set(0,105*f,80*f);camera.lookAt(0,0,0);}
 function render(){if(!state)return;const t=state.targets[state.step];if(marker){marker.visible=!!t&&['active','paused'].includes(state.status);if(t)marker.position.set(loc(t.x),.18,loc(t.z));}
  $('play-goal').textContent=t?'Obiettivo '+(state.step+1)+'/4: '+t.label:'Tutti gli obiettivi raccolti';
  $('play-stats').textContent='Punti '+state.score+' · Mosse '+state.moves+'/'+state.budget;
  $('play-message').textContent=({active:'Raggiungi il cerchio luminoso.',paused:'In pausa',complete:'Sfida completata!',failed:'Mosse esaurite. Riprova.',aborted:'Sessione interrotta.'})[state.status];
  $('play-pause').textContent=state.status==='paused'?'Riprendi':'Pausa';$('play-pause').disabled=!['active','paused'].includes(state.status);
  ui.querySelectorAll('[data-move]').forEach(b=>b.disabled=state.status!=='active');ui.dataset.state=state.status;
 }
 async function start(){const p=getProfile(),token=++stamp;if(!p)return;go.disabled=true;try{const asset=await getModel(p[3]);if(token!==stamp)return;dispose();root.visible=false;controls.enabled=false;controls.autoRotate=false;state=game.start(p[0]);player=new THREE.Group();player.add(visual(asset,9,0,0,0));scene.add(player);player.position.y=3;
  board=new THREE.GridHelper(84,7,0x8ab5c9,0x537181);board.position.y=.1;scene.add(board);marker=new THREE.Mesh(new THREE.RingGeometry(3.6,5.1,48),new THREE.MeshBasicMaterial({color:0x76f2a0,side:THREE.DoubleSide,transparent:true,opacity:.94}));marker.rotation.x=-Math.PI/2;scene.add(marker);ui.hidden=false;go.hidden=true;document.body.dataset.playing='true';$('orbit').disabled=true;$('reset').disabled=true;cameraView();render();}catch(e){if(token===stamp){stop();$('status').textContent='Errore gioco: '+e.message;console.error(e);}}finally{if(token===stamp)go.disabled=false;}}
 function stop(restore=true){++stamp;state=null;dispose();ui.hidden=true;delete ui.dataset.state;go.hidden=false;go.disabled=false;delete document.body.dataset.playing;root.visible=true;controls.enabled=true;$('orbit').disabled=false;$('reset').disabled=false;if(restore)restoreView();}
 function move(dx,dz){if(!state)return;state=game.move(state,dx,dz);render();}
 const dirs={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0],w:[0,-1],s:[0,1],a:[-1,0],d:[1,0]};
 window.addEventListener('keydown',e=>{if(!state||e.ctrlKey||e.metaKey||e.altKey||/INPUT|SELECT|TEXTAREA/.test(e.target?.tagName||''))return;const dir=dirs[e.key]||dirs[e.key.toLowerCase()];if(dir){e.preventDefault();move(...dir);}else if(e.key==='Escape'){e.preventDefault();state=game.pause(state);render();}});
 ui.querySelectorAll('[data-move]').forEach(b=>b.addEventListener('click',()=>move(...b.dataset.move.split(',').map(Number))));
 $('play-pause').onclick=()=>{if(state){state=game.pause(state);render();}};$('play-restart').onclick=start;$('play-exit').onclick=()=>stop();go.onclick=start;
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&state?.status==='active'){state=game.pause(state);render();}});
 function frame(dt){if(!state||!player)return;const k=1-Math.exp(-dt*12);player.position.x+=(loc(state.x)-player.position.x)*k;player.position.z+=(loc(state.z)-player.position.z)*k;cameraView();}
 return {stop,frame,start,active:()=>!!state};
}
