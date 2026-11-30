import * as THREE from 'three';
import './play-core.js';
const game=globalThis.CenturionPlay;
const $=id=>document.getElementById(id);
export function createPlayMode({scene,root,camera,controls,visual,getModel,getProfile,restoreView}){
 let state=null,player=null,marker=null,board=null,halo=null,stamp=0,savedFog,best=null,newRecord=false;
 const ui=$('play-ui'),go=$('play-start'),restart=$('play-restart'),minimap=$('play-map');
 const loc=n=>(n-3)*12;
 const cells=Array.from({length:49},()=>{const e=document.createElement('span');minimap.append(e);return e;});
 function dispose(){for(const obj of [board,marker,halo])if(obj){obj.removeFromParent();obj.geometry.dispose();if(Array.isArray(obj.material))obj.material.forEach(m=>m.dispose());else obj.material.dispose();}board=marker=halo=null;player?.removeFromParent();player=null;}
 function cameraView(){const dist=66/Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*Math.max(1,1/camera.aspect);camera.position.set(0,dist*.91,dist*.42);camera.lookAt(0,0,0);}
 function readBest(s){try{return game.bestMoves(s,JSON.parse(localStorage.getItem('centurion-play-best-v1:'+s.id)||'null'));}catch{return null;}}
 function saveBest(){try{localStorage.setItem('centurion-play-best-v1:'+state.id,JSON.stringify(best));}catch{}}
 function ring(color,inner,outer){const obj=new THREE.Mesh(new THREE.RingGeometry(inner,outer,48),new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,depthWrite:false}));obj.rotation.x=-Math.PI/2;return obj;}
 function render(){if(!state)return;const t=state.targets[state.step],r=game.report(state),running=['active','paused'].includes(state.status);
  if(marker){marker.visible=!!t&&running;if(t)marker.position.set(loc(t.x),.18,loc(t.z));}
  $('play-goal').textContent=t?'Obiettivo '+(state.step+1)+'/4: '+t.label:'Tutti gli obiettivi raccolti';
  $('play-stats').textContent='Punti '+state.score+' · Mosse '+state.moves+'/'+state.budget;
  $('play-overlay').textContent=(t?t.label:'Completata')+' · '+r.objectives+'/'+r.total+' · '+r.remaining+' mosse residue';
  $('play-progress').value=r.objectives;
  $('play-best').textContent=best===null?'Record locale: nessuno':'Record locale: '+best+' mosse';
  $('play-message').textContent=({active:'Raggiungi il cerchio verde. Il tuo mezzo è indicato in azzurro.',paused:'In pausa',complete:'Sfida completata!'+(newRecord?' Nuovo record locale.':''),failed:'Mosse esaurite. Riprova.',aborted:'Sessione interrotta.'})[state.status];
  $('play-debrief').hidden=running;
  $('play-debrief').textContent=running?'':'Debriefing · '+r.objectives+'/'+r.total+' obiettivi · '+r.score+' punti · '+r.moves+' mosse'+(r.efficiency===null?'':' · efficienza di gioco '+r.efficiency+'%')+'.';
  const steps=$('play-steps');steps.replaceChildren(...state.targets.map((item,i)=>{const e=document.createElement('li');e.textContent=(i<state.step?'✓ ':i===state.step?'→ ':'')+item.label;e.dataset.done=String(i<state.step);if(i===state.step)e.setAttribute('aria-current','step');return e;}));
  cells.forEach((cell,i)=>{const x=i%7,z=Math.floor(i/7);cell.className=(x===state.x&&z===state.z?'me ': '')+(running&&t&&x===t.x&&z===t.z?'goal':'');});
  $('play-pause').textContent=state.status==='paused'?'Riprendi':'Pausa';$('play-pause').disabled=!running;
  $('play-abort').disabled=!running;ui.querySelectorAll('[data-move]').forEach(b=>b.disabled=state.status!=='active');ui.dataset.state=state.status;
 }
 async function start(){const p=getProfile(),token=++stamp;if(!p)return;go.disabled=restart.disabled=true;
  try{const asset=await getModel(p[3]);if(token!==stamp)return;if(!state)savedFog=scene.fog;scene.fog=null;dispose();root.visible=false;controls.enabled=false;controls.autoRotate=false;
   state=game.start(p[0]);best=readBest(state);newRecord=false;player=new THREE.Group();player.add(visual(asset,9,0,0,0));scene.add(player);player.position.set(0,3,0);
   board=new THREE.GridHelper(84,7,0xa8d2df,0x7d9aab);board.position.y=.1;scene.add(board);
   marker=ring(0x76f2a0,3.4,5.5);marker.position.y=.18;scene.add(marker);
   halo=ring(0x58cbff,4.8,5.5);halo.position.y=.21;scene.add(halo);
   ui.hidden=false;go.hidden=true;$('play-overlay').hidden=false;document.body.dataset.playing='true';$('orbit').disabled=true;$('reset').disabled=true;cameraView();render();ui.focus({preventScroll:true});
  }catch(e){if(token===stamp){stop();$('status').textContent='Errore gioco: '+e.message;console.error(e);}}finally{if(token===stamp)go.disabled=restart.disabled=false;}
 }
 function stop(restore=true){const wasPlaying=!!state;++stamp;state=null;dispose();if(savedFog!==undefined){scene.fog=savedFog;savedFog=undefined;}ui.hidden=true;delete ui.dataset.state;go.hidden=false;go.disabled=restart.disabled=false;$('play-overlay').hidden=true;delete document.body.dataset.playing;root.visible=true;controls.enabled=true;$('orbit').disabled=false;$('reset').disabled=false;if(restore){restoreView();if(wasPlaying)go.focus({preventScroll:true});}}
 function move(dx,dz){if(!state)return;const next=game.move(state,dx,dz);if(next===state)return;state=next;if(state.status==='complete'){const previous=best;best=game.bestMoves(state,best);newRecord=previous===null||best<previous;saveBest();}render();}
 const dirs={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0],w:[0,-1],s:[0,1],a:[-1,0],d:[1,0]};
 window.addEventListener('keydown',e=>{if(!state||e.ctrlKey||e.metaKey||e.altKey||/INPUT|SELECT|TEXTAREA/.test(e.target?.tagName||''))return;const dir=dirs[e.key]||dirs[e.key.toLowerCase()];if(dir){e.preventDefault();if(!e.repeat)move(...dir);}else if(e.key==='Escape'){e.preventDefault();if(!e.repeat){state=game.pause(state);render();}}});
 ui.querySelectorAll('[data-move]').forEach(b=>b.addEventListener('click',()=>move(...b.dataset.move.split(',').map(Number))));
 $('play-pause').onclick=()=>{if(state){state=game.pause(state);render();}};$('play-abort').onclick=()=>{if(state){state=game.abort(state);render();}};restart.onclick=start;$('play-exit').onclick=()=>stop();go.onclick=start;
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&state?.status==='active'){state=game.pause(state);render();}});
 function frame(dt){if(!state||!player)return;const k=1-Math.exp(-dt*12);player.position.x+=(loc(state.x)-player.position.x)*k;player.position.z+=(loc(state.z)-player.position.z)*k;if(halo){halo.position.x=player.position.x;halo.position.z=player.position.z;}cameraView();}
 return {stop,frame,start,active:()=>!!state};
}
